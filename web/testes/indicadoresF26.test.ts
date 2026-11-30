import { describe, expect, it } from "vitest";

import * as f26 from "@/lib/indicadoresF26/regras";
import { prepararIw38, prepararNotas, prepararOperacoes, type Crua } from "@/lib/wcm/preparo";
import { dia } from "@/lib/wcm/util";

/** Só dados fictícios. */
const D = (a: number, m: number, d: number) => dia(a, m, d)!;
const HOJE = D(2026, 11, 30);
const tabela = (cols: string[], linhas: string[][]): Crua[] => linhas.map((l) => Object.fromEntries(cols.map((c, i) => [c, l[i]])));

const IW38_COLS = ["Denominação do loc.instalação", "Equipamento", "Denominação do objeto técnico", "Centro trab.respons.", "Ordem",
  "Plano de manutenção", "Texto breve", "Status do sistema", "Data-base do início", "Data-base do fim", "Conds.instal.", "Tipo de ordem",
  "Localização", "Campo de ordenação"];
const ordens = () => prepararIw38(tabela(IW38_COLS, [
  ["LINHA A", "900001", "PRENSA TESTE", "MEC", "1001", "70001", "PREV PRENSA", "LIB", "03/11/2026", "04/11/2026", "Em operação", "YM13", "GAL1", "TAG-01"],
  ["LINHA B", "900002", "ESTEIRA TESTE", "ELE", "1002", "70002", "PREV ESTEIRA", "LIB CONF", "20/11/2026", "21/11/2026", "Parado", "YM15", "GAL2", ""],
  // sem plano: fica fora
  ["LINHA A", "900001", "PRENSA TESTE", "MEC", "1003", "", "CORRETIVA", "LIB", "05/11/2026", "06/11/2026", "Em operação", "YM11", "GAL1", "TAG-01"],
  // outro mês: fica fora do padrão
  ["LINHA A", "900001", "PRENSA TESTE", "MEC", "1004", "70001", "PREV PRENSA", "LIB", "02/12/2026", "03/12/2026", "Em operação", "YM13", "GAL1", "TAG-01"],
  // com plano, sem operação na IW38OP
  ["LINHA C", "900003", "BOMBA TESTE", "MEC", "1005", "70003", "PREV BOMBA", "ABER", "28/11/2026", "28/11/2026", "", "YM13", "GAL3", "TAG-03"],
]), HOJE, false).ordens;

const OP_COLS = ["Ordem", "Operação", "Txt.breve operação", "Centro de trabalho", "Status do sistema", "Campo de ordenação",
  "Denominação do loc.instalação", "Localização", "Conds.instal.", "Trabalho"];
const ops = () => prepararOperacoes(tabela(OP_COLS, [
  ["1001", "0010", "INSPECIONAR", "MEC", "CONF", "TAG-01", "LINHA A", "GAL1", "Em operação", "1"],
  ["1001", "0020", "LUBRIFICAR", "MEC", "ABER", "TAG-01", "LINHA A", "GAL1", "Em operação", "1"],
  ["1002", "0010", "AJUSTAR", "ELE", "LIB ENTE", "", "LINHA B", "GAL2", "Parado", "1"],
  ["1002", "0020", "LIMPAR", "ELE", "LIB", "", "LINHA B", "GAL2", "Parado", "1"],
  ["1003", "0010", "TROCAR", "MEC", "CONF", "TAG-01", "LINHA A", "GAL1", "Em operação", "1"],
]), false);

describe("Indicadores F26 · P1M", () => {
  it("finalizada = Status do sistema com a palavra CONF ou ENTE", () => {
    expect(f26.operacaoFinalizada("CONF")).toBe(true);
    expect(f26.operacaoFinalizada("LIB CONF")).toBe(true);
    expect(f26.operacaoFinalizada("ENTE")).toBe(true);
    expect(f26.operacaoFinalizada("lib ente")).toBe(true);
    expect(f26.operacaoFinalizada("ABER")).toBe(false);
    expect(f26.operacaoFinalizada("LIB")).toBe(false);
    expect(f26.operacaoFinalizada("CONFX PENTE")).toBe(false);
  });

  it("mês atual pelo dia dado (1º ao último dia)", () => {
    expect(f26.mesDe(HOJE)).toEqual([D(2026, 11, 1), D(2026, 11, 30)]);
    expect(f26.mesDe(D(2026, 2, 10))).toEqual([D(2026, 2, 1), D(2026, 2, 28)]);
  });

  it("só ordens com plano e início no mês; ordem sem operação conta em Ordens e não em Operações", () => {
    const [ini, fim] = f26.mesDe(HOJE);
    const ls = f26.linhasP1M(ordens(), ops(), ini, fim, (eq) => `EQ-${eq}`);
    expect(new Set(ls.map((l) => l.ordem))).toEqual(new Set(["1001", "1002", "1005"]));
    expect(f26.resumoP1M(ls)).toEqual({ ordens: 3, operacoes: 4, finalizadas: 2, taxaExecucao: 0.5 });
    // TAG: a da operação, senão a da ordem, senão o campo geral do equipamento
    expect(ls.find((l) => l.ordem === "1002")!.tag).toBe("EQ-900002");
    expect(ls.find((l) => l.ordem === "1001")!.tag).toBe("TAG-01");
    expect(ls.find((l) => l.ordem === "1005")!.situacao).toBe("");
  });

  it("filtros e agrupamentos", () => {
    const [ini, fim] = f26.mesDe(HOJE);
    const ls = f26.linhasP1M(ordens(), ops(), ini, fim);
    expect(f26.filtrarP1M(ls, { situacoes: ["Parado"] }).map((l) => l.operacao)).toEqual(["0010", "0020"]);
    expect(f26.filtrarP1M(ls, { situacoes: [f26.VAZIO] }).map((l) => l.ordem)).toEqual(["1005"]);
    expect(f26.filtrarP1M(ls, { status: { busca: "conf" } }).length).toBe(1);
    expect(f26.filtrarP1M(ls, { equipamento: { busca: "esteira" } }).length).toBe(2);
    expect(f26.filtrarP1M(ls, { tag: { valores: ["TAG-01"] } }).length).toBe(2);
    expect(f26.filtrarP1M(ls, { localizacoes: ["GAL3"] }).map((l) => l.ordem)).toEqual(["1005"]);
    const porTipo = f26.agruparP1M(ls, (l) => l.tipoOrdem, "ordens");
    expect(porTipo.map((g) => [g.rotulo, g.ordens])).toEqual([["YM13", 2], ["YM15", 1]]);
    const porCentro = f26.agruparP1M(ls, (l) => l.centroTrabalho);
    expect(porCentro[0]).toMatchObject({ rotulo: "ELE", operacoes: 2, finalizadas: 1, taxaExecucao: 0.5 });
    const dias = f26.porDiaP1M(ls, ini, fim);
    expect(dias.length).toBe(30);
    expect(dias.find((d) => d.dia === D(2026, 11, 3))).toMatchObject({ operacoes: 2, finalizadas: 1 });
  });
});

const IW28_COLS = ["Campo de ordenação", "Nota", "Ordem", "Tipo de nota", "Centro trab.respons.", "Denominação do objeto técnico", "Descrição",
  "Equipamento", "Localização", "Notificador", "Denominação do loc.instalação", "Código ABC", "Data da nota"];
const notas = () => prepararNotas(tabela(IW28_COLS, [
  ["TAG-01", "5001", "1001", "Y2", "MEC", "PRENSA TESTE", "VAZAMENTO DE OLEO", "900001", "GAL1", "OPERADOR", "LINHA A", "A", "02/11/2026"],
  ["TAG-01", "5002", "", "Y2", "MEC", "PRENSA TESTE", "RUIDO NO MOTOR", "900001", "GAL1", "OPERADOR", "LINHA A", "A", "10/11/2026"],
  ["", "5003", "", "Y1", "ELE", "ESTEIRA TESTE", "CORREIA SOLTA", "900002", "GAL2", "OPERADOR", "LINHA B", "B", "15/10/2026"],
  ["", "5004", "1002", "Y1", "ELE", "ESTEIRA TESTE", "SENSOR SEM LEITURA", "900002", "GAL2", "OPERADOR", "LINHA B", "B", "20/11/2026"],
]), HOJE, false);

describe("Indicadores F26 · Backlog de notas", () => {
  it("Tx Conversão = DISTINCTCOUNT(Ordem) ÷ DISTINCTCOUNT(Nota), com a nota sem ordem contando 1 distinto", () => {
    const ls = f26.linhasNotas(notas());
    const r = f26.resumoNotas(ls);
    expect(r.notas).toBe(4);
    expect(r.ordens).toBe(2);
    expect(r.ordensDax).toBe(3); // 1001, 1002 e o vazio
    expect(r.taxaConversao).toBeCloseTo(3 / 4);
    // todas com ordem: sem o vazio
    expect(f26.resumoNotas(ls.filter((l) => l.ordem)).taxaConversao).toBe(1);
    expect(f26.resumoNotas([]).taxaConversao).toBeNull();
  });

  it("filtros: data, localização, TAG, equipamento e detalhamento", () => {
    const ls = f26.linhasNotas(notas(), (eq) => `EQ-${eq}`);
    expect(ls.find((l) => l.nota === "5003")!.tag).toBe("EQ-900002");
    const [ini, fim] = f26.mesDe(HOJE);
    expect(f26.filtrarNotas(ls, { ini, fim }).map((l) => l.nota)).toEqual(["5001", "5002", "5004"]);
    expect(f26.filtrarNotas(ls, { localizacoes: ["GAL2"] }).length).toBe(2);
    expect(f26.filtrarNotas(ls, { tag: { busca: "tag-01" } }).length).toBe(2);
    expect(f26.filtrarNotas(ls, { equipamento: { valores: ["ESTEIRA TESTE"] } }).length).toBe(2);
    expect(f26.filtrarNotas(ls, { detalhe: "motor" }).map((l) => l.nota)).toEqual(["5002"]);
  });

  it("agrupamentos com Tx Conversão por grupo", () => {
    const ls = f26.linhasNotas(notas());
    const porLocal = f26.agruparNotas(ls, (l) => l.local);
    // LINHA A: notas 5001 (ordem 1001) e 5002 (sem ordem) → DISTINCTCOUNT(Ordem) = 2 → 2 ÷ 2
    expect(porLocal.map((g) => [g.rotulo, g.notas, g.taxaConversao])).toEqual([["LINHA A", 2, 1], ["LINHA B", 2, 1]]);
    expect(f26.agruparNotas(ls, (l) => l.codigoAbc).map((g) => g.rotulo)).toEqual(["A", "B"]);
    expect(f26.opcoes(ls, (l) => l.tag)).toEqual([{ valor: f26.VAZIO, n: 2 }, { valor: "TAG-01", n: 2 }]);
  });
});

describe("filtros com texto livre do SAP (revisão do Opus)", () => {
  it("valor com vírgula vai e volta inteiro pelo endereço (separador |)", async () => {
    const { lista } = await import("@/app/(app)/planos/_comum/params");
    expect(lista({ k: "BOMBA, RECALQUE|MOTOR X" }, "k")).toEqual(["BOMBA, RECALQUE", "MOTOR X"]);
    expect(lista({ k: "C1,C2" }, "k")).toEqual(["C1", "C2"]);
  });
  it("opções limitadas às mais frequentes, sem perder as escolhidas", async () => {
    const { opcoes } = await import("@/lib/indicadoresF26/regras");
    const xs = ["A", "A", "B", "C"].map((v) => ({ v }));
    expect(opcoes(xs, (x) => x.v, [], 1).map((o) => o.valor)).toEqual(["A"]);
    expect(opcoes(xs, (x) => x.v, ["C"], 1).map((o) => o.valor)).toEqual(["A", "C"]);
  });
});
