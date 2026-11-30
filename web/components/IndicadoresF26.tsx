import clsx from "clsx";

/**
 * Peças visuais das sub-abas Indicadores F26 (P1M em Planos, Backlog em Notas), no visual da dashboard Power BI:
 * título "ENG. MANUTENÇÃO – …", faixas e cabeçalhos no verde do site (`--tinta`, o verde de ação da marca, mais
 * próximo do #00A54C original com texto branco legível) e tabelas de agrupamento compactas.
 */
export function TituloF26({ titulo, sub }: { titulo: string; sub?: string }) {
  return (
    <div className="overflow-hidden rounded-cartao border border-borda bg-superficie">
      <div className="bg-[var(--tinta)] px-5 py-3 text-[var(--tinta-texto)]">
        <h2 className="font-display text-[19px] font-semibold uppercase tracking-[0.02em]">{titulo}</h2>
      </div>
      {sub && <p className="px-5 py-2.5 text-[12.5px] text-texto-3">{sub}</p>}
    </div>
  );
}

/** Faixa verde com rótulo (acima dos filtros e das tabelas). */
export function FaixaF26({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={clsx("rounded-lg bg-[var(--tinta)] px-3 py-1.5 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[var(--tinta-texto)]", className)}>
      {children}
    </div>
  );
}

export type CelulaF26 = string | number;

/** Tabela de agrupamento (rótulo + números), cabeçalho verde, rolagem interna e linha de total opcional. */
export function TabelaF26({ titulo, colunas, linhas: todas, total, altura = 300, vazio = "Nada no filtro.", limite = 100 }: {
  titulo: string; colunas: string[]; linhas: CelulaF26[][]; total?: CelulaF26[]; altura?: number; vazio?: string; limite?: number;
}) {
  // agrupamentos grandes (milhares de TAGs/locais): mostra os maiores; o total continua sendo de tudo
  const linhas = todas.slice(0, limite);
  const fmt = (v: CelulaF26) => (typeof v === "number" ? v.toLocaleString("pt-BR") : v);
  return (
    <section className="min-w-0 overflow-hidden rounded-cartao border border-borda bg-superficie" aria-label={titulo}>
      <h3 className="border-b border-borda px-4 py-2.5 font-display text-[14px] font-medium">{titulo}</h3>
      <div className="overflow-auto" style={{ maxHeight: altura }}>
        <table className="w-full border-collapse text-[12.5px]">
          <thead className="sticky top-0 z-[1]">
            <tr className="bg-[var(--tinta)] text-[var(--tinta-texto)]">
              {colunas.map((c, j) => (
                <th key={c} scope="col" style={{ color: "var(--tinta-texto)" }}
                  className={clsx("whitespace-nowrap px-3 py-2 font-semibold", j === 0 ? "text-left" : "text-right")}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {!linhas.length && <tr><td colSpan={colunas.length} className="px-3 py-4 text-texto-3">{vazio}</td></tr>}
            {linhas.map((l, i) => (
              <tr key={i} className="border-b border-borda last:border-0 even:bg-superficie-2/60">
                {l.map((c, j) => (
                  <td key={j} className={clsx("px-3 py-1.5", j === 0 ? "max-w-[260px] truncate text-left" : "num text-right tabular-nums")}
                    title={j === 0 && typeof c === "string" && c.length > 30 ? c : undefined}>{fmt(c)}</td>
                ))}
              </tr>
            ))}
          </tbody>
          {total && linhas.length > 0 && (
            <tfoot className="sticky bottom-0">
              <tr className="border-t border-borda-forte bg-superficie-3 font-semibold">
                {total.map((c, j) => <td key={j} className={clsx("px-3 py-1.5", j === 0 ? "text-left" : "num text-right tabular-nums")}>{fmt(c)}</td>)}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {todas.length > linhas.length && (
        <p className="border-t border-borda px-3 py-1.5 text-[11.5px] text-texto-3">
          Mostrando os {linhas.length.toLocaleString("pt-BR")} maiores de {todas.length.toLocaleString("pt-BR")}; o total é de todos. Use os filtros para ver o resto.
        </p>
      )}
    </section>
  );
}
