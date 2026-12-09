# Segurança do site (web/)

Auditoria completa em 01/12/2026 (pedido do usuário: "deixar o app 100% seguro"). Sem dados da empresa neste arquivo.
Testes das correções: `web/testes/seguranca.test.ts` (vitest) e `web/e2e/seguranca.spec.ts` (Playwright).

## O que foi auditado

| Área | Situação encontrada |
| --- | --- |
| Senha | PBKDF2-SHA256, 260 mil iterações, sal de 16 bytes, comparação em tempo constante e cálculo mesmo para usuário inexistente (o tempo não revela quem existe). Senha: 8+ caracteres com letras e números. |
| Sessão | Token aleatório de 32 bytes; só o hash fica no cadastro. Cookie HttpOnly, Secure (produção), SameSite=Lax; 12 h ou 30 dias ("manter conectado"); saída por inatividade (30 min) também no servidor. Trocar a senha derruba os outros aparelhos; "Desconectar todos", desativar e redefinir a senha limpam as sessões. |
| Força bruta | Login: 5 erros → 5 min de bloqueio por NP; 40 erros em 15 min do mesmo IP (qualquer NP, contra "password spraying") → 15 min de bloqueio do IP (`lib/auth/limiteIp.ts`, generoso porque a fábrica sai por um IP só). Primeiro administrador: código de configuração com bloqueio. Pedido de acesso: 1 a cada 10 min por navegador e no máximo 30 pendentes. Envio de arquivos: limite por pessoa. |
| Mensagens | "Login ou senha incorretos" igual para NP inexistente e senha errada. |
| Demonstração | Sem atalho quando há dados reais; gravações ficam só na memória do servidor. |
| Autorização | As 34 rotas de API e as 11 arquivos de server actions conferem sessão + aba (`autorizar`/`exigir`) + perfil (`podeEditar`, `ehAdmin`, Terceiro/Manutentor) no servidor. Rotinas agendadas (`/api/avisos/treinamentos`, `/api/fotos/buscar`) só com `CRON_SECRET` em tempo constante. Preço/valor só com `podeVerValores` (Estoque, UBM, Machine Ledger, Planta 3D, histórico IW13). |
| Entrada | Arquivos pela assinatura dos bytes (PDF, JPEG, PNG, WebP; SVG não é aceito), tamanho máximo, caminho no repositório de dados montado só com id/hash validados (sem path traversal), nomes de arquivo limpos no `Content-Disposition`, JSON com limite (`lerJsonLimitado`). |
| SSRF | Busca de foto/página de produto: só https, porta padrão, sem usuário/senha, DNS conferido (todo IP público, inclusive na conexão — contra rebinding), até 3 redirecionamentos conferidos um a um, tempo e tamanho máximos. Provedores de busca: endereços fixos. |
| XSS | Sem `dangerouslySetInnerHTML` com texto do usuário (só o SVG do QR, gerado pelo pacote, e a etiqueta com texto escapado). Links de dados só http(s). Arquivos enviados abrem com `nosniff` e imagem com `CSP: sandbox`. |
| Cabeçalhos | CSP sem `'unsafe-eval'` (só `'wasm-unsafe-eval'`, para a IA das fotos do Controle de HH rodar no navegador), `frame-ancestors 'none'`, `object-src 'none'`, `base-uri`/`form-action 'self'`; HSTS 2 anos; X-Frame-Options DENY; nosniff; Referrer-Policy; Permissions-Policy (câmera/microfone/localização desligados — a foto do celular usa o seletor de arquivo, que não precisa deles); sem `X-Powered-By`. |
| Segredos | Nenhuma chave no repositório nem no histórico (só valores fictícios nos testes); nenhuma variável `NEXT_PUBLIC_*`; `.env*` no `.gitignore`. |
| Redirecionamento | `volta=` só caminho interno (`caminhoDeVolta`); `?u=` da UBM é id de armário validado. |
| Dependências / CI | `npm audit --omit=dev`: 0 vulnerabilidades. Dependabot semanal (npm) e mensal (actions). Workflows com `permissions` mínimas, sem `pull_request_target` e sem `${{ }}` de entrada externa em `run:`. |

## O que foi corrigido (01/12/2026)

| Gravidade | Onde | Correção |
| --- | --- | --- |
| Média | `lib/auth/sessao.ts` (`autorizar` e `exigir(aba)`) | Com senha provisória (criada ou redefinida pelo administrador) a pessoa via só a tela de troca, mas as rotas de API e as server actions aceitavam a sessão. Agora nenhuma aba responde até trocar a senha. |
| Média | `proxy.ts` + `lib/auth/origem.ts` | CSRF: toda gravação (POST/PUT/PATCH/DELETE) em `/api/*` vinda de outro site, de outro subdomínio ou de origem nula é recusada (403) antes da rota. Antes só parte das rotas conferia a origem (o resto dependia só do SameSite=Lax). |
| Baixa | `lib/auth/acesso.ts` (`funcaoValida`/`perfilValido`), usuários, pedido de acesso, UBM, Metas, Ordens | Checagens com `x in TABELA` aceitavam chaves do protótipo (`constructor`, `toString`, `__proto__`): o pedido de acesso público gravava essas "funções". Agora só as chaves próprias (`Object.hasOwn`). |
| Baixa | `lib/exportacao/csv.ts` (`celulaSegura`) em todos os CSV (Ordens, histórico IW13, Confiabilidade, Planos, Equipamentos/MRO/Saúde, Cadastro de material) | CSV/Excel injection: célula que começa com `= + - @`, tabulação ou retorno vira texto (apóstrofo). Números com sinal continuam números. Antes só 2 dos CSV neutralizavam. |
| Baixa | `/api/estoque/minimo`, `/api/estoque/foto/alterar`, `/api/estoque/foto/sugestao`, `/api/dados/tipos`, `/api/manuais/partes` | Corpo JSON lido com limite (16–64 kB; acima disso 413) em vez de `req.json()` sem limite. |
| Baixa | `/api/dados/enviar`, `/api/estoque/minimo` | Erro interno devolvia a mensagem crua da exceção; agora só a mensagem da fonte de dados (`FonteErro`) vai para a tela e o resto fica no log. |

## Pendente (decisão do usuário ou fora do repositório)

- **Limite de tentativas por servidor:** o bloqueio de login e os limites de envio ficam na memória de cada instância da Vercel (várias instâncias = vários contadores) e o de login vale por NP e por IP (o de IP desde 09/12/2026). Para um limite global: regra de rate limit no Firewall da Vercel para `POST /entrar` e `/api/*` (configuração no painel da Vercel) ou um armazenamento compartilhado (ex.: Upstash/Edge Config) — custo e decisão do usuário.
- **Pedido de acesso revela se o NP/nome já tem usuário:** é regra pedida pelo PCM (17/11/2026). Permite descobrir quais NPs existem. Alternativa: mensagem única ("se você já tem usuário, entre com ele…") — decisão do PCM.
- **MFA (segundo fator) para administradores:** não existe; exige escolha de método (app autenticador/e-mail) e configuração de envio.
- **CSP com `'unsafe-inline'` em `script-src`:** o Next injeta scripts inline sem nonce. Usar nonce deixaria todas as páginas dinâmicas (sem cache estático); fica como está até valer a troca.
- **Actions por tag, não por SHA:** `actions/checkout@v7` etc. O Dependabot já acompanha; fixar por SHA é opcional (mais seguro contra tag movida).
- **SMTP e segredos:** rotacionar `DADOS_GH_TOKEN`, `CRON_SECRET` e chaves de busca periodicamente (painel da Vercel/GitHub); o token do repositório de dados deve ter acesso só àquele repositório.
- **CSV da IA06 (`SAP_IA06_INCLUIR_materiais.csv`):** não recebe o apóstrofo porque é lido pelo script VBS do SAP (mudaria o texto gravado no SAP); o conteúdo vem de códigos validados e textos limpos.
- **Anexo PDF aberto no próprio site:** o PDF abre no visualizador do navegador (sem a CSP `sandbox`, que quebraria o visualizador). Só editores enviam documentos.

## Checklist para tela ou rota nova

1. Rota de API: `autorizar(aba, editar?)` logo no começo; perfil extra (`podeEditar`, fora de Terceiro/Manutentor, `ehAdmin`) e `u.demo` conferidos no **servidor**. Server action: a mesma coisa (nunca confiar no botão escondido).
2. Preço, custo ou valor só com `podeVerValores(u)`; nem o número vai ao navegador sem isso.
3. Entrada: validar tipo, tamanho e formato no servidor; JSON por `lerJsonLimitado`; arquivo pela assinatura dos bytes; caminho no repositório só com id/hash validado; tabela de opções com `Object.hasOwn` (nunca `in`).
4. Gravação em `/api` por `fetch` do próprio site (o proxy recusa outra origem); rotina agendada com `CRON_SECRET` em tempo constante.
5. Saída: CSV com `celulaSegura`; link vindo de dado só http(s); nada de `dangerouslySetInnerHTML` com texto do usuário; arquivo servido com `nosniff` (imagem com `CSP: sandbox`).
6. Erro: para a tela só `FonteErro`/mensagem pensada; o resto vai para o log, sem token nem dado pessoal.
7. Busca de URL externa: só pelo `baixarConferido` (SSRF), ou um serviço de endereço FIXO com a entrada reduzida a números validados (entrada só em números validados dentro de uma faixa), chave só no servidor.
8. Nada de segredo em `NEXT_PUBLIC_*`, arquivo, commit ou log; testes só com dados fictícios.
9. App (PWA, `public/sw.js`): o service worker não guarda página, `/api`, foto nem documento no aparelho (só `offline.html`, ícones de `/app/` e `/_next/static/`). Rota nova não entra no cache dele; arquivo público novo fora do proxy entra no `matcher` só se não tiver dado.
10. Teste: vitest da regra e, se for tela, e2e; `npx tsc --noEmit && npx vitest run && npx eslint .` antes de publicar.
