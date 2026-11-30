"use client";

import { X } from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useEffect, useId, useRef } from "react";

import { ENTRADA, SAIDA } from "@/lib/movimento";

/**
 * Gaveta lateral (diálogo modal). Entra pela direita desacelerando (--dur-lenta) e sai acelerando, mais rápido
 * (--dur-media); com "reduzir movimento" aparece e some sem deslizar. Esc e o fundo fecham; o foco vai para o botão
 * de fechar ao abrir e volta para quem a abriu ao fechar.
 */
export function Gaveta({ aberta, aoFechar, titulo, subtitulo, children }: { aberta: boolean; aoFechar: () => void;
  titulo: React.ReactNode; subtitulo?: React.ReactNode; children: React.ReactNode }) {
  const idTitulo = useId();
  const fechar = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!aberta) return;
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && aoFechar();
    window.addEventListener("keydown", tecla);
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", tecla); document.body.style.overflow = antes; };
  }, [aberta, aoFechar]);
  // foco: entra no botão de fechar e, ao fechar, volta para o elemento que estava focado (o botão que abriu)
  useEffect(() => {
    if (!aberta) return;
    const origem = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    fechar.current?.focus({ preventScroll: true });
    return () => { if (origem?.isConnected) origem.focus({ preventScroll: true }); };
  }, [aberta]);
  return (
    <MotionConfig reducedMotion="user">
    <AnimatePresence>
      {aberta && (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby={idTitulo}>
          <motion.div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={aoFechar}
            initial={{ opacity: 0 }} animate={{ opacity: 1, transition: ENTRADA }} exit={{ opacity: 0, transition: SAIDA }} />
          <motion.aside className="absolute inset-y-0 right-0 flex w-full max-w-xl flex-col bg-superficie shadow-flutuante"
            initial={{ x: "100%" }} animate={{ x: 0, transition: ENTRADA }} exit={{ x: "100%", transition: SAIDA }}>
            <header className="flex items-start justify-between gap-4 border-b border-borda px-6 py-5">
              <div className="min-w-0">
                <div id={idTitulo} className="font-display text-lg font-bold leading-snug">{titulo}</div>
                {subtitulo && <div className="mt-1 text-sm text-texto-2">{subtitulo}</div>}
              </div>
              <button ref={fechar} onClick={aoFechar} aria-label="Fechar" className="-mr-2 -mt-1 grid size-11 shrink-0 place-items-center rounded-xl transition hover:bg-superficie-2">
                <X className="size-5" aria-hidden="true" />
              </button>
            </header>
            <div className="flex-1 space-y-6 overflow-y-auto overscroll-contain px-6 py-6">{children}</div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
    </MotionConfig>
  );
}
