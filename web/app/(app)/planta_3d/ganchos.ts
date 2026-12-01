"use client";

import { useSyncExternalStore } from "react";

/** Preferências do navegador que decidem 3D × 2D: WebGL, "reduzir movimento" e largura (≥ 768 px). */

let webglCache: boolean | undefined;
/** O navegador tem WebGL? Com `precisa` = false (celular, "reduzir movimento") nem testa: devolve false. */
export function useWebGL(precisa = true): boolean | null {
  return useSyncExternalStore(
    () => () => {},
    () => {
      if (!precisa) return false;
      if (webglCache === undefined) {
        try {
          const c = document.createElement("canvas");
          const gl = c.getContext("webgl2") || c.getContext("webgl");
          webglCache = !!gl;
          (gl as WebGLRenderingContext | null)?.getExtension("WEBGL_lose_context")?.loseContext();
        } catch {
          webglCache = false;
        }
      }
      return webglCache;
    },
    () => null,
  );
}

function useConsulta(consulta: string, servidor: boolean): boolean {
  return useSyncExternalStore(
    (avisar) => {
      const mq = window.matchMedia(consulta);
      mq.addEventListener("change", avisar);
      return () => mq.removeEventListener("change", avisar);
    },
    () => window.matchMedia(consulta).matches,
    () => servidor,
  );
}

export const useMovimentoReduzido = () => useConsulta("(prefers-reduced-motion: reduce)", false);
/** Tela de computador/tablet deitado (a planta 3D); abaixo disso, a planta 2D. */
export const useTelaLarga = () => useConsulta("(min-width: 768px)", true);

/** Fundo da planta 3D lembrado no navegador ("satelite" ou "maquete"); sem armazenamento (aba privada etc.), fica o padrão. */
const CHAVE_FUNDO = "planta3d:fundo";
const ouvintesFundo = new Set<() => void>();
let fundoNaMemoria: Fundo | null = null;
export type Fundo = "satelite" | "maquete";
export function useFundo(padrao: Fundo): [Fundo, (f: Fundo) => void] {
  const atual = useSyncExternalStore(
    (avisar) => { ouvintesFundo.add(avisar); return () => { ouvintesFundo.delete(avisar); }; },
    () => {
      try { const v = window.localStorage.getItem(CHAVE_FUNDO); if (v === "satelite" || v === "maquete") return v; } catch { /* sem armazenamento */ }
      return fundoNaMemoria ?? padrao;
    },
    () => padrao,
  );
  const mudar = (f: Fundo) => {
    fundoNaMemoria = f;
    try { window.localStorage.setItem(CHAVE_FUNDO, f); } catch { /* sem armazenamento: vale só nesta visita */ }
    ouvintesFundo.forEach((a) => a());
  };
  return [atual, mudar];
}
