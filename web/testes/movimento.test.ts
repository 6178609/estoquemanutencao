import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { casaBusca, normalizarBusca } from "@/lib/dados/texto";
import { CURVA, DURACAO, ENTRADA, SAIDA, curvaCss } from "@/lib/movimento";
import { GRUPOS } from "@/lib/navegacao";

/** Princípios de UX e animação do site (skill principios-ux-animacao). Dados fictícios. */
const css = readFileSync(join(__dirname, "..", "app", "globals.css"), "utf8");
const semEspaco = (s: string) => s.replace(/\s+/g, "");

describe("tokens de movimento", () => {
  it("as durações do CSS são as mesmas de lib/movimento.ts", () => {
    expect(css).toContain(`--dur-rapida: ${DURACAO.rapida}ms;`);
    expect(css).toContain(`--dur-media: ${DURACAO.media}ms;`);
    expect(css).toContain(`--dur-lenta: ${DURACAO.lenta}ms;`);
  });
  it("as curvas do CSS são as mesmas de lib/movimento.ts", () => {
    const css0 = semEspaco(css);
    for (const nome of ["entrar", "sair", "padrao"] as const) {
      expect(css0).toContain(semEspaco(`--ease-${nome}: ${curvaCss(CURVA[nome])};`));
    }
  });
  it("rápida < média < lenta; a saída é mais curta que a entrada", () => {
    expect(DURACAO.rapida).toBeLessThan(DURACAO.media);
    expect(DURACAO.media).toBeLessThan(DURACAO.lenta);
    expect(SAIDA.duration).toBeLessThan(ENTRADA.duration);
    // tudo dentro do limite de Doherty (resposta em menos de 400 ms)
    expect(DURACAO.lenta).toBeLessThan(400);
  });
  it("entrada desacelera (começa rápida) e saída acelera (termina rápida)", () => {
    const [x1, , x2] = CURVA.entrar;
    expect(x1).toBeLessThanOrEqual(0.05); // sai do lugar na hora
    expect(x2).toBeLessThan(0.5);
    const [s1, , s2] = CURVA.sair;
    expect(s1).toBeGreaterThan(0.2); // começa devagar
    expect(s2).toBe(1);
  });
  it("reduzir movimento zera animações e transições no site inteiro", () => {
    const bloco = css.match(/@media \(prefers-reduced-motion: reduce\) \{\s*\*, \*::before, \*::after \{([^}]*)\}/);
    expect(bloco, "regra global de reduzir movimento").not.toBeNull();
    const regra = bloco![1];
    for (const p of ["animation-duration", "animation-iteration-count", "transition-duration", "transition-delay"]) {
      expect(regra).toContain(p);
    }
  });
  it("as transições padrão do Tailwind usam a duração rápida e a curva padrão", () => {
    expect(css).toContain(`--default-transition-duration: ${DURACAO.rapida}ms;`);
    expect(semEspaco(css)).toContain(semEspaco(`--default-transition-timing-function: ${curvaCss(CURVA.padrao)};`));
  });
});

describe("Miller e Hick no menu", () => {
  it("cada grupo do menu mostra no máximo 7 abas de uma vez", () => {
    for (const g of GRUPOS) {
      const visiveis = g.abas.filter((a) => !a.oculta);
      expect(visiveis.length, g.titulo).toBeLessThanOrEqual(7);
    }
  });
  it("o menu tem no máximo 7 grupos", () => {
    expect(GRUPOS.length).toBeLessThanOrEqual(7);
  });
});

describe("Postel: busca tolerante", () => {
  const alvo = normalizarBusca("123456 ROLAMENTO RÍGIDO 6205 2RS SKF");
  it("código com zeros à esquerda (como no SAP) acha o código guardado sem eles", () => {
    expect(casaBusca(alvo, "000000123456")).toBe(true);
    expect(casaBusca(alvo, "0123456 rolamento")).toBe(true);
  });
  it("sem zeros, só casa o código inteiro (não um pedaço de outro número)", () => {
    expect(casaBusca(normalizarBusca("9123456 PARAFUSO"), "000123456")).toBe(false);
    expect(casaBusca(normalizarBusca("1234567 PARAFUSO"), "0123456")).toBe(false);
  });
  it("zeros que sobram em número curto não viram busca larga demais", () => {
    expect(casaBusca(normalizarBusca("PECA 7 MM"), "007")).toBe(false);
  });
  it("espaços a mais, maiúsculas e acentos não atrapalham", () => {
    expect(casaBusca(alvo, "   rigido    6205  ")).toBe(true);
    expect(casaBusca(alvo, "Rígido skf")).toBe(true);
  });
  it("código guardado com zeros também acha o digitado sem eles", () => {
    expect(casaBusca(normalizarBusca("000000000000123456 ROLAMENTO"), "123456")).toBe(true);
  });
});
