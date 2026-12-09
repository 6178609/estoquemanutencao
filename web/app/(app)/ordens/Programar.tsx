import { Barras, Grafico } from "@/components/graficos";
import { Aviso, PaginaWcm, Secao, SemDados } from "@/components/PaginaWcm";
import { Cabecalho } from "@/components/ui";
import { inteiro } from "@/lib/formato";
import { CLASSES, equipamentosComMaisBacklog, resumoBacklog } from "@/lib/wcm/backlogProgramacao";
import { campoDoEquipamento } from "@/lib/wcm/campoGeral";
import { barra, contexto } from "@/lib/wcm/contexto";
import { AbasParam } from "../equipamentos/_ui/Blocos";
import { Baixar, query } from "./_comum/Baixar";
import { FiltrosLocais } from "./_comum/FiltrosLocais";
import { Numeros } from "./_comum/Numeros";
import { TabelaDados } from "./_comum/TabelaDados";
import { paginar, type Params } from "./_comum/url";
import { COLUNAS_PROG, backlogDaPagina, linhaProg, ordenarBacklog } from "./programar";

const n1 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

/** As visões da aba Ordens: a lista do período e o backlog para programar. */
export function AbasOrdens({ params, atual }: { params: Params; atual: "lista" | "programar" }) {
  return <AbasParam params={params} param="vista" atual={atual} limpar={["q", "ord", "dir", "ordem", "cl", "esp", "sit", "nat", "st", "cls", "atr", "cols"]}
    abas={[{ id: "lista", rotulo: "Ordens e indicadores" }, { id: "programar", rotulo: "Para programar" }]} />;
}

/**
 * Sub-aba "Para programar" (regra do script "Backlog_pla_pro" do PCM, pedido do usuário, 09/12/2026): o backlog em aberto
 * (não YM11, status PRO/PLA/REP/RE2/RE3) separado no que já pode ir para a programação e no que precisa de ação antes.
 */
export async function Programar({ params }: { params: Params }) {
  const c = await contexto(params);
  const cab = <>
    <Cabecalho titulo="Ordens de manutenção," destaque="o que está pronto para programar." sobre="IW38 × IW38OP × IW47 · Programação"
      subtitulo="Ordens em aberto que não são quebra (YM11) com status PRO, PLA, REP, RE2 ou RE3, separadas pelo que falta para ir à programação." />
    <AbasOrdens params={params} atual="programar" />
  </>;
  if (!c.b.ordens.dados) return <PaginaWcm barra={barra(c)} periodo={false}>{cab}<SemDados base="IW38 (ordens)" /></PaginaWcm>;
  const campoEq = await campoDoEquipamento(c);
  const { todas, filtradas, classe } = backlogDaPagina(c, params, campoEq);
  const r = resumoBacklog(todas);
  const { lista, ord, desc } = ordenarBacklog(filtradas, params);
  const { itens, pagina, paginas } = paginar(lista, params.pag);
  const top = equipamentosComMaisBacklog(todas);
  const esp = new Map<string, number>();
  for (const i of todas) if (classe === "todas" || i.classe === classe) esp.set(i.especialidade || "(sem)", (esp.get(i.especialidade || "(sem)") ?? 0) + 1);
  const faltam = [!c.b.operacoes.dados && "IW38OP (horas planejadas e centros)", !c.b.confirmacoes.dados && "IW47 (horas apontadas)"].filter(Boolean);

  return (
    <PaginaWcm barra={{ ...barra(c), recorte: "Área, setor, centro e tipo da barra valem; o período não (o backlog é o de hoje)" }} periodo={false}>
      {cab}
      {faltam.length > 0 && <Aviso>Sem {faltam.join(" e ")}: a classificação fica incompleta. Envie em Fontes de dados.</Aviso>}
      <Secao titulo="Backlog" destaque="por situação" sub="Cada ordem cai numa classe só, na ordem do script do PCM. Passe o mouse no cartão para ver a regra.">
        <Numeros colunas={3} itens={r.map((x) => ({ rotulo: x.rotulo, valor: inteiro(x.ordens), detalhe: `${n1.format(x.horas)} h planejadas`, dica: x.dica,
          alerta: x.id !== "pronta" && x.ordens > 0 }))} />
        {top.length > 0 && (
          <Grafico titulo="Equipamentos com mais ordens prontas" subtitulo="Onde a programação rende mais por parada"
            tabela={{ colunas: ["Equipamento", "Objeto", "Ordens", "Horas planejadas"], linhas: top.map((t) => [t.equipamento, t.objeto, t.ordens, t.horas]) }}>
            <Barras itens={top.map((t) => ({ rotulo: t.objeto || t.equipamento, valor: t.ordens }))} formato="inteiro" />
          </Grafico>
        )}
      </Secao>
      <Secao titulo="Ordens" destaque="da classe" acoes={<Baixar href={`/api/ordens?${query(params, ["pag"])}`}>Baixar lista (CSV)</Baixar>}>
        <FiltrosLocais campos={[
          { tipo: "busca", chave: "q", placeholder: "Nº da ordem, texto, equipamento, campo de ordenação, centro…" },
          { tipo: "segmentos", chave: "cl", padrao: "pronta", opcoes: [...CLASSES.map((x) => ({ valor: x.id, rotulo: x.rotulo })), { valor: "todas", rotulo: "Todas" }] },
          { tipo: "multi", chave: "esp", rotulo: "Especialidade", opcoes: [...esp.keys()].sort().map((v) => ({ valor: v, n: esp.get(v) })) },
        ]} />
        <TabelaDados colunas={COLUNAS_PROG} linhas={itens.map(linhaProg)} params={params} ord={ord} desc={desc} pagina={pagina} paginas={paginas}
          total={lista.length} rotulo="ordens" vazio="Nenhuma ordem nesta classe no recorte."
          hrefLinha={(l) => `/ordens?ordem=${encodeURIComponent(String(l.ordem))}`} />
        <p className="text-[12px] text-texto-3">Mais antigas em aberto primeiro · clique no cabeçalho para ordenar · clique na linha para abrir o detalhe da ordem.</p>
      </Secao>
    </PaginaWcm>
  );
}
