// @vitest-environment node
/** Exportação de verdade, simulação refeita à parte, e a rede e a IA respondendo do pior jeito possível. */
import { describe, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { refazerSimulacao, responderPedido, type ContextoAssistente, type Relatorio } from '@shared/assistente/relatorios';
import { validarPedido, type Pedido } from '@shared/assistente/pedido';
import { validarNota, itensProntos } from '@shared/assistente/nota';
import { exportacaoDoRelatorio } from '@shared/exportacao/assistente';
import { linhasParaCelulas, nomeAbaPlanilha } from '@shared/exportacao/tipos';
import type { PermissoesUsuario } from '@shared/permissoes';
import { MODELOS_PADRAO } from '@/lib/assistente/cloudflare';
import { perguntarModelo } from '@/lib/assistente/modelo';
import { lerNota } from '@/lib/assistente/nota';
import { enviarPergunta } from '@/lib/assistente/perguntar';
import { bancoReal, centavos, diaBR, EQUIPE, estudio, HOJE, somar, sorteio, type Linha } from './fixtures/estudio-assistente';

const DONA: PermissoesUsuario = { isOwner: true, papel: null, chaves: [] };
const GESTORA: PermissoesUsuario = { isOwner: false, papel: 'gestor', chaves: ['assistente.usar', 'agenda.ver_equipe', 'clientes.ver'] as PermissoesUsuario['chaves'] };
const ctx = (permissoes: PermissoesUsuario, usuarioId = 'dona'): ContextoAssistente => ({ empresaId: 'emp', usuarioId, permissoes, hoje: HOJE });
const mes = { chave: 'mes_anterior' } as const;
const VOLTAS = process.env.BATERIA ? 3000 : 250;

async function relatorios(semente: number): Promise<Relatorio[]> {
  const e = estudio(semente);
  // Nomes difíceis: fórmula, acento, símbolo, aspas, muito longo.
  const nomes = ['=1+1', '+55 11', '@cmd', 'Ção "aspas" <b>', 'N'.repeat(140)];
  for (const a of e.agendamentos as unknown as { cliente_id: string; cliente: { nome: string } }[]) { const n = Number(a.cliente_id.slice(1)); if (n < 5) a.cliente.nome = nomes[n]; }
  const { db } = bancoReal(e as unknown as Record<string, Linha[]>);
  const pedidos: Pedido[] = [
    { tipo: 'resumo', indicador: 'geral', periodo: mes }, { tipo: 'resumo', indicador: 'lucro', periodo: mes }, { tipo: 'resumo', indicador: 'geral', periodo: mes, pessoa: 'Ana Souza' },
    ...(['profissional', 'servico', 'cliente', 'dia_semana', 'pagamento'] as const).map((agrupar): Pedido => ({ tipo: 'comparar', agrupar, periodo: mes })),
    { tipo: 'explicar_lucro', periodo: mes }, { tipo: 'simular_comissao', pessoa: 'Ana Souza', percentual: 45, periodo: mes }, { tipo: 'margem_servicos' }, { tipo: 'clientes_ausentes' },
  ];
  const saida: Relatorio[] = [];
  for (const [u, id] of [[DONA, 'dona'], [GESTORA, 'p2']] as const) for (const p of pedidos) {
    const r = await responderPedido(db, ctx(u, id), p);
    if (r.estado === 'pronto') saida.push(r.relatorio);
    else if (u.isOwner) throw new Error(`${JSON.stringify(p)} → ${r.estado}`);
  }
  return saida;
}

describe('exportação', () => {
  it('Excel aberto de volta traz os mesmos textos e números da tela, sem fórmula', async () => {
    const todos = await relatorios(21);
    expect(new Set(todos.map(r => r.tipo)).size).toBe(6);
    for (const r of todos) {
      const { definicao, linhas } = exportacaoDoRelatorio(r);
      const esperado = [definicao.colunas.map(c => c.cabecalho), ...linhasParaCelulas(definicao, linhas)];
      const livro = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(livro, XLSX.utils.aoa_to_sheet(esperado), nomeAbaPlanilha(definicao.titulo));
      const aba = Object.values(XLSX.read(XLSX.write(livro, { type: 'buffer', bookType: 'xlsx' }), { cellFormula: true }).Sheets)[0];
      const lido = XLSX.utils.sheet_to_json<(string | number)[]>(aba, { header: 1, defval: '' });
      expect(lido.map(l => l.filter(c => c !== '')), r.titulo).toEqual(esperado.map(l => l.filter(c => c !== '')));
      for (const [k, c] of Object.entries(aba)) if (!k.startsWith('!')) expect((c as XLSX.CellObject).f, k).toBeUndefined();
      expect(definicao.arquivo).toMatch(/^assistente-[a-z0-9-]+$/);
      expect(JSON.stringify(linhas)).not.toMatch(/NaN|undefined|Infinity|null/);
    }
  });

  it('PDF sai inteiro e só com letras que a fonte dele desenha', async () => {
    for (const r of await relatorios(22)) {
      const { definicao, linhas } = exportacaoDoRelatorio(r);
      const celulas = linhasParaCelulas(definicao, linhas).map(l => l.map(String));
      for (const t of [definicao.titulo, ...definicao.colunas.map(c => c.cabecalho), ...celulas.flat()]) {
        // Helvetica do jsPDF: Latin-1 mais a pontuação do Windows-1252.
        expect(t.replace(/[\u0020-\u007e\u00a0-\u00ff–—‘’“”•…€]/g, ''), `${definicao.titulo}: ${t}`).toBe('');
      }
      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      doc.text(definicao.titulo, 14, 18);
      autoTable(doc, { startY: 30, head: [definicao.colunas.map(c => c.cabecalho)], body: celulas });
      expect(doc.output('arraybuffer').byteLength).toBeGreaterThan(2000);
    }
  });
});

describe('simulação, lucro e margem refeitos à parte', () => {
  it.each([31, 32, 33])('estúdio %i', async semente => {
    const e = estudio(semente);
    const { db } = bancoReal(e as unknown as Record<string, Linha[]>);
    const lucro = await responderPedido(db, ctx(DONA), { tipo: 'explicar_lucro', periodo: mes });
    if (lucro.estado !== 'pronto' || lucro.relatorio.tipo !== 'explicar_lucro') throw new Error(lucro.estado);
    const x = lucro.relatorio;
    expect(x.partes.reduce((s, p) => s + centavos(p.valor), 0)).toBe(centavos(x.lucroAtual) - centavos(x.lucroAnterior));
    const lucroDe = (ini: string, fim: string) => {
      const s = somar(e, ini, fim);
      const no = (d: string) => d >= ini && d <= fim;
      const despesas = e.despesas.filter(d => d.status === 'pago' && no(d.data_pagamento)).reduce((t, d) => t + centavos(d.valor), 0);
      const taxas = e.pagamentos.filter(g => g.status === 'pago' && no(diaBR(g.created_at))).reduce((t, g) => t + centavos(g.valor) - centavos(g.valor_liquido), 0);
      return s.servicos + s.vendas - s.comissoes - despesas - taxas;
    };
    expect([centavos(x.lucroAtual), centavos(x.lucroAnterior)]).toEqual([lucroDe('2026-09-01', '2026-09-30'), lucroDe('2026-08-01', '2026-08-31')]);

    for (const [id, nome] of EQUIPE) {
      const r = await responderPedido(db, ctx(DONA), { tipo: 'simular_comissao', pessoa: nome, percentual: 45, periodo: mes });
      if (r.estado !== 'pronto' || r.relatorio.tipo !== 'simular_comissao') throw new Error(r.estado);
      const dela = e.comissoes.filter(c => c.profissional_id === id && diaBR(c.created_at) >= '2026-09-01' && diaBR(c.created_at) <= '2026-09-30');
      for (const pct of [0, 12.5, 40, 45, 100]) {
        const { simulacao: s } = refazerSimulacao(r.relatorio.pessoa, r.relatorio.base, pct);
        const nova = dela.reduce((t, c) => t + Math.round((centavos(c.valor_servico) * pct * 10) / 1000), 0);
        expect([s.servicos, centavos(s.comissaoAtual), centavos(s.comissaoNova)], `${nome} ${pct}%`).toEqual([dela.length, somar(e, '2026-09-01', '2026-09-30', id).comissoes, nova]);
        expect(centavos(s.lucroNovo)).toBe(centavos(x.lucroAtual) - nova + centavos(s.comissaoAtual));
      }
    }
    const m = await responderPedido(db, ctx(DONA), { tipo: 'margem_servicos' });
    if (m.estado !== 'pronto' || m.relatorio.tipo !== 'margem_servicos') throw new Error(m.estado);
    // Preço 100+i, material 5, 60 minutos, comissão de 40%.
    for (const s of m.relatorio.itens) expect(Math.abs(s.porHora - (s.preco * 0.6 - 5)), s.nome).toBeLessThan(0.02);
    expect(m.relatorio.itens.length + m.relatorio.semDados.length).toBe(5);
  });
});

const CFG = { conta: 'conta', chave: 'segredo-da-chave', modelos: MODELOS_PADRAO };
/** Bytes cortados em pedaços sorteados; pode acabar no meio ou quebrar com erro de rede. */
function rede(texto: string, r: () => number, falha: 'nada' | 'corta' | 'erro' = 'nada'): Response {
  const bytes = new TextEncoder().encode(texto);
  const fim = falha === 'nada' ? bytes.length : Math.floor(r() * bytes.length);
  return new Response(new ReadableStream({
    start(c) {
      for (let i = 0; i < fim;) { const n = 1 + Math.floor(r() * 40); c.enqueue(bytes.slice(i, Math.min(fim, i + n))); i += n; }
      if (falha === 'erro') c.error(new Error('rede caiu')); else c.close();
    },
  }), { headers: { 'content-type': 'text/event-stream' } });
}
function sse(args: string, nome: string, r: () => number): string {
  const eventos: unknown[] = [{ choices: [{ delta: { tool_calls: [{ index: 0, function: { name: nome, arguments: '' } }] } }] }];
  for (let i = 0; i < args.length;) { const n = 1 + Math.floor(r() * 9); eventos.push({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: args.slice(i, i + n) } }] } }] }); i += n; }
  eventos.push({ choices: [{ delta: {}, finish_reason: 'tool_calls' }] });
  return eventos.map(e => `data: ${JSON.stringify(e)}\n\n`).join('') + 'data: [DONE]\n\n';
}
const PEDIDOS_IA = ['{"tipo":"resumo","indicador":"faturamento","periodo":"mes"}', '{"tipo":"comparar","agrupar":"servico","periodo":"mes_anterior","servico":"sobrancelha"}', '{"tipo":"clientes_ausentes"}'];
const LIXO = ['', '{}', 'null', '[]', '"oi"', '{"tipo":"apagar_tudo"}', '{"tipo":"resumo","periodo":{"ini":1}}', '{"tipo":"resumo","indicador":"lucro","periodo":"mes"', '{"__proto__":{"tipo":"resumo"}}', '<html>erro</html>'];

describe('rede e IA ruins', () => {
  it('pergunta: entrega o pedido inteiro, tenta a reserva ou avisa; nunca inventa nem trava', async () => {
    const r = sorteio(77);
    const conta = { certo: 0, vazio: 0, falha: 0 };
    for (let i = 0; i < VOLTAS; i++) {
      const enviado = PEDIDOS_IA[i % 3];
      const tentativas: string[] = [];
      const buscar = vi.fn<typeof fetch>(async () => {
        const k = r();
        tentativas.push(k < 0.35 ? 'bom' : 'ruim');
        if (k < 0.35) return rede(sse(enviado, 'pedido', r), r);
        if (k < 0.55) return rede(sse(enviado, 'pedido', r), r, 'corta');
        if (k < 0.65) return rede(sse(enviado, 'pedido', r), r, 'erro');
        if (k < 0.8) return rede(sse(LIXO[Math.floor(r() * LIXO.length)], 'pedido', r), r);
        if (k < 0.9) return new Response('{"errors":[{"code":7000,"message":"erro"}]}', { status: 500 });
        throw new TypeError('fetch failed');
      });
      const res = await perguntarModelo({ pergunta: 'Quanto faturei?', anterior: null, hoje: HOJE }, CFG, { buscar });
      expect(buscar.mock.calls.length).toBeLessThanOrEqual(3);
      expect(JSON.stringify(res)).not.toContain(CFG.chave);
      if (res.ok && res.pedido) { conta.certo++; expect(res.pedido).toEqual(validarPedido(JSON.parse(enviado), HOJE)); }
      else { conta[res.ok ? 'vazio' : 'falha']++; }
    }
    expect(Math.min(conta.certo, conta.vazio, conta.falha), JSON.stringify(conta)).toBeGreaterThan(5);
  }, 60_000);

  it('tela: resposta cortada em qualquer ponto é erro avisado, nunca resposta errada', async () => {
    const texto = '{"fase":"tipo","tipo":"resumo"}\n{"fase":"reserva"}\n{"fase":"tipo","tipo":"comparar"}\n{"fase":"fim","pedido":{"tipo":"clientes_ausentes"}}\n';
    const bytes = new TextEncoder().encode(texto);
    for (let i = 0; i <= bytes.length; i++) {
      vi.stubGlobal('fetch', async () => new Response(bytes.slice(0, i)));
      const res = await enviarPergunta({ empresaId: 'x', pergunta: 'oi', anterior: null }, new AbortController().signal, () => {});
      if (i >= bytes.length - 1) expect(res, String(i)).toEqual({ ok: true, pedido: { tipo: 'clientes_ausentes' } });
      else expect(res, String(i)).toMatchObject({ ok: false, texto: expect.stringMatching(/\S/) });
    }
    vi.unstubAllGlobals();
  });

  it('nota por foto: devolve igual ao impresso ou nada; item estragado recusa a nota inteira', async () => {
    const r = sorteio(99);
    let lidas = 0, recusadas = 0;
    for (let i = 0; i < VOLTAS; i++) {
      const itens = Array.from({ length: 1 + Math.floor(r() * 12) }, (_, n) => ({ descricao: `ITEM ${n} "C/10" {CX} [A]`, quantidade: 1 + Math.floor(r() * 9), valor: Math.round(r() * 50000) / 100 }));
      const nota = { fornecedor: 'Loja Modelo', data: '2026-10-01', itens, total: 10 };
      const falha = (['nada', 'nada', 'corta', 'erro'] as const)[Math.floor(r() * 4)];
      const vistos: number[] = [];
      const res = await lerNota({ imagem: 'data:image/jpeg;base64,AAAA', hoje: HOJE }, CFG, { buscar: async () => rede(sse(JSON.stringify(nota), 'nota', r), r, falha), aoAvancar: x => vistos.push(x.length) });
      if (res.ok) { lidas++; expect(res.nota).toEqual(nota); expect(vistos.at(-1)).toBe(itens.length); } else recusadas++;
      const ruim = { ...nota, itens: [...itens, [{ descricao: '' }, { descricao: 'x', valor: -1 }, { descricao: 'x', valor: '10,00' }, { descricao: 'x', quantidade: 0 }, null, { descricao: 'x', valor: 1e9 }][Math.floor(r() * 6)]] };
      expect(validarNota(ruim, HOJE)).toBeNull();
      const parcial = JSON.stringify(nota).slice(0, Math.floor(r() * JSON.stringify(nota).length));
      expect(itensProntos(parcial)).toEqual(itens.slice(0, itensProntos(parcial).length));
    }
    expect(Math.min(lidas, recusadas)).toBeGreaterThan(20);
  }, 60_000);
});
