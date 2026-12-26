/**
 * Regras da tela "Comprei" (web e app): validação, prévia das parcelas e do custo médio. Quem grava é
 * a função `registrar_compra_estoque` (migration 112); aqui só o que a tela mostra antes de enviar.
 */
import { parseValorBR } from './comanda-fechamento';
import { parseQuantidadeBR } from './estoque';
import { somarMeses, ultimoDiaDoMes } from './periodos';

/** Categoria de despesa das compras de estoque (a mesma chave do Financeiro e da migration 112). */
export const CATEGORIA_DESPESA_ESTOQUE = 'Produtos / Insumos';
export const MAX_PARCELAS_COMPRA = 24;

export type PagamentoCompra = 'pago' | 'depois' | 'parcelado' | 'registrada';

/** Opções de pagamento. `registrada` = a despesa já foi lançada no Financeiro: não lança de novo. */
export const PAGAMENTOS_COMPRA: { key: PagamentoCompra; rotulo: string; ajuda: string }[] = [
  { key: 'pago', rotulo: 'Já paguei', ajuda: 'Entra como despesa paga no dia da compra.' },
  { key: 'depois', rotulo: 'Pagar depois', ajuda: 'Fica em contas a pagar até você marcar como paga.' },
  { key: 'parcelado', rotulo: 'Parcelado', ajuda: 'Cada parcela vira uma conta a pagar no mês dela.' },
  { key: 'registrada', rotulo: 'Já lancei no Financeiro', ajuda: 'Só atualiza o estoque e o custo. Não cria outra despesa.' },
];

/** Linha da compra na tela: produto do cadastro (`produtoId`) ou novo (`nome`). Números como digitados. */
export type ItemCompraForm = {
  chave: string; produtoId: string; novo: boolean;
  nome: string; unidade: string; categoria: string; tipo: 'material' | 'venda';
  quantidade: string; valor: string;
};

export type FormCompra = {
  id: string; empresaId: string; data: string; fornecedor: string; pagamento: PagamentoCompra;
  /** 'AAAA-MM-DD' ou vazio. */
  vencimento: string; parcelas: string; itens: ItemCompraForm[];
};

export type PayloadCompra = {
  id: string; empresa_id: string; data: string; fornecedor: string; pagamento: PagamentoCompra;
  vencimento: string | null; parcelas: number;
  itens: ({ produto_id: string; quantidade: number; valor: number }
    | { nome: string; unidade: string; categoria: string; tipo: 'material' | 'venda'; quantidade: number; valor: number })[];
};

const centavos = (n: number) => Math.round(n * 100);

/** Linha vazia da compra. */
export function novoItemCompra(chave: string, produtoId = '', unidade = 'un'): ItemCompraForm {
  return { chave, produtoId, novo: false, nome: '', unidade, categoria: 'outros', tipo: 'material', quantidade: '', valor: '' };
}

/** Total pago (soma dos itens), sem erro de centavo. */
export function totalCompra(itens: { valor: string }[]): number {
  return itens.reduce((s, i) => s + centavos(parseValorBR(i.valor)), 0) / 100;
}

/** Custo médio depois da compra — a mesma conta da migration 112. `null` sem quantidade. */
export function custoMedioDepois(p: { estoque_atual: number; preco_custo: number }, quantidade: number, valor: number): number | null {
  if (!(quantidade > 0)) return null;
  const custo = p.estoque_atual > 0 && p.preco_custo > 0
    ? (p.estoque_atual * p.preco_custo + valor) / (p.estoque_atual + quantidade)
    : valor / quantidade;
  return Math.round(custo * 100) / 100;
}

/** Parcelas mensais: os centavos que sobram vão para a última; dia 31 cai no último dia do mês. */
export function parcelasCompra(total: number, n: number, vencimento: string): { numero: number; valor: number; vencimento: string }[] {
  if (!(total > 0) || !Number.isInteger(n) || n < 2 || n > MAX_PARCELAS_COMPRA || !/^\d{4}-\d{2}-\d{2}$/.test(vencimento)) return [];
  const tudo = centavos(total);
  const base = Math.floor(tudo / n);
  return Array.from({ length: n }, (_, i) => {
    const mes = somarMeses(vencimento.slice(0, 7), i);
    const dia = `${mes}-${vencimento.slice(8)}`;
    const fim = ultimoDiaDoMes(mes);
    return { numero: i + 1, valor: (i === n - 1 ? tudo - base * (n - 1) : base) / 100, vencimento: dia > fim ? fim : dia };
  });
}

/** Confere o formulário e monta o envio. As recusas são as mesmas do banco, na ordem da tela. */
export function montarCompra(f: FormCompra, hoje: string): { payload: PayloadCompra; erro: null } | { payload: null; erro: string } {
  const nao = (erro: string) => ({ payload: null, erro } as const);
  if (f.itens.length === 0) return nao('Coloque pelo menos um produto.');
  const vistos = new Set<string>();
  const itens: PayloadCompra['itens'] = [];
  for (const i of f.itens) {
    const nome = i.nome.trim();
    if (i.novo ? !nome : !i.produtoId) return nao(i.novo ? 'Informe o nome do produto novo.' : 'Escolha o produto em todas as linhas.');
    const chave = i.novo ? `novo:${nome.toLowerCase()}` : i.produtoId;
    if (vistos.has(chave)) return nao('Há um produto repetido. Junte as quantidades numa linha só.');
    vistos.add(chave);
    const quantidade = parseQuantidadeBR(i.quantidade);
    if (!(quantidade > 0)) return nao('Informe a quantidade de todos os produtos.');
    const valor = parseValorBR(i.valor);
    // Vazio não é zero: 0 (veio de brinde) precisa ser digitado, senão baratearia o custo sem querer.
    if (valor <= 0 && !/^(R\$)?\s*0+([.,]0*)?$/.test(i.valor.trim())) return nao('Informe quanto pagou em cada produto.');
    itens.push(i.novo
      ? { nome, unidade: i.unidade || 'un', categoria: i.categoria || 'outros', tipo: i.tipo, quantidade, valor }
      : { produto_id: i.produtoId, quantidade, valor });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.data)) return nao('Informe a data da compra.');
  if (f.data > hoje) return nao('A data da compra não pode ser no futuro.');
  const aPrazo = f.pagamento === 'depois' || f.pagamento === 'parcelado';
  if (aPrazo && !/^\d{4}-\d{2}-\d{2}$/.test(f.vencimento)) {
    return nao(f.pagamento === 'depois' ? 'Informe quando vai pagar.' : 'Informe o vencimento da 1ª parcela.');
  }
  if (aPrazo && f.vencimento < f.data) return nao('O vencimento não pode ser antes da compra.');
  const parcelas = f.pagamento === 'parcelado' ? Number(f.parcelas.trim()) : 1;
  if (f.pagamento === 'parcelado') {
    if (!Number.isInteger(parcelas) || parcelas < 2 || parcelas > MAX_PARCELAS_COMPRA) return nao(`O parcelamento vai de 2 a ${MAX_PARCELAS_COMPRA} vezes.`);
    if (centavos(totalCompra(f.itens)) < parcelas) return nao('Valor pequeno demais para parcelar.');
  }
  return {
    erro: null,
    payload: {
      id: f.id, empresa_id: f.empresaId, data: f.data, fornecedor: f.fornecedor.trim(), pagamento: f.pagamento,
      vencimento: aPrazo ? f.vencimento : null, parcelas, itens,
    },
  };
}

/** Data digitada no app ('DD/MM/AAAA') → 'AAAA-MM-DD'; vazio se não existe no calendário. */
export function dataBRParaIso(texto: string): string {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto.trim());
  if (!m) return '';
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  const d = new Date(`${iso}T12:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso ? '' : iso;
}

/** Quanto comprar para sair do alerta: até o dobro do mínimo (arredonda para cima). */
export function sugestaoCompra(p: { estoque_atual: number; estoque_minimo: number }): number {
  return Math.max(1, Math.ceil(p.estoque_minimo * 2 - p.estoque_atual));
}
