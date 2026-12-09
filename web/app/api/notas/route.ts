import { NextResponse, type NextRequest } from "next/server";

import { CHAVES_Y1, COLUNAS, COLUNAS_Y1, comCampo, linha, notasDaPagina, notasY1DaPagina, ordenarNotas } from "@/app/(app)/notas/dados";
import { respostaCsv } from "@/app/(app)/ordens/_comum/csv";
import { hojeArquivo, paramsDe } from "@/app/(app)/ordens/_comum/rota";
import { autorizar } from "@/lib/auth/sessao";
import { campoDoEquipamento } from "@/lib/wcm/campoGeral";
import { contexto } from "@/lib/wcm/contexto";

/** Exportação da aba Notas: todas as notas do filtro (ou, com vista=y1, as Y1 fora da quebra). GET /api/notas?<mesmos parâmetros da página> */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  if (!(await autorizar("notas"))) return NextResponse.json({ erro: "Sem acesso." }, { status: 403 });
  const p = paramsDe(req);
  const c = await contexto(p);
  const campoEq = await campoDoEquipamento(c);
  if (p.vista === "y1") {
    const { lista } = ordenarNotas(comCampo(notasY1DaPagina(c, p).filtradas, campoEq), p, CHAVES_Y1);
    return respostaCsv(`notas_y1_fora_da_quebra_${hojeArquivo()}`, COLUNAS_Y1, lista.map(linha));
  }
  const { lista } = ordenarNotas(comCampo(notasDaPagina(c, p).filtradas, campoEq), p);
  return respostaCsv(`notas_${hojeArquivo()}`, COLUNAS, lista.map(linha));
}
