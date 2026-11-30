import type { Situacao } from "./regras";

/**
 * Cores da Planta 3D — TODAS vindas dos tokens do site (`web/app/globals.css`), lidas em tempo de execução com
 * getComputedStyle (o mesmo jeito do visualizador 3D do Suporte Técnico). Nada de hex aqui: o verde de marca entra no
 * lugar do azul do vídeo de referência, e o semáforo usa as cores de status do site. Se o site ganhar tema escuro, a
 * cena acompanha (relê ao mudar `data-tema`). `testes/planta3d.test.ts` confere que todo token daqui existe no CSS.
 */
export interface PaletaPlanta {
  fundo: string; chao: string; chaoLinha: string;
  piso: string; parede: string; paredeTopo: string; marca: string; marcaForte: string; menu: string;
  maquina: string; maquinaEscura: string; maquinaDetalhe: string; texto: string; textoApoio: string;
  bom: string; atencao: string; critico: string; bomFundo: string; atencaoFundo: string; criticoFundo: string;
  selecao: string; arvore: string; tronco: string; sombra: string;
}

/** Token do CSS de cada cor da cena. */
export const TOKENS: Record<keyof PaletaPlanta, string> = {
  fundo: "--superficie-2",
  chao: "--superficie-3",
  chaoLinha: "--borda",
  piso: "--superficie",
  parede: "--superficie-3",
  paredeTopo: "--borda-forte",
  marca: "--tinta",
  marcaForte: "--acao-forte",
  menu: "--menu-2",
  maquina: "--superficie",
  maquinaEscura: "--borda-forte",
  maquinaDetalhe: "--texto-3",
  texto: "--texto",
  textoApoio: "--texto-3",
  bom: "--st-bom",
  atencao: "--st-atencao",
  critico: "--st-critico",
  bomFundo: "--selo-bom-fundo",
  atencaoFundo: "--selo-atencao-fundo",
  criticoFundo: "--selo-critico-fundo",
  selecao: "--foco",
  arvore: "--st-bom",
  tronco: "--texto-3",
  sombra: "--menu",
};

/** Só se a variável não existir (ex.: testes sem CSS): cores nomeadas do CSS, sem hex. */
const RESERVA: PaletaPlanta = {
  fundo: "whitesmoke", chao: "gainsboro", chaoLinha: "lightgray", piso: "white", parede: "gainsboro", paredeTopo: "silver",
  marca: "seagreen", marcaForte: "darkgreen", menu: "darkgreen", maquina: "white", maquinaEscura: "silver", maquinaDetalhe: "gray",
  texto: "black", textoApoio: "gray", bom: "green", atencao: "gold", critico: "red", bomFundo: "honeydew", atencaoFundo: "lightyellow",
  criticoFundo: "mistyrose", selecao: "skyblue", arvore: "green", tronco: "gray", sombra: "darkgreen",
};

export function lerPaletaPlanta(): PaletaPlanta {
  const pal = { ...RESERVA };
  if (typeof window === "undefined") return pal;
  const estilo = getComputedStyle(document.documentElement);
  for (const k of Object.keys(TOKENS) as (keyof PaletaPlanta)[]) {
    const v = estilo.getPropertyValue(TOKENS[k]).trim();
    if (v) pal[k] = v;
  }
  return pal;
}

/** Cor forte (borda, pino) e fundo (piso da ilha) de cada situação do semáforo. */
export function corSituacao(p: PaletaPlanta, s: Situacao): { forte: string; fundo: string } {
  return s === "vermelho" ? { forte: p.critico, fundo: p.criticoFundo } : s === "amarelo" ? { forte: p.atencao, fundo: p.atencaoFundo } : { forte: p.bom, fundo: p.bomFundo };
}

/** As mesmas cores em CSS (para a planta 2D e os cartões): variáveis, nunca hex. */
export const CSS_SITUACAO: Record<Situacao, { forte: string; fundo: string; texto: string; selo: "verde" | "amarelo" | "vermelho" }> = {
  verde: { forte: "var(--st-bom)", fundo: "var(--selo-bom-fundo)", texto: "var(--selo-bom-texto)", selo: "verde" },
  amarelo: { forte: "var(--st-atencao)", fundo: "var(--selo-atencao-fundo)", texto: "var(--selo-atencao-texto)", selo: "amarelo" },
  vermelho: { forte: "var(--st-critico)", fundo: "var(--selo-critico-fundo)", texto: "var(--selo-critico-texto)", selo: "vermelho" },
};
