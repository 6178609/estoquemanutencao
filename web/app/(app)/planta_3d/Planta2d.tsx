"use client";

import clsx from "clsx";
import { MapPin } from "lucide-react";
import { memo, useMemo } from "react";

import { inteiro } from "@/lib/formato";
import { PREFIXO_GRUPO, SEM_PREDIO } from "@/lib/planta3d/layout";
import { CSS_SITUACAO } from "@/lib/planta3d/paleta";
import { type AreaResumo, ROTULO_SITUACAO } from "@/lib/planta3d/regras";

/**
 * Planta 2D (celular, navegador sem WebGL ou "reduzir movimento"): um bloco por prédio (e o "sem prédio definido") com as áreas em grade, cada uma na
 * cor do semáforo (com o nome da situação escrito, nunca só a cor) e o pino nas que quebraram nos últimos 7 dias.
 */
export const Planta2d = memo(function Planta2d({ areas, grupos, nomes, pontos, selecionada, aoSelecionar, aoPassar }: { areas: AreaResumo[]; grupos: string[]; nomes: Map<string, string>;
  /** prédios-ponto ("Outros"): o bloco ganha o botão de ver as áreas juntas */ pontos: Set<string>;
  selecionada: string | null; aoSelecionar: (area: string) => void;
  /** mouse/foco numa área: adianta o detalhe */ aoPassar?: (area: string | null) => void }) {
  // áreas agrupadas por prédio numa passada (antes: um filtro da lista inteira por prédio a cada desenho)
  const blocos = useMemo(() => {
    const por = new Map<string, AreaResumo[]>();
    for (const a of areas) (por.get(a.predio) ?? por.set(a.predio, []).get(a.predio)!).push(a);
    return [...grupos, ...[...por.keys()].filter((g) => !grupos.includes(g))].map((g) => [g, por.get(g) ?? []] as const);
  }, [areas, grupos]);
  return (
    <div className="min-w-0 space-y-3" aria-label="Planta 2D">
      {blocos.map(([g, lista]) => {
        if (!lista.length) return null;
        return (
          <section key={g} className="rounded-cartao border border-borda bg-superficie p-3 shadow-[var(--sombra-1)]" aria-labelledby={`grupo-${g.replace(/\W+/g, "-")}`}>
            <h2 id={`grupo-${g.replace(/\W+/g, "-")}`} className="mb-2 flex items-center gap-2 font-display text-[15px] font-semibold text-texto">
              <span className="inline-block h-3 w-1.5 rounded-full" style={{ background: "var(--tinta)" }} aria-hidden />
              {nomes.get(g) ?? g}<span className="text-[12.5px] font-normal text-texto-3">· {inteiro(lista.length)} áreas</span>
              {pontos.has(g) && (
                <button type="button" onClick={() => aoSelecionar(PREFIXO_GRUPO + g)} aria-pressed={selecionada === PREFIXO_GRUPO + g}
                  className="ml-auto inline-flex min-h-9 items-center rounded-lg border border-borda px-3 text-[12.5px] font-medium text-acao transition hover:bg-superficie-2">
                  Ver todas juntas
                </button>
              )}
            </h2>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
              {lista.map((a) => {
                const c = CSS_SITUACAO[a.situacao];
                const sel = selecionada === a.nome;
                return (
                  <li key={a.nome} className="min-w-0">
                    <button type="button" onClick={() => aoSelecionar(a.nome)} aria-pressed={sel}
                      onPointerEnter={() => aoPassar?.(a.nome)} onPointerLeave={() => aoPassar?.(null)} onFocus={() => aoPassar?.(a.nome)}
                      className={clsx("relative flex min-h-[92px] w-full min-w-0 flex-col items-start gap-1 rounded-xl border-2 px-3 py-2 text-left transition hover:-translate-y-px enabled:active:scale-[.98]",
                        sel && "ring-[3px] ring-[var(--foco)]")}
                      style={{ background: c.fundo, borderColor: c.forte }}>
                      <span className="w-full truncate pr-5 text-[13.5px] font-semibold text-texto">{a.nome}</span>
                      <span className="text-[11.5px] font-semibold" style={{ color: c.texto }}>{ROTULO_SITUACAO[a.situacao]}</span>
                      {(a.predio === SEM_PREDIO || pontos.has(a.predio)) && <span className="text-[11.5px] text-texto-3">Localização: {a.galpao}</span>}
                      <span className="text-[11.5px] leading-snug text-texto-2">
                        {inteiro(a.equipamentos)} equip. · {inteiro(a.ordensAbertas)} abertas · {inteiro(a.quebras)} quebras
                      </span>
                      {a.quebras7d > 0 && <MapPin className="absolute right-2 top-2 size-4" style={{ color: "var(--st-critico)" }} aria-label="Quebra nos últimos 7 dias" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      {!areas.length && <p className="rounded-cartao border border-borda bg-superficie p-4 text-[13.5px] text-texto-3">Nenhuma área com equipamento, ordem ou quebra.</p>}
    </div>
  );
});
