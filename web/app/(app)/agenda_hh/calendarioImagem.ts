import { type Faixa, type MaquinaDoDia, type MaquinaNaFaixa, faixasDoDia } from "@/lib/agendaHh/maquinas";
import { type Alerta, deIso, diaDaSemana, formatarData, formatarMinutos } from "@/lib/agendaHh/regras";

import { COR, FONTE, cabecalhoDaMarca, escrever, quebrarTexto } from "./folhaCanvas";

/**
 * Calendário de paradas em imagem (pedido do usuário, 09/12/2026: compartilhar com o PCP). Desenhado num canvas, sempre
 * em 7 colunas, independente da tela: cada dia com todas as máquinas raiz, em cima o 1º turno, no meio o Administrativo
 * e embaixo o 2º turno. A mesma imagem vai para o PDF (impressão).
 */

const L = 2200, M = 46, GAP = 10;
const SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const COR_STATUS: Record<string, string> = { programada: "#006CB4", reprogramada: "#F07818", concluida: "#009C48" };
const VERMELHO = "#C8102E", FUNDO_ALERTA = "#FCE8EA";
const ROTULOS: Record<Faixa, string> = { "1": "1º TURNO", adm: "ADMINISTRATIVO", "2": "2º TURNO" };
const CAB_DIA = 40, ROTULO = 22, LINHA = 19, PAD_CHIP = 8, ESPACO = 5;

interface Chip { m: MaquinaNaFaixa; nome: string[]; altura: number }
interface Celula { data: string | null; faixas: Record<Faixa, Chip[]>; alertas: Alerta[]; minutos: number }

const alturaFaixa = (chips: Chip[], comRotulo: boolean) =>
  (comRotulo ? ROTULO : 0) + (chips.length ? chips.reduce((s, c) => s + c.altura + ESPACO, 0) : LINHA + ESPACO);

export async function desenharCalendario({ datas, dias, alertas, linhaSelecao, resumo, emSequencia }: {
  datas: string[]; dias: Map<string, MaquinaDoDia[]>; alertas: Map<string, Alerta[]>; linhaSelecao: string;
  resumo: { maquinas: number; diasComProgramacao: number; atividades: number };
  /** só os dias com programação: em sequência, sem as colunas da semana */
  emSequencia: boolean;
}): Promise<HTMLCanvasElement> {
  // só os dias com programação e menos de 7: os dias ocupam a largura toda (folha deitada bem aproveitada)
  const COLS = emSequencia ? Math.max(1, Math.min(7, datas.length)) : 7;
  const CW = (L - 2 * M - GAP * (COLS - 1)) / COLS;
  const canvas = document.createElement("canvas");
  canvas.width = L;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Este navegador não conseguiu criar a imagem.");

  // células em linhas de 7 (na grade da semana, com vazios antes do 1º dia)
  ctx.font = `700 15px ${FONTE}`;
  const celula = (d: string | null): Celula => {
    const f = faixasDoDia(d ? dias.get(d) ?? [] : []);
    const chips = (xs: MaquinaNaFaixa[]) => xs.map((m) => {
      const nome = quebrarTexto(ctx, m.nome, CW - 2 * PAD_CHIP - 70);
      return { m, nome, altura: nome.length * LINHA + 2 * PAD_CHIP - 4 };
    });
    return { data: d, faixas: { "1": chips(f["1"]), adm: chips(f.adm), "2": chips(f["2"]) }, alertas: d ? alertas.get(d) ?? [] : [],
      minutos: d ? (dias.get(d) ?? []).reduce((s, m) => s + m.minutos, 0) : 0 };
  };
  const lista: (string | null)[] = emSequencia ? datas : [...Array.from({ length: datas.length ? diaDaSemana(datas[0]) : 0 }, () => null), ...datas];
  const linhas: Celula[][] = [];
  for (let i = 0; i < lista.length; i += COLS) linhas.push(lista.slice(i, i + COLS).map(celula));
  // na mesma semana, as faixas têm a mesma altura (a linha do meio fica alinhada)
  const medidas = linhas.map((cs) => {
    const comProg = cs.filter((c) => c.data && dias.get(c.data)?.length);
    const f1 = Math.max(ROTULO + LINHA, ...comProg.map((c) => alturaFaixa(c.faixas["1"], true)));
    const f2 = Math.max(ROTULO + LINHA, ...comProg.map((c) => alturaFaixa(c.faixas["2"], true)));
    const adm = Math.max(0, ...comProg.map((c) => (c.faixas.adm.length ? alturaFaixa(c.faixas.adm, true) : 0)));
    const meio = Math.max(f1, f2);
    return { meio, adm, altura: CAB_DIA + meio + adm + meio + 16 };
  });

  const topoGrade = 250;
  const cabSemana = emSequencia ? 0 : 34;
  const altura = topoGrade + cabSemana + medidas.reduce((s, m) => s + m.altura + GAP, 0) + 40;
  if (altura > 16_000) throw new Error("A imagem ficou muito alta. Escolha um período menor e exporte novamente.");
  canvas.height = altura;

  ctx.textBaseline = "top";
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, L, altura);
  await cabecalhoDaMarca(ctx, L);
  escrever(ctx, ["PCM · PROGRAMAÇÃO DE MANUTENÇÃO"], 300, 27, 22, COR.apoio, `700 16px ${FONTE}`);
  escrever(ctx, ["Calendário de paradas — máquinas programadas"], 300, 53, 36, COR.titulo, `700 32px ${FONTE}`);
  ctx.fillStyle = COR.borda;
  ctx.fillRect(M, 104, L - 2 * M, 1);
  escrever(ctx, [linhaSelecao], M, 120, 24, COR.apoio, `600 19px ${FONTE}`);
  escrever(ctx, [`${resumo.maquinas} ${resumo.maquinas === 1 ? "máquina" : "máquinas"}  ·  ${resumo.diasComProgramacao} ${resumo.diasComProgramacao === 1 ? "dia" : "dias"} com programação  ·  ${resumo.atividades} ${resumo.atividades === 1 ? "atividade" : "atividades"}`],
    M, 152, 24, COR.titulo, `700 19px ${FONTE}`);
  // legenda
  let lx = M;
  const legenda: [string, string][] = [["Programada", COR_STATUS.programada], ["Reprogramada", COR_STATUS.reprogramada], ["Concluída", COR_STATUS.concluida]];
  ctx.font = `15px ${FONTE}`;
  for (const [t, c] of legenda) {
    ctx.fillStyle = c; ctx.fillRect(lx, 194, 5, 18);
    escrever(ctx, [t], lx + 12, 195, 18, COR.apoio, `15px ${FONTE}`);
    lx += 24 + ctx.measureText(t).width + 18;
  }
  ctx.strokeStyle = VERMELHO; ctx.lineWidth = 2; ctx.strokeRect(lx, 195, 16, 16);
  escrever(ctx, ["Dia com alerta (técnico acima da jornada ou em dia sem expediente)"], lx + 24, 195, 18, COR.apoio, `15px ${FONTE}`);
  escrever(ctx, ["Cada dia: 1º turno em cima, 2º turno embaixo e o Administrativo no meio (pega os dois turnos)."], M, 222, 18, COR.fraco, `14px ${FONTE}`);

  let y = topoGrade;
  if (!emSequencia) {
    SEMANA.forEach((d, i) => {
      ctx.textAlign = "center";
      escrever(ctx, [d.toLocaleUpperCase("pt-BR")], M + i * (CW + GAP) + CW / 2, y + 6, 18, COR.fraco, `700 14px ${FONTE}`);
      ctx.textAlign = "left";
    });
    y += cabSemana;
  }

  linhas.forEach((cs, li) => {
    const md = medidas[li];
    cs.forEach((c, ci) => {
      if (!c.data) return;
      const x = M + ci * (CW + GAP), w = CW, h = md.altura;
      const w0 = diaDaSemana(c.data);
      const temProg = !!dias.get(c.data)?.length;
      ctx.fillStyle = !temProg && (w0 === 0 || w0 === 6) ? "#F4F6F5" : "#FFFFFF";
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = c.alertas.length ? VERMELHO : COR.borda;
      ctx.lineWidth = c.alertas.length ? 2.5 : 1;
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
      // cabeçalho do dia
      const dia = deIso(c.data)?.getUTCDate() ?? "";
      escrever(ctx, [String(dia)], x + 12, y + 10, 26, COR.titulo, `700 24px ${FONTE}`);
      ctx.font = `700 24px ${FONTE}`;
      const largDia = ctx.measureText(String(dia)).width;
      escrever(ctx, [emSequencia ? `${SEMANA[w0]} · ${formatarData(c.data)}` : SEMANA[w0]], x + 18 + largDia, y + 17, 16, COR.fraco, `14px ${FONTE}`);
      ctx.textAlign = "right";
      let rx = x + w - 12;
      if (c.minutos) { escrever(ctx, [formatarMinutos(c.minutos)], rx, y + 15, 18, COR.apoio, `600 15px ${FONTE}`); ctx.font = `600 15px ${FONTE}`; rx -= ctx.measureText(formatarMinutos(c.minutos)).width + 10; }
      if (c.alertas.length) escrever(ctx, [`⚠ ${c.alertas.length}`], rx, y + 15, 18, VERMELHO, `700 15px ${FONTE}`);
      ctx.textAlign = "left";
      if (!temProg) { escrever(ctx, ["Sem programação"], x + 12, y + CAB_DIA + 6, 18, "#9A9C9E", `14px ${FONTE}`); return; }

      const nomesAlerta = new Set(c.alertas.map((a) => a.nome.toLocaleLowerCase("pt-BR")));
      const topo = y + CAB_DIA, linhaMeio = topo + md.meio + md.adm / 2;
      // linha tracejada no meio
      ctx.save(); ctx.setLineDash([6, 5]); ctx.strokeStyle = "#B9C0BB"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x + 10, linhaMeio); ctx.lineTo(x + w - 10, linhaMeio); ctx.stroke(); ctx.restore();
      const faixa = (f: Faixa, fy: number) => {
        const chips = c.faixas[f];
        if (f === "adm" && !chips.length) return;
        escrever(ctx, [ROTULOS[f]], x + 12, fy, 16, COR.fraco, `700 12px ${FONTE}`);
        let cy = fy + ROTULO;
        if (!chips.length) { escrever(ctx, ["—"], x + 12, cy, 18, "#9A9C9E", `14px ${FONTE}`); return; }
        for (const ch of chips) {
          const alerta = ch.m.tecnicos.some((t) => nomesAlerta.has(t.toLocaleLowerCase("pt-BR")));
          ctx.fillStyle = alerta ? FUNDO_ALERTA : f === "adm" ? "#FFFFFF" : "#F1F4F2";
          ctx.fillRect(x + 10, cy, w - 20, ch.altura);
          if (f === "adm") { ctx.save(); ctx.setLineDash([4, 3]); ctx.strokeStyle = "#B9C0BB"; ctx.strokeRect(x + 10.5, cy + 0.5, w - 21, ch.altura - 1); ctx.restore(); }
          ctx.fillStyle = COR_STATUS[ch.m.status] ?? "#9A9C9E";
          ctx.fillRect(x + 10, cy, 5, ch.altura);
          escrever(ctx, ch.nome, x + 10 + PAD_CHIP + 4, cy + PAD_CHIP - 2, LINHA, COR.titulo, `700 15px ${FONTE}`);
          ctx.textAlign = "right";
          escrever(ctx, [formatarMinutos(ch.m.minutos)], x + w - 10 - PAD_CHIP, cy + PAD_CHIP - 1, LINHA, COR.apoio, `13px ${FONTE}`);
          ctx.textAlign = "left";
          cy += ch.altura + ESPACO;
        }
      };
      faixa("1", topo);
      if (md.adm) {
        // o Administrativo fica centrado na linha do meio, com fundo para cobrir o tracejado
        ctx.fillStyle = "#FFFFFF";
        faixa("adm", topo + md.meio);
      }
      faixa("2", topo + md.meio + md.adm);
    });
    y += md.altura + GAP;
  });

  escrever(ctx, [`Gerado em ${new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} · PCM em Ação`], M, altura - 30, 18, COR.fraco, `13px ${FONTE}`);
  return canvas;
}

export async function pngDoCanvas(canvas: HTMLCanvasElement): Promise<Blob> {
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/png"));
  if (!blob) throw new Error("Não foi possível finalizar a imagem. Reduza o período e tente novamente.");
  return blob;
}
