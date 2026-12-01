"use client";

import { useThree } from "@react-three/fiber";
import { useEffect, useMemo, useState } from "react";
import { CanvasTexture, SRGBColorSpace } from "three";

import { type Camada, camadaParaCena, caixaNaCena, type GeoRef, TAMANHO_TILE, urlTile, ZOOM_DETALHE, ZOOM_ENTORNO } from "@/lib/planta3d/geo";
import { CONTEXTO, type Predio } from "@/lib/planta3d/layout";

/**
 * Chão de satélite da cena (Esri World Imagery pela rota /api/planta_3d/satelite, a chave fica no servidor): duas camadas
 * montadas cada uma numa textura só (um canvas com os tiles lado a lado) — o ENTORNO (zoom 16, a área inteira de ~1,2 km,
 * até 9 tiles) e o DETALHE (zoom 18, o terreno da fábrica + 60 m, ~9 a 16 tiles). Cada camada aparece quando os seus tiles
 * chegam (a cena abre com o chão estilizado e troca sozinha). Material sem luz (`meshBasicMaterial`, sem tone mapping): a
 * foto já tem sol e sombra, então não recebe a sombra da cena. Texturas liberadas ao trocar de camada ou desmontar.
 */

export type EstadoSatelite = "carregando" | "pronto" | "erro";
const MARGEM_DETALHE = 60;
const SEM_RAIO = () => null;

/** As duas camadas da cena para o GEO_REF e os prédios (o terreno desenhado + os prédios + margem). */
export function camadasDaCena(geo: GeoRef, predios: Predio[]): { entorno: Camada | null; detalhe: Camada | null } {
  const t = CONTEXTO.terreno;
  let x1 = t.x1, x2 = t.x2, z1 = t.z1, z2 = t.z2;
  for (const p of predios) {
    const m = Math.max(p.largura, p.profundidade) / 2;
    x1 = Math.min(x1, p.x - m); x2 = Math.max(x2, p.x + m); z1 = Math.min(z1, p.z - m); z2 = Math.max(z2, p.z + m);
  }
  const M = MARGEM_DETALHE / geo.escala;
  return {
    entorno: camadaParaCena(caixaNaCena(geo), geo, ZOOM_ENTORNO),
    detalhe: camadaParaCena({ x1: x1 - M, z1: z1 - M, x2: x2 + M, z2: z2 + M }, geo, ZOOM_DETALHE),
  };
}

const chaveCamada = (c: Camada | null) => (c ? `${c.z}|${c.x0}|${c.y0}|${c.colunas}|${c.linhas}` : "");

/** Monta a textura de uma camada (tiles num canvas). `null` enquanto carrega; "erro" se nenhum tile veio. */
function useTextura(c: Camada | null): CanvasTexture | "erro" | null {
  const { gl, invalidate } = useThree();
  const chave = chaveCamada(c);
  const [pronta, setPronta] = useState<{ chave: string; tex: CanvasTexture | "erro" } | null>(null);
  useEffect(() => {
    if (!c) return;
    let vivo = true, tex: CanvasTexture | null = null;
    const canvas = document.createElement("canvas");
    canvas.width = c.colunas * TAMANHO_TILE;
    canvas.height = c.linhas * TAMANHO_TILE;
    const ctx = canvas.getContext("2d");
    let ok = 0;
    const imagens = c.tiles.map((t) => new Promise<void>((fim) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => { ctx?.drawImage(img, (t.x - c.x0) * TAMANHO_TILE, (t.y - c.y0) * TAMANHO_TILE, TAMANHO_TILE, TAMANHO_TILE); ok++; fim(); };
      img.onerror = () => fim();
      img.src = urlTile(t.z, t.x, t.y);
    }));
    Promise.all(imagens).then(() => {
      if (!vivo) return;
      if (!ok || !ctx) { setPronta({ chave, tex: "erro" }); return; }
      tex = new CanvasTexture(canvas);
      tex.colorSpace = SRGBColorSpace;
      tex.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
      setPronta({ chave, tex });
      invalidate();
    });
    return () => { vivo = false; tex?.dispose(); };
    // a camada muda só quando a chave muda (zoom e grade de tiles)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, gl, invalidate]);
  return pronta && pronta.chave === chave ? pronta.tex : null;
}

function Placa({ c, tex, y }: { c: Camada; tex: CanvasTexture; y: number }) {
  return (
    <mesh position={[(c.e1 + c.e2) / 2, y, (c.s1 + c.s2) / 2]} rotation-x={-Math.PI / 2} raycast={SEM_RAIO}>
      <planeGeometry args={[c.e2 - c.e1, c.s2 - c.s1]} />
      <meshBasicMaterial map={tex} toneMapped={false} />
    </mesh>
  );
}

/** O chão de satélite (as duas placas no sistema real, giradas e escaladas para a cena pelo GEO_REF). */
export function ChaoSatelite({ geo, predios, aoEstado }: { geo: GeoRef; predios: Predio[]; aoEstado: (e: EstadoSatelite) => void }) {
  const { entorno, detalhe } = useMemo(() => camadasDaCena(geo, predios), [geo, predios]);
  const texEntorno = useTextura(entorno), texDetalhe = useTextura(detalhe);
  const estado: EstadoSatelite = texDetalhe instanceof CanvasTexture || (texEntorno instanceof CanvasTexture && (!detalhe || texDetalhe === "erro")) ? "pronto"
    : (texEntorno === "erro" || !entorno) && (texDetalhe === "erro" || !detalhe) ? "erro" : "carregando";
  useEffect(() => { aoEstado(estado); }, [estado, aoEstado]);
  return (
    // real → cena: gira `rotacao` (anti-horário visto de cima) e divide pela escala (lib/planta3d/geo.ts, realParaCena)
    <group rotation-y={(geo.rotacao * Math.PI) / 180} scale={[1 / geo.escala, 1, 1 / geo.escala]}>
      {entorno && texEntorno instanceof CanvasTexture && <Placa c={entorno} tex={texEntorno} y={-0.02} />}
      {detalhe && texDetalhe instanceof CanvasTexture && <Placa c={detalhe} tex={texDetalhe} y={0} />}
    </group>
  );
}
