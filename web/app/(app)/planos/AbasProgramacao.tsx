import { AbasParam } from "../equipamentos/_ui/Blocos";
import type { Params } from "./_comum/params";

/**
 * As visões da aba Planos: as chamadas da IP19 semana a semana, o mapa do ano inteiro (52 semanas) e o plano mensal
 * P1M (Indicadores F26: ordens de plano do mês com as operações da IW38OP).
 */
export function AbasProgramacao({ params, atual }: { params: Params; atual: "chamadas" | "mapa" | "p1m" }) {
  return <AbasParam params={params} param="vista" atual={atual}
    abas={[{ id: "chamadas", rotulo: "Chamadas por semana" }, { id: "mapa", rotulo: "Mapa 52 semanas" }, { id: "p1m", rotulo: "P1M – Plano mensal" }]} />;
}
