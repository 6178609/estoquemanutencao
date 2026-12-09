# Pendências (atualizar ao fim de cada entrega)

Lido no início de toda retomada (regra "Retomada após limite" do CLAUDE.md). Sem dados da empresa.

## Em andamento

- **Regras dos scripts do PCM no site (09/12/2026):** publicado: Notas → "Y1 fora da quebra" (nota Y1 em ordem da IW38 que não é YM11 e
  não tem plano; some da contagem de quebras até ser corrigida no SAP) e Ordens → "Para programar" (backlog nas classes do script, com
  IW38OP + IW47 no lugar da IW37N; listas de status e centros fixas no código por enquanto). Próximas partes: cobertura de planos por máquina (Gestão de ativos), causas das quebras pelo texto de confirmação da IW47 e MTBF por intervalos.
  Decisões do usuário: (1) MTBF — regra do site (dias × equipamentos ÷ quebras) ou do script (média das horas entre avarias), ou as duas;
  (2) MTTR — o script usa o maior entre a duração do SAP e fim − início da avaria (precisa das colunas de hora da avaria na IW28);
  (3) várias quebras no mesmo dia/equipamento: um evento ou vários; (4) backlog: lista de status de usuário (PRO/PLA/REP/RE2/RE3) e
  centros (editáveis pelo PCM); (5) enviar IP15/IP17 como bases novas.

- **Revisão das 7 "portas abertas" de site feito com IA (09/12/2026, vídeo do usuário):** chave no navegador, `.env` publicado, login só no
  navegador, admin escondido e troca de número na URL conferidos sem falha (todas as rotas e ações conferem sessão, aba e perfil no
  servidor; dados pessoais só pelo login da sessão); sem Supabase. Novo: limite de logins errados por IP. Decisões do usuário: fotos do
  Estoque podem ser trocadas/removidas por qualquer um que vê a aba (regra atual, de propósito); limite global (todas as instâncias) =
  regra de rate limit no Firewall da Vercel.

- **Dicas de UX e checklist de entrega (09/12/2026, dois vídeos do usuário):** parte 1 publicada (menu e abas com `aria-current` e marca
  além da cor, gaveta com foco preso e rodapé fixo `rodape` — Controle de HH já usa, Excluir separado do Salvar —, datas do filtro com
  "De/até" visível, `Aviso` com largura de leitura, `robots.txt` e prévia de link Open Graph). Próximas partes (auditorias na sessão):
  `ConfirmarAcao` no lugar dos ~33 `confirm()`, `BOTAO_PERIGO` em todo excluir, `EstadoVazio` com próximo passo e "Limpar filtros",
  motivo visível em botão desativado, mensagens de erro que dizem o que corrigir, voltar à lista no mesmo ponto (filtros no endereço).
  Lighthouse da entrada: desempenho 98, acessibilidade 100, boas práticas 96 (CLS 0). A Vercel está com desafio de robô (Security
  Checkpoint) ativo: confirmar com o usuário se foi intencional.

- **Componentes das listas de tarefas (07/12/2026):** revisão dos 691 componentes das 221 operações com peça (export das listas):
  137 a remover (sem relação com a operação ou de outra máquina), 44 a mover para a operação certa, 44 a conferir, 466 ficam. Planilha
  entregue ao usuário (fora do repositório); a correção é no SAP (IA02), pelo PCM. Pendente: aplicar no SAP e reenviar o export.

- **Peças nos ativos (07/12/2026):** limpeza pelos manuais (de 11.945 vínculos ficaram 3.222) e, a pedido do usuário, entraram as
  peças de reposição com registro de uso no próprio ativo (IW13), mesmo sem manual: +2.074 em 726 ativos → 5.296 vínculos em 928 ativos.
  O que saiu está em `vinculos_removidos_2026-12-07.json` (repositório de dados); a regra automática foi desligada. Pendente: anexar os
  manuais dos 16 ativos que ficaram sem peça (lista no relatório).

- **Fotos dos materiais (07/12/2026):** revisão visual das 782 fotos baixadas: 83 recusadas (banner, logo de loja, placeholder,
  desenho, pessoas) e voltaram para a busca. Rodada pela REF: 103 páginas novas, 45 baixadas, 5 recusadas na revisão → 739 fotos
  boas. 2ª rodada pelos conectores (Exa, Tavily, Parallel, Firecrawl, Nimble, TinyFish): 147 páginas, 95 baixadas, 23
  recusadas na revisão → **811 fotos boas**. Faltam ~204 itens sem foto (download falho ou recusada); próxima rodada pelos
  mesmos conectores e pela busca web quando o limite dela renovar, sem repetir `paginas_rejeitadas`.
- **Login mais rápido (09/12/2026):** a demora era o clique em "Entrar" (gravar a sessão no GitHub, 1–3 s, mais reler o repositório e
  passar por "/"). Agora não relê nada depois de gravar e vai direto à primeira aba (~1 s a menos). Ficou a gravação da sessão (~1 s);
  liberar a entrada antes de gravar (sessão assinada, segredo `SESSAO_SEGREDO` novo na Vercel) só se ainda estiver lento — decisão do usuário.
- **Fotos (rodada de 08/12/2026):** a rotina da madrugada só conferiu (sem chaves de busca) e o download agendado do GitHub não rodou
  (disparado à mão). Rodada manual: 305 nunca buscados (Firecrawl, Exa, Tavily, Parallel, Nimble, busca web), 52 páginas com a REF exata
  (peças compatíveis/de reposição descartadas), 28 baixadas, 7 recusadas na revisão → **21 fotos novas, 834 no total**. 24 páginas não
  baixaram (loja bloqueia; o Firecrawl ficou sem crédito até 09/12). Fila: 883 já buscados sem achado + 4 não buscados.

- **Dependências (07/12/2026):** atualizadas as dos PRs do Dependabot (Next 16.5, Playwright 1.65, Vitest 5.1, hyparquet etc.).
  Fica o aviso do `npm audit` em `cross-spawn` (só Windows, ferramenta de build: correção só na versão 8, quebraria o eslint) e
  `minimatch` (moderado, só no eslint). PRs antigos (#103 TypeScript 7, #61 Python, #53, #54) fechados
  a pedido do usuário em 07/12/2026.

- **Desempenho (07/12/2026):** checklist de 31 itens aplicado (rastreio OpenTelemetry, log de pedido lento, cargas em paralelo,
  teste de rede lenta). Para ver os rastros: Vercel → Observability → Traces (o plano pode limitar a retenção).

- **App no celular (07/12/2026):** o site virou app instalável (PWA "PCM em Ação") no Android e no iPhone. Para ir às lojas falta
  decisão do usuário/empresa: conta Google Play Console (taxa única) e Apple Developer (anual), e um Mac com Xcode para o iOS;
  com elas, empacotar o mesmo site (TWA no Android, com o arquivo `/.well-known/assetlinks.json`; Capacitor ou PWABuilder no iOS).
- **Manutentores no Controle de HH (07/12/2026):** sub-aba nova (IW47 × cadastro pelo Nº pessoal). Conferir com a IW47 real se os NPs
  do cadastro batem (quem aponta e não está cadastrado aparece em "Na IW47 sem cadastro") e se a classe dos tipos de ordem (Metas)
  está certa para preventiva/corretiva/quebra.
- **Cadastro de material (07/12/2026):** envio do e-mail só por seleção (um ou vários pedidos, uma planilha), sem foto no e-mail; foto
  opcional no pedido.
- **E-mail do cadastro de material no padrão novo (07/12/2026):** o PCM precisa preencher na aba, em “Destinatários”, os campos
  “Quem aprova o material” e “Quem inclui após a aprovação” (nomes do @; sem eles o texto sai sem @).
- **Fotos dos técnicos por IA (07/12/2026):** as 12 fotos do Controle de HH foram padronizadas por IA local (fundo de estúdio,
  rosto no mesmo tamanho/posição, cor e luz equilibradas; originais no histórico do repositório de dados) e foto nova passa pela
  mesma IA no navegador. Conferir num envio real (console sem "foto padrão (IA):"). Roupa/boné não foram trocados: exigiria IA
  generativa externa e o consentimento das pessoas (decisão do usuário).
- **Cadastro de material por e-mail (06/12/2026):** o PCM precisa preencher na aba os "Destinatários do e-mail" (Para e Cc) e
  conferir em Usuários quem está marcado como PCM. O botão abre o Outlook na Web numa aba nova e baixa a foto e a planilha preenchida (o modelo original .xlsm do repositório de dados, `app/modelos/`; trocar o modelo = substituir esse arquivo mantendo a aba "Solicitação de Inclusão" e a linha 8) para arrastar no e-mail (o link do
  Outlook na Web não leva anexo; anexar sozinho exigiria app no Microsoft Graph, a liberar pela TI). Conferir se `URL_SITE` na
  Vercel ainda aponta para o endereço antigo do Streamlit (afeta o endereço do QR da UBM).
  O corpo agora é gerencial (resumo + um bloco por material, sem assinatura nem dados da solicitação) e vários pedidos podem ir
  num e-mail só com uma planilha de N linhas; conferir num envio real se o Excel abre o .xlsm com várias linhas sem aviso.
- **06/12/2026:** saíram as abas Planta 3D e Indicadores SIM (MP); Requisições virou sub-aba de Custos. Conferir em Usuários
  quem tinha só "Requisições" na lista (precisa da aba Custos para continuar vendo).

- **Custo dos materiais (26/11):** base nova em Fontes de dados (preço médio do SAP); preço e valor no Estoque, UBM e Machine Ledger só para quem vê a aba Custos. Reenviar a planilha quando os preços mudarem (aviso de desatualizada após 35 dias).

- **Machine Ledger — operações e IA06 (publicado em 23/11)**
  - Associação operação ↔ componente (sugestão + confirmação do PCM), código pela referência do fabricante (o PCM confirma) e
    download da IA06 (CSV + VBS com a operação) no ar.
  - Em aberto: o usuário exportar as listas de tarefas de EQUIPAMENTO ("E") no mesmo formato (só as gerais vieram); conferir
    uma amostra dos códigos pela referência antes de confirmar em massa; confirmar as sugestões de correspondência.

- **Abas excluídas (30/11):** Qualidade dos dados, Cartão de crédito, Programação de paradas, Execução das atividades,
  Mão de obra e backlog e Gerenciador de HH. A edição da equipe (cadastro, jornada, % disponível e ausências) foi para a sub-aba
  Equipe do Controle de HH.

- **Fotos e datasheets dos materiais (só almoxarifado desde 16/11)**
  - Estado (29/11, fim da segunda tentativa): 667 de 901 fotos baixadas no padrão 1600×1600 (234 em lojas que bloqueiam o download, 207 com 3 falhas ou mais: trocar a página por outra com a mesma REF). Todos os materiais do almoxarifado com fabricante e REF já passaram pela segunda tentativa (só REF + fabricante, 5 conectores: Exa, Tavily, Parallel, Firecrawl, WebSearch); a rodada contínua foi desligada. Próximo passo proposto: terceira estratégia pela descrição/PDM com foto Ilustrativa, com o OK do usuário.
    Em 16/11, 1.725 materiais com fabricante e REF ainda não tinham foto.
  - A busca é feita em rodadas manuais: Firecrawl (cerca de 50 buscas por dia, conforme o crédito) e, desde 20/11/2026, também
    a busca web do Claude (sem crédito; melhor para fabricante + REF internacionais). 20/11: 300 buscados (240 pela busca web, 60 pelo Firecrawl), 53 fotos novas (25 pela busca web,
    28 pelo Firecrawl); total 657 materiais com foto, 496 baixadas no padrão; 155 esperam o Firecrawl para baixar
    (loja bloqueia); fila do almoxarifado ≈ 940.
    22/11: 110 buscados (50 pelo Firecrawl até o crédito acabar, 60 pela busca web), 10 fotos novas; total 667 com
    foto, 498 baixadas no padrão; fila ≈ 830. (21/11 não rodou: a sessão reiniciou.)
    23/11: 180 buscados pela busca web (sem Firecrawl), 13 fotos novas; 81 fotos que não baixavam (loja bloqueia)
    trocadas por outra página com a mesma REF das buscas já feitas → 36 baixaram; total 680 com foto, 540 no padrão.
    A rotina automática da Vercel (`/api/fotos/buscar`) depende do `CRON_SECRET` (ver `docs/liberacoes.md`).
  - Download e padrão: a rotina do repositório de dados (03:47) grava as fotos em JPEG 1600×1600 quadrado e miniatura
    400×400. Falta o segredo `FIRECRAWL_API_KEY` no repositório de dados para as lojas que bloqueiam o download.
  - Foto "Ilustrativa" (selo, `equivalente: true`): faltam buscar as fotos dos ~457 itens do Sysmat sem fabricante/REF,
    pela descrição (PDM + medidas), quando houver crédito.

- **Aba "Cadastro de material"**: publicada (PR #201). Adiado para depois:
  - datalist com todas as tags dos equipamentos (carregar sob demanda);
  - mês UTC × São Paulo nos filtros e no resumo;
  - aviso por e-mail aos aprovadores (depende do SMTP na Vercel);
  - Usuários: marcar aprovador também ao criar usuário e ao aprovar pedido de acesso.

- **Controle de HH (aba `agenda_hh`)**: publicada (19/11). Falta migrar os dados do sistema antigo pelo "Importar backup".

- **Avaliação geral do site (16/11/2026)**
  - Validar com o PCM: Reincidência ≈ 59% e MTTR < 1 h com a regra YM11 (efeito dos dados: várias YM11 por evento e
    apontamentos curtos).
  - Reexportar do SAP e enviar em Fontes de dados: IW28 com todos os tipos de nota desde 01/2025; IH08 completo (ABC,
    equip. superior, centro de custo); MB52 com valor e depósito; IW38 com prioridade; Sysmat atualizado; lançamentos do
    SIM de out/nov.
  - Cadastrar: aprovadores do Almoxarifado, mínimos de estoque, metas e orçamento.
  - Próxima fase (projeto com spec): menu de 29 → ~14 abas e ações de verdade (atribuir/concluir ações de AF e notas, cobrança).

## Depende do responsável (ver docs/liberacoes.md)

Passo a passo completo em [docs/liberacoes.md](liberacoes.md). Lista curta:

- **`CRON_SECRET`**: criado na Vercel em 20/11/2026 (rotinas agendadas passam a rodar). Falta: chaves `BUSCA_IMAGENS_*` para a
  busca nova de fotos/datasheets e `SMTP_*` para o aviso semanal sair (sem elas, a rotina de fotos só confere as já gravadas).
- **Chaves `BUSCA_IMAGENS_*`** (Brave, Serper, Firecrawl, SerpApi) e **`SMTP_*`** (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USUARIO`,
  `SMTP_SENHA`, `EMAIL_REMETENTE`): não configuradas.
- **Apagar `SUPABASE_URL` e `SUPABASE_SECRET_KEY`** da Vercel: o Supabase foi abandonado; cadastros e auditoria ficam só no
  repositório de dados.
- **Trocar a senha do site antigo de HH.**

## Decisões padrão assumidas (podem mudar)

- Programação: todos os planos de GAL1; centro vazio = MEC; sábado 6,5 h/pessoa; moinho SF sem prensa vai para "Ativos sem
  HH"; IW32 só datas; feriados locais nos Parâmetros.

## Histórico de entregas (mais novo primeiro)

- **09/12/2026:** app (PWA) se atualiza sozinho a cada publicação do site (versão do deploy + aviso "Atualizar").
- **09/12/2026:** Controle de HH → Calendário por máquina raiz (componentes ficam dentro da máquina, gaveta com as atividades do
  dia) e quadro do dia uniforme, dividido em 1º turno (cima), Administrativo (meio) e 2º turno (baixo); depois, todas as
  máquinas raiz de cada turno à vista (sem "+N"), para o PCP ver o que vai parar. Botões de PNG e PDF (A4 deitado) para compartilhar o calendário.
- **30/11/2026 (tarde):** aba Planta 3D (fábrica de Santa Rita com os prédios marcados pelo usuário, semáforo por área,
  painel, rodapé e "Editar planta"); busca de Equipamentos pelo nome do ativo corrigida; fotos: 3ª tentativa com Nimble e TinyFish.
  Em aberto na Planta 3D: confirmar com o usuário as posições/associações dos prédios na tela real.

- **30/11/2026:** abas excluídas (Qualidade dos dados, Cartão de crédito, Programação de paradas, Execução das atividades,
  Mão de obra e backlog, Gerenciador de HH); equipe no Controle de HH (sub-aba Equipe); Indicadores F26 (P1M em Planos, Backlog
  em Notas); aba Equipamentos repaginada (lista do IH08, árvore, ficha única); princípios de animação e leis de UX (skill
  `principios-ux-animacao`). Deploys de produção voltaram a sair (conferidos pelo GitHub).

- **22/11/2026: aba UBM (armário kanban).** Retirada e solicitação pelo QR (celular, foto, ordem/código livres, "lançado na
  ordem pelo SAP Mobile"), saldo e lista de reposição, análise, cadastro de armários com kit (colar lista e Excel), etiquetas
  QR em A4, fluxograma "Como funciona"; login volta ao formulário do QR (`?volta=`). Kit real fica só no repositório de dados.

- **20/11/2026: Limpeza.** Supabase removido do site (cadastros e auditoria só no repositório de dados; auditoria em
  `app/auditoria/<mês>.json`, 12 meses); rotina manter-banco removida; backup do Supabase removido do repositório de dados;
  cópias diárias de `app/backup` com retenção de 60 dias (fica o dia 1 de cada mês); planos concluídos movidos para
  `docs/superpowers/arquivo/`; página `/semanal` virou redirecionamento.
- **19/11/2026:** aba Controle de HH (`agenda_hh`) publicada. Fotos: 50 buscados, 19 fotos novas; 473 de 604 baixadas no
  padrão; ~1.100 na fila.
- **18/11/2026:** fotos: 51 buscados, 27 fotos novas; 465 de 585 baixadas no padrão; 9 materiais ficaram para a próxima rodada.
- **17/11/2026:**
  - Pedido de acesso bloqueado para quem já tem usuário (Número Pessoal com ou sem zeros, ou mesmo nome) e para o
    segundo pedido enquanto o primeiro espera.
  - Next.js 16.4.2 → 16.4.6 (falha de segurança conhecida) e nodemailer 10.1.2 → 10.6.0 (npm audit sem alertas).
  - Aba Estoque passou a mostrar só material do Sysmat (1.166 itens de produção da MB52 saíram).
  - Foto "Ilustrativa" liberada (selo) para os itens do Sysmat sem fabricante/REF.
  - Fotos: 2º lote com 40 buscados e 19 fotos novas; rotina diária com 40 buscados, 16 fotos novas, 13 imagens diretas e
    454 de 560 fotos baixadas no padrão 1600×1600.
- **16/11/2026:**
  - Avaliação geral do site, PRs #206 e #207: tipos de ordem YM11–YM20 classificados; quebras pelas ordens YM11 quando a
    IW28 não traz Y1 (1 evento por equipamento/dia); "Dados até" e "Sem dados"; backlog sem "Encerrada sem confirmação";
    ABC pelas notas; Requisições só da manutenção; Estoque com zerados; aviso de colunas faltantes no envio; Qualidade dos
    dados no menu.
  - Fotos: busca só do almoxarifado (MB52 com fabricante e REF no Sysmat); 1º lote com 160 buscados e 47 fotos novas
    (648 no almoxarifado); rotina de download passou a gravar no padrão 1600×1600 e miniatura 400×400, com páginas mortas,
    sem foto ou de outro item fora do cadastro (voltam à busca).
- **Sem data registrada no arquivo:**
  - Programação de paradas, parte 1 (revisada pelo Opus) e parte 2 (revisada pelo Opus, impressão A4 conferida em PDF).
  - Aba Cadastro de material publicada (PR #201).
