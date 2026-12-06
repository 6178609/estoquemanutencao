import { expect, test } from "@playwright/test";

import { entrarNaDemo, telaAbriu } from "./apoio";

// imagem PNG fictícia de 1×1 ponto (nenhum dado real)
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const foto = (nome: string) => ({ name: nome, mimeType: "image/png", buffer: PNG });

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
  await form.getByLabel(/Foto do material/).setInputFiles(foto("pedido.png"));
  await form.getByRole("button", { name: "Lançar pedido" }).click();
  await expect(page.getByText("Pedido lançado.")).toBeVisible();

  const cartao = page.getByRole("listitem").filter({ has: page.getByText(descricao, { exact: true }) });
  await expect(cartao).toHaveCount(1);
  await expect(cartao.getByText("Aguardando envio", { exact: true })).toBeVisible();
  await expect(cartao.getByRole("img", { name: descricao }).first()).toBeVisible();

  // PCM abre o e-mail: o Outlook na Web abre numa aba nova (destinatários, assunto e texto) e a foto vai para a área de transferência
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.context().route("https://outlook.office.com/**", (r) => r.fulfill({ contentType: "text/html", body: "<title>Outlook</title>" }));
  const [aba] = await Promise.all([page.waitForEvent("popup"), cartao.getByRole("button", { name: "Abrir e-mail no Outlook" }).click()]);
  const web = new URL(aba.url());
  expect(`${web.origin}${web.pathname}`).toBe("https://outlook.office.com/mail/deeplink/compose");
  expect(web.searchParams.get("to")).toBe("almoxarifado@exemplo.invalid");
  expect(web.searchParams.get("subject")).toContain("SAP 9999901");
  expect(web.searchParams.get("body")).toContain("1. MATERIAL");
  await aba.close();
  await page.bringToFront();
  await expect(cartao.getByText(/foto foi copiada/)).toBeVisible();
  expect(await page.evaluate(async () => (await navigator.clipboard.read())[0]?.types ?? [])).toContain("image/png");
  await expect(cartao.getByRole("link", { name: "abrir no programa de e-mail do PC" })).toHaveAttribute("href", /^mailto:/);

  // opção de reserva: o .eml já com a foto em anexo
  const [download] = await Promise.all([page.waitForEvent("download"), cartao.getByRole("link", { name: /baixar o e-mail já com a foto/ }).click()]);
  expect(download.suggestedFilename()).toBe("pedido_material_SAP_9999901.eml");
  const eml = (await (await download.createReadStream()).toArray()).join("");
  expect(eml).toContain("X-Unsent: 1");
  expect(eml).toContain("To: almoxarifado@exemplo.invalid");
  expect(eml).toContain('filename="pedido.png"');

  // marca como enviado
  await cartao.getByRole("button", { name: "Marcar como enviado" }).click();
  await expect(cartao.getByText("E-mail enviado", { exact: true })).toBeVisible();
  await expect(cartao.getByRole("button", { name: "Marcar como enviado" })).toHaveCount(0);

  // celular: a aba abre sem rolagem lateral
  await page.setViewportSize({ width: 390, height: 844 });
  await telaAbriu(page, "/cadastro_material");
  const largura = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(largura).toBeLessThanOrEqual(1);
  expect(erros).toEqual([]);
});
