import { AlertTriangle, ArrowLeft, BookOpen, ChevronRight, ClipboardList, Pencil } from "lucide-react";
import Link from "next/link";

import { BOTAO_COMPACTO, Selo } from "@/components/ui";
import { documentosDe } from "@/lib/dados/documentos";
import { caminho, descendentes, inativo, nivelDe } from "@/lib/equipamentos/lista";
import { brl } from "@/lib/formato";
import { campoDoEquipamento } from "@/lib/wcm/campoGeral";
import type { Contexto } from "@/lib/wcm/contexto";
import type { Equipamento } from "@/lib/wcm/preparo";

import { Cartao } from "./_ui/Blocos";
import { hrefCom, type Params } from "./_ui/url";
import { FichaOrdens } from "./Analise";
import { Documentos } from "./biblioteca/Documentos";
import { infoCad, mapaEstoque, pecasDe } from "./dados";
import { arvoreDe, SELO_ABC } from "./Lista";
import { ROTULO_CAMPO, V_ANALISE, V_CADASTRO } from "./logica";
import { SeloPeca } from "./SeloPeca";

/**
 * Ficha única do ativo (/equipamentos?eq=<código>): dados do IH08, caminho e filhos na árvore do ativo, histórico de
 * ordens e notas (a ficha da Análise), peças vinculadas e os manuais/documentos (os mesmos da Biblioteca do ativo).
 */

const MAX_FILHOS = 100;
const semZeros = (s: string) => s.trim().toUpperCase().replace(/^0+(?=.)/, "");

export async function FichaAtivo({ c, params, eq, cadastra }: { c: Contexto; params: Params; eq: string; cadastra: boolean }) {
  const eqs = c.b.equipamentos.dados ?? [];
  const alvo = semZeros(eq);
  const e: Equipamento | undefined = eqs.find((x) => x.equipamento === eq) ?? eqs.find((x) => semZeros(x.equipamento) === alvo);
  const cod = e?.equipamento ?? eq;
  const arv = arvoreDe(eqs);
  const porCodigo = new Map(eqs.map((x) => [x.equipamento, x]));
  const [campoEq, docs, est] = await Promise.all([campoDoEquipamento(c), documentosDe(cod), mapaEstoque()]);
  const temOrdens = !!c.b.ordens.dados?.some((o) => o.equipChave === cod);
  // notas da IW28 sem ordem também abrem o histórico (a ficha da Análise mostra notas e quebras mesmo sem ordem)
  const temNotas = !!c.b.notas.dados?.some((n) => n.equipChave === cod);
  const temCad = cod in c.cad.equipamentos;
  const info = infoCad(c, cod);
  const tag = e?.campo || campoEq(cod);
  const nome = e?.denominacao || String(info.nome ?? "");
  const voltar = hrefCom(params, { eq: null });
  const linkEq = (x: string) => hrefCom(params, { eq: x });
  const rotuloEq = (x: string) => {
    const o = porCodigo.get(x);
    return [o?.campo, o?.denominacao].filter(Boolean).join(" · ") || x;
  };

  const voltarLink = (
    <Link prefetch={false} href={voltar} scroll={false} className="inline-flex min-h-11 items-center gap-1.5 text-[13.5px] font-medium text-texto-2 hover:text-texto">
      <ArrowLeft className="size-4" /> Voltar à lista
    </Link>
  );
  if (!e && !temOrdens && !temNotas && !temCad) {
    return (
      <div className="space-y-3">
        {voltarLink}
        <p className="text-[13.5px] text-texto-3">Equipamento <b>{eq}</b> não encontrado no IH08, nas ordens, nas notas nem no cadastro do site.</p>
      </div>
    );
  }

  const { pais, ciclo } = e ? caminho(arv, cod) : { pais: [], ciclo: false };
  const filhos = arv.filhos.get(cod) ?? [];
  const nDesc = descendentes(arv, cod);
  const paiFora = arv.paiInexistente.get(cod);
  const inat = e ? inativo(e) : false;
  const pecas = pecasDe(c, cod, est);

  const campos: [string, React.ReactNode][] = e ? [
    ["Equipamento", <span key="c" className="font-mono">{e.equipamento}</span>], ["Denominação", e.denominacao || "—"], [ROTULO_CAMPO + " (TAG)", e.campo || "—"],
    ["Código ABC", e.codigoAbc ? <>{e.codigoAbc}{e.origemAbc === "IW28" && <span className="text-texto-3"> (da nota)</span>}</> : "—"],
    ["Localização", e.localizacao || "—"], ["Local de instalação", e.local || "—"], ["Centro de custo", e.centroCusto || "—"],
    ["Centro de trabalho", e.centroTrabalho || "—"], ["Status do sistema", <span key="s" className="font-mono text-[12.5px]">{e.statusSistema || "—"}</span>],
    ["Status do usuário", <span key="u" className="font-mono text-[12.5px]">{e.statusUsuario || "—"}</span>], ["Nº de inventário", e.inventario || "—"],
    ["Equipamento superior", e.superior ? (porCodigo.has(e.superior)
      ? <Link key="p" prefetch={false} href={linkEq(e.superior)} scroll={false} className="text-[var(--acao)] hover:underline">{e.superior}</Link>
      : <>{e.superior} <span className="text-texto-3">(fora da base)</span></>) : "—"],
    ...(e.valorAquisicao ? [["Valor de aquisição", brl(e.valorAquisicao)] as [string, React.ReactNode]] : []),
  ] : [];

  return (
    <div className="space-y-6">
      {voltarLink}

      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <span className="font-mono text-[12.5px] text-texto-3">{cod}</span>
          {e?.codigoAbc && <Selo cor={SELO_ABC[e.codigoAbc] ?? "cinza"}>Classe {e.codigoAbc}</Selo>}
          {inat && <Selo cor="vermelho">Inativo</Selo>}
          {e && <Selo cor={nivelDe(arv, cod) === "filho" ? "cinza" : "azul"}>{nivelDe(arv, cod) === "filho" ? "Filho" : "Raiz"}</Selo>}
          {!e && <Selo cor="laranja">Fora do IH08</Selo>}
        </div>
        <h2 className="text-balance font-display text-[24px] font-medium tracking-[-0.02em]">
          {tag ? <>{tag} <span className="text-texto-3">·</span> </> : null}{nome || "—"}
        </h2>
        <div className="flex flex-wrap gap-2">
          <Link prefetch={false} href={`/equipamentos/biblioteca?${new URLSearchParams({ eq: cod })}`} className={BOTAO_COMPACTO}><BookOpen className="size-3.5" /> Biblioteca do ativo</Link>
          {temOrdens && <Link prefetch={false} href={`/equipamentos?${new URLSearchParams({ visao: V_ANALISE, eq: cod })}#ficha`} className={BOTAO_COMPACTO}><ClipboardList className="size-3.5" /> Análise pelas ordens</Link>}
          {cadastra && <Link prefetch={false} href={`/equipamentos?${new URLSearchParams({ visao: V_CADASTRO, form: cod })}#form`} className={BOTAO_COMPACTO}><Pencil className="size-3.5" /> {temCad ? "Editar cadastro" : "Cadastrar no site"}</Link>}
        </div>
      </header>

      {/* árvore do ativo */}
      {e && (
        <section aria-labelledby="arvore" className="space-y-3">
          <h3 id="arvore" className="font-display text-[18px] font-medium">Árvore do ativo</h3>
          <nav aria-label="Caminho do ativo" className="rounded-cartao border border-borda bg-superficie px-4 py-3">
            <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13.5px]">
              {pais.map((p) => (
                <li key={p} className="inline-flex min-w-0 items-center gap-1.5">
                  <Link prefetch={false} href={linkEq(p)} scroll={false} className="break-words text-[var(--acao)] hover:underline">{rotuloEq(p)}</Link>
                  <ChevronRight className="size-3.5 shrink-0 text-texto-3" aria-hidden="true" />
                </li>
              ))}
              <li aria-current="page" className="break-words font-medium">{rotuloEq(cod)}</li>
            </ol>
            {!pais.length && <p className="mt-1 text-[12.5px] text-texto-3">{paiFora ? `Raiz: o equipamento superior ${paiFora} não está no IH08.` : "Raiz: sem equipamento superior."}</p>}
            {ciclo && <p className="mt-2 flex items-center gap-1.5 text-[12.5px] text-texto-2"><AlertTriangle className="size-3.5 text-[var(--st-serio)]" aria-hidden="true" /> A hierarquia do SAP volta para um equipamento já visto (ciclo); o caminho para ali.</p>}
          </nav>
          <Cartao titulo={`Filhos (${filhos.length})`} sub={nDesc > filhos.length ? `${nDesc} equipamentos abaixo dele no total (filhos, netos…)` : undefined}>
            {!filhos.length ? <p className="text-[13.5px] text-texto-3">Nenhum equipamento abaixo deste no IH08.</p> : (
              <ul className="divide-y divide-borda">
                {filhos.slice(0, MAX_FILHOS).map((f) => {
                  const o = porCodigo.get(f);
                  const n = arv.filhos.get(f)?.length ?? 0;
                  return (
                    <li key={f}>
                      <Link prefetch={false} href={linkEq(f)} scroll={false} className="flex min-h-11 flex-wrap items-center gap-x-2 gap-y-0.5 py-2 text-[13.5px] transition hover:bg-superficie-2">
                        <span className="font-mono text-[12.5px] text-alp-azul">{f}</span>
                        {o?.campo && <span className="font-medium">{o.campo}</span>}
                        <span className="min-w-0 break-words text-texto-2">{o?.denominacao || "—"}</span>
                        {o && inativo(o) && <Selo cor="vermelho">Inativo</Selo>}
                        {n > 0 && <span className="text-[12px] text-texto-3">{n} filho{n > 1 ? "s" : ""}</span>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
            {filhos.length > MAX_FILHOS && <p className="mt-2 text-[12.5px] text-texto-3">Mostrando {MAX_FILHOS} de {filhos.length}.</p>}
          </Cartao>
        </section>
      )}

      {/* dados do IH08 */}
      {e && (
        <Cartao titulo="Dados do SAP (IH08)">
          <dl className="grid gap-x-6 gap-y-3 text-[13.5px] sm:grid-cols-2 lg:grid-cols-4">
            {campos.map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-[12px] text-texto-3">{k}</dt><dd className="break-words font-medium">{v}</dd></div>)}
          </dl>
        </Cartao>
      )}

      {/* ordens e notas (a ficha da Análise) */}
      <section aria-labelledby="historico" className="space-y-3">
        <h3 id="historico" className="font-display text-[18px] font-medium">Ordens, notas e componentes</h3>
        {temOrdens || temNotas ? <FichaOrdens c={c} sel={cod} nome={nome} campo={tag} est={est} cadastra={cadastra} semTitulo /> : (
          <div className="grid gap-4 lg:grid-cols-2">
            <p className="text-[13.5px] text-texto-3">{c.b.ordens.dados ? "Nenhuma ordem deste equipamento no IW38." : "A base IW38 (ordens) ainda não foi enviada."}</p>
            <Cartao titulo="Componentes vinculados" sub="cadastro do site">
              {!pecas.length ? <p className="text-[13.5px] text-texto-3">Nenhum componente vinculado.</p> : (
                <ul className="divide-y divide-borda">
                  {pecas.map((p) => (
                    <li key={p.codigo} className="py-2 text-[13.5px]">
                      <div className="flex flex-wrap items-center gap-1.5"><span className="font-mono text-[12.5px] text-alp-azul">{p.codigo}</span><SeloPeca p={p} /></div>
                      <div className="text-texto-2">{p.descricao || "—"}</div>
                    </li>
                  ))}
                </ul>
              )}
            </Cartao>
          </div>
        )}
      </section>

      {/* manuais e documentos (os da Biblioteca do ativo) */}
      <section aria-labelledby="documentos" className="space-y-3">
        <div>
          <h3 id="documentos" className="font-display text-[18px] font-medium">Manuais e documentos <span className="text-texto-3">({docs.length})</span></h3>
          <p className="mt-1 text-[13px] text-texto-3">Os mesmos da Biblioteca do ativo — arquivo (PDF ou imagem) ou link.{cadastra ? "" : " Só editor ou administrador adiciona."}</p>
        </div>
        <Documentos eq={cod} edita={cadastra}
          docs={docs.map((d) => ({ id: d.id, titulo: d.titulo, tipo: d.tipo, tamanho: d.tamanho, em: d.em, por: d.por, url: d.url }))} />
      </section>
    </div>
  );
}
