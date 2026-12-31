import { expect, it } from 'vitest';
import { pedidoEmCampos, validarPedido } from '@shared/assistente/pedido';
import { CASOS, HOJE_TESTE } from '../avaliacao/perguntas';

it('o conjunto tem 60 perguntas diferentes, 20 de reserva, e só respostas possíveis', () => {
  expect(CASOS).toHaveLength(60);
  expect(new Set(CASOS.map(c => c.pergunta)).size).toBe(60);
  expect(CASOS.filter(c => c.reserva)).toHaveLength(20);
  for (const c of CASOS) expect(validarPedido(pedidoEmCampos(c.esperado), HOJE_TESTE), c.pergunta).toEqual(c.esperado);
});
