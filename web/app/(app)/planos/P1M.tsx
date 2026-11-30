import { Colunas, Grafico, Legenda } from "@/components/graficos";
import { FaixaF26, TabelaF26, TituloF26 } from "@/components/IndicadoresF26";
import { Aviso, PaginaWcm, SemDados } from "@/components/PaginaWcm";
import { Cabecalho, Kpi } from "@/components/ui";
import { dataHora, inteiro } from "@/lib/formato";
import * as f26 from "@/lib/indicadoresF26/regras";
import { campoDoEquipamento } from "@/lib/wcm/campoGeral";
import { barra, contexto } from "@/lib/wcm/contexto";
import { descrever } from "@/lib/wcm/filtros";
import { dataBr } from "@/lib/wcm/util";

import { Controles } from "./_comum/Controles";
import { atalhos, iso, lista, periodo, um, type Params } from "./_comum/params";
import { TabelaLonga } from "./_comum/TabelaLonga";
import { AbasProgramacao } from "./AbasProgramacao";

const MAX_LINHAS = 5000;
const MAX_DIAS_GRAFICO = 92;
const pctFmt = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
const pct = (v: number | null) => (v == null ? "—" : pctFmt.format(v));

/**
 * Sub-aba "P1M – Plano mensal" da aba Planos (Indicadores F26, pedido do usuário, 30/11/2026): as ordens da IW38 com
 * plano e início no mês, com as operações da IW38OP. Filtros próprios no endereço (prefixo "f26"), sem a barra global.
 */
export async function P1M({ params }: { params: Params }) {
  const c = await contexto(params);
  const cab = <>
    <Cabecalho titulo="Planos de manutenção," destaque="o plano mensal P1M." sobre="Planos · IW38 + IW38OP"
      subtitulo="As ordens de plano com início no mês e as suas operações: quanto do plano mensal já foi finalizado." />
    <AbasProgramacao params={params} atual="p1m" />
  </>;
  const moldura = (filhos: React.ReactNode) => (
    <PaginaWcm barra={{ ...barra(c), recorte: "Os filtros desta visão ficam na página (a barra global não se aplica)" }} periodo={false} dimensoes={false}>{filhos}</PaginaWcm>
  );
  const ordens = c.b.ordens.dados;
  if (!ordens) return moldura(<>{cab}<SemDados base="IW38 (ordens)" /></>);
  const ops = c.b.operacoes.dados ?? [];
  const campoEq = await campoDoEquipamento(c);

  const hoje = c.b.calendario;
  const [ini, fim] = periodo(params, "f26de", "f26ate", f26.mesDe(hoje));
  const todas = f26.linhasP1M(ordens, ops, ini, fim, campoEq);
  const sel = {
    situacoes: lista(params, "f26sit"), localizacoes: lista(params, "f26loc"),
    status: { valores: lista(params, "f26st"), busca: um(params, "f26stq") },
    tag: { valores: lista(params, "f26tag"), busca: um(params, "f26tagq") },
    equipamento: { valores: lista(params, "f26eq"), busca: um(params, "f26eqq") },
  };
  const linhas = f26.filtrarP1M(todas, sel);
  const r = f26.resumoP1M(linhas);

  const controles = (
    <div className="space-y-2">
      <FaixaF26>Filtros</FaixaF26>
      <Controles controles={[
        { tipo: "periodo", de: "f26de", ate: "f26ate", valorDe: iso(ini), valorAte: iso(fim), rotulo: "Data. ini",
          atalhos: atalhos(hoje, ["Este mês", "Mês passado", "Próximo mês", "Ano atual"]) },
        { tipo: "multi", chave: "f26sit", rotulo: "Situação", valor: sel.situacoes, opcoes: f26.opcoes(todas, (x) => x.situacao, sel.situacoes) },
        { tipo: "multi", chave: "f26loc", rotulo: "Localização", valor: sel.localizacoes, opcoes: f26.opcoes(todas, (x) => x.localizacao, sel.localizacoes) },
        { tipo: "multi", chave: "f26st", rotulo: "Status", valor: sel.status.valores, opcoes: f26.opcoes(todas, (x) => x.status, sel.status.valores) },
        { tipo: "multi", chave: "f26tag", rotulo: "TAG", valor: sel.tag.valores, opcoes: f26.opcoes(todas, (x) => x.tag, sel.tag.valores) },
        { tipo: "multi", chave: "f26eq", rotulo: "Equipamento", valor: sel.equipamento.valores, opcoes: f26.opcoes(todas, (x) => x.equipamento, sel.equipamento.valores) },
      ]} />
      <div className="grid gap-2 md:grid-cols-3">
        <Controles controles={[{ tipo: "busca", chave: "f26stq", valor: sel.status.busca, placeholder: "Status contém… (ex.: CONF)" }]} />
        <Controles controles={[{ tipo: "busca", chave: "f26tagq", valor: sel.tag.busca, placeholder: "TAG contém…" }]} />
        <Controles controles={[{ tipo: "busca", chave: "f26eqq", valor: sel.equipamento.busca, placeholder: "Equipamento contém…" }]} />
      </div>
    </div>
  );

  const grupo = (titulo: string, cabeca: string, campo: (x: f26.LinhaP1M) => string) => {
    const gs = f26.agruparP1M(linhas, campo);
    return <TabelaF26 titulo={titulo} colunas={[cabeca, "Operações", "Finalizadas", "Tx. Execução"]}
      linhas={gs.map((g) => [g.rotulo, g.operacoes, g.finalizadas, pct(g.taxaExecucao)])}
      total={["Total", r.operacoes, r.finalizadas, pct(r.taxaExecucao)]} />;
  };
  const porTipo = f26.agruparP1M(linhas, (x) => x.tipoOrdem, "ordens");

  const dias = fim - ini + 1 <= MAX_DIAS_GRAFICO ? f26.porDiaP1M(linhas, ini, fim) : null;
  const series = dias ? [
    { nome: "Operações", cor: "serie-1" as const, valores: dias.map((d) => d.operacoes) },
    { nome: "Finalizadas", cor: "st-bom" as const, valores: dias.map((d) => d.finalizadas) },
  ] : [];
  const rotulos = dias?.map((d) => dataBr(d.dia).slice(0, 5)) ?? [];

  const det = linhas.slice(0, MAX_LINHAS);
  const fonte = `IW38 de ${dataHora(c.b.ordens.atualizado)}${c.b.operacoes.dados ? ` · IW38OP de ${dataHora(c.b.operacoes.atualizado)}` : " · sem IW38OP"}`;

  return moldura(
    <>
      {cab}
      <TituloF26 titulo="ENG. MANUTENÇÃO – PLANOS MENSAIS (P1M)"
        sub={`${descrever(ini, fim)} · ordens com Plano de manutenção preenchido e Data-base do início no período · fonte: ${fonte}.`} />
      {!c.b.operacoes.dados && <Aviso>A base <b>IW38OP</b> (operações) ainda não está no repositório de dados: as ordens aparecem, mas sem operações.</Aviso>}
      {controles}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Kpi rotulo="Tx. Execução" valor={pct(r.taxaExecucao)} detalhe={`${inteiro(r.finalizadas)} finalizadas de ${inteiro(r.operacoes)} operações`}
          dica="Finalizadas ÷ Operações. Finalizada = Status do sistema da operação (IW38OP) com a palavra CONF ou ENTE." />
        <Kpi rotulo="Ordens" valor={inteiro(r.ordens)} detalhe="ordens distintas de plano no filtro" />
        <Kpi rotulo="Operações" valor={inteiro(r.operacoes)} detalhe="operações (IW38OP) dessas ordens" dica="Contagem de Operação (COUNTA)." />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <TabelaF26 titulo="Ordens por Tipo de ordem" colunas={["Tipo de ordem", "Ordens", "Operações"]}
          linhas={porTipo.map((g) => [g.rotulo, g.ordens, g.operacoes])} total={["Total", r.ordens, r.operacoes]} />
        {grupo("Operações por Denominação do loc.instalação", "Local", (x) => x.local)}
        {grupo("Operações por Centro de trabalho", "Centro de trabalho", (x) => x.centroTrabalho)}
        {grupo("Operações por TAG", "TAG", (x) => x.tag)}
      </div>

      <Grafico titulo="Operações por Data-base do início" subtitulo="Por dia · ao lado, as finalizadas"
        legenda={<Legenda series={series} />}
        tabela={dias ? { colunas: ["Dia", "Operações", "Finalizadas"], linhas: dias.map((d) => [dataBr(d.dia), d.operacoes, d.finalizadas]) } : undefined}>
        {dias ? <Colunas rotulos={rotulos} series={series} formato="inteiro" altura={240} rotular="nenhum" />
          : <p className="text-[13px] text-texto-3">Período longo demais para o gráfico por dia (até {MAX_DIAS_GRAFICO} dias): escolha um intervalo menor.</p>}
      </Grafico>

      <div className="space-y-2">
        <FaixaF26>Detalhamento</FaixaF26>
        {linhas.length > MAX_LINHAS && <Aviso>A tabela mostra as {inteiro(MAX_LINHAS)} primeiras linhas; use os filtros para ver o resto.</Aviso>}
        <TabelaLonga cabecalho="verde" altura={560} csv={`p1m_${iso(ini).replaceAll("-", "")}_${iso(fim).replaceAll("-", "")}`} copiar
          vazio="Nenhuma ordem de plano no período e filtro."
          colunas={[{ titulo: "TAG", largura: 130, fixa: true }, { titulo: "Ordem", largura: 100 }, { titulo: "Tipo de ordem", largura: 90 },
            { titulo: "Plano de manutenção", largura: 110 }, { titulo: "Texto breve", largura: 240 }, { titulo: "Txt.breve operação", largura: 220 },
            { titulo: "Equipamento", largura: 200 }, { titulo: "Status do sistema", largura: 150 }, { titulo: "Data-base do início", largura: 110 },
            { titulo: "Data-base do fim", largura: 110 }]}
          linhas={det.map((x) => [x.tag, x.ordem, x.tipoOrdem, x.plano, x.texto, x.textoOperacao || "—", x.equipamento,
            x.finalizada ? { t: x.status, cor: "var(--st-bom)", forte: true } : x.status, dataBr(x.inicio), dataBr(x.fim)])} />
      </div>
    </>,
  );
}
