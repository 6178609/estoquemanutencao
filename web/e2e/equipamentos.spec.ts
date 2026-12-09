import { expect, test } from "@playwright/test";

import { entrarNaDemo, telaAbriu } from "./apoio";

// Aba Equipamentos repaginada (demonstração, dados fictícios): lista do IH08, filtros pelo endereço, ficha do ativo e árvore.
test("equipamentos: a lista filtra, abre a ficha do ativo e navega pela árvore", async ({ page }) => {
  const erros = await entrarNaDemo(page);
  await telaAbriu(page, "/equipamentos");
  await expect(page.getByRole("navigation", { name: "Seções da aba" }).getByRole("link", { name: "Equipamentos", exact: true }).and(page.locator("[aria-current=page]"))).toBeVisible();
  await expect(page.getByText("Sem TAG")).toBeVisible();
  // inativos escondidos por padrão; "Mostrar inativos" traz o selo
  await expect(page.getByText("Inativo", { exact: true })).toHaveCount(0);
  await page.getByRole("switch", { name: "Mostrar inativos" }).click();
  await expect(page).toHaveURL(/linat=1/);
  await page.getByPlaceholder("Buscar código, denominação, TAG ou nº de inventário…").fill("compressor reserva");
  await expect(page).toHaveURL(/lq=compressor/);
  await expect(page.getByText("Inativo", { exact: true }).first()).toBeVisible();
  // busca pela TAG de uma máquina com componentes e abre a ficha
  await page.goto("/equipamentos?lq=GAL1-EQ-100");
  await page.locator('table a[href*="eq="]').first().click();
  await expect(page).toHaveURL(/eq=10000100/);
  await expect(page.getByRole("heading", { name: "Árvore do ativo" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Dados do SAP (IH08)" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Biblioteca do ativo" })).toBeVisible();
  // filho → a ficha dele mostra o pai no caminho
  await page.getByRole("link", { name: /Motor elétrico/ }).first().click();
  await expect(page.getByRole("navigation", { name: "Caminho do ativo" }).getByRole("link", { name: /GAL1-EQ-100/ })).toBeVisible();
  await page.getByRole("link", { name: "Voltar à lista" }).click();
  await expect(page.getByText("Sem TAG")).toBeVisible();
  expect(erros).toEqual([]);
});

test("equipamentos: o link de outras abas (?eq=) abre a ficha e as sub-abas continuam", async ({ page }) => {
  const erros = await entrarNaDemo(page);
  await telaAbriu(page, "/equipamentos?eq=10000101");
  await expect(page.getByRole("heading", { name: "Ordens, notas e componentes" })).toBeVisible();
  for (const v of ["Gestão de ativos", "Cadastro de equipamentos", "Análise pelas ordens (IW38)"]) await telaAbriu(page, `/equipamentos?${new URLSearchParams({ visao: v })}`);
  expect(erros).toEqual([]);
});

test("equipamentos: lista e ficha sem rolagem lateral em 390 px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await entrarNaDemo(page);
  for (const url of ["/equipamentos", "/equipamentos?eq=10000100"]) {
    await telaAbriu(page, url);
    const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(sobra, url).toBeLessThanOrEqual(0);
  }
});
