import { AbasVisao } from "@/components/PaginaWcm";
import { contexto } from "@/lib/wcm/contexto";
import { descrever } from "@/lib/wcm/filtros";
import * as hh from "@/lib/wcm/hh";
import * as ind from "@/lib/wcm/indicadores";
import { inicioDoMes } from "@/lib/wcm/util";

import { param } from "../execucao/_ui/memo";
import { Controles } from "../planos/_comum/Controles";
import { atalhos, fimDoMes, iso, periodo } from "../planos/_comum/params";
import { EquipeCadastro, MigrarEquipe, type MembroLinha } from "../gestao_hh/EquipeCadastro";
import { GestaoHh, type PessoaLinha } from "../gestao_hh/GestaoHh";

const VISOES = ["Pessoas", "Cadastro", "Ausências", "Calendário"];

/**
 * Sub-aba Equipe do Controle de HH (pedido do usuário, 30/11/2026; era a aba Gerenciador de HH): cadastro da equipe
 * (quem é, cargo, centro, turma, ativo), jornada e % disponível de cada pessoa e todas as ausências (férias, afastamento,
 * treinamento, folga…). O cadastro (hh_disponibilidade.json) alimenta o Controle de HH, Treinamentos e férias, o Mapa 52 e
 * os indicadores. Sub-abas pela chave `eq` (a `visao` é a do Controle de HH).
 */
export async function Equipe({ params, edita }: { params: Record<string, string | string[] | undefined>; edita: boolean }) {
  const c = await contexto(params);
  const cad = c.cad.hh;
  const doCadastro = hh.temEquipeCadastrada(cad);
  const equipe = c.b.equipe.dados ?? [];
  const membros: MembroLinha[] = doCadastro
    ? hh.equipeDoCadastro(cad, { comDesligados: true }).map((p) => ({ np: p.np, nome: p.nome, cargo: p.cargo, especialidade: p.especialidade,
      centro: p.centroTrabalho, area: p.area, turma: p.turma, supervisor: p.supervisor, ativo: p.ativo }))
    : equipe.map((p) => ({ np: p.np, nome: p.nome, cargo: p.cargo, especialidade: p.especialidade, centro: p.centroTrabalho, area: p.area,
      turma: p.turma, supervisor: p.supervisor, ativo: true }));

  // período próprio da sub-aba (eqde/eqate; padrão: mês atual de Brasília) — o Controle de HH não tem a barra de filtros
  const hoje = c.b.calendario;
  const [ini, fim] = periodo(params, "eqde", "eqate", [inicioDoMes(hoje), fimDoMes(inicioDoMes(hoje))]);
  const horasSemana = ind.horasSemanaDe(c.cad.metas);
  const disp = hh.disponibilidade(hh.pessoas(equipe, cad, horasSemana), cad, ini, fim);
  const atual = param(params, "eq");
  const visao = VISOES.includes(atual) ? atual : equipe.length ? VISOES[0] : VISOES[1];
  const linhas: PessoaLinha[] = disp.map((p) => ({
    np: p.np, nome: p.nome, cargo: p.cargo, especialidade: p.especialidade, centro: p.centroTrabalho, area: p.area, turma: p.turma,
    jornada: p.jornada, disponivel: p.disponivel, conta: p.contaNaCapacidade, obs: p.observacao, diasAusente: p.diasAusente,
    horasBrutas: p.horasBrutas, horasAusente: p.horasAusente, horasDisp: p.horasDisponiveis,
  }));
  return (
    <div className="space-y-4">
      <p className="text-[13px] text-texto-3">
        A equipe da manutenção, a jornada, o % disponível e as ausências de cada pessoa ({descrever(ini, fim)}) — o mesmo cadastro
        usado nas horas disponíveis, em Treinamentos e férias, no Mapa 52 e nos indicadores.
      </p>
      <Controles controles={[{ tipo: "periodo", de: "eqde", ate: "eqate", valorDe: iso(ini), valorAte: iso(fim), rotulo: "Período",
        atalhos: atalhos(hoje, ["Este mês", "Mês passado", "Próximo mês", "Ano atual"]) }]} />
      {!doCadastro && equipe.length > 0 && <MigrarEquipe nPlanilha={equipe.length} edita={edita} />}
      <AbasVisao visoes={VISOES} atual={visao} params={params} chave="eq" />
      {visao === "Cadastro"
        ? <EquipeCadastro membros={membros} edita={edita} doCadastro={doCadastro} />
        : <GestaoHh visao={visao} pessoas={linhas} ausencias={hh.ausencias(cad).map((a) => ({ ...a }))} hoje={hoje} ini={ini} fim={fim}
          edita={edita} horasSemana={horasSemana} tipos={hh.TIPOS_AUSENCIA} />}
    </div>
  );
}
