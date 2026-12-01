import { beforeEach, describe, expect, it, vi } from "vitest";

// gravação da Planta 3D sem rede: cadastro e auditoria simulados (dados fictícios)
const { cads, gravar, registrar } = vi.hoisted(() => ({ cads: {} as Record<string, Record<string, unknown>>, gravar: vi.fn(), registrar: vi.fn() }));
vi.mock("@/lib/dados/cadastros", () => ({ lerCadastro: vi.fn(async (n: string) => (cads[n] ??= {})), gravarCadastroLote: gravar }));
vi.mock("@/lib/dados/bases", () => ({ estoque: vi.fn(async () => null) }));
vi.mock("@/lib/dados/fonte", () => ({ fonte: () => null, FonteErro: class extends Error {} }));
vi.mock("@/lib/wcm/dados", () => ({ bases: vi.fn() }));
vi.mock("@/lib/auditoria", () => ({ registrar }));
vi.mock("@/lib/ubm/dados", () => ({ lerArmarios: vi.fn(async () => []) }));
vi.mock("@/lib/dados/custo", () => ({ precosOuNada: vi.fn(async () => null) }));

import * as D from "@/lib/planta3d/dados";
import { itensParaGravar, layoutFinal, PREDIOS_CONFIG } from "@/lib/planta3d/layout";

const editor = { login: "ed", nome: "Editor Fictício", funcao: "analista", perfil: "editor" };
const ilha = { area: "PRENSAS", galpao: "GAL1", x: 1, z: 2, largura: 8, profundidade: 6, rotacao: 0 };
const predio = { galpao: "GAL1", nome: "Bloco", x: 0, z: 0, largura: 60, profundidade: 70, rotacao: 0, localizacoes: ["GAL1"] };

describe("Planta 3D: quem edita", () => {
  it("editor fora de Terceiro/Manutentor e fora da demonstração", () => {
    expect(D.podeEditarPlanta(editor)).toBe(true);
    expect(D.podeEditarPlanta({ ...editor, perfil: "leitor" })).toBe(false);
    expect(D.podeEditarPlanta({ ...editor, funcao: "manutentor", abas: ["planta_3d"] })).toBe(false);
    expect(D.podeEditarPlanta({ ...editor, funcao: "terceiro", abas: ["planta_3d"] })).toBe(false);
    expect(D.podeEditarPlanta({ ...editor, demo: true })).toBe(false);
    expect(D.podeEditarPlanta({ ...editor, abas: ["estoque"] })).toBe(false); // não vê a aba
  });
});

describe("Planta 3D: gravação", () => {
  beforeEach(() => { gravar.mockClear(); registrar.mockClear(); for (const k of Object.keys(cads)) delete cads[k]; });

  it("valida no servidor, reescreve o cadastro (o que não veio sai) e registra a auditoria", async () => {
    cads[D.ARQ] = { ANTIGA: { x: 0, z: 0, largura: 5, profundidade: 5 } };
    await D.salvarLayout(editor, [ilha], [predio]);
    const [arq, lote] = gravar.mock.calls[0];
    expect(arq).toBe("planta_3d.json");
    expect(lote.PRENSAS).toMatchObject({ x: 1, z: 2, galpao: "GAL1" });
    expect(lote["galpao:GAL1"]).toMatchObject({ nome: "Bloco", largura: 60 });
    expect(lote.ANTIGA).toBeNull();
    expect(lote["galpao:ETE"]).toEqual({ oculto: true }); // da configuração e fora do envio
    expect(registrar).toHaveBeenCalledWith("ed", "planta_3d_layout", "planta_3d.json", { ilhas: 1, predios: 1 });
  });
  it("recusa sem permissão, na demonstração e com item inválido (nada gravado)", async () => {
    await expect(D.salvarLayout({ ...editor, demo: true }, [ilha], [predio])).rejects.toThrow(/demonstração/);
    await expect(D.salvarLayout({ ...editor, funcao: "terceiro", abas: ["planta_3d"] }, [ilha], [predio])).rejects.toThrow(/editores/);
    await expect(D.salvarLayout(editor, [{ ...ilha, x: 99999 }], [predio])).rejects.toThrow(/inválid/);
    await expect(D.salvarLayout(editor, "x", [])).rejects.toThrow();
    expect(gravar).not.toHaveBeenCalled();
  });
  it("restaurar grade: tira só as ilhas; os prédios gravados ficam", async () => {
    cads[D.ARQ] = { PRENSAS: { x: 1 }, "galpao:GAL1": { x: 0 } };
    expect(await D.restaurarGrade(editor)).toBe(1);
    expect(gravar.mock.calls[0][1]).toEqual({ PRENSAS: null });
    expect(registrar).toHaveBeenCalledWith("ed", "planta_3d_restaurar", "planta_3d.json", { ilhas: 1 });
  });
});

describe("Planta 3D: itens para gravar e prédio oculto", () => {
  it("dois prédios com a mesma Localização são recusados; prédio oculto sai do layout", () => {
    expect(itensParaGravar([], [predio, predio]).erro).toMatch(/mesma chave/);
    expect(itensParaGravar([], [predio, { ...predio, galpao: "OUTRO" }]).erro).toMatch(/GAL1 está em dois prédios/);
    const r = itensParaGravar([], PREDIOS_CONFIG.filter((p) => p.galpao !== "ETE"));
    expect(r.itens?.["galpao:ETE"]).toEqual({ oculto: true });
    const l = layoutFinal([], r.itens);
    expect(l.predios.some((p) => p.galpao === "ETE")).toBe(false);
    expect(l.predios.some((p) => p.galpao === "GAL1")).toBe(true);
  });
});

describe("Planta 3D: alinhamento ao satélite (geo:ref)", () => {
  beforeEach(() => { gravar.mockClear(); registrar.mockClear(); for (const k of Object.keys(cads)) delete cads[k]; });
  const geo = { lat: -7.1404, lon: -34.9887, escala: 1.08, rotacao: -2.5 };

  it("grava o geo:ref validado junto com o layout", async () => {
    await D.salvarLayout(editor, [ilha], [predio], geo);
    expect(gravar.mock.calls[0][1]["geo:ref"]).toEqual(geo);
    expect(registrar).toHaveBeenCalledWith("ed", "planta_3d_layout", "planta_3d.json", { ilhas: 1, predios: 1, geo });
  });
  it("Salvar sem geo e Restaurar grade mantêm o alinhamento gravado", async () => {
    cads[D.ARQ] = { "geo:ref": geo, ANTIGA: { x: 0 } };
    await D.salvarLayout(editor, [ilha], [predio]);
    expect(gravar.mock.calls[0][1]).not.toHaveProperty("geo:ref");
    expect(gravar.mock.calls[0][1].ANTIGA).toBeNull();
    gravar.mockClear();
    expect(await D.restaurarGrade(editor)).toBe(1);
    expect(gravar.mock.calls[0][1]).toEqual({ ANTIGA: null });
  });
  it("geo inválido é recusado e nada é gravado", async () => {
    await expect(D.salvarLayout(editor, [ilha], [predio], { ...geo, escala: 5 })).rejects.toThrow(/Alinhamento/);
    await expect(D.salvarLayout(editor, [ilha], [predio], { ...geo, lat: -7.2 })).rejects.toThrow(/Alinhamento/);
    expect(gravar).not.toHaveBeenCalled();
  });
});
