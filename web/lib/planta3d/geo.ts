/**
 * Georreferência da Planta 3D (pedido do usuário, 01/12/2026): liga o desenho da planta (metros da cena, x para o leste e z para
 * o sul quando a rotação é 0) à imagem de satélite (Esri World Imagery, em tiles Web Mercator). Funções puras, sem rede: usadas
 * pela rota de tiles (que só aceita tiles da CAIXA em volta da fábrica), pela cena 3D (o chão) e pelo editor (o plano por baixo).
 *
 * Três sistemas:
 * - **cena** (x, z): o desenho da planta (lib/planta3d/layout.ts), em "metros da cena";
 * - **real** (e, s): metros no chão a partir da origem do GEO_REF, leste e sul;
 * - **Web Mercator**: tiles z/x/y de 256 px (o padrão dos MapServer da Esri), metros de Mercator (EPSG:3857).
 * cena → real: gira `rotacao` graus no sentido horário (visto de cima, como o `rotate()` do SVG do editor) e multiplica por
 * `escala` (metros reais por metro da cena); real → Mercator: divide por cos(latitude da origem) — numa área de 1 km o erro é
 * de milímetros. Os metros "reais" são os da esfera do Web Mercator (a mesma das imagens): no sentido norte–sul ficam ~0,7%
 * menores que no elipsoide (menos de 1 m em 100 m), diferença que o "Alinhar ao satélite" absorve.
 */

/** Atribuição exigida pelos termos da Esri, sempre visível quando a imagem aparece (cena e editor). */
export const ATRIBUICAO_SATELITE = "Imagem: Esri, Maxar, Earthstar Geographics";

/** Raio da Terra do Web Mercator (EPSG:3857) e meia volta em metros de Mercator. */
export const RAIO = 6378137;
const MEIA = Math.PI * RAIO;
export const TAMANHO_TILE = 256;

/** Centro aproximado da fábrica (Santa Rita/PB), o mesmo ponto do print de satélite do usuário. */
export const CENTRO_FABRICA = { lat: -7.140516, lon: -34.9888545 } as const;
/** Meio lado da CAIXA (m): a rota de tiles só busca tiles que tocam este quadrado de ~1,2 km em volta do centro (anti-abuso/SSRF). */
export const MEIO_LADO_CAIXA = 600;
/** Zooms aceitos pela rota (15 = ~1,2 km por tile; 19 = ~75 m por tile). */
export const ZOOM_MIN = 15, ZOOM_MAX = 19;
/**
 * Zooms usados pela cena: o ENTORNO (a CAIXA inteira, ~2,4 m/px, 4 a 9 tiles) e o DETALHE (o terreno da fábrica + margem, ~0,6 m/px,
 * cerca de 9 a 16 tiles). Ao todo, no máximo ~25 pedidos por abertura da aba — e o navegador guarda os tiles por 7 dias.
 */
export const ZOOM_ENTORNO = 16, ZOOM_DETALHE = 18;
/** Teto de tiles por camada (proteção contra uma conta errada pedir dezenas de tiles de uma vez). */
export const MAX_TILES_CAMADA = 36;

/** Liga a cena ao mapa: a origem (0, 0) da cena fica em (lat, lon); `escala` = metros reais por metro da cena; `rotacao` em graus. */
export interface GeoRef { lat: number; lon: number; escala: number; rotacao: number }

/** Limites aceitos para o GEO_REF gravado pelo editor ("Alinhar ao satélite"). */
export const LIMITES_GEO = { raio: 400, escalaMin: 0.5, escalaMax: 2, rotacaoMax: 180 } as const;

const rad = (g: number) => (g * Math.PI) / 180;
const graus = (r: number) => (r * 180) / Math.PI;

/** lat/lon → metros de Mercator (x para o leste, y para o norte). */
export function paraMercator(lat: number, lon: number): { mx: number; my: number } {
  const l = Math.max(-85.05112878, Math.min(85.05112878, lat));
  return { mx: rad(lon) * RAIO, my: Math.log(Math.tan(Math.PI / 4 + rad(l) / 2)) * RAIO };
}
/** metros de Mercator → lat/lon. */
export function deMercator(mx: number, my: number): { lat: number; lon: number } {
  return { lat: graus(2 * Math.atan(Math.exp(my / RAIO)) - Math.PI / 2), lon: graus(mx / RAIO) };
}

/** Lado de um tile em metros de Mercator. */
export const ladoTile = (z: number) => (2 * MEIA) / 2 ** z;

/** Tile (inteiro) que contém o ponto. */
export function tileDe(lat: number, lon: number, z: number): { x: number; y: number } {
  const { mx, my } = paraMercator(lat, lon);
  const t = ladoTile(z);
  return { x: Math.floor((mx + MEIA) / t), y: Math.floor((MEIA - my) / t) };
}

/** Limites de um tile em metros de Mercator. */
export function limitesTile(z: number, x: number, y: number): { mx1: number; mx2: number; my1: number; my2: number } {
  const t = ladoTile(z);
  return { mx1: x * t - MEIA, mx2: (x + 1) * t - MEIA, my2: MEIA - y * t, my1: MEIA - (y + 1) * t };
}

/** A CAIXA em metros de Mercator (o lado real dividido por cos(lat) vira metros de Mercator). */
export function caixaMercator(centro: { lat: number; lon: number } = CENTRO_FABRICA, meio = MEIO_LADO_CAIXA) {
  const c = paraMercator(centro.lat, centro.lon), k = meio / Math.cos(rad(centro.lat));
  return { mx1: c.mx - k, mx2: c.mx + k, my1: c.my - k, my2: c.my + k };
}

/** O tile é aceito pela rota? Zoom de 15 a 19, x/y inteiros e o tile tocando a CAIXA. */
export function tileNaCaixa(z: number, x: number, y: number): boolean {
  if (![z, x, y].every(Number.isInteger) || z < ZOOM_MIN || z > ZOOM_MAX || x < 0 || y < 0 || x >= 2 ** z || y >= 2 ** z) return false;
  const t = limitesTile(z, x, y), c = caixaMercator();
  return t.mx2 > c.mx1 && t.mx1 < c.mx2 && t.my2 > c.my1 && t.my1 < c.my2;
}

// ----------------------------------------------------------------------------
// cena ↔ real ↔ Mercator
// ----------------------------------------------------------------------------
/** cena (x, z) → real (e, s) em metros a partir da origem. */
export function cenaParaReal(x: number, z: number, g: GeoRef): { e: number; s: number } {
  const r = rad(g.rotacao), c = Math.cos(r), sn = Math.sin(r);
  return { e: g.escala * (x * c - z * sn), s: g.escala * (x * sn + z * c) };
}
/** real (e, s) → cena (x, z). */
export function realParaCena(e: number, s: number, g: GeoRef): { x: number; z: number } {
  const r = rad(-g.rotacao), c = Math.cos(r), sn = Math.sin(r);
  return { x: (e * c - s * sn) / g.escala, z: (e * sn + s * c) / g.escala };
}
/** real (e, s) → metros de Mercator. */
export function realParaMercator(e: number, s: number, g: GeoRef): { mx: number; my: number } {
  const o = paraMercator(g.lat, g.lon), k = 1 / Math.cos(rad(g.lat));
  return { mx: o.mx + e * k, my: o.my - s * k };
}
/** metros de Mercator → real (e, s). */
export function mercatorParaReal(mx: number, my: number, g: GeoRef): { e: number; s: number } {
  const o = paraMercator(g.lat, g.lon), k = Math.cos(rad(g.lat));
  return { e: (mx - o.mx) * k, s: (o.my - my) * k };
}
export const cenaParaLatLon = (x: number, z: number, g: GeoRef) => { const r = cenaParaReal(x, z, g), m = realParaMercator(r.e, r.s, g); return deMercator(m.mx, m.my); };
export function latLonParaCena(lat: number, lon: number, g: GeoRef): { x: number; z: number } {
  const m = paraMercator(lat, lon), r = mercatorParaReal(m.mx, m.my, g);
  return realParaCena(r.e, r.s, g);
}

/** Move a origem do GEO_REF `de` metros para o leste e `ds` para o sul (o "arrastar a imagem" do editor). */
export function deslocarGeo(g: GeoRef, de: number, ds: number): GeoRef {
  const m = realParaMercator(de, ds, g), p = deMercator(m.mx, m.my);
  return { ...g, lat: p.lat, lon: p.lon };
}

/**
 * A imagem andou `dx`, `dz` metros da cena por cima do desenho (arrastada no editor): o ponto real que estava debaixo do mouse
 * continua debaixo dele. Para isso a origem anda −escala·R(rotacao)·(dx, dz) metros reais.
 */
export function arrastarImagem(g: GeoRef, dx: number, dz: number): GeoRef {
  const r = cenaParaReal(dx, dz, g);
  return deslocarGeo(g, -r.e, -r.s);
}

// ----------------------------------------------------------------------------
// Mosaico de tiles (camadas da cena e do editor)
// ----------------------------------------------------------------------------
export interface TileMosaico { z: number; x: number; y: number; /** canto noroeste e lado, em metros reais (e, s) */ e: number; s: number; lado: number }
export interface Camada { z: number; tiles: TileMosaico[]; /** retângulo total em metros reais */ e1: number; s1: number; e2: number; s2: number; colunas: number; linhas: number; x0: number; y0: number }

/** Endereço do tile na rota do próprio site (a chave fica no servidor). */
export const urlTile = (z: number, x: number, y: number) => `/api/planta_3d/satelite?z=${z}&x=${x}&y=${y}`;

/**
 * Tiles do zoom `z` que cobrem o retângulo da cena (x1, z1)–(x2, z2) (girado/escalado pelo GEO_REF), só os da CAIXA, até
 * `MAX_TILES_CAMADA`. Vazio se nada cair na CAIXA. A grade é retangular (colunas × linhas) para montar uma textura só.
 */
export function camadaParaCena(r: { x1: number; z1: number; x2: number; z2: number }, g: GeoRef, z: number): Camada | null {
  const cantos = [[r.x1, r.z1], [r.x2, r.z1], [r.x1, r.z2], [r.x2, r.z2]].map(([x, zz]) => { const p = cenaParaReal(x, zz, g); return realParaMercator(p.e, p.s, g); });
  const c = caixaMercator(), t = ladoTile(z);
  // recorta na CAIXA (o que fica fora a rota recusaria)
  const mx1 = Math.max(c.mx1, Math.min(...cantos.map((p) => p.mx))), mx2 = Math.min(c.mx2, Math.max(...cantos.map((p) => p.mx)));
  const my1 = Math.max(c.my1, Math.min(...cantos.map((p) => p.my))), my2 = Math.min(c.my2, Math.max(...cantos.map((p) => p.my)));
  if (!(mx2 > mx1 && my2 > my1)) return null;
  let x0 = Math.floor((mx1 + MEIA) / t), x1 = Math.floor((mx2 + MEIA) / t);
  let y0 = Math.floor((MEIA - my2) / t), y1 = Math.floor((MEIA - my1) / t);
  // teto de tiles: encolhe em volta do meio
  const lado = Math.floor(Math.sqrt(MAX_TILES_CAMADA));
  if (x1 - x0 + 1 > lado) { const m = Math.floor((x0 + x1) / 2); x0 = m - Math.floor((lado - 1) / 2); x1 = x0 + lado - 1; }
  if (y1 - y0 + 1 > lado) { const m = Math.floor((y0 + y1) / 2); y0 = m - Math.floor((lado - 1) / 2); y1 = y0 + lado - 1; }
  const tiles: TileMosaico[] = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (!tileNaCaixa(z, x, y)) continue;
    const l = limitesTile(z, x, y), no = mercatorParaReal(l.mx1, l.my2, g);
    tiles.push({ z, x, y, e: no.e, s: no.s, lado: t * Math.cos(rad(g.lat)) });
  }
  if (!tiles.length) return null;
  const a = limitesTile(z, x0, y0), b = limitesTile(z, x1, y1);
  const p1 = mercatorParaReal(a.mx1, a.my2, g), p2 = mercatorParaReal(b.mx2, b.my1, g);
  return { z, tiles, e1: p1.e, s1: p1.s, e2: p2.e, s2: p2.s, colunas: x1 - x0 + 1, linhas: y1 - y0 + 1, x0, y0 };
}

/** O retângulo da cena que cobre a CAIXA inteira (para a camada do entorno). */
export function caixaNaCena(g: GeoRef): { x1: number; z1: number; x2: number; z2: number } {
  const c = caixaMercator();
  const ps = [[c.mx1, c.my1], [c.mx2, c.my1], [c.mx1, c.my2], [c.mx2, c.my2]].map(([mx, my]) => { const r = mercatorParaReal(mx, my, g); return realParaCena(r.e, r.s, g); });
  return { x1: Math.min(...ps.map((p) => p.x)), x2: Math.max(...ps.map((p) => p.x)), z1: Math.min(...ps.map((p) => p.z)), z2: Math.max(...ps.map((p) => p.z)) };
}

// ----------------------------------------------------------------------------
// Validação do GEO_REF gravado (planta_3d.json, chave `geo:ref`)
// ----------------------------------------------------------------------------
const num = (v: unknown) => (typeof v === "number" ? v : Number(String(v ?? "").replace(",", ".")));

/**
 * Valida o GEO_REF vindo do editor ou do cadastro: origem a até 400 m do centro da fábrica (a imagem continua dentro da CAIXA),
 * escala de 0,5 a 2, rotação de −180° a 180°. Arredonda (7 casas na lat/lon ≈ 1 cm; 4 na escala; 0,1° na rotação). null = inválido.
 */
export function validarGeoRef(v: unknown): GeoRef | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const [lat, lon, escala, rotacao] = ["lat", "lon", "escala", "rotacao"].map((k) => num(o[k]));
  if (![lat, lon, escala, rotacao].every(Number.isFinite)) return null;
  const L = LIMITES_GEO;
  if (escala < L.escalaMin || escala > L.escalaMax || Math.abs(rotacao) > L.rotacaoMax) return null;
  const c = paraMercator(CENTRO_FABRICA.lat, CENTRO_FABRICA.lon), p = paraMercator(lat, lon), k = Math.cos(rad(CENTRO_FABRICA.lat));
  if (Math.hypot((p.mx - c.mx) * k, (p.my - c.my) * k) > L.raio) return null;
  const arred = (x: number, n: number) => Math.round(x * 10 ** n) / 10 ** n;
  return { lat: arred(lat, 7), lon: arred(lon, 7), escala: arred(escala, 4), rotacao: arred(rotacao, 1) || 0 };
}
