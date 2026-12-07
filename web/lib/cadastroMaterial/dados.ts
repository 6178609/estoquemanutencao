import "server-only";

import { randomBytes } from "node:crypto";

import { registrar } from "../auditoria";
import { gravarCadastroLote, lerCadastro } from "../dados/cadastros";
import { fotosPedidosDemo } from "../dados/demo";
import { LIMITE_DOCUMENTO, tipoDocumento } from "../dados/documentos";
import { comPecasDaRegra } from "../dados/regrasVinculo";
import { fonte, FonteErro } from "../dados/fonte";
import { bases } from "../wcm/dados";
import { type AnexoEmail, ARQ_EMAIL, CHAVE_EMAIL, type Destinatarios, type FichaAtivo, destinatariosDe, eml, itemEmail, mailto, MAX_LOTE, montarEmail, nomesUnicos, validarDestinatarios } from "./email";
import { arquivoLote, MODELO_PLANILHA, planilhaInclusao, preencherModelo, TIPO_XLSM, TIPO_XLSX } from "./planilha";
import {
  type Acao, AG_ENVIO, ARQ_PEDIDOS, bloqueioDeAcao, type EntradaPedido, type Foto, type Papel, type Pedido, pedidoDe, pedidosDe,
  paraGravar, podeAbrirEmail, podeEditar, proximaSituacao, solicitanteDe, validarEntrada,
} from "./regras";

/**
 * Gravação dos pedidos de cadastro de material (regras em ./regras.ts). Tudo passa por gravarCadastroLote, que relê e
 * reaplica se outra pessoa gravou no meio; as regras são conferidas de novo sobre o pedido relido. Fotos em
 * app/documentos/pedidos_material/<pedido>/<arquivo>, um arquivo novo a cada envio (na demonstração, na memória).
 * Ao marcar o e-mail como enviado, o SAP entra em `materiais` do equipamento em cadastro_equipamentos.json. Testado em
 * testes/cadastroMaterial.test.ts.
 */
const PASTA = "app/documentos/pedidos_material";
const ARQ_EQUIPAMENTOS = "cadastro_equipamentos.json";
const TIPOS_FOTO = ["image/jpeg", "image/png", "image/webp"];
const MUDOU = "O pedido já mudou de situação; atualize a página.";
const SO_DONO = "Só quem lançou (ou o PCM) edita ou exclui, e só enquanto aguarda o envio.";
const ACOES: readonly Acao[] = ["enviar", "cancelar", "reabrir"];
// demonstração: na memória do processo (globalThis, como os cadastros da demonstração: a rota e a página podem ter
// cópias separadas deste módulo), já com as fotos dos pedidos fictícios
const globalDemo = globalThis as unknown as { __cmFotosPedidosDemo?: Map<string, Uint8Array> };
const demo = (globalDemo.__cmFotosPedidosDemo ??= new Map(fotosPedidosDemo()));
const novoId = () => randomBytes(9).toString("hex");
const agora = () => new Date().toISOString();
const idOk = (s: unknown): s is string => typeof s === "string" && /^[a-z0-9]{6,32}$/.test(s);
const caminho = (pedido: string, arquivo: string) => `${PASTA}/${pedido}/${arquivo}`;
type Anexo = { nome: string; bytes: Uint8Array };

/** Só para os testes: os caminhos das fotos guardadas na demonstração. */
export const _fotosGuardadas = () => [...demo.keys()];

/** PCM (envia o e-mail) = quem vê a aba e está marcado em Usuários (Terceiro nunca; administrador não ganha nada). */
export function papelDe(u: { login: string; aprova_pcm?: unknown; funcao?: string }, veAba: boolean): Papel {
  return { login: u.login, pcm: veAba && u.funcao !== "terceiro" && u.aprova_pcm === true };
}

export async function lerPedidos(fresco = false): Promise<Pedido[]> {
  return pedidosDe(await lerCadastro(ARQ_PEDIDOS, { fresco }));
}

/** Equipamentos em uso no IH08 (sem a base ou se ela falhar: lista vazia). */
const ih08Ativos = () => bases().then((b) => (b.equipamentos.dados ?? []).filter((e) => e.equipamento && !e.inativo)).catch(() => []);

/** Equipamentos que podem receber o pedido: tag → nome (cadastro do site + IH08 em uso, como a aba Equipamentos lista). */
export async function tagsEquipamentos(): Promise<Map<string, string>> {
  const [cad, ih08] = await Promise.all([lerCadastro(ARQ_EQUIPAMENTOS), ih08Ativos()]);
  const m = new Map<string, string>();
  for (const [tag, v] of Object.entries(cad)) {
    if (!tag || !v || typeof v !== "object" || Array.isArray(v)) continue;
    m.set(tag, String((v as Record<string, unknown>).nome ?? "").trim());
  }
  for (const e of ih08) {
    if (!m.get(e.equipamento)) m.set(e.equipamento, e.denominacao || "");
  }
  return m;
}

/** Ficha do IH08 de cada equipamento (para o e-mail do pedido): TAG, local, localização, centro de custo e ABC. */
export async function fichasAtivos(): Promise<Map<string, FichaAtivo>> {
  return new Map((await ih08Ativos()).map((e) => [e.equipamento, { campo: e.campo, local: e.local, localizacao: e.localizacao,
    centroCusto: e.centroCusto, abc: e.codigoAbc }]));
}

/** Lê o pedido agora (sem cache); a leitura é a "situação vista", conferida de novo dentro da gravação. */
async function pedidoAgora(id: string): Promise<Pedido> {
  if (!idOk(id)) throw new FonteErro("Pedido inválido.");
  const p = pedidoDe(id, (await lerCadastro(ARQ_PEDIDOS, { fresco: true }))[id]);
  if (!p) throw new FonteErro("Pedido não encontrado.");
  return p;
}

/** Altera o pedido relido na hora da gravação; `fn` lança FonteErro para recusar. */
async function alterarPedido(lido: Pedido, por: string, fn: (p: Pedido) => Pedido | null) {
  await gravarCadastroLote(ARQ_PEDIDOS, { [lido.id]: (atual) => {
    const p = pedidoDe(lido.id, atual);
    if (!p) throw new FonteErro("Pedido não encontrado.");
    if (p.situacao !== lido.situacao) throw new FonteErro(MUDOU);
    const novo = fn(p);
    return novo ? paraGravar(novo) : null;
  } }, por);
}

/** Grava a foto num arquivo novo (nunca por cima). */
async function gravarFoto(pedido: string, a: Anexo | null): Promise<Foto> {
  const bytes = a?.bytes instanceof Uint8Array ? a.bytes : new Uint8Array();
  const tipo = tipoDocumento(bytes);
  if (!tipo || !TIPOS_FOTO.includes(tipo)) throw new FonteErro("A foto tem de ser JPEG, PNG ou WebP.");
  if (bytes.length > LIMITE_DOCUMENTO) throw new FonteErro(`A foto passou de ${Math.round(LIMITE_DOCUMENTO / 1_000_000)} MB.`);
  const arquivo = novoId();
  const c = caminho(pedido, arquivo);
  const f = fonte();
  if (!f) demo.set(c, bytes);
  else if (!(await f.gravarCondicional(c, bytes, null, "Foto de pedido de cadastro de material")))
    throw new FonteErro("Não consegui gravar a foto agora; tente de novo.");
  const nome = String(a?.nome ?? "").replace(/[^\w.\- ]/g, "_").slice(0, 120) || "foto";
  return { nome, tipo, tamanho: bytes.length, arquivo };
}

async function apagarFoto(pedido: string, arquivo: string | undefined) {
  if (!arquivo || !idOk(arquivo)) return;
  const c = caminho(pedido, arquivo);
  const f = fonte();
  if (!f) { demo.delete(c); return; }
  const v = (await f.versoes(true).catch(() => null))?.get(c);
  const ok = v ? await f.apagar(c, v, "Remove foto de pedido de cadastro de material").catch(() => false) : false;
  if (!ok) console.warn(`Cadastro de material: não consegui apagar a foto ${c}.`);
}

async function camposValidos(e: EntradaPedido) {
  const tags = await tagsEquipamentos();
  const v = validarEntrada(e, new Set(tags.keys()));
  if ("erro" in v) throw new FonteErro(v.erro);
  return { ...v.campos, nome: tags.get(v.campos.tag) ?? "" };
}

// ----------------------------------------------------------------------------
// Lançar, editar e excluir (quem lançou)
// ----------------------------------------------------------------------------
export async function lancarPedido(p: Papel, e: EntradaPedido, foto: Anexo, por: string): Promise<string> {
  if (!p.login) throw new FonteErro("Entre no site para lançar o pedido.");
  const c = await camposValidos(e);
  const id = novoId();
  const f = await gravarFoto(id, foto);
  const em = agora();
  const ped: Pedido = {
    id, descricao: c.descricao, sap: c.sap, equipamento: { tag: c.tag, nome: c.nome }, observacao: c.observacao, foto: f,
    fotoChegada: null, situacao: AG_ENVIO, planilha: c.planilha, criadoPor: p.login, criadoEm: em, historico: [{ em, por, acao: "lancar" }],
  };
  try {
    await gravarCadastroLote(ARQ_PEDIDOS, { [id]: (atual) => {
      if (atual) throw new FonteErro("Não consegui lançar o pedido agora; tente de novo.");
      return paraGravar(ped);
    } }, por);
  } catch (err) {
    await apagarFoto(id, f.arquivo); // não fica foto sem pedido
    throw err;
  }
  void registrar(por, "cadastro_material", id, { acao: "lancar" });
  return id;
}

export async function editarPedido(p: Papel, id: string, e: EntradaPedido, foto: Anexo | null, por: string): Promise<void> {
  const lido = await pedidoAgora(id);
  if (!podeEditar(p, lido)) throw new FonteErro(SO_DONO);
  const c = await camposValidos(e);
  const nova = foto ? await gravarFoto(id, foto) : null;
  let antiga = "";
  try {
    await alterarPedido(lido, por, (atual) => {
      if (!podeEditar(p, atual)) throw new FonteErro(SO_DONO);
      antiga = nova ? atual.foto?.arquivo ?? "" : "";
      return {
        ...atual, descricao: c.descricao, sap: c.sap, equipamento: { tag: c.tag, nome: c.nome }, observacao: c.observacao,
        planilha: c.planilha, foto: nova ?? atual.foto, historico: [...atual.historico, { em: agora(), por, acao: "editar" }],
      };
    });
  } catch (err) {
    if (nova) await apagarFoto(id, nova.arquivo);
    throw err;
  }
  if (antiga) await apagarFoto(id, antiga);
  void registrar(por, "cadastro_material", id, { acao: "editar" });
}

export async function excluirPedido(p: Papel, id: string, por: string): Promise<void> {
  const lido = await pedidoAgora(id);
  if (!podeEditar(p, lido)) throw new FonteErro(SO_DONO);
  let fotos: (string | undefined)[] = [];
  await alterarPedido(lido, por, (atual) => {
    if (!podeEditar(p, atual)) throw new FonteErro(SO_DONO);
    fotos = [atual.foto?.arquivo, atual.fotoChegada?.arquivo];
    return null;
  });
  for (const a of fotos) await apagarFoto(id, a);
  void registrar(por, "cadastro_material", id, { acao: "excluir" });
}

// ----------------------------------------------------------------------------
// Etapas do PCM: enviar (marcar o e-mail como enviado), cancelar e reabrir
// ----------------------------------------------------------------------------
/**
 * Acrescenta o SAP em `materiais` do equipamento (sem duplicar). Equipamento só no IH08 (em uso) ganha um item novo no
 * cadastro, como nas regras de vínculo (comPecasDaRegra); fora das duas fontes, aviso para vincular à mão.
 */
async function vincular(tag: string, nome: string, sap: string, por: string): Promise<string> {
  const noIh08 = (await ih08Ativos()).find((e) => e.equipamento === tag);
  let achou = false;
  try {
    await gravarCadastroLote(ARQ_EQUIPAMENTOS, { [tag]: (atual) => {
      const item = atual && typeof atual === "object" && !Array.isArray(atual) ? atual : undefined;
      if (!item && !noIh08) return undefined;
      achou = true;
      return comPecasDaRegra(item, nome || noIh08?.denominacao || "", [sap]) ?? undefined;
    } }, por);
  } catch (e) {
    console.error("cadastro de material: vínculo ao equipamento:", e);
    return "Não consegui vincular o material ao equipamento agora: vincule à mão.";
  }
  return achou ? "" : "Equipamento não encontrado no cadastro: vincule à mão.";
}

export async function agir(p: Papel, id: string, acao: Acao, motivo: string, por: string): Promise<{ aviso?: string }> {
  // lida antes de qualquer outra espera: é a situação que a pessoa viu
  const lido = await pedidoAgora(id);
  if (!ACOES.includes(acao)) throw new FonteErro("Ação inválida.");
  const mot = String(motivo ?? "").trim().slice(0, 300);
  const b = bloqueioDeAcao(p, lido, acao, mot);
  if (b) throw new FonteErro(b);
  await alterarPedido(lido, por, (atual) => {
    const m = bloqueioDeAcao(p, atual, acao, mot);
    if (m) throw new FonteErro(m);
    return {
      ...atual, situacao: proximaSituacao(atual.situacao, acao)!,
      historico: [...atual.historico, { em: agora(), por, acao, ...(acao === "cancelar" ? { motivo: mot } : {}) }],
    };
  });
  const aviso = acao === "enviar" ? await vincular(lido.equipamento.tag, lido.equipamento.nome, lido.sap, por) : "";
  void registrar(por, "cadastro_material", id, acao === "enviar" ? { acao, sap: lido.sap, tag: lido.equipamento.tag } : { acao });
  return aviso ? { aviso } : {};
}

// ----------------------------------------------------------------------------
// E-mail (destinatários da aba e o rascunho para o Outlook)
// ----------------------------------------------------------------------------
export async function lerDestinatarios(): Promise<Destinatarios> {
  return destinatariosDe(await lerCadastro(ARQ_EMAIL));
}

/** Só o PCM grava os destinatários e o assunto padrão. */
export async function gravarDestinatarios(p: Papel, e: { para: string; cc: string; assunto: string; aprovadores?: string; incluidores?: string }, por: string): Promise<void> {
  if (!p.pcm) throw new FonteErro("Só o PCM altera os destinatários do e-mail.");
  const v = validarDestinatarios(e);
  if ("erro" in v) throw new FonteErro(v.erro);
  await gravarCadastroLote(ARQ_EMAIL, { [CHAVE_EMAIL]: { ...v.dados } }, por);
  void registrar(por, "cadastro_material", "destinatarios", { para: v.dados.para.length, cc: v.dados.cc.length });
}

/** Nome do arquivo da foto anexada (pelo tipo conferido nos bytes). */
export const arquivoFoto = (sap: string, tipo: string) =>
  `Foto_material_SAP_${sap.replace(/\D/g, "")}.${tipo === "image/png" ? "png" : tipo === "image/webp" ? "webp" : "jpg"}`;

export { MAX_LOTE };
/** Até quanto de anexos (bytes brutos) cabe no .eml: em base64 cresce ~37% e a resposta da Vercel vai até ~4,5 MB. */
export const MAX_ANEXOS_EML = 3_200_000;
type Catalogo = (sap: string) => string | undefined;

/** Os pedidos do lote, na ordem pedida (sem repetidos); só o PCM, e nenhum cancelado. */
async function pedidosDoLote(p: Papel, ids: string[], acao: string): Promise<Pedido[]> {
  const unicos = [...new Set(ids)];
  if (!unicos.length || unicos.length > MAX_LOTE) throw new FonteErro(`Escolha de 1 a ${MAX_LOTE} pedidos.`);
  if (!unicos.every(idOk)) throw new FonteErro("Pedido inválido.");
  const cad = await lerCadastro(ARQ_PEDIDOS, { fresco: true });
  const peds = unicos.map((id) => pedidoDe(id, cad[id]));
  if (peds.some((x) => !x)) throw new FonteErro("Pedido não encontrado.");
  if (!peds.every((x) => podeAbrirEmail(p, x!))) throw new FonteErro(`Só o PCM ${acao}, e não de pedido cancelado.`);
  return peds as Pedido[];
}

/** A planilha "Solicitação de Inclusão" preenchida (uma linha por pedido); só o PCM (vai anexada ao e-mail). */
export async function planilhaDosPedidos(p: Papel, ids: string[], catalogo: Catalogo = () => undefined): Promise<{ bytes: Uint8Array; arquivo: string; tipo: string }> {
  return montarPlanilha(await pedidosDoLote(p, ids, "baixa a planilha"), catalogo);
}

/** Se o modelo original está no repositório de dados (o nome do download fica .xlsm). */
export async function temModelo(): Promise<boolean> {
  const fo = fonte();
  return fo ? (await fo.versoes().catch(() => new Map<string, string>())).has(MODELO_PLANILHA) : false;
}

/** O modelo original do almoxarifado (repositório de dados), se houver. */
async function lerModelo(): Promise<Uint8Array | null> {
  const fo = fonte();
  if (!fo) return null;
  return (await fo.ler(MODELO_PLANILHA).catch((e) => { console.error("modelo da planilha de inclusão:", e); return null; }))?.bytes ?? null;
}

/** O modelo original preenchido (.xlsm); sem o modelo (ou com ele ilegível), a planilha simples (.xlsx). */
async function montarPlanilha(peds: Pedido[], catalogo: Catalogo): Promise<{ bytes: Uint8Array; arquivo: string; tipo: string }> {
  const itens = peds.map((ped) => ({ p: ped, catalogo: catalogo(ped.sap), solicitante: solicitanteDe(ped) }));
  const modelo = await lerModelo();
  if (modelo) {
    try {
      return { bytes: preencherModelo(modelo, itens), arquivo: arquivoLote(peds, "xlsm"), tipo: TIPO_XLSM };
    } catch (e) {
      console.error("modelo da planilha de inclusão:", e);
    }
  }
  return { bytes: planilhaInclusao(itens), arquivo: arquivoLote(peds, "xlsx"), tipo: TIPO_XLSX };
}

/** O rascunho .eml dos pedidos (com as fotos e a planilha em anexo) e o mailto: de reserva; só o PCM. */
export async function emailDosPedidos(p: Papel, ids: string[], catalogo: Catalogo = () => undefined): Promise<{ eml: string; mailto: string; arquivo: string }> {
  const peds = await pedidosDoLote(p, ids, "abre o e-mail");
  const d = await lerDestinatarios();
  const fichas = await fichasAtivos();
  const e = montarEmail(peds.map((x) => itemEmail(x, { catalogo: catalogo(x.sap), ativo: fichas.get(x.equipamento.tag) })), d);
  // o tipo vem dos bytes conferidos (JPEG/PNG/WebP), não do texto guardado no cadastro; 4 fotos por vez, parando no limite do .eml
  const pl = await montarPlanilha(peds, catalogo);
  let total = pl.bytes.length;
  const fotos: NonNullable<Awaited<ReturnType<typeof fotoDe>>>[] = [];
  for (let k = 0; k < peds.length; k += 4) {
    for (const f of await Promise.all(peds.slice(k, k + 4).map((x) => fotoDe(x, "pedido")))) {
      if (!f) continue;
      total += f.bytes.length;
      if (total > MAX_ANEXOS_EML) {
        throw new FonteErro(`As fotos e a planilha passam de ${(MAX_ANEXOS_EML / 1e6).toFixed(1).replace(".", ",")} MB e não cabem num .eml: use "Abrir e-mail no Outlook" e arraste os arquivos baixados, ou escolha menos pedidos.`);
      }
      fotos.push(f);
    }
  }
  const nomes = nomesUnicos([...fotos.map((f) => arquivoFoto(f.sap, f.tipo)), pl.arquivo]);
  const anexos: AnexoEmail[] = [
    ...fotos.map((f, k) => ({ nome: nomes[k], tipo: f.tipo, bytes: f.bytes })),
    { nome: nomes[fotos.length], tipo: pl.tipo, bytes: pl.bytes },
  ];
  const arquivo = peds.length === 1 ? `pedido_material_SAP_${peds[0].sap}.eml` : `pedidos_material_${peds.length}_itens.eml`;
  return { eml: eml(d, e, anexos), mailto: mailto(d, e), arquivo };
}

/** A foto do pedido ou da chegada (quem pode ver é conferido na rota). */
export async function lerFoto(id: string, qual: "pedido" | "chegada"): Promise<{ bytes: Uint8Array; tipo: string; nome: string; arquivo: string; sap: string } | null> {
  if (!idOk(id)) return null;
  const p = pedidoDe(id, (await lerCadastro(ARQ_PEDIDOS, { fresco: true }))[id]);
  return p ? fotoDe(p, qual) : null;
}

/** A foto de um pedido já lido (sem reler o cadastro). */
async function fotoDe(p: Pedido, qual: "pedido" | "chegada"): Promise<{ bytes: Uint8Array; tipo: string; nome: string; arquivo: string; sap: string } | null> {
  const f = qual === "pedido" ? p.foto : qual === "chegada" ? p.fotoChegada : null;
  if (!f) return null;
  const fo = fonte();
  const c = caminho(p.id, f.arquivo);
  const bytes = fo ? (await fo.ler(c))?.bytes : demo.get(c);
  const tipo = bytes && tipoDocumento(bytes);
  return bytes && tipo && TIPOS_FOTO.includes(tipo) ? { bytes, tipo, nome: f.nome, arquivo: f.arquivo, sap: p.sap } : null;
}
