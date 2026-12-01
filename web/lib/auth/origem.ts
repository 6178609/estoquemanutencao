/**
 * Proteção contra CSRF nas rotas de API que gravam (POST, PUT, PATCH, DELETE): o pedido tem de vir do próprio site.
 * Vale para todas as rotas `/api/*` de uma vez (proxy.ts), além do cookie SameSite=Lax e das checagens que algumas rotas
 * já faziam. As server actions já têm a checagem do próprio Next (Origin x Host).
 *
 * - `Sec-Fetch-Site` diferente de same-origin/none (outro site ou outro subdomínio) → recusa;
 * - `Origin` presente e diferente da origem do site (inclusive "null", de página isolada) → recusa;
 * - sem os dois cabeçalhos (chamada fora do navegador, ex.: curl) segue: sem o cookie de sessão a rota já recusa.
 * GET/HEAD/OPTIONS não gravam e seguem (as rotinas agendadas usam GET com o segredo). Testado em testes/seguranca.test.ts.
 */
const SEM_GRAVACAO = new Set(["GET", "HEAD", "OPTIONS"]);

export function origemRecusada(p: { metodo: string; caminho: string; origin: string | null; secFetchSite: string | null; propria: string }): boolean {
  if (!p.caminho.startsWith("/api/") || SEM_GRAVACAO.has(p.metodo.toUpperCase())) return false;
  const site = p.secFetchSite?.trim().toLowerCase();
  if (site && site !== "same-origin" && site !== "none") return true;
  return p.origin !== null && p.origin !== p.propria;
}
