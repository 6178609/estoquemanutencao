import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";

import { podeVerValores } from "@/lib/auth/acesso";
import { autorizar } from "@/lib/auth/sessao";
import { lerJsonLimitado } from "@/lib/corpoLimitado";
import { FonteErro } from "@/lib/dados/fonte";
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

/** Gravação do layout: { acao: "salvar", ilhas, predios, geo? } ou { acao: "restaurar" } (só editores, fora da demonstração). */
export async function POST(req: NextRequest) {
  const u = await autorizar(ABA);
  if (!u) return NextResponse.json({ erro: "Sem acesso." }, { status: 403 });
  if (!D.podeEditarPlanta(u)) return NextResponse.json({ erro: u.demo ? "Na demonstração a planta não é gravada." : "Só editores (fora de Terceiro e Manutentor) alteram a planta." }, { status: 403 });
  const corpo = await lerJsonLimitado(req, 400_000);
  if (!corpo.ok && corpo.grande) return NextResponse.json({ erro: "Envio grande demais." }, { status: 413 });
  const j = corpo.ok && corpo.json && typeof corpo.json === "object" && !Array.isArray(corpo.json) ? corpo.json as Record<string, unknown> : null;
  if (!j) return NextResponse.json({ erro: "Pedido inválido." }, { status: 400 });
  try {
    let resposta: Record<string, unknown>;
    if (j.acao === "salvar") resposta = { ok: true, ...(await D.salvarLayout(u, j.ilhas, j.predios, j.geo)) };
    else if (j.acao === "restaurar") resposta = { ok: true, ilhas: await D.restaurarGrade(u) };
    else return NextResponse.json({ erro: "Ação inválida." }, { status: 400 });
    revalidatePath("/planta_3d");
    return NextResponse.json(resposta);
  } catch (e) {
    const msg = e instanceof FonteErro ? e.message : "Não foi possível gravar agora; tente de novo.";
    if (!(e instanceof FonteErro)) console.warn(`[planta_3d] ${(e as Error).message}`);
    return NextResponse.json({ erro: msg }, { status: 400 });
  }
}
