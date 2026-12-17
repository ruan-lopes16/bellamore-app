# Saldo de cliente (pagamento adiantado)

Data: 2026-12-11 · Status: desenho aprovado em conversa, aguardando revisão do dono

## Problema

A cliente marca dois atendimentos (amanhã e o mês que vem) e paga os dois hoje.
Hoje o "Cliente pagou adiantado?" grava uma linha paga em `taxas_reserva` presa a um único
agendamento e só pode ser usado ao criar o agendamento. Não cobre um pagamento para vários
atendimentos.

## Decisões

1. O pagamento adiantado vira **saldo da cliente** (crédito), livre para qualquer atendimento dela.
2. O "Cliente pagou adiantado?" do agendamento passa a criar crédito de saldo (substitui o fluxo atual).
3. O recebimento entra no **mês em que foi pago**: o crédito conta inteiro pela `pago_em`, e o que
   a comanda paga com saldo é abatido do faturamento na data do uso (o atendimento continua contando
   pela data dele, como hoje). Isso é diferente da regra da taxa de reserva (que, descontada na
   comanda, acaba aparecendo no mês do atendimento) — decisão do dono em 2026-12-11.
4. Expiração **opcional**: configuração da empresa (desligada por padrão) + validade ajustável em cada
   lançamento (dias ou "não expira").
5. Cancelamento/falta: como o saldo só é consumido na comanda, o valor simplesmente continua no saldo.
   (Substitui a regra "adiantado cancelado fica retido" para os lançamentos novos.)
6. Saldo vencido sai do disponível, mas continua no faturamento do mês em que foi pago.
7. Vale para web desktop, PWA e app nativo (`mobile/`).

## Fluxo (exemplo)

1. Agendando amanhã (R$ 150): liga "Cliente pagou adiantado?", valor nasce com R$ 150, muda para
   R$ 300 → crédito de R$ 300, com `agendamento_origem_id` só para histórico.
2. Agendando o do mês que vem: ao escolher a cliente aparece "Saldo disponível: R$ 300".
3. Comanda de amanhã: usa R$ 150 do saldo automaticamente → total R$ 0. Sobram R$ 150.
4. Comanda do mês que vem: usa os R$ 150 → saldo zera.

## Modelo de dados

### `empresas` (novas colunas)
- `saldo_expira_ativo boolean not null default false`
- `saldo_validade_dias integer` (nulo quando não expira; > 0)

### `saldo_movimentos` (nova tabela, RLS por `minha_empresas()`)
| coluna | tipo | notas |
|---|---|---|
| id | uuid pk | |
| empresa_id | uuid → empresas | |
| cliente_id | uuid → clientes | |
| tipo | text | `credito` \| `uso` \| `ajuste` |
| valor | numeric(10,2) | sempre positivo; o sinal vem do tipo |
| credito_id | uuid → saldo_movimentos | em `uso`/`ajuste`: de qual crédito saiu |
| pagamento_id | uuid → pagamentos (cascade) | em `uso`: o pagamento 'saldo' da comanda |
| metodo | text | só em `credito` (mesmos métodos de pagamento) |
| valor_liquido | numeric(10,2) | só em `credito`, após taxa de cartão (nulo = sem taxa) |
| pago_em | timestamptz | só em `credito`; data que entra no faturamento |
| expira_em | timestamptz | só em `credito`; nulo = não expira |
| agendamento_origem_id | uuid → agendamentos | crédito lançado ao agendar (histórico) |
| observacao | text | |
| created_by, created_at | | |

- Saldo disponível de um crédito = `valor` − usos + estornos, se `expira_em` nulo ou futuro.
- Saldo da cliente = soma dos créditos disponíveis. Calculado na leitura (view ou função), sem job.
- Uso na comanda consome primeiro o crédito que vence antes (FIFO por `expira_em`, nulos por último).
- Expiração não grava movimento: é derivada de `expira_em`.
- Uso do saldo = linha de `pagamentos` com o método novo `saldo`. Um trigger em `pagamentos` grava
  os movimentos de uso (e os apaga se o pagamento for apagado/alterado) e recusa se faltar saldo.
  As RPCs da comanda só passam a aceitar o método novo; editar a comanda devolve/reaplica o saldo
  sozinho.
- Ajuste (correção ou devolução) só gestora/dona; sai do saldo e do faturamento na data.

## Telas

- **Ficha da cliente:** saldo disponível, extrato (créditos, usos, vencidos) e botão
  "Adicionar saldo" (valor, forma de pagamento, validade pré-preenchida pela empresa).
- **Novo agendamento:** "Cliente pagou adiantado?" cria crédito; valor pode passar do total do
  atendimento; mostra saldo disponível ao escolher a cliente. Com o toggle ligado a taxa de
  reserva continua não sendo criada.
- **Comanda:** mostra saldo disponível e aplica automaticamente até o total; dá para ajustar
  ou não usar. Editar a comanda e tirar o saldo devolve o valor ao saldo.
- **Configurações:** "Saldo de cliente expira?" + validade padrão em dias.
- **Financeiro:** nova linha de receita "Saldo de clientes" = créditos (por `pago_em`) − usos −
  ajustes (pela data do movimento); taxa de cartão do crédito entra na taxa de cartão; novo KPI
  "Saldo de clientes em aberto" (saldo de hoje).

## Legado

Adiantados já gravados em `taxas_reserva` continuam como estão (desconto na comanda pelo
`agendamento_id`, retidos no cancelamento). Sem migração de dados.

## Fora do escopo

- Devolução de dinheiro à cliente (manual, por `ajuste`, se necessário).
- Planos/VIP com benefícios (tema separado).

## Plano

`docs/superpowers/plans/2026-12-11-saldo-cliente.md`
