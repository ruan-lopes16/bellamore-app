import type { Acesso } from '@shared/permissoes';

export interface Destino {
  nome: string;
  rota: string;
  tipo: 'Tela' | 'Ação' | 'Cliente' | 'Serviço';
}

/** Cada grupo só recebe atalhos registrados em seu layout e permitidos no menu. */
export function destinosDoEstudio(profissional: boolean, pode: (acesso: Acesso) => boolean): Destino[] {
  const base = profissional ? '/(profissional)/' : '/(empresa)/';
  const destinos: Destino[] = [];
  function incluir(nome: string, caminho: string, permissao?: Acesso) {
    if (!permissao || pode(permissao)) destinos.push({ nome, rota: base + caminho, tipo: 'Tela' });
  }
  destinos.push({ nome: 'Agendar horário', rota: base + 'novo-agendamento', tipo: 'Ação' });
  incluir('Agenda', 'agenda');
  if (!profissional) {
    incluir('Comanda', 'nova-comanda', 'comanda.fechar');
    incluir('Clientes', 'clientes');
    incluir('Vendas', 'vendas', 'vendas.acessar');
    incluir('Financeiro', 'financeiro', 'financeiro.ver');
  }
  incluir('Serviços', 'servicos');
  incluir('Pacotes', 'pacotes');
  incluir('Início', profissional ? 'inicio' : 'dashboard');
  incluir('Comissões', 'comissoes', profissional ? undefined : 'comissoes.ver_todas');
  if (!profissional) {
    incluir('Relatórios', 'relatorios', 'financeiro.ver');
    incluir('Equipe', 'equipe', 'equipe.gerenciar');
    incluir('Estoque', 'estoque', 'estoque.acessar');
    incluir('Mais', 'mais');
  }
  incluir('Notificações', 'notificacoes');
  incluir('Configurações', 'configuracoes');
  return destinos;
}

type Horario = { data_hora_inicio: string; status: string };
/** A fila destaca a próxima visita futura e mantém atrasos em aberto na lista do dia. */
export function filaDoDia<T extends Horario>(horarios: T[], agora: number, mostrarTudo: boolean) {
  const emAberto = horarios.filter(item => item.status === 'agendado' || item.status === 'confirmado');
  const proximo = emAberto.find(item => Date.parse(item.data_hora_inicio) >= agora);
  const alternavel = emAberto.length > 0 && emAberto.length < horarios.length;
  return { proximo, alternavel, visiveis: mostrarTudo || !alternavel ? horarios : emAberto };
}
