import { describe, expect, it } from "vitest";

import { calendarioPorMaquina, codigoDoTexto, faixasDoDia, raizesDasProgramacoes } from "@/lib/agendaHh/maquinas";
import type { Programacao } from "@/lib/agendaHh/regras";

// dados fictícios
const eqs = [
  { equipamento: "10000100", denominacao: "Prensa 01", superior: "" },
  { equipamento: "10000501", denominacao: "Motor elétrico - Prensa 01", superior: "10000100" },
  { equipamento: "10000502", denominacao: "Sensor de vibração", superior: "10000501" },
  { equipamento: "10000200", denominacao: "Injetora 02", superior: "" },
];
const p = (id: string, x: Partial<Programacao>) => ({ id, equipamento: "", tipoOrdem: "", ordem: "", descricao: "", area: "MEC", data: "2026-12-09",
  turno: "1º turno", status: "programada", minutos: 60, tecnicoId: "t", tecnicoNome: "Técnico A", np: "1", criadoEm: "", historico: [], ...x }) as Programacao;

describe("calendário por máquina raiz", () => {
  it("acha o código no começo do texto", () => {
    expect(codigoDoTexto("10000501 · Motor")).toBe("10000501");
    expect(codigoDoTexto(" 10000501")).toBe("10000501");
    expect(codigoDoTexto("PRENSA-01")).toBe("");
    expect(codigoDoTexto("123")).toBe("");
  });

  const progs = [
    p("a", { equipamento: "10000502 · Sensor de vibração" }), // neto → raiz 10000100
    p("b", { equipamento: "Motor elétrico - Prensa 01", turno: "2º turno", tecnicoNome: "Técnico B" }), // pela denominação
    p("c", { equipamento: "texto livre", ordem: "0009000001" }), // pela ordem (IW38)
    p("d", { equipamento: "PRENSA-XYZ" }), // sem casar: o próprio texto
    p("e", { equipamento: "10000100", data: "2026-12-10", status: "concluida" }),
  ];
  const raizes = raizesDasProgramacoes(progs, eqs, new Map([["9000001", "10000200"]]));

  it("resolve a raiz pelo código, pela denominação ou pela ordem; senão fica o texto", () => {
    expect(raizes.a).toEqual({ chave: "c:10000100", codigo: "10000100", nome: "Prensa 01" });
    expect(raizes.b.codigo).toBe("10000100");
    expect(raizes.c).toEqual({ chave: "c:10000200", codigo: "10000200", nome: "Injetora 02" });
    expect(raizes.d).toEqual({ chave: "t:PRENSA-XYZ", codigo: "", nome: "PRENSA-XYZ" });
  });

  it("denominação repetida no IH08 e programação sem ordem não casam com nada", () => {
    const eqs2 = [...eqs, { equipamento: "10000601", denominacao: "Motor elétrico", superior: "10000100" },
      { equipamento: "10000602", denominacao: "Motor elétrico", superior: "10000200" }];
    const r = raizesDasProgramacoes([p("x", { equipamento: "MOTOR ELETRICO" }), p("y", { equipamento: "livre", ordem: "000" })], eqs2,
      new Map([["9000001", "10000200"]]));
    expect(r.x.codigo).toBe("");
    expect(r.y.codigo).toBe("");
  });

  it("agrupa o dia por máquina com todas as atividades, por turno", () => {
    const cal = calendarioPorMaquina(progs, { ini: "2026-12-09", fim: "2026-12-10" }, {}, raizes);
    const dia = cal.dias.get("2026-12-09")!;
    expect(dia.map((m) => m.nome)).toEqual(["Prensa 01", "Injetora 02", "PRENSA-XYZ"]);
    expect(dia[0]).toMatchObject({ minutos: 120, tecnicos: ["Técnico A", "Técnico B"] });
    expect(dia[0].atividades.map((x) => x.id)).toEqual(["a", "b"]);
    expect(cal.dias.get("2026-12-10")![0]).toMatchObject({ nome: "Prensa 01", status: "concluida" });
    expect([cal.diasComProgramacao, cal.maquinas, cal.total, cal.datas.length]).toEqual([2, 3, 5, 2]);
  });

  it("filtro de turno e área", () => {
    const cal = calendarioPorMaquina(progs, { ini: "2026-12-09", fim: "2026-12-09" }, { turno: "2º turno" }, raizes);
    expect(cal.dias.get("2026-12-09")!.map((m) => m.atividades.map((x) => x.id))).toEqual([["b"]]);
    expect(calendarioPorMaquina(progs, { ini: "2026-12-09", fim: "2026-12-09" }, { area: "ELE" }, raizes).total).toBe(0);
  });

  it("divide o dia em 1º turno (cima), Administrativo/sem turno (meio) e 2º turno (baixo)", () => {
    const xs = [p("a1", { equipamento: "10000100" }), p("a2", { equipamento: "10000100", turno: "2º turno", minutos: 30 }),
      p("a3", { equipamento: "10000200", turno: "Administrativo" }), p("a4", { equipamento: "10000200", turno: "" })];
    const r = raizesDasProgramacoes(xs, eqs);
    const dia = calendarioPorMaquina(xs, { ini: "2026-12-09", fim: "2026-12-09" }, {}, r).dias.get("2026-12-09")!;
    const f = faixasDoDia(dia);
    expect(f["1"].map((m) => [m.nome, m.minutos])).toEqual([["Prensa 01", 60]]);
    expect(f["2"].map((m) => [m.nome, m.minutos])).toEqual([["Prensa 01", 30]]);
    expect(f.adm.map((m) => [m.nome, m.atividades])).toEqual([["Injetora 02", 2]]);
  });
});
