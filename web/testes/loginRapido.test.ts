import { afterEach, describe, expect, it, vi } from "vitest";

import { destinoInicial } from "@/lib/auth/acesso";
import { gravarCadastroLote, lerCadastro } from "@/lib/dados/cadastros";
import { _definirFonte, fonte, type Fonte } from "@/lib/dados/fonte";

/**
 * Login mais rápido (pedido do usuário, 09/12/2026): a gravação não obriga a relistar o repositório nem a reler o
 * cadastro, e quem entra vai direto à primeira aba. Dados fictícios.
 */

const resposta = (corpo: unknown, status = 200) =>
  new Response(typeof corpo === "string" ? corpo : JSON.stringify(corpo), { status });
const SHA_NOVO = "a".repeat(40);
const arvore = (sha: string) => ({ tree: [{ path: "app/x.json", type: "blob", sha }] });

function comGitHub(respostas: (() => Response | Promise<Response>)[]) {
  vi.stubEnv("DADOS_GH_REPO", "exemplo/dados");
  vi.stubEnv("DADOS_GH_TOKEN", "fake");
  _definirFonte(undefined);
  const chamadas: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    chamadas.push(url);
    const r = respostas.shift();
    if (!r) throw new Error(`sem resposta para ${url}`);
    return r();
  }));
  return { f: fonte()!, chamadas };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  _definirFonte(undefined);
});

describe("gravação no GitHub sem relistar o repositório", () => {
  it("usa o sha devolvido pela gravação na lista guardada", async () => {
    const { f, chamadas } = comGitHub([() => resposta(arvore("s1")), () => resposta({ content: { sha: SHA_NOVO } })]);
    expect((await f.versoes()).get("app/x.json")).toBe("s1");
    expect(await f.gravarCondicional("app/x.json", new Uint8Array([1]), "s1", "teste")).toBe(SHA_NOVO);
    expect((await f.versoes()).get("app/x.json")).toBe(SHA_NOVO);
    expect(chamadas.filter((c) => c.includes("/git/trees/"))).toHaveLength(1); // não relistou
  });

  it("sem o sha na resposta, volta a relistar (como antes)", async () => {
    const { f, chamadas } = comGitHub([() => resposta(arvore("s1")), () => resposta({}), () => resposta(arvore("s2"))]);
    await f.versoes();
    expect(await f.gravarCondicional("app/x.json", new Uint8Array([1]), "s1", "teste")).toBe(true);
    expect((await f.versoes()).get("app/x.json")).toBe("s2");
    expect(chamadas.filter((c) => c.includes("/git/trees/"))).toHaveLength(2);
  });

  it("conflito zera a lista guardada", async () => {
    const { f } = comGitHub([() => resposta(arvore("s1")), () => resposta({}, 409), () => resposta(arvore("s3"))]);
    await f.versoes();
    expect(await f.gravarCondicional("app/x.json", new Uint8Array([1]), "s1", "teste")).toBe(false);
    expect((await f.versoes()).get("app/x.json")).toBe("s3");
  });

  it("uma lista pedida antes da gravação não apaga o sha novo", async () => {
    let soltar!: (r: Response) => void;
    const { f } = comGitHub([
      () => resposta(arvore("s1")),
      () => new Promise<Response>((ok) => { soltar = ok; }), // lista lenta, anterior à gravação
      () => resposta({ content: { sha: SHA_NOVO } }),
    ]);
    await f.versoes();
    const lenta = f.versoes(true);
    await vi.waitFor(() => expect(soltar).toBeTypeOf("function"));
    await f.gravarCondicional("app/x.json", new Uint8Array([1]), "s1", "teste");
    soltar(resposta(arvore("s1")));
    await lenta;
    expect((await f.versoes()).get("app/x.json")).toBe(SHA_NOVO);
  });
});

describe("cadastro guardado depois de gravar", () => {
  function fonteComSha(inicial: Record<string, unknown>) {
    const arquivos = new Map<string, { bytes: Uint8Array; versao: string }>();
    let n = 1;
    arquivos.set("app/login_rapido_teste.json", { bytes: new TextEncoder().encode(JSON.stringify(inicial)), versao: `v${n++}` });
    const leituras: string[] = [];
    const f: Fonte = {
      modo: "github", descricao: "memória",
      versoes: async () => new Map([...arquivos.entries()].map(([k, v]) => [k, v.versao])),
      ler: async (c) => { leituras.push(c); return arquivos.get(c) ?? null; },
      apagar: async () => true,
      gravarCondicional: async (c, bytes, versao) => {
        if ((arquivos.get(c)?.versao ?? null) !== versao) return false;
        const v = `v${n++}`;
        arquivos.set(c, { bytes, versao: v });
        return v;
      },
    };
    return { f, arquivos, leituras };
  }

  it("a leitura depois da gravação e a gravação seguinte não vão ao repositório", async () => {
    const { f, leituras, arquivos } = fonteComSha({ "1": { nome: "Teste" } });
    _definirFonte(f);
    await gravarCadastroLote("login_rapido_teste.json", { "1": { ultimo_acesso: "x" } }, "teste", true);
    const depois = leituras.length;
    expect((await lerCadastro("login_rapido_teste.json"))["1"]).toMatchObject({ nome: "Teste", ultimo_acesso: "x" });
    await gravarCadastroLote("login_rapido_teste.json", { "1": { ultimo_acesso: "y" } }, "teste", true);
    expect(leituras.filter((c) => c === "app/login_rapido_teste.json")).toHaveLength(depois); // nenhuma leitura a mais
    const j = JSON.parse(new TextDecoder().decode(arquivos.get("app/login_rapido_teste.json")!.bytes));
    expect(j["1"]).toMatchObject({ nome: "Teste", ultimo_acesso: "y" });
  });

  it("se outra instância gravou no meio, relê e não perde a gravação dela", async () => {
    const { f, arquivos } = fonteComSha({ "1": { nome: "Teste" } });
    _definirFonte(f);
    await lerCadastro("login_rapido_teste.json"); // guarda a versão v1
    // outra instância grava; a lista desta instância ainda diz v1 (desatualizada), então o cache parece valer
    f.versoes = async () => new Map([["app/login_rapido_teste.json", "v1"]]);
    arquivos.set("app/login_rapido_teste.json", { bytes: new TextEncoder().encode(JSON.stringify({ "1": { nome: "Teste" }, "2": { nome: "Outro" } })), versao: "v9" });
    await gravarCadastroLote("login_rapido_teste.json", { "1": { ultimo_acesso: "z" } }, "teste", true);
    const j = JSON.parse(new TextDecoder().decode(arquivos.get("app/login_rapido_teste.json")!.bytes));
    expect(j["2"]).toMatchObject({ nome: "Outro" });
    expect(j["1"]).toMatchObject({ ultimo_acesso: "z" });
  });
});

describe("destino depois de entrar", () => {
  it("Painel para quem vê; Estoque para quem só tem o básico; Minha conta para quem não tem aba", () => {
    expect(destinoInicial({ login: "1", funcao: "analista" })).toBe("/painel");
    expect(destinoInicial({ login: "2", funcao: "manutentor" })).toBe("/estoque");
    expect(destinoInicial({ login: "3", funcao: "lider", abas: ["suporte"] })).toBe("/suporte");
    expect(destinoInicial({ login: "4", funcao: "lider", abas: [] })).toBe("/conta");
  });
});
