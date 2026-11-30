import { FaixaF26, TabelaF26, TituloF26 } from "@/components/IndicadoresF26";
import { Aviso, PaginaWcm, SemDados } from "@/components/PaginaWcm";
import { Cabecalho, Kpi } from "@/components/ui";
import { dataHora, inteiro } from "@/lib/formato";
import * as f26 from "@/lib/indicadoresF26/regras";
import { campoDoEquipamento } from "@/lib/wcm/campoGeral";
import { barra, contexto } from "@/lib/wcm/contexto";
import { descrever } from "@/lib/wcm/filtros";
import { dataBr } from "@/lib/wcm/util";

import { Controles } from "../planos/_comum/Controles";
import { atalhos, diaDe, iso, lista, um, type Params } from "../planos/_comum/params";
import { TabelaLonga } from "../planos/_comum/TabelaLonga";
import { AbasNotas } from "./AbasNotas";

const MAX_LINHAS = 5000;
const pctFmt = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
const pct = (v: number | null) => (v == null ? "—" : pctFmt.format(v));

const DICA_TX = "DISTINCTCOUNT(Ordem) ÷ DISTINCTCOUNT(Nota), como no Power BI: se há nota sem ordem, o vazio conta como 1 ordem distinta no numerador.";

/**
 * Sub-aba "Backlog de notas (F26)" da aba Notas (Indicadores F26, pedido do usuário, 30/11/2026): todas as notas da
 * IW28 com os filtros próprios da visão (prefixo "bn" no endereço), sem a barra global.
 */
export async function BacklogF26({ params }: { params: Params }) {
  const c = await contexto(params);
  const cab = <>
    <Cabecalho titulo="Notas de manutenção," destaque="o backlog de notas F26." sobre="IW28 · Notas"
      subtitulo="Todas as notas da IW28 e quantas já viraram ordem (taxa de conversão), por local, TAG, criticidade e centro de trabalho." />
    <AbasNotas params={params} atual="backlog" />
  </>;
  const moldura = (filhos: React.ReactNode) => (
    <PaginaWcm barra={{ ...barra(c), recorte: "Os filtros desta visão ficam na página (a barra global não se aplica)" }} periodo={false} dimensoes={false}>{filhos}</PaginaWcm>
  );
  const notas = c.b.notas.dados;
  if (!notas) return moldura(<>{cab}<SemDados base="IW28 (notas)" /></>);
  const campoEq = await campoDoEquipamento(c);
  const todas = f26.linhasNotas(notas, campoEq);

  let minimo: number | null = null, maximo: number | null = null;
  for (const n of todas) if (n.data != null) {
    if (minimo == null || n.data < minimo) minimo = n.data;
    if (maximo == null || n.data > maximo) maximo = n.data;
  }
  // sem período no endereço: todas as notas (o campo mostra da primeira à última data)
  let ini = diaDe(params, "bnde"), fim = diaDe(params, "bnate");
  if (ini != null && fim != null && fim < ini) [ini, fim] = [fim, ini];
  const hoje = c.b.calendario;
  const sel = {
    localizacoes: lista(params, "bnloc"),
    tag: { valores: lista(params, "bntag"), busca: um(params, "bntagq") },
    equipamento: { valores: lista(params, "bneq"), busca: um(params, "bneqq") },
    detalhe: um(params, "bndet"),
  };
  const linhas = f26.filtrarNotas(todas, { ini, fim, ...sel });
  const r = f26.resumoNotas(linhas);
  const vIni = ini ?? minimo ?? hoje, vFim = fim ?? maximo ?? hoje;

  const controles = (
    <div className="space-y-2">
      <FaixaF26>Filtros</FaixaF26>
      <Controles controles={[
        { tipo: "periodo", de: "bnde", ate: "bnate", valorDe: iso(vIni), valorAte: iso(vFim), rotulo: "Data",
          atalhos: atalhos(hoje, ["Este mês", "Mês passado", "Ano atual", "Tudo"], minimo, maximo) },
        { tipo: "multi", chave: "bnloc", rotulo: "Localização", valor: sel.localizacoes, opcoes: f26.opcoes(todas, (x) => x.localizacao, sel.localizacoes) },
        { tipo: "multi", chave: "bntag", rotulo: "TAG", valor: sel.tag.valores, opcoes: f26.opcoes(todas, (x) => x.tag, sel.tag.valores) },
        { tipo: "multi", chave: "bneq", rotulo: "Equipamento", valor: sel.equipamento.valores, opcoes: f26.opcoes(todas, (x) => x.equipamento, sel.equipamento.valores) },
      ]} />
      <div className="grid gap-2 md:grid-cols-3">
        <Controles controles={[{ tipo: "busca", chave: "bntagq", valor: sel.tag.busca, placeholder: "TAG contém…" }]} />
        <Controles controles={[{ tipo: "busca", chave: "bneqq", valor: sel.equipamento.busca, placeholder: "Equipamento contém…" }]} />
        <Controles controles={[{ tipo: "busca", chave: "bndet", valor: sel.detalhe, placeholder: "Detalhamento: descrição contém…" }]} />
      </div>
    </div>
  );

  const notasPor = (titulo: string, cabeca: string, campo: (x: f26.LinhaNotaF26) => string) => (
    <TabelaF26 titulo={titulo} colunas={[cabeca, "Notas"]}
      linhas={f26.agruparNotas(linhas, campo).map((g) => [g.rotulo, g.notas])} total={["Total", r.notas]} />
  );
  const txPorLocal = f26.agruparNotas(linhas, (x) => x.local);
  // mais recentes primeiro
  const det = [...linhas].sort((a, b) => (b.data ?? -Infinity) - (a.data ?? -Infinity)).slice(0, MAX_LINHAS);
  const periodoTxt = ini == null && fim == null ? "todas as datas" : descrever(ini ?? vIni, fim ?? vFim);

  return moldura(
    <>
      {cab}
      <TituloF26 titulo="ENG. MANUTENÇÃO – BACKLOG"
        sub={`${periodoTxt} · todas as notas da IW28 (data da nota) · fonte: IW28 de ${dataHora(c.b.notas.atualizado)}.`} />
      {controles}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Kpi rotulo="Tx Conversão NOTAS" valor={pct(r.taxaConversao)} dica={DICA_TX}
          detalhe={`${inteiro(r.ordensDax)} ordens distintas${r.semOrdem ? " (com o vazio das notas sem ordem)" : ""} ÷ ${inteiro(r.notas)} notas`} />
        <Kpi rotulo="Notas" valor={inteiro(r.notas)} detalhe={`${inteiro(r.semOrdem)} sem ordem`} />
        <Kpi rotulo="Ordens" valor={inteiro(r.ordens)} detalhe="ordens distintas (sem o vazio)" />
      </div>
      <p className="text-[12px] text-texto-3">Tx Conversão: {DICA_TX}</p>

      <div className="grid gap-4 lg:grid-cols-2">
        {notasPor("Notas por Tipo de nota", "Tipo de nota", (x) => x.tipoNota)}
        <TabelaF26 titulo="Tx Conversão por Denominação do loc.instalação" colunas={["Local", "Notas", "Ordens", "Tx Conversão"]}
          linhas={txPorLocal.map((g) => [g.rotulo, g.notas, g.ordens, pct(g.taxaConversao)])}
          total={["Total", r.notas, r.ordens, pct(r.taxaConversao)]} />
        {notasPor("Notas por Código ABC", "Código ABC", (x) => x.codigoAbc)}
        {notasPor("Notas por Denominação do loc.instalação", "Local", (x) => x.local)}
        {notasPor("Notas por TAG", "TAG", (x) => x.tag)}
        {notasPor("Notas por Centro trab.respons.", "Centro trab.respons.", (x) => x.centroTrabalho)}
      </div>

      <div className="space-y-2">
        <FaixaF26>Detalhamento</FaixaF26>
        {linhas.length > MAX_LINHAS && <Aviso>A tabela mostra as {inteiro(MAX_LINHAS)} primeiras notas; use os filtros para ver o resto.</Aviso>}
        <TabelaLonga cabecalho="verde" altura={560} csv="backlog_notas_f26" copiar vazio="Nenhuma nota no filtro."
          colunas={[{ titulo: "Código ABC", largura: 80, centro: true }, { titulo: "TAG", largura: 130 }, { titulo: "Centro trab.respons.", largura: 120 },
            { titulo: "Data da nota", largura: 100 }, { titulo: "Local", largura: 180 }, { titulo: "Equipamento", largura: 200 },
            { titulo: "Descrição", largura: 260 }, { titulo: "Equipamento (nº)", largura: 110 }, { titulo: "Nota", largura: 100 },
            { titulo: "Notificador", largura: 120 }, { titulo: "Ordem", largura: 100 }, { titulo: "Tipo de nota", largura: 80 }]}
          linhas={det.map((x) => [x.codigoAbc, x.tag, x.centroTrabalho, dataBr(x.data), x.local, x.equipamento, x.descricao,
            x.codigoEquipamento, x.nota, x.notificador, x.ordem || "—", x.tipoNota])} />
      </div>
    </>,
  );
}
