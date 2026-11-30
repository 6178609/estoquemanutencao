import type { EntradaPlanta } from "./regras";

/**
 * Demonstração da Planta 3D: uma fábrica FICTÍCIA (8 áreas em GAL1, GAL2, GAL3, UTIL e uma em DESEN, que cai no ponto
 * "Outros"; nomes inventados) montada por cima das bases
 * fictícias da demonstração (lib/wcm/demo.ts). Cada equipamento fictício vai para uma área pela família do nome; as
 * ordens, notas e quebras seguem o equipamento. Nada aqui é da empresa.
 */
const AREAS: { area: string; galpao: string; familias: RegExp }[] = [
  { area: "PRENSAS", galpao: "GAL1", familias: /PRENSA/ },
  { area: "INJEÇÃO", galpao: "GAL1", familias: /INJETORA/ },
  { area: "MONTAGEM", galpao: "GAL3", familias: /ESTEIRA/ },
  { area: "CORTE", galpao: "DESEN", familias: /MAQUINA DE CORTE|MÁQUINA DE CORTE/ }, // cai no ponto "Outros"
  { area: "COLAGEM", galpao: "GAL2", familias: /ROBO|ROBÔ/ },
  { area: "VULCANIZAÇÃO", galpao: "GAL2", familias: /FORNO/ },
  { area: "UTILIDADES", galpao: "UTIL", familias: /COMPRESSOR|BOMBA DE RECALQUE/ },
  { area: "CALDEIRAS", galpao: "UTIL", familias: /CALDEIRA|TORRE/ },
];

export function lugarDemo(nome: string): { area: string; galpao: string } | null {
  const n = nome.toUpperCase();
  // o componente ("Motor elétrico - Prensa hidráulica 01") segue a máquina: olha o que vem depois do traço
  const alvo = n.includes(" - ") ? n.slice(n.lastIndexOf(" - ") + 3) : n;
  const a = AREAS.find((x) => x.familias.test(alvo)) ?? AREAS.find((x) => x.familias.test(n));
  return a ? { area: a.area, galpao: a.galpao } : null;
}

/** A entrada fictícia com as áreas e galpões da fábrica de demonstração. */
export function fabricaDemo(e: EntradaPlanta): EntradaPlanta {
  const lugar = new Map<string, { area: string; galpao: string }>();
  for (const x of e.equipamentos) {
    const l = lugarDemo(x.denominacao);
    if (l) lugar.set(x.equipamento, l);
  }
  // componentes herdam do superior quando o nome não diz a família
  for (const x of e.equipamentos) if (!lugar.has(x.equipamento) && x.superior && lugar.has(x.superior)) lugar.set(x.equipamento, lugar.get(x.superior)!);
  const de = (cod: string) => lugar.get(cod);
  return {
    ...e,
    equipamentos: e.equipamentos.map((x) => { const l = de(x.equipamento); return l ? { ...x, local: l.area, localizacao: l.galpao } : x; }),
    ordens: e.ordens.map((o) => { const l = de(o.equipamento || o.equipChave); return l ? { ...o, local: l.area, localizacao: l.galpao } : o; }),
    notas: e.notas.map((n) => { const l = de(n.equipamento || n.equipChave); return l ? { ...n, local: l.area, localizacao: l.galpao } : n; }),
    operacoes: e.operacoes.map((op) => { const l = de(op.equipamento); return l ? { ...op, local: l.area, localizacao: l.galpao } : op; }),
    quebras: e.quebras.map((q) => { const l = de(q.equipChave); return l ? { ...q, local: l.area, localizacao: l.galpao } : q; }),
  };
}

/**
 * Vínculos fictícios de peças (equipamento → materiais) para a aba Peças na demonstração: cada equipamento principal
 * recebe dois materiais do estoque fictício, escolhidos pelo número do equipamento (sem sorteio: não muda entre recargas).
 */
export function pecasDemo(equipamentos: string[], materiais: string[]): Map<string, string[]> {
  const m = new Map<string, string[]>();
  if (!materiais.length) return m;
  for (const cod of equipamentos) {
    const n = Number(cod.replace(/\D/g, "").slice(-4)) || 0;
    m.set(cod, [...new Set([materiais[n % materiais.length], materiais[(n * 7 + 3) % materiais.length]])]);
  }
  return m;
}
