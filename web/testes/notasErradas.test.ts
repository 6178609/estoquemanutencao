import { describe, expect, it } from "vitest";

import { notasY1ForaDaQuebra, resumoY1 } from "@/lib/wcm/notasErradas";
import type { Nota } from "@/lib/wcm/preparo";

// dados fictícios
const n = (x: Partial<Nota>) => ({ nota: "1", ordem: "", tipoNota: "Y1", descricao: "", equipamento: "", objeto: "", local: "",
  notificador: "", codigoAbc: "", comOrdem: false, quebra: false, tipoOrdem: "", ...x }) as Nota;
const o = (ordem: string, tipo: string, plano = "") => ({ ordem, tipo, plano });

describe("notas Y1 em ordem que não é quebra", () => {
  const ordens = [o("100", "YM11"), o("200", "YM01"), o("300", "ym03", "PLANO 9"), o("300", "ym03"), o("400", " ym02 "), o("500", "")];
  const notas = [
    n({ nota: "1", ordem: "100", tipoOrdem: "YM11", quebra: true }), // Y1 + YM11 = certa
    n({ nota: "2", ordem: "200", tipoOrdem: "YM01" }), // Y1 + YM01 sem plano = errada
    n({ nota: "3", ordem: "300", tipoOrdem: "YM03" }), // ordem com plano = fora
    n({ nota: "4", ordem: "999", tipoOrdem: "YM01" }), // ordem fora da IW38 (tipo veio da IW47) = fora
    n({ nota: "5", ordem: "" }), // sem ordem = fora
    n({ nota: "6", ordem: "200", tipoNota: "Y2", tipoOrdem: "YM01" }), // não é Y1
    n({ nota: "7", ordem: "400", tipoNota: " y1 ", tipoOrdem: "YM02" }), // tipo com espaço/minúscula
    n({ nota: "8", ordem: "500", tipoOrdem: "YM01" }), // IW38 com o tipo vazio, tipo da IW38OP = errada
  ];
  const fora = notasY1ForaDaQuebra(notas, ordens);

  it("acusa só Y1 com ordem da IW38 que não é YM11 e não tem plano", () => {
    expect(fora.map((x) => x.nota)).toEqual(["2", "7", "8"]);
    expect(fora.map((x) => x.tipoOrdemIw38)).toEqual(["YM01", "YM02", "YM01"]);
  });

  it("resume as Y1", () => {
    expect(resumoY1(notas, fora)).toEqual({ y1: 7, comOrdem: 6, quebras: 1, fora: 3 });
  });

  it("sem ordens nem notas, lista vazia", () => {
    expect(notasY1ForaDaQuebra([], [])).toEqual([]);
    expect(notasY1ForaDaQuebra(notas, [])).toEqual([]);
  });

  it("regra ym11 (IW28 sem Y1 suficientes): lista vazia", () => {
    expect(notasY1ForaDaQuebra(notas, ordens, "ym11")).toEqual([]);
  });
});
