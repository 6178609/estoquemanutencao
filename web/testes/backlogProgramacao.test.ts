import { describe, expect, it } from "vitest";

import { classificarBacklog, equipamentosComMaisBacklog, resumoBacklog, statusDoBacklog, type OrdemBacklog } from "@/lib/wcm/backlogProgramacao";

// dados fictícios
const o = (ordem: string, x: Partial<OrdemBacklog> = {}) => ({ ordem, tipo: "YM01", texto: "", equipamento: "10000001", objeto: "Máquina 1",
  equipChave: "10000001", centroTrabalho: "", statusUsuario: "PLA", situacao: "Liberada", plano: "", data: null, diasEmAberto: 3,
  prioridade: "", ...x }) as OrdemBacklog;
const op = (ordem: string, centroTrabalho: string, horas: number, cancelada = false) => ({ ordem, centroTrabalho, horas, cancelada });

describe("backlog para programar (regra do script do PCM)", () => {
  const ordens = [
    o("1"), // pronta (MEC_)
    o("2"), // já apontada = a encerrar
    o("3"), // terceiros
    o("4"), // ferramentaria
    o("5"), // sem horas planejadas
    o("6"), // centro incorreto
    o("7", { tipo: "YM11" }), // quebra: fora
    o("8", { statusUsuario: "ELP" }), // status fora da lista
    o("9", { situacao: "Concluída" }), // concluída: fora
    o("10", { statusUsuario: "abc re2" }), // status em minúsculas
    o("11", { centroTrabalho: "ele_f26" }), // sem operações: centro da ordem, sem horas
  ];
  const oper = [op("1", "MEC_F26", 2), op("1", "MEC_F26", 1.5), op("2", "ELE_F26", 3), op("3", "TERC_INT", 4), op("4", "GPM", 1),
    op("5", "MEC_F26", 0), op("6", "LUBRIF_F26", 2), op("10", "ELM_F26", 1), op("10", "ELE_F26", 1, true)];
  const conf = [{ ordem: "2", horas: 1.2 }];
  const itens = classificarBacklog(ordens, oper, conf);
  const classe = (id: string) => itens.find((i) => i.ordem === id)?.classe;

  it("classifica na ordem do script e deixa de fora YM11, status fora da lista e concluídas", () => {
    expect(itens.map((i) => i.ordem)).toEqual(["1", "2", "3", "4", "5", "6", "10", "11"]);
    expect(["1", "2", "3", "4", "5", "6", "10", "11"].map(classe))
      .toEqual(["pronta", "encerrar", "terceiros", "ferramentaria", "sem_tempo", "centro_incorreto", "pronta", "sem_tempo"]);
  });

  it("soma horas, junta centros, especialidade e ignora operação cancelada", () => {
    const um = itens.find((i) => i.ordem === "1")!;
    expect([um.horasPlanejadas, um.horasReais, um.centros, um.especialidade]).toEqual([3.5, 0, "MEC_F26", "Mecânico"]);
    const dez = itens.find((i) => i.ordem === "10")!;
    expect([dez.horasPlanejadas, dez.centros, dez.especialidade, dez.status]).toEqual([1, "ELM_F26", "Eletromecânico", "RE2"]);
    expect(itens.find((i) => i.ordem === "11")!.centros).toBe("ELE_F26");
  });

  it("resumo por classe e equipamentos com mais prontas", () => {
    const r = resumoBacklog(itens);
    expect(r.find((c) => c.id === "pronta")).toMatchObject({ ordens: 2, horas: 4.5 });
    expect(r.reduce((s, c) => s + c.ordens, 0)).toBe(itens.length);
    expect(equipamentosComMaisBacklog(itens)).toEqual([{ equipamento: "10000001", objeto: "Máquina 1", ordens: 2, horas: 4.5 }]);
  });

  it("status do usuário: só os do backlog", () => {
    expect(statusDoBacklog("LIB PRO  REP")).toBe("PRO REP");
    expect(statusDoBacklog("ELP")).toBe("");
  });

  it("estorno que zera (3 casas) não vira pendente a encerrar; ordem repetida conta uma vez", () => {
    const xs = classificarBacklog([o("1"), o("1")], [op("1", "MEC_F26", 2)], [{ ordem: "1", horas: 0.125 }, { ordem: "1", horas: -0.125 }]);
    expect(xs.map((i) => i.classe)).toEqual(["pronta"]);
  });

  it("sem IW38OP nem IW47: tudo sem tempo esperado", () => {
    expect(classificarBacklog([o("1")], null, null).map((i) => i.classe)).toEqual(["sem_tempo"]);
  });
});
