import { AbasParam } from "../equipamentos/_ui/Blocos";
import type { Params } from "../planos/_comum/params";

/** As visões da aba Notas: a lista com os indicadores, o backlog de notas F26 (Indicadores F26) e as notas Y1 fora da quebra. */
export function AbasNotas({ params, atual }: { params: Params; atual: "notas" | "backlog" | "y1" }) {
  return <AbasParam params={params} param="vista" atual={atual}
    abas={[{ id: "notas", rotulo: "Notas e indicadores" }, { id: "backlog", rotulo: "Backlog de notas (F26)" },
      { id: "y1", rotulo: "Y1 fora da quebra" }]} />;
}
