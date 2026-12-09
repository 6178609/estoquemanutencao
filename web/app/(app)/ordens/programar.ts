import "server-only";

import { CLASSES, classificarBacklog, type ItemBacklog } from "@/lib/wcm/backlogProgramacao";
import type { Contexto } from "@/lib/wcm/contexto";
import type { Coluna, Linha } from "./_comum/TabelaDados";
import { casa, lista, ordenar, termos, um, type Params } from "./_comum/url";
import { doRecorte } from "./dados";

/**
 * Sub-aba "Para programar" da aba Ordens (regra do script "Backlog_pla_pro" do PCM): todas as ordens em aberto do recorte
 * global (área, centro, tipo; sem o período, o backlog é o de hoje) classificadas por `classificarBacklog`. Página e CSV.
 */
export type ItemTela = ItemBacklog & { campoOrdenacao: string; classeRotulo: string };
const ROTULO = Object.fromEntries(CLASSES.map((c) => [c.id, c.rotulo]));

export function backlogDaPagina(c: Contexto, p: Params, campoEq: (k: string) => string) {
  const todas: ItemTela[] = classificarBacklog(doRecorte(c), c.b.operacoes.dados, c.b.confirmacoes.dados)
    .map((i) => ({ ...i, campoOrdenacao: campoEq(i.equipChave), classeRotulo: ROTULO[i.classe] }));
  const classe = um(p.cl) || "pronta", esp = new Set(lista(p.esp)), ts = termos(um(p.q));
  const filtradas = todas.filter((i) => (classe === "todas" || i.classe === classe) && (!esp.size || esp.has(i.especialidade || "(sem)"))
    && (!ts.length || casa(termos([i.ordem, i.texto, i.objeto, i.equipamento, i.campoOrdenacao, i.centros].join(" ")).join(" "), ts)));
  return { todas, filtradas, classe };
}

export const COLUNAS_PROG: Coluna[] = [
  { chave: "ordem", rotulo: "Ordem", tipo: "codigo", celular: true },
  { chave: "classeRotulo", rotulo: "Classe", celular: true },
  { chave: "texto", rotulo: "Texto", tipo: "longo", celular: true },
  { chave: "objeto", rotulo: "Objeto técnico" },
  { chave: "campoOrdenacao", rotulo: "Campo de ordenação" },
  { chave: "equipamento", rotulo: "Equipamento", tipo: "codigo" },
  { chave: "tipo", rotulo: "Tipo", tipo: "codigo" },
  { chave: "status", rotulo: "Status do usuário" },
  { chave: "horasPlanejadas", rotulo: "Horas planejadas", tipo: "num1", celular: true, dica: "Soma do Trabalho das operações (IW38OP)" },
  { chave: "horasReais", rotulo: "Horas apontadas", tipo: "num1", dica: "Soma das confirmações (IW47)" },
  { chave: "centros", rotulo: "Centros das operações" },
  { chave: "especialidade", rotulo: "Especialidade" },
  { chave: "diasEmAberto", rotulo: "Dias em aberto", tipo: "int" },
  { chave: "plano", rotulo: "Plano" },
];
const CHAVES = new Set(COLUNAS_PROG.map((c) => c.chave));

export function ordenarBacklog(xs: ItemTela[], p: Params) {
  const ord = um(p.ord);
  if (ord && CHAVES.has(ord)) {
    const desc = um(p.dir) === "desc";
    return { lista: ordenar(xs, (i) => (i as unknown as Linha)[ord], desc), ord, desc };
  }
  // padrão: mais antigas em aberto primeiro
  return { lista: ordenar(xs, (i) => i.diasEmAberto, true), ord: undefined, desc: true };
}

export const linhaProg = (i: ItemTela): Linha => i as unknown as Linha;
