/** Tipos e contas comuns à lista e às gavetas de Serviços. */
export type Servico = {
  id: string; empresa_id: string; nome: string; descricao?: string;
  categoria: string | null; categoria_id?: string | null; preco: number; custo: number;
  duracao_minutos: number; ativo: boolean;
};

export { margemServico } from '@shared/servicos';
