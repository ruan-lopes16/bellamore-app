import { isDeepStrictEqual } from 'node:util';
import { expect, it } from 'vitest';
import { configModelo } from '@/lib/assistente/cloudflare';
import { nivelDaPergunta, perguntarModelo, type RespostaModelo } from '@/lib/assistente/modelo';
import { CASOS, HOJE_TESTE } from './perguntas';

/** Unidades da cota por milhão de tokens [entrada, saída], preços lidos em 2026-12-30. */
const UNIDADES: Record<string, [number, number]> = {
  '@cf/zai-org/glm-4.7-flash': [5500, 36400],
  '@cf/openai/gpt-oss-120b': [31818, 68182],
  '@cf/openai/gpt-oss-20b': [18182, 27273],
};
const AO_MESMO_TEMPO = 8;

it('perguntas reais ao modelo', async () => {
  const cfg = configModelo(process.env);
  if (!cfg) throw new Error('Preencha CLOUDFLARE_ACCOUNT_ID e CLOUDFLARE_AI_TOKEN em web/.env.local');
  for (const m of [...cfg.modelos.simples, ...cfg.modelos.avancado]) if (!UNIDADES[m]) throw new Error(`Sem preço para ${m}`);
  const casos = process.env.AVALIACAO === 'amostra' ? CASOS.filter((_, i) => i % 12 === 0) : CASOS;

  const respostas: RespostaModelo[] = new Array(casos.length);
  const tempos: number[] = [];
  const primeiroSinal: number[] = [];
  let proximo = 0;
  await Promise.all(Array.from({ length: AO_MESMO_TEMPO }, async () => {
    while (proximo < casos.length) {
      const i = proximo++;
      const inicio = performance.now();
      respostas[i] = await perguntarModelo({ pergunta: casos[i].pergunta, anterior: casos[i].anterior ?? null, hoje: HOJE_TESTE }, cfg, {
        aoAvancar: a => { if (a.fase === 'tipo') primeiroSinal.push(performance.now() - inicio); },
      });
      tempos.push(performance.now() - inicio);
    }
  }));

  let certos = 0, certosReserva = 0, vazou = 0, falhas = 0, total = 0;
  const porModelo: Record<string, number> = {};
  const porNivel = { simples: [0, 0], avancado: [0, 0] };
  casos.forEach((c, i) => {
    const r = respostas[i];
    if (!r.ok) { falhas++; console.log(`FALHA (${r.motivo}) ${c.pergunta}`); return; }
    for (const u of r.usos) {
      total += (u.entrada * UNIDADES[u.modelo][0] + u.saida * UNIDADES[u.modelo][1]) / 1e6;
      porModelo[u.modelo] = (porModelo[u.modelo] ?? 0) + 1;
    }
    const nivel = porNivel[nivelDaPergunta(c.pergunta, !!c.anterior)];
    nivel[1]++;
    if (isDeepStrictEqual(r.pedido, c.esperado)) { certos++; nivel[0]++; if (c.reserva) certosReserva++; return; }
    if (c.esperado.tipo === 'fora' && r.pedido && r.pedido.tipo !== 'fora') vazou++;
    console.log(`ERRO${c.reserva ? ' (reserva)' : ''} ${c.pergunta}\n  esperado ${JSON.stringify(c.esperado)}\n  veio     ${JSON.stringify(r.pedido)}`);
  });
  const media = total / Math.max(casos.length - falhas, 1);
  for (const l of [tempos, primeiroSinal]) l.sort((a, b) => a - b);
  console.log([
    `Chamadas por modelo: ${JSON.stringify(porModelo)}`,
    `Certos por nível: simples ${porNivel.simples.join('/')}, avançado ${porNivel.avancado.join('/')}`,
    `Certos ${certos}/${casos.length}; reserva ${certosReserva}/${casos.filter(c => c.reserva).length}; fora que virou relatório ${vazou}; falhas do serviço ${falhas}`,
    `Unidades: ${Math.round(total)} no total, ${Math.round(media)} por pergunta, cerca de ${media ? Math.floor(10000 / media) : 0} perguntas por dia`,
    `Tempo: metade em até ${Math.round(tempos[Math.floor(tempos.length / 2)])} ms; pior ${Math.round(tempos[tempos.length - 1])} ms; primeiro sinal na tela, metade em até ${Math.round(primeiroSinal[Math.floor(primeiroSinal.length / 2)] ?? 0)} ms`,
  ].join('\n'));

  expect(falhas, 'falha do serviço: resultado não vale, rodar de novo').toBe(0);
  if (casos.length < CASOS.length) return;
  expect(certos).toBeGreaterThanOrEqual(54);
  expect(certosReserva).toBeGreaterThanOrEqual(18);
  expect(vazou).toBe(0);
}, 240_000);
