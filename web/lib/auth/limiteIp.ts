/**
 * Limite de logins errados por IP (contra "password spraying": uma senha comum tentada em muitos NPs, que o bloqueio
 * por NP não pega). Generoso porque na fábrica todos saem pelo mesmo IP: só um volume que pessoa nenhuma produz bloqueia.
 * Fica na memória de cada instância (como o bloqueio por NP); para um limite global, ver docs/seguranca.md.
 */
export const MAX_FALHAS_IP = 40;
export const JANELA_IP_MS = 15 * 60_000;
export const BLOQUEIO_IP_MS = 15 * 60_000;
const MAX_IPS = 5000;

export type ContagemIp = { falhas: number; desde: number; ate: number };

/** IP de quem pede, pelo cabeçalho da Vercel (primeiro da lista); vazio quando não dá para saber. */
export function ipDoPedido(h: { get(nome: string): string | null }): string {
  const ip = (h.get("x-forwarded-for")?.split(",")[0] || h.get("x-real-ip") || "").trim();
  return /^[0-9a-fA-F.:]{3,45}$/.test(ip) ? ip : "";
}

/** Minutos que faltam do bloqueio (0 = liberado). */
export function bloqueioIp(mapa: Map<string, ContagemIp>, ip: string, agora: number): number {
  const c = ip ? mapa.get(ip) : undefined;
  return c && c.ate > agora ? Math.ceil((c.ate - agora) / 60_000) : 0;
}

/** Conta um login errado; devolve true quando este erro bloqueou o IP. */
export function falhaIp(mapa: Map<string, ContagemIp>, ip: string, agora: number): boolean {
  if (!ip) return false;
  let c = mapa.get(ip);
  if (!c || agora - c.desde > JANELA_IP_MS) c = { falhas: 0, desde: agora, ate: 0 };
  c.falhas += 1;
  const bloqueou = c.falhas >= MAX_FALHAS_IP;
  if (bloqueou) { c.ate = agora + BLOQUEIO_IP_MS; c.falhas = 0; c.desde = agora; }
  mapa.delete(ip); mapa.set(ip, c); // mais recente no fim
  while (mapa.size > MAX_IPS) mapa.delete(mapa.keys().next().value as string);
  return bloqueou;
}
