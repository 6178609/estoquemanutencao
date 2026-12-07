import { registerOTel } from "@vercel/otel";

/**
 * Rastreio das requisições (OpenTelemetry): cada página, rota e chamada externa (API do GitHub, busca de fotos) vira um
 * trecho com duração, visível em Observability → Traces na Vercel. Os trechos ficam só no painel da Vercel (privado da equipe): endereço chamado e tempos, sem cabeçalhos nem token.
 */
export function register() {
  registerOTel({ serviceName: "pcm-em-acao" });
}
