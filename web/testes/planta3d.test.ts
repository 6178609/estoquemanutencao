import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { fabricaDemo, lugarDemo, pecasDemo } from "@/lib/planta3d/demo";
import {
  aplicarSalvos, layoutFinal, montarLayout, PREDIOS_CONFIG, predioDaArea, prediosFinais, PREFIXO_GALPAO, tamanhoIlha, validarPosicao, validarPredio, type Predio,
} from "@/lib/planta3d/layout";
import { TOKENS } from "@/lib/planta3d/paleta";
import {
  agregarAreas, buscarAtivos, detalhar, etapasDaOrdem, formaDe, indexar, lerPeriodo, LIMITES, lugaresDosEquipamentos, mtbfMttr, nomeArea, nomeGalpao, ordemAberta, ordemMaisCritica, resumir, rodapeDaArea,
  SEM_GALPAO, SEM_LOCAL, semaforo, type EntradaPlanta, type QuebraPlanta,
} from "@/lib/planta3d/regras";
import type { Equipamento, Nota, Operacao, Ordem } from "@/lib/wcm/preparo";

// dados FICTÍCIOS (nada da empresa)
const HOJE = 20_000;
const eq = (codigo: string, x: Partial<Equipamento> = {}): Equipamento => ({ equipamento: codigo, denominacao: `Máquina ${codigo}`, localizacao: "GALX",
  codigoAbc: "B", local: "", desativado: false, campo: "", centroCusto: "", centroTrabalho: "", statusSistema: "LIDI", statusUsuario: "",
  inventario: "", superior: "", inativo: false, ...x });
const ordem = (n: string, x: Partial<Ordem> = {}): Ordem => ({ ordem: n, tipo: "YM12", prioridade: "3", texto: "", equipamento: "", objeto: "", local: "",
  centroTrabalho: "", centroCusto: "", localizacao: "", centro: "", plano: "", statusSistema: "ABER", statusUsuario: "", inicio: HOJE - 2, fim: HOJE,
  entrada: HOJE - 3, criadoPor: "", custoReal: 0, custoPlanejado: 0, comPlano: false, natureza: "Backlog", situacao: "Aberta", data: HOJE - 2,
  atrasada: false, diasEmAberto: 2, duracao: 2, equipChave: x.equipamento ?? "", setor: "", busca: "", campo: "", ...x });
const nota = (n: string, x: Partial<Nota> = {}): Nota => ({ nota: n, ordem: "", tipoNota: "Y1", descricao: "", equipamento: "", objeto: "", local: "",
  centroTrabalho: "", localizacao: "", notificador: "", criadoPor: "", codigoAbc: "", plano: "", inicioAvaria: null, fimAvaria: null, dataNota: HOJE - 1,
  comParada: false, horasParado: 0, comOrdem: false, data: HOJE - 1, dias: 1, equipChave: x.equipamento ?? "", setor: "", tipoOrdem: "", quebra: true, ...x });
const op = (o: string, n: string, status: string): Operacao => ({ ordem: o, operacao: n, tipo: "YM13", centroTrabalho: "", equipamento: "", objeto: "", local: "",
  textoOperacao: "", unidade: "H", statusSistema: status, horas: 1, pessoas: 1, inicio: HOJE, fimReal: null, concluida: false, cancelada: false, setor: "" });
const quebra = (equip: string, data: number, x: Partial<QuebraPlanta> = {}): QuebraPlanta => ({ equipChave: equip, data, horasReparo: 2, local: "", localizacao: "",
  ordem: "", nota: "", descricao: "", objeto: "", ...x });

function entrada(): EntradaPlanta {
  return {
    hoje: HOJE,
    equipamentos: [
      eq("100", { codigoAbc: "A", localizacao: "GAL1", local: "F-PRE-01", denominacao: "Prensa hidráulica 01" }),
      eq("101", { superior: "100", localizacao: "GAL1", denominacao: "Motor da prensa" }), // herda a área do superior
      eq("102", { localizacao: "GAL1", local: "F-PRE-01", denominacao: "Prensa hidráulica 02" }), // aprende pela mesma posição do IH08
      eq("103", { localizacao: "GAL1", statusSistema: "INAT", denominacao: "Prensa reserva" }), // inativo: fora
      eq("200", { codigoAbc: "C", localizacao: "GAL2", denominacao: "Compressor 01" }),
      eq("300", { localizacao: "0001", denominacao: "Bomba avulsa" }),
    ],
    ordens: [
      ordem("1", { equipamento: "100", local: "Prensas", localizacao: "GAL1", custoReal: 500 }),
      ordem("2", { equipamento: "100", local: "PRENSAS", localizacao: "GAL1", situacao: "Concluída", custoReal: 300, plano: "77", comPlano: true, inicio: HOJE }),
      ordem("3", { equipamento: "200", local: "Utilidades", localizacao: "GAL2" }),
      ordem("4", { equipamento: "", local: "", localizacao: "" }),
    ],
    notas: [nota("9", { equipamento: "200", local: "UTILIDADES", localizacao: "GAL2" })],
    operacoes: [op("2", "0010", "CONF"), op("2", "0020", "LIB")],
    quebras: [quebra("100", HOJE - 2, { local: "PRENSAS" }), quebra("200", HOJE - 20, { local: "UTILIDADES", horasReparo: 4 })],
  };
}

describe("áreas e galpões", () => {
  it("nome da área e do galpão (vazio e 0001 = sem galpão)", () => {
    expect(nomeArea("  Prensas   hidr ")).toBe("PRENSAS HIDR");
    expect(nomeArea("")).toBe(SEM_LOCAL);
    expect(nomeGalpao("gal1")).toBe("GAL1");
    expect(nomeGalpao("0001")).toBe(SEM_GALPAO);
    expect(nomeGalpao(" ")).toBe(SEM_GALPAO);
  });
  it("área do equipamento: ordens/notas, superior, mesma posição do IH08; ciclo não trava", () => {
    const e = entrada();
    const l = lugaresDosEquipamentos(e.equipamentos, e.ordens, e.notas);
    expect(l.get("100")).toEqual({ area: "PRENSAS", galpao: "GAL1" });
    expect(l.get("101")?.area).toBe("PRENSAS");
    expect(l.get("102")?.area).toBe("PRENSAS");
    expect(l.get("200")?.area).toBe("UTILIDADES");
    expect(l.get("300")).toEqual({ area: SEM_LOCAL, galpao: SEM_GALPAO });
    const ciclo = lugaresDosEquipamentos([eq("A", { superior: "B" }), eq("B", { superior: "A" })], [], []);
    expect(ciclo.get("A")?.area).toBe(SEM_LOCAL);
  });
});

describe("semáforo", () => {
  it("vermelho: quebra nos últimos 7 dias ou backlog alto; amarelo: quebra no período ou backlog médio", () => {
    expect(semaforo({ quebras7d: 1, quebras: 1, ordensAbertas: 0, equipamentos: 5 })).toBe("vermelho");
    expect(semaforo({ quebras7d: 0, quebras: 0, ordensAbertas: LIMITES.backlogAlto * 2, equipamentos: 2 })).toBe("vermelho");
    expect(semaforo({ quebras7d: 0, quebras: 1, ordensAbertas: 0, equipamentos: 5 })).toBe("amarelo");
    expect(semaforo({ quebras7d: 0, quebras: 0, ordensAbertas: 6, equipamentos: 2 })).toBe("amarelo"); // 3 por equipamento
    expect(semaforo({ quebras7d: 0, quebras: 0, ordensAbertas: 5, equipamentos: 2 })).toBe("verde");
    expect(semaforo({ quebras7d: 0, quebras: 0, ordensAbertas: 2, equipamentos: 0 })).toBe("verde"); // área sem equipamento conta 1
  });
  it("MTBF e MTTR pela fórmula dos indicadores", () => {
    expect(mtbfMttr([quebra("A", 1), quebra("A", 5), quebra("B", 9, { horasReparo: null })], 30)).toEqual({ mtbf: (30 * 2) / 3, mttr: 2 });
    expect(mtbfMttr([], 30)).toEqual({ mtbf: null, mttr: null });
  });
  it("ordem aberta = Aberta/Liberada com data até hoje", () => {
    expect(ordemAberta(ordem("1"), HOJE)).toBe(true);
    expect(ordemAberta(ordem("1", { data: HOJE + 3 }), HOJE)).toBe(false);
    expect(ordemAberta(ordem("1", { situacao: "Concluída" }), HOJE)).toBe(false);
  });
  it("período: só os do seletor, padrão 30", () => {
    expect(lerPeriodo("90")).toBe(90);
    expect(lerPeriodo("31")).toBe(30);
    expect(lerPeriodo(undefined)).toBe(30);
  });
});

describe("resumo da planta", () => {
  const e = entrada();
  const r = resumir(e, 30, true);
  const prensas = r.areas.find((a) => a.nome === "PRENSAS")!;
  it("conta só ativos, ordens abertas e quebras do período, com semáforo e máquinas raiz", () => {
    expect(prensas.galpao).toBe("GAL1");
    expect(prensas.equipamentos).toBe(3); // 100, 101, 102 (103 inativo fora)
    expect(prensas.classeA).toBe(1);
    expect(prensas.ordensAbertas).toBe(1);
    expect(prensas.quebras7d).toBe(1);
    expect(prensas.situacao).toBe("vermelho");
    expect(prensas.maquinas.map((m) => m.codigo)).toEqual(["100", "102"]); // 101 é componente (filho)
    expect(prensas.maquinas[0]).toMatchObject({ forma: "prensa", alerta: true });
    expect(prensas.custo).toBe(800);
    const util = r.areas.find((a) => a.nome === "UTILIDADES")!;
    expect(util.situacao).toBe("amarelo");
  });
  it("ordem sem local nem equipamento vai para Sem local; totais por galpão e da fábrica", () => {
    expect(r.areas.some((a) => a.nome === SEM_LOCAL)).toBe(true);
    expect(r.totais[""].quebras).toBe(2);
    expect(r.totais.GAL1.quebras).toBe(1);
    expect(r.totais.GAL1.mtbf).toBe(30);
    expect(r.grupos.at(-1)).toBe(SEM_GALPAO);
  });
  it("sem permissão de valores, sem custo", () => {
    expect(resumir(e, 30, false).areas.every((a) => a.custo === null)).toBe(true);
  });
  it("forma da máquina pelo nome", () => {
    expect(formaDe("Injetora 03")).toBe("injetora");
    expect(formaDe("Esteira de montagem")).toBe("esteira");
    expect(formaDe("Caldeira")).toBe("tanque");
    expect(formaDe("Robô de cola")).toBe("robo");
    expect(formaDe("Painel")).toBe("caixa");
  });
});

describe("detalhe e busca", () => {
  const e = entrada();
  it("detalhe da área: números, preventivas do mês (Tx. Execução do P1M), equipamentos e bad actors", () => {
    const d = detalhar(e, "prensas", 30, true)!;
    expect(d.nome).toBe("PRENSAS");
    expect(d.numeros.preventivas).toBe(1);
    expect(d.numeros.operacoes).toBe(2);
    expect(d.numeros.finalizadas).toBe(1);
    expect(d.numeros.taxaExecucao).toBe(0.5);
    expect(d.equipamentos[0]).toMatchObject({ codigo: "100", abc: "A" });
    expect(d.badActors[0]).toMatchObject({ codigo: "100", quebras: 1, custo: 800 });
    expect(detalhar(e, "prensas", 30, false)!.numeros.custo).toBeNull();
    expect(detalhar(e, "nao existe", 30, true)).toBeNull();
  });
  it("busca de ativo pela regra da lista de Equipamentos (começo das palavras), sem inativos", () => {
    const ix = indexar(e);
    expect(buscarAtivos(ix, "prensa hid").map((a) => a.codigo)).toEqual(["100", "102"]);
    expect(buscarAtivos(ix, "ensa")).toEqual([]);
    expect(buscarAtivos(ix, "reserva")).toEqual([]);
    expect(buscarAtivos(ix, "compressor")[0]).toMatchObject({ area: "UTILIDADES", galpao: "GAL2" });
  });
});

describe("layout: prédios e ilhas", () => {
  const areas = [
    { nome: "A1", galpao: "GAL1", equipamentos: 9, maquinas: Array(9).fill(null) },
    { nome: "A2", galpao: "GAL1", equipamentos: 2, maquinas: Array(2).fill(null) },
    { nome: "B1", galpao: "NOVO", equipamentos: 4, maquinas: Array(4).fill(null) },
    { nome: "DRY BLEND 2", galpao: "GAL1", equipamentos: 1, maquinas: [null] },
    { nome: "S", galpao: SEM_GALPAO, equipamentos: 1, maquinas: [null] },
  ];
  const cfg: Predio[] = [
    { galpao: "P1", nome: "Bloco", x: 0, z: 0, largura: 40, profundidade: 30, rotacao: 0, localizacoes: ["GAL1"] },
    { galpao: "RES", nome: "Resíduos", x: 100, z: 0, largura: 20, profundidade: 20, rotacao: 0, palavras: ["DRY BLEND", "RESIDUO"] },
    { galpao: "CEN", nome: "Prédio", x: -100, z: 0, largura: 20, profundidade: 20, rotacao: 0, apoio: true },
  ];
  it("área → prédio: palavra-chave antes da Localização (palavra inteira), senão sem prédio", () => {
    expect(predioDaArea("DRY BLEND 2", "GAL1", cfg)).toBe("RES");
    expect(predioDaArea("Resíduos sólidos", "GAL9", cfg)).toBe("RES");
    expect(predioDaArea("A1", "gal1", cfg)).toBe("P1");
    expect(predioDaArea("B1", "NOVO", cfg)).toBeNull();
    expect(predioDaArea("PALETES", "", PREDIOS_CONFIG)).toBe("OUTROS"); // "ETE" não casa no meio da palavra
    expect(predioDaArea("ETE - BOMBAS", "", PREDIOS_CONFIG)).toBe("ETE");
    expect(predioDaArea("SUBESTAÇÃO 1", "", PREDIOS_CONFIG)).toBe("GERADOR");
    expect(predioDaArea("ALMOXARIFADO", "GAL2", PREDIOS_CONFIG)).toBe("ALMOX");
    expect(predioDaArea("LINHA 3", "GAL2", PREDIOS_CONFIG)).toBe("GAL2");
    expect(predioDaArea("LINHA 3", "GAL9", cfg)).toBeNull(); // sem ponto "Outros" configurado
  });
  it("ilhas dentro do prédio; sem prédio e sem galpão ficam fora; prédios sem área aparecem", () => {
    const l = montarLayout(areas, cfg);
    const a1 = l.ilhas.find((i) => i.area === "A1")!;
    expect(a1.galpao).toBe("P1");
    expect(Math.abs(a1.x) + a1.largura / 2).toBeLessThanOrEqual(20);
    expect(Math.abs(a1.z) + a1.profundidade / 2).toBeLessThanOrEqual(15);
    expect(l.ilhas.find((i) => i.area === "DRY BLEND 2")?.galpao).toBe("RES");
    expect(l.ilhas.some((i) => i.area === "S" || i.area === "B1")).toBe(false);
    expect(l.predios.map((p) => p.galpao).sort()).toEqual(["CEN", "P1", "RES"]);
  });
  it("sem nenhum prédio configurado: um prédio automático por Localização", () => {
    const l = montarLayout(areas, []);
    expect(l.predios.map((p) => p.galpao).sort()).toEqual(["GAL1", "NOVO"]);
    const novo = l.predios.find((p) => p.galpao === "NOVO")!, gal1 = l.predios.find((p) => p.galpao === "GAL1")!;
    expect(novo.x - novo.largura / 2).toBeGreaterThan(gal1.x + gal1.largura / 2);
  });
  it("prédio girado leva as ilhas junto", () => {
    const g = montarLayout(areas.slice(0, 1), [{ ...cfg[0], rotacao: 90 }]).ilhas[0];
    expect(g.rotacao).toBe(90);
    const reto = montarLayout(areas.slice(0, 1), cfg).ilhas[0];
    expect([g.x + 0, g.z + 0]).toEqual([-reto.z + 0, reto.x + 0]);
  });
  it("tamanho da ilha cresce com as máquinas", () => {
    expect(tamanhoIlha(1).largura).toBeLessThan(tamanhoIlha(12).largura);
  });
  it("configuração marcada pelo usuário: galpões, almoxarifado, Fase 1 hibernada, ETE, resíduos, gerador, grupos e ponto Outros; sem sobreposição", () => {
    const principais = PREDIOS_CONFIG.filter((p) => !p.apoio && !p.membroDe);
    expect(principais.map((p) => p.galpao)).toEqual(["GAL1", "GAL2", "GAL3", "ALMOX", "FASE1", "ETE", "RESIDUOS", "GERADOR", "UTIL", "ADMIN", "OUTROS"]);
    expect(PREDIOS_CONFIG.find((p) => p.galpao === "FASE1")?.hibernado).toBe(true);
    for (const l of ["DESEN", "SRI", "F26", "0001"]) expect(PREDIOS_CONFIG.some((p) => p.localizacoes?.includes(l)), l).toBe(false);
    for (const [i, a] of PREDIOS_CONFIG.entries()) for (const b of PREDIOS_CONFIG.slice(i + 1)) {
      const sobrepoe = Math.abs(a.x - b.x) * 2 < a.largura + b.largura && Math.abs(a.z - b.z) * 2 < a.profundidade + b.profundidade;
      expect(sobrepoe, `${a.galpao} × ${b.galpao}`).toBe(false);
    }
  });
  it("validação: encaixa na grade, gira em 90°, recusa fora dos limites; listas do prédio em maiúsculas", () => {
    expect(validarPosicao({ area: " a1 ", galpao: "gal1", x: "10,4", z: 3.6, largura: 8.2, profundidade: 6, rotacao: 95 }))
      .toEqual({ area: "A1", galpao: "GAL1", x: 10, z: 4, largura: 8, profundidade: 6, rotacao: 90 });
    expect(validarPosicao({ area: "A", x: 9999, z: 0, largura: 8, profundidade: 6 })).toBeNull();
    // lado abaixo do mínimo é ajustado (grade encolhida), não recusado
    expect(validarPosicao({ area: "A", x: 0, z: 0, largura: 1, profundidade: 6 })!.largura).toBe(3);
    expect(validarPosicao({ area: "", x: 0, z: 0, largura: 8, profundidade: 6 })).toBeNull();
    expect(validarPosicao("x")).toBeNull();
    expect(validarPredio({ galpao: "gal9", nome: "", x: 1, z: 1, largura: 50, profundidade: 40, rotacao: -90, localizacoes: [" gal3 ", "gal3", 7], hibernado: true }))
      .toEqual({ galpao: "GAL9", nome: "GAL9", x: 1, z: 1, largura: 50, profundidade: 40, rotacao: 270, localizacoes: ["GAL3", "7"], hibernado: true });
    expect(validarPredio({ galpao: "G", x: 0, z: 0, largura: 2, profundidade: 40 })).toBeNull();
  });
  it("salvos por cima: ilha e prédio do cadastro; associação nova leva a área ao prédio; salvo de área que sumiu é ignorado", () => {
    const salvos = { A2: { galpao: "P1", x: 5, z: 5, largura: 6, profundidade: 6, rotacao: 0 }, SUMIU: { x: 1, z: 1, largura: 6, profundidade: 6 },
      B1: { galpao: "P1", x: 7, z: 7, largura: 6, profundidade: 6 },
      [`${PREFIXO_GALPAO}NOVOP`]: { nome: "Galpão novo", x: 200, z: 0, largura: 40, profundidade: 40, rotacao: 0, localizacoes: ["NOVO"] } };
    const l = layoutFinal(areas, salvos, cfg);
    expect(l.ilhas.find((i) => i.area === "A2")).toMatchObject({ x: 5, z: 5 });
    expect(l.ilhas.some((i) => i.area === "SUMIU")).toBe(false);
    expect(l.predios.find((p) => p.galpao === "NOVOP")).toMatchObject({ nome: "Galpão novo", x: 200 });
    const b1 = l.ilhas.find((i) => i.area === "B1")!;
    expect(b1.galpao).toBe("NOVOP");
    expect(b1.x).toBeGreaterThan(180); // a posição gravada em P1 não vale mais: grade do prédio novo
    expect(prediosFinais({ [`${PREFIXO_GALPAO}P1`]: { oculto: true } }, cfg).some((p) => p.galpao === "P1")).toBe(false);
    expect(aplicarSalvos({ predios: [], ilhas: [] }, null)).toEqual({ predios: [], ilhas: [] });
  });
});

describe("demonstração e paleta", () => {
  it("fábrica fictícia: áreas pela família do equipamento (uma no ponto Outros); componente segue a máquina", () => {
    expect(lugarDemo("Máquina de corte 02")).toEqual({ area: "CORTE", galpao: "DESEN" });
    expect(lugarDemo("Prensa hidráulica 01")).toEqual({ area: "PRENSAS", galpao: "GAL1" });
    expect(lugarDemo("Motor elétrico - Forno de vulcanização 02")).toEqual({ area: "VULCANIZAÇÃO", galpao: "GAL2" });
    const e = fabricaDemo({ ...entrada(), equipamentos: [eq("9", { denominacao: "Injetora 01" }), eq("10", { superior: "9", denominacao: "Sensor" })],
      ordens: [ordem("1", { equipamento: "10" })] });
    expect(e.equipamentos.map((x) => x.local)).toEqual(["INJEÇÃO", "INJEÇÃO"]);
    expect(e.ordens[0]).toMatchObject({ local: "INJEÇÃO", localizacao: "GAL1" });
    expect(pecasDemo(["10000100"], ["M1", "M2", "M3"]).get("10000100")!.length).toBeGreaterThan(0);
  });
  it("toda cor da cena vem de um token que existe em globals.css (nada de cor solta)", () => {
    const css = readFileSync(join(__dirname, "..", "app", "globals.css"), "utf8");
    for (const t of Object.values(TOKENS)) expect(css, t).toMatch(new RegExp(`${t}\\s*:`));
    const cena = readFileSync(join(__dirname, "..", "app", "(app)", "planta_3d", "Cena3d.tsx"), "utf8");
    expect(cena).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });
});

describe("rodapé: acompanhamento e abas", () => {
  const o = (x: Partial<Ordem>) => ordem("50", { entrada: HOJE - 10, inicio: HOJE - 8, fim: HOJE - 2, ...x });
  it("etapas pelos status: nota, ordem, liberada, em execução e encerrada, com dias em cada uma", () => {
    const e = etapasDaOrdem(o({ statusSistema: "LIB" }), { dataNota: HOJE - 12, data: HOJE - 12 }, [op("50", "0010", "LIB")], HOJE);
    expect(e.map((x) => [x.id, x.feita, x.atual])).toEqual([["nota", true, false], ["ordem", true, false], ["liberada", true, true],
      ["execucao", false, false], ["encerrada", false, false]]);
    expect(e.map((x) => x.dias)).toEqual([2, 2, 8, null, null]);
    const exec = etapasDaOrdem(o({ statusSistema: "LIB PCNF" }), null, [{ ...op("50", "0010", "CONF"), fimReal: HOJE - 5 }], HOJE);
    expect(exec.find((x) => x.id === "nota")).toMatchObject({ feita: false, data: null });
    expect(exec.find((x) => x.atual)?.id).toBe("execucao");
    expect(exec.find((x) => x.id === "execucao")).toMatchObject({ data: HOJE - 5, dias: 5 });
    const fim = etapasDaOrdem(o({ statusSistema: "LIB CONF ENTE", situacao: "Concluída" }), null, [{ ...op("50", "0010", "CONF"), fimReal: HOJE - 3 }], HOJE);
    expect(fim.find((x) => x.atual)?.id).toBe("encerrada");
    expect(fim.every((x) => x.id === "nota" || x.feita)).toBe(true);
  });
  it("ordem mais crítica: prioridade, depois quebra, depois a mais antiga", () => {
    const os = [ordem("1", { prioridade: "3", entrada: HOJE - 30 }), ordem("2", { prioridade: "1", entrada: HOJE - 1 }),
      ordem("3", { prioridade: "1", tipo: "YM11", entrada: HOJE - 1 }), ordem("4", { prioridade: "", entrada: HOJE - 90 })];
    expect(ordemMaisCritica(os, HOJE)?.ordem.ordem).toBe("3");
    expect(ordemMaisCritica(os.slice(0, 2), HOJE)?.ordem.ordem).toBe("2");
    expect(ordemMaisCritica([ordem("5", { prioridade: "2", entrada: HOJE - 3 }), ordem("6", { prioridade: "2", entrada: HOJE - 9 })], HOJE)?.ordem.ordem).toBe("6");
    expect(ordemMaisCritica([ordem("7", { situacao: "Concluída" })], HOJE)).toBeNull();
  });
  it("rodapé da área: ordens abertas, quebras do período e peças (sem saldo primeiro, armários UBM, preço só com valores)", () => {
    const e = entrada();
    const pecas = { vinculos: (c: string) => (c === "100" ? ["M1", "M2"] : c === "102" ? ["M2"] : []),
      saldo: new Map([["M1", { descricao: "ROLAMENTO", um: "UN", estoque: 3 }], ["M2", { descricao: "CORREIA", um: "UN", estoque: 0 }]]),
      armarios: new Map([["M1", ["UBM-01"]]]), preco: null };
    const r = rodapeDaArea(e, "PRENSAS", 30, pecas);
    expect(r.acompanhamento?.ordem).toBe("1");
    expect(r.ordens.map((x) => x.ordem)).toEqual(["1"]);
    expect(r.totalQuebras).toBe(1);
    expect(r.pecas.map((p) => p.material)).toEqual(["M2", "M1"]);
    expect(r.pecas[0].equipamentos).toEqual(["Prensa hidráulica 01", "Prensa hidráulica 02"]);
    expect(r.pecas[1]).toMatchObject({ armarios: ["UBM-01"], preco: null, estoque: 3 });
    expect(rodapeDaArea(e, "PRENSAS", 30, { ...pecas, preco: (m) => (m === "M1" ? 12.5 : null) }).pecas[1].preco).toBe(12.5);
    expect(rodapeDaArea(e, "PRENSAS", 30, null).pecas).toEqual([]);
  });
});

describe("ponto Outros e agregado", () => {
  it("o que não tem prédio vai para o ponto Outros (DESEN, SRI, F26, 0001, vazio); grupos Utilidades e Anexos", () => {
    for (const loc of ["DESEN", "SRI", "F26", "0001", ""]) expect(predioDaArea("QUALQUER", loc, PREDIOS_CONFIG), loc).toBe("OUTROS");
    expect(predioDaArea("CASA DE BOMBAS", "UTIL", PREDIOS_CONFIG)).toBe("UTIL");
    expect(predioDaArea("RECEPÇÃO", "ADMIN", PREDIOS_CONFIG)).toBe("ADMIN");
    expect(predioDaArea("LINHA 9", "GAL3", PREDIOS_CONFIG)).toBe("GAL3");
    const l = montarLayout([{ nome: "X", galpao: "SRI", equipamentos: 2, maquinas: [], predio: "OUTROS" }], PREDIOS_CONFIG);
    expect(l.ilhas).toEqual([]); // o ponto não recebe ilhas
    expect(PREDIOS_CONFIG.filter((p) => p.membroDe).map((p) => p.membroDe).sort()).toEqual(["ADMIN", "UTIL", "UTIL"]);
  });
  it("detalhe agregado de várias áreas e resumo agregado (pior situação, somas)", () => {
    const e = entrada();
    const d = detalhar(e, { nome: "Outros", areas: ["PRENSAS", "UTILIDADES", "NAO EXISTE"] }, 30, true)!;
    expect(d.nome).toBe("Outros");
    expect(d.numeros.quebras).toBe(2);
    expect(d.galpao).toBe("2 localizações");
    expect(detalhar(e, { nome: "Outros", areas: ["NAO EXISTE"] }, 30, true)).toBeNull();
    expect(rodapeDaArea(e, { nome: "Outros", areas: ["PRENSAS", "UTILIDADES"] }, 30, null).totalOrdens).toBe(2);
    const r = resumir(e, 30, true);
    const ag = agregarAreas("Outros", "2 localizações", "OUTROS", r.areas.filter((a) => a.nome === "PRENSAS" || a.nome === "UTILIDADES"));
    expect(ag).toMatchObject({ situacao: "vermelho", quebras: 2, maquinas: [] });
  });
});

describe("revisão do Opus (30/11/2026)", () => {
  it("'Sem local' tem o mesmo nome que nomeArea devolve (detalhe, Outros e posição salva acham a área)", async () => {
    const { SEM_LOCAL } = await import("@/lib/planta3d/regras");
    expect(nomeArea(SEM_LOCAL)).toBe(SEM_LOCAL);
    expect(nomeArea("")).toBe(SEM_LOCAL);
  });
  it("ilha menor que o mínimo (grade encolhida) é ajustada ao salvar, não recusada", () => {
    const p = validarPosicao({ area: "ÁREA X", galpao: "GAL1", x: 10, z: 10, largura: 2, profundidade: 1.5, rotacao: 0 });
    expect(p).not.toBeNull();
    expect(p!.largura).toBeGreaterThanOrEqual(3);
    expect(p!.profundidade).toBeGreaterThanOrEqual(3);
    expect(validarPosicao({ area: "ÁREA X", galpao: "GAL1", x: 10, z: 10, largura: 999, profundidade: 4, rotacao: 0 })!.largura).toBe(60);
  });
});
