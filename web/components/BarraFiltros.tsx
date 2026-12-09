"use client";

import clsx from "clsx";
import { CalendarRange, Check, ChevronDown, FilterX, Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";

export interface Opcao { valor: string; rotulo?: string; n: number }
export interface OpcoesFiltro { areas: Opcao[]; setores: Opcao[]; centros: Opcao[]; tipos: Opcao[] }

const ATALHOS = ["Mês atual", "Mês passado", "Últimos 3 meses", "Próximos 30 dias", "Ano atual", "Últimos 12 meses", "Tudo"];
const n0 = new Intl.NumberFormat("pt-BR");

/** Um menu de múltipla escolha com busca; cada opção mostra quantas ordens tem no recorte (filtro em cascata). */
function Multi({ nome, chave, opcoes, selecionados, aoMudar }: {
  nome: string; chave: string; opcoes: Opcao[]; selecionados: string[]; aoMudar: (k: string, v: string[]) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setAberto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", esc); };
  }, [aberto]);
  const vis = opcoes.filter((o) => !busca || (o.rotulo || o.valor).toLowerCase().includes(busca.toLowerCase()));
  const alternar = (v: string) => aoMudar(chave, selecionados.includes(v) ? selecionados.filter((x) => x !== v) : [...selecionados, v]);
  const resumo = selecionados.length === 0 ? "Todos" : selecionados.length === 1 ? (opcoes.find((o) => o.valor === selecionados[0])?.rotulo || selecionados[0]) : `${selecionados.length} escolhidos`;
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setAberto(!aberto)} aria-expanded={aberto}
        className={clsx("inline-flex h-11 max-w-[220px] items-center gap-1.5 rounded-lg border px-3 text-[13px] transition lg:h-9",
          selecionados.length ? "border-marca-500/40 bg-marca-500/8 text-texto" : "border-borda bg-superficie text-texto-2 hover:border-borda-forte")}>
        <span className="text-texto-3">{nome}:</span><span className="truncate font-medium">{resumo}</span>
        <ChevronDown className="size-3.5 shrink-0 text-texto-3" />
      </button>
      {aberto && (
        <div className="menu-entra absolute left-0 z-30 mt-1.5 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-borda bg-superficie p-2 shadow-flutuante">
          {opcoes.length > 8 && (
            <label className="mb-1.5 flex items-center gap-2 rounded-lg border border-borda px-2.5">
              <Search className="size-3.5 text-texto-3" />
              <input name="procurar-opcao" autoComplete="off" aria-label={`Procurar em ${nome.toLowerCase()}`} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Procurar…"
                className="h-8 w-full bg-transparent text-[13px]" />
            </label>
          )}
          <div className="max-h-72 overflow-y-auto">
            {vis.length === 0 && <div className="px-2 py-3 text-[12.5px] text-texto-3">Nada no recorte.</div>}
            {vis.map((o) => {
              const marcado = selecionados.includes(o.valor);
              return (
                <button key={o.valor} onClick={() => alternar(o.valor)} aria-pressed={marcado}
                  className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-superficie-2 lg:min-h-9">
                  <span className={clsx("grid size-4 shrink-0 place-items-center rounded border", marcado ? "border-marca-500 bg-marca-500 text-white" : "border-borda-forte")}>
                    {marcado && <Check className="size-3" strokeWidth={3} />}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{o.rotulo || o.valor}</span>
                  <span className="num text-[11.5px] text-texto-3">{n0.format(o.n)}</span>
                </button>
              );
            })}
          </div>
          {selecionados.length > 0 && (
            <button onClick={() => aoMudar(chave, [])} className="mt-1 w-full rounded-lg px-2 py-1.5 text-left text-[12.5px] text-texto-3 hover:bg-superficie-2">
              Limpar {nome.toLowerCase()}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Barra única de filtros, acima de tudo o que ela recorta (todas as abas usam a mesma). Mudou um filtro: o endereço
 * muda, o cookie guarda a escolha para as outras abas e a página recalcula mantendo o desenho anterior esmaecido.
 */
export function BarraFiltros({ ini, fim, opcoes, recorte, dadosAte, periodo = true, dimensoes = true }: {
  ini: string; fim: string; opcoes: OpcoesFiltro; recorte: string; periodo?: boolean; dimensoes?: boolean;
  /** "Dados até dd/mm/aaaa" quando as bases param antes de hoje (os indicadores contam até essa data) */
  dadosAte?: string;
}) {
  const router = useRouter();
  const rota = usePathname();
  const params = useSearchParams();
  const [pendente, iniciar] = useTransition();
  const [menuPeriodo, setMenuPeriodo] = useState(false);
  const periodoRef = useRef<HTMLDivElement>(null);
  const menuAtalhosId = useId();
  // o menu de atalhos fecha ao clicar fora e com Escape (além de sair com o mouse)
  useEffect(() => {
    if (!menuPeriodo) return;
    const fora = (e: MouseEvent) => { if (!periodoRef.current?.contains(e.target as Node)) setMenuPeriodo(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setMenuPeriodo(false); };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", esc); };
  }, [menuPeriodo]);
  const sel = useMemo(() => ({
    area: (params.get("area") || "").split(",").filter(Boolean), setor: (params.get("setor") || "").split(",").filter(Boolean),
    centro: (params.get("centro") || "").split(",").filter(Boolean), tipo: (params.get("tipo") || "").split(",").filter(Boolean),
  }), [params]);
  useEffect(() => {
    document.documentElement.toggleAttribute("data-carregando", pendente);
  }, [pendente]);

  function aplicar(mudar: Record<string, string | string[] | null>) {
    const p = new URLSearchParams(params.toString());
    if (!("atalho" in mudar)) {
      if (mudar.ini || mudar.fim) p.delete("atalho");
      if (!p.get("atalho")) { p.set("ini", p.get("ini") || ini); p.set("fim", p.get("fim") || fim); }
    }
    for (const [k, v] of Object.entries(mudar)) {
      const s = Array.isArray(v) ? v.join(",") : v;
      if (s) p.set(k, s); else p.delete(k);
    }
    const guardar = Object.fromEntries(["atalho", "ini", "fim", "area", "setor", "centro", "tipo"].map((k) => [k, p.get(k) || ""]).filter(([, v]) => v));
    document.cookie = `cm_filtros=${encodeURIComponent(JSON.stringify(guardar))}; path=/; max-age=${60 * 60 * 24 * 90}; samesite=lax`;
    iniciar(() => router.push(`${rota}?${p.toString()}`, { scroll: false }));
  }
  const algum = sel.area.length + sel.setor.length + sel.centro.length + sel.tipo.length > 0;

  return (
    <div aria-busy={pendente || undefined} className="nao-imprimir relative z-20 -mx-4 border-b border-borda bg-fundo/90 px-4 py-3 backdrop-blur sm:-mx-8 sm:px-8 lg:sticky lg:top-0">
      <div className="flex flex-wrap items-center gap-2">
        {periodo && (
          <div ref={periodoRef} className="relative flex max-w-full items-center gap-1.5">
            <div className="inline-flex h-11 min-w-0 items-center gap-1.5 rounded-lg border border-borda bg-superficie px-2 text-[13px] lg:h-9">
              <CalendarRange className="size-4 shrink-0 text-texto-3" aria-hidden="true" />
              <span aria-hidden="true" className="text-texto-3">De</span>
              <input type="date" name="data-inicial" autoComplete="off" value={ini} max={fim} onChange={(e) => e.target.value && aplicar({ ini: e.target.value })}
                aria-label="Data inicial" className="w-[6.4rem] min-w-0 bg-transparent [color-scheme:inherit] sm:w-auto" />
              <span aria-hidden="true" className="text-texto-3">até</span>
              <input type="date" name="data-final" autoComplete="off" value={fim} min={ini} onChange={(e) => e.target.value && aplicar({ fim: e.target.value })}
                aria-label="Data final" className="w-[6.4rem] min-w-0 bg-transparent sm:w-auto" />
            </div>
            <button onClick={() => setMenuPeriodo(!menuPeriodo)} aria-expanded={menuPeriodo} aria-controls={menuAtalhosId} title="Atalhos de período: mês atual, últimos meses, ano…" className="inline-flex h-11 items-center gap-1 rounded-lg border border-borda bg-superficie px-2.5 text-[13px] text-texto-2 transition hover:border-borda-forte lg:h-9">
              Período <ChevronDown className="size-3.5" />
            </button>
            {menuPeriodo && (
              <div id={menuAtalhosId} className="menu-entra absolute left-0 top-full z-30 mt-1 w-52 rounded-xl border border-borda bg-superficie p-1.5 shadow-flutuante" onMouseLeave={() => setMenuPeriodo(false)} onKeyDown={(e) => { if (e.key === "Escape") setMenuPeriodo(false); }}>
                {ATALHOS.map((a) => (
                  <button key={a} onClick={() => { setMenuPeriodo(false); aplicar({ atalho: a, ini: null, fim: null }); }}
                    className="block min-h-11 w-full rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-superficie-2 lg:min-h-9">{a}</button>
                ))}
              </div>
            )}
          </div>
        )}
        {dimensoes && (
          <>
            <Multi nome="Área" chave="area" opcoes={opcoes.areas} selecionados={sel.area} aoMudar={(k, v) => aplicar({ [k]: v })} />
            <Multi nome="Setor" chave="setor" opcoes={opcoes.setores} selecionados={sel.setor} aoMudar={(k, v) => aplicar({ [k]: v })} />
            <Multi nome="Centro" chave="centro" opcoes={opcoes.centros} selecionados={sel.centro} aoMudar={(k, v) => aplicar({ [k]: v })} />
            <Multi nome="Tipo" chave="tipo" opcoes={opcoes.tipos} selecionados={sel.tipo} aoMudar={(k, v) => aplicar({ [k]: v })} />
          </>
        )}
        {algum && (
          <button onClick={() => aplicar({ area: null, setor: null, centro: null, tipo: null })}
            className="inline-flex h-11 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-texto-3 transition hover:bg-superficie-2 hover:text-texto lg:h-9">
            <FilterX className="size-4" /> Limpar
          </button>
        )}
        <span className="ml-auto text-[12.5px] text-texto-3">
          {/* retorno na hora (Doherty): o filtro já foi aceito e a página está recalculando */}
          <span aria-live="polite">{pendente ? <span className="font-medium text-texto-2">Atualizando… · </span> : null}</span>
          {dadosAte && <span className="font-medium text-texto-2" title="Último dia coberto pelas bases de ordens e apontamentos: atrasos e o período contam até essa data.">{dadosAte} · </span>}
          {recorte}
        </span>
      </div>
    </div>
  );
}
