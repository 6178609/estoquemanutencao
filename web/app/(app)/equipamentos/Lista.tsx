import { GitBranch } from "lucide-react";
import Link from "next/link";

import { SemDados } from "@/components/PaginaWcm";
import { Selo } from "@/components/ui";
import { contadores, descendentes, filtrarLista, inativo, lerFiltroLista, montarArvore, nivelDe, opcoesLista, ordenarLista, SEM_ABC,
  type Arvore } from "@/lib/equipamentos/lista";
import type { Contexto } from "@/lib/wcm/contexto";
import type { Equipamento } from "@/lib/wcm/preparo";

import { GradeNumeros, inteiroBr, Numero, Paginacao, TabelaT } from "./_ui/Blocos";
import { FiltrosUrl } from "./_ui/FiltrosUrl";
import { hrefCom, type Params } from "./_ui/url";
import { paginar, param } from "./logica";

/**
 * Visão principal "Equipamentos": a lista limpa do IH08 (busca e filtros no servidor, pelo endereço, 50 por página),
 * com o nível na árvore do ativo e quantos filhos cada um tem. Clicar abre a ficha única do ativo (?eq=).
 */

export const SELO_ABC: Record<string, "vermelho" | "laranja" | "verde"> = { A: "vermelho", B: "laranja", C: "verde" };

/** Árvore do IH08 inteiro (guardada por versão da base no contexto da requisição). */
const arvores = new WeakMap<Equipamento[], Arvore>();
export function arvoreDe(eqs: Equipamento[]): Arvore {
  let a = arvores.get(eqs);
  if (!a) arvores.set(eqs, (a = montarArvore(eqs)));
  return a;
}

export function Lista({ c, params }: { c: Contexto; params: Params }) {
  const eqs = c.b.equipamentos.dados;
  if (!eqs) return <SemDados base="IH08 (equipamentos)" />;
  const arv = arvoreDe(eqs);
  const f = lerFiltroLista(params);
  const vis = ordenarLista(filtrarLista(eqs, f, arv));
  const k = contadores(vis, arv);
  const op = opcoesLista(eqs, f.inativos);
  const pg = paginar(vis, Number(param(params, "pag")) || 1);
  // inativos que os mesmos filtros trariam (o número acompanha a lista)
  const semInativos = f.inativos ? 0 : filtrarLista(eqs, { ...f, inativos: true }, arv).filter(inativo).length;
  const temArvore = arv.pai.size > 0;
  const nome = (s: string) => s || "—";
  const nivel = (cod: string) => {
    const n = arv.filhos.get(cod)?.length ?? 0;
    const filho = nivelDe(arv, cod) === "filho";
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12.5px] text-texto-2">
        {filho ? <Selo>Filho</Selo> : <Selo cor="azul">Raiz</Selo>}
        {n > 0 && <span title={`${descendentes(arv, cod)} no total (filhos, netos…)`}><GitBranch className="inline size-3.5 align-[-2px] text-texto-3" aria-hidden="true" /> {n} filho{n > 1 ? "s" : ""}</span>}
      </span>
    );
  };
  const selos = (e: Equipamento) => (
    <span className="inline-flex flex-wrap items-center gap-1">
      {e.codigoAbc ? <Selo cor={SELO_ABC[e.codigoAbc] ?? "cinza"}>{e.codigoAbc}</Selo> : <span className="text-texto-3">—</span>}
      {inativo(e) && <Selo cor="vermelho">Inativo</Selo>}
    </span>
  );
  const href = (cod: string) => hrefCom(params, { eq: cod });

  return (
    <div className="space-y-5">
      <GradeNumeros colunas={5}>
        <Numero rotulo="Equipamentos" valor={inteiroBr(k.total)}
          detalhe={f.inativos ? `${inteiroBr(k.inativos)} inativo(s) na lista` : `sem ${inteiroBr(semInativos)} inativo(s)`} />
        <Numero rotulo="Classe A" valor={inteiroBr(k.porAbc.A ?? 0)} detalhe="código ABC do SAP" />
        <Numero rotulo="Classe B / C" valor={`${inteiroBr(k.porAbc.B ?? 0)} / ${inteiroBr(k.porAbc.C ?? 0)}`} />
        <Numero rotulo="Sem ABC" valor={inteiroBr(k.semAbc)} tom={k.semAbc ? "atencao" : undefined} />
        <Numero rotulo="Sem TAG" valor={inteiroBr(k.semTag)} detalhe="sem campo de ordenação no IH08" tom={k.semTag ? "atencao" : undefined} />
      </GradeNumeros>

      <FiltrosUrl zerar={["eq"]} campos={[
        { tipo: "busca", param: "lq", placeholder: "Buscar código, denominação, TAG ou nº de inventário…" },
        { tipo: "multi", param: "labc", rotulo: "Código ABC", opcoes: op.abc.map((o) => ({ valor: o.valor, rotulo: o.valor === SEM_ABC ? o.valor : `Classe ${o.valor}`, n: o.n })) },
        { tipo: "multi", param: "lloc", rotulo: "Localização", opcoes: op.loc },
        { tipo: "multi", param: "lcc", rotulo: "Centro de custo", opcoes: op.cc },
        { tipo: "multi", param: "lsis", rotulo: "Status do sistema", opcoes: op.sis },
        { tipo: "multi", param: "lusu", rotulo: "Status do usuário", opcoes: op.usu },
        ...(temArvore ? [{ tipo: "multi" as const, param: "lniv", rotulo: "Nível na árvore", opcoes: [{ valor: "raiz", rotulo: "Raiz (sem pai)" }, { valor: "filho", rotulo: "Filho (tem pai)" }] }] : []),
        { tipo: "alternar", param: "linat", rotulo: "Mostrar inativos" },
      ]} />

      {/* computador: tabela; celular: cartões (sem rolagem lateral) */}
      <div className="hidden md:block">
        <TabelaT vazio="Nenhum equipamento com estes filtros." colunas={[
          { rotulo: "Equipamento" }, { rotulo: "TAG" }, { rotulo: "Denominação", larga: true }, { rotulo: "ABC" }, { rotulo: "Localização" },
          { rotulo: "Centro de custo" }, { rotulo: "Status do sistema" }, { rotulo: "Árvore", dica: "Raiz = sem equipamento superior na base; filhos = equipamentos logo abaixo" },
        ]} linhas={pg.itens.map((e) => ({
          chave: e.equipamento, href: href(e.equipamento),
          celulas: [e.equipamento, e.campo ? <span className="font-medium">{e.campo}</span> : <span className="text-texto-3">—</span>, nome(e.denominacao), selos(e),
            nome(e.localizacao), nome(e.centroCusto), <span key="s" className="font-mono text-[12px] text-texto-2">{nome(e.statusSistema)}</span>, nivel(e.equipamento)],
        }))} />
      </div>
      <ul className="space-y-2 md:hidden" aria-label="Equipamentos">
        {pg.itens.map((e) => (
          <li key={e.equipamento}>
            <Link prefetch={false} href={href(e.equipamento)} className="block rounded-cartao border border-borda bg-superficie px-4 py-3 transition hover:bg-superficie-2">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-mono text-[12.5px] font-medium text-alp-azul">{e.equipamento}</span>
                {e.campo && <span className="text-[13px] font-medium">{e.campo}</span>}
                {selos(e)}
              </div>
              <div className="mt-0.5 break-words text-[14px]">{nome(e.denominacao)}</div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-texto-3">
                {e.localizacao && <span>{e.localizacao}</span>}
                {e.centroCusto && <span>CC {e.centroCusto}</span>}
                {nivel(e.equipamento)}
              </div>
            </Link>
          </li>
        ))}
        {!pg.itens.length && <li className="rounded-cartao border border-dashed border-borda px-4 py-6 text-center text-[13.5px] text-texto-3">Nenhum equipamento com estes filtros.</li>}
      </ul>
      <Paginacao params={params} {...pg} mostrados={pg.itens.length} rotulo="equipamento(s)" />
      {!temArvore && <p className="text-[12.5px] text-texto-3">A árvore do ativo aparece quando o IH08 traz a coluna “Equipamento superior”.</p>}
    </div>
  );
}
