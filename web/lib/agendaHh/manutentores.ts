/**
 * Gestão dos manutentores (sub-aba "Manutentores" do Controle de HH): cruza os apontamentos da IW47 com o cadastro de
 * cada técnico (pelo Nº pessoal, sem zeros à esquerda). Regras puras — sem servidor, testadas em
 * testes/agendaHhManutentores.test.ts.
 *
 * - Apontado = soma das horas da IW47 no período (estornos vêm negativos e abatem).
 * - Utilização = apontado ÷ disponível (disponível = o da aba Horas disponíveis).
 * - Tipo: Quebra (YM11 ou classe Emergencial), Preventiva (planejadas: preventiva, preditiva/inspeção, lubrificação,
 *   autônoma), Corretiva e Outros.
 * - Alertas: dia útil sem apontamento (fora de férias/folga/ausência, só até o último dia que a IW47 traz), dia com mais
 *   horas que a jornada e apontamento em dia de férias, folga ou ausência.
 */
import { celulaSegura } from "../exportacao/csv";
import {
  ausenciasDo, chaveNp, comparar, datasDoPeriodo, disponibilidade, horasProgramadas, motivoDoDia,
  type AusenciasPorNp, type MotivoDia, type Periodo, type Programacao, type Tecnico,
} from "./regras";

export const CLASSES_HH = ["Preventiva", "Corretiva", "Quebra", "Outros"] as const;
export type ClasseHh = (typeof CLASSES_HH)[number];

/** Um apontamento da IW47, só com o que a tela usa (data em ISO). */
export interface Apontamento {
  np: string; nome: string; ordem: string; operacao: string; tipo: string; classe: ClasseHh; equipamento: string;
  texto: string; centroTrabalho: string; horas: number; data: string;
}

const PLANEJADAS = new Set(["Preventiva", "Preditiva / inspeção", "Lubrificação", "Autônoma"]);

/** Classe do apontamento pelo tipo de ordem e pela classe WCM do tipo (a da aba Metas ou deduzida da descrição). */
export function classeDoTipo(tipo: string, classeWcm: string): ClasseHh {
  if (tipo.trim().toUpperCase() === "YM11" || classeWcm === "Emergencial") return "Quebra";
  if (PLANEJADAS.has(classeWcm)) return "Preventiva";
  if (classeWcm === "Corretiva") return "Corretiva";
  return "Outros";
}

const arred = (v: number) => Math.round(v * 100) / 100;
const dentro = (d: string, p: Periodo) => d >= p.ini && d <= p.fim;

export interface LinhaManutentor {
  tecnico: Tecnico;
  disponivel: number;
  apontado: number;
  /** apontado ÷ disponível (null sem horas disponíveis) */
  utilizacao: number | null;
  programado: number;
  ordens: number;
  porClasse: Record<ClasseHh, number>;
  alertas: number;
}

export interface SemCadastro { np: string; nome: string; horas: number; ordens: number; centros: string[] }

export type TipoAlerta = "sem_apontamento" | "acima_jornada" | "em_ausencia";
export interface AlertaManutentor { tipo: TipoAlerta; data: string; horas: number; jornada: number; motivo?: MotivoDia }

export const ROTULO_ALERTA: Record<TipoAlerta, string> = {
  sem_apontamento: "Dia útil sem apontamento", acima_jornada: "Mais horas que a jornada", em_ausencia: "Apontamento em férias/folga/ausência",
};

/**
 * Tira os apontamentos estornados por inteiro: na IW47 o estorno vem com a data do lançamento (não a do apontamento
 * original), então ordem + operação com saldo zero sai da lista — senão o dia original acusaria horas que não valem e o
 * dia do estorno, horas negativas.
 */
export function semEstornados(apts: Apontamento[]): Apontamento[] {
  if (!apts.some((a) => a.horas < 0)) return apts;
  const saldo = new Map<string, number>();
  for (const a of apts) saldo.set(`${a.ordem}|${a.operacao}`, (saldo.get(`${a.ordem}|${a.operacao}`) ?? 0) + a.horas);
  return apts.filter((a) => Math.abs(saldo.get(`${a.ordem}|${a.operacao}`) ?? 0) > 0.009);
}

/** Apontamentos de cada NP (chave sem zeros à esquerda), sem os estornados por inteiro. */
export function porNp(apts: Apontamento[]): Map<string, Apontamento[]> {
  const m = new Map<string, Apontamento[]>();
  for (const a of apts) {
    const k = chaveNp(a.np);
    if (!k) continue;
    const l = m.get(k);
    if (l) l.push(a); else m.set(k, [a]);
  }
  for (const [k, l] of m) m.set(k, semEstornados(l));
  return m;
}

/** Ordens com saldo de horas positivo. */
function ordensComHoras(apts: Apontamento[]): Set<string> {
  const m = new Map<string, number>();
  for (const a of apts) m.set(a.ordem, (m.get(a.ordem) ?? 0) + a.horas);
  return new Set([...m].filter(([, h]) => h > 0.009).map(([o]) => o));
}

const vazioClasses = (): Record<ClasseHh, number> => ({ Preventiva: 0, Corretiva: 0, Quebra: 0, Outros: 0 });

/** Horas líquidas por dia (estornos abatem). */
function horasPorDia(apts: Apontamento[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const a of apts) m.set(a.data, (m.get(a.data) ?? 0) + a.horas);
  return m;
}

/**
 * Alertas do técnico no período. `ate` = último dia que a IW47 traz: depois dele não há como cobrar apontamento.
 */
export function alertasDoManutentor(t: Tecnico, apts: Apontamento[], p: Periodo, ate: string | null, mapa?: AusenciasPorNp): AlertaManutentor[] {
  const ext = ausenciasDo(t, mapa);
  const jornada = Number(t.jornada) || 0;
  const dias = horasPorDia(semEstornados(apts).filter((a) => dentro(a.data, p)));
  const out: AlertaManutentor[] = [];
  for (const d of datasDoPeriodo(p)) {
    const h = arred(dias.get(d) ?? 0);
    const motivo = motivoDoDia(t, d, ext);
    if (motivo && motivo !== "fim de semana") {
      if (h > 0.009) out.push({ tipo: "em_ausencia", data: d, horas: h, jornada, motivo });
      continue;
    }
    if (h > jornada + 0.009 && jornada > 0) out.push({ tipo: "acima_jornada", data: d, horas: h, jornada });
    if (!motivo && ate && d <= ate && h <= 0.009 && jornada > 0) out.push({ tipo: "sem_apontamento", data: d, horas: 0, jornada });
  }
  return out;
}

export function linhaManutentor(t: Tecnico, apts: Apontamento[], programacoes: Programacao[], p: Periodo, ate: string | null,
  mapa?: AusenciasPorNp, alertas = alertasDoManutentor(t, apts, p, ate, mapa)): LinhaManutentor {
  const doPeriodo = semEstornados(apts).filter((a) => dentro(a.data, p));
  const disponivel = disponibilidade(t, p, ausenciasDo(t, mapa)).disponivel;
  const apontado = arred(doPeriodo.reduce((s, a) => s + a.horas, 0));
  const porClasse = vazioClasses();
  for (const a of doPeriodo) porClasse[a.classe] += a.horas;
  for (const c of CLASSES_HH) porClasse[c] = arred(porClasse[c]);
  return {
    tecnico: t, disponivel, apontado, utilizacao: disponivel > 0 ? apontado / disponivel : null,
    programado: arred(horasProgramadas(programacoes, t.id, p)),
    ordens: ordensComHoras(doPeriodo).size,
    porClasse, alertas: alertas.length,
  };
}

export interface FiltrosManutentores { centro?: string; turno?: string; area?: string }

export interface Painel {
  linhas: LinhaManutentor[];
  semCadastro: SemCadastro[];
  totais: { disponivel: number; apontado: number; programado: number; utilizacao: number | null; ordens: number; porClasse: Record<ClasseHh, number>; alertas: number };
}

/** Painel do período: uma linha por técnico do cadastro (filtros de centro, turno e área) e as pessoas da IW47 sem cadastro. */
export function painelManutentores(tecnicos: Tecnico[], apts: Apontamento[], programacoes: Programacao[], p: Periodo,
  ate: string | null, f: FiltrosManutentores = {}, mapa?: AusenciasPorNp): Painel {
  const mapaNp = porNp(apts);
  const filtrados = tecnicos
    .filter((t) => (!f.centro || t.centro === f.centro) && (!f.turno || t.turno === f.turno) && (!f.area || t.area === f.area));
  const doTec = (t: Tecnico) => (t.np && mapaNp.get(chaveNp(t.np))) || [];
  const linhas = filtrados
    .map((t) => linhaManutentor(t, doTec(t), programacoes, p, ate, mapa))
    .sort((a, b) => b.apontado - a.apontado || comparar(a.tecnico.nome, b.tecnico.nome));
  const cadastrados = new Set(tecnicos.map((t) => chaveNp(t.np)).filter(Boolean));
  const semCadastro: SemCadastro[] = [];
  for (const [k, l] of mapaNp) {
    if (cadastrados.has(k)) continue;
    const doPeriodo = l.filter((a) => dentro(a.data, p));
    const horas = arred(doPeriodo.reduce((s, a) => s + a.horas, 0));
    if (!doPeriodo.length || horas <= 0) continue;
    semCadastro.push({ np: k, nome: doPeriodo.find((a) => a.nome)?.nome ?? "", horas,
      ordens: new Set(doPeriodo.map((a) => a.ordem)).size, centros: [...new Set(doPeriodo.map((a) => a.centroTrabalho).filter(Boolean))].sort() });
  }
  semCadastro.sort((a, b) => b.horas - a.horas || comparar(a.nome, b.nome));
  const soma = (fn: (l: LinhaManutentor) => number) => arred(linhas.reduce((s, l) => s + fn(l), 0));
  const porClasse = vazioClasses();
  for (const c of CLASSES_HH) porClasse[c] = soma((l) => l.porClasse[c]);
  const disponivel = soma((l) => l.disponivel), apontado = soma((l) => l.apontado);
  return { linhas, semCadastro, totais: { disponivel, apontado, programado: soma((l) => l.programado),
    utilizacao: disponivel > 0 ? apontado / disponivel : null,
    // ordens distintas da equipe (a mesma ordem apontada por dois técnicos conta uma vez)
    ordens: ordensComHoras(filtrados.flatMap((t) => doTec(t).filter((a) => dentro(a.data, p)))).size, porClasse,
    alertas: linhas.reduce((s, l) => s + l.alertas, 0) } };
}

export interface DiaFicha { data: string; horas: number; jornada: number; motivo: MotivoDia | null }
export interface EquipAtendido { equipamento: string; horas: number; ordens: number }

export interface Ficha {
  linha: LinhaManutentor;
  dias: DiaFicha[];
  equipamentos: EquipAtendido[];
  apontamentos: Apontamento[];
  alertas: AlertaManutentor[];
}

/** Ficha do técnico: série diária (apontado × jornada), equipamentos mais atendidos, apontamentos e alertas do período. */
export function fichaManutentor(t: Tecnico, apts: Apontamento[], programacoes: Programacao[], p: Periodo, ate: string | null,
  mapa?: AusenciasPorNp): Ficha {
  const meus = (t.np && porNp(apts).get(chaveNp(t.np))) || [];
  const doPeriodo = meus.filter((a) => dentro(a.data, p));
  const ext = ausenciasDo(t, mapa);
  const porDia = horasPorDia(doPeriodo);
  const jornada = Number(t.jornada) || 0;
  const dias = datasDoPeriodo(p).map((d) => {
    const motivo = motivoDoDia(t, d, ext);
    return { data: d, horas: arred(porDia.get(d) ?? 0), jornada: motivo ? 0 : jornada, motivo };
  });
  const eq = new Map<string, { horas: number; ordens: Set<string> }>();
  for (const a of doPeriodo) {
    const k = a.equipamento || "(sem equipamento)";
    const x = eq.get(k) ?? { horas: 0, ordens: new Set<string>() };
    x.horas += a.horas;
    x.ordens.add(a.ordem);
    eq.set(k, x);
  }
  const equipamentos = [...eq.entries()].map(([equipamento, x]) => ({ equipamento, horas: arred(x.horas), ordens: x.ordens.size }))
    .filter((x) => x.horas > 0).sort((a, b) => b.horas - a.horas || comparar(a.equipamento, b.equipamento));
  const apontamentos = [...doPeriodo].sort((a, b) => b.data.localeCompare(a.data) || a.ordem.localeCompare(b.ordem) || a.operacao.localeCompare(b.operacao));
  const alertas = alertasDoManutentor(t, meus, p, ate, mapa);
  return { linha: linhaManutentor(t, meus, programacoes, p, ate, mapa, alertas), dias, equipamentos, apontamentos, alertas };
}

const dataBr = (iso: string) => iso.split("-").reverse().join("/");
const csvCel = (v: string | number) => {
  const s = typeof v === "number" ? String(v).replace(".", ",") : celulaSegura(v);
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** CSV (separador ;) dos apontamentos da ficha, células protegidas contra fórmula. */
export function csvApontamentos(apts: Apontamento[]): string {
  const cab = ["Data", "Ordem", "Operação", "Tipo", "Classe", "Equipamento", "Horas", "Centro de trabalho", "Texto"];
  const linhas = apts.map((a) => [dataBr(a.data), a.ordem, a.operacao, a.tipo, a.classe, a.equipamento, a.horas, a.centroTrabalho, a.texto]);
  return "﻿" + [cab, ...linhas].map((l) => l.map(csvCel).join(";")).join("\r\n");
}
