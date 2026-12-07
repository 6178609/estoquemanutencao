import { expect, test } from "@playwright/test";

import { entrarNaDemo, telaAbriu } from "./apoio";

// Controle de HH na demonstração: dados fictícios, só consulta (a demonstração não grava aqui)
const VISOES: [string, RegExp][] = [
  ["Horas disponíveis", /Capacidade por técnico/],
  ["Programação", /Total de registros/],
  ["Comparativo", /HH disponíveis/],
  ["Cobertura", /Folha de rosto|Cobertura/],
  ["Calendário", /Dias no período/],
  ["Equipe", /mesmo cadastro\s+usado/],
  ["Manutentores", /HH apontadas \(IW47\)/],
];

test("controle de HH: painel e ficha dos manutentores pela IW47 (demonstração)", async ({ page }) => {
  const erros = await entrarNaDemo(page);
  await telaAbriu(page, "/agenda_hh?visao=Manutentores");
  await expect(page.getByText("HH apontadas (IW47)")).toBeVisible();
  const tabela = page.getByRole("table", { name: /Manutentores no período/ });
  await expect(tabela).toBeVisible();
  // ficha do primeiro manutentor: cadastro, gráfico diário, apontamentos e volta
  await tabela.getByRole("link").first().click();
  await expect(page.getByRole("link", { name: "Voltar ao painel" })).toBeVisible();
  await expect(page.getByText("HH apontadas por dia × jornada")).toBeVisible();
  await expect(page.getByRole("heading", { name: /Apontamentos \(\d+\)/ })).toBeVisible();
  await page.getByRole("link", { name: "Voltar ao painel" }).click();
  await expect(tabela).toBeVisible();
  // filtro de turno vai para o endereço
  const turno = page.getByLabel("Turno");
  const opcoes = await turno.locator("option").allTextContents();
  if (opcoes.length > 1) {
    await turno.selectOption({ index: 1 });
    await expect(page).toHaveURL(/mtu=/);
  }
  expect(erros).toEqual([]);
});

test("controle de HH: abre e troca as sub-abas (demonstração)", async ({ page }) => {
  const erros = await entrarNaDemo(page);
  await telaAbriu(page, "/agenda_hh");
  await expect(page.getByRole("link", { name: "Controle de HH" }).first()).toBeVisible();
  await expect(page.getByText(/dados são fictícios/)).toBeVisible();
  for (const [visao, marca] of VISOES) {
    await page.getByRole("link", { name: visao, exact: true }).click();
    await expect(page.getByRole("link", { name: visao, exact: true })).toHaveAttribute("aria-current", "page");
    await expect(page.getByText(marca).first()).toBeVisible();
  }
  // Horas disponíveis: troca a visão para o mês e filtra pela busca
  await page.getByRole("link", { name: "Horas disponíveis", exact: true }).click();
  await page.getByRole("button", { name: "Mês", exact: true }).click();
  await expect(page.getByRole("button", { name: "Mês", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Exportar backup" })).toBeVisible();

  // celular: sem rolagem lateral em nenhuma sub-aba
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [visao] of VISOES) {
    await telaAbriu(page, `/agenda_hh?visao=${encodeURIComponent(visao)}`);
    const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(sobra, `${visao} sem rolagem lateral`).toBeLessThanOrEqual(1);
  }
  expect(erros).toEqual([]);
});
