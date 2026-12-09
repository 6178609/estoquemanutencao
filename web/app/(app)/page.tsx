import { redirect } from "next/navigation";

import { destinoInicial } from "@/lib/auth/acesso";
import { exigir } from "@/lib/auth/sessao";

export const dynamic = "force-dynamic";

/**
 * Página inicial: não é uma aba. Leva ao Painel Geral; quem não vê o painel vai para a primeira aba que vê no menu
 * (quem tem o Estoque e não tem o Painel vai direto para o Estoque; quem não tem nenhuma aba, para Minha conta).
 */
export default async function Inicio() {
  redirect(destinoInicial(await exigir()));
}
