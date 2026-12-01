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
