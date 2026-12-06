"use client";

import { Check, LoaderCircle, Mail, Pencil, Plus, RotateCcw, Save, Trash2, Upload, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";

import { Campo, ENTRADA, Mensagem } from "@/components/Campos";
import { BOTAO_COMPACTO, BOTAO_PRIMARIO, BOTAO_SECUNDARIO } from "@/components/ui";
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

function useAcao() {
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

export interface PedidoTela { id: string; descricao: string; sap: string; tag: string; observacao: string }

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
/** `web` = Outlook na Web (o botão); `mailto` = programa de e-mail do PC; `eml` = rascunho com a foto em anexo. */
export interface LinksEmail { eml: string; web: string; mailto: string; foto: string; semDestinatarios: boolean }

/** Foto do pedido em PNG (o formato que a área de transferência aceita), redesenhada no navegador. */
async function fotoPng(url: string): Promise<Blob> {
  const r = await fetch(url);
  if (!r.ok) throw new Error("foto");
  const img = await createImageBitmap(await r.blob());
  const escala = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * escala); c.height = Math.round(img.height * escala);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok, erro) => c.toBlob((b) => (b ? ok(b) : erro(new Error("png"))), "image/png"));
}

/**
 * Copia a foto e abre o Outlook na Web numa aba nova, com o e-mail preenchido (pedido do usuário, 06/12/2026: sempre pelo
 * navegador). A cópia vem antes: depois que a aba nova abre, a página perde o foco e o navegador recusa a área de transferência.
 */
async function abrirNoOutlook(email: LinksEmail): Promise<{ copiou: boolean; abriu: boolean }> {
  let copiou = false;
  if (email.foto && typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    try {
      // a promessa vai direto no ClipboardItem: o clique ainda vale como gesto do usuário
      await navigator.clipboard.write([new ClipboardItem({ "image/png": fotoPng(email.foto) })]);
      copiou = true;
    } catch { /* sem permissão ou navegador antigo: a pessoa anexa a foto */ }
  }
  const aba = window.open(email.web, "_blank");
  if (aba) aba.opener = null;
  return { copiou, abriu: !!aba };
}

/** Ações de um pedido: só as que valem para quem está vendo (conferidas de novo no servidor). */
export function AcoesPedido({ pedido, pode, email }: { pedido: PedidoTela; pode: Permissoes; email?: LinksEmail }) {
  const a = useAcao();
  const [aberto, setAberto] = useState<"" | "editar" | "cancelar">("");
  const [abriu, setAbriu] = useState<null | { copiou: boolean; abriu: boolean }>(null);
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
            title="Abre o e-mail pronto no Outlook na Web (nova aba) e copia a foto do material para colar (Ctrl+V)"
            onClick={async () => setAbriu(await abrirNoOutlook(email))}>
            <Mail className="size-3.5" /> Abrir e-mail no Outlook
          </button>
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
          {abriu.copiou
            ? <>A <b>foto foi copiada</b>: clique no fim do texto do e-mail e cole (Ctrl+V). </>
            : email.foto ? <><a href={email.foto} download className="font-medium text-acao underline-offset-2 hover:underline">Baixe a foto</a> e anexe. </> : null}
          Depois de enviar, clique em “Marcar como enviado”.
          {" "}Outras opções: <a href={email.mailto} className="font-medium text-acao underline-offset-2 hover:underline">abrir no programa de e-mail do PC</a>
          {" "}ou <a href={email.eml} download className="font-medium text-acao underline-offset-2 hover:underline">baixar o e-mail já com a foto em anexo (.eml)</a>.
        </p>
      )}
      {recado}
    </div>
  );
}

/** Destinatários e assunto padrão do e-mail (só o PCM vê e grava). */
export function EditorDestinatarios({ para, cc, assunto }: { para: string; cc: string; assunto: string }) {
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
