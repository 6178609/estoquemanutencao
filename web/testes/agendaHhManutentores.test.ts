import { describe, expect, it } from "vitest";

import {
  alertasDoManutentor, classeDoTipo, csvApontamentos, fichaManutentor, painelManutentores, type Apontamento,
} from "../lib/agendaHh/manutentores";
import type { Programacao, Tecnico } from "../lib/agendaHh/regras";

// dados fictícios — dezembro/2026: 01 = terça, 05/06 = fim de semana
const tec = (x: Partial<Tecnico>): Tecnico => ({ id: "t1", nome: "Técnico Alfa", np: "00123", centro: "MEC", area: "Área 1", turno: "1º turno",
  jornada: 8, feriasInicio: null, feriasFim: null, folga: null, foto: "", ausenciasHh: [], ...x });
const apt = (x: Partial<Apontamento>): Apontamento => ({ np: "123", nome: "TECNICO ALFA", ordem: "4000001", operacao: "0010", tipo: "YM15",
  classe: "Preventiva", equipamento: "EQ-1", texto: "Serviço", centroTrabalho: "MEC", horas: 4, data: "2026-12-01", ...x });
const prog = (x: Partial<Programacao>): Programacao => ({ id: "p1", equipamento: "EQ-1", tipoOrdem: "YM15", ordem: "4000001", descricao: "",
  area: "Área 1", data: "2026-12-01", turno: "1º turno", status: "programada", minutos: 360, tecnicoId: "t1", tecnicoNome: "", np: "",
  criadoEm: "", historico: [], ...x });

const P = { ini: "2026-12-01", fim: "2026-12-04" }; // 4 dias úteis

describe("classeDoTipo", () => {
  it("YM11 e emergencial são quebra; planejadas, preventiva", () => {
    expect(classeDoTipo("YM11", "")).toBe("Quebra");
    expect(classeDoTipo("ZX", "Emergencial")).toBe("Quebra");
    expect(classeDoTipo("YM15", "Preventiva")).toBe("Preventiva");
    expect(classeDoTipo("YM14", "Preditiva / inspeção")).toBe("Preventiva");
    expect(classeDoTipo("YM12", "Corretiva")).toBe("Corretiva");
    expect(classeDoTipo("YM16", "Melhoria")).toBe("Outros");
  });
});

describe("painelManutentores", () => {
  const apts = [
    apt({ horas: 6 }), apt({ data: "2026-12-02", horas: 8, ordem: "4000002", tipo: "YM11", classe: "Quebra" }),
    apt({ data: "2026-12-02", horas: -2, ordem: "4000002", tipo: "YM11", classe: "Quebra" }), // estorno abate
    apt({ data: "2026-11-30", horas: 5 }), // fora do período
    apt({ np: "999", nome: "SEM CADASTRO", horas: 3, ordem: "4000009", centroTrabalho: "ELE" }),
  ];
  it("cruza pelo NP sem zeros, soma líquida, utilização, programado, ordens e % por tipo", () => {
    const r = painelManutentores([tec({})], apts, [prog({})], P, "2026-12-04");
    const l = r.linhas[0];
    expect(l.disponivel).toBe(32);
    expect(l.apontado).toBe(12);
    expect(l.utilizacao).toBeCloseTo(12 / 32);
    expect(l.programado).toBe(6);
    expect(l.ordens).toBe(2);
    expect(l.porClasse).toEqual({ Preventiva: 6, Corretiva: 0, Quebra: 6, Outros: 0 });
    // 03 e 04 sem apontamento
    expect(l.alertas).toBe(2);
    expect(r.totais.apontado).toBe(12);
  });
  it("lista quem aponta na IW47 sem cadastro", () => {
    const r = painelManutentores([tec({})], apts, [], P, "2026-12-04");
    expect(r.semCadastro).toEqual([{ np: "999", nome: "SEM CADASTRO", horas: 3, ordens: 1, centros: ["ELE"] }]);
  });
  it("filtra por centro, turno e área", () => {
    const ts = [tec({}), tec({ id: "t2", np: "456", nome: "Técnico Beta", centro: "ELE", turno: "2º turno", area: "Área 2" })];
    expect(painelManutentores(ts, apts, [], P, null, { centro: "ELE" }).linhas.map((l) => l.tecnico.id)).toEqual(["t2"]);
    expect(painelManutentores(ts, apts, [], P, null, { turno: "1º turno" }).linhas.map((l) => l.tecnico.id)).toEqual(["t1"]);
    expect(painelManutentores(ts, apts, [], P, null, { area: "Área 2" }).linhas.map((l) => l.tecnico.id)).toEqual(["t2"]);
  });
});

describe("alertasDoManutentor", () => {
  it("acima da jornada, em férias/ausência e sem apontamento só até o último dia da IW47", () => {
    const t = tec({ feriasInicio: "2026-12-03", feriasFim: "2026-12-03",
      ausenciasHh: [{ tipo: "Treinamento", de: "2026-12-04", ate: "2026-12-04", horas: null }] });
    const a = alertasDoManutentor(t, [apt({ horas: 10 }), apt({ data: "2026-12-03", horas: 2 }), apt({ data: "2026-12-05", horas: 4 })],
      { ini: "2026-12-01", fim: "2026-12-07" }, "2026-12-04");
    expect(a.map((x) => `${x.tipo}@${x.data}`)).toEqual([
      "acima_jornada@2026-12-01", "sem_apontamento@2026-12-02", "em_ausencia@2026-12-03",
    ]);
    expect(a[2].motivo).toBe("férias");
  });
  it("sem data da IW47 não cobra dia sem apontamento", () => {
    expect(alertasDoManutentor(tec({}), [], P, null)).toEqual([]);
  });
});

describe("fichaManutentor", () => {
  it("série diária com jornada zerada nos dias sem HH, equipamentos e apontamentos mais recentes primeiro", () => {
    const f = fichaManutentor(tec({ folga: "2026-12-04" }), [
      apt({ horas: 3, equipamento: "EQ-1" }), apt({ data: "2026-12-02", horas: 5, equipamento: "EQ-2", ordem: "4000002" }),
      apt({ data: "2026-12-02", horas: 1, equipamento: "EQ-1", ordem: "4000003" }),
    ], [], { ini: "2026-12-01", fim: "2026-12-05" }, "2026-12-05");
    expect(f.dias.map((d) => [d.data, d.horas, d.jornada])).toEqual([
      ["2026-12-01", 3, 8], ["2026-12-02", 6, 8], ["2026-12-03", 0, 8], ["2026-12-04", 0, 0], ["2026-12-05", 0, 0],
    ]);
    expect(f.equipamentos).toEqual([{ equipamento: "EQ-2", horas: 5, ordens: 1 }, { equipamento: "EQ-1", horas: 4, ordens: 2 }]);
    expect(f.apontamentos[0].data).toBe("2026-12-02");
    expect(f.alertas.map((a) => a.tipo)).toEqual(["sem_apontamento"]);
  });
});

describe("estornos e ordens", () => {
  it("apontamento estornado por inteiro em outro dia não gera alerta nem conta ordem", () => {
    const apts = [apt({ horas: 8 }), apt({ data: "2026-12-02", horas: 12, ordem: "4000005" }),
      apt({ data: "2026-12-03", horas: -12, ordem: "4000005" }), apt({ data: "2026-12-03", horas: 8, ordem: "4000006" }),
      apt({ data: "2026-12-04", horas: 8, ordem: "4000006", operacao: "0020" })];
    const r = painelManutentores([tec({})], apts, [], P, "2026-12-04");
    expect(r.linhas[0].apontado).toBe(24);
    expect(r.linhas[0].ordens).toBe(2);
    // 02 vira dia sem apontamento (o lançamento foi anulado); nada de "acima da jornada" nem horas negativas
    expect(alertasDoManutentor(tec({}), apts, P, "2026-12-04").map((a) => `${a.tipo}@${a.data}`)).toEqual(["sem_apontamento@2026-12-02"]);
  });
  it("ordem atendida por dois técnicos conta uma vez no total", () => {
    const ts = [tec({}), tec({ id: "t2", np: "456" })];
    const r = painelManutentores(ts, [apt({}), apt({ np: "456" })], [], P, null);
    expect(r.totais.ordens).toBe(1);
  });
});

describe("csvApontamentos", () => {
  it("separador ;, data BR, decimal com vírgula e texto sem fórmula", () => {
    const csv = csvApontamentos([apt({ horas: 1.5, texto: "=HYPERLINK(\"x\")" })]);
    const [cab, l1] = csv.replace("﻿", "").split("\r\n");
    expect(cab.startsWith("Data;Ordem")).toBe(true);
    expect(l1).toContain("01/12/2026;4000001;0010;YM15;Preventiva;EQ-1;1,5;MEC;");
    expect(l1).toContain("'=HYPERLINK");
  });
});
