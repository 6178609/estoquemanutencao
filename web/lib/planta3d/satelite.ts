import "server-only";

import { tileNaCaixa } from "./geo";

/**
 * Tiles da imagem de satélite (Esri World Imagery, ArcGIS Location Platform) para o chão da Planta 3D — só no servidor: a chave
 * `ARCGIS_API_KEY` (variável da Vercel) nunca vai ao navegador, a resposta, os erros ou o log.
 *
 * Anti-abuso/SSRF: endereço FIXO (`HOST` + caminho montado só com z/x/y inteiros), só tiles da CAIXA em volta da fábrica
 * (`tileNaCaixa`: z 15–19, ~1,2 km de lado), tempo (8 s) e tamanho (1 MB) limitados, só image/jpeg ou image/png aceitos, sem
 * seguir redirecionamento. Cache em memória (LRU, até 400 tiles por 24 h): o mesmo tile não vai duas vezes à Esri por instância.
 * Total possível de tiles diferentes na CAIXA: poucas centenas — dentro do plano gratuito.
 */

export const HOST = "https://ibasemaps-api.arcgis.com";
const CAMINHO = "/arcgis/rest/services/World_Imagery/MapServer/tile";
export const TEMPO_MS = 8_000, MAX_BYTES = 1_000_000, MAX_CACHE = 400, VALIDADE_CACHE_MS = 24 * 3_600_000;
const TIPOS = new Set(["image/jpeg", "image/png"]);

export class ErroSatelite extends Error {
  constructor(public status: number, mensagem: string) { super(mensagem); }
}

/** Há chave configurada? (a decisão de mostrar o satélite; o valor nunca sai daqui) */
export const temChave = () => !!(process.env.ARCGIS_API_KEY ?? "").trim();

interface Guardado { bytes: Uint8Array; tipo: string; em: number }
const cache = new Map<string, Guardado>();

/** Esvazia o cache (testes). */
export function _limparCacheSatelite() { cache.clear(); }

/** Lê o corpo até `max` bytes (recusa acima disso sem baixar o resto). */
async function lerLimitado(r: Response, max: number): Promise<Uint8Array> {
  const declarado = Number(r.headers.get("content-length") ?? "");
  if (Number.isFinite(declarado) && declarado > max) throw new ErroSatelite(502, "Imagem grande demais.");
  if (!r.body) return new Uint8Array(await r.arrayBuffer()).slice(0, max + 1);
  const leitor = r.body.getReader(), partes: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) { await leitor.cancel().catch(() => {}); throw new ErroSatelite(502, "Imagem grande demais."); }
    partes.push(value);
  }
  const out = new Uint8Array(total);
  let i = 0;
  for (const p of partes) { out.set(p, i); i += p.byteLength; }
  return out;
}

/**
 * O tile z/x/y (bytes e tipo). Erros (`ErroSatelite`) trazem só uma mensagem pensada para a tela: 400 fora da CAIXA, 404 sem
 * chave, 502 quando a Esri recusa/demora/devolve outra coisa.
 */
export async function buscarTile(z: number, x: number, y: number, agora = Date.now()): Promise<{ bytes: Uint8Array; tipo: string }> {
  if (!tileNaCaixa(z, x, y)) throw new ErroSatelite(400, "Tile fora da área da fábrica.");
  const chave = (process.env.ARCGIS_API_KEY ?? "").trim();
  if (!chave) throw new ErroSatelite(404, "Imagem de satélite não configurada (falta a chave ARCGIS_API_KEY na Vercel).");
  const id = `${z}/${x}/${y}`;
  const g = cache.get(id);
  if (g && agora - g.em < VALIDADE_CACHE_MS) {
    cache.delete(id); cache.set(id, g); // mais recente no fim (LRU)
    return g;
  }
  // a chave vai no cabeçalho (doc da Esri: X-Esri-Authorization) e no token= que o serviço de tiles também aceita;
  // o endereço montado nunca é registrado nem devolvido
  const url = new URL(`${CAMINHO}/${z}/${y}/${x}`, HOST);
  url.searchParams.set("token", chave);
  let r: Response;
  try {
    r = await fetch(url, { headers: { "X-Esri-Authorization": `Bearer ${chave}`, Accept: "image/jpeg,image/png" }, redirect: "error",
      signal: AbortSignal.timeout(TEMPO_MS), cache: "no-store" });
  } catch {
    throw new ErroSatelite(502, "A imagem de satélite não respondeu agora.");
  }
  const tipo = (r.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!r.ok || !TIPOS.has(tipo)) {
    await r.body?.cancel().catch(() => {});
    console.warn(`[planta_3d] satélite: tile ${id} recusado (HTTP ${r.status}, ${tipo || "sem tipo"})`);
    throw new ErroSatelite(502, r.status === 401 || r.status === 403 ? "A chave da imagem de satélite foi recusada." : "A imagem de satélite não veio agora.");
  }
  const bytes = await lerLimitado(r, MAX_BYTES);
  const novo = { bytes, tipo, em: agora };
  cache.set(id, novo);
  while (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value!);
  return novo;
}
