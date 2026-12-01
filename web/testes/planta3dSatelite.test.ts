import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// Imagem de satélite da Planta 3D: georreferência (Web Mercator ↔ metros da cena), validação do `geo:ref` e a rota de tiles
// (sem rede: o fetch é simulado; a chave é fictícia e nunca pode aparecer na resposta)

let quem: { login: string; nome: string; funcao: string; perfil: string; demo?: boolean } | null = null;
vi.mock("@/lib/auth/sessao", () => ({ autorizar: async (aba: string) => (quem && aba === "planta_3d" ? quem : null) }));

import * as rota from "@/app/api/planta_3d/satelite/route";
import {
  arrastarImagem, caixaNaCena, camadaParaCena, CENTRO_FABRICA, cenaParaLatLon, cenaParaReal, latLonParaCena, ladoTile, limitesTile, deMercator,
  MAX_TILES_CAMADA, paraMercator, realParaCena, tileDe, tileNaCaixa, validarGeoRef, ZOOM_DETALHE, ZOOM_ENTORNO, type GeoRef,
} from "@/lib/planta3d/geo";
import {
  CHAVE_GEO, CONTEXTO, GEO_REF, geoRefFinal, PREDIOS_CONFIG, prediosFinais, salvosDasIlhas, validarPosicao, validarPredio,
} from "@/lib/planta3d/layout";
import { _limparCacheSatelite, HOST } from "@/lib/planta3d/satelite";

/** Fórmula clássica dos tiles (OpenStreetMap "slippy map"), independente da implementação. */
function tileClassico(lat: number, lon: number, z: number) {
  const n = 2 ** z, r = (lat * Math.PI) / 180;
  return { x: Math.floor(((lon + 180) / 360) * n), y: Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n) };
}

describe("georreferência: Web Mercator", () => {
  it("valores conhecidos", () => {
    expect(ladoTile(0)).toBeCloseTo(40075016.686, 2); // circunferência do equador no EPSG:3857
    expect(tileDe(0, 0, 1)).toEqual({ x: 1, y: 1 });
    expect(paraMercator(0, 180).mx).toBeCloseTo(20037508.34, 1);
    const p = deMercator(paraMercator(-7.14, -34.99).mx, paraMercator(-7.14, -34.99).my);
    expect(p.lat).toBeCloseTo(-7.14, 9);
    expect(p.lon).toBeCloseTo(-34.99, 9);
    for (const z of [15, 16, 17, 18, 19]) expect(tileDe(CENTRO_FABRICA.lat, CENTRO_FABRICA.lon, z)).toEqual(tileClassico(CENTRO_FABRICA.lat, CENTRO_FABRICA.lon, z));
    expect(tileDe(51.5074, -0.1278, 12)).toEqual(tileClassico(51.5074, -0.1278, 12));
  });
  it("limites do tile contêm o ponto", () => {
    const t = tileDe(CENTRO_FABRICA.lat, CENTRO_FABRICA.lon, 18), l = limitesTile(18, t.x, t.y), m = paraMercator(CENTRO_FABRICA.lat, CENTRO_FABRICA.lon);
    expect(m.mx).toBeGreaterThanOrEqual(l.mx1);
    expect(m.mx).toBeLessThan(l.mx2);
    expect(m.my).toBeGreaterThan(l.my1);
    expect(m.my).toBeLessThanOrEqual(l.my2);
  });
  it("CAIXA: só z 15–19, tiles em volta da fábrica, inteiros", () => {
    for (let z = 15; z <= 19; z++) {
      const t = tileDe(CENTRO_FABRICA.lat, CENTRO_FABRICA.lon, z);
      expect(tileNaCaixa(z, t.x, t.y)).toBe(true);
      expect(tileNaCaixa(z, t.x + 20, t.y)).toBe(false); // ~ 1,5 km a leste no zoom 15 já sai; no 19, 1,5 km
    }
    const t18 = tileDe(CENTRO_FABRICA.lat, CENTRO_FABRICA.lon, 18);
    expect(tileNaCaixa(18, t18.x + 3, t18.y)).toBe(true); // ~450 m
    expect(tileNaCaixa(18, t18.x + 6, t18.y)).toBe(false); // ~900 m
    const t14 = tileDe(CENTRO_FABRICA.lat, CENTRO_FABRICA.lon, 14), t20 = tileDe(CENTRO_FABRICA.lat, CENTRO_FABRICA.lon, 20);
    expect(tileNaCaixa(14, t14.x, t14.y)).toBe(false);
    expect(tileNaCaixa(20, t20.x, t20.y)).toBe(false);
    expect(tileNaCaixa(18, -1, 0)).toBe(false);
    expect(tileNaCaixa(18, t18.x + 0.5, t18.y)).toBe(false);
    expect(tileNaCaixa(18, Number.NaN, t18.y)).toBe(false);
  });
});

describe("georreferência: cena ↔ real ↔ lat/lon", () => {
  const g: GeoRef = { ...GEO_REF, escala: 1.2, rotacao: 17 };
  it("rotação no sentido horário visto de cima e escala", () => {
    const r = cenaParaReal(10, 0, { ...GEO_REF, rotacao: 90 });
    expect(r.e).toBeCloseTo(0, 9);
    expect(r.s).toBeCloseTo(10, 9); // o leste da cena vira o sul
    expect(cenaParaReal(10, 0, { ...GEO_REF, escala: 2 }).e).toBeCloseTo(20, 9);
    const v = realParaCena(...(Object.values(cenaParaReal(13, -7, g)) as [number, number]), g);
    expect(v.x).toBeCloseTo(13, 9);
    expect(v.z).toBeCloseTo(-7, 9);
  });
  it("lat/lon: ida e volta e 1 km para o norte ≈ 0,009° de latitude (esfera do Web Mercator)", () => {
    const p = cenaParaLatLon(40, -25, g), c = latLonParaCena(p.lat, p.lon, g);
    expect(c.x).toBeCloseTo(40, 4);
    expect(c.z).toBeCloseTo(-25, 4);
    const n = cenaParaLatLon(0, -1000, GEO_REF);
    expect(n.lat - GEO_REF.lat).toBeCloseTo(1000 / ((6378137 * Math.PI) / 180), 6);
    expect(n.lat - GEO_REF.lat).toBeCloseTo(1000 / 110574, 3); // o elipsoide real difere ~0,7% (o alinhamento absorve)
    expect(n.lon).toBeCloseTo(GEO_REF.lon, 9);
    expect(cenaParaLatLon(0, 0, g)).toEqual({ lat: expect.closeTo(g.lat, 9), lon: expect.closeTo(g.lon, 9) });
  });
  it("arrastar a imagem: o ponto real debaixo do mouse acompanha", () => {
    const antes = cenaParaLatLon(5, 8, g);
    const novo = arrastarImagem(g, 12, -4);
    const depois = cenaParaLatLon(5 + 12, 8 - 4, novo);
    expect(depois.lat).toBeCloseTo(antes.lat, 8);
    expect(depois.lon).toBeCloseTo(antes.lon, 8);
  });
  it("camadas da cena: zoom certo, só tiles da CAIXA, poucos tiles", () => {
    const t = CONTEXTO.terreno;
    const det = camadaParaCena({ x1: t.x1 - 60, z1: t.z1 - 60, x2: t.x2 + 60, z2: t.z2 + 60 }, GEO_REF, ZOOM_DETALHE)!;
    expect(det.z).toBe(18);
    expect(det.tiles.length).toBeGreaterThanOrEqual(4);
    expect(det.tiles.length).toBeLessThanOrEqual(16);
    expect(det.tiles.every((x) => tileNaCaixa(x.z, x.x, x.y))).toBe(true);
    // a camada cobre o terreno (em metros reais, sem rotação nem escala = metros da cena)
    expect(det.e1).toBeLessThanOrEqual(t.x1);
    expect(det.e2).toBeGreaterThanOrEqual(t.x2);
    expect(det.s1).toBeLessThanOrEqual(t.z1);
    expect(det.s2).toBeGreaterThanOrEqual(t.z2);
    const ent = camadaParaCena(caixaNaCena(GEO_REF), GEO_REF, ZOOM_ENTORNO)!;
    expect(ent.tiles.length).toBeLessThanOrEqual(9);
    // retângulo enorme: o teto segura
    const enorme = camadaParaCena({ x1: -5000, z1: -5000, x2: 5000, z2: 5000 }, GEO_REF, 19)!;
    expect(enorme.tiles.length).toBeLessThanOrEqual(MAX_TILES_CAMADA);
    expect(camadaParaCena({ x1: 9000, z1: 9000, x2: 9100, z2: 9100 }, GEO_REF, 18)).toBeNull();
  });
});

describe("geo:ref gravado (planta_3d.json)", () => {
  it("valida limites e arredonda", () => {
    expect(validarGeoRef({ lat: -7.1405, lon: -34.9889, escala: "1,05", rotacao: 2.345 })).toEqual({ lat: -7.1405, lon: -34.9889, escala: 1.05, rotacao: 2.3 });
    expect(validarGeoRef({ lat: CENTRO_FABRICA.lat + 0.01, lon: CENTRO_FABRICA.lon, escala: 1, rotacao: 0 })).toBeNull(); // ~1,1 km
    expect(validarGeoRef({ ...GEO_REF, escala: 3 })).toBeNull();
    expect(validarGeoRef({ ...GEO_REF, escala: 0.2 })).toBeNull();
    expect(validarGeoRef({ ...GEO_REF, rotacao: 200 })).toBeNull();
    expect(validarGeoRef({ ...GEO_REF, lat: "x" })).toBeNull();
    expect(validarGeoRef([1, 2])).toBeNull();
    expect(validarGeoRef(null)).toBeNull();
  });
  it("geoRefFinal: o gravado válido ou o padrão; não vira ilha nem prédio", () => {
    const salvo = { lat: -7.1402, lon: -34.989, escala: 1.1, rotacao: -3 };
    expect(geoRefFinal({ [CHAVE_GEO]: salvo })).toEqual(salvo);
    expect(geoRefFinal({ [CHAVE_GEO]: { ...salvo, escala: 9 } })).toEqual(GEO_REF);
    expect(geoRefFinal(null)).toEqual(GEO_REF);
    expect(salvosDasIlhas({ [CHAVE_GEO]: salvo, PRENSAS: { x: 1 }, "galpao:GAL1": { x: 0 } })).toEqual({ PRENSAS: { x: 1 } });
    expect(validarPosicao({ area: "geo:ref", x: 1, z: 1, largura: 5, profundidade: 5 })).toBeNull();
  });
  it("altura do prédio: limitada, e o prédio gravado sem altura herda a da configuração", () => {
    expect(validarPredio({ galpao: "X", x: 0, z: 0, largura: 10, profundidade: 10, altura: 99 })?.altura).toBe(40);
    expect(validarPredio({ galpao: "X", x: 0, z: 0, largura: 10, profundidade: 10, altura: "12,5" })?.altura).toBe(12.5);
    expect(validarPredio({ galpao: "X", x: 0, z: 0, largura: 10, profundidade: 10 })).not.toHaveProperty("altura");
    const gal1 = PREDIOS_CONFIG.find((p) => p.galpao === "GAL1")!;
    expect(gal1.altura).toBeGreaterThanOrEqual(10);
    const final = prediosFinais({ "galpao:GAL1": { x: 1, z: 1, largura: 30, profundidade: 70 } }).find((p) => p.galpao === "GAL1")!;
    expect(final.altura).toBe(gal1.altura);
  });
});

describe("rota /api/planta_3d/satelite", () => {
  const CHAVE = "chave-ficticia-de-teste-123";
  const t = tileDe(CENTRO_FABRICA.lat, CENTRO_FABRICA.lon, 18);
  const pedir = (q: string) => rota.GET(new NextRequest(`http://localhost/api/planta_3d/satelite?${q}`));
  const ok = `z=18&x=${t.x}&y=${t.y}`;
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  const buscar = vi.fn();
  const semChave = async (r: Response) => {
    const corpo = await r.clone().text();
    expect(corpo).not.toContain(CHAVE);
    for (const [, v] of r.headers) expect(v).not.toContain(CHAVE);
  };

  beforeEach(() => {
    quem = { login: "ed", nome: "Pessoa Fictícia", funcao: "analista", perfil: "editor" };
    process.env.ARCGIS_API_KEY = CHAVE;
    _limparCacheSatelite();
    buscar.mockReset();
    buscar.mockImplementation(async () => new Response(jpeg, { headers: { "content-type": "image/jpeg" } }));
    vi.stubGlobal("fetch", buscar);
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => { vi.unstubAllGlobals(); delete process.env.ARCGIS_API_KEY; vi.restoreAllMocks(); });

  it("sem sessão/aba e na demonstração: 403, sem ir à Esri", async () => {
    quem = null;
    expect((await pedir(ok)).status).toBe(403);
    quem = { login: "demo", nome: "Visitante", funcao: "analista", perfil: "editor", demo: true };
    expect((await pedir(ok)).status).toBe(403);
    expect(buscar).not.toHaveBeenCalled();
  });
  it("fora da caixa, zoom inválido ou número estranho: 400", async () => {
    for (const q of [`z=18&x=${t.x + 40}&y=${t.y}`, `z=14&x=${t.x}&y=${t.y}`, `z=20&x=${t.x}&y=${t.y}`, `z=18&x=-1&y=${t.y}`, `z=18&x=${t.x}.5&y=${t.y}`,
      `z=18&x=1e5&y=${t.y}`, "z=18", `z=18&y=${t.y}`]) {
      const r = await pedir(q);
      expect(r.status, q).toBe(400);
    }
    expect(buscar).not.toHaveBeenCalled();
  });
  it("sem chave: 404 com o motivo", async () => {
    delete process.env.ARCGIS_API_KEY;
    const r = await pedir(ok);
    expect(r.status).toBe(404);
    expect((await r.json()).erro).toMatch(/ARCGIS_API_KEY/);
    expect(buscar).not.toHaveBeenCalled();
  });
  it("com chave: host fixo, chave só no pedido à Esri, imagem com cache privado de 7 dias e cache no servidor", async () => {
    const r = await pedir(ok);
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("image/jpeg");
    expect(r.headers.get("cache-control")).toBe("private, max-age=604800, immutable");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(new Uint8Array(await r.clone().arrayBuffer())).toEqual(jpeg);
    await semChave(r);
    const [url, init] = buscar.mock.calls[0] as [URL, RequestInit];
    const u = new URL(String(url));
    expect(u.origin).toBe(HOST);
    expect(u.pathname).toBe(`/arcgis/rest/services/World_Imagery/MapServer/tile/18/${t.y}/${t.x}`);
    expect((init.headers as Record<string, string>)["X-Esri-Authorization"]).toBe(`Bearer ${CHAVE}`);
    expect(init.redirect).toBe("error");
    // o mesmo tile de novo não vai à Esri
    expect((await pedir(ok)).status).toBe(200);
    expect(buscar).toHaveBeenCalledTimes(1);
  });
  it("Esri recusa, devolve JSON de erro, demora ou manda arquivo grande: 502 sem a chave", async () => {
    buscar.mockImplementationOnce(async () => new Response(JSON.stringify({ error: { code: 498, message: `Token ${CHAVE} invalid` } }), { headers: { "content-type": "application/json" } }));
    let r = await pedir(ok);
    expect(r.status).toBe(502);
    await semChave(r);
    buscar.mockImplementationOnce(async () => new Response("negado", { status: 403, headers: { "content-type": "text/plain" } }));
    r = await pedir(ok);
    expect(r.status).toBe(502);
    expect((await r.clone().json()).erro).toMatch(/recusada/);
    await semChave(r);
    buscar.mockImplementationOnce(async () => { throw new Error(`falhou https://x/?token=${CHAVE}`); });
    r = await pedir(ok);
    expect(r.status).toBe(502);
    await semChave(r);
    buscar.mockImplementationOnce(async () => new Response(new Uint8Array(10), { headers: { "content-type": "image/jpeg", "content-length": "5000000" } }));
    r = await pedir(ok);
    expect(r.status).toBe(502);
    await semChave(r);
    buscar.mockImplementationOnce(async () => new Response(new Uint8Array(1_200_000), { headers: { "content-type": "image/png" } }));
    r = await pedir(ok);
    expect(r.status).toBe(502);
    // nada disso foi guardado no cache
    expect((await pedir(ok)).status).toBe(200);
    // e a chave nunca foi para o log
    for (const c of (console.warn as unknown as ReturnType<typeof vi.fn>).mock.calls) expect(String(c)).not.toContain(CHAVE);
  });
});

describe("cota da Esri protegida (revisão do Opus)", () => {
  const buscarEsri = vi.fn();
  beforeEach(() => {
    process.env.ARCGIS_API_KEY = "chave-ficticia";
    _limparCacheSatelite();
    buscarEsri.mockReset();
    buscarEsri.mockImplementation(async () => new Response(new Uint8Array([0xff, 0xd8, 0xff]), { headers: { "content-type": "image/jpeg" } }));
    vi.stubGlobal("fetch", buscarEsri);
  });
  afterEach(() => { vi.unstubAllGlobals(); delete process.env.ARCGIS_API_KEY; });

  it("a caixa inteira cabe no cache: pedir tudo duas vezes vai à Esri só uma vez por tile", async () => {
    const { tileNaCaixa, tileDe, CENTRO_FABRICA } = await import("@/lib/planta3d/geo");
    const { buscarTile } = await import("@/lib/planta3d/satelite");
    const tiles: [number, number, number][] = [];
    for (let z = 15; z <= 19; z++) {
      const c = tileDe(CENTRO_FABRICA.lat, CENTRO_FABRICA.lon, z);
      for (let x = c.x - 20; x <= c.x + 20; x++) for (let y = c.y - 20; y <= c.y + 20; y++) if (tileNaCaixa(z, x, y)) tiles.push([z, x, y]);
    }
    let agora = 1_000_000;
    for (const volta of [1, 2]) for (const [z, x, y] of tiles) { agora += 2_000 * volta; await buscarTile(z, x, y, agora, `u${Math.floor(agora / 600_000)}`); }
    expect(buscarEsri).toHaveBeenCalledTimes(tiles.length);
  });
  it("pedidos simultâneos do mesmo tile vão uma vez à Esri", async () => {
    const { tileDe, CENTRO_FABRICA } = await import("@/lib/planta3d/geo");
    const { buscarTile } = await import("@/lib/planta3d/satelite");
    const t = tileDe(CENTRO_FABRICA.lat, CENTRO_FABRICA.lon, 18);
    await Promise.all([1, 2, 3, 4].map(() => buscarTile(18, t.x, t.y, Date.now(), "ed")));
    expect(buscarEsri).toHaveBeenCalledTimes(1);
  });
  it("cada login busca no máximo LIMITE_POR_LOGIN tiles novos por janela (429)", async () => {
    const { tileNaCaixa, tileDe, CENTRO_FABRICA } = await import("@/lib/planta3d/geo");
    const { buscarTile, LIMITE_POR_LOGIN } = await import("@/lib/planta3d/satelite");
    const tiles: [number, number, number][] = [];
    for (let z = 15; z <= 19; z++) {
      const c = tileDe(CENTRO_FABRICA.lat, CENTRO_FABRICA.lon, z);
      for (let x = c.x - 20; x <= c.x + 20; x++) for (let y = c.y - 20; y <= c.y + 20; y++) if (tileNaCaixa(z, x, y)) tiles.push([z, x, y]);
    }
    expect(tiles.length).toBeGreaterThan(LIMITE_POR_LOGIN);
    let erro: unknown = null;
    for (const [z, x, y] of tiles) { try { await buscarTile(z, x, y, 5_000, "ed"); } catch (e) { erro = e; break; } }
    expect((erro as { status?: number })?.status).toBe(429);
    expect(buscarEsri).toHaveBeenCalledTimes(LIMITE_POR_LOGIN);
  });
});
