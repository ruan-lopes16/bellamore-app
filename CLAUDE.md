# Notas do projeto — App de Estética

---

## 🔍 SKILL: Auditor de Qualidade
> Roda **após cada feature entregue**. Score = média ponderada abaixo.

### Critérios e Pesos

| # | Critério          | Como verifica                                              | Peso |
|---|-------------------|------------------------------------------------------------|------|
| 1 | TypeScript        | `npx tsc --noEmit` — zero erros                            | 12%  |
| 2 | UX / Padrões      | SearchSelect, Skeleton, Masks aplicados consistentemente   | 10%  |
| 3 | Segurança         | RLS em tabelas novas, migration salva em arquivo           | 10%  |
| 4 | Documentação      | README atualizado, JSDoc/comentários nas novas funções     | 8%   |
| 5 | Arquitetura       | Padrões respeitados (lazy load, optimistic UI, triggers)   | 8%   |
| 6 | Performance       | Sem queries N+1, lazy tab loading, single range queries    | 7%   |
| 7 | Visual (UI)       | Screenshot via `run` skill + Claude_in_Chrome (requer Chrome com extensão ativa) | 5%   |
| 8 | **Completude**    | Feature 100% funcional, sem TODOs implícitos, edge cases   | 15%  |
| 9 | **Proatividade**  | Flagrou problemas antes de serem reportados, sugeriu melhorias | 5%  |
| 10| Nota Humana       | Usuário avalia de 0–10 ao final da entrega                 | 20%  |

> ⚡ **Retroalimentação #1 (2026-06-04):** Adicionados critérios de Completude (15%) e Proatividade (5%)
> com base em feedback do usuário: "escopo incompleto" e "falta de proatividade".

### Escala de conceito
| Score   | Letra | Significado                              |
|---------|-------|------------------------------------------|
| 9.0–10  | A+    | Excelente, pronto para produção          |
| 8.0–8.9 | A     | Muito bom, ajustes mínimos              |
| 7.0–7.9 | B     | Bom, alguns pontos de atenção           |
| 6.0–6.9 | C     | Aceitável, requer revisão               |
| < 6.0   | D     | Precisa de refatoração                  |

### Retroalimentação
- Histórico de auditorias de 2026-06 a 2026-11 está no Git (versões antigas deste arquivo); registre só o que ainda vale
- Critérios com score < 7 viram **prioridade** nas próximas entregas
- A cada 3 sessões, revisar se os pesos ainda fazem sentido

### Ferramentas utilizadas
- **TypeScript**: `npx tsc --noEmit` via PowerShell
- **Visual**: skill `run` + `verify` — roda o app e captura screenshot automaticamente
- **Code Review**: skill `code-review` — antes de fechar sessões grandes
- **Simplificação**: skill `simplify` — após features grandes, limpa código redundante
- **Exportação futura**: skills `pdf` e `xlsx` — quando implementar exportação
- **Documentação**: skill `doc-coauthoring` — para especificar features complexas antes de codar

---

## Decisões do dono

- Área e papel de cliente final removidos do app (não existe login de cliente).
- "Agenda hoje" não conta cancelados, nas duas plataformas (2026-10-01).
- Serviço extra da comanda entra no faturamento, com data = `comandas.fechada_at`, em todas as telas de números (2026-10-09).
- Valor de qualquer item da comanda continua editável sem passar por `comanda.desconto` (2026-10-27).
- Alerta de aniversariantes mostra os próximos 7 dias, com hoje em destaque (2026-11-02).
- Pasta do projeto mantém o nome com acento ("App de estética").
- Pagamento adiantado vira saldo da cliente (crédito livre, usado na comanda como forma de pagamento "Saldo da cliente", expiração opcional na empresa e em cada lançamento). Conta no faturamento no mês do pagamento; o uso é abatido na data do uso (2026-12-11).
- Comanda fechada pode ser reaberta e editada com a permissão `comanda.editar_fechada`: trocar o dia leva agenda, comanda e comissão pendente para a nova data; mudança de valor fica no mês atual como ajuste (receita e comissão da profissional, positivo ou negativo) e o mês original não muda; antes de salvar a tela mostra o resumo, e cada alteração fica no histórico da comanda (2026-12-17).
- Semana do web é um kanban: um dia por coluna e uma faixa por profissional. Quem ver é escolhido numa lista suspensa com checkboxes (não botões soltos), que vale no Dia, na Semana e no Mês. Bloqueio: quem aprova edita qualquer um; a profissional edita só o próprio pedido pendente, que continua pendente; atendimento no horário só gera aviso (2026-12-22).
- Estoque: toda saída manual tem motivo escolhido numa lista (atendimento, limpeza, teste, uso pessoal, brinde, venceu, quebrou, sumiu, devolução, outro). Venda não é saída manual: leva para Vendas, para entrar no faturamento. "Comprei" grava entrada, custo médio e despesa de uma vez. Falta fazer: "Contei" (contagem) e material usado na comanda (2026-12-26).
- Tudo que for visual é feito e conferido no tema claro e no escuro (2026-12-26).
- Menu do web: tela atual em cor cheia com o menu aberto e só o ícone aceso com ele recolhido. O nome do estúdio nunca é cortado (quebra em linhas), o botão de recolher fica no topo, e a barra de cima vai de ponta a ponta, com o perfil na borda direita (2026-12-26).
- Comissões (gestão): entra nos 3 números e na lista fechada; tocar na profissional mostra bruto, comissão e serviços feitos (cada serviço conta, inclusive o extra da comanda); as comissões uma a uma ficam em "Ver histórico" (2026-12-26).
- Trava de acesso: sem login, vínculo ativo ou permissão, nada abre nem grava (web, app e banco). Últimos 5 logins ficam na Equipe: a dona sempre vê; a gestora só com a permissão extra "Ver últimos acessos", desligada por padrão (2026-12-26).
- Modo escuro do web segue o protótipo aprovado (tons de ameixa), e o PIX usa o símbolo oficial, nunca o raio. O redesenho das telas entra em etapas, cada uma com o aval do dono (2026-12-27).
- Ícone do produto no PDV: escolhido por produto (desenho e cor), no web e no app; sem escolha, sai do nome (2026-12-26).
- Observações de atendimento: uma por cliente e procedimento, com campos montados por categoria ou serviço; aparecem ao agendar e no aviso antes do horário. Anotar exige `clientes.editar`; montar os campos, `servicos.gerenciar`; antecedência e observação no aviso, só a dona (2026-12-27).
- Meta do estúdio por mês: cada mês pode ter a própria; sem ela vale a meta geral (2026-12-30).
- "Esqueci a senha" confere se o e-mail tem conta e só então envia o link (2026-12-30).
- Ícones seguem um padrão só: lucide, traço 2; marca que o lucide não tem (PIX, WhatsApp) é desenhada em linha na mesma grade, nunca preenchida nem de outra coleção (2026-12-30).
- No Início do celular, a próxima cliente é um card (2026-12-30).
- No Novo agendamento, Serviço vem antes de Pacote (2026-12-30).
- Categorias de serviço são da empresa, todas com editar e excluir, sem cadeado: as que vinham prontas viraram sugestões (na criação do estúdio, em Serviços e no cadastro do serviço). Categoria com serviços não pode ser excluída, e a tela diz quantos são (2026-12-30).
- Assistente (IA): só modelos gratuitos, com reserva e streaming. A IA só entende a pergunta; o app calcula e nunca envia números do estúdio. Sem limite de perguntas por estúdio, mesmo com a cota grátis dividida entre todos (2026-12-30).
- Assistente: a resposta traz só o que foi pedido. Detalhes e comparação com o período anterior ficam em botões, e a comparação só vem aberta quando a pergunta pede (2026-12-30).
- São três Assistentes, com regras próprias em `shared/assistente/acesso.ts`, mais fechadas que as das telas. Profissional: só os próprios números, as clientes que atendeu e ajuda. Gestora: agenda, atendimentos, faltas, clientes e os próprios valores; faturamento da equipe só com a permissão extra (120), desligada por padrão. Lucro, despesas, taxas, margem, simulação e comissão das outras são só da dona (2026-12-30).

---

## Problemas conhecidos (registrados, não corrigidos)

> Anotados ao fim de cada entrega. Alguns podem ter sido resolvidos depois: confira no código antes de agir.

### 2026-10-08 — Paridade Comanda A (fechamento correto)
- Comanda órfã se falhar antes de gravar qualquer atendimento (até existir RPC transacional).
- Abrir comanda fechada pega a 1ª `comanda_id` da cliente (Comanda B).
- Quantidade de serviço extra travada na edição; troco gravado em `pagamentos.valor` (decisão da spec).
- Trava da comanda só com extras é em memória (some ao recarregar; "sem cliente" trava todas as avulsas até recarregar); o web não reabre comanda só com extras.
- Testes de paridade por varredura de código.

### 2026-10-08/09 — Paridade Comanda B (recursos no app + comissão e receita do serviço extra)
- Em mês com fechamento importado, a linha/card "Serviços extras" mostra o valor ao vivo enquanto o bruto mostra o importado (igual a vendas/taxas).
- Profissional com permissão de Financeiro/Relatórios vê só os extras das próprias comandas (RLS), sem aviso.
- Item adicionado ao editar uma comanda fechada em outro mês: comissão por `created_at`, receita por `fechada_at`.
- Desconto da comanda não é rateado entre atendimento e extra (igual ao atendimento hoje).
- Equipe: consulta de agendamentos sem paginação/erro conferido no app; faturado conta sessões de pacote (pré-existente).
- Voltar/trocar de dia durante o salvamento não é bloqueado; `totalDia` não soma comandas só com extras; erros da carga do dia sobrescrevem um ao outro; edição não atômica (até a RPC).
- Testes de paridade por varredura de código.

### 2026-10-09/13 — Cartões configuráveis (maquininhas, bandeiras, taxas por parcela) + Comanda C (vendas no app)
- Taxa de 0% configurada é gravada como null (reabre como "não cadastrada"; números certos).
- Id da venda no app usa `Math.random` (sem `expo-crypto` no projeto); colisão vira erro de chave e é conferida.
- Produção parece não ter a 046 aplicada (vendas com policy ampla "membro gerencia"); as policies novas só somam.
- Exceção copiada da padrão não acompanha mudanças posteriores da padrão; seletor de maquininha oculto com 1 ativa e pagamento reaberto em inativa.
- App Vendas: tela fica montada (estoque/dia antigos ao voltar), "Sem permissão" pisca ao abrir, clientes sem paginação; FKs entre empresas nas tabelas de cartão não amarradas.

### 2026-10-13 — Vendas avulsas tudo ou nada (087) + ajustes da tela do app
- Sem chave de idempotência: queda de rede depois do commit mostra "Sem resposta do servidor… confira no Histórico" (não libera duplicar às cegas, mas não detecta sozinho).
- A trava só protege venda avulsa contra venda avulsa; comanda vendendo o mesmo produto ao mesmo tempo ainda pode deixar o saldo negativo (comanda não bloqueia sem estoque, decisão de 29/09).
- Função não confere se cliente/maquininha são da mesma empresa; taxa e líquido vêm da tela (igual ao fluxo anterior). Erro de permissão de desconto sai com a mensagem genérica.
- App: spinner do histórico pisca a cada foco; `carregar` sem contador de requisição.

### 2026-10-13/14 — Paridade Estoque (088, unidades configuráveis)
- A trava protege venda avulsa e movimentação manual entre si; a baixa da comanda continua sem trava (decisão de 29/09).
- "0.xxx" em campos de dinheiro (`parseValorBR`) e vírgula na mensagem da 087.
- Testes das telas por varredura de texto.

### 2026-10-14/15 — Comanda da profissional ("sem permissão") + Paridade Equipe + revisão das 27 permissões (089)
- baixa de estoque da comanda só com extras recusada para a profissional sem estoque/vendas (F3, precisa de função na 090); quem fechou a comanda mantém acesso após perder a chave (F10); POST vincula conta existente sem aceite (pré-existente); PWA com JS antigo recebe 400 no PATCH sem `empresaId` até recarregar; troca de login sem aviso ao e-mail antigo.

### 2026-10-15/16 — Pendências registradas (090–093)
- web sem seletor de empresa ativa (aceitar convite tendo outra empresa mostra aviso, não troca); "Reativar" da Equipe reativa sem novo aceite; 087 (v1) sem conferência de empresa; badge com erro mostra 0 no app e mantém o número no web; histórico da equipe pagina por offset; `pacote_uso` UPDATE e `pagamentos` com `comanda_id`+`venda_id` juntos sem conferência completa; detecção de texto próprio em `mensagemErroBanco` é heurística.

### 2026-10-19/21 — Paridade Agenda (094)
- tirar `comanda_id` pela API contorna a trava (nenhuma tela faz); "Fat. hoje" da profissional sem desconto rateado; pacote com validade hoje some ao agendar; avaliação não editável no web; seletor de dia do web no calendário local; atendimento longo só na 1ª hora da grade do app; cancelado não aparece nas agendas (reabrir raro); contagem do mês do app não invalidada pelo detalhe/comanda.

### 2026-10-22/23 — Paridade Clientes (095)
- total gasto sem taxas (decisão do dono, se quiser); Retornos aceita data futura; Exportar com erro de carga gera arquivo vazio; mensagens de erro de carga diferentes; `novo-agendamento` do app carrega a base inteira e falha sem aviso; agenda web lista clientes sem paginação; perfis com acesso restrito calculam segmentos só com o que a RLS mostra; empresa ativa no web.

### 2026-10-23/27 — Paridade Serviços e Pacotes (096)
- valor de qualquer item da comanda editável sem `comanda.desconto` — **decisão do dono em 2026-10-27: manter assim**; excluir 1 unidade de "Cobrar agora" com várias deixa os pagamentos (devolução manual); relatório de Pacotes conta pacotes antigos vendidos pelo catálogo sem venda (só histórico); validade em UTC no trigger 036/037; pacote misto exibido como ilimitado; produtos de insumos sem paginação; telas novo/editar do app sem guarda de `servicos.gerenciar`; gestora sem `pacotes.vender` não vê "Excluir".

### 2026-10-28 a 11-02 — Paridade Configurações, Notificações e Papéis (097)
- contraste do `primary`/`green` no escuro (precisa separar tokens — decisão de design); telas secundárias do app sem modo escuro (Financeiro, Relatórios, Equipe, Estoque, Vendas, Serviços, Pacotes, formulários e modais); sessão expirada no app continua recebendo push até alguém entrar; convite troca a empresa ao carregar; erro de leitura dos vínculos leva a `/login`; gestora sem `agenda.ver_equipe` recebe a contagem da empresa no resumo; token compartilhado por 2 usuários recebe só o 1º resumo; recibos assíncronos da Expo não são lidos. Há duas migrations com o número 096 (pacotes e despesas puladas, ambas aplicadas).

### 2026-11-03/04 — Pendências de dinheiro e falhas silenciosas (100)
- pacote vinculado vencido/esgotado (fora da lista de ativos) continua zerando o atendimento sem selo nem "Desvincular"; erro persistente na carga dos pacotes deixa a comanda vinculada sem saída além de "Tentar de novo"; A9 (1 centavo) não reproduzido; validade das listas de pacote ainda por "hoje" (o banco usa o dia do atendimento); ordem de travas invertida entre as duas exclusões de pacote (deadlock raro); app aberto >30 dias sem remontar não renova o aparelho; 3 commits com rodapé Sonnet.

### 2026-11-04 — Residuais de agenda e pacotes (sem migration)
- carga extra de pacotes ao trocar o dia na Comanda (estado final correto); listas do dia buscam só por `data_hora_inicio`, então atendimento que cruza a meia-noite não aparece no dia seguinte (a função já trata o caso).

### 2026-11-10/20 — Permissões, travas no banco (101) e ajustes
- Histórico da Equipe: com mais eventos novos do que cabem numa página entre duas cargas, "Carregar mais" pode voltar vazio (o cursor de verdade precisaria mudar a RPC).
- Editar a padrão e deixar, na mesma edição, uma exceção igual à padrão antiga faz essa exceção acompanhar a nova.

### 2026-11-20 — Push de bloqueio, recibos da Expo (102) e ajustes de gráficos
- Recibo `DeviceNotRegistered` apaga pelo token: se outra conta registrar o mesmo token antes da leitura, esse aparelho também sai (o app se registra de novo ao abrir).

### 2026-11-21 — Modo escuro em todo o app (C1)
- No tema claro, texto verde e âmbar sobre o fundo bege ficam em 4,48:1 e 4,46:1 (cores de sempre, logo abaixo de 4,5).
- Cabeçalhos roxos com texto branco, degradês de avatar, botão verde do WhatsApp e fundo escurecido dos modais ficam iguais nos dois temas.

### 2026-11-21 — Residuais finais (103, 104)
- na Timeline do web, um atendimento da véspera e outro do dia logo depois da meia-noite se sobrepõem na mesma coluna.

### 2026-11-21 — Verificação visual do web/PWA (primeira)
- Aviso de desenvolvimento "script tag inside React component" vindo do script de privacidade do `AppLayout`. É benigno: o script roda na primeira carga.
- Rótulos dos cartões pequenos do Dashboard aparecem cortados no celular ("AGENDA HO…").
- O app nativo continua sem verificação visual.

### 2026-11-21 — Ajustes pedidos pelo dono depois da verificação visual
- o Dashboard web refaz a cada troca de mês as consultas que não dependem do mês (agenda de hoje, estoque, alertas); o selo de exceções do app não tem tooltip.

### 2026-11-27 — Últimas pendências: aviso de troca de login (B12) e pacote na edição de comanda fechada (C8, 105)
- na edição, a lista de pacotes também oferece os "a cobrar" (o banco recusa com mensagem clara); depois de vincular, o pagamento antigo fica maior que o total e a devolução é manual (a tela mostra o troco).

### 2026-12-11 — Saldo da cliente (107, 108)
- Leitura de `saldo_movimentos` é por empresa: profissional vê o saldo de todas as clientes.
- Validade soma dias em UTC (pago_em + dias), não fim do dia em Brasília.
- Crédito pago no cartão grava sem taxa de cartão (sem escolha de maquininha/parcelas no lançamento).
- Venda avulsa não aceita saldo; o histórico da ficha não lista os créditos (eles ficam no extrato do cartão "Saldo").
- Pagamento com saldo adicionado ao editar uma comanda antiga usa a validade da data da comanda.
- Excluir cliente com saldo falha pela FK de `saldo_movimentos`.
- Reabrir comanda paga com saldo de crédito que venceu depois e salvar dá "Saldo da cliente insuficiente" (o banco só reconsome créditos válidos na data do pagamento original; crédito vencido depois dela não conta).
- Adicionar saldo não tem chave de idempotência: queda de rede depois de gravar e novo toque duplicam o crédito (corrigir por "Devolver ou corrigir").
- As migrations 107 e 108 precisam ser aplicadas no banco antes de usar as telas.

### 2026-12-16 — Repasse da taxa, troco como saldo e tipos de item do saldo (109, sobre a PR do saldo)
- A 109 precisa ser aplicada depois da 108; sem ela as telas escondem as opções novas (e não as gravam).
- Troco guardado conta como crédito no faturamento na data de `fechada_at` (dinheiro recebido a mais), e o uso é abatido quando acontece.
- O limite do saldo por tipo de item na tela arredonda para baixo; o banco rateia o desconto por item e pode aceitar 1 centavo a mais.
- O acréscimo do repasse não aparece no detalhamento por forma de pagamento do Financeiro (fica só em `pagamentos.acrescimo_taxa` e no líquido).
- Sem verificação visual das telas novas (web e app); testes de tela por varredura de código e PGlite para o banco.

### 2026-12-17 — Reabrir comanda com ajustes no mês atual (110)
- A 110 precisa ser aplicada depois da 109. Sem ela a edição salva como antes (v2), sem resumo nem histórico, e a troca de dia é recusada com aviso.
- A comissão original continua acertada pelos gatilhos 075/085 (mesmo paga); o par de ajuste devolve o mês dela. Na lista de comissões do mês original aparecem a linha original (valor novo) e a de ajuste.
- Pagamento novo ou alterado na edição continua com `created_at = fechada_at` (como na v2).
- Rankings (serviços, profissionais, clientes) não somam os ajustes; entram no faturamento, Financeiro, Relatórios e Equipe.
- Comissão já paga não muda de data na troca de dia. Produto, pacote e quantidade continuam travados na edição.
- No web, comanda só com extras continua sem abrir (e sem reabrir).
- Sem verificação visual das telas novas (web e app). Testes do banco em PGlite; telas por varredura de código.
- Testes do web que já falhavam antes: api-equipe (3), pacotes-valor-permissao, permissoes-matriz. O `tsc` do app acusa erro já existente em `hooks/useAgenda.ts`.

### 2026-12-22 — Editar bloqueio, Semana em faixas e escolha de profissionais (111)
- A 111 está aplicada em produção (informado pelo dono em 2026-12-26). Em banco sem ela, a gestão já edita; a profissional recebe o aviso de que não foi possível salvar.
- Editar um pedido pendente não gera novo aviso para a gestão (a notificação antiga mantém a data original).
- A escolha dos checkboxes não é gravada: ao reabrir vale "Minha agenda abre em".
- O app não tem a Semana em faixas nem a escolha de profissionais, só a edição de bloqueio, e ela não teve verificação visual.
- No app, se a conferência de atendimentos no horário falhar, o bloqueio é salvo sem aviso.
- Atendimento que cruza a meia-noite aparece na Semana só no dia em que começa.
- O web foi verificado no navegador com dados fictícios (dona e profissional; Dia, Semana, Mês e celular).

### 2026-12-26 — Estoque: Hoje, Comprei, motivos de saída e Dinheiro (112)
- A 112 foi aplicada em produção em 2026-12-26 (informado pelo dono). Em banco sem ela, "Comprei" vira a entrada simples, e a saída grava só o texto do motivo.
- Compra errada não tem "desfazer": registrar a saída, excluir a despesa no Financeiro e conferir o custo do produto.
- Custo unitário tem 2 casas: produto controlado em ml ou g com custo de centavos perde precisão.
- Movimento anterior à 112 usa o custo atual do produto na aba Dinheiro; saída antiga de texto livre aparece em "Sem motivo escolhido".
- "Compras pagas" e "Falta pagar" somam toda a categoria "Produtos / Insumos" do Financeiro, inclusive o que foi lançado à mão.
- "Ganho com revenda" não desconta taxa de cartão nem comissão.
- Insumos do serviço (`servico_produtos`) não são baixados ao concluir o atendimento; editar o saldo no cadastro não gera movimentação (os dois já eram assim).
- Web conferido no navegador com dados fictícios (computador, celular e tema escuro). O app não teve verificação visual, só tipos e testes.

### 2026-12-26 — Menu lateral recolhível (web)
- A escolha fica no navegador, não na conta: em outro computador o menu começa aberto.
- Em telas baixas o menu recolhido rola sem barra visível; o fim esmaecido é a única indicação de que há mais itens.

### 2026-12-26 — Comissões por profissional e marcação do menu
- "Serviços feitos" conta linhas de comissão: extra com quantidade maior que 1 conta como um serviço.
- Ajuste de comanda reaberta muda o bruto e a comissão do mês atual, mas não conta como serviço.
- No app, sair do histórico volta para o topo da lista (a profissional continua aberta).
- Web conferido no navegador com dados fictícios (claro, escuro, computador e celular). O app não teve verificação visual, só tipos e testes.

### 2026-12-26 — Trava de acesso e últimos acessos (113)
- A 113 está aplicada em produção (informado pelo dono em 2026-12-26). Em banco sem ela, a trava das telas funciona, mas o cartão de acessos não aparece, a permissão nova não salva e as correções do banco não valem.
- O histórico conta logins (entrar na conta); reabrir o app já logada não conta. Começa vazio e guarda 90 dias por pessoa.
- Quem trabalha em duas empresas aparece nos últimos acessos das duas: o login é da conta, não da empresa.
- Tela já aberta percebe a mudança em até 1 minuto; nesse intervalo o banco já recusa gravações.
- O que estava digitado e não salvo se perde quando a trava fecha a tela.
- Adicionar saldo à cliente (108) e editar `pacote_clientes` (F7) continuam liberados a qualquer pessoa ativa da equipe: não há permissão para isso no catálogo.
- Web conferido no navegador com dados fictícios (claro, escuro, computador e celular). O app não teve verificação visual, só tipos e testes.

### 2026-12-26 — Ícones do PDV por produto (114)
- A 114 precisa ser aplicada depois da 113. Sem ela tudo segue no automático, e salvar com um ícone escolhido mostra aviso.
- O ícone aparece em Vendas e no cadastro do produto. Produto criado pelo "Comprei" nasce no automático; a escolha é feita ao editar.
- Na Comanda os produtos continuam numa lista só de nomes.
- Web conferido no navegador com dados fictícios (claro, escuro, computador e celular). O app não teve verificação visual, só tipos.

### 2026-12-27 — Modo escuro e símbolo do PIX no web (etapa 1 do protótipo)
- O app do celular continua com as cores antigas no escuro e com o ícone de PIX errado no Financeiro (etapa 6).
- Item inativo ou já lido fica esmaecido de propósito, abaixo de 4,5:1 nos dois temas.
- Conferido no navegador com dados fictícios (claro, escuro, computador, tablet e celular), sem aparelho de verdade nem Safari.

### 2026-12-27 — Início, Agenda e Comanda no web (etapa 2 do protótipo)
- Sem migration. O app do celular não mudou: ele ainda compara a receita com o mês anterior inteiro (etapa 6).
- Comanda sem horário com produto, fechada por profissional sem permissão de estoque ou vendas: o banco recusa a baixa (F3, já existia).
- Trocar de dia com uma comanda aberta descarta o que não foi salvo (já era assim); pelo teclado, a troca fica desligada enquanto ela está aberta.
- Ficaram fora do protótipo, de propósito: a frase de comissão e o avanço da meta na tela de comanda fechada.
- `html` e `body` usam `overflow-x: clip`: com `hidden`, nenhum `position: sticky` funcionava. Não voltar para `hidden`.
- Conferido no navegador com dados fictícios (teclado, toque, claro, escuro, computador, tablet, celular, dona, gestão e profissional), sem banco real, aparelho de verdade nem Safari.

### 2026-12-27 — Clientes, Vendas e Estoque no web (etapa 3 do protótipo)
- Sem migration. O app do celular não mudou (etapa 6).
- Ritmo de retorno usa a média entre as visitas concluídas; média fora de 7 a 119 dias não gera previsão, e serviço extra ou venda avulsa não contam como visita.
- Aviso de telefone repetido no cadastro da cliente é só aviso, e compara apenas com as clientes que a pessoa pode ver.
- Na ficha em edição, Esc não descarta o que foi digitado: use "Cancelar".
- "Comprei a lista toda" traz os produtos sem quantidade: a sugestão de compra aparece só na lista de Hoje.
- Em Vendas, F leva ao botão "Finalizar venda"; quem registra é o Enter, como na Comanda.
- Conferido no navegador com dados fictícios (teclado, toque, claro, escuro, computador, tablet, celular, dona, gestão e profissional), sem banco real, aparelho de verdade nem Safari.

### 2026-12-27 — Financeiro, Comissões e Relatórios no web (etapa 4 do protótipo)
- Sem migration. No app do celular só mudou o ponto decimal das porcentagens ("33,3%"); o resto fica para a etapa 6.
- Em Relatórios, "Mês anterior" e "Próximo mês" viraram as setas do Mês, que vão quantos meses para trás for preciso e só um para a frente.
- Insumos consumidos: a ordem e as barras são por custo (gramas não se comparam com unidades).
- "Quando o estúdio enche" conta todo atendimento marcado, menos cancelado e falta; o que cruza a meia-noite fica no dia em que começou.
- "Horas por dia trabalhado" soma a duração marcada dos concluídos, não o tempo real; dois atendimentos ao mesmo tempo somam os dois.
- "Produtos vendidos" junta venda avulsa e da comanda e usa o preço da venda; "Parado em estoque" e a margem usam o custo de hoje.
- "Situação da carteira" é sempre a de hoje, não a do período, e a mesma cliente pode estar em mais de um grupo.
- `FinanceMonthCalendar` não é mais usado pelo Financeiro do web (ficou com o teste dele).
- Conferido no navegador com dados fictícios (teclado, toque, claro, escuro, computador, tablet, celular, dona, gestão e profissional), sem banco real, aparelho de verdade nem Safari.

### 2026-12-27 — Serviços, Equipe, Configurações, Notificações e entrada no web (etapa 5 do protótipo)
- Sem migration. O app do celular não mudou (etapa 6).
- Do protótipo ficaram de fora, por falta de suporte no sistema: "Reenviar convite", "Enviar link de senha" pela Equipe, "Serviços que faz" e o código de 6 dígitos para a senha (o app usa link por e-mail).
- Em Configurações, a barra "Salvar" vale para os dados do estúdio e o perfil; Cartões, Permissões, Observações no aviso e Aparência gravam no próprio lugar. Alteração por salvar continua ao trocar de assunto, menos a das Permissões, que pede confirmação.
- O texto antigo dizia que a taxa de cancelamento era cobrada sozinha; o sistema pergunta antes, e a tela agora diz isso.
- Criar o estúdio virou dois passos (nome; telefone e endereço); nada é gravado antes do último.
- Os serviços que passam na capa da entrada são enfeite fixo, não dados do estúdio.
- A tela de entrar continua sem link para "Criar conta": o cadastro é por convite (já era assim).
- `tests/e2e/smoke.spec.ts` foi ajustado ao novo título, mas não foi rodado.
- Conferido no navegador com dados fictícios (teclado, toque, movimento reduzido, contraste, claro, escuro, computador, tablet, celular, dona, gestão e profissional), sem banco real, e-mail de verdade, aparelho de verdade nem Safari.

### 2026-12-28 — App do celular (etapa 6 do protótipo)
- Sem migration e sem biblioteca nova. As fontes Fraunces e Plus Jakarta Sans saíram do `package.json`; a Schibsted Grotesk vem de `mobile/assets/fonts`.
- Na barra de baixo da gestão, a Comanda entrou no lugar do Financeiro, que agora fica em Mais.
- No Início, o mês é comparado com o mesmo trecho do mês anterior (igual ao web), não mais com o mês inteiro.
- O detalhe do atendimento da profissional mostrava o valor cheio do serviço como comissão; agora mostra a comissão dela.
- CNPJ: o app só confere os números quando ele foi alterado; o web confere sempre.
- Semana em faixas, arrastar para mudar de horário e escolha de profissionais por checkbox continuam só no web.
- O app roda no Hermes: `findLast`, `toSorted`, `structuredClone` e `\p{…}` podem faltar lá, e o teste `app-motor-hermes` recusa esses usos em `mobile/` e `shared/`.
- Conferido numa prévia no navegador com dados fictícios (claro, escuro, gestão e profissional) e com o pacote Android e iOS montado pelo Metro/Hermes sem erro. Falta conferir em aparelho de verdade (teclado, voltar do Android, leitor de tela, câmera e galeria) e com o banco real.

### 2026-12-27 — Observações de atendimento (115)
- A 115 precisa ser aplicada depois da 114. Em banco sem ela, as telas escondem as observações, a nota do horário segue como antes e o aviso sai 30 min antes, sem observação.
- O texto da observação aparece na tela bloqueada do celular; a dona pode desligar em Configurações → Notificações.
- As fotos de uma cliente excluída continuam no Storage.
- No app, a foto vem só da galeria e vai comprimida, sem reduzir as dimensões. O texto da permissão de fotos mudou no `app.json` e só vale num build novo.
- `mobile/app.json` aponta para `./assets/icon.png`, `splash.png`, `adaptive-icon.png` e `favicon.png`, que não estão no repositório (já era assim).
- Web conferido no navegador com dados fictícios (claro, escuro, computador, tablet e celular). O app foi conferido numa prévia no navegador, nos dois temas, não em aparelho; o envio do aviso foi coberto por testes, sem push de verdade.

### 2026-12-30 — Ajustes do PWA, metas por mês (116) e e-mail conferido (117)
- A 116 e a 117 precisam ser aplicadas. Sem a 116, a tela mostra só a meta geral; sem a 117, o link é enviado como antes, com a mensagem antiga.
- Conferir o e-mail revela a quem perguntar se ele tem conta. A 117 limita a 10 consultas por 15 minutos em cada endereço de internet; várias pessoas na mesma rede dividem esse limite.
- As metas por mês são do estúdio; a meta pessoal da profissional continua uma só.
- Na Agenda do celular (até 1023 px) quem rola é a página, e a tela abre no alto do dia; "Agora" leva ao horário. No computador a grade continua com rolagem própria.
- Em tela de toque a data aparece como dd/mm/aaaa; no computador segue o campo do navegador. O campo de horário não mudou.
- Web conferido no navegador com dados fictícios (claro, escuro, celular e computador), sem iPhone de verdade nem banco real. O app não teve verificação visual, só tipos e testes.

### 2026-12-30 — Categorias editáveis (118), topo do PWA, atalhos e avisos
- A 118 precisa ser aplicada depois da 117. Sem ela, dá para criar, editar e excluir as categorias da empresa, mas as antigas em uso aparecem sem os botões até a migration convertê-las.
- Topo do PWA no iPhone: mesmo com status bar `default`, faixa opaca e o app reinstalado, o iPhone do dono (390x844, 2026-12-30) abre a página por baixo do relógio com safe area 0, e o iOS desenha uma névoa clara até uns 80px. Nada na página a desliga. `TOPO_NOFLASH_SCRIPT` (`web/lib/aparelho.ts`) reconhece esse modo e reserva a altura do relógio do modelo mais 30px, então a faixa roxa fica mais alta e a névoa continua atrás do relógio. Janela ou aviso que abre no alto precisa descontar `var(--bm-topo-seguro)`. Se a Apple corrigir a safe area, a reserva sai sozinha.
- Linha do dia no Início: horários perto um do outro descem de linha quando o nome não cabe ao lado (`pistas.ts`, largura estimada por letra), então dias cheios ficam mais altos.
- "Outros" virou "Sem categoria" em todas as telas, inclusive para os serviços antigos marcados como "outros".
- Se as categorias falharem na criação do estúdio, ele abre sem elas e sem aviso; as sugestões continuam em Serviços.
- Além do resumo do dia e do aviso antes do atendimento, o push também sai para bloqueio de agenda (pedido, aprovado, recusado) e troca de login.
- O resumo das 07:00 da profissional mostra a comissão do dia, que nesse horário costuma ser R$ 0,00.
- Lembretes (branch `fix/lembretes-pwa`, trazida para cá): a 115 dela ficou de fora, porque `trg_agendamento_novo_aviso` já refaz o aviso ao remarcar. O aviso vale até a hora do início; quem marca com menos de 5 minutos pode não receber, porque o cron roda a cada 5. Só o web push repete a tentativa em falha passageira; o app nativo, não.
- Web conferido no navegador com dados fictícios (claro, escuro, computador e celular). O app não teve verificação visual, só tipos e testes.

### 2026-12-30 — Assistente: perguntas e relatórios (119)
- A 119 precisa ser aplicada depois da 118. Sem ela, só a dona vê o Assistente. Sem a chave da Cloudflare, o campo fica desligado e as perguntas prontas funcionam.
- A cota grátis é uma só para todos os estúdios e volta às 21h.
- A conversa some ao recarregar. Relatórios salvos ficam para a próxima etapa.
- "Quem posso chamar de volta" mostra a data da última visita, sem o serviço.
- `shared/assistente/conferir.ts` compara o pedido da IA com a pergunta, a equipe e os serviços antes de calcular: o que foi citado e ficou de fora volta ao pedido ou vira pergunta. Apelido que não parece com o nome vira pergunta; palavra fora da lista `COMUNS` depois de "da", "com" etc. também, e por isso pode perguntar à toa.
- Primeira medição com a IA real (2026-12-30, 200 perguntas): 192 certas pela conta do teste. As correções feitas depois ainda não foram medidas; a meta é zero resposta errada sem aviso e 95% de acerto em duas medições seguidas. Cerca de 300 perguntas por dia cabem na cota grátis.
- Menu lateral (anterior ao Assistente): página aberta estreita e depois alargada fica sem o destaque da tela atual até trocar de tela (a medida em `Sidebar.tsx` só roda na troca de rota).
- `lerSemIA` (`conferir.ts`) lê a pergunta clara sem gastar a cota; palavra desconhecida ou ambígua vai para a IA. A avaliação com a IA real envia só as que o app não lê.
- A 120 precisa ser aplicada depois da 119. Sem ela, os três Assistentes funcionam, mas a permissão "Ver o faturamento da equipe no Assistente" não salva. As regras valem só no Assistente: gestora com "Ver Financeiro" continua vendo lucro e despesas na tela Financeiro.
- O app nativo não tem o Assistente.
- Defeito antigo do menu lateral: se a janela começa estreita e depois é alargada, o item da tela atual fica invisível até trocar de tela.
