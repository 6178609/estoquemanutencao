import { NextResponse, type NextRequest } from "next/server";

import { autorizar } from "@/lib/auth/sessao";
import { buscarTile, ErroSatelite } from "@/lib/planta3d/satelite";

export const dynamic = "force-dynamic";

/**
 * Tile da imagem de satélite do chão da Planta 3D: GET ?z=&x=&y= (só z 15–19 e tiles da área da fábrica). Quem vê a aba
 * planta_3d, fora da demonstração (a demonstração é aberta a qualquer visitante e mostra uma fábrica fictícia). A chave da
 * Esri fica no servidor (lib/planta3d/satelite.ts); o navegador guarda o tile por 7 dias (privado).
 */
export async function GET(req: NextRequest) {
  const u = await autorizar("planta_3d");
  if (!u) return NextResponse.json({ erro: "Sem acesso." }, { status: 403 });
  if (u.demo) return NextResponse.json({ erro: "Na demonstração não há imagem de satélite." }, { status: 403 });
  const p = req.nextUrl.searchParams;
  const inteiro = (k: string) => { const v = p.get(k) ?? ""; return /^\d{1,7}$/.test(v) ? Number(v) : NaN; };
  const [z, x, y] = [inteiro("z"), inteiro("x"), inteiro("y")];
  try {
    const t = await buscarTile(z, x, y, Date.now(), u.login);
    return new NextResponse(new Blob([t.bytes as BlobPart], { type: t.tipo }), {
      headers: { "Content-Type": t.tipo, "Cache-Control": "private, max-age=604800, immutable", "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox" },
    });
  } catch (e) {
    if (e instanceof ErroSatelite) return NextResponse.json({ erro: e.message }, { status: e.status, headers: { "Cache-Control": "no-store" } });
    console.warn("[planta_3d] satélite: falha inesperada");
    return NextResponse.json({ erro: "A imagem de satélite não veio agora." }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
