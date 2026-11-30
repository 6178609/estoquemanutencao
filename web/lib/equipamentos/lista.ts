import { chave, normalizarBusca } from "@/lib/dados/texto";
import { STATUS_INATIVO, type Equipamento } from "@/lib/wcm/preparo";

/**
 * Regras puras da lista de Equipamentos (visão principal da aba): inativo, filtros e busca pelo endereço, contadores
 * e a árvore do ativo pelo "Equipamento superior" do IH08. Os campos do IH08 completo são opcionais: um export antigo
 * (só as 5 primeiras colunas) continua funcionando, com TAG, centro de custo e árvore vazios.
 * Testado em testes/equipamentosLista.test.ts.
 */

export type EquipLista = Pick<Equipamento, "equipamento" | "denominacao"> &
  Partial<Pick<Equipamento, "localizacao" | "codigoAbc" | "local" | "campo" | "centroCusto" | "centroTrabalho" | "statusSistema" |
    "statusUsuario" | "inventario" | "superior" | "valorAquisicao">>;

export type Params = Record<string, string | string[] | undefined>;

/** Rótulo do filtro de ABC para quem não tem código ABC. */
export const SEM_ABC = "Sem ABC";
export const ABCS = ["A", "B", "C"];

/**
 * Inativo: status do sistema com a palavra INAT (ou MREL, marcado para eliminação — a mesma regra do resto do site)
 * ou "DESATIVADO"/"DESATIVADA" na denominação. Fica escondido na lista, a não ser com "Mostrar inativos".
 */
export function inativo(e: Pick<EquipLista, "denominacao" | "statusSistema">): boolean {
  const st = String(e.statusSistema ?? "").toUpperCase().split(/\s+/);
  // mesma regra do preparo (Gestão de ativos): INAT/MREL ou posição vaga, mais "DESATIVAD" no nome
  const nome = chave(e.denominacao ?? "");
  return st.some((s) => STATUS_INATIVO.includes(s)) || /^VAGO\b/.test(nome) || /DESATIVAD/.test(nome);
}

const abcDe = (e: EquipLista) => {
  const a = String(e.codigoAbc ?? "").toUpperCase().trim();
  return a || SEM_ABC;
};
const palavras = (s: string | undefined) => String(s ?? "").toUpperCase().split(/\s+/).filter(Boolean);

// ----------------------------------------------------------------------------
// Filtros (no endereço, com prefixo "l" para não colidir com os da Gestão de ativos e da análise)
// ----------------------------------------------------------------------------
export interface FiltroLista {
  q: string; abc: string[]; loc: string[]; cc: string[]; sis: string[]; usu: string[]; inativos: boolean; nivel: "" | "raiz" | "filho";
}

const um = (p: Params, k: string): string => {
  const v = p[k];
  return String(Array.isArray(v) ? v[0] ?? "" : v ?? "").trim();
};
const varios = (p: Params, k: string): string[] =>
  um(p, k).split(",").map((x) => x.trim()).filter((x) => x && x !== "-").slice(0, 60);

export function lerFiltroLista(p: Params): FiltroLista {
  // nível vem como lista (o filtro de múltipla escolha): só filtra quando escolhido um dos dois
  const nv = varios(p, "lniv").filter((x) => x === "raiz" || x === "filho");
  const nivel = nv.length === 1 ? nv[0] : "";
  return { q: um(p, "lq").slice(0, 120), abc: varios(p, "labc"), loc: varios(p, "lloc"), cc: varios(p, "lcc"), sis: varios(p, "lsis"),
    usu: varios(p, "lusu"), inativos: um(p, "linat") === "1", nivel: nivel === "raiz" || nivel === "filho" ? nivel : "" };
}

/** Texto de busca: código, denominação, TAG, nº de inventário (e local de instalação). */
const textoBusca = (e: EquipLista) => normalizarBusca([e.equipamento, e.denominacao, e.campo, e.inventario, e.local].join(" "));

/**
 * Cada termo casa com o COMEÇO de uma palavra do texto (não no meio): "PAN STONE 14" não acha "PAN STONE 05" só porque o
 * código 41011404 tem "14" no meio. Código numérico com 5 dígitos ou mais também casa no meio (parte do código do SAP).
 */
export function casaTermos(texto: string, termos: string[]): boolean {
  const palavrasTexto = texto.split(/[^0-9A-Z]+/i).filter(Boolean);
  return termos.every((t) => {
    const partes = t.split(/[^0-9A-Z]+/i).filter(Boolean);
    if (!partes.length) return true;
    if (partes.length > 1) return texto.includes(t) || partes.every((p) => casaTermos(texto, [p]));
    const p = partes[0];
    return palavrasTexto.some((w) => w.startsWith(p)) || (/^\d{5,}$/.test(p) && palavrasTexto.some((w) => w.includes(p)));
  });
}

export function filtrarLista<T extends EquipLista>(eqs: T[], f: FiltroLista, arv?: Arvore): T[] {
  const termos = normalizarBusca(f.q).split(/\s+/).filter(Boolean);
  return eqs.filter((e) => {
    if (!f.inativos && inativo(e)) return false;
    if (f.abc.length && !f.abc.includes(abcDe(e))) return false;
    if (f.loc.length && !f.loc.includes(e.localizacao || "")) return false;
    if (f.cc.length && !f.cc.includes(e.centroCusto || "")) return false;
    if (f.sis.length) { const st = palavras(e.statusSistema); if (!f.sis.some((s) => st.includes(s))) return false; }
    if (f.usu.length) { const st = palavras(e.statusUsuario); if (!f.usu.some((s) => st.includes(s))) return false; }
    if (f.nivel && arv) { const n = nivelDe(arv, e.equipamento); if (n !== f.nivel) return false; }
    if (termos.length && !casaTermos(textoBusca(e), termos)) return false;
    return true;
  });
}

/** Ordem da lista: TAG preenchida primeiro, por TAG; depois pelo código (numérico quando der). */
export function ordenarLista<T extends EquipLista>(eqs: T[]): T[] {
  const cmp = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });
  return [...eqs].sort((a, b) => {
    const ta = (a.campo ?? "").trim(), tb = (b.campo ?? "").trim();
    if (!!ta !== !!tb) return ta ? -1 : 1;
    return cmp.compare(ta, tb) || cmp.compare(a.equipamento, b.equipamento);
  });
}

// ----------------------------------------------------------------------------
// Opções dos filtros (com a contagem de cada uma, sobre a base sem os outros filtros)
// ----------------------------------------------------------------------------
export interface Opcao { valor: string; n: number }

function contar(valores: string[]): Opcao[] {
  const m = new Map<string, number>();
  for (const v of valores) if (v) m.set(v, (m.get(v) ?? 0) + 1);
  return [...m].map(([valor, n]) => ({ valor, n })).sort((a, b) => b.n - a.n || (a.valor < b.valor ? -1 : 1));
}

export function opcoesLista(eqs: EquipLista[], mostrarInativos: boolean): {
  abc: Opcao[]; loc: Opcao[]; cc: Opcao[]; sis: Opcao[]; usu: Opcao[];
} {
  const base = mostrarInativos ? eqs : eqs.filter((e) => !inativo(e));
  const abc = contar(base.map(abcDe));
  const ordemAbc = [...ABCS, SEM_ABC];
  abc.sort((a, b) => (ordemAbc.indexOf(a.valor) + 99 * +(ordemAbc.indexOf(a.valor) < 0)) - (ordemAbc.indexOf(b.valor) + 99 * +(ordemAbc.indexOf(b.valor) < 0)));
  return {
    abc, loc: contar(base.map((e) => e.localizacao || "")), cc: contar(base.map((e) => e.centroCusto || "")).slice(0, 200),
    sis: contar(base.flatMap((e) => [...new Set(palavras(e.statusSistema))])),
    usu: contar(base.flatMap((e) => [...new Set(palavras(e.statusUsuario))])),
  };
}

// ----------------------------------------------------------------------------
// Contadores do topo
// ----------------------------------------------------------------------------
export interface Contadores { total: number; porAbc: Record<string, number>; semAbc: number; semTag: number; inativos: number; filhos: number }

/** Contadores de um conjunto (o filtrado): total, por ABC, sem ABC, sem TAG, inativos e quantos têm pai. */
export function contadores(eqs: EquipLista[], arv?: Arvore): Contadores {
  const porAbc: Record<string, number> = Object.fromEntries(ABCS.map((a) => [a, 0]));
  let semAbc = 0, semTag = 0, inat = 0, filhos = 0;
  for (const e of eqs) {
    const a = abcDe(e);
    if (a === SEM_ABC) semAbc++;
    else porAbc[a] = (porAbc[a] ?? 0) + 1;
    if (!(e.campo ?? "").trim()) semTag++;
    if (inativo(e)) inat++;
    if (arv && arv.pai.has(e.equipamento)) filhos++;
  }
  return { total: eqs.length, porAbc, semAbc, semTag, inativos: inat, filhos };
}

// ----------------------------------------------------------------------------
// Árvore do ativo (Equipamento superior → filhos)
// ----------------------------------------------------------------------------
export interface Arvore {
  /** filho → pai (só quando o pai existe na base e não é o próprio equipamento) */
  pai: Map<string, string>;
  /** pai → filhos diretos, em ordem de código */
  filhos: Map<string, string[]>;
  /** superior informado que não está na base (o equipamento conta como raiz) */
  paiInexistente: Map<string, string>;
}

export function montarArvore(eqs: Pick<EquipLista, "equipamento" | "superior">[]): Arvore {
  const existe = new Set(eqs.map((e) => e.equipamento));
  const pai = new Map<string, string>(), filhos = new Map<string, string[]>(), paiInexistente = new Map<string, string>();
  for (const e of eqs) {
    const s = (e.superior ?? "").trim();
    if (!s || s === e.equipamento || pai.has(e.equipamento)) continue;
    if (!existe.has(s)) { paiInexistente.set(e.equipamento, s); continue; }
    pai.set(e.equipamento, s);
    const l = filhos.get(s);
    if (l) l.push(e.equipamento); else filhos.set(s, [e.equipamento]);
  }
  const cmp = new Intl.Collator("pt-BR", { numeric: true }).compare;
  for (const l of filhos.values()) l.sort(cmp);
  return { pai, filhos, paiInexistente };
}

/** "raiz" (sem pai na base) ou "filho". */
export const nivelDe = (arv: Arvore, codigo: string): "raiz" | "filho" => (arv.pai.has(codigo) ? "filho" : "raiz");

/**
 * Caminho do ativo: os pais, do mais alto ao imediato (sem o próprio equipamento). Para no ciclo (A → B → A) e
 * avisa com `ciclo: true`; limite de 50 níveis.
 */
export function caminho(arv: Arvore, codigo: string): { pais: string[]; ciclo: boolean } {
  const pais: string[] = [];
  const vistos = new Set([codigo]);
  let atual = arv.pai.get(codigo);
  while (atual != null && pais.length < 50) {
    if (vistos.has(atual)) return { pais: pais.reverse(), ciclo: true };
    vistos.add(atual);
    pais.push(atual);
    atual = arv.pai.get(atual);
  }
  return { pais: pais.reverse(), ciclo: false };
}

/** Total de descendentes (filhos, netos…), sem contar duas vezes num ciclo. */
export function descendentes(arv: Arvore, codigo: string): number {
  const vistos = new Set([codigo]);
  const fila = [...(arv.filhos.get(codigo) ?? [])];
  let n = 0;
  while (fila.length) {
    const x = fila.pop()!;
    if (vistos.has(x)) continue;
    vistos.add(x);
    n++;
    fila.push(...(arv.filhos.get(x) ?? []));
  }
  return n;
}
