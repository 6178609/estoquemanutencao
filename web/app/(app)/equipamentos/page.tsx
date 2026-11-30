import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AbasVisao, PaginaWcm } from "@/components/PaginaWcm";
import { Cabecalho } from "@/components/ui";
import { podeEditar, veInteira } from "@/lib/auth/acesso";
import { exigir } from "@/lib/auth/sessao";
import { barra, contexto } from "@/lib/wcm/contexto";

import type { Params } from "./_ui/url";
import { Analise } from "./Analise";
import { Cadastro } from "./Cadastro";
import { FichaAtivo } from "./FichaAtivo";
import { GestaoAtivos } from "./GestaoAtivos";
import { Lista } from "./Lista";
import { V_ANALISE, V_ATIVOS, V_CADASTRO, V_LISTA, VISOES } from "./logica";

export const metadata: Metadata = { title: "Equipamentos" };
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Equipamentos: a lista do IH08 com a árvore do ativo e a ficha única (padrão; ?eq=<código> abre a ficha), e as
 * sub-abas Gestão de ativos (gráficos), Cadastro de equipamentos e Análise pelas ordens. Cadastrar/editar/remover:
 * editor ou administrador.
 */
export default async function Equipamentos(props: { searchParams: Promise<Params> }) {
  const u = await exigir("equipamentos");
  const params = { ...(await props.searchParams) };
  const completo = veInteira(u, "equipamentos");
  const cadastra = completo && podeEditar(u);
  const pedida = String(params.visao ?? "");
  const eq = typeof params.eq === "string" ? params.eq.trim() : "";
  const visao = completo && VISOES.includes(pedida) ? pedida : V_LISTA;
  // link antigo da Gestão de ativos (?at= ou ?visao=Gestão de ativos&eq=): a biblioteca do ativo
  const ativo = (typeof params.at === "string" && params.at) || (visao === V_ATIVOS ? eq : "");
  if (ativo) redirect(`/equipamentos/biblioteca?${new URLSearchParams({ eq: ativo })}`);
  const c = await contexto(params);
  const ficha = visao === V_LISTA && !!eq;
  // a lista, a Gestão de ativos e o cadastro são da fábrica inteira; a análise segue os filtros globais e a ficha, o período
  const filtros = visao === V_ANALISE;
  return (
    <PaginaWcm barra={barra(c)} periodo={filtros || ficha} dimensoes={filtros}>
      <Cabecalho titulo="Equipamentos," destaque="a gestão de ativos da planta."
        sobre="Confiabilidade"
        subtitulo="Todos os equipamentos do SAP (IH08) com a árvore do ativo e a ficha de cada um — ordens, notas, componentes e documentos —, mais a gestão de ativos e o cadastro do site." />
      {completo && <AbasVisao visoes={VISOES} atual={visao} params={Object.fromEntries(Object.entries(params).filter(([k]) => ["ini", "fim", "atalho", "area", "setor", "centro", "tipo"].includes(k)))} />}
      {visao === V_LISTA && (ficha ? <FichaAtivo c={c} params={params} eq={eq} cadastra={cadastra} /> : <Lista c={c} params={params} />)}
      {visao === V_ATIVOS && <GestaoAtivos c={c} params={params} completo={completo} cadastra={cadastra} />}
      {visao === V_CADASTRO && <Cadastro c={c} params={params} cadastra={cadastra} />}
      {visao === V_ANALISE && <Analise c={c} params={params} cadastra={cadastra} />}
    </PaginaWcm>
  );
}
