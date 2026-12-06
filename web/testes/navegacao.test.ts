import { describe, expect, it } from "vitest";

import { podeVer } from "@/lib/auth/acesso";
import { ABAS_EXCLUIDAS, GRUPOS, TODAS } from "@/lib/navegacao";

const EXCLUIDAS = ["qualidade", "cartao", "programacao_paradas", "execucao", "mao_de_obra", "gestao_hh", "indicadores_sim", "planta_3d", "requisicoes"];

describe("menu lateral", () => {
  it("abas excluídas (pedido do usuário, 30/11/2026) saem do menu e do acesso, mesmo marcadas na lista", () => {
    for (const id of EXCLUIDAS) {
      expect(ABAS_EXCLUIDAS.has(id)).toBe(true);
      expect(TODAS).not.toContain(id);
      expect(GRUPOS.some((g) => g.abas.some((a) => a.id === id))).toBe(false);
      expect(podeVer({ login: "a", funcao: "analista", abas: [id] }, id)).toBe(false);
    }
  });
  it("Fontes de dados continua no grupo Configuração", () => {
    expect(GRUPOS.find((g) => g.titulo === "Configuração")?.abas.some((a) => a.id === "dados")).toBe(true);
  });
});
