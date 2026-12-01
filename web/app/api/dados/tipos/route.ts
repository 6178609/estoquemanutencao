import { NextResponse, type NextRequest } from "next/server";

import { autorizar } from "@/lib/auth/sessao";
import { gravarCadastroLote } from "@/lib/dados/cadastros";
import { lerJsonLimitado } from "@/lib/corpoLimitado";

export const dynamic = "force-dynamic";

/** Nomes dos tipos de ordem lidos da aba de apoio da Gestão de HH → app/tipos_ordem.json (código → descrição). */
export async function POST(req: NextRequest) {
  const u = await autorizar("dados", true);
  if (!u) return NextResponse.json({ erro: "Sem permissão." }, { status: 403 });
  const lido = await lerJsonLimitado(req, 64_000);
  if (!lido.ok) return NextResponse.json({ erro: lido.grande ? "Pedido grande demais." : "Pedido inválido." }, { status: lido.grande ? 413 : 400 });
  const corpo = (lido.json && typeof lido.json === "object" ? lido.json : {}) as Record<string, unknown>;
  const itens = Object.fromEntries(Object.entries(corpo ?? {}).filter(([k, v]) => /^[A-Z]{1,3}\d{2}$/.test(k) && typeof v === "string" && v.length < 120)
    .slice(0, 200).map(([k, v]) => [k, { descricao: String(v).trim() }]));
  if (!Object.keys(itens).length) return NextResponse.json({ ok: true, tipos: 0 });
  await gravarCadastroLote("tipos_ordem.json", itens, u.login, true);
  return NextResponse.json({ ok: true, tipos: Object.keys(itens).length });
}
