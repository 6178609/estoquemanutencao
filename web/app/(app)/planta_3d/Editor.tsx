"use client";

import clsx from "clsx";
import { Move, RotateCw, Save, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";

import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO } from "@/components/ui";
import { lerBr } from "@/lib/numeroBr";
import { arrastarImagem, ATRIBUICAO_SATELITE, camadaParaCena, type GeoRef, LIMITES_GEO, urlTile, ZOOM_DETALHE } from "@/lib/planta3d/geo";
import { CONTEXTO, GEO_REF, LIMITES_ALTURA, LIMITES_POSICAO, PASSO, type Posicao, type Predio } from "@/lib/planta3d/layout";
import { CSS_SITUACAO } from "@/lib/planta3d/paleta";
import type { AreaResumo } from "@/lib/planta3d/regras";

import { limparDetalhes } from "./Painel";

/**
 * "Editar planta" (só editores, fora da demonstração): o plano visto de cima. Arraste uma ilha ou um prédio para mover
 * (o prédio leva as ilhas dele), puxe o canto para redimensionar (encaixe na grade de 1 m), gire 90°, troque o nome do prédio
 * e associe Localizações do IH08 / palavras-chave a ele (as áreas "sem prédio definido" vão para o prédio associado). "Salvar" grava em planta_3d.json (validado no servidor); "Restaurar grade" devolve as
 * ilhas à grade automática.
 * Com a imagem de satélite configurada, o plano mostra a foto por baixo (para ajustar cada prédio sobre o telhado real) e o
 * modo "Alinhar ao satélite" arrasta a imagem inteira sob o desenho, com escala e rotação: grava o GEO_REF (`geo:ref`).
 */
type Sel = { tipo: "ilha" | "predio"; id: string } | null;
type Arrasto = { tipo: "mover" | "tamanho"; sel: NonNullable<Sel>; x0: number; z0: number; ilhas0: Posicao[]; predios0: Predio[] }
  | { tipo: "imagem"; x0: number; z0: number; geo0: GeoRef };

const encaixar = (v: number) => Math.round(v / PASSO) * PASSO;
const ladoX = (p: { largura: number; profundidade: number; rotacao: number }) => (p.rotacao % 180 ? p.profundidade : p.largura);
const ladoZ = (p: { largura: number; profundidade: number; rotacao: number }) => (p.rotacao % 180 ? p.largura : p.profundidade);

export function Editor({ predios: predios0, ilhas: ilhas0, areas, aoSair, geo: geoInicial, satelite }: { predios: Predio[]; ilhas: Posicao[];
  areas: Map<string, AreaResumo>; aoSair: () => void; geo: GeoRef; /** há imagem de satélite (chave configurada, fora da demonstração) */ satelite: boolean }) {
  const [predios, setPredios] = useState(predios0);
  const [ilhas, setIlhas] = useState(ilhas0);
  const [sel, setSel] = useState<Sel>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [gravando, setGravando] = useState(false);
  const [mudou, setMudou] = useState(false);
  const [geo, setGeo] = useState(geoInicial);
  const [geoMudou, setGeoMudou] = useState(false);
  const [verSatelite, setVerSatelite] = useState(satelite);
  const [alinhando, setAlinhando] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  const arrasto = useRef<Arrasto | null>(null);
  const router = useRouter();

  const caixa = useMemo(() => {
    const t = CONTEXTO.terreno;
    let x1 = t.x1, x2 = t.x2, z1 = t.z1, z2 = t.z2;
    for (const p of [...predios, ...ilhas]) {
      x1 = Math.min(x1, p.x - ladoX(p) / 2); x2 = Math.max(x2, p.x + ladoX(p) / 2);
      z1 = Math.min(z1, p.z - ladoZ(p) / 2); z2 = Math.max(z2, p.z + ladoZ(p) / 2);
    }
    return { x: x1 - 6, z: z1 - 6, w: x2 - x1 + 12, h: z2 - z1 + 12 };
  }, [predios, ilhas]);
  // tiles de satélite (zoom 18) que cobrem o plano; o navegador guarda cada um (só mudam ao cruzar a borda de um tile)
  const camada = useMemo(() => (satelite && verSatelite ? camadaParaCena({ x1: caixa.x, z1: caixa.z, x2: caixa.x + caixa.w, z2: caixa.z + caixa.h }, geo, ZOOM_DETALHE) : null),
    [satelite, verSatelite, caixa, geo]);
  const mudarGeo = (g: GeoRef) => { setGeo(g); setGeoMudou(true); setMudou(true); };

  /** Ponto do mouse/toque em metros da planta. */
  function ponto(e: React.PointerEvent): { x: number; z: number } {
    const s = svg.current!;
    const m = s.getScreenCTM();
    if (!m) return { x: 0, z: 0 };
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: p.x, z: p.y };
  }
  function comecar(e: React.PointerEvent, tipo: "mover" | "tamanho", s: NonNullable<Sel>) {
    e.stopPropagation();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const p = ponto(e);
    setSel(s);
    arrasto.current = { tipo, sel: s, x0: p.x, z0: p.z, ilhas0: ilhas, predios0: predios };
  }
  function comecarImagem(e: React.PointerEvent) {
    e.stopPropagation();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const p = ponto(e);
    arrasto.current = { tipo: "imagem", x0: p.x, z0: p.z, geo0: geo };
  }
  function mover(e: React.PointerEvent) {
    const a = arrasto.current;
    if (!a) return;
    const p = ponto(e);
    // alinhar ao satélite: a imagem acompanha o mouse (sem encaixe na grade)
    if (a.tipo === "imagem") { mudarGeo(arrastarImagem(a.geo0, p.x - a.x0, p.z - a.z0)); return; }
    const dx = encaixar(p.x - a.x0), dz = encaixar(p.z - a.z0);
    if (!dx && !dz) return;
    setMudou(true);
    const L = LIMITES_POSICAO;
    if (a.sel.tipo === "ilha") {
      setIlhas(a.ilhas0.map((i) => i.area !== a.sel.id ? i : a.tipo === "mover" ? { ...i, x: i.x + dx, z: i.z + dz }
        : { ...i, ...(i.rotacao % 180 ? { profundidade: limitar(i.profundidade + dx, L.minLado, L.maxLado), largura: limitar(i.largura + dz, L.minLado, L.maxLado) }
          : { largura: limitar(i.largura + dx, L.minLado, L.maxLado), profundidade: limitar(i.profundidade + dz, L.minLado, L.maxLado) }) }));
    } else {
      const g = a.predios0.find((x) => x.galpao === a.sel.id)!;
      if (a.tipo === "mover") {
        setPredios(a.predios0.map((x) => (x.galpao === g.galpao ? { ...x, x: x.x + dx, z: x.z + dz } : x)));
        setIlhas(a.ilhas0.map((i) => (i.galpao === g.galpao ? { ...i, x: i.x + dx, z: i.z + dz } : i)));
      } else {
        setPredios(a.predios0.map((x) => x.galpao !== g.galpao ? x : x.rotacao % 180
          ? { ...x, profundidade: limitar(x.profundidade + dx, 5, L.maxPredio), largura: limitar(x.largura + dz, 5, L.maxPredio) }
          : { ...x, largura: limitar(x.largura + dx, 5, L.maxPredio), profundidade: limitar(x.profundidade + dz, 5, L.maxPredio) }));
      }
    }
  }
  const soltar = () => { arrasto.current = null; };

  function girar() {
    if (!sel) return;
    setMudou(true);
    if (sel.tipo === "ilha") setIlhas((xs) => xs.map((i) => (i.area === sel.id ? { ...i, rotacao: (i.rotacao + 90) % 360 } : i)));
    else setPredios((xs) => xs.map((p) => (p.galpao === sel.id ? { ...p, rotacao: (p.rotacao + 90) % 360 } : p)));
  }
  /** Setas movem 1 m (Shift: 5 m) o item escolhido — o mesmo que arrastar, pelo teclado. */
  function tecla(e: React.KeyboardEvent) {
    const d = e.shiftKey ? 5 : 1;
    const [dx, dz] = e.key === "ArrowLeft" ? [-d, 0] : e.key === "ArrowRight" ? [d, 0] : e.key === "ArrowUp" ? [0, -d] : e.key === "ArrowDown" ? [0, d] : [0, 0];
    // alinhando: as setas movem a imagem
    if (alinhando) { if (dx || dz) { e.preventDefault(); mudarGeo(arrastarImagem(geo, dx, dz)); } return; }
    if (!sel) return;
    if (e.key === "r" || e.key === "R") { e.preventDefault(); girar(); return; }
    if (!dx && !dz) return;
    e.preventDefault();
    setMudou(true);
    if (sel.tipo === "ilha") setIlhas((xs) => xs.map((i) => (i.area === sel.id ? { ...i, x: i.x + dx, z: i.z + dz } : i)));
    else {
      setPredios((xs) => xs.map((p) => (p.galpao === sel.id ? { ...p, x: p.x + dx, z: p.z + dz } : p)));
      setIlhas((xs) => xs.map((i) => (i.galpao === sel.id ? { ...i, x: i.x + dx, z: i.z + dz } : i)));
    }
  }

  async function enviar(corpo: Record<string, unknown>) {
    setErro(null);
    setGravando(true);
    try {
      const r = await fetch("/api/planta_3d", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.erro || "Não foi possível gravar.");
      limparDetalhes();
      router.refresh();
      aoSair();
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setGravando(false);
    }
  }
  const salvar = () => enviar({ acao: "salvar", ilhas, predios, ...(geoMudou ? { geo } : {}) });
  const restaurar = () => { if (window.confirm("Voltar todas as áreas para a grade automática? Os prédios ficam como estão.")) enviar({ acao: "restaurar" }); };

  const predioSel = sel?.tipo === "predio" ? predios.find((p) => p.galpao === sel.id) ?? null : null;
  const ilhaSel = sel?.tipo === "ilha" ? ilhas.find((i) => i.area === sel.id) ?? null : null;
  const alterarPredio = (campo: "nome" | "localizacoes" | "palavras", v: string) => {
    if (!predioSel) return;
    setMudou(true);
    // listas: separadas por vírgula ou ponto e vírgula, em maiúsculas (a Localização vem assim do IH08)
    const novo = campo === "nome" ? v.slice(0, 60) : v.split(/[,;]+/).map((x) => x.replace(/\s+/g, " ").trim().toUpperCase()).filter(Boolean).slice(0, 30);
    setPredios((xs) => xs.map((p) => (p === predioSel ? { ...p, [campo]: novo } : p)));
  };
  const alterarNumero = (campo: "x" | "z" | "largura" | "profundidade" | "altura", v: string) => {
    const n = lerBr(v);
    if (n == null || !Number.isFinite(n)) return;
    setMudou(true);
    if (campo === "altura") {
      if (predioSel) setPredios((xs) => xs.map((p) => (p === predioSel ? { ...p, altura: limitar(Math.round(n * 2) / 2, LIMITES_ALTURA.min, LIMITES_ALTURA.max) } : p)));
      return;
    }
    if (ilhaSel) setIlhas((xs) => xs.map((i) => (i === ilhaSel ? { ...i, [campo]: encaixar(n) } : i)));
    else if (predioSel) setPredios((xs) => xs.map((p) => (p === predioSel ? { ...p, [campo]: encaixar(n) } : p)));
  };
  const item = ilhaSel ?? predioSel;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 rounded-cartao border border-borda bg-superficie p-3 shadow-[var(--sombra-1)]">
        <p className="min-w-0 flex-1 basis-full text-[13px] text-texto-2 lg:basis-0">
          <b>Editar planta:</b> arraste uma área ou um prédio (o prédio leva as áreas dele), puxe o canto para mudar o tamanho, <kbd>R</kbd> gira 90° e as setas
          movem 1 m (Shift: 5 m). Para levar uma Localização sem prédio (ex.: GAL3) a um prédio, escolha o prédio e preencha as Localizações.
        </p>
        {satelite && (
          <>
            <label className="inline-flex h-10 items-center gap-2 text-[13px] text-texto-2">
              <input type="checkbox" className="size-4" checked={verSatelite} onChange={(e) => { setVerSatelite(e.target.checked); if (!e.target.checked) setAlinhando(false); }} />
              Satélite por baixo
            </label>
            <button type="button" className={BOTAO_SECUNDARIO} aria-pressed={alinhando} disabled={!verSatelite}
              onClick={() => { setAlinhando((v) => !v); setSel(null); }}>
              <Move className="size-4" aria-hidden />{alinhando ? "Terminar alinhamento" : "Alinhar ao satélite"}
            </button>
          </>
        )}
        <button type="button" className={BOTAO_SECUNDARIO} onClick={girar} disabled={!sel || alinhando}><RotateCw className="size-4" aria-hidden />Girar 90°</button>
        <button type="button" className={BOTAO_SECUNDARIO} onClick={restaurar} disabled={gravando}><Undo2 className="size-4" aria-hidden />Restaurar grade</button>
        <button type="button" className={BOTAO_SECUNDARIO} onClick={aoSair} disabled={gravando}>Cancelar</button>
        <button type="button" className={BOTAO_PRIMARIO} onClick={salvar} disabled={gravando || !mudou} aria-busy={gravando || undefined}>
          <Save className="size-4" aria-hidden />{gravando ? "Salvando…" : "Salvar"}
        </button>
        {erro && <p role="alert" className="basis-full text-[13px]" style={{ color: "var(--selo-critico-texto)" }}>{erro}</p>}
      </div>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="relative min-w-0 overflow-hidden rounded-cartao border border-borda" style={{ background: "var(--superficie-2)" }}>
          <svg ref={svg} viewBox={`${caixa.x} ${caixa.z} ${caixa.w} ${caixa.h}`} className="block h-[min(72vh,760px)] w-full touch-none select-none"
            role="application" aria-label="Plano da fábrica para editar" tabIndex={0} onKeyDown={tecla}
            onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar} onPointerDown={() => setSel(null)}>
            <rect x={CONTEXTO.terreno.x1} y={CONTEXTO.terreno.z1} width={CONTEXTO.terreno.x2 - CONTEXTO.terreno.x1} height={CONTEXTO.terreno.z2 - CONTEXTO.terreno.z1}
              fill={camada ? "none" : "var(--superficie-3)"} stroke="var(--borda-forte)" strokeDasharray="2 1.5" strokeWidth={0.4} />
            {camada && (
              // a foto no sistema real (metros a partir da origem do GEO_REF), girada e escalada para a cena (lib/planta3d/geo.ts)
              <g transform={`rotate(${-geo.rotacao}) scale(${1 / geo.escala})`} pointerEvents="none" aria-hidden>
                {camada.tiles.map((t) => (
                  <image key={`${t.z}/${t.x}/${t.y}`} href={urlTile(t.z, t.x, t.y)} x={t.e} y={t.s} width={t.lado + 0.05} height={t.lado + 0.05} preserveAspectRatio="none" />
                ))}
              </g>
            )}
            {!camada && CONTEXTO.vias.map((v, i) => <rect key={i} x={v.x1} y={v.z1} width={v.x2 - v.x1} height={v.z2 - v.z1} fill="var(--borda)" />)}
            {predios.map((p) => {
              const ativo = sel?.tipo === "predio" && sel.id === p.galpao;
              return (
                <g key={p.galpao} transform={`rotate(${p.rotacao} ${p.x} ${p.z})`}>
                  <rect x={p.x - p.largura / 2} y={p.z - p.profundidade / 2} width={p.largura} height={p.profundidade} rx={0.6}
                    fill="var(--superficie)" fillOpacity={camada ? 0.25 : 1} stroke={ativo ? "var(--foco)" : p.apoio ? "var(--borda-forte)" : "var(--tinta)"} strokeWidth={ativo ? 1.2 : 0.7}
                    className="cursor-move" onPointerDown={(e) => comecar(e, "mover", { tipo: "predio", id: p.galpao })} />
                  <text x={p.x - p.largura / 2 + 1.2} y={p.z - p.profundidade / 2 + 3.4} fontSize={2.8} fill="var(--texto-2)" pointerEvents="none">
                    {p.nome}{p.nome !== p.galpao ? ` · ${p.galpao}` : ""}
                  </text>
                  {ativo && <Alca x={p.x + p.largura / 2} z={p.z + p.profundidade / 2} aoComecar={(e) => comecar(e, "tamanho", { tipo: "predio", id: p.galpao })} />}
                </g>
              );
            })}
            {ilhas.map((i) => {
              const a = areas.get(i.area);
              const c = CSS_SITUACAO[a?.situacao ?? "verde"];
              const ativo = sel?.tipo === "ilha" && sel.id === i.area;
              return (
                <g key={i.area} transform={`rotate(${i.rotacao} ${i.x} ${i.z})`}>
                  <rect x={i.x - i.largura / 2} y={i.z - i.profundidade / 2} width={i.largura} height={i.profundidade} rx={0.5}
                    fill={c.fundo} stroke={ativo ? "var(--foco)" : c.forte} strokeWidth={ativo ? 1 : 0.5} className="cursor-move"
                    onPointerDown={(e) => comecar(e, "mover", { tipo: "ilha", id: i.area })} />
                  <text x={i.x} y={i.z} fontSize={Math.min(2.4, i.largura / 5)} textAnchor="middle" dominantBaseline="middle" fill="var(--texto)" pointerEvents="none">
                    {i.area}
                  </text>
                  {ativo && <Alca x={i.x + i.largura / 2} z={i.z + i.profundidade / 2} aoComecar={(e) => comecar(e, "tamanho", { tipo: "ilha", id: i.area })} />}
                </g>
              );
            })}
            {alinhando && (
              // alinhando: uma camada por cima de tudo pega o arrasto (a imagem anda, o desenho fica)
              <rect x={caixa.x} y={caixa.z} width={caixa.w} height={caixa.h} fill="transparent" className="cursor-grab active:cursor-grabbing" onPointerDown={comecarImagem} />
            )}
          </svg>
          {camada && (
            <p className="absolute bottom-0 right-0 bg-superficie px-1.5 py-px text-[10.5px] leading-tight text-texto-2">{ATRIBUICAO_SATELITE}</p>
          )}
        </div>

        <aside className="rounded-cartao border border-borda bg-superficie p-4 text-[13px] shadow-[var(--sombra-1)]" aria-label="Item escolhido">
          {alinhando && <Alinhamento geo={geo} aoMudar={mudarGeo} />}
          {!alinhando && !item && <p className="text-texto-3">Escolha uma área ou um prédio no plano.</p>}
          {!alinhando && item && (
            <div className="space-y-3">
              <div>
                <div className="text-[11.5px] font-semibold uppercase tracking-[.05em] text-texto-3">{ilhaSel ? "Área (local de instalação)" : "Prédio"}</div>
                <div className="font-display text-[16px] font-semibold text-texto">{ilhaSel ? ilhaSel.area : predioSel!.nome}</div>
              </div>
              {predioSel && (
                <>
                  <Campo rotulo="Nome do prédio" valor={predioSel.nome} aoMudar={(v) => alterarPredio("nome", v)} />
                  <Campo key={`loc-${predioSel.galpao}`} rotulo="Localizações do IH08 (separadas por vírgula)" valor={(predioSel.localizacoes ?? []).join(", ")}
                    aoMudar={(v) => alterarPredio("localizacoes", v)} aoSair
                    dica="As áreas com estas Localizações (ex.: GAL3, UTIL) ficam neste prédio. Salvar reposiciona as áreas." />
                  <Campo key={`pal-${predioSel.galpao}`} rotulo="Palavras-chave no nome da área" valor={(predioSel.palavras ?? []).join(", ")}
                    aoMudar={(v) => alterarPredio("palavras", v)} aoSair
                    dica="Valem antes da Localização (ex.: DRY BLEND, RESIDUO)." />
                  {predioSel.hibernado && <p className="text-[12px] text-texto-3">Prédio hibernado (desenhado apagado).</p>}
                </>
              )}
              <div className="grid grid-cols-2 gap-2">
                {(["x", "z", "largura", "profundidade"] as const).map((k) => (
                  <Campo key={`${sel?.id}-${k}-${item[k]}`} rotulo={{ x: "X (m)", z: "Z (m)", largura: "Largura (m)", profundidade: "Profundidade (m)" }[k]}
                    valor={String(item[k]).replace(".", ",")} decimal aoMudar={(v) => alterarNumero(k, v)} aoSair />
                ))}
              </div>
              {predioSel && !predioSel.ponto && (
                <Campo key={`alt-${predioSel.galpao}-${predioSel.altura ?? ""}`} rotulo="Altura real (m, vista de satélite)" valor={predioSel.altura != null ? String(predioSel.altura).replace(".", ",") : ""}
                  decimal aoMudar={(v) => alterarNumero("altura", v)} aoSair dica="Galpões 10–14 m, anexos 4–6 m." />
              )}
              <p className="text-[12px] text-texto-3">Rotação: {item.rotacao}°</p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

const limitar = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

function Alca({ x, z, aoComecar }: { x: number; z: number; aoComecar: (e: React.PointerEvent) => void }) {
  return <rect x={x - 1.3} y={z - 1.3} width={2.6} height={2.6} rx={0.4} fill="var(--foco)" stroke="var(--superficie)" strokeWidth={0.3}
    className="cursor-nwse-resize" onPointerDown={aoComecar} aria-label="Redimensionar" />;
}

function Campo({ rotulo, valor, aoMudar, decimal, dica, aoSair }: { rotulo: string; valor: string; aoMudar: (v: string) => void; decimal?: boolean;
  dica?: string; aoSair?: boolean }) {
  const [v, setV] = useState(valor);
  return (
    <label className="block space-y-1">
      <span className="text-[12px] font-medium text-texto-2">{rotulo}</span>
      <input type="text" inputMode={decimal ? "decimal" : undefined} value={aoSair ? v : valor}
        onChange={(e) => (aoSair ? setV(e.target.value) : aoMudar(e.target.value))}
        onBlur={() => aoSair && aoMudar(v)} onKeyDown={(e) => { if (aoSair && e.key === "Enter") aoMudar(v); }}
        className={clsx("h-11 w-full rounded-xl border border-borda bg-superficie px-3 text-[14px] text-texto lg:h-10", decimal && "num")} />
      {dica && <span className="block text-[11.5px] text-texto-3">{dica}</span>}
    </label>
  );
}

/** Painel do "Alinhar ao satélite": escala e rotação do desenho sobre a imagem (o arrasto e as setas movem a imagem). */
function Alinhamento({ geo, aoMudar }: { geo: GeoRef; aoMudar: (g: GeoRef) => void }) {
  const L = LIMITES_GEO;
  const escala = (v: number) => aoMudar({ ...geo, escala: limitar(Math.round(v * 1000) / 1000, L.escalaMin, L.escalaMax) });
  const rotacao = (v: number) => aoMudar({ ...geo, rotacao: Math.round(limitar(((v + 540) % 360) - 180, -L.rotacaoMax, L.rotacaoMax) * 10) / 10 });
  return (
    <div className="space-y-3">
      <div>
        <div className="text-[11.5px] font-semibold uppercase tracking-[.05em] text-texto-3">Alinhar ao satélite</div>
        <p className="mt-1 text-texto-2">Arraste o plano (ou use as setas; Shift: 5 m) até os prédios ficarem sobre os telhados da foto. Depois ajuste cada prédio e clique em Salvar.</p>
      </div>
      <Campo key={`esc-${geo.escala}`} rotulo="Escala (metros reais por metro do desenho)" valor={String(geo.escala).replace(".", ",")} decimal aoSair
        aoMudar={(v) => { const n = lerBr(v); if (n != null && Number.isFinite(n)) escala(n); }} dica="De 0,5 a 2. Aumente se a foto parecer maior que o desenho." />
      <div className="flex gap-2">
        <button type="button" className={BOTAO_SECUNDARIO} onClick={() => escala(geo.escala * 0.99)}>− 1%</button>
        <button type="button" className={BOTAO_SECUNDARIO} onClick={() => escala(geo.escala * 1.01)}>+ 1%</button>
      </div>
      <Campo key={`rot-${geo.rotacao}`} rotulo="Rotação (graus)" valor={String(geo.rotacao).replace(".", ",")} decimal aoSair
        aoMudar={(v) => { const n = lerBr(v); if (n != null && Number.isFinite(n)) rotacao(n); }} />
      <div className="flex gap-2">
        <button type="button" className={BOTAO_SECUNDARIO} onClick={() => rotacao(geo.rotacao - 0.5)}>− 0,5°</button>
        <button type="button" className={BOTAO_SECUNDARIO} onClick={() => rotacao(geo.rotacao + 0.5)}>+ 0,5°</button>
      </div>
      <button type="button" className={BOTAO_SECUNDARIO} onClick={() => aoMudar(GEO_REF)}>Voltar à estimativa inicial</button>
      <p className="text-[11.5px] text-texto-3">Origem: {geo.lat.toFixed(6)}, {geo.lon.toFixed(6)}</p>
    </div>
  );
}
