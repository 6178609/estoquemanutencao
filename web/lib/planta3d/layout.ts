import { SEM_GALPAO, type AreaResumo } from "./regras";

/**
 * Layout da Planta 3D: os PRÉDIOS (galpões) e as ILHAS (áreas), em metros da cena (x para a direita, z para baixo no
 * plano; rotação em graus, múltiplos de 90). Separado da cena: a cena só desenha o que sai daqui.
 *
 * Prédios — a forma real da fábrica:
 * 1) `PREDIOS_CONFIG` abaixo (configuração no código: preencher com as medidas reais da unidade, tiradas da vista de
 *    satélite — só números, nenhuma imagem vai para o site);
 * 2) por cima, o que o editor gravou em `planta_3d.json` (itens `galpao:<NOME>`; ver `validarPredio`);
 * 3) galpão sem nenhum dos dois: prédio automático em volta das suas ilhas (grade, lado a lado no eixo x).
 * Ilhas — as áreas dentro do prédio: grade automática (mais equipamentos primeiro, em fileiras na largura do prédio) ou a
 * posição gravada em `planta_3d.json` (itens com o nome da área).
 */

export interface Predio { galpao: string; nome: string; x: number; z: number; largura: number; profundidade: number; rotacao: number;
  /** prédio de contexto, sem área (não recebe ilhas) */
  apoio?: boolean }
export interface Posicao { area: string; galpao: string; x: number; z: number; largura: number; profundidade: number; rotacao: number }

/**
 * Prédios da fábrica — ESTIMATIVA INICIAL, a confirmar com o usuário (30/11/2026): contornos tirados à mão de uma vista
 * de satélite da unidade (a imagem serviu só de molde e NÃO vai para o site). Escala estilizada: 1 px da vista = 0,5 m da
 * cena (as proporções entre os prédios ficam; o tamanho absoluto não importa para a planta). Origem (0, 0) = centro da vista.
 * `galpao` = a Localização do IH08 em maiúsculas (o mapeamento galpão ↔ prédio também se troca em "Editar planta", que
 * grava por cima em planta_3d.json). `x`/`z` = centro do prédio; `apoio` = prédio de contexto, sem área.
 */
export const PREDIOS_CONFIG: Predio[] = [
  { galpao: "GAL1", nome: "Bloco fabril principal", x: -21, z: -20, largura: 62, profundidade: 71, rotacao: 0 },
  { galpao: "GAL2", nome: "Anexo", x: 20, z: -15, largura: 19, profundidade: 70, rotacao: 0 },
  { galpao: "GAL3", nome: "Galpão grande", x: 57, z: 18, largura: 54, profundidade: 130, rotacao: 0 },
  { galpao: "UTIL", nome: "Utilidades", x: -61, z: -18, largura: 17, profundidade: 75, rotacao: 0 },
  { galpao: "ADMIN", nome: "Administrativo", x: -10, z: -71, largura: 78, profundidade: 18, rotacao: 0 },
  { galpao: "DESEN", nome: "Desenvolvimento", x: 56, z: -80, largura: 10, profundidade: 40, rotacao: 0 },
  { galpao: "SRI", nome: "SRI", x: 76, z: -80, largura: 10, profundidade: 40, rotacao: 0 },
  { galpao: "F26", nome: "F26", x: -93, z: 26, largura: 23, profundidade: 13, rotacao: 0 },
  { galpao: "APOIO-1", nome: "Apoio", x: -37, z: 34, largura: 20, profundidade: 10, rotacao: 0, apoio: true },
  { galpao: "APOIO-2", nome: "Apoio", x: -19, z: 41, largura: 11, profundidade: 14, rotacao: 0, apoio: true },
];

/** Contexto desenhado em volta (sem dados): terreno com cerca, vias e bosques — mesma escala e origem dos prédios. */
export interface Retangulo { x1: number; z1: number; x2: number; z2: number }
export const CONTEXTO: { terreno: Retangulo; vias: (Retangulo & { principal?: boolean })[]; bosques: Retangulo[] } = {
  terreno: { x1: -112, z1: -112, x2: 92, z2: 86 },
  vias: [
    { x1: -170, z1: 74, x2: 150, z2: 102, principal: true }, // rodovia ao sul
    { x1: -100, z1: -60, x2: 88, z2: -55 }, // arruamento interno ao norte dos galpões
    { x1: -100, z1: 50, x2: 88, z2: 55 }, // arruamento ao sul
    { x1: -76, z1: -60, x2: -71, z2: 55 }, // arruamento a oeste
  ],
  bosques: [{ x1: -29, z1: -110, x2: 46, z2: -82 }],
};

/** Passo da grade (encaixe), folgas e limites aceitos. */
export const PASSO = 1;
const ESPACO_MAQ = 2.6, MARGEM_ILHA = 1.4, VAO = 2, MARGEM_PREDIO = 3, VAO_PREDIOS = 8, LARGURA_LINHA = 34;
export const LIMITES_POSICAO = { coord: 600, minLado: 3, maxLado: 60, maxPredio: 400 } as const;

const encaixar = (v: number) => Math.round(v / PASSO) * PASSO;
const limpa = (s: unknown) => String(s ?? "").replace(/\s+/g, " ").trim();
const rot90 = (r: number) => (Number.isFinite(r) ? (((Math.round(r / 90) * 90) % 360) + 360) % 360 : 0);
const ordemGalpao = (a: string, b: string) => a.localeCompare(b, "pt-BR");

/** Tamanho da ilha pelo número de máquinas desenhadas (colunas ≈ raiz do total). */
export function tamanhoIlha(nMaquinas: number): { largura: number; profundidade: number } {
  const n = Math.max(nMaquinas, 1);
  const cols = Math.ceil(Math.sqrt(n)), linhas = Math.ceil(n / cols);
  return { largura: encaixar(Math.max(5, cols * ESPACO_MAQ + MARGEM_ILHA * 2)), profundidade: encaixar(Math.max(5, linhas * ESPACO_MAQ + MARGEM_ILHA * 2)) };
}

type AreaGrade = Pick<AreaResumo, "nome" | "galpao" | "equipamentos" | "maquinas">;

const ESCALA_MIN = 0.3, ESCALA_MAX = 3;

/** Fileiras no sistema local do prédio (canto superior esquerdo = 0, 0), com as ilhas na escala dada. */
function empacotar(lista: AreaGrade[], esc: number, larguraLinha: number) {
  const locais: { a: AreaGrade; x: number; z: number; largura: number; profundidade: number }[] = [];
  let x = 0, z = 0, alturaLinha = 0, maxX = 0, maxZ = 0;
  for (const a of lista) {
    const b = tamanhoIlha(a.maquinas.length);
    const t = { largura: Math.max(PASSO, encaixar(b.largura * esc)), profundidade: Math.max(PASSO, encaixar(b.profundidade * esc)) };
    if (x > 0 && x + t.largura > larguraLinha) { x = 0; z += alturaLinha + VAO; alturaLinha = 0; }
    locais.push({ a, x: MARGEM_PREDIO + x + t.largura / 2, z: MARGEM_PREDIO + z + t.profundidade / 2, ...t });
    x += t.largura + VAO;
    maxX = Math.max(maxX, x - VAO);
    alturaLinha = Math.max(alturaLinha, t.profundidade);
    maxZ = Math.max(maxZ, z + alturaLinha);
  }
  return { locais, maxX, maxZ };
}

/** Gira (x, z) em volta de (cx, cz) por graus múltiplos de 90. */
function girar(x: number, z: number, cx: number, cz: number, graus: number): [number, number] {
  const dx = x - cx, dz = z - cz;
  switch (rot90(graus)) {
    case 90: return [cx - dz, cz + dx];
    case 180: return [cx - dx, cz - dz];
    case 270: return [cx + dz, cz - dx];
    default: return [x, z];
  }
}

/**
 * Layout completo: prédios (configuração, depois o cadastro, senão automático) e as ilhas em grade dentro de cada um.
 * Num prédio configurado, as fileiras usam a largura dele (e acompanham a rotação); no automático, até 34 m por fileira.
 */
export function montarLayout(areas: AreaGrade[], predios: Predio[] = PREDIOS_CONFIG): { predios: Predio[]; ilhas: Posicao[] } {
  const config = new Map(predios.map((p) => [p.galpao, p]));
  const porGalpao = new Map<string, AreaGrade[]>();
  // "Sem galpão" fica fora da planta (listado no 2D e na lista de áreas)
  for (const a of areas) if (a.galpao !== SEM_GALPAO) (porGalpao.get(a.galpao) ?? porGalpao.set(a.galpao, []).get(a.galpao)!).push(a);
  const ilhas: Posicao[] = [], saida: Predio[] = [];
  // prédios automáticos começam à direita do mais à direita dos configurados
  let x0 = predios.length ? Math.max(...predios.map((p) => p.x + (p.rotacao % 180 ? p.profundidade : p.largura) / 2)) + VAO_PREDIOS : 0;
  for (const g of [...porGalpao.keys()].sort(ordemGalpao)) {
    const lista = [...porGalpao.get(g)!].sort((a, b) => b.equipamentos - a.equipamentos || a.nome.localeCompare(b.nome, "pt-BR"));
    const cfg = config.get(g);
    const larguraLinha = cfg ? Math.max(cfg.largura - MARGEM_PREDIO * 2, 5) : LARGURA_LINHA;
    // num prédio configurado as ilhas crescem ou encolhem (mesma proporção) até caber nele; no automático, escala 1
    let esc = 1;
    if (cfg) {
      const altura = Math.max(cfg.profundidade - MARGEM_PREDIO * 2, 5);
      let lo = ESCALA_MIN, hi = ESCALA_MAX;
      for (let i = 0; i < 18; i++) {
        const m = (lo + hi) / 2, f = empacotar(lista, m, larguraLinha);
        if (f.maxX <= larguraLinha && f.maxZ <= altura) lo = m; else hi = m;
      }
      esc = lo;
    }
    const { locais, maxX, maxZ } = empacotar(lista, esc, larguraLinha);
    const predio: Predio = cfg ?? { galpao: g, nome: g, x: x0 + maxX / 2 + MARGEM_PREDIO, z: maxZ / 2 + MARGEM_PREDIO,
      largura: maxX + MARGEM_PREDIO * 2, profundidade: maxZ + MARGEM_PREDIO * 2, rotacao: 0 };
    if (!cfg) x0 += predio.largura + VAO_PREDIOS;
    saida.push(predio);
    const canto = { x: predio.x - predio.largura / 2, z: predio.z - predio.profundidade / 2 };
    for (const l of locais) {
      const [gx, gz] = girar(canto.x + l.x, canto.z + l.z, predio.x, predio.z, predio.rotacao);
      ilhas.push({ area: l.a.nome, galpao: g, x: gx, z: gz, largura: l.largura, profundidade: l.profundidade, rotacao: rot90(predio.rotacao) });
    }
  }
  // prédio configurado sem área nenhuma ainda aparece (a fábrica real inteira)
  for (const p of predios) if (!porGalpao.has(p.galpao)) saida.push(p);
  return { predios: saida, ilhas };
}

/** Itens do cadastro planta_3d.json: chave `galpao:<NOME>` = prédio; outra chave = ilha da área. */
export const PREFIXO_GALPAO = "galpao:";

/** Posições salvas por cima do layout (ilha/prédio sem posição salva fica como está; salvo de área que sumiu é ignorado). */
export function aplicarSalvos(l: { predios: Predio[]; ilhas: Posicao[] }, salvos: Record<string, unknown> | null | undefined): { predios: Predio[]; ilhas: Posicao[] } {
  if (!salvos) return l;
  return {
    predios: l.predios.map((p) => validarPredio({ ...(salvos[PREFIXO_GALPAO + p.galpao] as object), galpao: p.galpao }) ?? p),
    ilhas: l.ilhas.map((p) => {
      const s = salvos[p.area];
      const v = s && typeof s === "object" ? validarPosicao({ ...(s as object), area: p.area }) : null;
      return v ? { ...v, galpao: v.galpao || p.galpao } : p;
    }),
  };
}

/** Layout final: configuração + cadastro dos prédios, grade das ilhas dentro deles, e as ilhas gravadas por cima. */
export function layoutFinal(areas: AreaGrade[], salvos?: Record<string, unknown> | null, config: Predio[] = PREDIOS_CONFIG) {
  const prediosSalvos = salvos ? Object.keys(salvos).filter((k) => k.startsWith(PREFIXO_GALPAO))
    .map((k) => validarPredio({ ...(salvos[k] as object), galpao: k.slice(PREFIXO_GALPAO.length) })).filter((p): p is Predio => !!p) : [];
  const juntos = new Map(config.map((p) => [p.galpao, p]));
  for (const p of prediosSalvos) juntos.set(p.galpao, p);
  return aplicarSalvos(montarLayout(areas, [...juntos.values()]), salvos ? Object.fromEntries(Object.entries(salvos).filter(([k]) => !k.startsWith(PREFIXO_GALPAO))) : null);
}

const numero = (o: Record<string, unknown>, k: string) => (typeof o[k] === "number" ? (o[k] as number) : Number(String(o[k] ?? "").replace(",", ".")));

/** Valida e encaixa uma ilha vinda de fora (cadastro ou envio): null se inválida. */
export function validarPosicao(v: unknown): Posicao | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const area = limpa(o.area).toUpperCase();
  const galpao = limpa(o.galpao).toUpperCase();
  if (!area || area.length > 120 || galpao.length > 60 || area.startsWith(PREFIXO_GALPAO.toUpperCase())) return null;
  const [x, z, largura, profundidade, rotacao] = ["x", "z", "largura", "profundidade", "rotacao"].map((k) => numero(o, k));
  if (![x, z, largura, profundidade].every(Number.isFinite)) return null;
  const L = LIMITES_POSICAO;
  if (Math.abs(x) > L.coord || Math.abs(z) > L.coord) return null;
  if (largura < L.minLado || largura > L.maxLado || profundidade < L.minLado || profundidade > L.maxLado) return null;
  return { area, galpao, x: encaixar(x), z: encaixar(z), largura: encaixar(largura), profundidade: encaixar(profundidade), rotacao: rot90(rotacao) };
}

/** Valida um prédio (galpão): medidas em metros, nome até 60 letras. */
export function validarPredio(v: unknown): Predio | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const galpao = limpa(o.galpao).toUpperCase();
  if (!galpao || galpao.length > 60) return null;
  const nome = limpa(o.nome).slice(0, 60) || galpao;
  const [x, z, largura, profundidade, rotacao] = ["x", "z", "largura", "profundidade", "rotacao"].map((k) => numero(o, k));
  if (![x, z, largura, profundidade].every(Number.isFinite)) return null;
  const L = LIMITES_POSICAO;
  if (Math.abs(x) > L.coord || Math.abs(z) > L.coord || largura < 5 || profundidade < 5 || largura > L.maxPredio || profundidade > L.maxPredio) return null;
  return { galpao, nome, x: encaixar(x), z: encaixar(z), largura: encaixar(largura), profundidade: encaixar(profundidade), rotacao: rot90(rotacao),
    ...(o.apoio === true ? { apoio: true } : {}) };
}
