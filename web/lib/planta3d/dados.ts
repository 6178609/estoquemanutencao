import "server-only";

import { estoque } from "../dados/bases";
import { lerCadastro } from "../dados/cadastros";
import { precosOuNada } from "../dados/custo";
import { precoDe } from "../dados/custoMaterial";
import { fonte } from "../dados/fonte";
import { lerArmarios } from "../ubm/dados";
import { bases, type Bases } from "../wcm/dados";
import { quebras as quebrasDoSite, type Dados } from "../wcm/indicadores";
import { fabricaDemo, pecasDemo } from "./demo";
import {
  type BasePecas, buscarAtivos, detalhar, indexar, resumir, rodapeDaArea, type DetalheArea, type EntradaPlanta, type QuebraPlanta, type ResumoPlanta,
  type Rodape,
} from "./regras";

/**
 * Servidor da Planta 3D: monta a entrada das regras (lib/planta3d/regras.ts) a partir das bases do SAP já preparadas
 * (`bases()`, com cache) — ordens IW38, notas IW28, operações IW38OP, equipamentos IH08 e as quebras pela regra do site
 * (`quebras` de lib/wcm/indicadores.ts: notas de quebra + ordens YM11 sem nota, um evento por equipamento e dia). Na
 * demonstração, a fábrica fictícia de ./demo.ts. O cliente recebe só o resumo por área; o detalhe vai pela rota /api/planta_3d.
 */

interface Montada { entrada: EntradaPlanta; ix: ReturnType<typeof indexar>; atualizado: string | null }
const memo = new WeakMap<Bases, Montada>();

/** A data da base mais recente (ordens, notas, equipamentos): o selo "Dados de dd/mm hh:mm". */
function maisRecente(b: Bases): string | null {
  const xs = [b.ordens.atualizado, b.notas.atualizado, b.equipamentos.atualizado, b.operacoes.atualizado].filter((x): x is string => !!x)
    .filter((x) => !Number.isNaN(new Date(x).getTime()));
  return xs.length ? xs.sort((a, c) => new Date(c).getTime() - new Date(a).getTime())[0] : null;
}

export async function montada(): Promise<Montada> {
  const b = await bases();
  const m = memo.get(b);
  if (m) return m;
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
  memo.set(b, valor);
  return valor;
}

export async function resumo(dias: number, verValores: boolean): Promise<ResumoPlanta & { atualizado: string | null }> {
  const m = await montada();
  return { ...resumir(m.entrada, dias, verValores, m.ix), atualizado: m.atualizado };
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

export async function detalhe(area: string, dias: number, verValores: boolean): Promise<(DetalheArea & { rodape: Rodape }) | null> {
  const m = await montada();
  const d = detalhar(m.entrada, area, dias, verValores, m.ix);
  if (!d) return null;
  return { ...d, rodape: rodapeDaArea(m.entrada, area, dias, await basePecas(verValores, m), m.ix) };
}

export async function buscar(termo: string) {
  const m = await montada();
  return buscarAtivos(m.ix, termo);
}
