import { NextResponse, type NextRequest } from "next/server";

import { respostaCsv } from "@/app/(app)/ordens/_comum/csv";
import { hojeArquivo, paramsDe } from "@/app/(app)/ordens/_comum/rota";
import { colunasEscolhidas, comCampo, linha, ordenarOrdens, ordensDaPagina } from "@/app/(app)/ordens/dados";
import { COLUNAS_PROG, backlogDaPagina, linhaProg, ordenarBacklog } from "@/app/(app)/ordens/programar";
import { autorizar } from "@/lib/auth/sessao";
import { campoDoEquipamento } from "@/lib/wcm/campoGeral";
import { contexto } from "@/lib/wcm/contexto";

/**
 * Exportação da aba Ordens: TODAS as ordens do filtro (recorte global + filtros da página), nas colunas escolhidas.
 * Com vista=programar, o backlog para programar da classe escolhida. GET /api/ordens?<mesmos parâmetros da página>
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  if (!(await autorizar("ordens"))) return NextResponse.json({ erro: "Sem acesso." }, { status: 403 });
  const p = paramsDe(req);
  const c = await contexto(p);
  const campoEq = await campoDoEquipamento(c);
  if (p.vista === "programar") {
    const { lista } = ordenarBacklog(backlogDaPagina(c, p, campoEq).filtradas, p);
    return respostaCsv(`ordens_para_programar_${hojeArquivo()}`, COLUNAS_PROG, lista.map(linhaProg));
  }
  const { filtradas } = ordensDaPagina(c, p);
  const { lista } = ordenarOrdens(comCampo(filtradas, campoEq), p);
  return respostaCsv(`ordens_filtradas_${hojeArquivo()}`, colunasEscolhidas(p).colunas, lista.map(linha));
}
