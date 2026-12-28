// Cenário fictício em 17/12/2026 às 11h20 em Brasília. Cada reinício cria novas linhas.
type Linha = Record<string, any>
type Pessoa = 'ana' | 'bia' | 'lara' | 'leo'
type Estado = 'agendado' | 'confirmado' | 'concluido' | 'cancelado' | 'faltou'

const hoje = '2026-12-17'
const dois = (n: number) => String(n).padStart(2, '0')
const reais = (n: number) => Math.round(n * 100) / 100
const hora = (dia: string, hhmm: string) => new Date(`${dia}T${hhmm}:00-03:00`).toISOString()
const deslocar = (iso: string, minutos: number) => new Date(Date.parse(iso) + minutos * 60000).toISOString()
const data = (dia: string, dias: number) => deslocar(hora(dia, '12:00'), dias * 1440).slice(0, 10)
const telefone = (n: number) => `(11) 90000-${String(n).padStart(4, '0')}`

/** Reproduz os vínculos do app sem depender do relógio, de credenciais ou de rede. */
export function seed(): Record<string, any[]> {
  const db: Record<string, Linha[]> = {
    permissoes_papel: [], permissoes_membro: [], permissoes_historico: [], comanda_alteracoes: [],
    financeiro_ajustes_mensais: [], receita_ajustes: [], retiradas_socia_devolucoes: [],
    estoque_unidades_empresa: [], despesas_recorrentes_puladas: [],
  }
  function inserir(tabela: string, campos: Linha) {
    const linhas = db[tabela] ??= []
    const item: Linha = {
      id: `${tabela}-${linhas.length + 1}`,
      ...(tabela === 'users' || tabela === 'empresas' ? {} : { empresa_id: 'studio' }),
      created_at: hora('2026-03-02', '09:00'), ...campos,
    }
    linhas.push(item)
    return item
  }

  const horarios = Object.fromEntries(['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'].map(dia => [
    dia, { aberto: dia !== 'dom', inicio: '08:00', fim: dia === 'sab' ? '17:00' : '19:00' },
  ]))
  inserir('empresas', {
    id: 'studio', owner_id: 'ana', nome: 'Bellamore', segmento: 'Estúdio de beleza', ativo: true,
    telefone: telefone(1000), cnpj: '00.000.000/0001-00', logo_url: null, meta_mensal: 21000,
    horario_funcionamento: horarios,
    endereco: JSON.stringify({ cep: '00000-000', rua: 'Alameda das Camélias', numero: '48',
      complemento: 'Sala 12', bairro: 'Jardim das Flores', cidade: 'São Paulo', uf: 'SP' }),
    taxa_reserva_ativa: true, taxa_reserva_modo: 'fixo', taxa_reserva_valor: 30,
    taxa_cancelamento_ativa: true, taxa_cancelamento_modo: 'percentual', taxa_cancelamento_valor: 20,
    taxa_cancelamento_aplica_cancelado: false, taxa_cancelamento_aplica_faltou: true,
    saldo_expira_ativo: true, saldo_validade_dias: 90, saldo_paga_servicos: true, saldo_paga_extras: true,
    saldo_paga_produtos: true, saldo_paga_pacotes: true, saldo_aceita_troco: true,
    taxa_repasse_permitido: true, taxa_repasse_padrao: false,
  })

  // A agenda usa users.id. A avaliação aponta para empresa_membros.id.
  const membros = new Map<Pessoa, Linha>()
  const equipe = [
    ['bia', 'Beatriz Lima', 'profissional', 40, 7500],
    ['lara', 'Lara Mendes', 'profissional', 35, 5000],
    ['ana', 'Ana Luísa', 'owner', 0, 8500],
    ['leo', 'Leonardo Reis', 'gestor', 0, null],
  ] as const
  equipe.forEach(([id, nome, role, percentual_comissao, meta_mensal_pessoal], i) => {
    inserir('users', { id, nome, email: `${id}@example.com`, telefone: telefone(1010 + i),
      foto_url: null, notif_resumo_diario: true, notif_lembrete_atendimento: true })
    const membro = inserir('empresa_membros', {
      id: `p${i + 1}`, user_id: id, role, percentual_comissao, ativo: true, meta_mensal_pessoal,
      tipo_contrato: role === 'owner' ? null : role === 'gestor' ? 'clt' : 'pj',
      agenda_abre_em: role === 'profissional' ? 'propria' : 'todas',
    })
    membros.set(id, membro)
    if (role !== 'gestor') inserir('profissionais', { id: membro.id, nome, user_id: id, ativo: true })
  })
  const convite = inserir('users', { id: 'nina', nome: 'Nina Rocha', email: 'nina@example.com', foto_url: null })
  const criado_em = hora('2026-12-16', '15:30')
  inserir('convites_equipe', { user_id: convite.id, nome: convite.nome, email: convite.email, criado_em,
    role: 'profissional', status: 'pendente', convidado_por: 'ana', tipo_contrato: 'pj', percentual_comissao: 35 })
  inserir('equipe_historico', { criado_em, alvo_user_id: convite.id, alvo_nome: convite.nome, feito_por: 'ana',
    feito_por_nome: 'Ana Luísa', acao: 'convite_enviado', detalhe: { role: 'profissional' } })

  const nomes = [
    'Marina Alves', 'Júlia Costa', 'Camila Rocha', 'Sofia Martins', 'Clara Ribeiro', 'Isabela Lopes',
    'Heloísa Freitas', 'Manuela Santos', 'Luana Prado', 'Vitória Nunes', 'Paula Oliveira', 'Bruna Dias',
    'Alice Marques', 'Renata Castro', 'Cecília Lima', 'Taís Moraes', 'Mirela Vieira', 'Letícia Salles',
    'Bianca Ramos', 'Laura Nogueira', 'Débora Xavier', 'Amanda Batista', 'Flávia Reis', 'Aline Matos',
    'Cristina Dias', 'Mariana Silva', 'Viviane Faria', 'Bárbara Luna', 'Carolina Luz', 'Daiane Lima',
    'Elisa Melo', 'Giovana Campos', 'Larissa Correia', 'Lívia Almeida', 'Natália Souza', 'Rebeca Lima',
    'Catarina Sá', 'Daniela Xavier', 'Lara Monteiro', 'Fernanda Cunha', 'Vanessa Leal', 'Raquel Barros',
    'Milena Barbosa', 'Aurora Soares', 'Paloma Amaral', 'Carla Ferraz', 'Michelle Dias', 'Roberta Alves',
    'Inês Monteiro', 'Priscila Ramos', 'Sarah Coelho', 'Luísa Franco', 'Beatriz Aguiar', 'Yasmin Souza',
    'Joana Carvalho', 'Daniela Paz', 'Valéria Fontes', 'Rafaela Andrade', 'Ariane Rosa', 'Ana Paula Rocha',
    'Érica Pires', 'Gisele Cardoso', 'Carolina Nobre', 'Débora Ferraz', 'Mônica Vieira', 'Andréa Luz',
    'Helena Queiroz', 'Tamara Coelho', 'Marta Miranda', 'Ester Mattos', 'Natasha Lima', 'Sílvia Lins',
    'Gabriela Leite', 'Lúcia Prado', 'Yara Alves', 'Patrícia Mendes', 'Brenda Vale', 'Eliane Andrade',
    'Raíssa Franco', 'Olívia Melo', 'Thaís Cunha', 'Melissa Maia', 'Maya Azevedo', 'Bianca Paiva',
    'Liz Correia', 'Márcia Farias', 'Thaís Mota', 'Rosana Mendes', 'Tânia Gomes', 'Eduarda Soares',
  ]
  const notas = ['Prefere o efeito natural e horários pela manhã.', 'Gosta de agendar as sessões às quintas.',
    'Curvatura suave, sem volume extra.', 'Prefere esmaltes em tons de nude.']
  nomes.forEach((nome, i) => {
    const email = nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replaceAll(' ', '.')
    const aniversario = i === 3 ? '12-17' : i === 12 ? '12-20' : `${dois(1 + i * 7 % 11)}-${dois(1 + i * 13 % 28)}`
    const cadastro = i >= 80 && i < 88 ? data('2026-12-01', i % 6) : data('2026-03-03', i)
    inserir('clientes', {
      id: `c${i + 1}`, nome, telefone: telefone(2001 + i), email: i % 5 === 4 ? null : `${email}@example.com`,
      data_nascimento: i % 7 === 6 ? null : `${1994 - i * 7 % 21 + i % 9}-${aniversario}`,
      ativo: i < nomes.length - 2, observacoes: notas[i] ?? null,
      endereco: i ? null : JSON.stringify({ logradouro: 'Rua das Acácias', numero: '84', bairro: 'Jardim Novo', complemento: '' }),
      created_at: hora(cadastro, '10:00'),
    })
  })
  const salvo_em = hora('2026-05-14', '08:40')
  inserir('anamnese_fichas', { cliente_id: 'c1', created_at: salvo_em, respostas: {
    salvo_em, declaracao_aceita: true, tipo_pele: 'mista', sensibilidade_olhos: 'leve', gestante: 'nao',
    alergias: { resposta: 'nao', detalhe: '' }, problemas_saude: { resposta: 'nao', detalhe: '' },
    medicamentos: { resposta: 'nao', detalhe: '' }, autoimune: { resposta: 'nao', detalhe: '' },
    procedimento_anterior: { resposta: 'sim', detalhe: 'Lash lifting em março' }, info_adicionais: '',
  } })

  // Catálogo e receitas de materiais usados a cada atendimento.
  inserir('categorias_servico', { id: 'corpo', nome: 'Corpo', cor: '#0891B2', icone: 'Flower' })
  const catalogo = [
    ['Extensão fio a fio', 'cilios', 180, 90, 'Fios individuais com acabamento natural.'],
    ['Design de sobrancelhas', 'sobrancelhas', 65, 45, 'Mapeamento e finalização com pinça.'],
    ['Limpeza de pele', 'pele', 185, 75, 'Higienização, extração e máscara calmante.'],
    ['Manicure em gel', 'unhas', 95, 60, 'Preparo e esmaltação em gel.'],
    ['Lash lifting', 'cilios', 145, 60, 'Curvatura e realce dos cílios naturais.'],
    ['Drenagem linfática', 'corpo', 150, 60, 'Massagem corporal manual.'],
    ['Spa dos pés', 'unhas', 85, 45, 'Esfoliação, hidratação e massagem.'],
    ['Brow lamination', 'sobrancelhas', 135, 60, 'Alinhamento, design e nutrição dos fios.'],
    ['Maquiagem social', 'maquiagem', 195, 75, 'Preparação da pele e maquiagem para eventos.'],
    ['Manutenção de cílios', 'cilios', 120, 75, 'Reposição pontual dos fios.'],
    ['Hidratação facial', 'pele', 110, 45, 'Máscara hidratante e massagem facial.'],
    ['Esmaltação clássica', 'unhas', 45, 30, 'Esmaltação e acabamento das mãos.'],
    ['Buço com linha', 'depilacao', 25, 15, 'Depilação facial com linha.'],
    ['Design com henna', 'sobrancelhas', 80, 45, 'Coloração temporária das sobrancelhas.'],
  ] as const
  const servicos = catalogo.map(([nome, categoria, preco, duracao_minutos, descricao], i) =>
    inserir('servicos', { id: `s${i + 1}`, nome, descricao, preco, duracao_minutos, custo: 0,
      categoria: categoria === 'corpo' ? 'outros' : categoria, categoria_id: categoria === 'corpo' ? 'corpo' : null,
      ativo: i !== 13 }))
  const produtos = [
    ['Pads de gel', 'cilios', 'par', 2.9, 0, 8, 10],
    ['Escova descartável', 'sobrancelhas', 'un', 0.65, 0, 72, 30],
    ['Máscara calmante', 'pele', 'g', 0.31, 0, 450, 150],
    ['Lixa individual', 'unhas', 'un', 1.4, 0, 28, 12],
    ['Creme de massagem', 'pele', 'ml', 0.14, 0, 320, 120],
    ['Luvas descartáveis', 'higiene', 'par', 1.35, 0, 46, 20],
    ['Fita microporosa', 'cilios', 'un', 6.8, 0, 9, 4],
    ['Gel de limpeza', 'pele', 'fr', 26, 59, 12, 4],
    ['Óleo de cutículas', 'unhas', 'fr', 11, 28, 7, 3],
    ['Espuma para cílios', 'cilios', 'fr', 24, 54, 2, 3],
    ['Sérum facial', 'pele', 'fr', 43, 98, 8, 3],
    ['Gel de sobrancelhas', 'sobrancelhas', 'un', 19, 42, 10, 3],
    ['Balm labial', 'pele', 'un', 14, 32, 14, 5],
  ] as const
  const itens = produtos.map(([nome, categoria, unidade, preco_custo, preco_venda, estoque_atual, estoque_minimo], i) =>
    inserir('produtos', { id: `prod${i + 1}`, nome, categoria, unidade, preco_custo, preco_venda,
      estoque_atual, estoque_minimo, tipo: preco_venda ? 'venda' : 'material', qtd_por_unidade: 1, ativo: true }))
  for (const [s, produto, quantidade] of [[1, 1, 1], [1, 2, 1], [2, 2, 1], [3, 3, 20], [3, 6, 1],
    [4, 4, 1], [5, 1, 1], [6, 5, 25], [7, 5, 10], [8, 2, 1], [10, 1, 1], [11, 3, 15], [12, 4, 1]]) {
    const item = itens[produto - 1]
    inserir('servico_produtos', { servico_id: `s${s}`, produto_id: item.id, quantidade })
    servicos[s - 1].custo = reais(servicos[s - 1].custo + item.preco_custo * quantidade)
  }

  // Os percentuais do cartão são frações, os da equipe são pontos percentuais.
  inserir('cartao_maquininhas', { id: 'maq1', nome: 'Recepção', max_parcelas: 6, ativa: true, padrao: true, ordem: 1 })
  ;['Visa', 'Mastercard', 'Elo', 'Amex'].forEach((nome, ordem) =>
    inserir('cartao_bandeiras', { nome, chave: nome.toLowerCase(), ativa: true, ordem }))
  const taxas = [0.016, 0.031, 0.044, 0.052, 0.064, 0.073, 0.084]
  taxas.forEach((taxa, i) => inserir('cartao_taxas', { maquininha_id: 'maq1', bandeira_id: null,
    modalidade: i === 0 ? 'debito' : 'credito', parcelas: i || 1, taxa }))
  function pagamento(created_at: string, valor: number, cliente_id: string, origem: Linha) {
    const n = db.pagamentos?.length ?? 0
    const metodo = valor === 0 ? 'cortesia' : ['pix', 'credito', 'pix', 'debito', 'dinheiro', 'pix', 'credito'][n % 7]
    const parcelas = metodo === 'credito' && valor >= 180 ? 2 : 1
    const taxa = metodo === 'credito' ? taxas[parcelas] : metodo === 'debito' ? taxas[0] : 0
    inserir('pagamentos', { created_at, cliente_id, valor, metodo, parcelas, status: 'pago',
      comanda_id: null, venda_id: null, ...origem, maquininha_id: taxa ? 'maq1' : null,
      bandeira: taxa ? ['visa', 'mastercard', 'elo'][n % 3] : null, taxa_perc: taxa || null,
      valor_liquido: taxa ? reais(valor * (1 - taxa)) : null, acrescimo_taxa: 0 })
  }
  function venda(created_at: string, cliente_id: string, valor: number) {
    const row = inserir('vendas', { cliente_id, created_at, valor_total: valor, desconto: 0, valor_final: valor })
    pagamento(created_at, valor, cliente_id, { venda_id: row.id })
    return row.id
  }
  function varejo(dia: string, inicio: string, cliente: number, produto: number) {
    const created_at = hora(dia, inicio)
    const { id: produto_id, preco_venda: preco_unitario } = itens[produto - 1]
    const venda_id = venda(created_at, `c${cliente}`, preco_unitario)
    inserir('venda_itens', { created_at, venda_id, produto_id, preco_unitario, quantidade: 1 })
    inserir('estoque_movimentos', { created_at, produto_id, tipo: 'saida', quantidade: 1,
      agendamento_id: null, motivo: 'Venda avulsa' })
  }

  function pacote(id: string, nome: string, preco: number, validade_dias: number, linhas: number[][]) {
    const modelo = inserir('pacotes', { id, nome, preco, validade_dias, controla_sessoes: linhas.length === 1, ativo: true })
    for (const [s, quantidade] of linhas) inserir('pacote_servicos', { pacote_id: id, servico_id: `s${s}`, quantidade })
    return modelo
  }
  const rosto = pacote('kit1', 'Pele luminosa', 285, 60, [[11, 3]])
  const corpo = pacote('kit2', 'Drenagem em quatro sessões', 520, 60, [[6, 4]])
  const maos = pacote('kit3', 'Manicure do mês', 320, 40, [[4, 4]])
  pacote('kit4', 'Olhar natural', 180, 30, [[2, 1], [5, 1]])
  function contratar(modelo: Linha, cliente: number, inicio: string, pendente = false) {
    const created_at = hora(inicio, '08:00')
    const cliente_id = `c${cliente}`
    return inserir('pacote_clientes', {
      cliente_id, pacote_id: modelo.id, created_at, data_inicio: inicio, data_validade: data(inicio, modelo.validade_dias),
      valor_pago: modelo.preco, status: 'ativo', observacao: null, cobranca: pendente ? 'pendente' : 'paga',
      comanda_id: null, venda_id: pendente ? null : venda(created_at, cliente_id, modelo.preco),
    }).id
  }
  const julia = contratar(rosto, 2, '2026-11-19')
  const renata = contratar(corpo, 14, '2026-12-03')
  const cecilia = contratar(maos, 15, '2026-12-02')
  contratar(maos, 9, '2026-12-16', true)

  /** Um atendimento fechado gera as mesmas origens para histórico, produção, caixa e consumo. */
  function agendar(dia: string, inicio: string, profissional_id: Pessoa, cliente: number, s: number,
    status: Estado = 'concluido', op: { pacote?: string, adicional?: number, obs?: string, extra?: number } = {}) {
    const data_hora_inicio = hora(dia, inicio)
    const linhas = [servicos[s - 1]]
    if (op.adicional) linhas.push(servicos[op.adicional - 1])
    const valor = linhas.reduce((soma, linha) => soma + linha.preco, 0)
    const duracao = linhas.reduce((soma, linha) => soma + linha.duracao_minutos, 0)
    const data_hora_fim = deslocar(data_hora_inicio, duracao)
    const created_at = hora(dia > hoje ? '2026-12-16' : data(dia, -2), '10:20')
    const cliente_id = `c${cliente}`
    const ag = inserir('agendamentos', {
      cliente_id, profissional_id, servico_id: linhas[0].id, valor, status, desconto_rateado: 0,
      observacao: op.obs ?? null, data_hora_inicio, data_hora_fim, created_at, pacote_cliente_id: op.pacote ?? null,
      comanda_id: null, cobrar_taxa_cancelamento: false,
    })
    const agendamento_id = ag.id
    linhas.forEach((linha, ordem) => inserir('agendamento_servicos', {
      agendamento_id, profissional_id, ordem, servico_id: linha.id, valor: linha.preco,
      duracao_minutos: linha.duracao_minutos, created_at,
    }))
    if (status !== 'concluido') return ag

    const extra = op.extra ? servicos[op.extra - 1] : null
    const total = (op.pacote ? 0 : valor) + (extra?.preco ?? 0)
    const fim = deslocar(data_hora_fim, 3)
    const comanda = inserir('comandas', {
      clientes_id: cliente_id, profissional_id, valor_total: total, valor_final: total, status: 'fechada',
      desconto: 0, desconto_reserva: 0, fechada_at: fim, fechada_original_at: null, created_at: fim, observacao: null,
    })
    ag.comanda_id = comanda.id
    pagamento(fim, total, cliente_id, { comanda_id: comanda.id })
    const membro = membros.get(profissional_id)!
    const percentual = membro.percentual_comissao
    const comissionar = (valor_servico: number, item: string | null) => {
      if (percentual) inserir('comissoes', {
        created_at: fim, agendamento_id: item ? null : agendamento_id, comanda_item_id: item, profissional_id,
        valor_servico, percentual, valor_comissao: reais(valor_servico * percentual / 100),
        status: dia < '2026-12-16' ? 'pago' : 'pendente', ajuste_descricao: null,
      })
    }
    if (op.pacote) {
      inserir('pacote_uso', { pacote_cliente_id: op.pacote, agendamento_id, servico_id: ag.servico_id, created_at: fim })
    } else comissionar(valor, null)
    if (extra) {
      const item = inserir('comanda_itens', {
        created_at: fim, comanda_id: comanda.id, profissional_id, tipo: 'servico', servico_id: extra.id,
        descricao: extra.nome, quantidade: 1, valor_unit: extra.preco, desconto_rateado: 0,
        produto_id: null, pacote_id: null,
      })
      comissionar(extra.preco, item.id)
    }
    for (const insumo of db.servico_produtos) {
      if (!linhas.some(l => l.id === insumo.servico_id)) continue
      inserir('estoque_movimentos', { created_at: fim, produto_id: insumo.produto_id, quantidade: insumo.quantidade,
        tipo: 'saida', motivo: 'Consumo em atendimento', agendamento_id })
    }
    if (db.comandas.length % 8 === 0 || dia === hoje) {
      inserir('avaliacoes', { created_at: deslocar(fim, 5), profissional_id: membro.id, cliente_id, agendamento_id,
        nota: db.comandas.length % 5 === 0 ? 4 : 5, comentario: dia === hoje ? ({
          bia: 'Ficou leve e natural, do jeito que pedi.', lara: 'Adorei o acabamento!', ana: 'Muito atenciosa.',
        } as Linha)[profissional_id] : null })
    }
    return ag
  }

  // Histórico de seis meses. O horário das 11h30 fica livre para os retornos abaixo.
  // A rotação percorre clientes distintas por dia e evita consultas sobre um histórico vazio.
  const janelas = [
    ['bia', '08:00', [1, 2, 5, 8, 10]], ['ana', '08:45', [3, 6, 11]],
    ['lara', '09:30', [4, 7, 12]], ['bia', '13:00', [2, 5, 8, 10]],
    ['ana', '14:15', [6, 9, 3]], ['lara', '15:30', [7, 4, 4]],
    ['bia', '10:00', [2, 5, 10]], ['lara', '13:30', [4, 7]], ['ana', '16:30', [9, 3, 11]],
  ] as const
  let visita = 0
  for (let d = -169; d <= 26; d++) {
    const dia = data(hoje, d)
    const semana = new Date(hora(dia, '12:00')).getUTCDay()
    if (semana === 0 || [hoje, '2026-12-25', '2027-01-01'].includes(dia)) continue
    const indice = d + 169
    const dezembro = dia >= '2026-12-01'
    const limite = semana === 6 ? 8 : 9
    const demanda = d > 10 ? 2 : d > 0 ? 5 : dezembro ? 7 : 4
    const quantidade = Math.min(limite, demanda + (indice * 17 + semana) % 3)
    for (let i = 0; i < quantidade; i++) {
      const [pessoa, inicio, opcoes] = janelas[(indice + i) % limite]
      if ((dia === '2026-12-24' || dia === '2026-12-31') && inicio > '12:00') continue
      const n = visita++
      const s = opcoes[(n + indice * 3 + i) % opcoes.length]
      const cliente = 19 + (n * 17) % (dezembro ? 58 : 62)
      const estado = d > 0 ? (n % 3 && d < 7 ? 'confirmado' : 'agendado')
        : n % 29 === 8 ? 'cancelado' : n % 47 === 31 ? 'faltou' : 'concluido'
      agendar(dia, inicio, pessoa, cliente, s, estado)
      if (i === 1 && indice % 2 === 0 && estado === 'concluido') {
        varejo(dia, '16:45', cliente, 8 + Math.floor(indice / 2) % 6)
      }
    }
  }

  // A ficha da cliente principal mostra serviços, uma venda e um crédito. Há também clientes
  // com retorno em aberto e cadastros sem visitas para experimentar os filtros da lista.
  for (const dia of ['2026-07-16', '2026-09-17', '2026-11-05']) agendar(dia, '11:30', 'bia', 1, 5)
  const retornos = [
    ['2026-10-15', 'bia', 3, 5], ['2026-11-26', 'lara', 4, 4], ['2026-10-29', 'ana', 5, 3],
    ['2026-11-12', 'bia', 6, 2], ['2026-11-21', 'lara', 7, 7], ['2026-10-22', 'bia', 8, 8],
    ['2026-11-28', 'lara', 9, 4], ['2026-10-24', 'ana', 10, 9], ['2026-11-24', 'bia', 11, 1],
    ['2026-09-24', 'ana', 13, 6], ['2026-08-14', 'lara', 17, 4], ['2026-07-11', 'bia', 89, 2],
  ] as const
  for (const [dia, pessoa, cliente, servico] of retornos) agendar(dia, '11:30', pessoa, cliente, servico)
  agendar('2026-12-04', '11:30', 'bia', 1, 2, 'concluido', { extra: 13 })
  varejo('2026-12-04', '12:20', 1, 12)
  for (const dia of ['2026-11-19', '2026-12-03']) agendar(dia, '11:30', 'ana', 2, 11, 'concluido', { pacote: julia })
  for (const dia of ['2026-12-04', '2026-12-10']) agendar(dia, '11:30', 'ana', 14, 6, 'concluido', { pacote: renata })
  for (const dia of ['2026-12-02', '2026-12-09', '2026-12-16']) {
    agendar(dia, '11:30', 'lara', 15, 4, 'concluido', { pacote: cecilia })
  }
  agendar('2026-12-18', '11:30', 'ana', 14, 6, 'confirmado', { pacote: renata })
  agendar('2026-12-23', '11:30', 'lara', 15, 4, 'agendado', { pacote: cecilia })
  for (let i = 0; i < 6; i++) agendar(data('2026-12-07', i), '11:30', 'bia', 81 + i, 2)
  agendar('2026-12-18', '11:30', 'bia', 87, 8, 'agendado')
  const falta = agendar('2026-12-15', '11:30', 'ana', 16, 11, 'faltou')
  falta.cobrar_taxa_cancelamento = true
  inserir('taxas_cancelamento', { agendamento_id: falta.id, cliente_id: falta.cliente_id, valor: falta.valor * 0.2,
    created_at: falta.data_hora_fim, status: 'pendente', paga_em: null, metodo: null })

  // Quinta-feira em foco. Isabela aguarda fechamento e Marina já tem crédito para a próxima visita.
  agendar(hoje, '08:00', 'bia', 3, 1)
  agendar(hoje, '08:30', 'lara', 4, 4)
  agendar(hoje, '09:45', 'ana', 5, 3)
  agendar(hoje, '10:00', 'bia', 6, 2, 'confirmado')
  agendar(hoje, '10:45', 'lara', 7, 7, 'confirmado')
  const marina = agendar(hoje, '11:30', 'bia', 1, 5, 'confirmado', { obs: 'Manter a curvatura da última sessão.' })
  agendar(hoje, '13:30', 'ana', 2, 11, 'confirmado', { pacote: julia })
  agendar(hoje, '14:30', 'bia', 8, 8, 'agendado', { adicional: 13 })
  agendar(hoje, '15:45', 'lara', 9, 4, 'confirmado')
  const maquiagem = agendar(hoje, '16:30', 'ana', 10, 9, 'confirmado', { obs: 'Festa de formatura às 20h.' })
  agendar(hoje, '17:30', 'bia', 11, 10, 'agendado')
  agendar(hoje, '18:00', 'lara', 12, 4, 'agendado')
  varejo(hoje, '09:36', 3, 10)
  varejo(hoje, '09:42', 4, 9)
  varejo(hoje, '11:08', 5, 8)
  inserir('taxas_reserva', { cliente_id: maquiagem.cliente_id, agendamento_id: maquiagem.id, valor: 30,
    created_at: maquiagem.created_at, paga_em: maquiagem.created_at, status: 'pago', metodo: 'pix' })
  inserir('saldo_movimentos', {
    cliente_id: marina.cliente_id, agendamento_origem_id: marina.id, comanda_origem_id: null,
    tipo: 'credito', valor: 50, metodo: 'pix', parcelas: 1, bandeira: null, maquininha_id: null,
    taxa_perc: null, valor_liquido: null, created_at: marina.created_at, pago_em: marina.created_at,
    expira_em: deslocar(marina.created_at, 90 * 1440), observacao: 'Adiantamento do lash lifting', created_by: 'ana',
  })
  inserir('agenda_bloqueios', {
    escopo: 'profissional', profissional_id: 'bia', situacao: 'aprovado', motivo: 'almoco', titulo: 'Almoço',
    data_inicio: hora(hoje, '12:30'), data_fim: hora(hoje, '13:30'), criado_por: 'ana',
  })
  inserir('agenda_bloqueios', {
    escopo: 'profissional', profissional_id: 'lara', situacao: 'pendente', motivo: 'folga', titulo: 'Folga de Natal',
    data_inicio: hora('2026-12-24', '13:00'), data_fim: hora('2026-12-24', '19:00'), criado_por: 'lara',
  })
  inserir('agenda_bloqueios', {
    escopo: 'geral', profissional_id: null, situacao: 'aprovado', motivo: 'feriado', titulo: 'Natal',
    data_inicio: hora('2026-12-25', '08:00'), data_fim: hora('2026-12-25', '19:00'), criado_por: 'ana',
  })

  // Cada reposição cobre o consumo daquele mês. O saldo final confere com o inventário.
  for (const item of itens) {
    const consumo = new Map<string, number>()
    for (const mov of db.estoque_movimentos) {
      if (mov.produto_id !== item.id || mov.tipo !== 'saida') continue
      const mes = mov.created_at.slice(0, 7)
      consumo.set(mes, (consumo.get(mes) ?? 0) + mov.quantidade)
    }
    inserir('estoque_movimentos', { tipo: 'entrada', produto_id: item.id, agendamento_id: null,
      quantidade: item.estoque_atual, motivo: 'Inventário inicial', created_at: hora('2026-06-30', '17:00') })
    for (const [mes, quantidade] of consumo) inserir('estoque_movimentos', {
      tipo: 'entrada', produto_id: item.id, agendamento_id: null, quantidade,
      motivo: 'Reposição mensal', created_at: hora(mes + '-01', '07:45'),
    })
  }

  for (let mes = 7; mes <= 12; mes++) {
    const despesas = [
      [5, 'Aluguel', 'Aluguel da sala', 2150, true],
      [7, 'Produtos / Insumos', 'Materiais descartáveis', 485 + mes * 12, false],
      [10, 'Marketing', 'Divulgação nas redes sociais', 350, true],
      [14, 'Contabilidade', 'Honorários contábeis', 295, true],
      [18, 'Energia', 'Energia elétrica', reais(290 + mes * 6.8), true],
      [20, 'Internet', 'Internet do estúdio', 119.9, true],
      [27, 'Produtos / Insumos', 'Cosméticos para revenda', 680 + mes * 3, false],
    ] as const
    for (const [dia, categoria, descricao, valor, recorrente] of despesas) {
      const vence = `2026-${dois(mes)}-${dois(dia)}`
      const paga = vence < hoje
      inserir('despesas', {
        categoria, descricao, valor, recorrente, periodicidade: recorrente ? 'mensal' : null,
        data_vencimento: vence, data_pagamento: paga ? vence : null, status: paga ? 'pago' : 'pendente',
        recorrencia_ate: null, parcela_atual: null, total_parcelas: null, valor_total_compra: null,
        created_at: hora(`2026-${dois(mes)}-01`, '08:00'),
      })
    }
    const retirada = `2026-${dois(mes)}-15`
    inserir('retiradas_socia', { data: retirada, tipo: 'retirada', descricao: 'Pró-labore', valor: 1800,
      metodo: 'pix', parcelado: false, total_parcelas: null, valor_parcela: null, primeira_parcela_em: null,
      convertido_em: null, criado_por: 'ana', created_at: hora(retirada, '15:10') })
  }
  for (const user_id of ['ana', 'bia', 'leo']) {
    const propria = user_id === 'bia'
    inserir('notificacoes', { user_id, tipo: 'agendamento', titulo: 'Marina Alves às 11h30',
      mensagem: 'Lash lifting com Beatriz Lima.', created_at: hora(hoje, '11:00'), lida: false })
    inserir('notificacoes', { user_id, tipo: 'resumo', titulo: 'Sua quinta-feira',
      mensagem: propria ? 'Você tem 5 atendimentos hoje. O primeiro começa às 8h.'
        : 'A equipe tem 12 atendimentos hoje. O primeiro começa às 8h.', created_at: hora(hoje, '07:00'), lida: true })
    if (!propria) inserir('notificacoes', { user_id, tipo: 'bloqueio_pendente', titulo: 'Pedido de folga',
      mensagem: 'Lara pediu a tarde de 24 de dezembro de folga.', created_at: criado_em, lida: false })
  }
  return db
}
