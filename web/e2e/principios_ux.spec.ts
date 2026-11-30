import { expect, test } from "@playwright/test";

import { entrarNaDemo } from "./apoio";

// Princípios de UX e animação (skill principios-ux-animacao), na demonstração (dados fictícios)

test.describe("movimento padrão", () => {
  test("botões usam a duração rápida (120 ms) dos tokens", async ({ page }) => {
    const erros = await entrarNaDemo(page);
    await page.goto("/painel");
    const recolher = page.getByRole("button", { name: "Recolher menu" });
    await expect(recolher).toBeVisible();
    const dur = await recolher.evaluate((el) => getComputedStyle(el).transitionDuration);
    expect(dur.split(",")[0].trim()).toBe("0.12s");
    expect(erros).toEqual([]);
  });
});

test.describe("reduzir movimento", () => {
  test.use({ reducedMotion: "reduce" });
  test("com reduzir movimento as transições e animações ficam zeradas", async ({ page }) => {
    const erros = await entrarNaDemo(page);
    await page.goto("/painel");
    const recolher = page.getByRole("button", { name: "Recolher menu" });
    await expect(recolher).toBeVisible();
    const estilo = await recolher.evaluate((el) => {
      const s = getComputedStyle(el);
      return { transicao: s.transitionDuration, atraso: s.transitionDelay };
    });
    for (const d of estilo.transicao.split(",")) expect(parseFloat(d)).toBeLessThan(0.001);
    for (const d of estilo.atraso.split(",")) expect(parseFloat(d)).toBe(0);
    // cartões que entram em cascata: sem duração, sem atraso e sem repetir
    const cartoes = await page.evaluate(() => [...document.querySelectorAll("main *")].map((el) => getComputedStyle(el))
      .filter((s) => s.animationName !== "none")
      .map((s) => ({ d: parseFloat(s.animationDuration), atraso: parseFloat(s.animationDelay), n: s.animationIterationCount })));
    for (const c of cartoes) {
      expect(c.d).toBeLessThan(0.001);
      expect(c.atraso).toBe(0);
      expect(c.n).toBe("1");
    }
    expect(erros).toEqual([]);
  });
});
