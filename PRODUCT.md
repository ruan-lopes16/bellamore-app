# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

Next.js web app (desktop + PWA instalado) e app nativo Expo em `mobile/`. Toda mudança de tela vale nas três frentes.

## Users

- **Dona do estúdio (owner):** acompanha faturamento, lucro, meta, comissões e agenda; opera também agenda e comanda. Usa celular e computador de forma mista.
- **Gestora / recepção:** opera agenda, comanda, vendas e clientes no balcão, normalmente no computador.
- **Profissional:** vê a própria agenda, os próprios atendimentos e comissões, quase sempre pelo celular.

Permissões por papel decidem o que cada pessoa vê (financeiro, estoque, vendas, equipe).

## Product Purpose

Sistema de gestão multi-empresa para salões e estúdios de estética: agenda, comanda, vendas (PDV), clientes com anamnese, serviços com insumos, pacotes, equipe e comissões, estoque, financeiro (despesas, retiradas da dona) e relatórios. Sucesso é a dona saber em segundos como está o mês e a equipe conseguir atender, cobrar e fechar o dia sem atrito.

## Operating Context

Uso durante o expediente, entre atendimentos, com interrupções. Ações mais frequentes: ver a agenda do dia, agendar, abrir/fechar comanda, registrar venda. Ações periódicas: despesas, comissões, relatórios do mês. Valores sensíveis podem ser ocultados pelo botão de privacidade (olho).

## Capabilities and Constraints

- Português do Brasil; datas e períodos no fuso de Brasília.
- Regras de negócio compartilhadas em `shared/` (web e mobile usam as mesmas).
- Pagamento adiantado vira saldo da cliente, usado na comanda; cancelar o atendimento deixa o valor no saldo. Adiantados de antes de 2026-12-11 continuam retidos no cancelamento (decisão da dona).
- Módulos: Dashboard, Agenda, Comanda, Vendas, Clientes, Financeiro, Serviços, Pacotes, Equipe, Comissões, Estoque, Relatórios, Notificações, Configurações.

## Brand Commitments

- Nome **Bellamore** e logo de cada estúdio (empresas enviam o próprio logo).
- Cor de marca: o roxo escuro (plum) e tons próximos permanecem. Fontes, layout e demais cores podem mudar.

## Product Principles

1. **Uma pergunta por tela.** Cada tela responde primeiro a pergunta principal de quem abre; o resto vem sob demanda.
2. **Operação antes de análise.** Agendar, cobrar e fechar têm prioridade sobre indicadores.
3. **Números que levam a ação.** Um indicador só aparece se a pessoa puder agir sobre ele ou decidir com ele.
4. **Mesma tela, três frentes.** Web, PWA e app nativo seguem a mesma estrutura.
