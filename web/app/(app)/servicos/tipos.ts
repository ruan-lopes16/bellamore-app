/** Tipos, categorias fixas e contas comuns à lista e às gavetas de Serviços. */
import type { ElementType } from 'react';
import {
  IconCilios, IconSobrancelhas, IconDepilacao, IconUnhas,
  IconPele, IconDermaplaning, IconMaquiagem, IconOutros,
} from '@/components/CategoriaIcon';

export type CategoriaKey =
  | 'cilios' | 'sobrancelhas' | 'depilacao' | 'unhas'
  | 'pele' | 'dermaplaning' | 'maquiagem' | 'outros';

export type Servico = {
  id: string; empresa_id: string; nome: string; descricao?: string;
  categoria: string | null; categoria_id?: string | null; preco: number; custo: number;
  duracao_minutos: number; ativo: boolean;
};

/** As 8 categorias que todo estúdio tem, na ordem em que aparecem. As da empresa vêm depois, por nome. */
export const CATEGORIAS: { key: CategoriaKey; label: string; icon: ElementType; cor: string; bg: string }[] = [
  { key: 'cilios',        label: 'Cílios',        icon: IconCilios,       cor: '#4F46E5', bg: '#EEF2FF' },
  { key: 'sobrancelhas',  label: 'Sobrancelhas',  icon: IconSobrancelhas, cor: '#7C3AED', bg: '#F3EFFE' },
  { key: 'depilacao',     label: 'Depilação',     icon: IconDepilacao,    cor: '#D4608A', bg: '#FDF0F5' },
  { key: 'unhas',         label: 'Unhas',         icon: IconUnhas,        cor: '#B45309', bg: '#FEF3E2' },
  { key: 'pele',          label: 'Pele',          icon: IconPele,         cor: '#0D7E5F', bg: '#EAFAF5' },
  { key: 'dermaplaning',  label: 'Dermaplaning',  icon: IconDermaplaning, cor: '#0891B2', bg: '#ECFEFF' },
  { key: 'maquiagem',     label: 'Maquiagem',     icon: IconMaquiagem,    cor: '#C026D3', bg: '#FDF4FF' },
  { key: 'outros',        label: 'Outros',        icon: IconOutros,       cor: '#6B7280', bg: '#F3F4F6' },
];

export type GrupoCategoria = {
  chave: string; label: string; cor: string;
  categoriaKey?: CategoriaKey; categoriaId?: string;
};

/** Margem sobre o preço, a partir do custo de insumos informado (null sem custo). */
export function margemServico(s: { preco: number; custo: number }): number | null {
  if (!(s.custo > 0) || !(s.preco > 0)) return null;
  // Com custo, nunca arredonda para 100%.
  return Math.min(99, Math.round((1 - s.custo / s.preco) * 100));
}
