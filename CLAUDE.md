# Padrões deste projeto (vale para toda sessão)

## Comando padrão: `claude --advisor opus --subagents haiku`
- **Conselheiro = Opus.** Antes de decisões de arquitetura, mudanças grandes ou de publicar algo que mexa em
  várias telas, consulte um agente com `model: "opus"` (planejar, revisar o diff, procurar erros) e siga o parecer.
- **Subagentes = Haiku.** Todo agente auxiliar (busca, leitura, tarefas em paralelo) é lançado com
  `model: "haiku"`, salvo quando o próprio conselheiro (Opus) for o agente.

## Como trabalhar
- **Várias tarefas = vários agentes (padrão definitivo):** quando o pedido tiver várias tarefas independentes, dividir entre
  agentes em paralelo, cada um com o modelo adequado: `haiku` para busca, leitura, conversão e tarefas mecânicas;
  `opus` para planejar, revisar o diff e decisões de arquitetura. Dados da empresa continuam só em ferramentas locais.
- Responder sempre em **português do Brasil**.
- **Seguir com as melhorias sem perguntar (pedido do usuário, 17/11/2026):** melhoria, correção ou atualização de segurança
  que já está clara segue direto (verificar → revisar → publicar) e é relatada na resposta; só pergunta o que for decisão de
  negócio que só o usuário pode tomar ou ação irreversível fora do repositório.
- Toda alteração é **publicada no site**: commit → push no ramo de trabalho → PR para `main` → merge →
  realinhar o ramo com `main`.
- Antes de publicar: `cd web && npx tsc --noEmit && npx vitest run`.
- **Publicar sempre o que já está pronto (padrão definitivo):** ao terminar cada resposta, e sempre antes de o uso
  (limite da sessão) acabar, tudo que já está concluído e verificado vai para o site (commit → push → PR → merge →
  conferir o deploy). Só fica sem publicar o que ainda está em andamento (agente trabalhando, teste falhando, revisão
  pendente) — e isso é dito ao usuário. Trabalho grande vai em partes publicáveis, sem acumular. Dados encontrados por
  agentes (ex.: fotos dos materiais) também são gravados no repositório de dados assim que validados.

- **Retomada após limite (padrão definitivo):** toda vez que um limite libera (uso da sessão, cota de agentes, créditos de
  provedor como o Firecrawl), a primeira coisa é rodar a verificação de pendências: ler `docs/pendencias.md`, conferir
  ramo/commits não publicados, agentes interrompidos, PRs abertos e o último deploy, e seguir com o que estiver parado.
  `docs/pendencias.md` é atualizado ao fim de cada entrega (sem dados da empresa).

## Segurança (inegociável — o repositório é público)
- Nunca gravar em arquivo, commit ou log: senhas, usuário do SAP, tokens (GitHub, Vercel) ou chaves.
- Nunca commitar dados da empresa: exports do SAP (xlsx/xls/htm/csv/parquet/json de dados), pasta `dados/`,
  e-mails ou nomes de pessoas. Testes usam só dados fictícios.
- Nunca pedir credenciais, tokens ou chaves no chat; se aparecerem, não repetir e orientar a revogar.
- **Auditoria e checklist de segurança (01/12/2026):** `docs/seguranca.md` (o que foi auditado, corrigido e pendente). Toda tela ou
  rota nova segue o checklist de lá: `autorizar`/perfil no servidor, `podeVerValores`, `lerJsonLimitado`, `Object.hasOwn`, CSV com
  `celulaSegura`, URL externa só pelo `baixarConferido`; o proxy recusa gravação em `/api` de outra origem (`lib/auth/origem.ts`).

## Acesso às abas (regra única: a lista de abas)
- **Quem vê o quê é só a lista de abas do usuário** (Usuários → "Escolher as abas"), para qualquer função: Estoque,
  Suporte Técnico e Equipamentos também ficam na lista; não há aba livre nem visão parcial. Regra em `web/lib/auth/acesso.ts`
  (`abasDoUsuario`), teste em `web/testes/acesso.test.ts`.
- **"Padrão da função"** (sem lista): Líder e Analista veem todas (toda aba nova entra liberada para eles); Manutentor e
  Terceiro veem Estoque e Suporte Técnico (`ABAS_BASICAS`). Aba nova não entra sozinha em lista própria: o administrador marca.
- Terceiro e Manutentor (`FUNCOES_SO_ESTOQUE`) não podem ser administradores, não gravam na biblioteca técnica
  (`podeEditarSuporte`) nem na Gestão de MRO e não têm bloco de cartão. O Início leva ao Painel, ou ao Estoque se a pessoa
  não vê o Painel.
- **Pedido de acesso só para quem não tem usuário (pedido do PCM, 17/11/2026):** a tela de entrada recusa o pedido de quem já
  tem usuário (mesmo Número Pessoal, também com zeros à esquerda, ou mesmo nome completo) e o segundo pedido da mesma pessoa
  enquanto o primeiro espera; a aprovação confere de novo (`jaTemUsuario` em `web/lib/auth/solicitacoes.ts`).
- **Cadastro de material (fluxo novo, pedido do usuário, 06/12/2026):** quem vê a aba lança o pedido (foto opcional desde 07/12/2026); o
  site só guarda e rastreia. **Envio só por seleção (pedido do usuário, 07/12/2026):** o cartão não abre e-mail; o PCM marca um ou vários
  pedidos no bloco "Enviar e-mail de inclusão" (`EnvioLote.tsx`) e sai um e-mail com todos e UMA planilha; **a foto não vai no e-mail**
  (nem baixada nem no .eml). O PCM (marcado em Usuários, `aprova_pcm`; Terceiro nunca) clica "Abrir e-mail no Outlook": abre **sempre o Outlook na Web numa aba nova**
  (`outlook.office.com/mail/deeplink/compose?mailtouri=<mailto completo>`: os parâmetros soltos não levam o Cc; pedido do usuário,
  06/12/2026; `outlookWeb` em `email.ts`) com os destinatários da aba, o assunto padrão "MATERIAL IMPRODUTIVO -
  INCLUSÃO DE MATERIAL NO ALMOXARIFADO - SAP <n>" (vários: "- N ITENS - SAP a, b… e mais k") e o **texto no padrão do usuário** (07/12/2026): "Prezados, Bom Dia!", "@aprovador, gostaria de solicitar a inclusão dos itens abaixo.
  Dessa forma, por gentileza, realize a aprovação do material para ser incluído.", "@incluidores, após aprovação, gostaria de seguirmos com a
  inclusão do material." e, por material, só Código, Equipamento e Utilização (= observação do pedido), agrupados pelo Status (ex.: "MATERIAL
  ESTRATÉGICO"); os nomes do "@" são campos da aba ("Quem aprova" / "Quem inclui após a aprovação", `aprovadores`/`incluidores`, só no
  repositório de dados; vazios = o mesmo texto sem "@"); versão compacta (uma linha por item) quando o link passa do limite. **Vários materiais num e-mail só** (mesmo
  pedido): bloco "Enviar vários materiais num e-mail só" (`EnvioLote.tsx`) marca os pedidos aguardando envio, abre um e-mail, baixa as fotos
  e UMA planilha com uma linha por pedido (`?xlsx=id1,id2`, `?eml=id1,id2`, até `MAX_LOTE` = 50, `pedidosDoLote`) e "Marcar os N como
  enviados". O link do Outlook na Web não leva anexo: o clique baixa a foto (`&baixar=1`, nome padrão) e a planilha
  "Solicitação de Inclusão" preenchida (`?xlsx=<pedido>`, só PCM; `lib/cadastroMaterial/planilha.ts`): **o próprio modelo original**
  (.xlsm, só no repositório de dados em `app/modelos/solicitacao_inclusao_almoxarifado.xlsm`, pedido do usuário, 06/12/2026) com a
  linha 8 da aba trocada pelos dados do pedido (`preencherModelo`; vários pedidos = linhas 8, 9…, com SUBTOTAL da linha 6, formatação e validações estendidas, estilos e resto do arquivo intactos, recalcula ao abrir); sem o
  modelo, uma planilha simples com as mesmas colunas (Código … Data). Baixa antes de abrir a aba, para o PCM arrastar, e o cartão tem "Baixar foto"/"Baixar planilha" (reserva: `mailto:` para o programa do PC, ou o `.eml` com "X-Unsent: 1" e os
  dois anexos). O pedido tem as colunas do Excel no formulário, na ordem e com os nomes do modelo (pedido do usuário, 06/12/2026:
  preencher 100% da planilha, **nada obrigatório**): umb, Condição (Item Novo/Descrição Existente), Vida útil, Previsão, Classificação,
  Condição (origem), Status (listas = as do modelo), Ponto, RC (quantidade), Retirada, Valor Unitário, Fornecedor e
  RC (nº); **% Participação é calculada** (07/12/2026, `comParticipacao`): Valor Total do item ÷ total dos pedidos selecionados, fecha 100%; Código, Descrição, Equipamento, Solicitante, Data e os dois valores calculados saem do pedido (`DadosPlanilha` em `regras.ts`,
  número aceita "1.368,52"); o cartão mostra "N de 21 colunas" e quais faltam (`colunasVazias`); depois "Marcar como enviado"
  (vincula o SAP ao equipamento), "Cancelar" (motivo) e "Reabrir". Sem validação do almoxarifado; pedidos antigos são lidos nas situações
  novas. Destinatários só no repositório de dados (`cadastro_material_email.json`, editados pelo PCM na aba). Regras em
  `web/lib/cadastroMaterial/` (`email.ts` para o e-mail), rota `?eml=<pedido>`.

## Abas excluídas (pedido do usuário, 30/11/2026; Planta 3D e Indicadores SIM (MP) em 06/12/2026)
- Saíram do site: Qualidade dos dados, Cartão de crédito, Programação de paradas, Execução das atividades, Mão de obra e backlog,
  Gerenciador de HH, Planta 3D e Indicadores SIM (MP) (código, rota `/api/planta_3d` e satélite apagados; a base do SIM ainda pode
  ser enviada em Fontes de dados, sem tela) (`ABAS_EXCLUIDAS` em `web/lib/navegacao.ts`; ficam fora mesmo marcadas na lista de um usuário; o endereço
  antigo leva ao Painel). O cadastro da equipe e as ausências (`hh_disponibilidade.json`) continuam valendo para Controle de HH,
  Treinamentos e férias, Mapa 52 e indicadores; férias e treinamentos seguem lançados em Treinamentos e férias.
- **Equipe no Controle de HH (pedido do usuário, 30/11/2026):** a edição do Gerenciador de HH (cadastro da equipe, jornada, %
  disponível e todas as ausências) virou a sub-aba "Equipe" do Controle de HH (`app/(app)/agenda_hh/Equipe.tsx`, sub-abas pela chave
  `eq`), com os componentes e ações que ficaram em `app/(app)/gestao_hh/` (sem rota), autorizados por `agenda_hh` + perfil de edição.

## Controle de HH (aba `agenda_hh`, pedido do usuário, 19/11/2026)
- Recria no site o antigo "Controle de HH | PCM" (Cloudflare Workers), com 5 sub-abas: Horas disponíveis, Programação,
  Comparativo, Cobertura e Calendário. Regras em `web/lib/agendaHh/regras.ts` (dias úteis seg–sex, disponível = dias úteis ×
  jornada − férias − folga − ausências da Gestão de HH, sem contar dia em dobro) e `analise.ts`; dados no cadastro
  `agenda_hh.json`; gravação só por `acoes.ts` (aba + `podeEditar` + fora da demonstração, validação no servidor).
- Melhorias sobre o original: preenche a ordem pela IW38, traz a equipe da Gestão de HH, alertas de sobrecarga (programado
  acima do disponível, fim de semana, férias/folga), status "Concluída" e aderência, HH por tipo de ordem, histórico de
  reprogramação, Excel (modelo, importar até 500 linhas, exportar) e backup no formato do sistema antigo (para migrar).
- **Fotos dos técnicos no padrão corporativo por IA (pedido do usuário, 06–07/12/2026):** as fotos continuam (não tirar) e saem
  todas no mesmo modelo: fundo de estúdio único, rosto no mesmo tamanho/posição, cor e luz equilibradas, sem borda inventada. Foto nova:
  IA no navegador (`app/(app)/agenda_hh/fotoPadrao.ts`, MediaPipe `selfie_segmenter` + `blaze_face_short_range` em `public/modelos/`,
  motor WebAssembly copiado do node_modules no build por `scripts/copiar-mediapipe.mjs` para `public/mediapipe/`, CSP com
  'wasm-unsafe-eval'); se a IA não carregar, recorte quadrado simples. As fotos que já existiam foram tratadas do mesmo jeito, por script
  local, direto no repositório de dados (originais no histórico de lá). Exibição: `Avatar` em `comum.tsx` (círculo, aro verde, `FOCO_FOTO`).
  A foto nunca vai para serviço de IA externo.
- **Manutentores (sub-aba, pedido do usuário, 07/12/2026):** gestão dos manutentores pela IW47 × cadastro do Controle de HH (pelo NP,
  `chaveNp`). Regras puras em `web/lib/agendaHh/manutentores.ts` (apontado líquido; estorno que zera ordem+operação sai da conta,
  `semEstornados`; classe do tipo: Quebra = YM11/Emergencial, Preventiva = planejadas, Corretiva, Outros; utilização = apontado ÷
  disponível; alertas: dia útil sem apontamento até ontem e até o último dia da IW47, mais horas que a jornada, apontamento em
  férias/folga/ausência; NPs da IW47 sem cadastro), leitura `apontamentosIw47` em `lib/agendaHh/dados.ts`, tela
  `app/(app)/agenda_hh/Manutentores.tsx` (filtros no endereço `mi`/`mf`/`mc`/`mtu`/`ma`, ficha `?mt=<id>` com gráfico diário × jornada,
  equipamentos, apontamentos e CSV `celulaSegura`). Testes `testes/agendaHhManutentores.test.ts`; a demonstração usa os NPs da equipe fictícia.
- Turnos da programação: 1º, Administrativo e 2º (pedido do usuário, 19/11/2026); no calendário o Administrativo fica numa
  faixa entre o 1º e o 2º turno (metade em cada); a planilha aceita "ADM", "1", "2o turno" etc. (`turnoDaCelula`).
- **Calendário por máquina raiz (pedido do usuário, 09/12/2026):** no dia aparece só a máquina raiz (árvore do IH08 pelo
  "Equipamento superior"; código no começo do texto → ordem da IW38 → denominação única → o próprio texto; `raizesDasProgramacoes`/
  `calendarioPorMaquina` em `lib/agendaHh/maquinas.ts`, `raizesDaAgenda` em `lib/agendaHh/dados.ts`). Quadro do dia de altura igual para todos,
  **dividido ao meio**: em cima o 1º turno, embaixo o 2º turno e o Administrativo (e o sem turno) no meio, sobre a linha (`faixasDoDia`);
  **todas** as máquinas raiz de cada turno, sem resumo "+N", para o PCP ver todas as máquinas que vão parar (pedido do usuário, 09/12/2026; quadros com a altura do dia
  mais cheio do período); tocar na máquina abre a gaveta com todas as atividades dela no dia, por turno, com Editar.
  **Compartilhar com o PCP (09/12/2026):** botões "Baixar imagem PNG" e "Baixar PDF (A4 deitado)" desenham o calendário filtrado num
  canvas (`calendarioImagem.ts`, sempre 7 colunas, todas as máquinas, turnos e alertas; peças comuns com a Cobertura em `folhaCanvas.ts`);
  o PDF é um arquivo A4 **paisagem** gerado no navegador com essa imagem (`pdfDeImagem.ts`, sem a janela de impressão, que no celular
  saía em pé; encolhe até a metade para caber numa página, senão corta em páginas); só os dias com programação e menos de 7 = colunas largas.

## UBM (aba `ubm`, pedido do usuário, 22/11/2026)
- Armário kanban em campo com itens do Almox ("UBM (armário kanban)", grupo Custos e suprimentos). Spec em
  `docs/superpowers/specs/2026-11-22-ubm-design.md`. Regras puras em `web/lib/ubm/regras.ts` (validação, saldo, reposição,
  análise, kit colado/Excel), gravação em `lib/ubm/dados.ts` (cadastros `ubm_armarios.json` e `ubm_movimentos_<AAAA-MM>.json`,
  um por mês de Brasília, a leitura junta todos; fotos em `app/documentos/ubm/<movimento>/`, reduzidas no celular a 1600 px
  JPEG), rota `app/api/ubm/route.ts`, telas em `app/(app)/ubm/` (sub-abas, `solicitacao` para o celular pelo QR,
  `qr` para imprimir as etiquetas A4 ou salvar em PDF; QR em SVG/PNG no servidor, `lib/ubm/qr.ts`, e botões "Baixar QR
  (PNG/SVG)" e "Baixar etiqueta (PNG)" — `UBM-01_solicitacao_qr.png` etc.). Datas e filtros pelo dia de Brasília (`diaBr`).
  Endereço do QR: `URL_SITE`/`URL_SITE_ATUAL`, na Vercel sem elas o fixo `https://pcmemacao.vercel.app`.
- **Retirada = validação do líder (pedido do usuário, 22/11/2026; substituiu o QR de retirada):** sub-aba "Validação do líder"
  lista (ordem, material) da IW13 com Tomados > 0 (linhas somadas), material no kit de armário ativo e ordem de QUEBRA pela
  regra do site (`regraQuebra`: "y1" só com nota de quebra da IW28 por `marcarQuebras`; "ym11" tipo YM11 na IW38 ou nota),
  padrão 30 dias; pendente = tomada − já validada − retiradas antigas do QR (consumo novo volta só a diferença). "Veio da UBM"
  (armário + quantidade; padrão = pendente, vazio se a UM da IW13 ≠ do kit) cria a retirada `origem: "validacao"` com a data da
  IW13 (meio-dia de Brasília: contagem posterior já a inclui) que baixa o saldo; "Veio do Almox" só registra. Regras em
  `lib/ubm/validacao.ts`; decisões em `ubm_validacoes.json` (um lote por validação, chave `ordem|código#n`; o mesmo lote
  gravado ao mesmo tempo é recusado), auditoria `ubm_validacao`. Valida quem vê a aba e não é Terceiro/Manutentor
  (`podeValidar`); desfazer só `podeGerir`. IW38/IW28 lidas pelo `lerBase` (sem `bases()`); o KPI "A validar" da Visão geral
  usa o total guardado da última abertura da validação (15 min). `/ubm/retirada` redireciona para a validação (com o `?u=`),
  POST de retirada → 410, `?qr=retirada` → 404; retiradas antigas do QR (origem "qr", com foto) continuam no saldo e no
  histórico. Testes em `testes/ubmValidacao.test.ts`.
- Kit: UM por item (PC/UN inteiro, M e outras com 2 casas), quantidade padrão = máximo, mínimo opcional (= padrão). Saldo:
  contagem fixa, reposição soma, retirada subtrai; repor quando saldo < mínimo (separar padrão − saldo).
- Quem grava: solicitação, quem vê a aba; validação, quem vê a aba fora de Terceiro/Manutentor; armários, reposição, contagem, fechar solicitação e desfazer validação,
  `podeGerir` (perfil de edição, fora de Terceiro/Manutentor). Auditoria `ubm_*`. Testes em `testes/ubm.test.ts`.
- A lista real do kit vai só para o repositório de dados; a demonstração usa armários fictícios (`lib/ubm/demo.ts`).
- Visão geral mostra o armário desenhado como no infográfico (`app/(app)/ubm/ArmarioVisual.tsx`, pedido do usuário,
  22/11/2026): uma gaveta por família do kit (até 9; o resto em "Diversos"), "!" laranja com item abaixo do mínimo, gaveta
  abre com os itens e saldo, e a porta só com o QR real de SOLICITAÇÃO. Teste em `testes/ubmArmario.test.ts`.
- Login com volta: quem abre uma página sem sessão entra e volta a ela (`lib/auth/volta.ts`, só caminho interno).

## Machine Ledger (aba `machine_ledger`, pedido do usuário, 23/11/2026)
- Planilhas WCM/RCM por máquina (grupo Confiabilidade). Spec `docs/superpowers/specs/2026-11-23-machine-ledger-design.md`. Regras puras
  em `web/lib/machineLedger/regras.ts` (leitura pelos cabeçalhos, H, códigos, pente fino, AF → componente, calendário), gravação em
  `lib/machineLedger/dados.ts`, rota `app/api/machine_ledger`. Índice `machine_ledger.json` + um cadastro por ledger
  `machine_ledger/<id>.json` + `machine_ledger_conferidos.json` (só no repositório de dados).
- Sub-abas: Visão geral, Máquinas (capa, árvore, calendário de quebras, RCM por H, Plano Mestre, peças com MB52), Pente fino do MRO
  (faltando, sem respaldo, código inválido, descrição divergente, estratégico sem saldo, ledger copiado; Vincular/Desvincular/
  Conferido gravam `materiais` em cadastro_equipamentos.json pelo `aplicarPecas` da Gestão de MRO), Cruzamentos (IW13, IP19, quebras
  × H, sugestões UBM), Correspondência (equipamentos SAP) e Enviar ledger (.xlsx lido no navegador; exige CAPA/RCM/PLANO MESTRE/
  GT_SPARE_PARTS). Grava: `podeEditar`, vê a aba e fora de Terceiro/Manutentor; auditoria `machine_ledger_*`.
- Índice H: o da planilha; vazio = P + T + V + 6 (segurança) + 4 (qualidade) (a soma que as planilhas usam, apesar do título
  "P x G x T"). Calendário de quebras = AFs (Planos de AF) dos equipamentos do ledger, associadas pelo texto do mais específico
  (componente) ao mais geral (subconjunto, conjunto); sem casamento → "Não associada ao componente".
- Pente fino: código SAP = só dígitos (5–7); BLOQUEADO é "Bloqueado para compra" (não inválido); estratégico sem saldo separado
  de estocagem recomendada (secundária); sem respaldo só com sinal forte por padrão ("uso geral" = vinculado em ≥ 3 ativos ou
  ≥ 20%); resumo por códigos únicos e ledgers; envio sanitizado no servidor e reaproveita o ledger do mesmo nome.
- **Operações e IA06 (pedido do usuário, 23/11/2026):** export em texto das listas de tarefas gerais do SAP lido por
  `lib/machineLedger/listasTarefas.ts` (LTa, operações, texto longo, suboperação no texto, Comp.mat.) → cadastro
  `listas_tarefas.json` (grupo|numerador; reenvio pela sub-aba Enviar, validado no servidor). Listas da máquina pelos equipamentos
  do ledger com as funções da Gestão de MRO (`listasPorPlano` + `listasPorEquipamento` + `listasDiretasDaIp19` +
  `comListasDosSubconjuntos` de `app/(app)/mro/ia06.ts`). Sugestão operação ↔ componente pelo texto (nome inteiro 100, 2 palavras 70,
  palavra única 55 sozinha e 70 com subconjunto/conjunto, 1ª palavra 40, subconjunto 50, conjunto 30; alta ≥ 70, média ≥ 45); o PCM
  confirma/troca/remove em `machine_ledger_operacoes.json` (ledger|hash do componente). IA06 = CSV + VBS da MRO
  (`csvInclusao`/`scriptInclusao`) com o nº da operação, só código válido, operação confirmada que ainda existe (ou alta, opcional),
  material fora de toda a lista (uma vez por lista; repetidos somados numa linha); ATIVOS por `identificarAtivo`; qtd = qtd instalada.

## Requisições dentro de Custos (pedido do usuário, 06/12/2026)
- Requisições virou a sub-aba "Requisições" da aba Custos (`/custos?visao=Requisições`, `AbasVisao`; tela em
  `app/(app)/custos/_requisicoes/`), com o acesso da aba `custos`; `/requisicoes` redireciona para lá e o CSV `/api/requisicoes`
  confere `custos`. O id antigo `requisicoes` está em `ABAS_EXCLUIDAS` (quem só tinha Requisições na lista precisa ganhar Custos).

## Peças vinculadas aos ativos (limpeza pelos manuais, pedido do usuário, 07/12/2026)
- A lista `materiais` de cada ativo (`cadastro_equipamentos.json`) só leva peça com respaldo: a referência (REF do Sysmat) aparece no
  manual anexado ao ativo ou a um equipamento superior (texto do PDF; os escaneados passaram por OCR), peça das listas conferidas do
  fabricante (`conferidaNoManual` em `lib/dados/regrasVinculo.ts`) na máquina do modelo certo (listas de sobressalentes Golden só na
  máquina, não em cada subconjunto), vínculo feito à mão ou, **mesmo sem manual, registro de uso no próprio ativo** (retirada ou
  reserva na IW13 daquele equipamento) de peça de reposição: modelo/fabricante do material casa com o ativo, ou peça das categorias de
  reposição (elétrica, componentes, hidráulica, vedação, rolamentos…) com PDM de peça; consumível, conexão genérica e molde ficam fora.
  A regra automática **não roda mais** depois do envio da IH08/catálogo;
  o que saiu está em `vinculos_removidos_2026-12-07.json` (repositório de dados, com a lista dos ativos sem manual).

## Custo dos materiais (base `custo_material`, pedido do usuário, 26/11/2026)
- Preço médio do SAP (standard quando o médio é 0; os dois 0 = "sem preço") em `bases/CUSTO_MATERIAL.parquet`, enviado em Fontes de
  dados (recorte em `lib/leitura/custoMaterial.ts`, leitura `lib/dados/custo.ts` + `custoMaterial.ts`). Só quem vê a aba Custos
  (`podeVerValores`) vê preço/valor: Estoque (valor em estoque), UBM (kit, reposição, retiradas) e Machine Ledger (peças, pente fino).
  Spec `docs/superpowers/specs/2026-11-26-custo-material-design.md`.
- **Depósito do almoxarifado = I26 (pedido do usuário, 27/11/2026):** o estoque do site é só o I26 (`DEPOSITO_ALMOX` em
  `lib/dados/materiais.ts`): MB52 com a coluna Depósito conta só o I26; sem a coluna, a aba Estoque fica com os materiais da base de
  custo (que vem só do I26; `soDoDepositoAlmox`); a base de custo ignora linhas de outro depósito.
- **Histórico de retiradas pela IW13 na aba Estoque (pedido do usuário, 27/11/2026):** no detalhamento do material (almoxarifado e
  cadastrado), resumo dos 12 meses (mês atual + 11, dia de Brasília), barras por mês, tabela com ordem/tipo/equipamento (IW38), selos
  Quebra/Devolução/Veio da UBM, valor só com `podeVerValores` e CSV; na lista, "consumo 12 m" e a ordenação. Tomados < 0 = devolução,
  abatida (totais líquidos). Regras `lib/estoque/historicoIw13.ts`, servidor `lib/dados/historicoIw13.ts`, rota `/api/estoque/historico`.
  Spec `docs/superpowers/specs/2026-11-27-estoque-historico-iw13-design.md`.

## Indicadores F26 (sub-abas P1M em Planos e Backlog em Notas, pedido do usuário, 30/11/2026)
- Recriam duas páginas da dashboard Power BI "Indicadores - Manutenção F26": `/planos?vista=p1m` ("P1M – Plano mensal",
  `app/(app)/planos/P1M.tsx`) e `/notas?vista=backlog` ("Backlog de notas (F26)", `app/(app)/notas/BacklogF26.tsx`). Regras puras em
  `web/lib/indicadoresF26/regras.ts`, testes em `testes/indicadoresF26.test.ts`, e2e em `e2e/indicadores_f26.spec.ts`; visual em
  `components/IndicadoresF26.tsx` (faixas e cabeçalhos no verde `--tinta`). Filtros próprios no endereço (`f26*` e `bn*`), sem a barra global.
- P1M: ordens da IW38 com "Plano de manutenção" preenchido e "Data-base do início" no período (padrão = mês atual de Brasília),
  com as operações da IW38OP (pela Ordem). **Tx. Execução = Finalizadas ÷ Operações (COUNTA de Operação)**; operação finalizada
  (definida pelo usuário) = Status do sistema da IW38OP com a palavra CONF ou ENTE (`operacaoFinalizada`). TAG = Campo de ordenação
  da operação, senão o da ordem, senão o campo geral do equipamento.
- Backlog: todas as notas da IW28. **Tx Conversão NOTAS = DISTINCTCOUNT(Ordem) ÷ DISTINCTCOUNT(Nota)**, com a semântica do DAX: havendo
  nota sem ordem, o vazio conta como 1 ordem distinta no numerador (`resumoNotas`); o cartão "Ordens" mostra as distintas sem o vazio.
- O preparo lê também Conds.instal. (IW38/IW38OP), Localização e Campo de ordenação (IW38OP) e Campo de ordenação (IW28), campos opcionais.

## Equipamentos repaginados (pedido do usuário, 30/11/2026)
- Aba `equipamentos` com 4 sub-abas: **Equipamentos** (padrão: lista do IH08 inteiro, `app/(app)/equipamentos/Lista.tsx`), Gestão de
  ativos (gráficos de sempre; `?visao=Gestão de ativos&eq=` e `?at=` levam à biblioteca), Cadastro de equipamentos e Análise pelas ordens.
- Lista: busca (código, denominação, TAG = Campo de ordenação do IH08, nº inventário; cada termo casa com o começo de uma palavra — "PAN STONE 14" não traz a 05 —, código com 5+ dígitos também no meio, `casaTermos`) e filtros no servidor pelo endereço (`lq`, `labc`,
  `lloc`, `lcc`, `lsis`/`lusu` por palavra do status, `lniv` raiz/filho, `linat`), 50 por página; contadores (total, A, B/C, sem ABC, sem
  TAG). **Inativo** = status do sistema com INAT (ou MREL), posição "VAGO…" (como na Gestão de ativos) ou "DESATIVAD" na denominação: escondido por padrão, "Mostrar inativos" + selo.
- Árvore do ativo pelo "Equipamento superior" (pai inexistente ou o próprio = raiz; ciclo não trava, o caminho para e avisa).
- Ficha única `/equipamentos?eq=<código>` (`FichaAtivo.tsx`; o link das outras abas): IH08 completo, caminho e filhos, a ficha das
  ordens/notas da Análise (`FichaOrdens`, também para equipamento só com notas na IW28) com os componentes, e os documentos da Biblioteca do ativo (mesmo componente; edita = `podeEditar`).
- Regras puras em `web/lib/equipamentos/lista.ts`, testes `testes/equipamentosLista.test.ts`, e2e `e2e/equipamentos.spec.ts`. O IH08
  lê também o Valor de aquisição (opcional); export antigo sem as colunas novas continua valendo. A demonstração tem componentes (filhos) e inativos.

## App no celular (PWA, pedido do usuário, 07/12/2026)
- O site instala como app **"PCM em Ação"** no Android (Chrome: botão "Instalar app" ou menu ⋮ → Instalar) e no iPhone/iPad (Safari:
  Compartilhar → "Adicionar à Tela de Início"); abre em tela cheia, com os dados ao vivo do próprio site e o mesmo login.
- Peças: `app/manifest.ts` (nome, cores, atalhos Painel/Estoque/Controle de HH/Suporte), ícones em `public/app/` (192, 512, maskable,
  apple-touch 180), `appleWebApp` no `app/layout.tsx`, botão `BotaoInstalar` (`components/AppInstalavel.tsx`) no menu e na entrada
  (no iPhone mostra o passo a passo), `RegistrarApp` registra `public/sw.js` só em produção. Teste `e2e/app_pwa.spec.ts`.
- **Atualizou o site, atualiza o app (pedido do usuário, 09/12/2026):** o build grava `public/app/versao.json` (commit do deploy,
  `scripts/versao-app.mjs`; fora do git) e embute a mesma versão (`NEXT_PUBLIC_VERSAO_APP` no `next.config.ts`). O `RegistrarApp`
  confere ao abrir, ao voltar para o app e a cada 5 min (arquivo fora do proxy: não renova a sessão); com deploy novo, recarrega sozinho
  ao voltar para o app (se ninguém está digitando) ou mostra o aviso "Atualizar". O service worker é registrado com `?v=<versão>` e
  nunca guarda o `versao.json`. Toda publicação vale para site e app ao mesmo tempo, sem passo extra.
- **Segurança do service worker (inegociável):** só guarda `/offline.html`, os ícones de `/app/` e os estáticos com hash de
  `/_next/static/` (até 200); página, `/api`, foto e documento nunca vão para o cache do aparelho. Mudança no `sw.js` = trocar `VERSAO`.
- Loja (Play Store/App Store): o mesmo app pode ser empacotado (TWA/Bubblewrap ou PWABuilder no Android; Capacitor/PWABuilder no iOS),
  mas exige conta de desenvolvedor da empresa (Google e Apple) — decisão do usuário, ver `docs/pendencias.md`.

## Desempenho (checklist de 31 itens, pedido do usuário, 07/12/2026)
- Já cobertos pela Vercel/Next: CDN, Brotli, cache dos estáticos com hash, divisão do JS por página, SSR, região `gru1` (perto do
  GitHub/usuários), Fluid (várias instâncias); medição real por Speed Insights; fontes próprias pelo `next/font`; 3D e IA das fotos
  com import dinâmico; listas longas paginadas no servidor (50) ou virtualizadas (`@tanstack/react-virtual`); busca com debounce.
- **Rastreio (OpenTelemetry):** `web/instrumentation.ts` com `@vercel/otel` (trechos em Observability → Traces na Vercel); pedido ao
  repositório de dados acima de 3 s vai ao log como "pedido lento" (`LENTO_MS` em `lib/dados/fonte.ts`, sem o nome do repositório).
- **Login rápido (09/12/2026):** gravar no repositório de dados não relista a árvore nem relê o arquivo (o sha devolvido pelo PUT
  corrige a lista guardada, com contador de geração; o cadastro gravado fica no cache e a gravação seguinte parte dele se a versão
  confere — conflito relê); quem entra vai direto a `destinoInicial(u)` (`lib/auth/acesso.ts`). Testes `testes/loginRapido.test.ts`.
  Não mudar o objeto devolvido por `lerCadastro`.
- Cargas independentes do servidor vão em `Promise.all`; imagens fora da tela com `loading="lazy" decoding="async"`.
- Teste de celular em rede lenta (3G rápido + CPU 4×) em `e2e/celular.spec.ts`.
- Não se aplicam (sem banco de dados: os dados são um repositório GitHub com cache em memória): Redis, índices, N+1, pool, fila; IA por
  token (o site não tem chat de IA).

## Avisos por e-mail
- Aviso semanal de treinamentos vencendo aos líderes (função Líder, ativo, com e-mail em Usuários): toda segunda 8h
  (cron no `web/vercel.json` → `/api/avisos/treinamentos`, protegido por `CRON_SECRET` (criado em 20/11/2026) — **pendente: sem SMTP na
  Vercel o aviso não sai**, ver `docs/liberacoes.md`). Montagem em
  `lib/wcm/avisoTreinamentos.ts`, envio em `lib/avisos/`. SMTP só nas variáveis da Vercel (`SMTP_HOST`, `SMTP_PORT`,
  `SMTP_USUARIO`, `SMTP_SENHA`, `EMAIL_REMETENTE`) — nunca no repositório; e-mails ficam só no cadastro de usuários.

## Skills e conectores (usar sempre)
- **Sem exceção (pedido do usuário, 18/11/2026):** em todas as sessões e em toda entrega, usar as skills e conectores necessários.
- No início de cada tarefa, conferir as skills e os conectores disponíveis na sessão e usar **todos os que se aplicam**
  à tarefa — não resolver "na mão" o que uma skill ou conector faz. Dizer na resposta quais foram usados.
- Código do site: skills de processo (superpowers: brainstorming antes de tela/recurso novo, systematic-debugging em
  erro, verification-before-completion antes de publicar) + revisão do Opus.
- **Vercel** (conector): depois de cada merge, conferir o deploy de produção (estado READY) e, em erro, os logs.
- **GitHub** (conector): PR, merge e checks.
- Documentos e arquivos: `docs` (documento compartilhável), `docx`, `pdf`, `pptx`, `xlsx`; apresentações também pelo
  conector **Gamma**; pesquisa na web com **Firecrawl** ou a skill `deep-research`.
- Visual e textos: `canvas-design`, `theme-factory`, `internal-comms`, `doc-coauthoring`, `web-artifacts-builder`.
- Skills/conectores sem relação com a tarefa (ex.: Shopify, GIF do Slack) não entram só para "usar"; o que estiver
  desconectado (Microsoft 365, PostHog) é avisado ao usuário quando a tarefa precisar dele.

## Skills do projeto (`.claude/skills/`)
- `prompt-master` (MIT, v1.8.2): escreve e corrige prompts para outras IAs (ChatGPT, Claude, Cursor,
  Midjourney…). Só entra quando o pedido é escrever/ajustar um prompt.
- `ui-ux-pro-max` (MIT, v2.15.0): guia de UI/UX (estilos, paletas, tipografia, 119 regras de UX/acessibilidade,
  gráficos, stack Next.js/shadcn). Usar ao criar ou mexer em telas do site, junto com o visual atual (cores SIM/
  Alpargatas de `web/app/globals.css`). Busca: `python3 .claude/skills/ui-ux-pro-max/scripts/search.py "<consulta>"
  --domain <ux|style|color|typography|chart>` ou `--stack nextjs`.
- `principios-ux-animacao` (do projeto, pedido do usuário, 30/11/2026): os 12 princípios de animação e as leis de UX
  (Fitts, Hick, Miller, Doherty, Postel, Jakob) em regras do site, com tokens de movimento (`--dur-*`/`--ease-*` em
  `globals.css`, `lib/movimento.ts`) e checklist. **Usar sempre junto com a `ui-ux-pro-max` ao criar ou mexer em telas.**
- `claude-code-model-router` (enviada pelo usuário, 06/12/2026; só texto, sem scripts): escolhe o menor modelo por etapa
  (haiku/sonnet/opus, matriz em `references/routing-matrix.md`) e o contrato de delegação a subagentes. Usar ao dividir tarefas
  ou criar subagentes; onde divergir, vale o padrão deste arquivo (conselheiro Opus, subagentes Haiku).
- `find-skills` (Vercel, MIT): procura skills prontas no ecossistema (`npx skills find …`, skills.sh) quando o
  pedido for uma capacidade nova. Instalar só com o OK do usuário, **no projeto** (`.claude/skills/<nome>`, com a
  LICENSE), depois de ler o código: nada que acesse rede, rode comandos ou peça credenciais sem motivo claro.

## Informativos (padrão a partir de agora)
- Texto do informativo (comunicado, boletim, status da manutenção): skill `internal-comms`.
- Visual (cartaz/informativo de mural, PNG ou PDF): `canvas-design` com tema da `theme-factory`.
- Formato pedido pelo usuário: `docx` (Word), `pdf`, `pptx` (slides) ou `docs` (documento compartilhável).
- Dados do informativo só de fontes reais do site (painel, indicadores); nada da empresa vai para o repositório.

## Fotos automáticas
- Rotina diária `GET /api/fotos/buscar` (vercel.json, 06:17 UTC = 03:17 em Brasília), protegida por `CRON_SECRET` (criado em 20/11/2026; **sem as chaves `BUSCA_IMAGENS_*` a
  rotina só confere as fotos gravadas; as fotos novas andam por rodadas manuais do Firecrawl e da busca web do Claude (WebSearch,
  sem crédito), com a mesma conferência pela REF**); o botão
  "Buscar agora" em Fontes de dados chama o `POST` (editores, 10 buscas). **Todos os provedores gratuitos em rodízio**
  (Brave, Serper, Firecrawl, SerpApi; Google Programmable Search só com chave antiga, até 01/2027), cada um na sua cota diária; chaves só nas variáveis da
  Vercel (`BUSCA_IMAGENS_CHAVE_<PROVEDOR>`, `BUSCA_IMAGENS_GOOGLE_CX`, `BUSCA_IMAGENS_POR_DIA[_<PROVEDOR>]`; ver `web/README.md`). Lógica em
  `lib/fotos/` (`buscaImagem` = provedores, escolha, `rodadaFotos`) e `lib/dados/pdmDeducao.ts`; cadastros `fotos_referencia.json` e
  `fotos_busca_estado.json`.
- **Só o almoxarifado (pedido do PCM, 16/11/2026):** a busca automática de fotos e de datasheets cobre só os materiais do
  almoxarifado (MB52) com fabricante e REF no Sysmat (`planejarBusca`); o resto do catálogo não entra na fila. Fotos já
  gravadas de materiais fora do almoxarifado continuam aparecendo.
- **Fotos baixadas e no padrão (pedido do PCM, 16/11/2026):** a tela só mostra foto guardada no repositório de dados. A rotina
  "Baixar fotos dos materiais" do repositório de dados (GitHub Actions, 03:47 de Brasília; `.github/scripts/baixar_fotos.py`)
  baixa toda foto de `fotos_referencia.json` e grava no padrão único: JPEG quadrado 1600×1600, fundo branco, a peça inteira
  centralizada, mais miniatura 400×400 (`app/fotos/fabricante/<material>.jpg` e `_mini.jpg`). Loja que bloqueia: endereço
  direto da imagem pelo Firecrawl (segredo `FIRECRAWL_API_KEY` no repositório de dados). Página morta ou de outro item sai do
  cadastro e o material volta à busca.
- **Datasheet do material (aba Estoque):** seção no detalhamento (Almoxarifado e Catálogo) com os links/PDFs da biblioteca
  `datasheets_materiais.json` (coleção MATERIAL em `lib/dados/documentos.ts`, PDFs em `app/documentos/materiais/`), o botão
  "Procurar datasheet" e, para editor, link ou PDF. Busca automática na mesma rotina das fotos (`lib/datasheet/`), mesma fila
  e provedores (busca web), só aceita resultado com a REF no título/endereço, fora de loja; até `DATASHEETS_POR_DIA` (40).
- **Sem cancelados e duplicados no banco (pedido do PCM, 10/11/2026):** o envio do catálogo do Sysmat descarta as linhas
  CANCELADO e DUPLICADO (`semCanceladosDuplicados` em `lib/leitura/processar.ts`) e a leitura também as ignora
  (`prepararCatalogo`); vínculos e fotos desses códigos foram removidos dos cadastros.
- **Só foto real do item:** própria ou do fabricante, cujo título/página traz a referência (REF) do material. Foto genérica
  por tipo, subcategoria ou categoria não é usada: mostrava peça diferente da descrição. Sem foto exata, o item fica sem foto.
- **Só a foto do material, revisada (pedido do usuário, 07/12/2026):** banner, logo/marca de loja, "foto em breve", desenho
  técnico, folha de texto, caixa/embalagem, montagem de vários produtos e foto com pessoas são recusados. Toda foto nova é revisada
  visualmente (folha de miniaturas) na rodada; a recusada sai do cadastro e a página vai para `paginas_rejeitadas` em
  `fotos_busca_estado.json` (não repetir). O download (`baixar_fotos.py`) usa a primeira candidata na ordem de prioridade (não a
  maior, que costumava ser banner) e recusa faixa larga (> 2,2:1) e arquivo com nome de logo/placeholder.
- **Exceção — foto Ilustrativa (pedido do PCM, 16/11/2026):** item do almoxarifado que está no Sysmat **sem** fabricante/REF
  pode ter foto de um produto com a mesma especificação da Descr Completa (PDM + medidas), gravada com `equivalente: true`
  em `fotos_referencia.json` e mostrada com o selo **"Ilustrativa"** (`ROTULO_FOTO` em `lib/fotoMaterial.ts`).
- **Aba Estoque só com material do Sysmat (pedido do PCM, 16/11/2026):** o que está na MB52 e não está no catálogo do Sysmat
  é item de produção e sai da lista (`soMateriaisDoSysmat` em `lib/dados/materiais.ts`); sem catálogo carregado, fica tudo.
- **Tela de entrada (pedido do usuário, 18/11/2026):** visual limpo e claro, sem 3D (WebGL) nem foto/vídeo de fundo. Abertura
  em CSS/SVG, em ciclo de 12 s: um foguete cruza a tela e a logo SIM se abre e pulsa (`components/IntroFoguete.tsx`), com as órbitas da logo
  (`components/OrbitasSim.tsx`); embaixo, um astronauta articulado (joelhos, cotovelos) corre puxando a logo, para,
  acena e fala uma frase motivacional (`components/AstronautaSim.tsx`, ciclo de 18 s). A cada aparição do balão sai uma
  frase sorteada (`components/BalaoFrase.tsx`, `lib/frasesAstronauta.ts`), sem repetir até a lista acabar; a posição
  fica no navegador (localStorage), então recarregar continua a sequência. No computador, tudo numa tela só, sem
  rolagem, conferido nas alturas reais do navegador (1280×600 a 1920×940): o rodapé fica no topo e, em tela baixa, saem
  destaques, parágrafo e dica do formulário; o formulário nunca é cortado. Com "reduzir movimento", fica parado.
- **Quem enviou a foto (pedido do usuário, 09/12/2026):** cada foto posta pelo site guarda o autor em `fotos_por` do cadastro de
  materiais (`{ <ref>: { por, em } }`, `autoresDoCadastro`/`textoAutorFoto` em `lib/fotoMaterial.ts`); o carrossel do Estoque mostra
  "Enviada por <nome> em dd/mm/aaaa" na foto à vista; tirar a foto tira o autor. As 20 fotos antigas tiveram o autor recuperado do histórico.
- **Agulhas de costura fora do estoque (pedido do PCM, 17/11/2026):** os PDMs de agulha de costura (`PDM_FORA_DO_ESTOQUE` em
  `lib/dados/materiais.ts`) saem da aba Estoque e da fila de busca de fotos; fotos já gravadas delas foram apagadas.

## Scripts do PCM (referência, pedido do usuário, 09/12/2026)
- Os scripts do usuário (automação do SAP GUI em Python/VBS/VBA: IW38, IW37N, IW28/IW29, IP19, IW21/IW22, IW32/IW33, IE01, IH09,
  apontamento e encerramento; cálculos de MTBF/MTTR, taxa de quebra, P3M, backlog) ficam **só no repositório de dados**, em
  `referencias/scripts_pcm/`, com o catálogo `CATALOGO.md` (o que cada um faz, entradas/saídas, cuidados). Consultar antes de recriar
  uma regra de indicador ou um script do SAP. Nunca copiar para este repositório (variantes e bases da empresa) nem executar os que
  gravam no SAP sem o usuário.
- **Regras dos scripts no site (pedido do usuário, 09/12/2026):** entregas em partes. 1) Notas → "Y1 fora da quebra" (`/notas?vista=y1`,
  `lib/wcm/notasErradas.ts`, regra do "Acha_notas_erradas"): nota Y1 cuja ordem está na IW38, não é YM11 e não tem plano (não conta como
  quebra em `marcarQuebras`; corrigir no SAP: nota → Y2 ou ordem → YM11), CSV `?vista=y1` em `/api/notas`. 2) Ordens → "Para programar"
  (`/ordens?vista=programar`, `lib/wcm/backlogProgramacao.ts`, regra do "Backlog_pla_pro"): ordens em aberto não-YM11 com status do usuário
  PRO/PLA/REP/RE2/RE3, horas planejadas e centros pela IW38OP (no lugar da IW37N), horas apontadas pela IW47; classe única na ordem
  pendente a encerrar > terceiros (TERC_INT) > ferramentaria (SRV_MATZ/GPM) > sem tempo esperado > centro incorreto (COMPONEN, MONTAGEM,
  LUBRIF, FERRAMEN, UTILIDAD, MISTURA) > pronta; especialidade ELE_/MEC_/ELM; período global não vale; CSV `?vista=programar` em
  `/api/ordens`. Próximas: cobertura de planos por máquina, causas das quebras (IW47) e MTBF por intervalos — regras de MTBF/MTTR do
  script × do site dependem de decisão do usuário (ver `docs/pendencias.md`).

## Estrutura
- `web/`: o site (Next.js 16 na Vercel) — leia `web/AGENTS.md` antes de mexer. É o único código do repositório:
  o site antigo (Streamlit), o robô do SAP, o sincronizador do PC e o Calendário de ordens foram apagados.
  Os exports do SAP entram pela aba Fontes de dados.
- Dados: bases do SAP, cadastros (`app/*.json`) e auditoria (`app/auditoria/<ano-mês>.json`, 12 meses) no repositório
  privado de dados (GitHub) — ver `web/lib/dados/cadastros.ts` e `web/lib/auditoria.ts`. Cópia diária em `app/backup/`
  (60 dias, fica o dia 1 de cada mês). **Sem Supabase (pedido do usuário, 20/11/2026):** o site está só na Vercel; não
  usar o conector Supabase nem recriar banco.
