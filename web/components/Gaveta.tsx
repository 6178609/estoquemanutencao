"use client";

import { X } from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useEffect, useId, useRef } from "react";

import { ENTRADA, SAIDA } from "@/lib/movimento";

const FOCAVEIS = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Gaveta lateral (diálogo modal). Entra pela direita desacelerando (--dur-lenta) e sai acelerando, mais rápido
 * (--dur-media); com "reduzir movimento" aparece e some sem deslizar. Esc e o fundo fecham; o foco vai para o botão
 * de fechar ao abrir e volta para quem a abriu ao fechar; Tab e Shift+Tab ficam presos dentro da gaveta.
 * `rodape`: os botões da ação (Cancelar à esquerda, Salvar à direita), fixos embaixo, sempre à vista mesmo em
 * formulário longo.
 */
export function Gaveta({ aberta, aoFechar, titulo, subtitulo, rodape, children }: { aberta: boolean; aoFechar: () => void;
  titulo: React.ReactNode; subtitulo?: React.ReactNode; rodape?: React.ReactNode; children: React.ReactNode }) {
  const idTitulo = useId();
  const fechar = useRef<HTMLButtonElement>(null);
  const painel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!aberta) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") { aoFechar(); return; }
      if (e.key !== "Tab" || !painel.current) return;
      const focaveis = [...painel.current.querySelectorAll<HTMLElement>(FOCAVEIS)].filter((el) => el.offsetParent !== null);
      if (!focaveis.length) return;
      const primeiro = focaveis[0], ultimo = focaveis[focaveis.length - 1];
      const dentro = painel.current.contains(document.activeElement);
      if (e.shiftKey && (document.activeElement === primeiro || !dentro)) { e.preventDefault(); ultimo.focus(); }
      else if (!e.shiftKey && (document.activeElement === ultimo || !dentro)) { e.preventDefault(); primeiro.focus(); }
    };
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
          <motion.aside ref={painel} className="absolute inset-y-0 right-0 flex w-full max-w-xl flex-col bg-superficie shadow-flutuante"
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
            {rodape && <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-borda bg-superficie px-6 py-4">{rodape}</footer>}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
    </MotionConfig>
  );
}
