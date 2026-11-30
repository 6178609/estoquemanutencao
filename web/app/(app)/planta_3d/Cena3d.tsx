"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ComponentRef, MutableRefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import type { ThreeEvent } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { BoxGeometry, Color, CylinderGeometry, ConeGeometry, Euler, Matrix4, MOUSE, Quaternion, TOUCH, Vector3 } from "three";
import type { BufferGeometry, InstancedMesh } from "three";

import { CURVA, DURACAO } from "@/lib/movimento";
import { CONTEXTO, PREFIXO_GRUPO, tamanhoIlha, type Posicao, type Predio, type Retangulo } from "@/lib/planta3d/layout";
import { corSituacao, lerPaletaPlanta, type PaletaPlanta } from "@/lib/planta3d/paleta";
import type { AreaResumo, Forma } from "@/lib/planta3d/regras";

/**
 * Cena 3D da planta (three.js via @react-three/fiber, carregada só no cliente e só nesta aba). Visual isométrico claro
 * como o vídeo de referência, com a paleta do site (lib/planta3d/paleta.ts, lida dos tokens CSS): prédios baixos com a
 * faixa no verde de marca, ilhas na cor do semáforo, máquinas low-poly instanciadas e pino de alerta nas áreas com quebra
 * nos últimos 7 dias. Quadro só sob demanda (frameloop "demand"): parada, não gasta bateria.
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
  aoPerderContexto: () => void;
}

const FOV = 28;
const ALTURA_PISO = 0.3, ALTURA_PAREDE = 1.8, ESPESSURA = 0.35, ALTURA_ILHA = 0.28, ESPACO_MAQ = 2.6;
const rad = (g: number) => (g * Math.PI) / 180;

/** Rótulo sobre a cena (DOM por cima do canvas, posicionado a cada quadro pela projeção do ponto 3D). */
interface Rotulo { id: string; x: number; y: number; z: number; texto: string; apoio?: string; tipo: "predio" | "ilha" }
type MapaRotulos = MutableRefObject<Map<string, HTMLDivElement | null>>;

/** Ponto do prédio/ilha girado: (lx, lz) no sistema local → planta. */
function noMundo(cx: number, cz: number, lx: number, lz: number, graus: number): [number, number] {
  const r = rad(-graus);
  return [cx + lx * Math.cos(r) + lz * Math.sin(r), cz - lx * Math.sin(r) + lz * Math.cos(r)];
}

export function Cena3d(props: Props) {
  const [sobre, setSobre] = useState<string | null>(null);
  const mapa = useRef(new Map<string, HTMLDivElement | null>());
  // rótulos: os prédios (fora os de apoio) e a área escolhida ou sob o mouse — DOM comum, sem portal dentro do canvas
  const rotulos = useMemo<Rotulo[]>(() => {
    const out: Rotulo[] = props.predios.filter((p) => !p.apoio && !p.membroDe).map((p) => {
      if (p.ponto) {
        const n = props.areas.get(PREFIXO_GRUPO + p.galpao);
        return { id: `p:${p.galpao}`, x: p.x, y: 7.2, z: p.z, texto: p.nome, apoio: n ? `${n.galpao}` : "nenhuma área", tipo: "ilha" as const };
      }
      const [x, z] = noMundo(p.x, p.z, -p.largura / 2 + 1, -p.profundidade / 2, p.rotacao);
      return { id: `p:${p.galpao}`, x, y: ALTURA_PISO + ALTURA_PAREDE + 1.6, z, texto: p.nome, tipo: "predio" as const };
    });
    for (const nome of new Set([props.selecionada, sobre].filter((x): x is string => !!x))) {
      const i = props.ilhas.find((x) => x.area === nome), a = props.areas.get(nome);
      if (!i || !a) continue;
      const [x, z] = noMundo(i.x, i.z, 0, -i.profundidade / 2, i.rotacao);
      out.push({ id: `i:${nome}`, x, y: 3.4, z, texto: a.nome, apoio: a.outras > 0 ? `+${a.outras} máq.` : undefined, tipo: "ilha" });
    }
    return out;
  }, [props.predios, props.ilhas, props.areas, props.selecionada, sobre]);
  return (
    <div style={{ position: "absolute", inset: 0 }}>
      <Canvas
        shadows
        frameloop="demand"
        dpr={[1, 2]}
        camera={{ position: [80, 70, 80], fov: FOV, near: 0.5, far: 4000 }}
        gl={{ antialias: true }}
        style={{ position: "absolute", inset: 0 }}
        aria-label="Planta 3D da fábrica"
        onCreated={({ gl }) => {
          gl.domElement.addEventListener("webglcontextlost", (e) => {
            e.preventDefault();
            props.aoPerderContexto();
          });
        }}
      >
        <Conteudo {...props} sobre={sobre} setSobre={setSobre} rotulos={rotulos} mapa={mapa} />
      </Canvas>
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        {rotulos.map((r) => (
          <div key={r.id} ref={(el) => { mapa.current.set(r.id, el); }} className="absolute left-0 top-0 will-change-transform"
            style={{ transform: "translate(-9999px, -9999px)", zIndex: r.tipo === "ilha" ? 2 : 1 }}>
            <div className={r.tipo === "ilha" ? "-translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-lg border border-borda bg-superficie px-2 py-1 text-[11.5px] font-semibold text-texto shadow-[var(--sombra-1)]"
              : "flex -translate-y-full items-center gap-1.5 whitespace-nowrap rounded-lg bg-superficie px-2 py-1 text-[12px] font-semibold text-texto shadow-[var(--sombra-1)]"}>
              {r.tipo === "predio" && <span className="inline-block size-2 rounded-sm" style={{ background: "var(--tinta)" }} />}
              {r.texto}{r.apoio && <span className="font-normal text-texto-3"> · {r.apoio}</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Põe cada rótulo no ponto da tela onde o seu ponto 3D aparece (roda a cada quadro desenhado). */
function Rotulos({ rotulos, mapa }: { rotulos: Rotulo[]; mapa: MapaRotulos }) {
  const { camera, size, invalidate } = useThree();
  useEffect(() => { invalidate(); }, [rotulos, invalidate]);
  const v = useMemo(() => new Vector3(), []);
  useFrame(() => {
    for (const r of rotulos) {
      const el = mapa.current.get(r.id);
      if (!el) continue;
      v.set(r.x, r.y, r.z).project(camera);
      const fora = v.z > 1 || v.x < -1.2 || v.x > 1.2 || v.y < -1.2 || v.y > 1.2;
      el.style.transform = fora ? "translate(-9999px, -9999px)" : `translate(${((v.x + 1) / 2) * size.width}px, ${((1 - v.y) / 2) * size.height}px)`;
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

type Controles = ComponentRef<typeof OrbitControls>;

function Conteudo(props: Props & { sobre: string | null; setSobre: (f: (s: string | null) => string | null) => void; rotulos: Rotulo[]; mapa: MapaRotulos }) {
  const { sobre, setSobre } = props;
  const { predios, ilhas, areas, selecionada, foco, comando } = props;
  const [pal, setPal] = useState<PaletaPlanta>(() => lerPaletaPlanta());
  // tema do site (se um dia houver escuro): relê os tokens quando data-tema muda
  useEffect(() => {
    const ob = new MutationObserver(() => setPal(lerPaletaPlanta()));
    ob.observe(document.documentElement, { attributes: true, attributeFilter: ["data-tema", "class", "style"] });
    return () => ob.disconnect();
  }, []);
  const controles = useRef<Controles>(null);
  const { camera, invalidate } = useThree();
  const anim = useRef<{ t0: number; de: [Vector3, Vector3]; para: [Vector3, Vector3] } | null>(null);

  const limites = useMemo(() => {
    let x1 = Infinity, x2 = -Infinity, z1 = Infinity, z2 = -Infinity;
    // vista geral: os prédios com áreas (ou o galpão escolhido); sem nenhum, todos os que não são de apoio
    const comIlha = new Set(ilhas.map((i) => i.galpao));
    const alvo = props.galpao ? predios.filter((p) => p.galpao === props.galpao)
      : predios.filter((p) => comIlha.has(p.galpao)).length ? predios.filter((p) => comIlha.has(p.galpao)) : predios.filter((p) => !p.apoio);
    for (const p of alvo.length ? alvo : predios) {
      const lx = (p.rotacao % 180 ? p.profundidade : p.largura) / 2, lz = (p.rotacao % 180 ? p.largura : p.profundidade) / 2;
      x1 = Math.min(x1, p.x - lx); x2 = Math.max(x2, p.x + lx); z1 = Math.min(z1, p.z - lz); z2 = Math.max(z2, p.z + lz);
    }
    if (!Number.isFinite(x1)) return { cx: 0, cz: 0, tam: 40 };
    return { cx: (x1 + x2) / 2, cz: (z1 + z2) / 2, tam: Math.max(x2 - x1, z2 - z1, 20) };
  }, [predios, ilhas, props.galpao]);

  /** Leva a câmera (posição e alvo) com a animação curta do site (320 ms, desacelerando). */
  function voar(alvo: Vector3, posicao: Vector3) {
    const c = controles.current;
    if (!c) return;
    anim.current = { t0: performance.now(), de: [c.target.clone(), camera.position.clone()], para: [alvo, posicao] };
    invalidate();
  }
  useFrame(() => {
    const a = anim.current, c = controles.current;
    if (!a || !c) return;
    const t = Math.min(1, (performance.now() - a.t0) / DURACAO.lenta);
    const k = bezier(CURVA.entrar, t);
    c.target.lerpVectors(a.de[0], a.para[0], k);
    camera.position.lerpVectors(a.de[1], a.para[1], k);
    c.update();
    if (t < 1) invalidate(); else anim.current = null;
  });

  const direcao = () => {
    const c = controles.current;
    return c ? camera.position.clone().sub(c.target).normalize() : new Vector3(1, 1, 1).normalize();
  };
  const distancia = () => (controles.current ? camera.position.distanceTo(controles.current.target) : 100);
  /** Distância para caber um tamanho na tela (fov vertical, com folga). */
  const caber = (tam: number) => (tam * 0.72) / Math.tan(rad(FOV / 2));

  function vistaGeral(imediato = false) {
    const alvo = new Vector3(limites.cx, 0, limites.cz);
    const dir = new Vector3(1, 1.05, 1).normalize();
    const pos = alvo.clone().add(dir.multiplyScalar(caber(limites.tam)));
    if (imediato && controles.current) {
      controles.current.target.copy(alvo);
      camera.position.copy(pos);
      controles.current.update();
      invalidate();
    } else voar(alvo, pos);
  }

  // primeira vista e troca de galpão: a vista geral do que está na tela
  const chaveVista = `${limites.cx}|${limites.cz}|${limites.tam}`;
  const primeira = useRef(true);
  useEffect(() => {
    vistaGeral(primeira.current);
    primeira.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveVista]);

  // área selecionada: a câmera vai até ela (com o painel aberto, o alvo anda para a direita)
  useEffect(() => {
    if (!selecionada) return;
    const ponto = selecionada.startsWith(PREFIXO_GRUPO) ? predios.find((p) => p.galpao === selecionada.slice(PREFIXO_GRUPO.length)) : null;
    const ilha = ponto ? { x: ponto.x, z: ponto.z, largura: 12, profundidade: 12 } : ilhas.find((i) => i.area === selecionada);
    if (!ilha) return;
    const dist = Math.max(caber(Math.max(ilha.largura, ilha.profundidade) * 2.2), 22);
    const dir = direcao();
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
    if (!comando.n || !controles.current) return;
    const alvo = controles.current.target.clone();
    const dir = direcao(), d = distancia();
    if (comando.tipo === "geral") return vistaGeral();
    if (comando.tipo === "mais") return voar(alvo, alvo.clone().add(dir.multiplyScalar(Math.max(d * 0.72, 12))));
    if (comando.tipo === "menos") return voar(alvo, alvo.clone().add(dir.multiplyScalar(Math.min(d * 1.38, 1500))));
    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), rad(45));
    voar(alvo, alvo.clone().add(dir.applyQuaternion(q).multiplyScalar(d)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [comando.n]);

  const clicar = (area: string) => (e: ThreeEvent<MouseEvent>) => {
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
    return a.maquinas.map((m, i) => {
      const c = i % cols, l = Math.floor(i / cols);
      const lx = (c - (cols - 1) / 2) * ESPACO_MAQ * esc, lz = (l - (linhas - 1) / 2) * ESPACO_MAQ * esc;
      const r = rad(-ilha.rotacao);
      return { x: ilha.x + lx * Math.cos(r) + lz * Math.sin(r), z: ilha.z - lx * Math.sin(r) + lz * Math.cos(r), giro: r,
        forma: m.forma, alerta: m.alerta, foco: m.codigo === foco, area: ilha.area, esc };
    });
  }), [ilhas, areas, foco]);

  const t = CONTEXTO.terreno;
  const tamChao = Math.max(limites.tam * 3, t.x2 - t.x1 + 200, t.z2 - t.z1 + 200);
  const arvores = useMemo(() => arvoresDoContexto(), []);

  return (
    <>
      <color attach="background" args={[pal.fundo]} />
      <hemisphereLight args={[pal.piso, pal.chao, 1.6]} />
      <directionalLight
        position={[limites.cx + limites.tam * 0.6, limites.tam * 1.2 + 30, limites.cz + limites.tam * 0.3]}
        intensity={1.5} color={pal.piso} castShadow
        shadow-mapSize={[2048, 2048]} shadow-bias={-0.0005}
        shadow-camera-left={-limites.tam} shadow-camera-right={limites.tam} shadow-camera-top={limites.tam} shadow-camera-bottom={-limites.tam}
        shadow-camera-far={limites.tam * 4 + 200}
        target-position={[limites.cx, 0, limites.cz]}
      />
      {/* chão */}
      <mesh rotation-x={-Math.PI / 2} position={[limites.cx, -0.01, limites.cz]} receiveShadow>
        <planeGeometry args={[tamChao, tamChao]} />
        <meshStandardMaterial color={pal.chao} />
      </mesh>
      <Arvores pontos={arvores} pal={pal} />
      <Contexto pal={pal} />

      {predios.filter((p) => !p.ponto).map((p) => <PredioMesh key={p.galpao} p={p} pal={pal} />)}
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
            <mesh position-y={0.42} rotation-x={-Math.PI / 2}>
              <torusGeometry args={[p.largura / 2, 0.22, 8, 40]} />
              <meshStandardMaterial color={a ? corSituacao(pal, a.situacao).forte : pal.paredeTopo} />
            </mesh>
            <group scale={1.6} onClick={a ? clicar(chave) : undefined}><Pino pal={{ ...pal, critico: pal.marca }} esc={1} /></group>
          </group>
        );
      })}

      {ilhas.map((ilha) => {
        const a = areas.get(ilha.area);
        if (!a) return null;
        const cor = corSituacao(pal, a.situacao);
        const sel = selecionada === ilha.area, por = sobre === ilha.area;
        return (
          <group key={ilha.area} position={[ilha.x, ALTURA_PISO, ilha.z]} rotation-y={rad(-ilha.rotacao)}>
            {/* contorno (cor forte do semáforo; seleção no celeste do foco) */}
            <mesh position-y={ALTURA_ILHA / 2 - 0.02} receiveShadow>
              <boxGeometry args={[ilha.largura + (sel ? 0.9 : 0.45), ALTURA_ILHA - 0.04, ilha.profundidade + (sel ? 0.9 : 0.45)]} />
              <meshStandardMaterial color={sel ? pal.selecao : por ? pal.marca : cor.forte} />
            </mesh>
            <mesh position-y={ALTURA_ILHA / 2} receiveShadow onClick={clicar(ilha.area)}
              onPointerOver={(e) => { e.stopPropagation(); setSobre(() => ilha.area); }} onPointerOut={() => setSobre((s) => (s === ilha.area ? null : s))}>
              <boxGeometry args={[ilha.largura, ALTURA_ILHA, ilha.profundidade]} />
              <meshStandardMaterial color={cor.fundo} />
            </mesh>
            {a.quebras7d > 0 && <Pino pal={pal} esc={Math.min(2, Math.max(1, Math.min(ilha.largura, ilha.profundidade) / 12))} />}
          </group>
        );
      })}

      <Rotulos rotulos={props.rotulos} mapa={props.mapa} />
      <Maquinas itens={maquinas} pal={pal} aoClicar={(area, e) => clicar(area)(e)} />

      <OrbitControls
        ref={controles}
        makeDefault
        enableDamping={false}
        screenSpacePanning={false}
        minPolarAngle={0.35}
        maxPolarAngle={1.2}
        minDistance={10}
        maxDistance={1500}
        mouseButtons={{ LEFT: MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.ROTATE }}
        touches={{ ONE: TOUCH.PAN, TWO: TOUCH.DOLLY_ROTATE }}
        onStart={() => { anim.current = null; }}
      />
    </>
  );
}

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

/** Faixa no chão (via, cerca), um pouco acima do piso para não piscar. */
function Faixa({ r, cor, y = 0.03, altura = 0.04 }: { r: Retangulo; cor: string; y?: number; altura?: number }) {
  return (
    <mesh position={[(r.x1 + r.x2) / 2, y + altura / 2, (r.z1 + r.z2) / 2]} receiveShadow raycast={() => null}>
      <boxGeometry args={[r.x2 - r.x1, altura, r.z2 - r.z1]} />
      <meshStandardMaterial color={cor} />
    </mesh>
  );
}

function Contexto({ pal }: { pal: PaletaPlanta }) {
  const t = CONTEXTO.terreno, e = 0.25, h = 0.9;
  return (
    <>
      {/* terreno (gramado claro) e cerca baixa no limite */}
      <Faixa r={t} cor={pal.fundo} y={0} altura={0.02} />
      {[{ x1: t.x1, z1: t.z1, x2: t.x2, z2: t.z1 + e }, { x1: t.x1, z1: t.z2 - e, x2: t.x2, z2: t.z2 },
        { x1: t.x1, z1: t.z1, x2: t.x1 + e, z2: t.z2 }, { x1: t.x2 - e, z1: t.z1, x2: t.x2, z2: t.z2 }].map((r, i) => (
        <Faixa key={i} r={r} cor={pal.maquinaEscura} y={0} altura={h} />
      ))}
      {CONTEXTO.vias.map((v, i) => (
        <group key={i}>
          <Faixa r={v} cor={v.principal ? pal.maquinaDetalhe : pal.paredeTopo} />
          {v.principal && <Faixa r={{ x1: v.x1, z1: (v.z1 + v.z2) / 2 - 0.25, x2: v.x2, z2: (v.z1 + v.z2) / 2 + 0.25 }} cor={pal.piso} y={0.07} altura={0.02} />}
        </group>
      ))}
    </>
  );
}

function PredioMesh({ p, pal }: { p: Predio; pal: PaletaPlanta }) {
  const w = p.largura, d = p.profundidade;
  const paredes: [number, number, number, number][] = [
    [0, -d / 2, w, ESPESSURA], [0, d / 2, w, ESPESSURA], [-w / 2, 0, ESPESSURA, d], [w / 2, 0, ESPESSURA, d],
  ];
  return (
    <group position={[p.x, 0, p.z]} rotation-y={rad(-p.rotacao)}>
      {/* calçada em volta e piso do prédio */}
      <mesh position-y={0.02} receiveShadow>
        <boxGeometry args={[w + 6, 0.04, d + 6]} />
        <meshStandardMaterial color={pal.piso} />
      </mesh>
      <mesh position-y={ALTURA_PISO / 2} receiveShadow castShadow>
        <boxGeometry args={[w, ALTURA_PISO, d]} />
        <meshStandardMaterial color={p.hibernado ? pal.chao : pal.parede} />
      </mesh>
      {paredes.map(([x, z, lx, lz], i) => (
        <group key={i}>
          <mesh position={[x, ALTURA_PISO + ALTURA_PAREDE / 2, z]} castShadow receiveShadow>
            <boxGeometry args={[lx, ALTURA_PAREDE, lz]} />
            <meshStandardMaterial color={p.hibernado ? pal.parede : pal.piso} />
          </mesh>
          {/* faixa no verde de marca no alto da parede (o azul do vídeo) */}
          <mesh position={[x, ALTURA_PISO + ALTURA_PAREDE + 0.18, z]} castShadow>
            <boxGeometry args={[lx + 0.02, 0.36, lz + 0.02]} />
            <meshStandardMaterial color={p.apoio || p.hibernado ? pal.paredeTopo : pal.marca} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function Pino({ pal, esc }: { pal: PaletaPlanta; esc: number }) {
  return (
    <group position-y={ALTURA_ILHA} scale={esc}>
      <mesh position-y={2.3} castShadow>
        <sphereGeometry args={[0.7, 20, 16]} />
        <meshStandardMaterial color={pal.critico} />
      </mesh>
      <mesh position-y={1.35} rotation-x={Math.PI} castShadow>
        <coneGeometry args={[0.55, 1.3, 20]} />
        <meshStandardMaterial color={pal.critico} />
      </mesh>
      <mesh position-y={2.3}>
        <sphereGeometry args={[0.28, 16, 12]} />
        <meshStandardMaterial color={pal.piso} />
      </mesh>
    </group>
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

interface ItemMaquina { x: number; z: number; giro: number; forma: Forma; alerta: boolean; foco: boolean; area: string; esc: number }

function Maquinas({ itens, pal, aoClicar }: { itens: ItemMaquina[]; pal: PaletaPlanta; aoClicar: (area: string, e: ThreeEvent<MouseEvent>) => void }) {
  const porForma = useMemo(() => {
    const m = new Map<Forma, ItemMaquina[]>();
    for (const i of itens) (m.get(i.forma) ?? m.set(i.forma, []).get(i.forma)!).push(i);
    return m;
  }, [itens]);
  return (
    <>
      {[...porForma].flatMap(([forma, lista]) => FORMAS[forma].map((parte, k) => (
        <ParteInstanciada key={`${forma}-${k}`} parte={parte} itens={lista} pal={pal} aoClicar={aoClicar} />
      )))}
    </>
  );
}

function ParteInstanciada({ parte, itens, pal, aoClicar }: { parte: Parte; itens: ItemMaquina[]; pal: PaletaPlanta;
  aoClicar: (area: string, e: ThreeEvent<MouseEvent>) => void }) {
  const ref = useRef<InstancedMesh>(null);
  const geo = useMemo(() => parte.geo(), [parte]);
  useEffect(() => () => geo.dispose(), [geo]);
  const { invalidate } = useThree();
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const local = new Matrix4().compose(new Vector3(...parte.pos), new Quaternion().setFromEuler(new Euler(...(parte.giro ?? [0, 0, 0]))), new Vector3(1, 1, 1));
    const m = new Matrix4(), cor = new Color();
    itens.forEach((it, i) => {
      m.compose(new Vector3(it.x, ALTURA_PISO + ALTURA_ILHA, it.z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), it.giro), new Vector3(it.esc, it.esc, it.esc));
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
    <instancedMesh ref={ref} args={[geo, undefined, Math.max(itens.length, 1)]} castShadow receiveShadow
      onClick={(e) => { if (e.instanceId != null && itens[e.instanceId]) aoClicar(itens[e.instanceId].area, e); }}>
      <meshStandardMaterial />
    </instancedMesh>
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
      <instancedMesh ref={copa} args={[geoCopa, undefined, Math.max(pontos.length, 1)]} castShadow raycast={() => null}>
        <meshStandardMaterial color={pal.arvore} flatShading />
      </instancedMesh>
      <instancedMesh ref={tronco} args={[geoTronco, undefined, Math.max(pontos.length, 1)]} raycast={() => null}>
        <meshStandardMaterial color={pal.tronco} />
      </instancedMesh>
    </>
  );
}

