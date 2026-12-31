// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { configModelo, MODELOS_PADRAO } from '@/lib/assistente/cloudflare';
import { nivelDaPergunta, perguntarModelo, type AvancoPergunta } from '@/lib/assistente/modelo';
import { lerNota } from '@/lib/assistente/nota';
import type { NotaLida } from '@shared/assistente/nota';

const CFG = { conta: 'conta-teste', chave: 'chave-teste', modelos: { simples: ['m-simples', 'r-simples'], avancado: ['m-avancado', 'r-avancado'], imagem: ['m-imagem', 'r-imagem'] } };
const HOJE = '2026-12-30';
const json = (corpo: unknown, status: number) => new Response(JSON.stringify(corpo), { status });

/** Resposta em streaming; corta os bytes em pedaços pequenos, como a rede faz. */
function fluxo(eventos: unknown[], { fim = true, pedaco = 7 } = {}): Response {
  const bytes = new TextEncoder().encode(eventos.map(e => `data: ${JSON.stringify(e)}\r\n\r\n`).join('') + (fim ? 'data: [DONE]\n\n' : ''));
  return new Response(new ReadableStream({
    start(c) {
      for (let i = 0; i < bytes.length; i += pedaco) c.enqueue(bytes.slice(i, i + pedaco));
      c.close();
    },
  }), { headers: { 'content-type': 'text/event-stream' } });
}
/** Chamada de função com os argumentos divididos em partes de 5 letras. */
function chamada(args: string, name = 'pedido') {
  const partes = args.match(/[\s\S]{1,5}/g) ?? [];
  return [
    { choices: [{ delta: { tool_calls: [{ index: 0, function: { name, arguments: '' } }] } }] },
    ...partes.map(p => ({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: p } }] } }] })),
    { choices: [{ delta: {}, finish_reason: 'tool_calls' }] },
    { choices: [], usage: { prompt_tokens: 900, completion_tokens: 80 } },
  ];
}
const corpo = (buscar: ReturnType<typeof vi.fn<typeof fetch>>, i = 0) => JSON.parse(String(buscar.mock.calls[i][1]?.body));

describe('nivelDaPergunta', () => {
  it.each(['Quanto faturei esse mês?', 'clientes que sumiram', 'Como reabro uma comanda?', 'qual serviço mais vende'])(
    'simples: %s', p => expect(nivelDaPergunta(p, false)).toBe('simples'));
  it.each(['Por que o lucro mudou?', 'pq sobrou menos', 'E se a comissão da Beatriz for 45%?', 'simula comissao da ana em 37,5%',
    'lucro de 1 a 15 de novembro', 'faturamento da semana passada', 'x'.repeat(121)])(
    'avançado: %s', p => expect(nivelDaPergunta(p, false)).toBe('avancado'));
  it('continuação da conversa é sempre avançada', () => expect(nivelDaPergunta('e por serviço?', true)).toBe('avancado'));
});

describe('perguntarModelo', () => {
  const perguntar = (respostas: (() => Response)[], pergunta = 'Quanto faturei?', extra: Partial<Parameters<typeof perguntarModelo>[0]> = {}) => {
    let vez = 0;
    const buscar = vi.fn<typeof fetch>(async () => respostas[Math.min(vez++, respostas.length - 1)]());
    const avancos: AvancoPergunta[] = [];
    return { buscar, avancos, resposta: perguntarModelo({ pergunta, anterior: null, hoje: HOJE, ...extra }, CFG, { buscar, aoAvancar: a => avancos.push(a) }) };
  };

  it('pergunta simples usa o modelo simples, em streaming, e avisa o tipo antes do fim', async () => {
    const t = perguntar([() => fluxo(chamada('{"tipo":"resumo","indicador":"faturamento"}'))]);
    expect(await t.resposta).toEqual({
      ok: true, pedido: { tipo: 'resumo', indicador: 'faturamento', periodo: { chave: 'mes' } },
      usos: [{ modelo: 'm-simples', entrada: 900, saida: 80 }],
    });
    expect(t.avancos).toEqual([{ fase: 'lendo', nivel: 'simples' }, { fase: 'tipo', tipo: 'resumo' }]);
    expect(corpo(t.buscar)).toMatchObject({ model: 'm-simples', stream: true });
  });

  it('pergunta avançada vai direto ao modelo avançado', async () => {
    const t = perguntar([() => fluxo(chamada('{"tipo":"explicar_lucro"}'))], 'Por que o lucro mudou?');
    expect(await t.resposta).toMatchObject({ ok: true, usos: [{ modelo: 'm-avancado' }] });
    expect(corpo(t.buscar)).toMatchObject({ model: 'm-avancado', stream: true });
  });

  it('se o simples não entender, o avançado tenta uma vez e o uso soma os dois', async () => {
    const t = perguntar([() => fluxo(chamada('{"tipo":"inventado"}')), () => fluxo(chamada('{"tipo":"margem_servicos"}'))]);
    expect(await t.resposta).toMatchObject({ ok: true, pedido: { tipo: 'margem_servicos' }, usos: [{ modelo: 'm-simples' }, { modelo: 'm-avancado' }] });
    expect(t.avancos.filter(a => a.fase === 'lendo')).toEqual([{ fase: 'lendo', nivel: 'simples' }, { fase: 'lendo', nivel: 'avancado' }]);
    expect(t.buscar).toHaveBeenCalledTimes(2);
  });

  it('envia só a instrução, o pedido anterior e a pergunta cortada em 500 caracteres', async () => {
    const t = perguntar([() => fluxo(chamada('{"tipo":"fora"}'))], 'x'.repeat(600), { anterior: { tipo: 'clientes_ausentes' } });
    await t.resposta;
    expect(corpo(t.buscar).messages).toHaveLength(2);
    expect(corpo(t.buscar).messages[1].content).toBe(`Pedido anterior: {"tipo":"clientes_ausentes"}\nPergunta: ${'x'.repeat(500)}`);
  });

  it.each([
    ['texto solto', [{ choices: [{ delta: { content: 'Oi' }, finish_reason: 'stop' }] }]],
    ['JSON quebrado', chamada('{"tipo":')],
    ['outra função', chamada('{"tipo":"fora"}', 'apagar')],
    ['duas funções', [...chamada('{"tipo":"fora"}'), { choices: [{ delta: { tool_calls: [{ index: 1, function: { name: 'pedido', arguments: '{}' } }] } }] }]],
  ])('não entendeu: %s', async (_, eventos) => {
    const t = perguntar([() => fluxo(eventos)], 'Por que o lucro mudou?');
    expect(await t.resposta).toMatchObject({ ok: true, pedido: null });
    expect(t.buscar).toHaveBeenCalledTimes(1);
  });

  const ocupado = () => json({ errors: [{ code: 3040 }] }, 429);
  it.each<[string, () => Response]>([
    ['serviço ocupado', ocupado],
    ['modelo retirado', () => json({ errors: [{ code: 5028 }] }, 410)],
    ['rede', () => { throw new Error('rede'); }],
    ['streaming interrompido', () => fluxo(chamada('{"tipo":"fora"}').slice(0, 3), { fim: false })],
    ['erro no meio do streaming', () => fluxo([{ error: { message: 'x' } }])],
  ])('usa o reserva: %s', async (_, r) => {
    const t = perguntar([r, () => fluxo(chamada('{"tipo":"explicar_lucro"}'))], 'Por que o lucro mudou?');
    expect(await t.resposta).toMatchObject({ ok: true, pedido: { tipo: 'explicar_lucro' }, usos: [{ modelo: 'r-avancado' }] });
    expect(t.avancos).toContainEqual({ fase: 'reserva' });
    expect(t.avancos.at(-1)).toEqual({ fase: 'tipo', tipo: 'explicar_lucro' });
  });

  it('principal e reserva fora do ar: avisa, sem insistir', async () => {
    const t = perguntar([ocupado], 'Por que o lucro mudou?');
    expect(await t.resposta).toEqual({ ok: false, motivo: 'indisponivel' });
    expect(t.buscar).toHaveBeenCalledTimes(2);
  });

  it.each<[string, () => Response, 'cota' | 'indisponivel']>([
    ['cota do dia', () => json({ errors: [{ code: 3036 }] }, 429), 'cota'],
    ['chave recusada', () => json({}, 401), 'indisponivel'],
  ])('não chama o reserva quando ele falharia igual: %s', async (_, r, motivo) => {
    const t = perguntar([r]);
    expect(await t.resposta).toEqual({ ok: false, motivo });
    expect(t.buscar).toHaveBeenCalledTimes(1);
  });

  it('não volta a um modelo que já falhou na mesma pergunta', async () => {
    const buscar = vi.fn<typeof fetch>(async (_, o) => {
      const modelo = JSON.parse(String(o?.body)).model;
      return modelo === 'b' ? fluxo(chamada('{"tipo":"inventado"}')) : ocupado();
    });
    const cfg = { ...CFG, modelos: { ...CFG.modelos, simples: ['a', 'b'], avancado: ['c', 'a'] } };
    expect(await perguntarModelo({ pergunta: 'Quanto faturei?', anterior: null, hoje: HOJE }, cfg, { buscar })).toMatchObject({ ok: true, pedido: null, usos: [{ modelo: 'b' }] });
    expect(buscar.mock.calls.map(c => JSON.parse(String(c[1]?.body)).model)).toEqual(['a', 'b', 'c']);
  });

  it('para quando a pessoa cancela', async () => {
    const c = new AbortController();
    c.abort();
    const buscar = vi.fn<typeof fetch>(async (_, o) => { o?.signal?.throwIfAborted(); return fluxo([]); });
    expect(await perguntarModelo({ pergunta: 'Quanto faturei?', anterior: null, hoje: HOJE }, CFG, { buscar, sinal: c.signal })).toEqual({ ok: false, motivo: 'indisponivel' });
    expect(buscar).toHaveBeenCalledTimes(1);
  });
});

describe('lerNota', () => {
  const FOTO = 'data:image/jpeg;base64,AAAA';
  const NOTA = '{"fornecedor":"Casa Modelo","data":"2026-12-16","itens":[{"descricao":"PAD GEL C/10","quantidade":1,"valor":28},{"descricao":"LUVA \\"P\\" {CX}","quantidade":2,"valor":64.9}],"total":92.9}';

  it('usa o modelo de imagem e mostra cada item assim que chega', async () => {
    const buscar = vi.fn<typeof fetch>(async () => fluxo(chamada(NOTA, 'nota')));
    const vistos: NotaLida['itens'][] = [];
    const r = await lerNota({ imagem: FOTO, hoje: HOJE }, CFG, { buscar, aoAvancar: i => vistos.push(i) });
    expect(r).toMatchObject({ ok: true, nota: { fornecedor: 'Casa Modelo', data: '2026-12-16', total: 92.9 }, usos: [{ modelo: 'm-imagem' }] });
    expect(vistos.map(v => v.length)).toEqual([1, 2]);
    expect(vistos[1][1].descricao).toBe('LUVA "P" {CX}');
    expect(corpo(buscar)).toMatchObject({ model: 'm-imagem', stream: true });
    expect(corpo(buscar).messages[1].content[1]).toEqual({ type: 'image_url', image_url: { url: FOTO } });
  });

  it('no reserva, recomeça a lista de itens', async () => {
    const cortada = () => fluxo(chamada(NOTA, 'nota').slice(0, -2), { fim: false });
    const buscar = vi.fn<typeof fetch>().mockImplementationOnce(async () => cortada()).mockImplementationOnce(async () => fluxo(chamada(NOTA, 'nota')));
    const vistos: number[] = [];
    expect(await lerNota({ imagem: FOTO, hoje: HOJE }, CFG, { buscar, aoAvancar: i => vistos.push(i.length) })).toMatchObject({ ok: true, usos: [{ modelo: 'r-imagem' }] });
    expect(vistos).toEqual([1, 2, 0, 1, 2]);
  });

  it.each(['https://site.com/foto.jpg', 'data:image/svg+xml;base64,AAAA', 'data:image/png;base64,', `data:image/png;base64,${'A'.repeat(4_200_000)}`])(
    'recusa imagem inválida sem gastar cota', async imagem => {
      const buscar = vi.fn<typeof fetch>();
      expect(await lerNota({ imagem, hoje: HOJE }, CFG, { buscar })).toEqual({ ok: false, motivo: 'imagem' });
      expect(buscar).not.toHaveBeenCalled();
    });
});

describe('configModelo', () => {
  const base = { CLOUDFLARE_ACCOUNT_ID: 'a', CLOUDFLARE_AI_TOKEN: 'b' };
  it('exige conta e chave; os modelos têm padrão', () => {
    expect(configModelo({ CLOUDFLARE_ACCOUNT_ID: 'a' })).toBeNull();
    expect(configModelo(base)).toEqual({ conta: 'a', chave: 'b', modelos: MODELOS_PADRAO });
  });
  it('cada modelo pode ser trocado sozinho', () => {
    expect(configModelo({ ...base, ASSISTENTE_MODELO_IMAGEM: 'x, y' })?.modelos).toEqual({ ...MODELOS_PADRAO, imagem: ['x', 'y'] });
  });
});
