import { expect, test } from "@playwright/test";

/**
 * Fluxos do operador/projeção sem conta (modo local): o culto não
 * depende de nuvem. Seletores por texto/papel, como o voluntário vê.
 */
test("operador abre, projeção abre e responde a comandos", async ({ page, context }) => {
  // Mesmo com o antigo avanço automático salvo, a sessão começa manual.
  // O metrônomo rápido emitiria dois compassos antes da verificação.
  await page.addInitScript(() => {
    localStorage.setItem("louvorpro.settings.v1", JSON.stringify({
      bpm: 240,
      pulseMode: "demo",
      audio: { beatsPerBar: 2, autoAdvanceBars: 1, autoAdvanceEnabled: true },
    }));
  });
  await page.goto("/");
  await expect(page.getByText(/LouvorPro/i).first()).toBeVisible();

  // A biblioteca local nasce com a música de exemplo original do app.
  const preview = page.getByRole("region", { name: "Pré-visualização" });
  await expect(
    preview.getByRole("button", { name: /Quando a noite tentou me convencer/i }),
  ).toHaveAttribute("aria-current", "true");

  const projection = await context.newPage();
  await projection.goto("/projecao");
  // O OutputWindow preenche a viewport com position: fixed; o body pode
  // ter altura zero mesmo com o telão visível. Exigimos o Stage real,
  // não a caixa do body nem a tela de recuperação de erro.
  const stage = projection.locator('[data-output-role="main"]');
  await expect(stage).toBeVisible();
  const currentPhrase = stage.locator("[data-current-phrase]");
  const stageMonitor = await context.newPage();
  await stageMonitor.goto("/projecao/palco");
  const monitorPhrase = stageMonitor.locator('[data-output-role="stage"] [data-stage-current-phrase]');
  await expect(monitorPhrase).toHaveText("Quando a noite tentou me convencer");
  await expect(currentPhrase).toBeVisible();
  await expect(currentPhrase).toHaveText("Quando a noite tentou me convencer");
  await expect(currentPhrase.locator("span")).toHaveCount(0);
  await expect(currentPhrase).toHaveCSS("opacity", "1");
  // A frase não muda por tempo nem por batidas sem opt-in nesta sessão.
  await page.bringToFront();
  await page.waitForTimeout(1600);
  await expect(currentPhrase).toHaveText("Quando a noite tentou me convencer");
  await expect(monitorPhrase).toHaveText("Quando a noite tentou me convencer");

  // Testa comandos na aba do operador e sincronização até o telão.
  await page.keyboard.press("Space");
  await expect(currentPhrase).toHaveText("Que o silêncio era o meu lugar");
  await expect(monitorPhrase).toHaveText("Que o silêncio era o meu lugar");
  await page.keyboard.press("ArrowRight");
  await expect(currentPhrase).toHaveText("Tua voz atravessou a escuridão");
  await expect(monitorPhrase).toHaveText("Tua voz atravessou a escuridão");
  await page.keyboard.press("ArrowLeft");
  await expect(currentPhrase).toHaveText("Que o silêncio era o meu lugar");
  await expect(monitorPhrase).toHaveText("Que o silêncio era o meu lugar");
});

test("saídas de projeção abrem (palco, transmissão, celular)", async ({ page }) => {
  for (const [route, role] of [
    ["/projecao/palco", "stage"],
    ["/projecao/transmissao", "stream"],
    ["/projecao/celular", "mobile"],
  ] as const) {
    await page.goto(route);
    await expect(page.locator(`[data-output-role="${role}"]`)).toBeVisible();
  }

  await page.goto("/remoto");
  await expect(
    page.getByRole("heading", { name: "LouvorPro Remoto" }),
  ).toBeVisible();
});

test("edita tema de fábrica com prévia isolada, salva e restaura sem trocar id", async ({ page, context }) => {
  await page.goto("/");
  const projection = await context.newPage();
  await projection.goto("/projecao");
  const projected = projection.locator('[data-output-role="main"] [data-current-phrase]');
  await expect(projected).toHaveText("Quando a noite tentou me convencer");
  await expect(projected).toHaveCSS("color", "rgb(255, 255, 255)");

  await page.getByRole("tab", { name: "Músicas" }).click();
  await page.getByRole("button", { name: "Abrir estúdio de temas" }).click();
  const name = page.getByLabel("Nome do tema");
  await expect(name).toBeVisible();
  const originalName = await name.inputValue();
  await name.fill("Tema da igreja editado");
  await page.getByLabel("Cor do texto (hexadecimal)").fill("#abcdef");
  await name.focus();
  await page.getByLabel("Animação de entrada do slide").selectOption("fade");
  await page.getByLabel("Duração da entrada do slide").fill("250");
  const preview = page.locator("[data-current-phrase]");
  await expect(preview).toHaveCSS("color", "rgb(171, 205, 239)");
  await page.getByRole("button", { name: "Repetir animação" }).click();
  await expect(preview.locator("..")).toHaveClass(/stage-transition-fade/);
  await expect(preview.locator("..")).toHaveCSS("animation-duration", "0.25s");
  await expect(projected).toHaveCSS("color", "rgb(255, 255, 255)");

  await page.getByRole("button", { name: "Salvar tema", exact: true }).click();
  await expect(projected).toHaveCSS("color", "rgb(171, 205, 239)");
  await page.reload();
  await page.getByRole("tab", { name: "Músicas" }).click();
  await page.getByRole("button", { name: "Abrir estúdio de temas" }).click();
  await expect(page.getByLabel("Nome do tema")).toHaveValue("Tema da igreja editado");
  await expect(page.getByLabel("Animação de entrada do slide")).toHaveValue("fade");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Restaurar original de fábrica" }).click();
  await expect(page.getByLabel("Nome do tema")).toHaveValue(originalName);
  await expect(projected).toHaveCSS("color", "rgb(255, 255, 255)");
});

test("offline: shell recarrega sem rede depois de preparado", async ({ page, context }) => {
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker?.controller))).toBe(true);
  await page.getByRole("tab", { name: "Conta e sincronização", exact: true }).click();
  await page.getByRole("button", { name: "Preparar para offline" }).click();
  await expect(page.getByText("Pronto: app e Bíblia guardados para abrir sem internet.", { exact: true })).toBeVisible({ timeout: 40_000 });
  await context.setOffline(true);
  try {
    await page.reload();
    await expect(page.getByTestId("operator-desk")).toBeVisible();
    await expect(page.getByRole("region", { name: "Pré-visualização" })).toBeVisible();
  } finally {
    await context.setOffline(false);
  }
});

test("privacidade pública abre sem conta", async ({ page }) => {
  await page.goto("/privacidade");
  await expect(page.getByText(/privacidade/i).first()).toBeVisible();
});
