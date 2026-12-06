import type { DadosPlanilha, Pedido } from "./regras";

/**
 * E-mail do pedido de cadastro de material (pedido do usuário, 06/12/2026): o PCM abre no Outlook (programa de e-mail
 * padrão do PC) um rascunho já pronto — destinatários da aba, assunto padrão, texto com os dados do pedido e a foto em
 * anexo. Funções puras: `.eml` com "X-Unsent: 1" (o Outlook abre como mensagem nova, com o anexo) e `mailto:` (sem anexo).
 * Destinatários no cadastro `cadastro_material_email.json` (repositório de dados; nunca no código). Testes em
 * testes/cadastroMaterial.test.ts.
 */

export const ARQ_EMAIL = "cadastro_material_email.json";
/** O cadastro guarda tudo numa chave só: { config: { para, cc, assunto } }. */
export const CHAVE_EMAIL = "config";
export const ASSUNTO_PADRAO = "MATERIAL IMPRODUTIVO - INCLUSÃO DE MATERIAL NO ALMOXARIFADO";
export const MAX_DESTINATARIOS = 40;

export interface Destinatarios { para: string[]; cc: string[]; assunto: string }

const EMAIL = /^[A-Za-z0-9._%+\-']{1,64}@[A-Za-z0-9.\-]{1,190}\.[A-Za-z]{2,24}$/;
const semControle = (v: unknown, max: number) => String(v ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max);

/** Separa os e-mails de um texto (vírgula, ponto e vírgula, espaço ou linha; "Nome <a@b.com>" vale). */
export function lerEmails(texto: string): { emails: string[]; invalidos: string[] } {
  const emails: string[] = [], invalidos: string[] = [];
  const vistos = new Set<string>();
  for (const parte of String(texto ?? "").split(/[;,\n\r]+/)) {
    const t = parte.trim();
    if (!t) continue;
    const e = (t.match(/<([^<>]+)>\s*$/)?.[1] ?? t).trim();
    if (!EMAIL.test(e)) { invalidos.push(t.slice(0, 80)); continue; }
    if (!vistos.has(e.toLowerCase())) { vistos.add(e.toLowerCase()); emails.push(e); }
  }
  return { emails, invalidos };
}

/** Destinatários guardados (só os de forma válida). */
export function destinatariosDe(cadastro: Record<string, unknown>): Destinatarios {
  const v = cadastro[CHAVE_EMAIL];
  const cad: Record<string, unknown> = v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {};
  const lista = (v: unknown) => (Array.isArray(v) ? v : []).map(String).filter((e) => EMAIL.test(e)).slice(0, MAX_DESTINATARIOS);
  return { para: lista(cad.para), cc: lista(cad.cc), assunto: semControle(cad.assunto, 150) || ASSUNTO_PADRAO };
}

/** Confere o que o PCM digitou na aba. */
export function validarDestinatarios(e: { para: string; cc: string; assunto: string }): { erro: string } | { dados: Destinatarios } {
  const para = lerEmails(e.para), cc = lerEmails(e.cc);
  const ruins = [...para.invalidos, ...cc.invalidos];
  if (ruins.length) return { erro: `E-mail inválido: ${ruins.slice(0, 3).join(", ")}.` };
  if (!para.emails.length) return { erro: "Informe ao menos um e-mail em “Para”." };
  if (para.emails.length > MAX_DESTINATARIOS || cc.emails.length > MAX_DESTINATARIOS) return { erro: `Até ${MAX_DESTINATARIOS} e-mails em cada campo.` };
  const cco = cc.emails.filter((x) => !para.emails.some((y) => y.toLowerCase() === x.toLowerCase()));
  return { dados: { para: para.emails, cc: cco, assunto: semControle(e.assunto, 150) || ASSUNTO_PADRAO } };
}

/** Dados do equipamento no IH08 que entram no e-mail (todos opcionais). */
export interface FichaAtivo { campo?: string; local?: string; localizacao?: string; centroCusto?: string; abc?: string }
/**
 * O que o e-mail usa de cada pedido (sem quem pediu nem a data: pedido do usuário, 06/12/2026). Montado no servidor e enviado à
 * tela do PCM, que junta os pedidos escolhidos num e-mail só.
 */
export interface ItemEmail {
  sap: string; descricao: string; catalogo?: string; tag: string; equipamento: string; ativo?: FichaAtivo; observacao: string;
  planilha: DadosPlanilha; foto: boolean;
}
/** `compacto` = o mesmo conteúdo em linhas curtas, para quando o link passa do limite de tamanho. */
export interface DadosEmail { assunto: string; texto: string; compacto: string; html: string }

export const itemEmail = (p: Pedido, o: { catalogo?: string; ativo?: FichaAtivo } = {}): ItemEmail => ({
  sap: p.sap, descricao: p.descricao, catalogo: o.catalogo, tag: p.equipamento.tag, equipamento: p.equipamento.nome, ativo: o.ativo,
  observacao: p.observacao, planilha: p.planilha, foto: !!p.foto,
});

const moeda = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const qtd = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 4 });
const juntar = (partes: (string | false | undefined | null)[], sep = " · ") => partes.filter((x): x is string => !!x && !!x.trim()).join(sep);

/** As linhas de um item (rótulo, valor), só com o que foi informado. */
function linhasItem(i: ItemEmail): [string, string][] {
  const d = i.planilha, a = i.ativo ?? {};
  const total = d.quantidade != null && d.valorUnitario != null ? d.quantidade * d.valorUnitario : null;
  const um = d.um.toUpperCase();
  const linhas: [string, string][] = [
    ["Aplicação", juntar([i.equipamento ? `${i.tag} – ${i.equipamento}` : i.tag, a.local && `Local ${a.local}`,
      a.centroCusto && `CC ${a.centroCusto}`, a.abc && `ABC ${a.abc}`])],
    ["Compra (RC)", juntar([d.quantidade != null && `${qtd(d.quantidade)}${um ? ` ${um}` : ""}`,
      d.valorUnitario != null && `${moeda(d.valorUnitario)} un.`, total != null && `total ${moeda(total)}`, d.rc && `RC nº ${d.rc}`])],
    ["Estoque", juntar([d.ponto != null && `ponto de reabastecimento ${qtd(d.ponto)}`,
      d.retirada != null && d.retirada > 0 && `retirada imediata ${qtd(d.retirada)}`, d.vidaUtil && `vida útil ${d.vidaUtil}`,
      d.previsao && `previsão de consumo ${d.previsao === "S" ? "sim" : "não"}`])],
    ["Classificação", juntar([d.classificacao, d.status, d.origem, d.condicao, d.fornecedor && `fornecedor ${d.fornecedor}`])],
    ["Observação", i.observacao.trim()],
  ];
  return linhas.filter(([, v]) => v);
}

/**
 * Assunto e corpo do e-mail de inclusão (pedido do usuário, 06/12/2026: objetivo e gerencial, vários materiais num e-mail só,
 * sem assinatura e sem os dados da solicitação): abertura, resumo (itens, equipamentos, valor estimado, anexos), um bloco curto
 * por material e o próximo passo. A assinatura fica por conta do Outlook.
 */
export function montarEmail(itens: ItemEmail[], d: Destinatarios): DadosEmail {
  const n = itens.length;
  const saps = itens.map((i) => i.sap);
  const assunto = n === 1 ? `${d.assunto} - SAP ${saps[0]}`
    : `${d.assunto} - ${n} ITENS - SAP ${saps.slice(0, 6).join(", ")}${n > 6 ? ` e mais ${n - 6}` : ""}`;
  const totais = itens.map((i) => (i.planilha.quantidade != null && i.planilha.valorUnitario != null ? i.planilha.quantidade * i.planilha.valorUnitario : null));
  const comValor = totais.filter((v): v is number => v != null);
  const equipamentos = [...new Set(itens.map((i) => i.tag))];
  const fotos = itens.filter((i) => i.foto).length;
  const anexos = juntar([`planilha “Solicitação de Inclusão” (${n === 1 ? "1 linha" : `${n} linhas, uma por item`})`,
    fotos > 0 && (fotos === 1 ? "foto do material" : `${fotos} fotos (nome com o código SAP)`)], " e ");
  const resumo: [string, string][] = [
    ["Itens", String(n)],
    ["Equipamentos", equipamentos.slice(0, 8).join(", ") + (equipamentos.length > 8 ? ` e mais ${equipamentos.length - 8}` : "")],
    ...(comValor.length ? [["Valor estimado", `${moeda(comValor.reduce((a, b) => a + b, 0))}${comValor.length < n ? ` (${comValor.length} de ${n} itens com valor)` : ""}`] as [string, string]] : []),
    ["Anexos", anexos],
  ];
  const nome = (i: ItemEmail) => (i.catalogo || i.descricao).toUpperCase();
  const abertura = "Prezados,";
  const intro = n === 1
    ? `Solicitamos a inclusão do material abaixo no almoxarifado como material improdutivo de manutenção.`
    : `Solicitamos a inclusão dos ${n} materiais abaixo no almoxarifado como material improdutivo de manutenção.`;
  const fecho = `Pedimos a confirmação da inclusão${n > 1 ? " de cada item" : ""} (código e endereço de armazenagem) e o retorno em caso de pendência.`;
  const titulo = (i: ItemEmail, k: number) => `${n > 1 ? `${k + 1}) ` : ""}SAP ${i.sap} – ${nome(i)}`;
  const texto = [abertura, "", intro, "", "RESUMO", ...resumo.map(([k, v]) => `• ${k}: ${v}`), "",
    n === 1 ? "MATERIAL" : "MATERIAIS",
    ...itens.flatMap((i, k) => [titulo(i, k), ...linhasItem(i).map(([r, v]) => `   • ${r}: ${v}`), ""]),
    fecho].join("\r\n");
  const compacto = [abertura, "", intro, "", ...resumo.map(([k, v]) => `${k}: ${v}`), "",
    ...itens.map((i, k) => juntar([titulo(i, k), i.tag, i.planilha.quantidade != null && `RC ${qtd(i.planilha.quantidade)} ${i.planilha.um.toUpperCase()}`.trim()], " | ")),
    "", "Detalhes de cada item na planilha anexa.", fecho].join("\r\n");
  const h = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const td = "padding:5px 9px;border:1px solid #d0d7d3;vertical-align:top";
  const th = `${td};background:#0f5132;color:#ffffff;text-align:left`;
  const cab = (t: string) => `<p style="margin:16px 0 6px;font-weight:bold;color:#0f5132">${h(t)}</p>`;
  const html = `<!doctype html><html><body style="font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#1f2937">`
    + `<p>${h(abertura)}</p><p>${h(intro)}</p>`
    + cab("RESUMO") + `<table style="border-collapse:collapse">${resumo.map(([k, v]) => `<tr><td style="${td};background:#eef4f0;font-weight:bold">${h(k)}</td><td style="${td}">${h(v)}</td></tr>`).join("")}</table>`
    + cab(n === 1 ? "MATERIAL" : "MATERIAIS")
    + `<table style="border-collapse:collapse"><tr>${["#", "SAP", "Descrição", "Aplicação", "Compra (RC)", "Classificação"].map((x) => `<th style="${th}">${x}</th>`).join("")}</tr>`
    + itens.map((i, k) => {
      const l = new Map(linhasItem(i));
      const obs = l.get("Observação");
      return `<tr><td style="${td}">${k + 1}</td><td style="${td}">${h(i.sap)}</td><td style="${td}">${h(nome(i))}${obs ? `<br><i>${h(obs)}</i>` : ""}</td>`
        + `<td style="${td}">${h(l.get("Aplicação") ?? "")}</td><td style="${td}">${h(l.get("Compra (RC)") ?? "")}</td><td style="${td}">${h(l.get("Classificação") ?? "")}</td></tr>`;
    }).join("") + `</table>`
    + `<p style="margin-top:16px">${h(fecho)}</p></body></html>`;
  return { assunto, texto, compacto, html };
}

const b64 = (v: string | Uint8Array) => Buffer.from(v).toString("base64").replace(/.{76}/g, "$&\r\n");
/** Assunto em ASCII fica como está; senão, palavras codificadas de até 45 bytes (sem partir um caractere), dobradas. */
function cabecalho(v: string): string {
  if (/^[\x20-\x7e]*$/.test(v)) return v;
  const partes: string[] = [];
  let atual = "";
  for (const ch of v) {
    if (Buffer.byteLength(atual + ch) > 45) { partes.push(atual); atual = ""; }
    atual += ch;
  }
  if (atual) partes.push(atual);
  return partes.map((x) => `=?UTF-8?B?${Buffer.from(x).toString("base64")}?=`).join("\r\n ");
}

/** Até quantos pedidos num e-mail / numa planilha. */
export const MAX_LOTE = 50;

/** Nomes de anexo sem repetição (o mesmo SAP em dois pedidos): o segundo ganha "_2" antes da extensão, o terceiro "_3"… */
export function nomesUnicos(nomes: string[]): string[] {
  const vistos = new Map<string, number>();
  return nomes.map((n) => {
    const k = (vistos.get(n) ?? 0) + 1;
    vistos.set(n, k);
    return k === 1 ? n : n.replace(/(\.[^.]*)?$/, (ext) => `_${k}${ext}`);
  });
}

/** Um anexo do .eml (`nome` já com a extensão). */
export interface AnexoEmail { nome: string; tipo: string; bytes: Uint8Array }

/** Mensagem .eml (rascunho não enviado) com o texto, o HTML e os anexos (foto e planilha). */
export function eml(d: Destinatarios, e: DadosEmail, anexos: AnexoEmail[], fronteira = "cm-" + Date.now().toString(36)): string {
  const alt = `${fronteira}-alt`;
  const linhas = [
    "X-Unsent: 1",
    // um endereço por linha dobrada: a linha não passa do limite de 998 caracteres
    `To: ${d.para.join(",\r\n ")}`,
    ...(d.cc.length ? [`Cc: ${d.cc.join(",\r\n ")}`] : []),
    `Subject: ${cabecalho(e.assunto)}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${fronteira}"`,
    "",
    `--${fronteira}`,
    `Content-Type: multipart/alternative; boundary="${alt}"`,
    "",
    `--${alt}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    b64(e.texto),
    `--${alt}`,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    b64(e.html),
    `--${alt}--`,
  ];
  for (const a of anexos) {
    const ext = (a.nome.match(/\.([A-Za-z0-9]{1,5})$/)?.[1] ?? "bin").toLowerCase();
    const base = a.nome.replace(/\.[^.]*$/, "").replace(/[^\w\-]+/g, "_").slice(0, 60) || "anexo";
    const nome = `${base}.${ext}`;
    linhas.push(`--${fronteira}`, `Content-Type: ${a.tipo}; name="${nome}"`, `Content-Disposition: attachment; filename="${nome}"`,
      "Content-Transfer-Encoding: base64", "", b64(a.bytes));
  }
  linhas.push(`--${fronteira}--`, "");
  return linhas.join("\r\n");
}

/** Tamanho máximo do link mailto: (o Windows/Outlook cortam por volta de 2.000 caracteres). */
export const MAX_MAILTO = 1900;

/**
 * Link mailto: (abre o Outlook direto; a foto vai colada pelo PCM, copiada pelo site). Tenta o texto completo, depois o
 * compacto; longo demais, corta o compacto pelo fim (o material vem primeiro) e só por último tira o Cc.
 */
export function mailto(d: Destinatarios, e: DadosEmail): string {
  const montar = (corpo: string, comCc: boolean) => {
    const q = [`subject=${encodeURIComponent(e.assunto)}`, ...(comCc && d.cc.length ? [`cc=${encodeURIComponent(d.cc.join(","))}`] : []),
      `body=${encodeURIComponent(corpo)}`];
    return `mailto:${d.para.map(encodeURIComponent).join(",")}?${q.join("&")}`;
  };
  for (const comCc of [true, false]) {
    for (const t of [e.texto, e.compacto]) if (montar(t, comCc).length <= MAX_MAILTO) return montar(t, comCc);
    // corta por caractere (um emoji partido ao meio faria o encodeURIComponent falhar)
    const letras = Array.from(e.compacto);
    let n = letras.length;
    while (n > 0 && montar(`${letras.slice(0, n).join("")}…`, comCc).length > MAX_MAILTO) n -= 50;
    if (n > 200) return montar(`${letras.slice(0, n).join("")}…`, comCc);
  }
  return montar("", false);
}

/** Outlook na Web (pedido do usuário, 06/12/2026: abrir sempre pelo navegador): tela de novo e-mail já preenchida. */
export const OUTLOOK_WEB = "https://outlook.office.com/mail/deeplink/compose";
/** O link do navegador aceita bem mais que o mailto:; acima disso vai o texto compacto. */
export const MAX_OUTLOOK_WEB = 12000;

/**
 * Link do Outlook na Web. Vai o e-mail inteiro como `mailtouri` (o mesmo formato que o Outlook na Web usa quando é o
 * programa de e-mail padrão do navegador): os parâmetros soltos `to`/`subject`/`body` não levam o Cc. Os anexos o PCM
 * arrasta (o site baixa a foto e a planilha); o link não leva arquivo.
 */
export function outlookWeb(d: Destinatarios, e: DadosEmail): string {
  const montar = (corpo: string) => {
    const q = [`subject=${encodeURIComponent(e.assunto)}`, ...(d.cc.length ? [`cc=${encodeURIComponent(d.cc.join(","))}`] : []),
      `body=${encodeURIComponent(corpo)}`];
    const uri = `mailto:${d.para.map(encodeURIComponent).join(",")}?${q.join("&")}`;
    return `${OUTLOOK_WEB}?mailtouri=${encodeURIComponent(uri)}`;
  };
  for (const t of [e.texto, e.compacto]) if (montar(t).length <= MAX_OUTLOOK_WEB) return montar(t);
  // muitos itens: corta o compacto pelo fim (a lista completa está na planilha anexa), sem partir um caractere
  const letras = Array.from(e.compacto);
  let n = letras.length;
  while (n > 0 && montar(`${letras.slice(0, n).join("")}…`).length > MAX_OUTLOOK_WEB) n -= 100;
  return montar(n > 0 ? `${letras.slice(0, n).join("")}…` : "");
}
