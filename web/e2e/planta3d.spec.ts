import { expect, test, type Page } from "@playwright/test";

import { entrarNaDemo, telaAbriu } from "./apoio";

// Planta 3D na demonstração (fábrica fictícia): abre a aba, escolhe uma área (2D e 3D) e o painel abre; no celular, sem rolagem lateral

async function painelAbriu(page: Page, area: string) {
  const painel = page.getByRole("complementary", { name: `Área ${area}` });
  await expect(painel).toBeVisible();
  await expect(painel.getByText("Equipamentos ativos")).toBeVisible();
  await expect(painel.getByRole("link").first()).toBeVisible(); // a lista de equipamentos chegou da rota
  return painel;
}

test("Planta 3D: área no 2D e no 3D abre o painel e o rodapé", async ({ page }) => {
  const erros = await entrarNaDemo(page);
  await telaAbriu(page, "/planta_3d");
  await expect(page.getByRole("heading", { name: /Planta 3D/ })).toBeVisible();
  await expect(page.getByText("Ordens abertas").first()).toBeVisible();

  // 3D (quando o navegador tem WebGL): a planta e as áreas como botões para teclado/leitor de tela
  const lista = page.getByRole("list", { name: "Áreas da planta" });
  // espera a planta decidir entre 3D e 2D (o three.js carrega depois da página)
  await expect(page.locator("canvas").or(page.getByLabel("Planta 2D")).first()).toBeVisible({ timeout: 20_000 });
  if (await page.locator("canvas").count()) {
    // Satélite / Maquete: aparece no 3D; na demonstração (fábrica fictícia, visitante anônimo) fica desligado e diz por quê
    const fundo = page.getByRole("button", { name: /^(Satélite|Maquete)/ });
    await expect(fundo).toBeVisible();
    await expect(fundo).toBeDisabled();
    await expect(fundo).toHaveAttribute("title", /demonstração/);
    await lista.getByRole("button", { name: /^PRENSAS/ }).evaluate((b: HTMLButtonElement) => b.click());
    await painelAbriu(page, "PRENSAS");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("complementary", { name: "Área PRENSAS" })).toHaveCount(0);
    await page.getByRole("button", { name: "Ver em 2D" }).click();
  }

  // 2D: clica no cartão da área
  await page.getByRole("button", { name: /^CALDEIRAS/ }).first().click();
  const painel = await painelAbriu(page, "CALDEIRAS");
  await expect(painel.getByText("Preventivas do mês")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Acompanhamento" })).toBeVisible();
  await page.getByRole("tab", { name: /Peças/ }).click();
  await expect(page.getByRole("tab", { name: /Peças/ })).toHaveAttribute("aria-selected", "true");
  await painel.getByRole("button", { name: /Fechar o painel/ }).click();
  await expect(page.getByRole("complementary", { name: "Área CALDEIRAS" })).toHaveCount(0);
  // na demonstração não se edita a planta
  await expect(page.getByRole("button", { name: "Editar planta" })).toHaveCount(0);
  expect(erros).toEqual([]);
});

test("Planta 3D no celular (390 px): planta 2D, painel abre e nada de rolagem lateral", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const erros = await entrarNaDemo(page);
  await telaAbriu(page, "/planta_3d");
  await expect(page.getByLabel("Planta 2D")).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(0);
  await page.getByRole("button", { name: /^UTILIDADES/ }).first().click();
  await painelAbriu(page, "UTILIDADES");
  const largura = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(largura).toBeLessThanOrEqual(390);
  expect(erros).toEqual([]);
});

test("Planta 3D: a rota de satélite recusa a demonstração e tile fora da fábrica", async ({ page }) => {
  await entrarNaDemo(page);
  const r = await page.request.get("/api/planta_3d/satelite?z=18&x=1&y=1");
  expect(r.status()).toBe(403);
  expect(JSON.stringify(await r.json())).toMatch(/demonstração/);
});
