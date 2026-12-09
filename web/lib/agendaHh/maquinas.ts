import { caminho, montarArvore } from "../equipamentos/lista";
import { type Periodo, type Programacao, type Status, comparar, datasDoPeriodo, statusDoGrupo } from "./regras";

/**
 * Calendário por máquina raiz (pedido do usuário, 09/12/2026): no dia aparece só a máquina (o equipamento raiz da árvore
 * do IH08, pelo "Equipamento superior") e, dentro dela, todas as atividades programadas naquele dia em qualquer
 * componente. O equipamento da programação é texto livre ("10000120 · Prensa 03", só o código ou um nome): acha-se o
 * código pelo número no começo, senão pela ordem (IW38), senão pela denominação exata; sem achar, a máquina é o
 * próprio texto.
 */
export interface Raiz { chave: string; codigo: string; nome: string }
export interface EquipArvore { equipamento: string; denominacao: string; superior: string }

const norm = (s: string) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toUpperCase().replace(/\s+/g, " ");

/** Código SAP no começo do texto ("10000120 · Prensa", "10000120 - Prensa", "10000120"). */
export function codigoDoTexto(t: string): string {
  return /^\s*(\d{5,})(?!\d)/.exec(String(t ?? ""))?.[1] ?? "";
}

export function raizesDasProgramacoes(progs: readonly Pick<Programacao, "id" | "equipamento" | "ordem">[], eqs: readonly EquipArvore[],
  equipDaOrdem: ReadonlyMap<string, string> = new Map()): Record<string, Raiz> {
  const porCodigo = new Map(eqs.map((e) => [e.equipamento, e]));
  const semZeros = new Map(eqs.map((e) => [e.equipamento.replace(/^0+/, ""), e.equipamento]));
  // denominação só vale se for única no IH08 ("MOTOR ELÉTRICO" se repete em várias máquinas: fica o texto)
  const porNome = new Map<string, string>(), repetidos = new Set<string>();
  for (const e of eqs) {
    const k = norm(e.denominacao);
    if (!k) continue;
    if (porNome.has(k)) repetidos.add(k); else porNome.set(k, e.equipamento);
  }
  for (const k of repetidos) porNome.delete(k);
  const arv = montarArvore([...eqs]);
  const acha = (c: string) => (c ? (porCodigo.has(c) ? c : semZeros.get(c.replace(/^0+/, "")) ?? "") : "");
  const out: Record<string, Raiz> = {};
  for (const p of progs) {
    const texto = String(p.equipamento ?? "").trim();
    const ordem = String(p.ordem ?? "").trim().replace(/^0+/, "");
    const nomeDoTexto = texto.replace(/^\s*\d{5,}\s*[·\-–:|]?\s*/, "");
    const cod = acha(codigoDoTexto(texto)) || (ordem ? acha(equipDaOrdem.get(ordem) ?? "") : "")
      || porNome.get(norm(nomeDoTexto)) || porNome.get(norm(texto)) || "";
    if (!cod) { out[p.id] = { chave: `t:${norm(texto)}`, codigo: "", nome: texto || "Sem equipamento" }; continue; }
    const raiz = caminho(arv, cod).pais[0] ?? cod;
    out[p.id] = { chave: `c:${raiz}`, codigo: raiz, nome: porCodigo.get(raiz)?.denominacao || raiz };
  }
  return out;
}

const ORDEM_TURNO = ["1º turno", "Administrativo", "2º turno", ""];
const posTurno = (t: string) => { const i = ORDEM_TURNO.indexOf(t || ""); return i < 0 ? ORDEM_TURNO.length : i; };

export interface MaquinaDoDia {
  chave: string; codigo: string; nome: string; minutos: number; status: Status; tecnicos: string[];
  /** todas as programações do dia nesta máquina, por turno e equipamento */
  atividades: Programacao[];
}

/** Dias do período com as máquinas raiz (mais tempo primeiro) e as atividades de cada uma. */
export function calendarioPorMaquina(lista: readonly Programacao[], p: Periodo, f: { area?: string; turno?: string },
  raizes: Readonly<Record<string, Raiz>>) {
  const itens = lista.filter((x) => x.data >= p.ini && x.data <= p.fim && (!f.area || x.area === f.area)
    && (!f.turno || (f.turno === "sem turno" ? !x.turno : x.turno === f.turno)));
  const porDia = new Map<string, Map<string, Programacao[]>>();
  const nomes = new Map<string, Raiz>();
  for (const x of itens) {
    const r = Object.hasOwn(raizes, x.id) ? raizes[x.id] : { chave: `t:${norm(x.equipamento)}`, codigo: "", nome: x.equipamento || "Sem equipamento" };
    nomes.set(r.chave, r);
    const dia = porDia.get(x.data) ?? porDia.set(x.data, new Map()).get(x.data)!;
    (dia.get(r.chave) ?? dia.set(r.chave, []).get(r.chave)!).push(x);
  }
  const dias = new Map<string, MaquinaDoDia[]>();
  for (const [d, m] of porDia) {
    dias.set(d, [...m.entries()].map(([chave, xs]) => {
      const r = nomes.get(chave)!;
      return {
        chave, codigo: r.codigo, nome: r.nome, minutos: xs.reduce((s, x) => s + (Number(x.minutos) || 0), 0),
        status: statusDoGrupo(xs.map((x) => x.status)),
        tecnicos: [...new Set(xs.map((x) => x.tecnicoNome).filter(Boolean))].sort(comparar),
        atividades: [...xs].sort((a, b) => posTurno(a.turno) - posTurno(b.turno) || comparar(a.equipamento, b.equipamento) || comparar(a.ordem, b.ordem)),
      };
    }).sort((a, b) => b.minutos - a.minutos || comparar(a.nome, b.nome)));
  }
  return { datas: datasDoPeriodo(p), dias, diasComProgramacao: porDia.size, maquinas: nomes.size, total: itens.length };
}

/** Faixa do quadro do dia: metade de cima = 1º turno, de baixo = 2º turno; o Administrativo (e o sem turno) fica no meio, nas duas. */
export type Faixa = "1" | "adm" | "2";
export const FAIXA_DO_TURNO = (t: string): Faixa => (t === "1º turno" ? "1" : t === "2º turno" ? "2" : "adm");
export interface MaquinaNaFaixa { chave: string; nome: string; minutos: number; status: Status; atividades: number; tecnicos: string[] }

/** Máquinas do dia separadas pelo turno das atividades (a mesma máquina aparece em cada faixa em que tem atividade). */
export function faixasDoDia(maquinas: readonly MaquinaDoDia[]): Record<Faixa, MaquinaNaFaixa[]> {
  const out: Record<Faixa, MaquinaNaFaixa[]> = { "1": [], adm: [], "2": [] };
  for (const m of maquinas) {
    for (const f of ["1", "adm", "2"] as const) {
      const xs = m.atividades.filter((a) => FAIXA_DO_TURNO(a.turno) === f);
      if (!xs.length) continue;
      out[f].push({ chave: m.chave, nome: m.nome, minutos: xs.reduce((s, x) => s + (Number(x.minutos) || 0), 0),
        status: statusDoGrupo(xs.map((x) => x.status)), atividades: xs.length,
        tecnicos: [...new Set(xs.map((x) => x.tecnicoNome).filter(Boolean))] });
    }
  }
  for (const f of ["1", "adm", "2"] as const) out[f].sort((a, b) => b.minutos - a.minutos || comparar(a.nome, b.nome));
  return out;
}
