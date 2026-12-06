import { celulaSegura } from "../exportacao/csv";

/**
 * Pedidos de cadastro de material — só as regras (sem gravar nada); a gravação fica em lib/cadastroMaterial/dados.ts.
 *
 * Fluxo (pedido do usuário, 06/12/2026; substituiu Almoxarifado aprova → chegada → PCM valida):
 * - Quem tem a aba lança o pedido (descrição, SAP, equipamento, foto) e vê todos os pedidos. O site só guarda e rastreia.
 * - O PCM (marcado em Usuários, `aprova_pcm`) abre o e-mail padrão no Outlook (lib/cadastroMaterial/email.ts, com a foto em
 *   anexo e os destinatários da aba) e marca o pedido como "E-mail enviado"; pode cancelar (com motivo) e reabrir.
 * - Pedidos antigos (Aguardando almoxarifado/chegada/PCM, Concluído, Recusado) são lidos nas situações novas.
 * - Cadastro `pedidos_cadastro_material.json`: { <id do pedido>: Pedido sem o id }.
 * Testado em testes/cadastroMaterial.test.ts.
 */

export const ARQ_PEDIDOS = "pedidos_cadastro_material.json";
export const AG_ENVIO = "Aguardando envio", ENVIADO = "E-mail enviado", CANCELADO = "Cancelado";
export type Situacao = typeof AG_ENVIO | typeof ENVIADO | typeof CANCELADO;
export const SITUACOES: readonly Situacao[] = [AG_ENVIO, ENVIADO, CANCELADO];
/** Situações do fluxo antigo → as de agora (o cadastro não é regravado só por isso). */
const SITUACAO_ANTIGA: Record<string, Situacao> = {
  "Aguardando almoxarifado": AG_ENVIO, "Aguardando chegada": AG_ENVIO, "Aguardando PCM": AG_ENVIO,
  "Concluído": ENVIADO, "Recusado": CANCELADO,
};
export type Acao = "enviar" | "cancelar" | "reabrir";
/** Ações do histórico (as antigas continuam aparecendo na linha do tempo). */
export const ACOES_EVENTO = ["lancar", "editar", "enviar", "cancelar", "reabrir",
  "aprovar", "recusar", "chegou", "validar", "recusar_chegada"] as const;
export type AcaoEvento = (typeof ACOES_EVENTO)[number];

/** `arquivo` = id do arquivo guardado (cada envio grava um arquivo novo). */
export interface Foto { nome: string; tipo: string; tamanho: number; arquivo: string }
export interface Evento { em: string; por: string; acao: AcaoEvento; motivo?: string }
/**
 * Dados da planilha "Solicitação de Inclusão no Almoxarifado" (pedido do usuário, 06/12/2026), todos opcionais: vão na
 * planilha anexada ao e-mail (lib/cadastroMaterial/planilha.ts). Números null = não informado; `participacao` em %.
 */
export interface DadosPlanilha {
  um: string; quantidade: number | null; ponto: number | null; retirada: number | null; valorUnitario: number | null;
  fornecedor: string; classificacao: string; origem: string; status: string; previsao: string; vidaUtil: string; participacao: number | null;
  /** Coluna E "Condição" do modelo (Item Novo / Descrição Existente) e coluna U "RC" (nº da requisição de compra). */
  condicao: string; rc: string;
}
export const PLANILHA_VAZIA: DadosPlanilha = { um: "", quantidade: null, ponto: null, retirada: null, valorUnitario: null, fornecedor: "",
  classificacao: "", origem: "", status: "", previsao: "", vidaUtil: "", participacao: null, condicao: "", rc: "" };
/** As opções das listas do próprio modelo (aba BD e formatação condicional), para o Excel aceitar o valor. */
export const CLASSIFICACOES = ["Elétrico", "Lubrificação", "Mecânico"];
export const STATUS_MATERIAL = ["Estratégico", "Comum"];
export const ORIGENS = ["Nacional", "Importado"];
export const CONDICOES = ["Item Novo", "Descrição Existente"];
/** Campos do formulário (name) de cada dado da planilha. */
export const CAMPOS_PLANILHA = ["um", "quantidade", "ponto", "retirada", "valorUnitario", "fornecedor", "classificacao", "origem",
  "status", "previsao", "vidaUtil", "participacao", "condicao", "rc"] as const satisfies readonly (keyof DadosPlanilha)[];
const NUMEROS: (keyof DadosPlanilha)[] = ["quantidade", "ponto", "retirada", "valorUnitario", "participacao"];

/** Número digitado no jeito brasileiro ("1.368,52") ou com ponto decimal ("1368.52"); "" = null; inválido = NaN. */
export function numeroBr(v: unknown): number | null {
  let t = String(v ?? "").trim().replace(/\s|R\$|%/g, "");
  if (!t) return null;
  if (t.includes(",")) {
    // "1.368,52": ponto só antes da vírgula (milhar); "1,368.52" (americano) é recusado
    if (!/^-?\d{1,3}(\.\d{3})*,\d+$|^-?\d+,\d+$/.test(t)) return NaN;
    t = t.replace(/\./g, "").replace(",", ".");
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, ""); // "1.368" = mil trezentos e sessenta e oito
  return /^-?\d+(\.\d{1,4})?$/.test(t) ? Number(t) : NaN;
}

/** Os dados da planilha guardados (forma segura; o que não vale fica vazio). */
export function planilhaDe(v: unknown): DadosPlanilha {
  const o = v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {};
  const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : null);
  const t = (x: unknown, max: number) => String(x ?? "").replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, max);
  return { um: t(o.um, 10), quantidade: n(o.quantidade), ponto: n(o.ponto), retirada: n(o.retirada), valorUnitario: n(o.valorUnitario),
    fornecedor: t(o.fornecedor, 120), classificacao: t(o.classificacao, 40), origem: t(o.origem, 20), status: t(o.status, 40),
    previsao: o.previsao === "S" || o.previsao === "N" ? o.previsao : "", vidaUtil: t(o.vidaUtil, 40), participacao: n(o.participacao),
    condicao: t(o.condicao, 40), rc: t(o.rc, 20) };
}

/** Confere o que veio do formulário. */
export function validarPlanilha(e: Partial<Record<keyof DadosPlanilha, string>>): { erro: string } | { dados: DadosPlanilha } {
  const nomes: Record<string, string> = { quantidade: "Quantidade", ponto: "Ponto de reabastecimento", retirada: "Retirada imediata",
    valorUnitario: "Valor unitário", participacao: "% de participação" };
  const bruto: Record<string, unknown> = { ...e };
  for (const k of NUMEROS) {
    const v = numeroBr(e[k]);
    if (v != null && (!Number.isFinite(v) || v < 0 || v > 1e9)) return { erro: `${nomes[k]}: informe um número válido.` };
    if (k === "participacao" && v != null && v > 100) return { erro: "% de participação: de 0 a 100." };
    bruto[k] = v;
  }
  const previsao = String(e.previsao ?? "").trim().toUpperCase();
  if (previsao && previsao !== "S" && previsao !== "N") return { erro: "Previsão de consumo: S ou N." };
  bruto.previsao = previsao;
  return { dados: planilhaDe(bruto) };
}

export interface Pedido {
  id: string; descricao: string; sap: string; equipamento: { tag: string; nome: string };
  observacao: string; foto: Foto | null; fotoChegada: Foto | null; situacao: Situacao; planilha: DadosPlanilha;
  criadoPor: string; criadoEm: string; historico: Evento[];
}
/** `pcm` = envia o e-mail, cancela e reabre (marcado em Usuários). */
export interface Papel { login: string; pcm: boolean }
export interface EntradaPedido { descricao: string; sap: string; tag: string; observacao: string; planilha?: Partial<Record<keyof DadosPlanilha, string>> }

// ----------------------------------------------------------------------------
// Transições e quem age
// ----------------------------------------------------------------------------
const TRANSICOES: Record<string, Situacao> = {
  [`${AG_ENVIO}|enviar`]: ENVIADO,
  [`${AG_ENVIO}|cancelar`]: CANCELADO,
  [`${CANCELADO}|reabrir`]: AG_ENVIO,
  // marcou como enviado por engano: o PCM volta para "Aguardando envio" (o vínculo do SAP ao equipamento fica)
  [`${ENVIADO}|reabrir`]: AG_ENVIO,
};

/** Para onde o pedido vai com a ação (null = transição não permitida). */
export function proximaSituacao(atual: Situacao, acao: Acao): Situacao | null {
  return TRANSICOES[`${atual}|${acao}`] ?? null;
}

/** Por que a pessoa não pode fazer a ação no pedido ("" = pode). */
export function bloqueioDeAcao(p: Papel, ped: Pick<Pedido, "situacao">, acao: Acao, motivo: string): string {
  if (!p.pcm) return "Só o PCM envia, cancela ou reabre pedidos.";
  if (!proximaSituacao(ped.situacao, acao)) return `Pedido ${ped.situacao.toLowerCase()}: esta ação não vale agora.`;
  if (acao === "cancelar" && String(motivo ?? "").trim().length < 3) return "Informe o motivo do cancelamento.";
  return "";
}

/** Editar ou excluir: quem lançou ou o PCM, enquanto aguarda o envio. */
export function podeEditar(p: Papel, ped: Pick<Pedido, "situacao" | "criadoPor">): boolean {
  if (ped.situacao !== AG_ENVIO || !p.login) return false;
  return p.pcm || ped.criadoPor.toLowerCase() === p.login.toLowerCase();
}

/** Abrir o e-mail do pedido: só o PCM, e não de pedido cancelado. */
export const podeAbrirEmail = (p: Papel, ped: Pick<Pedido, "situacao">) => p.pcm && ped.situacao !== CANCELADO;

// ----------------------------------------------------------------------------
// Validação do lançamento
// ----------------------------------------------------------------------------
export function validarEntrada(e: EntradaPedido, tags: Set<string>): { erro: string } | { campos: Omit<EntradaPedido, "planilha"> & { planilha: DadosPlanilha } } {
  const descricao = String(e.descricao ?? "").trim();
  if (descricao.length < 5 || descricao.length > 200) return { erro: "Descrição: de 5 a 200 caracteres." };
  const sap = String(e.sap ?? "").trim();
  if (!/^\d{5,12}$/.test(sap)) return { erro: "Número SAP: só números, de 5 a 12 dígitos." };
  const tag = String(e.tag ?? "").trim();
  if (!tag || !tags.has(tag)) return { erro: "Escolha o equipamento da lista." };
  const observacao = String(e.observacao ?? "").trim();
  if (observacao.length > 500) return { erro: "Observação: até 500 caracteres." };
  const pl = validarPlanilha(e.planilha ?? {});
  if ("erro" in pl) return pl;
  // sem zeros à esquerda: a mesma chave do catálogo e da aba Equipamentos
  return { campos: { descricao, sap: sap.replace(/^0+/, "") || "0", tag, observacao, planilha: pl.dados } };
}

// ----------------------------------------------------------------------------
// Leitura segura do cadastro
// ----------------------------------------------------------------------------
const txt = (v: unknown, max = 200) => String(v ?? "").replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, max);
const idValido = (s: unknown): s is string => typeof s === "string" && /^[a-z0-9]{6,32}$/.test(s);
const ehObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

function fotoDe(v: unknown): Foto | null {
  if (!ehObj(v) || !idValido(v.arquivo) || !txt(v.tipo)) return null;
  return { nome: txt(v.nome, 120) || "foto", tipo: txt(v.tipo, 40), tamanho: Number(v.tamanho) || 0, arquivo: v.arquivo };
}

function eventoDe(v: unknown): Evento | null {
  if (!ehObj(v) || !(ACOES_EVENTO as readonly string[]).includes(v.acao as string)) return null;
  return { em: txt(v.em, 40), por: txt(v.por, 80), acao: v.acao as AcaoEvento, ...(v.motivo ? { motivo: txt(v.motivo, 300) } : {}) };
}

/** Um pedido do cadastro (null se a forma não vale). */
export function pedidoDe(id: string, v: unknown): Pedido | null {
  if (!idValido(id) || !ehObj(v)) return null;
  const situacao = SITUACOES.includes(v.situacao as Situacao) ? v.situacao as Situacao
    : Object.hasOwn(SITUACAO_ANTIGA, String(v.situacao)) ? SITUACAO_ANTIGA[String(v.situacao)] : null;
  if (!situacao) return null;
  const descricao = txt(v.descricao, 200), sap = txt(v.sap, 12);
  const eq = ehObj(v.equipamento) ? v.equipamento : {};
  const tag = txt(eq.tag, 60);
  if (!descricao || !sap || !tag) return null;
  return {
    id, descricao, sap, equipamento: { tag, nome: txt(eq.nome, 200) },
    observacao: txt(v.observacao, 500), foto: fotoDe(v.foto), fotoChegada: fotoDe(v.fotoChegada),
    situacao, planilha: planilhaDe(v.planilha), criadoPor: txt(v.criadoPor, 80), criadoEm: txt(v.criadoEm, 40),
    historico: (Array.isArray(v.historico) ? v.historico : []).map(eventoDe).filter((x): x is Evento => x != null),
  };
}

/** O que vai para o cadastro (a chave já é o id). */
export const paraGravar = (p: Pedido): Record<string, unknown> => ({
  descricao: p.descricao, sap: p.sap, equipamento: p.equipamento, observacao: p.observacao, foto: p.foto,
  fotoChegada: p.fotoChegada, situacao: p.situacao, planilha: p.planilha, criadoPor: p.criadoPor, criadoEm: p.criadoEm, historico: p.historico,
});

/** Os pedidos do cadastro (só os de forma válida), o mais novo primeiro. */
export function pedidosDe(cad: Record<string, unknown>): Pedido[] {
  return Object.entries(cad).map(([id, v]) => pedidoDe(id, v)).filter((p): p is Pedido => p != null)
    .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
}

// ----------------------------------------------------------------------------
// Ordem, resumo e planilha
// ----------------------------------------------------------------------------
/** Para o PCM, o que aguarda envio vem primeiro (o mais antigo antes); o resto, mais novo primeiro. */
export function ordenarPara(p: Papel, ps: Pedido[]): Pedido[] {
  const peso = (x: Pedido) => (p.pcm && x.situacao === AG_ENVIO ? 0 : 1);
  return [...ps].sort((a, b) => peso(a) - peso(b)
    || (peso(a) === 0 ? a.criadoEm.localeCompare(b.criadoEm) : b.criadoEm.localeCompare(a.criadoEm)));
}

const semAcento = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/**
 * Filtros da tela e da planilha: situação (só as do site; outra é ignorada), mês do lançamento ("AAAA-MM"; outro
 * formato é ignorado) e busca na descrição, no SAP e no equipamento (tag ou nome), sem diferenciar acento e maiúscula.
 */
export function filtrarPedidos(ps: Pedido[], f: { situacao?: string; mes?: string; q?: string }): Pedido[] {
  const sit = SITUACOES.includes(f.situacao as Situacao) ? f.situacao : "";
  const mes = /^\d{4}-\d{2}$/.test(f.mes ?? "") ? f.mes! : "";
  const q = semAcento(String(f.q ?? "").trim());
  return ps.filter((p) => (!sit || p.situacao === sit) && (!mes || p.criadoEm.startsWith(mes))
    && (!q || semAcento(`${p.descricao}\n${p.sap}\n${p.equipamento.tag}\n${p.equipamento.nome}`).includes(q)));
}

/** Quem lançou (o nome gravado no histórico; senão, o login). */
export const solicitanteDe = (p: Pick<Pedido, "historico" | "criadoPor">) => p.historico.find((e) => e.acao === "lancar")?.por || p.criadoPor;

/** Quando o e-mail foi enviado (último "enviar"; nos pedidos antigos, o último "validar"); "" se não foi. */
export const enviadoEm = (p: Pedido) => p.historico.filter((e) => e.acao === "enviar" || e.acao === "validar").at(-1)?.em ?? "";

/** Indicadores do topo; `mes` = "AAAA-MM". */
export function resumo(ps: Pedido[], mes: string): { agEnvio: number; enviadosMes: number; lancadosMes: number; cancelados: number } {
  const r = { agEnvio: 0, enviadosMes: 0, lancadosMes: 0, cancelados: 0 };
  for (const p of ps) {
    if (p.situacao === AG_ENVIO) r.agEnvio++;
    else if (p.situacao === CANCELADO) r.cancelados++;
    else if (p.situacao === ENVIADO && enviadoEm(p).startsWith(mes)) r.enviadosMes++;
    if (p.criadoEm.startsWith(mes)) r.lancadosMes++;
  }
  return r;
}

const dataBr = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10).split("-").reverse().join("/") : iso);

/** Planilha (CSV, ; e BOM para o Excel) dos pedidos. */
export function csvPedidos(ps: Pedido[]): string {
  const esc = (v: string) => `"${v.replaceAll('"', '""')}"`;
  const cab = ["Lançado em", "Lançado por", "Descrição", "Número SAP", "Equipamento (tag)", "Equipamento", "Observação",
    "Situação", "E-mail enviado em", "Última etapa", "Última etapa por", "Motivo"];
  const linhas = ps.map((p) => {
    const ult = p.historico.at(-1);
    const ultRecusa = [...p.historico].reverse().find((e) => e.motivo);
    return [dataBr(p.criadoEm), p.criadoPor, p.descricao, p.sap, p.equipamento.tag, p.equipamento.nome, p.observacao,
      p.situacao, dataBr(enviadoEm(p)), ult ? dataBr(ult.em) : "", ult?.por ?? "", ultRecusa?.motivo ?? ""];
  });
  return "﻿" + [cab, ...linhas].map((l) => l.map((v) => esc(celulaSegura(v))).join(";")).join("\r\n");
}
