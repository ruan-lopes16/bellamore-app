# Observações de atendimento

Cada cliente tem uma observação por procedimento: o que usar, quanto tempo, o que está em andamento e
por quê. Ela aparece ao agendar, no atendimento, na comanda, na ficha e no aviso antes do horário.

Protótipo aprovado em 2026-12-27: `docs/prototipos/observacoes-atendimento.html`.

## Dados (migration 115)

| Onde | O que guarda |
|---|---|
| `observacao_modelos` | Campos de uma categoria (fixa ou personalizada) ou de um serviço. `usa_servico_id` faz um serviço usar a observação de outro. |
| `observacoes_cliente` | Uma linha por cliente e serviço: `valores` (id do campo → valor) e `andamento` (temporário, com lado, motivo e prazo). |
| `observacoes_cliente_historico` | O que mudou, quando e por quem. |
| `agendamentos.observacao` | Já existia. É o recado "Só para este horário". |
| `empresas.aviso_antecedencia_min` | 15, 30, 60 ou 120. Padrão 30. |
| `empresas.aviso_com_observacao` | Se a observação vai no aviso. Padrão ligado. |
| `notificacoes.agendamento_id` | O atendimento de cada aviso do sino: tocar nele abre o atendimento. |
| bucket `observacoes` | Fotos, privado. Caminho `<empresa>/<cliente>/<arquivo>.jpg`. |

As tabelas só têm policy de leitura. Quem grava são as funções `salvar_observacao_cliente` e
`salvar_modelo_observacao`, que conferem permissão, empresa e se a linha mudou desde que foi aberta.

## Permissões

- Ler: quem já vê a cliente (`clientes.ver_todas`, ou cliente que atendeu ou cadastrou).
- Anotar: `clientes.editar`, que já citava "observações".
- Montar os campos: `servicos.gerenciar`.
- Antecedência e mostrar a observação no aviso: só a dona.

## Regras (`shared/observacoes.ts`)

- Sem linha em `observacao_modelos`, valem campos prontos: pela categoria fixa e pelo nome do serviço
  (extensão, lash lifting, tintura, henna...). A primeira mudança grava a lista inteira, com os mesmos
  ids, e o que já foi anotado continua valendo.
- Serviço renomeado e ainda sem modelo próprio não perde o que foi anotado: o campo pronto que já tem
  valor continua na observação.
- O tipo do campo não muda depois de criado. Campo removido some da tela, mas o valor fica no banco.
- Atendimento com vários serviços mostra uma observação por procedimento, sem repetir quando dois
  serviços usam a mesma.
- Aviso: recado do horário, depois o que está em andamento, depois os campos marcados "No aviso".
  Prazo vencido vira pergunta ("Confirme se já acabou"), não some.
- O histórico sai sozinho, comparando o que estava com o que ficou.
- Horário concluído ou com falta não mostra o ícone na agenda.

## Onde aparece

| Tela | Web | App |
|---|---|---|
| Atendimento, com "Editar" | gaveta da Agenda e detalhe do Início | detalhe do atendimento (gestão e profissional) |
| Ícone no cartão da agenda | visão Dia | agenda da gestão e da profissional |
| Ao agendar, com "Só para este horário" | formulário da Agenda | `novo-agendamento` |
| Comanda aberta e "Mudou algo no atendimento?" depois de fechar | `/comanda` | `nova-comanda` |
| Ficha da cliente, com histórico | aba Observações | aba Observações |
| Campos por categoria e serviço | Serviços e pacotes, aba Observações | mesma aba (`observacoes-servicos`) |
| Antecedência e observação no aviso | Configurações, Notificações | Configurações, Notificações |

Peças: `web/components/observacoes/*` com `web/app/observacoes.css`, e `mobile/components/observacoes/*`.
Regras, consultas e o desenho do olho ficam em `shared/` (`observacoes.ts`, `observacoes-consultas.ts`,
`olho-cilios.ts`), iguais nas duas plataformas.

## Aviso (`shared/lembretes.ts` e `/api/cron/lembretes`)

O cron de sempre (5 em 5 min) envia um aviso por atendimento, com a antecedência da empresa. Quem foi
marcado em cima da hora ainda recebe, e um atraso do cron é recuperado até a hora do início. `lembrete_30min_em` guarda
quando o aviso saiu, seja qual for a antecedência; o nome é anterior à 115.

## Sem a migration 115

As telas escondem as observações, a nota do horário continua como era, e o aviso sai 30 minutos antes,
sem observação.

## Fotos

Bucket privado, abertas por link temporário. O web reduz para 1280 px; o app comprime, mas não reduz as
dimensões, e só escolhe da galeria. Foto trocada ou retirada é apagada ao salvar; as de uma cliente
excluída continuam no Storage.
