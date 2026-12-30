/**
 * Estado efêmero da rede local do aplicativo. Só o operador nativo instancia
 * esta classe; a ponte HTTP aceita exclusivamente as rotas móveis. Não
 * persiste tokens, códigos, comandos nem dispositivos e não conhece banco,
 * conta, API cloud ou filesystem. Reutiliza os mesmos schemas, limites e
 * regras puras da web; desligar ou reiniciar invalida tudo.
 */
import {
  auditLabel, canDeviceAct, checkRateLimit, commandDispatchDecision,
  commandExpiry, effectiveDeviceStatus, evaluateCommandAcceptance,
  formatPairingCode, isDeviceConnected, isOperatorOnline, normalizeDeviceName,
  pairingCodeExpiry, pairingCodeFromBytes, snapshotForRole, transitionDevice,
  remoteCommandSchema, remoteDeviceActionSchema, remoteOperatorHeartbeatSchema,
  remotePairRequestSchema, REMOTE_LIMITS, REMOTE_ROLE_LABELS, COMMAND_RATE_LIMIT,
  CODE_RATE_LIMIT, PAIRING_RATE_LIMIT,
  type RemoteAuditView, type RemoteDeviceView, type RemoteQueuedCommand,
  type RateLimitState,
} from "./remote";
import {
  followEnterSchema, followOperatorActionSchema, followOperatorHeartbeatSchema,
  followEtag, followStateFingerprint, FOLLOW_LIMITS, FOLLOW_CODE_IP_LIMIT,
  FOLLOW_CODE_ROOM_LIMIT, FOLLOW_READ_LIMIT, isFollowOperatorOnline,
  type FollowPublicState,
} from "./follow-along";
import type { RemoteStateSnapshot } from "./types";

export interface LanRequest {
  method: string;
  path: string;
  ip: string;
  body?: unknown;
  cookie?: string;
  reader?: string;
  etag?: string;
}
export interface LanResponse {
  status: number;
  body: unknown;
  /** Exclusivamente cabeçalhos desta ponte: nada vindo da rede é refletido. */
  cookie?: string;
  etag?: string;
}
const REMOTE_COOKIE = "louvorpro_lan_remoto";
const FOLLOW_COOKIE = "louvorpro_lan_acompanhar";
const MAX_DEVICES = 100;
const MAX_COMMANDS = 10_000;
const MAX_RATE_KEYS = 2000;
type Device = RemoteDeviceView & { token: string; lastSeq: number };
type Command = RemoteQueuedCommand & {
  status: RemoteAuditView["status"];
  appliedAt?: number;
};

function json(body: unknown, status = 200): LanResponse { return { status, body }; }
function err(status: number, error: string): LanResponse { return json({ error }, status); }
function cookieValue(header: string | undefined, name: string): string | undefined {
  return header?.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(name + "="))?.slice(name.length + 1);
}
function cookie(name: string, value: string, path: string, maxAge?: number): string {
  return `${name}=${value}; Path=${path}; HttpOnly; SameSite=Strict${maxAge === undefined ? "" : `; Max-Age=${maxAge}`}`;
}
function randomBytes(count: number): Uint8Array {
  // Falha fechado se o WebView não oferecer CSPRNG. Sem Math.random.
  return crypto.getRandomValues(new Uint8Array(count));
}
function randomToken(): string {
  return Array.from(randomBytes(32), (value) => value.toString(16).padStart(2, "0")).join("");
}
function shortCode(): string {
  // Rejection sampling: cada dígito decimal uniforme.
  let result = "";
  while (result.length < 6) {
    for (const value of randomBytes(8)) {
      if (value < 250 && result.length < 6) result += String(value % 10);
    }
  }
  return result;
}

export class DesktopLanSession {
  private remoteState: RemoteStateSnapshot | null = null;
  private remoteSeenAt: number | undefined;
  private devices = new Map<string, Device>();
  private commands = new Map<string, Command>();
  private sequence = 0;
  private pairing: { code: string; expiresAt: number } | null = null;
  private followState: FollowPublicState | null = null;
  private followSeenAt: number | undefined;
  private requireCode = false;
  private followCode = "";
  private followToken = "";
  private followVersion = 0;
  private codeVersion = 0;
  private readers = new Map<string, number>();
  private limits = new Map<string, RateLimitState>();
  private lastLimitPrune = -Infinity;
  constructor(private readonly now = () => Date.now()) {}

  /** Remoto e leitura podem ser ativados/desativados separadamente. */
  active(): boolean {
    const now = this.now();
    return isOperatorOnline(this.remoteSeenAt, now) || isFollowOperatorOnline(this.followSeenAt, now);
  }
  disableRemote() {
    this.remoteState = null;
    this.remoteSeenAt = undefined;
    this.pairing = null;
    this.devices.clear();
    this.commands.clear();
    this.sequence = 0;
  }
  disableFollow() {
    this.followState = null;
    this.followSeenAt = undefined;
    this.requireCode = false;
    this.followCode = "";
    this.followToken = "";
    this.readers.clear();
    this.followVersion += 1;
    this.codeVersion += 1;
  }
  reset() {
    this.disableRemote();
    this.disableFollow();
    this.limits.clear();
  }

  private limited(key: string, rule: { max: number; windowMs: number }, now: number): boolean {
    // Teto para não permitir IDs/IPs aleatórios consumirem memória. Janela
    // máxima de retenção = maior janela das regras utilizadas (15 min).
    if (now - this.lastLimitPrune >= 60_000) {
      this.lastLimitPrune = now;
      for (const [id, item] of this.limits) {
        if (now - item.windowStartedAt >= 15 * 60_000) this.limits.delete(id);
      }
    }
    if (!this.limits.has(key) && this.limits.size >= MAX_RATE_KEYS) return true;
    const decision = checkRateLimit(this.limits.get(key), now, rule);
    this.limits.set(key, decision.state);
    return !decision.allowed;
  }

  private clean(now: number) {
    for (const [id, device] of this.devices) {
      if (device.status === "pending" && now - device.createdAt >= REMOTE_LIMITS.pendingRequestTtlMs) {
        device.status = "expired";
      } else {
        device.status = effectiveDeviceStatus(device, now);
      }
      // Sem registros permanentes: libera espaço de recusados/revogados antigos.
      if (!["pending", "approved"].includes(device.status) && now - device.createdAt >= REMOTE_LIMITS.auditRetentionMs) {
        this.devices.delete(id);
      }
    }
    for (const [id, command] of this.commands) {
      if (command.status === "queued") {
        const outcome = commandDispatchDecision({
          device: this.devices.get(command.deviceId), command, now,
        });
        if (outcome !== "despachar") {
          command.status = outcome === "expirado" ? "expired" : outcome === "cancelado" ? "cancelled" : "rejected";
        }
      }
      if (now - command.createdAt >= REMOTE_LIMITS.auditRetentionMs) this.commands.delete(id);
    }
    this.cleanReaders(now);
  }

  private cleanReaders(now: number) {
    for (const [id, seen] of this.readers) {
      if (now - seen > FOLLOW_LIMITS.readerTtlMs) this.readers.delete(id);
    }
  }

  private views(now: number): RemoteDeviceView[] {
    return Array.from(this.devices.values(), (device) => ({
      id: device.id, name: device.name, role: device.role, status: device.status,
      createdAt: device.createdAt, approvedAt: device.approvedAt, expiresAt: device.expiresAt,
      lastSeenAt: device.lastSeenAt, connected: isDeviceConnected(device, now),
    }));
  }
  private audit(): RemoteAuditView[] {
    return [...this.commands.values()].slice(-REMOTE_LIMITS.auditMax).reverse().map((command) => ({
      id: command.id,
      deviceName: command.deviceName,
      type: command.type,
      label: auditLabel(command),
      status: command.status,
      createdAt: command.createdAt,
      appliedAt: command.appliedAt,
    }));
  }
  private rotateFollow() {
    this.followCode = shortCode();
    this.followToken = randomToken();
    this.codeVersion += 1;
    this.readers.clear();
  }
  private followView(baseUrl: string) {
    return {
      principal: true, mode: "local", enabled: true, requireCode: this.requireCode,
      code: this.requireCode ? this.followCode : null,
      publicToken: null, baseUrl, readers: this.readers.size,
      version: this.followVersion, serverTime: this.now(),
    };
  }

  /** Operações administrativas: chamadas somente pela interface principal,
   * nunca pela ponte HTTP. Os corpos recebem a mesma validação que na web. */
  operator(method: string, path: string, body: unknown, baseUrl: string): LanResponse {
    const now = this.now();
    this.clean(now);
    if (path === "/api/remoto/operador") {
      if (method === "DELETE") { this.disableRemote(); return json({ ok: true }); }
      if (method !== "POST") return err(405, "Método não permitido.");
      const parsed = remoteOperatorHeartbeatSchema.safeParse(body);
      if (!parsed.success) return err(400, "Estado remoto inválido.");
      // Se o operador sumiu, nada enfileirado antes pode disparar ao voltar.
      if (!isOperatorOnline(this.remoteSeenAt, now)) this.disableRemote();
      this.remoteState = parsed.data.state;
      this.remoteSeenAt = now;
      for (const confirmation of parsed.data.applied) {
        const command = this.commands.get(confirmation.id);
        if (command?.status === "queued") {
          command.status = confirmation.result;
          if (confirmation.result === "applied") command.appliedAt = now;
        }
      }
      const commands = [...this.commands.values()].filter((c) => c.status === "queued").slice(0, 100)
        .map((command) => ({
          id: command.id, deviceId: command.deviceId, deviceName: command.deviceName,
          clientCommandId: command.clientCommandId, clientSeq: command.clientSeq,
          type: command.type, payload: command.payload, serverSeq: command.serverSeq,
          createdAt: command.createdAt, expiresAt: command.expiresAt,
        }));
      return json({
        principal: true, mode: "local", baseUrl, commands,
        devices: this.views(now), audit: this.audit(), serverTime: now,
      });
    }
    if (path === "/api/acompanhar/operador") {
      if (method === "DELETE") { this.disableFollow(); return json({ ok: true, enabled: false }); }
      if (method === "POST") {
        const parsed = followOperatorHeartbeatSchema.safeParse(body);
        if (!parsed.success) return err(400, "Estado público inválido.");
        const { state, requireCode } = parsed.data;
        if (!isFollowOperatorOnline(this.followSeenAt, now) || requireCode !== this.requireCode) this.rotateFollow();
        this.requireCode = requireCode;
        if (!this.followState || followStateFingerprint(state) !== followStateFingerprint(this.followState)) this.followVersion += 1;
        this.followState = state;
        this.followSeenAt = now;
        return json(this.followView(baseUrl));
      }
      if (method === "PATCH" && isFollowOperatorOnline(this.followSeenAt, now)) {
        const parsed = followOperatorActionSchema.safeParse(body);
        if (!parsed.success) return err(400, "Ação inválida.");
        // Rede local usa endereço fixo e novo código revoga leitores.
        this.rotateFollow();
        return json(this.followView(baseUrl));
      }
      return err(409, "Ligue primeiro a letra no celular.");
    }
    if (!isOperatorOnline(this.remoteSeenAt, now)) return err(409, "Ligue primeiro o controle remoto.");
    if (path === "/api/remoto/pareamento") {
      if (method === "DELETE") { this.pairing = null; return json({ ok: true }); }
      if (method === "POST") {
        if (this.limited("gerar", CODE_RATE_LIMIT, now)) return err(429, "Muitos códigos. Aguarde alguns minutos.");
        const code = pairingCodeFromBytes(randomBytes(8));
        const expiresAt = pairingCodeExpiry(now);
        this.pairing = { code, expiresAt };
        return json({ code: formatPairingCode(code), expiresAt, serverTime: now });
      }
    }
    if (method === "PATCH" && path.startsWith("/api/remoto/dispositivos/")) {
      const deviceId = path.slice("/api/remoto/dispositivos/".length);
      const device = this.devices.get(deviceId);
      const parsed = remoteDeviceActionSchema.safeParse(body);
      if (!device || !parsed.success) return err(400, "Dispositivo ou ação inválida.");
      const { action, role, sessionHours } = parsed.data;
      if (action === "setRole" && !role) return err(400, "Informe o papel.");
      const transition = transitionDevice(device, action === "approve"
        ? { action, role: role ?? "avancar", sessionHours: sessionHours ?? 4 }
        : action === "setRole" && role ? { action, role }
        : action === "refuse" ? { action } : { action: "revoke" }, now);
      if (!transition.ok) return err(409, transition.error);
      Object.assign(device, transition.device);
      if (action === "approve") device.approvedAt = now;
      this.clean(now);
      return json({ device: this.views(now).find((item) => item.id === deviceId) });
    }
    return err(404, "Rota não encontrada.");
  }

  /** Operações públicas: whitelist independente da ponte Rust. Nenhuma
   * ação administrativa chega aqui, mesmo que alguém invente uma URL. */
  mobile(request: LanRequest): LanResponse {
    const now = this.now();
    const { path, method, ip, body } = request;
    // Leitura pública não percorre histórico/filas privadas a cada
    // polling: custo de centenas de celulares fica proporcional a leitores.
    if (path.startsWith("/api/acompanhar/")) this.cleanReaders(now);
    else this.clean(now);
    if (path === "/api/acompanhar/entrar" && method === "POST") {
      if (this.limited(`follow-code-ip-${ip}`, FOLLOW_CODE_IP_LIMIT, now) ||
          this.limited("follow-code-sala", FOLLOW_CODE_ROOM_LIMIT, now)) return err(429, "Muitas tentativas de código.");
      const parsed = followEnterSchema.safeParse(body);
      if (!parsed.success || !isFollowOperatorOnline(this.followSeenAt, now)
          || !this.requireCode || parsed.data.code !== this.followCode) return err(401, "Código não confere.");
      return { ...json({ ok: true }), cookie: cookie(FOLLOW_COOKIE, this.followToken, "/api/acompanhar") };
    }
    if (path === "/api/acompanhar/estado" && method === "GET") {
      if (!this.followState) return json({ status: "desligado", version: this.followVersion });
      if (this.requireCode && cookieValue(request.cookie, FOLLOW_COOKIE) !== this.followToken) {
        return json({ status: "codigo", version: this.followVersion }, 401);
      }
      const reader = request.reader && /^[a-zA-Z0-9-]{8,64}$/.test(request.reader)
        ? `${ip}:${request.reader}` : ip;
      if (this.limited(`follow-reader-${reader}`, FOLLOW_READ_LIMIT, now)) return err(429, "Muitas leituras seguidas.");
      const status = isFollowOperatorOnline(this.followSeenAt, now) ? "ok" : "aguardando";
      if (status === "ok") {
        if (!this.readers.has(reader) && this.readers.size >= FOLLOW_LIMITS.maxReaders) {
          return json({ status: "cheio", version: this.followVersion }, 503);
        }
        this.readers.set(reader, now);
      }
      const etag = followEtag({ status, stateVersion: this.followVersion, codeVersion: this.codeVersion });
      if (request.etag === etag) return { status: 304, body: null, etag };
      return { ...json({ status, version: this.followVersion, state: status === "ok" ? this.followState : undefined }), etag };
    }
    if (path === "/api/remoto/status" && method === "GET") return json({
      mode: "local", unavailable: !isOperatorOnline(this.remoteSeenAt, now),
      requiresLogin: false, operatorAuthenticated: null, serverTime: now,
    });
    if (!isOperatorOnline(this.remoteSeenAt, now)) return err(401, "Remoto desligado ou operador fora do ar.");
    if (path === "/api/remoto/parear" && method === "POST") {
      if (this.limited(`pair-${ip}`, PAIRING_RATE_LIMIT, now)) return err(429, "Muitas tentativas de pareamento.");
      const parsed = remotePairRequestSchema.safeParse(body);
      if (!parsed.success || !this.pairing || now >= this.pairing.expiresAt ||
          parsed.data.code !== this.pairing.code) return err(401, "Código inválido, expirado ou já usado.");
      if (this.devices.size >= MAX_DEVICES) {
        // Dispositivos sem acesso podem ser esquecidos, nunca reativados.
        const old = [...this.devices.values()].find((d) => !["approved", "pending"].includes(d.status));
        if (old) this.devices.delete(old.id);
        else return err(429, "Limite de dispositivos alcançado.");
      }
      const id = randomToken();
      const token = randomToken();
      const device: Device = {
        id, token, lastSeq: 0, name: normalizeDeviceName(parsed.data.deviceName),
        role: "avancar", status: "pending", connected: false, createdAt: now,
      };
      this.pairing = null; // uso único antes de responder
      this.devices.set(id, device);
      return { ...json({ status: "pending", deviceId: id, deviceName: device.name, serverTime: now }),
        cookie: cookie(REMOTE_COOKIE, token, "/api/remoto", REMOTE_LIMITS.sessionHours.max * 3600) };
    }
    const token = cookieValue(request.cookie, REMOTE_COOKIE);
    const device = token && /^[0-9a-f]{64}$/.test(token)
      ? [...this.devices.values()].find((item) => item.token === token) : undefined;
    if (path === "/api/remoto/sessao" && method === "DELETE") {
      if (device && ["pending", "approved"].includes(device.status)) {
        device.status = "revoked"; device.expiresAt = undefined; this.clean(now);
      }
      return { ...json({ ok: true }), cookie: cookie(REMOTE_COOKIE, "", "/api/remoto", 0) };
    }
    if (!device) return err(401, "Este aparelho não está pareado.");
    if (path === "/api/remoto/sessao" && method === "GET") {
      device.lastSeenAt = now;
      const approved = canDeviceAct(device, now);
      const command = [...this.commands.values()].reverse().find((item) => item.deviceId === device.id);
      return json({
        status: device.status, deviceId: device.id, deviceName: device.name, role: device.role,
        roleLabel: REMOTE_ROLE_LABELS[device.role], expiresAt: device.expiresAt ?? null,
        operatorOnline: Boolean(approved && isOperatorOnline(this.remoteSeenAt, now)),
        state: approved && this.remoteState ? snapshotForRole(this.remoteState, device.role) : null,
        lastCommand: approved && command ? { clientCommandId: command.clientCommandId, status: command.status, type: command.type } : null,
        serverTime: now,
      });
    }
    if (path === "/api/remoto/comando" && method === "POST") {
      if (this.limited(`command-${device.id}`, COMMAND_RATE_LIMIT, now)) return err(429, "Comandos demais em pouco tempo.");
      const parsed = remoteCommandSchema.safeParse(body);
      if (!parsed.success) return err(400, "Comando inválido.");
      const known = [...this.commands.values()].filter((item) => item.deviceId === device.id);
      const existing = known.find((item) => item.clientCommandId === parsed.data.clientCommandId);
      const result = evaluateCommandAcceptance({
        device, command: parsed.data, knownClientCommandIds: new Set(known.map((item) => item.clientCommandId)),
        lastClientSeq: device.lastSeq, now,
      });
      if (!result.ok) return err(result.reason === "sem-permissao" ? 403 : 409, "Comando recusado pela sessão, papel ou sequência.");
      if (existing) return json({
        ok: true, duplicate: true, commandId: existing.id, serverSeq: existing.serverSeq,
        status: existing.status, expiresAt: existing.expiresAt, serverTime: now,
      });
      if (this.commands.size >= MAX_COMMANDS) return err(429, "Limite de comandos alcançado.");
      const command: Command = {
        ...parsed.data, id: randomToken(), deviceId: device.id, deviceName: device.name,
        serverSeq: ++this.sequence, createdAt: now, expiresAt: commandExpiry(now), status: "queued",
      };
      device.lastSeq = parsed.data.clientSeq;
      device.lastSeenAt = now;
      this.commands.set(command.id, command);
      return json({
        ok: true, duplicate: false, commandId: command.id, serverSeq: command.serverSeq,
        status: command.status, expiresAt: command.expiresAt, serverTime: now,
      });
    }
    return err(404, "Rota não encontrada.");
  }
}
