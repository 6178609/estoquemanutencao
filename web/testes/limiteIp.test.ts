import { describe, expect, it } from "vitest";

import { bloqueioIp, falhaIp, ipDoPedido, JANELA_IP_MS, MAX_FALHAS_IP, type ContagemIp } from "@/lib/auth/limiteIp";

const h = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null });

describe("limite de logins errados por IP", () => {
  it("lê o primeiro IP do x-forwarded-for e recusa lixo", () => {
    expect(ipDoPedido(h({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }))).toBe("203.0.113.7");
    expect(ipDoPedido(h({ "x-real-ip": "2001:db8::1" }))).toBe("2001:db8::1");
    expect(ipDoPedido(h({ "x-forwarded-for": "<script>" }))).toBe("");
    expect(ipDoPedido(h({}))).toBe("");
  });
  it("bloqueia só depois do limite e libera depois do prazo", () => {
    const m = new Map<string, ContagemIp>();
    for (let i = 1; i < MAX_FALHAS_IP; i++) expect(falhaIp(m, "1.2.3.4", 1000)).toBe(false);
    expect(bloqueioIp(m, "1.2.3.4", 1000)).toBe(0);
    expect(falhaIp(m, "1.2.3.4", 1000)).toBe(true);
    expect(bloqueioIp(m, "1.2.3.4", 1000)).toBe(15);
    expect(bloqueioIp(m, "5.6.7.8", 1000)).toBe(0);
    expect(bloqueioIp(m, "1.2.3.4", 1000 + 15 * 60_000 + 1)).toBe(0);
  });
  it("erros espaçados além da janela não somam; IP vazio nunca bloqueia", () => {
    const m = new Map<string, ContagemIp>();
    for (let i = 0; i < MAX_FALHAS_IP * 2; i++) falhaIp(m, "9.9.9.9", i * (JANELA_IP_MS / 2 + 1));
    expect(bloqueioIp(m, "9.9.9.9", MAX_FALHAS_IP * JANELA_IP_MS)).toBe(0);
    for (let i = 0; i < MAX_FALHAS_IP * 2; i++) expect(falhaIp(m, "", 0)).toBe(false);
  });
});
