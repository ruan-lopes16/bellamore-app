# Reabrir comanda com ajustes no mês atual — desenho

Data: 2026-12-17 · Branch: `feat/reabrir-comanda` (PR #178, empilhada sobre a #177/109)

## Objetivo

Permitir corrigir uma comanda já fechada (fechada por engano, dia errado, valor errado) sem
reescrever o passado:

- **Troca de dia**: o atendimento e a comanda passam para a nova data, na agenda e nos números.
- **Mudança de valor**: o valor novo vale nas telas, mas o mês original continua com os números
  de antes; a diferença (positiva ou negativa) entra **no mês atual**, no faturamento e na
  comissão da profissional.
- **Registro**: data e hora de criação do agendamento e de fechamento da comanda aparecem nas
  telas, e cada reabertura fica num histórico (quem, quando, o que mudou).

Substitui a versão da PR #178 (que apagava tudo). A migration 110 daquela versão **nunca foi
aplicada** e é reescrita aqui com o mesmo número.

## Decisões do dono (2026-12-17)

1. Reabrir **mantém** itens e pagamentos; ao salvar, o app compara com o que estava gravado.
2. Diferença de valor entra no **mês atual como ajuste**; o mês original fica como estava.
3. "Remover ou adicionar" = a comissão da profissional **ganha ou perde** a diferença, conforme o
   sinal do ajuste (confirmado no resumo antes de gravar).
4. Troca só de dia: faturamento e comissão **vão junto** para a nova data.
5. Mostrar "Agendado em" e "Fechada em" e manter **histórico** das alterações.

## O que já existe (e muda)

| Número | Conta pela data de | Hoje, ao editar comanda fechada |
|---|---|---|
| Atendimento | `agendamentos.data_hora_inicio` | `valor` reescrito → mês original muda |
| Serviço extra | `comandas.fechada_at` | `valor_unit` reescrito → mês original muda |
| Comissão | `comissoes.created_at` | linha sincronizada; comissão paga **bloqueia** a edição |
| Pagamento | `pagamentos.created_at` | novo conta na data de criação |

`agendamentos.created_at` e `comandas.fechada_at` já são gravados; só não aparecem.

## Dados (migration 110, reescrita)

- `drop function if exists public.reabrir_comanda(uuid, uuid)` (versão da #178, nunca aplicada).
- `comandas.fechada_original_at timestamptz` — hora real do primeiro fechamento. Backfill =
  `fechada_at`; preenchida uma vez (fechar_comanda e na primeira troca de dia).
- Tabela `comanda_alteracoes` — uma linha por "Salvar alterações" que mudou algo:
  `id, empresa_id, comanda_id, feita_por (auth.uid()), feita_em (now()), total_antes, total_depois,
  mudancas jsonb`. `mudancas` = lista de `{ tipo: 'data'|'valor', alvo: 'atendimento'|'extra',
  id, descricao, antes, depois }`. RLS: lê quem lê a comanda; escrita só pela função.
- Tabela `receita_ajustes` — lançamentos de receita com sinal:
  `id, empresa_id, comanda_id, alteracao_id, agendamento_id null, comanda_item_id null,
  profissional_id, valor numeric(10,2) (≠ 0, com sinal), data_ref timestamptz, created_at`.
  RLS: lê quem tem Financeiro/Relatórios (mesma regra de `comissoes`); escrita só pela função.
- `comissoes.alteracao_id uuid null` e `comissoes.ajuste_descricao text null` — marcam a linha de
  **ajuste de comissão**. A linha de ajuste não aponta para atendimento nem item (`agendamento_id` e
  `comanda_item_id` nulos: o índice único de item e a FK sem cascata da 085 impedem repetir o item);
  o check `comissoes_origem` passa a aceitar `alteracao_id`. `valor_servico` com sinal, `percentual`
  da linha original.

## Regras da gravação (função `editar_comanda_v3(p jsonb)`)

Implementação: `editar_comanda_v3` (security invoker, como a v2) tira um retrato do estado
(receita e comissão por atendimento/extra), chama a `editar_comanda_v2` sem mudanças, move as datas,
tira outro retrato e grava a diferença. Os passos internos são funções definer que só rodam dentro
da v3 (chave `app.comanda_v3` local à transação = id da comanda).

Parte da `editar_comanda_v2` (109) — mesmas permissões (`comanda.editar_fechada`, comanda inteira
visível), mesmas travas de produto/pacote/quantidade, mesmo rateio e mesmos pagamentos — com:

1. **Dia e hora por atendimento** (`data_hora_inicio` opcional no payload). Mudou → o atendimento
   anda com a mesma duração (`data_hora_fim` desloca junto). Valem as travas de conflito e
   bloqueio da agenda (mensagens já existentes). `comandas.fechada_at` passa para o dia do
   atendimento mais cedo da comanda, mantendo a hora do fechamento. Comissões **pendentes** dos
   atendimentos/extras da comanda mudam `created_at` para a nova data (mesma hora); **pagas** ficam.
2. **Valor** (atendimento, linha de multi-serviço ou extra) mudou → grava o valor novo (como hoje)
   e, para cada um, com `d = novo − antigo` (líquido do desconto rateado):
   - `receita_ajustes`: **−d** com `data_ref` = data (nova) do atendimento / `fechada_at` (nova)
     da comanda para extras, e **+d** com `data_ref = now()`. O mês da data do atendimento soma o
     valor de antes; o mês atual recebe a diferença.
   - `comissoes`: a linha original continua sendo acertada pelos triggers de hoje (075/085, também
     quando já paga). Para o mês dela não mudar, entra um **par** de ajustes por profissional e
     percentual: **−d** na data da linha original (status = o da original: paga fica paga) e **+d**
     em `now()` (pendente). Resultado: mês original com a comissão de antes; mês atual com a
     diferença, positiva ou negativa. Item extra removido com comissão paga continua recusado (085).
   - Mesmo mês (data do atendimento e hoje no mesmo mês): os dois lançamentos se anulam no mês;
     o resultado é igual ao de hoje, com histórico.
3. **Item extra adicionado ou removido** na reabertura: tratado como valor de 0 → x ou x → 0
   (mesmas regras do item 2).
4. **Histórico**: se algo mudou (data ou valor), grava `comanda_alteracoes` com a lista. Nada
   mudou → não grava alteração.
5. Tudo numa transação; qualquer recusa não grava nada.

`editar_comanda_v2` continua existindo para PWA com JS antigo (a tela nova chama a v3; sem a 110
→ `PGRST202` → mensagem "atualize o banco").

## Telas (web `web/app/(app)/comanda/page.tsx` e app `mobile/app/(empresa)/nova-comanda.tsx`)

- Abrir comanda fechada = reabrir (edição). Botão "Salvar alterações"; sai o botão "Reabrir
  comanda" da #178 (e `shared/comanda-reabrir.ts`).
- Topo: "Fechada em 28/11 às 18:42" (+ "fechada originalmente em …" se o dia mudou).
- Cada atendimento: campo **Dia e hora** (pré-preenchido; mantém a duração).
- **Resumo antes de gravar** (só se algo mudou): datas antes → depois; valores antes → depois com
  a diferença; comissão por profissional com sinal e mês ("Ana: +R$ 8,00 em dezembro"); total
  antes → depois e falta/troco. Botões **Confirmar** / **Voltar**. O cálculo do resumo fica em
  `shared/` (função pura, testada) e bate com o do banco.
- Bloco **Alterações** recolhido na comanda: data/hora, quem, lista do que mudou.
- Agenda (web e app): detalhe do atendimento mostra "Agendado em dd/mm às hh:mm" e, com comanda,
  "Comanda fechada em …". Atendimento fechado continua sem troca de data pela agenda (a mensagem
  manda para a comanda, que agora permite).

## Números

- Faturamento (Financeiro, Dashboard, Relatórios, gráficos, Equipe/"Fat."): somar
  `receita_ajustes.valor` por `data_ref` dentro do período (carga em `shared/kpis-financeiros-consultas.ts`,
  soma em `shared/kpis-financeiros.ts`). Mês com fechamento importado: o bruto importado não muda
  (como vendas/taxas hoje).
- Comissões: a linha de ajuste já entra pelas consultas de `comissoes` por `created_at`; a
  negativa desconta do total a pagar. Listas de comissão mostram "Ajuste da comanda de dd/mm".
- Taxas de cartão, pagamentos e saldo: sem mudança em relação à edição de hoje (pagamento novo ou
  alterado é gravado com `created_at = fechada_at`, que acompanha a troca de dia).

## Fora do escopo

- Trocar produto/pacote ou quantidade na reabertura (continua travado).
- Mover a data de comissão já paga.
- Comanda só com extras no web (continua sem abrir; registrado em problemas conhecidos).

## Testes

- PGlite (`web/tests/unit/reabrir-comanda-110-pglite.test.ts`, reescrito): troca de dia (agenda,
  `fechada_at`, comissão pendente move, paga fica, conflito recusa); valor sobe/desce em mês
  diferente (par de ajustes, comissão de ajuste com sinal, linha original intacta, comissão paga
  não bloqueia); mesmo mês; extra adicionado/removido; histórico só quando muda; idempotência da
  migration.
- Unitários puros do resumo em `shared/` e da soma de `receita_ajustes` nos KPIs.
- Varredura de paridade web/app (campos, resumo, rótulos).
- `npx tsc --noEmit` no web e no app.
