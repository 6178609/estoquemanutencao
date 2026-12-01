import type { Metadata } from "next";

import { podeVerValores } from "@/lib/auth/acesso";
import { exigir } from "@/lib/auth/sessao";
import { dataHora } from "@/lib/formato";
import * as D from "@/lib/planta3d/dados";
import { lerPeriodo, type Situacao } from "@/lib/planta3d/regras";
import { temChave } from "@/lib/planta3d/satelite";
import { dataBr } from "@/lib/wcm/util";

import { Planta } from "./Planta";

export const metadata: Metadata = { title: "Planta 3D" };
export const dynamic = "force-dynamic";

type Params = Record<string, string | string[] | undefined>;
const um = (p: Params, k: string) => String((Array.isArray(p[k]) ? p[k]![0] : p[k]) ?? "");

/**
 * Planta 3D da manutenção (spec docs/superpowers/specs/2026-11-30-planta-3d-design.md): a fábrica em 3D, um prédio por
 * galpão (Localização) e uma ilha por local de instalação, com o semáforo de cada área; ao clicar, o painel da área.
 * Regras em lib/planta3d/regras.ts, prédios e ilhas em lib/planta3d/layout.ts, servidor em lib/planta3d/dados.ts.
 */
export default async function Planta3d(props: { searchParams: Promise<Params> }) {
  const u = await exigir("planta_3d");
  const params = await props.searchParams;
  const dias = lerPeriodo(um(params, "p"));
  const verValores = podeVerValores(u);
  const r = await D.resumo(dias, verValores, await D.lerSalvos());
  const situacoes: Record<Situacao, number> = { verde: 0, amarelo: 0, vermelho: 0 };
  for (const a of r.areas) situacoes[a.situacao]++;
  // imagem de satélite (chão da cena): só com a chave na Vercel e fora da demonstração (visitante anônimo, fábrica fictícia)
  const satelite = u.demo ? { disponivel: false, motivo: "Na demonstração não há imagem de satélite." }
    : temChave() ? { disponivel: true, motivo: "" } : { disponivel: false, motivo: "Imagem de satélite ainda não configurada (chave ARCGIS_API_KEY na Vercel)." };
  return (
    <div className="mx-auto w-full max-w-[1680px] space-y-3 px-4 py-4 sm:px-6 sm:py-6">
      <div className="cabecalho flex flex-col gap-1">
        <h1 className="font-display text-[24px] font-semibold leading-tight tracking-[-0.03em] text-texto sm:text-[30px]">
          Planta 3D <span className="tom2">da manutenção</span>
        </h1>
        <p className="max-w-3xl text-[13.5px] leading-relaxed text-texto-3">
          A fábrica por prédio e local de instalação: a cor de cada área é a situação no período (quebras e backlog). Clique numa área para ver
          equipamentos, ordens, quebras e peças.
        </p>
      </div>
      <Planta
        areas={r.areas} grupos={r.grupos} totais={r.totais} predios={r.predios} ilhas={r.ilhas}
        dias={dias} periodo={`${dataBr(r.ini)} a ${dataBr(r.fim)}`} atualizado={r.atualizado ? dataHora(r.atualizado) : null}
        verValores={verValores} situacoes={situacoes} podeEditar={D.podeEditarPlanta(u)} geo={r.geo} satelite={satelite}
      />
    </div>
  );
}
