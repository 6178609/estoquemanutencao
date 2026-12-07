import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import * as E from "@/lib/cadastroMaterial/email";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import * as P from "@/lib/cadastroMaterial/planilha";
import * as R from "@/lib/cadastroMaterial/regras";

/** Só dados fictícios. */
const PCM: R.Papel = { login: "pcm1", pcm: true };
const COMUM: R.Papel = { login: "dono1", pcm: false };
const TAGS = new Set(["EQ-001", "EQ-002"]);
const foto: R.Foto = { nome: "foto.jpg", tipo: "image/jpeg", tamanho: 1000, arquivo: "abc123def456abc123" };

const ped = (x: Partial<R.Pedido> = {}): R.Pedido => ({
  id: "a1b2c3d4e5f6a1b2c3", descricao: "Rolamento de teste", sap: "123456", equipamento: { tag: "EQ-001", nome: "Equipamento Teste" },
  observacao: "", foto, fotoChegada: null, situacao: R.AG_ENVIO, planilha: R.PLANILHA_VAZIA, criadoPor: "dono1", criadoEm: "2026-11-01T10:00:00Z", historico: [], ...x,
});
const entrada = (x: Partial<R.EntradaPedido> = {}): R.EntradaPedido =>
  ({ descricao: "Rolamento de teste", sap: "123456", tag: "EQ-001", observacao: "", ...x });

describe("cadastro de material: regras", () => {
  it("transições: enviar, cancelar e reabrir", () => {
    expect(R.proximaSituacao(R.AG_ENVIO, "enviar")).toBe(R.ENVIADO);
    expect(R.proximaSituacao(R.AG_ENVIO, "cancelar")).toBe(R.CANCELADO);
    expect(R.proximaSituacao(R.CANCELADO, "reabrir")).toBe(R.AG_ENVIO);
    expect(R.proximaSituacao(R.ENVIADO, "enviar")).toBeNull();
    expect(R.proximaSituacao(R.ENVIADO, "cancelar")).toBeNull();
    expect(R.proximaSituacao(R.ENVIADO, "reabrir")).toBe(R.AG_ENVIO);
    expect(R.proximaSituacao(R.AG_ENVIO, "reabrir")).toBeNull();
  });

  it("só o PCM age; motivo obrigatório no cancelamento", () => {
    expect(R.bloqueioDeAcao(COMUM, { situacao: R.AG_ENVIO }, "enviar", "")).toMatch(/PCM/);
    expect(R.bloqueioDeAcao(PCM, { situacao: R.AG_ENVIO }, "enviar", "")).toBe("");
    expect(R.bloqueioDeAcao(PCM, { situacao: R.ENVIADO }, "enviar", "")).not.toBe("");
    expect(R.bloqueioDeAcao(PCM, { situacao: R.AG_ENVIO }, "cancelar", " ab ")).toMatch(/motivo/);
    expect(R.bloqueioDeAcao(PCM, { situacao: R.AG_ENVIO }, "cancelar", "Duplicado")).toBe("");
    expect(R.podeAbrirEmail(PCM, { situacao: R.AG_ENVIO })).toBe(true);
    expect(R.podeAbrirEmail(PCM, { situacao: R.ENVIADO })).toBe(true);
    expect(R.podeAbrirEmail(PCM, { situacao: R.CANCELADO })).toBe(false);
    expect(R.podeAbrirEmail(COMUM, { situacao: R.AG_ENVIO })).toBe(false);
  });

  it("validação", () => {
    expect("erro" in R.validarEntrada(entrada({ descricao: "abcd" }), TAGS)).toBe(true);
    expect("erro" in R.validarEntrada(entrada({ sap: "12345a" }), TAGS)).toBe(true);
    expect("erro" in R.validarEntrada(entrada({ sap: "1234567890123" }), TAGS)).toBe(true);
    expect("erro" in R.validarEntrada(entrada({ sap: "1234" }), TAGS)).toBe(true);
    expect("erro" in R.validarEntrada(entrada({ tag: "EQ-999" }), TAGS)).toBe(true);
    expect("erro" in R.validarEntrada(entrada({ descricao: "x".repeat(201) }), TAGS)).toBe(true);
    expect("erro" in R.validarEntrada(entrada({ observacao: "x".repeat(501) }), TAGS)).toBe(true);
    const ok = R.validarEntrada(entrada({ descricao: "  Rolamento 6205  ", sap: " 123456 ", tag: " EQ-002 ", observacao: " urgente " }), TAGS);
    expect(ok).toEqual({ campos: { descricao: "Rolamento 6205", sap: "123456", tag: "EQ-002", observacao: "urgente", planilha: R.PLANILHA_VAZIA } });
    expect("campos" in R.validarEntrada(entrada({ observacao: "x".repeat(500) }), TAGS)).toBe(true);
  });

  it("SAP sem zeros à esquerda (mesma chave do catálogo)", () => {
    const sapDe = (sap: string) => { const r = R.validarEntrada(entrada({ sap }), TAGS); return "campos" in r ? r.campos.sap : r.erro; };
    expect(sapDe("000123456")).toBe("123456");
    expect(sapDe("00000")).toBe("0");
    expect(sapDe("1020304")).toBe("1020304");
    // a contagem de 5 a 12 dígitos vale para o que foi digitado
    expect(sapDe("000000001234")).toBe("1234");
    expect("erro" in R.validarEntrada(entrada({ sap: "0001234567890" }), TAGS)).toBe(true);
  });

  it("edição: dono ou PCM, só enquanto aguarda o envio", () => {
    expect(R.podeEditar(COMUM, { situacao: R.AG_ENVIO, criadoPor: "dono1" })).toBe(true);
    expect(R.podeEditar({ ...COMUM, login: "DONO1" }, { situacao: R.AG_ENVIO, criadoPor: "dono1" })).toBe(true);
    expect(R.podeEditar(PCM, { situacao: R.AG_ENVIO, criadoPor: "dono1" })).toBe(true);
    expect(R.podeEditar({ login: "outro", pcm: false }, { situacao: R.AG_ENVIO, criadoPor: "dono1" })).toBe(false);
    expect(R.podeEditar(COMUM, { situacao: R.ENVIADO, criadoPor: "dono1" })).toBe(false);
    expect(R.podeEditar(PCM, { situacao: R.CANCELADO, criadoPor: "dono1" })).toBe(false);
  });

  it("pedidos do fluxo antigo são lidos nas situações novas", () => {
    const base = R.paraGravar(ped());
    const sit = (s: string) => R.pedidoDe("a1b2c3d4e5f6a1b2c3", { ...base, situacao: s })?.situacao;
    expect(sit("Aguardando almoxarifado")).toBe(R.AG_ENVIO);
    expect(sit("Aguardando chegada")).toBe(R.AG_ENVIO);
    expect(sit("Aguardando PCM")).toBe(R.AG_ENVIO);
    expect(sit("Concluído")).toBe(R.ENVIADO);
    expect(sit("Recusado")).toBe(R.CANCELADO);
    expect(sit("constructor")).toBeUndefined();
    // etapas antigas continuam na linha do tempo
    const lido = R.pedidoDe("a1b2c3d4e5f6a1b2c3", { ...base, historico: [{ em: "2026-11-01", por: "x", acao: "chegou" }] });
    expect(lido?.historico.map((e) => e.acao)).toEqual(["chegou"]);
  });

  it("pedidoDe tolera lixo", () => {
    expect(R.pedidoDe("x", 5)).toBeNull();
    expect(R.pedidoDe("a1b2c3d4e5f6a1b2c3", null)).toBeNull();
    const base = R.paraGravar(ped());
    expect(R.pedidoDe("a1b2c3d4e5f6a1b2c3", { ...base, situacao: "Inventada" })).toBeNull();
    // ida e volta
    const p = ped({ historico: [{ em: "2026-11-01T10:00:00Z", por: "dono1", acao: "lancar" }], fotoChegada: foto });
    expect(R.pedidoDe(p.id, R.paraGravar(p))).toEqual(p);
    // campos estranhos são ignorados; foto inválida vira null; evento inválido some
    const lido = R.pedidoDe(p.id, { ...R.paraGravar(p), foto: "lixo", historico: [5, { em: "x", por: "y", acao: "hackear" }], extra: 1 });
    expect(lido?.foto).toBeNull();
    expect(lido?.historico).toEqual([]);
    // pedidosDe: só os válidos, mais novo primeiro
    const cad = { [p.id]: R.paraGravar(p), bbbbbbbbbbbbbbbbbb: R.paraGravar(ped({ id: "bbbbbbbbbbbbbbbbbb", criadoEm: "2026-11-05T10:00:00Z" })), lixo: 3 };
    expect(R.pedidosDe(cad).map((x) => x.id)).toEqual(["bbbbbbbbbbbbbbbbbb", p.id]);
  });

  it("resumo e ordem", () => {
    const enviado = (em: string, acao: "enviar" | "validar" = "enviar") => [{ em, por: "pcm1", acao }];
    const ps = [
      ped({ id: "p1", situacao: R.ENVIADO, criadoEm: "2026-11-09T10:00:00Z", historico: enviado("2026-11-09T12:00:00Z") }),
      ped({ id: "p2", situacao: R.AG_ENVIO, criadoEm: "2026-11-02T10:00:00Z" }),
      ped({ id: "p3", situacao: R.AG_ENVIO, criadoEm: "2026-11-08T10:00:00Z" }),
      ped({ id: "p4", situacao: R.CANCELADO, criadoEm: "2026-11-01T10:00:00Z" }),
      ped({ id: "p5", situacao: R.ENVIADO, criadoEm: "2026-10-01T10:00:00Z", historico: enviado("2026-11-20T12:00:00Z", "validar") }),
    ];
    expect(R.resumo(ps, "2026-11")).toEqual({ agEnvio: 2, enviadosMes: 2, lancadosMes: 4, cancelados: 1 });
    // PCM: o que aguarda envio primeiro, o mais antigo antes; o resto, mais novo primeiro
    expect(R.ordenarPara(PCM, ps).map((p) => p.id)).toEqual(["p2", "p3", "p1", "p4", "p5"]);
    expect(R.ordenarPara(COMUM, ps).map((p) => p.id)).toEqual(["p1", "p3", "p2", "p4", "p5"]);
  });

  it("filtro por situação, mês do lançamento e busca (descrição, SAP ou equipamento, sem acento)", () => {
    const ps = [
      ped({ id: "f1", descricao: "Rolamento de esferas", sap: "111111", equipamento: { tag: "EQ-001", nome: "Bomba de água" }, criadoEm: "2026-11-03T10:00:00Z" }),
      ped({ id: "f2", descricao: "Correia dentada", sap: "222222", equipamento: { tag: "EQ-002", nome: "Ventilação" }, situacao: R.ENVIADO, criadoEm: "2026-10-03T10:00:00Z" }),
    ];
    const ids = (f: Parameters<typeof R.filtrarPedidos>[1]) => R.filtrarPedidos(ps, f).map((p) => p.id);
    expect(ids({})).toEqual(["f1", "f2"]);
    expect(ids({ situacao: R.ENVIADO })).toEqual(["f2"]);
    expect(ids({ situacao: "Qualquer coisa" })).toEqual(["f1", "f2"]);
    expect(ids({ mes: "2026-11" })).toEqual(["f1"]);
    expect(ids({ mes: "11/2026" })).toEqual(["f1", "f2"]);
    expect(ids({ q: "correia" })).toEqual(["f2"]);
    expect(ids({ q: "222" })).toEqual(["f2"]);
    expect(ids({ q: "eq-001" })).toEqual(["f1"]);
    expect(ids({ q: "agua" })).toEqual(["f1"]);
    expect(ids({ q: "ventilacao", mes: "2026-11" })).toEqual([]);
  });

  it("planilha com ; e BOM, sem fórmula", () => {
    const csv = R.csvPedidos([ped({ descricao: "=CMD()" })]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv.split("\r\n")).toHaveLength(2);
    expect(csv).toContain(";");
    expect(csv).toContain(`"'=CMD()"`);
  });
});

describe("cadastro de material: gravação (demonstração, na memória)", async () => {
  const { afterAll, beforeAll } = await import("vitest");
  const { _definirFonte } = await import("@/lib/dados/fonte");
  const { gravarCadastroLote, lerCadastro } = await import("@/lib/dados/cadastros");
  const D = await import("@/lib/cadastroMaterial/dados");
  beforeAll(async () => {
    _definirFonte(null);
    await gravarCadastroLote("cadastro_equipamentos.json", {
      "EQ-TESTE": { nome: "Equipamento Teste", materiais: ["1111111"] },
      "EQ-TESTE2": { nome: "Equipamento Teste 2" },
    }, "teste");
  });
  afterAll(() => { _definirFonte(undefined); });

  /** JPEG fictício (só o cabeçalho conta para o tipo). */
  const JPG = (marca = 1) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, marca, 2, 3, 4, 5, 6]);
  const DONO: R.Papel = { login: "dono1", pcm: false };
  const PC: R.Papel = { login: "pcm1", pcm: true };
  const ent = (x: Partial<R.EntradaPedido> = {}): R.EntradaPedido =>
    ({ descricao: "Rolamento fictício 6205", sap: "9999901", tag: "EQ-TESTE", observacao: "", ...x });
  const pedido = async (id: string) => (await D.lerPedidos(true)).find((p) => p.id === id);
  const materiais = async (tag: string) => (await lerCadastro("cadastro_equipamentos.json", { fresco: true }))[tag]?.materiais;

  it("papel: PCM só quem vê a aba e está marcado; Terceiro nunca", () => {
    expect(D.papelDe({ login: "a", aprova_pcm: true, funcao: "lider" }, true)).toEqual({ login: "a", pcm: true });
    expect(D.papelDe({ login: "a", aprova_pcm: true }, false)).toEqual({ login: "a", pcm: false });
    expect(D.papelDe({ login: "a", aprova_pcm: true, funcao: "terceiro" }, true)).toEqual({ login: "a", pcm: false });
    expect(D.papelDe({ login: "a", aprova_pcm: "true", funcao: "manutentor" }, true).pcm).toBe(false);
  });

  it("lista de equipamentos inclui o cadastro do site", async () => {
    const tags = await D.tagsEquipamentos();
    expect(tags.get("EQ-TESTE")).toBe("Equipamento Teste");
  });

  it("fluxo completo: lança, PCM abre o e-mail, marca enviado (vincula o SAP); cancelar e reabrir", async () => {
    const id = await D.lancarPedido(DONO, ent(), { nome: "foto.jpg", bytes: JPG() }, "Dono Teste");
    let p = (await pedido(id))!;
    expect(p).toMatchObject({ situacao: R.AG_ENVIO, criadoPor: "dono1", sap: "9999901",
      equipamento: { tag: "EQ-TESTE", nome: "Equipamento Teste" }, foto: { tipo: "image/jpeg" } });

    await expect(D.emailDosPedidos(DONO, [id])).rejects.toThrow(/Só o PCM/);
    const e = await D.emailDosPedidos(PC, [id], () => "ROLAMENTO 6205 FICTÍCIO");
    expect(e.arquivo).toBe("pedido_material_SAP_9999901.eml");
    expect(e.eml).toContain("X-Unsent: 1");
    expect(e.eml).not.toContain("Foto_material"); // sem foto no e-mail (pedido do usuário, 07/12/2026)
    expect(e.eml).toContain('Content-Disposition: attachment; filename="Solicitacao_Inclusao_Almoxarifado_SAP_9999901.xlsx"');
    // a planilha preenchida só para o PCM
    await expect(D.planilhaDosPedidos(DONO, [id])).rejects.toThrow(/Só o PCM/);
    expect((await D.planilhaDosPedidos(PC, [id])).arquivo).toBe("Solicitacao_Inclusao_Almoxarifado_SAP_9999901.xlsx");
    await expect(D.planilhaDosPedidos(PC, [])).rejects.toThrow(/Escolha de 1/);
    await expect(D.planilhaDosPedidos(PC, ["../x"])).rejects.toThrow(/inválido/);
    expect(e.mailto.startsWith("mailto:")).toBe(true);

    await expect(D.agir(DONO, id, "enviar", "", "x")).rejects.toThrow(/PCM/);
    expect(await D.agir(PC, id, "enviar", "", "PCM Teste")).toEqual({});
    p = (await pedido(id))!;
    expect(p.situacao).toBe(R.ENVIADO);
    expect(p.historico.map((x) => x.acao)).toEqual(["lancar", "enviar"]);
    expect(await materiais("EQ-TESTE")).toEqual(["1111111", "9999901"]);
    await expect(D.agir(PC, id, "enviar", "", "x")).rejects.toThrow(/não vale agora/);

    const id2 = await D.lancarPedido(DONO, ent({ sap: "9999907" }), { nome: "f.jpg", bytes: JPG(7) }, "Dono Teste");
    await expect(D.agir(PC, id2, "cancelar", "", "x")).rejects.toThrow(/motivo/);
    await D.agir(PC, id2, "cancelar", "Pedido duplicado", "PCM Teste");
    expect((await pedido(id2))!.situacao).toBe(R.CANCELADO);
    await expect(D.emailDosPedidos(PC, [id2])).rejects.toThrow(/cancelado/);
    await D.agir(PC, id2, "reabrir", "", "PCM Teste");
    expect((await pedido(id2))!.historico.map((x) => x.acao)).toEqual(["lancar", "cancelar", "reabrir"]);
    // vários pedidos num e-mail só: as fotos de todos e uma planilha com uma linha por pedido
    const id3 = await D.lancarPedido(DONO, ent({ sap: "9999908" }), { nome: "g.jpg", bytes: JPG(8) }, "Dono Teste");
    const lote = await D.emailDosPedidos(PC, [id2, id3, id3]);
    expect(lote.arquivo).toBe("pedidos_material_2_itens.eml");
    expect(lote.eml).not.toContain("Foto_material");
    expect(lote.eml).toMatch(/filename="Solicitacao_Inclusao_Almoxarifado_2_itens_\d{4}-\d{2}-\d{2}\.xlsx"/);
    const pl = unzipSync((await D.planilhaDosPedidos(PC, [id2, id3])).bytes);
    const aba = strFromU8(pl["xl/worksheets/sheet1.xml"]);
    expect(aba).toContain("9999907");
    expect(aba).toContain("9999908");
  });

  it("corrida", async () => {
    const id = await D.lancarPedido(DONO, ent({ sap: "9999902" }), { nome: "f.jpg", bytes: JPG() }, "Dono Teste");
    const [a, b] = await Promise.allSettled([D.agir(PC, id, "enviar", "", "A"), D.agir(PC, id, "enviar", "", "B")]);
    expect(a.status).toBe("fulfilled");
    expect(b.status).toBe("rejected");
    expect((b as PromiseRejectedResult).reason.message).toMatch(/já mudou de situação|não vale agora/);
    expect((await pedido(id))!.historico.filter((e) => e.acao === "enviar")).toHaveLength(1);
  });

  it("destinatários: só o PCM grava; e-mails conferidos", async () => {
    await expect(D.gravarDestinatarios(DONO, { para: "a@exemplo.invalid", cc: "", assunto: "" }, "x")).rejects.toThrow(/Só o PCM/);
    await expect(D.gravarDestinatarios(PC, { para: "nao-e-email", cc: "", assunto: "" }, "x")).rejects.toThrow(/inválido/);
    await D.gravarDestinatarios(PC, { para: "Fulano <a@exemplo.invalid>; b@exemplo.invalid", cc: "c@exemplo.invalid, a@exemplo.invalid", assunto: "" }, "PCM Teste");
    expect(await D.lerDestinatarios()).toEqual({ para: ["a@exemplo.invalid", "b@exemplo.invalid"], cc: ["c@exemplo.invalid"], assunto: E.ASSUNTO_PADRAO, aprovadores: [], incluidores: [] });
  });

  it("foto inválida", async () => {
    const antes = D._fotosGuardadas().length;
    const PDF = new TextEncoder().encode("%PDF-1.4\n% teste\n");
    await expect(D.lancarPedido(DONO, ent(), { nome: "x.pdf", bytes: PDF }, "x")).rejects.toThrow(/JPEG, PNG ou WebP/);
    await expect(D.lancarPedido(DONO, ent(), { nome: "x.bin", bytes: new Uint8Array([7, 3, 1, 9, 4, 4, 2, 8]) }, "x")).rejects.toThrow(/JPEG, PNG ou WebP/);
    // sem foto (ou arquivo vazio) o pedido é lançado assim mesmo: a foto é opcional (pedido do usuário, 07/12/2026)
    const semFoto = await D.lancarPedido(DONO, ent({ sap: "9999911" }), null, "x");
    expect((await D.lerPedidos()).find((p) => p.id === semFoto)?.foto).toBeNull();
    const vazio = await D.lancarPedido(DONO, ent({ sap: "9999912" }), { nome: "vazio.jpg", bytes: new Uint8Array() }, "x");
    expect((await D.lerPedidos()).find((p) => p.id === vazio)?.foto).toBeNull();
    const grande = new Uint8Array(4_000_001); grande.set(JPG());
    await expect(D.lancarPedido(DONO, ent(), { nome: "g.jpg", bytes: grande }, "x")).rejects.toThrow(/MB/);
    await expect(D.lancarPedido(DONO, ent({ tag: "EQ-NAO-EXISTE" }), { nome: "f.jpg", bytes: JPG() }, "x")).rejects.toThrow(/equipamento/);
    expect(D._fotosGuardadas().length).toBe(antes);
  });

  it("enviar não duplica o SAP e tolera equipamento ausente", async () => {
    const id1 = await D.lancarPedido(DONO, ent({ sap: "1111111" }), { nome: "f.jpg", bytes: JPG() }, "Dono Teste");
    expect(await D.agir(PC, id1, "enviar", "", "P")).toEqual({});
    expect((await materiais("EQ-TESTE") as string[]).filter((m) => m === "1111111")).toHaveLength(1);
    const id2 = await D.lancarPedido(DONO, ent({ sap: "9999903", tag: "EQ-TESTE2" }), { nome: "f.jpg", bytes: JPG() }, "Dono Teste");
    await gravarCadastroLote("cadastro_equipamentos.json", { "EQ-TESTE2": null }, "teste");
    expect(await D.agir(PC, id2, "enviar", "", "P")).toEqual({ aviso: "Equipamento não encontrado no cadastro: vincule à mão." });
    expect((await pedido(id2))!.situacao).toBe(R.ENVIADO);
  });

  it("equipamento só no IH08 (demonstração fictícia) ganha item no cadastro com o SAP", async () => {
    const { bases } = await import("@/lib/wcm/dados");
    const cad = await lerCadastro("cadastro_equipamentos.json", { fresco: true });
    const eq = (await bases()).equipamentos.dados!.find((e) => !e.inativo && !(e.equipamento in cad))!;
    expect(eq).toBeTruthy();
    const id = await D.lancarPedido(DONO, ent({ sap: "9999906", tag: eq.equipamento }), { nome: "f.jpg", bytes: JPG() }, "Dono Teste");
    expect(await D.agir(PC, id, "enviar", "", "P")).toEqual({});
    const item = (await lerCadastro("cadastro_equipamentos.json", { fresco: true }))[eq.equipamento];
    expect(item).toMatchObject({ nome: eq.denominacao, materiais: ["9999906"] });
  });

  it("excluir só o dono (ou o PCM), antes do envio, e apaga as fotos", async () => {
    const id = await D.lancarPedido(DONO, ent({ sap: "9999904" }), { nome: "f.jpg", bytes: JPG() }, "Dono Teste");
    // editar troca a foto num arquivo novo e apaga a antiga
    const f1 = (await pedido(id))!.foto!.arquivo;
    await expect(D.editarPedido({ login: "outro", pcm: false }, id, ent({ descricao: "Outra descrição" }), null, "x")).rejects.toThrow(/Só quem lançou/);
    await D.editarPedido(DONO, id, ent({ descricao: "Rolamento fictício editado" }), { nome: "g.jpg", bytes: JPG(5) }, "Dono Teste");
    const p = (await pedido(id))!;
    expect(p.descricao).toBe("Rolamento fictício editado");
    expect(p.foto!.arquivo).not.toBe(f1);
    expect(D._fotosGuardadas().some((c) => c.endsWith(`/${f1}`))).toBe(false);

    await expect(D.excluirPedido({ login: "outro", pcm: false }, id, "x")).rejects.toThrow(/Só quem lançou/);
    await D.excluirPedido(DONO, id, "Dono Teste");
    expect(await pedido(id)).toBeUndefined();
    expect(D._fotosGuardadas().some((c) => c.includes(`/${id}/`))).toBe(false);

    // depois do envio, nem o dono exclui
    const id2 = await D.lancarPedido(DONO, ent({ sap: "9999905" }), { nome: "f.jpg", bytes: JPG() }, "Dono Teste");
    await D.agir(PC, id2, "enviar", "", "P");
    await expect(D.excluirPedido(DONO, id2, "x")).rejects.toThrow(/Só quem lançou/);
    await expect(D.editarPedido(DONO, id2, ent(), null, "x")).rejects.toThrow(/Só quem lançou/);
    expect(D._fotosGuardadas().some((c) => c.includes(`/${id2}/`))).toBe(true);
  });
});

describe("cadastro de material: demonstração", async () => {
  const { afterAll, beforeAll } = await import("vitest");
  const { _definirFonte } = await import("@/lib/dados/fonte");
  const D = await import("@/lib/cadastroMaterial/dados");
  beforeAll(() => { _definirFonte(null); });
  afterAll(() => { _definirFonte(undefined); });

  it("traz pedidos fictícios aguardando envio e enviado, com fotos legíveis, e destinatários fictícios", async () => {
    // (só os da demonstração: os testes acima também gravam pedidos)
    const ps = (await D.lerPedidos(true)).filter((p) => p.id.startsWith("demo0"));
    expect(ps).toHaveLength(3);
    const sit = new Set<string>(ps.map((p) => p.situacao));
    for (const s of [R.AG_ENVIO, R.ENVIADO]) expect(sit.has(s)).toBe(true);
    expect((await D.lerFoto(ps[0].id, "pedido"))?.tipo).toBe("image/png");
    // o equipamento existe na lista da demonstração
    const tags = await D.tagsEquipamentos();
    expect(ps.every((p) => tags.has(p.equipamento.tag))).toBe(true);
  });
});

describe("cadastro de material: e-mail (puro)", () => {
  const D: E.Destinatarios = { para: ["a@exemplo.invalid"], cc: ["b@exemplo.invalid"], assunto: E.ASSUNTO_PADRAO };
  const p = ped({ observacao: "Urgente", historico: [{ em: "2026-11-10T20:26:00Z", por: "Fulano Fictício", acao: "lancar" }] });

  it("lê e confere e-mails", () => {
    expect(E.lerEmails("a@x.com; Nome <b@y.com.br>\nc@z.org, a@x.com")).toEqual({ emails: ["a@x.com", "b@y.com.br", "c@z.org"], invalidos: [] });
    expect(E.lerEmails("sem arroba; x@y").invalidos).toEqual(["sem arroba", "x@y"]);
    expect("erro" in E.validarDestinatarios({ para: "", cc: "a@x.com", assunto: "" })).toBe(true);
    expect("erro" in E.validarDestinatarios({ para: "a@x.com\r\nBcc: z@z.com", cc: "", assunto: "" })).toBe(true);
    expect(E.validarDestinatarios({ para: "a@x.com", cc: "", assunto: "Assunto\r\nX-Evil: 1" })).toEqual({ dados: { para: ["a@x.com"], cc: [], assunto: "Assunto X-Evil: 1", aprovadores: [], incluidores: [] } });
    expect(E.validarDestinatarios({ para: "a@x.com", cc: "", assunto: "", aprovadores: "@Pessoa Um; x@y.com\nPessoa Um", incluidores: "Pessoa Dois, Pessoa <Três>" }))
      .toMatchObject({ dados: { aprovadores: ["Pessoa Um"], incluidores: ["Pessoa Dois", "Pessoa Três"] } });
    expect(E.destinatariosDe({ config: { para: ["ok@x.com", "ruim"], cc: "x", assunto: "" } })).toEqual({ para: ["ok@x.com"], cc: [], assunto: E.ASSUNTO_PADRAO, aprovadores: [], incluidores: [] });
    expect(E.destinatariosDe({})).toEqual({ para: [], cc: [], assunto: E.ASSUNTO_PADRAO, aprovadores: [], incluidores: [] });
  });

  it("texto no padrão do usuário: aprovação e inclusão com @ e só Código, Equipamento e Utilização", () => {
    const ativo = { campo: "TAG-FICT-01", local: "LOCAL-FICT", localizacao: "Galpão fictício", centroCusto: "CC-000", abc: "A" };
    const planilha = { ...R.PLANILHA_VAZIA, um: "pc", quantidade: 10, valorUnitario: 12.5, ponto: 2, classificacao: "Mecânico", status: "Estratégico", rc: "4500" };
    const DN = { ...D, aprovadores: ["Pessoa Aprova"], incluidores: ["Pessoa Inclui", "Outra Pessoa"] };
    const um = E.montarEmail([E.itemEmail(ped({ planilha, observacao: "Troca preventiva" }), { catalogo: "ROLAMENTO FICT", ativo })], DN);
    expect(um.assunto).toBe(`${E.ASSUNTO_PADRAO} - SAP 123456`);
    expect(um.texto).toBe([
      "Prezados, Bom Dia!", "",
      "@Pessoa Aprova, gostaria de solicitar a inclusão do item abaixo. Dessa forma, por gentileza, realize a aprovação do material para ser incluído.", "",
      "@Pessoa Inclui e @Outra Pessoa, após aprovação, gostaria de seguirmos com a inclusão do material.", "",
      "MATERIAL ESTRATÉGICO", "• Código: 123456 – ROLAMENTO FICT", "   Equipamento: EQ-001 – Equipamento Teste", "   Utilização: Troca preventiva",
    ].join("\r\n"));
    for (const fora of ["RESUMO", "Compra (RC)", "R$", "Classificação", "Atenciosamente", "Solicitado por", "CC-000"]) {
      expect(um.texto).not.toContain(fora);
      expect(um.html).not.toContain(fora);
    }
    expect(um.html).toContain("MATERIAL ESTRATÉGICO");
    // sem nomes cadastrados: o mesmo texto sem o "@"; vários itens agrupados pelo status, na ordem
    const varios = E.montarEmail([E.itemEmail(ped({ planilha })), E.itemEmail(ped({ sap: "654321", observacao: "", equipamento: { tag: "EQ-002", nome: "" } })),
      E.itemEmail(ped({ sap: "777777", planilha: { ...planilha, status: "Comum" } })), E.itemEmail(ped({ sap: "888888", planilha: { ...planilha, status: "Estratégico" } }))], D);
    expect(varios.assunto).toBe(`${E.ASSUNTO_PADRAO} - 4 ITENS - SAP 123456, 654321, 777777, 888888`);
    expect(varios.texto).toContain("Gostaria de solicitar a inclusão dos 4 itens abaixo. Dessa forma, por gentileza, realizem a aprovação");
    expect(varios.texto).toContain("\r\nApós aprovação, gostaria de seguirmos com a inclusão do material.");
    expect(varios.texto).not.toContain("@");
    expect(varios.texto).toContain("MATERIAIS ESTRATÉGICOS\r\n• Código: 123456");
    expect(varios.texto).toContain("• Código: 654321 – ROLAMENTO DE TESTE\r\n   Equipamento: EQ-002\r\n");
    expect(varios.texto.indexOf("888888")).toBeLessThan(varios.texto.indexOf("MATERIAL COMUM"));
    expect(varios.texto).toContain("MATERIAL\r\n• Código: 654321");
    expect(E.nomesUnicos(["F_1.jpg", "F_1.jpg", "P.xlsx", "F_1.jpg", "sem"])).toEqual(["F_1.jpg", "F_1_2.jpg", "P.xlsx", "F_1_3.jpg", "sem"]);
    // HTML escapado
    const h = E.montarEmail([E.itemEmail(ped({ descricao: "<script>x</script>" }))], D).html;
    expect(h).not.toContain("<script>");
    expect(h).toContain("&lt;SCRIPT&gt;");
    // 50 itens: o link do Outlook na Web fica no limite
    const muitos = E.montarEmail(Array.from({ length: 50 }, (_, k) => E.itemEmail(ped({ sap: String(100000 + k), observacao: "x".repeat(200) }))), D);
    expect(E.outlookWeb(D, muitos).length).toBeLessThanOrEqual(E.MAX_OUTLOOK_WEB);
    expect(muitos.assunto).toContain("50 ITENS - SAP 100000, 100001, 100002, 100003, 100004, 100005 e mais 44");
  });

  it(".eml (rascunho com anexo) e mailto", () => {
    const e = E.montarEmail([E.itemEmail(p)], D);
    const m = E.eml(D, e, [{ nome: "foto.jpg", tipo: "image/jpeg", bytes: new Uint8Array([1, 2, 3]) }], "fronteira");
    expect(m.startsWith("X-Unsent: 1\r\nTo: a@exemplo.invalid\r\nCc: b@exemplo.invalid\r\nSubject: =?UTF-8?B?")).toBe(true);
    // nenhuma linha passa de 998 caracteres, nem com 40 destinatários; palavras codificadas até 75
    const muitos = Array.from({ length: 40 }, (_, i) => `pessoa.ficticia.${i}@exemplo.invalid`);
    const grande = E.eml({ ...D, para: muitos, cc: muitos }, e, []);
    expect(Math.max(...grande.split("\r\n").map((l) => l.length))).toBeLessThanOrEqual(998);
    expect(Math.max(...(grande.match(/=\?UTF-8\?B\?[^?]*\?=/g) ?? []).map((w) => w.length))).toBeLessThanOrEqual(75);
    expect(m).toContain('boundary="fronteira"');
    expect(m).toContain('Content-Type: image/jpeg; name="foto.jpg"');
    expect(m).toContain("AQID");
    expect(m.trimEnd().endsWith("--fronteira--")).toBe(true);
    const assunto = m.slice(m.indexOf("Subject: "), m.indexOf("\r\nMIME-Version"));
    expect([...assunto.matchAll(/=\?UTF-8\?B\?([^?]*)\?=/g)].map((x) => Buffer.from(x[1], "base64").toString()).join("")).toBe(e.assunto);
    expect(E.eml({ ...D, cc: [] }, e, [])).not.toContain("Cc:");
    const link = E.mailto(D, e);
    expect(link.startsWith("mailto:a%40exemplo.invalid?subject=")).toBe(true);
    expect(link).toContain("cc=b%40exemplo.invalid");
    expect(decodeURIComponent(link)).toContain("Prezados, Bom Dia!");
    // como o cadastro real (2 em Para, 8 em Cc, ficha e link): o texto compacto cabe inteiro, com Cc e assinatura
    const real = { ...D, para: ["almoxarifado.um@exemplo.invalid", "almoxarifado.dois@exemplo.invalid"],
      cc: Array.from({ length: 8 }, (_, i) => `pessoa.ficticia.${i}@exemplo.invalid`) };
    const completo = E.montarEmail([E.itemEmail(ped({ observacao: "Peça usada na troca preventiva mensal", descricao: "Rolamento rígido de esferas 6205 2RS" }),
      { catalogo: "ROLAMENTO 6205-2RS", ativo: { campo: "PR-01", local: "LOCAL-FICT-01", localizacao: "Montagem", centroCusto: "CC-000", abc: "A" } })], real);
    const lr = E.mailto(real, completo);
    expect(lr.length).toBeLessThanOrEqual(E.MAX_MAILTO);
    expect(lr).toContain("cc=pessoa.ficticia.0");
    expect(decodeURIComponent(lr)).toContain("Utilização: Peça usada na troca preventiva mensal");
    // Outlook na Web: Para, Cc, assunto e o texto completo
    const w = new URL(E.outlookWeb(real, completo));
    expect(`${w.origin}${w.pathname}`).toBe(E.OUTLOOK_WEB);
    // o e-mail inteiro vai como mailtouri (os parâmetros soltos do Outlook na Web não levam o Cc)
    const mu = new URL(w.searchParams.get("mailtouri")!);
    expect(mu.protocol).toBe("mailto:");
    expect(decodeURIComponent(mu.pathname)).toBe(real.para.join(","));
    expect(mu.searchParams.get("cc")).toBe(real.cc.join(","));
    expect(mu.searchParams.get("subject")).toBe(completo.assunto);
    expect(mu.searchParams.get("body")).toBe(completo.texto);
    expect(new URL(new URL(E.outlookWeb({ ...D, cc: [] }, completo)).searchParams.get("mailtouri")!).searchParams.has("cc")).toBe(false);
    // link longo (observação grande, 40 em Cc) fica abaixo do limite
    const longo = E.montarEmail([E.itemEmail(ped({ observacao: "ção ".repeat(125), descricao: "á".repeat(200) }), { catalogo: "é".repeat(150) })], D);
    const muitosCc = { ...D, cc: Array.from({ length: 40 }, (_, i) => `pessoa.ficticia.${i}@exemplo.invalid`) };
    expect(E.mailto(muitosCc, longo).length).toBeLessThanOrEqual(E.MAX_MAILTO);
    expect(E.mailto(muitosCc, longo).startsWith("mailto:a%40exemplo.invalid?subject=")).toBe(true);
    // emoji em todo o texto: o corte não parte um caractere (sem URIError)
    const emoji = E.montarEmail([E.itemEmail(ped({ observacao: "🔧".repeat(300), descricao: "⚙️".repeat(100) }))], D);
    for (const dd of [D, muitosCc]) expect(() => decodeURIComponent(E.mailto(dd, emoji))).not.toThrow();
    // texto enorme: o Outlook na Web leva o compacto e fica no limite
    const enorme = E.montarEmail([E.itemEmail(ped({ observacao: "x".repeat(300) }), { catalogo: "é".repeat(150) })], { ...D, cc: Array.from({ length: 40 }, (_, i) => `pessoa.ficticia.${i}@exemplo.invalid`) });
    expect(E.outlookWeb(D, enorme).length).toBeLessThanOrEqual(E.MAX_OUTLOOK_WEB);
  });
});

describe("cadastro de material: planilha de inclusão", () => {
  it("% Participação calculada pelo valor total dos materiais selecionados (fecha 100%)", () => {
    const pl = (quantidade: number | null, valorUnitario: number | null) => ({ ...R.PLANILHA_VAZIA, quantidade, valorUnitario, participacao: 5 });
    const pct = (xs: R.Pedido[]) => P.comParticipacao(xs.map((p) => ({ p }))).map((x) => x.p.planilha.participacao);
    expect(pct([ped({ planilha: pl(3, 10) }), ped({ planilha: pl(7, 10) })])).toEqual([30, 70]);
    expect(pct([ped({ planilha: pl(1, 50) })])).toEqual([100]);
    const tres = pct([ped({ planilha: pl(1, 1) }), ped({ planilha: pl(1, 1) }), ped({ planilha: pl(1, 1) })]);
    expect(tres.reduce((a, v) => a! + v!, 0)).toBeCloseTo(100, 6);
    // sem valor: vazio, e não entra na conta dos outros; nenhum valor = todos vazios (o digitado antes é ignorado)
    expect(pct([ped({ planilha: pl(2, 10) }), ped({ planilha: pl(null, 5) })])).toEqual([100, null]);
    expect(pct([ped({ planilha: pl(null, null) })])).toEqual([null]);
    // a coluna não aparece como "faltando" no cartão
    expect(P.colunasVazias(ped({ planilha: pl(1, 1) }), { solicitante: "x" })).not.toContain("% Participação");
  });
  it("números do jeito brasileiro e validação dos campos", () => {
    expect(R.numeroBr("1.368,52")).toBe(1368.52);
    expect(R.numeroBr("1368.52")).toBe(1368.52);
    expect(R.numeroBr("R$ 10")).toBe(10);
    expect(R.numeroBr("")).toBeNull();
    expect(R.numeroBr("abc")).toBeNaN();
    expect(R.numeroBr("1.368")).toBe(1368);
    expect(R.numeroBr("1.368.000")).toBe(1368000);
    expect(R.numeroBr("1,368.52")).toBeNaN();
    expect(R.numeroBr("0.5")).toBe(0.5);
    expect(R.numeroBr("2,5")).toBe(2.5);
    expect(R.validarPlanilha({ quantidade: "abc" })).toEqual({ erro: "Quantidade: informe um número válido." });
    expect(R.validarPlanilha({ participacao: "150" })).toEqual({ erro: "% de participação: de 0 a 100." });
    expect(R.validarPlanilha({ previsao: "talvez" })).toEqual({ erro: "Previsão de consumo: S ou N." });
    const ok = R.validarPlanilha({ um: "par", quantidade: "10", valorUnitario: "1.368,52", previsao: "s", fornecedor: "Fornecedor\r\nFictício" });
    expect(ok).toEqual({ dados: { ...R.PLANILHA_VAZIA, um: "par", quantidade: 10, valorUnitario: 1368.52, previsao: "S", fornecedor: "Fornecedor Fictício" } });
    // cadastro antigo (sem planilha) e lixo: tudo vazio
    expect(R.planilhaDe(undefined)).toEqual(R.PLANILHA_VAZIA);
    expect(R.planilhaDe({ quantidade: -1, previsao: "X", um: 5 })).toEqual({ ...R.PLANILHA_VAZIA, um: "5" });
  });

  it("linha e arquivo .xlsx com as colunas do modelo", () => {
    const planilha = { ...R.PLANILHA_VAZIA, um: "par", quantidade: 10, ponto: 1, retirada: 2, valorUnitario: 1368.52, fornecedor: "Fornecedor Fictício",
      classificacao: "Elétrico", origem: "Nacional", status: "Estratégico", previsao: "S", participacao: 100 };
    const p = ped({ planilha, historico: [{ em: "2026-11-01T10:00:00Z", por: "Fulano Fictício", acao: "lancar" }] });
    const l = P.linhaPlanilha(p, { catalogo: "Cortina fictícia", solicitante: "Fulano Fictício" });
    expect(l).toHaveLength(P.COLUNAS_PLANILHA.length);
    expect(l).toEqual([123456, "CORTINA FICTÍCIA", "PAR", "", "", "S", "Elétrico", "Nacional", "Estratégico", 1, 10, 2, 2737.04, 1368.52, 13685.2,
      "EQ-001 – Equipamento Teste", "Fornecedor Fictício", "100%", "Fulano Fictício", "", "01/11/2026"]);
    const arq = unzipSync(P.planilhaInclusao([{ p, solicitante: "Fulano Fictício" }]));
    const wb = strFromU8(arq["xl/workbook.xml"]), aba = strFromU8(arq["xl/worksheets/sheet1.xml"]);
    expect(wb).toContain(`name="${P.ABA_PLANILHA}"`);
    expect(aba).toContain("Retirada imediata após recebimento");
    expect(aba).toContain("<v>13685.2</v>");
    expect(aba).toContain("ROLAMENTO DE TESTE"); // sem catálogo, a descrição do pedido
    expect(P.arquivoPlanilha(p)).toBe("Solicitacao_Inclusao_Almoxarifado_SAP_123456.xlsx");
  });

  it("todas as 21 colunas: Condição (E) e RC nº (U) e o que ainda falta", () => {
    const vazio = ped({});
    expect(P.colunasVazias(vazio, { solicitante: "Fulano Fictício" })).toEqual(["umb", "Condição", "Vida utíl", "Previsão de consumo ?",
      "Classificação", "Condição", "Status", "Ponto Reabastecimento", "RC", "Retirada imediata após recebimento", "Valor da Retirada",
      "Valor Unitario", "Valor Total", "Fornecedor", "RC (nº)"]);
    const cheio = ped({ planilha: { um: "un", quantidade: 2, ponto: 1, retirada: 0, valorUnitario: 10, fornecedor: "Fornecedor Fictício",
      classificacao: "Mecânico", origem: "Importado", status: "Comum", previsao: "N", vidaUtil: "6 meses", participacao: 100,
      condicao: "Item Novo", rc: "0012345678" } });
    const l = P.linhaPlanilha(cheio, { solicitante: "Fulano Fictício" });
    expect(l[3]).toBe("Item Novo");
    expect(l[19]).toBe("0012345678");
    expect(P.colunasVazias(cheio, { solicitante: "Fulano Fictício" })).toEqual([]);
    // gravado e lido de volta
    expect(R.planilhaDe(JSON.parse(JSON.stringify(cheio.planilha)))).toEqual(cheio.planilha);
    expect(R.validarPlanilha({ condicao: "Descrição Existente", rc: " 123 " })).toEqual({ dados: { ...R.PLANILHA_VAZIA, condicao: "Descrição Existente", rc: "123" } });
  });

  it("preenche o modelo original: só a linha 8 da aba, com os estilos e o resto intacto", () => {
    // modelo fictício com a mesma estrutura do original (aba de dados antes, cabeçalho na 7, linha de exemplo na 8)
    const ws = (corpo: string) => `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${corpo}</sheetData></worksheet>`;
    const modelo = zipSync({
      "[Content_Types].xml": strToU8("<Types/>"),
      "xl/workbook.xml": strToU8('<workbook xmlns:r="r"><sheets><sheet name="BD" sheetId="2" r:id="rId2"/><sheet name="Solicitação de Inclusão" sheetId="1" r:id="rId3"/></sheets><calcPr calcId="191028"/></workbook>'),
      "xl/_rels/workbook.xml.rels": strToU8('<Relationships><Relationship Id="rId2" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Target="worksheets/sheet3.xml"/></Relationships>'),
      "xl/worksheets/sheet2.xml": strToU8(ws('<row r="1"><c r="A1"><v>1</v></c></row>')),
      "xl/worksheets/sheet3.xml": strToU8(ws('<row r="7"><c r="B7" s="23" t="s"><v>14</v></c></row><row r="8" spans="1:29" ht="15.75"><c r="B8" s="5"><v>1</v></c><c r="C8" s="5" t="s"><v>9</v></c><c r="P8" s="7"><f>O8*L8</f><v>0</v></c><c r="S8" s="8"><v>1</v></c><c r="V8" s="45"/></row>')),
    });
    const planilha = { ...R.PLANILHA_VAZIA, um: "pc", quantidade: 10, valorUnitario: 12.5, fornecedor: "Fornecedor & Cia <fictício> R$& $' $$", participacao: 50 };
    const p = ped({ planilha, criadoEm: "2026-12-06T02:00:00Z" });
    const arq = unzipSync(P.preencherModelo(modelo, [{ p, solicitante: "Fulano Fictício" }]));
    const aba = strFromU8(arq["xl/worksheets/sheet3.xml"]);
    expect(aba).toContain('<row r="7"><c r="B7" s="23" t="s"><v>14</v></c></row>');
    expect(aba).toContain('<row r="8" spans="1:29" ht="15.75"><c r="B8" s="5"><v>123456</v></c>');
    expect(aba).toContain('<c r="C8" s="5" t="inlineStr"><is><t xml:space="preserve">ROLAMENTO DE TESTE</t></is></c>');
    expect(aba).toContain('<c r="P8" s="7"><f>O8*L8</f><v>125</v></c>');
    expect(aba).toContain('<c r="S8" s="8"><v>0.5</v></c>'); // 50% no formato 0,0% do modelo
    expect(aba).toContain('<c r="V8" s="45"><v>46361</v></c>'); // 05/12/2026 em Brasília
    expect(aba).toContain("Fornecedor &amp; Cia &lt;fictício&gt; R$&amp; $' $$</t>");
    expect(aba).not.toContain("<v>9</v>");
    expect(strFromU8(arq["xl/worksheets/sheet2.xml"])).toContain('<c r="A1"><v>1</v></c>');
    expect(strFromU8(arq["xl/workbook.xml"])).toContain('<calcPr calcId="191028" fullCalcOnLoad="1"/>');
    expect(Object.keys(arq)[0]).toBe("[Content_Types].xml");
    expect(P.arquivoLote([p], "xlsm")).toBe("Solicitacao_Inclusao_Almoxarifado_SAP_123456.xlsm");
    expect(P.serialExcel("2026-01-01T12:00:00Z")).toBe(46023);
    // arquivo que não é o modelo: erro (o site cai na planilha simples)
    expect(() => P.preencherModelo(zipSync({ "xl/workbook.xml": strToU8("<workbook/>") }), [{ p, solicitante: "x" }])).toThrow(/aba/);
    expect(() => P.preencherModelo(modelo, [])).toThrow(/Nenhum/);
    // vários pedidos: uma linha por pedido (8, 9, 10) com os estilos da 8, fórmula de cada linha e as faixas até a última
    const ws3 = ws('<row r="6"><c r="B6"><f>SUBTOTAL(2,B8)</f><v>1</v></c><c r="O6"><f>SUBTOTAL(9,O8:O8)</f><v>0</v></c></row><row r="7"><c r="B7" s="23"/></row><row r="8" spans="1:29"><c r="B8" s="5"><v>1</v></c><c r="P8" s="7"><f>O8*L8</f><v>0</v></c></row><row r="9"><c r="B9"><v>99</v></c></row>')
      .replace("</sheetData>", '</sheetData><conditionalFormatting sqref="F8:J8 B8:B500 $C$8"><cfRule type="cellIs" dxfId="0" priority="1"/></conditionalFormatting><dataValidations><dataValidation sqref="T8"/></dataValidations>')
      .replace("<sheetData>", '<dimension ref="A1:AC8"/><sheetData>');
    const modelo3 = zipSync({ ...unzipSync(modelo), "xl/worksheets/sheet3.xml": strToU8(ws3) });
    const tres = strFromU8(unzipSync(P.preencherModelo(modelo3, [{ p, solicitante: "A" }, { p: ped({ sap: "222222" }), solicitante: "B" }, { p: ped({ sap: "333333" }), solicitante: "C" }]))["xl/worksheets/sheet3.xml"]);
    expect(tres).toContain('<row r="9" spans="1:29"><c r="B9" s="5"><v>222222</v></c>');
    expect(tres).toContain('<row r="10" spans="1:29"><c r="B10" s="5"><v>333333</v></c>');
    expect(tres).toContain('<c r="P10" s="7"><f>O10*L10</f>');
    expect(tres).not.toContain("<v>99</v>");
    expect(tres).toContain("<f>SUBTOTAL(2,B8:B10)</f>");
    expect(tres).toContain("<f>SUBTOTAL(9,O8:O10)</f>");
    expect(tres).toContain('sqref="F8:J10 B8:B500 $C$8"');
    expect(/<row r="6">[\s\S]*?<\/row>/.exec(tres)![0]).not.toContain("<v>"); // os totais antigos do exemplo saem da linha 6 (o Excel recalcula)
    // um pedido só: a linha 6 também perde o total guardado, sem mudar a faixa
    const um1 = strFromU8(unzipSync(P.preencherModelo(modelo3, [{ p, solicitante: "A" }]))["xl/worksheets/sheet3.xml"]);
    expect(um1).toContain("<f>SUBTOTAL(2,B8)</f></c>");
    expect(um1).toContain('sqref="F8:J8 B8:B500 $C$8"');
    expect(tres).toContain('sqref="T8:T10"');
    expect(tres).toContain('<dimension ref="A1:AC10"/>');
  });
});
