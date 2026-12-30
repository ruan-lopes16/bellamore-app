/**
 * Formas de pagamento: rótulo, ícone e cor numa lista só, para Comanda, Vendas, Pacotes e Financeiro
 * mostrarem sempre o mesmo desenho.
 *
 * Padrão de ícones do web: lucide, traço 2. Marca que o lucide não tem (PIX, WhatsApp) é desenhada em
 * linha na mesma grade de 24, em IconePix e IconeWhats; nunca um ícone preenchido ou de outra coleção.
 */
import { Banknote, CreditCard, Gift, Wallet } from 'lucide-react';
import { IconePix } from '@/components/IconePix';
import { ROTULO_SALDO } from '@shared/saldo-cliente';

export const METODOS_PAG = [
  { key: 'pix',      label: 'PIX',      icon: IconePix,   cor: '#4F46E5', bg: '#EEF2FF' },
  { key: 'dinheiro', label: 'Dinheiro', icon: Banknote,   cor: '#16A34A', bg: '#F0FDF4' },
  { key: 'credito',  label: 'Crédito',  icon: CreditCard, cor: '#D97706', bg: '#FEF3C7' },
  { key: 'debito',   label: 'Débito',   icon: CreditCard, cor: '#9D174D', bg: '#FDF2F8' },
  { key: 'cortesia', label: 'Cortesia', icon: Gift,       cor: '#6B7280', bg: '#F9FAFB' },
] as const;

/**
 * Saldo da cliente como forma de pagamento: fica fora de METODOS_PAG. O split de saldo é criado
 * sozinho (o primeiro da lista), sem maquininha, parcelas, taxa ou cortesia.
 */
export const METODO_SALDO = { key: 'saldo', label: ROTULO_SALDO, icon: Wallet, cor: '#0F766E', bg: '#F0FDFA' } as const;

/** Rótulo, ícone e cor de um método gravado (saldo incluído). Método desconhecido aparece como dinheiro. */
export function infoMetodo(metodo: string) {
  if (metodo === 'saldo') return METODO_SALDO;
  return METODOS_PAG.find(x => x.key === metodo) ?? METODOS_PAG[1];
}
