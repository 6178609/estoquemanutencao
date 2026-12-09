/**
 * Fotos de um material (usado no navegador e no servidor, sem nada que só roda num dos dois).
 *
 * O cadastro de materiais guarda: `foto` (a principal, a 1ª) e `fotos` (a lista, até 8). Cada referência é
 * `app/fotos/materiais/<material>` (a 1ª foto, como antes) ou `app/fotos/materiais/<material>~<id>` (as demais),
 * com `?v=<versão do conteúdo>` e `&mini=1` quando há miniatura. Foto do site antigo: `fotos_materiais/<cod>.jpg`.
 */

export const MAX_FOTOS = 8;
export const REGEX_ID_FOTO = /^[a-z0-9]{6,12}$/;
const PREFIXO = "app/fotos/materiais/";
const LEGADO = /^fotos_materiais\/[0-9A-Za-z_-]+\.jpg$/;

/** Sugestão de foto (busca na web) já pronta para a tela: sem o endereço da imagem, só o índice e a chave. */
export interface SugestaoPublica {
  i: number;
  k: string;
  titulo: string;
  pagina: string | null;
}

interface RefFoto {
  material: string;
  id: string | null;
  versao: string;
  mini: boolean;
}

/** Separa uma referência de foto nova. Caminho inválido (com barra, `..` ou id fora do formato) → null. */
export function lerRefFoto(ref: unknown): RefFoto | null {
  if (typeof ref !== "string" || !ref.startsWith(PREFIXO)) return null;
  const [caminho, consulta = ""] = ref.split("?");
  const m = /^app\/fotos\/materiais\/([A-Za-z0-9][\w.\-]{0,39})(?:~([a-z0-9]{6,12}))?$/.exec(caminho);
  if (!m || m[1].includes("..")) return null;
  const q = new URLSearchParams(consulta);
  return { material: m[1], id: m[2] ?? null, versao: q.get("v") ?? "", mini: q.get("mini") === "1" };
}

/** Referência válida (foto nova ou do site antigo). */
export function refValida(ref: unknown): ref is string {
  return typeof ref === "string" && (lerRefFoto(ref) !== null || LEGADO.test(ref));
}

/** Monta a referência de uma foto gravada. */
export function refFoto(material: string, id: string | null, versao: string, mini: boolean): string {
  return `${PREFIXO}${material}${id ? `~${id}` : ""}?v=${versao}${mini ? "&mini=1" : ""}`;
}

/**
 * A lista de fotos do material, na ordem (a 1ª é a principal). `foto` é sempre a principal: se vier de fora da lista
 * (gravação antiga), entra na frente. Refs inválidas são descartadas; no máximo MAX_FOTOS.
 */
export function fotosDoCadastro(info: { foto?: unknown; fotos?: unknown } | null | undefined): string[] {
  const lista: string[] = [];
  if (Array.isArray(info?.fotos)) for (const r of info.fotos) if (refValida(r) && !lista.includes(r)) lista.push(r);
  const principal = info?.foto;
  if (refValida(principal)) {
    const resto = lista.filter((r) => r !== principal);
    return [principal, ...resto].slice(0, MAX_FOTOS);
  }
  return lista.slice(0, MAX_FOTOS);
}

/** Quem enviou cada foto (pedido do usuário, 09/12/2026): `fotos_por` no cadastro, por referência da foto. */
export interface AutorFoto { por: string; em: string }

/** Os autores das fotos que ainda estão na lista; valores fora do formato são ignorados. */
export function autoresDoCadastro(info: { fotos_por?: unknown } | null | undefined, fotos: string[]): Record<string, AutorFoto> {
  const bruto = info?.fotos_por;
  const saida: Record<string, AutorFoto> = {};
  if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) return saida;
  for (const ref of fotos) {
    if (!Object.hasOwn(bruto, ref)) continue;
    const a = (bruto as Record<string, unknown>)[ref] as { por?: unknown; em?: unknown } | null;
    if (!a || typeof a !== "object" || typeof a.por !== "string" || !a.por.trim()) continue;
    saida[ref] = { por: a.por.trim().slice(0, 120), em: typeof a.em === "string" ? a.em.slice(0, 40) : "" };
  }
  return saida;
}

/** "Enviada por Fulano em 25/10/2026" (data no dia de Brasília); sem autor, vazio. */
export function textoAutorFoto(a: AutorFoto | undefined): string {
  if (!a) return "";
  const d = a.em ? new Date(a.em) : null;
  const dia = d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "";
  return `Enviada por ${a.por}${dia ? ` em ${dia}` : ""}`;
}

/** Endereço da foto de um material (a referência `foto` ou uma da lista). Usado no navegador e no servidor. */
export function urlFotoMaterial(material: string, ref: unknown, mini = false): string | null {
  const m = encodeURIComponent(material);
  if (typeof ref === "string" && LEGADO.test(ref)) return `/api/estoque/foto?m=${m}&v=legado`;
  const r = lerRefFoto(ref);
  if (!r) return null;
  const q = new URLSearchParams({ m: material, v: r.versao });
  if (r.id) q.set("f", r.id);
  if (mini && r.mini) q.set("mini", "1");
  return `/api/estoque/foto?${q.toString()}`;
}

/**
 * Foto que não é do cadastro do material: a do fabricante, achada pela referência do item, ou (`eq`) a de um produto
 * equivalente, com a mesma especificação da descrição, para o item sem fabricante/referência.
 * `k` é a chave do endereço no cadastro (um pedaço do hash); o endereço da imagem nunca vai para o navegador.
 */
export interface FotoExterna { k: string; pagina: string | null; titulo: string; eq?: boolean; mini?: boolean }

export type OrigemFoto = "propria" | "referencia" | "equivalente";
export interface FotoDoItem { origem: OrigemFoto; url: string; pagina: string | null; titulo: string }

/** Os campos de foto de um item da tela (o que o servidor manda junto). */
export interface ItemComFoto {
  material: string;
  /** código usado nas fotos quando difere do `material` (zeros à esquerda no Sysmat, sem eles no MB52) */
  codigoFoto?: string;
  foto?: string | null;
  fotoRef?: FotoExterna | null;
}

/** Rótulo discreto de cada origem (a própria não tem rótulo). */
export const ROTULO_FOTO: Record<Exclude<OrigemFoto, "propria">, string> = {
  referencia: "Foto do fabricante", equivalente: "Ilustrativa",
};

/**
 * A foto a mostrar no item, pela prioridade: foto própria (a principal) → do fabricante (referência do item) → ilustrativa
 * (produto com a mesma especificação, só para item sem fabricante/REF, com o selo "Ilustrativa"; pedido do PCM, 16/11/2026)
 * → nenhuma (null: a tela segue sem foto). Navegador e servidor.
 */
export function fotoDoItem(it: ItemComFoto, mini = false): FotoDoItem | null {
  const codigo = it.codigoFoto ?? it.material;
  const propria = urlFotoMaterial(codigo, it.foto ?? null, mini);
  if (propria) return { origem: "propria", url: propria, pagina: null, titulo: "" };
  if (it.fotoRef) {
    const q = new URLSearchParams({ m: codigo, k: it.fotoRef.k });
    if (mini && it.fotoRef.mini) q.set("mini", "1");
    return { origem: it.fotoRef.eq ? "equivalente" : "referencia", url: `/api/estoque/foto/referencia?${q}`,
      pagina: it.fotoRef.pagina, titulo: it.fotoRef.titulo };
  }
  return null;
}
