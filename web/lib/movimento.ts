/**
 * Tokens de movimento do site (skill `principios-ux-animacao`). Os mesmos valores estão em `app/globals.css`
 * (`--dur-*` e `--ease-*`); `testes/movimento.test.ts` confere que os dois lados não se separam.
 *
 * - rápida (120 ms): retorno de toque/hover, cor, pressionar botão, abrir menu suspenso.
 * - média (200 ms): avisos, abas, cartões, saída de gaveta/diálogo.
 * - lenta (320 ms): entrada de gaveta/diálogo e de blocos inteiros (o maior caminho percorrido).
 * Entrada desacelera (chega devagar), saída acelera (sai rápido) e a saída dura menos que a entrada.
 */
export const DURACAO = { rapida: 120, media: 200, lenta: 320 } as const;

export type Curva = readonly [number, number, number, number];
export const CURVA: { entrar: Curva; sair: Curva; padrao: Curva } = {
  entrar: [0, 0, 0.2, 1], // desaceleração (slow out): o que chega
  sair: [0.4, 0, 1, 1], // aceleração (slow in): o que vai embora
  padrao: [0.2, 0, 0, 1], // muda de estado sem entrar nem sair
};

/** Transição do motion/react (segundos) para quem entra: duração lenta e desaceleração. */
export const ENTRADA = { duration: DURACAO.lenta / 1000, ease: CURVA.entrar } as const;
/** Transição do motion/react para quem sai: mais curta que a entrada e com aceleração. */
export const SAIDA = { duration: DURACAO.media / 1000, ease: CURVA.sair } as const;

/** "cubic-bezier(a, b, c, d)", o formato usado no CSS. */
export function curvaCss(c: Curva): string {
  return `cubic-bezier(${c.join(", ")})`;
}
