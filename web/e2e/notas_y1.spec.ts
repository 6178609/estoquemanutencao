import { expect, test } from "@playwright/test";

import { entrarNaDemo, telaAbriu } from "./apoio";

// Notas → "Y1 fora da quebra": a demonstração tem notas Y1 em ordem sem plano que não é YM11
test("Y1 fora da quebra lista as notas e baixa o CSV", async ({ page }) => {
  const erros = await entrarNaDemo(page);
  await telaAbriu(page, "/notas?vista=y1&atalho=Tudo");
  await expect(page.getByText("Y1 fora da quebra", { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/Nenhuma nota Y1 fora da quebra/)).toHaveCount(0);
  const csv = await page.request.get("/api/notas?vista=y1&atalho=Tudo");
  expect(csv.status()).toBe(200);
  expect(await csv.text()).toContain("Tipo da ordem");
  expect(erros).toEqual([]);
});
