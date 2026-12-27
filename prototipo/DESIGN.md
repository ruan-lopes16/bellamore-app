# Bellamore • Guia do protótipo

Este guia descreve a demonstração de 21/12/2026. A [implementação no produto](../README.md) usa a conta autenticada e os cadastros do estúdio. Os dois arquivos HTML preservam o estudo original e continuam independentes do servidor.

[Explorar as 23 telas](Galeria.html) · [Usar o app sem a galeria](Bellamore.html) · [Assistir à demonstração](previas/Interacoes.mp4)

O estudo preserva o roxo da Bellamore, o logotipo, a navegação por setores, as abas e as ações habituais das telas web. A principal mudança aproxima o próximo atendimento da recepção. No painel, uma pessoa consegue ver a próxima cliente, consultar a observação da visita e abrir a comanda certa sem procurar o cadastro novamente.

![Painel da proprietária](previas/painel.png)

## Como explorar

Abra `Galeria.html` no Chrome, com `Bellamore.html` na mesma pasta. Os dois funcionam offline. O seletor superior percorre as telas e aceita busca por nome ou setor. **Celular** limita a prévia a 390 px. **Janela** usa a largura disponível. **Nova aba** abre o destino atual em uma demonstração independente.

- Com foco na galeria, use **/** para buscar ou **←** e **→** para mudar de tela. Dentro da prévia, use **Alt + Shift + ←** ou **Alt + Shift + →**.
- No app, use **Ctrl + K** ou **⌘ + K** para buscar clientes, serviços ou telas. Use as setas, **Enter** e **Esc** para escolher ou sair.
- Pela foto no topo de uma tela interna, selecione **Comparar com o original**. Use **Ver proposta** para retornar. É uma comparação visual sobre os mesmos componentes e dados. O modo original mantém os adaptadores locais e alguns ajustes de texto e navegação.
- A data simulada é quinta-feira, 17 de dezembro de 2026, às 11h20 de Brasília. São 90 clientes de exemplo e 12 horários no dia. **Recarregar** reinicia os dados e o perfil. Use apenas informações fictícias.

## Roteiro de avaliação

| Tarefa | O que experimentar | Resultado esperado |
| --- | --- | --- |
| Atender Marina | Em **Início**, abra **Próximo horário · 11:30** e leia a observação. Selecione **Abrir comanda**. | A comanda exibe o lash lifting de R$ 145 e o crédito de R$ 50. |
| Receber e conferir | Selecione **PIX**, confira R$ 95, feche a comanda e volte ao início. | O recibo permanece visível. O resumo passa de três para quatro atendimentos concluídos e destaca o próximo horário. |
| Chamar a próxima cliente | No recibo, avance para Isabela ou ative **Avançar automaticamente em 5 s**. | O modo automático fica disponível quando há outra comanda pendente e vale apenas para a sessão da demonstração. |
| Vender dois produtos | Em **Vendas**, adicione Gel de limpeza e Balm labial. Selecione PIX e finalize. | O carrinho indica os dois itens e o total de R$ 91. A confirmação oferece uma nova venda. |
| Encontrar uma cliente | Use **Ctrl + K** e digite `julia costa`. Pressione **Enter**. | A ficha da Júlia Costa abre mesmo com a busca sem acentos. |
| Comparar o desenho | Em **Clientes**, filtre por Marina. Alterne a proposta pela foto do perfil e volte. | A pesquisa permanece no campo. Compare o espaço, a hierarquia e os retratos. |
| Voltar ao horário atual | Em **Agenda**, percorra os horários do dia e pressione **Agora · 11:20**. | A grade volta à linha de referência. Experimente Dia, Semana, Mês e o filtro de profissional. |
| Conferir valores | No painel, percorra a curva com o ponteiro, o toque ou as setas. Use o botão do olho. | A leitura por dia compara os meses. Ao ocultar valores, o gráfico deixa de revelar quantias. |
| Trocar de função | Na foto, escolha Beatriz Lima e depois Leonardo Reis. | Beatriz vê a agenda pessoal. Leonardo tem acesso aos controles gerenciais. Ana Luísa é a proprietária. |
| Reduzir o movimento | Ative a preferência de movimento reduzido do sistema e repita a abertura dos detalhes e a venda. | A ficha aparece por opacidade e o carrinho atualiza a quantidade sem deslocar a embalagem. |

## Cobertura

A galeria reúne 14 módulos, uma ficha individual e oito telas de acesso e conectividade. A raiz do projeto web é um redirecionamento para o início ou a entrada.

| Área | Telas | Pontos de atenção |
| --- | --- | --- |
| Visão geral | Início | Gráfico de receita, meta, próximo horário, fila, histórico e pendências. |
| Atendimento | Agenda, Comanda, Clientes, Ficha da cliente | Referência de hora, calendário, pagamento dividido, histórico, saldo e anamnese. |
| Caixa | Vendas, Financeiro, Comissões, Relatórios | Seis embalagens ilustradas, estoque, despesas, filtros de período e leitura de valores. |
| Gestão | Equipe, Serviços, Pacotes, Estoque | Retratos, catálogo, sessões, materiais de uso interno e produtos de venda. |
| Ajustes | Notificações, Configurações | Sinal de avisos, filtros, dados da empresa e permissões. |
| Acesso | Entrar, Criar conta, Verificar e-mail, Criar estúdio, Aceitar convite, Esqueci a senha, Redefinir senha, Sem conexão | Entradas graduais, recuperação e atalhos explícitos para simular etapas externas. |

### Prévias

| Experiência | Computador | Celular |
| --- | --- | --- |
| Início | [Original](previas/original.png) · [Proposta](previas/painel.png) · [Galeria](previas/galeria.png) | [Proposta](previas/celular.png) |
| Agenda | [Original](previas/agenda-original.png) · [Proposta](previas/agenda.png) | [Grade do dia](previas/agenda-celular.png) |
| Atendimento | [Detalhes](previas/detalhe.png) · [Comanda](previas/comanda.png) · [Recibo](previas/recibo.png) | [Detalhes](previas/detalhe-celular.png) · [Recibo](previas/recibo-celular.png) |
| Clientes | [Lista](previas/clientes.png) | [Lista](previas/clientes-celular.png) |
| Caixa | [Vendas](previas/vendas.png) · [Carrinho](previas/carrinho.png) · [Financeiro](previas/financeiro.png) | [Vendas](previas/pdv-celular.png) |
| Profissional | [Painel pessoal](previas/profissional.png) | [Painel pessoal](previas/profissional-celular.png) |
| Acesso e avisos | [Seletor de telas](Galeria.html) | [Entrar](previas/login-celular.png) · [Notificações](previas/notificacoes.png) |

## Decisões de interação

- **Prioridade e alcance.** A lei de Hick orientou a escolha de mostrar primeiro os atendimentos em aberto. O histórico completo fica a um toque. O horário seguinte ganha fundo lilás, aplicando o efeito von Restorff. A linha inteira da cliente e os alvos maiores no celular seguem a lei de Fitts.
- **Origem e antecipação.** A pressão começa no ponto tocado. O botão comprime levemente em 85 ms, a seta antecipa o destino e a ficha se aproxima do acionador. No teclado, a entrada parte do centro.
- **Tempo e frequência.** As linhas de detalhe entram com intervalo de 25 ms, limitado a 75 ms. O atalho de busca abre imediatamente. O limiar de Doherty orientou a resposta inicial abaixo de 400 ms como objetivo de desenho. A duração da animação não mede a latência de uma rede real.
- **Continuidade e interrupção.** A mesma foto identifica a pessoa na agenda, na busca e no caixa. Ao fechar o detalhe durante a entrada, a transição parte da posição atual. Um segundo toque no catálogo interrompe o arco anterior. O carrinho já recebe a quantidade antes dos 320 ms do percurso.
- **Volume, elasticidade e desfecho.** A confirmação comprime e estica o símbolo de sucesso por 480 ms. A transformação compensa os dois eixos para conservar o volume aparente. Duas pequenas pétalas seguem arcos como ação secundária. Esse exagero breve marca o fim da tarefa, conforme a regra do pico e do fim. O recibo já está disponível durante o efeito.
- **Acessibilidade.** Os diálogos de busca e detalhe usam foco nativo e Escape. O gráfico tem descrição por dia e navegação por teclado. Com movimento reduzido, os deslocamentos são removidos e a transição do detalhe fica em 80 ms na entrada e 60 ms na saída.

## Referências consultadas

O [Impeccable](https://github.com/pbakaus/impeccable), o [guia de animação de Emil Kowalski](https://github.com/emilkowalski/skills/tree/main/skills/animate) e o [Taste Skill para interfaces operacionais](https://github.com/leonxlnx/taste-skill/tree/main/skills/taste-skill/subskills/operations) orientaram a revisão de hierarquia, densidade e frequência das animações.

Para o calendário e a passagem entre visões, consultei [60fps](https://60fps.design/shots/filter/calendar) e [Mobbin](https://mobbin.com/explore/web/screens/calendar-dashboard). Para busca, ações, controles e estados, comparei [Preline](https://preline.co/), [Uiverse](https://uiverse.io/), [Kokonut UI](https://kokonutui.com/) e [21st](https://21st.dev/).

A exploração de ênfase, transições e respostas ao ponteiro passou por [MotionSites](https://motionsites.ai/), [React Bits](https://reactbits.dev/) e [Hover](https://www.hover.dev/). As decisões de ritmo e acessibilidade têm como referência [Motion sobre stagger](https://motion.dev/docs/stagger), [Motion sobre movimento reduzido](https://motion.dev/docs/react-accessibility) e [Laws of UX](https://lawsofux.com/). O código usa CSS e a Web Animations API.

[Craftwork](https://craftwork.design/) e [DeeFont](https://www.deefont.com/) serviram como referências visuais de ilustração e tipografia. A proposta usa a fonte variável [Schibsted Grotesk](https://fontsource.org/fonts/schibsted-grotesk) incorporada ao HTML com a licença OFL, [Lucide](https://lucide.dev/), o ícone do próprio projeto e seis desenhos SVG próprios em `src/vitrine.tsx`.

### Retratos ilustrativos

Os nomes e históricos são fictícios. As fotos de [Unsplash](https://unsplash.com/license) representam personagens da demonstração e não indicam vínculo com o estúdio.

[01](https://images.unsplash.com/photo-1580489944761-15a19d654956) · [02](https://images.unsplash.com/photo-1531123897727-8f129e1688ce) · [03](https://images.unsplash.com/photo-1534751516642-a1af1ef26a56) · [04](https://images.unsplash.com/photo-1500648767791-00dcc994a43e) · [05](https://images.unsplash.com/photo-1544005313-94ddf0286df2) · [06](https://images.unsplash.com/photo-1520813792240-56fc4a3765a7) · [07](https://images.unsplash.com/photo-1524504388940-b1c1722653e1) · [08](https://images.unsplash.com/photo-1488426862026-3ee34a7d66df) · [09](https://images.unsplash.com/photo-1534528741775-53994a69daeb) · [10](https://images.unsplash.com/photo-1487412720507-e7ab37603c6f)

## Implementação e limites

O arquivo `build.mjs` lê páginas e componentes do projeto web. O empacotador substitui pontos de integração em memória, sem gravar nos fontes do produto. Quando um trecho esperado muda, a compilação avisa qual ponto revisar. `src/seed.ts` define o cenário e `src/db.ts` simula consultas, alterações e parte das regras compartilhadas. `src/ambiente.ts` e `src/respostas.ts` isolam as operações externas.

A simulação usa um único estúdio e mantém os dados na memória da aba. A política do HTML bloqueia conexões de rede. As credenciais são descartadas. Pagamentos, autenticação, convites, mensagens e notificações são simulações locais. O envio de arquivos e consultas externas ficam desativados. A versão de celular é o app web responsivo. Nenhuma mudança foi aplicada ao app nativo, ao banco de dados ou à publicação.

### Como reproduzir a verificação

Para verificar o HTML arquivado, rode `node prototipo/test.mjs` com as dependências instaladas e o Chrome disponível. Para **recompilar o estudo histórico**, use uma pasta separada com a cópia de `prototipo/` e as pastas `web/` e `shared/` da revisão `48ed2aa`. Essa combinação foi testada após a integração. O gerador aplica transformações específicas à interface daquela revisão. A versão atual do app já incorpora essas interações e é compilada separadamente por Next.js e Expo.

Na cópia histórica, execute `npm.cmd ci` em `web` e `prototipo`. A partir da raiz, em PowerShell, com o Chrome instalado, execute os comandos abaixo.

```powershell
Push-Location web
npx.cmd tsc --noEmit
Pop-Location
Push-Location prototipo
..\web\node_modules\.bin\tsc.cmd --noEmit
Pop-Location
node prototipo/build.mjs
node prototipo/test.mjs
```

O teste percorre os 23 destinos nas larguras 320, 390, 768, 1024 e 1440 px. Ele verifica conteúdo, excesso de largura, posição dos controles do cabeçalho, erros e tentativas de conexão externa. Também percorre busca, privacidade, gráfico, comanda, atualização do painel, comparação com o original, perfis, venda, galeria e movimento reduzido. As capturas de inspeção de 390 e 1440 px ficam em `build/verificacao`.

A revisão de movimento do diálogo **Atendimento de hoje** usou 36 quadros em quatro sequências com o Impeccable. A entrada completa durou 275 ms e a saída com o fundo, 180 ms. A revisão das sequências normal e reduzida aprovou esse diálogo após o ajuste da transição. As amostras não medem a taxa de quadros em aparelhos físicos.

Para refazer o vídeo, instale o FFmpeg do Playwright com `web\node_modules\.bin\playwright.cmd install ffmpeg`, deixe também o executável `ffmpeg` disponível no PATH e execute `node prototipo/gravar.mjs`. O ponto roxo acompanha o cursor apenas na gravação.

O teste valida os caminhos descritos no protótipo. Transações reais, políticas de acesso do banco, envio de dados, compatibilidade de todos os navegadores, exportações e cada combinação de edição exigem validação separada no produto.
