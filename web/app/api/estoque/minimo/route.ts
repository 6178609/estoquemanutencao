import { NextResponse, type NextRequest } from "next/server";

import { autorizar } from "@/lib/auth/sessao";
import { gravarCadastroLote } from "@/lib/dados/cadastros";
import { lerJsonLimitado } from "@/lib/corpoLimitado";
import { FonteErro } from "@/lib/dados/fonte";

export const dynamic = "force-dynamic";

/** Estoque mínimo de um material — grava no cadastro (só o mínimo; a foto fica). */
export async function POST(req: NextRequest) {
  const u = await autorizar("estoque", true);
  if (!u) return NextResponse.json({ erro: "Só editor ou administrador altera o mínimo." }, { status: 403 });
  // corpo pequeno: no máximo 16 kB (um JSON gigante não chega a ser lido inteiro)
  const lido = await lerJsonLimitado(req, 16_000);
  if (!lido.ok) return NextResponse.json({ erro: lido.grande ? "Pedido grande demais." : "Pedido inválido." }, { status: lido.grande ? 413 : 400 });
  const corpo = (lido.json && typeof lido.json === "object" ? lido.json : {}) as { material?: unknown; minimo?: unknown };
  const material = typeof corpo.material === "string" ? corpo.material.trim() : "";
  const minimo = corpo.minimo === null ? null : Number(corpo.minimo);
  if (!/^[\w.\-]{1,40}$/.test(material) || (minimo !== null && (!Number.isFinite(minimo) || minimo < 0 || minimo > 1e9)))
    return NextResponse.json({ erro: "Material ou mínimo inválido." }, { status: 400 });
  try {
    await gravarCadastroLote("cadastro_materiais.json", { [material]: { minimo } }, u.nome || u.login, true);
  } catch (e) {
    // só a mensagem da fonte de dados vai para a tela; erro interno fica no log
    if (e instanceof FonteErro) return NextResponse.json({ erro: e.message }, { status: 409 });
    console.error("mínimo do material:", e);
    return NextResponse.json({ erro: "Não foi possível salvar agora; tente de novo." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, material, minimo });
}
