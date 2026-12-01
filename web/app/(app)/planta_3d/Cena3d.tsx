"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { MutableRefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import type { ThreeEvent } from "@react-three/fiber";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  BoxGeometry, Color, ConeGeometry, CylinderGeometry, Euler, Matrix4, MeshStandardMaterial, MOUSE, PCFShadowMap, Quaternion, SphereGeometry, TOUCH, Vector3,
} from "three";
import type { BufferGeometry, InstancedMesh } from "three";

import { CURVA, DURACAO } from "@/lib/movimento";
import type { GeoRef } from "@/lib/planta3d/geo";
import { alturaDoPredio, CONTEXTO, PREFIXO_GRUPO, tamanhoIlha, type Posicao, type Predio } from "@/lib/planta3d/layout";
import { corSituacao, lerPaletaPlanta, type PaletaPlanta } from "@/lib/planta3d/paleta";
import type { AreaResumo, Forma } from "@/lib/planta3d/regras";

import { ChaoSatelite, type EstadoSatelite } from "./ChaoSatelite";

/**
 * Cena 3D da planta (three.js via @react-three/fiber, carregada só no cliente e só nesta aba). Visual isométrico claro
 * como o vídeo de referência, com a paleta do site (lib/planta3d/paleta.ts, lida dos tokens CSS): prédios baixos com a
 * faixa no verde de marca, ilhas na cor do semáforo, máquinas low-poly e pino de alerta nas áreas com quebra nos últimos 7 dias.
 *
 * Desempenho (medido com Playwright contando as chamadas de desenho por quadro; ver CLAUDE.md, "Planta 3D"):
 * - tudo que se repete é InstancedMesh com geometria e material compartilhados: prédios, cerca e vias numa malha só de caixas,
 *   as ilhas em duas (contorno e piso), os pinos em três, as máquinas uma por peça de cada forma e as árvores em duas —
 *   o número de chamadas não cresce com o número de áreas;
 * - quadro só sob demanda (frameloop "demand"), resolução até 1,75× e sombra de uma luz só, num mapa de 1024 px calculado
 *   só quando a cena muda (a luz é fixa: girar a câmera não refaz a sombra);
 * - rótulos em DOM por cima do canvas, reposicionados só quando a câmera mudou, sem sobreposição (o de maior prioridade
 *   fica) e escondidos enquanto a planta gira;
 * - controles de órbita do próprio three.js (sem o pacote drei).
 *
 * Vista de satélite (`satelite` = GEO_REF; pedido do usuário, 01/12/2026): o chão vira a foto da Esri (ChaoSatelite.tsx), o cenário
 * desenhado (terreno, cerca, vias, árvores, calçadas e piso dos prédios) sai, e os prédios ganham a altura real (`altura` em
 * lib/planta3d/layout.ts) em paredes translúcidas — as áreas continuam visíveis dentro deles — com a faixa no verde de marca no alto.
 */

export type Comando = { n: number; tipo: "mais" | "menos" | "girar" | "geral" };

interface Props {
  predios: Predio[];
  ilhas: Posicao[];
  /** galpão escolhido ("" = toda a fábrica): a vista geral enquadra só ele */
  galpao: string;
  areas: Map<string, AreaResumo>;
  selecionada: string | null;
  /** equipamento achado na busca (destacado na ilha) */
  foco: string | null;
  /** painel aberto à direita: a câmera desloca o alvo para a ilha não ficar atrás dele */
  painelAberto: boolean;
  comando: Comando;
  aoSelecionar: (area: string) => void;
  /** mouse sobre uma área (ou saiu, null): a tela adianta o detalhe */
  aoPassar?: (area: string | null) => void;
  aoPerderContexto: () => void;
  /** vista de satélite: o GEO_REF que liga a cena ao mapa (null = maquete) */
  satelite?: GeoRef | null;
  /** como anda o carregamento da imagem de satélite */
  aoEstadoSatelite?: (e: EstadoSatelite) => void;
}

const FOV = 28;
const ALTURA_PISO = 0.3, ALTURA_PAREDE = 1.8, ESPESSURA = 0.35, ALTURA_ILHA = 0.28, ESPACO_MAQ = 2.6;
/** borda do contorno da ilha (cada lado): normal, sob o mouse e selecionada */
const BORDA = { normal: 0.35, sobre: 0.5, sel: 0.7 } as const;
const rad = (g: number) => (g * Math.PI) / 180;
const SEM_RAIO = () => null;

/** Rótulo sobre a cena (DOM por cima do canvas, posicionado pela projeção do ponto 3D). `prio` maior ganha na sobreposição. */
interface Rotulo { id: string; x: number; y: number; z: number; texto: string; apoio?: string; tipo: "predio" | "ilha"; prio: number }
type MapaRotulos = MutableRefObject<Map<string, HTMLDivElement | null>>;

/** Ponto do prédio/ilha girado: (lx, lz) no sistema local → planta. */
function noMundo(cx: number, cz: number, lx: number, lz: number, graus: number): [number, number] {
  const r = rad(-graus);
  return [cx + lx * Math.cos(r) + lz * Math.sin(r), cz - lx * Math.sin(r) + lz * Math.cos(r)];
}

export function Cena3d(props: Props) {
  // geometrias do módulo (cubo e pino) são liberadas ao desmontar: o three as reenvia ao próximo renderizador
  // (sem isso, cada troca 2D/3D ou editor prendia nelas uma referência ao renderizador antigo)
  useEffect(() => () => { CUBO.dispose(); for (const g of Object.values(GEO_PINO)) g.dispose(); }, []);
  const [sobre, setSobre] = useState<string | null>(null);
  const mapa = useRef(new Map<string, HTMLDivElement | null>());
  const camada = useRef<HTMLDivElement>(null);
  const { aoPassar } = props;
  useEffect(() => { aoPassar?.(sobre); }, [sobre, aoPassar]);
  // rótulos: os prédios (fora os de apoio) e a área escolhida ou sob o mouse — DOM comum, sem portal dentro do canvas
  const rotulos = useMemo<Rotulo[]>(() => {
    const comArea = new Set(props.ilhas.map((i) => i.galpao));
    const out: Rotulo[] = props.predios.filter((p) => !p.apoio && !p.membroDe).map((p) => {
      if (p.ponto) {
        const n = props.areas.get(PREFIXO_GRUPO + p.galpao);
        return { id: `p:${p.galpao}`, x: p.x, y: 7.2, z: p.z, texto: p.nome, apoio: n ? `${n.galpao}` : "nenhuma área", tipo: "ilha" as const, prio: 1 };
      }
      // no meio do prédio, acima das paredes (no canto, prédios vizinhos disputavam o mesmo ponto da tela)
      const [x, z] = [p.x, p.z];
      // dois nomes se encostam na tela: fica o do prédio com áreas e, entre eles, o maior
      return { id: `p:${p.galpao}`, x, y: (props.satelite ? alturaDoPredio(p) : ALTURA_PISO + ALTURA_PAREDE) + 1.6, z, texto: p.nome, tipo: "predio" as const,
        prio: (comArea.has(p.galpao) ? 4 : 2) + (p.largura * p.profundidade) / 1e5 };
    });
    for (const nome of new Set([props.selecionada, sobre].filter((x): x is string => !!x))) {
      const i = props.ilhas.find((x) => x.area === nome), a = props.areas.get(nome);
      if (!i || !a) continue;
      const [x, z] = noMundo(i.x, i.z, 0, -i.profundidade / 2, i.rotacao);
      out.push({ id: `i:${nome}`, x, y: 3.4, z, texto: a.nome, apoio: a.outras > 0 ? `+${a.outras} máq.` : undefined, tipo: "ilha", prio: nome === props.selecionada ? 10 : 9 });
    }
    return out;
  }, [props.predios, props.ilhas, props.areas, props.selecionada, sobre, props.satelite]);
  return (
    <div style={{ position: "absolute", inset: 0 }}>
      <Canvas
        shadows={{ enabled: true, type: PCFShadowMap, autoUpdate: false }}
        frameloop="demand"
        dpr={[1, 1.75]}
        camera={{ position: [80, 70, 80], fov: FOV, near: 0.5, far: 4000 }}
        gl={{ antialias: true, powerPreference: "high-performance" }}
        style={{ position: "absolute", inset: 0 }}
        aria-label="Planta 3D da fábrica"
        onCreated={({ gl }) => {
          gl.domElement.addEventListener("webglcontextlost", (e) => {
            e.preventDefault();
            props.aoPerderContexto();
          });
        }}
      >
        <Conteudo {...props} sobre={sobre} setSobre={setSobre} rotulos={rotulos} mapa={mapa} camada={camada} />
      </Canvas>
      <div ref={camada} aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden transition-opacity duration-[var(--dur-rapida)]">
        {rotulos.map((r) => (
          <div key={r.id} ref={(el) => { mapa.current.set(r.id, el); }} className="absolute left-0 top-0 will-change-transform"
            style={{ transform: "translate(-9999px, -9999px)", zIndex: r.tipo === "ilha" ? 2 : 1 }}>
            <div className={r.tipo === "ilha" ? "-translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-lg border border-borda bg-superficie px-2 py-1 text-[12px] font-semibold text-texto shadow-[var(--sombra-2)]"
              : "flex -translate-x-1/2 -translate-y-full items-center gap-1.5 whitespace-nowrap rounded-lg border border-borda bg-superficie px-2.5 py-1 text-[13px] font-semibold text-texto shadow-[var(--sombra-1)]"}>
              {r.tipo === "predio" && <span className="inline-block size-2.5 rounded-sm" style={{ background: "var(--tinta)" }} />}
              {r.texto}{r.apoio && <span className="font-normal text-texto-3"> · {r.apoio}</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Põe cada rótulo no ponto da tela do seu ponto 3D — só quando a câmera, o tamanho ou a lista mudam (girar parado não
 * mexe no DOM). Sem sobreposição: na ordem de prioridade, quem encosta num rótulo já posto fica escondido.
 */
function Rotulos({ rotulos, mapa }: { rotulos: Rotulo[]; mapa: MapaRotulos }) {
  const { camera, size, invalidate } = useThree();
  useEffect(() => { invalidate(); }, [rotulos, invalidate]);
  const v = useMemo(() => new Vector3(), []);
  const ultimo = useRef<{ m: number[]; w: number; h: number; r: Rotulo[] } | null>(null);
  const medidas = useRef(new Map<string, [number, number]>());
  const ordem = useMemo(() => [...rotulos].sort((a, b) => b.prio - a.prio), [rotulos]);
  useFrame(() => {
    camera.updateMatrixWorld();
    const m = camera.matrixWorld.elements, u = ultimo.current;
    if (u && u.r === rotulos && u.w === size.width && u.h === size.height && u.m.every((x, i) => x === m[i])) return;
    ultimo.current = { m: [...m], w: size.width, h: size.height, r: rotulos };
    const postos: [number, number, number, number][] = [];
    for (const r of ordem) {
      const el = mapa.current.get(r.id);
      if (!el) continue;
      // tamanho medido uma vez por rótulo (ler a caixa a cada quadro forçaria o navegador a refazer o layout)
      let med = medidas.current.get(`${r.id}|${r.texto}|${r.apoio ?? ""}`);
      if (!med) {
        const c = el.firstElementChild as HTMLElement | null;
        med = [c?.offsetWidth ?? 120, c?.offsetHeight ?? 24];
        medidas.current.set(`${r.id}|${r.texto}|${r.apoio ?? ""}`, med);
      }
      v.set(r.x, r.y, r.z).project(camera);
      const fora = v.z > 1 || v.x < -1.1 || v.x > 1.1 || v.y < -1.1 || v.y > 1.1;
      const px = ((v.x + 1) / 2) * size.width, py = ((1 - v.y) / 2) * size.height;
      // caixa na tela: ilha centrada; prédio centrado na horizontal, com a base no ponto
      const caixa: [number, number, number, number] = r.tipo === "ilha" ? [px - med[0] / 2, py - med[1] / 2, px + med[0] / 2, py + med[1] / 2]
        : [px - med[0] / 2, py - med[1], px + med[0] / 2, py];
      const bate = postos.some((p) => caixa[0] < p[2] + 4 && caixa[2] > p[0] - 4 && caixa[1] < p[3] + 2 && caixa[3] > p[1] - 2);
      if (fora || bate) { el.style.transform = "translate(-9999px, -9999px)"; continue; }
      postos.push(caixa);
      el.style.transform = `translate(${Math.round(px)}px, ${Math.round(py)}px)`;
    }
  });
  return null;
}

/** Curva de Bézier cúbica (x → y), para a câmera seguir os tokens de movimento do site. */
function bezier([x1, y1, x2, y2]: readonly number[], t: number): number {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  let u = t;
  for (let i = 0; i < 6; i++) {
    const x = ((ax * u + bx) * u + cx) * u - t;
    const d = (3 * ax * u + 2 * bx) * u + cx;
    if (Math.abs(d) < 1e-6) break;
    u -= x / d;
  }
  u = Math.min(1, Math.max(0, u));
  return ((ay * u + by) * u + cy) * u;
}

/**
 * Controles de órbita (three.js): botão esquerdo move, direito gira, roda aproxima. Pede quadro só quando a câmera muda e
 * esconde os rótulos enquanto a planta gira (mover e aproximar mantêm os rótulos).
 */
function useControles(camada: MutableRefObject<HTMLDivElement | null>, aoComecar: () => void) {
  const { camera, gl, invalidate } = useThree();
  const ctl = useMemo(() => {
    const c = new OrbitControls(camera, gl.domElement);
    Object.assign(c, { enableDamping: false, screenSpacePanning: false, minPolarAngle: 0.35, maxPolarAngle: 1.2, minDistance: 10, maxDistance: 1500 });
    c.mouseButtons = { LEFT: MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.ROTATE };
    c.touches = { ONE: TOUCH.PAN, TWO: TOUCH.DOLLY_ROTATE };
    return c;
  }, [camera, gl]);
  const comecar = useRef(aoComecar);
  useEffect(() => { comecar.current = aoComecar; });
  useEffect(() => {
    let arrastando = false, az = 0, po = 0;
    const mudou = () => {
      if (arrastando && camada.current && (Math.abs(ctl.getAzimuthalAngle() - az) > 1e-4 || Math.abs(ctl.getPolarAngle() - po) > 1e-4)) camada.current.style.opacity = "0";
      invalidate();
    };
    const inicio = () => { arrastando = true; az = ctl.getAzimuthalAngle(); po = ctl.getPolarAngle(); comecar.current(); };
    const fim = () => { arrastando = false; if (camada.current) camada.current.style.opacity = ""; invalidate(); };
    ctl.addEventListener("change", mudou);
    ctl.addEventListener("start", inicio);
    ctl.addEventListener("end", fim);
    return () => { ctl.removeEventListener("change", mudou); ctl.removeEventListener("start", inicio); ctl.removeEventListener("end", fim); ctl.dispose(); };
  }, [ctl, invalidate, camada]);
  return ctl;
}

type Clique = (area: string) => (e: ThreeEvent<MouseEvent>) => void;

function Conteudo(props: Props & { sobre: string | null; setSobre: (f: (s: string | null) => string | null) => void; rotulos: Rotulo[]; mapa: MapaRotulos;
  camada: MutableRefObject<HTMLDivElement | null> }) {
  const { sobre, setSobre } = props;
  const { predios, ilhas, areas, selecionada, foco, comando, satelite, aoEstadoSatelite } = props;
  const [estadoSat, setEstadoSat] = useState<EstadoSatelite>("carregando");
  const satPronto = !!satelite && estadoSat === "pronto";
  const mudouEstadoSat = useCallback((e: EstadoSatelite) => { setEstadoSat(e); aoEstadoSatelite?.(e); }, [aoEstadoSatelite]);
  const [pal, setPal] = useState<PaletaPlanta>(() => lerPaletaPlanta());
  // tema do site (se um dia houver escuro): relê os tokens quando data-tema muda
  useEffect(() => {
    const ob = new MutationObserver(() => setPal(lerPaletaPlanta()));
    ob.observe(document.documentElement, { attributes: true, attributeFilter: ["data-tema", "class", "style"] });
    return () => ob.disconnect();
  }, []);
  const { camera, invalidate, gl, size } = useThree();
  const anim = useRef<Animacao | null>(null);
  const controles = useControles(props.camada, () => { anim.current = null; });

  const limites = useMemo(() => {
    let x1 = Infinity, x2 = -Infinity, z1 = Infinity, z2 = -Infinity;
    // vista geral: a fábrica inteira (todos os prédios e o ponto "Outros"); com um prédio escolhido, ele e os seus anexos
    const alvo = props.galpao ? predios.filter((p) => p.galpao === props.galpao || p.membroDe === props.galpao) : predios;
    for (const p of alvo.length ? alvo : predios) {
      const lx = (p.rotacao % 180 ? p.profundidade : p.largura) / 2, lz = (p.rotacao % 180 ? p.largura : p.profundidade) / 2;
      x1 = Math.min(x1, p.x - lx); x2 = Math.max(x2, p.x + lx); z1 = Math.min(z1, p.z - lz); z2 = Math.max(z2, p.z + lz);
    }
    if (!Number.isFinite(x1)) return { cx: 0, cz: 0, tam: 40, lx: 40, lz: 40 };
    return { cx: (x1 + x2) / 2, cz: (z1 + z2) / 2, tam: Math.max(x2 - x1, z2 - z1, 20), lx: Math.max(x2 - x1, 10), lz: Math.max(z2 - z1, 10) };
  }, [predios, props.galpao]);

  /** Leva a câmera (posição e alvo) com a animação curta do site (320 ms, desacelerando); "reduzir movimento" nem chega aqui (2D). */
  function voar(alvo: Vector3, posicao: Vector3) {
    anim.current = { t0: performance.now(), de: [controles.target.clone(), camera.position.clone()], para: [alvo, posicao] };
    invalidate();
  }

  const direcao = () => camera.position.clone().sub(controles.target).normalize();
  const distancia = () => camera.position.distanceTo(controles.target);
  /**
   * Distância para caber um retângulo da planta (largura × profundidade) na tela: o círculo que o contém precisa caber no menor
   * dos dois ângulos de visão (vertical e horizontal, pela proporção do quadro), com uma folga para os cartões e os botões.
   */
  const caber = (lx: number, lz: number = lx, dir: Vector3 = new Vector3(1, 1.05, 1).normalize()) => {
    // os 8 cantos da caixa (altura dos prédios) vistos da direção da câmera: a distância em que todos cabem no quadro
    const aspecto = size.width / Math.max(size.height, 1);
    const tv = Math.tan(rad(FOV) / 2), th = tv * aspecto;
    const direita = new Vector3().crossVectors(new Vector3(0, 1, 0), dir).normalize(), cima = new Vector3().crossVectors(dir, direita);
    let d = 10;
    const c = new Vector3();
    for (const x of [-lx / 2, lx / 2]) for (const z of [-lz / 2, lz / 2]) for (const y of [0, (satelite ? 12 : ALTURA_PISO + ALTURA_PAREDE) + 2]) {
      c.set(x, y, z);
      const prof = c.dot(dir);
      d = Math.max(d, prof + Math.abs(c.dot(direita)) / th, prof + Math.abs(c.dot(cima)) / tv);
    }
    return d * 1.06;
  };

  function vistaGeral(imediato = false) {
    // o alvo desce um pouco na tela (os cartões ficam por cima, no alto à esquerda)
    const alvo = new Vector3(limites.cx, 0, limites.cz - limites.lz * 0.04);
    const dir = new Vector3(1, 1.05, 1).normalize();
    const pos = alvo.clone().add(dir.multiplyScalar(caber(limites.lx, limites.lz)));
    if (imediato) {
      controles.target.copy(alvo);
      camera.position.copy(pos);
      controles.update();
      invalidate();
    } else voar(alvo, pos);
  }

  // primeira vista e troca de galpão: enquadra o que está na tela (zoom automático)
  const chaveVista = `${limites.cx}|${limites.cz}|${limites.lx}|${limites.lz}`;
  const primeira = useRef(true);
  useEffect(() => {
    vistaGeral(primeira.current);
    primeira.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveVista]);
  // o quadro mudou de tamanho antes de alguém mexer: reenquadra
  const mexeu = useRef(false);
  useEffect(() => { if (!mexeu.current && !selecionada) vistaGeral(true); }, [size.width, size.height]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const f = () => { mexeu.current = true; };
    controles.addEventListener("start", f);
    return () => controles.removeEventListener("start", f);
  }, [controles]);

  // área selecionada: a câmera vai até ela (com o painel aberto, o alvo anda para a direita)
  useEffect(() => {
    if (!selecionada) return;
    const ponto = selecionada.startsWith(PREFIXO_GRUPO) ? predios.find((p) => p.galpao === selecionada.slice(PREFIXO_GRUPO.length)) : null;
    const ilha = ponto ? { x: ponto.x, z: ponto.z, largura: 12, profundidade: 12 } : ilhas.find((i) => i.area === selecionada);
    if (!ilha) return;
    const dir = direcao();
    const dist = Math.max(caber(ilha.largura * 2.4, ilha.profundidade * 2.4, dir), 22);
    const alvo = new Vector3(ilha.x, 0, ilha.z);
    if (props.painelAberto) {
      const direita = new Vector3().crossVectors(dir, new Vector3(0, 1, 0)).normalize().multiplyScalar(-dist * 0.16);
      alvo.add(direita);
    }
    voar(alvo, alvo.clone().add(dir.multiplyScalar(dist)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selecionada]);

  // botões +, −, girar e vista geral
  useEffect(() => {
    if (!comando.n) return;
    mexeu.current = true;
    const alvo = controles.target.clone();
    const dir = direcao(), d = distancia();
    if (comando.tipo === "geral") return vistaGeral();
    if (comando.tipo === "mais") return voar(alvo, alvo.clone().add(dir.multiplyScalar(Math.max(d * 0.72, 12))));
    if (comando.tipo === "menos") return voar(alvo, alvo.clone().add(dir.multiplyScalar(Math.min(d * 1.38, 1500))));
    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), rad(45));
    voar(alvo, alvo.clone().add(dir.applyQuaternion(q).multiplyScalar(d)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [comando.n]);

  const clicar: Clique = (area) => (e) => {
    e.stopPropagation();
    if (e.delta > 6) return; // arrastou (moveu a planta), não clicou
    props.aoSelecionar(area);
  };
  useEffect(() => { document.body.style.cursor = sobre ? "pointer" : ""; return () => { document.body.style.cursor = ""; }; }, [sobre]);

  const maquinas = useMemo(() => ilhas.flatMap((ilha) => {
    const a = areas.get(ilha.area);
    if (!a) return [];
    const n = a.maquinas.length, cols = Math.max(1, Math.ceil(Math.sqrt(n))), linhas = Math.ceil(n / cols);
    // a ilha pode ter sido ampliada/reduzida para caber no prédio: as máquinas acompanham
    const base = tamanhoIlha(n);
    const esc = Math.max(0.3, Math.min(ilha.largura / base.largura, ilha.profundidade / base.profundidade));
    const elevar = ilha.area === selecionada ? ELEVAR_SEL : 0;
    return a.maquinas.map((m, i) => {
      const c = i % cols, l = Math.floor(i / cols);
      const lx = (c - (cols - 1) / 2) * ESPACO_MAQ * esc, lz = (l - (linhas - 1) / 2) * ESPACO_MAQ * esc;
      const r = rad(-ilha.rotacao);
      return { x: ilha.x + lx * Math.cos(r) + lz * Math.sin(r), z: ilha.z - lx * Math.sin(r) + lz * Math.cos(r), y: elevar, giro: r,
        forma: m.forma, alerta: m.alerta, foco: m.codigo === foco, area: ilha.area, esc };
    });
  }), [ilhas, areas, foco, selecionada]);

  const caixasFixas = useMemo(() => caixasDoCenario(predios, pal, !!satelite), [predios, pal, satelite]);
  const arvores = useMemo(() => arvoresDoContexto(), []);
  const pinos = useMemo(() => {
    const out: ItemPino[] = [];
    for (const ilha of ilhas) {
      const a = areas.get(ilha.area);
      if (a && a.quebras7d > 0) out.push({ x: ilha.x, y: ALTURA_PISO + ALTURA_ILHA + (ilha.area === selecionada ? ELEVAR_SEL : 0), z: ilha.z,
        esc: Math.min(2, Math.max(1, Math.min(ilha.largura, ilha.profundidade) / 12)), cor: pal.critico, area: ilha.area });
    }
    for (const p of predios.filter((x) => x.ponto)) {
      const chave = PREFIXO_GRUPO + p.galpao;
      out.push({ x: p.x, y: ALTURA_ILHA * 1.6, z: p.z, esc: 1.6, cor: pal.marca, area: areas.has(chave) ? chave : null });
    }
    return out;
  }, [ilhas, areas, predios, selecionada, pal]);

  // sombra: a luz é fixa, então o mapa só é refeito quando a cena muda (não a cada quadro do giro)
  useEffect(() => {
    // o renderizador é do three.js (fora do React): pedir a sombra nova é o jeito previsto com autoUpdate desligado
    // eslint-disable-next-line react-hooks/immutability
    gl.shadowMap.needsUpdate = true;
    invalidate();
  }, [gl, invalidate, ilhas, predios, maquinas, pinos, pal, limites, caixasFixas]);

  const t = CONTEXTO.terreno;
  const tamChao = Math.max(limites.tam * 3, t.x2 - t.x1 + 200, t.z2 - t.z1 + 200);
  const sombraTam = Math.max(limites.tam, (t.x2 - t.x1) / 2, (t.z2 - t.z1) / 2);

  return (
    <>
      <color attach="background" args={[pal.fundo]} />
      <hemisphereLight args={[pal.piso, pal.chao, 1.6]} />
      <directionalLight
        position={[limites.cx + sombraTam * 0.6, sombraTam * 1.2 + 30, limites.cz + sombraTam * 0.3]}
        intensity={1.5} color={pal.piso} castShadow
        shadow-mapSize={[1024, 1024]} shadow-bias={-0.0008} shadow-normalBias={0.04}
        shadow-camera-left={-sombraTam} shadow-camera-right={sombraTam} shadow-camera-top={sombraTam} shadow-camera-bottom={-sombraTam}
        shadow-camera-far={sombraTam * 4 + 200}
        target-position={[limites.cx, 0, limites.cz]}
      />
      {/* chão: o estilizado até a imagem de satélite chegar (e sempre na maquete) */}
      {!satPronto && (
        <mesh rotation-x={-Math.PI / 2} position={[limites.cx, -0.04, limites.cz]} receiveShadow raycast={SEM_RAIO}>
          <planeGeometry args={[tamChao, tamChao]} />
          <meshStandardMaterial color={pal.chao} />
        </mesh>
      )}
      {satelite && <ChaoSatelite geo={satelite} predios={predios} aoEstado={mudouEstadoSat} />}
      {!satelite && <Arvores pontos={arvores} pal={pal} />}
      <Caixas itens={caixasFixas.solidas} />
      {caixasFixas.vidro.length > 0 && <Caixas itens={caixasFixas.vidro} vidro />}

      {/* o ponto "Outros": disco no semáforo das áreas juntas, anel e pino */}
      {predios.filter((p) => p.ponto).map((p) => {
        const a = areas.get(PREFIXO_GRUPO + p.galpao);
        const chave = PREFIXO_GRUPO + p.galpao, sel = selecionada === chave;
        return (
          <group key={p.galpao} position={[p.x, 0, p.z]}>
            <mesh position-y={0.2} receiveShadow onClick={a ? clicar(chave) : undefined}
              onPointerOver={(e) => { if (!a) return; e.stopPropagation(); setSobre(() => chave); }} onPointerOut={() => setSobre((s) => (s === chave ? null : s))}>
              <cylinderGeometry args={[p.largura / 2, p.largura / 2, 0.4, 32]} />
              <meshStandardMaterial color={sel ? pal.selecao : a ? corSituacao(pal, a.situacao).fundo : pal.parede} />
            </mesh>
            <mesh position-y={0.42} rotation-x={-Math.PI / 2} raycast={SEM_RAIO}>
              <torusGeometry args={[p.largura / 2, 0.22, 8, 40]} />
              <meshStandardMaterial color={a ? corSituacao(pal, a.situacao).forte : pal.paredeTopo} />
            </mesh>
          </group>
        );
      })}

      <Ilhas ilhas={ilhas} areas={areas} pal={pal} selecionada={selecionada} sobre={sobre} setSobre={setSobre} clicar={clicar} />
      <Pinos itens={pinos} clicar={clicar} />
      {/* antes dos rótulos: a câmera anda primeiro e os rótulos já saem no lugar do mesmo quadro */}
      <Voo animRef={anim} controles={controles} />
      <Rotulos rotulos={props.rotulos} mapa={props.mapa} />
      <Maquinas itens={maquinas} pal={pal} clicar={clicar} />
    </>
  );
}

type Animacao = { t0: number; de: [Vector3, Vector3]; para: [Vector3, Vector3] };
/** Anda a câmera de um voo em curso (um passo por quadro, com a curva de entrada do site). */
function Voo({ animRef, controles }: { animRef: MutableRefObject<Animacao | null>; controles: OrbitControls }) {
  const { camera, invalidate } = useThree();
  useFrame(() => {
    const a = animRef.current;
    if (!a) return;
    const t = Math.min(1, (performance.now() - a.t0) / DURACAO.lenta);
    const k = bezier(CURVA.entrar, t);
    controles.target.lerpVectors(a.de[0], a.para[0], k);
    camera.position.lerpVectors(a.de[1], a.para[1], k);
    controles.update();
    if (t < 1) invalidate(); else animRef.current = null;
  });
  return null;
}

/** Quanto a ilha selecionada sobe (destaque, junto com o contorno no celeste do foco). */
const ELEVAR_SEL = 0.35;

/** Árvores (enfeite, sem sorteio): os bosques preenchidos e uma fileira junto da cerca do terreno. */
function arvoresDoContexto(): [number, number][] {
  const out: [number, number][] = [];
  for (const b of CONTEXTO.bosques)
    for (let x = b.x1 + 3; x <= b.x2 - 3; x += 5) for (let z = b.z1 + 3; z <= b.z2 - 3; z += 5) out.push([x + ((z * 7) % 3) - 1, z + ((x * 3) % 2)]);
  const t = CONTEXTO.terreno;
  for (let x = t.x1 + 4; x <= t.x2 - 4; x += 9) out.push([x, t.z1 + 3]);
  for (let z = t.z1 + 12; z <= t.z2 - 16; z += 9) out.push([t.x1 + 3, z], [t.x2 - 3, z]);
  return out;
}

// ----------------------------------------------------------------------------
// Caixas fixas (prédios, cerca, vias): uma InstancedMesh de cubo unitário, cor por instância
// ----------------------------------------------------------------------------
interface ItemCaixa { x: number; y: number; z: number; lx: number; ly: number; lz: number; giro: number; cor: string }
const CUBO = new BoxGeometry(1, 1, 1);

/**
 * Todas as caixas do cenário: terreno, cerca e vias (CONTEXTO) e, por prédio, calçada, piso, paredes e a faixa no verde de marca.
 * Com o satélite: só os prédios, com a altura real — paredes translúcidas (`vidro`) e a faixa de marca no alto (a foto já mostra
 * terreno, vias e telhados).
 */
function caixasDoCenario(predios: Predio[], pal: PaletaPlanta, satelite = false): { solidas: ItemCaixa[]; vidro: ItemCaixa[] } {
  const out: ItemCaixa[] = [], vidro: ItemCaixa[] = [];
  if (satelite) {
    for (const p of predios.filter((x) => !x.ponto)) {
      const w = p.largura, d = p.profundidade, giro = rad(-p.rotacao), h = alturaDoPredio(p);
      const local = (lista: ItemCaixa[], lx: number, ly: number, lz: number, sx: number, sy: number, sz: number, cor: string) => {
        const [x, z] = noMundo(p.x, p.z, lx, lz, p.rotacao);
        lista.push({ x, y: ly, z, lx: sx, ly: sy, lz: sz, giro, cor });
      };
      for (const [x, z, lx, lz] of [[0, -d / 2, w, ESPESSURA], [0, d / 2, w, ESPESSURA], [-w / 2, 0, ESPESSURA, d], [w / 2, 0, ESPESSURA, d]] as const) {
        local(vidro, x, h / 2, z, lx, h, lz, p.hibernado ? pal.parede : pal.piso);
        local(out, x, h + 0.2, z, lx + 0.04, 0.4, lz + 0.04, p.apoio || p.hibernado ? pal.paredeTopo : pal.marca);
      }
    }
    return { solidas: out, vidro };
  }
  const faixa = (x1: number, z1: number, x2: number, z2: number, cor: string, y = 0.03, altura = 0.04) =>
    out.push({ x: (x1 + x2) / 2, y: y + altura / 2, z: (z1 + z2) / 2, lx: x2 - x1, ly: altura, lz: z2 - z1, giro: 0, cor });
  const t = CONTEXTO.terreno, e = 0.25, h = 0.9;
  faixa(t.x1, t.z1, t.x2, t.z2, pal.fundo, 0, 0.02);
  faixa(t.x1, t.z1, t.x2, t.z1 + e, pal.maquinaEscura, 0, h);
  faixa(t.x1, t.z2 - e, t.x2, t.z2, pal.maquinaEscura, 0, h);
  faixa(t.x1, t.z1, t.x1 + e, t.z2, pal.maquinaEscura, 0, h);
  faixa(t.x2 - e, t.z1, t.x2, t.z2, pal.maquinaEscura, 0, h);
  for (const v of CONTEXTO.vias) {
    faixa(v.x1, v.z1, v.x2, v.z2, v.principal ? pal.maquinaDetalhe : pal.paredeTopo);
    if (v.principal) faixa(v.x1, (v.z1 + v.z2) / 2 - 0.25, v.x2, (v.z1 + v.z2) / 2 + 0.25, pal.piso, 0.07, 0.02);
  }
  for (const p of predios.filter((x) => !x.ponto)) {
    const w = p.largura, d = p.profundidade, giro = rad(-p.rotacao);
    const local = (lx: number, ly: number, lz: number, sx: number, sy: number, sz: number, cor: string) => {
      const [x, z] = noMundo(p.x, p.z, lx, lz, p.rotacao);
      out.push({ x, y: ly, z, lx: sx, ly: sy, lz: sz, giro, cor });
    };
    local(0, 0.02, 0, w + 6, 0.04, d + 6, pal.piso); // calçada
    local(0, ALTURA_PISO / 2, 0, w, ALTURA_PISO, d, p.hibernado ? pal.chao : pal.parede); // piso
    for (const [x, z, lx, lz] of [[0, -d / 2, w, ESPESSURA], [0, d / 2, w, ESPESSURA], [-w / 2, 0, ESPESSURA, d], [w / 2, 0, ESPESSURA, d]] as const) {
      local(x, ALTURA_PISO + ALTURA_PAREDE / 2, z, lx, ALTURA_PAREDE, lz, p.hibernado ? pal.parede : pal.piso);
      // faixa no verde de marca no alto da parede (o azul do vídeo)
      local(x, ALTURA_PISO + ALTURA_PAREDE + 0.18, z, lx + 0.02, 0.36, lz + 0.02, p.apoio || p.hibernado ? pal.paredeTopo : pal.marca);
    }
  }
  return { solidas: out, vidro };
}

/** Paredes translúcidas da vista de satélite: as áreas e as máquinas aparecem através delas. */
const OPACIDADE_VIDRO = 0.3;

function Caixas({ itens, vidro = false }: { itens: ItemCaixa[]; vidro?: boolean }) {
  const ref = useRef<InstancedMesh>(null);
  const mat = useMemo(() => (vidro ? new MeshStandardMaterial({ transparent: true, opacity: OPACIDADE_VIDRO, depthWrite: false }) : new MeshStandardMaterial()), [vidro]);
  useEffect(() => () => mat.dispose(), [mat]);
  const { invalidate } = useThree();
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new Matrix4(), q = new Quaternion(), eixo = new Vector3(0, 1, 0), pos = new Vector3(), esc = new Vector3(), cor = new Color();
    itens.forEach((c, i) => {
      mesh.setMatrixAt(i, m.compose(pos.set(c.x, c.y, c.z), q.setFromAxisAngle(eixo, c.giro), esc.set(c.lx, c.ly, c.lz)));
      mesh.setColorAt(i, cor.set(c.cor));
    });
    mesh.count = itens.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    invalidate();
  }, [itens, invalidate]);
  return <instancedMesh key={itens.length} ref={ref} args={[CUBO, mat, Math.max(itens.length, 1)]} castShadow={!vidro} receiveShadow={!vidro} raycast={SEM_RAIO} />;
}

// ----------------------------------------------------------------------------
// Ilhas (áreas): contorno na cor forte do semáforo e piso no fundo, duas InstancedMesh para todas
// ----------------------------------------------------------------------------
function Ilhas({ ilhas, areas, pal, selecionada, sobre, setSobre, clicar }: { ilhas: Posicao[]; areas: Map<string, AreaResumo>; pal: PaletaPlanta;
  selecionada: string | null; sobre: string | null; setSobre: (f: (s: string | null) => string | null) => void; clicar: Clique }) {
  const lista = useMemo(() => ilhas.filter((i) => areas.has(i.area)), [ilhas, areas]);
  const contorno = useRef<InstancedMesh>(null), piso = useRef<InstancedMesh>(null);
  const mats = useMemo(() => [new MeshStandardMaterial(), new MeshStandardMaterial()], []);
  useEffect(() => () => mats.forEach((m) => m.dispose()), [mats]);
  const { invalidate } = useThree();
  useLayoutEffect(() => {
    const c = contorno.current, p = piso.current;
    if (!c || !p) return;
    const m = new Matrix4(), q = new Quaternion(), eixo = new Vector3(0, 1, 0), pos = new Vector3(), esc = new Vector3();
    const cor = new Color(), forte = new Color();
    lista.forEach((ilha, i) => {
      const a = areas.get(ilha.area)!;
      const s = corSituacao(pal, a.situacao);
      const sel = selecionada === ilha.area, por = sobre === ilha.area;
      const borda = sel ? BORDA.sel : por ? BORDA.sobre : BORDA.normal;
      const y = ALTURA_PISO + (sel ? ELEVAR_SEL : 0);
      q.setFromAxisAngle(eixo, rad(-ilha.rotacao));
      c.setMatrixAt(i, m.compose(pos.set(ilha.x, y + (ALTURA_ILHA - 0.04) / 2 - 0.02, ilha.z), q, esc.set(ilha.largura + 2 * borda, ALTURA_ILHA - 0.04, ilha.profundidade + 2 * borda)));
      c.setColorAt(i, cor.set(sel ? pal.selecao : por ? pal.marca : s.forte));
      p.setMatrixAt(i, m.compose(pos.set(ilha.x, y + ALTURA_ILHA / 2, ilha.z), q, esc.set(ilha.largura, ALTURA_ILHA, ilha.profundidade)));
      // piso um pouco mais saturado que o fundo do selo (lê-se de longe), sem perder o tom claro do vídeo
      p.setColorAt(i, cor.set(s.fundo).lerp(forte.set(s.forte), a.situacao === "verde" ? 0.12 : 0.22));
    });
    for (const x of [c, p]) {
      x.count = lista.length;
      x.instanceMatrix.needsUpdate = true;
      if (x.instanceColor) x.instanceColor.needsUpdate = true;
      x.computeBoundingSphere();
    }
    invalidate();
  }, [lista, areas, pal, selecionada, sobre, invalidate]);
  const n = Math.max(lista.length, 1);
  const area = (e: ThreeEvent<PointerEvent | MouseEvent>) => (e.instanceId != null ? lista[e.instanceId]?.area ?? null : null);
  return (
    <>
      <instancedMesh key={`c${n}`} ref={contorno} args={[CUBO, mats[0], n]} receiveShadow raycast={SEM_RAIO} />
      <instancedMesh key={`p${n}`} ref={piso} args={[CUBO, mats[1], n]} receiveShadow
        onClick={(e) => { const a = area(e); if (a) clicar(a)(e); }}
        onPointerMove={(e) => { const a = area(e); if (!a) return; e.stopPropagation(); setSobre((s) => (s === a ? s : a)); }}
        onPointerOut={() => setSobre((s) => (s && lista.some((i) => i.area === s) ? null : s))} />
    </>
  );
}

// ----------------------------------------------------------------------------
// Pinos de alerta (quebra nos últimos 7 dias) e o do ponto "Outros": esfera, cone e miolo, três InstancedMesh
// ----------------------------------------------------------------------------
interface ItemPino { x: number; y: number; z: number; esc: number; cor: string; area: string | null }
const GEO_PINO = { cabeca: new SphereGeometry(0.7, 20, 16), ponta: new ConeGeometry(0.55, 1.3, 20), miolo: new SphereGeometry(0.28, 16, 12) };
const PARTES_PINO = [
  { geo: GEO_PINO.cabeca, y: 2.3, giro: 0, miolo: false },
  { geo: GEO_PINO.ponta, y: 1.35, giro: Math.PI, miolo: false },
  { geo: GEO_PINO.miolo, y: 2.3, giro: 0, miolo: true },
];

function Pinos({ itens, clicar }: { itens: ItemPino[]; clicar: Clique }) {
  return <>{PARTES_PINO.map((parte, k) => <PartePino key={`${k}-${itens.length}`} parte={parte} itens={itens} clicar={clicar} />)}</>;
}

function PartePino({ parte, itens, clicar }: { parte: (typeof PARTES_PINO)[number]; itens: ItemPino[]; clicar: Clique }) {
  const ref = useRef<InstancedMesh>(null);
  const mat = useMemo(() => new MeshStandardMaterial(), []);
  useEffect(() => () => mat.dispose(), [mat]);
  const { invalidate } = useThree();
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new Matrix4(), q = new Quaternion().setFromEuler(new Euler(parte.giro, 0, 0)), pos = new Vector3(), esc = new Vector3(), cor = new Color();
    const branco = getComputedStyle(document.documentElement).getPropertyValue("--superficie").trim() || "white";
    itens.forEach((p, i) => {
      mesh.setMatrixAt(i, m.compose(pos.set(p.x, p.y + parte.y * p.esc, p.z), q, esc.setScalar(p.esc)));
      mesh.setColorAt(i, cor.set(parte.miolo ? branco : p.cor));
    });
    mesh.count = itens.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    invalidate();
  }, [itens, parte, invalidate]);
  return (
    <instancedMesh ref={ref} args={[parte.geo, mat, Math.max(itens.length, 1)]} castShadow={!parte.miolo} raycast={parte.miolo ? SEM_RAIO : undefined}
      onClick={(e) => { const a = e.instanceId != null ? itens[e.instanceId]?.area : null; if (a) clicar(a)(e); }} />
  );
}

// ----------------------------------------------------------------------------
// Máquinas low-poly (InstancedMesh: uma malha por peça de cada forma)
// ----------------------------------------------------------------------------
type CorParte = "corpo" | "base" | "acento" | "detalhe";
interface Parte { geo: () => BufferGeometry; pos: [number, number, number]; giro?: [number, number, number]; cor: CorParte }

const caixa = (x: number, y: number, z: number) => () => new BoxGeometry(x, y, z);
const cilindro = (r: number, h: number) => () => new CylinderGeometry(r, r, h, 14);
const FORMAS: Record<Forma, Parte[]> = {
  prensa: [
    { geo: caixa(1.7, 0.4, 1.5), pos: [0, 0.2, 0], cor: "base" },
    { geo: caixa(1.2, 1.9, 1.0), pos: [0, 1.35, 0], cor: "corpo" },
    { geo: caixa(1.5, 0.4, 1.3), pos: [0, 2.5, 0], cor: "acento" },
  ],
  injetora: [
    { geo: caixa(2.2, 0.3, 1.0), pos: [0, 0.15, 0], cor: "base" },
    { geo: caixa(2.0, 0.85, 0.85), pos: [0, 0.72, 0], cor: "corpo" },
    { geo: cilindro(0.32, 0.8), pos: [0.65, 1.55, 0], cor: "acento" },
    { geo: caixa(0.5, 0.5, 0.5), pos: [-0.7, 1.4, 0], cor: "detalhe" },
  ],
  esteira: [
    { geo: caixa(2.3, 0.55, 0.8), pos: [0, 0.28, 0], cor: "base" },
    { geo: caixa(2.4, 0.12, 0.9), pos: [0, 0.62, 0], cor: "detalhe" },
    { geo: caixa(0.5, 0.45, 0.5), pos: [-0.6, 0.9, 0], cor: "acento" },
    { geo: caixa(0.5, 0.45, 0.5), pos: [0.5, 0.9, 0], cor: "corpo" },
  ],
  tanque: [
    { geo: caixa(1.6, 0.25, 1.6), pos: [0, 0.12, 0], cor: "base" },
    { geo: cilindro(0.7, 1.7), pos: [0, 1.1, 0], cor: "corpo" },
    { geo: cilindro(0.74, 0.18), pos: [0, 2.0, 0], cor: "acento" },
  ],
  robo: [
    { geo: cilindro(0.55, 0.4), pos: [0, 0.2, 0], cor: "base" },
    { geo: caixa(0.32, 1.4, 0.32), pos: [0.15, 1.05, 0], giro: [0, 0, -0.35], cor: "acento" },
    { geo: caixa(0.9, 0.3, 0.3), pos: [0.65, 1.75, 0], giro: [0, 0, -0.2], cor: "corpo" },
  ],
  caixa: [
    { geo: caixa(1.5, 1.15, 1.25), pos: [0, 0.58, 0], cor: "corpo" },
    { geo: caixa(1.55, 0.18, 1.3), pos: [0, 1.24, 0], cor: "acento" },
    { geo: caixa(0.45, 0.6, 0.08), pos: [0.35, 0.6, 0.66], cor: "detalhe" },
  ],
};

interface ItemMaquina { x: number; y: number; z: number; giro: number; forma: Forma; alerta: boolean; foco: boolean; area: string; esc: number }

function Maquinas({ itens, pal, clicar }: { itens: ItemMaquina[]; pal: PaletaPlanta; clicar: Clique }) {
  const porForma = useMemo(() => {
    const m = new Map<Forma, ItemMaquina[]>();
    for (const i of itens) (m.get(i.forma) ?? m.set(i.forma, []).get(i.forma)!).push(i);
    return m;
  }, [itens]);
  // um material para todas as peças (a cor vem por instância)
  const mat = useMemo(() => new MeshStandardMaterial(), []);
  useEffect(() => () => mat.dispose(), [mat]);
  return (
    <>
      {[...porForma].flatMap(([forma, lista]) => FORMAS[forma].map((parte, k) => (
        <ParteInstanciada key={`${forma}-${k}-${lista.length}`} parte={parte} itens={lista} pal={pal} mat={mat} clicar={clicar} />
      )))}
    </>
  );
}

function ParteInstanciada({ parte, itens, pal, mat, clicar }: { parte: Parte; itens: ItemMaquina[]; pal: PaletaPlanta; mat: MeshStandardMaterial; clicar: Clique }) {
  const ref = useRef<InstancedMesh>(null);
  const geo = useMemo(() => parte.geo(), [parte]);
  useEffect(() => () => geo.dispose(), [geo]);
  const { invalidate } = useThree();
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const local = new Matrix4().compose(new Vector3(...parte.pos), new Quaternion().setFromEuler(new Euler(...(parte.giro ?? [0, 0, 0]))), new Vector3(1, 1, 1));
    const m = new Matrix4(), cor = new Color(), pos = new Vector3(), q = new Quaternion(), eixo = new Vector3(0, 1, 0), esc = new Vector3();
    itens.forEach((it, i) => {
      m.compose(pos.set(it.x, ALTURA_PISO + ALTURA_ILHA + it.y, it.z), q.setFromAxisAngle(eixo, it.giro), esc.setScalar(it.esc));
      mesh.setMatrixAt(i, m.multiply(local));
      const chave = parte.cor === "acento" ? (it.alerta ? pal.critico : pal.marca)
        : parte.cor === "corpo" ? (it.foco ? pal.selecao : pal.maquina)
        : parte.cor === "base" ? pal.maquinaEscura : pal.maquinaDetalhe;
      mesh.setColorAt(i, cor.set(chave));
    });
    mesh.count = itens.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    invalidate();
  }, [itens, parte, pal, invalidate]);
  return (
    <instancedMesh ref={ref} args={[geo, mat, Math.max(itens.length, 1)]} castShadow receiveShadow
      onClick={(e) => { if (e.instanceId != null && itens[e.instanceId]) clicar(itens[e.instanceId].area)(e); }} />
  );
}

function Arvores({ pontos, pal }: { pontos: [number, number][]; pal: PaletaPlanta }) {
  const copa = useRef<InstancedMesh>(null), tronco = useRef<InstancedMesh>(null);
  const geoCopa = useMemo(() => new ConeGeometry(1.1, 2.4, 8), []), geoTronco = useMemo(() => new CylinderGeometry(0.18, 0.18, 0.9, 6), []);
  useEffect(() => () => { geoCopa.dispose(); geoTronco.dispose(); }, [geoCopa, geoTronco]);
  useLayoutEffect(() => {
    const m = new Matrix4();
    pontos.forEach(([x, z], i) => {
      copa.current?.setMatrixAt(i, m.makeTranslation(x, 2.0, z));
      tronco.current?.setMatrixAt(i, m.makeTranslation(x, 0.45, z));
    });
    for (const r of [copa, tronco]) if (r.current) { r.current.count = pontos.length; r.current.instanceMatrix.needsUpdate = true; r.current.computeBoundingSphere(); }
  }, [pontos]);
  return (
    <>
      <instancedMesh ref={copa} args={[geoCopa, undefined, Math.max(pontos.length, 1)]} castShadow raycast={SEM_RAIO}>
        <meshStandardMaterial color={pal.arvore} flatShading />
      </instancedMesh>
      <instancedMesh ref={tronco} args={[geoTronco, undefined, Math.max(pontos.length, 1)]} raycast={SEM_RAIO}>
        <meshStandardMaterial color={pal.tronco} />
      </instancedMesh>
    </>
  );
}
