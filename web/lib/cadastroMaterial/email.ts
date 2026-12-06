import { type Pedido, solicitanteDe } from "./regras";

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

const dataBr = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short" }).format(d);
};

/** Dados do equipamento no IH08 que entram no e-mail (todos opcionais). */
export interface FichaAtivo { campo?: string; local?: string; localizacao?: string; centroCusto?: string; abc?: string }
export interface SecaoEmail { titulo: string; linhas: [string, string][] }
/** `compacto` = o mesmo conteúdo sem marcadores e com frases curtas, para o mailto: (limite de tamanho do link). */
export interface DadosEmail { assunto: string; secoes: SecaoEmail[]; texto: string; compacto: string; html: string }

/** Endereço do pedido no site (a lista filtrada pelo código SAP). */
export const linkPedido = (site: string, p: Pick<Pedido, "sap">) => `${site.replace(/\/+$/, "")}/cadastro_material?${new URLSearchParams({ q: p.sap })}`;

/** A frase dos anexos (a planilha vai sempre; a foto, quando há). */
export const fraseAnexos = (comFoto: boolean) => comFoto
  ? "Seguem em anexo a foto do material e a planilha de solicitação de inclusão preenchida."
  : "Segue em anexo a planilha de solicitação de inclusão preenchida.";

/**
 * Assunto e corpo descritivo do pedido (pedido do usuário, 06/12/2026): apresentação, seções numeradas (material,
 * aplicação com os dados do IH08, observação, dados da solicitação com o link do pedido no site), a foto, o pedido de
 * confirmação e a assinatura. O material vem primeiro: o mailto: longo é cortado pelo fim.
 * `remetente` assina; `catalogo` = descrição do SAP no catálogo; `ativo` = ficha do IH08; `link` = o pedido no site.
 */
export function montarEmail(p: Pedido, d: Destinatarios, o: { remetente: string; catalogo?: string; ativo?: FichaAtivo; link?: string }): DadosEmail {
  const solicitante = solicitanteDe(p);
  const so = (pares: [string, string | undefined][]) => pares.filter((x): x is [string, string] => !!x[1]?.trim()).map(([k, v]) => [k, v.trim()] as [string, string]);
  const a = o.ativo ?? {};
  const equipamento = p.equipamento.nome ? `${p.equipamento.tag} – ${p.equipamento.nome}` : p.equipamento.tag;
  const secoes: SecaoEmail[] = [
    { titulo: "Material", linhas: so([["Código SAP", p.sap], ["Descrição informada", p.descricao], ["Descrição no catálogo (SAP)", o.catalogo],
      ["Tipo", "Material improdutivo (manutenção)"]]) },
    { titulo: "Aplicação", linhas: so([["Equipamento", equipamento], ["TAG", a.campo && a.campo !== p.equipamento.tag ? a.campo : ""],
      ["Local de instalação", a.local], ["Localização", a.localizacao], ["Centro de custo", a.centroCusto], ["Criticidade (ABC)", a.abc]]) },
    ...(p.observacao.trim() ? [{ titulo: "Observação do solicitante", linhas: so([["Observação", p.observacao]]) }] : []),
    { titulo: "Dados da solicitação", linhas: so([["Solicitado por", solicitante], ["Data do pedido", dataBr(p.criadoEm)], ["Pedido no site", o.link]]) },
  ];
  const assunto = `${d.assunto} - SAP ${p.sap}`;
  const abertura = "Prezados,";
  const intro = `Solicito, por gentileza, a inclusão do material SAP ${p.sap} no almoxarifado como material improdutivo, `
    + `para que fique disponível em estoque para a manutenção do equipamento ${p.equipamento.tag}. Seguem abaixo os dados do pedido registrado na Central de Manutenção.`;
  const foto = fraseAnexos(!!p.foto);
  const fecho = "Peço, por favor, a confirmação assim que o material for incluído no almoxarifado (código e endereço de armazenagem). Em caso de dúvida, fico à disposição.";
  const assinatura = ["Atenciosamente,", o.remetente, "PCM – Manutenção"].filter(Boolean);
  const texto = [abertura, "", intro, "",
    ...secoes.flatMap((s, i) => [`${i + 1}. ${s.titulo.toUpperCase()}`, ...s.linhas.map(([k, v]) => `   • ${k}: ${v}`), ""]),
    ...(foto ? [foto, ""] : []), fecho, "", ...assinatura].join("\r\n");
  const compacto = [abertura, "", `Solicito a inclusão do material SAP ${p.sap} no almoxarifado (material improdutivo) para a manutenção do equipamento ${p.equipamento.tag}.`, "",
    ...secoes.flatMap((s) => [s.titulo.toUpperCase(), ...s.linhas.filter(([k]) => k !== "Tipo").map(([k, v]) => `${k}: ${v}`), ""]),
    p.foto ? "Anexos: foto do material e planilha de inclusão." : "Anexo: planilha de inclusão.", "", "Peço a confirmação após a inclusão (código e endereço de armazenagem).", "", ...assinatura].join("\r\n");
  const h = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const td = "padding:6px 10px;border:1px solid #d0d7d3;vertical-align:top";
  const valor = (k: string, v: string) => k === "Pedido no site" && /^https?:\/\//.test(v) ? `<a href="${h(v)}">${h(v)}</a>` : h(v);
  const tabela = (s: SecaoEmail, i: number) => `<p style="margin:16px 0 6px;font-weight:bold;color:#0f5132">${i + 1}. ${h(s.titulo.toUpperCase())}</p>`
    + `<table style="border-collapse:collapse;min-width:420px">${s.linhas.map(([k, v]) => `<tr><td style="${td};background:#eef4f0;font-weight:bold;width:190px">${h(k)}</td><td style="${td}">${valor(k, v)}</td></tr>`).join("")}</table>`;
  const html = `<!doctype html><html><body style="font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#1f2937">`
    + `<p>${h(abertura)}</p><p>${h(intro)}</p>`
    + secoes.map(tabela).join("")
    + (foto ? `<p style="margin-top:16px">${h(foto)}</p>` : "")
    + `<p style="margin-top:16px">${h(fecho)}</p>`
    + `<p>${assinatura.map(h).join("<br>")}</p></body></html>`;
  return { assunto, secoes, texto, compacto, html };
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
  const completo = montar(e.texto);
  return completo.length <= MAX_OUTLOOK_WEB ? completo : montar(e.compacto);
}
