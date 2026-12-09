import { Aviso, PaginaWcm, Secao, SemDados } from "@/components/PaginaWcm";
import { Cabecalho } from "@/components/ui";
import { inteiro } from "@/lib/formato";
import { campoDoEquipamento } from "@/lib/wcm/campoGeral";
import { barra, contexto } from "@/lib/wcm/contexto";
import { descrever } from "@/lib/wcm/filtros";
import { resumoY1 } from "@/lib/wcm/notasErradas";
import { Baixar, query } from "../ordens/_comum/Baixar";
import { FiltrosLocais } from "../ordens/_comum/FiltrosLocais";
import { Numeros } from "../ordens/_comum/Numeros";
import { TabelaDados } from "../ordens/_comum/TabelaDados";
import { paginar, type Params } from "../ordens/_comum/url";
import { AbasNotas } from "./AbasNotas";
import { CHAVES_Y1, COLUNAS_Y1, comCampo, linha, notasY1DaPagina, ordenarNotas } from "./dados";

const pctFmt = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
const pct = (n: number, d: number) => (d ? pctFmt.format(n / d) : "—");

/**
 * Sub-aba "Y1 fora da quebra" da aba Notas (regra do script "Acha_notas_erradas" do PCM, pedido do usuário, 09/12/2026):
 * notas Y1 cuja ordem não é YM11 e não tem plano. Não contam como quebra (MTBF, MTTR, taxa de quebra) até serem
 * corrigidas no SAP: a nota vira Y2 ou a ordem vira YM11.
 */
export async function NotasY1({ params }: { params: Params }) {
  const c = await contexto(params);
  const cab = <>
    <Cabecalho titulo="Notas de manutenção," destaque="as Y1 que não viraram quebra." sobre="IW28 × IW38 · Qualidade do apontamento"
      subtitulo="Nota de quebra (Y1) lançada em ordem que não é YM11 e não tem plano: fica fora dos indicadores de quebra até ser corrigida no SAP." />
    <AbasNotas params={params} atual="y1" />
  </>;
  if (!c.b.notas.dados) return <PaginaWcm barra={barra(c)}>{cab}<SemDados base="IW28 (notas)" /></PaginaWcm>;
  if (!c.b.ordens.dados) return <PaginaWcm barra={barra(c)}>{cab}<SemDados base="IW38 (ordens)" /></PaginaWcm>;

  const { base, fora, filtradas } = notasY1DaPagina(c, params);
  const r = resumoY1(base, fora);
  const campoEq = await campoDoEquipamento(c);
  const { lista, ord, desc } = ordenarNotas(comCampo(filtradas, campoEq), params, CHAVES_Y1);
  const { itens, pagina, paginas } = paginar(lista, params.pag);
  const porTipo = new Map<string, number>();
  for (const n of fora) porTipo.set(n.tipoOrdemIw38, (porTipo.get(n.tipoOrdemIw38) ?? 0) + 1);
  const tipos = [...porTipo.entries()].sort((a, b) => b[1] - a[1]).map(([t, q]) => `${t} (${inteiro(q)})`).join(", ");

  return (
    <PaginaWcm barra={barra(c)}>
      {cab}
      {c.b.regraQuebra === "ym11" && (
        <Aviso tom="azul">A IW28 enviada não tem notas Y1 suficientes, então a quebra é contada pela ordem YM11 (o tipo da nota não decide) e esta lista fica vazia.</Aviso>
      )}
      <Secao titulo="Notas Y1" destaque="fora da quebra" sub={`${descrever(c.f.ini, c.f.fim)} · pela data da nota`}
        acoes={<Baixar href={`/api/notas?${query(params, ["pag"])}`}>Baixar lista (CSV)</Baixar>}>
        <Numeros colunas={4} itens={[
          { rotulo: "Notas Y1 com ordem", valor: inteiro(r.comOrdem), detalhe: `${inteiro(r.y1)} notas Y1 no período` },
          { rotulo: "Contadas como quebra", valor: inteiro(r.quebras), detalhe: `${pct(r.quebras, r.comOrdem)} das Y1 com ordem`, dica: "Y1 convertida em ordem YM11 (ou ordem que não está nas bases)" },
          { rotulo: "Y1 fora da quebra", valor: inteiro(r.fora), detalhe: `${pct(r.fora, r.comOrdem)} das Y1 com ordem`, alerta: r.fora > 0,
            dica: "Ordem da IW38 que não é YM11 e não tem plano" },
          { rotulo: "Tipos de ordem", valor: inteiro(porTipo.size), detalhe: tipos || "—",
            dica: "As Y1 em ordem com plano (preventiva) não entram em nenhum dos dois cartões" },
        ]} />
        {r.fora > 0 && (
          <Aviso>Para cada nota: se parou a máquina, mude a ordem para <b>YM11</b>; se foi só um pedido, mude a nota para <b>Y2</b>. A
            correção é feita no SAP e aparece aqui no próximo envio da IW28/IW38.</Aviso>
        )}
        <FiltrosLocais campos={[
          { tipo: "busca", chave: "q", placeholder: "Nº da nota ou ordem, descrição, equipamento, notificador…" },
          { tipo: "multi", chave: "abc", rotulo: "Criticidade ABC", opcoes: ["A", "B", "C"].map((v) => ({ valor: v, n: fora.filter((n) => n.codigoAbc === v).length })).filter((o) => o.n) },
        ]} />
        <TabelaDados colunas={COLUNAS_Y1} linhas={itens.map(linha)} params={params} ord={ord} desc={desc} pagina={pagina} paginas={paginas}
          total={lista.length} rotulo="notas" vazio="Nenhuma nota Y1 fora da quebra no filtro." />
      </Secao>
    </PaginaWcm>
  );
}
