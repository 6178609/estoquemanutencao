import { AbasParam } from "../equipamentos/_ui/Blocos";
import type { Params } from "../planos/_comum/params";

/** As visões da aba Notas: a lista com os indicadores e o backlog de notas F26 (Indicadores F26). */
export function AbasNotas({ params, atual }: { params: Params; atual: "notas" | "backlog" }) {
  return <AbasParam params={params} param="vista" atual={atual}
    abas={[{ id: "notas", rotulo: "Notas e indicadores" }, { id: "backlog", rotulo: "Backlog de notas (F26)" }]} />;
}
