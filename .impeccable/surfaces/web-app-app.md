---
version: 1
slug: "web-app-app"
primary_target: "web/app/(app)"
related_targets: []
---

# Superfície: app autenticado do Bellamore (todas as telas internas)

Modo: operate. Web desktop, PWA e app nativo (mobile/) seguem a mesma estrutura.

Público e tarefa: dona, gestora/recepção e profissionais operando agenda, comanda, vendas e caixa durante o expediente; dona acompanhando o mês. Pedido do dono (2026-12-07): mais profissional, menos informação, setorizar melhor, tirar cara de IA, sem perder a essência (plum, rosa dos alertas, logo do estúdio, olho de privacidade, saudação).

## Direction contract

THESIS: o sistema como o fichário do estúdio: capa plum, divisórias por setor (Atendimento, Caixa, Gestão), cada tela respondendo uma pergunta. Recusa o painel genérico de cartões soltos, degradês e números animados.

OWN-WORLD: lateral plum #2C1750 sólida de ponta a ponta; conteúdo em cinza-lilás frio #F2F0F6 com painéis brancos de borda fina (raio 10px), sem sombra difusa nem bege. Rosa #C9527F só para alerta/urgência, verde #157A5B para concluído/positivo, âmbar #A65A1B para atenção. Cada profissional com uma cor fixa usada em agenda, comanda, comissões e relatórios. Uma família sans (Schibsted Grotesk), números tabulares, 5 tamanhos, hierarquia por peso.

STORY: quem abre sabe em segundos o que tem hoje, o que está pendente e como está o mês; age (agendar, fechar comanda, vender) sem procurar.

FIRST VIEWPORT: lateral plum 232px com setores; topo com trilha "Setor · Tela", título, olho e ação primária plum à direita; faixa única de indicadores; área de trabalho dividida em painel principal (lista/tabela/grade) e painel de apoio.

FORM: Fichário do estúdio, posição 5 da lista própria; seed: 4b92403584cb5c58. Raises: colunas fixas da agenda (split-flap), cor fixa por profissional (mapa de transporte), poucos tamanhos com hierarquia por peso (tabela de horários).

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Decisões em aberto
- Modo escuro da nova paleta.
- Implementação no código (web + mobile) só após aprovação dos artefatos.
