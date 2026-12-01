"use client";

import clsx from "clsx";
import { ArrowUpRight, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Selo } from "@/components/ui";
import { brl, inteiro, numero } from "@/lib/formato";
import type { AreaResumo, DetalheArea, Rodape } from "@/lib/planta3d/regras";
import { MAX_EQUIP_DETALHE, ROTULO_SITUACAO } from "@/lib/planta3d/regras";
import { CSS_SITUACAO } from "@/lib/planta3d/paleta";

export type DetalheCompleto = DetalheArea & { rodape: Rodape };
export type EstadoDetalhe = { area: string | null; dados: DetalheCompleto | null; erro: string | null; carregando: boolean };

/**
 * Detalhes já pedidos nesta visita (1 min): o mouse parado sobre uma área já adianta o pedido (`adiantarDetalhe`), e o
 * clique logo depois só usa a resposta. Erro sai da memória (o próximo clique tenta de novo).
 */
const MEMORIA_MS = 60_000, MAX_MEMORIA = 40;
const memoria = new Map<string, { t: number; p: Promise<DetalheCompleto> }>();
function carregarDetalhe(area: string, dias: number): Promise<DetalheCompleto> {
  const url = `/api/planta_3d?area=${encodeURIComponent(area)}&p=${dias}`;
  const c = memoria.get(url);
  if (c && Date.now() - c.t < MEMORIA_MS) return c.p;
  const p = fetch(url).then(async (r) => {
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.erro || "Não foi possível abrir a área.");
    return j as DetalheCompleto;
  });
  p.catch(() => { if (memoria.get(url)?.p === p) memoria.delete(url); });
  memoria.delete(url);
  memoria.set(url, { t: Date.now(), p });
  while (memoria.size > MAX_MEMORIA) memoria.delete(memoria.keys().next().value!);
  return p;
}
/** Esquece os detalhes guardados (depois de salvar/restaurar a planta ou de dados novos). */
export function limparDetalhes() {
  memoria.clear();
}
/** Pede o detalhe antes do clique (mouse parado sobre a área ou foco no botão). */
export function adiantarDetalhe(area: string, dias: number) {
  carregarDetalhe(area, dias).catch(() => {});
}

/** Detalhe da área pela rota /api/planta_3d (o resumo já está na tela; o detalhe chega ao clicar, ou antes, se foi adiantado). */
export function useDetalhe(area: string | null, dias: number): EstadoDetalhe {
  const [estado, setEstado] = useState<EstadoDetalhe>({ area: null, dados: null, erro: null, carregando: false });
  useEffect(() => {
    if (!area) return;
    let vivo = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEstado({ area, dados: null, erro: null, carregando: true });
    carregarDetalhe(area, dias)
      .then((j) => { if (vivo) setEstado({ area, dados: j, erro: null, carregando: false }); })
      .catch((e: Error) => { if (vivo) setEstado({ area, dados: null, erro: e.message, carregando: false }); });
    return () => { vivo = false; };
  }, [area, dias]);
  return estado.area === area ? estado : { area, dados: null, erro: null, carregando: !!area };
}

const MAX_EQUIP = 8;

/** Painel da área (à direita sobre a planta 3D, ou ao lado/abaixo da planta 2D). Esc ou X fecham. */
export function Painel({ area, nome, estado, verValores, dias, flutuante, aoFechar }: { area: AreaResumo | null; nome: string;
  estado: EstadoDetalhe; verValores: boolean; dias: number; flutuante: boolean; aoFechar: () => void }) {
  const fechar = useRef<HTMLButtonElement>(null);
  const caixa = useRef<HTMLElement>(null);
  const [todos, setTodos] = useState(false);
  useEffect(() => {
    fechar.current?.focus({ preventScroll: true });
    if (!flutuante) caixa.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [nome, flutuante]);
  const d = estado.dados;
  const situacao = d?.situacao ?? area?.situacao ?? "verde";
  const n = d?.numeros;
  const eqs = d ? (todos ? d.equipamentos : d.equipamentos.slice(0, MAX_EQUIP)) : [];
  return (
    <aside ref={caixa} aria-label={`Área ${nome}`} aria-busy={estado.carregando || undefined}
      className={clsx("gaveta-entra-direita flex flex-col overflow-hidden rounded-cartao border border-borda bg-superficie shadow-[var(--sombra-2)]",
        flutuante ? "h-full" : "max-h-[80vh] lg:sticky lg:top-4")}>
      <header className="flex items-start gap-2 border-b border-borda px-4 py-3" style={{ background: `linear-gradient(180deg, ${CSS_SITUACAO[situacao].fundo}, var(--superficie))` }}>
        <div className="min-w-0 flex-1">
          <div className="text-[11.5px] font-semibold uppercase tracking-[.06em] text-texto-3">Local de instalação · {d?.galpao ?? area?.galpao ?? ""}</div>
          <h2 className="mt-0.5 break-words font-display text-[18px] font-semibold leading-tight text-texto">{nome}</h2>
          <div className="mt-1.5"><Selo cor={CSS_SITUACAO[situacao].selo}>{ROTULO_SITUACAO[situacao]}</Selo></div>
        </div>
        <button ref={fechar} type="button" onClick={aoFechar} aria-label="Fechar o painel (Esc)"
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-texto-2 transition hover:bg-superficie-2 lg:size-9">
          <X className="size-4" />
        </button>
      </header>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3">
        {estado.erro && <p role="alert" className="text-[13px]" style={{ color: "var(--selo-critico-texto)" }}>{estado.erro}</p>}
        <dl className={clsx("grid grid-cols-2 gap-2", estado.carregando && "opacity-60")}>
          <Numero rotulo="Equipamentos" valor={inteiro(n?.equipamentos ?? area?.equipamentos)} detalhe={`${inteiro(n?.classeA ?? area?.classeA)} classe A`} />
          <Numero rotulo="Ordens abertas" valor={inteiro(n?.ordensAbertas ?? area?.ordensAbertas)} detalhe="backlog" />
          <Numero rotulo="Preventivas do mês" valor={n ? inteiro(n.preventivas) : "…"}
            detalhe={n ? `Tx. Execução ${n.taxaExecucao != null ? `${numero(n.taxaExecucao * 100)}%` : "—"}` : ""} />
          <Numero rotulo={`Quebras (${dias} d)`} valor={inteiro(n?.quebras ?? area?.quebras)} detalhe={`${inteiro(area?.quebras7d)} nos últimos 7 d`} />
          <Numero rotulo="MTBF" valor={`${(n?.mtbf ?? area?.mtbf) != null ? numero((n?.mtbf ?? area?.mtbf)!) : "—"} d`} />
          <Numero rotulo="MTTR" valor={`${(n?.mttr ?? area?.mttr) != null ? numero((n?.mttr ?? area?.mttr)!) : "—"} h`} />
          {verValores && <Numero rotulo={`Custo de manutenção (${dias} d)`} valor={brl(n?.custo ?? area?.custo)} largo />}
        </dl>

        <section aria-labelledby="painel-equip">
          <h3 id="painel-equip" className="mb-1.5 text-[12px] font-semibold uppercase tracking-[.05em] text-texto-3">Equipamentos ativos</h3>
          {estado.carregando && <p className="text-[13px] text-texto-3">Carregando…</p>}
          {d && !d.equipamentos.length && <p className="text-[13px] text-texto-3">Nenhum equipamento ativo cadastrado na área.</p>}
          <ul className="divide-y divide-borda">
            {eqs.map((e) => (
              <li key={e.codigo}>
                <Link prefetch={false} href={`/equipamentos?eq=${encodeURIComponent(e.codigo)}`}
                  className="flex min-h-11 items-center gap-2 py-1.5 text-[13px] hover:text-acao">
                  <Selo cor={e.abc === "A" ? "vermelho" : e.abc === "B" ? "amarelo" : e.abc === "C" ? "verde" : "cinza"} className="min-w-8 justify-center">{e.abc || "—"}</Selo>
                  <span className="min-w-0 flex-1 truncate">{e.nome}</span>
                  <span className="num shrink-0 text-[11.5px] text-texto-3">{e.tag || e.codigo}</span>
                  <ArrowUpRight className="size-3.5 shrink-0 text-texto-3" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
          {d && d.equipamentos.length > MAX_EQUIP && (
            <button type="button" className="mt-1 min-h-9 text-[12.5px] font-medium text-acao" onClick={() => setTodos((v) => !v)}>
              {todos ? "Mostrar menos" : `Ver ${d.numeros.equipamentos > d.equipamentos.length ? "os primeiros " : "os "}${inteiro(d.equipamentos.length)} equipamentos`}
            </button>
          )}
          {todos && d && d.numeros.equipamentos > d.equipamentos.length && (
            <p className="mt-1 text-[12px] text-texto-3">
              Mostrando {inteiro(MAX_EQUIP_DETALHE)} de {inteiro(d.numeros.equipamentos)} (classe A primeiro); a lista completa está na aba{" "}
              <Link prefetch={false} href="/equipamentos" className="text-acao underline-offset-2 hover:underline">Equipamentos</Link>.
            </p>
          )}
        </section>

        {d && d.badActors.length > 0 && (
          <section aria-labelledby="painel-bad">
            <h3 id="painel-bad" className="mb-1.5 text-[12px] font-semibold uppercase tracking-[.05em] text-texto-3">Bad actors · {dias} dias</h3>
            <ol className="space-y-1">
              {d.badActors.map((b, i) => (
                <li key={b.codigo} className="flex items-center gap-2 text-[13px]">
                  <span className="num w-4 shrink-0 text-texto-3">{i + 1}</span>
                  <Link prefetch={false} href={`/equipamentos?eq=${encodeURIComponent(b.codigo)}`} className="min-w-0 flex-1 truncate hover:text-acao">{b.nome}</Link>
                  <span className="num shrink-0 text-[12px] text-texto-2">{inteiro(b.quebras)} queb.{b.custo != null ? ` · ${brl(b.custo)}` : ""}</span>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </aside>
  );
}

function Numero({ rotulo, valor, detalhe, largo }: { rotulo: string; valor: string; detalhe?: string; largo?: boolean }) {
  return (
    <div className={clsx("rounded-xl bg-superficie-2 px-3 py-2", largo && "col-span-2")}>
      <dt className="text-[11.5px] font-medium text-texto-3">{rotulo}</dt>
      <dd className="num font-display text-[18px] font-semibold leading-tight text-texto">{valor}</dd>
      {detalhe ? <dd className="text-[11.5px] text-texto-3">{detalhe}</dd> : null}
    </div>
  );
}
