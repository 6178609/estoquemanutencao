/**
 * Célula de CSV sem fórmula (CSV/Excel injection): texto que começa com = + - @, tabulação ou retorno de carro o Excel
 * executa como fórmula ao abrir (ex.: `=HYPERLINK(...)` num texto de ordem do SAP ou numa observação digitada no site).
 * Ganha um apóstrofo na frente e vira texto. Número com sinal ("-12", "-3,5") continua número. Vale para todo CSV do
 * site (servidor e navegador). Testado em testes/seguranca.test.ts.
 */
const FORMULA = /^[=+\-@\t\r]/;
const NUMERO = /^[-+]?\d+(?:[.,]\d+)*$/;

export function celulaSegura(v: string): string {
  return FORMULA.test(v) && !NUMERO.test(v) ? `'${v}` : v;
}
