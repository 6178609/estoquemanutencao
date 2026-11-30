import { expect, test } from "@playwright/test";

import { entrarNaDemo, telaAbriu } from "./apoio";

// Indicadores F26: as sub-abas P1M (Planos) e Backlog de notas (Notas) abrem na demonstração com os cartões
test("P1M e Backlog de notas F26 abrem com os cartões", async ({ page }) => {
  const erros = await entrarNaDemo(page);
  await telaAbriu(page, "/planos?vista=p1m");
  await expect(page.getByRole("heading", { name: "ENG. MANUTENÇÃO – PLANOS MENSAIS (P1M)" })).toBeVisible();
  await expect(page.getByText(/^Tx\. Execução/).first()).toBeVisible();
  await telaAbriu(page, "/notas?vista=backlog");
  await expect(page.getByRole("heading", { name: "ENG. MANUTENÇÃO – BACKLOG" })).toBeVisible();
  await expect(page.getByText(/^Tx Conversão NOTAS/).first()).toBeVisible();
  expect(erros).toEqual([]);
});
