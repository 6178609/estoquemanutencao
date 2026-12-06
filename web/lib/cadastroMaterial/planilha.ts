import { type CelulaXlsx, gerarXlsxAbas } from "../exportacao/xlsx";
import type { Pedido } from "./regras";

/**
 * Planilha "Solicitação de Inclusão no Almoxarifado" do pedido (pedido do usuário, 06/12/2026): anexada ao e-mail, com as
 * mesmas colunas e a mesma ordem da aba "Solicitação de Inclusão" do modelo do almoxarifado (Código … Data), uma linha
 * por pedido. Valor total = quantidade × valor unitário; valor da retirada = retirada × valor unitário. Testado em
 * testes/cadastroMaterial.test.ts.
 */
export const TIPO_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const ABA_PLANILHA = "Solicitação de Inclusão";
export const COLUNAS_PLANILHA = [
  "Código", "Descrição", "umb", "Condição", "Vida utíl", "Previsão de consumo ?", "Classificação", "Condição", "Status",
  "Ponto Reabastecimento", "RC", "Retirada imediata após recebimento", "Valor da Retirada", "Valor Unitario", "Valor Total",
  "Utilização  Equipamento", "Fornecedor", "% Participação", "Solicitante", "RC", "Data",
] as const;
const LARGURAS = [12, 48, 7, 11, 11, 12, 14, 11, 14, 14, 8, 14, 13, 13, 13, 40, 28, 12, 26, 10, 12];

const dataBr = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short" }).format(d);
};
const centavos = (v: number) => Math.round(v * 100) / 100;

/** A linha da planilha (na ordem de COLUNAS_PLANILHA). `catalogo` = descrição do SAP no catálogo, se houver. */
export function linhaPlanilha(p: Pedido, o: { catalogo?: string; solicitante: string }): CelulaXlsx[] {
  const d = p.planilha;
  const sap = /^\d+$/.test(p.sap) && p.sap.length <= 15 ? Number(p.sap) : p.sap;
  const vezes = (q: number | null) => (q != null && d.valorUnitario != null ? centavos(q * d.valorUnitario) : null);
  const equipamento = p.equipamento.nome ? `${p.equipamento.tag} – ${p.equipamento.nome}` : p.equipamento.tag;
  return [
    sap, (o.catalogo || p.descricao).toUpperCase(), d.um.toUpperCase(), "", d.vidaUtil, d.previsao, d.classificacao, d.origem, d.status,
    d.ponto, d.quantidade, d.retirada, vezes(d.retirada), d.valorUnitario, vezes(d.quantidade),
    equipamento, d.fornecedor, d.participacao != null ? `${d.participacao.toLocaleString("pt-BR", { maximumFractionDigits: 4 })}%` : "", o.solicitante, "", dataBr(p.criadoEm),
  ];
}

/** O arquivo .xlsx do pedido. */
export function planilhaInclusao(p: Pedido, o: { catalogo?: string; solicitante: string }): Uint8Array {
  return gerarXlsxAbas([{ nome: ABA_PLANILHA, colunas: COLUNAS_PLANILHA.map((titulo, i) => ({ titulo, largura: LARGURAS[i] })),
    linhas: [linhaPlanilha(p, o)] }]);
}

/** Nome do arquivo anexado. */
export const arquivoPlanilha = (p: Pick<Pedido, "sap">) => `Solicitacao_Inclusao_Almoxarifado_SAP_${p.sap.replace(/\D/g, "")}.xlsx`;
