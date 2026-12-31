import path from 'path';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

/** Teste com o modelo real: gasta a cota grátis do dia. Fica fora de `npm test`. */
export default defineConfig({
  test: {
    environment: 'node',
    // Sem isto, o Vitest esconde o resultado quando a medição passa e quem roda é um agente.
    reporters: ['default'],
    include: ['tests/avaliacao/**/*.avaliacao.ts'],
    env: loadEnv('', __dirname, ['CLOUDFLARE_', 'ASSISTENTE_']),
  },
  resolve: { alias: { '@': path.resolve(__dirname, './'), '@shared': path.resolve(__dirname, '../shared') } },
});
