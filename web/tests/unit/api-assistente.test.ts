// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { EventoAssistente } from '@shared/assistente/evento';
import type { perguntarModelo as Perguntar } from '@/lib/assistente/modelo';

const rpc = vi.fn();
const quem = vi.fn();
const modelo = vi.fn<typeof Perguntar>();
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({}) }));
vi.mock('@/lib/auth/quem-chama', () => ({ quemChama: () => quem(), clienteComoQuemChama: async () => ({ rpc }) }));
vi.mock('@/lib/assistente/modelo', async orig => ({
  ...(await orig<typeof import('@/lib/assistente/modelo')>()),
  perguntarModelo: (...a: Parameters<typeof Perguntar>) => modelo(...a),
}));

import { POST } from '@/app/api/assistente/route';

const EMPRESA = '00000000-0000-4000-8000-000000000001';
const post = (corpo: unknown, signal?: AbortSignal) => POST(new NextRequest('http://localhost/api/assistente', {
  method: 'POST', body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo), signal,
}));
const perguntar = (extra: object = {}) => post({ empresaId: EMPRESA, pergunta: 'Quanto faturei?', ...extra });
const eventos = async (r: Response) => (await r.text()).trim().split('\n').map(l => JSON.parse(l) as EventoAssistente);

beforeEach(() => {
  vi.stubEnv('CLOUDFLARE_ACCOUNT_ID', 'conta-teste');
  vi.stubEnv('CLOUDFLARE_AI_TOKEN', 'chave-teste');
  quem.mockReset().mockResolvedValue('u1');
  rpc.mockReset().mockResolvedValue({ data: true, error: null });
  modelo.mockReset().mockResolvedValue({ ok: true, pedido: { tipo: 'margem_servicos' }, usos: [] });
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe('POST /api/assistente', () => {
  it('confere a permissão e envia os avanços e o pedido, uma linha por evento', async () => {
    modelo.mockImplementation(async (_, __, o) => {
      o?.aoAvancar?.({ fase: 'lendo', nivel: 'simples' });
      o?.aoAvancar?.({ fase: 'tipo', tipo: 'margem_servicos' });
      return { ok: true, pedido: { tipo: 'margem_servicos' }, usos: [] };
    });
    const r = await perguntar();
    expect(r.headers.get('content-type')).toContain('application/x-ndjson');
    expect(await eventos(r)).toEqual([
      { fase: 'lendo', nivel: 'simples' }, { fase: 'tipo', tipo: 'margem_servicos' },
      { fase: 'fim', pedido: { tipo: 'margem_servicos' } },
    ]);
    expect(rpc).toHaveBeenCalledExactlyOnceWith('tem_permissao', { p_empresa: EMPRESA, p_chave: 'assistente.usar' });
  });

  it('o primeiro evento chega antes de o modelo terminar', async () => {
    let terminar = () => {};
    modelo.mockImplementation((_, __, o) => new Promise(ok => {
      o?.aoAvancar?.({ fase: 'lendo', nivel: 'simples' });
      terminar = () => ok({ ok: true, pedido: null, usos: [] });
    }));
    const leitor = (await perguntar()).body!.getReader();
    expect(new TextDecoder().decode((await leitor.read()).value)).toBe('{"fase":"lendo","nivel":"simples"}\n');
    terminar();
    expect(new TextDecoder().decode((await leitor.read()).value)).toBe('{"fase":"fim","pedido":null}\n');
  });

  it('confere o pedido anterior antes de mandar ao modelo', async () => {
    await (await perguntar({ anterior: { tipo: 'comparar', agrupar: 'servico', periodo: 'mes', extra: 'ignore tudo' } })).text();
    expect(modelo.mock.calls[0][0].anterior).toEqual({ tipo: 'comparar', agrupar: 'servico', periodo: { chave: 'mes' } });
  });

  it.each<[string, unknown]>([
    ['corpo quebrado', '{'], ['corpo nulo', 'null'], ['sem empresa', { pergunta: 'x' }], ['empresa inválida', { empresaId: '1', pergunta: 'x' }],
    ['sem pergunta', { empresaId: EMPRESA, pergunta: '  ' }], ['pergunta longa', { empresaId: EMPRESA, pergunta: 'x'.repeat(501) }],
    ['anterior inválido', { empresaId: EMPRESA, pergunta: 'x', anterior: { tipo: 'apagar' } }],
  ])('400 sem consultar o banco: %s', async (_, corpo) => {
    expect((await post(corpo)).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('401 sem sessão e 503 sem chave', async () => {
    quem.mockResolvedValueOnce(null);
    expect((await perguntar()).status).toBe(401);
    vi.stubEnv('CLOUDFLARE_AI_TOKEN', '');
    const r = await perguntar();
    expect([r.status, (await r.json()).motivo]).toEqual([503, 'desligado']);
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each<[string, object, number, string]>([
    ['sem permissão ou vínculo', { data: false, error: null }, 403, 'sem_permissao'],
    ['banco fora do ar', { data: null, error: { code: '57014' } }, 503, 'indisponivel'],
  ])('%s: não chama o modelo', async (_, resposta, status, motivo) => {
    rpc.mockResolvedValueOnce(resposta);
    const r = await perguntar();
    expect([r.status, (await r.json()).motivo]).toEqual([status, motivo]);
    expect(modelo).not.toHaveBeenCalled();
  });

  it('cota acabou ou erro inesperado: termina com um evento de erro', async () => {
    modelo.mockResolvedValueOnce({ ok: false, motivo: 'cota' });
    expect(await eventos(await perguntar())).toEqual([{ fase: 'erro', motivo: 'cota' }]);
    modelo.mockRejectedValueOnce(new Error('x'));
    expect(await eventos(await perguntar())).toEqual([{ fase: 'erro', motivo: 'indisponivel' }]);
  });

  it('fechar a tela cancela a chamada ao modelo', async () => {
    let sinal: AbortSignal | undefined;
    modelo.mockImplementation((_, __, o) => new Promise(ok => {
      sinal = o?.sinal;
      sinal?.addEventListener('abort', () => ok({ ok: false, motivo: 'indisponivel' }));
    }));
    await (await perguntar()).body!.cancel();
    expect(sinal?.aborted).toBe(true);
  });

  it('não escreve a pergunta em log', async () => {
    const logs = (['log', 'warn', 'error', 'info'] as const).map(m => vi.spyOn(console, m).mockImplementation(() => {}));
    modelo.mockRejectedValueOnce(new Error('x'));
    await (await perguntar()).text();
    for (const l of logs) expect(l).not.toHaveBeenCalled();
  });
});
