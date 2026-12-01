import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Auditoria de segurança (01/12/2026): cada correção tem o seu teste aqui (dados fictícios). Ver docs/seguranca.md.
 */
const h = vi.hoisted(() => ({
  cookie: "" as string,
  cads: {} as Record<string, Record<string, unknown>>,
  gravar: vi.fn(),
  usuarioRota: null as Record<string, unknown> | null,
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (n: string) => (n === "cmw_sessao" && h.cookie ? { value: h.cookie } : undefined), set: vi.fn(), delete: vi.fn() }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`redirect ${u}`); } }));
vi.mock("@/lib/dados/cadastros", () => ({
  lerCadastro: vi.fn(async (n: string) => h.cads[n] ?? {}),
  gravarCadastroLote: (...a: unknown[]) => h.gravar(...a),
}));
vi.mock("@/lib/dados/fonte", () => ({
  fonte: () => ({ modo: "pasta", listadoEm: () => Date.now() }),
  FonteErro: class FonteErro extends Error {},
}));
vi.mock("@/lib/auditoria", () => ({ registrar: vi.fn() }));

import { funcaoValida, perfilValido, abasPadrao } from "@/lib/auth/acesso";
import { origemRecusada } from "@/lib/auth/origem";
import { hashToken } from "@/lib/auth/senha";
import { autorizar, usuarioAtual } from "@/lib/auth/sessao";
import { csvPedidos, type Pedido } from "@/lib/cadastroMaterial/regras";
import { csvHistorico, type LinhaHistorico } from "@/lib/estoque/historicoIw13";
import { celulaSegura } from "@/lib/exportacao/csv";
import { validarSolicitacao } from "@/lib/ubm/regras";
import { csv } from "@/app/(app)/equipamentos/logica";

const PROPRIA = "https://site.exemplo";

describe("CSRF: gravação em /api só vinda do próprio site (proxy)", () => {
  const base = { metodo: "POST", caminho: "/api/estoque/minimo", origin: PROPRIA, secFetchSite: "same-origin", propria: PROPRIA };
  it("aceita o próprio site e chamada sem cabeçalhos de navegador", () => {
    expect(origemRecusada(base)).toBe(false);
    expect(origemRecusada({ ...base, origin: null, secFetchSite: null })).toBe(false);
    expect(origemRecusada({ ...base, secFetchSite: "none", origin: null })).toBe(false);
  });
  it("recusa outro site, outro subdomínio e origem nula", () => {
    expect(origemRecusada({ ...base, origin: "https://mal.exemplo", secFetchSite: "cross-site" })).toBe(true);
    expect(origemRecusada({ ...base, origin: "https://mal.exemplo", secFetchSite: null })).toBe(true);
    expect(origemRecusada({ ...base, origin: null, secFetchSite: "cross-site" })).toBe(true);
    expect(origemRecusada({ ...base, origin: "https://outro.site.exemplo", secFetchSite: "same-site" })).toBe(true);
    expect(origemRecusada({ ...base, origin: "null", secFetchSite: null })).toBe(true);
    for (const metodo of ["PUT", "PATCH", "DELETE", "delete"]) expect(origemRecusada({ ...base, metodo, origin: "https://mal.exemplo" })).toBe(true);
  });
  it("leitura (GET/HEAD/OPTIONS) e páginas fora de /api seguem (server actions têm a checagem do Next)", () => {
    expect(origemRecusada({ ...base, metodo: "GET", origin: "https://mal.exemplo", secFetchSite: "cross-site" })).toBe(false);
    expect(origemRecusada({ ...base, metodo: "OPTIONS", origin: "https://mal.exemplo" })).toBe(false);
    expect(origemRecusada({ ...base, caminho: "/estoque", origin: "https://mal.exemplo" })).toBe(false);
  });
});

describe("Função e perfil: só as chaves próprias (nada do protótipo)", () => {
  it("recusa constructor, __proto__, toString…", () => {
    for (const k of ["constructor", "__proto__", "toString", "hasOwnProperty", "valueOf"]) {
      expect(funcaoValida(k)).toBe(false);
      expect(perfilValido(k)).toBe(false);
    }
    expect(funcaoValida("lider")).toBe(true);
    expect(funcaoValida("terceiro")).toBe(true);
    expect(perfilValido("admin")).toBe(true);
    expect(funcaoValida(undefined)).toBe(false);
  });
  it("função forjada vale como conta sem função (não vira função de acesso total)", () => {
    expect([...abasPadrao({ login: "1", funcao: "constructor", perfil: "admin" })].length).toBeGreaterThan(2); // conta antiga de administrador
    expect([...abasPadrao({ login: "1", funcao: "constructor", perfil: "leitor" })].sort()).toEqual(["estoque", "suporte"]);
  });
  it("UBM: tipo de solicitação forjado é recusado", () => {
    for (const tipo of ["constructor", "__proto__", "toString"])
      expect(validarSolicitacao({ tipo, codigo: "123456", quantidade: "1", observacao: "" }, null)).toEqual({ erro: "Escolha o tipo da solicitação." });
    expect("campos" in validarSolicitacao({ tipo: "acabou", codigo: "123456", quantidade: "1", observacao: "" }, null)).toBe(true);
  });
});

describe("CSV: célula que vira fórmula no Excel é neutralizada", () => {
  it("celulaSegura", () => {
    for (const v of ["=1+1", "+SOMA(A1)", "-2+3", "@SUM(1)", "\t=1", "\r=1", '=HYPERLINK("http://x.exemplo","clique")'])
      expect(celulaSegura(v)).toBe(`'${v}`);
    for (const v of ["-12", "-3,5", "+7", "-1.234,56", "TROCA DO ROLAMENTO", "", "123"]) expect(celulaSegura(v)).toBe(v);
  });
  it("histórico do material (IW13) no Estoque", () => {
    const l: LinhaHistorico = { data: "2026-11-02", ordem: "4001", tipo: "YM01", textoOrdem: "=HYPERLINK(\"http://x.exemplo\")", equipamento: "-EQ",
      denominacao: "@x", quantidade: -2, um: "PC", quebra: false, devolucao: true, origem: "", armario: "" };
    const linha = csvHistorico("123", [l], false).split("\r\n")[1];
    expect(linha).toContain(`"'=HYPERLINK(""http://x.exemplo"")"`);
    expect(linha).toContain(`"'-EQ"`);
    expect(linha).toContain(`"'@x"`);
    expect(linha).toContain(`"-2"`); // número negativo continua número
  });
  it("pedidos de cadastro de material e listas de equipamentos (tabulação também)", () => {
    const p = { id: "a", descricao: "\t=1", sap: "", equipamento: { tag: "", nome: "" }, observacao: "", foto: null, fotoChegada: null,
      situacao: "Aguardando Almoxarifado", criadoPor: "Fictício", criadoEm: "2026-11-01", historico: [] } as unknown as Pedido;
    expect(csvPedidos([p])).toContain(`"'\t=1"`);
    expect(csv(["a", "b"], [["-5", "\t=1"]]).split("\r\n")[1]).toBe(`-5;'\t=1`);
  });
});

describe("Senha provisória: as rotas e ações recusam até a troca", () => {
  const token = "tokenficticio123";
  const futuro = new Date(Date.now() + 3600_000).toISOString();
  const registro = (trocar: boolean) => ({ "7000001": { nome: "Pessoa Fictícia", funcao: "analista", perfil: "editor", ativo: true,
    trocar_senha: trocar, dados_confirmados_em: new Date().toISOString(), sessoes: [{ h: hashToken(token), ate: futuro }] } });
  beforeEach(() => { h.cookie = `7000001:${token}`; });

  it("sem senha provisória: entra na aba", async () => {
    h.cads["usuarios.json"] = registro(false);
    expect((await autorizar("estoque"))?.login).toBe("7000001");
    expect((await autorizar("estoque", true))?.login).toBe("7000001");
  });
  it("com senha provisória: nenhuma aba responde (a sessão continua válida para trocar a senha)", async () => {
    h.cads["usuarios.json"] = registro(true);
    expect((await usuarioAtual())?.trocarSenha).toBe(true);
    expect(await autorizar("estoque")).toBeNull();
    expect(await autorizar("estoque", true)).toBeNull();
  });
});

describe("Rotas: corpo JSON limitado e erro interno sem detalhe", () => {
  beforeEach(() => {
    h.gravar.mockReset();
    h.cookie = "";
  });
  const pedido = (corpo: string) => new Request("http://localhost/api/estoque/minimo", { method: "POST", body: corpo,
    headers: { "content-type": "application/json" } });

  it("estoque/mínimo: JSON gigante → 413 sem gravar; falha interna → mensagem genérica", async () => {
    vi.resetModules();
    vi.doMock("@/lib/auth/sessao", () => ({ autorizar: async () => ({ login: "7000001", nome: "Editor Fictício", perfil: "editor" }) }));
    const { POST } = await import("@/app/api/estoque/minimo/route");
    const grande = await POST(pedido(JSON.stringify({ material: "123", minimo: 1, lixo: "x".repeat(50_000) })) as never);
    expect(grande.status).toBe(413);
    expect(h.gravar).not.toHaveBeenCalled();
    h.gravar.mockRejectedValueOnce(new Error("detalhe interno com caminho /srv/segredo"));
    const r = await POST(pedido(JSON.stringify({ material: "123", minimo: 1 })) as never);
    expect(r.status).toBe(500);
    expect(JSON.stringify(await r.json())).not.toContain("segredo");
    vi.doUnmock("@/lib/auth/sessao");
  });
});
