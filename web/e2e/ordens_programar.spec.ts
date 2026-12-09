import { expect, test } from "@playwright/test";

import { entrarNaDemo, telaAbriu } from "./apoio";

// Ordens → "Para programar": backlog classificado pela regra do script do PCM, com CSV
test("Para programar mostra as classes do backlog e baixa o CSV", async ({ page }) => {
  const erros = await entrarNaDemo(page);
  await telaAbriu(page, "/ordens?vista=programar");
  await expect(page.getByText("Pronta para programar", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Pendente a encerrar", { exact: true }).first()).toBeVisible();
  const csv = await page.request.get("/api/ordens?vista=programar&cl=todas");
  expect(csv.status()).toBe(200);
  expect(await csv.text()).toContain("Horas planejadas");
  expect(erros).toEqual([]);
});
