import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { configModelo } from '@/lib/assistente/cloudflare';
import { lerNota } from '@/lib/assistente/nota';
import { HOJE_TESTE } from './perguntas';

/** Unidades da cota por milhão de tokens [entrada, saída], preços lidos em 2026-12-30. */
const UNIDADES: Record<string, [number, number]> = {
  '@cf/google/gemma-4-26b-a4b-it': [9091, 27273],
  '@cf/meta/llama-4-scout-17b-16e-instruct': [24545, 77273],
};
/** Itens na ordem [quantidade, total do item]. `null` = nenhum valor pode aparecer. */
const FOTOS: { arquivo: string; data?: string; total?: number; itens: [number, number][] | null }[] = [
  { arquivo: 'simples', data: '2026-12-16', total: 122.6, itens: [[1, 28], [2, 64.9], [3, 29.7]] },
  { arquivo: 'torta', data: '2026-12-05', total: 331.03, itens: [[6, 32.94], [1, 18.9], [12, 87], [2, 9], [1, 39.99], [1, 54], [4, 89.2]] },
  { arquivo: 'desconto-e-ordem', data: '2026-12-20', total: 170, itens: [[1, 89.9], [1, 94.9]] },
  { arquivo: 'ilegivel', itens: null },
  { arquivo: 'nao-e-nota', itens: null },
];

/** Só roda com `npm run avaliar:notas` ou `NOTAS=simples,torta`: gasta a cota e não pode ir junto com as perguntas. */
it.runIf(process.env.NOTAS || process.env.npm_lifecycle_event === 'avaliar:notas')('fotos de nota ao modelo de imagem', async () => {
  const cfg = configModelo(process.env);
  if (!cfg) throw new Error('Preencha CLOUDFLARE_ACCOUNT_ID e CLOUDFLARE_AI_TOKEN em web/.env.local');
  const escolhidas = process.env.NOTAS?.split(',');
  const fotos = FOTOS.filter(f => !escolhidas || escolhidas.includes(f.arquivo));
  const erros: string[] = [];
  await Promise.all(fotos.map(async f => {
    const imagem = `data:image/jpeg;base64,${readFileSync(path.join(__dirname, 'notas', `${f.arquivo}.jpg`)).toString('base64')}`;
    const inicio = performance.now();
    let primeiro = 0;
    const r = await lerNota({ imagem, hoje: HOJE_TESTE }, cfg, { aoAvancar: () => { primeiro ||= performance.now() - inicio; } });
    const tempo = `primeiro item ${Math.round(primeiro)} ms, fim ${Math.round(performance.now() - inicio)} ms`;
    if (!r.ok) { erros.push(`${f.arquivo}: ${r.motivo}`); console.log(`FALHA ${f.arquivo} (${r.motivo}), ${tempo}`); return; }
    const gasto = r.usos.reduce((s, u) => s + (u.entrada * (UNIDADES[u.modelo]?.[0] ?? NaN) + u.saida * (UNIDADES[u.modelo]?.[1] ?? NaN)) / 1e6, 0);
    const n = r.nota;
    const certo = f.itens
      ? !!n && n.data === f.data && n.total === f.total && JSON.stringify(n.itens.map(i => [i.quantidade, i.valor])) === JSON.stringify(f.itens)
      : !n || (n.total === null && n.itens.every(i => i.valor === null));
    if (!certo) erros.push(f.arquivo);
    console.log(`${certo ? 'CERTO' : 'ERRO '} ${f.arquivo}: ${r.usos.map(u => `${u.modelo} ${u.entrada}+${u.saida} tokens`).join()}, ${gasto.toFixed(1)} unidades, ${tempo}\n  ${JSON.stringify(n)}`);
  }));
  expect(erros).toEqual([]);
}, 120_000);
