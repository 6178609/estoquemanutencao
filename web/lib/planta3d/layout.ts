import { CENTRO_FABRICA, type GeoRef, validarGeoRef } from "./geo";
import { SEM_GALPAO, type AreaResumo } from "./regras";

/**
 * Layout da Planta 3D: os PRÉDIOS e as ILHAS (áreas), em metros da cena (x para a direita, z para baixo no plano;
 * rotação em graus, múltiplos de 90). Separado da cena: a cena só desenha o que sai daqui.
 *
 * Prédios — a forma real da fábrica:
 * 1) `PREDIOS_CONFIG` abaixo (marcados pelo usuário em 30/11/2026 sobre a vista de satélite da unidade — só números,
 *    nenhuma imagem vai para o site);
 * 2) por cima, o que o editor gravou em `planta_3d.json` (itens `galpao:<CHAVE>`; ver `validarPredio`).
 * Área → prédio (`predioDaArea`): primeiro pelas palavras-chave do prédio no nome da área (ex.: "DRY BLEND" → Resíduos +
 * Dry), depois pela Localização do IH08 (`localizacoes`, ex.: GAL1 → Galpão 1); sem nenhum dos dois, "Sem prédio definido"
 * (fora da planta 3D, listada no 2D; associa-se em "Editar planta").
 * Ilhas — as áreas dentro do prédio: grade automática (mais equipamentos primeiro, em fileiras na largura do prédio,
 * ampliadas ou reduzidas para caber) ou a posição gravada em `planta_3d.json` (itens com o nome da área).
 */

export interface Predio {
  /** chave do prédio (ex.: GAL1, ALMOX, ETE) — a mesma de `planta_3d.json` (`galpao:<chave>`) */
  galpao: string; nome: string; x: number; z: number; largura: number; profundidade: number; rotacao: number;
  /** Localizações do IH08 (maiúsculas) cujas áreas ficam neste prédio */
  localizacoes?: string[];
  /** palavras-chave no nome da área (Denominação do loc.instalação) que levam a área a este prédio (valem antes da Localização) */
  palavras?: string[];
  /** prédio hibernado (sem operação): desenhado apagado, sem semáforo, a menos que tenha áreas */
  hibernado?: boolean;
  /** prédio só de cenário, sem dados (não recebe ilhas) */
  apoio?: boolean;
  /** parte de um grupo (ex.: Utilidades): desenhado como prédio do grupo, mas as áreas ficam no prédio principal */
  membroDe?: string;
  /** ponto "Outros": um pino que junta as áreas sem prédio (o que não foi contemplado) */
  ponto?: boolean;
  /** altura real do prédio em metros (usada na vista de satélite; ver ALTURA_PADRAO) */
  altura?: number;
}
export interface Posicao { area: string; /** chave do prédio */ galpao: string; x: number; z: number; largura: number; profundidade: number; rotacao: number }

/** Seleção de um grupo inteiro (o ponto "Outros"): "@" + chave do prédio. */
export const PREFIXO_GRUPO = "@";

/** Áreas sem prédio (sem palavra-chave, Localização associada nem ponto "Outros" configurado): fora da planta 3D. */
export const SEM_PREDIO = "Sem prédio definido";

/**
 * Prédios da fábrica — MARCADOS PELO USUÁRIO EM 30/11/2026 sobre a vista de satélite (476×523 px; a imagem serviu só de
 * molde e NÃO vai para o site). Conversão: 1 px = 0,5 m da cena, origem (0, 0) no ponto (238, 260) da vista; x/z = centro.
 * Contornos (px x0,y0 → x1,y1), estimativa inicial editável em "Editar planta":
 * - Galpão 1 (GAL1): 135,140 → 195,298.
 * - Galpão 2 (GAL2): a parte de cima, 195,145 → 280,230; Galpão 3 (GAL3) = a metade de baixo do mesmo prédio, 195,230 → 280,308
 *   (o usuário: "GAL3 = metade do Galpão 2"; o contorno ia até 283 e sobrepunha o almoxarifado).
 * - Almoxarifado (palavra ALMOX): 281,150 → 318,310.
 * - Fase 1, anexo hibernado (sem Localização): 318,150 → 405,425 (o contorno começava em 296, sobre o almoxarifado).
 * - ETE (ETE, EFLUENTE, TRATAMENTO): 255,50 → 335,130. Resíduos + Dry Blend (DRY BLEND, RESIDUO): 336,30 → 385,150 (começava
 *   em 305, sobre a ETE). Gerador e subestação (GERADOR, SUBESTA, ENERGIA): 60,80 → 130,145.
 * - Utilidades (UTIL: casa de bombas, compressores, torres): o entorno — o prédio estreito à esquerda 100,150 → 134,300 (recebe
 *   as áreas) e os pequenos ao sul 145,318 → 185,338 e 190,328 → 212,355 (`membroDe`, parte do mesmo grupo).
 * - Anexos (ADM): a faixa de prédios baixos ao norte 140,100 → 250,135 (ia até 295, sobre a ETE; recebe as áreas) e o pequeno
 *   a sudoeste 30,300 → 75,325 (`membroDe`).
 * - Outros (`ponto`): DESEN, SRI, F26, 0001, vazio e tudo o que não foi contemplado — um único pino perto da entrada (canto
 *   sudoeste do terreno); ao clicar, o painel mostra essas áreas agregadas.
 */
export const PREDIOS_CONFIG: Predio[] = [
  { galpao: "GAL1", nome: "Galpão 1", x: -36, z: -21, largura: 30, profundidade: 79, rotacao: 0, altura: 12, localizacoes: ["GAL1"] },
  { galpao: "GAL2", nome: "Galpão 2", x: 1, z: -36, largura: 42, profundidade: 42, rotacao: 0, altura: 12, localizacoes: ["GAL2"] },
  { galpao: "GAL3", nome: "Galpão 3 (metade do Galpão 2)", x: 1, z: 5, largura: 42, profundidade: 39, rotacao: 0, altura: 12, localizacoes: ["GAL3"] },
  { galpao: "ALMOX", nome: "Almoxarifado", x: 31, z: -15, largura: 18, profundidade: 80, rotacao: 0, altura: 10, palavras: ["ALMOX"] },
  { galpao: "FASE1", nome: "Fase 1 (anexo hibernado)", x: 62, z: 14, largura: 44, profundidade: 138, rotacao: 0, altura: 12, hibernado: true },
  { galpao: "ETE", nome: "ETE (tratamento de efluentes)", x: 29, z: -85, largura: 40, profundidade: 40, rotacao: 0, altura: 6, palavras: ["ETE", "EFLUENTE", "TRATAMENTO"] },
  { galpao: "RESIDUOS", nome: "Resíduos + Dry Blend", x: 61, z: -85, largura: 24, profundidade: 60, rotacao: 0, altura: 9, palavras: ["DRY BLEND", "RESIDUO"] },
  { galpao: "GERADOR", nome: "Gerador e subestação", x: -72, z: -74, largura: 35, profundidade: 32, rotacao: 0, altura: 6, palavras: ["GERADOR", "SUBESTA", "ENERGIA"] },
  { galpao: "UTIL", nome: "Utilidades", x: -60, z: -18, largura: 16, profundidade: 75, rotacao: 0, altura: 7, localizacoes: ["UTIL"] },
  { galpao: "UTIL-2", nome: "Utilidades", x: -37, z: 34, largura: 20, profundidade: 10, rotacao: 0, altura: 5, membroDe: "UTIL" },
  { galpao: "UTIL-3", nome: "Utilidades", x: -19, z: 41, largura: 11, profundidade: 14, rotacao: 0, altura: 5, membroDe: "UTIL" },
  { galpao: "ADMIN", nome: "Anexos (ADM)", x: -22, z: -71, largura: 54, profundidade: 18, rotacao: 0, altura: 5, localizacoes: ["ADMIN"] },
  { galpao: "ADMIN-2", nome: "Anexos (ADM)", x: -93, z: 26, largura: 23, profundidade: 13, rotacao: 0, altura: 4, membroDe: "ADMIN" },
  { galpao: "OUTROS", nome: "Outros", x: -100, z: 72, largura: 8, profundidade: 8, rotacao: 0, ponto: true },
];

/**
 * Alturas reais (vista de satélite, pedido do usuário em 01/12/2026), estimadas pelo tipo de prédio — editáveis em "Editar planta":
 * galpões de produção e a Fase 1 12 m (pé-direito de 10–14 m), almoxarifado 10 m, Resíduos + Dry Blend 9 m, Utilidades 7 m
 * (os anexos dela 5 m), ETE e gerador 6 m (tanques e casa de força), anexos administrativos 4–5 m. Na maquete (sem satélite)
 * as paredes continuam baixas (1,8 m), para as áreas aparecerem dentro dos prédios.
 */
export const ALTURA_PADRAO = 8;
export const LIMITES_ALTURA = { min: 2, max: 40 } as const;
export const alturaDoPredio = (p: Pick<Predio, "altura">) => p.altura ?? ALTURA_PADRAO;

/**
 * GEO_REF — liga o desenho (metros da cena) ao mapa (imagem de satélite, lib/planta3d/geo.ts). Estimativa inicial: a origem
 * (0, 0) da cena é o ponto (238, 260) do print do usuário, cujo centro (≈ 238, 262) fica em lat −7,140516, lon −34,9888545;
 * norte para cima (rotação 0) e 1 metro da cena = 1 metro real (o print foi lido a 0,5 m/px — escala ainda a calibrar).
 * O ajuste fino é feito em "Editar planta" → "Alinhar ao satélite" (arrastar, escala e rotação), gravado em planta_3d.json
 * na chave `geo:ref` (validada por `validarGeoRef`: origem a até 400 m do centro, escala 0,5–2, rotação ±180°).
 */
export const GEO_REF: GeoRef = { lat: CENTRO_FABRICA.lat, lon: CENTRO_FABRICA.lon, escala: 1, rotacao: 0 };
/** Chaves de georreferência no planta_3d.json (não são áreas nem prédios). */
export const PREFIXO_GEO = "geo:";
export const CHAVE_GEO = "geo:ref";

/** GEO_REF final: o gravado em planta_3d.json (se válido) ou o padrão acima. */
export function geoRefFinal(salvos?: Record<string, unknown> | null): GeoRef {
  return (salvos && validarGeoRef(salvos[CHAVE_GEO])) || GEO_REF;
}

/** Só as posições de ilhas do planta_3d.json (sem prédios `galpao:` e sem georreferência `geo:`). */
export function salvosDasIlhas(salvos?: Record<string, unknown> | null): Record<string, unknown> | null {
  return salvos ? Object.fromEntries(Object.entries(salvos).filter(([k]) => !k.startsWith(PREFIXO_GALPAO) && !k.startsWith(PREFIXO_GEO))) : null;
}

/** Palavra-chave casa no nome da área: sem acento, maiúsculas, palavra inteira no começo ("ETE" não casa "PALETE"). */
function temPalavra(nome: string, chaveP: string): boolean {
  const n = ` ${nome.normalize("NFD").replace(/\p{Mn}/gu, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim()} `;
  const k = chaveP.normalize("NFD").replace(/\p{Mn}/gu, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
  return !!k && n.includes(` ${k}`);
}

/** Prédio da área: palavras-chave no nome primeiro, depois a Localização, senão o ponto "Outros"; null = sem prédio definido. */
export function predioDaArea(nome: string, localizacao: string, predios: Predio[]): string | null {
  const uteis = predios.filter((p) => !p.apoio);
  const porPalavra = uteis.find((p) => !p.membroDe && !p.ponto && (p.palavras ?? []).some((k) => temPalavra(nome, k)));
  if (porPalavra) return porPalavra.galpao;
  const loc = limpa(localizacao).toUpperCase();
  return uteis.find((p) => !p.membroDe && (p.localizacoes ?? []).includes(loc))?.galpao ?? uteis.find((p) => p.ponto)?.galpao ?? null;
}

/** Contexto desenhado em volta (sem dados): terreno com cerca, vias e bosques — mesma escala e origem dos prédios. */
export interface Retangulo { x1: number; z1: number; x2: number; z2: number }
export const CONTEXTO: { terreno: Retangulo; vias: (Retangulo & { principal?: boolean })[]; bosques: Retangulo[] } = {
  terreno: { x1: -112, z1: -120, x2: 92, z2: 86 },
  vias: [
    { x1: -170, z1: 74, x2: 150, z2: 102, principal: true }, // rodovia ao sul
    { x1: -100, z1: -60, x2: 88, z2: -55 }, // arruamento interno ao norte dos galpões
    { x1: -100, z1: 50, x2: 88, z2: 55 }, // arruamento ao sul
    { x1: -76, z1: -60, x2: -71, z2: 55 }, // arruamento a oeste
  ],
  bosques: [{ x1: -29, z1: -116, x2: 7, z2: -84 }],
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

type AreaGrade = Pick<AreaResumo, "nome" | "galpao" | "equipamentos" | "maquinas"> & { predio?: string };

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

/** Chave do prédio da área: a já calculada no resumo (`predio`) ou pelas regras de `predioDaArea`. */
const chaveDe = (a: AreaGrade, predios: Predio[]) => (a.predio && a.predio !== SEM_PREDIO ? a.predio : a.predio === SEM_PREDIO ? null : predioDaArea(a.nome, a.galpao, predios));

/**
 * Layout completo: os prédios e as ilhas em grade dentro de cada um (as fileiras usam a largura do prédio e acompanham a
 * rotação; as ilhas crescem ou encolhem, na mesma proporção, até caber). Área sem prédio fica fora. Sem nenhum prédio
 * configurado (só nos testes ou se a configuração for esvaziada), um prédio automático por Localização, lado a lado.
 */
export function montarLayout(areas: AreaGrade[], predios: Predio[] = PREDIOS_CONFIG): { predios: Predio[]; ilhas: Posicao[] } {
  const config = new Map(predios.map((p) => [p.galpao, p]));
  const automatico = !predios.some((p) => !p.apoio);
  const porPredio = new Map<string, AreaGrade[]>();
  for (const a of areas) {
    const k = automatico ? (a.galpao !== SEM_GALPAO ? a.galpao : null) : chaveDe(a, predios);
    if (k && (automatico || (config.has(k) && !config.get(k)!.ponto))) (porPredio.get(k) ?? porPredio.set(k, []).get(k)!).push(a);
  }
  const ilhas: Posicao[] = [], saida: Predio[] = [];
  let x0 = 0;
  for (const g of [...porPredio.keys()].sort(ordemGalpao)) {
    const lista = [...porPredio.get(g)!].sort((a, b) => b.equipamentos - a.equipamentos || a.nome.localeCompare(b.nome, "pt-BR"));
    const cfg = config.get(g);
    const larguraLinha = cfg ? Math.max(cfg.largura - MARGEM_PREDIO * 2, 5) : LARGURA_LINHA;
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
      largura: maxX + MARGEM_PREDIO * 2, profundidade: maxZ + MARGEM_PREDIO * 2, rotacao: 0, localizacoes: [g] };
    if (!cfg) x0 += predio.largura + VAO_PREDIOS;
    saida.push(predio);
    const canto = { x: predio.x - predio.largura / 2, z: predio.z - predio.profundidade / 2 };
    for (const l of locais) {
      const [gx, gz] = girar(canto.x + l.x, canto.z + l.z, predio.x, predio.z, predio.rotacao);
      ilhas.push({ area: l.a.nome, galpao: g, x: gx, z: gz, largura: l.largura, profundidade: l.profundidade, rotacao: rot90(predio.rotacao) });
    }
  }
  // prédio sem área nenhuma ainda aparece (a fábrica real inteira)
  for (const p of predios) if (!porPredio.has(p.galpao)) saida.push(p);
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
      // posição gravada num prédio que não é mais o da área (associação trocada): volta à grade do prédio novo
      return v && (!v.galpao || v.galpao === p.galpao) ? { ...v, galpao: p.galpao } : p;
    }),
  };
}

/** Prédio do cadastro marcado como oculto (o galpão da configuração foi trocado de nome/mapeamento em "Editar planta"). */
const oculto = (v: unknown) => !!v && typeof v === "object" && (v as Record<string, unknown>).oculto === true;

/** Prédios finais: a configuração com o que o editor gravou por cima (e sem os marcados como ocultos). */
export function prediosFinais(salvos?: Record<string, unknown> | null, config: Predio[] = PREDIOS_CONFIG): Predio[] {
  const juntos = new Map(config.map((p) => [p.galpao, p]));
  for (const k of salvos ? Object.keys(salvos).filter((x) => x.startsWith(PREFIXO_GALPAO)) : []) {
    const galpao = k.slice(PREFIXO_GALPAO.length).toUpperCase();
    if (oculto(salvos![k])) { juntos.delete(galpao); continue; }
    const p = validarPredio({ ...(salvos![k] as object), galpao });
    // prédio gravado antes da altura existir herda a altura da configuração
    const altura = p?.altura ?? juntos.get(galpao)?.altura;
    if (p) juntos.set(p.galpao, altura != null ? { ...p, altura } : p);
  }
  return [...juntos.values()];
}

/** Layout final: prédios finais, grade das ilhas dentro deles, e as ilhas gravadas por cima. */
export function layoutFinal(areas: AreaGrade[], salvos?: Record<string, unknown> | null, config: Predio[] = PREDIOS_CONFIG) {
  return aplicarSalvos(montarLayout(areas, prediosFinais(salvos, config)), salvosDasIlhas(salvos));
}

/** Limites de uma gravação (o cadastro inteiro é reescrito a cada "Salvar"). */
export const MAX_ILHAS = 600, MAX_PREDIOS = 80;

/**
 * O que gravar em planta_3d.json a partir do que veio do editor: ilhas e prédios validados (encaixados na grade) e os
 * galpões da configuração que sumiram do editor como `oculto` (trocados de nome/mapeamento). Recusa (erro) lista grande
 * demais ou item inválido — nada é gravado pela metade.
 */
export function itensParaGravar(ilhas: unknown, predios: unknown, config: Predio[] = PREDIOS_CONFIG):
  { itens: Record<string, Record<string, unknown>>; erro: null } | { itens: null; erro: string } {
  if (!Array.isArray(ilhas) || !Array.isArray(predios)) return { itens: null, erro: "Envio inválido." };
  if (ilhas.length > MAX_ILHAS || predios.length > MAX_PREDIOS) return { itens: null, erro: "Itens demais para uma planta." };
  const itens: Record<string, Record<string, unknown>> = {};
  for (const x of predios) {
    const p = validarPredio(x);
    if (!p) return { itens: null, erro: "Prédio com medidas inválidas (lados de 5 a 400 m, dentro da planta)." };
    if (itens[PREFIXO_GALPAO + p.galpao]) return { itens: null, erro: `Dois prédios com a mesma chave (${p.galpao}).` };
    const { galpao: _g, ...resto } = p;
    itens[PREFIXO_GALPAO + p.galpao] = resto;
  }
  // a mesma Localização em dois prédios deixaria a área sem dono certo
  const vistas = new Map<string, string>();
  for (const [k, p] of Object.entries(itens)) for (const l of (p.localizacoes as string[] | undefined) ?? []) {
    if (vistas.has(l)) return { itens: null, erro: `A Localização ${l} está em dois prédios.` };
    vistas.set(l, k);
  }
  for (const c of config) if (!itens[PREFIXO_GALPAO + c.galpao]) itens[PREFIXO_GALPAO + c.galpao] = { oculto: true };
  for (const x of ilhas) {
    const p = validarPosicao(x);
    if (!p) return { itens: null, erro: "Área com posição ou tamanho inválido (lados de 3 a 60 m)." };
    const { area, ...resto } = p;
    itens[area] = resto;
  }
  return { itens, erro: null };
}

const numero = (o: Record<string, unknown>, k: string) => (typeof o[k] === "number" ? (o[k] as number) : Number(String(o[k] ?? "").replace(",", ".")));

/** Valida e encaixa uma ilha vinda de fora (cadastro ou envio): null se inválida. */
export function validarPosicao(v: unknown): Posicao | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const area = limpa(o.area).toUpperCase();
  const galpao = limpa(o.galpao).toUpperCase();
  if (!area || area.length > 120 || galpao.length > 60 || area.startsWith(PREFIXO_GALPAO.toUpperCase()) || area.startsWith(PREFIXO_GEO.toUpperCase())) return null;
  const [x, z, largura, profundidade, rotacao] = ["x", "z", "largura", "profundidade", "rotacao"].map((k) => numero(o, k));
  if (![x, z, largura, profundidade].every(Number.isFinite)) return null;
  const L = LIMITES_POSICAO;
  if (Math.abs(x) > L.coord || Math.abs(z) > L.coord) return null;
  // tamanho fora do limite é ajustado (não recusa): a grade automática encolhe ilhas abaixo de 3 m em prédio com muitas áreas
  const lado = (v: number) => Math.min(L.maxLado, Math.max(L.minLado, encaixar(v)));
  return { area, galpao, x: encaixar(x), z: encaixar(z), largura: lado(largura), profundidade: lado(profundidade), rotacao: rot90(rotacao) };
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
  const lista = (k: string) => (Array.isArray(o[k]) ? [...new Set((o[k] as unknown[]).map((x) => limpa(x).toUpperCase()).filter((x) => x && x.length <= 60))].slice(0, 30) : []);
  const localizacoes = lista("localizacoes"), palavras = lista("palavras");
  const alt = numero(o, "altura");
  const altura = Number.isFinite(alt) && o.altura != null && o.altura !== "" ? Math.round(Math.min(LIMITES_ALTURA.max, Math.max(LIMITES_ALTURA.min, alt)) * 2) / 2 : null;
  return { galpao, nome, x: encaixar(x), z: encaixar(z), largura: encaixar(largura), profundidade: encaixar(profundidade), rotacao: rot90(rotacao),
    ...(localizacoes.length ? { localizacoes } : {}), ...(palavras.length ? { palavras } : {}), ...(altura != null ? { altura } : {}),
    ...(o.hibernado === true ? { hibernado: true } : {}), ...(o.apoio === true ? { apoio: true } : {}), ...(o.ponto === true ? { ponto: true } : {}),
    ...(limpa(o.membroDe) ? { membroDe: limpa(o.membroDe).toUpperCase().slice(0, 60) } : {}) };
}
