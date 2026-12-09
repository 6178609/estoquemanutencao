/*
 * Service worker do app "PCM em Ação" (PWA). Só o mínimo, por segurança: nenhuma página, rota /api ou dado da empresa vai
 * para o cache do aparelho. Guarda só a página "sem conexão", os ícones e os arquivos estáticos versionados do Next
 * (/_next/static, nomes com hash: nunca mudam). Página sem internet → "sem conexão". Trocar VERSAO limpa o cache antigo.
 */
const VERSAO = "pcm-app-v2";
const BASICOS = ["/offline.html", "/app/icone-192.png", "/app/icone-512.png"];
const MAX_ESTATICOS = 200; // chunks de deploys antigos não se acumulam: ficam os mais recentes

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(BASICOS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSAO).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // navegação: sempre da rede (dados ao vivo e login valendo); sem internet, a página "sem conexão"
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).catch(() => caches.match("/offline.html").then((r) => r || Response.error())));
    return;
  }
  // versão publicada (o app confere para se atualizar): sempre da rede, nunca guardada
  if (url.pathname === "/app/versao.json") return;
  // ícones do app: da rede primeiro (um ícone novo aparece), o cache só sem internet
  if (url.pathname.startsWith("/app/")) {
    e.respondWith(fetch(req).then((r) => {
      if (r.ok) { const copia = r.clone(); caches.open(VERSAO).then((c) => c.put(req, copia)); }
      return r;
    }).catch(() => caches.match(req).then((r) => r || Response.error())));
    return;
  }
  // estáticos versionados do Next (nome com hash, nunca mudam): do cache primeiro (abre mais rápido no celular)
  if (url.pathname.startsWith("/_next/static/")) {
    e.respondWith(caches.open(VERSAO).then(async (c) => {
      const salvo = await c.match(req);
      if (salvo) return salvo;
      const r = await fetch(req);
      if (r.ok) { await c.put(req, r.clone()); aparar(c); }
      return r;
    }));
  }
  // o resto (páginas, /api, fotos, documentos) segue direto para a rede, sem cache
});

/** Mantém só os MAX_ESTATICOS chunks mais recentes (o cache guarda na ordem de inclusão). */
async function aparar(c) {
  const chaves = (await c.keys()).filter((k) => new URL(k.url).pathname.startsWith("/_next/static/"));
  for (const k of chaves.slice(0, Math.max(0, chaves.length - MAX_ESTATICOS))) await c.delete(k);
}
