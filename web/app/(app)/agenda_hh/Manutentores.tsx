import clsx from "clsx";
import { AlertTriangle, ArrowLeft, ClipboardList, Clock, Gauge, Hammer, UserX, Wrench } from "lucide-react";
import Link from "next/link";

import { Aviso } from "@/components/PaginaWcm";
import { Barras, Colunas, Grafico, Partes, type Cor } from "@/components/graficos";
import { Cartao, Kpi, Selo } from "@/components/ui";
import {
  CLASSES_HH, ROTULO_ALERTA, csvApontamentos, fichaManutentor, painelManutentores, type Apontamento, type ClasseHh, type LinhaManutentor,
} from "@/lib/agendaHh/manutentores";
import {
  comparar, formatarData, formatarDataCurta, formatarHoras, formatarPct, periodoDaVisao, type Periodo, type Programacao, type Tecnico,
} from "@/lib/agendaHh/regras";

import { param } from "../execucao/_ui/memo";
import { Avatar } from "./comum";
import { BaixarCsvManutentor, FiltrosManutentores } from "./ManutentoresControles";

type Params = Record<string, string | string[] | undefined>;

const COR_CLASSE: Record<ClasseHh, Cor> = { Preventiva: "serie-1", Corretiva: "serie-2", Quebra: "st-critico", Outros: "neutro" };
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DIAS = 366;
const MAX_LINHAS = 300;

/** Período do endereço (mi/mf); inválido ou maior que um ano = mês atual. */
export function periodoDosParams(params: Params, hoje: string): Periodo {
  const ini = param(params, "mi"), fim = param(params, "mf");
  if (ISO.test(ini) && ISO.test(fim) && ini <= fim && (Date.parse(fim) - Date.parse(ini)) / 86_400_000 < MAX_DIAS) return { ini, fim };
  return periodoDaVisao("mes", hoje);
}

const pct = (v: number | null) => (v == null ? "—" : formatarPct(v * 100));
const corUtil = (v: number | null): "verde" | "amarelo" | "vermelho" | "cinza" =>
  v == null ? "cinza" : v >= 0.85 && v <= 1.05 ? "verde" : v >= 0.6 && v <= 1.2 ? "amarelo" : "vermelho";

function hrefCom(params: Params, mudancas: Record<string, string>) {
  const p = new URLSearchParams(Object.entries(params).flatMap(([k, v]) => (v == null ? [] : (Array.isArray(v) ? v : [v]).map((x) => [k, x]))));
  for (const [k, v] of Object.entries(mudancas)) if (v) p.set(k, v); else p.delete(k);
  return `?${p.toString()}`;
}

export function Manutentores({ tecnicos, programacoes, apontamentos, ultimoDia, atualizado, carregada, hoje, params }: {
  tecnicos: Tecnico[]; programacoes: Programacao[]; apontamentos: Apontamento[]; ultimoDia: string | null; atualizado: string | null;
  carregada: boolean; hoje: string; params: Params;
}) {
  const periodo = periodoDosParams(params, hoje);
  // dia sem apontamento só é cobrado até ontem e até o último dia que a IW47 traz
  const ontem = new Date(Date.parse(hoje) - 86_400_000).toISOString().slice(0, 10);
  const ate = ultimoDia && ultimoDia < ontem ? ultimoDia : ultimoDia ? ontem : null;
  const lista = (k: "centro" | "turno" | "area") => [...new Set(tecnicos.map((t) => t[k]).filter(Boolean))].sort(comparar);
  const valido = (v: string, xs: string[]) => (xs.includes(v) ? v : "");
  const centros = lista("centro"), turnos = lista("turno"), areas = lista("area");
  const filtros = { centro: valido(param(params, "mc"), centros), turno: valido(param(params, "mtu"), turnos), area: valido(param(params, "ma"), areas) };
  const tecnico = tecnicos.find((t) => t.id === param(params, "mt"));

  return (
    <div className="space-y-5">
      <Cartao className="p-4 sm:p-5">
        <FiltrosManutentores periodo={periodo} hoje={hoje} centros={centros} turnos={turnos} areas={areas} atual={filtros} />
        <p className="mt-3 text-[12.5px] text-texto-3">
          Apontamentos da IW47 cruzados com o cadastro pelo Nº pessoal{atualizado ? ` · base de ${formatarData(atualizado.slice(0, 10))}` : ""}
          {ultimoDia ? ` · último apontamento em ${formatarData(ultimoDia)}` : ""}.
        </p>
      </Cartao>
      {!carregada && <Aviso>A IW47 ainda não foi enviada em Fontes de dados: sem ela não há horas apontadas.</Aviso>}
      {!tecnicos.length && <Aviso tom="azul">Nenhum técnico cadastrado: cadastre a equipe em Horas disponíveis ou na sub-aba Equipe.</Aviso>}
      {tecnico
        ? <FichaTecnico t={tecnico} apontamentos={apontamentos} programacoes={programacoes} periodo={periodo} ate={ate} params={params} />
        : <Painel tecnicos={tecnicos} apontamentos={apontamentos} programacoes={programacoes} periodo={periodo} ate={ate} filtros={filtros} params={params} />}
    </div>
  );
}

function BarraClasses({ l }: { l: Pick<LinhaManutentor, "porClasse" | "apontado"> }) {
  const total = CLASSES_HH.reduce((s, c) => s + Math.max(0, l.porClasse[c]), 0);
  if (total <= 0) return <span className="text-texto-4">—</span>;
  const titulo = CLASSES_HH.filter((c) => l.porClasse[c] > 0).map((c) => `${c}: ${formatarPct((l.porClasse[c] / total) * 100)}`).join(" · ");
  return (
    <span className="flex h-2.5 w-28 overflow-hidden rounded-full bg-superficie-3" title={titulo} role="img" aria-label={titulo}>
      {CLASSES_HH.map((c) => l.porClasse[c] > 0 && (
        <span key={c} style={{ width: `${(l.porClasse[c] / total) * 100}%`, background: `var(--${COR_CLASSE[c] === "neutro" ? "texto-4" : COR_CLASSE[c]})` }} />
      ))}
    </span>
  );
}

function Painel({ tecnicos, apontamentos, programacoes, periodo, ate, filtros, params }: {
  tecnicos: Tecnico[]; apontamentos: Apontamento[]; programacoes: Programacao[]; periodo: Periodo; ate: string | null;
  filtros: { centro: string; turno: string; area: string }; params: Params;
}) {
  const r = painelManutentores(tecnicos, apontamentos, programacoes, periodo, ate, filtros);
  const t = r.totais;
  const totalClasses = CLASSES_HH.reduce((s, c) => s + Math.max(0, t.porClasse[c]), 0);
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Kpi rotulo="HH disponíveis" valor={formatarHoras(t.disponivel)} icone={Clock} tom="azul" dica="Dias úteis × jornada − férias, folgas e ausências." />
        <Kpi rotulo="HH apontadas (IW47)" valor={formatarHoras(t.apontado)} icone={Wrench} tom="verde" dica="Soma das horas da IW47 no período, com os estornos abatidos." />
        <Kpi rotulo="Utilização" valor={pct(t.utilizacao)} icone={Gauge} tom="ciano" dica="HH apontadas ÷ HH disponíveis." />
        <Kpi rotulo="HH programadas" valor={formatarHoras(t.programado)} icone={ClipboardList} tom="laranja" dica="Programação do Controle de HH no período." />
        <Kpi rotulo="Alertas" valor={String(t.alertas)} icone={AlertTriangle} tom={t.alertas ? "vermelho" : "neutro"}
          detalhe={`${r.semCadastro.length} na IW47 sem cadastro`} dica="Dia útil sem apontamento, mais horas que a jornada ou apontamento em férias/ausência." />
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Grafico titulo="HH apontadas por manutentor" subtitulo="Horas líquidas da IW47 no período, por tipo de ordem">
          {r.linhas.some((l) => l.apontado > 0)
            ? <Barras formato="h" itens={r.linhas.filter((l) => l.apontado > 0).slice(0, 15).map((l) => ({
                rotulo: l.tecnico.nome, valor: l.apontado, href: hrefCom(params, { mt: l.tecnico.id }),
                detalhe: `${pct(l.utilizacao)} de utilização`,
                partes: CLASSES_HH.filter((c) => l.porClasse[c] > 0).map((c) => ({ nome: c, valor: l.porClasse[c], cor: COR_CLASSE[c] })),
              }))} />
            : <p className="text-[13px] text-texto-3">Nenhum apontamento dos técnicos cadastrados no período.</p>}
        </Grafico>
        <Grafico titulo="HH por tipo de ordem" subtitulo={`Ordens distintas: ${t.ordens}`}>
          {totalClasses > 0
            ? <Partes formato="h" partes={CLASSES_HH.filter((c) => t.porClasse[c] > 0).map((c) => ({ nome: c, valor: t.porClasse[c], cor: COR_CLASSE[c] }))} />
            : <p className="text-[13px] text-texto-3">Sem horas no período.</p>}
        </Grafico>
      </div>

      <Cartao className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <caption className="sr-only">Manutentores no período: HH disponíveis, apontadas, programadas, ordens e tipos</caption>
            <thead className="bg-superficie-2 text-[12px] text-texto-3">
              <tr>
                {["Manutentor", "Centro", "Turno", "HH disponíveis", "HH apontadas", "Utilização", "Programadas × apontadas", "Ordens", "Tipos (prev./corr./quebra)", "Alertas"].map((h, i) => (
                  <th key={h} scope="col" className={clsx("px-3 py-2 font-medium", i >= 3 && i !== 8 && "text-right")}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {r.linhas.map((l) => (
                <tr key={l.tecnico.id} className="border-t border-borda">
                  <td className="px-3 py-2">
                    <Link href={hrefCom(params, { mt: l.tecnico.id })} scroll={false} className="flex min-h-11 items-center gap-2.5 font-medium text-texto hover:underline">
                      <Avatar nome={l.tecnico.nome} foto={l.tecnico.foto} tamanho={32} />
                      <span className="whitespace-nowrap">{l.tecnico.nome}<span className="block text-[11.5px] font-normal text-texto-3">NP {l.tecnico.np || "não informado"}</span></span>
                    </Link>
                  </td>
                  <td className="px-3 py-2 text-texto-2">{l.tecnico.centro || "—"}</td>
                  <td className="px-3 py-2 text-texto-2">{l.tecnico.turno || "—"}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatarHoras(l.disponivel)}</td>
                  <td className="px-3 py-2 text-right tabular-nums font-medium">{formatarHoras(l.apontado)}</td>
                  <td className="px-3 py-2 text-right"><Selo cor={corUtil(l.utilizacao)}>{pct(l.utilizacao)}</Selo></td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatarHoras(l.programado)} × {formatarHoras(l.apontado)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{l.ordens}</td>
                  <td className="px-3 py-2"><BarraClasses l={l} /></td>
                  <td className="px-3 py-2 text-right">{l.alertas ? <Selo cor="vermelho">{l.alertas}</Selo> : <span className="text-texto-4">0</span>}</td>
                </tr>
              ))}
              {!r.linhas.length && (
                <tr><td colSpan={10} className="px-3 py-6 text-center text-texto-3">Nenhum técnico com esses filtros.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="flex flex-wrap gap-3 border-t border-borda px-3 py-2 text-[12px] text-texto-3">
          {CLASSES_HH.map((c) => (
            <span key={c} className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-full" style={{ background: `var(--${COR_CLASSE[c] === "neutro" ? "texto-4" : COR_CLASSE[c]})` }} aria-hidden />{c}
            </span>
          ))}
        </p>
      </Cartao>

      {r.semCadastro.length > 0 && (
        <Cartao className="p-4 sm:p-5">
          <h3 className="mb-1 flex items-center gap-2 font-display text-[15px] font-semibold"><UserX className="size-4 text-[var(--st-atencao)]" aria-hidden />Na IW47 sem cadastro</h3>
          <p className="mb-3 text-[12.5px] text-texto-3">Apontaram horas no período e o Nº pessoal não está em nenhum técnico do Controle de HH. Cadastre a pessoa (ou corrija o NP) para entrar no painel.</p>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {r.semCadastro.slice(0, 60).map((s) => (
              <li key={s.np} className="rounded-xl border border-borda px-3 py-2 text-[13px]">
                <span className="font-medium">{s.nome || "Sem nome"}</span> <span className="text-texto-3">· NP {s.np}</span>
                <span className="block text-[12px] text-texto-3">{formatarHoras(s.horas)} em {s.ordens} ordem(ns){s.centros.length ? ` · ${s.centros.join(", ")}` : ""}</span>
              </li>
            ))}
          </ul>
          {r.semCadastro.length > 60 && <p className="mt-2 text-[12px] text-texto-3">E mais {r.semCadastro.length - 60}.</p>}
        </Cartao>
      )}
    </>
  );
}

function Campo({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div>
      <dt className="text-[11.5px] text-texto-3">{rotulo}</dt>
      <dd className="text-[13.5px] font-medium text-texto">{valor || "—"}</dd>
    </div>
  );
}

function FichaTecnico({ t, apontamentos, programacoes, periodo, ate, params }: {
  t: Tecnico; apontamentos: Apontamento[]; programacoes: Programacao[]; periodo: Periodo; ate: string | null; params: Params;
}) {
  const f = fichaManutentor(t, apontamentos, programacoes, periodo, ate);
  const l = f.linha;
  const ausencias = (t.ausenciasHh ?? []).filter((a) => a.ate >= periodo.ini && a.de <= periodo.fim);
  const nomeArquivo = `apontamentos_${(t.np || t.id).replace(/[^\w-]/g, "")}_${periodo.ini}_${periodo.fim}.csv`;
  return (
    <>
      <Link href={hrefCom(params, { mt: "" })} scroll={false} className="inline-flex min-h-11 items-center gap-1.5 text-[13.5px] text-texto-2 hover:text-texto">
        <ArrowLeft className="size-4" aria-hidden />Voltar ao painel
      </Link>
      <Cartao className="p-4 sm:p-5">
        <div className="flex flex-wrap items-start gap-4">
          <Avatar nome={t.nome} foto={t.foto} tamanho={72} />
          <div className="min-w-0 flex-1">
            <h3 className="font-display text-[18px] font-semibold">{t.nome}</h3>
            <dl className="mt-2 grid gap-x-6 gap-y-2 sm:grid-cols-3 lg:grid-cols-6">
              <Campo rotulo="Nº pessoal" valor={t.np} />
              <Campo rotulo="Centro" valor={t.centro} />
              <Campo rotulo="Turno" valor={t.turno} />
              <Campo rotulo="Área" valor={t.area} />
              <Campo rotulo="Jornada" valor={formatarHoras(t.jornada)} />
              <Campo rotulo="Férias" valor={t.feriasInicio && t.feriasFim ? `${formatarData(t.feriasInicio)} a ${formatarData(t.feriasFim)}` : ""} />
              <Campo rotulo="Folga" valor={t.folga ? formatarData(t.folga) : ""} />
              <Campo rotulo="Ausências no período" valor={ausencias.map((a) => `${a.tipo} (${formatarDataCurta(a.de)}${a.ate !== a.de ? `–${formatarDataCurta(a.ate)}` : ""})`).join(", ")} />
            </dl>
          </div>
        </div>
      </Cartao>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Kpi rotulo="HH disponíveis" valor={formatarHoras(l.disponivel)} icone={Clock} tom="azul" />
        <Kpi rotulo="HH apontadas" valor={formatarHoras(l.apontado)} icone={Wrench} tom="verde" />
        <Kpi rotulo="Utilização" valor={pct(l.utilizacao)} icone={Gauge} tom="ciano" />
        <Kpi rotulo="Programadas × apontadas" valor={`${formatarHoras(l.programado)} × ${formatarHoras(l.apontado)}`} icone={ClipboardList} tom="laranja" />
        <Kpi rotulo="Ordens" valor={String(l.ordens)} icone={Hammer} tom="neutro"
          detalhe={CLASSES_HH.filter((c) => l.porClasse[c] > 0).map((c) => `${c} ${formatarHoras(l.porClasse[c])}`).join(" · ") || "sem horas"} />
      </div>

      <Grafico titulo="HH apontadas por dia × jornada" subtitulo="Barras: horas líquidas da IW47; linha: jornada do dia (0 em fim de semana, férias, folga e ausência)"
        tabela={{ colunas: ["Data", "HH apontadas", "Jornada", "Situação"], linhas: f.dias.map((d) => [formatarData(d.data), d.horas, d.jornada, d.motivo ?? "Dia útil"]) }}>
        <Colunas formato="h" rotulos={f.dias.map((d) => formatarDataCurta(d.data))} metaPorRotulo={f.dias.map((d) => d.jornada)} nomeMetaPorRotulo="Jornada"
          series={[{ nome: "HH apontadas", cor: "serie-1", valores: f.dias.map((d) => d.horas) }]} rotular="nenhum" />
      </Grafico>

      <div className="grid gap-5 lg:grid-cols-2">
        <Grafico titulo="Equipamentos mais atendidos" subtitulo="Horas apontadas no período">
          {f.equipamentos.length
            ? <Barras formato="h" itens={f.equipamentos.slice(0, 10).map((e) => ({ rotulo: e.equipamento, valor: e.horas, detalhe: `${e.ordens} ordem(ns)` }))} />
            : <p className="text-[13px] text-texto-3">Sem apontamentos no período.</p>}
        </Grafico>
        <Cartao className="p-4 sm:p-5">
          <h3 className="mb-2 flex items-center gap-2 font-display text-[15px] font-semibold"><AlertTriangle className="size-4 text-[var(--st-atencao)]" aria-hidden />Alertas ({f.alertas.length})</h3>
          {f.alertas.length ? (
            <ul className="max-h-80 space-y-1.5 overflow-y-auto text-[13px]">
              {f.alertas.map((a) => (
                <li key={`${a.tipo}${a.data}`} className="flex flex-wrap items-center gap-2">
                  <Selo cor={a.tipo === "sem_apontamento" ? "amarelo" : "vermelho"}>{ROTULO_ALERTA[a.tipo]}</Selo>
                  <span>{formatarData(a.data)}</span>
                  <span className="text-texto-3">
                    {a.tipo === "acima_jornada" ? `${formatarHoras(a.horas)} para jornada de ${formatarHoras(a.jornada)}`
                      : a.tipo === "em_ausencia" ? `${formatarHoras(a.horas)} em dia de ${a.motivo}` : "nenhuma hora apontada"}
                  </span>
                </li>
              ))}
            </ul>
          ) : <p className="text-[13px] text-texto-3">Nenhum alerta no período.</p>}
        </Cartao>
      </div>

      <Cartao className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <h3 className="font-display text-[15px] font-semibold">Apontamentos ({f.apontamentos.length})</h3>
          {f.apontamentos.length > 0 && <BaixarCsvManutentor nome={nomeArquivo} csv={csvApontamentos(f.apontamentos)} />}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <caption className="sr-only">Apontamentos da IW47 do técnico no período</caption>
            <thead className="bg-superficie-2 text-[12px] text-texto-3">
              <tr>
                {["Data", "Ordem", "Op.", "Tipo", "Equipamento", "Horas", "Texto"].map((h) => (
                  <th key={h} scope="col" className={clsx("px-3 py-2 font-medium", h === "Horas" && "text-right")}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {f.apontamentos.slice(0, MAX_LINHAS).map((a, i) => (
                <tr key={`${a.ordem}|${a.operacao}|${a.data}|${i}`} className="border-t border-borda">
                  <td className="px-3 py-2 tabular-nums">{formatarData(a.data)}</td>
                  <td className="px-3 py-2 tabular-nums">{a.ordem}</td>
                  <td className="px-3 py-2 tabular-nums">{a.operacao}</td>
                  <td className="px-3 py-2">{a.tipo} <span className="text-texto-3">· {a.classe}</span></td>
                  <td className="px-3 py-2">{a.equipamento || "—"}</td>
                  <td className={clsx("px-3 py-2 text-right tabular-nums", a.horas < 0 && "text-[var(--st-critico)]")}>{formatarHoras(a.horas)}</td>
                  <td className="max-w-[320px] truncate px-3 py-2 text-texto-2" title={a.texto}>{a.texto || "—"}</td>
                </tr>
              ))}
              {!f.apontamentos.length && <tr><td colSpan={7} className="px-3 py-6 text-center text-texto-3">Nenhum apontamento no período.</td></tr>}
            </tbody>
          </table>
        </div>
        {f.apontamentos.length > MAX_LINHAS && <p className="border-t border-borda px-3 py-2 text-[12px] text-texto-3">Mostrando os {MAX_LINHAS} mais recentes; o CSV traz todos.</p>}
      </Cartao>
    </>
  );
}
