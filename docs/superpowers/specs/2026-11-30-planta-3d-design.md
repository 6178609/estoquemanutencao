# Planta 3D da manutenção (aba `planta_3d`) — especificação

Pedido do usuário (30/11/2026), aprovado em conversa ("Seguir com tudo"). Referência visual: vídeo "WareTrack" (gêmeo digital
logístico isométrico), adaptado à manutenção da fábrica Havaianas/Alpargatas, com a paleta do site.

## Objetivo
Ver a fábrica em 3D, dividida pelos locais de instalação do SAP (PRENSAS, PELLETIZACAO, INJECAO VERTICAL, PAN STONE…), com a
situação de cada área de longe (semáforo) e, ao clicar, os dados da área: equipamentos e criticidade, ordens e backlog, quebras e
confiabilidade, custos e estoque.

## Layout da tela (como no vídeo)
- **Topo**: busca de ativo (nome/TAG/código, mesma regra `casaTermos` da aba Equipamentos), seletor de galpão (Localização do IH08:
  GAL1, GAL2…; "Toda a fábrica"), selo "Dados de dd/mm hh:mm" (data da base mais recente) e período (padrão: últimos 30 dias).
- **Cartões (canto superior esquerdo, sobre a planta)**: equipamentos ativos (classe A), ordens abertas (backlog), quebras no
  período, MTBF/MTTR da planta — respeitando o galpão escolhido.
- **Planta 3D isométrica** (centro, ocupa a tela): cada galpão é um prédio claro (piso, paredes baixas, nome no prédio); dentro,
  cada local de instalação é uma "ilha" (base retangular) com máquinas estilizadas (caixas/cilindros low-poly, uma por equipamento
  principal = raiz da árvore do IH08 na área, até ~12 por ilha, o resto agregado). Cor da ilha = semáforo. Pino de alerta sobre
  ilha com quebra nos últimos 7 dias. Controles: girar/zoom/centralizar (botões +, −, girar, "vista geral"); clique numa ilha leva a
  câmera até ela (animação curta com tokens de `lib/movimento.ts`).
- **Painel à direita (ao clicar numa ilha)**: nome da área e galpão, selo de situação, números (equipamentos; classe A; ordens
  abertas; preventivas do mês e Tx. Execução — mesma regra do P1M; quebras no período; MTBF/MTTR; custo de manutenção no período, só
  com `podeVerValores`), lista dos equipamentos com selo ABC e inativos fora (link `/equipamentos?eq=`), bad actors (top 5 por
  quebras/custo). Fechar com Esc ou X.
- **Rodapé esquerdo**: "Acompanhamento" — a ordem aberta mais crítica da área (prioridade/quebra/mais antiga) em etapas: Nota →
  Ordem → Liberada → Em execução → Encerrada (pelos status do sistema da IW38/IW38OP e a nota da IW28), com dias em cada etapa.
- **Rodapé direito**: abas **Ordens** (abertas da área), **Quebras** (do período) e **Peças** (materiais vinculados aos
  equipamentos da área com saldo do almoxarifado I26 e armários UBM que os têm; valores só com `podeVerValores`).

## Regras
- Área = "Denominação do loc.instalação" (IW38/IW28/IW38OP) e, para o IH08, o mesmo campo quando houver ou o local herdado do
  equipamento superior; ordens/notas sem local ficam em "Sem local". Galpão = Localização.
- Semáforo (por área, no período): vermelho = quebra nos últimos 7 dias OU backlog ≥ limite alto; amarelo = quebra no período OU
  backlog ≥ limite médio; verde = o resto. Limites em constantes documentadas (ex.: backlog em ordens abertas por equipamento), com
  teste. Reaproveitar as regras de quebra do site (`regraQuebra`/`marcarQuebras`, tipo YM11 etc.).
- Inativos (mesma regra `inativo` de `lib/equipamentos/lista.ts`) fora das contagens.
- Posições: grade automática por galpão (áreas ordenadas por nº de equipamentos); quem tem `podeEditar` (fora de Terceiro/Manutentor e
  fora da demonstração) liga "Editar planta" e arrasta/redimensiona ilhas no plano (encaixe em grade); "Salvar" grava no cadastro
  `planta_3d.json` (repositório de dados, por área: galpão, x, z, largura, profundidade, rotação), validado no servidor, auditoria
  `planta_3d_*`. "Restaurar grade" volta ao automático.
- Acesso: aba `planta_3d` no grupo "Visão geral" (Líder/Analista pelo padrão da função; lista de abas para os demais).
- Celular (< 768 px), sem WebGL ou com "reduzir movimento": planta 2D (cartões coloridos por galpão/área em grade) com o mesmo
  painel e abas — sem 3D.
- Desempenho: Three.js (`@react-three/fiber` + `drei`, já no projeto) carregado só nesta aba (`dynamic(..., { ssr: false })`);
  instâncias (InstancedMesh) para as máquinas; dados agregados no servidor (o cliente recebe só o resumo por área e, ao clicar, os
  detalhes da área por rota/ação).
- Visual: paleta do site (verde de marca no lugar do azul do vídeo), fundo claro, sombras suaves, tipografia do site; skills
  `ui-ux-pro-max` e `principios-ux-animacao`.
- Demonstração: fábrica fictícia (2 galpões, ~8 áreas) em `lib/planta3d/demo.ts`.
- Repositório público: nenhum dado real nos testes/demo.

## Entrega em partes publicáveis
1. Regras puras (`lib/planta3d/regras.ts`: áreas, semáforo, resumo, grade, acompanhamento), servidor (`lib/planta3d/dados.ts`), aba
   com planta 3D + cartões + painel + versão 2D, testes.
2. Rodapé: acompanhamento e abas Ordens/Quebras/Peças.
3. Edição das posições (cadastro `planta_3d.json`, rota/ação, auditoria) + e2e.

## Adendo (01/12/2026): imagem de satélite

Pedido do usuário: "a planta mais fidedigna, o mais real possível". Decisão: o chão da cena 3D vira a imagem Esri World Imagery
(ArcGIS Location Platform; o Google não tem 3D fotorrealista em Santa Rita), com os prédios em 3D por cima na altura real e
paredes translúcidas. A chave (`ARCGIS_API_KEY`) fica só na Vercel; os tiles passam pela rota `/api/planta_3d/satelite`
(host fixo, só a área da fábrica, z 15–19). Georreferência (`GEO_REF` em `lib/planta3d/layout.ts`, contas em `lib/planta3d/geo.ts`)
ajustável em "Editar planta" → "Alinhar ao satélite" (`geo:ref` no `planta_3d.json`). Sem chave, na demonstração ou se a imagem
falhar: a maquete de sempre. Atribuição "Imagem: Esri, Maxar, Earthstar Geographics" sempre visível com a imagem.
