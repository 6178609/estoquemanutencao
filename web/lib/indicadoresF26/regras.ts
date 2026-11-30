import { chave } from "../dados/texto";
import { inicioDoMes, somarMeses, type Dia } from "../wcm/util";
import type { Nota, Operacao, Ordem } from "../wcm/preparo";

/**
 * Indicadores F26 — recriação de duas páginas da dashboard Power BI "Indicadores - Manutenção F26" (pedido do
 * usuário, 30/11/2026): o plano mensal P1M (aba Planos) e o backlog de notas (aba Notas). Só regras puras: filtros,
 * contagens, taxas e agrupamentos; as telas leem as bases preparadas (IW38, IW38OP, IW28) e chamam estas funções.
 */

// ----------------------------------------------------------------------------
// Comuns
// ----------------------------------------------------------------------------
/** Rótulo dos valores vazios nas listas e agrupamentos (o "(Em branco)" do Power BI). */
export const VAZIO = "(vazio)";
const rot = (v: string | null | undefined) => (v ?? "").trim() || VAZIO;

/** Palavras do texto (maiúsculas, sem acento). */
const palavras = (t: string) => new Set(chave(t).split(" ").filter(Boolean));

/** Busca por texto: todos os termos digitados aparecem no texto (sem acento, maiúsculas). */
export function contemTermos(textoAlvo: string, busca: string): boolean {
  const ts = chave(busca).split(" ").filter(Boolean);
  if (!ts.length) return true;
  const alvo = chave(textoAlvo);
  return ts.every((t) => alvo.includes(t));
}

/** Período padrão: o mês do dia dado (o "hoje" de Brasília), do dia 1 ao último dia. */
export function mesDe(hoje: Dia): [Dia, Dia] {
  const ini = inicioDoMes(hoje);
  return [ini, somarMeses(ini, 1) - 1];
}

const noPeriodo = (d: Dia | null | undefined, ini: Dia | null, fim: Dia | null) =>
  (ini == null && fim == null) || (d != null && (ini == null || d >= ini) && (fim == null || d <= fim));

/** Filtro de lista (multi) + busca de texto no mesmo campo. Lista vazia e busca vazia = não filtra. */
export interface FiltroTexto { valores?: string[]; busca?: string }
function passa(valor: string, f: FiltroTexto | undefined): boolean {
  if (!f) return true;
  if (f.valores?.length && !f.valores.includes(rot(valor))) return false;
  return !f.busca || contemTermos(valor, f.busca);
}

/** Opções de um filtro: valores distintos com a contagem, mais frequentes primeiro. */
/** Opções de um filtro: as `max` mais frequentes, mais as já escolhidas (o resto se acha pela busca de texto). */
export function opcoes<T>(xs: T[], campo: (x: T) => string, escolhidas: string[] = [], max = 300): { valor: string; n: number }[] {
  const m = new Map<string, number>();
  for (const x of xs) { const v = rot(campo(x)); m.set(v, (m.get(v) ?? 0) + 1); }
  const todas = [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR")).map(([valor, n]) => ({ valor, n }));
  const fica = new Set(escolhidas);
  return todas.filter((o, i) => i < max || fica.has(o.valor));
}

export const taxa = (n: number, d: number): number | null => (d ? n / d : null);

// ----------------------------------------------------------------------------
// P1M — Planos mensais (IW38 com plano + IW38OP)
// ----------------------------------------------------------------------------
/**
 * Operação finalizada (medida [Finalizadas] da dashboard, definida pelo usuário em 30/11/2026):
 * CALCULATE(COUNTA('IW38OP'[Status]), 'IW38OP'[Status] IN {"FINALIZADA"}), em que Status = "FINALIZADA" quando o
 * Status do sistema da operação (IW38OP) traz a palavra CONF ou ENTE. Compara por palavra inteira, em maiúsculas
 * ("CONF" conta; "ABER", "LIB" e palavras que só contêm CONF/ENTE dentro de outra não contam).
 */
export const STATUS_FINALIZADA = ["CONF", "ENTE"] as const;

export function operacaoFinalizada(statusSistema: string): boolean {
  const ps = palavras(statusSistema);
  return STATUS_FINALIZADA.some((s) => ps.has(s));
}

/** Ordem com "Plano de manutenção" preenchido (as do P1M). */
export const temPlano = (o: Pick<Ordem, "plano">) => (o.plano ?? "").trim() !== "";

/** Uma linha do P1M: uma operação (IW38OP) com os dados da sua ordem (IW38). Ordem sem operação = linha sem operação. */
export interface LinhaP1M {
  ordem: string; tipoOrdem: string; plano: string; texto: string; inicio: Dia | null; fim: Dia | null;
  /** "" quando a ordem não tem operação na IW38OP (não conta em Operações) */
  operacao: string; textoOperacao: string; centroTrabalho: string;
  /** Status do sistema da operação (o da ordem quando não há operação) */
  status: string; finalizada: boolean;
  tag: string; equipamento: string; codigoEquipamento: string; situacao: string; localizacao: string; local: string;
}

type CampoFn = (codigoEquipamento: string) => string;

/**
 * Monta as linhas do P1M: ordens da IW38 com plano preenchido e "Data-base do início" no período, cada uma com as suas
 * operações da IW38OP (relação pela Ordem). TAG = Campo de ordenação da operação, senão o da ordem, senão o campo
 * geral do equipamento (`campoEq`, o do site). Situação (Conds.instal.) e Localização: os da operação, senão os da ordem.
 */
export function linhasP1M(ordens: Ordem[], ops: Operacao[], ini: Dia, fim: Dia, campoEq: CampoFn = () => ""): LinhaP1M[] {
  const doMes = ordens.filter((o) => temPlano(o) && o.inicio != null && o.inicio >= ini && o.inicio <= fim);
  const porOrdem = new Map<string, Operacao[]>();
  const quer = new Set(doMes.map((o) => o.ordem));
  for (const op of ops) if (quer.has(op.ordem)) {
    const l = porOrdem.get(op.ordem);
    if (l) l.push(op); else porOrdem.set(op.ordem, [op]);
  }
  const out: LinhaP1M[] = [];
  for (const o of doMes) {
    const base = {
      ordem: o.ordem, tipoOrdem: o.tipo, plano: o.plano.trim(), texto: o.texto, inicio: o.inicio, fim: o.fim,
      equipamento: o.objeto, codigoEquipamento: o.equipamento,
    };
    const tagOrdem = o.campo || campoEq(o.equipamento || o.objeto);
    const lista = porOrdem.get(o.ordem);
    if (!lista?.length) {
      out.push({ ...base, operacao: "", textoOperacao: "", centroTrabalho: o.centroTrabalho, status: o.statusSistema,
        finalizada: false, tag: tagOrdem, situacao: o.conds ?? "", localizacao: o.localizacao, local: o.local });
      continue;
    }
    for (const op of lista) out.push({
      ...base, operacao: op.operacao, textoOperacao: op.textoOperacao, centroTrabalho: op.centroTrabalho, status: op.statusSistema,
      finalizada: operacaoFinalizada(op.statusSistema), tag: op.campo || tagOrdem, situacao: op.conds || o.conds || "",
      localizacao: op.localizacao || o.localizacao, local: op.local || o.local,
      equipamento: o.objeto || op.objeto, codigoEquipamento: o.equipamento || op.equipamento,
    });
  }
  return out;
}

export interface FiltroP1M {
  situacoes?: string[]; localizacoes?: string[]; status?: FiltroTexto; tag?: FiltroTexto; equipamento?: FiltroTexto;
}

export function filtrarP1M(xs: LinhaP1M[], f: FiltroP1M): LinhaP1M[] {
  const sit = f.situacoes ?? [], loc = f.localizacoes ?? [];
  return xs.filter((x) => (!sit.length || sit.includes(rot(x.situacao))) && (!loc.length || loc.includes(rot(x.localizacao)))
    && passa(x.status, f.status) && passa(x.tag, f.tag) && passa(x.equipamento, f.equipamento));
}

export interface ResumoP1M {
  ordens: number; operacoes: number; finalizadas: number;
  /** Tx. Execução = Finalizadas ÷ Operações (COUNTA de Operação); null sem operação */
  taxaExecucao: number | null;
}

export function resumoP1M(xs: LinhaP1M[]): ResumoP1M {
  const ordens = new Set(xs.map((x) => x.ordem)).size;
  const comOp = xs.filter((x) => x.operacao !== "");
  const finalizadas = comOp.filter((x) => x.finalizada).length;
  return { ordens, operacoes: comOp.length, finalizadas, taxaExecucao: taxa(finalizadas, comOp.length) };
}

export interface GrupoP1M extends ResumoP1M { rotulo: string }

/** Agrupa as linhas do P1M (ordens distintas, operações, finalizadas e taxa por grupo), maiores primeiro. */
export function agruparP1M(xs: LinhaP1M[], campo: (x: LinhaP1M) => string, por: "ordens" | "operacoes" = "operacoes"): GrupoP1M[] {
  const m = new Map<string, LinhaP1M[]>();
  for (const x of xs) { const k = rot(campo(x)); const l = m.get(k); if (l) l.push(x); else m.set(k, [x]); }
  return [...m.entries()].map(([rotulo, l]) => ({ rotulo, ...resumoP1M(l) }))
    .sort((a, b) => b[por] - a[por] || a.rotulo.localeCompare(b.rotulo, "pt-BR"));
}

/** Operações e finalizadas por dia da Data-base do início (dias do período, em ordem). */
export function porDiaP1M(xs: LinhaP1M[], ini: Dia, fim: Dia): { dia: Dia; operacoes: number; finalizadas: number }[] {
  const out: { dia: Dia; operacoes: number; finalizadas: number }[] = [];
  const m = new Map<Dia, { operacoes: number; finalizadas: number }>();
  for (const x of xs) if (x.operacao !== "" && x.inicio != null) {
    const v = m.get(x.inicio) ?? { operacoes: 0, finalizadas: 0 };
    v.operacoes++; if (x.finalizada) v.finalizadas++;
    m.set(x.inicio, v);
  }
  for (let d = ini; d <= fim; d++) out.push({ dia: d, ...(m.get(d) ?? { operacoes: 0, finalizadas: 0 }) });
  return out;
}

// ----------------------------------------------------------------------------
// Backlog de notas (IW28)
// ----------------------------------------------------------------------------
/** Uma nota do backlog F26, com a TAG resolvida. */
export interface LinhaNotaF26 {
  nota: string; ordem: string; tipoNota: string; centroTrabalho: string; data: Dia | null; local: string; equipamento: string;
  descricao: string; codigoEquipamento: string; notificador: string; localizacao: string; codigoAbc: string; tag: string;
}

/** As notas da IW28 com a TAG (Campo de ordenação da nota, senão o campo geral do equipamento). */
export function linhasNotas(notas: Nota[], campoEq: CampoFn = () => ""): LinhaNotaF26[] {
  return notas.map((n) => ({
    nota: n.nota, ordem: (n.ordem ?? "").trim(), tipoNota: n.tipoNota, centroTrabalho: n.centroTrabalho, data: n.dataNota ?? n.data,
    local: n.local, equipamento: n.objeto, descricao: n.descricao, codigoEquipamento: n.equipamento, notificador: n.notificador,
    localizacao: n.localizacao, codigoAbc: n.codigoAbc, tag: n.campo || campoEq(n.equipChave || n.equipamento || n.objeto),
  }));
}

export interface FiltroNotasF26 {
  ini?: Dia | null; fim?: Dia | null; localizacoes?: string[]; tag?: FiltroTexto; equipamento?: FiltroTexto;
  /** DETALHAMENTO: busca de texto na Descrição */
  detalhe?: string;
}

export function filtrarNotas(xs: LinhaNotaF26[], f: FiltroNotasF26): LinhaNotaF26[] {
  const loc = f.localizacoes ?? [];
  return xs.filter((x) => noPeriodo(x.data, f.ini ?? null, f.fim ?? null) && (!loc.length || loc.includes(rot(x.localizacao)))
    && passa(x.tag, f.tag) && passa(x.equipamento, f.equipamento) && (!f.detalhe || contemTermos(x.descricao, f.detalhe)));
}

export interface ResumoNotas {
  /** DISTINCTCOUNT(Nota) */
  notas: number;
  /** ordens distintas não vazias (cartão "Ordens") */
  ordens: number;
  /** DISTINCTCOUNT(Ordem) do DAX: conta o vazio como 1 valor distinto quando existe nota sem ordem */
  ordensDax: number;
  semOrdem: number;
  /** Tx Conversão NOTAS = DISTINCTCOUNT(Ordem) ÷ DISTINCTCOUNT(Nota) */
  taxaConversao: number | null;
}

/**
 * Tx Conversão NOTAS = DISTINCTCOUNT('IW28'[Ordem]) ÷ DISTINCTCOUNT('IW28'[Nota]) — fórmula do usuário, replicada com a
 * semântica do DAX: DISTINCTCOUNT conta o valor vazio (BLANK) como 1 valor distinto. Então, se há ao menos uma nota
 * sem ordem, o numerador = ordens distintas + 1 (ex.: 3 notas, 1 ordem e 2 sem ordem → 2 ÷ 3).
 */
export function resumoNotas(xs: LinhaNotaF26[]): ResumoNotas {
  const notas = new Set(xs.map((x) => x.nota)).size;
  const todas = new Set(xs.map((x) => x.ordem));
  const temVazio = todas.has("");
  const ordens = todas.size - (temVazio ? 1 : 0);
  return { notas, ordens, ordensDax: todas.size, semOrdem: xs.filter((x) => !x.ordem).length, taxaConversao: taxa(todas.size, notas) };
}

export interface GrupoNotas extends ResumoNotas { rotulo: string }

/** Agrupa as notas (notas distintas, ordens e Tx Conversão por grupo), mais notas primeiro. */
export function agruparNotas(xs: LinhaNotaF26[], campo: (x: LinhaNotaF26) => string): GrupoNotas[] {
  const m = new Map<string, LinhaNotaF26[]>();
  for (const x of xs) { const k = rot(campo(x)); const l = m.get(k); if (l) l.push(x); else m.set(k, [x]); }
  return [...m.entries()].map(([rotulo, l]) => ({ rotulo, ...resumoNotas(l) }))
    .sort((a, b) => b.notas - a.notas || a.rotulo.localeCompare(b.rotulo, "pt-BR"));
}
