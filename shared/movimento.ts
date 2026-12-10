/**
 * Movimento único do Bellamore (web desktop, PWA e app). Direção "folhear o fichário"
 * (2026-12-09): cada animação explica algo que mudou; nada se mexe só para enfeitar.
 *
 * O web espelha estes números em variáveis CSS (`web/app/globals.css`, `--bm-dur-*` e
 * `--bm-curva-*`); o teste `movimento-paridade.test.ts` trava as duas fontes juntas.
 * O app lê daqui direto (`mobile/lib/movimento.ts`).
 */

/** Durações em milissegundos. Saídas são mais rápidas que entradas. */
export const DURACAO = {
  /** Resposta ao toque (botão, interruptor). */
  resposta: 120,
  /** Mudança de estado (cor de status, olho de privacidade, check). */
  estado: 200,
  /** Troca de tela ou de setor. */
  tela: 260,
  /** Gaveta que sobe do rodapé. */
  gaveta: 320,
  /** Saída de tela, gaveta, aviso ou linha. */
  saida: 180,
  /** Traço do check ao concluir. */
  check: 320,
  /** Tempo que o aviso fica na tela. */
  aviso: 2400,
} as const;

/** Curvas como cubic-bezier (x1, y1, x2, y2). Nenhuma passa do alvo (sem quique). */
export const CURVA = {
  /** Chegada confiante: desacelera até parar. */
  chegada: [0.16, 1, 0.3, 1],
  /** Gaveta: mola curta, sem quique. */
  gaveta: [0.32, 0.72, 0, 1],
  /** Saída: acelera para fora. */
  saida: [0.4, 0, 1, 1],
} as const;

/** Deslocamento de entrada em pixels (telas, linhas, avisos). */
export const DESLOCAMENTO = 8;

/** Entrada item a item: passo por item e teto do atraso total. */
export const LISTA = { passo: 30, atrasoMaximo: 180 } as const;

/** Atraso de entrada do item `i` de uma lista, com teto (a lista nunca faz esperar). */
export function atrasoLista(i: number): number {
  if (!Number.isFinite(i) || i <= 0) return 0;
  return Math.min(Math.round(i) * LISTA.passo, LISTA.atrasoMaximo);
}

/** Atraso já existente limitado ao teto da lista (para entradas escalonadas fixas). */
export function limitarAtraso(ms: number): number {
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return Math.min(ms, LISTA.atrasoMaximo);
}

/** `cubic-bezier(...)` para CSS. */
export function curvaCss(curva: readonly number[]): string {
  return `cubic-bezier(${curva.join(', ')})`;
}

/**
 * Sentido da troca de tela: 1 quando o destino vem depois no menu, -1 quando vem antes,
 * 0 quando não dá para saber (rota fora do menu ou mesma posição).
 */
export function sentidoTroca(ordem: readonly string[], de: string | null, para: string): -1 | 0 | 1 {
  if (!de) return 0;
  const a = ordem.findIndex(h => de === h || de.startsWith(h + '/'));
  const b = ordem.findIndex(h => para === h || para.startsWith(h + '/'));
  if (a < 0 || b < 0 || a === b) return 0;
  return b > a ? 1 : -1;
}
