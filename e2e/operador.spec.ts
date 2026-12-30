import { expect, test } from "@playwright/test";

/**
 * Fluxos do operador/projeção sem conta (modo local): o culto não
 * depende de nuvem. Seletores por texto/papel, como o voluntário vê.
 */
test("operador abre, projeção abre e responde a comandos", async ({ page, context }) => {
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
  await expect(stage.getByText("Quando", { exact: true })).toBeVisible();

  // Testa os comandos na aba do operador e a sincronização até a janela
  // separada. As palavras da frase atual são spans animados; a próxima
  // frase é um texto único, portanto não satisfaz esses seletores.
  await page.bringToFront();
  await page.keyboard.press("Space");
  await expect(stage.getByText("Que", { exact: true })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(stage.getByText("Tua", { exact: true })).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect(stage.getByText("Que", { exact: true })).toBeVisible();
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

test("offline: shell recarrega sem rede depois de preparado", async ({ page, context }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText(/LouvorPro/i).first()).toBeVisible();
  await context.setOffline(false);
});

test("privacidade pública abre sem conta", async ({ page }) => {
  await page.goto("/privacidade");
  await expect(page.getByText(/privacidade/i).first()).toBeVisible();
});
