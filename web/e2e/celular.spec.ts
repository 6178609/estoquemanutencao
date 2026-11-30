import { expect, test } from "@playwright/test";

import { entrarNaDemo, telaAbriu } from "./apoio";

// no celular: o Estoque (tela principal de Terceiro e Manutentor) abre e não rola para o lado
test("estoque no celular", async ({ page }) => {
  const erros = await entrarNaDemo(page);
  await telaAbriu(page, "/estoque");
  const largura = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(largura).toBeLessThanOrEqual(1);
  expect(erros).toEqual([]);
});

// Fitts e Jakob no celular: os alvos do menu têm pelo menos 44 px, Esc fecha a gaveta e o foco volta ao botão do menu
test("menu do celular: alvos de 44 px, Esc fecha e o foco volta", async ({ page }) => {
  const erros = await entrarNaDemo(page);
  await telaAbriu(page, "/painel");
  const abrir = page.getByRole("button", { name: "Abrir menu" });
  const caixaAbrir = await abrir.boundingBox();
  expect(caixaAbrir!.height).toBeGreaterThanOrEqual(44);
  expect(caixaAbrir!.width).toBeGreaterThanOrEqual(44);
  await abrir.click();
  const gaveta = page.locator("#gaveta-menu");
  await expect(gaveta).toBeVisible();
  await expect(page.getByRole("button", { name: "Fechar menu" })).toBeFocused();
  const links = gaveta.locator("nav a");
  const n = await links.count();
  expect(n).toBeGreaterThan(3);
  for (let i = 0; i < n; i++) {
    const caixa = await links.nth(i).boundingBox();
    expect(caixa!.height, await links.nth(i).innerText()).toBeGreaterThanOrEqual(44);
  }
  for (const nome of ["Fechar menu", "Sair"]) {
    const caixa = await gaveta.getByRole("button", { name: nome }).boundingBox();
    expect(caixa!.height, nome).toBeGreaterThanOrEqual(44);
    expect(caixa!.width, nome).toBeGreaterThanOrEqual(44);
  }
  await page.keyboard.press("Escape");
  await expect(gaveta).toBeHidden();
  await expect(abrir).toBeFocused();
  const largura = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(largura).toBeLessThanOrEqual(1);
  expect(erros).toEqual([]);
});
