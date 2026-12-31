# App de Estética — Documentação do Projeto

### Interface integrada da Bellamore • 26/12/2026

A versão do produto está em [web](web/), incluindo o PWA, e [mobile](mobile/), com Expo. A interface mantém a navegação por setores e o roxo da marca. Usa a sessão, a empresa ativa e as permissões do Supabase. Os retratos vêm do cadastro quando disponíveis. Nos demais casos aparecem as iniciais.

- **Busca geral** — abra a lupa ou use **Ctrl+K** ou **⌘K** na web. Pesquise uma tela, serviço ou cliente pelo nome, telefone ou e-mail. Use as setas e Enter para abrir e Esc para fechar. A consulta é feita ao digitar e o catálogo é descartado ao fechar. A área profissional do Expo oferece apenas os destinos do próprio perfil.
- **Início e Agenda** — consulte a evolução por dia no gráfico, filtre a fila e abra o próximo horário. Os detalhes dão acesso à ficha e à comanda conforme o perfil. A ação **Agendar** abre o formulário e **Agora** leva à hora atual na grade.
- **Comanda e Vendas** — ao concluir, o recibo permanece disponível no celular. O avanço para a próxima cliente em cinco segundos só ocorre se a pessoa ativar essa opção. O carrinho é atualizado imediatamente, inclusive com movimento reduzido.
- **Privacidade e movimento** — o olho controla os valores sensíveis. No web, eles ficam ocultos até que a preferência seja lida. A interface respeita a redução de movimento do sistema nas novas interações.

Para executar, configure as variáveis públicas do Supabase no ambiente local. No web, use `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` e execute `npm run dev` em `web/`. No Expo, use as variáveis de [mobile/.env.example](mobile/.env.example) e execute `npm start` em `mobile/`. Essa integração de interface não exige uma nova migração.

As capturas do [painel](prototipo/previas/app-painel.png), da [agenda](prototipo/previas/app-agenda.png), do [atendimento](prototipo/previas/app-atendimento.png), do [recibo](prototipo/previas/app-recibo.png) e das vendas [no celular](prototipo/previas/app-vendas.png) e [no computador](prototipo/previas/app-carrinho.png) mostram o build web com dados fictícios de teste. A galeria abaixo registra a proposta anterior. O seletor de perfis simulados e a comparação visual são exclusivos da demonstração.

### Lembretes de atendimento

O servidor confere os lembretes a cada 5 minutos pelo job `lembretes-atendimento` (migration 071), que precisa estar ativo e apontar para a URL publicada. O aviso sai com a antecedência escolhida pela empresa (30 minutos por padrão); se uma execução atrasar, a próxima recupera os pendentes que ainda não começaram. Ao mudar o início, a migration 115 libera um aviso novo. O envio web tenta mais uma vez em falhas passageiras, e a identificação por atendimento evita aviso dobrado. A entrega no aparelho depende da permissão de notificações.

### Atendimento por teclado no web e no PWA

Pressione **?** fora de um campo de edição ou abra o ícone de teclado na barra do computador para consultar o [guia de atalhos](prototipo/previas/app-atalhos.png). O primeiro **Tab** oferece **Pular para o conteúdo**. Use **Enter** para pular o menu, **Tab** para avançar e **Shift+Tab** para voltar. Nas abas, use **←** e **→**. Em seletores, digite parte do nome e escolha com **↑**, **↓** e **Enter**. **Esc** fecha primeiro a lista e depois a janela.

| Ação | Teclas |
|---|---|
| Buscar uma tela, serviço ou cliente | **Ctrl+K** ou **⌘K**, digite e pressione **Enter** |
| Criar um agendamento | **Alt+Shift+A** ou **Ctrl+K** seguido de **Enter** com a busca vazia |
| Abrir a Comanda | **Alt+Shift+C** |
| Abrir ou fechar o Assistente | **Ctrl+I** ou **⌘I** |
| Dia, Semana ou Mês, na Agenda e na Comanda | **D**, **S** ou **M** |
| Período anterior, próximo ou hoje, na Agenda e na Comanda | **[**, **]** ou **H** |
| Buscar na Agenda ou na Comanda | **/** (na Comanda, também **Alt+Shift+B**) |
| Mudar o atendimento de horário ou de profissional | **Shift** e as setas, com o atendimento em foco |
| Escolher a forma de pagamento | **1** a **5**, ou **Alt+Shift+P** e as setas |
| Ir para o botão de fechar a comanda | **F** ou **Alt+Shift+R** |
| Buscar em Clientes, Vendas ou Estoque | **/**, e **↓** para entrar na lista |
| Nova cliente, venda ou produto | **N** (na ficha da cliente, novo horário) |
| Editar o cadastro, na ficha da cliente | **E** (**Esc** volta para a lista) |
| Escolher a forma de pagamento e ir para **Finalizar venda** | **1** a **5** e **F** |
| Comprei, Usei, Perdi ou venceu, no Estoque | **C**, **U** ou **P** |
| Lançar despesa (ou retirada, na aba dela) e buscar, no Financeiro | **D** e **/** |
| Período anterior ou próximo no Financeiro, em Comissões e em Relatórios | **[** e **]** |
| Pagar uma profissional, com o botão em foco | segure **Enter** (um toque só abre a confirmação) |
| Trocar de aba em Relatórios | **←** e **→** (no gráfico, elas leem as barras) |
| Novo serviço, ou pacote nas abas dele, e convidar na Equipe | **N** |
| Buscar em Serviços e pacotes, na Equipe e nas Permissões | **/**, e **↓** para entrar na lista |
| Passar pelos assuntos de Configurações e pelos avisos | **↑** e **↓** |

Na **Agenda**, as setas do calendário mudam o dia ou a semana. Na [grade diária](prototipo/previas/app-grade-teclado.png), **↑** e **↓** percorrem intervalos de 15 minutos e **←** e **→** mudam a profissional. **Page Up** e **Page Down** movem o horário em uma hora. Pressione **Enter** para abrir o horário. Confira os dados e ative **Agendar**. Um horário passado exige uma segunda confirmação.

Na **Comanda**, confira a cliente e o valor antes de fechar. O atalho de revisão leva ao [resumo do pagamento](prototipo/previas/app-revisar-comanda.png). Quando o fechamento está liberado, pressione **Enter** no botão **Fechar comanda** para confirmar. **Esc** sai do recibo. Os atalhos respeitam as permissões da sessão.

### Protótipo interativo da Bellamore • 21/12/2026

**[Explorar as 23 telas](prototipo/Galeria.html)** · [Abrir o app offline](prototipo/Bellamore.html) · [Ver o atendimento e a venda em vídeo](prototipo/previas/Interacoes.mp4) · [Guia de avaliação e referências](prototipo/DESIGN.md)

Abra a galeria no navegador e alterne entre **Janela** e **Celular**. Em **Início**, clique em **Próximo horário** para acompanhar o atendimento da Marina até o fechamento da comanda. Use **Ctrl+K** para buscar uma cliente, serviço ou tela. Pela foto do perfil, alterne entre proprietária, gestor e profissional ou escolha **Comparar com o original**.

Os dados são fictícios e voltam ao estado inicial ao recarregar. A simulação usa os componentes do app web e funciona sem servidor. Para levar a galeria a outro computador, mantenha os dois arquivos HTML na mesma pasta. O arquivo `Bellamore.html` também funciona sozinho.

> Sistema de gestão para salões e estúdios de estética.  
> Stack: **Next.js 14 (App Router)** + **Supabase** + **Tailwind CSS**

---

## Índice

1. [Visão Geral](#visão-geral)
2. [Estrutura do Repositório](#estrutura-do-repositório)
3. [Stack Tecnológica](#stack-tecnológica)
4. [Banco de Dados](#banco-de-dados)
5. [Arquitetura da Web App](#arquitetura-da-web-app)
6. [Componentes Reutilizáveis](#componentes-reutilizáveis)
7. [Utilitários](#utilitários)
8. [Padrões de Código](#padrões-de-código)
9. [Configuração do Ambiente](#configuração-do-ambiente)
10. [Migrations](#migrations)
11. [Funcionalidades Implementadas](#funcionalidades-implementadas)
12. [Pendências e Roadmap](#pendências-e-roadmap)

---

## Visão Geral

O sistema é uma plataforma multi-tenant para gestão de estúdios de estética. Cada empresa
(salão/estúdio) tem seus próprios dados isolados por RLS (Row-Level Security) no Supabase.

### Módulos principais
| Módulo       | Status     | Descrição                                         |
|--------------|------------|---------------------------------------------------|
| Dashboard    | ✅ Pronto  | KPIs financeiros + agenda do dia + alertas        |
| Agenda       | ✅ Pronto  | Calendário semanal/mensal + criação de agendamentos |
| Clientes     | ✅ Pronto  | Cadastro + perfil + histórico + anamnese          |
| Financeiro   | ✅ Pronto  | Faturamento, comissões, despesas, evolução        |
| Serviços     | ✅ Pronto  | Catálogo com categorias + receita de insumos      |
| Equipe       | ✅ Pronto  | Profissionais + comissão + ativar/desativar       |
| Estoque      | ✅ Pronto  | Hoje, produtos, dinheiro e movimentações          |
| Pacotes      | ✅ Pronto  | Catálogo, venda, sessões e relatório              |
| Relatórios   | ✅ Completo | KPIs, rankings, gráfico por dia, 7 abas          |
| Vendas       | ✅ Pronto  | Venda avulsa de produtos, com histórico           |
| Configurações| ✅ Pronto  | Estúdio, cobrança, permissões e preferências     |

---

## Estrutura do Repositório

```
app-estetica/
├── web/                        # Aplicação Next.js (principal)
│   ├── app/                    # App Router (pages + layouts)
│   │   ├── (app)/layout.tsx    # Layout base com autenticação
│   │   ├── dashboard/          # Página do dashboard (Server Component)
│   │   ├── agenda/             # Agenda interativa
│   │   ├── clientes/           # Lista + perfil de clientes
│   │   │   └── [id]/           # Perfil individual do cliente
│   │   ├── financeiro/         # Módulo financeiro
│   │   ├── servicos/           # Catálogo de serviços
│   │   ├── equipe/             # Gestão de profissionais
│   │   ├── estoque/            # Gestão de estoque
│   │   ├── criar-empresa/      # Onboarding (cadastro da empresa)
│   │   ├── login/              # Autenticação
│   │   └── cadastro/           # Cadastro de conta
│   ├── components/             # Componentes reutilizáveis
│   │   ├── Sidebar.tsx         # Navegação lateral
│   │   ├── Skeleton.tsx        # Loading states (shimmer)
│   │   ├── SearchSelect.tsx    # Dropdown com busca
│   │   └── AppLayout.tsx       # Layout wrapper com auth check
│   ├── lib/
│   │   ├── supabase/
│   │   │   ├── client.ts       # Cliente Supabase (browser)
│   │   │   └── server.ts       # Cliente Supabase (server/RSC)
│   │   └── masks.ts            # Máscaras de input (phone, CNPJ, CPF, CEP)
│   └── api/
│       └── profissionais/      # API Route para update de usuários (admin SDK)
│
├── mobile/                     # App do celular (Expo / React Native)
│   ├── app/
│   │   ├── (auth)/             # Entrar, criar conta, senha
│   │   ├── (empresa)/          # Telas para gestores/owners
│   │   └── (profissional)/     # Telas para profissionais
│   ├── assets/                 # Fonte do app (Schibsted Grotesk) e a marca
│   ├── components/             # Peças comuns e uma pasta por assunto
│   ├── hooks/                  # Hooks de dados (useAgenda, useClientes, etc.)
│   └── lib/                    # Supabase client, tema, fonte, movimento
│
├── shared/                     # Regras usadas pelo web e pelo app
│
└── supabase/
    └── migrations/             # SQL de criação e evolução do schema
```

---

## Stack Tecnológica

### Web (`/web`)
| Tecnologia        | Versão  | Uso                                      |
|-------------------|---------|------------------------------------------|
| Next.js           | 14      | Framework React com App Router           |
| TypeScript        | 5.x     | Tipagem estática em todo o código        |
| Tailwind CSS      | 3.x     | Estilização utilitária                   |
| Supabase JS       | 2.x     | Client para autenticação e banco         |
| date-fns          | 2.x     | Manipulação de datas                     |
| lucide-react      | latest  | Ícones SVG                               |

### Banco de Dados
| Tecnologia      | Uso                                               |
|-----------------|---------------------------------------------------|
| Supabase        | PostgreSQL gerenciado + Auth + Storage + RLS      |
| PostgreSQL       | Triggers, funções, enums, constraints             |

---

## Banco de Dados

### Diagrama de Tabelas

```
empresas
  └── empresa_membros (profissionais/gestores vinculados)
  └── clientes (base de clientes da empresa)
  └── servicos
        └── servico_produtos (receita de insumos por serviço)
  └── pacotes
        └── pacote_servicos
  └── agendamentos
        ├── → clientes
        ├── → servicos
        ├── → users (profissional)
        └── → comandas
  └── comissoes (geradas via trigger ao concluir agendamento)
  └── despesas
  └── produtos
        └── estoque_movimentos (entradas/saídas; trigger atualiza estoque_atual)
  └── notificacoes
  └── anamnese_fichas

users (espelho de auth.users)
```

### Principais Tabelas

#### `empresas`
Representa cada salão/estúdio cadastrado. Ponto de partida do multi-tenant.
| Coluna      | Tipo    | Descrição                          |
|-------------|---------|-------------------------------------|
| id          | uuid    | PK                                  |
| owner_id    | uuid    | FK → users (dono da empresa)        |
| nome        | text    | Nome do estúdio                     |
| cnpj        | text    | CNPJ (opcional)                     |
| telefone    | text    | Telefone de contato                 |
| endereco    | text    | Endereço                            |
| ativo       | boolean | Soft delete                         |

#### `agendamentos`
Central do sistema. Conecta cliente + profissional + serviço + horário.
| Coluna            | Tipo              | Descrição                          |
|-------------------|-------------------|------------------------------------|
| status            | agendamento_status| agendado/confirmado/concluido/cancelado/faltou |
| valor             | numeric           | Valor cobrado (pode diferir do preço do serviço) |
| data_hora_inicio  | timestamptz       | Início do atendimento              |
| data_hora_fim     | timestamptz       | Fim calculado pela duração         |

**Trigger:** `trg_check_conflito_horario` — impede dois agendamentos no mesmo horário para o mesmo profissional.  
**Trigger:** `trg_gerar_comissao` — ao marcar `concluido`, gera registro em `comissoes` automaticamente.

#### `produtos` + `estoque_movimentos`
Controle de estoque com movimentações rastreadas.
- Campo `qtd_por_unidade`: usado quando `unidade = 'pct'` ou `'cx'` para saber quantas unidades há dentro do pacote/caixa.
- **Trigger:** `trg_atualizar_estoque` — atualiza `estoque_atual` automaticamente ao inserir uma movimentação.
- **Trigger:** `trg_estoque_movimento_custo` — grava em `valor_custo` o custo de cada saída no preço da hora (112).
- `motivo_tipo`: motivo da saída manual, escolhido em lista (`shared/estoque-motivos.ts`).

#### `estoque_compras`
Uma linha por compra de estoque (112). Liga as entradas (`estoque_movimentos.compra_id`) às despesas (`despesas.compra_estoque_id`).

#### `servico_produtos`
Receita de insumos de cada serviço. Usada para pré-preencher o consumo ao concluir um agendamento.
| Coluna     | Tipo    | Descrição                             |
|------------|---------|---------------------------------------|
| servico_id | uuid    | FK → servicos                         |
| produto_id | uuid    | FK → produtos                         |
| quantidade | numeric | Quantidade padrão consumida           |

### RLS (Row-Level Security)

Toda tabela tem RLS habilitado. As funções auxiliares principais são:

```sql
-- Retorna os empresa_ids acessíveis pelo usuário logado
minha_empresas() → setof uuid

-- Verifica se o usuário é gestor ou owner de uma empresa
is_gestor_ou_owner(p_empresa_id uuid) → boolean
```

**Regra geral:**
- `SELECT`: qualquer membro da empresa vê os dados
- `INSERT/UPDATE`: apenas owners e gestores
- `DELETE`: apenas owner

---

## Arquitetura da Web App

### Autenticação e Multi-tenant

O fluxo de autenticação segue este caminho:
```
Usuário acessa qualquer rota protegida
  → (app)/layout.tsx verifica sessão via Supabase server client
  → Se não autenticado: redirect('/login')
  → Se autenticado mas sem empresa: redirect('/criar-empresa')
  → Caso contrário: renderiza a página com Sidebar
```

### Server vs Client Components

| Tipo             | Onde usar                                             |
|------------------|-------------------------------------------------------|
| Server Component | Dashboard (dados estáticos, SEO, loading.tsx)         |
| Client Component | Todas as outras páginas (estado, interatividade)      |

A página de Dashboard é um **Server Component** (`async`) pois não tem estado interativo — busca todos os dados no servidor e renderiza. O `loading.tsx` ao lado fornece o skeleton enquanto aguarda.

As demais páginas são `'use client'` e buscam dados no `useEffect` após a montagem.

### Comunicação com Supabase

**Client-side (pages):**
```typescript
import { createClient } from '@/lib/supabase/client';
const supabase = createClient(); // cria uma instância singleton
```

**Server-side (dashboard, layouts):**
```typescript
import { createClient } from '@/lib/supabase/server';
const supabase = await createClient(); // async, usa cookies do request
```

**Admin SDK (API Routes):**
```typescript
// Usado em /api/profissionais/route.ts para atualizar auth.users
// Requer SUPABASE_SERVICE_ROLE_KEY (nunca expor no client)
```

---

## Componentes Reutilizáveis

### `SearchSelect` (`components/SearchSelect.tsx`)
Dropdown com busca em tempo real. Substitui o `<select>` nativo em todos os formulários.

```tsx
<SearchSelect
  options={[{ value: 'id', label: 'Nome', sub: 'Subtítulo opcional' }]}
  value={selectedId}
  onChange={(id) => setSelectedId(id)}
  placeholder="Buscar..."
  required // injeta <input hidden> para validação de form
/>
```

**Comportamento:**
- Clique no campo → abre em modo busca (input ativo)
- Filtra por `label` e `sub` simultaneamente
- `onMouseDown + preventDefault` nas opções evita que o `onBlur` feche antes do clique registrar
- Suporte a teclado (fechar com Escape via blur)

### Peças das telas em lista (`app/pecas.css`)
`Gaveta` (painel lateral no computador, de baixo no celular), `MenuSuspenso` (menu preso ao botão), `Vazio` (lista vazia com ação) e `SeletorMes`. Teclas de uma letra da tela: `useAtalhos` (`lib/useAtalhos.ts`); setas em listas e grades: `percorrerItens` com `data-item` e `data-busca` (`lib/atalhosTeclado.ts`).

### Peças do app do celular (`mobile/components`)
- **`Pecas.tsx`**: `Painel`, `Linha`, `Botao`, `Atalho`, `Selo`, `Opcoes`, `Campo`, `Numeros`, `Vazio` e `Erro`. Uma tela nova se monta com elas, sem cor nem sombra própria.
- **`CabecalhoTela.tsx`** (a faixa roxa com título, ações e abas), **`Gaveta.tsx`** (painel que sobe de baixo), **`Toque.tsx`** (resposta ao toque) e **`Formulario.tsx`** (`TelaFormulario`, `Entrada`, `Interruptor`, `Alternar`, `BarraSalvar`).
- **Tema:** `useTema()` dá as cores do claro e do escuro (`shared/paleta-tema.ts`). **Fonte:** `lib/fontes.ts`, um arquivo por peso. **Movimento:** `lib/movimento.ts`, com os tempos de `shared/movimento.ts`.
- O app roda no Hermes, que não tem tudo o que o navegador tem: `tests/unit/app-motor-hermes.test.ts` recusa `findLast`, `toSorted`, `structuredClone` e `\p{…}` em `mobile/` e `shared/`.

### `Skeleton` (`components/Skeleton.tsx`)
Sistema de loading states com animação shimmer.

```tsx
// Bloco genérico
<Sk className="h-4 w-32" />

// Layouts prontos para páginas completas
<SkStatGrid cols={3} />
<SkTableRows count={5} />
<SkCardList count={3} />
<SkKPIs />
<SkChart />
<SkPerfil />
<SkTabs />
<SkProfCard />
```

O CSS do shimmer está em `globals.css`:
```css
@keyframes shimmer {
  0%   { background-position: -200% 0; }
  100% { background-position:  200% 0; }
}
.sk {
  background: linear-gradient(90deg, #EDE8E3 25%, #F5F2EF 50%, #EDE8E3 75%);
  background-size: 200% 100%;
  animation: shimmer 1.4s ease-in-out infinite;
  border-radius: 0.5rem;
}
```

### Cores nos dois temas (`globals.css` + `lib/cores.ts`)
As cores saem dos tokens `--color-*`: o `@theme` é o claro e o bloco `.dark` é o escuro (ameixa).

- **Texto ou ícone sobre cor cheia:** use `text-on-solid` (branco no claro, ameixa no escuro), nunca `text-white`: no escuro as cores cheias são claras.
- **Opção marcada dentro de um seletor:** `--color-raised`.
- **Cor cadastrada** (categoria, forma de pagamento, produto): `fundoNoTema(cor, fundoClaro)`, `tintaNoTema(cor)` para texto e ícone, `pontoNoTema(cor)` para pontos e amostras. No claro elas devolvem o valor exato do cadastro.
- **PIX:** `<IconePix />` (`components/IconePix.tsx`), o símbolo oficial.

`tests/unit/tema-escuro.test.ts` confere o contraste e essas regras.

### `Sidebar` (`components/Sidebar.tsx`)
Navegação lateral fixa. Define os links de navegação em um array `NAV` — para adicionar uma nova página, basta adicionar um item ao array.

**Tela atual:** cor cheia (`--color-rail-on`, definida nos dois temas) com o menu aberto; recolhido, a mesma peça vira um quadrado aceso atrás do ícone.

**Recolher:** no computador, o botão no topo do menu, ao lado do nome do estúdio, deixa só os ícones (64 px), com o nome ao passar o mouse. O estado fica em `<html data-menu="icones">` e no navegador (`lib/menu-lateral.ts`). Menu, topo e conteúdo leem a mesma largura, `--bm-rail`: tela nova que dependa do menu deve usar essa variável, nunca `15rem` fixo.

---

## Utilitários

### `lib/masks.ts`
Funções puras de máscara de input (sem biblioteca externa).

| Função       | Formato resultado           | Uso                          |
|--------------|-----------------------------|------------------------------|
| `maskPhone`  | `(11) 99999-9999`           | Fixo (10d) e celular (11d)   |
| `maskCNPJ`   | `00.000.000/0001-00`        | Configurações da empresa     |
| `maskCPF`    | `000.000.000-00`            | Futuro: cadastro de clientes |
| `maskCEP`    | `00000-000`                 | Futuro: endereço             |

**Padrão de uso em inputs:**
```tsx
<input
  value={telefone}
  onChange={e => setTelefone(maskPhone(e.target.value))}
  maxLength={15}
  type="tel"
/>
```

---

## Padrões de Código

### Cálculo de Comissões
Comissões **não** são calculadas a partir da tabela `comissoes` — são calculadas em tempo real multiplicando o valor do agendamento pelo percentual do profissional:

```typescript
// Monta mapa { user_id → percentual_comissao }
const comMap: Record<string, number> = {};
membros.forEach(m => { comMap[m.user_id] = m.percentual_comissao ?? 0; });

// Calcula comissão de cada agendamento
const comissoes = agendamentos.reduce(
  (soma, ag) => soma + ag.valor * (comMap[ag.profissional_id] ?? 0) / 100,
  0
);
```

### Otimistic UI (Agenda)
Mudanças de status são aplicadas localmente antes da confirmação do banco:
```typescript
// Aplica imediatamente
setAgs(prev => prev.map(a => a.id === id ? { ...a, status } : a));
// Reverte se falhou
if (error) setAgs(prev => prev.map(a => a.id === id ? { ...a, status: statusAntigo } : a));
```

### Lazy Loading (Histórico do Cliente)
O histórico de agendamentos do cliente só é carregado quando a aba "Histórico" é aberta pela primeira vez:
```typescript
const [histCarregado, setHistCarregado] = useState(false);

function abrirHistorico() {
  setAbaAtiva('historico');
  if (!histCarregado) { carregarHistorico(); setHistCarregado(true); }
}
```

### Fluxo de Saída de Estoque
- **Venda** (tela Vendas ou produto na comanda): baixa o estoque sozinha e entra no faturamento.
- **Uso, perda e outros** (Estoque → "Usei", "Perdi ou venceu" ou "Saída" na linha do produto): pede o motivo e grava pela função `registrar_saida_estoque`.

Os insumos da receita do serviço (`servico_produtos`) ainda não são baixados ao concluir o atendimento.

### Fluxo de Compra de Estoque
Estoque → "Comprei" chama `registrar_compra_estoque`, tudo ou nada: cadastra produto novo, dá entrada, recalcula o custo médio e lança a despesa em "Produtos / Insumos" (paga, a pagar ou uma por parcela). "Já lancei no Financeiro" não cria despesa. O id da compra nasce na tela: repetir o envio não duplica.

---

## Configuração do Ambiente

### Variáveis de Ambiente (`web/.env.local`)
```env
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGci...
SUPABASE_SERVICE_ROLE_KEY=eyJhbGci...   # Apenas server-side (API Routes)
CLOUDFLARE_ACCOUNT_ID=...                # Assistente; apenas server-side
CLOUDFLARE_AI_TOKEN=...                  # Assistente; apenas server-side, nunca NEXT_PUBLIC_
# Opcionais, "principal,reserva": ASSISTENTE_MODELO_SIMPLES, ASSISTENTE_MODELO_AVANCADO, ASSISTENTE_MODELO_IMAGEM
```

> ⚠️ **Nunca expor `SUPABASE_SERVICE_ROLE_KEY` no client.** Ele é usado apenas em `/api/profissionais/route.ts` para atualizar `auth.users`.

### Rodando localmente
```bash
cd web
npm install
npm run dev   # http://localhost:3000
```

### Verificação de tipos
```bash
cd web
npx tsc --noEmit   # deve retornar zero erros
```

---

## Migrations

As migrations ficam em `supabase/migrations/` e devem ser rodadas em ordem no **Supabase SQL Editor**.

| Arquivo                            | Descrição                                              |
|------------------------------------|--------------------------------------------------------|
| `001_initial_schema.sql`           | Schema completo: todas as tabelas, triggers, RLS base  |
| `002_users_perfil.sql`             | Campos extras em `public.users` (email, etc.)          |
| `003_despesas_policies.sql`        | Políticas de escrita para despesas + `is_gestor_ou_owner()` |
| `004_estoque_policies.sql`         | Políticas de escrita para produtos e estoque_movimentos |
| `005_pacote_servicos_rls.sql`      | RLS para pacotes                                       |
| `005_push_token.sql`               | Tabela de push tokens para notificações mobile         |
| `006_clientes.sql`                 | Tabela `clientes` (separada de `auth.users`)           |
| `007_produtos_qtd_por_unidade.sql` | Coluna `qtd_por_unidade` em produtos (para pct e cx)   |
| `008_servico_produtos.sql`         | Tabela de receita de insumos por serviço               |
| `109_saldo_troco_repasse_taxa.sql` | Repasse da taxa da maquininha, troco guardado como saldo e tipos de item que o saldo paga (aplicar depois da 108) |
| `112_estoque_compras_e_motivos.sql` | Compras de estoque com despesa e custo médio, motivo e custo de cada saída (aplicar depois da 111) |
| `113_trava_acesso_e_ultimos_logins.sql` | Registro de logins, permissão "Ver últimos acessos" e travas de vínculo e permissão no banco (aplicar depois da 112) |
| `114_icone_produto.sql` | Ícone e cor do produto no PDV: `produtos.icone` e `icone_cor` (aplicar depois da 113) |
| `115_observacoes_atendimento.sql` | Observações por cliente e serviço, campos por categoria ou serviço, fotos e antecedência do aviso (aplicar depois da 114) |
| `116_metas_por_mes.sql` | Meta de faturamento própria de cada mês; mês sem meta usa a geral |
| `117_email_cadastrado.sql` | "Esqueci minha senha" confere se o e-mail tem conta antes de enviar (com limite de consultas) |
| `118_categorias_editaveis.sql` | Categorias de serviço todas da empresa: converte as antigas fixas em uso e impede excluir a que tem serviços (aplicar depois da 117) |
| `119_assistente_permissao.sql` | Permissão "Usar o Assistente" (aplicar depois da 118) |
| `120_assistente_faturamento_equipe.sql` | Permissão "Ver o faturamento da equipe no Assistente", desligada por padrão (aplicar depois da 119) |

---

## Funcionalidades Implementadas

### UX Global
- ✅ Menu lateral recolhível para só os ícones, com animação (web, computador)
- ✅ Skeleton loading em todas as telas (shimmer animado)
- ✅ `SearchSelect` em todos os campos de seleção (busca em tempo real)
- ✅ Máscaras de input: telefone, CNPJ, CPF, CEP
- ✅ Feedbacks visuais (erros inline, estados de loading nos botões)

### Início (web)
- ✅ Próxima cliente, linha do dia com uma faixa por profissional (ou em lista) e "Para resolver": comanda esquecida, bloqueio a aprovar, conta a pagar e outros avisos, cada um com a ação ao lado
- ✅ Receita do mês comparada com o mesmo trecho do mês anterior e projeção do fechamento (`variacaoMesmoTrecho` e `projecaoDoMes`, em `shared/dashboard.ts`)

### Agenda
- ✅ Visão semanal e mensal
- ✅ Web: mudar o atendimento de horário ou de profissional arrastando ou com **Shift** e as setas, com "Desfazer". Horário ocupado ou bloqueado é recusado (`agenda/useMover.tsx` e `agenda/arrastar.ts`)
- ✅ Web: busca na agenda inteira e horários livres no formulário de agendamento
- ✅ Semana em colunas por dia, com uma faixa por profissional (no celular, um dia por vez)
- ✅ Lista com checkboxes para escolher quais profissionais ver no Dia, na Semana e no Mês (com `agenda.ver_equipe`)
- ✅ Edição de bloqueio no web e no app: quem aprova edita qualquer um; a profissional, só o próprio pedido pendente (migration 111)
- ✅ Criação de agendamentos com busca de cliente/serviço/profissional
- ✅ Mudança de status com dropdown clicável
- ✅ Validação de conflito de horário (trigger no banco)
- ✅ Ao concluir: modal de consumo de insumos com ajuste de quantidades

### Clientes
- ✅ Lista com busca por nome/telefone/email
- ✅ Perfil completo com abas: Info | Histórico | Anamnese
- ✅ Histórico de agendamentos com lazy loading
- ✅ Novo agendamento diretamente do perfil do cliente
- ✅ Web: ordem por última visita ou nome, último serviço na lista e aviso de telefone repetido no cadastro
- ✅ Web: na ficha, ritmo de retorno (visitas numa linha do tempo e quando ela costuma voltar) e próximo horário (`shared/clientes-ficha.ts`)

### Vendas (web)
- ✅ Vitrine com carrinho fixo ao lado (no celular, numa gaveta), pagamento com um toque e recibo com envio por WhatsApp
- ✅ Histórico por dia, com a venda aberta ao lado e reenvio do recibo

### Financeiro
- ✅ KPIs: Faturamento Bruto, Comissões, Faturamento Líquido, Gastos, Lucro Real
- ✅ Comparativo mês anterior com delta %
- ✅ Gráfico de evolução de 6 meses (Bruto / Comissões / Gastos)
- ✅ Gestão de despesas com suporte a recorrentes
- ✅ Despesas recorrentes permitem ajustar o valor apenas no mês vigente ao confirmar pagamento
- ✅ Marcar despesa como paga com data e forma de pagamento
- ✅ Web: "De onde veio e para onde foi" em cascata, do que entrou até o lucro (`components/financeiro/demonstrativo.ts`), calendário do mês e lançamentos numa gaveta ao lado

### Relatórios (web)
- ✅ Sete abas, cada uma num arquivo de `app/(app)/relatorios/`; a página só carrega, calcula com as funções de `shared/`, paga e exporta
- ✅ Faturamento por dia ou por semana, com a média; no gráfico por dia, a barra abre a Agenda naquele dia (`serieFaturamentoPorDia`)
- ✅ "Quando o estúdio enche": atendimentos por hora e dia da semana (`mapaDeHorarios`)
- ✅ Equipe com horas por dia trabalhado, nota das clientes, faltas e cancelamentos; Clientes com a situação da carteira, que abre a lista já filtrada (`/clientes?filtro=<grupo>`); Estoque com produtos mais vendidos e margem
- ✅ O que é de uma aba só é buscado quando ela abre, uma vez por período (`useSobDemanda`)

### Serviços e pacotes, Equipe, Configurações e Notificações (web)
- ✅ Serviços: lista por categoria com margem e chave de ativo; criar e editar numa gaveta. Pacotes em cartões, e cada pacote vendido abre a própria gaveta com as sessões
- ✅ Equipe: uma linha por pessoa com o dia e o mês; tocar abre a gaveta com comissão, permissões, promover e desativar (as duas últimas pedem confirmação)
- ✅ Configurações: um arquivo por assunto em `app/(app)/configuracoes/`, índice ao lado, endereço por assunto (`?aba=`) e uma barra que diz o que falta salvar (`components/BarraSalvar.tsx`)
- ✅ Notificações: alertas do dia e avisos em dois painéis; urgente e não lido têm texto ou ponto, não só cor

### Entrada (web)
- ✅ Entrar, criar conta, criar estúdio (dois passos), convite, senha e verificar e-mail na mesma moldura (`components/entrada/Quadro.tsx`)
- ✅ Erros do login chegam em português (`shared/erros-entrada.ts`, também no app); e-mail sem confirmar oferece reenviar o link

### App do celular
- ✅ Mesmo desenho do web nos dois temas, para a gestão e para a profissional. Barra de baixo da gestão: Início, Agenda, Comanda, Clientes e Mais (o Financeiro fica em Mais)
- ✅ Agendar em quatro escolhas, com os horários livres do dia, quem está livre na hora escolhida e aviso de horário ocupado, bloqueado ou passado antes de salvar (`shared/agenda-horarios.ts`)
- ✅ Comanda com pagamento de um toque; ficha da cliente com próximo horário e ritmo de retorno
- ✅ Financeiro com a cascata do mês, calendário com os valores por dia e os últimos seis meses; Relatórios com horários de pico, formas de pagamento e situação da carteira
- ✅ Serviços com chave de ativo (e desfazer), margem e custo dos insumos; Pacotes comparados com o preço avulso; Equipe com o dia de cada pessoa e a gaveta dela
- ✅ Configurações por assunto, com busca nas permissões; entrada com "Esqueci minha senha" e erros em português
- ✅ Profissional: comissões com busca e filtro, e meta pessoal que ela muda ou tira

### Comissões (gestão, web e app)
- ✅ Entrada com os 3 números do período e a lista de profissionais, todas fechadas
- ✅ Tocar numa profissional abre bruto, comissão e serviços feitos (`comissoesPorProfissional`: `bruto` e `servicos`, com o extra da comanda e sem contar ajuste), com o pago e o que falta
- ✅ Web: segurar o botão paga; um toque só abre a confirmação de sempre (`components/SegurarBotao.tsx`). Pendentes de antes do período aparecem à parte
- ✅ "Ver histórico": comissões uma a uma, com filtro e busca (no web em `/comissoes?historico=<id>`; exportar leva só as dela)

### Comanda (web)
- ✅ Lista por Dia, Semana ou Mês, em "A fechar" e "Fechadas"; o recibo se monta ao lado enquanto os itens entram
- ✅ Um campo só para adicionar serviço, produto ou pacote, com os mais lançados à mão (`shared/comanda-sugestoes.ts`)
- ✅ Pagamento com um toque, divisão em duas formas e troco (`shared/comanda-pagamento.ts`). O valor posto pela tela acompanha o total; o digitado não muda
- ✅ "Sem horário": comanda de quem não tem atendimento marcado, cadastrada ou não
- ✅ Comanda fechada abre só para leitura; "Corrigir comanda" libera a edição para quem tem a permissão

### Comanda e saldo da cliente (109)
- ✅ Repasse opcional da taxa da maquininha por pagamento no cartão: a cliente paga o acréscimo, o salão recebe o valor cheio; o acréscimo (`pagamentos.acrescimo_taxa`) não entra no faturamento nem na comissão
- ✅ Troco da comanda pode virar saldo da cliente (crédito com `comanda_origem_id`, refeito ao editar a comanda, nunca abaixo do que já foi usado)
- ✅ Configurações → Saldo de cliente: tipos de item que o saldo paga (serviços, extras, produtos, pacotes), troco como saldo, repasse permitido e marcado por padrão
- ✅ Web e app com as mesmas regras (`shared/saldo-cliente.ts`); sem a 109 as telas escondem as opções e seguem a regra da 108

### Ícones do PDV (114)

- ✅ Estoque → produto "Para venda (PDV)": escolha de desenho e cor, no web e no app. "Automático" volta para o desenho pelo nome. Desenhos e cores ficam em `shared/icone-produto.ts`, e as telas usam `IconeProduto`.

### Observações de atendimento (115)
- ✅ Uma observação por cliente e procedimento: tintura e proporção, tempo de ação, modelo e mapping de cílios, foto e outros campos, mais o que está "Em andamento" (onde, lado, motivo, prazo)
- ✅ Serviços e pacotes → Observações: a equipe monta os campos por categoria ou por serviço, e um serviço pode usar a observação de outro
- ✅ Aparece ao agendar, no atendimento, na comanda, na ficha (com histórico) e no aviso antes do horário, no web e no app
- ✅ Configurações → Notificações: a dona escolhe a antecedência (15, 30, 60 ou 120 min) e se a observação vai no aviso
- Detalhes em [docs/observacoes-atendimento.md](docs/observacoes-atendimento.md)

### Metas por mês (116) e recuperação de senha (117)
- ✅ Configurações → Meta do mês: a meta geral e, abaixo, a de cada mês do ano; mês vazio usa a geral (`shared/metas-mensais.ts`)
- ✅ Início (web e app): a barra de progresso usa a meta do mês exibido
- ✅ "Esqueci minha senha": o link só sai quando o e-mail tem conta (`shared/recuperar-senha.ts`)

### Categorias de serviço (118)
- ✅ Cada empresa tem as próprias categorias, com editar e excluir; as sugestões (`SUGESTOES_CATEGORIA`, em `shared/categorias.ts`) aparecem na criação do estúdio, em Serviços → Categorias e no cadastro do serviço
- `categorias_servico.origem` guarda de qual sugestão a categoria veio, para os campos prontos das observações valerem mesmo com outro nome
- Gravações em `shared/categorias-consultas.ts`, iguais no web e no app. Serviço sem categoria aparece em "Sem categoria"

### Topo do PWA no iPhone
- `statusBarStyle: 'default'` e a faixa fixa `.bm-barra-status`. Se a página abrir por baixo do relógio com safe area 0, `TOPO_NOFLASH_SCRIPT` (`web/lib/aparelho.ts`) reserva a altura do relógio, pelo modelo do iPhone, mais 30px da névoa que o iOS desenha ali. Quem encosta no topo soma `var(--bm-topo-seguro)`, nunca `env(safe-area-inset-top)` direto

### Ícones e campo de data
- Ícones: lucide, traço 2. PIX e WhatsApp, que o lucide não tem, são desenhados em linha na mesma grade de 24 (`IconePix`, `IconeWhats`, no web e no app)
- Formas de pagamento do web: rótulo, ícone e cor ficam só em `web/lib/formas-pagamento.ts`
- Data no web: usar `EntradaData`, que mostra dd/mm/aaaa em tela de toque

### Acesso e segurança (113)
- ✅ Trava de sessão no web e no app (`shared/trava-sessao.ts`): confere login, vínculo e permissões ao abrir, ao voltar para a tela e a cada minuto. Sem login ou desativada, os dados saem da tela; sem internet, só avisa
- ✅ Equipe → Últimos acessos: os 5 logins mais recentes (`acessos_login`, gravada por trigger em `auth.users`, lida só por `listar_ultimos_acessos`). A dona sempre vê; a gestora, com a permissão extra `equipe.ver_acessos`
- ✅ Banco: logo só pela dona, venda só com permissão de vender, fechamentos mensais só com Financeiro, taxa de reserva só no próprio atendimento, e quem foi desativada não lê mais agenda nem comissões

### Estoque
- ✅ Catálogo de produtos com categorias e alertas de reposição
- ✅ Suporte a pct/cx com campo "unidades por pacote/caixa"
- ✅ Hoje: Comprei, Usei, Vendi, Perdi ou venceu, lista de compras e últimas movimentações
- ✅ Movimentações de entrada e saída, com motivo obrigatório na saída
- ✅ Dinheiro: parado em produtos, compras pagas, a pagar, ganho com revenda e gasto por motivo
- ✅ Receita de insumos por serviço (cadastro; a baixa automática ainda não existe)
- ✅ Alerta para produtos abaixo do mínimo, com a contagem na aba Hoje
- ✅ Web: barra de nível com o mínimo marcado (`nivelEstoque`), ficha do produto numa gaveta e Movimentações por dia, com filtro por vendas, uso e perdas (`movimentoNoFiltro`)

---

## Pendências e Roadmap

### Próximas telas
- [x] **Relatórios** — KPIs, gráfico, 7 abas (Visão geral, Serviços, Equipe, Clientes, Estoque, Comissões, Avaliações)
- [x] **Pacotes** — pacotes de serviços para venda
- [x] **Configurações** — dados da empresa (CNPJ, logo, horários)
- [x] **Notificações** — central de notificações

### Features planejadas
- [ ] **Módulo de Vendas** — venda de produtos/bebidas avulsos (fora de agendamentos). Registrado em 2026-06-04.
- [ ] **Controle de acesso por role** — owner vs profissional (views diferentes). Explicitamente adiado pelo usuário.
- [x] **Exportação PDF/XLSX** — disponível nas listagens, com o botão Exportar destacado e posicionado no canto superior direito em telas móveis.
- [x] **Cabeçalhos móveis** — ações preservam espaço para o título; Agenda exibe o nome completo do profissional no timeline e a Comanda mantém Semana/Mês alinhado à direita.

### Dívida técnica
- [ ] Adicionar `loading.tsx` nas páginas que ainda não têm (agenda, clientes, financeiro, etc.)
- [ ] Extrair tipos compartilhados para `types/index.ts`
- [ ] Testes automatizados (Playwright para E2E, Vitest para utils)
