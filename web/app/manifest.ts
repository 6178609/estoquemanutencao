import type { MetadataRoute } from "next";

/**
 * Manifesto do app (PWA): o site instala como app no Android (Chrome: "Instalar app") e no iPhone (Safari: Compartilhar →
 * "Adicionar à Tela de Início"). Abre em tela cheia, com o ícone da SIM, e os dados vêm do próprio site (mesmo login).
 * Ícones em public/app/ (gerados da logo; o "maskable" tem margem para o Android recortar em círculo/gota).
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "PCM em Ação · Central de Manutenção",
    short_name: "PCM em Ação",
    description: "Gestão da manutenção da F26: estoque, ativos, ordens, HH e indicadores WCM.",
    lang: "pt-BR",
    dir: "ltr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#06331F",
    theme_color: "#06331F",
    categories: ["business", "productivity"],
    icons: [
      { src: "/app/icone-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/app/icone-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/app/icone-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Painel", url: "/painel", icons: [{ src: "/app/icone-192.png", sizes: "192x192" }] },
      { name: "Estoque", url: "/estoque", icons: [{ src: "/app/icone-192.png", sizes: "192x192" }] },
      { name: "Controle de HH", url: "/agenda_hh", icons: [{ src: "/app/icone-192.png", sizes: "192x192" }] },
      { name: "Suporte Técnico", url: "/suporte", icons: [{ src: "/app/icone-192.png", sizes: "192x192" }] },
    ],
  };
}
