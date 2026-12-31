import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  apiUrlFor,
  chooseOutputMonitor,
  cloudAvailability,
  DESKTOP_GLOBAL_SHORTCUTS,
  DESKTOP_OUTPUT_LABELS,
  desktopOutputLabel,
  desktopOutputRoute,
  desktopWindowOptions,
  globalShortcutsEnabledFromPref,
  isDesktopWindow,
  monitorGeometry,
  monitorsToScreens,
  normalizeApiBase,
  OPERATOR_WINDOW_LABEL,
  outputRoleFromDesktopLabel,
  type DesktopMonitor,
} from "../lib/desktop";
import { OUTPUT_ROLES, OUTPUT_ROUTES } from "../lib/outputs";
import { DEFAULT_SHORTCUTS } from "../lib/operator";

/**
 * Fase 20 — aplicativo Windows com Tauri (decisão D29).
 * Lógica pura do desktop + consistência da casca nativa
 * (tauri.conf.json, capabilities, Cargo.toml, .gitignore): versão
 * alinhada, permissões mínimas por janela, CSP restritiva e
 * identifier estável. Compilar o instalador exige Windows/Rust e
 * não roda aqui — estes testes guardam o que dá para guardar sem
 * compilar; a homologação real está em docs/DESKTOP.md.
 */

// ---- detecção da casca ----

test("detecção do desktop: só a janela com __TAURI_INTERNALS__", () => {
  assert.equal(isDesktopWindow({ __TAURI_INTERNALS__: {} }), true);
  assert.equal(isDesktopWindow({}), false);
  assert.equal(isDesktopWindow(null), false);
  assert.equal(isDesktopWindow(undefined), false);
  assert.equal(isDesktopWindow("tauri"), false);
});

// ---- janelas das saídas ----

test("cada saída tem rótulo nativo projecao-* e a rota de sempre", () => {
  for (const role of OUTPUT_ROLES) {
    assert.equal(desktopOutputLabel(role), `projecao-${role}`);
    assert.equal(desktopOutputRoute(role), OUTPUT_ROUTES[role]);
    assert.equal(outputRoleFromDesktopLabel(desktopOutputLabel(role)), role);
  }
  assert.equal(outputRoleFromDesktopLabel("main"), null);
  assert.equal(outputRoleFromDesktopLabel("qualquer"), null);
  assert.equal(outputRoleFromDesktopLabel(null), null);
  // Rótulos únicos e diferentes do operador.
  const labels = new Set(Object.values(DESKTOP_OUTPUT_LABELS));
  assert.equal(labels.size, OUTPUT_ROLES.length);
  assert.equal(labels.has(OPERATOR_WINDOW_LABEL), false);
});

test("opções da janela nativa: geometria lembrada, monitor ou padrão", () => {
  const remembered = desktopWindowOptions({
    role: "main",
    geometry: { x: 1920, y: 0, width: 1920, height: 1080 },
    fullscreen: true,
  });
  assert.equal(remembered.label, "projecao-main");
  assert.equal(remembered.url, "/projecao");
  assert.equal(remembered.x, 1920);
  assert.equal(remembered.fullscreen, true);

  const fallback = desktopWindowOptions({ role: "mobile" });
  assert.equal(fallback.url, "/projecao/celular");
  assert.equal(fallback.x, undefined);
  assert.equal(fallback.fullscreen, false);
  assert.ok(fallback.width > 0 && fallback.height > 0);
});

// ---- monitores ----

const primary: DesktopMonitor = {
  name: "Monitor do operador",
  position: { x: 0, y: 0 },
  size: { width: 1920, height: 1080 },
  scaleFactor: 1,
  isPrimary: true,
};
const projector: DesktopMonitor = {
  name: "Projetor",
  position: { x: 1920, y: 0 },
  size: { width: 3840, height: 2160 },
  scaleFactor: 2,
  isPrimary: false,
};

test("geometria do monitor converte pixel físico para lógico", () => {
  assert.deepEqual(monitorGeometry(projector), {
    x: 960,
    y: 0,
    width: 1920,
    height: 1080,
  });
  assert.equal(monitorGeometry(null), null);
  assert.equal(
    monitorGeometry({ ...primary, size: { width: 0, height: 0 } }),
    null,
  );
  // Escala inválida não quebra: trata como 1.
  assert.equal(
    monitorGeometry({ ...primary, scaleFactor: 0 })?.width,
    1920,
  );
});

test("escolha de monitor: pedido explícito, senão o não-principal", () => {
  assert.equal(chooseOutputMonitor([primary, projector]), projector);
  assert.equal(
    chooseOutputMonitor([primary, projector], "Monitor do operador"),
    primary,
  );
  assert.equal(chooseOutputMonitor([primary]), primary);
  assert.equal(chooseOutputMonitor([]), null);
  // Nome pedido que sumiu (projetor desligado) cai no não-principal.
  assert.equal(
    chooseOutputMonitor([primary, projector], "TV da sala"),
    projector,
  );
});

test("monitores viram ScreenInfo para o painel de saídas", () => {
  const screens = monitorsToScreens([primary, projector]);
  assert.equal(screens.length, 2);
  assert.equal(screens[0].isPrimary, true);
  assert.equal(screens[1].label, "Projetor");
  assert.equal(screens[1].width, 1920);
  assert.deepEqual(monitorsToScreens([]), []);
});

// ---- API remota / degradação honesta ----

test("base da API: só http(s) sem credencial, sem barra final", () => {
  assert.equal(
    normalizeApiBase("https://louvorpro.exemplo.org/"),
    "https://louvorpro.exemplo.org",
  );
  assert.equal(normalizeApiBase(""), null);
  assert.equal(normalizeApiBase(undefined), null);
  assert.equal(normalizeApiBase("javascript:alert(1)"), null);
  assert.equal(normalizeApiBase("https://user:senha@exemplo.org"), null);
  assert.equal(normalizeApiBase("não é url"), null);
});

test("apiUrl: relativa na web, absoluta com base configurada", () => {
  assert.equal(apiUrlFor("/api/state", null), "/api/state");
  assert.equal(
    apiUrlFor("/api/state", "https://louvorpro.exemplo.org"),
    "https://louvorpro.exemplo.org/api/state",
  );
});

test("nuvem: web tenta sempre; desktop sem base declara modo local", () => {
  assert.deepEqual(cloudAvailability({ desktop: false, apiBase: null }), {
    available: true,
    reason: "web",
  });
  assert.deepEqual(
    cloudAvailability({
      desktop: true,
      apiBase: "https://louvorpro.exemplo.org",
    }),
    { available: true, reason: "api-remota" },
  );
  assert.deepEqual(cloudAvailability({ desktop: true, apiBase: null }), {
    available: false,
    reason: "desktop-sem-api",
  });
});

// ---- atalhos globais ----

test("atalhos globais: opt-in desligado por padrão, sem conflito", () => {
  assert.equal(globalShortcutsEnabledFromPref("1"), true);
  assert.equal(globalShortcutsEnabledFromPref("0"), false);
  assert.equal(globalShortcutsEnabledFromPref(null), false);
  assert.equal(globalShortcutsEnabledFromPref("sim"), false);

  const accelerators = DESKTOP_GLOBAL_SHORTCUTS.map(
    (shortcut) => shortcut.accelerator,
  );
  assert.equal(new Set(accelerators).size, accelerators.length);
  for (const accelerator of accelerators) {
    // Todos com Ctrl+Alt: os atalhos do operador são teclas sem
    // modificador (e Ctrl+K é da Bíblia) — nenhum conflito.
    assert.ok(accelerator.startsWith("CommandOrControl+Alt+"), accelerator);
    const key = accelerator.split("+").pop() ?? "";
    assert.equal(
      Object.values(DEFAULT_SHORTCUTS).includes(
        key === "P" ? "KeyP" : key === "E" ? "KeyE" : key,
      ) && !accelerator.includes("Alt"),
      false,
    );
  }
});

// ---- consistência da casca nativa (arquivos) ----

function readJson(path: string): Record<string, unknown> {
  return JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
}

test("versão alinhada: package.json × tauri.conf.json × Cargo.toml", () => {
  const pkg = readJson("package.json");
  const conf = readJson("src-tauri/tauri.conf.json");
  const cargo = readFileSync("src-tauri/Cargo.toml", "utf8");
  const cargoVersion = cargo.match(/^version = "([^"]+)"/m)?.[1];
  assert.equal(conf.version, pkg.version);
  assert.equal(cargoVersion, pkg.version);
});

test("tauri.conf.json: identidade, front estático e instalador", () => {
  const conf = readJson("src-tauri/tauri.conf.json");
  assert.equal(conf.productName, "LouvorPro");
  // Identifier estável em reverse-DNS (trocar orfana os dados locais).
  assert.match(String(conf.identifier), /^[a-z][a-z0-9]*(\.[a-z][a-z0-9-]*)+$/);
  assert.notEqual(conf.identifier, "com.tauri.dev");

  const build = conf.build as Record<string, unknown>;
  assert.equal(build.frontendDist, "../out");
  assert.equal(build.beforeBuildCommand, "npm run desktop:front");

  const app = conf.app as Record<string, unknown>;
  const windows = app.windows as Array<Record<string, unknown>>;
  assert.equal(windows.length, 1);
  assert.equal(windows[0].label, OPERATOR_WINDOW_LABEL);
  assert.ok(Number(windows[0].minWidth) >= 800);
  assert.ok(Number(windows[0].minHeight) >= 480);

  const bundle = conf.bundle as Record<string, unknown>;
  assert.deepEqual(bundle.targets, ["nsis", "msi"]);
  const windowsBundle = bundle.windows as Record<string, unknown>;
  const nsis = windowsBundle.nsis as Record<string, unknown>;
  // Instala por usuário: sem pedir senha de administrador na igreja.
  assert.equal(nsis.installMode, "currentUser");
  assert.deepEqual(nsis.languages, ["PortugueseBR"]);
  const webview = windowsBundle.webviewInstallMode as Record<string, unknown>;
  assert.equal(webview.type, "downloadBootstrapper");
  const icons = bundle.icon as string[];
  assert.ok(icons.includes("icons/icon.ico"));
});

test("CSP do desktop: restritiva, com ipc e sem curinga de rede", () => {
  const conf = readJson("src-tauri/tauri.conf.json");
  const security = (conf.app as Record<string, unknown>).security as Record<
    string,
    unknown
  >;
  const csp = String(security.csp);
  assert.ok(csp.includes("default-src 'self'"));
  assert.ok(csp.includes("object-src 'none'"));
  assert.ok(!csp.includes("'unsafe-eval'"));
  const connect = csp
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("connect-src"));
  assert.ok(connect, "connect-src presente");
  // Própria origem, canal ipc do Tauri e os dois hosts nomeados da
  // busca online (Vagalume e LRCLIB, D32): nenhuma outra API remota
  // entra sem ser nomeada aqui (docs/DESKTOP.md).
  assert.ok(connect.includes("ipc:"));
  assert.ok(connect.includes("https://api.vagalume.com.br"));
  assert.ok(connect.includes("https://lrclib.net"));
  assert.ok(
    !connect
      .replace("https://api.vagalume.com.br", "")
      .replace("https://lrclib.net", "")
      .includes("https:"),
  );
  assert.ok(!connect.includes("*"));
});

test("capabilities: projeção sem poder, operador com o mínimo", () => {
  const operator = readJson("src-tauri/capabilities/default.json");
  const projection = readJson("src-tauri/capabilities/projecao.json");
  assert.deepEqual(operator.windows, [OPERATOR_WINDOW_LABEL]);
  assert.deepEqual(projection.windows, ["projecao-*"]);

  const operatorPerms = operator.permissions as string[];
  const projectionPerms = projection.permissions as string[];

  // A tela da congregação só conversa pelo canal de eventos.
  assert.deepEqual(
    [...projectionPerms].sort(),
    [
      "core:event:allow-emit",
      "core:event:allow-listen",
      "core:event:allow-unlisten",
    ],
  );
  for (const forbidden of ["dialog:", "fs:", "global-shortcut:", "shell"]) {
    assert.ok(
      projectionPerms.every((perm) => !perm.includes(forbidden)),
      `projeção não pode ter ${forbidden}`,
    );
  }

  // Operador: o necessário e nada de shell/rede livre.
  for (const needed of [
    "core:webview:allow-create-webview-window",
    "core:window:allow-set-fullscreen",
    "dialog:allow-open",
    "dialog:allow-save",
    "fs:allow-read-text-file",
    "fs:allow-stat",
    "fs:allow-write-text-file",
    "global-shortcut:allow-register",
  ]) {
    assert.ok(operatorPerms.includes(needed), `operador precisa de ${needed}`);
  }
  assert.ok(operatorPerms.every((perm) => !perm.includes("shell")));
  assert.ok(
    operatorPerms.every(
      (perm) => !perm.startsWith("fs:") || ["fs:allow-read-text-file", "fs:allow-write-text-file", "fs:allow-stat"].includes(perm),
    ),
    "fs só texto e tamanho do arquivo escolhido (backup/importação), sem acesso livre ao disco",
  );
});

test("scripts desktop e gitignore dos artefatos", () => {
  const pkg = readJson("package.json");
  const scripts = pkg.scripts as Record<string, string>;
  assert.ok(scripts["desktop:front"].includes("desktop-front"));
  assert.ok(scripts["desktop:icons"].includes("tauri icon"));
  assert.ok(scripts["desktop:dev"].includes("tauri dev"));
  // desktop:build encadeia ícones (gerados, fora do git) + tauri build,
  // que por sua vez roda o front estático via beforeBuildCommand.
  assert.ok(scripts["desktop:build"].includes("desktop:icons"));
  assert.ok(scripts["desktop:build"].includes("tauri build"));

  const gitignore = readFileSync(".gitignore", "utf8");
  for (const entry of [
    "out/",
    ".desktop-front/",
    "src-tauri/target/",
    "src-tauri/icons/",
  ]) {
    assert.ok(gitignore.includes(entry), `.gitignore cobre ${entry}`);
  }
});

test("build desktop é opt-in por ambiente; web não muda", () => {
  const config = readFileSync("next.config.ts", "utf8");
  assert.ok(config.includes('process.env.LOUVORPRO_DESKTOP === "1"'));
  assert.ok(config.includes('output: "export"'));
  // Headers de segurança continuam existindo para a web.
  assert.ok(config.includes("securityHeadersFor"));

  const front = readFileSync("scripts/desktop-front.mjs", "utf8");
  // A cópia temporária exclui servidor e segredo, sempre.
  assert.ok(front.includes('join("app", "api")'));
  assert.ok(front.includes('"proxy.ts"'));
  assert.ok(front.includes('base.startsWith(".env")'));
});

test("adaptador desktop: import dinâmico, sem custo na web", () => {
  const adapter = readFileSync("lib/platform/desktop.ts", "utf8");
  // Nenhum import estático do Tauri (só dinâmico dentro das funções).
  assert.ok(!/^import .*@tauri-apps/m.test(adapter));
  assert.ok(adapter.includes('import("@tauri-apps/api/webviewWindow")'));
  assert.ok(adapter.includes('import("@tauri-apps/plugin-dialog")'));

  const channel = readFileSync("lib/platform/channel.ts", "utf8");
  assert.ok(channel.includes("BroadcastChannel"));
  assert.ok(channel.includes('import("@tauri-apps/api/event")'));
});
