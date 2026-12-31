import { writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { configModelo } from '@/lib/assistente/cloudflare';
import { nivelDaPergunta, perguntarModelo, type RespostaModelo } from '@/lib/assistente/modelo';
import { acharPessoas } from '@shared/assistente/calculos';
import { conferir, lerSemIA } from '@shared/assistente/conferir';
import { CASOS, CATALOGO, chaveDoPedido, HOJE_TESTE } from './perguntas';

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
  // 'amostra' = 17 perguntas, para ver o gasto; 'resto' = as que a amostra não enviou.
  const parte = process.env.AVALIACAO;
  // O que o app lê sozinho não gasta cota e já é conferido nos testes: aqui vão só as que chegam à IA.
  const paraIA = CASOS.filter(c => !lerSemIA(c.pergunta, c.anterior ?? null, CATALOGO));
  const casos = paraIA.filter((_, i) => (parte === 'amostra' ? i % 12 === 0 : parte === 'resto' ? i % 12 !== 0 : true));

  const respostas: RespostaModelo[] = new Array(casos.length);
  const tempos: number[] = [];
  const primeiroSinal: number[] = [];
  let proximo = 0;
  await Promise.all(Array.from({ length: AO_MESMO_TEMPO }, async () => {
    // Cota esgotada: para na hora, sem insistir nas outras.
    while (proximo < casos.length && !respostas.some(x => x && !x.ok && x.motivo === 'cota')) {
      const i = proximo++;
      const inicio = performance.now();
      respostas[i] = await perguntarModelo({ pergunta: casos[i].pergunta, anterior: casos[i].anterior ?? null, hoje: HOJE_TESTE }, cfg, {
        aoAvancar: a => { if (a.fase === 'tipo') primeiroSinal.push(performance.now() - inicio); },
      });
      tempos.push(performance.now() - inicio);
    }
  }));

  // Vale a resposta final, depois da conferência do app. `soIA` mostra quanto a IA acerta sozinha.
  // Guarda o que a IA devolveu: dá para conferir de novo as regras do app sem gastar a cota.
  if (process.env.AVALIACAO_SALVAR) writeFileSync(process.env.AVALIACAO_SALVAR, JSON.stringify(casos.map((c, i) => ({ pergunta: c.pergunta, resposta: respostas[i] ?? null })), null, 1));

  let certos = 0, certosReserva = 0, soIA = 0, silenciosos = 0, perguntou = 0, falhas = 0, total = 0;
  const porModelo: Record<string, number> = {};
  const porNivel = { simples: [0, 0], avancado: [0, 0] };
  casos.forEach((c, i) => {
    const r = respostas[i];
    if (!r) { falhas++; return; }
    if (!r.ok) { falhas++; console.log(`FALHA (${r.motivo}) ${c.pergunta}`); return; }
    for (const u of r.usos) {
      total += (u.entrada * UNIDADES[u.modelo][0] + u.saida * UNIDADES[u.modelo][1]) / 1e6;
      porModelo[u.modelo] = (porModelo[u.modelo] ?? 0) + 1;
    }
    const nivel = porNivel[nivelDaPergunta(c.pergunta, !!c.anterior)];
    nivel[1]++;
    const final = conferir(c.pergunta, r.pedido, c.anterior ?? null, CATALOGO);
    // Nome fora da equipe: o app pergunta quem é, sem mostrar número.
    const pessoa = final.ok && 'pessoa' in final.pedido ? final.pedido.pessoa : undefined;
    const calou = !final.ok || final.pedido.tipo === 'fora' || (!!pessoa && !acharPessoas(pessoa, CATALOGO.equipe).length);
    const esperado = c.esperado === 'pergunta' || c.esperado.tipo === 'fora' ? null : chaveDoPedido(c.esperado);
    if ((r.pedido && r.pedido.tipo !== 'fora' ? chaveDoPedido(r.pedido) : null) === esperado) soIA++;
    if ((final.ok && !calou ? chaveDoPedido(final.pedido) : null) === esperado) { certos++; nivel[0]++; if (c.reserva) certosReserva++; return; }
    if (calou) perguntou++; else silenciosos++;
    console.log(`${calou ? 'PERGUNTOU À TOA' : 'ERRO SILENCIOSO'}${c.reserva ? ' (reserva)' : ''} ${c.pergunta}\n  esperado ${JSON.stringify(c.esperado)}\n  veio     ${JSON.stringify(final)}\n  da IA    ${JSON.stringify(r.pedido)}`);
  });
  const media = total / Math.max(casos.length - falhas, 1);
  for (const l of [tempos, primeiroSinal]) l.sort((a, b) => a - b);
  console.log([
    `Chamadas por modelo: ${JSON.stringify(porModelo)}`,
    `Certos por nível: simples ${porNivel.simples.join('/')}, avançado ${porNivel.avancado.join('/')}`,
    `Certos ${certos}/${casos.length}; reserva ${certosReserva}/${casos.filter(c => c.reserva).length}; erros silenciosos ${silenciosos}; perguntou à toa ${perguntou}; só a IA ${soIA}; falhas do serviço ${falhas}`,
    `Unidades: ${Math.round(total)} no total, ${Math.round(media)} por pergunta, cerca de ${media ? Math.floor(10000 / media) : 0} perguntas por dia com a IA; ${CASOS.length - paraIA.length} de ${CASOS.length} o app leu sozinho`,
    `Tempo: metade em até ${Math.round(tempos[Math.floor(tempos.length / 2)])} ms; pior ${Math.round(tempos[tempos.length - 1])} ms; primeiro sinal na tela, metade em até ${Math.round(primeiroSinal[Math.floor(primeiroSinal.length / 2)] ?? 0)} ms`,
  ].join('\n'));

  expect(falhas, 'falha do serviço: resultado não vale, rodar de novo').toBe(0);
  if (casos.length < paraIA.length) return;
  expect(silenciosos).toBe(0);
  expect(certos).toBeGreaterThanOrEqual(paraIA.length * 0.95);
  expect(certosReserva).toBeGreaterThanOrEqual(paraIA.filter(c => c.reserva).length * 0.95);
}, 600_000);
