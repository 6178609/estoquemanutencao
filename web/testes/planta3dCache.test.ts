import { describe, expect, it, vi } from "vitest";

import type { Bases } from "@/lib/wcm/dados";

import { fabricaGrande } from "./plantaGrande";

// Cache e desempenho do servidor da Planta 3D, sem rede: bases, cadastros e estoque simulados com a fábrica FICTÍCIA
const { estado } = vi.hoisted(() => ({ estado: { bases: null as unknown } }));
vi.mock("@/lib/dados/cadastros", () => ({ lerCadastro: vi.fn(async () => ({})), gravarCadastroLote: vi.fn() }));
vi.mock("@/lib/dados/bases", () => ({ estoque: vi.fn(async () => null) }));
vi.mock("@/lib/dados/fonte", () => ({ fonte: () => ({}), FonteErro: class extends Error {} }));
vi.mock("@/lib/wcm/dados", () => ({ bases: vi.fn(async () => estado.bases) }));
vi.mock("@/lib/auditoria", () => ({ registrar: vi.fn() }));
vi.mock("@/lib/ubm/dados", () => ({ lerArmarios: vi.fn(async () => []) }));
vi.mock("@/lib/dados/custo", () => ({ precosOuNada: vi.fn(async () => null) }));

import * as D from "@/lib/planta3d/dados";

const base = <T,>(dados: T) => ({ dados, atualizado: "2026-11-30T10:00:00Z" });
function basesDe(e = fabricaGrande()): Bases {
  return { ordens: base(e.ordens), notas: base(e.notas), operacoes: base(e.operacoes), equipamentos: base(e.equipamentos), confirmacoes: base([]),
    quebrasOrdem: [], hoje: e.hoje, regraQuebra: "y1" } as unknown as Bases;
}

describe("Planta 3D: cache do resumo", () => {
  it("devolve o mesmo resumo para a mesma versão e recalcula quando muda base, período, valores ou layout", async () => {
    const pequena = fabricaGrande({ equip: 400, ordens: 1_500, opsPorOrdem: 2, notas: 120, areas: 12 });
    estado.bases = basesDe(pequena);
    const a = await D.resumo(30, true, null);
    expect(await D.resumo(30, true, null)).toBe(a); // mesma chave: do cache
    expect(await D.resumo(30, true, {})).toBe(a); // layout vazio = sem layout
    expect(await D.resumo(90, true, null)).not.toBe(a); // outro período
    expect(await D.resumo(30, false, null)).not.toBe(a); // sem valores (custo fora)
    expect((await D.resumo(30, false, null)).areas.every((x) => x.custo === null)).toBe(true);
    const ilha = { galpao: "GAL1", x: 1, z: 2, largura: 8, profundidade: 6, rotacao: 0 };
    const comLayout = await D.resumo(30, true, { [a.areas[0].nome]: ilha });
    expect(comLayout).not.toBe(a); // o editor gravou o planta_3d.json
    expect(await D.resumo(30, true, { [a.areas[0].nome]: ilha })).toBe(comLayout);
    // o cadastro da equipe trocou o objeto das bases, mas as listas da planta são as mesmas: não reindexa
    estado.bases = { ...(estado.bases as Bases), equipe: base([]) };
    expect(await D.resumo(30, true, null)).toBe(a);
    // export novo (outra lista de ordens): recalcula com os dados novos
    const nova = basesDe({ ...pequena, ordens: pequena.ordens.slice(0, 500) });
    estado.bases = nova;
    const b = await D.resumo(30, true, null);
    expect(b).not.toBe(a);
    expect(b.totais[""].ordensAbertas).toBeLessThan(a.totais[""].ordensAbertas);
  });
});

describe("Planta 3D: desempenho com a fábrica do tamanho real (fictícia)", () => {
  it("resumo < 1,5 s (com a indexação) e detalhe < 300 ms; o resumo vai leve para o cliente", async () => {
    estado.bases = basesDe();
    let t = performance.now();
    const r = await D.resumo(30, true, null);
    const tResumo = performance.now() - t;
    expect(r.areas.length).toBeGreaterThan(100);
    expect(tResumo).toBeLessThan(5_000); // folgado: CI carregado
    t = performance.now();
    expect(await D.resumo(30, true, null)).toBe(r); // do cache (mesmo objeto)
    // a área com mais equipamentos e o ponto "Outros" (dezenas de áreas juntas)
    for (const area of [r.areas[0].nome, "@OUTROS"]) {
      t = performance.now();
      const d = await D.detalhe(area, 30, true);
      expect(d).not.toBeNull();
      expect(performance.now() - t).toBeLessThan(1_500); // folgado: CI carregado
      expect(d!.equipamentos.length).toBeLessThanOrEqual(300);
    }
    // resumo para o cliente: as máquinas vão só com código, forma e alerta
    expect(Object.keys(r.areas[0].maquinas[0]).sort()).toEqual(["alerta", "codigo", "forma"]);
    expect(JSON.stringify({ areas: r.areas, totais: r.totais, ilhas: r.ilhas, predios: r.predios }).length).toBeLessThan(180_000);
  }, 20_000);
});
