"use client";

import clsx from "clsx";
import { AlertTriangle, CalendarCheck, CalendarDays, Factory, ImageDown, Pencil, Printer, Wrench } from "lucide-react";
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react";

import { Seletor } from "@/components/Campos";
import { Gaveta } from "@/components/Gaveta";
import { BOTAO_SECUNDARIO, Cartao, Kpi, Selo } from "@/components/ui";
import { alertasDoCalendario, resumoAlertasCalendario } from "@/lib/agendaHh/analise";
import { type MaquinaDoDia, type MaquinaNaFaixa, type Raiz, calendarioPorMaquina, faixasDoDia } from "@/lib/agendaHh/maquinas";
import {
  type Alerta, type Periodo, type Programacao, type Tecnico, TURNOS_PROGRAMACAO, comparar, deIso,
  diaDaSemana, formatarData, formatarHoras, formatarMinutos, mesCurto, periodoDaVisao, ROTULO_STATUS,
} from "@/lib/agendaHh/regras";

import { desenharCalendario } from "./calendarioImagem";
import { SeletorPeriodo } from "./Comparativo";
import { baixarArquivo } from "./folhaCanvas";

const SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const SEMANA_LONGA = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
const OPCOES_TURNO: Record<string, string> = { ...Object.fromEntries(TURNOS_PROGRAMACAO.map((t) => [t, t])), "sem turno": "Sem turno" };

/** Status → cor da faixa à esquerda do item (concluída verde, reprogramada laranja, programada azul). */
const BORDA_STATUS: Record<string, string> = {
  concluida: "border-l-[var(--st-bom)]", reprogramada: "border-l-[var(--serie-2)]", programada: "border-l-[var(--serie-1)]",
};

const COR_STATUS = { concluida: "verde", reprogramada: "laranja", programada: "azul" } as const;
const ROTULO_TURNO = (t: string) => t || "Sem turno";

type Aberto = { dia: string; maquina?: string } | null;

/**
 * Calendário da programação por máquina raiz (pedido do usuário, 09/12/2026): no dia aparece só a máquina (raiz da árvore do
 * IH08); tocar nela abre as atividades daquele dia em todos os componentes. Quadros de mesma altura (a do dia mais cheio), com todas as máquinas,
 * divididos ao meio: em cima o 1º turno, embaixo o 2º turno e o Administrativo no meio, pegando os dois.
 */
export function Calendario({ tecnicos, programacoes, hoje, aoAbrir, raizes = {} }: {
  tecnicos: Tecnico[]; programacoes: Programacao[]; hoje: string;
  /** Abre a programação para edição; sem ela, as atividades são só leitura. */
  aoAbrir?: (id: string) => void;
  /** máquina raiz de cada programação (id → raiz), calculada no servidor pelo IH08 */
  raizes?: Record<string, Raiz>;
}) {
  const [periodo, setPeriodo] = useState<Periodo>(() => periodoDaVisao("mes", hoje));
  const [area, setArea] = useState("");
  const [turno, setTurno] = useState("");
  const [soComProgramacao, setSoComProgramacao] = useState(false);
  const [aberto, setAberto] = useState<Aberto>(null);

  const areas = useMemo(() => [...new Set(programacoes.map((p) => p.area).filter(Boolean))].sort(comparar), [programacoes]);
  const areaAtiva = areas.includes(area) ? area : "";
  const filtros = useMemo(() => ({ area: areaAtiva, turno }), [areaAtiva, turno]);
  const cal = useMemo(() => calendarioPorMaquina(programacoes, periodo, filtros, raizes), [programacoes, periodo, filtros, raizes]);
  const alertasDia = useMemo(() => alertasDoCalendario(tecnicos, programacoes, periodo, filtros), [tecnicos, programacoes, periodo, filtros]);
  const resumo = useMemo(() => resumoAlertasCalendario(alertasDia), [alertasDia]);

  const vazios = cal.datas.length ? diaDaSemana(cal.datas[0]) : 0;
  const datas = soComProgramacao ? cal.datas.filter((d) => cal.dias.has(d) || alertasDia.has(d)) : cal.datas;
  const maquinasAbertas = aberto ? (cal.dias.get(aberto.dia) ?? []).filter((m) => !aberto.maquina || m.chave === aberto.maquina) : [];
  const editar = aoAbrir ? (id: string) => { setAberto(null); aoAbrir(id); } : undefined;
  // todas as máquinas aparecem (sem "+N"); a altura das faixas é a do dia mais cheio do período, para os quadros ficarem iguais
  const linhas = useMemo(() => {
    let turnos = 1, adm = 0;
    for (const ms of cal.dias.values()) {
      const f = faixasDoDia(ms);
      turnos = Math.max(turnos, f["1"].length, f["2"].length);
      adm = Math.max(adm, f.adm.length);
    }
    return { turnos, adm };
  }, [cal]);

  // compartilhar com o PCP: a mesma imagem (7 colunas, todas as máquinas) vai para o PNG e para o PDF (impressão)
  const [gerando, setGerando] = useState<"" | "png" | "pdf">("");
  const [erroExport, setErroExport] = useState("");
  const [impressao, setImpressao] = useState("");
  const imgImpressao = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const limpar = () => { document.documentElement.classList.remove("imprimir-calendario"); setImpressao(""); };
    window.addEventListener("afterprint", limpar);
    return () => window.removeEventListener("afterprint", limpar);
  }, []);
  useEffect(() => () => { if (impressao) URL.revokeObjectURL(impressao); }, [impressao]);
  async function gerarImagem() {
    return desenharCalendario({
      datas, dias: cal.dias, alertas: alertasDia, emSequencia: soComProgramacao,
      linhaSelecao: [`Período: ${formatarData(periodo.ini)} a ${formatarData(periodo.fim)}`, `Área: ${areaAtiva || "Todas as áreas"}`,
        `Turno: ${turno ? OPCOES_TURNO[turno] : "Todos os turnos"}`].join("  •  "),
      resumo: { maquinas: cal.maquinas, diasComProgramacao: cal.diasComProgramacao, atividades: cal.total },
    });
  }
  async function exportar(tipo: "png" | "pdf") {
    if (gerando) return;
    setGerando(tipo);
    setErroExport("");
    try {
      const blob = await gerarImagem();
      if (tipo === "png") baixarArquivo(`calendario-paradas-${periodo.ini}-a-${periodo.fim}.png`, blob);
      else {
        const url = URL.createObjectURL(blob);
        setImpressao(url);
        // imprime quando a imagem estiver carregada (o navegador oferece "Salvar como PDF")
        requestAnimationFrame(() => {
          const img = imgImpressao.current;
          const imprimir = () => { document.documentElement.classList.add("imprimir-calendario"); window.print(); };
          if (img?.complete && img.naturalWidth) imprimir(); else img?.addEventListener("load", imprimir, { once: true });
        });
      }
    } catch (e) {
      setErroExport(e instanceof Error && e.message ? e.message : "Não foi possível gerar o arquivo.");
    } finally {
      setGerando("");
    }
  }

  return (
    <div className="space-y-5">
      <style>{"@media print{@page{size:A4 landscape;margin:6mm}"
        + "html.imprimir-calendario body *:not(:has(.folha-calendario)):not(.folha-calendario):not(.folha-calendario *){display:none!important}"
        + "html.imprimir-calendario main,html.imprimir-calendario main *:has(.folha-calendario){padding:0!important;margin:0!important;max-width:none!important}"
        + "html.imprimir-calendario .folha-calendario{display:block!important}"
        + ".folha-calendario img{width:100%;height:auto}}"}</style>
      {/* eslint-disable-next-line @next/next/no-img-element -- imagem gerada no navegador (blob), só para imprimir */}
      {impressao && <div className="folha-calendario hidden" aria-hidden><img ref={imgImpressao} src={impressao} alt="" /></div>}
      <Cartao className="p-4 sm:p-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)] lg:items-end">
          <SeletorPeriodo periodo={periodo} aoMudar={setPeriodo} hoje={hoje} rotulo="calendario" />
          <Seletor rotulo="Área de atuação" name="calendario-area" vazio="Todas as áreas" value={areaAtiva}
            opcoes={Object.fromEntries(areas.map((a) => [a, a]))} onChange={(e) => setArea(e.target.value)} />
          <Seletor rotulo="Turno da programação" name="calendario-turno" vazio="Todos os turnos" value={turno} opcoes={OPCOES_TURNO}
            onChange={(e) => setTurno(e.target.value)} />
        </div>
        <label className="mt-3 inline-flex min-h-11 cursor-pointer items-center gap-2 text-[13.5px] text-texto-2">
          <input type="checkbox" checked={soComProgramacao} onChange={(e) => setSoComProgramacao(e.target.checked)} className="size-4 accent-[var(--acao)]" />
          Mostrar só os dias com programação
        </label>
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-borda pt-3">
          <span className="mr-1 text-[13px] font-medium text-texto-2">Compartilhar com o PCP:</span>
          <button type="button" onClick={() => exportar("png")} disabled={!!gerando || !datas.length} aria-busy={gerando === "png"}
            className={`${BOTAO_SECUNDARIO} disabled:cursor-not-allowed disabled:opacity-60`}>
            <ImageDown className="size-4" aria-hidden />{gerando === "png" ? "Preparando imagem…" : "Baixar imagem PNG"}
          </button>
          <button type="button" onClick={() => exportar("pdf")} disabled={!!gerando || !datas.length} aria-busy={gerando === "pdf"}
            className={`${BOTAO_SECUNDARIO} disabled:cursor-not-allowed disabled:opacity-60`}>
            <Printer className="size-4" aria-hidden />{gerando === "pdf" ? "Preparando PDF…" : "Gerar PDF / imprimir"}
          </button>
          {erroExport && <span role="alert" className="text-[13px] text-[var(--selo-critico-texto)]">{erroExport}</span>}
        </div>
      </Cartao>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi rotulo="Dias no período" valor={String(cal.datas.length)} icone={CalendarDays} tom="azul" />
        <Kpi rotulo="Dias com programação" valor={String(cal.diasComProgramacao)} icone={CalendarCheck} tom="verde" />
        <Kpi rotulo="Máquinas programadas" valor={String(cal.maquinas)} icone={Factory} tom="laranja"
          dica="Máquinas raiz (IH08, pelo equipamento superior) com alguma atividade no período" />
        <Kpi rotulo="Dias com alerta" valor={String(resumo.dias)} icone={AlertTriangle} tom="vermelho"
          status={resumo.dias ? { cor: "vermelho", texto: "Rever programação" } : { cor: "verde", texto: "Sem alertas" }}
          detalhe={resumo.dias ? `${resumo.sobrecarga} acima da jornada · ${resumo.foraDoDia} em dia sem expediente` : undefined}
          dica="Técnico com mais horas programadas do que as do dia, ou programado em fim de semana, férias ou folga. Concluídas não contam." />
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[12px] text-texto-2" aria-label="Legenda do calendário">
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-1 rounded-full bg-[var(--serie-1)]" />Programada</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-1 rounded-full bg-[var(--serie-2)]" />Reprogramada</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-1 rounded-full bg-[var(--st-bom)]" />Concluída</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded-[3px] border-2 border-[var(--st-critico)]" />Dia com alerta</span>
        <span className="text-texto-3">Toque na máquina para ver as atividades do dia.</span>
      </div>

      <section aria-label="Calendário de programação" className="rounded-cartao border border-borda bg-superficie p-2 sm:p-3">
        <div className={clsx("mb-2 hidden grid-cols-7 gap-2 text-center text-[12px] font-medium text-texto-3", !soComProgramacao && "lg:grid")} aria-hidden>
          {SEMANA.map((d) => <span key={d}>{d}</span>)}
        </div>
        <ol className={clsx("grid grid-cols-1 gap-2 sm:grid-cols-2", !soComProgramacao && "lg:grid-cols-7")}>
          {!soComProgramacao && Array.from({ length: vazios }, (_, i) => <li key={`v${i}`} aria-hidden className="hidden lg:block" />)}
          {datas.map((d) => (
            <Dia key={d} data={d} hoje={hoje} linhas={linhas} maquinas={cal.dias.get(d) ?? []} alertas={alertasDia.get(d) ?? []}
              aoAbrirMaquina={(chave) => setAberto({ dia: d, maquina: chave })} aoAbrirDia={() => setAberto({ dia: d })} />
          ))}
        </ol>
        {!cal.total && (
          <div className="px-4 py-6 text-center">
            <h3 className="font-display text-[15px] font-medium">Nenhuma programação no período</h3>
            <p className="mt-1 text-[13px] text-texto-3">As datas continuam visíveis para facilitar o planejamento.</p>
          </div>
        )}
      </section>

      <Gaveta aberta={!!aberto} aoFechar={() => setAberto(null)}
        titulo={aberto?.maquina ? (maquinasAbertas[0]?.nome ?? "Máquina") : aberto ? `Programação de ${formatarData(aberto.dia)}` : ""}
        subtitulo={aberto ? (aberto.maquina
          ? `${formatarData(aberto.dia)} · ${maquinasAbertas[0]?.atividades.length ?? 0} atividade(s) · ${formatarMinutos(maquinasAbertas[0]?.minutos ?? 0)}`
          : `${maquinasAbertas.length} máquina(s) · ${formatarMinutos(maquinasAbertas.reduce((s, m) => s + m.minutos, 0))}`) : undefined}>
        {aberto && (
          <div className="space-y-5">
            <AlertasDoDia alertas={(alertasDia.get(aberto.dia) ?? []).filter((a) => !aberto.maquina
              || maquinasAbertas.some((m) => m.tecnicos.some((t) => t.toLocaleLowerCase("pt-BR") === a.nome.toLocaleLowerCase("pt-BR"))))} />
            {maquinasAbertas.map((m) => <DetalheMaquina key={m.chave} maquina={m} comTitulo={!aberto.maquina} aoEditar={editar} />)}
            {!maquinasAbertas.length && <p className="text-[13.5px] text-texto-3">Sem programação neste dia.</p>}
          </div>
        )}
      </Gaveta>
    </div>
  );
}

function Dia({ data, hoje, linhas, maquinas, alertas, aoAbrirMaquina, aoAbrirDia }: {
  data: string; hoje: string; linhas: { turnos: number; adm: number }; maquinas: MaquinaDoDia[]; alertas: Alerta[]; aoAbrirMaquina: (chave: string) => void; aoAbrirDia: () => void;
}) {
  const w = diaDaSemana(data);
  const fimDeSemana = w === 0 || w === 6;
  const ehHoje = data === hoje;
  const total = maquinas.reduce((s, m) => s + m.minutos, 0);
  const nomesAlerta = new Set(alertas.map((a) => a.nome.toLocaleLowerCase("pt-BR")));
  const faixas = faixasDoDia(maquinas);
  const chip = { nomesAlerta, aoAbrirMaquina };
  return (
    <li aria-current={ehHoje ? "date" : undefined}
      className={clsx("flex min-h-[4.5rem] min-w-0 flex-col rounded-xl border p-2",
        // destaque por anel (não muda a altura do quadro)
        alertas.length ? "border-[var(--st-critico)] ring-1 ring-inset ring-[var(--st-critico)]" : ehHoje ? "border-[var(--acao)] ring-1 ring-inset ring-[var(--acao)]" : "border-borda",
        fimDeSemana && !maquinas.length ? "bg-superficie-2" : "bg-superficie")}>
      <div className="flex items-center justify-between gap-1">
        <button type="button" onClick={aoAbrirDia} disabled={!maquinas.length && !alertas.length}
          className="-m-1 flex min-h-11 items-baseline gap-1.5 rounded-md p-1 text-left transition enabled:hover:bg-superficie-2 sm:min-h-8"
          aria-label={`${SEMANA_LONGA[w]}, ${deIso(data)?.getUTCDate()} de ${mesCurto(data)}${ehHoje ? ", hoje" : ""}: ver o dia`}>
          <strong className="num font-display text-[18px] leading-none">{deIso(data)?.getUTCDate()}</strong>
          <span className={clsx("text-[12px] text-texto-3", deIso(data)?.getUTCDate() !== 1 && "lg:hidden")}>{mesCurto(data)}</span>
          <span className={clsx("text-[12px] text-texto-3", !fimDeSemana && "lg:hidden")}>· {SEMANA[w]}</span>
        </button>
        <span className="flex items-center gap-1">
          {alertas.length > 0 && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-[var(--selo-critico-fundo)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--selo-critico-texto)]"
              title={alertas.map((a) => `${a.nome}: ${a.motivo === "sobrecarga" ? "acima da jornada" : `em ${a.motivo}`}`).join(" • ")}>
              <AlertTriangle className="size-3" aria-hidden />{alertas.length}<span className="sr-only"> alerta(s)</span>
            </span>
          )}
          {total > 0 && <span className="num whitespace-nowrap text-[11px] text-texto-3" title="Tempo programado no dia">{formatarMinutos(total)}</span>}
        </span>
      </div>

      {!maquinas.length ? <span className="mt-1.5 text-[12px] text-texto-4">Sem programação</span> : (
        // metade de cima = 1º turno, de baixo = 2º turno; o Administrativo fica no meio, sobre a linha, pegando os dois
        <div className="relative mt-1 grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-y-1">
          <span aria-hidden className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-borda-forte" />
          <Faixa rotulo="1º turno" itens={faixas["1"]} linhas={linhas.turnos} {...chip} />
          {linhas.adm > 0 ? <Faixa rotulo="Administrativo" itens={faixas.adm} linhas={linhas.adm} adm {...chip} /> : <span />}
          <Faixa rotulo="2º turno" itens={faixas["2"]} linhas={linhas.turnos} {...chip} />
        </div>
      )}
    </li>
  );
}

/**
 * Uma faixa do quadro do dia (turno) com TODAS as máquinas raiz que param nela (pedido do usuário, 09/12/2026: o PCP precisa ver todas as máquinas que vão parar, sem resumo "+N").
 * `linhas` = o maior número de máquinas da faixa no período: a altura mínima é a mesma em todos os dias (quadros iguais).
 */
function Faixa({ rotulo, itens, linhas, adm, nomesAlerta, aoAbrirMaquina }: {
  rotulo: string; itens: MaquinaNaFaixa[]; linhas: number; adm?: boolean; nomesAlerta: Set<string>;
  aoAbrirMaquina: (chave: string) => void;
}) {
  const altura = `calc(${adm ? 0 : 1}rem + ${linhas} * 2.375rem)`;
  return (
    <div className={clsx("relative flex flex-col gap-0.5 sm:min-h-[var(--altura-faixa)]", adm && "z-[1]")} role="group" aria-label={rotulo}
      style={{ "--altura-faixa": altura } as CSSProperties}>
      {!adm && <span className="text-[10.5px] font-semibold uppercase leading-4 tracking-[0.05em] text-texto-3">{rotulo}</span>}
      {itens.map((m) => (
        <button key={m.chave} type="button" onClick={() => aoAbrirMaquina(m.chave)}
          title={`${m.nome} — ${rotulo}: ${m.atividades} atividade(s), ${formatarMinutos(m.minutos)}`}
          className={clsx("flex min-h-11 w-full min-w-0 shrink-0 items-center gap-1 rounded-md border border-l-4 px-1.5 text-left transition hover:border-borda-forte sm:min-h-[2.25rem]",
            BORDA_STATUS[m.status] ?? "border-l-[var(--texto-4)]", adm ? "border-dashed border-borda-forte" : "border-borda",
            m.tecnicos.some((t) => nomesAlerta.has(t.toLocaleLowerCase("pt-BR"))) ? "bg-[var(--selo-critico-fundo)]" : adm ? "bg-superficie" : "bg-superficie-2")}>
          {adm && <span className="shrink-0 rounded bg-superficie-2 px-1 text-[9.5px] font-semibold uppercase text-texto-3" title="Administrativo (pega os dois turnos)">ADM</span>}
          <span className="min-w-0 flex-1 py-0.5 text-[11.5px] font-semibold leading-tight text-texto line-clamp-2 break-words">{m.nome}</span>
          {/* na grade de 7 colunas o nome tem prioridade; o tempo fica na dica e na gaveta */}
          <span className="num shrink-0 text-[10.5px] text-texto-3 lg:hidden">{formatarMinutos(m.minutos)}</span>
        </button>
      ))}
      {!itens.length && !adm && <span className="text-[11px] leading-4 text-texto-4">—</span>}
    </div>
  );
}

function AlertasDoDia({ alertas }: { alertas: Alerta[] }) {
  if (!alertas.length) return null;
  return (
    <div className="rounded-xl border border-[var(--st-critico)] bg-[var(--selo-critico-fundo)] p-3">
      <div className="mb-1 flex items-center gap-1.5 text-[13px] font-semibold text-[var(--selo-critico-texto)]">
        <AlertTriangle className="size-4" aria-hidden />Alertas do dia
      </div>
      <ul className="space-y-0.5 text-[12.5px] leading-snug text-[var(--selo-critico-texto)]">
        {alertas.map((a) => (
          <li key={`${a.tecnicoId}-${a.motivo}`}>
            <b className="font-semibold">{a.nome}</b>:{" "}
            {a.motivo === "sobrecarga" ? `${formatarHoras(a.programado)} programadas / ${formatarHoras(a.disponivel)} no dia`
              : `${formatarHoras(a.programado)} em dia de ${a.motivo}`}
          </li>
        ))}
      </ul>
    </div>
  );
}

function DetalheMaquina({ maquina, comTitulo, aoEditar }: { maquina: MaquinaDoDia; comTitulo: boolean; aoEditar?: (id: string) => void }) {
  const turnos = [...new Set(maquina.atividades.map((a) => a.turno || ""))];
  return (
    <section className="space-y-3">
      {comTitulo && (
        <h3 className="flex items-baseline justify-between gap-2 border-b border-borda pb-1.5">
          <span className="font-display text-[15px] font-semibold">{maquina.nome}{maquina.codigo && <span className="num ml-1.5 text-[12px] font-normal text-texto-3">{maquina.codigo}</span>}</span>
          <span className="num shrink-0 text-[12px] text-texto-3">{maquina.atividades.length} ativ. · {formatarMinutos(maquina.minutos)}</span>
        </h3>
      )}
      {!comTitulo && maquina.codigo && <p className="num text-[12px] text-texto-3">Máquina {maquina.codigo} · técnicos: {maquina.tecnicos.join(", ") || "—"}</p>}
      {turnos.map((t) => (
        <div key={t || "sem"}>
          <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-texto-3">{ROTULO_TURNO(t)}</div>
          <ul className="space-y-1.5">
            {maquina.atividades.filter((a) => (a.turno || "") === t).map((a) => <Atividade key={a.id} a={a} aoEditar={aoEditar} />)}
          </ul>
        </div>
      ))}
    </section>
  );
}

function Atividade({ a, aoEditar }: { a: Programacao; aoEditar?: (id: string) => void }) {
  return (
    <li className={clsx("rounded-lg border border-l-4 border-borda bg-superficie-2 px-3 py-2", BORDA_STATUS[a.status] ?? "border-l-[var(--texto-4)]")}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-1.5">
            <Wrench className="size-3.5 shrink-0 text-texto-3" aria-hidden />
            <strong className="min-w-0 break-words text-[13px] font-semibold text-texto">{a.equipamento || "Sem equipamento"}</strong>
          </div>
          <p className="mt-0.5 break-words text-[12.5px] text-texto-2">{a.descricao || "—"}</p>
          <p className="mt-0.5 text-[12px] text-texto-3">
            <span className="num">Ordem {a.ordem || "—"}</span>{a.tipoOrdem && <> · {a.tipoOrdem}</>} · {a.tecnicoNome || "Sem técnico"} · <span className="num">{formatarMinutos(a.minutos)}</span>
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <Selo cor={COR_STATUS[a.status] ?? "cinza"}>{ROTULO_STATUS[a.status]}</Selo>
          {aoEditar && (
            <button type="button" onClick={() => aoEditar(a.id)} aria-label={`Editar a programação da ordem ${a.ordem || "sem número"}`}
              className="inline-flex min-h-11 items-center gap-1 rounded-md border border-borda bg-superficie px-2.5 sm:min-h-9 text-[12px] font-medium transition hover:border-borda-forte">
              <Pencil className="size-3.5" aria-hidden />Editar
            </button>
          )}
        </div>
      </div>
    </li>
  );
}
