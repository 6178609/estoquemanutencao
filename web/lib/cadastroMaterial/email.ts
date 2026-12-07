import type { DadosPlanilha, Pedido } from "./regras";

/**
 * E-mail do pedido de cadastro de material (pedido do usuário, 06/12/2026): o PCM abre no Outlook (programa de e-mail
 * padrão do PC) um rascunho já pronto — destinatários da aba, assunto padrão, texto com os dados do pedido e a foto em
 * anexo. Funções puras: `.eml` com "X-Unsent: 1" (o Outlook abre como mensagem nova, com o anexo) e `mailto:` (sem anexo).
 * Destinatários no cadastro `cadastro_material_email.json` (repositório de dados; nunca no código). Testes em
 * testes/cadastroMaterial.test.ts.
 */

export const ARQ_EMAIL = "cadastro_material_email.json";
/** O cadastro guarda tudo numa chave só: { config: { para, cc, assunto, aprovadores, incluidores } }. */
export const CHAVE_EMAIL = "config";
export const ASSUNTO_PADRAO = "MATERIAL IMPRODUTIVO - INCLUSÃO DE MATERIAL NO ALMOXARIFADO";
export const MAX_DESTINATARIOS = 40;

/**
 * `aprovadores` (quem aprova o material) e `incluidores` (quem inclui depois da aprovação) são os nomes citados com "@" no texto
 * (pedido do usuário, 07/12/2026); opcionais, guardados só no repositório de dados.
 */
export interface Destinatarios { para: string[]; cc: string[]; assunto: string; aprovadores?: string[]; incluidores?: string[] }
export const MAX_NOMES = 10;

const EMAIL = /^[A-Za-z0-9._%+\-']{1,64}@[A-Za-z0-9.\-]{1,190}\.[A-Za-z]{2,24}$/;
const semControle = (v: unknown, max: number) => String(v ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max);
/** Nomes para o "@" (um por linha, vírgula ou ponto e vírgula; sem "@" repetido e sem e-mail). */
export function lerNomes(v: unknown): string[] {
  const lista = Array.isArray(v) ? v.map(String) : String(v ?? "").split(/[;,\n\r]+/);
  const vistos = new Set<string>();
  const out: string[] = [];
  for (const x of lista) {
    const n = semControle(x, 80).replace(/^@+/, "").replace(/[<>]/g, "").trim();
    if (!n || n.includes("@") || vistos.has(n.toLowerCase())) continue;
    vistos.add(n.toLowerCase()); out.push(n);
  }
  return out.slice(0, MAX_NOMES);
}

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
  return { para: lista(cad.para), cc: lista(cad.cc), assunto: semControle(cad.assunto, 150) || ASSUNTO_PADRAO,
    aprovadores: lerNomes(cad.aprovadores), incluidores: lerNomes(cad.incluidores) };
}

/** Confere o que o PCM digitou na aba. */
export function validarDestinatarios(e: { para: string; cc: string; assunto: string; aprovadores?: string; incluidores?: string }): { erro: string } | { dados: Destinatarios } {
  const para = lerEmails(e.para), cc = lerEmails(e.cc);
  const ruins = [...para.invalidos, ...cc.invalidos];
  if (ruins.length) return { erro: `E-mail inválido: ${ruins.slice(0, 3).join(", ")}.` };
  if (!para.emails.length) return { erro: "Informe ao menos um e-mail em “Para”." };
  if (para.emails.length > MAX_DESTINATARIOS || cc.emails.length > MAX_DESTINATARIOS) return { erro: `Até ${MAX_DESTINATARIOS} e-mails em cada campo.` };
  const cco = cc.emails.filter((x) => !para.emails.some((y) => y.toLowerCase() === x.toLowerCase()));
  return { dados: { para: para.emails, cc: cco, assunto: semControle(e.assunto, 150) || ASSUNTO_PADRAO,
    aprovadores: lerNomes(e.aprovadores), incluidores: lerNomes(e.incluidores) } };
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

const juntar = (partes: (string | false | undefined | null)[], sep = " · ") => partes.filter((x): x is string => !!x && !!x.trim()).join(sep);

/** "@A", "@A e @B", "@A, @B e @C". */
const citar = (nomes: string[]) => {
  const c = nomes.map((n) => `@${n}`);
  return c.length <= 1 ? (c[0] ?? "") : `${c.slice(0, -1).join(", ")} e ${c[c.length - 1]}`;
};

/** Grupos pelo Status da planilha (Estratégico, Comum); sem status = "MATERIAL"/"MATERIAIS". Mantém a ordem dos itens. */
function grupos(itens: ItemEmail[]): { titulo: string; itens: ItemEmail[] }[] {
  const mapa = new Map<string, ItemEmail[]>();
  for (const i of itens) {
    const st = i.planilha.status.trim();
    mapa.set(st, [...(mapa.get(st) ?? []), i]);
  }
  const lista = [...mapa.entries()];
  return lista.map(([st, its]) => ({
    titulo: st ? `MATERIA${its.length > 1 ? "IS" : "L"} ${st.toUpperCase()}${its.length > 1 ? "S" : ""}` : its.length > 1 ? "MATERIAIS" : "MATERIAL",
    itens: its,
  }));
}

/**
 * Assunto e corpo do e-mail de inclusão. Padrão do usuário (07/12/2026): "Prezados, Bom Dia!", o pedido de aprovação citando
 * quem aprova (@), o pedido de inclusão citando quem inclui depois (@) e, por material, só o básico: Código, Equipamento e
 * Utilização, agrupados pelo Status (ex.: MATERIAL ESTRATÉGICO). Os detalhes vão na planilha anexa; a assinatura, no Outlook.
 */
export function montarEmail(itens: ItemEmail[], d: Destinatarios): DadosEmail {
  const n = itens.length;
  const saps = itens.map((i) => i.sap);
  const assunto = n === 1 ? `${d.assunto} - SAP ${saps[0]}`
    : `${d.assunto} - ${n} ITENS - SAP ${saps.slice(0, 6).join(", ")}${n > 6 ? ` e mais ${n - 6}` : ""}`;
  const aprov = d.aprovadores ?? [], incl = d.incluidores ?? [];
  const itensTxt = n === 1 ? "do item abaixo" : `dos ${n} itens abaixo`;
  const abertura = "Prezados, Bom Dia!";
  const p1 = aprov.length
    ? `${citar(aprov)}, gostaria de solicitar a inclusão ${itensTxt}. Dessa forma, por gentileza, realize a aprovação do material para ser incluído.`
    : `Gostaria de solicitar a inclusão ${itensTxt}. Dessa forma, por gentileza, realizem a aprovação do material para ser incluído.`;
  const p2 = incl.length
    ? `${citar(incl)}, após aprovação, gostaria de seguirmos com a inclusão do material.`
    : "Após aprovação, gostaria de seguirmos com a inclusão do material.";
  const nome = (i: ItemEmail) => (i.catalogo || i.descricao).toUpperCase();
  const codigo = (i: ItemEmail) => `${i.sap}${nome(i) ? ` – ${nome(i)}` : ""}`;
  const equipamento = (i: ItemEmail) => (i.equipamento ? `${i.tag} – ${i.equipamento}` : i.tag);
  const utilizacao = (i: ItemEmail) => i.observacao.trim();
  const gs = grupos(itens);
  const bloco = (curto: boolean) => gs.flatMap((g) => [g.titulo, ...g.itens.flatMap((i) => {
    const u = utilizacao(i);
    const letras = Array.from(u); // sem partir um caractere (emoji)
    const uc = curto && letras.length > 80 ? `${letras.slice(0, 79).join("")}…` : u;
    return curto
      ? [juntar([`• Código: ${i.sap}`, `Equipamento: ${i.tag}`, uc && `Utilização: ${uc}`], " | ")]
      : [`• Código: ${codigo(i)}`, `   Equipamento: ${equipamento(i)}`, ...(u ? [`   Utilização: ${u}`] : [])];
  }), ""]);
  const texto = [abertura, "", p1, "", p2, "", ...bloco(false)].join("\r\n").trimEnd();
  const compacto = [abertura, "", p1, "", p2, "", ...bloco(true), "Detalhes de cada item na planilha anexa."].join("\r\n");
  const h = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const td = "padding:5px 9px;border:1px solid #d0d7d3;vertical-align:top";
  const th = `${td};background:#0f5132;color:#ffffff;text-align:left`;
  const html = `<!doctype html><html><body style="font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#1f2937">`
    + `<p>${h(abertura)}</p><p>${h(p1)}</p><p>${h(p2)}</p>`
    + gs.map((g) => `<p style="margin:16px 0 6px;font-weight:bold;color:#0f5132">${h(g.titulo)}</p>`
      + `<table style="border-collapse:collapse"><tr>${["Código", "Equipamento", "Utilização"].map((x) => `<th style="${th}">${x}</th>`).join("")}</tr>`
      + g.itens.map((i) => `<tr><td style="${td}">${h(codigo(i))}</td><td style="${td}">${h(equipamento(i))}</td><td style="${td}">${h(utilizacao(i))}</td></tr>`).join("")
      + `</table>`).join("")
    + `</body></html>`;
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
