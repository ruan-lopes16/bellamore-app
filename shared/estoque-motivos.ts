/**
 * Motivos da saída de estoque (web e app) e as contas por motivo da aba Dinheiro.
 * As chaves (menos `venda`) são as do CHECK de `estoque_movimentos.motivo_tipo` (migration 112).
 */

/** Grupo do motivo: o que a pessoa toca em "Usei" (`uso`) ou "Perdi ou venceu" (`perda`). */
export type GrupoMotivo = 'venda' | 'uso' | 'perda' | 'outros';

export type MotivoSaida =
  | 'venda' | 'atendimento' | 'limpeza' | 'teste' | 'uso_pessoal' | 'brinde'
  | 'vencido' | 'quebrado' | 'sumiu' | 'devolucao' | 'outro';

/**
 * Lista na ordem da tela. `venda` não baixa estoque daqui: leva para Vendas, que recebe o pagamento
 * e baixa o produto (uma saída avulsa ficaria fora do faturamento).
 */
export const MOTIVOS_SAIDA: { key: MotivoSaida; rotulo: string; grupo: GrupoMotivo }[] = [
  { key: 'venda', rotulo: 'Vendi', grupo: 'venda' },
  { key: 'atendimento', rotulo: 'Material de atendimento', grupo: 'uso' },
  { key: 'limpeza', rotulo: 'Limpeza e higiene', grupo: 'uso' },
  { key: 'teste', rotulo: 'Teste, treino ou curso', grupo: 'uso' },
  { key: 'uso_pessoal', rotulo: 'Uso pessoal ou da equipe', grupo: 'uso' },
  { key: 'brinde', rotulo: 'Brinde ou cortesia', grupo: 'uso' },
  { key: 'vencido', rotulo: 'Venceu', grupo: 'perda' },
  { key: 'quebrado', rotulo: 'Quebrou ou estragou', grupo: 'perda' },
  { key: 'sumiu', rotulo: 'Sumiu', grupo: 'perda' },
  { key: 'devolucao', rotulo: 'Devolvi ao fornecedor', grupo: 'outros' },
  { key: 'outro', rotulo: 'Outro motivo', grupo: 'outros' },
];

/** Títulos dos grupos na janela de saída. */
export const GRUPOS_MOTIVO: { key: GrupoMotivo; rotulo: string }[] = [
  { key: 'venda', rotulo: 'Venda' },
  { key: 'uso', rotulo: 'Usei' },
  { key: 'perda', rotulo: 'Perdi ou venceu' },
  { key: 'outros', rotulo: 'Outros' },
];

const ROTULOS = Object.fromEntries(MOTIVOS_SAIDA.map(m => [m.key, m.rotulo])) as Record<string, string>;

/** Rótulo do motivo; chave desconhecida volta como veio. */
export function rotuloMotivoSaida(chave: string): string {
  return ROTULOS[chave] ?? chave;
}

/**
 * Texto gravado em `motivo`: rótulo + detalhe ("Limpeza e higiene — sala 2"). Fica legível também em
 * telas antigas e na exportação. Em "Outro motivo", só o detalhe.
 */
export function textoMotivo(chave: MotivoSaida, detalhe: string): string {
  const d = detalhe.trim();
  if (chave === 'outro') return d;
  return d ? `${rotuloMotivoSaida(chave)} — ${d}` : rotuloMotivoSaida(chave);
}

/** O que impede a saída: motivo não escolhido, venda (vai por Vendas) ou "outro" sem texto. */
export function erroMotivoSaida(chave: MotivoSaida | null, detalhe: string): string | null {
  if (!chave) return 'Escolha o motivo da saída.';
  if (chave === 'venda') return 'Registre a venda em Vendas, para entrar no faturamento.';
  if (chave === 'outro' && !detalhe.trim()) return 'Escreva o motivo da saída.';
  return null;
}

export type MovimentoParaMotivo = {
  tipo: string; quantidade: number; motivo?: string | null; motivo_tipo?: string | null; valor_custo?: number | null;
  agendamento_id?: string | null; comanda_id?: string | null; produto?: { preco_custo?: number | null } | null;
};

/**
 * Destino da saída. Sem `motivo_tipo`, a baixa da comanda e da venda avulsa é `venda` (as duas gravam
 * o texto delas); saída antiga de texto livre fica em `sem_motivo`.
 */
export function motivoDaSaida(m: MovimentoParaMotivo): MotivoSaida | 'sem_motivo' {
  if (m.motivo_tipo) return m.motivo_tipo in ROTULOS ? (m.motivo_tipo as MotivoSaida) : 'outro';
  if (m.comanda_id || m.agendamento_id || /^(Venda avulsa$|Produto via comanda)/.test(m.motivo ?? '')) return 'venda';
  return 'sem_motivo';
}

/** Filtros de Movimentações: pelo tipo ou por para onde a saída foi (os mesmos botões de Hoje). */
export type FiltroMovimento = 'todos' | 'entrada' | 'saida' | 'venda' | 'uso' | 'perda';

/** O movimento aparece neste filtro? Saída sem motivo, devolução e "outro" só aparecem em Saídas. */
export function movimentoNoFiltro(m: MovimentoParaMotivo, filtro: FiltroMovimento): boolean {
  if (filtro === 'todos') return true;
  if (filtro === 'entrada' || filtro === 'saida') return m.tipo === filtro;
  if (m.tipo !== 'saida') return false;
  const motivo = motivoDaSaida(m);
  return MOTIVOS_SAIDA.some(x => x.key === motivo && x.grupo === filtro);
}

/** Custo do movimento: o gravado na hora; antes da 112, quantidade × custo atual do produto. */
export function custoDoMovimento(m: MovimentoParaMotivo): number {
  const v = m.valor_custo ?? m.quantidade * (Number(m.produto?.preco_custo) || 0);
  return Math.round(Number(v) * 100) / 100;
}

export type LinhaMotivo = { key: MotivoSaida | 'sem_motivo'; rotulo: string; grupo: GrupoMotivo; saidas: number; custo: number };

/** Saídas do período somadas por motivo, da mais cara para a mais barata. */
export function resumoPorMotivo(ms: MovimentoParaMotivo[]): LinhaMotivo[] {
  const mapa = new Map<string, LinhaMotivo>();
  for (const m of ms) {
    if (m.tipo !== 'saida') continue;
    const key = motivoDaSaida(m);
    const linha = mapa.get(key) ?? {
      key, saidas: 0, custo: 0,
      rotulo: key === 'sem_motivo' ? 'Sem motivo escolhido' : key === 'venda' ? 'Produtos vendidos' : rotuloMotivoSaida(key),
      grupo: MOTIVOS_SAIDA.find(x => x.key === key)?.grupo ?? 'outros',
    };
    linha.saidas += 1;
    linha.custo = Math.round((linha.custo + custoDoMovimento(m)) * 100) / 100;
    mapa.set(key, linha);
  }
  return [...mapa.values()].sort((a, b) => b.custo - a.custo || a.rotulo.localeCompare(b.rotulo, 'pt-BR'));
}
