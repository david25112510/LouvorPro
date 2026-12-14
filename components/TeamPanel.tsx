"use client";

import { useCallback, useEffect, useState } from "react";
import { Alert, Badge, Button, Input, Select } from "@/components/ui";
import {
  CHURCH_ROLES,
  CHURCH_ROLE_DESCRIPTIONS,
  CHURCH_ROLE_LABELS,
  type ChurchRole,
  type Permission,
} from "@/lib/accounts";
import { apiUrl } from "@/lib/platform/api";

interface ChurchView {
  id: string;
  name: string;
  slug: string;
  role: ChurchRole;
  permissions: Permission[];
  memberCount: number;
}

interface MemberView {
  userId: string;
  name: string | null;
  email: string;
  role: ChurchRole;
  isSelf: boolean;
}

interface InviteView {
  id: string;
  role: ChurchRole;
  email: string | null;
  expiresAt: string;
  status: string;
}

interface SharedItem {
  id: string;
  title?: string;
  name?: string;
}

async function api<T>(
  path: string,
  init?: RequestInit,
): Promise<{ ok: boolean; data: T | null; error?: string }> {
  try {
    const response = await fetch(apiUrl(path), {
      ...init,
      headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    });
    const data = (await response.json().catch(() => null)) as
      | (T & { error?: string })
      | null;
    return { ok: response.ok, data, error: data?.error };
  } catch {
    return { ok: false, data: null, error: "Sem conexão com o servidor." };
  }
}

/**
 * Igreja e equipe (Fase 16): criar igreja, convidar com papel,
 * aceitar convite, gerenciar membros, transferir administração
 * e ver a biblioteca/plano compartilhados. Os botões seguem a
 * permissão do papel, mas quem decide é o servidor — papel sem
 * permissão recebe 403 mesmo chamando a API direto.
 */
export function TeamPanel() {
  const [churches, setChurches] = useState<ChurchView[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [members, setMembers] = useState<MemberView[]>([]);
  const [invites, setInvites] = useState<InviteView[]>([]);
  const [songs, setSongs] = useState<SharedItem[]>([]);
  const [services, setServices] = useState<SharedItem[]>([]);
  const [newChurchName, setNewChurchName] = useState("");
  const [inviteRole, setInviteRole] = useState<ChurchRole>("leitura");
  const [inviteEmail, setInviteEmail] = useState("");
  const [createdInvite, setCreatedInvite] = useState<string | null>(null);
  const [acceptCode, setAcceptCode] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const selected = churches.find((church) => church.id === selectedId) ?? null;
  const canInvite = selected?.permissions.includes("equipe.convidar") ?? false;
  const canManage = selected?.permissions.includes("equipe.gerenciar") ?? false;

  const loadChurches = useCallback(async () => {
    const result = await api<{ churches: ChurchView[] }>(apiUrl("/api/igrejas"));
    if (result.ok && result.data) {
      setChurches(result.data.churches);
      setSelectedId((current) =>
        current && result.data!.churches.some((c) => c.id === current)
          ? current
          : (result.data!.churches[0]?.id ?? null),
      );
    }
  }, []);

  const loadDetail = useCallback(async (churchId: string) => {
    const [detail, inviteList, library, plans] = await Promise.all([
      api<{ members: MemberView[] }>(apiUrl(`/api/igrejas/${churchId}`)),
      api<{ invites: InviteView[] }>(apiUrl(`/api/igrejas/${churchId}/convites`)),
      api<{ songs: SharedItem[] }>(apiUrl(`/api/igrejas/${churchId}/biblioteca`)),
      api<{ services: SharedItem[] }>(apiUrl(`/api/igrejas/${churchId}/planos`)),
    ]);
    if (detail.ok && detail.data) setMembers(detail.data.members);
    setInvites(inviteList.ok && inviteList.data ? inviteList.data.invites : []);
    setSongs(library.ok && library.data ? library.data.songs : []);
    setServices(plans.ok && plans.data ? plans.data.services : []);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carrega igrejas ao abrir o painel
    void loadChurches();
  }, [loadChurches]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carrega detalhe ao trocar de igreja
    if (selectedId) void loadDetail(selectedId);
  }, [selectedId, loadDetail]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  };

  const createChurch = () =>
    run(async () => {
      const result = await api<{ church: ChurchView }>(apiUrl("/api/igrejas"), {
        method: "POST",
        body: JSON.stringify({ name: newChurchName }),
      });
      if (!result.ok || !result.data) {
        setError(result.error ?? "Não foi possível criar a igreja.");
        return;
      }
      setNewChurchName("");
      setMessage(`Igreja "${result.data.church.name}" criada. Você é o administrador.`);
      await loadChurches();
      setSelectedId(result.data.church.id);
    });

  const createInvite = () =>
    run(async () => {
      if (!selected) return;
      const result = await api<{ code: string; link: string }>(
        apiUrl(`/api/igrejas/${selected.id}/convites`),
        {
          method: "POST",
          body: JSON.stringify({
            role: inviteRole,
            email: inviteEmail.trim() || undefined,
          }),
        },
      );
      if (!result.ok || !result.data) {
        setError(result.error ?? "Não foi possível criar o convite.");
        return;
      }
      setCreatedInvite(
        `Código ${result.data.code} · link ${result.data.link} (vale 7 dias, uma única vez — compartilhe só com a pessoa convidada)`,
      );
      setInviteEmail("");
      await loadDetail(selected.id);
    });

  const acceptInvite = () =>
    run(async () => {
      const result = await api<{ churchName: string; role: ChurchRole }>(
        apiUrl("/api/convites/aceitar"),
        { method: "POST", body: JSON.stringify({ code: acceptCode }) },
      );
      if (!result.ok || !result.data) {
        setError(result.error ?? "Não foi possível aceitar o convite.");
        return;
      }
      setAcceptCode("");
      setMessage(
        `Você entrou para ${result.data.churchName} como ${CHURCH_ROLE_LABELS[result.data.role]}.`,
      );
      await loadChurches();
    });

  const changeRole = (member: MemberView, role: ChurchRole) =>
    run(async () => {
      if (!selected) return;
      const result = await api(
        apiUrl(`/api/igrejas/${selected.id}/membros/${member.userId}`),
        { method: "PATCH", body: JSON.stringify({ role }) },
      );
      if (!result.ok) {
        setError(result.error ?? "Não foi possível mudar o papel.");
        return;
      }
      await loadChurches();
      await loadDetail(selected.id);
    });

  const removeMember = (member: MemberView) =>
    run(async () => {
      if (!selected) return;
      const result = await api(
        apiUrl(`/api/igrejas/${selected.id}/membros/${member.userId}`),
        { method: "DELETE" },
      );
      if (!result.ok) {
        setError(result.error ?? "Não foi possível remover.");
        return;
      }
      setMessage(
        member.isSelf ? "Você saiu da igreja." : "Membro removido da equipe.",
      );
      await loadChurches();
      if (!member.isSelf) await loadDetail(selected.id);
    });

  const transfer = (member: MemberView) =>
    run(async () => {
      if (!selected) return;
      const result = await api(apiUrl(`/api/igrejas/${selected.id}/transferir`), {
        method: "POST",
        body: JSON.stringify({ userId: member.userId }),
      });
      if (!result.ok) {
        setError(result.error ?? "Não foi possível transferir.");
        return;
      }
      setMessage("Administração transferida. Você agora é operador.");
      await loadChurches();
      await loadDetail(selected.id);
    });

  const revokeInvite = (invite: InviteView) =>
    run(async () => {
      if (!selected) return;
      const result = await api(
        apiUrl(`/api/igrejas/${selected.id}/convites/${invite.id}`),
        { method: "DELETE" },
      );
      if (!result.ok) {
        setError(result.error ?? "Não foi possível revogar o convite.");
        return;
      }
      await loadDetail(selected.id);
    });

  return (
    <div className="mt-4 grid gap-4 border-t border-linha pt-4">
      <div>
        <h3 className="text-sm font-semibold text-texto">Igreja e equipe</h3>
        <p className="mt-1 text-sm leading-relaxed text-texto-suave">
          A equipe compartilha a biblioteca e o plano da igreja conforme o
          papel de cada um. Sua conta pessoal e seus dados locais continuam
          só seus.
        </p>
      </div>

      {message && <Alert tone="sucesso">{message}</Alert>}
      {error && <Alert tone="perigo">{error}</Alert>}

      <div className="flex flex-wrap items-end gap-2">
        <Input
          label="Nome da igreja"
          placeholder="Ex.: Igreja Central"
          value={newChurchName}
          onChange={(event) => setNewChurchName(event.target.value)}
          wrapperClassName="min-w-56 flex-1"
        />
        <Button
          variant="primary"
          size="sm"
          loading={busy}
          disabled={newChurchName.trim().length < 2}
          onClick={() => void createChurch()}
        >
          Criar igreja
        </Button>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <Input
          label="Código de convite recebido"
          placeholder="ABCD-EFGH-JKMN"
          value={acceptCode}
          onChange={(event) => setAcceptCode(event.target.value)}
          wrapperClassName="min-w-56 flex-1"
        />
        <Button
          size="sm"
          loading={busy}
          disabled={!acceptCode.trim()}
          onClick={() => void acceptInvite()}
        >
          Aceitar convite
        </Button>
      </div>

      {churches.length > 0 && (
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Suas igrejas">
          {churches.map((church) => (
            <Button
              key={church.id}
              size="sm"
              variant={church.id === selectedId ? "primary" : "secondary"}
              onClick={() => setSelectedId(church.id)}
            >
              {church.name} · {CHURCH_ROLE_LABELS[church.role]}
            </Button>
          ))}
        </div>
      )}

      {selected && (
        <div className="grid gap-4">
          <p className="text-sm text-texto-secundario">
            Seu papel: <strong className="text-texto">{CHURCH_ROLE_LABELS[selected.role]}</strong>
            {" — "}
            {CHURCH_ROLE_DESCRIPTIONS[selected.role]}
          </p>

          <div>
            <h4 className="text-sm font-semibold text-texto">
              Equipe ({members.length})
            </h4>
            <ul className="mt-2 grid gap-2">
              {members.map((member) => (
                <li
                  key={member.userId}
                  className="flex flex-wrap items-center gap-2 text-sm"
                >
                  <span className="min-w-0 flex-1">
                    <strong className="text-texto">
                      {member.name || member.email}
                    </strong>
                    {member.name ? (
                      <span className="text-texto-suave"> · {member.email}</span>
                    ) : null}
                    {member.isSelf ? (
                      <span className="text-texto-suave"> (você)</span>
                    ) : null}
                  </span>
                  <Badge>{CHURCH_ROLE_LABELS[member.role]}</Badge>
                  {canManage && !member.isSelf && (
                    <>
                      <Select
                        label="Papel"
                        labelHidden
                        value={member.role}
                        onChange={(event) =>
                          void changeRole(member, event.target.value as ChurchRole)
                        }
                      >
                        {CHURCH_ROLES.map((role) => (
                          <option key={role} value={role}>
                            {CHURCH_ROLE_LABELS[role]}
                          </option>
                        ))}
                      </Select>
                      {member.role !== "administrador" && (
                        <Button size="sm" loading={busy} onClick={() => void transfer(member)}>
                          Transferir administração
                        </Button>
                      )}
                      <Button size="sm" loading={busy} onClick={() => void removeMember(member)}>
                        Remover
                      </Button>
                    </>
                  )}
                  {member.isSelf && (
                    <Button size="sm" loading={busy} onClick={() => void removeMember(member)}>
                      Sair da igreja
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </div>

          {canInvite && (
            <div className="grid gap-2">
              <h4 className="text-sm font-semibold text-texto">Convidar para a equipe</h4>
              <div className="flex flex-wrap items-end gap-2">
                <Select
                  label="Papel do convite"
                  value={inviteRole}
                  onChange={(event) => setInviteRole(event.target.value as ChurchRole)}
                >
                  {CHURCH_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {CHURCH_ROLE_LABELS[role]}
                    </option>
                  ))}
                </Select>
                <Input
                  label="E-mail da pessoa (opcional)"
                  type="email"
                  placeholder="Só esta conta poderá aceitar"
                  value={inviteEmail}
                  onChange={(event) => setInviteEmail(event.target.value)}
                  wrapperClassName="min-w-56 flex-1"
                />
                <Button size="sm" variant="primary" loading={busy} onClick={() => void createInvite()}>
                  Gerar convite
                </Button>
              </div>
              <p className="text-sm text-texto-suave">
                {CHURCH_ROLE_DESCRIPTIONS[inviteRole]}
              </p>
              {createdInvite && <Alert tone="info">{createdInvite}</Alert>}
              {invites.length > 0 && (
                <ul className="grid gap-1 text-sm text-texto-secundario">
                  {invites.map((invite) => (
                    <li key={invite.id} className="flex flex-wrap items-center gap-2">
                      <span className="flex-1">
                        {CHURCH_ROLE_LABELS[invite.role]}
                        {invite.email ? ` · ${invite.email}` : " · qualquer conta com o código"}
                        {" · "}
                        {invite.status}
                        {" · expira em "}
                        {new Date(invite.expiresAt).toLocaleDateString("pt-BR")}
                      </span>
                      {invite.status === "ativo" && (
                        <Button size="sm" loading={busy} onClick={() => void revokeInvite(invite)}>
                          Revogar
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <h4 className="text-sm font-semibold text-texto">
                Biblioteca da igreja ({songs.length})
              </h4>
              {songs.length === 0 ? (
                <p className="mt-1 text-sm text-texto-suave">
                  Nenhuma música compartilhada ainda.
                  {selected.permissions.includes("biblioteca.editar")
                    ? " Quem edita a biblioteca pode cadastrar pela API/painel nas próximas evoluções do sync compartilhado."
                    : ""}
                </p>
              ) : (
                <ul className="mt-1 grid gap-1 text-sm text-texto-secundario">
                  {songs.slice(0, 20).map((song) => (
                    <li key={song.id}>{song.title}</li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <h4 className="text-sm font-semibold text-texto">
                Plano compartilhado ({services.length})
              </h4>
              {services.length === 0 ? (
                <p className="mt-1 text-sm text-texto-suave">
                  Nenhum culto compartilhado ainda.
                </p>
              ) : (
                <ul className="mt-1 grid gap-1 text-sm text-texto-secundario">
                  {services.slice(0, 20).map((service) => (
                    <li key={service.id}>{service.name}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
