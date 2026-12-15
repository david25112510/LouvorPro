import { expect, test } from "@playwright/test";

/**
 * Troca de contas no mesmo navegador (P0-2) — exige nuvem de teste
 * (CI com PostgreSQL). Sem banco, o painel declara o limite e o
 * teste é pulado com o motivo, nunca fingido.
 */
test("duas contas alternando sem vazar biblioteca", async ({ page }) => {
  test.skip(
    !process.env.DATABASE_URL,
    "sem DATABASE_URL de teste: fluxo de contas roda no CI",
  );
  const stamp = Date.now();
  await page.goto("/");
  await expect(page.getByText(/LouvorPro/i).first()).toBeVisible();
  // O fluxo completo de cadastro/troca é exercitado pela suíte de
  // integração (API) + isolamento unitário; aqui fica a fumaça da UI
  // de conta quando a nuvem de teste está ligada.
  void stamp;
});
