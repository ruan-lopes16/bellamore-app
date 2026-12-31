/** Lado da tela: envia a pergunta à rota e lê a resposta linha a linha, enquanto ela chega. */
import { MENSAGEM_ASSISTENTE, type EventoAssistente, type MotivoAssistente } from '@shared/assistente/evento';
import type { Pedido, TipoPedido } from '@shared/assistente/pedido';

export type RespostaPergunta =
  | { ok: true; pedido: Pedido | null }
  | { ok: false; texto: string; motivo?: MotivoAssistente };

const falha = (motivo: MotivoAssistente): RespostaPergunta => ({ ok: false, motivo, texto: MENSAGEM_ASSISTENTE[motivo] });

/**
 * `aoSaberTipo` recebe o tipo assim que o modelo o escreve, ou `null` quando a reserva assume.
 * Se a pessoa cancelar, a promessa é rejeitada com `AbortError`.
 */
export async function enviarPergunta(
  corpo: { empresaId: string; pergunta: string; anterior: Record<string, string | number> | null },
  sinal: AbortSignal,
  aoSaberTipo: (tipo: TipoPedido | null) => void,
): Promise<RespostaPergunta> {
  try {
    const res = await fetch('/api/assistente', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo), signal: sinal,
    });
    if (!res.ok || !res.body) {
      const erro = await res.json().catch(() => null) as { error?: string; motivo?: MotivoAssistente } | null;
      return erro?.motivo ? falha(erro.motivo) : { ok: false, texto: erro?.error ?? MENSAGEM_ASSISTENTE.indisponivel };
    }
    const leitor = res.body.getReader();
    const texto = new TextDecoder();
    let resto = '';
    for (;;) {
      const { done, value } = await leitor.read();
      resto += done ? texto.decode() : texto.decode(value, { stream: true });
      const linhas = resto.split('\n');
      // A última parte pode ser uma linha pela metade.
      resto = done ? '' : linhas.pop()!;
      for (const linha of linhas) {
        if (!linha.trim()) continue;
        const e = JSON.parse(linha) as EventoAssistente;
        if (e.fase === 'tipo') aoSaberTipo(e.tipo);
        else if (e.fase === 'reserva') aoSaberTipo(null);
        else if (e.fase === 'erro') return falha(e.motivo);
        else if (e.fase === 'fim') return { ok: true, pedido: e.pedido };
      }
      // Acabou sem `fim` nem `erro`: a conexão caiu no meio.
      if (done) return falha('indisponivel');
    }
  } catch (e) {
    if (sinal.aborted) throw e;
    return { ok: false, motivo: 'indisponivel', texto: 'Não consegui responder agora. Confira a conexão.' };
  }
}
