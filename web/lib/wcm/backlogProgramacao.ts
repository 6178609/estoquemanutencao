import { PENDENTES, TIPO_ORDEM_QUEBRA, type Confirmacao, type Operacao, type Ordem } from "./preparo";

/**
 * Backlog para programar (regra do script "Backlog_pla_pro" do PCM, pedido do usuário, 09/12/2026). Entram as ordens em
 * aberto da IW38 que não são YM11 e têm status do usuário PRO, PLA, REP, RE2 ou RE3. Horas planejadas e centros de
 * trabalho vêm das operações (IW38OP, "Trabalho" e centro da operação, no lugar da IW37N do script); horas apontadas, da
 * IW47. Cada ordem cai numa classe só, nesta ordem:
 *  1. pendente a encerrar — já tem horas apontadas (trabalho real ≠ 0);
 *  2. terceiros — o único centro das operações é TERC_INT;
 *  3. ferramentaria — o único centro é SRV_MATZ ou GPM;
 *  4. sem tempo esperado — nenhuma hora planejada;
 *  5. centro incorreto — algum centro com COMPONEN, MONTAGEM, LUBRIF, FERRAMEN, UTILIDAD ou MISTURA;
 *  6. pronta para programar — o resto.
 * Especialidade pelo prefixo do centro: ELE_ = eletricista, MEC_ = mecânico, ELM = eletromecânico.
 */
export const STATUS_BACKLOG = ["PRO", "PLA", "REP", "RE2", "RE3"] as const;
export const CENTROS_TERCEIROS = ["TERC_INT"];
export const CENTROS_FERRAMENTARIA = ["SRV_MATZ", "GPM"];
export const CENTROS_INCORRETOS = ["COMPONEN", "MONTAGEM", "LUBRIF", "FERRAMEN", "UTILIDAD", "MISTURA"];
const ESPECIALIDADES: [string, string][] = [["ELE_", "Eletricista"], ["MEC_", "Mecânico"], ["ELM", "Eletromecânico"]];

export const CLASSES = [
  { id: "pronta", rotulo: "Pronta para programar", dica: "Sem horas apontadas, com tempo planejado e centro de trabalho de manutenção" },
  { id: "encerrar", rotulo: "Pendente a encerrar", dica: "Já tem horas apontadas na IW47: falta encerrar no SAP" },
  { id: "terceiros", rotulo: "Terceiros", dica: "Centro de trabalho TERC_INT" },
  { id: "ferramentaria", rotulo: "Ferramentaria", dica: "Centro de trabalho SRV_MATZ ou GPM" },
  { id: "sem_tempo", rotulo: "Sem tempo esperado", dica: "Nenhuma hora planejada nas operações: planejar antes de programar" },
  { id: "centro_incorreto", rotulo: "Centro incorreto", dica: `Centro de trabalho que não é da manutenção (${CENTROS_INCORRETOS.join(", ")})` },
] as const;
export type ClasseBacklog = (typeof CLASSES)[number]["id"];

export type OrdemBacklog = Pick<Ordem, "ordem" | "tipo" | "texto" | "equipamento" | "objeto" | "equipChave" | "centroTrabalho"
  | "statusUsuario" | "situacao" | "plano" | "data" | "diasEmAberto" | "prioridade">;

export interface ItemBacklog extends OrdemBacklog {
  classe: ClasseBacklog; horasPlanejadas: number; horasReais: number; centros: string; especialidade: string; status: string;
}

const norm = (s: string) => s.trim().toUpperCase();
const soma = (a: number, b: number) => a + b;
const arred = (v: number) => Math.round(v * 100) / 100;
/** Horas apontadas líquidas (estorno abate) abaixo disto contam como zero (resto de arredondamento da IW47, 3 casas). */
const ZERO_H = 0.005;

export function statusDoBacklog(statusUsuario: string): string {
  const tem = new Set(norm(statusUsuario).split(/\s+/));
  return STATUS_BACKLOG.filter((s) => tem.has(s)).join(" ");
}

export function classificarBacklog(ordens: readonly OrdemBacklog[], oper: readonly Pick<Operacao, "ordem" | "centroTrabalho" | "horas" | "cancelada">[] | null,
  conf: readonly Pick<Confirmacao, "ordem" | "horas">[] | null): ItemBacklog[] {
  const plan = new Map<string, number>(), centros = new Map<string, Set<string>>(), real = new Map<string, number>();
  for (const op of oper ?? []) {
    if (op.cancelada) continue;
    plan.set(op.ordem, soma(plan.get(op.ordem) ?? 0, op.horas || 0));
    const c = norm(op.centroTrabalho);
    if (c) (centros.get(op.ordem) ?? centros.set(op.ordem, new Set()).get(op.ordem)!).add(c);
  }
  for (const x of conf ?? []) real.set(x.ordem, soma(real.get(x.ordem) ?? 0, x.horas || 0));

  const itens: ItemBacklog[] = [], vistas = new Set<string>();
  for (const o of ordens) {
    if (vistas.has(o.ordem)) continue; // ordem repetida na IW38 conta uma vez
    vistas.add(o.ordem);
    if (norm(o.tipo) === TIPO_ORDEM_QUEBRA || !PENDENTES.has(o.situacao)) continue;
    const status = statusDoBacklog(o.statusUsuario);
    if (!status) continue;
    const cs = [...(centros.get(o.ordem) ?? (norm(o.centroTrabalho) ? [norm(o.centroTrabalho)] : []))].sort();
    const horasPlanejadas = arred(plan.get(o.ordem) ?? 0), horasReais = arred(real.get(o.ordem) ?? 0);
    const unico = cs.length === 1 ? cs[0] : "";
    const classe: ClasseBacklog = Math.abs(real.get(o.ordem) ?? 0) > ZERO_H ? "encerrar"
      : CENTROS_TERCEIROS.includes(unico) ? "terceiros"
      : CENTROS_FERRAMENTARIA.includes(unico) ? "ferramentaria"
      : horasPlanejadas === 0 ? "sem_tempo"
      : cs.some((c) => CENTROS_INCORRETOS.some((p) => c.includes(p))) ? "centro_incorreto"
      : "pronta";
    const especialidade = [...new Set(cs.map((c) => ESPECIALIDADES.find(([p]) => c.includes(p))?.[1]).filter(Boolean))].join(" / ");
    itens.push({ ...o, classe, horasPlanejadas, horasReais, centros: cs.join(" | "), especialidade, status });
  }
  return itens;
}

/** Contagem e horas planejadas por classe (na ordem de CLASSES). */
export function resumoBacklog(itens: readonly ItemBacklog[]) {
  return CLASSES.map((c) => {
    const xs = itens.filter((i) => i.classe === c.id);
    return { ...c, ordens: xs.length, horas: arred(xs.reduce((s, i) => s + i.horasPlanejadas, 0)) };
  });
}

/** Equipamentos com mais ordens prontas para programar (os n primeiros). */
export function equipamentosComMaisBacklog(itens: readonly ItemBacklog[], n = 10) {
  const m = new Map<string, { equipamento: string; objeto: string; ordens: number; horas: number }>();
  for (const i of itens) {
    if (i.classe !== "pronta") continue;
    const k = i.equipChave || i.equipamento || "(sem equipamento)";
    const e = m.get(k) ?? { equipamento: k, objeto: i.objeto, ordens: 0, horas: 0 };
    e.ordens++; e.horas = arred(e.horas + i.horasPlanejadas);
    m.set(k, e);
  }
  return [...m.values()].sort((a, b) => b.ordens - a.ordens || b.horas - a.horas).slice(0, n);
}
