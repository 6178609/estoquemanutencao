---
name: principios-ux-animacao
description: Regras de movimento e de UX do site (Next.js em web/), tiradas dos 12 princípios clássicos de animação e das leis de UX (Fitts, Hick, Miller, Doherty, Postel, Jakob). Usar ao criar ou mexer em qualquer tela, componente, animação, formulário, busca ou filtro do site, junto com a skill ui-ux-pro-max, e para revisar uma tela nova antes de publicar.
---

# Princípios de UX e animação do site

Pedido do usuário (30/11/2026): "usar os princípios sinalizados no vídeo para o site". Aqui estão os 20 princípios
traduzidos em regras **deste** site. Use junto com a `ui-ux-pro-max` (busca de guias) e com o visual de
`web/app/globals.css`. Em dúvida entre animar ou não, **não anime**: o site é ferramenta de trabalho (PCM, almoxarifado),
não vitrine. A tela de entrada (foguete, astronauta) é a única exceção decorativa e já tem regras próprias.

## Fundação (já pronta; use, não recrie)

| O quê | Onde | Valor |
|---|---|---|
| `--dur-rapida` | `globals.css` `:root` | 120 ms: hover, cor, pressionar, abrir menu suspenso |
| `--dur-media` | idem | 200 ms: avisos, abas, cartões, **saída** de gaveta/diálogo |
| `--dur-lenta` | idem | 320 ms: **entrada** de gaveta/diálogo e de blocos inteiros |
| `--ease-entrar` / `ease-entrar` | `@theme` | `cubic-bezier(0,0,.2,1)`: desacelera (o que chega) |
| `--ease-sair` / `ease-sair` | `@theme` | `cubic-bezier(.4,0,1,1)`: acelera (o que vai embora) |
| `--ease-padrao` / `ease-padrao` | `@theme` | `cubic-bezier(.2,0,0,1)`: muda de estado no lugar |
| classe `transition` do Tailwind | `@theme` | já sai com 120 ms + curva padrão |
| `DURACAO`, `CURVA`, `ENTRADA`, `SAIDA` | `web/lib/movimento.ts` | os mesmos valores para o `motion/react` |
| `.aviso-entra`, `.menu-entra`, `.gaveta-entra-esquerda`, `.fundo-entra` | `globals.css` | entradas prontas (só opacity/transform) |
| `BOTAO_*` | `components/ui.tsx` | já afundam a 98% ao tocar (`enabled:active:scale-[.98]`) |
| `BotaoEnviar` | `components/BotaoEnviar.tsx` | botão de `<form action>` com "Salvando…", desabilitado e `aria-busy` |
| `Gaveta` | `components/Gaveta.tsx` | entra 320 ms desacelerando, sai 200 ms acelerando, Esc fecha, foco entra e volta |
| reduzir movimento | `globals.css` (regra global `*`) | zera duração, atraso e repetição de toda animação/transição |

`testes/movimento.test.ts` confere que CSS e `lib/movimento.ts` não se separam. Mudou um token? Mude os dois lados.

## Os 12 princípios de animação, como regra

1. **Squash & stretch (achatar e esticar)**: só o "afundar" de 98% do botão ao tocar. Nada de elástico em dados.
2. **Antecipação**: o estado de hover/foco antecipa o clique (cor, borda); a barra de progresso do topo aparece na hora do toque.
3. **Encenação (staging)**: uma coisa se mexe por vez e chama atenção para o que importa (o aviso novo, a gaveta que abriu).
   Nunca anime tabela, gráfico ou lista inteira ao filtrar: esmaeça (`[data-carregando]`) e troque.
4. **Pose a pose × direto**: use keyframes com começo e fim definidos (pose a pose). Nada de animação por `setInterval`.
5. **Continuidade e sobreposição (follow-through)**: cascata curta nos cartões (atraso de 40 ms entre eles, máx. 240 ms);
   o fundo da gaveta esmaece junto com o painel, não depois.
6. **Aceleração/desaceleração (slow in/out)**: entrada com `--ease-entrar`, saída com `--ease-sair`, mudança no lugar com
   `--ease-padrao`. `linear` só para progresso contínuo (girando, barra de progresso, brilho do esqueleto).
7. **Arcos**: o que se move longe (só a tela de entrada) segue curva; na área logada, deslocamento curto em linha reta (≤ 8 px, ou a borda da tela para gavetas).
8. **Ação secundária**: detalhes que acompanham a ação principal sem roubar a cena (seta do botão anda 4 px no hover, brilho do botão primário). Nunca em loop na área logada.
9. **Timing**: use só os três tokens. Saída sempre **mais curta** que a entrada. Nada acima de 400 ms (exceto a tela de entrada).
10. **Exagero**: mínimo. Escala no máximo 0,98–1,02; deslocamento no máximo 10 px.
11. **Desenho sólido**: anime só `opacity` e `transform`/`translate`/`scale`. Nunca `width`, `height`, `top`, `left`, `margin` (layout pesado, trava no celular).
12. **Apelo**: consistência vale mais que efeito. Mesmo raio, mesma sombra, mesmas curvas em todo o site.

**Quando animar**: algo aparece/some (gaveta, menu, aviso), confirmação de toque, troca de estado de um controle.
**Quando não**: dados (números, tabelas, gráficos ao filtrar), texto, navegação entre abas (a página nova só aparece),
qualquer coisa que se repita sozinha na área logada.
**Sempre**: com `prefers-reduced-motion: reduce` tudo vai direto ao estado final (já garantido pela regra global; com
`motion/react`, envolva em `<MotionConfig reducedMotion="user">`). Não use `!important` em animação nova que fure essa regra.

## Leis de UX, como regra

### Fitts (alvos grandes e perto)
- Todo alvo de toque com **≥ 44 × 44 px** no celular: `min-h-11`/`size-11`. No computador pode ser 36 px (`lg:h-9`).
- Item de lista clicável (opção de menu suspenso, linha de filtro): `min-h-11` no celular.
- A ação principal da tela é o `BOTAO_PRIMARIO` (44 px), perto do que ela usa (fim do formulário, topo da gaveta). No
  celular, em gaveta de filtros, botão de largura total no fim ("Ver resultado").
- Botão só com ícone precisa de `aria-label` e área de 44 px mesmo com ícone de 16–20 px.

### Hick (menos escolhas por vez)
- Uma ação principal por tela/bloco; o resto como secundária ou num menu.
- Filtros: no celular só a busca fica à vista; o resto vai para a gaveta "Filtros · N" (padrão do `FiltrosLocais`).
- Sub-abas (`AbasVisao`): no máximo ~7; acima disso, agrupe ou leve parte para um seletor.

### Miller (blocos de 7 ± 2)
- Grupo do menu com **no máximo 7 abas visíveis** e no máximo 7 grupos (teste em `testes/movimento.test.ts`). Aba nova
  que estoure o grupo: proponha outro grupo, sem mudar a regra de acesso (`web/lib/auth/acesso.ts`).
- Fileira de KPIs: até 4 por linha no computador, 2 no celular; mais que 8 KPIs = separar em seções.
- Números longos com separador de milhar (`toLocaleString("pt-BR")`), códigos em `font-mono`/`num`.

### Doherty (resposta em < 400 ms)
- Todo clique tem retorno **imediato**, mesmo antes do servidor responder:
  - navegação pelo menu: barra no topo + esqueleto (`Shell`) e `aria-busy` no `<main>`;
  - filtro no endereço: `useTransition` + `data-carregando` (esmaece) + texto "Atualizando…"/"Filtrando…" em `aria-live`;
  - envio de formulário: `BotaoEnviar` ou `useActionState` com botão desabilitado e "Salvando…" (sem envio duplo);
  - rota nova: `loading.tsx` com `Carregando` (esqueleto no formato da tela).
- Busca digitada: espera de 350 ms, mas **Enter busca na hora** (`CampoBusca` com `aoEnviar`).
- Nada de spinner piscando em operação instantânea; nada de tela congelada sem aviso.

### Postel (tolerante no que aceita, rigoroso no que mostra)
- Números: aceite vírgula ou ponto, espaços e milhar (`lerBr` em `lib/numeroBr.ts`, `paraNumero` em `lib/dados/texto.ts`).
  Campo decimal = `type="text" inputMode="decimal"` + validação no servidor (`type="number"` recusa "7,5" em navegador em inglês).
- Datas: o seletor nativo (`type="date"`) para escolher; ao importar texto/planilha aceite dd/mm/aaaa, d/m/aa e aaaa-mm-dd
  (`dataDaCelula` em `lib/agendaHh/regras.ts`, `paraData` em `lib/wcm/util.ts`). Mostre sempre dd/mm/aaaa.
- Códigos (material, equipamento, ordem, NP): aceite com ou sem zeros à esquerda e com espaços (`casaBusca` já faz isso para
  termo só de dígitos com ≥ 4 dígitos sem os zeros; `semZeros` nos módulos).
- Busca: sem diferença de acento e maiúsculas, espaços a mais ignorados (`normalizarBusca`/`casaBusca`).
- Mostre sempre no formato único do site (pt-BR, R$, dd/mm/aaaa), e diga o erro **no campo** (`Campo` com `erro`).
- Toda tolerância nova é função pura com teste em `web/testes/` (dados fictícios).

### Jakob (convenções que o usuário já conhece)
- Busca no topo (barra do computador, lupa no cabeçalho do celular) e no topo de cada lista.
- **Esc fecha** gaveta, diálogo e menu suspenso; Esc dentro da busca primeiro limpa o texto.
- **Enter envia** formulário e busca; botão de envio é `type="submit"`; outros botões dentro de form são `type="button"`.
- **Foco visível** sempre (`:focus-visible` celeste global; não remova `outline`). Ao abrir gaveta/diálogo o foco vai para
  dentro (botão de fechar) e, ao fechar, volta para quem abriu.
- **Link parece link**: verde de ação (`text-acao`), sublinhado no texto corrido ou com seta/ícone; botão parece botão.
- Clique no fundo escuro fecha a gaveta; X no canto superior direito; Ctrl/Cmd+clique abre em outra aba (não intercepte).
- Ícones e palavras de sempre (lupa = buscar, X = fechar, lixeira = excluir, "Salvar", "Cancelar").

## Checklist de revisão de toda tela nova (ou mexida)

- [ ] Alvos de toque ≥ 44 px no celular (390 px), sem rolagem lateral.
- [ ] Uma ação principal clara, grande e perto do que usa.
- [ ] No máximo ~7 opções visíveis por grupo; filtros extras recolhidos no celular.
- [ ] Todo clique/envio com retorno em < 400 ms (carregando, "Salvando…", botão desabilitado, `aria-busy`).
- [ ] Busca com Enter imediato; Esc fecha/limpa; foco visível; foco entra e volta em gaveta/diálogo.
- [ ] Entradas tolerantes (vírgula/ponto, dd/mm/aaaa, zeros à esquerda, espaços) com teste da função pura.
- [ ] Animação só com os tokens (`--dur-*`, `--ease-*`, `lib/movimento.ts`), só opacity/transform, saída < entrada.
- [ ] Nada em loop na área logada; dados não animam ao filtrar.
- [ ] Conferido com "reduzir movimento" ligado (Playwright `reducedMotion: "reduce"` ou DevTools → Rendering).
- [ ] Capturas no computador (1440) e no celular (390).
