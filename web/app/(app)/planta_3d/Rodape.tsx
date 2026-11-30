"use client";

import clsx from "clsx";
import { Check } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";

import { Selo } from "@/components/ui";
import { brl, inteiro, numero } from "@/lib/formato";
import type { Acompanhamento as TAcompanhamento, Rodape as TRodape } from "@/lib/planta3d/regras";
import { dataBr } from "@/lib/wcm/util";

/** Rodapé da área: a ordem mais crítica em etapas (esquerda) e as abas Ordens / Quebras / Peças (direita). */
export function Rodape({ dados, carregando, verValores, dias, flutuante }: { dados: TRodape | null; carregando: boolean;
  verValores: boolean; dias: number; flutuante: boolean }) {
  return (
    <div className={clsx("grid gap-3", flutuante ? "h-full grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]" : "lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]")}
      aria-busy={carregando || undefined}>
      <Acompanhamento a={dados?.acompanhamento ?? null} carregando={carregando} flutuante={flutuante} />
      <Abas dados={dados} carregando={carregando} verValores={verValores} dias={dias} flutuante={flutuante} />
    </div>
  );
}

const CAIXA = "min-w-0 overflow-hidden rounded-cartao border border-borda bg-superficie shadow-[var(--sombra-2)]";

function Acompanhamento({ a, carregando, flutuante }: { a: TAcompanhamento | null; carregando: boolean; flutuante: boolean }) {
  return (
    <section aria-labelledby="rodape-acomp" className={clsx(CAIXA, "flex flex-col px-4 py-3", flutuante && "h-full")}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 id="rodape-acomp" className="font-display text-[14px] font-semibold text-texto">Acompanhamento</h3>
        {a && <span className="truncate text-[12px] text-texto-3">{a.motivo}</span>}
      </div>
      {carregando && !a && <p className="mt-2 text-[13px] text-texto-3">Carregando…</p>}
      {!carregando && !a && <p className="mt-2 text-[13px] text-texto-3">Nenhuma ordem aberta na área.</p>}
      {a && (
        <>
          <p className="mt-1 truncate text-[12.5px] text-texto-2">
            <span className="num font-semibold text-texto">{a.ordem}</span> · {a.tipo}{a.quebra && <Selo cor="vermelho" className="ml-1.5">Quebra</Selo>} · {a.equipamento}
          </p>
          <p className="truncate text-[12px] text-texto-3" title={a.texto}>{a.texto}</p>
          <ol className="mt-auto flex items-start pt-3" aria-label="Etapas da ordem">
            {a.etapas.map((e, i) => (
              <li key={e.id} className="relative flex min-w-0 flex-1 flex-col items-center text-center" aria-current={e.atual ? "step" : undefined}>
                {i > 0 && (
                  <span aria-hidden className="absolute right-1/2 top-[13px] h-[3px] w-full"
                    style={{ background: e.feita ? "var(--tinta)" : "var(--borda)" }} />
                )}
                <span className={clsx("relative z-10 flex size-7 items-center justify-center rounded-full border-2 text-[11px] font-semibold",
                  e.atual && "ring-4 ring-[color-mix(in_srgb,var(--tinta)_22%,transparent)]")}
                  style={e.feita ? { background: "var(--tinta)", borderColor: "var(--tinta)", color: "var(--tinta-texto)" }
                    : { background: "var(--superficie)", borderColor: "var(--borda-forte)", color: "var(--texto-3)" }}>
                  {e.feita && !e.atual ? <Check className="size-3.5" aria-hidden /> : i + 1}
                </span>
                <span className={clsx("mt-1 text-[11.5px] leading-tight", e.feita ? "font-semibold text-texto" : "text-texto-3")}>{e.rotulo}</span>
                <span className="num text-[11px] leading-tight text-texto-3">
                  {e.data != null ? dataBr(e.data).slice(0, 5) : e.id === "nota" ? "sem nota" : "—"}
                  {e.dias != null && <><br />{e.atual ? `há ${inteiro(e.dias)} d` : `${inteiro(e.dias)} d`}</>}
                </span>
                <span className="sr-only">{e.feita ? (e.atual ? "etapa atual" : "feita") : "pendente"}</span>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}

type Aba = "ordens" | "quebras" | "pecas";
const ABAS: { id: Aba; rotulo: string }[] = [{ id: "ordens", rotulo: "Ordens" }, { id: "quebras", rotulo: "Quebras" }, { id: "pecas", rotulo: "Peças" }];
const TH = "sticky top-0 bg-superficie px-2 py-1.5 text-left";
const TD = "px-2 py-1.5 align-top";

function Abas({ dados, carregando, verValores, dias, flutuante }: { dados: TRodape | null; carregando: boolean; verValores: boolean; dias: number; flutuante: boolean }) {
  const [aba, setAba] = useState<Aba>("ordens");
  const botoes = useRef<(HTMLButtonElement | null)[]>([]);
  const total = (id: Aba) => (dados ? { ordens: dados.totalOrdens, quebras: dados.totalQuebras, pecas: dados.totalPecas }[id] : null);
  // setas trocam de aba (padrão de abas do WAI-ARIA)
  const tecla = (e: React.KeyboardEvent, i: number) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const j = (i + (e.key === "ArrowRight" ? 1 : ABAS.length - 1)) % ABAS.length;
    setAba(ABAS[j].id);
    botoes.current[j]?.focus();
  };
  const linhas = dados ? { ordens: dados.ordens.length, quebras: dados.quebras.length, pecas: dados.pecas.length }[aba] : 0;
  return (
    <section className={clsx(CAIXA, "flex flex-col", flutuante ? "h-full" : "max-h-[420px]")} aria-label="Ordens, quebras e peças da área">
      <div role="tablist" className="flex shrink-0 gap-1 border-b border-borda px-2 pt-2">
        {ABAS.map((x, i) => (
          <button key={x.id} ref={(el) => { botoes.current[i] = el; }} type="button" role="tab" id={`aba-${x.id}`} aria-selected={aba === x.id}
            aria-controls={`painel-${x.id}`} tabIndex={aba === x.id ? 0 : -1} onClick={() => setAba(x.id)} onKeyDown={(e) => tecla(e, i)}
            className={clsx("-mb-px inline-flex min-h-10 items-center gap-1.5 rounded-t-lg border-b-2 px-3 text-[13px] font-medium transition",
              aba === x.id ? "text-texto" : "border-transparent text-texto-3 hover:text-texto")}
            style={aba === x.id ? { borderColor: "var(--tinta)" } : undefined}>
            {x.rotulo}
            {total(x.id) != null && <span className="num rounded-full bg-superficie-2 px-1.5 text-[11px] text-texto-2">{inteiro(total(x.id))}</span>}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`painel-${aba}`} aria-labelledby={`aba-${aba}`} tabIndex={0} className="min-h-0 flex-1 overflow-auto">
        {carregando && !dados && <p className="p-3 text-[13px] text-texto-3">Carregando…</p>}
        {dados && !linhas && <p className="p-3 text-[13px] text-texto-3">
          {aba === "ordens" ? "Nenhuma ordem aberta." : aba === "quebras" ? `Nenhuma quebra nos últimos ${dias} dias.` : "Nenhuma peça vinculada aos equipamentos da área (Gestão de MRO)."}
        </p>}
        {dados && aba === "ordens" && dados.ordens.length > 0 && (
          <table className="w-full text-[12.5px]">
            <thead><tr><th className={TH}>Ordem</th><th className={TH}>Equipamento</th><th className={TH}>Texto</th><th className={clsx(TH, "text-right")}>Dias</th></tr></thead>
            <tbody className="divide-y divide-borda">
              {dados.ordens.map((o) => (
                <tr key={o.ordem}>
                  <td className={clsx(TD, "whitespace-nowrap")}><span className="num">{o.ordem}</span><div className="text-[11px] text-texto-3">{o.tipo}{o.prioridade ? ` · P${o.prioridade}` : ""}</div></td>
                  <td className={TD}>{o.codigo ? <Link prefetch={false} className="hover:text-acao" href={`/equipamentos?eq=${encodeURIComponent(o.codigo)}`}>{o.equipamento || o.codigo}</Link> : o.equipamento || "—"}</td>
                  <td className={TD}>{o.quebra && <Selo cor="vermelho" className="mr-1">Quebra</Selo>}{o.texto}</td>
                  <td className={clsx(TD, "num text-right")}>{o.dias != null ? inteiro(o.dias) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {dados && aba === "quebras" && dados.quebras.length > 0 && (
          <table className="w-full text-[12.5px]">
            <thead><tr><th className={TH}>Data</th><th className={TH}>Equipamento</th><th className={TH}>Descrição</th><th className={clsx(TH, "text-right")}>Reparo</th></tr></thead>
            <tbody className="divide-y divide-borda">
              {dados.quebras.map((q, i) => (
                <tr key={`${q.codigo}-${q.data}-${i}`}>
                  <td className={clsx(TD, "num whitespace-nowrap")}>{q.data != null ? dataBr(q.data) : "—"}</td>
                  <td className={TD}>{q.codigo ? <Link prefetch={false} className="hover:text-acao" href={`/equipamentos?eq=${encodeURIComponent(q.codigo)}`}>{q.equipamento}</Link> : q.equipamento}</td>
                  <td className={TD}>{q.descricao || "—"}<div className="num text-[11px] text-texto-3">{[q.nota && `nota ${q.nota}`, q.ordem && `ordem ${q.ordem}`].filter(Boolean).join(" · ")}</div></td>
                  <td className={clsx(TD, "num text-right whitespace-nowrap")}>{q.horasReparo != null ? `${numero(q.horasReparo)} h` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {dados && aba === "pecas" && dados.pecas.length > 0 && (
          <table className="w-full text-[12.5px]">
            <thead><tr><th className={TH}>Material</th><th className={clsx(TH, "text-right")}>Saldo I26</th><th className={TH}>UBM</th>
              {verValores && <th className={clsx(TH, "text-right")}>Preço</th>}</tr></thead>
            <tbody className="divide-y divide-borda">
              {dados.pecas.map((p) => (
                <tr key={p.material}>
                  <td className={TD}>
                    <span className="num font-medium text-texto">{p.material}</span>
                    <div className="text-[11.5px] text-texto-2">{p.descricao || "Fora do almoxarifado"}</div>
                    <div className="truncate text-[11px] text-texto-3" title={p.equipamentos.join(", ")}>{p.equipamentos.join(", ")}</div>
                  </td>
                  <td className={clsx(TD, "num text-right whitespace-nowrap")}>
                    {p.estoque == null ? "—" : p.estoque <= 0 ? <Selo cor="vermelho">0 {p.um}</Selo> : `${numero(p.estoque)} ${p.um}`}
                  </td>
                  <td className={TD}>{p.armarios.length ? p.armarios.join(", ") : <span className="text-texto-3">—</span>}</td>
                  {verValores && <td className={clsx(TD, "num text-right whitespace-nowrap")}>{brl(p.preco)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {dados && linhas > 0 && total(aba)! > linhas && <p className="px-3 py-2 text-[11.5px] text-texto-3">Mostrando {inteiro(linhas)} de {inteiro(total(aba))}.</p>}
      </div>
    </section>
  );
}
