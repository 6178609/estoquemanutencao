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

// rede lenta (3G rápido, CPU 4× mais lenta): a entrada aparece usável e o Painel abre, sem erro
test("celular em rede lenta: entrada e Painel abrem", async ({ page, context }) => {
  test.slow();
  const erros = await entrarNaDemo(page);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.goto("/painel", { waitUntil: "domcontentloaded" });
  await expect(page.locator("h1").first()).toBeVisible({ timeout: 20_000 });
  expect(erros).toEqual([]);
});
