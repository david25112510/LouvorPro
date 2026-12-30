import { expect, test, type Page } from "@playwright/test";
import { serializeBackup } from "../lib/backup";
import { DEFAULT_SETTINGS } from "../lib/schemas";

const oldKey = "anterior@example.invalid";
const newKey = "nova@example.invalid";
const storageKey = "louvorpro.settings.v1";
async function storedPix(page: Page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}").church?.pixKey ?? "", storageKey);
}
async function confirmChange(page: Page, from: string, to: string, accept: boolean) {
  const dialog = page.waitForEvent("dialog").then(async (d) => {
    expect(d.message()).toContain(`A chave Pix muda de "${from}" para "${to}"`);
    if (accept) await d.accept(); else await d.dismiss();
  });
  return dialog;
}
test("a chave Pix só muda após confirmação explícita nos ajustes e ao restaurar", async ({ page }) => {
  await page.addInitScript(({ key, value }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ church: { pixKey: value } }));
  }, { key: storageKey, value: oldKey });
  await page.goto("/");
  await page.getByRole("tab", { name: "Ajustes", exact: true }).click();
  const input = page.getByLabel("Chave Pix da igreja");
  await expect(input).toHaveValue(oldKey);
  await input.fill(newKey);
  await expect(page.getByText(`A chave Pix muda de "${oldKey}" para "${newKey}"`, { exact: false })).toBeVisible();
  await expect.poll(() => storedPix(page)).toBe(oldKey);
  const save = page.getByRole("button", { name: "Salvar chave Pix" });
  await Promise.all([confirmChange(page, oldKey, newKey, false), save.click()]);
  await expect.poll(() => storedPix(page)).toBe(oldKey);
  await Promise.all([confirmChange(page, oldKey, newKey, true), save.click()]);
  await expect.poll(() => storedPix(page)).toBe(newKey);
  await expect(save).toHaveCount(0);
  // Remoção também pede confirmação.
  await input.fill("");
  await Promise.all([confirmChange(page, newKey, "(sem chave)", false), save.click()]);
  await expect.poll(() => storedPix(page)).toBe(newKey);
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await expect(input).toHaveValue(newKey);

  await page.getByRole("tab", { name: "Músicas", exact: true }).click();
  const backup = serializeBackup({ songs: [], setlist: [], services: [], activeServiceId: null,
    settings: { ...DEFAULT_SETTINGS, church: { pixKey: oldKey } } });
  await page.getByLabel("Arquivo de backup do LouvorPro").setInputFiles({ name: "teste.json", mimeType: "application/json", buffer: Buffer.from(backup) });
  await expect(page.getByText(/Pré-visualização — arquivo/)).toBeVisible();
  await expect(page.getByText(/A chave Pix muda de/)).toHaveCount(0); // mesclar mantém a chave
  await page.getByRole("radio", { name: /Substituir tudo/ }).check();
  await expect(page.getByText(`A chave Pix muda de "${newKey}" para "${oldKey}"`, { exact: false })).toBeVisible();
  const restore = page.getByRole("button", { name: "Substituir pelo backup" });
  await Promise.all([confirmChange(page, newKey, oldKey, false), restore.click()]);
  await expect.poll(() => storedPix(page)).toBe(newKey);
  await Promise.all([confirmChange(page, newKey, oldKey, true), restore.click()]);
  await expect.poll(() => storedPix(page)).toBe(oldKey);
  // Pontos locais passam pela mesma confirmação.
  await page.getByRole("button", { name: "Restaurar…", exact: true }).first().click();
  await page.getByRole("radio", { name: /Substituir tudo/ }).check();
  await expect(page.getByText(`A chave Pix muda de "${oldKey}" para "${newKey}"`, { exact: false })).toBeVisible();
  await Promise.all([confirmChange(page, oldKey, newKey, false), restore.click()]);
  await expect.poll(() => storedPix(page)).toBe(oldKey);
});

test("restaurar com a mesma chave não exige confirmação adicional", async ({ page }) => {
  await page.addInitScript(({ key, value }) => {
    localStorage.setItem(key, JSON.stringify({ church: { pixKey: value } }));
  }, { key: storageKey, value: oldKey });
  await page.goto("/");
  await page.getByRole("tab", { name: "Músicas", exact: true }).click();
  const backup = serializeBackup({ songs: [], setlist: [], services: [], activeServiceId: null,
    settings: { ...DEFAULT_SETTINGS, church: { pixKey: oldKey } } });
  await page.getByLabel("Arquivo de backup do LouvorPro").setInputFiles({ name: "teste.json", mimeType: "application/json", buffer: Buffer.from(backup) });
  await page.getByRole("radio", { name: /Substituir tudo/ }).check();
  await expect(page.getByText(/A chave Pix muda de/)).toHaveCount(0);
  // Qualquer janela adicional inesperada é cancelada; a restauração
  // precisa completar sem ela quando a chave efetiva não muda.
  let dialogs = 0;
  page.on("dialog", async (d) => { dialogs++; await d.dismiss(); });
  await page.getByRole("button", { name: "Substituir pelo backup" }).click();
  await expect(page.getByText(/Backup restaurado:/)).toBeVisible();
  expect(dialogs).toBe(0);
  await expect.poll(() => storedPix(page)).toBe(oldKey);
});

test("Verificar culto exibe avisos dos itens Pix e evento", async ({ page }) => {
  await page.goto("/");
  // A mesa tem duas abas Plano do culto (principal e interna); clique
  // pela navegação principal, não no seletor de repertório do operador.
  await page.getByRole("tab", { name: "Plano do culto", exact: true }).first().click();
  const type = page.getByLabel("Novo item");
  await type.selectOption("offering");
  await page.getByRole("button", { name: "+ Adicionar item" }).click();
  await type.selectOption("event");
  await page.getByRole("button", { name: "+ Adicionar item" }).click();
  await page.getByRole("button", { name: "Verificar culto" }).click();
  await expect(page.getByText(/está sem chave Pix/)).toBeVisible();
  await expect(page.getByText(/está sem data e hora de início completas/)).toBeVisible();
});
