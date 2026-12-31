import { NextRequest, NextResponse } from 'next/server';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { validarPedido, type Pedido } from '@shared/assistente/pedido';
import { MENSAGEM_ASSISTENTE, type EventoAssistente, type MotivoAssistente } from '@shared/assistente/evento';
import { hojeBRT } from '@shared/periodos';
import { clienteComoQuemChama, quemChama } from '@/lib/auth/quem-chama';
import { configModelo } from '@/lib/assistente/cloudflare';
import { perguntarModelo, TAMANHO_MAXIMO_PERGUNTA } from '@/lib/assistente/modelo';

/** No pior caso são três tentativas de 12 s. */
export const maxDuration = 60;

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const STATUS: Record<MotivoAssistente, number> = { cota: 429, indisponivel: 503, desligado: 503, sem_permissao: 403 };

const recusar = (motivo: MotivoAssistente) =>
  NextResponse.json({ error: MENSAGEM_ASSISTENTE[motivo], motivo }, { status: STATUS[motivo] });
const invalido = (error: string) => NextResponse.json({ error }, { status: 400 });

/** Cliente do banco agindo como a pessoa logada, ou `null` sem sessão válida. */
async function entrar(req: NextRequest): Promise<SupabaseClient | null> {
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  return (await quemChama(req, admin)) ? clienteComoQuemChama(req) : null;
}

/**
 * Pergunta digitada → pedido conferido, em streaming (uma linha JSON por evento, ver EventoAssistente).
 * Corpo: `{ empresaId, pergunta, anterior? }`, com `anterior` no formato de `pedidoEmCampos`.
 * A pergunta e a resposta não são gravadas nem registradas em log.
 */
export async function POST(req: NextRequest) {
  const corpo = await req.json().catch(() => null) as { empresaId?: unknown; pergunta?: unknown; anterior?: unknown } | null;
  if (typeof corpo?.empresaId !== 'string' || !UUID.test(corpo.empresaId)) return invalido('Empresa não informada.');
  const pergunta = typeof corpo.pergunta === 'string' ? corpo.pergunta.trim() : '';
  if (!pergunta) return invalido('Escreva uma pergunta.');
  if (pergunta.length > TAMANHO_MAXIMO_PERGUNTA) return invalido(`Escreva até ${TAMANHO_MAXIMO_PERGUNTA} letras.`);
  const hoje = hojeBRT();
  let anterior: Pedido | null = null;
  if (corpo.anterior !== undefined && corpo.anterior !== null) {
    anterior = validarPedido(corpo.anterior, hoje);
    if (!anterior) return invalido('Comece uma nova conversa.');
  }

  const db = await entrar(req);
  if (!db) return NextResponse.json({ error: 'Sessão expirada. Entre de novo.' }, { status: 401 });
  const cfg = configModelo(process.env);
  if (!cfg) return recusar('desligado');
  // O banco confere vínculo ativo e permissão (migration 119).
  const { data: permitido, error } = await db.rpc('tem_permissao', { p_empresa: corpo.empresaId, p_chave: 'assistente.usar' });
  if (error) return recusar('indisponivel');
  if (permitido !== true) return recusar('sem_permissao');

  const cancelar = new AbortController();
  const sinal = AbortSignal.any([req.signal, cancelar.signal]);
  const codificador = new TextEncoder();
  const fluxo = new ReadableStream<Uint8Array>({
    async start(saida) {
      const enviar = (e: EventoAssistente) => {
        if (!sinal.aborted) saida.enqueue(codificador.encode(`${JSON.stringify(e)}\n`));
      };
      const r = await perguntarModelo({ pergunta, anterior, hoje }, cfg, { sinal, aoAvancar: enviar })
        .catch(() => ({ ok: false, motivo: 'indisponivel' }) as const);
      enviar(r.ok ? { fase: 'fim', pedido: r.pedido } : { fase: 'erro', motivo: r.motivo });
      if (!cancelar.signal.aborted) saida.close();
    },
    cancel() { cancelar.abort(); },
  });
  return new Response(fluxo, {
    headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store, no-transform' },
  });
}
