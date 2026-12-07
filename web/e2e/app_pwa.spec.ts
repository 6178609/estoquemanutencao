import { devices, expect, test } from "@playwright/test";

// App instalável (PWA): manifesto, service worker, página sem conexão e ícones abrem sem login; o service worker não guarda páginas
test("app (PWA): manifesto, service worker e ícones sem login", async ({ request }) => {
  const m = await request.get("/manifest.webmanifest");
  expect(m.ok()).toBe(true);
  const j = await m.json();
  expect(j.short_name).toBe("PCM em Ação");
  expect(j.display).toBe("standalone");
  expect(j.icons.map((i: { purpose: string }) => i.purpose)).toContain("maskable");
  for (const i of j.icons as { src: string }[]) expect((await request.get(i.src)).ok()).toBe(true);
  const sw = await request.get("/sw.js");
  expect(sw.ok()).toBe(true);
  expect(sw.headers()["cache-control"]).toContain("no-store");
  expect(await sw.text()).not.toContain("/api/\"");
  const off = await request.get("/offline.html");
  expect(off.ok()).toBe(true);
  expect(await off.text()).toContain("Sem conexão");
  expect((await request.get("/app/apple-touch-icon.png")).ok()).toBe(true);
});

test("app (PWA): a página traz o manifesto e o ícone do iPhone e registra o service worker", async ({ page }) => {
  await page.goto("/entrar");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", /manifest\.webmanifest/);
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("href", /apple-touch-icon\.png/);
  await expect(page.locator('meta[name="mobile-web-app-capable"], meta[name="apple-mobile-web-app-capable"]').first()).toHaveAttribute("content", "yes");
  await expect.poll(() => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration("/")))).toBe(true);
});

test.describe("no iPhone", () => {
  const { userAgent, viewport, deviceScaleFactor, isMobile, hasTouch } = devices["iPhone 13"];
  test.use({ userAgent, viewport, deviceScaleFactor, isMobile, hasTouch });
  test("app (PWA): a entrada mostra 'Instalar app' com o passo a passo do Safari", async ({ page }) => {
    await page.goto("/entrar");
    await page.getByRole("button", { name: "Instalar app" }).click();
    const d = page.getByRole("dialog", { name: "Instalar no iPhone ou iPad" });
    await expect(d).toBeVisible();
    await expect(d.getByText("Adicionar à Tela de Início")).toBeVisible();
    await d.getByRole("button", { name: "Fechar" }).click();
    await expect(d).toBeHidden();
  });
});
