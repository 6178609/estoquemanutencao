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

test("controle de HH: calendário mostra só a máquina raiz e abre as atividades do dia (demonstração)", async ({ page }) => {
  const erros = await entrarNaDemo(page);
  await telaAbriu(page, "/agenda_hh?visao=Calend%C3%A1rio");
  const cal = page.getByRole("region", { name: "Calendário de programação" });
  // componentes (motor, sensor, redutor) não aparecem soltos: ficam dentro da máquina raiz
  await expect(cal.getByText(/^Motor elétrico/)).toHaveCount(0);
  const maquina = cal.getByRole("button", { name: /^Prensa hidráulica 01|^Injetora 01|^Esteira de montagem 01|^Compressor 01/ }).first();
  await expect(maquina).toBeVisible();
  // quadro do dia dividido: 1º turno em cima, 2º turno embaixo
  await expect(cal.getByRole("group", { name: "1º turno" }).first()).toBeVisible();
  await expect(cal.getByRole("group", { name: "2º turno" }).first()).toBeVisible();
  // quadros do dia com a mesma altura (a partir do tablet; no celular, dia vazio fica baixo)
  const alturas = await cal.locator("ol > li:not([aria-hidden])").evaluateAll((ls) => [...new Set(ls.map((l) => Math.round(l.getBoundingClientRect().height)))]);
  expect(alturas.length).toBe(1);
  await maquina.click();
  const gaveta = page.getByRole("dialog");
  await expect(gaveta.getByText(/Ordem \d+/).first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(gaveta).toHaveCount(0);
  expect(erros).toEqual([]);
});

test("controle de HH: calendário baixa a imagem PNG e o PDF para compartilhar (demonstração)", async ({ page }) => {
  const erros = await entrarNaDemo(page);
  await telaAbriu(page, "/agenda_hh?visao=Calend%C3%A1rio");
  const [arquivo] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Baixar imagem PNG" }).click()]);
  expect(arquivo.suggestedFilename()).toMatch(/^calendario-paradas-\d{4}-\d{2}-\d{2}-a-\d{4}-\d{2}-\d{2}\.png$/);
  if (process.env.SALVAR_PNG) await arquivo.saveAs(process.env.SALVAR_PNG);
  const [pdf] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Baixar PDF (A4 deitado)" }).click()]);
  expect(pdf.suggestedFilename()).toMatch(/\.pdf$/);
  if (process.env.SALVAR_PDF) await pdf.saveAs(process.env.SALVAR_PDF);
  expect(erros).toEqual([]);
});
