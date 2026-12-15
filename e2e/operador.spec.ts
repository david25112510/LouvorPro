import { expect, test } from "@playwright/test";

/**
 * Fluxos do operador/projeção sem conta (modo local): o culto não
 * depende de nuvem. Seletores por texto/papel, como o voluntário vê.
 */
test("operador abre, projeção abre e responde a comandos", async ({ page, context }) => {
  await page.goto("/");
  await expect(page.getByText(/LouvorPro/i).first()).toBeVisible();

  const projection = await context.newPage();
  await projection.goto("/projecao");
  await expect(projection.locator("body")).toBeVisible();

  // Teclas de comando do operador não quebram a tela.
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowLeft");
});

test("saídas de projeção abrem (palco, transmissão, celular)", async ({ page }) => {
  for (const route of ["/projecao/palco", "/projecao/transmissao", "/projecao/celular", "/remoto"]) {
    await page.goto(route);
    await expect(page.locator("body")).toBeVisible();
  }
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
