import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { NextConfig } from "next";

/** Versão deste build (gravada por scripts/versao-app.mjs): o app compara com public/app/versao.json e se atualiza sozinho. */
function versaoDoApp(): string {
  try { return String(JSON.parse(readFileSync(join(process.cwd(), "public", "app", "versao.json"), "utf8")).versao || "dev"); } catch { return "dev"; }
}

const seguranca = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

/**
 * Content-Security-Policy das páginas: só o próprio site carrega script, estilo, fonte, imagem e conexão (as fontes do
 * Google são servidas pelo próprio site, pelo next/font). 'unsafe-inline' fica no script porque o Next injeta scripts
 * inline sem nonce; o que ela barra é script de outro endereço. vercel.live = barra de comentários das prévias da Vercel.
 * Fica fora das rotas /api (foto e documento têm a sua, e o visualizador de PDF do navegador precisa ficar livre).
 * 'wasm-unsafe-eval' só libera compilar WebAssembly do próprio site (IA das fotos dos técnicos, /mediapipe/wasm), não eval de JS.
 * Em desenvolvimento (next dev) não vale: o recarregamento ao vivo usa eval e websocket.
 */
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://vercel.live",
  "style-src 'self' 'unsafe-inline' https://vercel.live",
  "img-src 'self' data: blob: https://vercel.live https://vercel.com",
  "font-src 'self' data: https://vercel.live https://assets.vercel.com",
  "connect-src 'self' https://vercel.live wss://ws-us3.pusher.com",
  "worker-src 'self' blob:",
  "frame-src https://vercel.live",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "upgrade-insecure-requests",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  env: { NEXT_PUBLIC_VERSAO_APP: versaoDoApp() },
  // pasta de build própria por servidor local (várias telas testadas ao mesmo tempo); na Vercel fica o padrão
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  // o leitor de parquet e os compressores rodam só no servidor
  serverExternalPackages: ["hyparquet", "hyparquet-compressors"],
  // a Programação do mês, o Calendário de ordens e a programação semanal foram retirados: endereço antigo salvo cai nos Planos
  async redirects() {
    return [{ source: "/programacao", destination: "/planos", permanent: false },
      { source: "/calendario", destination: "/planos", permanent: false },
      { source: "/semanal", destination: "/planos?vista=mapa&vis=mensal", permanent: false },
      // abas excluídas (pedido do usuário, 30/11/2026): endereço antigo leva ao Painel
      { source: "/requisicoes", destination: "/custos?visao=Requisi%C3%A7%C3%B5es", permanent: false },
      ...["/qualidade", "/cartao", "/programacao_paradas", "/execucao", "/mao_de_obra", "/gestao_hh", "/indicadores_sim", "/planta_3d"].map((source) => ({ source, destination: "/painel", permanent: false }))];
  },
  async headers() {
    const paginas = process.env.NODE_ENV === "production" ? [{ source: "/((?!api/).*)", headers: [{ key: "Content-Security-Policy", value: csp }] }] : [];
    // service worker do app (PWA): o navegador sempre confere a versão nova, e ele só vale para o próprio site
    const sw = { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
      { key: "Content-Type", value: "application/javascript; charset=utf-8" }] };
    return [{ source: "/:path*", headers: seguranca }, sw, ...paginas];
  },
};

export default nextConfig;
