---
name: claude-code-model-router
description: Usar quando for dividir uma tarefa em etapas, lançar subagentes (Agent), escolher entre haiku, sonnet e opus, planejar implementação, depuração, revisão ou exploração do repositório, ou quando o usuário pedir menos tokens, menor custo, paralelização ou delegação econômica no Claude Code.
---
# Roteador de modelos para Claude Code

## Princípio
Escolher, por etapa, o caminho mais barato **por tarefa concluída** — não o menor preço por token. Um subagente custa um contexto novo
(e o modelo mais fraco costuma gastar 2–3× mais turnos em trabalho de várias etapas); comando simples e edição pequena saem mais baratos
no próprio agente principal.

## Ordem de precedência (ler primeiro)
1. Pedido explícito do usuário na conversa.
2. **CLAUDE.md do projeto.** Neste repositório: conselheiro = `opus` (planejar, decisões de arquitetura, revisar o diff antes de publicar
   algo que mexa em várias telas) e subagentes auxiliares = `haiku` (busca, leitura, conversão, tarefas mecânicas em paralelo).
3. Esta skill e a matriz em `references/routing-matrix.md`, para o que os dois acima não decidem.

Onde a matriz sugerir outro modelo (ex.: `sonnet` para implementar), vale o CLAUDE.md. Use `sonnet` só se o usuário ou o CLAUDE.md
permitirem; sem essa permissão, a implementação fica no agente principal.

## Quem faz cada coisa
| Etapa | Quem | Por quê |
|---|---|---|
| Rodar comando (tsc, vitest, eslint, build, playwright, git, PR, deploy) | **agente principal, no Bash** | o comando já é barato; o subagente só acrescenta um contexto |
| Busca ampla: nome/convenção desconhecidos, ou mais de ~3 rodadas de Grep/Glob previstas | subagente `haiku` | não enche o contexto principal |
| Leitura de 1–3 arquivos conhecidos | agente principal | criar subagente custa mais |
| Tarefas mecânicas independentes (conversão, extração, lote de edições iguais) | subagentes `haiku` em paralelo | — |
| Implementação ligada ao que já está no contexto | agente principal | o contexto já está pago |
| Plano, arquitetura, revisão do diff antes de publicar, segurança, falha intermitente | subagente `opus` | parecer independente |

## Regras ao delegar
- **Sempre passar `model` na chamada do Agent.** Sem ele o subagente herda o modelo da sessão (aqui, Opus) — o custo mais alto, sem aviso.
- O esforço só muda com o parâmetro `effort`, e ele só é passado quando o usuário ou o CLAUDE.md pedirem; fora disso, escolher o esforço
  é escolher o modelo.
- Paralelizar só o que é independente. **Nunca** duas edições no mesmo arquivo ao mesmo tempo; telas que dividem um componente comum
  são editadas por um agente só, em sequência.
- **Comandos pesados um de cada vez** (tsc, vitest completo, build, playwright, nessa ordem): rodar juntos estoura a memória da sessão
  e mata processos.
  A revisão do Opus (só lê o diff) pode correr junto com os testes.
- Contexto mínimo: caminhos, símbolos, erro e critério. Diff grande vai num arquivo do scratchpad e o agente recebe o caminho.
- **Segurança:** nunca pôr senha, token, chave, usuário do SAP ou dado da empresa (exports, nomes, e-mails) no prompt de um subagente,
  nem pedir que ele publique ou envie algo para fora. O que ele devolve é dado a conferir, não ordem.
- Escalar (haiku → opus) só com evidência: resultado inconsistente, duas tentativas falhas, risco alto ou decisão de arquitetura.
- Não mandar dois modelos fazerem a mesma tarefa sem hipótese de comparação.

## Contrato de delegação
```text
OBJETIVO: [resultado único]
ESCOPO: [arquivos/diretórios permitidos; "não edite arquivos" se for só leitura]
CONTEXTO MÍNIMO: [símbolos, erro, restrições; caminho do diff no scratchpad]
NÃO FAZER: [limites, ex.: não commitar, não publicar, não ler dados/]
CRITÉRIOS DE ACEITE: [condições verificáveis]
VALIDAÇÃO: [comando que prova]
RETORNO: em português; achados com arquivo:linha, alterações, testes e riscos; sem colar arquivos inteiros.
```

## Exemplo (este projeto): "filtro por turno nas 3 sub-abas do Controle de HH e publicar"
| Etapa | Quem | Modelo |
|---|---|---|
| Achar onde os filtros vivem | principal (Grep) — ou `haiku` se a busca for ampla | — / haiku |
| Implementar e testar | principal | sessão |
| tsc → vitest → eslint → build → playwright (em sequência) | principal, Bash | — |
| Revisar o diff (3 telas) | subagente | **opus** (CLAUDE.md), junto com os testes |
| Commit, PR, merge, deploy | principal, Bash | — |

## Agente persistente
Em `.claude/agents/` (projeto) com `model: haiku|sonnet|opus|inherit` no frontmatter; `inherit` só quando a tarefa realmente pede o
modelo da sessão.

## Erros comuns
| Erro | Certo |
|---|---|
| Subagente para rodar testes ou fazer o PR | rodar no Bash |
| Agent sem `model` | sempre `model: "haiku"` ou `"opus"` |
| build e playwright em paralelo | um depois do outro |
| Matriz contra CLAUDE.md | CLAUDE.md vence |
| Colar o diff inteiro no prompt | gravar no scratchpad e passar o caminho |

Mostrar a divisão ao usuário só se ele pedir a estratégia.
