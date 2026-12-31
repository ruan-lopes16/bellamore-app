import { afterEach, describe, expect, it, vi } from 'vitest';
import { enviarPergunta } from '@/lib/assistente/perguntar';
import { MENSAGEM_ASSISTENTE } from '@shared/assistente/evento';

const corpo = { empresaId: 'e1', pergunta: 'lucro de março', anterior: null };
const fluxo = (...partes: (string | Uint8Array)[]) => new Response(new ReadableStream({
  start(c) { for (const p of partes) c.enqueue(typeof p === 'string' ? new TextEncoder().encode(p) : p); c.close(); },
}));
const responder = (r: Response | Error) => vi.stubGlobal('fetch', vi.fn(() => (r instanceof Error ? Promise.reject(r) : Promise.resolve(r))));
const enviar = (aviso = vi.fn(), sinal = new AbortController().signal) => enviarPergunta(corpo, sinal, aviso);
afterEach(() => vi.unstubAllGlobals());

describe('leitura da resposta em partes', () => {
  it('junta linha cortada no meio e avisa o tipo antes do fim', async () => {
    const aviso = vi.fn();
    responder(fluxo('{"fase":"lendo","nivel":"simples"}\n{"fase":"ti', 'po","tipo":"resumo"}\n', '{"fase":"fim","pedido":{"tipo":"margem_servicos"}}\n'));
    expect(await enviar(aviso)).toEqual({ ok: true, pedido: { tipo: 'margem_servicos' } });
    expect(aviso.mock.calls).toEqual([['resumo']]);
  });
  it('acento cortado entre dois pedaços não quebra', async () => {
    const b = new TextEncoder().encode('{"fase":"fim","pedido":{"tipo":"simular_comissao","pessoa":"Inês"}}\n');
    const i = b.indexOf(0xc3) + 1;
    responder(fluxo(b.slice(0, i), b.slice(i)));
    expect(await enviar()).toMatchObject({ pedido: { pessoa: 'Inês' } });
  });
  it('a reserva apaga o tipo já mostrado', async () => {
    const aviso = vi.fn();
    responder(fluxo('{"fase":"tipo","tipo":"resumo"}\n{"fase":"reserva"}\n{"fase":"fim","pedido":null}'));
    expect(await enviar(aviso)).toEqual({ ok: true, pedido: null });
    expect(aviso.mock.calls).toEqual([['resumo'], [null]]);
  });
  it('conexão que cai no meio é erro, nunca "não entendi"', async () => {
    responder(fluxo('{"fase":"lendo","nivel":"simples"}\n'));
    expect(await enviar()).toMatchObject({ ok: false, motivo: 'indisponivel' });
  });
  it('cota esgotada usa o texto combinado, no começo ou no meio', async () => {
    responder(Response.json({ error: 'x', motivo: 'cota' }, { status: 429 }));
    expect(await enviar()).toMatchObject({ ok: false, motivo: 'cota', texto: MENSAGEM_ASSISTENTE.cota });
    responder(fluxo('{"fase":"erro","motivo":"cota"}\n'));
    expect(await enviar()).toMatchObject({ ok: false, motivo: 'cota' });
  });
  it('erro sem motivo mostra a mensagem do servidor', async () => {
    responder(Response.json({ error: 'Sessão expirada. Entre de novo.' }, { status: 401 }));
    expect(await enviar()).toEqual({ ok: false, texto: 'Sessão expirada. Entre de novo.' });
  });
  it('sem internet dá erro; cancelada é rejeitada', async () => {
    responder(new TypeError('Failed to fetch'));
    expect(await enviar()).toMatchObject({ ok: false, motivo: 'indisponivel' });
    const c = new AbortController(); c.abort();
    responder(new DOMException('x', 'AbortError'));
    await expect(enviar(vi.fn(), c.signal)).rejects.toThrow();
  });
});
