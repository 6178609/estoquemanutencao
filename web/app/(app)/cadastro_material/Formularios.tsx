"use client";

import { Check, Download, LoaderCircle, Mail, Pencil, Plus, RotateCcw, Save, Trash2, Upload, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";

import { Campo, ENTRADA, Mensagem } from "@/components/Campos";
import { BOTAO_COMPACTO, BOTAO_PRIMARIO, BOTAO_SECUNDARIO } from "@/components/ui";
import { CAMPOS_PLANILHA, CLASSIFICACOES, CONDICOES, ORIGENS, STATUS_MATERIAL } from "@/lib/cadastroMaterial/regras";
import { LIMITE_DOCUMENTO } from "@/lib/limitesManual";

/** Id do <datalist> dos equipamentos, desenhado uma vez na página (servidor) e usado por todos os formulários. */
export const LISTA_EQUIPAMENTOS = "cm-equipamentos";
const MB = Math.round(LIMITE_DOCUMENTO / 1_000_000);
const PASSOU = `A foto passou de ${MB} MB.`;
const BOTAO_LINHA = "inline-flex h-9 items-center gap-1 rounded-lg border border-borda px-2.5 text-[12.5px] hover:bg-superficie-2 disabled:opacity-60";
const ARQUIVO = "block h-11 w-full rounded-xl border border-borda bg-superficie px-3 py-2 text-[13.5px] text-texto file:mr-3 file:rounded-lg file:border-0 file:bg-superficie-3 file:px-3 file:text-texto";

/** Envia uma ação para /api/cadastro_material; devolve o erro ("" = deu certo) e o aviso da gravação, se houver. */
async function enviar(form: FormData): Promise<{ erro: string; aviso: string }> {
  const arq = form.get("foto");
  if (arq instanceof File && arq.size > LIMITE_DOCUMENTO) return { erro: PASSOU, aviso: "" };
  const r = await fetch("/api/cadastro_material", { method: "POST", body: form }).catch(() => null);
  const j: { erro?: string; aviso?: string } = (await r?.json().catch(() => ({}))) ?? {};
  if (!r?.ok) return { erro: j.erro || (r?.status === 413 ? PASSOU : "Não foi possível gravar agora; tente de novo."), aviso: "" };
  return { erro: "", aviso: j.aviso ?? "" };
}

export function useAcao() {
  const router = useRouter();
  const [estado, setEstado] = useState({ ocupado: false, erro: "", aviso: "" });
  const rodar = async (dados: Record<string, string> | FormData) => {
    const form = dados instanceof FormData ? dados : new FormData();
    if (!(dados instanceof FormData)) for (const [k, v] of Object.entries(dados)) form.set(k, v);
    setEstado({ ocupado: true, erro: "", aviso: "" });
    const r = await enviar(form);
    setEstado({ ocupado: false, ...r });
    if (!r.erro) router.refresh();
    return !r.erro;
  };
  return { ...estado, rodar };
}

/** Descrição do código SAP no catálogo, consultada ~0,4 s depois de parar de digitar (null = não achou). */
function useCatalogo(sap: string) {
  const codigo = sap.trim();
  const valido = /^\d{5,12}$/.test(codigo);
  const [achado, setAchado] = useState<{ sap: string; descricao: string | null } | null>(null);
  useEffect(() => {
    if (!valido) return;
    let vivo = true;
    const t = setTimeout(async () => {
      const r = await fetch(`/api/cadastro_material?sap=${encodeURIComponent(codigo)}`).catch(() => null);
      const j: { descricao?: string | null } | null = r?.ok ? await r.json().catch(() => null) : null;
      if (vivo && j) setAchado({ sap: codigo, descricao: j.descricao ?? null });
    }, 400);
    return () => { vivo = false; clearTimeout(t); };
  }, [codigo, valido]);
  return valido && achado?.sap === codigo ? achado : null;
}

export type CampoPlanilha = (typeof CAMPOS_PLANILHA)[number];
/** `planilha` = os dados da planilha de inclusão já em texto (só para quem pode editar). */
export interface PedidoTela { id: string; descricao: string; sap: string; tag: string; observacao: string; planilha?: Partial<Record<CampoPlanilha, string>> }

/** Lista com as opções do modelo; um valor antigo fora da lista continua aparecendo para não se perder ao salvar. */
function Escolha({ rotulo, name, opcoes, valor }: { rotulo: string; name: string; opcoes: readonly (string | [string, string])[]; valor?: string }) {
  const lista = opcoes.map((o) => (typeof o === "string" ? [o, o] : o));
  const extra = valor && !lista.some(([v]) => v === valor) ? [[valor, valor]] : [];
  const id = useId();
  return (
    <label className="block">
      <span id={id} className="mb-1.5 block text-[13px] font-semibold text-texto">{rotulo}</span>
      <select name={name} aria-labelledby={id} defaultValue={valor ?? ""} className={ENTRADA}>
        <option value="">—</option>
        {[...lista, ...extra].map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    </label>
  );
}

/**
 * As 21 colunas da planilha "Solicitação de Inclusão" (pedido do usuário, 06/12/2026: preencher 100% do Excel), na ordem e com os
 * nomes do modelo. Código, Descrição, Utilização Equipamento, Solicitante e Data vêm do pedido; Valor da Retirada e Valor Total
 * são calculados; o resto é digitado aqui, tudo opcional (pedido do usuário: sem obrigatoriedade).
 */
function CamposPlanilha({ v }: { v?: Partial<Record<CampoPlanilha, string>> }) {
  const num = { inputMode: "decimal" as const, maxLength: 20, autoComplete: "off" };
  return (
    <fieldset className="rounded-xl border border-borda bg-superficie p-3 sm:col-span-2">
      <legend className="px-1 text-[13px] font-semibold text-texto">Planilha de inclusão no almoxarifado (colunas do Excel)</legend>
      <p className="text-[12px] text-texto-3">
        Preenchidas sozinhas: Código, Descrição, Utilização Equipamento, Solicitante, Data, Valor da Retirada e Valor Total.
        Nada aqui é obrigatório: o que ficar vazio sai em branco na planilha. Valores com vírgula (ex.: 1.368,52).
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <Campo rotulo="umb" name="um" maxLength={10} autoComplete="off" placeholder="UN, PC, PAR, M…" defaultValue={v?.um} />
        <Escolha rotulo="Condição" name="condicao" opcoes={CONDICOES} valor={v?.condicao} />
        <Campo rotulo="Vida útil" name="vidaUtil" maxLength={40} autoComplete="off" placeholder="ex.: 12 meses" defaultValue={v?.vidaUtil} />
        <Escolha rotulo="Previsão de consumo?" name="previsao" opcoes={[["S", "Sim (S)"], ["N", "Não (N)"]]} valor={v?.previsao} />
        <Escolha rotulo="Classificação" name="classificacao" opcoes={CLASSIFICACOES} valor={v?.classificacao} />
        <Escolha rotulo="Condição (origem)" name="origem" opcoes={ORIGENS} valor={v?.origem} />
        <Escolha rotulo="Status" name="status" opcoes={STATUS_MATERIAL} valor={v?.status} />
        <Campo rotulo="Ponto Reabastecimento" name="ponto" {...num} defaultValue={v?.ponto} />
        <Campo rotulo="RC (quantidade)" name="quantidade" {...num} defaultValue={v?.quantidade} />
        <Campo rotulo="Retirada imediata após recebimento" name="retirada" {...num} placeholder="0 se não houver" defaultValue={v?.retirada} />
        <Campo rotulo="Valor Unitário (R$)" name="valorUnitario" {...num} defaultValue={v?.valorUnitario} />
        <Campo rotulo="% Participação" name="participacao" {...num} maxLength={6} placeholder="100" defaultValue={v?.participacao} />
        <Campo rotulo="Fornecedor" name="fornecedor" maxLength={120} autoComplete="off" className="sm:col-span-2" defaultValue={v?.fornecedor} />
        <Campo rotulo="RC (nº da requisição)" name="rc" maxLength={20} autoComplete="off" dica="Se ainda não houver, pode completar depois."
          defaultValue={v?.rc} />
      </div>
    </fieldset>
  );
}

/** Lançar (ou editar) um pedido: descrição, SAP (com a descrição do catálogo), equipamento da lista, observação e foto. */
function FormPedido({ pedido, aoFechar, aoGravar }: { pedido?: PedidoTela; aoFechar: () => void; aoGravar: () => void }) {
  const a = useAcao();
  const [sap, setSap] = useState(pedido?.sap ?? "");
  const cat = useCatalogo(sap);
  const idCatalogo = useId();
  const titulo = pedido ? "Editar pedido" : "Novo pedido";
  const submeter = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    form.set("acao", pedido ? "editar" : "lancar");
    if (pedido) form.set("id", pedido.id);
    if (await a.rodar(form)) aoGravar();
  };
  return (
    <form onSubmit={submeter} aria-label={titulo} className="w-full space-y-3 rounded-cartao border border-borda bg-superficie-2 p-4">
      <div className="font-display text-[15px] font-medium">{titulo}</div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo rotulo="Descrição do material" name="descricao" autoComplete="off" required minLength={5} maxLength={200}
          className="sm:col-span-2" defaultValue={pedido?.descricao} />
        <div>
          <Campo rotulo="Número SAP" name="sap" autoComplete="off" spellCheck={false} required inputMode="numeric" pattern="\d{5,12}"
            maxLength={12} title="Só números, de 5 a 12 dígitos" value={sap} onChange={(e) => setSap(e.target.value.replace(/\D/g, ""))}
            aria-describedby={idCatalogo} />
          <span id={idCatalogo} aria-live="polite" className="mt-1 block text-[12px] text-texto-3">
            {cat ? (cat.descricao ? `Catálogo: ${cat.descricao}` : "Código não encontrado no catálogo (pode seguir)") : ""}
          </span>
        </div>
        <Campo rotulo="Equipamento" name="tag" list={LISTA_EQUIPAMENTOS} autoComplete="off" spellCheck={false} required maxLength={60}
          dica="Digite a tag ou o nome e escolha da lista." defaultValue={pedido?.tag} />
        <label className="block sm:col-span-2">
          <span className="mb-1.5 block text-[13px] font-semibold text-texto">Observação (opcional)</span>
          <textarea name="observacao" maxLength={500} rows={2} defaultValue={pedido?.observacao}
            className={`${ENTRADA} h-auto min-h-11 py-2.5`} />
        </label>
        <CamposPlanilha v={pedido?.planilha} />
        <label className="block sm:col-span-2">
          <span className="mb-1.5 block text-[13px] font-semibold text-texto">
            Foto do material (câmera ou arquivo, até {MB} MB){pedido ? " — só se for trocar" : ""}
          </span>
          <input name="foto" type="file" accept="image/*" capture="environment" required={!pedido} className={ARQUIVO} />
        </label>
      </div>
      {a.erro && <Mensagem>{a.erro}</Mensagem>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={a.ocupado} aria-busy={a.ocupado} className={BOTAO_PRIMARIO}>
          {a.ocupado ? <LoaderCircle className="size-4 animate-spin" /> : pedido ? <Check className="size-4" /> : <Upload className="size-4" />}
          {a.ocupado ? "Gravando…" : pedido ? "Salvar alterações" : "Lançar pedido"}
        </button>
        <button type="button" onClick={aoFechar} className={BOTAO_SECUNDARIO}>Cancelar</button>
      </div>
    </form>
  );
}

/** Botão "Novo pedido" e o formulário de lançamento. */
export function NovoPedido() {
  const [aberto, setAberto] = useState(false);
  const [ok, setOk] = useState("");
  if (!aberto) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        {ok && <Mensagem tipo="ok">{ok}</Mensagem>}
        <button type="button" onClick={() => { setOk(""); setAberto(true); }} className={BOTAO_PRIMARIO}>
          <Plus className="size-4" /> Novo pedido
        </button>
      </div>
    );
  }
  return <FormPedido aoFechar={() => setAberto(false)} aoGravar={() => { setAberto(false); setOk("Pedido lançado."); }} />;
}

export interface Permissoes { editar: boolean; enviar: boolean; cancelar: boolean; reabrir: boolean; email: boolean }
/**
 * `web` = Outlook na Web (o botão); `mailto` = programa de e-mail do PC; `eml` = rascunho com os anexos; `foto` e `planilha` =
 * os anexos (baixados ao abrir o e-mail, com os nomes `fotoArquivo` e `planilhaArquivo`).
 */
export interface LinksEmail {
  eml: string; web: string; mailto: string; foto: string; fotoArquivo: string; planilha: string; planilhaArquivo: string; semDestinatarios: boolean;
}

/** Baixa um arquivo do site (mesma origem: o nome do `download` vale). */
export function baixar(url: string, nome: string) {
  const a = document.createElement("a");
  a.href = url; a.download = nome; a.rel = "noopener";
  document.body.appendChild(a); a.click(); a.remove();
}

/**
 * Abre o Outlook na Web numa aba nova com o e-mail preenchido (pedido do usuário, 06/12/2026: sempre pelo navegador) e baixa
 * os anexos (foto e planilha preenchida): o link do Outlook na Web não leva anexo, a pessoa arrasta os arquivos baixados.
 */
function abrirNoOutlook(email: LinksEmail): boolean {
  // os downloads vêm antes da aba nova: com a página ainda em foco o navegador mostra o aviso de "vários downloads"
  if (email.foto) baixar(email.foto, email.fotoArquivo);
  baixar(email.planilha, email.planilhaArquivo);
  const aba = window.open(email.web, "_blank");
  if (aba) aba.opener = null;
  return !!aba;
}

/** Ações de um pedido: só as que valem para quem está vendo (conferidas de novo no servidor). */
export function AcoesPedido({ pedido, pode, email }: { pedido: PedidoTela; pode: Permissoes; email?: LinksEmail }) {
  const a = useAcao();
  const [aberto, setAberto] = useState<"" | "editar" | "cancelar">("");
  const [abriu, setAbriu] = useState<null | { abriu: boolean }>(null);
  const base = { id: pedido.id };
  const algum = Object.values(pode).some(Boolean);
  const fechar = () => setAberto("");
  const recado = (
    <>
      {a.erro && <Mensagem>{a.erro}</Mensagem>}
      {a.aviso && <Mensagem tipo="ok">{a.aviso}</Mensagem>}
    </>
  );

  if (aberto === "editar") return <FormPedido pedido={pedido} aoFechar={fechar} aoGravar={fechar} />;

  if (aberto === "cancelar") {
    return (
      <form className="space-y-3" aria-label="Cancelar pedido"
        onSubmit={async (e) => {
          e.preventDefault();
          const motivo = String(new FormData(e.currentTarget).get("motivo") ?? "").trim();
          if (await a.rodar({ ...base, acao: "cancelar", motivo })) fechar();
        }}>
        <Campo rotulo="Motivo do cancelamento" name="motivo" autoComplete="off" required minLength={3} maxLength={300} autoFocus
          dica="O pedido fica cancelado; o PCM pode reabrir depois." />
        {recado}
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={a.ocupado} aria-busy={a.ocupado} className={BOTAO_COMPACTO}>
            {a.ocupado ? <LoaderCircle className="size-3.5 animate-spin" /> : <X className="size-3.5" />} Confirmar cancelamento
          </button>
          <button type="button" onClick={fechar} className={BOTAO_LINHA}>Voltar</button>
        </div>
      </form>
    );
  }

  if (!algum) return a.erro || a.aviso ? <div className="space-y-2">{recado}</div> : null;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {pode.email && email && (
          <button type="button" className={BOTAO_COMPACTO}
            title="Abre o e-mail pronto no Outlook na Web (nova aba) e baixa os anexos: a foto e a planilha preenchida"
            onClick={() => setAbriu({ abriu: abrirNoOutlook(email) })}>
            <Mail className="size-3.5" /> Abrir e-mail no Outlook
          </button>
        )}
        {pode.email && email && (
          <>
            {email.foto && (
              <a href={email.foto} download={email.fotoArquivo} className={BOTAO_LINHA} title="Anexo do e-mail: a foto do material">
                <Download className="size-3.5" /> Baixar foto
              </a>
            )}
            <a href={email.planilha} download={email.planilhaArquivo} className={BOTAO_LINHA} title="Anexo do e-mail: a planilha de inclusão preenchida">
              <Download className="size-3.5" /> Baixar planilha
            </a>
          </>
        )}
        {pode.enviar && (
          <button type="button" disabled={a.ocupado} onClick={() => void a.rodar({ ...base, acao: "enviar" })} className={BOTAO_LINHA}>
            <Check className="size-3.5" /> Marcar como enviado
          </button>
        )}
        {pode.cancelar && <button type="button" disabled={a.ocupado} onClick={() => setAberto("cancelar")} className={BOTAO_LINHA}><X className="size-3.5" /> Cancelar</button>}
        {pode.reabrir && (
          <button type="button" disabled={a.ocupado} onClick={() => confirm("Voltar o pedido para “Aguardando envio”?") && void a.rodar({ ...base, acao: "reabrir" })} className={BOTAO_LINHA}>
            <RotateCcw className="size-3.5" /> Reabrir
          </button>
        )}
        {pode.editar && (
          <>
            <button type="button" disabled={a.ocupado} onClick={() => setAberto("editar")} className={BOTAO_LINHA}><Pencil className="size-3.5" /> Editar</button>
            <button type="button" disabled={a.ocupado} aria-label="Excluir pedido"
              onClick={() => confirm("Excluir este pedido (e a foto anexada)?") && void a.rodar({ ...base, acao: "excluir" })}
              className="grid size-9 place-items-center rounded-lg text-texto-3 hover:bg-superficie-2 hover:text-[var(--selo-critico-texto)]">
              <Trash2 className="size-4" />
            </button>
          </>
        )}
        {a.ocupado && <LoaderCircle className="size-4 animate-spin text-texto-3" aria-label="Gravando" />}
      </div>
      {pode.email && email?.semDestinatarios && (
        <p className="text-[12px] text-[var(--selo-critico-texto)]">Sem destinatários: preencha “Destinatários do e-mail” no topo da aba.</p>
      )}
      {pode.email && email && abriu && (
        <p className="text-[12px] text-texto-3" role="status">
          {abriu.abriu
            ? <>O Outlook na Web abriu o e-mail numa aba nova. </>
            : <>O navegador bloqueou a aba nova: <a href={email.web} target="_blank" rel="noopener noreferrer" className="font-medium text-acao underline-offset-2 hover:underline">abrir o e-mail no Outlook na Web</a>. </>}
          O navegador não deixa um site anexar arquivos no Outlook, então <b>os anexos foram baixados</b>
          ({email.foto ? <><a href={email.foto} download={email.fotoArquivo} className="font-medium text-acao underline-offset-2 hover:underline">foto</a> e </> : null}
          <a href={email.planilha} download={email.planilhaArquivo} className="font-medium text-acao underline-offset-2 hover:underline">planilha preenchida</a>):
          arraste-os da barra de downloads para o e-mail (ou, no Outlook, “Anexar” → pasta Downloads).
          Depois de enviar, clique em “Marcar como enviado”.
          {" "}Outras opções: <a href={email.mailto} className="font-medium text-acao underline-offset-2 hover:underline">abrir no programa de e-mail do PC</a> (anexe os mesmos arquivos)
          {" "}ou <a href={email.eml} download className="font-medium text-acao underline-offset-2 hover:underline">baixar o e-mail já com os anexos (.eml)</a>.
        </p>
      )}
      {recado}
    </div>
  );
}

/** Destinatários e assunto padrão do e-mail (só o PCM vê e grava). */
export function EditorDestinatarios({ para, cc, assunto, aprovadores = "", incluidores = "" }:
  { para: string; cc: string; assunto: string; aprovadores?: string; incluidores?: string }) {
  const a = useAcao();
  const [aberto, setAberto] = useState(!para);
  const id = useId();
  const total = (t: string) => t.split(/[;,\n]+/).filter((x) => x.trim()).length;
  if (!aberto) {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-cartao border border-borda bg-superficie px-4 py-3 text-[13px] text-texto-2">
        <Mail className="size-4 text-texto-3" />
        <span>E-mail: <b>{total(para)}</b> em “Para” e <b>{total(cc)}</b> em “Cc” · assunto “{assunto}”</span>
        <button type="button" onClick={() => setAberto(true)} className={BOTAO_LINHA}><Pencil className="size-3.5" /> Destinatários</button>
        {a.aviso && <Mensagem tipo="ok">{a.aviso}</Mensagem>}
      </div>
    );
  }
  return (
    <form className="space-y-3 rounded-cartao border border-borda bg-superficie p-4" aria-labelledby={id}
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        f.set("acao", "destinatarios");
        if (await a.rodar(f)) setAberto(false);
      }}>
      <h3 id={id} className="text-[14px] font-semibold text-texto">Destinatários do e-mail</h3>
      <p className="text-[12.5px] text-texto-3">E-mails separados por ponto e vírgula, vírgula ou linha. Ficam guardados só no repositório de dados.</p>
      <label className="block">
        <span className="mb-1.5 block text-[13px] font-semibold text-texto">Para</span>
        <textarea name="para" rows={2} required defaultValue={para} spellCheck={false} className={`${ENTRADA} h-auto py-2`} />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-[13px] font-semibold text-texto">Cc</span>
        <textarea name="cc" rows={3} defaultValue={cc} spellCheck={false} className={`${ENTRADA} h-auto py-2`} />
      </label>
      <Campo rotulo="Quem aprova o material (citado com @)" name="aprovadores" defaultValue={aprovadores} maxLength={400}
        dica="Nome como aparece no Outlook; vários separados por ponto e vírgula. Entra em “@Nome, gostaria de solicitar a inclusão…”." />
      <Campo rotulo="Quem inclui após a aprovação (citado com @)" name="incluidores" defaultValue={incluidores} maxLength={400}
        dica="Entra em “@Nome e @Nome, após aprovação, gostaria de seguirmos com a inclusão do material.”" />
      <Campo rotulo="Assunto padrão" name="assunto" defaultValue={assunto} maxLength={150} dica="O número SAP do pedido é acrescentado no fim." />
      {a.erro && <Mensagem>{a.erro}</Mensagem>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={a.ocupado} aria-busy={a.ocupado} className={BOTAO_COMPACTO}>
          {a.ocupado ? <LoaderCircle className="size-3.5 animate-spin" /> : <Save className="size-3.5" />} Salvar
        </button>
        {para && <button type="button" onClick={() => setAberto(false)} className={BOTAO_LINHA}>Fechar</button>}
      </div>
    </form>
  );
}
