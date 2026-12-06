---
name: claude-code-model-router
description: roteia tarefas e subtarefas no claude code entre haiku, sonnet, opus e, quando disponível, um modelo superior, priorizando menor custo total sem comprometer qualidade. usar ao planejar implementações, depurar, revisar código, explorar repositórios, criar subagentes, executar testes ou dividir trabalhos complexos. também usar quando o usuário pedir redução de tokens, seleção de modelo, paralelização ou delegação econômica no claude code.
---
# Roteador de modelos para Claude Code

## Objetivo
Escolher o menor modelo capaz de concluir cada etapa com confiabilidade. Otimizar custo por tarefa concluída, não apenas preço por token.

## Procedimento obrigatório
1. Classificar a solicitação por ambiguidade, risco, alcance e necessidade de raciocínio.
2. Manter no modelo principal tarefas pequenas que custariam menos do que criar um subagente.
3. Dividir somente tarefas independentes, volumosas ou com especialidades distintas.
4. Consultar `references/routing-matrix.md` para selecionar modelo e esforço.
5. Antes de delegar, fornecer ao subagente escopo, arquivos permitidos, critérios de aceite e formato de retorno.
6. Exigir retorno resumido: conclusões, arquivos/linhas relevantes, alterações, testes e riscos. Não pedir reprodução extensa do contexto.
7. Escalar apenas após evidência de insuficiência: ambiguidade não resolvida, duas tentativas falhas, risco alto ou necessidade de decisão arquitetural.
8. Após implementação, verificar com testes focados. Usar revisão independente somente se o impacto justificar o custo.

## Regras de economia
- Usar `haiku` para localizar, extrair, classificar, listar, resumir logs e executar verificações mecânicas.
- Usar `sonnet` para implementação bem especificada, correção comum, testes, refatoração localizada e revisão normal.
- Usar `opus` para arquitetura, falhas intermitentes complexas, segurança, migrações críticas e planejamento transversal.
- Usar modelo superior a Opus somente quando disponível e quando Opus falhar ou a tarefa for excepcionalmente difícil e de alto impacto.
- Preferir aliases (`haiku`, `sonnet`, `opus`) para acompanhar versões recomendadas. Fixar ID completo apenas quando reprodutibilidade for obrigatória.
- Não criar subagente para resposta curta, edição trivial em um arquivo ou comando simples.
- Não delegar a dois modelos a mesma tarefa sem hipótese de comparação explícita.
- Não enviar histórico completo. Enviar apenas contexto mínimo, caminhos, símbolos, erros e critérios relevantes.
- Limitar exploração por agente a diretórios e padrões necessários.
- Paralelizar somente trabalhos independentes. Tarefas dependentes devem ser sequenciais.

## Formato da decisão
Antes de executar trabalho complexo, produzir internamente uma tabela curta:

| Etapa | Modelo | Esforço | Motivo | Saída esperada |
|---|---|---|---|---|

Não mostrar a tabela ao usuário, salvo se ele pedir a estratégia de divisão.

## Modelo de delegação
Usar este contrato ao criar subagentes:

```text
OBJETIVO: [resultado único]
ESCOPO: [arquivos/diretórios permitidos]
CONTEXTO MÍNIMO: [símbolos, erro, restrições]
NÃO FAZER: [limites]
CRITÉRIOS DE ACEITE: [condições verificáveis]
VALIDAÇÃO: [testes/comandos]
RETORNO: resumo com achados, arquivos e linhas, alterações, testes e riscos; sem colar arquivos inteiros.
```

## Implementação no Claude Code
Ao propor agente persistente, usar arquivo em `.claude/agents/` no projeto ou `~/.claude/agents/` globalmente, definindo `model: haiku`, `model: sonnet`, `model: opus` ou `model: inherit` no frontmatter.

Exemplo econômico:

```yaml
---
name: repo-explorer
description: Localizar símbolos, chamadas e arquivos sem editar.
tools: Read, Grep, Glob
model: haiku
---
Localize somente o solicitado. Retorne caminhos, linhas e um resumo curto. Não edite arquivos.
```

## Resultado ao usuário
Entregar diretamente a solução. Quando solicitado, explicar a divisão em português, indicando:
- modelo por etapa;
- motivo objetivo;
- etapas paralelas;
- condições de escalonamento;
- mecanismos aplicados para limitar tokens.
