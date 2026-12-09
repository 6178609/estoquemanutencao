"use client";

import clsx from "clsx";
import { ChevronsLeft, LoaderCircle, LogOut, Menu, Search, X } from "lucide-react";
import Link, { useLinkStatus } from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { BotaoInstalar } from "./AppInstalavel";
import { BotaoEnviar } from "./BotaoEnviar";
import { Carregando } from "./Carregando";

import { Icone } from "./Icone";
import { Marca } from "./Marca";
import { FaixaMarca } from "./ui";

export interface ItemMenu {
  id: string;
  titulo: string;
  icone: string;
  href: string;
}

interface Pessoa {
  nome: string;
  funcao: string;
  perfil: string;
  demo: boolean;
}

function iniciais(nome: string) {
  return nome.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");
}

/** Girando ao lado da aba clicada enquanto ela abre (resposta imediata ao clique). */
function Abrindo({ aoTerminar }: { aoTerminar?: () => void }) {
  const { pending } = useLinkStatus();
  // a navegação deste link terminou (mesmo se caiu na mesma rota, ex.: a página inicial que redireciona para o Painel Geral): avisa
  const antes = useRef(false);
  useEffect(() => {
    if (antes.current && !pending) aoTerminar?.();
    antes.current = pending;
  }, [pending, aoTerminar]);
  return <LoaderCircle aria-hidden className={clsx("size-3.5 shrink-0 animate-spin text-menu-apoio transition-opacity", pending ? "opacity-100" : "opacity-0")} />;
}

function Navegacao({ grupos, aoNavegar, aoTerminar, recolhido }: { grupos: { titulo: string; itens: ItemMenu[] }[];
  aoNavegar?: (href: string) => void; aoTerminar?: () => void; recolhido?: boolean }) {
  const rota = usePathname();
  // sem pré-carregar as ~20 abas ao abrir a página (cada uma é uma chamada ao servidor): só ao passar o mouse, focar
  // ou encostar o dedo (no celular não há "passar o mouse": o toque começa a buscar a aba antes de o dedo sair da tela)
  const router = useRouter();
  const preparar = (href: string) => () => router.prefetch(href);
  // Ctrl/Cmd/Shift/Alt + clique abre em outra aba ou janela: a tela atual não muda, então nada de esqueleto
  const clicar = (href: string) => (e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0 || e.defaultPrevented) return;
    aoNavegar?.(href);
  };
  // a própria rota ou uma subpágina dela ("/mro" não acende em "/mro_outro")
  const ativo = (href: string) => (rota === href || rota.startsWith(`${href}/`));
  return (
    <nav className="space-y-5">
      {grupos.map((g) => (
        <div key={g.titulo}>
          {!recolhido && <div className="mb-1 px-3 text-[11px] font-medium uppercase tracking-[0.08em] text-menu-apoio">{g.titulo}</div>}
          <ul className="space-y-0.5">
            {g.itens.map((it) => (
              <li key={it.id}>
                <Link prefetch={false} href={it.href} onClick={clicar(it.href)} title={it.titulo} aria-label={recolhido ? it.titulo : undefined}
                  aria-current={rota === it.href ? "page" : ativo(it.href) ? "location" : undefined}
                  onMouseEnter={preparar(it.href)} onFocus={preparar(it.href)} onTouchStart={preparar(it.href)}
                  className={clsx("flex min-h-11 items-center gap-3 rounded-lg px-3 py-[7px] text-[13.5px] transition",
                    ativo(it.href) ? "bg-menu-2 font-semibold text-white shadow-[inset_3px_0_0_var(--menu-marcador)]" : "text-menu-texto hover:bg-white/8")}>
                  <Icone nome={it.icone} className="size-4 shrink-0" strokeWidth={1.75} />
                  {!recolhido && <span className="flex-1 truncate">{it.titulo}</span>}
                  <Abrindo aoTerminar={aoTerminar} />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/** "Grupo › Aba" da rota ativa, pela mesma regra do menu (exata ou subpágina; "/" só exata). Sem aba no menu: null. */
function caminhoDe(grupos: { titulo: string; itens: ItemMenu[] }[], rota: string): { grupo: string; aba: string } | null {
  let melhor: { grupo: string; aba: string; tam: number } | null = null;
  for (const g of grupos) {
    for (const it of g.itens) {
      const casa = it.href !== "/" && (rota === it.href || rota.startsWith(`${it.href}/`));
      if (casa && (!melhor || it.href.length > melhor.tam)) melhor = { grupo: g.titulo, aba: it.titulo, tam: it.href.length };
    }
  }
  return melhor ? { grupo: melhor.grupo, aba: melhor.aba } : null;
}

export function Shell({ grupos, pessoa, sair, children }: {
  grupos: { titulo: string; itens: ItemMenu[] }[];
  pessoa: Pessoa;
  sair: () => Promise<void>;
  children: React.ReactNode;
}) {
  const [aberto, setAberto] = useState(false);
  const [recolhido, setRecolhido] = useState(false);
  // aba tocada no menu, enquanto o servidor monta a página: barra no topo e esqueleto NA HORA (sem isso, o menu fecha e a
  // tela antiga fica parada até a resposta chegar, o que no celular parece travado)
  const [destino, setDestino] = useState<string | null>(null);
  const rota = usePathname();
  useEffect(() => { setAberto(false); setDestino(null); }, [rota]);
  // se a navegação não acontecer (erro de rede), não fica preso no esqueleto
  useEffect(() => {
    if (!destino) return;
    const t = setTimeout(() => setDestino(null), 20_000);
    return () => clearTimeout(t);
  }, [destino]);
  // fechou porque tocou numa aba: o foco não volta ao botão do menu (a página nova assume)
  const saiuPorLink = useRef(false);
  const navegar = (href: string) => {
    saiuPorLink.current = true;
    setAberto(false);
    if (href !== rota) setDestino(href);
  };
  const carregando = destino !== null && destino !== rota;
  // o cabeçalho do celular é sticky: a rolagem até um item focado não pode escondê-lo atrás dele
  const cabecalho = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = cabecalho.current;
    if (!el) return;
    const ajusta = () => { document.documentElement.style.scrollPaddingTop = `${el.offsetHeight + 8}px`; };
    ajusta();
    const ro = new ResizeObserver(ajusta);
    ro.observe(el);
    return () => { ro.disconnect(); document.documentElement.style.scrollPaddingTop = ""; };
  }, []);
  // a gaveta do celular leva o foco para o botão de fechar ao abrir (Escape fecha; o foco não fica no menu de trás)
  const botaoFechar = useRef<HTMLButtonElement>(null);
  const botaoAbrir = useRef<HTMLButtonElement>(null);
  const estavaAberto = useRef(false);
  useEffect(() => {
    if (aberto) botaoFechar.current?.focus();
    // fechou (Esc, fundo ou X): o foco volta ao botão que abriu, se ficou perdido dentro da gaveta escondida ou no corpo
    else if (estavaAberto.current && !saiuPorLink.current) {
      const ativo = document.activeElement;
      if (!ativo || ativo === document.body || document.getElementById("gaveta-menu")?.contains(ativo)) botaoAbrir.current?.focus();
    }
    estavaAberto.current = aberto;
    saiuPorLink.current = false;
  }, [aberto]);
  const terminou = useCallback(() => setDestino(null), []);
  const caminho = caminhoDe(grupos, rota);
  // a busca só aparece para quem pode abrir /busca (o layout já filtra os grupos por função)
  const temBusca = grupos.some((g) => g.itens.some((i) => i.id === "busca"));

  // rodapé com a pessoa e o sair: na barra lateral (recolhida em 72px, empilhado) e na gaveta do celular (sempre aberta)
  const rodape = (colapsado: boolean) => (
    <div className={clsx("flex gap-3 rounded-xl bg-menu-2 p-2", colapsado ? "flex-col items-center" : "items-center")}>
      <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-[var(--menu-marcador)] font-display text-[13px] font-medium text-[#11240F]">
        {iniciais(pessoa.nome) || "?"}
      </div>
      {!colapsado && (
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate text-[13px] font-medium text-white">{pessoa.nome}</div>
          <div className="truncate text-[11.5px] text-menu-apoio">{pessoa.funcao} · {pessoa.perfil}</div>
        </div>
      )}
      <form action={sair}>
        <BotaoEnviar soIcone enviando="Saindo…" aria-label="Sair" title="Sair" className="grid size-11 place-items-center rounded-lg text-menu-texto transition hover:bg-white/8">
          <LogOut className="size-4" />
        </BotaoEnviar>
      </form>
    </div>
  );

  return (
    <div className="min-h-dvh lg:flex">
      {/* barra lateral (computador): fixa na janela, não no contêiner — algo de fora que aumente a página (extensão do
          navegador, widget) não a faz parar no meio da tela; o espaço dela no fluxo fica com o espaçador */}
      <div aria-hidden className={clsx("nao-imprimir hidden shrink-0 lg:block", recolhido ? "w-[72px]" : "w-[256px]")} />
      <aside className={clsx("nao-imprimir fixed inset-y-0 left-0 z-20 hidden flex-col bg-menu text-menu-texto lg:flex",
        recolhido ? "w-[72px]" : "w-[256px]")}>
        <div className="flex items-center justify-between px-4 pb-4 pt-5">
          <Marca compacta={recolhido} claro />
        </div>
        <div className="flex-1 overflow-y-auto px-3 pb-4">
          <Navegacao grupos={grupos} recolhido={recolhido} aoNavegar={navegar} aoTerminar={terminou} />
        </div>
        <div className="space-y-2 border-t border-white/10 p-3">
          <div className={clsx("flex", recolhido ? "justify-center" : "justify-end")}>
            <button onClick={() => setRecolhido(!recolhido)} aria-label={recolhido ? "Expandir menu" : "Recolher menu"}
              className="grid size-11 place-items-center rounded-xl text-menu-texto transition hover:bg-white/8">
              <ChevronsLeft className={clsx("size-4 transition", recolhido && "rotate-180")} />
            </button>
          </div>
          <BotaoInstalar compacto={recolhido} />
          {rodape(recolhido)}
        </div>
      </aside>

      {/* topo (celular) */}
      <header ref={cabecalho} className="nao-imprimir sticky top-0 z-30 flex items-center justify-between bg-menu px-4 py-3 text-white lg:hidden">
        <Marca compacta claro />
        <div className="flex items-center gap-2">
          {temBusca && (
            <Link href="/busca" prefetch={false} aria-label="Buscar" title="Buscar"
              className="grid size-11 place-items-center rounded-xl text-white transition hover:bg-white/8">
              <Search className="size-5" />
            </Link>
          )}
          <button ref={botaoAbrir} onClick={() => setAberto(true)} aria-label="Abrir menu" aria-expanded={aberto} aria-controls="gaveta-menu" className="grid size-11 place-items-center rounded-xl text-white transition hover:bg-white/8">
            <Menu className="size-5" />
          </button>
        </div>
      </header>
      {/* a gaveta fica montada (só escondida) para o link tocado avisar quando a navegação terminar */}
      <div id="gaveta-menu" className={clsx("fixed inset-0 z-40 lg:hidden", !aberto && "hidden")} aria-hidden={!aberto}
        onKeyDown={(e) => { if (e.key === "Escape") setAberto(false); }}>
        <div className="fundo-entra absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setAberto(false)} />
        {/* entra pela borda de onde vem (esquerda) desacelerando; fechar é imediato (saída mais rápida que a entrada) */}
        <div role="dialog" aria-modal="true" aria-label="Menu" className="gaveta-entra-esquerda absolute inset-y-0 left-0 flex w-[86%] max-w-[320px] flex-col bg-menu text-menu-texto shadow-flutuante">
          <div className="flex items-center justify-between p-4">
            <Marca claro />
            <button ref={botaoFechar} onClick={() => setAberto(false)} aria-label="Fechar menu" className="grid size-11 place-items-center rounded-xl text-white transition hover:bg-white/8">
              <X className="size-5" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto overscroll-contain px-3 pb-4"><Navegacao grupos={grupos} aoNavegar={navegar} aoTerminar={terminou} /></div>
          <div className="space-y-2 border-t border-white/10 p-3"><BotaoInstalar />{rodape(false)}</div>
        </div>
      </div>

      {carregando && (
        <div aria-hidden className="nao-imprimir fixed inset-x-0 top-0 z-50 h-1 overflow-hidden bg-transparent">
          <div className="barra-progresso h-full w-1/3 rounded-full bg-[var(--acao)]" />
        </div>
      )}
      <main id="conteudo" tabIndex={-1} aria-busy={carregando || undefined} className="min-w-0 flex-1 focus:outline-none">
        <FaixaMarca />
        {/* barra do computador: caminho da página à esquerda; busca à direita */}
        <div className="nao-imprimir hidden items-center gap-4 border-b border-borda bg-superficie px-8 py-2.5 lg:flex">
          <nav aria-label="Caminho da página" className="min-w-0 flex-1 truncate text-[13.5px]">
            {caminho?.grupo && (<><span className="text-texto-3">{caminho.grupo}</span><span aria-hidden className="mx-1.5 text-texto-3">›</span></>)}
            {caminho && <span aria-current="page" className="font-medium text-texto">{caminho.aba}</span>}
          </nav>
          {temBusca && (
            <form action="/busca" method="get" role="search" className="w-full max-w-[360px]">
              <label htmlFor="busca-topo" className="sr-only">Buscar</label>
              <div className="relative">
                <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-texto-3" />
                <input id="busca-topo" type="search" name="q" autoComplete="off" placeholder="Buscar ordem, equipamento ou material…"
                  className="h-11 w-full rounded-xl border border-borda bg-superficie-2 pl-10 pr-3 text-[13.5px] text-texto placeholder:text-texto-3 focus:border-[var(--acao)]" />
              </div>
            </form>
          )}
        </div>
        {pessoa.demo && (
          <div className="nao-imprimir border-b border-borda bg-superficie-2 px-4 py-2 text-center text-[13px] text-texto-2">
            <span className="mr-2 inline-block size-1.5 -translate-y-0.5 rounded-full bg-alp-amarelo" />
            Modo demonstração — dados fictícios. Ligue o repositório de dados nas variáveis da Vercel para ver os dados reais.
          </div>
        )}
        {/* a página antiga fica montada (escondida) até a nova chegar: se a navegação falhar, nada se perde */}
        {carregando && <Carregando />}
        <div className={carregando ? "hidden" : undefined}>{children}</div>
      </main>
    </div>
  );
}
