import { Download, ImageIcon } from "lucide-react";
import type { Metadata } from "next";

import { Secao } from "@/components/PaginaWcm";
import { Cabecalho, Kpi, Pagina, Selo } from "@/components/ui";
import { exigir } from "@/lib/auth/sessao";
import { arquivoFoto, fichasAtivos, lerDestinatarios, lerPedidos, papelDe, tagsEquipamentos, temModelo } from "@/lib/cadastroMaterial/dados";
import { type Destinatarios, type FichaAtivo, itemEmail, mailto, montarEmail, outlookWeb } from "@/lib/cadastroMaterial/email";
import { arquivoLote, COLUNAS_PLANILHA, colunasVazias } from "@/lib/cadastroMaterial/planilha";
import * as R from "@/lib/cadastroMaterial/regras";
import { catalogo } from "@/lib/dados/bases";
import { inteiro } from "@/lib/formato";

import { Controles } from "../planos/_comum/Controles";
import { um, type Params } from "../planos/_comum/params";
import { EnvioLote } from "./EnvioLote";
import { AcoesPedido, EditorDestinatarios, LISTA_EQUIPAMENTOS, NovoPedido } from "./Formularios";

export const metadata: Metadata = { title: "Cadastro de material" };
export const dynamic = "force-dynamic";

const SELO: Record<R.Situacao, "azul" | "verde" | "vermelho"> = { [R.AG_ENVIO]: "azul", [R.ENVIADO]: "verde", [R.CANCELADO]: "vermelho" };
const ETAPA: Record<R.Evento["acao"], string> = {
  lancar: "Lançado", editar: "Editado", enviar: "E-mail enviado pelo PCM", cancelar: "Cancelado pelo PCM", reabrir: "Reaberto pelo PCM",
  // etapas do fluxo antigo (antes de 06/12/2026)
  aprovar: "Aprovado pelo almoxarifado", recusar: "Recusado pelo almoxarifado",
  chegou: "Chegada registrada", validar: "Validado pelo PCM", recusar_chegada: "Chegada recusada pelo PCM",
};
const FUSO = "America/Sao_Paulo";
const quando = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso
    : new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, dateStyle: "short", timeStyle: "short" }).format(d);
};
const rotuloMes = (m: string) => {
  const t = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(`${m}-01T12:00:00Z`));
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const semZeros = (v: string) => v.replace(/^0+/, "");
const fotoUrl = (p: R.Pedido, f: "pedido" | "chegada") =>
  `/api/cadastro_material?${new URLSearchParams({ p: p.id, f, v: (f === "pedido" ? p.foto : p.fotoChegada)?.arquivo ?? "" })}`;

/** Descrição do catálogo só dos códigos SAP que aparecem nos pedidos (sem a base: mapa vazio). */
async function descricoesCatalogo(saps: Set<string>): Promise<Map<string, string>> {
  const itens = (await catalogo().catch(() => null))?.dados ?? [];
  const m = new Map<string, string>();
  for (const i of itens) {
    const cod = semZeros(String(i.material ?? ""));
    const d = (i.descricaoCurta || i.descrCompleta || "").trim();
    if (saps.has(cod) && d && !m.has(cod)) m.set(cod, d);
  }
  return m;
}

export default async function CadastroMaterial(props: { searchParams: Promise<Params> }) {
  const u = await exigir("cadastro_material");
  const params = await props.searchParams;
  const papel = papelDe(u, true); // exigir já conferiu a aba
  const mesAtual = new Intl.DateTimeFormat("en-CA", { timeZone: FUSO }).format(new Date()).slice(0, 7);
  const [todos, equipamentos, destinatarios] = await Promise.all([lerPedidos(), tagsEquipamentos(), lerDestinatarios()]);
  const catalogoSap = await descricoesCatalogo(new Set(todos.map((p) => semZeros(p.sap))));

  const situacao = (R.SITUACOES as readonly string[]).includes(um(params, "situacao")) ? um(params, "situacao") : "";
  const meses = [...new Set([mesAtual, ...todos.map((p) => p.criadoEm.slice(0, 7)).filter((m) => /^\d{4}-\d{2}$/.test(m))])].sort().reverse();
  const mes = meses.includes(um(params, "mes")) ? um(params, "mes") : "";
  const q = um(params, "q").slice(0, 100);
  const lista = R.ordenarPara(papel, R.filtrarPedidos(todos, { situacao, mes, q }));
  const k = R.resumo(todos, mesAtual);
  const planilha = `/api/cadastro_material?${new URLSearchParams({ planilha: "1", situacao, mes, q })}`;
  const esperando = papel.pcm;
  // ficha do IH08 só para quem monta o e-mail (o PCM)
  const [fichas, modelo] = papel.pcm ? await Promise.all([fichasAtivos(), temModelo()]) : [new Map<string, FichaAtivo>(), false];
  const ext = modelo ? "xlsm" as const : "xlsx" as const;
  // vários materiais num e-mail só: os pedidos que aguardam envio (todos, sem os filtros da lista)
  const lote = papel.pcm ? todos.filter((p) => p.situacao === R.AG_ENVIO && R.podeAbrirEmail(papel, p)).map((p) => ({
    id: p.id, sap: p.sap, descricao: p.descricao, tag: p.equipamento.tag,
    foto: p.foto ? `${fotoUrl(p, "pedido")}&baixar=1` : "", fotoArquivo: p.foto ? arquivoFoto(p.sap, p.foto.tipo) : "",
    item: itemEmail(p, { catalogo: catalogoSap.get(semZeros(p.sap)), ativo: fichas.get(p.equipamento.tag) }),
  })) : [];

  return (
    <Pagina>
      <Cabecalho titulo="Cadastro de material," destaque="do pedido ao e-mail de inclusão no almoxarifado." sobre="Custos e suprimentos"
        subtitulo="Quem tem a aba lança o pedido com a foto e os dados da planilha de inclusão; o PCM junta um ou vários pedidos num e-mail pronto no Outlook na Web, arrasta os anexos baixados (fotos e planilha preenchida), envia e marca como enviado. O site guarda e rastreia as solicitações." />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi rotulo="Aguardando envio" valor={inteiro(k.agEnvio)} detalhe="pedidos para o PCM enviar" tom="azul" />
        <Kpi rotulo="E-mails enviados no mês" valor={inteiro(k.enviadosMes)} detalhe={`em ${rotuloMes(mesAtual).toLowerCase()}`} />
        <Kpi rotulo="Lançados no mês" valor={inteiro(k.lancadosMes)} detalhe="pedidos novos" />
        <Kpi rotulo="Cancelados" valor={inteiro(k.cancelados)} detalhe="no total" />
      </div>

      {papel.pcm && <EditorDestinatarios para={destinatarios.para.join("; ")} cc={destinatarios.cc.join("; ")} assunto={destinatarios.assunto}
        aprovadores={(destinatarios.aprovadores ?? []).join("; ")} incluidores={(destinatarios.incluidores ?? []).join("; ")} />}
      {papel.pcm && <EnvioLote pedidos={lote} destinatarios={destinatarios} ext={ext} />}

      <div className="flex flex-wrap items-center gap-2">
        <Controles className="min-w-0 flex-1" controles={[
          { tipo: "busca", chave: "q", valor: q, placeholder: "Buscar por descrição, SAP ou equipamento" },
          { tipo: "escolha", chave: "situacao", rotulo: "Situação", valor: situacao,
            opcoes: [{ valor: "", rotulo: "Todas" }, ...R.SITUACOES.map((s) => ({ valor: s, rotulo: s }))] },
          { tipo: "escolha", chave: "mes", rotulo: "Mês", valor: mes,
            opcoes: [{ valor: "", rotulo: "Todos" }, ...meses.map((m) => ({ valor: m, rotulo: rotuloMes(m) }))] },
        ]} />
        <a href={planilha} className="inline-flex h-11 items-center gap-2 rounded-xl border border-borda bg-superficie px-4 text-[13.5px] hover:bg-superficie-2">
          <Download className="size-4" /> Planilha
        </a>
      </div>

      <datalist id={LISTA_EQUIPAMENTOS}>
        {[...equipamentos].sort((a, b) => a[0].localeCompare(b[0], "pt-BR")).map(([tag, nome]) => <option key={tag} value={tag}>{nome}</option>)}
      </datalist>

      <Secao titulo="Pedidos" destaque={`· ${inteiro(lista.length)}`} acoes={<NovoPedido />}
        sub={esperando ? "O que espera por você vem primeiro; depois, o mais novo." : "Do mais novo para o mais antigo."}>
        {!lista.length ? (
          <p className="rounded-cartao border border-dashed border-borda px-5 py-8 text-center text-[13.5px] text-texto-3">
            {todos.length ? "Nenhum pedido com esses filtros." : "Nenhum pedido ainda. Lance o primeiro em “Novo pedido”."}
          </p>
        ) : (
          <ul className="grid items-start gap-3 lg:grid-cols-2">
            {lista.map((p) => <CartaoPedido key={p.id} p={p} papel={papel} catalogo={catalogoSap.get(semZeros(p.sap))}
              destinatarios={destinatarios} ativo={fichas.get(p.equipamento.tag)} ext={ext} />)}
          </ul>
        )}
      </Secao>
    </Pagina>
  );
}

function Foto({ p, f, alt, className }: { p: R.Pedido; f: "pedido" | "chegada"; alt: string; className: string }) {
  return (
    <a href={fotoUrl(p, f)} target="_blank" rel="noopener noreferrer" className="block shrink-0 self-start overflow-hidden rounded-xl border border-borda bg-superficie-2">
      {/* eslint-disable-next-line @next/next/no-img-element -- foto da rota autenticada, sem otimização */}
      <img src={fotoUrl(p, f)} alt={alt} loading="lazy" className={className} />
      <span className="sr-only"> (abre em nova aba)</span>
    </a>
  );
}

/** Os dados da planilha em texto, para o formulário de edição (números com vírgula, sem separador de milhar). */
function planilhaEmTexto(d: R.DadosPlanilha): Partial<Record<(typeof R.CAMPOS_PLANILHA)[number], string>> {
  return Object.fromEntries(R.CAMPOS_PLANILHA.map((k) => {
    const v = d[k];
    return [k, typeof v === "number" ? v.toLocaleString("pt-BR", { useGrouping: false, maximumFractionDigits: 4 }) : v ?? ""];
  }));
}

function CartaoPedido({ p, papel, catalogo, destinatarios, ativo, ext }: { p: R.Pedido; papel: R.Papel; catalogo?: string;
  destinatarios: Destinatarios; ativo?: FichaAtivo; ext: "xlsx" | "xlsm" }) {
  const pode = (acao: R.Acao) => !R.bloqueioDeAcao(papel, p, acao, "motivo informado");
  const email = R.podeAbrirEmail(papel, p);
  const vazias = colunasVazias(p, { catalogo, solicitante: R.solicitanteDe(p) });
  const permissoes = { editar: R.podeEditar(papel, p), enviar: pode("enviar"), cancelar: pode("cancelar"), reabrir: pode("reabrir"), email };
  const links = email ? {
    eml: `/api/cadastro_material?${new URLSearchParams({ eml: p.id })}`,
    foto: p.foto ? `${fotoUrl(p, "pedido")}&baixar=1` : "",
    fotoArquivo: p.foto ? arquivoFoto(p.sap, p.foto.tipo) : "",
    planilha: `/api/cadastro_material?${new URLSearchParams({ xlsx: p.id })}`,
    planilhaArquivo: arquivoLote([p], ext),
    ...(() => {
      const e = montarEmail([itemEmail(p, { catalogo, ativo })], destinatarios);
      return { web: outlookWeb(destinatarios, e), mailto: mailto(destinatarios, e) };
    })(),
    semDestinatarios: !destinatarios.para.length,
  } : undefined;
  return (
    <li className="min-w-0 rounded-cartao border border-borda bg-superficie p-4">
      <div className="flex gap-3">
        {p.foto ? <Foto p={p} f="pedido" alt={p.descricao} className="size-20 object-cover" />
          : <div className="grid size-20 shrink-0 place-items-center rounded-xl border border-dashed border-borda text-texto-4" aria-label="Sem foto" role="img"><ImageIcon className="size-6" /></div>}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2"><Selo cor={SELO[p.situacao]}>{p.situacao}</Selo></div>
          <div className="mt-1.5 break-words font-medium">{p.descricao}</div>
          <div className="mt-1 break-words text-[12.5px] text-texto-3">
            SAP <span className="num font-medium text-texto-2">{p.sap}</span>{catalogo ? ` · Catálogo: ${catalogo}` : ""}
          </div>
          <div className="mt-0.5 break-words text-[12.5px] text-texto-3">
            Equipamento <span className="font-medium text-texto-2">{p.equipamento.tag}</span>{p.equipamento.nome ? ` · ${p.equipamento.nome}` : ""}
          </div>
          <div className="mt-0.5 text-[12px] text-texto-3">Lançado por {p.criadoPor} em {quando(p.criadoEm)}</div>
          {p.observacao && <div className="mt-1 break-words text-[12.5px] text-texto-2">{p.observacao}</div>}
          <div className="mt-0.5 text-[12px] text-texto-3">
            Planilha de inclusão: {COLUNAS_PLANILHA.length - vazias.length} de {COLUNAS_PLANILHA.length} colunas preenchidas
            {vazias.length ? <span className="text-perigo-500"> · faltam: {vazias.join(", ")}</span> : " ✓"}
          </div>
        </div>
      </div>

      {p.fotoChegada && (
        <a href={fotoUrl(p, "chegada")} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex text-[12.5px] font-medium text-acao underline-offset-2 hover:underline">
          Ver a foto da chegada (fluxo antigo)<span className="sr-only"> (abre em nova aba)</span>
        </a>
      )}

      {p.historico.length > 0 && (
        <ol className="mt-3 space-y-1 border-l-2 border-borda pl-3" aria-label="Linha do tempo do pedido">
          {p.historico.map((e, i) => (
            <li key={i} className="text-[12px] text-texto-3">
              <span className="font-medium text-texto-2">{ETAPA[e.acao]}</span> · {e.por} · {quando(e.em)}
              {e.motivo && <span className="block text-[var(--selo-critico-texto)]">Motivo: {e.motivo}</span>}
            </li>
          ))}
        </ol>
      )}

      <div className="mt-3 empty:hidden">
        <AcoesPedido pedido={{ id: p.id, descricao: p.descricao, sap: p.sap, tag: p.equipamento.tag, observacao: p.observacao,
          ...(permissoes.editar ? { planilha: planilhaEmTexto(p.planilha) } : {}) }} pode={permissoes} email={links} />
      </div>
    </li>
  );
}
