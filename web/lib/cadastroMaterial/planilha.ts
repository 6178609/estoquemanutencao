import { type CelulaXlsx, gerarXlsxAbas } from "../exportacao/xlsx";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import type { Pedido } from "./regras";

/**
 * Planilha "Solicitação de Inclusão no Almoxarifado" do pedido (pedido do usuário, 06/12/2026): anexada ao e-mail, com as
 * mesmas colunas e a mesma ordem da aba "Solicitação de Inclusão" do modelo do almoxarifado (Código … Data), uma linha
 * por pedido. Valor total = quantidade × valor unitário; valor da retirada = retirada × valor unitário. Testado em
 * testes/cadastroMaterial.test.ts.
 */
export const TIPO_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const ABA_PLANILHA = "Solicitação de Inclusão";
export const COLUNAS_PLANILHA = [
  "Código", "Descrição", "umb", "Condição", "Vida utíl", "Previsão de consumo ?", "Classificação", "Condição", "Status",
  "Ponto Reabastecimento", "RC", "Retirada imediata após recebimento", "Valor da Retirada", "Valor Unitario", "Valor Total",
  "Utilização  Equipamento", "Fornecedor", "% Participação", "Solicitante", "RC", "Data",
] as const;
const LARGURAS = [12, 48, 7, 11, 11, 12, 14, 11, 14, 14, 8, 14, 13, 13, 13, 40, 28, 12, 26, 10, 12];

const dataBr = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short" }).format(d);
};
const centavos = (v: number) => Math.round(v * 100) / 100;

/** A linha da planilha (na ordem de COLUNAS_PLANILHA). `catalogo` = descrição do SAP no catálogo, se houver. */
export function linhaPlanilha(p: Pedido, o: { catalogo?: string; solicitante: string }): CelulaXlsx[] {
  const d = p.planilha;
  const sap = /^\d+$/.test(p.sap) && p.sap.length <= 15 ? Number(p.sap) : p.sap;
  const vezes = (q: number | null) => (q != null && d.valorUnitario != null ? centavos(q * d.valorUnitario) : null);
  const equipamento = p.equipamento.nome ? `${p.equipamento.tag} – ${p.equipamento.nome}` : p.equipamento.tag;
  return [
    sap, (o.catalogo || p.descricao).toUpperCase(), d.um.toUpperCase(), d.condicao, d.vidaUtil, d.previsao, d.classificacao, d.origem, d.status,
    d.ponto, d.quantidade, d.retirada, vezes(d.retirada), d.valorUnitario, vezes(d.quantidade),
    equipamento, d.fornecedor, d.participacao != null ? `${d.participacao.toLocaleString("pt-BR", { maximumFractionDigits: 4 })}%` : "", o.solicitante, d.rc, dataBr(p.criadoEm),
  ];
}

/** Índice da coluna "% Participação": calculada no envio (`comParticipacao`), não digitada. */
const COL_PARTICIPACAO = 17;

/**
 * As colunas do modelo que ainda ficam vazias com os dados do pedido (nome do cabeçalho; "RC" da coluna U = "RC (nº)"). A % de
 * participação não conta: sai sozinha ao montar a planilha dos pedidos selecionados.
 */
export function colunasVazias(p: Pedido, o: { catalogo?: string; solicitante: string }): string[] {
  return linhaPlanilha(p, o).flatMap((v, i) => (i !== COL_PARTICIPACAO && (v === "" || v == null) ? [i === 19 ? "RC (nº)" : COLUNAS_PLANILHA[i].trim()] : []));
}

/**
 * % Participação calculada (pedido do usuário, 07/12/2026): quanto o Valor Total (quantidade × valor unitário) de cada material
 * representa no total dos pedidos selecionados para o mesmo e-mail/planilha; a soma fecha 100% (a diferença do arredondamento vai
 * para o maior item). Sem valor total (ou total geral zero) a célula fica vazia.
 */
export function comParticipacao<T extends { p: Pedido }>(itens: T[]): T[] {
  const totais = itens.map(({ p }) => (p.planilha.quantidade != null && p.planilha.valorUnitario != null ? p.planilha.quantidade * p.planilha.valorUnitario : null));
  const soma = totais.reduce<number>((a, v) => a + (v ?? 0), 0);
  if (!(soma > 0)) return itens.map((it) => ({ ...it, p: { ...it.p, planilha: { ...it.p.planilha, participacao: null } } }));
  const pct = totais.map((v) => (v == null ? null : Math.round((v / soma) * 1e6) / 1e4));
  const maior = totais.reduce<number>((m, v, i) => ((v ?? -1) > (totais[m] ?? -1) ? i : m), 0);
  const resto = Math.round((100 - pct.reduce<number>((a, v) => a + (v ?? 0), 0)) * 1e4) / 1e4;
  if (pct[maior] != null) pct[maior] = Math.round((pct[maior]! + resto) * 1e4) / 1e4;
  return itens.map((it, i) => ({ ...it, p: { ...it.p, planilha: { ...it.p.planilha, participacao: pct[i] } } }));
}

/** O arquivo .xlsx do pedido. */
export function planilhaInclusao(itens: { p: Pedido; catalogo?: string; solicitante: string }[]): Uint8Array {
  return gerarXlsxAbas([{ nome: ABA_PLANILHA, colunas: COLUNAS_PLANILHA.map((titulo, i) => ({ titulo, largura: LARGURAS[i] })),
    linhas: itens.map(({ p, ...o }) => linhaPlanilha(p, o)) }]);
}

/** Nome do arquivo anexado. */
export const arquivoPlanilha = (p: Pick<Pedido, "sap">) => `Solicitacao_Inclusao_Almoxarifado_SAP_${p.sap.replace(/\D/g, "")}.xlsx`;

/**
 * Modelo original do almoxarifado (pedido do usuário, 06/12/2026: "seguir com mesma planilha original"). O .xlsm fica só no
 * repositório de dados (tem a aba BD com dados da empresa) em MODELO_PLANILHA; o site copia o arquivo inteiro e troca só a
 * linha 8 da aba "Solicitação de Inclusão" (Código … Data), com os estilos da própria linha, e pede ao Excel que recalcule ao
 * abrir (totais da linha 6 e Valor Total = O8*L8). Sem o modelo, fica a planilha simples acima (.xlsx).
 */
export const MODELO_PLANILHA = "app/modelos/solicitacao_inclusao_almoxarifado.xlsm";
export const TIPO_XLSM = "application/vnd.ms-excel.sheet.macroEnabled.12";
const LINHA_MODELO = 8;
const COLUNAS_MODELO = ["B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O", "P", "Q", "R", "S", "T", "U", "V"] as const;

const escXml = (s: string) =>
  s.replace(/[^\t\n\r -퟿-�\u{10000}-\u{10FFFF}]/gu, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** Data de Brasília do ISO em número de série do Excel (1 = 01/01/1900). */
export function serialExcel(iso: string): number | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const [a, m, dia] = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d).split("-").map(Number);
  return Date.UTC(a, m - 1, dia) / 86_400_000 + 25_569;
}

/** O caminho (dentro do zip) da aba pelo nome, lendo workbook.xml e as relações. */
function caminhoDaAba(arq: Record<string, Uint8Array>, nome: string): string | null {
  const txt = (k: string) => (arq[k] ? strFromU8(arq[k]) : "");
  const wb = txt("xl/workbook.xml");
  const des = (s: string) => s.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  const aba = [...wb.matchAll(/<sheet\b[^>]*>/g)].map((m) => m[0])
    .find((t) => des(/\bname="([^"]*)"/.exec(t)?.[1] ?? "") === nome);
  const rid = aba && /\br:id="([^"]+)"/.exec(aba)?.[1];
  if (!rid) return null;
  const rel = [...txt("xl/_rels/workbook.xml.rels").matchAll(/<Relationship\b[^>]*>/g)].map((m) => m[0])
    .find((t) => /\bId="([^"]+)"/.exec(t)?.[1] === rid);
  const alvo = rel && /\bTarget="([^"]+)"/.exec(rel)?.[1];
  if (!alvo) return null;
  return alvo.startsWith("/") ? alvo.slice(1) : `xl/${alvo}`;
}

/** Um pedido da planilha, com a descrição do catálogo e o nome de quem pediu. */
export interface ItemPlanilha { p: Pedido; catalogo?: string; solicitante: string }

/** "B8" ou "O8:O8" → até a última linha; só a referência inteira à linha 8 ("B8:B500", "A1:B8" e "$B$8" ficam como estão). */
const ateUltima = (t: string, ultima: number) =>
  t.replace(/(?<![\w$:])([A-Z]{1,3})8(?::([A-Z]{1,3})8)?(?![\d:])/g, (_, a: string, b?: string) => `${a}${LINHA_MODELO}:${b ?? a}${ultima}`);

/** sqref (faixas separadas por espaço): só a faixa que é inteira da linha 8 passa a ir até a última. */
const faixas = (t: string, ultima: number) =>
  t.split(" ").map((f) => (/^[A-Z]{1,3}8(:[A-Z]{1,3}8)?$/.test(f) ? ateUltima(f, ultima) : f)).join(" ");

/**
 * O modelo original com uma linha por pedido a partir da 8 (pedido do usuário, 06/12/2026: vários materiais num e-mail só), com
 * os estilos da linha 8; com mais de um, os totais da linha 6, as listas e as cores condicionais passam a cobrir todas as linhas.
 * Lança erro se o arquivo não tiver a aba ou a linha do modelo.
 */
export function preencherModelo(modelo: Uint8Array, itens: ItemPlanilha[]): Uint8Array {
  if (!itens.length) throw new Error("Nenhum pedido para a planilha.");
  const arq = unzipSync(modelo);
  const aba = caminhoDaAba(arq, ABA_PLANILHA);
  if (!aba || !arq[aba]) throw new Error("O modelo não tem a aba \"Solicitação de Inclusão\".");
  let xml = strFromU8(arq[aba]);
  const linhaRe = (r: number) => new RegExp(`<row\\b[^>]*\\br="${r}"[^>]*?(?:/>|>[\\s\\S]*?</row>)`);
  const atual = linhaRe(LINHA_MODELO).exec(xml)?.[0];
  if (!atual) throw new Error("O modelo não tem a linha de exemplo.");
  const ultima = LINHA_MODELO + itens.length - 1;
  const abre = /^<row\b[^>]*?(?=\/?>)/.exec(atual)![0];
  const estilo = new Map([...atual.matchAll(/<c\b[^>]*\br="([A-Z]+)\d+"[^>]*>/g)].map((m) => [m[1], /\bs="(\d+)"/.exec(m[0])?.[1]]));
  // a fórmula do Valor Total da própria linha do modelo; compartilhada (ou ausente) vira O*L simples em cada linha
  const dentroP = /<c\b[^>]*\br="P\d+"[^>]*?(?:\/>|>([\s\S]*?)<\/c>)/.exec(atual)?.[1] ?? "";
  const fModelo = /<f\b[^>]*?(?:\/>|>[\s\S]*?<\/f>)/.exec(dentroP)?.[0];
  const formula = (r: number) => (fModelo && /^<f>[^<]*<\/f>$/.test(fModelo)
    ? fModelo.replace(/\b([A-Z]{1,3})(\$?)8(?!\d)/g, `$1$2${r}`) : `<f>O${r}*L${r}</f>`);
  const linha = ({ p, catalogo, solicitante }: ItemPlanilha, r: number) => {
    const d = p.planilha;
    // % Participação no modelo é formato 0,0% (1 = 100%); Data é data do Excel
    const valores: (string | number | null)[] = linhaPlanilha(p, { catalogo, solicitante }).map((v) => (v === "" || v == null ? null : (v as string | number)));
    valores[17] = d.participacao != null ? d.participacao / 100 : null;
    valores[20] = serialExcel(p.criadoEm);
    const celulas = COLUNAS_MODELO.map((col, i) => {
      const s = estilo.get(col) ? ` s="${estilo.get(col)}"` : "";
      const ref = `${col}${r}`;
      const v = valores[i];
      if (col === "P") return `<c r="${ref}"${s}>${formula(r)}${typeof v === "number" ? `<v>${v}</v>` : ""}</c>`;
      if (v == null) return `<c r="${ref}"${s}/>`;
      if (typeof v === "number") return Number.isFinite(v) ? `<c r="${ref}"${s}><v>${v}</v></c>` : `<c r="${ref}"${s}/>`;
      return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${escXml(v)}</t></is></c>`;
    });
    return `${abre.replace(/\br="8"/, `r="${r}"`)}>${celulas.join("")}</row>`;
  };
  // as linhas que o modelo já tivesse no lugar das novas saem
  for (let r = LINHA_MODELO + 1; r <= ultima; r++) {
    const velha = linhaRe(r).exec(xml)?.[0];
    if (velha) xml = xml.replace(velha, () => "");
  }
  const novas = itens.map((it, k) => linha(it, LINHA_MODELO + k)).join("");
  // por índice, não por replace(texto): "$&", "$'" etc. do texto digitado não podem virar padrão de substituição
  const i = xml.indexOf(atual);
  xml = `${xml.slice(0, i)}${novas}${xml.slice(i + atual.length)}`;
  // os totais da linha 6: sem o valor guardado do exemplo (a pré-visualização mostraria o total antigo) e, com vários pedidos, até a última
  xml = xml.replace(/(<row\b[^>]*\br="6"[^>]*(?<!\/)>)([\s\S]*?)(<\/row>)/, (_, a: string, corpo: string, b: string) =>
    a + corpo.replace(/<f>([^<]*)<\/f>(?:<v>[^<]*<\/v>)?/g, (__, f: string) => `<f>${ultima > LINHA_MODELO ? ateUltima(f, ultima) : f}</f>`) + b);
  if (ultima > LINHA_MODELO) {
    xml = xml
      .replace(/(<(?:conditionalFormatting|dataValidation)\b[^>]*\bsqref=")([^"]*)/g, (_, a: string, r: string) => a + faixas(r, ultima))
      .replace(/(<xm:sqref>)([^<]*)/g, (_, a: string, r: string) => a + faixas(r, ultima))
      .replace(/(<dimension ref="[A-Z]{1,3}\d+:[A-Z]{1,3})(\d+)"/, (m, a: string, n: string) => (Number(n) < ultima ? `${a}${ultima}"` : m));
  }
  arq[aba] = strToU8(xml);
  // o Excel recalcula os totais e o Valor Total ao abrir
  const wb = strFromU8(arq["xl/workbook.xml"]);
  arq["xl/workbook.xml"] = strToU8(/<calcPr\b/.test(wb)
    ? wb.replace(/<calcPr\b([^>]*?)\s*(\/?)>/, (_, at: string, b: string) => `<calcPr${at.replace(/\s*fullCalcOnLoad="[^"]*"/, "")} fullCalcOnLoad="1"${b ? "/" : ""}>`)
    : wb.replace("</workbook>", '<calcPr fullCalcOnLoad="1"/></workbook>'));
  return zipSync(arq, { level: 6 });
}

/** Nome do arquivo de vários pedidos (um pedido: o nome com o código SAP). */
export const arquivoLote = (ps: Pick<Pedido, "sap">[], ext: "xlsx" | "xlsm") => (ps.length === 1
  ? arquivoPlanilha(ps[0]).replace(/\.xlsx$/, `.${ext}`)
  : `Solicitacao_Inclusao_Almoxarifado_${ps.length}_itens_${new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date())}.${ext}`);

