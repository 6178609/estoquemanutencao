import { TIPO_NOTA_QUEBRA, TIPO_ORDEM_QUEBRA, type Nota, type Ordem, type RegraQuebra } from "./preparo";

/**
 * Notas Y1 em ordem que não é quebra (regra do script "Acha_notas_erradas" do PCM, pedido do usuário, 09/12/2026):
 * nota Y1 (quebra) cuja ordem existe na IW38, não é YM11 e não tem plano de manutenção. Pela regra da planta, essa nota
 * não conta como quebra (`marcarQuebras`) e some dos indicadores sem aviso: ou a nota deveria ser Y2 (solicitação), ou a
 * ordem deveria ser YM11. A correção é no SAP; o site só lista.
 * Usa o tipo da ordem e a marca de quebra de `marcarQuebras` (mesma regra por construção); a IW38 só diz se a ordem tem
 * plano. Ordem que não está na IW38 fica fora (sem saber o plano, não acusa); ordem com plano também (é preventiva).
 */
export interface NotaY1Errada extends Nota { tipoOrdemIw38: string }

export function notasY1ForaDaQuebra(notas: readonly Nota[], ordens: readonly Pick<Ordem, "ordem" | "tipo" | "plano">[],
  regra: RegraQuebra = "y1"): NotaY1Errada[] {
  if (regra !== "y1") return []; // regra "ym11": quebra é a ordem YM11, a Y1 não decide nada
  // plano por ordem da IW38 (linha repetida: basta uma com plano)
  const comPlano = new Map<string, boolean>();
  for (const o of ordens) if (o.ordem) comPlano.set(o.ordem, (comPlano.get(o.ordem) ?? false) || o.plano.trim() !== "");
  const fora: NotaY1Errada[] = [];
  for (const n of notas) {
    // mesma regra de marcarQuebras: Y1 com ordem que não virou quebra (tipo da ordem conhecido e diferente de YM11)
    if (n.tipoNota.trim().toUpperCase() !== TIPO_NOTA_QUEBRA || !n.ordem || n.quebra) continue;
    const tipo = (n.tipoOrdem ?? "").trim().toUpperCase();
    if (!tipo || tipo === TIPO_ORDEM_QUEBRA || comPlano.get(n.ordem) !== false) continue;
    fora.push({ ...n, tipoOrdemIw38: tipo });
  }
  return fora;
}

/** Resumo: notas Y1 com ordem, quantas viraram quebra e quantas ficaram fora. */
export function resumoY1(notas: readonly Nota[], fora: readonly Nota[]) {
  const y1 = notas.filter((n) => n.tipoNota.trim().toUpperCase() === TIPO_NOTA_QUEBRA);
  const comOrdem = y1.filter((n) => n.ordem).length;
  return { y1: y1.length, comOrdem, quebras: y1.filter((n) => n.quebra).length, fora: fora.length };
}
