import { expect, test } from "@playwright/test";

import { entrarNaDemo, telaAbriu } from "./apoio";


test("cadastro material: lançar, abrir o e-mail no Outlook e marcar enviado (demonstração)", async ({ page }) => {
  const erros = await entrarNaDemo(page);
  await telaAbriu(page, "/cadastro_material");
  for (const k of ["Aguardando envio", "E-mails enviados no mês", "Lançados no mês", "Cancelados"])
    await expect(page.getByText(k, { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /Planilha/ })).toBeVisible();
  // destinatários fictícios da demonstração (o visitante é PCM)
  await expect(page.getByText(/E-mail: 1 em “Para” e 1 em “Cc”/)).toBeVisible();

  // lançar (descrição única: a demonstração guarda os pedidos na memória do servidor)
  const descricao = `Acoplamento de teste ${Date.now()}`;
  await page.getByRole("button", { name: "Novo pedido" }).click();
  const form = page.getByRole("form", { name: "Novo pedido" });
  await form.getByLabel("Descrição do material").fill(descricao);
  await form.getByLabel("Número SAP").fill("9999901");
  await expect(form.getByText(/Código não encontrado no catálogo|Catálogo:/)).toBeVisible();
  await form.getByLabel("Equipamento").fill("PRENSA-01");
  // as colunas do Excel (todas opcionais)
  await form.getByLabel("umb").fill("par");
  await form.getByLabel("Condição", { exact: true }).selectOption("Item Novo");
  await form.getByLabel("Vida útil").fill("12 meses");
  await form.getByLabel("Previsão de consumo?").selectOption("S");
  await form.getByLabel("Classificação").selectOption("Mecânico");
  await form.getByLabel("Condição (origem)").selectOption("Nacional");
  await form.getByLabel("Status").selectOption("Estratégico");
  await form.getByLabel("Ponto Reabastecimento").fill("1");
  await form.getByLabel("RC (quantidade)").fill("10");
  await form.getByLabel("Retirada imediata após recebimento").fill("0");
  await form.getByLabel("Valor Unitário (R$)").fill("1.368,52");
  await expect(form.getByLabel("% Participação")).toHaveCount(0); // calculada no envio
  await form.getByLabel("Fornecedor").fill("Fornecedor Fictício");
  // a foto é opcional (pedido do usuário, 07/12/2026): lança sem foto
  await form.getByRole("button", { name: "Lançar pedido" }).click();
  await expect(page.getByText("Pedido lançado.")).toBeVisible();

  const cartao = page.getByRole("listitem").filter({ has: page.getByText(descricao, { exact: true }) });
  await expect(cartao).toHaveCount(1);
  await expect(cartao.getByText("Aguardando envio", { exact: true })).toBeVisible();
  await expect(cartao.getByRole("img", { name: "Sem foto" })).toBeVisible();

  await expect(cartao.getByText(/Planilha de inclusão: 20 de 21 colunas preenchidas · faltam: RC \(nº\)/)).toBeVisible();

  // o cartão não abre e-mail sozinho: o envio é pela seleção (pedido do usuário, 07/12/2026)
  await expect(cartao.getByRole("button", { name: /Abrir e-mail/ })).toHaveCount(0);

  // PCM seleciona o pedido e abre um e-mail único: Outlook na Web numa aba nova e a planilha baixada (sem foto)
  await page.context().route("https://outlook.office.com/**", (r) => r.fulfill({ contentType: "text/html", body: "<title>Outlook</title>" }));
  const baixados: string[] = [];
  page.on("download", (d) => baixados.push(d.suggestedFilename()));
  const lote = page.getByRole("region", { name: "Enviar e-mail de inclusão" });
  await lote.getByRole("checkbox", { name: /SAP 9999901/ }).check();
  const [aba] = await Promise.all([page.waitForEvent("popup"), lote.getByRole("button", { name: "Abrir e-mail no Outlook (1)" }).click()]);
  const web = new URL(aba.url());
  expect(`${web.origin}${web.pathname}`).toBe("https://outlook.office.com/mail/deeplink/compose");
  const uri = new URL(web.searchParams.get("mailtouri")!);
  expect(decodeURIComponent(uri.pathname)).toBe("almoxarifado@exemplo.invalid");
  expect(uri.searchParams.get("cc")).toBe("pcm@exemplo.invalid");
  expect(uri.searchParams.get("subject")).toContain("SAP 9999901");
  // padrão do usuário (07/12/2026): pedido de aprovação e de inclusão e só Código, Equipamento e Utilização
  const corpo = uri.searchParams.get("body")!;
  for (const t of ["Prezados, Bom Dia!", "a aprovação do material para ser incluído", "pós aprovação, gostaria de seguirmos", "• Código: 9999901", "Equipamento: "]) expect(corpo).toContain(t);
  for (const t of ["RESUMO", "Atenciosamente", "Solicitado por", "Pedido no site"]) expect(corpo).not.toContain(t);
  await aba.close();
  await expect.poll(() => [...baixados].sort()).toEqual(["Solicitacao_Inclusao_Almoxarifado_SAP_9999901.xlsx"]);
  await expect(lote.getByRole("link", { name: "abrir no programa de e-mail do PC" })).toHaveAttribute("href", /^mailto:/);

  // a planilha preenchida tem os dados do pedido
  const [xlsx] = await Promise.all([page.waitForEvent("download"), lote.getByRole("link", { name: "baixar a planilha de novo" }).click()]);
  const bytes = Buffer.concat((await (await xlsx.createReadStream()).toArray()) as Buffer[]);
  const { unzipSync, strFromU8 } = await import("fflate");
  const aba1 = strFromU8(unzipSync(new Uint8Array(bytes))["xl/worksheets/sheet1.xml"]);
  for (const t of ["PAR", "Item Novo", "12 meses", "Mecânico", "Nacional", "Estratégico", "Fornecedor Fictício", "<v>1368.52</v>", "<v>13685.2</v>", "PRENSA-01"]) expect(aba1).toContain(t);

  // opção de reserva: o .eml já com a planilha (sem foto)
  const [download] = await Promise.all([page.waitForEvent("download"), lote.getByRole("link", { name: /baixar o e-mail já com a planilha/ }).click()]);
  expect(download.suggestedFilename()).toBe("pedido_material_SAP_9999901.eml");
  const eml = (await (await download.createReadStream()).toArray()).join("");
  expect(eml).toContain("X-Unsent: 1");
  expect(eml).toContain("To: almoxarifado@exemplo.invalid");
  expect(eml).not.toContain("Foto_material");
  expect(eml).toContain('filename="Solicitacao_Inclusao_Almoxarifado_SAP_9999901.xlsx"');

  page.once("dialog", (d) => void d.accept());
  await lote.getByRole("button", { name: "Marcar como enviado" }).click();
  await expect(cartao.getByText("E-mail enviado", { exact: true })).toBeVisible();
  await expect(cartao.getByRole("button", { name: "Marcar como enviado" })).toHaveCount(0);

  // celular: a aba abre sem rolagem lateral
  await page.setViewportSize({ width: 390, height: 844 });
  await telaAbriu(page, "/cadastro_material");
  const largura = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(largura).toBeLessThanOrEqual(1);
  expect(erros).toEqual([]);
});
