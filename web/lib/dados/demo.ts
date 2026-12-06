/**
 * Modo demonstração: dados FICTÍCIOS gerados aqui, usados quando o site não tem fonte de dados configurada
 * (ex.: o primeiro deploy na Vercel antes de colocar o token). Nada aqui é dado da empresa.
 */
import { agendaDemo } from "../agendaHh/demo";
import { ARQ as ARQ_AGENDA, hojeIso, itemProgramacao, itemTecnico, PREFIXO_PROGRAMACAO, PREFIXO_TECNICO } from "../agendaHh/regras";
import { ARQ_EMAIL, ASSUNTO_PADRAO, CHAVE_EMAIL } from "../cadastroMaterial/email";
import { AG_ENVIO, ARQ_PEDIDOS, ENVIADO } from "../cadastroMaterial/regras";
import { ARQ_ARMARIOS as ARQ_UBM_ARMARIOS } from "../ubm/regras";
import { cadastrosLedgerDemo } from "../machineLedger/demo";
import { armariosUbmDemo, movimentosUbmDemoPorArquivo, validacoesUbmDemo } from "../ubm/demo";
import { ARQ_VALIDACOES as ARQ_UBM_VALIDACOES } from "../ubm/validacao";
import { chaveMes } from "../wcm/orcamento";
import { hoje, inicioDoMes, somarMeses } from "../wcm/util";
import type { ItemCatalogo, ItemEstoque } from "./materiais";

function gerador(semente: number) {
  let s = semente >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const FAMILIAS: { pdm: string; cat: string; sub: string; um: string; attrs: (r: () => number) => string[]; fabs: string[] }[] = [
  { pdm: "ROLAMENTO", cat: "COMPONENTES", sub: "ROLAMENTOS E MANCAIS", um: "UN", fabs: ["SKF", "FAG", "NSK", "TIMKEN"],
    attrs: (r) => { const d = [15, 20, 25, 30, 35, 40][Math.floor(r() * 6)]; return ["ROLAMENTO RIGIDO ESFERAS", "CARREIRAS: UMA CARREIRA", `DIAMETRO INTERNO: ${d},00 MM`, `DIAMETRO EXTERNO: ${d * 2 + 2},00 MM`, `LARGURA: ${Math.round(d / 2 + 3)},00 MM`, `VEDACAO: ${r() > 0.5 ? "DUPLA" : "SEM VEDACAO"}`]; } },
  { pdm: "CORREIA", cat: "COMPONENTES", sub: "TRANSMISSAO", um: "UN", fabs: ["GATES", "CONTINENTAL", "OPTIBELT"],
    attrs: (r) => [`CORREIA EM V`, `PERFIL: ${["A", "B", "C", "SPZ"][Math.floor(r() * 4)]}`, `COMPRIMENTO: ${800 + Math.floor(r() * 30) * 50} MM`, "MATERIAL: BORRACHA"] },
  { pdm: "CONTATOR", cat: "ELETRICA", sub: "COMANDO E PROTECAO", um: "UN", fabs: ["WEG", "SIEMENS", "SCHNEIDER"],
    attrs: (r) => ["CONTATOR TRIPOLAR", `CORRENTE NOMINAL: ${[9, 12, 18, 25, 32][Math.floor(r() * 5)]} A`, `TENSAO BOBINA: ${r() > 0.5 ? "220" : "24"} V`, "CONTATOS AUXILIARES: 1NA+1NF"] },
  { pdm: "PARAFUSO", cat: "FIXACAO", sub: "PARAFUSOS", um: "PC", fabs: ["CISER", "BELENUS"],
    attrs: (r) => { const m = [5, 6, 8, 10, 12][Math.floor(r() * 5)]; return ["PARAFUSO SEXTAVADO", `ROSCA: M${m}`, `COMPRIMENTO: ${m * 4} MM`, "CLASSE: 8.8", `ACABAMENTO: ${r() > 0.5 ? "ZINCADO" : "GALVANIZADO"}`]; } },
  { pdm: "SENSOR", cat: "MEDICAO E CONTROLE", sub: "SENSORES", um: "UN", fabs: ["SICK", "IFM", "BALLUFF"],
    attrs: (r) => [`SENSOR ${r() > 0.5 ? "INDUTIVO" : "CAPACITIVO"}`, `DISTANCIA SENSORA: ${[2, 4, 8, 15][Math.floor(r() * 4)]} MM`, "SAIDA: PNP NA", "CONEXAO: CONECTOR M12", "TENSAO: 10-30 VCC"] },
  { pdm: "VALVULA", cat: "HIDRAULICA, PNEUMATICA E ACIONAMENTOS", sub: "VALVULAS", um: "UN", fabs: ["FESTO", "SMC", "PARKER"],
    attrs: (r) => ["VALVULA SOLENOIDE", `VIAS: ${r() > 0.5 ? "5/2" : "3/2"}`, `ROSCA: ${["1/8", "1/4", "3/8"][Math.floor(r() * 3)]} BSP`, "TENSAO: 24 VCC"] },
  { pdm: "RETENTOR", cat: "VEDACAO", sub: "RETENTORES", um: "UN", fabs: ["SABO", "VEDABRAS"],
    attrs: (r) => { const d = 20 + Math.floor(r() * 12) * 5; return ["RETENTOR", `DIAMETRO INTERNO: ${d} MM`, `DIAMETRO EXTERNO: ${d + 15} MM`, "MATERIAL: NBR"]; } },
  { pdm: "LUVA", cat: "SEGURANCA PESSOAL E PATRIMONIAL", sub: "EPI", um: "PAR", fabs: ["DANNY", "VOLK"],
    attrs: (r) => ["LUVA DE SEGURANCA", `MATERIAL: ${r() > 0.5 ? "VAQUETA" : "NITRILICA"}`, `TAMANHO: ${["P", "M", "G", "GG"][Math.floor(r() * 4)]}`, "CA: 00000"] },
];
/** Os tipos de equipamento da demonstração (lib/wcm/demo.ts), como apareceriam na APLICAÇÃO do Sysmat. */
const APLICACOES = ["PRENSA HIDRAULICA", "INJETORA", "ESTEIRA DE MONTAGEM", "COMPRESSOR", "CALDEIRA", "MAQUINA DE CORTE",
  "ROBO DE COLA", "FORNO DE VULCANIZACAO", "TORRE DE RESFRIAMENTO", "BOMBA DE RECALQUE"];
const STATUS = ["APROVADO", "APROVADO", "APROVADO", "APROVADO", "BLOQUEADO", "CANCELADO", "DUPLICADO"];

let memo: { estoque: ItemEstoque[]; catalogo: ItemCatalogo[] } | null = null;

export function dadosDemo() {
  if (memo) return memo;
  const r = gerador(26);
  const catalogo: ItemCatalogo[] = [];
  for (let i = 0; i < 2400; i++) {
    const f = FAMILIAS[Math.floor(r() * FAMILIAS.length)];
    const fab = f.fabs[Math.floor(r() * f.fabs.length)];
    const ref = `${f.pdm.slice(0, 2)}-${Math.floor(r() * 9000 + 1000)}`;
    // APLICAÇÃO (como no Sysmat): parte cita o equipamento com o número, parte só o tipo, o resto não diz ("*****")
    const tipo = APLICACOES[Math.floor(r() * APLICACOES.length)], sorte = r();
    const aplicacao = sorte < 0.15 ? `${tipo} ${String(1 + Math.floor(r() * 5)).padStart(2, "0")}` : sorte < 0.3 ? tipo : "*****";
    const attrs = [...f.attrs(r), `APLICACAO: ${aplicacao}`, `FAB: ${fab} - REF: ${ref}`];
    const material = String(900000 + i * 7);
    catalogo.push({
      material, sysmat: String(30000000 + i), substituto: "", ncm: String(84000000 + Math.floor(r() * 99999)),
      um: f.um, categoria: f.cat, subcategoria: f.sub, pdm: f.pdm, descricaoCurta: `${attrs[0].slice(0, 22)} ${ref}`,
      descrCompleta: attrs.join("; ") + ".", fabricanteRef: `${fab} ${ref}`,
      status: i % 9 === 0 ? STATUS[Math.floor(r() * STATUS.length)] : "APROVADO",
    });
  }
  const estoque: ItemEstoque[] = [];
  for (let i = 0; i < 640; i++) {
    const c = catalogo[Math.floor(r() * catalogo.length)];
    if (estoque.some((e) => e.material === c.material)) continue;
    const q = r() < 0.08 ? 0 : Math.floor(r() * 60);
    estoque.push({ material: c.material, descricao: c.descricaoCurta, um: c.um, estoque: q,
      valor: Math.round(q * (5 + r() * 400) * 100) / 100, depositos: (r(), "I26") });
  }
  for (let i = 0; i < 40; i++) {
    estoque.push({ material: String(500000 + i * 13), descricao: `ITEM SEM CADASTRO ${i + 1}`, um: "UN",
      estoque: Math.floor(r() * 10), valor: 0, depositos: "I26" });
  }
  memo = { estoque, catalogo };
  return memo;
}

/**
 * Lista de custo FICTÍCIA (base custo_material) para os materiais fictícios do catálogo: preço médio sorteado; 1 em 12 só
 * com o preço standard e 1 em 15 sem preço nenhum (para a tela mostrar "sem preço").
 */
export function custoDemo(): Record<string, unknown>[] {
  const r = gerador(1126);
  return dadosDemo().catalogo.filter((c) => c.material).map((c, i) => {
    const preco = Math.round((3 + r() * 600) * 100) / 100;
    const so = i % 15 === 7 ? "nada" : i % 12 === 5 ? "standard" : "medio";
    return { Material: c.material, "Descrição": c.descricaoCurta, UM: c.um, "Preço médio": so === "medio" ? String(preco) : "0",
      "Preço standard": so === "nada" ? "0" : String(Math.round(preco * 0.95 * 100) / 100) };
  });
}

// cadastros da demonstração ficam só na memória do servidor
// (em globalThis: as rotas de API e as páginas podem ter cópias separadas deste módulo no mesmo processo)
/** Orçamento fictício: de 3 meses atrás até 2 meses à frente do mês de hoje, valores redondos que variam por mês. */
const VALORES_DEMO = [280000, 300000, 320000, 300000, 300000, 300000]; // deslocamentos -3 a +2
function orcamentoDemo(h: number): Record<string, Record<string, unknown>> {
  const inicio = inicioDoMes(h);
  const out: Record<string, Record<string, unknown>> = {};
  VALORES_DEMO.forEach((valor, i) => { out[`orcamento:${chaveMes(somarMeses(inicio, i - 3))}`] = { valor }; });
  return out;
}

// Cadastro de material: 3 pedidos fictícios (aguardando o almoxarifado, aguardando o PCM e concluído) e as fotos deles,
// todas a mesma imagem PNG fictícia de 1×1 ponto
const PNG_DEMO = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const PASTA_PEDIDOS = "app/documentos/pedidos_material";
const PEDIDOS_DEMO = [
  { id: "demo0pedido0almox", sap: "900007", descricao: "Rolamento rígido de esferas (demonstração)", fotos: ["demo0foto0almox"] },
  { id: "demo0pedido0pcm", sap: "900014", descricao: "Correia em V (demonstração)", fotos: ["demo0foto0pcm", "demo0chegada0pcm"] },
  { id: "demo0pedido0concluido", sap: "900021", descricao: "Retentor de óleo (demonstração)", fotos: ["demo0foto0conc", "demo0chegada0conc"] },
];

/** As fotos dos pedidos da demonstração (caminho → bytes), lidas por lib/cadastroMaterial/dados.ts. */
export function fotosPedidosDemo(): [string, Uint8Array][] {
  const png = Uint8Array.from(Buffer.from(PNG_DEMO, "base64"));
  return PEDIDOS_DEMO.flatMap((p) => p.fotos.map((f) => [`${PASTA_PEDIDOS}/${p.id}/${f}`, png.slice()] as [string, Uint8Array]));
}

function pedidosDemo(): Record<string, Record<string, unknown>> {
  const h = Date.now(), em = (horas: number) => new Date(h - horas * 3_600_000).toISOString();
  const foto = (arquivo: string) => ({ nome: `${arquivo}.png`, tipo: "image/png", tamanho: 70, arquivo });
  const equipamento = { tag: "PRENSA-01", nome: "Prensa hidráulica 1" };
  const base = (i: number) => ({ descricao: PEDIDOS_DEMO[i].descricao, sap: PEDIDOS_DEMO[i].sap, equipamento,
    observacao: "", foto: foto(PEDIDOS_DEMO[i].fotos[0]), fotoChegada: PEDIDOS_DEMO[i].fotos[1] ? foto(PEDIDOS_DEMO[i].fotos[1]) : null });
  const [a, b, c] = PEDIDOS_DEMO;
  return {
    [a.id]: { ...base(0), situacao: AG_ENVIO, criadoPor: "demo", criadoEm: em(2),
      planilha: { um: "UN", quantidade: 4, ponto: 2, retirada: 0, valorUnitario: 85.9, fornecedor: "Fornecedor Fictício Ltda",
        classificacao: "Mecânico", origem: "Nacional", status: "Estratégico", previsao: "S", vidaUtil: "12 meses", participacao: 100 },
      historico: [{ em: em(2), por: "Visitante", acao: "lancar" }] },
    [b.id]: { ...base(1), situacao: AG_ENVIO, criadoPor: "manutentor.ficticio", criadoEm: em(30),
      historico: [{ em: em(30), por: "Manutentor Fictício", acao: "lancar" }] },
    // e-mail enviado há 1 hora: entra nos "E-mails enviados no mês"
    [c.id]: { ...base(2), situacao: ENVIADO, criadoPor: "manutentor.ficticio", criadoEm: em(72),
      historico: [{ em: em(72), por: "Manutentor Fictício", acao: "lancar" }, { em: em(1), por: "PCM Fictício", acao: "enviar" }] },
  };
}

/** Controle de HH: técnicos e programações fictícios em volta de hoje (lib/agendaHh/demo.ts). */
function agendaHhDemo(): Record<string, Record<string, unknown>> {
  const { tecnicos, programacoes } = agendaDemo(hojeIso());
  return Object.fromEntries([
    ...tecnicos.map(({ id, ...t }) => [`${PREFIXO_TECNICO}${id}`, itemTecnico(t)]),
    ...programacoes.map(({ id, ...p }) => [`${PREFIXO_PROGRAMACAO}${id}`, itemProgramacao(p)]),
  ]);
}

const globalDemo = globalThis as unknown as { __cmCadastrosDemo?: Map<string, Record<string, Record<string, unknown>>> };
const cadastrosDemo = (globalDemo.__cmCadastrosDemo ??= new Map<string, Record<string, Record<string, unknown>>>([
  ["cadastro_materiais.json", {}],
  // destinatários fictícios do e-mail do cadastro de material (domínio reservado .invalid)
  [ARQ_EMAIL, { [CHAVE_EMAIL]: { para: ["almoxarifado@exemplo.invalid"], cc: ["pcm@exemplo.invalid"], assunto: ASSUNTO_PADRAO } }],
  ["cadastro_equipamentos.json", { "PRENSA-01": { nome: "Prensa hidráulica 1", criticidade: "Alta", materiais: [] },
    ...cadastrosLedgerDemo(dadosDemo().catalogo, dadosDemo().estoque).vinculos }],
  // Machine Ledger: ledgers fictícios (lib/machineLedger/demo.ts)
  ...cadastrosLedgerDemo(dadosDemo().catalogo, dadosDemo().estoque).cadastros,
  ["metas_wcm.json", orcamentoDemo(hoje())],
  [ARQ_PEDIDOS, pedidosDemo()],
  [ARQ_AGENDA, agendaHhDemo()],
  // UBM: armários e movimentos fictícios (lib/ubm/demo.ts)
  [ARQ_UBM_ARMARIOS, armariosUbmDemo()],
  ...movimentosUbmDemoPorArquivo(),
  [ARQ_UBM_VALIDACOES, validacoesUbmDemo()],
  // uma sugestão de foto de exemplo (o endereço não existe: a tela mostra que não carregou)
  ["sugestoes_fotos.json", { "500000": { sugestoes: [{ url: "https://exemplo.invalid/foto-sugerida.jpg",
    pagina: "https://exemplo.invalid/produto", titulo: "Exemplo de sugestão (demonstração)" }], buscado_em: "2026-01-01T00:00:00+00:00" } }],
  // foto do fabricante de um item: endereço que não existe (a tela cai no ícone)
  ["fotos_referencia.json", { "900000": { url: "https://exemplo.invalid/referencia.jpg", pagina: "https://exemplo.invalid/produto",
    titulo: "Foto de referência (demonstração)", buscado_em: "2026-01-01T00:00:00+00:00" } }],
  // classificação real da planta; a classe sai da descrição (classeTipo): YM11 Emergencial, YM12 Corretiva, YM13/14/17/19
  // Preditiva / inspeção, YM15 Preventiva, YM16 Melhoria, YM18 Lubrificação, YM20 Outros
  ["tipos_ordem.json", { YM11: { descricao: "Corretiva emergencial" }, YM12: { descricao: "Corretiva planejada" },
    YM13: { descricao: "Inspeção técnica" }, YM14: { descricao: "Preditiva" }, YM15: { descricao: "Preventiva técnica" },
    YM16: { descricao: "Melhoria" }, YM17: { descricao: "Calibração" }, YM18: { descricao: "Lubrificação" },
    YM19: { descricao: "Inspeção geral" }, YM20: { descricao: "Ferramentaria" } }],
]));

/** Os nomes dos cadastros da demonstração (para listar os mensais, como a lista de versões da fonte). */
export function nomesJsonDemo(): string[] {
  return [...cadastrosDemo.keys()];
}

export function lerJsonDemo(nome: string) {
  return structuredClone(cadastrosDemo.get(nome) || {});
}

export function gravarJsonDemo(nome: string, itens: Record<string, Record<string, unknown> | null |
  ((atual: Record<string, unknown> | undefined) => Record<string, unknown> | null | undefined)>, usuario: string, mesclar: boolean) {
  const atual = cadastrosDemo.get(nome) || {};
  const agora = new Date().toISOString();
  for (const [k, v] of Object.entries(itens)) {
    let dados: Record<string, unknown> | null | undefined;
    if (typeof v === "function") {
      dados = v(atual[k] ? { ...atual[k] } : undefined);
      if (dados === undefined) continue;
    } else dados = v;
    if (dados && mesclar && typeof v !== "function") {
      const junto = Object.fromEntries(Object.entries({ ...(atual[k] || {}), ...dados })
        .filter(([c, x]) => x !== null && x !== undefined && c !== "atualizado_em" && c !== "atualizado_por"));
      dados = Object.keys(junto).length ? junto : null;
    }
    if (!dados) delete atual[k];
    else atual[k] = { ...dados, atualizado_em: agora, atualizado_por: usuario };
  }
  cadastrosDemo.set(nome, atual);
}
