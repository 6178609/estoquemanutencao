"use client";

import { CalendarRange, Download } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";

import { Seletor } from "@/components/Campos";
import { BOTAO_SECUNDARIO } from "@/components/ui";
import { periodoDaVisao, type Periodo } from "@/lib/agendaHh/regras";

import { baixarArquivo } from "./comum";

/** Filtros da sub-aba Manutentores no endereço (mi, mf, mc, mtu, ma): o servidor monta o painel do recorte. */
export function FiltrosManutentores({ periodo, hoje, centros, turnos, areas, atual }: {
  periodo: Periodo; hoje: string; centros: string[]; turnos: string[]; areas: string[];
  atual: { centro: string; turno: string; area: string };
}) {
  const router = useRouter();
  const caminho = usePathname();
  const busca = useSearchParams();
  const [pendente, iniciar] = useTransition();
  const [rascunho, setRascunho] = useState(periodo);
  const [ultimo, setUltimo] = useState(periodo);
  const [erro, setErro] = useState("");
  if (ultimo.ini !== periodo.ini || ultimo.fim !== periodo.fim) { setUltimo(periodo); setRascunho(periodo); }

  const ir = (mudancas: Record<string, string>) => {
    const p = new URLSearchParams(busca.toString());
    for (const [k, v] of Object.entries(mudancas)) if (v) p.set(k, v); else p.delete(k);
    iniciar(() => router.replace(`${caminho}?${p.toString()}`, { scroll: false }));
  };
  const mudarData = (k: "ini" | "fim", v: string) => {
    const novo = { ...rascunho, [k]: v };
    setRascunho(novo);
    if (!novo.ini || !novo.fim) return;
    if (novo.ini > novo.fim) { setErro("A data final deve ser igual ou posterior à data inicial."); return; }
    setErro("");
    ir({ mi: novo.ini, mf: novo.fim });
  };
  const atalho = (modo: "semana" | "mes") => { setErro(""); const p = periodoDaVisao(modo, hoje); ir({ mi: p.ini, mf: p.fim }); };
  const opcoes = (xs: string[]) => Object.fromEntries(xs.map((x) => [x, x]));

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))] lg:items-end" aria-busy={pendente}>
      <fieldset className="min-w-0 sm:col-span-2 lg:col-span-1">
        <legend className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-texto">
          <CalendarRange className="size-4 text-texto-3" aria-hidden />Período
        </legend>
        <div className="flex flex-wrap items-center gap-2">
          <input type="date" value={rascunho.ini} max={rascunho.fim || undefined} onChange={(e) => mudarData("ini", e.target.value)}
            aria-label="Início do período" aria-invalid={erro ? true : undefined}
            className="h-11 min-w-0 flex-1 basis-[140px] rounded-xl border border-borda-forte bg-superficie px-3 text-[15px] focus:border-[var(--acao)]" />
          <span className="text-[13px] text-texto-3" aria-hidden>a</span>
          <input type="date" value={rascunho.fim} min={rascunho.ini || undefined} onChange={(e) => mudarData("fim", e.target.value)}
            aria-label="Fim do período" aria-invalid={erro ? true : undefined}
            className="h-11 min-w-0 flex-1 basis-[140px] rounded-xl border border-borda-forte bg-superficie px-3 text-[15px] focus:border-[var(--acao)]" />
          <button type="button" onClick={() => atalho("semana")} className="h-11 rounded-xl border border-borda px-3 text-[13px] hover:bg-superficie-2">Semana</button>
          <button type="button" onClick={() => atalho("mes")} className="h-11 rounded-xl border border-borda px-3 text-[13px] hover:bg-superficie-2">Mês atual</button>
        </div>
        {erro && <p role="alert" className="mt-1 text-[12px] text-[var(--st-critico)]">{erro}</p>}
      </fieldset>
      <Seletor rotulo="Centro de trabalho" name="manutentores-centro" vazio="Todos os centros" value={atual.centro} opcoes={opcoes(centros)}
        onChange={(e) => ir({ mc: e.target.value })} />
      <Seletor rotulo="Turno" name="manutentores-turno" vazio="Todos os turnos" value={atual.turno} opcoes={opcoes(turnos)}
        onChange={(e) => ir({ mtu: e.target.value })} />
      <Seletor rotulo="Área de atuação" name="manutentores-area" vazio="Todas as áreas" value={atual.area} opcoes={opcoes(areas)}
        onChange={(e) => ir({ ma: e.target.value })} />
    </div>
  );
}

/** Baixa o CSV dos apontamentos da ficha (montado no servidor, células protegidas). */
export function BaixarCsvManutentor({ nome, csv }: { nome: string; csv: string }) {
  return (
    <button type="button" className={BOTAO_SECUNDARIO} onClick={() => baixarArquivo(nome, csv, "text/csv;charset=utf-8")}>
      <Download className="size-4" aria-hidden />Baixar CSV
    </button>
  );
}
