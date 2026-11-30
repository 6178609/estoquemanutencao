import clsx from "clsx";
import { ChevronRight, type LucideIcon } from "lucide-react";
import Link from "next/link";

/**
 * Design system no estilo do template de referência (21st.dev · Developer Tools Landing): base neutra, tipografia
 * faz a hierarquia — título em dois tons, a segunda parte no cinza SIM —, cartões claros com borda fina e ícone
 * num quadradinho. As cores vêm só das logos (verde SIM e o espectro Alpargatas).
 */

export const ESPECTRO = {
  verde: "#009c48", azul: "#006cb4", ciano: "#009cd8", celeste: "#6cccf0", lima: "#a8c024", amarelo: "#fcb40c",
  laranja: "#f07818", vermelho: "#e41824",
} as const;
export type Tom = keyof typeof ESPECTRO | "neutro";

/** Pressionar (squash): o botão afunda a 98% ao tocar e volta na duração rápida; desabilitado não reage. */
const PRESSIONA = "enabled:active:scale-[.98]";

export const BOTAO_PRIMARIO =
  `inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-tinta px-5 font-display text-[15px] font-medium text-tinta-texto transition hover:bg-[var(--acao-forte)] disabled:cursor-not-allowed disabled:opacity-60 ${PRESSIONA}`;
/** Ação compacta (vincular, incluir numa lista): mesmo visual do primário em 36 px; o toque de 44 px vem do contexto. */
export const BOTAO_COMPACTO =
  `inline-flex h-9 min-h-9 items-center justify-center gap-1.5 rounded-lg bg-tinta px-3 font-display text-[13px] font-medium text-tinta-texto transition hover:bg-[var(--acao-forte)] disabled:cursor-not-allowed disabled:opacity-60 ${PRESSIONA}`;
export const BOTAO_SECUNDARIO =
  `inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-borda-forte bg-superficie px-4 font-display text-[15px] font-medium text-texto transition hover:bg-superficie-2 ${PRESSIONA}`;
/** Ação destrutiva (excluir, cancelar pedido): vermelho da marca Alpargatas, texto branco. */
export const BOTAO_PERIGO =
  `inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#B5121B] px-5 font-display text-[15px] font-medium text-white transition hover:bg-[#9A0F17] disabled:cursor-not-allowed disabled:opacity-60 ${PRESSIONA}`;

/** Sobretítulo do topo da seção ("4.093 materiais · MB52 de hoje ›"): caixa alta, cor de ação, sem borda. */
export function Pilula({ children, href }: { children: React.ReactNode; href?: string }) {
  const cls = "inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.08em] text-acao";
  return href ? <Link prefetch={false} href={href} className={clsx(cls, "min-h-11 transition hover:text-[var(--acao-forte)]")}>{children}<ChevronRight className="size-3.5" /></Link>
    : <span className={cls}>{children}</span>;
}

/** Título em dois tons: `titulo` em preto, `destaque` no verde de ação (é o que dá sentido à frase). */
export function Titulo({ titulo, destaque, nivel = 1, className }: { titulo: string; destaque?: string; nivel?: 1 | 2;
  className?: string }) {
  const H = nivel === 1 ? "h1" : "h2";
  return (
    <H className={clsx("font-display font-semibold tracking-[-0.03em] text-texto", nivel === 2 && "titulo-secao",
      nivel === 1 ? "text-[27px] leading-[1.1] sm:text-[46px]" : "text-[22px] leading-[1.15] sm:text-[34px]", className)}>
      {titulo}{destaque && <> <span className="tom2">{destaque}</span></>}
    </H>
  );
}

export function Cabecalho({ titulo, destaque, subtitulo, sobre, acoes }: { titulo: string; destaque?: string;
  subtitulo?: string; sobre?: React.ReactNode; acoes?: React.ReactNode }) {
  return (
    <div className="cabecalho flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="space-y-4">
        {sobre && <div>{typeof sobre === "string" ? <Pilula>{sobre}</Pilula> : sobre}</div>}
        <Titulo titulo={titulo} destaque={destaque} />
        {subtitulo && <p className="max-w-2xl text-[14px] leading-relaxed text-texto-3 sm:text-[15px]">{subtitulo}</p>}
      </div>
      {acoes && <div className="flex shrink-0 flex-wrap items-center gap-2">{acoes}</div>}
    </div>
  );
}

/** Ícone num quadradinho: fundo na cor do tom a 12% e ícone na cor `--icone-<tom>` (tem versão escura, sem borda). */
export function IconeQuadro({ icone: I, tom = "neutro", grande }: { icone: LucideIcon; tom?: Tom; grande?: boolean }) {
  const colorido = tom !== "neutro";
  return (
    <span className={clsx("grid shrink-0 place-items-center rounded-[10px]", !colorido && "bg-superficie-2",
      grande ? "size-12" : "size-9")}
      style={colorido ? { backgroundColor: `color-mix(in srgb, ${ESPECTRO[tom]} 12%, transparent)`, color: `var(--icone-${tom})` } : undefined}>
      <I className={clsx(grande ? "size-5" : "size-[17px]", !colorido && "text-texto-2")} strokeWidth={1.75} />
    </span>
  );
}

/** Kpi: `status` é um selo abaixo do valor; `meta` é a linha de meta (ambos opcionais: sem eles, o markup é o de antes). */
export function Kpi({ rotulo, valor, detalhe, icone, tom = "verde", dica, status, meta }: { rotulo: string; valor: string;
  detalhe?: string; icone?: LucideIcon; tom?: Tom; dica?: string; status?: { cor: CorSelo; texto: string }; meta?: string }) {
  return (
    <div title={dica} className="rounded-cartao border border-borda bg-superficie p-5 transition hover:border-borda-forte">
      {icone && <IconeQuadro icone={icone} tom={tom} />}
      <div className={clsx("text-[13.5px] font-medium text-texto-2", icone && "mt-4")}>{rotulo}{dica && <span className="sr-only"> ({dica})</span>}</div>
      <div className="num mt-1.5 font-display text-[32px] font-medium leading-none tracking-[-0.03em]">{valor}</div>
      {status && <div className="mt-2"><Selo cor={status.cor}>{status.texto}</Selo></div>}
      {meta && <div className="mt-1.5 text-texto-3 text-[12.5px]">{meta}</div>}
      {detalhe && <div className="mt-2 text-[12.5px] leading-snug text-texto-3">{detalhe}</div>}
    </div>
  );
}


/** Cor de cada selo → par de tokens de status (fundo claro, texto escuro; sempre com o nome do status). */
const SELO: Record<string, string> = {
  verde: "bom", amarelo: "atencao", laranja: "serio", vermelho: "critico", azul: "info", ciano: "info", cinza: "neutro",
};

type CorSelo = "verde" | "azul" | "laranja" | "vermelho" | "amarelo" | "ciano" | "cinza";

export function Selo({ cor = "cinza", children, className }: { cor?: CorSelo;
  children: React.ReactNode; className?: string }) {
  const status = SELO[cor];
  return (
    <span className={clsx("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold", className)}
      style={{ color: `var(--selo-${status}-texto)`, backgroundColor: `var(--selo-${status}-fundo)` }}>
      {children}
    </span>
  );
}

export function Cartao({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={clsx("rounded-cartao border border-borda bg-superficie", className)}>{children}</div>;
}

export function Pagina({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto w-full max-w-[1240px] space-y-8 px-4 py-6 sm:space-y-10 sm:px-8 sm:py-12">{children}</div>;
}

/** Cores da marca Alpargatas, na ordem do espectro (vermelho → azul). */
const CORES_FAIXA = ["#E41824", "#F07818", "#FCB40C", "#A8C024", "#009C48", "#009CD8", "#006CB4"];

/** Faixa decorativa de 7 cores no topo do conteúdo: some na impressão e não é lida por leitores de tela. */
export function FaixaMarca({ altura = 5 }: { altura?: number }) {
  return (
    <div aria-hidden className="nao-imprimir flex w-full" style={{ height: altura }}>
      {CORES_FAIXA.map((cor) => <span key={cor} className="flex-1" style={{ backgroundColor: cor }} />)}
    </div>
  );
}
