/**
 * @file comanda-pagamento.ts
 * Formas de pagamento da comanda com um toque. Só mexe na lista que está na tela: quem calcula
 * total, falta e troco é `resumoComanda`, e quem grava é `montarPagamentos`.
 *
 * - Um toque põe tudo o que falta na forma escolhida.
 * - Com tudo coberto, tocar em outra forma troca; tocar na mesma tira.
 * - Valor posto pela tela (`auto`) acompanha o total. Valor digitado nunca muda sozinho.
 */
import { parseValorBR } from './comanda-fechamento';

/** Um pagamento na tela. O valor é o texto do campo ("95,00"). */
export type FormaNaTela = {
  metodo: string;
  valor: string;
  /** Valor posto pela tela, ainda não digitado: acompanha o total da comanda. */
  auto?: boolean;
  /** Pagamento já gravado, reaberto na correção: um toque na mesma forma não o apaga. */
  pagamentoId?: string | null;
};

const centavos = (v: number) => Math.round(v * 100) / 100;
/** Valor em reais escrito no campo (vírgula decimal, sem separador de milhar). */
export const valorNoCampo = (v: number) => v.toFixed(2).replace('.', ',');
const soma = (l: FormaNaTela[]) => centavos(l.reduce((t, s) => t + Math.max(parseValorBR(s.valor), 0), 0));

/** Posição do último que serve, ou -1. Sem `findLastIndex`: o motor do app (Hermes) pode não ter. */
function ultimoIndice<T>(lista: T[], serve: (item: T) => boolean): number {
  for (let i = lista.length - 1; i >= 0; i--) if (serve(lista[i])) return i;
  return -1;
}

/**
 * Toque numa forma. `nova(valor)` monta o pagamento (maquininha padrão, repasse) com o valor dado.
 * Devolve a MESMA lista quando não há o que mudar.
 */
export function tocarForma<S extends FormaNaTela>(lista: S[], metodo: string, total: number, nova: (valor: string) => S): S[] {
  const criar = (v: number): S => ({ ...nova(valorNoCampo(v)), auto: true });
  if (total < 0.01) return lista;
  const falta = centavos(total - soma(lista));
  // Linha que ficou sem valor não acompanha a nova (o saldo e o que já foi gravado continuam).
  if (falta > 0) return [...lista.filter(s => parseValorBR(s.valor) > 0 || s.pagamentoId || s.metodo === 'saldo'), criar(falta)];

  const igual = ultimoIndice(lista, s => s.metodo === metodo);
  if (igual >= 0) return lista[igual].pagamentoId ? lista : lista.filter((_, i) => i !== igual);

  // Tudo coberto: a forma nova entra no lugar da última comum. Coberto só pelo saldo, no lugar dele.
  const comum = ultimoIndice(lista, s => s.metodo !== 'saldo');
  const troca = comum >= 0 ? comum : lista.length - 1;
  const resto = centavos(total - soma(lista.filter((_, i) => i !== troca)));
  if (resto <= 0) return lista;
  return lista.map((s, i) => (i === troca ? criar(resto) : s));
}

/** O total mudou: o pagamento `auto` passa a cobrir o que os outros não cobrem, e sai se nada sobrou. */
export function acompanharTotal<S extends FormaNaTela>(lista: S[], total: number): S[] {
  const i = lista.findIndex(s => s.auto);
  if (i < 0) return lista;
  const resto = centavos(total - soma(lista.filter((_, k) => k !== i)));
  if (resto <= 0) return lista.filter((_, k) => k !== i);
  const valor = valorNoCampo(resto);
  return lista[i].valor === valor ? lista : lista.map((s, k) => (k === i ? { ...s, valor } : s));
}

/** Um pagamento só, cobrindo tudo: dá para dividir. Cortesia e saldo ficam de fora. */
export function podeDividir(lista: FormaNaTela[], total: number): boolean {
  return total >= 2 && lista.length === 1 && !['cortesia', 'saldo'].includes(lista[0].metodo)
    && Math.abs(soma(lista) - total) < 0.005;
}

/** "Dividir em duas formas": metade (em reais inteiros) fica na forma atual e o resto espera a outra. */
export function dividirEmDuas<S extends FormaNaTela>(lista: S[], total: number): S[] {
  if (!podeDividir(lista, total)) return lista;
  return [{ ...lista[0], valor: valorNoCampo(Math.floor(total / 2)), auto: false }];
}
