import "server-only";

import { createHash } from "node:crypto";

import { registrar } from "../auditoria";
import { podeEditar, podeVer, soEstoque, type Usuario } from "../auth/acesso";
import { estoque } from "../dados/bases";
import { gravarCadastroLote, lerCadastro } from "../dados/cadastros";
import { precosOuNada } from "../dados/custo";
import { precoDe } from "../dados/custoMaterial";
import { fonte, FonteErro } from "../dados/fonte";
import { lerArmarios } from "../ubm/dados";
import { bases, type Bases } from "../wcm/dados";
import { quebras as quebrasDoSite, type Dados } from "../wcm/indicadores";
import { fabricaDemo, pecasDemo } from "./demo";
import { validarGeoRef } from "./geo";
import {
  aplicarSalvos, CHAVE_GEO, geoRefFinal, itensParaGravar, montarLayout, predioDaArea, prediosFinais, PREFIXO_GALPAO, PREFIXO_GEO, PREFIXO_GRUPO, salvosDasIlhas, SEM_PREDIO,
} from "./layout";
import {
  type Agregado, type BasePecas, buscarAtivos, detalhar, indexar, resumir, rodapeDaArea, type DetalheArea, type EntradaPlanta, type QuebraPlanta, type ResumoPlanta,
  type Rodape,
} from "./regras";

/**
 * Servidor da Planta 3D: monta a entrada das regras (lib/planta3d/regras.ts) a partir das bases do SAP já preparadas
 * (`bases()`, com cache) — ordens IW38, notas IW28, operações IW38OP, equipamentos IH08 e as quebras pela regra do site
 * (`quebras` de lib/wcm/indicadores.ts: notas de quebra + ordens YM11 sem nota, um evento por equipamento e dia). Na
 * demonstração, a fábrica fictícia de ./demo.ts. O cliente recebe só o resumo por área; o detalhe vai pela rota /api/planta_3d.
 */

interface Montada { entrada: EntradaPlanta; ix: ReturnType<typeof indexar>; atualizado: string | null }

/**
 * Versão das bases que a planta usa: as listas já preparadas (IW38, IW28, IW38OP, IH08 e as quebras YM11), o "hoje", a regra de
 * quebra e se é a demonstração. Comparadas pela identidade: o cache de `bases()` devolve as MESMAS listas enquanto nenhum export
 * muda (o cadastro da equipe, que a planta não usa, troca o objeto de fora mas não estas listas — não reindexa à toa).
 */
function versaoDasBases(b: Bases): unknown[] {
  return [b.ordens.dados, b.notas.dados, b.operacoes.dados, b.equipamentos.dados, b.confirmacoes.dados, b.quebrasOrdem, b.hoje, b.regraQuebra, !fonte()];
}
const mesma = (a: unknown[], c: unknown[]) => a.length === c.length && a.every((x, i) => Object.is(x, c[i]));
let memo: { versao: unknown[]; valor: Montada } | null = null;

/** Quantos resumos (período × valores × layout) ficam guardados por versão das bases. */
const MAX_RESUMOS = 16;
const resumos = new WeakMap<Montada, Map<string, Awaited<ReturnType<typeof calcularResumo>>>>();
/** Versão do layout gravado (planta_3d.json): o resumo muda quando o editor grava. */
export function versaoLayout(salvos: Record<string, unknown> | null): string {
  if (!salvos || !Object.keys(salvos).length) return "-";
  return createHash("sha1").update(JSON.stringify(salvos)).digest("base64url").slice(0, 16);
}

/** A data da base mais recente (ordens, notas, equipamentos): o selo "Dados de dd/mm hh:mm". */
function maisRecente(b: Bases): string | null {
  const xs = [b.ordens.atualizado, b.notas.atualizado, b.equipamentos.atualizado, b.operacoes.atualizado].filter((x): x is string => !!x)
    .filter((x) => !Number.isNaN(new Date(x).getTime()));
  return xs.length ? xs.sort((a, c) => new Date(c).getTime() - new Date(a).getTime())[0] : null;
}

export async function montada(): Promise<Montada> {
  const b = await bases();
  const versao = versaoDasBases(b);
  if (memo && mesma(memo.versao, versao)) return memo.valor;
  const conf = b.confirmacoes.dados ?? null;
  // as quebras pela regra do site (só os campos que `quebras` usa)
  const d = { notas: b.notas.dados, quebrasOrdem: b.quebrasOrdem, regraQuebra: b.regraQuebra, oper: b.operacoes.dados, conf, confTodos: conf,
    cadEq: {} } as unknown as Dados;
  const qs: QuebraPlanta[] = quebrasDoSite(d).map((q) => ({ equipChave: q.equipChave, data: q.data, horasReparo: q.horasReparo, local: q.local,
    localizacao: q.localizacao, ordem: q.ordem, nota: q.nota, descricao: q.descricao, objeto: q.objeto }));
  let entrada: EntradaPlanta = { ordens: b.ordens.dados ?? [], notas: b.notas.dados ?? [], operacoes: b.operacoes.dados ?? [],
    equipamentos: b.equipamentos.dados ?? [], quebras: qs, hoje: b.hoje };
  if (!fonte()) entrada = fabricaDemo(entrada);
  const valor = { entrada, ix: indexar(entrada), atualizado: maisRecente(b) };
  memo = { versao, valor };
  return valor;
}

/**
 * Resumo da planta com o layout: prédios finais (configuração + planta_3d.json), cada área no seu prédio (palavra-chave
 * ou Localização; senão "Sem prédio definido"), totais por prédio e as ilhas (grade, com as gravadas por cima).
 */
export async function resumo(dias: number, verValores: boolean, salvos: Record<string, unknown> | null) {
  const m = await montada();
  // cache por (versão das bases, período, valores, versão do planta_3d.json): trocar de página/período já visto não recalcula
  const chave = `${dias}|${verValores ? 1 : 0}|${versaoLayout(salvos)}`;
  const porVersao = resumos.get(m) ?? resumos.set(m, new Map()).get(m)!;
  const pronto = porVersao.get(chave);
  if (pronto) return pronto;
  const r = calcularResumo(m, dias, verValores, salvos);
  if (porVersao.size >= MAX_RESUMOS) porVersao.delete(porVersao.keys().next().value!);
  porVersao.set(chave, r);
  return r;
}

function calcularResumo(m: Montada, dias: number, verValores: boolean, salvos: Record<string, unknown> | null) {
  const predios = prediosFinais(salvos);
  const r: ResumoPlanta = resumir(m.entrada, dias, verValores, m.ix, (area, galpao) => predioDaArea(area, galpao, predios) ?? SEM_PREDIO, SEM_PREDIO);
  const l = aplicarSalvos(montarLayout(r.areas, predios), salvosDasIlhas(salvos));
  return { ...r, predios: l.predios, ilhas: l.ilhas, geo: geoRefFinal(salvos), atualizado: m.atualizado };
}

/**
 * Peças da área: materiais vinculados aos equipamentos (cadastro_equipamentos.json, `materiais`, pela Gestão de MRO),
 * saldo do almoxarifado (MB52, depósito I26), armários UBM ativos que têm o material no kit e preço médio (só com valores).
 * Na demonstração, vínculos fictícios (dois materiais do estoque fictício por equipamento). Falha numa base = sem ela.
 */
async function basePecas(verValores: boolean, m: Montada): Promise<BasePecas> {
  const [cadEq, est, armarios, precos] = await Promise.all([
    lerCadastro("cadastro_equipamentos.json").catch(() => ({} as Record<string, Record<string, unknown>>)),
    estoque().catch(() => null), lerArmarios().catch(() => []), verValores ? precosOuNada() : Promise.resolve(null)]);
  const saldo = est?.dados ? new Map(est.dados.map((x) => [x.material, { descricao: x.descricao, um: x.um, estoque: x.estoque }])) : null;
  const doCadastro = (cod: string): string[] => {
    const v = cadEq[cod];
    return v && Array.isArray(v.materiais) ? [...new Set(v.materiais.map(String))] : [];
  };
  let vinculos = doCadastro;
  if (!fonte()) {
    const kit = armarios.flatMap((a) => a.itens.map((i) => i.codigo));
    const demo = pecasDemo(m.entrada.equipamentos.filter((x) => !x.superior).map((x) => x.equipamento),
      [...new Set([...kit, ...(est?.dados ?? []).slice(0, 40).map((x) => x.material)])]);
    vinculos = (cod) => [...new Set([...doCadastro(cod), ...(demo.get(cod) ?? [])])];
  }
  const noKit = new Map<string, string[]>();
  for (const a of armarios) if (a.ativo) for (const i of a.itens) (noKit.get(i.codigo) ?? noKit.set(i.codigo, []).get(i.codigo)!).push(a.nome || a.id);
  return { vinculos, saldo, armarios: noKit, preco: precos ? (cod) => precoDe(precos, cod) : null };
}

/** Detalhe de uma área, ou de um grupo inteiro ("@OUTROS": as áreas juntas do ponto "Outros"). */
export async function detalhe(area: string, dias: number, verValores: boolean): Promise<(DetalheArea & { rodape: Rodape }) | null> {
  const m = await montada();
  let alvo: string | Agregado = area;
  if (area.startsWith(PREFIXO_GRUPO)) {
    const predios = prediosFinais(await lerSalvos());
    const chave = area.slice(PREFIXO_GRUPO.length).toUpperCase();
    const p = predios.find((x) => x.galpao === chave);
    if (!p) return null;
    const areas = [...m.ix.galpaoDaArea].filter(([nome, g]) => predioDaArea(nome, g, predios) === chave).map(([nome]) => nome);
    alvo = { nome: p.nome, areas };
  }
  const d = detalhar(m.entrada, alvo, dias, verValores, m.ix);
  if (!d) return null;
  return { ...d, rodape: rodapeDaArea(m.entrada, alvo, dias, await basePecas(verValores, m), m.ix) };
}

export async function buscar(termo: string) {
  const m = await montada();
  return buscarAtivos(m.ix, termo);
}

// ----------------------------------------------------------------------------
// Edição das posições (planta_3d.json no repositório de dados)
// ----------------------------------------------------------------------------
/** Cadastro das posições: chave = nome da área (ilha) ou `galpao:<LOCALIZAÇÃO>` (prédio). */
export const ARQ = "planta_3d.json";
type Quem = Usuario & { nome?: string; demo?: boolean };

/** Edita a planta: vê a aba, perfil de edição, fora de Terceiro/Manutentor e fora da demonstração. */
export const podeEditarPlanta = (u: Quem | null) => !!u && podeVer(u, "planta_3d") && podeEditar(u) && !soEstoque(u) && !u.demo;

export async function lerSalvos(): Promise<Record<string, unknown>> {
  return (await lerCadastro(ARQ).catch(() => null)) ?? {};
}

function exigirEdicao(u: Quem) {
  if (!podeEditarPlanta(u)) throw new FonteErro(u.demo ? "Na demonstração a planta não é gravada." : "Só editores (fora de Terceiro e Manutentor) alteram a planta.");
}

/**
 * Grava o layout inteiro que veio do editor (o que não veio sai do cadastro). Validado aqui, no servidor. `geo` (opcional) é o
 * alinhamento ao satélite (chave `geo:ref`); sem ele, o alinhamento gravado fica como está.
 */
export async function salvarLayout(u: Quem, ilhas: unknown, predios: unknown, geo?: unknown): Promise<{ ilhas: number; predios: number }> {
  exigirEdicao(u);
  const r = itensParaGravar(ilhas, predios);
  if (!r.itens) throw new FonteErro(r.erro);
  const g = geo === undefined || geo === null ? null : validarGeoRef(geo);
  if (geo != null && !g) throw new FonteErro("Alinhamento ao satélite inválido (origem até 400 m do centro, escala de 0,5 a 2, rotação até 180°).");
  const atual = await lerCadastro(ARQ, { fresco: true }).catch(() => ({} as Record<string, unknown>));
  const lote: Record<string, Record<string, unknown> | null> = { ...r.itens, ...(g ? { [CHAVE_GEO]: { ...g } } : {}) };
  // a georreferência só muda quando vem no envio (nunca é apagada por um "Salvar" sem ela)
  for (const k of Object.keys(atual)) if (!(k in lote) && !k.startsWith(PREFIXO_GEO)) lote[k] = null;
  await gravarCadastroLote(ARQ, lote, u.nome || u.login);
  const n = { ilhas: (ilhas as unknown[]).length, predios: (predios as unknown[]).length };
  registrar(u.login, "planta_3d_layout", ARQ, { ...n, ...(g ? { geo: g } : {}) });
  return n;
}

/** "Restaurar grade": as ilhas voltam à grade automática (os prédios gravados ficam). */
export async function restaurarGrade(u: Quem): Promise<number> {
  exigirEdicao(u);
  const atual = await lerCadastro(ARQ, { fresco: true }).catch(() => ({} as Record<string, unknown>));
  const lote = Object.fromEntries(Object.keys(atual).filter((k) => !k.startsWith(PREFIXO_GALPAO) && !k.startsWith(PREFIXO_GEO)).map((k) => [k, null]));
  if (Object.keys(lote).length) await gravarCadastroLote(ARQ, lote, u.nome || u.login);
  registrar(u.login, "planta_3d_restaurar", ARQ, { ilhas: Object.keys(lote).length });
  return Object.keys(lote).length;
}
