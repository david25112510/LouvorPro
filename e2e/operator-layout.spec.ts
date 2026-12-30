import { expect, test, type Locator, type Page } from "@playwright/test";

async function inViewport(page: Page, locator: Locator) {
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  const viewport = page.viewportSize();
  expect(box).not.toBeNull();
  expect(viewport).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport!.width + 1);
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport!.height + 1);
}

test("mesa de operação mantém repertório, conteúdo e comandos ao alcance", async ({ page }) => {
  for (const viewport of [{ width: 1280, height: 720 }, { width: 1366, height: 768 }, { width: 1920, height: 1080 }]) {
    await page.setViewportSize(viewport);
    await page.goto("/");
    const desk = page.getByTestId("operator-desk");
    await expect(desk).toBeVisible();
    await expect(page.getByRole("region", { name: "Pré-visualização" }).getByRole("button").first()).toBeVisible();
    // A mesa cabe na viewport; as listas e painéis longos têm rolagem própria.
    const dimensions = await page.evaluate(() => ({
      height: document.scrollingElement?.scrollHeight ?? 0,
      width: document.scrollingElement?.scrollWidth ?? 0,
      viewportHeight: window.innerHeight,
      viewportWidth: window.innerWidth,
    }));
    expect(dimensions.height).toBeLessThanOrEqual(dimensions.viewportHeight + 1);
    expect(dimensions.width).toBeLessThanOrEqual(dimensions.viewportWidth + 1);
    for (const label of ["Abrir projeção", "Projetar nesta tela", /Emergência/, /Tela preta/, /Pausar animações/, /Próxima frase|Próximo item/]) {
      await inViewport(page, page.getByTestId("operator-live-actions").getByRole("button", { name: label }));
    }
    await inViewport(page, page.getByRole("region", { name: "Tela de prévia" }));
    await inViewport(page, page.getByRole("region", { name: "Tela ao vivo" }));
    await page.getByRole("textbox", { name: "Buscar na biblioteca" }).fill("Exemplo");
    const sources = page.getByRole("region", { name: "Biblioteca e plano do culto" });
    await expect(sources.getByRole("tab", { name: "Biblioteca" })).toHaveAttribute("aria-selected", "true");
    await expect(sources.getByRole("button", { name: /Exemplo/ })).toBeVisible();
    await expect(sources.getByRole("button", { name: /Favoritas/ })).toBeVisible();
    // O plano não esconde controles do telão e o acesso à Bíblia por
    // teclado continua funcionando mesmo com o painel carregado sob demanda.
    await page.getByRole("tab", { name: "Plano do culto", exact: true }).last().click();
    await expect(page.getByRole("button", { name: "Editar plano do culto" })).toBeVisible();
    await page.getByRole("tab", { name: "Músicas", exact: true }).click();
    await page.keyboard.press("Control+k");
    await expect(page.getByRole("tab", { name: "Bíblia", exact: true })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("textbox", { name: "Referência bíblica" })).toBeFocused();
    await page.getByRole("button", { name: "Prévia", exact: true }).click();
    await inViewport(page, page.getByTestId("operator-live-actions").getByRole("button", { name: /Enviar ao vivo/ }));
    await page.getByRole("tab", { name: "Retorno do palco", exact: true }).click();
    await expect(page.getByRole("region", { name: "Retorno do palco" })).toBeVisible();
    await inViewport(page, page.getByTestId("operator-live-actions").getByRole("button", { name: /Tela preta/ }));
    await page.getByRole("tab", { name: "Conta e sincronização", exact: true }).click();
    await expect(page.getByRole("button", { name: "Preparar para offline" })).toBeVisible();
    await page.getByRole("tab", { name: "Operador", exact: true }).click();
    await page.getByRole("tab", { name: "Conteúdo", exact: true }).click();
    await page.getByRole("button", { name: "Direto", exact: true }).click();
  }
});

test("visual claro do operador não interfere no telão e a miniatura não corta a letra", async ({ page, context }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await expect(page.locator(".louvor-workspace")).toBeVisible();
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(241, 245, 250)");
  await expect(page.locator(".operator-content")).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(page.getByRole("button", { name: /Emergência/ })).toHaveAttribute("data-variant", "danger");
  const preview = page.getByRole("region", { name: "Tela de prévia" });
  const canvas = preview.locator(".operator-screen-canvas");
  const phrase = preview.locator("[data-current-phrase]");
  await expect(phrase).toBeVisible();
  await expect(phrase).toHaveCSS("color", "rgb(255, 255, 255)");
  // O ResizeObserver ajusta a miniatura, preservando a proporção e
  // garantindo que o retângulo da letra está de fato dentro da tela.
  await expect.poll(async () => {
    const [frame, text] = await Promise.all([canvas.boundingBox(), phrase.boundingBox()]);
    return !!frame && !!text && text.width > 1 && text.height > 1 &&
      text.x >= frame.x && text.y >= frame.y &&
      text.x + text.width <= frame.x + frame.width + 1 &&
      text.y + text.height <= frame.y + frame.height + 1;
  }).toBe(true);
  const output = await context.newPage();
  await output.goto("/projecao");
  await expect(output.locator("[data-current-phrase]")).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(output.locator("body")).toHaveCSS("background-color", "rgb(10, 10, 18)");
  await expect(output.locator(".louvor-workspace")).toHaveCount(0);
});
