import { expect, test } from "@playwright/test";

/** Fixtures expressly marked as test text; no translations bundled/downloaded. */
function translation(name: string, marker: string, count: number) {
  return Buffer.from(JSON.stringify({
    formato: "louvorpro-biblia", versao: 1, nome: name,
    idioma: "pt-BR", credito: `Crédito fixture ${marker}`, licenca: "Fixture de teste",
    livros: { jo: [Array.from({ length: count }, (_, i) => `Amostra ${marker} ${i + 1} fim.`)] },
  }));
}

test("Bíblia: importa versões, navega sem alterar a projeção e recupera após recarga", async ({ page, context }) => {
  await page.goto("/");
  const openBible = async () => {
    await expect(page.getByText(/LouvorPro/i).first()).toBeVisible();
    await page.keyboard.press("Control+k");
    // A navegação de abas é usada no workspace compacto; mantém o teste
    // compatível com o painel já visível em instalações anteriores.
    const tab = page.getByRole("tab", { name: "Bíblia", exact: true });
    if (await tab.count()) await tab.click();
    await expect(page.getByText("Bíblia na tela", { exact: true })).toBeVisible();
  };
  await expect(page.getByText(/LouvorPro/i).first()).toBeVisible();
  await openBible();
  const translations = page.getByText("Traduções", { exact: true });
  await translations.click();
  await page.getByLabel("Tenho licença ou autorização para usar este texto.").check();
  const file = page.getByLabel("Arquivo JSON da tradução");
  const version = page.getByLabel("Versão da Bíblia");
  const chapter = page.getByLabel("Capítulo", { exact: true });
  const verse = page.getByLabel("Versículo", { exact: true });
  const projection = await context.newPage();
  await projection.goto("/projecao");
  const output = projection.locator('[data-output-role="main"]');
  await expect(output).toBeVisible();

  await file.setInputFiles({ name: "fixture-a.json", mimeType: "application/json", buffer: translation("Fixture A", "A", 25) });
  await expect(version).toHaveValue("importada-fixture-a");
  await expect(chapter).toHaveValue("1");
  await verse.selectOption("1");
  await page.getByRole("button", { name: "Projetar seleção", exact: true }).click();
  await expect(output.getByText("Amostra A 1 fim.", { exact: false })).toBeVisible();

  await verse.selectOption("2");
  await page.getByRole("button", { name: "Abrir na prévia", exact: true }).click();
  await expect(page.getByText("Amostra A 2 fim.", { exact: false }).first()).toBeVisible();
  await expect(output.getByText("Amostra A 1 fim.", { exact: false })).toBeVisible();
  await expect(output.getByText("Amostra A 2 fim.", { exact: false })).toHaveCount(0);
  await page.getByText("Ler capítulo", { exact: true }).click();
  await page.getByRole("button", { name: "Abrir capítulo selecionado" }).click();
  await expect(page.getByRole("button", { name: "Projetar João 1:12", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Projetar João 1:13", exact: true })).toHaveCount(0);
  const reading = page.locator("details").filter({ has: page.getByText("Ler capítulo", { exact: true }) });
  await reading.getByRole("button", { name: "Próxima", exact: true }).click();
  await expect(page.getByRole("button", { name: "Projetar João 1:13", exact: true })).toBeVisible();
  await reading.locator("ol").hover();
  await page.mouse.wheel(0, 500);
  await expect(output.getByText("Amostra A 1 fim.", { exact: false })).toBeVisible();

  await file.setInputFiles({ name: "fixture-b.json", mimeType: "application/json", buffer: translation("Fixture B", "B", 1) });
  await expect(version).toHaveValue("importada-fixture-b");
  await expect(output.getByText("Amostra A 1 fim.", { exact: false })).toBeVisible();
  await verse.selectOption("1");
  await page.getByRole("button", { name: "Projetar seleção", exact: true }).click();
  await expect(output.getByText("Amostra B 1 fim.", { exact: false })).toBeVisible();
  await expect(output.getByText("Crédito fixture B", { exact: false })).toBeVisible();

  await page.reload();
  await openBible();
  await expect(version.locator('option[value="blivre"]')).toHaveCount(1);
  await expect(version.locator('option[value="importada-fixture-a"]')).toHaveCount(1);
  await expect(version.locator('option[value="importada-fixture-b"]')).toHaveCount(1);
  await version.selectOption("importada-fixture-a");
  await verse.selectOption("2");
  await page.getByRole("button", { name: "Projetar seleção", exact: true }).click();
  await expect(output.getByText("Amostra A 2 fim.", { exact: false })).toBeVisible();
  // v2 stores the text in IndexedDB rather than duplicating large JSON in localStorage.
  expect(await page.evaluate(() => localStorage.getItem("louvorpro.bible-translations.v2"))).toBeNull();
});
