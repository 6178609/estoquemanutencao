"use client";

import clsx from "clsx";
import { AlertTriangle, Boxes, ClipboardList, Compass, Gauge, LayoutGrid, Map as Mapa, Minus, Pencil, Plus, RotateCw, Satellite, Search, X, Zap } from "lucide-react";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";

import { inteiro, numero } from "@/lib/formato";
import { ATRIBUICAO_SATELITE, type GeoRef } from "@/lib/planta3d/geo";
import { type Posicao, type Predio, PREFIXO_GRUPO, SEM_PREDIO } from "@/lib/planta3d/layout";
import { CSS_SITUACAO } from "@/lib/planta3d/paleta";
import { type Achado, agregarAreas, type AreaResumo, LIMITES, PERIODOS, ROTULO_SITUACAO, type Situacao, type Totais } from "@/lib/planta3d/regras";

import type { EstadoSatelite } from "./ChaoSatelite";
import type { Comando } from "./Cena3d";
import { Editor } from "./Editor";
import { useFundo, useMovimentoReduzido, useTelaLarga, useWebGL } from "./ganchos";
import { adiantarDetalhe, Painel, useDetalhe } from "./Painel";
import { Planta2d } from "./Planta2d";
import { Rodape } from "./Rodape";

const Cena3d = dynamic(() => import("./Cena3d").then((m) => m.Cena3d), {
  ssr: false,
  // esqueleto no formato da planta (os cartões e os controles já estão por cima): o three.js chega depois
  loading: () => <Esqueleto />,
});

export interface PlantaProps {
  areas: AreaResumo[]; /** prédios com área (chaves), o "sem prédio" por último */ grupos: string[]; totais: Record<string, Totais>; predios: Predio[]; ilhas: Posicao[];
  dias: number; periodo: string; atualizado: string | null; verValores: boolean; situacoes: Record<Situacao, number>;
  /** editor da planta (perfil de edição, fora de Terceiro/Manutentor e fora da demonstração) */
  podeEditar: boolean;
  /** georreferência da cena (GEO_REF ou o alinhamento gravado) */
  geo: GeoRef;
  /** imagem de satélite: há chave na Vercel e não é a demonstração (motivo = por que não) */
  satelite: { disponivel: boolean; motivo: string };
}

const CAMPO = "h-11 rounded-xl border border-borda bg-superficie px-3 text-[14px] text-texto lg:h-10";
const BOTAO_ICONE = "inline-flex size-11 items-center justify-center rounded-xl border border-borda bg-superficie text-texto-2 shadow-[var(--sombra-1)] transition hover:bg-superficie-2 hover:text-texto enabled:active:scale-[.98] lg:size-10";

/** A tela da Planta 3D: barra do topo, cartões, planta (3D ou 2D), painel da área e rodapé. */
export function Planta(props: PlantaProps) {
  const { areas, grupos, totais, dias } = props;
  const [galpao, setGalpao] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [foco, setFoco] = useState<string | null>(null);
  const [comando, setComando] = useState<Comando>({ n: 0, tipo: "geral" });
  const [preferir2d, setPreferir2d] = useState(false);
  const [perdido, setPerdido] = useState(false);
  const [editando, setEditando] = useState(false);
  const [fundo, setFundo] = useFundo("satelite");
  const comSatelite = props.satelite.disponivel && fundo === "satelite";
  const [estadoSat, setEstadoSat] = useState<EstadoSatelite>("carregando");
  const reduzir = useMovimentoReduzido(), larga = useTelaLarga();
  // no celular e com "reduzir movimento" a planta é 2D: nem testa o WebGL (criar um contexto custa)
  const webgl = useWebGL(larga && !reduzir);
  const pode3d = webgl === true && !reduzir && larga && !perdido;
  const modo: "3d" | "2d" | "?" = webgl === null ? "?" : pode3d && !preferir2d ? "3d" : "2d";
  const router = useRouter(), caminho = usePathname();
  const [mudando, iniciar] = useTransition();

  // as áreas e, para cada ponto (ex.: "Outros"), o agregado das suas áreas com a chave "@<prédio>"
  const porNome = useMemo(() => {
    const m = new Map(areas.map((a) => [a.nome, a]));
    for (const p of props.predios.filter((x) => x.ponto)) {
      const doPonto = areas.filter((a) => a.predio === p.galpao);
      if (doPonto.length) m.set(PREFIXO_GRUPO + p.galpao, agregarAreas(p.nome, `${new Set(doPonto.map((a) => a.galpao)).size} localizações`, p.galpao, doPonto));
    }
    return m;
  }, [areas, props.predios]);
  const visiveis = useMemo(() => areas.filter((a) => !galpao || a.predio === galpao), [areas, galpao]);
  const nomePredio = useMemo(() => new Map([...props.predios.map((p) => [p.galpao, p.nome] as const), [SEM_PREDIO, SEM_PREDIO] as const]), [props.predios]);
  const ilhas = useMemo(() => props.ilhas.filter((i) => !galpao || i.galpao === galpao), [props.ilhas, galpao]);
  const grupos2d = useMemo(() => (galpao ? [galpao] : grupos), [galpao, grupos]);
  const pontos = useMemo(() => new Set(props.predios.filter((p) => p.ponto).map((p) => p.galpao)), [props.predios]);
  const semPredio = visiveis.filter((a) => a.predio === SEM_PREDIO);
  const t = totais[galpao] ?? totais[""];
  const detalhe = useDetalhe(sel, dias);
  const quem = useRef<HTMLElement | null>(null);

  function selecionar(area: string | null) {
    if (area && !sel) quem.current = document.activeElement as HTMLElement | null;
    setSel(area);
    if (!area) {
      setFoco(null);
      // o foco volta para quem abriu o painel
      requestAnimationFrame(() => quem.current?.focus?.());
    }
  }
  useEffect(() => {
    if (!sel) return;
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") selecionar(null); };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel]);

  // mouse parado sobre uma área (150 ms): adianta o detalhe, para o clique abrir já com os números
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null);
  const passar = useCallback((area: string | null) => {
    if (espera.current) clearTimeout(espera.current);
    espera.current = area ? setTimeout(() => adiantarDetalhe(area, dias), 150) : null;
  }, [dias]);
  useEffect(() => () => { if (espera.current) clearTimeout(espera.current); }, []);

  const mandar = (tipo: Comando["tipo"]) => setComando((c) => ({ n: c.n + 1, tipo }));
  const trocarPeriodo = (p: string) => iniciar(() => router.push(`${caminho}?p=${p}`, { scroll: false }));

  const cartoes = (
    <div className={clsx("grid grid-cols-2 gap-2", modo === "3d" ? "w-[620px] max-w-[calc(100vw-420px)] grid-cols-4" : "sm:grid-cols-4")}>
      <Cartao icone={Zap} rotulo="Classe A ativos" valor={inteiro(t?.classeA)} detalhe={`${inteiro(t?.equipamentos)} equipamentos`} />
      <Cartao icone={ClipboardList} rotulo="Ordens abertas" valor={inteiro(t?.ordensAbertas)} detalhe="backlog de hoje" />
      <Cartao icone={AlertTriangle} rotulo={`Quebras (${dias} d)`} valor={inteiro(t?.quebras)} detalhe={props.periodo} />
      <Cartao icone={Gauge} rotulo="MTBF · MTTR" valor={`${t?.mtbf != null ? numero(t.mtbf) : "—"} d`} detalhe={`MTTR ${t?.mttr != null ? numero(t.mttr) : "—"} h`} />
    </div>
  );

  const rodape = sel ? (
    <Rodape dados={detalhe.dados?.rodape ?? null} carregando={detalhe.carregando} verValores={props.verValores} dias={dias} flutuante={modo === "3d"} />
  ) : null;

  const painel = sel ? (
    <Painel area={porNome.get(sel) ?? null} nome={porNome.get(sel)?.nome ?? sel} estado={detalhe} verValores={props.verValores} dias={dias}
      flutuante={modo === "3d"} aoFechar={() => selecionar(null)} />
  ) : null;

  return (
    <div className="space-y-3" data-carregando={mudando || undefined}>
      {/* barra do topo: busca, galpão, período e data dos dados */}
      <div className="flex flex-wrap items-center gap-2">
        <Busca aoEscolher={(a) => { setGalpao(""); setFoco(a.codigo); selecionar(a.area); }} />
        <label className="sr-only" htmlFor="planta-galpao">Prédio</label>
        <select id="planta-galpao" className={CAMPO} value={galpao} onChange={(e) => { setGalpao(e.target.value); setSel(null); }}>
          <option value="">Toda a fábrica</option>
          {grupos.map((g) => <option key={g} value={g}>{nomePredio.get(g) ?? g}</option>)}
        </select>
        <label className="sr-only" htmlFor="planta-periodo">Período</label>
        <select id="planta-periodo" className={CAMPO} value={String(dias)} onChange={(e) => trocarPeriodo(e.target.value)}>
          {PERIODOS.map((p) => <option key={p} value={p}>Últimos {p} dias</option>)}
        </select>
        <span className="inline-flex h-9 items-center gap-1.5 rounded-full bg-superficie-2 px-3 text-[12.5px] text-texto-2">
          <span className="size-2 rounded-full" style={{ background: "var(--st-bom)" }} aria-hidden />
          {props.atualizado ? `Dados de ${props.atualizado}` : "Sem data dos dados"}
        </span>
        {mudando && <span role="status" className="text-[12.5px] text-texto-3">Atualizando…</span>}
        {props.podeEditar && !editando && (
          <button type="button" className="ml-auto inline-flex h-10 items-center gap-2 rounded-xl border border-borda bg-superficie px-3 text-[13.5px] text-texto-2 transition hover:bg-superficie-2"
            onClick={() => { setSel(null); setEditando(true); }}>
            <Pencil className="size-4" aria-hidden />Editar planta
          </button>
        )}
        {pode3d && !editando && !preferir2d && (
          <button type="button" className={clsx(!props.podeEditar && "ml-auto", "inline-flex h-10 items-center gap-2 rounded-xl border border-borda bg-superficie px-3 text-[13.5px] text-texto-2 transition hover:bg-superficie-2 disabled:cursor-not-allowed disabled:opacity-60")}
            onClick={() => { if (!comSatelite) setEstadoSat("carregando"); setFundo(comSatelite ? "maquete" : "satelite"); }} aria-pressed={comSatelite} disabled={!props.satelite.disponivel}
            title={props.satelite.disponivel ? (comSatelite ? "Trocar para a maquete (chão desenhado)" : "Trocar para a imagem de satélite") : props.satelite.motivo}>
            {comSatelite ? <Mapa className="size-4" aria-hidden /> : <Satellite className="size-4" aria-hidden />}
            {comSatelite ? "Maquete" : "Satélite"}
            {!props.satelite.disponivel && <span className="sr-only"> — {props.satelite.motivo}</span>}
          </button>
        )}
        {pode3d && !editando && (
          <button type="button" className={clsx(!props.podeEditar && preferir2d && "ml-auto", " inline-flex h-10 items-center gap-2 rounded-xl border border-borda bg-superficie px-3 text-[13.5px] text-texto-2 transition hover:bg-superficie-2")}
            onClick={() => setPreferir2d((v) => !v)} aria-pressed={preferir2d}>
            {preferir2d ? <Boxes className="size-4" aria-hidden /> : <LayoutGrid className="size-4" aria-hidden />}
            {preferir2d ? "Ver em 3D" : "Ver em 2D"}
          </button>
        )}
      </div>

      <Legenda situacoes={props.situacoes} />

      {editando && <Editor predios={props.predios} ilhas={props.ilhas} areas={porNome} aoSair={() => setEditando(false)} geo={props.geo}
        satelite={props.satelite.disponivel} />}

      {!editando && modo === "?" && <div className="h-[min(76vh,820px)] min-h-[520px] animate-pulse rounded-cartao border border-borda bg-superficie-2" aria-busy />}

      {!editando && modo === "3d" && (
        <>
          <div className="relative h-[min(80vh,860px)] min-h-[620px] overflow-hidden rounded-cartao border border-borda bg-superficie-2">
            <Cena3d predios={props.predios} ilhas={ilhas} galpao={galpao} areas={porNome} selecionada={sel} foco={foco}
              painelAberto={!!sel} comando={comando} aoSelecionar={(a) => selecionar(a)} aoPassar={passar} aoPerderContexto={() => setPerdido(true)}
              satelite={comSatelite && estadoSat !== "erro" ? props.geo : null} aoEstadoSatelite={setEstadoSat} />
            <div className="pointer-events-none absolute left-3 top-3 z-30 [&>*]:pointer-events-auto">{cartoes}</div>
            <div className={clsx("absolute top-3 z-30 flex flex-col gap-2", sel ? "right-[372px]" : "right-3")} role="group" aria-label="Controles da planta">
              <button type="button" className={BOTAO_ICONE} aria-label="Aproximar" onClick={() => mandar("mais")}><Plus className="size-4" /></button>
              <button type="button" className={BOTAO_ICONE} aria-label="Afastar" onClick={() => mandar("menos")}><Minus className="size-4" /></button>
              <button type="button" className={BOTAO_ICONE} aria-label="Girar 45 graus" onClick={() => mandar("girar")}><RotateCw className="size-4" /></button>
              <button type="button" className={BOTAO_ICONE} aria-label="Vista geral" onClick={() => mandar("geral")}><Compass className="size-4" /></button>
            </div>
            {painel && <div className="absolute bottom-3 right-3 top-3 z-30 w-[356px]">{painel}</div>}
            {rodape && <div className="absolute bottom-3 left-3 right-[372px] z-30 h-[212px]">{rodape}</div>}
            {comSatelite && estadoSat !== "erro" && (
              // atribuição obrigatória (termos da Esri): sempre visível enquanto a imagem está na tela
              <p className="absolute bottom-0 right-0 z-40 rounded-tl-md bg-superficie px-1.5 py-px text-[10.5px] leading-tight text-texto-2">
                {ATRIBUICAO_SATELITE}
              </p>
            )}
            {comSatelite && estadoSat !== "pronto" && (
              <p role="status" className="pointer-events-none absolute left-3 top-[100px] z-30 rounded-lg bg-superficie px-3 py-1.5 text-[12.5px] text-texto-2 shadow-[var(--sombra-1)]">
                {estadoSat === "erro" ? "Imagem de satélite indisponível agora — mostrando a maquete." : "Carregando a imagem de satélite…"}
              </p>
            )}
            {!sel && (
              <p className="pointer-events-none absolute bottom-3 left-3 z-30 rounded-lg bg-superficie px-3 py-1.5 text-[12.5px] text-texto-3 shadow-[var(--sombra-1)]">
                Clique numa área · arraste para mover · botão direito gira · roda do mouse aproxima
              </p>
            )}
          </div>
          {/* teclado e leitor de tela: as mesmas áreas como botões */}
          <ListaAreas areas={visiveis} aoEscolher={selecionar} semPredio={semPredio}
            pontos={[...porNome].filter(([k]) => k.startsWith(PREFIXO_GRUPO)).map(([k, a]) => ({ chave: k, area: a }))} />
        </>
      )}

      {!editando && modo === "2d" && (
        <>
          {cartoes}
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_360px]">
            <Planta2d areas={visiveis} grupos={grupos2d} nomes={nomePredio} pontos={pontos}
              selecionada={sel} aoSelecionar={selecionar} aoPassar={passar} />
            {painel && <div className="min-w-0">{painel}</div>}
          </div>
          {rodape}
        </>
      )}
    </div>
  );
}

function Esqueleto() {
  return (
    <div role="status" className="absolute inset-0 animate-pulse bg-superficie-2">
      <span className="sr-only">Carregando a planta 3D…</span>
      <div className="absolute left-[18%] top-[28%] h-[44%] w-[16%] rounded-xl bg-superficie-3" aria-hidden />
      <div className="absolute left-[38%] top-[24%] h-[24%] w-[22%] rounded-xl bg-superficie-3" aria-hidden />
      <div className="absolute left-[38%] top-[52%] h-[22%] w-[22%] rounded-xl bg-superficie-3" aria-hidden />
      <div className="absolute left-[64%] top-[30%] h-[42%] w-[9%] rounded-xl bg-superficie-3" aria-hidden />
    </div>
  );
}

function Cartao({ icone: I, rotulo, valor, detalhe }: { icone: typeof Zap; rotulo: string; valor: string; detalhe: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-borda bg-superficie px-3 py-2.5 shadow-[var(--sombra-1)]">
      <div className="flex items-center gap-1.5 text-[12px] font-medium text-texto-3">
        <I className="size-3.5 shrink-0" style={{ color: "var(--tinta)" }} aria-hidden />
        <span className="truncate">{rotulo}</span>
      </div>
      <div className="num mt-0.5 font-display text-[20px] font-semibold leading-tight tracking-[-0.02em] text-texto">{valor}</div>
      <div className="truncate text-[11.5px] text-texto-3">{detalhe}</div>
    </div>
  );
}

function Legenda({ situacoes }: { situacoes: Record<Situacao, number> }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-texto-2">
      {(["vermelho", "amarelo", "verde"] as Situacao[]).map((s) => (
        <span key={s} className="inline-flex items-center gap-1.5">
          <span className="size-3 rounded-[4px] border-2" style={{ background: CSS_SITUACAO[s].fundo, borderColor: CSS_SITUACAO[s].forte }} aria-hidden />
          <b className="font-semibold">{ROTULO_SITUACAO[s]}</b> {inteiro(situacoes[s])}
        </span>
      ))}
      <span className="text-texto-3">
        Crítica: quebra nos últimos {LIMITES.diasAlerta} dias ou ≥ {numero(LIMITES.backlogAlto)} ordens abertas por equipamento · Atenção: quebra no período ou ≥ {numero(LIMITES.backlogMedio)}
      </span>
    </div>
  );
}

function ListaAreas({ areas, aoEscolher, semPredio, pontos }: { areas: AreaResumo[]; aoEscolher: (a: string) => void; semPredio: AreaResumo[];
  pontos: { chave: string; area: AreaResumo }[] }) {
  return (
    <>
      <ul className="sr-only" aria-label="Áreas da planta">
        {pontos.map((p) => (
          <li key={p.chave}><button type="button" onClick={() => aoEscolher(p.chave)}>{p.area.nome} — todas juntas — {ROTULO_SITUACAO[p.area.situacao]}</button></li>
        ))}
        {areas.map((a) => (
          <li key={a.nome}><button type="button" onClick={() => aoEscolher(a.nome)}>{a.nome} — {a.galpao} — {ROTULO_SITUACAO[a.situacao]}</button></li>
        ))}
      </ul>
      {semPredio.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
          <span className="text-texto-3">{SEM_PREDIO} (fora da planta 3D):</span>
          {semPredio.map((a) => (
            <button key={a.nome} type="button" onClick={() => aoEscolher(a.nome)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 transition hover:bg-superficie-2"
              style={{ borderColor: CSS_SITUACAO[a.situacao].forte }}>
              {a.nome} <span className="text-texto-3">· {a.galpao} · {ROTULO_SITUACAO[a.situacao]}</span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/** Busca de ativo (código, nome, TAG): espera 350 ms ou Enter na hora; Esc limpa. Escolher leva à área do ativo. */
function Busca({ aoEscolher }: { aoEscolher: (a: Achado) => void }) {
  const [q, setQ] = useState("");
  const [achados, setAchados] = useState<Achado[] | null>(null);
  const [aberto, setAberto] = useState(false);
  const pedido = useRef(0);
  async function buscar(texto: string) {
    const n = ++pedido.current;
    if (texto.trim().length < 2) { setAchados(null); return; }
    try {
      const r = await fetch(`/api/planta_3d?busca=${encodeURIComponent(texto.trim())}`);
      const j = r.ok ? await r.json() : { achados: [] };
      if (n === pedido.current) { setAchados(j.achados ?? []); setAberto(true); }
    } catch {
      if (n === pedido.current) setAchados([]);
    }
  }
  useEffect(() => {
    const t = setTimeout(() => buscar(q), 350);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <div className="relative min-w-0 flex-1 basis-full sm:basis-[300px] sm:flex-none lg:w-[340px]">
      <form role="search" onSubmit={(e) => { e.preventDefault(); buscar(q); }}>
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-texto-3" aria-hidden />
        <label className="sr-only" htmlFor="planta-busca">Buscar ativo</label>
        <input id="planta-busca" type="search" value={q} placeholder="Buscar ativo: nome, TAG ou código" autoComplete="off"
          className={clsx(CAMPO, "w-full pl-9")} role="combobox" aria-autocomplete="list" aria-expanded={aberto && !!achados} aria-controls="planta-achados"
          onChange={(e) => setQ(e.target.value)} onFocus={() => achados && setAberto(true)}
          onKeyDown={(e) => { if (e.key === "Escape") { if (q) { setQ(""); setAchados(null); } setAberto(false); } }} />
      </form>
      {aberto && achados && (
        <ul id="planta-achados" className="menu-entra absolute left-0 right-0 top-full z-40 mt-1 max-h-80 overflow-auto rounded-xl border border-borda bg-superficie p-1 shadow-[var(--sombra-2)]">
          {!achados.length && <li className="px-3 py-2 text-[13px] text-texto-3">Nenhum ativo encontrado.</li>}
          {achados.map((a) => (
            <li key={a.codigo}>
              <button type="button" className="flex min-h-11 w-full flex-col items-start rounded-lg px-3 py-1.5 text-left hover:bg-superficie-2"
                onClick={() => { setAberto(false); aoEscolher(a); }}>
                <span className="text-[13.5px] text-texto">{a.nome}</span>
                <span className="text-[12px] text-texto-3"><span className="num">{a.codigo}</span>{a.tag ? ` · ${a.tag}` : ""} · {a.area} · {a.galpao}</span>
              </button>
            </li>
          ))}
          <li><button type="button" aria-label="Fechar a lista" className="flex min-h-9 w-full items-center justify-center gap-1 text-[12px] text-texto-3" onClick={() => setAberto(false)}><X className="size-3.5" />Fechar</button></li>
        </ul>
      )}
    </div>
  );
}
