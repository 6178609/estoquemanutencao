import { describe, expect, it } from "vitest";

import { caminho, contadores, descendentes, filtrarLista, inativo, lerFiltroLista, montarArvore, nivelDe, opcoesLista, ordenarLista, SEM_ABC,
  type EquipLista } from "@/lib/equipamentos/lista";
import { prepararEquipamentos } from "@/lib/wcm/preparo";

/** Só dados fictícios. */
const EQ: EquipLista[] = [
  { equipamento: "90000001", denominacao: "LINHA FICTICIA 1", campo: "LIN-01", codigoAbc: "A", localizacao: "GAL1", centroCusto: "CC10",
    statusSistema: "LIDI", statusUsuario: "PROD", inventario: "INV-77", superior: "" },
  { equipamento: "90000002", denominacao: "PRENSA FICTICIA", campo: "PRE-01", codigoAbc: "B", localizacao: "GAL1", centroCusto: "CC10",
    statusSistema: "LIDI", superior: "90000001" },
  { equipamento: "90000003", denominacao: "MOTOR DA PRENSA", campo: "", codigoAbc: "", localizacao: "GAL1", centroCusto: "CC10",
    statusSistema: "LIDI", superior: "90000002" },
  { equipamento: "90000004", denominacao: "BOMBA ANTIGA", campo: "BOM-09", codigoAbc: "C", localizacao: "GAL2", centroCusto: "CC20",
    statusSistema: "INAT LIDI MREL", superior: "" },
  { equipamento: "90000005", denominacao: "ESTEIRA (DESATIVADA)", campo: "", codigoAbc: "C", localizacao: "GAL2", centroCusto: "CC20",
    statusSistema: "LIDI", superior: "90000001" },
  // ciclo: 6 → 7 → 6
  { equipamento: "90000006", denominacao: "CICLO A", codigoAbc: "B", localizacao: "UTIL", statusSistema: "LIDI", superior: "90000007" },
  { equipamento: "90000007", denominacao: "CICLO B", codigoAbc: "B", localizacao: "UTIL", statusSistema: "LIDI", superior: "90000006" },
  // pai que não existe e pai = o próprio
  { equipamento: "90000008", denominacao: "ORFAO", codigoAbc: "A", localizacao: "UTIL", superior: "99999999" },
  { equipamento: "90000009", denominacao: "SI MESMO", codigoAbc: "A", localizacao: "UTIL", superior: "90000009" },
];
const arv = montarArvore(EQ);
const filtro = (p: Record<string, string>) => filtrarLista(EQ, lerFiltroLista(p), arv).map((e) => e.equipamento);

describe("inativo", () => {
  it("INAT (ou MREL) no status do sistema, ou DESATIVADO na denominação", () => {
    expect(inativo(EQ[3])).toBe(true);
    expect(inativo(EQ[4])).toBe(true);
    expect(inativo({ denominacao: "X", statusSistema: "MREL" })).toBe(true);
    expect(inativo({ denominacao: "INATIVADOR", statusSistema: "LIDI" })).toBe(false);
    expect(inativo({ denominacao: "PRENSA" })).toBe(false);
    // posição vaga: mesma regra da Gestão de ativos
    expect(inativo({ denominacao: "VAGO POSICAO X", statusSistema: "LIDI" })).toBe(true);
  });
});

describe("filtros e busca", () => {
  it("esconde os inativos por padrão e mostra com linat=1", () => {
    expect(filtro({})).not.toContain("90000004");
    expect(filtro({})).not.toContain("90000005");
    expect(filtro({ linat: "1" })).toHaveLength(EQ.length);
  });

  it("busca por código, denominação, TAG e nº de inventário (sem acento e maiúsculas)", () => {
    expect(filtro({ lq: "pre-01" })).toEqual(["90000002"]);
    expect(filtro({ lq: "inv-77" })).toEqual(["90000001"]);
    expect(filtro({ lq: "motor prensa" })).toEqual(["90000003"]);
    expect(filtro({ lq: "90000008" })).toEqual(["90000008"]);
  });

  it("ABC (com Sem ABC), localização, centro de custo e status por palavra", () => {
    expect(filtro({ labc: "A" })).toEqual(["90000001", "90000008", "90000009"]);
    expect(filtro({ labc: SEM_ABC })).toEqual(["90000003"]);
    expect(filtro({ lloc: "GAL2", linat: "1" })).toEqual(["90000004", "90000005"]);
    expect(filtro({ lcc: "CC10" })).toEqual(["90000001", "90000002", "90000003"]);
    expect(filtro({ lsis: "MREL", linat: "1" })).toEqual(["90000004"]);
    expect(filtro({ lusu: "PROD" })).toEqual(["90000001"]);
    expect(filtro({ labc: "-" })).toHaveLength(filtro({}).length); // "-" = todos
  });

  it("nível na árvore: raiz ou filho", () => {
    expect(filtro({ lniv: "raiz" })).toEqual(["90000001", "90000008", "90000009"]);
    expect(filtro({ lniv: "filho" })).toEqual(["90000002", "90000003", "90000006", "90000007"]);
  });

  it("ordena pela TAG e deixa sem TAG no fim, pelo código", () => {
    expect(ordenarLista(EQ.slice(0, 5)).map((e) => e.equipamento)).toEqual(["90000004", "90000001", "90000002", "90000003", "90000005"]);
  });
});

describe("contadores e opções", () => {
  it("total, por ABC, sem ABC, sem TAG, inativos e filhos", () => {
    const c = contadores(EQ, arv);
    expect(c).toMatchObject({ total: 9, semAbc: 1, semTag: 6, inativos: 2, filhos: 5 });
    expect(c.porAbc).toEqual({ A: 3, B: 3, C: 2 });
  });

  it("opções dos filtros contam só os ativos, a não ser com inativos", () => {
    const o = opcoesLista(EQ, false);
    expect(o.abc.map((x) => x.valor)).toEqual(["A", "B", SEM_ABC]);
    expect(opcoesLista(EQ, true).abc.map((x) => x.valor)).toEqual(["A", "B", "C", SEM_ABC]);
    expect(o.loc.find((x) => x.valor === "GAL2")).toBeUndefined();
    expect(opcoesLista(EQ, true).sis.find((x) => x.valor === "INAT")?.n).toBe(1);
  });
});

describe("árvore do ativo", () => {
  it("pai → filhos e o caminho do mais alto ao imediato", () => {
    expect(arv.filhos.get("90000001")).toEqual(["90000002", "90000005"]);
    expect(caminho(arv, "90000003")).toEqual({ pais: ["90000001", "90000002"], ciclo: false });
    expect(descendentes(arv, "90000001")).toBe(3);
    expect(nivelDe(arv, "90000001")).toBe("raiz");
  });

  it("pai inexistente e pai = o próprio viram raiz", () => {
    expect(nivelDe(arv, "90000008")).toBe("raiz");
    expect(arv.paiInexistente.get("90000008")).toBe("99999999");
    expect(nivelDe(arv, "90000009")).toBe("raiz");
    expect(caminho(arv, "90000009")).toEqual({ pais: [], ciclo: false });
  });

  it("ciclo na hierarquia não trava: caminho para e avisa", () => {
    expect(caminho(arv, "90000006")).toEqual({ pais: ["90000007"], ciclo: true });
    expect(descendentes(arv, "90000006")).toBe(1);
  });
});

describe("export antigo do IH08 (só as 5 primeiras colunas)", () => {
  const antigo = prepararEquipamentos([
    { Equipamento: "90000101", "Denominação do objeto técnico": "MAQUINA FICTICIA", "Localização": "GAL1", "Local de instalação": "X-1", "Status do sistema": "LIDI" },
    { Equipamento: "90000102", "Denominação do objeto técnico": "OUTRA (DESATIVADA)", "Localização": "GAL1", "Local de instalação": "X-1", "Status do sistema": "LIDI" },
  ], false);

  it("lê com os campos novos vazios e a lista funciona", () => {
    expect(antigo[0]).toMatchObject({ campo: "", centroCusto: "", superior: "", inventario: "", codigoAbc: "", valorAquisicao: 0 });
    const a = montarArvore(antigo);
    expect(a.pai.size).toBe(0);
    expect(filtrarLista(antigo, lerFiltroLista({}), a).map((e) => e.equipamento)).toEqual(["90000101"]);
    expect(contadores(antigo, a)).toMatchObject({ total: 2, semAbc: 2, semTag: 2, inativos: 1, filhos: 0 });
  });

  it("valor de aquisição do IH08 completo", () => {
    const [e] = prepararEquipamentos([{ Equipamento: "90000201", "Denominação do objeto técnico": "X", "Valor de aquisição": "1.234,50" }], false);
    expect(e.valorAquisicao).toBe(1234.5);
  });
});

describe("busca pelo nome do ativo (erro relatado em 30/11/2026)", () => {
  const eq = (equipamento: string, denominacao: string, campo = "") => ({ equipamento, denominacao, campo, statusSistema: "LIDI" });
  const base = [eq("90011404", "PRENSA XY 05 - SISTEMA DE ESTRUTURA", "90001473"), eq("90021400", "PRENSA XY 14 - SISTEMA DE CONTROLE", "90002000"),
    eq("90031400", "PRENSA XY 140 - BASE")];
  const busca = (q: string) => filtrarLista(base, { ...lerFiltroLista({}), q }).map((e) => e.equipamento);
  it("número do nome não casa no meio de código ou TAG", () => {
    expect(busca("PRENSA XY 14")).toEqual(["90021400", "90031400"]);
    expect(busca("prensa xy 05")).toEqual(["90011404"]);
  });
  it("código do SAP inteiro ou parte com 5+ dígitos continua achando", () => {
    expect(busca("90011404")).toEqual(["90011404"]);
    expect(busca("11404")).toEqual(["90011404"]);
  });
});
