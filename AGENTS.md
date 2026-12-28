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
- Histórico de auditorias salvo neste arquivo (seção abaixo)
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

## 📊 HISTÓRICO DE AUDITORIAS

### Sessão 2026-06-04 — Feature Pack #1
*Escopo auditado: Skeleton loading, SearchSelect, Estoque, Movimentações de Estoque,*
*Receita de insumos (servico_produtos), ConsumoModal na Agenda, Documentação geral.*

| Critério       | Nota | Observação                                                  |
|----------------|------|-------------------------------------------------------------|
| TypeScript     | 10.0 | `tsc --noEmit` zerado em todos os arquivos                  |
| UX / Padrões   | 8.5  | SearchSelect e Skeleton aplicados; faltam `loading.tsx` em agenda/clientes/financeiro |
| Segurança      | 9.0  | RLS documentado e migrations salvas; política de `servico_produtos` aplicada |
| Documentação   | 9.0  | README completo + JSDoc nos componentes principais          |
| Arquitetura    | 9.0  | Lazy loading, optimistic UI, trigger de estoque, receita de insumos |
| Performance    | 8.0  | Queries eficientes; algumas páginas sem memoização de supabase client |
| Visual (UI)    | —    | App não estava rodando localmente para screenshot           |
| **Nota Humana**| —    | *Aguardando avaliação do usuário*                           |

**Score final:** `8.5 / 10` → **A**
**Nota humana:** 7.0 · **Gap máquina vs humano:** 2.0 pts
**Feedback do usuário:** Escopo incompleto · Falta de proatividade

**Itens incompletos identificados:**
- `loading.tsx` ausente em 6 páginas (agenda, clientes, financeiro, servicos, equipe, estoque)
- ~~Tela de Relatórios não iniciada~~ — **resolvido em 2026-06-05**
- Sem feedback visual de sucesso após movimentação de estoque

---

### Sessão 2026-06-06 — QA Completo + Correção de Bugs

*Escopo auditado: Todas as 19 páginas, 3 componentes compartilhados, 14 migrations, lib/export.ts*

| Critério       | Nota | Observação                                                            |
|----------------|------|-----------------------------------------------------------------------|
| TypeScript     | 10.0 | `tsc --noEmit` zerado antes e após todas as correções                 |
| UX / Padrões   | 8.5  | Skeleton e SearchSelect consistentes; CNPJ/telefone sem máscara em configurações |
| Segurança      | 9.0  | RLS em todas as tabelas novas; correção de bypass via owner_id        |
| Documentação   | 9.0  | JSDoc mantido nos componentes novos (export, ExportButton, etc.)      |
| Arquitetura    | 8.5  | Singleton correto; triggers documentados; revert otimista corrigido   |
| Performance    | 8.0  | Queries eficientes; 13 queries paralelas no dashboard                 |
| Visual (UI)    | —    | Chrome sem extensão conectada durante auditoria                       |
| **Completude** | 8.0  | 13 bugs corrigidos; estoque duplo (material vs venda) identificado    |
| **Proatividade**| 9.0 | Flagrou owner_id em 9 arquivos, badge sidebar, revert otimista, email |
| **Nota Humana**| 7.8  | *"preciso ter estoque de vendas separado do estoque de materiais"*    |

**Score final (sem visual):** `8.6 / 10` → **A**
**Nota humana:** 7.8 · **Gap máquina vs humano:** 0.8 pts ✓ (melhor que sessão anterior)

**Bugs corrigidos nesta sessão:**
- `owner_id` em 9 arquivos (AppLayout, (app)/layout, agenda, clientes, clientes/[id], financeiro, equipe, estoque, servicos)
- Badge sidebar: precedência de operadores `(comissoes.count ?? 0 > 0)` → `((comissoes.count ?? 0) > 0)`
- Revert otimista na Agenda não capturava status original antes da mudança
- Campo e-mail em Configurações mostrava `••••••••` fixo
- Financeiro não incluía vendas avulsas no bruto (inconsistência com Dashboard/Relatórios)

---

---

### Sessão 2026-06-06 (continuação) — Feature Pack #2 + Finalização

*Escopo: Badge comissões sidebar, Despesas recorrentes auto-lançamento, Notificações filtro futuras,*
*Pacotes relatório de utilização, Exportação PDF/XLSX 9/9 páginas, createClient memoizado, tipos compartilhados,*
*UX despesas recorrentes (chave composta, meses pulados, clamp dia), Toast estoque.*

| Critério        | Nota | Observação |
|-----------------|------|------------|
| TypeScript      | 10.0 | `tsc --noEmit` zerado em todas as entregas |
| UX / Padrões    | 9.0  | Máscaras em configurações confirmadas; toast estoque adicionado; chave composta nas recorrentes |
| Segurança       | 9.0  | Sem novas tabelas; RLS mantido |
| Documentação    | 9.0  | JSDoc mantido; AGENTS.md atualizado |
| Arquitetura     | 9.5  | createClient módulo-level em 100% dos arquivos; tipos compartilhados; chave composta para recorrentes |
| Performance     | 9.0  | Query de recorrentes otimizada (periodicidade no SQL, não no cliente) |
| Visual (UI)     | —    | Chrome extension conectada mas auditoria visual ainda não executada nesta sessão |
| **Completude**  | 9.5  | Todos os módulos entregues; 3 bugs corrigidos (typo, periodicidade, sessões ativas) |
| **Proatividade**| 9.5  | Bugs detectados e corrigidos proativamente; UX de recorrentes reescrita sem solicitação |
| **Nota Humana** | —    | *Aguardando avaliação do usuário* |

**Score parcial (sem visual/humana):** `9.3 / 10` → **A+**

---

## ✅ ESCOPO COMPLETO — Todos os módulos entregues

| Módulo | Status |
|---|---|
| Dashboard | ✅ |
| Agenda | ✅ |
| Comanda (estoque + vendas integrados) | ✅ |
| Vendas avulsas | ✅ |
| Clientes + perfil + anamnese | ✅ |
| Financeiro + despesas recorrentes | ✅ |
| Serviços | ✅ |
| Pacotes + relatório de utilização | ✅ |
| Equipe + comissões + badge sidebar | ✅ |
| Estoque + movimentações + toast | ✅ |
| Relatórios | ✅ |
| Configurações (máscaras CNPJ/tel) | ✅ |
| Notificações (filtro futuras) | ✅ |
| Exportação PDF/XLSX (9/9 páginas) | ✅ |

## ⚠️ PENDÊNCIAS FUTURAS

### Dívida técnica — itens remanescentes
- [x] ~~Adicionar `loading.tsx` em todas as páginas~~ — resolvido em 2026-06-05
- [x] ~~Memoizar instância do `createClient()`~~ — resolvido em 2026-06-06 (continuação)
- [x] ~~Extrair tipos compartilhados para `web/types/index.ts`~~ — resolvido em 2026-06-06 (continuação)
- [x] ~~Módulo de Vendas~~ — resolvido em 2026-06-06
- [x] ~~Exportação de dados (9/9 páginas)~~ — resolvido em 2026-06-06 (continuação)
- [~] ~~Renomear pasta~~ — **decisão: manter nome com acento** para preservar histórico de sessões e memórias do Codex (4.5 MB de contexto). Codex in Chrome cobre a auditoria visual.
- [x] ~~Conectar extensão "Codex in Chrome"~~ — conectado pelo usuário em 2026-06-06

### Features planejadas — próximas sessões
- [ ] **Controle de acesso por role** — diferenciar UI/ações com base em `empresa_membros.role` (`owner`/`gestor`/`profissional`). Ex: profissionais só veem a própria agenda e comissões; apenas gestores/owners editam serviços, equipe e financeiro. Requer: ler `role` no contexto da sessão (já disponível em `empresa_membros`) e condicionar renderização/rotas.

---

### Sessão 2026-07-13 — Ajustes de cabeçalho mobile

*Escopo auditado: Exportar em Clientes, Financeiro, Serviços, Pacotes, Equipe, Comissões, Relatórios, Estoque e Agenda; controles da Comanda; timeline da Agenda.*

| Critério | Nota | Observação |
|---|---:|---|
| TypeScript | 10.0 | `npx.cmd tsc --noEmit` sem erros |
| UX / Padrões | 9.5 | Exportar consistente, destacado em rosa e sem competir com os títulos no celular |
| Segurança | 10.0 | Alteração apenas de apresentação, sem dados ou políticas novas |
| Documentação | 9.5 | README, plano e JSDoc das novas opções do componente atualizados |
| Arquitetura | 9.5 | Variante reutilizável em `ExportButton`, sem duplicar a lógica de exportação |
| Performance | 9.5 | Sem consultas nem processamento adicional |
| Visual (UI) | — | Revisão automática indisponível: conexão com o navegador falhou nesta máquina |
| **Completude** | 10.0 | 54 testes passaram; inclui o posicionamento e os ajustes solicitados |
| **Proatividade** | 9.0 | Ajuste de espaço dos títulos e reflow dos controles de Estoque incluídos |
| **Nota Humana** | — | *Aguardando avaliação do usuário* |

**Score parcial (sem visual/humana):** `9.7 / 10` → **A+**

---

### Sessao 2026-07-16 - Calendario mensal no Financeiro

*Escopo auditado: seletor recolhivel de mes no Financeiro, componente `FinanceMonthCalendar`, teste unitario e documentacao de design/plano.*

| Criterio | Nota | Observacao |
|---|---:|---|
| TypeScript | 10.0 | `npx.cmd tsc --noEmit` sem erros |
| UX / Padroes | 9.5 | Calendario segue a referencia da Agenda, com seletor compacto e alvos de toque de 44px |
| Seguranca | 10.0 | Alteracao apenas visual, sem schema, RLS ou queries novas |
| Documentacao | 9.5 | Spec, plano e JSDoc do componente adicionados |
| Arquitetura | 9.5 | Componente isolado e controlado por props, Financeiro preserva o estado mensal |
| Performance | 9.5 | Sem consultas extras; grade mensal gerada localmente |
| Visual (UI) | - | Validacao visual automatica nao executada nesta sessao |
| **Completude** | 10.0 | Teste focado e suite completa passaram; comportamento aprovado implementado |
| **Proatividade** | 9.0 | Mantido bloqueio de mes futuro e destaque do dia selecionado como na Agenda |
| **Nota Humana** | - | *Aguardando avaliacao do usuario* |

**Score parcial (sem visual/humana):** `9.6 / 10` -> **A+**

### Sessão 2026-12-17 — Protótipo navegável da Bellamore

Escopo de design em `prototipo/`. A galeria reúne 14 módulos, a ficha de cliente e 8 telas de acesso e conectividade. As versões de produção foram preservadas.

| Critério | Nota | Evidência |
|---|---:|---|
| TypeScript | 10 | Web e protótipo sem erros de tipos |
| UX / Padrões | 9 | Busca, filtros, máscaras, privacidade, feedback de validação e movimento reduzido |
| Segurança | 10 | Cenário fictício em memória, sem credenciais, banco ou envio de informações |
| Documentação | 9 | README, DESIGN.md, comentários de regras e roteiro de avaliação |
| Arquitetura | 9 | Componentes e cenário isolados do app, HTML portátil |
| Performance | 9 | Fonte e WebP incorporados, sem chamadas de dados |
| Visual | 9 | Capturas com Playwright no Chrome em 375 e 1440 px, inspeção de amostras e revisão do cabeçalho |
| Completude | 9 | 23 destinos em 5 larguras, fluxos principais simulados, limites descritos em DESIGN.md |
| Proatividade | 9 | Validação de conflitos, saldo, estoque e alternância de perfis |
| Nota humana | — | Aguardando avaliação |

**Score parcial sem nota humana** de 9,3/10 (A+) para o protótipo. A auditoria não avalia prontidão para produção.

### Sessão 2026-12-17 — Refinamento da interface original

O usuário apontou que a primeira proposta mudou demais a identidade, a estrutura e as ações usuais. Esta revisão compara a interface original com pequenos ajustes aplicados aos mesmos componentes na simulação em `prototipo/refino/`.

| Critério | Nota | Evidência |
|---|---:|---|
| TypeScript | 10 | Web e protótipo passaram no tsc. A camada JSX foi compilada e testada no Chrome |
| UX / Padrões | 9 | Controles e máscaras originais, navegação pelas abas com teclado e referência de hora fixa |
| Segurança | 9 | Dados fictícios em memória, sem conexão com serviços ou alteração de RLS |
| Documentação | 9 | README, DESIGN.md, roteiro de comparação e limites |
| Arquitetura | 9 | Mesmos componentes de produção com adaptadores locais para o protótipo |
| Performance | 8 | HTML portátil com todos os módulos incorporados para abrir offline |
| Visual | 9 | Capturas no Chrome, seletor revisado em movimento normal e reduzido |
| Completude | 9 | 23 destinos em 5 larguras, teste de comparação e dos dois perfis. Sem validação transacional |
| Proatividade | 9 | Comparação mantém a busca e permite avaliar o mesmo estado nas duas versões |
| Nota humana | — | Aguardando avaliação |

**Score parcial de 9,1/10 (A+)** para o estudo, sem nota humana. O detector apontou apenas a cor do título da primeira galeria, preservada por identidade de marca.

### Sessão 2026-12-17 — Equilíbrio e barra de busca global

Protótipo local em `prototipo/refino/`. A terceira opção mantém a estrutura original e incorpora a barra superior destacada pelo usuário. O aplicativo publicado permanece inalterado.

| Critério | Nota | Evidência |
|---|---:|---|
| TypeScript | 10 | Web e protótipo passaram no tsc. Camada JSX compilada com esbuild e exercitada no Chrome |
| UX / Padrões | 9 | Busca sem acentos, foco em diálogo, privacidade compartilhada e movimento reduzido |
| Segurança | 9 | Simulação em memória. A busca usa o menu do perfil. Nenhuma mudança de banco ou RLS |
| Documentação | 9 | README, DESIGN.md, prévias e instruções de comparação |
| Arquitetura | 9 | Variante isolada, componentes e regras de busca do app preservados |
| Performance | 8 | Retratos e imagens locais incorporados. O HTML contém todos os módulos |
| Visual | 9 | Prévia de celular, desktop e perfil profissional no Chrome. A borda dos eventos foi uniformizada em 1 px |
| Completude | 9 | 23 destinos em 5 larguras com comparação de controles. Testes de busca, notificações, agenda, perfis e privacidade |
| Proatividade | 9 | Ajuste de legibilidade da receita no celular e correção da duplicação da barra ao navegar pela busca |
| Nota humana | — | Aguardando avaliação |

**Score parcial de 9,1/10 (A+)** para a simulação local, sem nota humana. As verificações não cobrem transações reais.

### Sessão 2026-12-21 — Protótipo interativo da Bellamore

Estudo local em `prototipo/`, com galeria das telas web, comparação com o desenho original e demonstração em vídeo. A avaliação se limita ao protótipo.

| Critério | Nota | Evidência |
|---|---:|---|
| TypeScript | 10 | Verificação sem emissão no web e no protótipo. Integrações em memória compiladas com esbuild e exercitadas no Chrome |
| UX / Padrões | 9 | Controles, máscaras e seletores do app, busca por teclado, comparação com filtro preservado e movimento reduzido |
| Segurança | 9 | Cenário fictício na memória da aba e conexões bloqueadas no HTML. Sem banco, credenciais de produção ou alterações de RLS |
| Documentação | 9 | README, guia de avaliação, referências, origem dos retratos e roteiro de testes em DESIGN.md |
| Arquitetura | 9 | Reaproveita páginas e regras compartilhadas. A compilação confere os pontos de adaptação ao código web |
| Performance | 8 | HTML independente de 3,97 MiB com os módulos e recursos incorporados. Sem medição em dispositivo físico |
| Visual | 9 | Capturas no Chrome com Playwright, vídeo do atendimento e da venda, revisão de 36 quadros do diálogo de detalhes |
| Completude | 9 | 23 destinos em cinco larguras, três perfis, pagamento com saldo e PIX, recibo no celular e venda com atualização do carrinho |
| Proatividade | 9 | Correção do contraste da legenda no painel pessoal e do recibo oculto no celular. Avanço automático opcional |
| Nota humana | — | Aguardando avaliação |

**Score parcial de 9,1/10 (A+)** com os 80% de critérios técnicos. A nota humana tem peso de 20%. A verificação abrange a simulação web local. Os fluxos externos e o app nativo permanecem fora desta avaliação.

### Sessão 2026-12-26 — Interface integrada no web, PWA e Expo

Escopo de busca, painel por perfil, Agenda, Comanda, Vendas, acesso e controles compartilhados. A galeria de 21/12 continua disponível como referência visual.

| Critério | Nota | Evidência |
|---|---:|---|
| TypeScript | 10 | Verificação sem emissão em web e mobile. Build Next.js concluído e bundles do Metro para Android e iOS gerados |
| UX / Padrões | 9 | Busca por teclado e toque, foco em diálogos, máscaras e seletores existentes, privacidade e movimento reduzido |
| Segurança | 9 | Empresa e usuário da sessão, atalhos filtrados e validação na tela de destino. A integração visual não altera schema nem RLS. Sem teste em banco real |
| Documentação | 9 | README, prévias atuais, comentários de integração e orientação para reproduzir a galeria histórica |
| Arquitetura | 9 | Busca compartilhada entre plataformas, perfil em cache por renderização e navegação pelas rotas existentes |
| Performance | 8 | Busca paginada sob demanda, sem requisição por tecla. O volume do catálogo de produção não foi medido |
| Visual | 9 | Playwright com Chrome no build web local. 23 telas de 320 a 1440 px, três perfis, modo escuro e revisão do convite da Equipe em 320 px |
| Completude | 8 | 120 testes web focados e 5 nativos passaram. Testes de navegador com autenticação, PIX, recibo, avanço opcional e venda simulados. Sem aparelho físico ou validação transacional |
| Proatividade | 9 | Correções de contraste na troca de largura, nomes de serviços repetidos, captura inicial do formulário de empresa e resolução do Metro |
| Nota humana | — | Aguardando avaliação |

**Nota técnica parcial de 8,9/10 (A)**, normalizada pelos 80% técnicos. A nota humana tem peso de 20%.

A suíte web completa passou com 3.580 testes em 291 arquivos numa cópia isolada. Duas suítes leem documentos removidos na revisão `e62d3c7`. Apenas na cópia de teste foram usados os arquivos originais `2026-10-14-matriz-permissoes.md` e `2026-10-23-contrato-pacotes.md` de `docs/superpowers/notes/` na revisão anterior. A execução direta dessas duas suítes continua dependendo desses arquivos. As capturas e operações simuladas não verificam permissões no Supabase de produção, publicação nem instalação do app.

### Sessão 2026-12-27 — Atendimento por teclado no web e no PWA

O escopo cobre a navegação pelos 14 módulos, a criação de um agendamento e o fechamento da comanda até o recibo. O teste no Chrome usou a aplicação Next.js com dados fictícios e autenticação local simulada.

| Critério | Nota | Evidência |
|---|---:|---|
| TypeScript | 10 | Verificação com `npx.cmd tsc --noEmit` no web e build do Next.js |
| UX / Padrões | 9 | Atalhos consultáveis na barra, foco visível, seletores com busca, abas e menu de exportação por setas |
| Segurança | 9 | Atalhos respeitam as permissões da tela e o fechamento exige confirmação explícita. O recurso de teclado não altera schema ou RLS |
| Documentação | 9 | README, três capturas da aplicação e comentários sobre o foco e a confirmação |
| Arquitetura | 9 | Componentes compartilhados de teclado e atalhos locais na Agenda e na Comanda |
| Performance | 9 | A grade usa um único ponto de Tab para os horários. Os atalhos reutilizam as consultas das telas |
| Visual | 9 | Capturas no Chrome da ajuda, da grade com horário em foco e do botão de fechamento |
| Completude | 9 | Fluxo no Chrome apenas com teclado, da entrada ao recibo. Uma gravação de agendamento e um fechamento simulado, sem duplicação |
| Proatividade | 9 | Testes para o retorno de foco em janelas sobrepostas, remoção do controle ativo e nomes de telas com correspondência parcial |
| Nota humana | — | Aguardando avaliação |

**Nota técnica parcial de 9,2/10 (A+)**, normalizada pelos 80% técnicos. A validação não abrange cada ação secundária, transações reais, aparelhos físicos nem teclado externo no Expo.

**Revisão de lint de 27/12/2026.** Os 12 arquivos de tela avaliados passaram de 50 erros e 32 avisos para zero no ESLint, sem alterar a configuração. O TypeScript, o build do Next.js e os 3.650 testes da web passaram. A cobertura inclui a edição manual da taxa de reserva e do adiantamento. No Chrome com dados fictícios, foram verificados os 14 destinos, a criação de um horário e o fechamento por teclado até o recibo, além da troca rápida de mês no Financeiro, dos filtros de Notificações e do histórico de Vendas.

## Imported Claude Cowork project instructions
