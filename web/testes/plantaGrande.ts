import type { EntradaPlanta, QuebraPlanta } from "@/lib/planta3d/regras";
import type { Equipamento, Nota, Operacao, Ordem } from "@/lib/wcm/preparo";

/**
 * Fábrica FICTÍCIA do tamanho real (para o teste e a medição de desempenho da Planta 3D): ~18,7 mil equipamentos IH08,
 * ~72 mil ordens IW38, ~190 mil operações IW38OP, ~5 mil notas IW28 e ~150 áreas em 10 Localizações. Nomes inventados,
 * gerados por fórmula (sem sorteio: o mesmo conjunto a cada execução). Nada aqui é da empresa.
 */
export const HOJE_GRANDE = 20_400;
const GALPOES = ["GAL1", "GAL2", "GAL3", "UTIL", "ADMIN", "DESEN", "SRI", "F26", "0001", ""];
const FAMILIAS = ["PRENSA", "INJETORA", "ESTEIRA", "COMPRESSOR", "ROBO", "FORNO", "BOMBA", "PAINEL", "TORRE", "MESA"];

export function fabricaGrande(n = { equip: 18_700, ordens: 72_000, opsPorOrdem: 2.65, notas: 5_000, areas: 150 }): EntradaPlanta {
  const areas = Array.from({ length: n.areas }, (_, i) => ({ nome: `AREA FICTICIA ${String(i + 1).padStart(3, "0")}`, galpao: GALPOES[i % GALPOES.length] }));
  const equipamentos: Equipamento[] = [];
  for (let i = 0; i < n.equip; i++) {
    const a = areas[i % areas.length];
    const raiz = i % 4 === 0;
    equipamentos.push({
      equipamento: String(10_000_000 + i), denominacao: `${FAMILIAS[i % FAMILIAS.length]} FICT ${i}`, localizacao: a.galpao,
      codigoAbc: i % 7 === 0 ? "A" : i % 3 === 0 ? "B" : "C", local: `F-${String(i % areas.length).padStart(3, "0")}`, desativado: false,
      campo: `TAG-${i}`, centroCusto: "", centroTrabalho: "", statusSistema: i % 40 === 0 ? "INAT" : "LIDI", statusUsuario: "", inventario: "",
      superior: raiz ? "" : String(10_000_000 + i - (i % 4)), inativo: false,
    });
  }
  const ordens: Ordem[] = [];
  const situacoes = ["Aberta", "Liberada", "Concluída", "Concluída", "Concluída", "Cancelada"] as const;
  for (let i = 0; i < n.ordens; i++) {
    const e = equipamentos[(i * 7) % equipamentos.length];
    const a = areas[(i * 7) % areas.length];
    const data = HOJE_GRANDE - (i % 400);
    ordens.push({
      ordem: String(4_000_000 + i), tipo: i % 9 === 0 ? "YM11" : i % 3 === 0 ? "YM13" : "YM12", prioridade: String(1 + (i % 4)), texto: `Ordem fictícia ${i}`,
      equipamento: e.equipamento, objeto: e.denominacao, local: i % 50 === 0 ? "" : a.nome, centroTrabalho: "", centroCusto: "", localizacao: a.galpao,
      centro: "", plano: i % 3 === 0 ? `P${i % 500}` : "", statusSistema: i % 5 === 2 ? "LIB" : "ABER", statusUsuario: "", inicio: data, fim: data + 2,
      entrada: data - 1, criadoPor: "", custoReal: (i % 13) * 37.5, custoPlanejado: 0, comPlano: i % 3 === 0, natureza: "Backlog",
      situacao: situacoes[i % situacoes.length], data, atrasada: false, diasEmAberto: null, duracao: 2, equipChave: e.equipamento, setor: "", busca: "", campo: "",
    });
  }
  const operacoes: Operacao[] = [];
  const totalOps = Math.round(n.ordens * n.opsPorOrdem);
  for (let k = 0; k < totalOps; k++) {
    const o = ordens[k % ordens.length];
    operacoes.push({ ordem: o.ordem, operacao: String(10 * (1 + Math.floor(k / ordens.length))).padStart(4, "0"), tipo: o.tipo, centroTrabalho: "",
      equipamento: o.equipamento, objeto: o.objeto, local: o.local, textoOperacao: "", unidade: "H", statusSistema: k % 3 === 0 ? "CONF" : "LIB", horas: 1,
      pessoas: 1, inicio: o.inicio, fimReal: k % 3 === 0 ? o.fim : null, concluida: k % 3 === 0, cancelada: false, setor: "" });
  }
  const notas: Nota[] = [];
  for (let i = 0; i < n.notas; i++) {
    const o = ordens[(i * 13) % ordens.length];
    notas.push({ nota: String(1_000_000 + i), ordem: i % 4 === 0 ? "" : o.ordem, tipoNota: i % 3 === 0 ? "Y1" : "Y2", descricao: `Nota fictícia ${i}`,
      equipamento: o.equipamento, objeto: o.objeto, local: o.local, centroTrabalho: "", localizacao: o.localizacao, notificador: "", criadoPor: "",
      codigoAbc: "", plano: "", inicioAvaria: null, fimAvaria: null, dataNota: o.data, comParada: false, horasParado: 0, comOrdem: i % 4 !== 0,
      data: o.data, dias: null, equipChave: o.equipamento, setor: "", tipoOrdem: "", quebra: i % 3 === 0 });
  }
  const quebras: QuebraPlanta[] = notas.filter((x) => x.quebra).map((x) => ({ equipChave: x.equipChave, data: x.data, horasReparo: 1 + (Number(x.nota) % 5),
    local: x.local, localizacao: x.localizacao, ordem: x.ordem, nota: x.nota, descricao: x.descricao, objeto: x.objeto }));
  return { ordens, notas, operacoes, equipamentos, quebras, hoje: HOJE_GRANDE };
}
