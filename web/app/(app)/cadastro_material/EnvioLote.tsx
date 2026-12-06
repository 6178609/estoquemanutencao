"use client";

import { Check, LoaderCircle, Mail } from "lucide-react";
import { useState } from "react";

import { Mensagem } from "@/components/Campos";
import { BOTAO_COMPACTO } from "@/components/ui";
import { type Destinatarios, type ItemEmail, mailto, MAX_LOTE, montarEmail, nomesUnicos, outlookWeb } from "@/lib/cadastroMaterial/email";

import { baixar, useAcao } from "./Formularios";

/** Um pedido que aguarda envio, com o que o e-mail usa e a foto a baixar. */
export interface PedidoLote { id: string; sap: string; descricao: string; tag: string; foto: string; fotoArquivo: string; item: ItemEmail }

const LINK = "font-medium text-acao underline-offset-2 hover:underline";

/**
 * Vários materiais num e-mail só (pedido do usuário, 06/12/2026): o PCM marca os pedidos que aguardam envio, abre um e-mail único
 * no Outlook na Web (resumo + um bloco por material) e baixa as fotos e UMA planilha com uma linha por pedido; depois marca
 * todos como enviados de uma vez.
 */
export function EnvioLote({ pedidos, destinatarios, ext }: { pedidos: PedidoLote[]; destinatarios: Destinatarios; ext: "xlsx" | "xlsm" }) {
  const [marcados, setMarcados] = useState<string[]>([]);
  const [abriu, setAbriu] = useState<null | { abriu: boolean; web: string; ids: string[]; planilha: string; arquivo: string; mailto: string }>(null);
  const a = useAcao();
  const [progresso, setProgresso] = useState("");
  const [erroEml, setErroEml] = useState("");
  const escolhidos = pedidos.filter((p) => marcados.includes(p.id));
  const n = escolhidos.length;
  const limite = Math.min(pedidos.length, MAX_LOTE);
  const todos = n === limite && limite > 0;
  const demais = n > MAX_LOTE;
  const ids = escolhidos.map((p) => p.id);

  const abrir = () => {
    if (!n || demais) return;
    setErroEml("");
    // o mesmo nome que o servidor dá (arquivoLote), sem trazer o gerador de planilha para o navegador
    const dia = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    const arquivoPlanilha = n === 1 ? `Solicitacao_Inclusao_Almoxarifado_SAP_${escolhidos[0].sap.replace(/\D/g, "")}.${ext}` : `Solicitacao_Inclusao_Almoxarifado_${n}_itens_${dia}.${ext}`;
    const planilha = `/api/cadastro_material?${new URLSearchParams({ xlsx: ids.join(",") })}`;
    const email = montarEmail(escolhidos.map((p) => p.item), destinatarios);
    // os downloads vêm antes da aba nova: com a página em foco o navegador mostra o aviso de "vários downloads"
    // o mesmo SAP em dois pedidos: "_2" no nome, para o navegador não trocar por "(1)"
    const nomes = nomesUnicos([...escolhidos.map((p) => p.fotoArquivo), arquivoPlanilha]);
    escolhidos.forEach((p, k) => { if (p.foto) baixar(p.foto, nomes[k]); });
    baixar(planilha, arquivoPlanilha);
    const web = outlookWeb(destinatarios, email);
    const aba = window.open(web, "_blank");
    if (aba) aba.opener = null;
    setAbriu({ abriu: !!aba, web, ids, planilha, arquivo: arquivoPlanilha, mailto: mailto(destinatarios, email) });
  };
  const marcarEnviados = async () => {
    if (!abriu || !confirm(`Marcar ${abriu.ids.length} pedido(s) como enviados?`)) return;
    // ao repetir depois de uma falha, os que já saíram de "Aguardando envio" (marcados antes) são pulados
    const faltam = abriu.ids.filter((id) => pedidos.some((p) => p.id === id));
    let feitos = abriu.ids.length - faltam.length;
    for (const id of faltam) {
      setProgresso(`Marcando ${feitos + 1} de ${abriu.ids.length}…`);
      if (!(await a.rodar({ id, acao: "enviar" }))) break;
      feitos++;
    }
    setProgresso(feitos === abriu.ids.length ? `${feitos} pedido(s) marcados como enviados.` : `${feitos} de ${abriu.ids.length} marcados; veja o erro abaixo e tente de novo.`);
    if (feitos === abriu.ids.length) { setAbriu(null); setMarcados([]); }
  };

  // o .eml passa pela conferência: se não couber (fotos grandes demais) mostra o motivo em vez de baixar um arquivo com o erro
  const baixarEml = async (url: string) => {
    setErroEml("");
    try {
      const r = await fetch(url);
      if (!r.ok) { setErroEml((await r.text()) || "Não foi possível montar o e-mail agora."); return; }
      const nome = /filename="([^"]+)"/.exec(r.headers.get("content-disposition") ?? "")?.[1] ?? "pedidos_material.eml";
      const obj = URL.createObjectURL(await r.blob());
      baixar(obj, nome);
      setTimeout(() => URL.revokeObjectURL(obj), 60_000);
    } catch {
      setErroEml("Sem conexão com o site: tente de novo.");
    }
  };

  if (!pedidos.length) return null;
  return (
    <section aria-labelledby="lote-titulo" className="space-y-3 rounded-cartao border border-borda bg-superficie p-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="lote-titulo" className="font-display text-[17px] font-medium">Enviar vários materiais num e-mail só</h2>
          <p className="mt-0.5 text-[12.5px] text-texto-3">
            Marque os pedidos que aguardam envio: sai um e-mail com o resumo e um bloco por material, as fotos e uma planilha com uma linha por item.
          </p>
        </div>
        <label className="inline-flex min-h-11 items-center gap-2 text-[13px]">
          <input type="checkbox" className="size-4" checked={todos} onChange={(e) => setMarcados(e.target.checked ? pedidos.slice(0, MAX_LOTE).map((p) => p.id) : [])} />
          {pedidos.length > MAX_LOTE ? `Marcar os ${MAX_LOTE} primeiros (de ${pedidos.length})` : `Marcar todos (${pedidos.length})`}
        </label>
      </div>
      <ul className="grid max-h-72 gap-1 overflow-y-auto rounded-xl border border-borda p-1 sm:grid-cols-2" aria-label="Pedidos aguardando envio">
        {pedidos.map((p) => (
          <li key={p.id}>
            <label className="flex min-h-11 cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 hover:bg-superficie-2">
              <input type="checkbox" className="mt-1 size-4 shrink-0" checked={marcados.includes(p.id)}
                onChange={(e) => setMarcados((m) => (e.target.checked ? [...m, p.id] : m.filter((x) => x !== p.id)))} />
              <span className="min-w-0 text-[13px]">
                <span className="num font-medium">SAP {p.sap}</span> · {p.descricao}
                <span className="block text-[12px] text-texto-3">{p.tag}{p.foto ? "" : " · sem foto"}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={!n || demais || !destinatarios.para.length} onClick={abrir} className={BOTAO_COMPACTO}
          title="Abre um e-mail único no Outlook na Web (nova aba) e baixa as fotos e a planilha com todos os itens">
          <Mail className="size-3.5" /> Abrir e-mail no Outlook ({n})
        </button>
        {demais && <span className="text-[12px] text-[var(--selo-critico-texto)]">No máximo {MAX_LOTE} pedidos por e-mail ({n} marcados).</span>}
        {!destinatarios.para.length && <span className="text-[12px] text-[var(--selo-critico-texto)]">Sem destinatários: preencha “Destinatários do e-mail” acima.</span>}
      </div>
      {abriu && (
        <div className="space-y-2 text-[12px] text-texto-3" role="status">
          <p>
            {abriu.abriu ? <>O Outlook na Web abriu o e-mail com {abriu.ids.length} item(ns) numa aba nova. </>
              : <>O navegador bloqueou a aba nova: <a href={abriu.web} target="_blank" rel="noopener noreferrer" className={LINK}>abrir o e-mail no Outlook na Web</a>. </>}
            <b>As fotos e a planilha foram baixadas</b>: arraste-as da barra de downloads para o e-mail (ou “Anexar” → pasta Downloads).
            {" "}Se faltar algum arquivo: <a href={abriu.planilha} download={abriu.arquivo} className={LINK}>baixar a planilha de novo</a>.
            {" "}Outras opções: <a href={abriu.mailto} className={LINK}>abrir no programa de e-mail do PC</a> ou
            {" "}<a href={`/api/cadastro_material?${new URLSearchParams({ eml: abriu.ids.join(",") })}`} className={LINK}
              onClick={(e) => { e.preventDefault(); void baixarEml(e.currentTarget.href); }}>baixar o e-mail já com os anexos (.eml)</a>.
          </p>
          <button type="button" disabled={a.ocupado} onClick={() => void marcarEnviados()} className={BOTAO_COMPACTO}>
            {a.ocupado ? <LoaderCircle className="size-3.5 animate-spin" /> : <Check className="size-3.5" />} {abriu.ids.length === 1 ? "Marcar como enviado" : `Marcar os ${abriu.ids.length} como enviados`}
          </button>
        </div>
      )}
      {progresso && <p className="text-[12px] text-texto-2" role="status">{progresso}</p>}
      {erroEml && <Mensagem>{erroEml}</Mensagem>}
      {a.erro && <Mensagem>{a.erro}</Mensagem>}
    </section>
  );
}
