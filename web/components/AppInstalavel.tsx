"use client";

import { Download, Share, SquarePlus, X } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";

/**
 * App instalável (PWA): registra o service worker (public/sw.js, só em produção) e guarda o convite de instalação do
 * Android/Chrome ("beforeinstallprompt"), que pode chegar antes de o botão aparecer na tela. O botão "Instalar app"
 * usa esse convite; no iPhone/iPad (Safari não tem convite) mostra o passo a passo do "Adicionar à Tela de Início".
 * Já instalado (aberto como app), o botão some.
 */
interface ConviteInstalacao extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> }

let convite: ConviteInstalacao | null = null;
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((f) => f());
const assinar = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };

let iniciado = false;
function iniciar() {
  if (iniciado || typeof window === "undefined") return;
  iniciado = true;
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); convite = e as ConviteInstalacao; avisar(); });
  window.addEventListener("appinstalled", () => { convite = null; avisar(); });
  if ("serviceWorker" in navigator && process.env.NODE_ENV === "production")
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => { /* sem service worker o site segue normal */ });
}

// já no carregamento do script (antes da hidratação): o convite do Chrome pode chegar cedo
if (typeof window !== "undefined") iniciar();

/** Aberto como app instalado (tela cheia)? */
export function abertoComoApp(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

const ehIos = () => typeof navigator !== "undefined"
  && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

/** Montado uma vez no layout raiz: registra o service worker e começa a ouvir o convite de instalação. */
export function RegistrarApp() {
  useEffect(() => { iniciar(); }, []);
  return null;
}

type Modo = "nenhum" | "convite" | "ios";
function modoAtual(): Modo {
  if (typeof window === "undefined" || abertoComoApp()) return "nenhum";
  if (convite) return "convite";
  return ehIos() ? "ios" : "nenhum";
}

/** Botão "Instalar app" (menu lateral e gaveta do celular). */
export function BotaoInstalar({ className, compacto = false }: { className?: string; compacto?: boolean }) {
  useEffect(() => { iniciar(); }, []);
  const modo = useSyncExternalStore(assinar, modoAtual, () => "nenhum" as Modo);
  const [ajuda, setAjuda] = useState(false);
  if (modo === "nenhum") return null;

  const instalar = async () => {
    if (modo === "ios") { setAjuda(true); return; }
    const c = convite;
    if (!c) return;
    await c.prompt();
    await c.userChoice.catch(() => null);
    convite = null;
    avisar();
  };

  return (
    <>
      <button type="button" onClick={instalar} title="Instalar o app no celular ou no computador" aria-label={compacto ? "Instalar app" : undefined}
        className={className ?? "flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/15 px-3 text-[13px] font-medium text-white transition hover:bg-white/8"}>
        <Download className="size-4" aria-hidden />{!compacto && "Instalar app"}
      </button>
      {ajuda && (
        <div className="fixed inset-0 z-[60] grid place-items-end bg-black/40 p-3 sm:place-items-center" onClick={() => setAjuda(false)}>
          <div role="dialog" aria-modal="true" aria-labelledby="titulo-instalar-ios" onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-superficie p-5 text-texto shadow-flutuante">
            <div className="mb-3 flex items-start justify-between gap-3">
              <h2 id="titulo-instalar-ios" className="font-display text-[17px] font-semibold">Instalar no iPhone ou iPad</h2>
              <button type="button" onClick={() => setAjuda(false)} aria-label="Fechar" className="grid size-11 place-items-center rounded-xl hover:bg-superficie-2">
                <X className="size-5" aria-hidden />
              </button>
            </div>
            <ol className="space-y-3 text-[14px] leading-snug">
              <li className="flex gap-3"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-superficie-3 text-[13px] font-semibold">1</span>
                <span>No Safari, toque em <Share className="inline size-4 align-[-3px]" aria-label="Compartilhar" /> <b>Compartilhar</b> (barra de baixo ou do topo).</span></li>
              <li className="flex gap-3"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-superficie-3 text-[13px] font-semibold">2</span>
                <span>Role e toque em <SquarePlus className="inline size-4 align-[-3px]" aria-hidden /> <b>Adicionar à Tela de Início</b>.</span></li>
              <li className="flex gap-3"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-superficie-3 text-[13px] font-semibold">3</span>
                <span>Toque em <b>Adicionar</b>. O ícone <b>PCM em Ação</b> aparece na tela e abre como app.</span></li>
            </ol>
          </div>
        </div>
      )}
    </>
  );
}
