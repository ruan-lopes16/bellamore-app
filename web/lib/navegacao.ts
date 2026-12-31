/**
 * Navegação por setores (redesign "Fichário do estúdio", 2026-12-07).
 *
 * Fonte única dos itens do menu e do setor de cada rota: a Sidebar (desktop e menu "Mais" do
 * celular) agrupa por setor, e o cabeçalho das telas mostra "Setor · Tela" a partir da rota.
 */
import {
  LayoutDashboard, CalendarDays, Users, Wallet, Tag, UserCog, Package, BarChart2,
  Bell, Settings, Receipt, ShoppingCart, Percent, MessagesSquare,
} from 'lucide-react';
import type { Acesso } from '@/lib/permissions';

export type ItemNav = { href: string; label: string; icon: React.ElementType; permissao?: Acesso };
export type SetorNav = { titulo: string | null; itens: ItemNav[] };

export const SETORES_NAV: SetorNav[] = [
  { titulo: null, itens: [
    { href: '/dashboard', label: 'Início', icon: LayoutDashboard },
    { href: '/assistente', label: 'Assistente', icon: MessagesSquare, permissao: 'assistente.usar' },
  ] },
  { titulo: 'Atendimento', itens: [
    { href: '/agenda',   label: 'Agenda',   icon: CalendarDays },
    { href: '/comanda',  label: 'Comanda',  icon: Receipt },
    { href: '/clientes', label: 'Clientes', icon: Users },
  ] },
  { titulo: 'Caixa', itens: [
    { href: '/vendas',     label: 'Vendas',     icon: ShoppingCart, permissao: 'vendas.acessar' },
    { href: '/financeiro', label: 'Financeiro', icon: Wallet,       permissao: 'financeiro.ver' },
    { href: '/comissoes',  label: 'Comissões',  icon: Percent },
    { href: '/relatorios', label: 'Relatórios', icon: BarChart2,    permissao: 'financeiro.ver' },
  ] },
  { titulo: 'Gestão', itens: [
    { href: '/equipe',   label: 'Equipe',   icon: UserCog, permissao: 'equipe.gerenciar' },
    // Serviços e pacotes numa tela só, com abas (redesign Fichário, 2026-12); /pacotes é uma das abas.
    { href: '/servicos', label: 'Serviços e pacotes', icon: Tag },
    { href: '/estoque',  label: 'Estoque',  icon: Package, permissao: 'estoque.acessar' },
  ] },
];

export const RODAPE_NAV: ItemNav[] = [
  { href: '/notificacoes',  label: 'Notificações',  icon: Bell },
  { href: '/configuracoes', label: 'Configurações', icon: Settings },
];

/** Rota ativa: Início só na própria rota; as demais também nas sub-rotas (ex.: /clientes/123). */
export function rotaAtiva(pathname: string, href: string): boolean {
  if (href === '/dashboard') return pathname === href;
  if (href === '/servicos' && rotaAtiva(pathname, '/pacotes')) return true;
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Setor da rota atual, para a trilha "Setor · Tela" do cabeçalho. `null` fora dos setores. */
export function setorDaRota(pathname: string): string | null {
  for (const s of SETORES_NAV) {
    if (s.itens.some(i => rotaAtiva(pathname, i.href))) return s.titulo ?? null;
  }
  if (RODAPE_NAV.some(i => rotaAtiva(pathname, i.href))) return 'Ajustes';
  return null;
}
