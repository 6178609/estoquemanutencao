import { normalizarBusca } from "@/lib/dados/texto";
import { casaTermos, inativo as inativoLista } from "@/lib/equipamentos/lista";
import { linhasP1M, mesDe, operacaoFinalizada, resumoP1M } from "@/lib/indicadoresF26/regras";
import type { Equipamento, Nota, Operacao, Ordem } from "@/lib/wcm/preparo";
import { PENDENTES } from "@/lib/wcm/preparo";
import type { Dia } from "@/lib/wcm/util";

/**
 * Regras puras da Planta 3D (aba `planta_3d`, spec docs/superpowers/specs/2026-11-30-planta-3d-design.md): áreas (locais de
 * instalação) e galpões (Localização), semáforo, resumo por área e por galpão, grade automática das ilhas e detalhe da área.
 * Nada aqui lê arquivo: o servidor (`dados.ts`) monta a entrada a partir das bases do SAP. Testado em testes/planta3d.test.ts.
 */

/** Em maiúsculas como os demais nomes de área (`nomeArea`), para o detalhe, o "Outros" e as posições salvas acharem a área. */
export const SEM_LOCAL = "SEM LOCAL";
export const SEM_GALPAO = "Sem galpão";
/** Seletor de galpão: "" = toda a fábrica. */
export const TODA_FABRICA = "";

/**
 * Limites do semáforo (por área, no período):
 * - vermelho: quebra nos últimos `diasAlerta` dias OU backlog ≥ `backlogAlto` ordens abertas por equipamento ativo;
 * - amarelo: quebra no período OU backlog ≥ `backlogMedio` ordens abertas por equipamento ativo;
 * - verde: o resto. Área sem equipamento ativo conta como 1 equipamento (o backlog não vira infinito).
 */
export const LIMITES = { diasAlerta: 7, backlogAlto: 6, backlogMedio: 3 } as const;

export type Situacao = "verde" | "amarelo" | "vermelho";
export const ROTULO_SITUACAO: Record<Situacao, string> = { vermelho: "Crítica", amarelo: "Atenção", verde: "Normal" };

/** Períodos do seletor (dias até a data dos dados). */
export const PERIODOS = [7, 30, 90, 365] as const;
export const PERIODO_PADRAO = 30;
export function lerPeriodo(v: unknown): number {
  const n = Number(String(v ?? "").trim());
  return (PERIODOS as readonly number[]).includes(n) ? n : PERIODO_PADRAO;
}

/** Máquinas desenhadas por ilha (equipamentos principais); o resto fica agregado em "+N". */
export const MAX_MAQUINAS = 12;

// ----------------------------------------------------------------------------
// Entrada (montada no servidor a partir das bases do SAP)
// ----------------------------------------------------------------------------
/** Uma quebra já consolidada (regra do site: notas de quebra + ordens YM11 sem nota, um evento por equipamento e dia). */
export interface QuebraPlanta {
  equipChave: string; data: Dia | null; horasReparo: number | null; local: string; localizacao: string;
  ordem: string; nota: string; descricao: string; objeto: string;
}

export interface EntradaPlanta {
  ordens: Ordem[];
  notas: Nota[];
  operacoes: Operacao[];
  equipamentos: Equipamento[];
  quebras: QuebraPlanta[];
  /** data dos dados (o "hoje" dos indicadores) */
  hoje: Dia;
}

const limpa = (s: string | null | undefined) => String(s ?? "").replace(/\s+/g, " ").trim();
/** Comparação pt-BR (o mesmo resultado de `localeCompare(_, "pt-BR")`, com o colador montado uma vez: muito mais rápido em listas grandes). */
const COLADOR = new Intl.Collator("pt-BR");
const comparar = COLADOR.compare;
/**
 * Memória dos textos já normalizados (local de instalação e Localização se repetem milhares de vezes nas ~72 mil ordens):
 * cada texto passa pela regex uma vez só. Limitada para não crescer sem fim entre bases.
 */
function memorizar(f: (s: string) => string): (s: string | null | undefined) => string {
  const m = new Map<string, string>();
  return (s) => {
    const k = s ?? "";
    let v = m.get(k);
    if (v === undefined) {
      if (m.size > 50_000) m.clear();
      v = f(k);
      m.set(k, v);
    }
    return v;
  };
}
const areaMemo = memorizar((s) => limpa(s).toUpperCase() || SEM_LOCAL);
/** Nome da área: o texto do local de instalação (espaços juntados, maiúsculas); vazio = "Sem local". */
export function nomeArea(local: string | null | undefined): string {
  return areaMemo(local);
}
/** Localizações que não são galpão (ficam em "Sem galpão", fora da planta 3D). */
export const LOCALIZACOES_SEM_GALPAO = new Set(["0001"]);
const galpaoMemo = memorizar((s) => {
  const t = limpa(s).toUpperCase();
  return !t || LOCALIZACOES_SEM_GALPAO.has(t) ? SEM_GALPAO : t;
});
export function nomeGalpao(loc: string | null | undefined): string {
  return galpaoMemo(loc);
}

/** Inativo pela regra da lista de Equipamentos (INAT/MREL, VAGO, DESATIVAD) ou já marcado no preparo. */
export const equipInativo = (e: Pick<Equipamento, "denominacao" | "statusSistema"> & { inativo?: boolean }) =>
  !!e.inativo || inativoLista(e);

function maisFrequente(m: Map<string, number> | undefined): string {
  if (!m) return "";
  let melhor = "", n = -1;
  for (const [k, v] of m) if (v > n || (v === n && k.localeCompare(melhor) < 0)) { melhor = k; n = v; }
  return melhor;
}
function contar(m: Map<string, Map<string, number>>, k: string, v: string) {
  if (!k || !v) return;
  const x = m.get(k) ?? m.set(k, new Map()).get(k)!;
  x.set(v, (x.get(v) ?? 0) + 1);
}

export interface Lugar { area: string; galpao: string }

/**
 * Área e galpão de cada equipamento do IH08:
 * 1) o local de instalação (denominação) mais frequente nas ordens (IW38) e notas (IW28) do equipamento;
 * 2) senão, o do equipamento superior (herdado, subindo a árvore; ciclo não trava);
 * 3) senão, o de outro equipamento com o mesmo código de local de instalação do IH08;
 * 4) senão, "Sem local". Galpão: a Localização do IH08; vazia, a mais frequente nas ordens/notas.
 */
export function lugaresDosEquipamentos(eqs: Equipamento[], ordens: Pick<Ordem, "equipamento" | "local" | "localizacao">[],
  notas: Pick<Nota, "equipamento" | "local" | "localizacao">[]): Map<string, Lugar> {
  const locais = new Map<string, Map<string, number>>(), galpoes = new Map<string, Map<string, number>>();
  const votar = (x: Pick<Ordem, "equipamento" | "local" | "localizacao">) => {
    if (!x.equipamento) return;
    const a = nomeArea(x.local), g = nomeGalpao(x.localizacao);
    contar(locais, x.equipamento, a === SEM_LOCAL ? "" : a);
    contar(galpoes, x.equipamento, g === SEM_GALPAO ? "" : g);
  };
  for (const x of ordens) votar(x);
  for (const x of notas) votar(x);
  const porCodigo = new Map(eqs.map((e) => [e.equipamento, e]));
  const proprio = new Map<string, string>();
  for (const e of eqs) {
    const a = maisFrequente(locais.get(e.equipamento));
    if (a) proprio.set(e.equipamento, a);
  }
  // código do local de instalação do IH08 → área aprendida dos equipamentos que já têm área
  const doCodigo = new Map<string, Map<string, number>>();
  const codigoLocal = memorizar((s) => limpa(s).toUpperCase());
  for (const e of eqs) contar(doCodigo, codigoLocal(e.local), proprio.get(e.equipamento) ?? "");
  const herdado = (cod: string): string => {
    const vistos = new Set<string>();
    let atual = porCodigo.get(cod)?.superior ?? "";
    while (atual && !vistos.has(atual)) {
      vistos.add(atual);
      const a = proprio.get(atual);
      if (a) return a;
      atual = porCodigo.get(atual)?.superior ?? "";
    }
    return "";
  };
  const out = new Map<string, Lugar>();
  for (const e of eqs) {
    const area = proprio.get(e.equipamento) || herdado(e.equipamento) || maisFrequente(doCodigo.get(codigoLocal(e.local))) || SEM_LOCAL;
    const proprioG = nomeGalpao(e.localizacao);
    const galpao = proprioG !== SEM_GALPAO ? proprioG : maisFrequente(galpoes.get(e.equipamento)) || SEM_GALPAO;
    out.set(e.equipamento, { area, galpao });
  }
  return out;
}

/** Semáforo de uma área (ver LIMITES). */
export function semaforo(x: { quebras7d: number; quebras: number; ordensAbertas: number; equipamentos: number }): Situacao {
  const porEq = x.ordensAbertas / Math.max(x.equipamentos, 1);
  if (x.quebras7d > 0 || porEq >= LIMITES.backlogAlto) return "vermelho";
  if (x.quebras > 0 || porEq >= LIMITES.backlogMedio) return "amarelo";
  return "verde";
}

/** MTBF (dias) e MTTR (h) pela mesma fórmula dos indicadores: dias × equipamentos que quebraram ÷ quebras; média do reparo. */
export function mtbfMttr(q: Pick<QuebraPlanta, "equipChave" | "horasReparo">[], dias: number): { mtbf: number | null; mttr: number | null } {
  const comEq = q.filter((x) => x.equipChave !== "");
  const mtbf = comEq.length ? (dias * new Set(comEq.map((x) => x.equipChave)).size) / comEq.length : null;
  const rep = q.map((x) => x.horasReparo).filter((x): x is number => x != null && x > 0);
  return { mtbf, mttr: rep.length ? rep.reduce((a, b) => a + b, 0) / rep.length : null };
}

/** Ordem em aberto (backlog): Aberta/Liberada com data até a data dos dados — a regra do backlog do site. */
export const ordemAberta = (o: Pick<Ordem, "situacao" | "data">, hoje: Dia) => PENDENTES.has(o.situacao) && o.data != null && o.data <= hoje;

/** Forma da máquina desenhada (low-poly) pelo nome do equipamento. */
export type Forma = "prensa" | "injetora" | "esteira" | "tanque" | "robo" | "caixa";
export function formaDe(nome: string): Forma {
  const n = limpa(nome).toUpperCase().normalize("NFD").replace(/\p{Mn}/gu, "");
  if (/PRENSA|PRENS/.test(n)) return "prensa";
  if (/INJET|EXTRUS|PELLET/.test(n)) return "injetora";
  if (/ESTEIRA|TRANSPORT|CORREIA|LINHA/.test(n)) return "esteira";
  if (/COMPRESS|CALDEIRA|TANQUE|TORRE|FORNO|SECADOR|SILO|BOMBA|CHILLER/.test(n)) return "tanque";
  if (/ROBO|ROBOT|MANIPUL/.test(n)) return "robo";
  return "caixa";
}

/** Máquina desenhada na ilha: só o que a cena usa (o código para o destaque da busca, a forma e o alerta) — o nome e o ABC vão no detalhe. */
export interface Maquina { codigo: string; forma: Forma; alerta: boolean }

export interface AreaResumo {
  /** nome da área e Localização (galpão do IH08) */
  nome: string; galpao: string;
  /** grupo da área na planta (o prédio, pelas regras de lib/planta3d/layout.ts); sem regra de grupo, a Localização */
  predio: string;
  equipamentos: number; classeA: number; ordensAbertas: number; quebras: number; quebras7d: number;
  mtbf: number | null; mttr: number | null; situacao: Situacao;
  /** equipamentos principais (raízes da árvore na área), até MAX_MAQUINAS; `outras` = os que ficaram de fora */
  maquinas: Maquina[]; outras: number;
  /** custo real das ordens no período (null quando quem vê não pode ver valores) */
  custo: number | null;
}

export interface Totais { equipamentos: number; classeA: number; ordensAbertas: number; quebras: number; mtbf: number | null; mttr: number | null }

export interface ResumoPlanta {
  areas: AreaResumo[];
  /** os grupos (prédios) com área, na ordem do seletor; o "sem prédio"/"sem galpão" por último */
  grupos: string[];
  /** totais por grupo ("" = toda a fábrica) */
  totais: Record<string, Totais>;
  ini: Dia; fim: Dia; hoje: Dia; dias: number;
}

const entre = (d: Dia | null, ini: Dia, fim: Dia) => d != null && d >= ini && d <= fim;
const ordemAbc = (a: string) => (a === "A" ? 0 : a === "B" ? 1 : a === "C" ? 2 : 3);

/** Área de uma ordem/nota/quebra: o próprio local; sem ele, a área do equipamento; sem os dois, "Sem local". */
function areaDe(local: string, equip: string, lugares: Map<string, Lugar>): string {
  const a = nomeArea(local);
  return a !== SEM_LOCAL ? a : lugares.get(equip)?.area ?? SEM_LOCAL;
}

export interface Indexado {
  lugares: Map<string, Lugar>;
  ativos: Equipamento[];
  ordensPorArea: Map<string, Ordem[]>;
  quebrasPorArea: Map<string, QuebraPlanta[]>;
  galpaoDaArea: Map<string, string>;
  /** equipamentos ativos por área, já ordenados (A primeiro, depois o nome) */
  ativosPorArea: Map<string, Equipamento[]>;
  /**
   * Índices para o detalhe e o rodapé (montados uma vez por base: um clique não varre as ~190 mil operações nem as notas):
   * operações por ordem (na ordem do export), a 1ª nota de cada ordem, as ordens com nota de quebra e o nome de cada equipamento.
   */
  opsPorOrdem: Map<string, Operacao[]>;
  notaDaOrdem: Map<string, Nota>;
  ordensComQuebra: Set<string>;
  nomeEq: Map<string, string>;
}

/** Agrupa a entrada por área (uma vez por entrada: o resumo e o detalhe usam o mesmo índice). */
export function indexar(e: EntradaPlanta): Indexado {
  const lugares = lugaresDosEquipamentos(e.equipamentos, e.ordens, e.notas);
  const ativos = e.equipamentos.filter((x) => !equipInativo(x));
  const ordensPorArea = new Map<string, Ordem[]>();
  for (const o of e.ordens) {
    const a = areaDe(o.local, o.equipamento || o.equipChave, lugares);
    (ordensPorArea.get(a) ?? ordensPorArea.set(a, []).get(a)!).push(o);
  }
  const quebrasPorArea = new Map<string, QuebraPlanta[]>();
  for (const q of e.quebras) {
    const a = areaDe(q.local, q.equipChave, lugares);
    (quebrasPorArea.get(a) ?? quebrasPorArea.set(a, []).get(a)!).push(q);
  }
  // galpão da área: o mais frequente entre os equipamentos ativos, as ordens e as quebras dela
  const votos = new Map<string, Map<string, number>>();
  for (const x of ativos) { const l = lugares.get(x.equipamento)!; contar(votos, l.area, l.galpao === SEM_GALPAO ? "" : l.galpao); }
  for (const [a, os] of ordensPorArea) for (const o of os) contar(votos, a, nomeGalpao(o.localizacao) === SEM_GALPAO ? "" : nomeGalpao(o.localizacao));
  for (const [a, qs] of quebrasPorArea) for (const q of qs) contar(votos, a, nomeGalpao(q.localizacao) === SEM_GALPAO ? "" : nomeGalpao(q.localizacao));
  const galpaoDaArea = new Map<string, string>();
  for (const a of new Set([...votos.keys(), ...ordensPorArea.keys(), ...quebrasPorArea.keys(), ...ativos.map((x) => lugares.get(x.equipamento)!.area)]))
    galpaoDaArea.set(a, maisFrequente(votos.get(a)) || SEM_GALPAO);
  const ativosPorArea = new Map<string, Equipamento[]>();
  for (const x of ativos) { const a = lugares.get(x.equipamento)!.area; (ativosPorArea.get(a) ?? ativosPorArea.set(a, []).get(a)!).push(x); }
  for (const l of ativosPorArea.values())
    l.sort((a, b) => ordemAbc(a.codigoAbc) - ordemAbc(b.codigoAbc) || comparar(a.denominacao, b.denominacao));
  const opsPorOrdem = new Map<string, Operacao[]>();
  for (const op of e.operacoes) { const l = opsPorOrdem.get(op.ordem); if (l) l.push(op); else opsPorOrdem.set(op.ordem, [op]); }
  const notaDaOrdem = new Map<string, Nota>(), ordensComQuebra = new Set<string>();
  for (const n of e.notas) {
    if (!n.ordem) continue;
    if (!notaDaOrdem.has(n.ordem)) notaDaOrdem.set(n.ordem, n);
    if (n.quebra) ordensComQuebra.add(n.ordem);
  }
  const nomeEq = new Map(e.equipamentos.map((x) => [x.equipamento, x.denominacao]));
  return { lugares, ativos, ordensPorArea, quebrasPorArea, galpaoDaArea, ativosPorArea, opsPorOrdem, notaDaOrdem, ordensComQuebra, nomeEq };
}

/** Operações das ordens (cada ordem uma vez, pelo índice): o mesmo conjunto que filtrar a IW38OP inteira pelas ordens. */
function operacoesDe(ix: Indexado, ordens: Ordem[]): Operacao[] {
  const vistas = new Set<string>(), out: Operacao[] = [];
  for (const o of ordens) {
    if (vistas.has(o.ordem)) continue;
    vistas.add(o.ordem);
    const l = ix.opsPorOrdem.get(o.ordem);
    if (l) for (const op of l) out.push(op);
  }
  return out;
}

/** Equipamentos ativos de uma área, A primeiro. */
function ativosDaArea(ix: Indexado, area: string): Equipamento[] {
  // índice montado uma vez em `indexar` (antes: filtrava os ~18,7 mil ativos a cada área)
  return [...(ix.ativosPorArea.get(area) ?? [])];
}

/**
 * Resumo da planta no período [hoje − dias + 1, hoje]: uma linha por área (com o semáforo e as máquinas) e os totais por galpão.
 * Áreas sem equipamento ativo, ordem aberta nem quebra no período ficam de fora. `verValores` = false tira o custo.
 */
export function resumir(e: EntradaPlanta, dias: number, verValores: boolean, ix: Indexado = indexar(e),
  grupo: (area: string, galpao: string) => string = (_a, g) => g, ultimo: string = SEM_GALPAO): ResumoPlanta {
  const fim = e.hoje, ini = e.hoje - dias + 1, ini7 = e.hoje - LIMITES.diasAlerta + 1;
  const areas: AreaResumo[] = [];
  const nomes = new Set([...ix.galpaoDaArea.keys()]);
  for (const nome of nomes) {
    const eqs = ativosDaArea(ix, nome);
    const os = ix.ordensPorArea.get(nome) ?? [];
    const abertas = os.filter((o) => ordemAberta(o, e.hoje)).length;
    const qs = (ix.quebrasPorArea.get(nome) ?? []).filter((q) => entre(q.data, ini, fim));
    if (!eqs.length && !abertas && !qs.length) continue;
    const q7 = qs.filter((q) => entre(q.data, ini7, fim));
    const comQuebra7 = new Set(q7.map((q) => q.equipChave));
    const quebrasPorEq = new Map<string, number>();
    for (const q of qs) quebrasPorEq.set(q.equipChave, (quebrasPorEq.get(q.equipChave) ?? 0) + 1);
    const naArea = new Set(eqs.map((x) => x.equipamento));
    const raizes = eqs.filter((x) => !x.superior || !naArea.has(x.superior) || x.superior === x.equipamento)
      .sort((a, b) => ordemAbc(a.codigoAbc) - ordemAbc(b.codigoAbc) || (quebrasPorEq.get(b.equipamento) ?? 0) - (quebrasPorEq.get(a.equipamento) ?? 0)
        || comparar(a.denominacao, b.denominacao));
    const desenhadas = raizes.slice(0, MAX_MAQUINAS);
    const { mtbf, mttr } = mtbfMttr(qs, dias);
    const base = { equipamentos: eqs.length, classeA: eqs.filter((x) => x.codigoAbc === "A").length, ordensAbertas: abertas,
      quebras: qs.length, quebras7d: q7.length };
    areas.push({
      nome, galpao: ix.galpaoDaArea.get(nome) ?? SEM_GALPAO, predio: grupo(nome, ix.galpaoDaArea.get(nome) ?? SEM_GALPAO), ...base, mtbf, mttr, situacao: semaforo(base),
      maquinas: desenhadas.map((x) => ({ codigo: x.equipamento, forma: formaDe(x.denominacao), alerta: comQuebra7.has(x.equipamento) })),
      outras: raizes.length - desenhadas.length,
      custo: verValores ? Math.round(os.filter((o) => o.situacao !== "Cancelada" && entre(o.data, ini, fim)).reduce((s, o) => s + (o.custoReal || 0), 0) * 100) / 100 : null,
    });
  }
  areas.sort((a, b) => comparar(a.predio, b.predio) || b.equipamentos - a.equipamentos || comparar(a.nome, b.nome));
  const grupos = [...new Set(areas.map((a) => a.predio))].sort((a, b) => (a === ultimo ? 1 : b === ultimo ? -1 : comparar(a, b)));
  const totais: Record<string, Totais> = {};
  for (const g of [TODA_FABRICA, ...grupos]) {
    const as = areas.filter((a) => g === TODA_FABRICA || a.predio === g);
    const nomesG = new Set(as.map((a) => a.nome));
    const qs = [...nomesG].flatMap((n) => (ix.quebrasPorArea.get(n) ?? []).filter((q) => entre(q.data, ini, fim)));
    totais[g] = { equipamentos: as.reduce((s, a) => s + a.equipamentos, 0), classeA: as.reduce((s, a) => s + a.classeA, 0),
      ordensAbertas: as.reduce((s, a) => s + a.ordensAbertas, 0), quebras: qs.length, ...mtbfMttr(qs, dias) };
  }
  return { areas, grupos, totais, ini, fim, hoje: e.hoje, dias };
}

// ----------------------------------------------------------------------------
// Busca de ativo (mesma regra da lista de Equipamentos)
// ----------------------------------------------------------------------------
export interface Achado { codigo: string; nome: string; tag: string; area: string; galpao: string }

/**
 * Ativos (ativos, fora os inativos) que casam com a busca — código, denominação, TAG ou nº de inventário, cada termo no
 * começo de uma palavra (`casaTermos`, a regra da aba Equipamentos). Até `max`, raízes da árvore primeiro.
 */
export function buscarAtivos(ix: Pick<Indexado, "ativos" | "lugares" | "galpaoDaArea">, busca: string, max = 10): Achado[] {
  const termos = normalizarBusca(busca).split(/\s+/).filter(Boolean);
  if (!termos.length) return [];
  const out: (Achado & { filho: number })[] = [];
  for (const e of ix.ativos) {
    if (!casaTermos(normalizarBusca([e.equipamento, e.denominacao, e.campo, e.inventario].join(" ")), termos)) continue;
    const area = ix.lugares.get(e.equipamento)?.area ?? SEM_LOCAL;
    out.push({ codigo: e.equipamento, nome: e.denominacao, tag: e.campo, area, galpao: ix.galpaoDaArea.get(area) ?? SEM_GALPAO, filho: e.superior ? 1 : 0 });
  }
  return out.sort((a, b) => a.filho - b.filho || comparar(a.nome, b.nome)).slice(0, max).map(({ filho: _f, ...a }) => a);
}

// ----------------------------------------------------------------------------
// Detalhe da área (painel à direita)
// ----------------------------------------------------------------------------
export interface EquipDetalhe { codigo: string; nome: string; abc: string; tag: string }
export interface BadActor { codigo: string; nome: string; quebras: number; custo: number | null }

export interface DetalheArea {
  nome: string; galpao: string; situacao: Situacao;
  numeros: {
    equipamentos: number; classeA: number; ordensAbertas: number; quebras: number; mtbf: number | null; mttr: number | null;
    /** preventivas do mês (ordens com plano, regra do P1M) e Tx. Execução (finalizadas ÷ operações) */
    preventivas: number; operacoes: number; finalizadas: number; taxaExecucao: number | null;
    custo: number | null;
  };
  equipamentos: EquipDetalhe[];
  badActors: BadActor[];
}

/**
 * Equipamentos listados no painel (os primeiros, classe A antes): o ponto "Outros" junta milhares; mandar todos pesava a resposta
 * sem ninguém rolar até o fim. O total continua em `numeros.equipamentos` e a lista inteira fica na aba Equipamentos.
 */
export const MAX_EQUIP_DETALHE = 300;

/** Várias áreas vistas juntas (o ponto "Outros" da planta): nome do grupo e as áreas. */
export interface Agregado { nome: string; areas: string[] }

/** Nomes das áreas do pedido (uma área ou um agregado); null se nenhuma existe. */
function grupoDe(area: string | Agregado, ix: Indexado): { nome: string; nomes: string[]; galpao: string } | null {
  if (typeof area === "string") {
    const nome = nomeArea(area);
    return ix.galpaoDaArea.has(nome) ? { nome, nomes: [nome], galpao: ix.galpaoDaArea.get(nome) ?? SEM_GALPAO } : null;
  }
  const nomes = [...new Set(area.areas.map(nomeArea))].filter((n) => ix.galpaoDaArea.has(n));
  if (!nomes.length) return null;
  const gs = [...new Set(nomes.map((n) => ix.galpaoDaArea.get(n) ?? SEM_GALPAO))];
  return { nome: area.nome, nomes, galpao: gs.length === 1 ? gs[0] : `${gs.length} localizações` };
}

/** O detalhe de uma área ou de um agregado (null se não existe). */
export function detalhar(e: EntradaPlanta, area: string | Agregado, dias: number, verValores: boolean, ix: Indexado = indexar(e)): DetalheArea | null {
  const g = grupoDe(area, ix);
  if (!g) return null;
  const { nome, nomes } = g;
  const fim = e.hoje, ini = e.hoje - dias + 1, ini7 = e.hoje - LIMITES.diasAlerta + 1;
  const eqs = nomes.flatMap((n) => ativosDaArea(ix, n));
  const os = nomes.flatMap((n) => ix.ordensPorArea.get(n) ?? []);
  const qs = nomes.flatMap((n) => ix.quebrasPorArea.get(n) ?? []).filter((q) => entre(q.data, ini, fim));
  const abertas = os.filter((o) => ordemAberta(o, e.hoje)).length;
  const [mIni, mFim] = mesDe(e.hoje);
  // só as operações das ordens que começam no mês (o P1M só usa essas): o resultado é o mesmo, sem juntar as de todas as ordens
  const doMes = os.filter((o) => o.inicio != null && o.inicio >= mIni && o.inicio <= mFim);
  const p1m = resumoP1M(linhasP1M(doMes, operacoesDe(ix, doMes), mIni, mFim));
  const doPeriodo = os.filter((o) => o.situacao !== "Cancelada" && entre(o.data, ini, fim));
  const custoPorEq = new Map<string, number>();
  for (const o of doPeriodo) custoPorEq.set(o.equipChave, (custoPorEq.get(o.equipChave) ?? 0) + (o.custoReal || 0));
  const quebrasPorEq = new Map<string, number>();
  for (const q of qs) quebrasPorEq.set(q.equipChave, (quebrasPorEq.get(q.equipChave) ?? 0) + 1);
  // nome: o do IH08 (índice); sem ele, o objeto da ordem
  const nomeDaOrdem = new Map<string, string>();
  for (const o of os) if (o.equipChave && !ix.nomeEq.has(o.equipChave) && !nomeDaOrdem.has(o.equipChave)) nomeDaOrdem.set(o.equipChave, o.objeto);
  const nomeEq = { get: (c: string) => ix.nomeEq.get(c) ?? nomeDaOrdem.get(c) };
  const candidatos = new Set([...quebrasPorEq.keys(), ...custoPorEq.keys()].filter(Boolean));
  const badActors = [...candidatos].map((c) => ({ codigo: c, nome: nomeEq.get(c) || c, quebras: quebrasPorEq.get(c) ?? 0, custo: custoPorEq.get(c) ?? 0 }))
    .filter((b) => b.quebras > 0 || b.custo > 0)
    .sort((a, b) => b.quebras - a.quebras || b.custo - a.custo || a.codigo.localeCompare(b.codigo))
    .slice(0, 5).map((b) => ({ ...b, custo: verValores ? Math.round(b.custo * 100) / 100 : null }));
  const base = { equipamentos: eqs.length, classeA: eqs.filter((x) => x.codigoAbc === "A").length, ordensAbertas: abertas, quebras: qs.length,
    quebras7d: qs.filter((q) => entre(q.data, ini7, fim)).length };
  return {
    nome, galpao: g.galpao, situacao: semaforo(base),
    numeros: { equipamentos: base.equipamentos, classeA: base.classeA, ordensAbertas: abertas, quebras: qs.length, ...mtbfMttr(qs, dias),
      preventivas: p1m.ordens, operacoes: p1m.operacoes, finalizadas: p1m.finalizadas, taxaExecucao: p1m.taxaExecucao,
      custo: verValores ? Math.round(doPeriodo.reduce((s, o) => s + (o.custoReal || 0), 0) * 100) / 100 : null },
    // a lista vai até MAX_EQUIP_DETALHE (A primeiro); o total está em numeros.equipamentos
    equipamentos: eqs.slice(0, MAX_EQUIP_DETALHE).map((x) => ({ codigo: x.equipamento, nome: x.denominacao, abc: x.codigoAbc, tag: x.campo })),
    badActors,
  };
}

// ----------------------------------------------------------------------------
// Rodapé: acompanhamento em etapas e abas Ordens / Quebras / Peças
// ----------------------------------------------------------------------------
export type IdEtapa = "nota" | "ordem" | "liberada" | "execucao" | "encerrada";
export const ETAPAS: { id: IdEtapa; rotulo: string }[] = [
  { id: "nota", rotulo: "Nota" }, { id: "ordem", rotulo: "Ordem" }, { id: "liberada", rotulo: "Liberada" },
  { id: "execucao", rotulo: "Em execução" }, { id: "encerrada", rotulo: "Encerrada" },
];
export interface Etapa { id: IdEtapa; rotulo: string; feita: boolean; atual: boolean; data: Dia | null; dias: number | null }
export interface Acompanhamento {
  ordem: string; tipo: string; prioridade: string; texto: string; equipamento: string; quebra: boolean;
  /** por que é a mais crítica (prioridade, quebra, mais antiga) */
  motivo: string;
  etapas: Etapa[];
}

const palavrasStatus = (s: string) => new Set(String(s ?? "").toUpperCase().split(/\s+/).filter(Boolean));
const prioridadeNum = (p: string) => { const n = Number(String(p ?? "").trim()); return Number.isFinite(n) && n > 0 ? n : 9; };

/**
 * Etapas da ordem: Nota (a nota da IW28 ligada à ordem) → Ordem (data de entrada) → Liberada (status LIB; o export não
 * traz a data da liberação: vale a data-base do início) → Em execução (alguma operação finalizada — CONF/ENTE, a regra do
 * P1M — ou confirmação parcial PCNF) → Encerrada (Concluída ou encerrada no SAP). Dias em cada etapa = até a data da
 * próxima etapa feita (a atual conta até a data dos dados).
 */
export function etapasDaOrdem(o: Ordem, nota: Pick<Nota, "dataNota" | "data"> | null, ops: Operacao[], hoje: Dia): Etapa[] {
  const st = palavrasStatus(o.statusSistema);
  const encerrada = o.situacao === "Concluída" || st.has("ENCE") || st.has("ENTE");
  const finalizadas = ops.filter((x) => !x.cancelada && operacaoFinalizada(x.statusSistema));
  const execucao = encerrada || finalizadas.length > 0 || st.has("PCNF") || st.has("CONF");
  const liberada = execucao || st.has("LIB");
  const minimo = (xs: (Dia | null)[]) => { const v = xs.filter((x): x is Dia => x != null); return v.length ? Math.min(...v) : null; };
  const maximo = (xs: (Dia | null)[]) => { const v = xs.filter((x): x is Dia => x != null); return v.length ? Math.max(...v) : null; };
  const dados: Record<IdEtapa, { feita: boolean; data: Dia | null }> = {
    nota: { feita: !!nota, data: nota ? nota.dataNota ?? nota.data : null },
    ordem: { feita: true, data: o.entrada ?? o.inicio },
    liberada: { feita: liberada, data: liberada ? o.inicio ?? o.entrada : null },
    execucao: { feita: execucao, data: execucao ? minimo(finalizadas.map((x) => x.fimReal ?? x.inicio)) ?? o.inicio : null },
    encerrada: { feita: encerrada, data: encerrada ? maximo(ops.map((x) => x.fimReal)) ?? o.fim : null },
  };
  const feitas = ETAPAS.filter((e) => dados[e.id].feita);
  const atual = feitas.at(-1)?.id;
  return ETAPAS.map((e) => {
    const d = dados[e.id];
    let dias: number | null = null;
    if (d.feita && d.data != null) {
      const prox = ETAPAS.slice(ETAPAS.indexOf(e) + 1).map((x) => dados[x.id]).find((x) => x.feita && x.data != null);
      const ate = e.id === atual ? (e.id === "encerrada" ? d.data : hoje) : prox?.data ?? null;
      dias = ate != null ? Math.max(0, ate - d.data) : null;
    }
    return { id: e.id, rotulo: e.rotulo, feita: d.feita, atual: e.id === atual, data: d.data, dias };
  });
}

/** Ordem de quebra: tipo YM11 (emergencial) ou com nota de quebra. */
const ehQuebra = (o: Ordem, quebras: Set<string>) => o.tipo.toUpperCase() === "YM11" || quebras.has(o.ordem);

/**
 * A ordem aberta mais crítica da área: menor prioridade (1 = mais urgente; sem prioridade = 9), depois ordem de quebra,
 * depois a mais antiga (data de entrada, senão a data-base). null sem ordem aberta.
 */
export function ordemMaisCritica(ordens: Ordem[], hoje: Dia, quebras: Set<string> = new Set()): { ordem: Ordem; motivo: string } | null {
  const abertas = ordens.filter((o) => ordemAberta(o, hoje));
  if (!abertas.length) return null;
  const ref = (o: Ordem) => o.entrada ?? o.data ?? Infinity;
  // a primeira pela ordenação (prioridade, quebra, mais antiga, número) numa passada só, sem ordenar a lista inteira
  const chave = (x: Ordem) => ({ p: prioridadeNum(x.prioridade), q: Number(ehQuebra(x, quebras)), r: ref(x), x });
  let o = abertas[0], k = chave(o);
  for (let i = 1; i < abertas.length; i++) {
    const c = chave(abertas[i]);
    if ((c.p - k.p || k.q - c.q || c.r - k.r || c.x.ordem.localeCompare(k.x.ordem)) < 0) { o = abertas[i]; k = c; }
  }
  const motivo = [prioridadeNum(o.prioridade) < 9 ? `prioridade ${o.prioridade}` : "", ehQuebra(o, quebras) ? "quebra" : "",
    `aberta há ${Math.max(0, hoje - (o.entrada ?? o.data ?? hoje))} dias`].filter(Boolean).join(" · ");
  return { ordem: o, motivo };
}

export interface LinhaOrdem { ordem: string; tipo: string; prioridade: string; texto: string; equipamento: string; codigo: string;
  situacao: string; data: Dia | null; dias: number | null; quebra: boolean }
export interface LinhaQuebra { data: Dia | null; equipamento: string; codigo: string; descricao: string; ordem: string; nota: string; horasReparo: number | null }
export interface LinhaPeca { material: string; descricao: string; um: string; estoque: number | null; armarios: string[]; equipamentos: string[]; preco: number | null }

/** Até quantas linhas cada aba do rodapé leva (o total vem junto). */
export const MAX_LINHAS_RODAPE = 60;

export interface Rodape {
  acompanhamento: Acompanhamento | null;
  ordens: LinhaOrdem[]; totalOrdens: number;
  quebras: LinhaQuebra[]; totalQuebras: number;
  pecas: LinhaPeca[]; totalPecas: number;
}

/** Bases das peças (montadas no servidor): vínculos equipamento → materiais, saldo do almoxarifado I26, armários UBM e preço. */
export interface BasePecas {
  vinculos: (codigoEquipamento: string) => string[];
  saldo: Map<string, { descricao: string; um: string; estoque: number }> | null;
  armarios: Map<string, string[]>;
  preco: ((material: string) => number | null) | null;
}

/** Rodapé da área: a ordem mais crítica em etapas, as ordens abertas, as quebras do período e as peças dos equipamentos. */
export function rodapeDaArea(e: EntradaPlanta, area: string | Agregado, dias: number, pecas: BasePecas | null, ix: Indexado = indexar(e)): Rodape {
  const nomes = grupoDe(area, ix)?.nomes ?? [];
  const fim = e.hoje, ini = e.hoje - dias + 1;
  const os = nomes.flatMap((n) => ix.ordensPorArea.get(n) ?? []);
  const notaDaOrdem = ix.notaDaOrdem, comQuebra = ix.ordensComQuebra;
  const critica = ordemMaisCritica(os, e.hoje, comQuebra);
  let acompanhamento: Acompanhamento | null = null;
  if (critica) {
    const o = critica.ordem;
    acompanhamento = { ordem: o.ordem, tipo: o.tipo, prioridade: o.prioridade, texto: o.texto, equipamento: o.objeto || o.equipChave,
      quebra: ehQuebra(o, comQuebra), motivo: critica.motivo,
      etapas: etapasDaOrdem(o, notaDaOrdem.get(o.ordem) ?? null, ix.opsPorOrdem.get(o.ordem) ?? [], e.hoje) };
  }
  // ordenadas pela prioridade, quebra e data (chaves calculadas uma vez por ordem; a ordenação é estável como antes)
  const abertas = os.filter((o) => ordemAberta(o, e.hoje))
    .map((o) => ({ o, p: prioridadeNum(o.prioridade), q: Number(ehQuebra(o, comQuebra)), d: o.entrada ?? o.data ?? 0 }))
    .sort((a, b) => a.p - b.p || b.q - a.q || a.d - b.d).map((x) => x.o);
  const ordens = abertas.slice(0, MAX_LINHAS_RODAPE).map((o) => ({ ordem: o.ordem, tipo: o.tipo, prioridade: o.prioridade, texto: o.texto,
    equipamento: o.objeto, codigo: o.equipChave, situacao: o.situacao, data: o.entrada ?? o.data,
    dias: Math.max(0, e.hoje - (o.entrada ?? o.data ?? e.hoje)), quebra: ehQuebra(o, comQuebra) }));
  const nomeEq = ix.nomeEq;
  const qs = nomes.flatMap((n) => ix.quebrasPorArea.get(n) ?? []).filter((q) => entre(q.data, ini, fim)).sort((a, b) => (b.data ?? 0) - (a.data ?? 0));
  const quebras = qs.slice(0, MAX_LINHAS_RODAPE).map((q) => ({ data: q.data, equipamento: q.objeto || nomeEq.get(q.equipChave) || q.equipChave,
    codigo: q.equipChave, descricao: q.descricao, ordem: q.ordem, nota: q.nota, horasReparo: q.horasReparo }));
  const linhasPecas: LinhaPeca[] = [];
  if (pecas) {
    const porMaterial = new Map<string, Set<string>>();
    for (const x of nomes.flatMap((n) => ativosDaArea(ix, n)))
      for (const m of pecas.vinculos(x.equipamento)) (porMaterial.get(m) ?? porMaterial.set(m, new Set()).get(m)!).add(x.denominacao || x.equipamento);
    for (const [m, eqs] of porMaterial) {
      const s = pecas.saldo?.get(m);
      linhasPecas.push({ material: m, descricao: s?.descricao ?? "", um: s?.um ?? "", estoque: pecas.saldo ? s?.estoque ?? 0 : null,
        armarios: pecas.armarios.get(m) ?? [], equipamentos: [...eqs].sort(), preco: pecas.preco ? pecas.preco(m) : null });
    }
    // sem saldo primeiro (o que pode parar a área), depois pelo código
    linhasPecas.sort((a, b) => Number((b.estoque ?? 1) <= 0) - Number((a.estoque ?? 1) <= 0) || a.material.localeCompare(b.material, "pt-BR", { numeric: true }));
  }
  return { acompanhamento, ordens, totalOrdens: abertas.length, quebras, totalQuebras: qs.length,
    pecas: linhasPecas.slice(0, MAX_LINHAS_RODAPE), totalPecas: linhasPecas.length };
}

/** Resumo de várias áreas juntas (o ponto "Outros"): somas e a pior situação; MTBF/MTTR só no detalhe (vêm do servidor). */
export function agregarAreas(nome: string, galpao: string, predio: string, areas: AreaResumo[]): AreaResumo {
  const soma = (k: "equipamentos" | "classeA" | "ordensAbertas" | "quebras" | "quebras7d") => areas.reduce((s, a) => s + a[k], 0);
  const pior: Situacao = areas.some((a) => a.situacao === "vermelho") ? "vermelho" : areas.some((a) => a.situacao === "amarelo") ? "amarelo" : "verde";
  const custos = areas.map((a) => a.custo).filter((c): c is number => c != null);
  return { nome, galpao, predio, equipamentos: soma("equipamentos"), classeA: soma("classeA"), ordensAbertas: soma("ordensAbertas"),
    quebras: soma("quebras"), quebras7d: soma("quebras7d"), mtbf: null, mttr: null, situacao: pior, maquinas: [], outras: 0,
    custo: custos.length ? Math.round(custos.reduce((s, c) => s + c, 0) * 100) / 100 : null };
}
