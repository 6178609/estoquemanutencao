import { expect, test } from "@playwright/test";

import { entrarNaDemo } from "./apoio";

/** Auditoria de segurança (docs/seguranca.md): cabeçalhos das páginas e CSRF nas rotas de API que gravam. */
test("páginas saem com os cabeçalhos de segurança", async ({ request }) => {
  const r = await request.get("/entrar");
  const h = r.headers();
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(h["strict-transport-security"]).toContain("max-age=");
  expect(h["permissions-policy"]).toContain("camera=()");
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["content-security-policy"]).toContain("object-src 'none'");
  // eval/new Function seguem proibidos; só compilar WebAssembly do próprio site é liberado (IA das fotos, Controle de HH)
  expect(h["content-security-policy"]).not.toContain("'unsafe-eval'");
  expect(h["x-powered-by"]).toBeUndefined();
});

test("gravação em /api vinda de outro site é recusada antes da rota (CSRF)", async ({ page, baseURL }) => {
  await entrarNaDemo(page);
  const corpo = { material: "100001", minimo: 3 };
  const fora = await page.request.post("/api/estoque/minimo", { data: corpo, headers: { Origin: "https://mal.exemplo" } });
  expect(fora.status()).toBe(403);
  expect((await fora.json()).erro).toBe("Origem não permitida.");
  const subdominio = await page.request.post("/api/estoque/minimo", { data: corpo, headers: { "Sec-Fetch-Site": "same-site" } });
  expect(subdominio.status()).toBe(403);
  // o próprio site segue até a rota (na demonstração o visitante é editor: grava na memória)
  const dentro = await page.request.post("/api/estoque/minimo", { data: corpo, headers: { Origin: new URL(baseURL!).origin } });
  expect(dentro.status()).toBe(200);
});
