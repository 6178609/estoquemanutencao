import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans, Space_Grotesk } from "next/font/google";
import { SpeedInsights } from "@vercel/speed-insights/next";

import { RegistrarApp } from "@/components/AppInstalavel";

import "./globals.css";

const texto = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--fonte-texto", display: "swap" });
const titulo = Space_Grotesk({ subsets: ["latin"], variable: "--fonte-titulo", display: "swap", weight: ["400", "500", "600", "700"] });

export const metadata: Metadata = {
  title: { default: "Central de Manutenção · PCM F26", template: "%s · Central de Manutenção" },
  description: "Gestão da manutenção da F26: estoque, ativos, ordens e indicadores WCM.",
  robots: { index: false, follow: false },
  applicationName: "PCM em Ação",
  // app no iPhone (Safari → "Adicionar à Tela de Início"): abre em tela cheia, com o nome e o ícone do app
  appleWebApp: { capable: true, title: "PCM em Ação", statusBarStyle: "default" },
  icons: { apple: [{ url: "/app/apple-touch-icon.png", sizes: "180x180", type: "image/png" }] },
  formatDetection: { telephone: false },
  // prévia do link no WhatsApp/Teams: nome, descrição e o ícone do app (sem dados da empresa)
  metadataBase: new URL("https://pcmemacao.vercel.app"),
  openGraph: {
    type: "website", locale: "pt_BR", siteName: "PCM em Ação", title: "Central de Manutenção · PCM F26",
    description: "Gestão da manutenção da F26: estoque, ativos, ordens e indicadores WCM.",
    images: [{ url: "/app/icone-512.png", width: 512, height: 512, alt: "PCM em Ação" }],
  },
  twitter: { card: "summary", title: "Central de Manutenção · PCM F26", images: ["/app/icone-512.png"] },
};

export const viewport: Viewport = {
  themeColor: "#06331F", // a barra do navegador no celular acompanha o cabeçalho verde
};

// o site é sempre claro (fundo branco): sem tema escuro
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" data-tema="claro" className={`${texto.variable} ${titulo.variable}`}>
      <body className="min-h-dvh font-sans">
        <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-lg focus:bg-superficie focus:px-4 focus:py-2 focus:text-texto focus:shadow-flutuante">Pular para o conteúdo</a>
        {children}
        <RegistrarApp />
        {/* desempenho real das páginas (Vercel Speed Insights): só na Vercel, onde o script existe */}
        {process.env.VERCEL === "1" && <SpeedInsights />}
      </body>
    </html>
  );
}
