# Matriz de roteamento

Vale só para o que o pedido do usuário e o CLAUDE.md não decidem (ver "Ordem de precedência" no SKILL.md). Neste projeto,
subagente auxiliar = `haiku` e conselheiro/revisor = `opus`; `sonnet` só com permissão. Comando (teste, build, git) roda no Bash do
agente principal, sem subagente.

| Tarefa | Modelo inicial | Esforço | Escalar quando |
|---|---|---:|---|
| Busca de arquivos, símbolos e referências | haiku | baixo | relações semânticas complexas ou resultado inconsistente |
| Triagem de logs, classificação e extração | haiku | baixo | correlação causal entre serviços |
| Resumo de saída longa de testes (o comando roda no principal) | haiku | baixo | diagnóstico da causa não for evidente |
| Formatação, renomeação e edição mecânica | haiku | baixo | mudança afetar API ou comportamento |
| Bug comum e localizado | sonnet | médio | duas hipóteses falharem ou houver concorrência |
| Feature com especificação e aceite claros | sonnet | médio | mudança atravessar vários subsistemas |
| Testes unitários e integração local | sonnet | médio | estratégia de teste exigir redesenho |
| Refatoração localizada | sonnet | médio | contrato público ou migração de dados mudar |
| Revisão normal de código | sonnet | médio | autenticação, autorização, criptografia ou impacto crítico |
| Arquitetura e planejamento transversal | opus | médio | Opus em alto esforço ainda for insuficiente |
| Race condition, deadlock ou falha intermitente | opus | alto | investigação longa e autônoma continuar inconclusiva |
| Segurança e análise de privilégios | opus | alto | necessário especialista/modelo superior disponível |
| Migração ampla ou mudança irreversível | opus | alto | risco extremo ou extensa execução autônoma |

## Pontuação rápida
Somar 1 ponto para cada condição:
- requisito ambíguo;
- mais de três módulos afetados;
- alteração de contrato público ou dados;
- concorrência, segurança ou desempenho crítico;
- rollback difícil;
- falha prévia de modelo inferior.

Roteamento sugerido:
- 0 pontos: Haiku se mecânico; caso contrário Sonnet.
- 1–2 pontos: Sonnet.
- 3–4 pontos: Opus.
- 5–6 pontos: Opus com esforço alto; considerar modelo superior apenas se disponível e justificável.

## Padrão de pipeline
1. Haiku: mapear arquivos, símbolos e testes relevantes.
2. Sonnet ou Opus: decidir abordagem conforme a pontuação.
3. Sonnet: implementar mudanças bem delimitadas.
4. Agente principal: rodar as verificações no Bash, uma de cada vez (memória).
5. Sonnet ou Opus: revisar apenas quando impacto e risco justificarem.

Evitar o pipeline completo em tarefas pequenas. Nesses casos, executar tudo no modelo principal.
