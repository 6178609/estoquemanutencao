import { NextResponse, type NextRequest } from "next/server";

import { podeVerValores } from "@/lib/auth/acesso";
import { autorizar } from "@/lib/auth/sessao";
import * as D from "@/lib/planta3d/dados";
import { lerPeriodo } from "@/lib/planta3d/regras";

export const dynamic = "force-dynamic";

const ABA = "planta_3d";

/** Detalhe de uma área (?area=&p=) ou busca de ativo (?busca=). Valores (custo) só para quem vê a aba Custos. */
export async function GET(req: NextRequest) {
  const u = await autorizar(ABA);
  if (!u) return NextResponse.json({ erro: "Sem acesso." }, { status: 403 });
  const p = req.nextUrl.searchParams;
  const sem = { headers: { "Cache-Control": "no-store" } };
  if (p.has("busca")) return NextResponse.json({ achados: await D.buscar(String(p.get("busca") ?? "").slice(0, 120)) }, sem);
  const area = String(p.get("area") ?? "").slice(0, 200);
  if (!area) return NextResponse.json({ erro: "Escolha uma área." }, { status: 400 });
  const d = await D.detalhe(area, lerPeriodo(p.get("p")), podeVerValores(u));
  if (!d) return NextResponse.json({ erro: "Área não encontrada." }, { status: 404 });
  return NextResponse.json(d, sem);
}
