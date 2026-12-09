import { NextResponse, type NextRequest } from "next/server";

import { autorizar } from "@/lib/auth/sessao";
import { FonteErro } from "@/lib/dados/fonte";
import { alterarFotoMaterial, autoresFotos, materialNoEstoque, materialValido } from "@/lib/dados/fotos";
import { lerJsonLimitado } from "@/lib/corpoLimitado";

export const dynamic = "force-dynamic";

/** Torna uma foto a principal (`principal`) ou tira uma da lista (`remover`). Mesma regra de acesso da inclusão. */
export async function POST(req: NextRequest) {
  const origem = req.headers.get("origin");
  if (origem && origem !== req.nextUrl.origin) return NextResponse.json({ erro: "Origem não permitida." }, { status: 403 });
  const u = await autorizar("estoque");
  if (!u) return NextResponse.json({ erro: "Sem acesso ao Estoque." }, { status: 403 });
  // corpo pequeno: no máximo 16 kB (um JSON gigante não chega a ser lido inteiro)
  const lido = await lerJsonLimitado(req, 16_000);
  if (!lido.ok) return NextResponse.json({ erro: lido.grande ? "Pedido grande demais." : "Pedido inválido." }, { status: lido.grande ? 413 : 400 });
  const corpo = (lido.json && typeof lido.json === "object" ? lido.json : {}) as { material?: unknown; acao?: unknown; foto?: unknown };
  const material = typeof corpo.material === "string" ? corpo.material.trim() : "";
  const acao = corpo.acao;
  const foto = typeof corpo.foto === "string" ? corpo.foto : "";
  const fotoValida = foto.startsWith("app/fotos/materiais/") || foto.startsWith("fotos_materiais/");
  if (!materialValido(material) || (acao !== "principal" && acao !== "remover") || !fotoValida)
    return NextResponse.json({ erro: "Material, ação ou foto inválidos." }, { status: 400 });
  try {
    if (!(await materialNoEstoque(material)))
      return NextResponse.json({ erro: "Esse material não está no estoque (MB52)." }, { status: 404 });
    const fotos = await alterarFotoMaterial(material, acao, foto, u.nome || u.login);
    return NextResponse.json({ ok: true, material, foto: fotos[0] ?? null, fotos, autores: await autoresFotos(material, fotos) });
  } catch (e) {
    if (e instanceof FonteErro) return NextResponse.json({ erro: e.message }, { status: 409 });
    console.error("alterar foto do material:", e);
    return NextResponse.json({ erro: "Não foi possível salvar agora; tente de novo." }, { status: 500 });
  }
}
