import { acharColuna, chave, paraNumero, texto } from "../dados/texto";
import { foraDaVisao, paraData, setorDoCentro, type Dia } from "./util";

/**
 * Preparo das bases do SAP — cada export chega como
 * linhas de texto (o parquet do repositório de dados); aqui viram registros tipados, com estas regras:
 * colunas achadas pelo cabeçalho, Fábrica Piloto/Desenho fora, situação da ordem, quebras (Y1→YM11).
 */
export type Crua = Record<string, unknown>;

function colunasDe(linhas: Crua[]): string[] {
  return linhas.length ? Object.keys(linhas[0]) : [];
}

/** Acha cada coluna pelo cabeçalho, sem repetir coluna já usada (como _padronizar). */
function mapear(colunas: string[], mapa: Record<string, string[]>, excluir: Record<string, string> = {}): Record<string, string | null> {
  const usadas = new Set<string>();
  const out: Record<string, string | null> = {};
  for (const [nome, padroes] of Object.entries(mapa)) {
    const col = acharColuna(colunas.filter((c) => !usadas.has(c)), padroes, excluir[nome]);
    if (col) usadas.add(col);
    out[nome] = col;
  }
  return out;
}

const pega = (l: Crua, col: string | null) => (col ? texto(l[col]) : "");
const num0 = (v: unknown) => { const n = paraNumero(v); return Number.isNaN(n) ? 0 : n; };
const espacos = (s: string) => s.split(/\s+/).filter(Boolean).join(" ");
const HORAS_POR: Record<string, number> = { MIN: 1 / 60, H: 1, HR: 1, STD: 1, HRS: 1, D: 8, DIA: 8 };
const fatorHoras = (u: string) => HORAS_POR[u.toUpperCase()] ?? 1 / 60;
const arred = (v: number, casas: number) => { const f = 10 ** casas; return Math.round(v * f) / f; };

// ----------------------------------------------------------------------------
// IW38 — ordens
// ----------------------------------------------------------------------------
const IW38_COLUNAS: Record<string, string[]> = {
  Ordem: ["^ORDEM$"], Tipo: ["TIPO DE ORDEM", "^TIPO ORDEM"], Prioridade: ["^PRIORIDADE$", "PRIORIDADE"],
  Texto: ["TEXTO BREVE", "^DESCRICAO$"], Equipamento: ["^EQUIPAMENTO$"],
  Objeto: ["DENOMINACAO DO OBJETO TECNICO", "DENOMINACAO.*EQUIP", "OBJETO TECNICO"],
  Local: ["DENOMINACAO DO LOC INSTALACAO", "DENOMINACAO.*LOC", "LOCAL DE INSTALACAO"],
  CentroTrabalho: ["CENTRO TRAB", "CENTRO DE TRABALHO"], CentroCusto: ["CENTRO CUSTO", "CENTRO DE CUSTO"],
  Localizacao: ["^LOCALIZACAO$"], Centro: ["^CENTRO$"], Plano: ["^PLANO DE MANUTENCAO$", "^PLANO MANUT", "^PLANO$"],
  StatusSistema: ["STATUS DO SISTEMA", "STATUS SISTEMA"], StatusUsuario: ["STATUS USUARIO"],
  Inicio: ["DATA BASE DO INICIO", "INICIO BASE", "DATA INICIO"], Fim: ["DATA BASE DO FIM", "FIM BASE", "DATA FIM"],
  Entrada: ["DATA DE ENTRADA", "^CRIADO EM$"], CriadoPor: ["CRIADO POR"],
  CustoReal: ["CUSTOS? TOT.*REA", "CUSTO.*REA", "CUSTOS? TOT"], CustoPlanejado: ["CUSTOS? TOT.*PLAN", "CUSTO.*PLAN", "CUSTO.*ESTIM"],
  Conds: ["^CONDS INSTAL", "CONDICAO.*INSTAL"],
  // por último: o padrão solto não pode roubar a coluna de outro campo
  Campo: ["CAMPO DE ORDENACAO", "CAMPO ORDENACAO", "CAMPO.*ORDEN"],
};

export const ENCERRADA_SEM_CONF = "Encerrada sem confirmação";
export const SITUACOES = ["Aberta", "Liberada", ENCERRADA_SEM_CONF, "Concluída", "Cancelada", "Sem status"] as const;
export type Situacao = (typeof SITUACOES)[number];
/**
 * Ordens em aberto (backlog, atraso, dias em aberto). "Encerrada sem confirmação" não entra (decisão do PCM): a ordem foi
 * encerrada no SAP e só falta o apontamento — vai para a lista à parte de cobrança (indicadores.encerradasSemConfirmacao).
 */
export const PENDENTES = new Set<Situacao>(["Aberta", "Liberada"]);
export const NAT_PLANO = "Plano de manutenção", NAT_BACKLOG = "Backlog";
export const STATUS_USUARIO: Record<string, string> = { PLA: "Em planejamento", PRO: "Programado", ELP: "Em planejamento (ELP)", CAN: "Cancelada" };

function situacaoDe(sistema: string, usuario: string): Situacao {
  const sis = new Set(sistema.split(" ").filter(Boolean));
  const usu = new Set(usuario.split(" ").filter(Boolean));
  if (usu.has("CAN") || sis.has("DLFL") || sis.has("MREL") || sis.has("MEEL")) return "Cancelada";
  if (sis.has("CONF") && sis.has("ENTE")) return "Concluída"; // regra do PCM: CONF + ENTE juntos
  if (sis.has("ENCE") || sis.has("ENTE")) return ENCERRADA_SEM_CONF;
  if (sis.has("LIB")) return "Liberada";
  if (sis.has("ABER")) return "Aberta";
  return "Sem status";
}

export interface Ordem {
  ordem: string; tipo: string; prioridade: string; texto: string; equipamento: string; objeto: string; local: string;
  centroTrabalho: string; centroCusto: string; localizacao: string; centro: string; plano: string;
  statusSistema: string; statusUsuario: string; inicio: Dia | null; fim: Dia | null; entrada: Dia | null; criadoPor: string;
  custoReal: number; custoPlanejado: number;
  comPlano: boolean; natureza: string; situacao: Situacao; data: Dia | null; atrasada: boolean;
  diasEmAberto: number | null; duracao: number | null; equipChave: string; setor: string; busca: string;
  /** Campo de ordenação da ordem (IW38), em maiúsculas; "" quando o export não tem a coluna. */
  campo: string;
  /** Conds.instal. da ordem (IW38), a "Situação" dos Indicadores F26; "" quando o export não tem a coluna. */
  conds?: string;
}

/** Atraso e dias em aberto da ordem numa data de referência ("hoje" dos indicadores = data dos dados). */
export function atrasoDaOrdem(o: Pick<Ordem, "situacao" | "inicio" | "fim" | "entrada">, hoje: Dia): Pick<Ordem, "atrasada" | "diasEmAberto"> {
  const pendente = PENDENTES.has(o.situacao);
  const prazo = o.fim ?? o.inicio, ref = o.entrada ?? o.inicio;
  return { atrasada: pendente && prazo != null && prazo < hoje, diasEmAberto: pendente && ref != null ? Math.max(0, hoje - ref) : null };
}

/** As ordens com atraso e dias em aberto recalculados para outra data de referência. */
export function ancorarOrdens(ordens: Ordem[], hoje: Dia): Ordem[] {
  return ordens.map((o) => ({ ...o, ...atrasoDaOrdem(o, hoje) }));
}

/** As notas com os dias desde a nota recalculados para outra data de referência. */
export function ancorarNotas(notas: Nota[], hoje: Dia): Nota[] {
  return notas.map((n) => ({ ...n, dias: n.data != null ? hoje - n.data : null }));
}

export function prepararIw38(cru: Crua[], hoje: Dia, excluir = true): { ordens: Ordem[]; removidas: number } {
  const c = mapear(colunasDe(cru), IW38_COLUNAS, { Plano: "TEXTO|ITEM" });
  const ordens: Ordem[] = [];
  let removidas = 0;
  for (const l of cru) {
    const ordem = pega(l, c.Ordem);
    if (!ordem) continue; // linha sem ordem (fórmula arrastada até o fim da planilha)
    const base = {
      ordem, tipo: pega(l, c.Tipo), prioridade: pega(l, c.Prioridade), texto: pega(l, c.Texto),
      equipamento: pega(l, c.Equipamento), objeto: pega(l, c.Objeto), local: pega(l, c.Local),
      centroTrabalho: pega(l, c.CentroTrabalho), centroCusto: pega(l, c.CentroCusto), localizacao: pega(l, c.Localizacao),
      centro: pega(l, c.Centro), plano: pega(l, c.Plano), statusSistema: espacos(pega(l, c.StatusSistema)),
      statusUsuario: espacos(pega(l, c.StatusUsuario)), criadoPor: pega(l, c.CriadoPor),
    };
    if (excluir && foraDaVisao({ "Centro de trabalho": base.centroTrabalho, "Localização": base.localizacao,
      "Local de instalação": base.local, "Objeto técnico": base.objeto })) { removidas++; continue; }
    const inicio = paraData(pega(l, c.Inicio)), fim = paraData(pega(l, c.Fim)), entrada = paraData(pega(l, c.Entrada));
    const situacao = situacaoDe(base.statusSistema, base.statusUsuario);
    const dur = fim != null && inicio != null ? fim - inicio : null;
    const comPlano = /\d/.test(base.plano);
    ordens.push({
      ...base, inicio, fim, entrada, custoReal: num0(c.CustoReal ? l[c.CustoReal] : ""),
      custoPlanejado: num0(c.CustoPlanejado ? l[c.CustoPlanejado] : ""), comPlano, natureza: comPlano ? NAT_PLANO : NAT_BACKLOG,
      situacao, data: inicio ?? entrada ?? fim, ...atrasoDaOrdem({ situacao, inicio, fim, entrada }, hoje),
      duracao: dur != null && dur >= 0 && dur < 3650 ? dur : null,
      equipChave: base.equipamento || base.objeto, setor: setorDoCentro(base.centroTrabalho),
      campo: pega(l, c.Campo).trim().toUpperCase(), conds: pega(l, c.Conds),
      busca: chave([ordem, base.texto, base.equipamento, base.objeto, base.local, base.plano, base.criadoPor, base.statusUsuario].join(" ")),
    });
  }
  return { ordens, removidas };
}

// ----------------------------------------------------------------------------
// Requisições de compra
// ----------------------------------------------------------------------------
/** Fase no orçamento: aprovada (entra no gasto), pendente (a entrar, aguarda aprovação) ou fora. */
export type FaseReq = "aprovada" | "pendente" | "fora";
export type TipoReq = "material" | "servico";

/** Material ou serviço pelo texto da coluna; vazio ou não reconhecido = null. */
export function tipoDaRequisicao(texto: string): TipoReq | null {
  const k = chave(texto);
  if (!k) return null;
  if (k.includes("SERVI")) return "servico";
  if (k.startsWith("MAT")) return "material";
  return null;
}

/** Fase pelo prefixo do status (o sufixo " (Enviado para RFQ)" não muda a fase). */
export function faseDaRequisicao(status: string): FaseReq {
  const k = chave(status);
  if (k.startsWith("APROVACAO PENDENTE")) return "pendente";
  if (["SOLICITADO", "ACAO DE COMPRADOR", "RECEBIDO", "PARCIALMENTE RECEBIDO"].some((p) => k.startsWith(p))) return "aprovada";
  return "fora";
}

export interface Requisicao {
  requisicao: string; po: string; status: string; aprovador: string; proprietario: string; solicitante: string;
  itens: string; justificativa: string; enviadoEm: Dia | null; ultimoEnvio: Dia | null; total: number;
  pendente: boolean; diasAguardando: number | null; tipo: TipoReq | null; fase: FaseReq;
}

export function prepararRequisicoes(cru: Crua[], hoje: Dia): Requisicao[] {
  const c = mapear(colunasDe(cru), {
    Tipo: ["^MATERIAL OU SERVI", "^SERVI.O.{0,3}MATERIAL", "TIPO DE (ITEM|COMPRA|REQ)", "^TIPO$"],
    Requisicao: ["N(UMERO)? DA REQ", "REQUISI"], PO: ["NUMERO DA PO", "PEDIDO", "\\bPO\\b"], Status: ["^STATUS$", "STATUS"],
    Aprovador: ["APROVADOR ATUAL", "APROVADOR"], Proprietario: ["PROPRIETARIO"],
    Solicitante: ["SOLICITADO POR", "SOLICITANTE", "REQUISITANTE"], Itens: ["^ITENS$", "ITENS", "DESCRICAO"],
    Justificativa: ["JUSTIFICATIVA"], Enviado: ["^ENVIADO EM$", "ENVIADO"], Ultimo: ["ULTIMO ENVIO"],
    Total: ["^TOTAL$", "VALOR TOTAL", "TOTAL"],
  });
  return cru.map((l) => {
    const status = pega(l, c.Status);
    const enviadoEm = paraData(pega(l, c.Enviado)), ultimoEnvio = paraData(pega(l, c.Ultimo));
    const pendente = chave(status).includes("PENDENTE");
    const ref = ultimoEnvio ?? enviadoEm;
    return {
      requisicao: pega(l, c.Requisicao), po: pega(l, c.PO), status, aprovador: pega(l, c.Aprovador),
      proprietario: pega(l, c.Proprietario), solicitante: pega(l, c.Solicitante), itens: pega(l, c.Itens),
      justificativa: pega(l, c.Justificativa), enviadoEm, ultimoEnvio, total: num0(c.Total ? l[c.Total] : ""), pendente,
      diasAguardando: pendente && ref != null ? hoje - ref : null,
      tipo: tipoDaRequisicao(pega(l, c.Tipo)), fase: faseDaRequisicao(status),
    };
  });
}

// ----------------------------------------------------------------------------
// IW38OP — operações (trabalho planejado)
// ----------------------------------------------------------------------------
export interface Operacao {
  ordem: string; operacao: string; tipo: string; centroTrabalho: string; equipamento: string; objeto: string; local: string;
  textoOperacao: string; unidade: string; statusSistema: string; horas: number; pessoas: number;
  inicio: Dia | null; fimReal: Dia | null; concluida: boolean; cancelada: boolean; setor: string;
  /** Campo de ordenação, Localização e Conds.instal. da própria IW38OP (Indicadores F26); "" sem a coluna. */
  campo?: string; localizacao?: string; conds?: string;
}

export function prepararOperacoes(cru: Crua[], excluir = true): Operacao[] {
  const c = mapear(colunasDe(cru), {
    Ordem: ["^ORDEM$"], Operacao: ["^OPERACAO$"], Tipo: ["TIPO DE ORDEM"], CentroTrabalho: ["^CENTRO DE TRABALHO$", "CENTRO TRAB"],
    Equipamento: ["^EQUIPAMENTO$"], Objeto: ["DENOMINACAO DO OBJETO", "OBJETO TECNICO"], Local: ["DENOMINACAO DO LOC"],
    TextoOperacao: ["TXT BREVE OPERACAO", "TEXTO.*OPERACAO"], Trabalho: ["^TRABALHO$"], Unidade: ["UNIDADE DO TRABALHO", "UNID.*TRAB"],
    Pessoas: ["^NUMERO$", "N PESSOAS"], StatusSistema: ["STATUS DO SISTEMA"],
    Inicio: ["1A DATA DE INICIO", "DATA DE INICIO", "ULTIMA DATA INICIO"], FimReal: ["DATA DO FIM REAL"],
    Localizacao: ["^LOCALIZACAO$"], Conds: ["^CONDS INSTAL", "CONDICAO.*INSTAL"],
    Campo: ["CAMPO DE ORDENACAO", "CAMPO ORDENACAO", "CAMPO.*ORDEN"],
  });
  const out: Operacao[] = [];
  for (const l of cru) {
    const ordem = pega(l, c.Ordem);
    if (!ordem) continue;
    const o = {
      ordem, operacao: pega(l, c.Operacao), tipo: pega(l, c.Tipo), centroTrabalho: pega(l, c.CentroTrabalho),
      equipamento: pega(l, c.Equipamento), objeto: pega(l, c.Objeto), local: pega(l, c.Local),
      textoOperacao: pega(l, c.TextoOperacao), unidade: pega(l, c.Unidade), statusSistema: pega(l, c.StatusSistema),
      campo: pega(l, c.Campo).trim().toUpperCase(), localizacao: pega(l, c.Localizacao), conds: pega(l, c.Conds),
    };
    if (excluir && foraDaVisao({ "Centro de trabalho": o.centroTrabalho, "Local de instalação": o.local, "Objeto técnico": o.objeto })) continue;
    const toks = new Set(o.statusSistema.split(/\s+/).filter(Boolean));
    const p = paraNumero(c.Pessoas ? l[c.Pessoas] : "");
    out.push({
      ...o, horas: arred(num0(c.Trabalho ? l[c.Trabalho] : "") * fatorHoras(o.unidade), 2),
      pessoas: Number.isNaN(p) ? 0 : Math.trunc(p), inicio: paraData(pega(l, c.Inicio)), fimReal: paraData(pega(l, c.FimReal)),
      concluida: toks.has("CONF") || toks.has("ENTE") || toks.has("ENCE"),
      cancelada: toks.has("DLFL") || toks.has("MREL") || toks.has("MEEL"), setor: setorDoCentro(o.centroTrabalho),
    });
  }
  return out;
}

// ----------------------------------------------------------------------------
// IW28 — notas
// ----------------------------------------------------------------------------
export interface Nota {
  nota: string; ordem: string; tipoNota: string; descricao: string; equipamento: string; objeto: string; local: string;
  centroTrabalho: string; localizacao: string; notificador: string; criadoPor: string; codigoAbc: string; plano: string;
  inicioAvaria: Dia | null; fimAvaria: Dia | null; dataNota: Dia | null; comParada: boolean; horasParado: number;
  comOrdem: boolean; data: Dia | null; dias: number | null; equipChave: string; setor: string;
  tipoOrdem: string; quebra: boolean;
  /** Campo de ordenação da própria nota (IW28), a TAG dos Indicadores F26; "" sem a coluna. */
  campo?: string;
}

export function prepararNotas(cru: Crua[], hoje: Dia, excluir = true): Nota[] {
  const c = mapear(colunasDe(cru), {
    Nota: ["^NOTA$"], Ordem: ["^ORDEM$"], TipoNota: ["TIPO DE NOTA"], Descricao: ["^DESCRICAO$", "TEXTO BREVE", "DESCRICAO"],
    Equipamento: ["^EQUIPAMENTO$"], Objeto: ["DENOMINACAO DO OBJETO", "OBJETO TECNICO"], Local: ["DENOMINACAO DO LOC"],
    CentroTrabalho: ["CENTRO TRAB RESPONS", "^CENTRO DE TRABALHO$"], Localizacao: ["^LOCALIZACAO$"], Notificador: ["NOTIFICADOR"],
    Parada: ["^PARADA$"], DuracaoParada: ["DURACAO DA PARADA"],
    InicioAvaria: ["^INICIO (DA )?AVARIA$", "^(DATA )?INICIO (DA )?AVARIA"], FimAvaria: ["^FIM (DA )?AVARIA$", "^(DATA )?FIM (DA )?AVARIA"],
    DataNota: ["DATA DA NOTA"], CriadoPor: ["CRIADO POR"], Abc: ["CODIGO ABC", "^ABC$"], Plano: ["PLANO DE MANUTENCAO"],
    Campo: ["CAMPO DE ORDENACAO", "CAMPO ORDENACAO", "CAMPO.*ORDEN"],
  });
  const out: Nota[] = [];
  for (const l of cru) {
    const nota = pega(l, c.Nota);
    if (!nota) continue;
    const n = {
      nota, ordem: pega(l, c.Ordem), tipoNota: pega(l, c.TipoNota), descricao: pega(l, c.Descricao), equipamento: pega(l, c.Equipamento),
      objeto: pega(l, c.Objeto), local: pega(l, c.Local), centroTrabalho: pega(l, c.CentroTrabalho), localizacao: pega(l, c.Localizacao),
      notificador: pega(l, c.Notificador), criadoPor: pega(l, c.CriadoPor), codigoAbc: pega(l, c.Abc), plano: pega(l, c.Plano),
      campo: pega(l, c.Campo).trim().toUpperCase(),
    };
    if (excluir && foraDaVisao({ "Centro de trabalho": n.centroTrabalho, "Localização": n.localizacao,
      "Local de instalação": n.local, "Objeto técnico": n.objeto })) continue;
    const dataNota = paraData(pega(l, c.DataNota)), inicioAvaria = paraData(pega(l, c.InicioAvaria));
    const data = dataNota ?? inicioAvaria;
    out.push({
      ...n, inicioAvaria, fimAvaria: paraData(pega(l, c.FimAvaria)), dataNota,
      comParada: ["X", "SIM", "S", "1"].includes(pega(l, c.Parada).toUpperCase()), horasParado: num0(c.DuracaoParada ? l[c.DuracaoParada] : ""),
      comOrdem: n.ordem !== "", data, dias: data != null ? hoje - data : null, equipChave: n.equipamento || n.objeto,
      setor: setorDoCentro(n.centroTrabalho), tipoOrdem: "", quebra: false,
    });
  }
  return out;
}

export const TIPO_NOTA_QUEBRA = "Y1", TIPO_ORDEM_QUEBRA = "YM11";

/**
 * Regra de quebra em vigor: "y1" = nota Y1 da IW28 convertida em ordem YM11 (regra da planta); "ym11" = toda ordem YM11
 * (IW38, IW38OP, IW47) — vale quando a IW28 carregada não traz nenhuma nota Y1 (export sem esse tipo de nota).
 */
export type RegraQuebra = "y1" | "ym11";
export const TEXTO_REGRA_QUEBRA: Record<RegraQuebra, string> = {
  y1: "Quebras pelas notas Y1 (IW28) convertidas em ordem YM11",
  ym11: "Quebras pelas ordens YM11 (a IW28 não traz notas Y1)",
};

/**
 * Mínimo de notas Y1 na IW28 para valer a regra "y1": uma ou outra Y1 avulsa (ou uma IW28 parcial) não derruba o
 * histórico inteiro de quebras; abaixo disso as quebras vêm das ordens YM11.
 */
export const MIN_NOTAS_Y1 = 20;

export function regraQuebra(notas: Pick<Nota, "tipoNota">[] | null | undefined): RegraQuebra {
  let y1 = 0;
  for (const n of notas ?? []) if (n.tipoNota.trim().toUpperCase() === TIPO_NOTA_QUEBRA && ++y1 >= MIN_NOTAS_Y1) return "y1";
  return "ym11";
}

/**
 * Marca as notas de quebra. Regra "y1" (padrão da planta): nota Y1 convertida em ordem YM11 — o tipo da ordem vem das
 * bases (IW38, IW38OP, IW47); ordem da Y1 que não está em nenhuma delas conta como quebra; com outro tipo, não.
 * Regra "ym11" (IW28 sem nenhuma Y1): a nota cuja ordem é YM11 é a quebra (as ordens YM11 sem nota entram por
 * quebrasDasOrdens).
 */
export function marcarQuebras(notas: Nota[], tipos: Map<string, string>, regra: RegraQuebra = regraQuebra(notas)): Nota[] {
  return notas.map((n) => {
    const tipoOrdem = (tipos.get(n.ordem) ?? "").trim().toUpperCase();
    const y1 = n.tipoNota.trim().toUpperCase() === TIPO_NOTA_QUEBRA;
    const quebra = regra === "y1" ? y1 && n.ordem !== "" && (tipoOrdem === "" || tipoOrdem === TIPO_ORDEM_QUEBRA)
      : n.ordem !== "" && tipoOrdem === TIPO_ORDEM_QUEBRA;
    return { ...n, tipoOrdem, quebra };
  });
}

/**
 * Regra "ym11": cada ordem YM11 sem nota na IW28 vira um registro de quebra no formato de nota (nota vazia), para os
 * mesmos cálculos (MTBF, MTTR, reincidência…). Fontes em ordem: IW38, IW38OP, IW47 (a primeira que traz a ordem dá
 * equipamento e texto). Data = data-base de início (ou entrada/fim); sem ela, a primeira confirmação na IW47.
 * Canceladas ficam fora. `abc` = código ABC por equipamento (IH08, ou das notas).
 */
export function quebrasDasOrdens(ordens: Ordem[], oper: Operacao[], conf: Confirmacao[], notas: Nota[] | null,
  abc: Map<string, string>, hoje: Dia): Nota[] {
  const comNota = new Set((notas ?? []).filter((n) => n.ordem).map((n) => n.ordem));
  const primeiraConf = new Map<string, Dia>();
  for (const c of conf) if (c.data != null && c.data < (primeiraConf.get(c.ordem) ?? Infinity)) primeiraConf.set(c.ordem, c.data);
  const vistas = new Set<string>();
  const out: Nota[] = [];
  const ym11 = (t: string) => t.trim().toUpperCase() === TIPO_ORDEM_QUEBRA;
  const add = (x: { ordem: string; descricao: string; equipamento: string; objeto: string; local: string; centroTrabalho: string;
    localizacao: string; criadoPor: string; plano: string; data: Dia | null }) => {
    vistas.add(x.ordem);
    if (comNota.has(x.ordem)) return;
    const data = x.data ?? primeiraConf.get(x.ordem) ?? null;
    out.push({
      nota: "", tipoNota: "", notificador: "", codigoAbc: abc.get(x.equipamento) ?? "", inicioAvaria: null, fimAvaria: null, dataNota: null,
      comParada: false, horasParado: 0, comOrdem: true, ...x, data, dias: data != null ? hoje - data : null,
      equipChave: x.equipamento || x.objeto, setor: setorDoCentro(x.centroTrabalho), tipoOrdem: TIPO_ORDEM_QUEBRA, quebra: true,
    });
  };
  for (const o of ordens) {
    if (vistas.has(o.ordem) || !ym11(o.tipo)) continue;
    if (o.situacao === "Cancelada") { vistas.add(o.ordem); continue; }
    add({ ordem: o.ordem, descricao: o.texto, equipamento: o.equipamento, objeto: o.objeto, local: o.local, centroTrabalho: o.centroTrabalho,
      localizacao: o.localizacao, criadoPor: o.criadoPor, plano: o.plano, data: o.data });
  }
  // IW38OP: uma linha por operação — a ordem conta se tem alguma operação não cancelada; data = menor início
  const porOrdem = new Map<string, { x: Operacao; viva: boolean; inicio: Dia | null }>();
  for (const x of oper) {
    if (vistas.has(x.ordem) || !ym11(x.tipo)) continue;
    const g = porOrdem.get(x.ordem) ?? porOrdem.set(x.ordem, { x, viva: false, inicio: null }).get(x.ordem)!;
    g.viva ||= !x.cancelada;
    if (x.inicio != null && (g.inicio == null || x.inicio < g.inicio)) g.inicio = x.inicio;
  }
  for (const [ordem, { x, viva, inicio }] of porOrdem) {
    if (!viva) { vistas.add(ordem); continue; }
    add({ ordem, descricao: x.textoOperacao, equipamento: x.equipamento, objeto: x.objeto, local: x.local,
      centroTrabalho: x.centroTrabalho, localizacao: "", criadoPor: "", plano: "", data: inicio });
  }
  for (const c of conf) {
    if (vistas.has(c.ordem) || !ym11(c.tipo)) continue;
    add({ ordem: c.ordem, descricao: c.texto, equipamento: c.equipamento, objeto: "", local: "", centroTrabalho: c.centroTrabalho,
      localizacao: "", criadoPor: "", plano: "", data: null });
  }
  return out;
}

/** Ordem → tipo (YM11, YM13…) juntando IW38, IW38OP e IW47 — vale a primeira que aparece, nessa ordem. */
export function tiposPorOrdem(...fontes: { ordem: string; tipo: string }[][]): Map<string, string> {
  const m = new Map<string, string>();
  for (const f of fontes)
    for (const x of f) {
      const t = x.tipo.trim();
      if (t && !m.has(x.ordem)) m.set(x.ordem, t.toUpperCase());
    }
  return m;
}

// ----------------------------------------------------------------------------
// IH08 — equipamentos
// ----------------------------------------------------------------------------

export interface Equipamento {
  equipamento: string; denominacao: string; localizacao: string; codigoAbc: string; local: string; desativado: boolean;
  /** dados do IH08 completo (vazios num export antigo, que não traz essas colunas) */
  campo: string; centroCusto: string; centroTrabalho: string; statusSistema: string; statusUsuario: string; inventario: string;
  superior: string;
  /** Valor de aquisição do IH08 (0 sem a coluna ou vazio; quase sempre 0 no SAP) */
  valorAquisicao?: number;
  /** "IW28" quando o IH08 não traz o código ABC e ele veio da nota mais recente do equipamento (cruzamento.completarAbc) */
  origemAbc?: "IW28";
  /**
   * fora de uso: status do sistema INAT (inativo) ou MREL (marcado para eliminação), ou posição vazia (denominação
   * "VAGO") — sai do inventário de ativos
   */
  inativo: boolean;
}

/** Status do sistema do IH08 que tiram o equipamento de uso: INAT (inativo) e MREL (marcado para eliminação). */
export const STATUS_INATIVO = ["INAT", "MREL"];

export function prepararEquipamentos(cru: Crua[], excluir = true): Equipamento[] {
  const c = mapear(colunasDe(cru), {
    Equipamento: ["^EQUIPAMENTO$"], Denominacao: ["DENOMINACAO DO OBJETO TECNICO", "^DENOMINACAO$", "DENOMINACAO"],
    Localizacao: ["^LOCALIZACAO$"], Abc: ["CODIGO ABC", "^ABC$"], Local: ["^LOCAL DE INSTALACAO$", "LOC INSTAL"],
    Campo: ["CAMPO DE ORDENACAO", "CAMPO ORDENACAO"], CentroCusto: ["^CENTRO CUSTO$", "CENTRO DE CUSTO"],
    CentroTrabalho: ["CENTRO TRAB", "CENTRO DE TRABALHO"], StatusSistema: ["STATUS DO SISTEMA", "STATUS SISTEMA"],
    StatusUsuario: ["STATUS USUARIO"], Inventario: ["INVENTARIO"], Superior: ["EQUIPAMENTO SUPERIOR"],
    ValorAquisicao: ["VALOR DE AQUISICAO", "VALOR AQUISICAO"],
  }, { Denominacao: "LOC INSTAL", Local: "DENOMINACAO" });
  const vistos = new Set<string>();
  const out: Equipamento[] = [];
  for (const l of cru) {
    const equipamento = pega(l, c.Equipamento);
    if (!equipamento || vistos.has(equipamento)) continue;
    vistos.add(equipamento);
    const e = { equipamento, denominacao: pega(l, c.Denominacao), localizacao: pega(l, c.Localizacao),
      codigoAbc: pega(l, c.Abc).toUpperCase().trim(), local: pega(l, c.Local) };
    if (excluir && foraDaVisao({ "Localização": e.localizacao, "Local de instalação": e.local, "Denominação": e.denominacao })) continue;
    const statusSistema = pega(l, c.StatusSistema).toUpperCase().trim();
    const inativo = statusSistema.split(/\s+/).some((s) => STATUS_INATIVO.includes(s)) || /^VAGO\b/.test(chave(e.denominacao));
    out.push({ ...e, desativado: inativo || /DESATIV|INATIV|NAO ESTA NA FABRICA|SUCATA|BAIXAD/.test(chave(e.denominacao)),
      campo: pega(l, c.Campo), centroCusto: pega(l, c.CentroCusto), centroTrabalho: pega(l, c.CentroTrabalho), statusSistema,
      statusUsuario: pega(l, c.StatusUsuario).toUpperCase().trim(), inventario: pega(l, c.Inventario), superior: pega(l, c.Superior),
      valorAquisicao: c.ValorAquisicao ? num0(l[c.ValorAquisicao]) : 0, inativo });
  }
  return out;
}

// ----------------------------------------------------------------------------
// IW47 — confirmações (horas apontadas)
// ----------------------------------------------------------------------------
export interface Confirmacao {
  np: string; nome: string; ordem: string; operacao: string; statusSistema: string; unidade: string; centroTrabalho: string;
  atividade: string; tipo: string; equipamento: string; texto: string; causaDesvio: string; horas: number; data: Dia | null; setor: string;
}

export function prepararConfirmacoes(cru: Crua[], excluir = true): Confirmacao[] {
  const c = mapear(colunasDe(cru), {
    NP: ["^N PESSOAL$", "NUMERO PESSOAL"], Nome: ["NOME DO EMPREGADO", "^NOME$"], Ordem: ["^ORDEM$"], Operacao: ["^OPERACAO$"],
    StatusSistema: ["STATUS DO SISTEMA"], Trabalho: ["^TRABALHO REAL$"], Unidade: ["UNID TRABALHO REAL", "UNID.*TRAB"],
    CentroTrabalho: ["CENTRO TRAB REAL", "^CENTRO DE TRABALHO$", "CENTRO TRAB"], Atividade: ["TP ATIVIDADE REAL", "TIPO ATIVID.*REAL"],
    AtividadePlanejada: ["TIPO ATIVID.*PLAN"], Data: ["DATA LANCAMENTO", "DATA DO FIM REAL", "CRIADO EM"],
    Tipo: ["^TIPO ORDEM$", "^TIPO DE ORDEM$"], Equipamento: ["^EQUIPAMENTO$"], Texto: ["TEXTO DE CONFIRMACAO"], Causa: ["CAUSA DO DESVIO"],
  });
  const out: Confirmacao[] = [];
  for (const l of cru) {
    const ordem = pega(l, c.Ordem), np = pega(l, c.NP);
    if (!ordem || !np) continue;
    const centroTrabalho = pega(l, c.CentroTrabalho);
    if (excluir && foraDaVisao({ "Centro de trabalho": centroTrabalho })) continue;
    const unidade = pega(l, c.Unidade);
    const atividade = pega(l, c.Atividade);
    out.push({
      np, nome: pega(l, c.Nome), ordem, operacao: pega(l, c.Operacao), statusSistema: pega(l, c.StatusSistema), unidade, centroTrabalho,
      atividade: atividade || pega(l, c.AtividadePlanejada), tipo: pega(l, c.Tipo), equipamento: pega(l, c.Equipamento),
      texto: pega(l, c.Texto), causaDesvio: pega(l, c.Causa),
      // estornos vêm com trabalho negativo e anulam o apontamento original: a soma fica certa
      horas: arred(num0(c.Trabalho ? l[c.Trabalho] : "") * fatorHoras(unidade), 3), data: paraData(pega(l, c.Data)),
      setor: setorDoCentro(centroTrabalho),
    });
  }
  return out;
}

// ----------------------------------------------------------------------------
// Gestão de HH — a equipe
// ----------------------------------------------------------------------------
export interface Pessoa {
  np: string; nome: string; cargo: string; centroTrabalho: string; area: string; turma: string; supervisor: string;
  especialidade: string; setor: string;
}

const ESPECIALIDADES: [RegExp, string][] = [
  [/MATRIZ/, "Matrizaria"], [/^GPM$|PLANEJ|PROGRAMAD/, "Planejamento (GPM)"], [/ELETROMEC/, "Eletromecânica"],
  [/ELETRIC|ELETRON/, "Elétrica"], [/MECANIC/, "Mecânica"], [/LUBRIF/, "Lubrificação"], [/INSTRUM|AUTOMA/, "Instrumentação"],
  [/SOLDA|CALDEIR/, "Caldeiraria"], [/ANALISTA|ASSIST|SUPERV|COORD|ENGENH|SPV|ANL|AST/, "Apoio / gestão"],
];
export const especialidade = (cargo: string) => ESPECIALIDADES.find(([rx]) => rx.test(chave(cargo)))?.[1] ?? "Outros";

export function prepararEquipe(cru: Crua[], excluir = true): Pessoa[] {
  const c = mapear(colunasDe(cru), {
    NP: ["^N PESSOAL$", "NUMERO PESSOAL", "MATRICULA"], Nome: ["^NOME$", "^NOME"], Cargo: ["^CARGO$", "^FUNCAO$"],
    CentroTrabalho: ["^CENTRO TRABALHO$", "CENTRO TRAB"], Area: ["^AREA$"], Turma: ["^TURMA$", "^TURNO$"], Supervisor: ["SUPERVISOR"],
  });
  const porNp = new Map<string, Pessoa>();
  const semErro = (s: string) => (s.startsWith("#") ? "" : s);
  for (const l of cru) {
    const np = pega(l, c.NP), nome = pega(l, c.Nome), centroTrabalho = pega(l, c.CentroTrabalho);
    if (excluir && foraDaVisao({ "Centro de trabalho": centroTrabalho })) continue;
    if (!/^\d{3,}$/.test(np) || !nome || nome.toUpperCase().startsWith("#")) continue;
    const cargo = semErro(pega(l, c.Cargo));
    porNp.delete(np); // fica a última linha de cada pessoa
    porNp.set(np, { np, nome, cargo, centroTrabalho, area: semErro(pega(l, c.Area)), turma: semErro(pega(l, c.Turma)),
      supervisor: semErro(pega(l, c.Supervisor)), especialidade: especialidade(cargo), setor: setorDoCentro(centroTrabalho) });
  }
  return [...porNp.values()];
}
