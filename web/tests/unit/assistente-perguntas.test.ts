import { expect, it } from 'vitest';
import { pedidoEmCampos, validarPedido } from '@shared/assistente/pedido';
import { CASOS, HOJE_TESTE } from '../avaliacao/perguntas';

it('o conjunto tem 200 perguntas diferentes, 65 de reserva, e só respostas possíveis', () => {
  expect(CASOS).toHaveLength(200);
  expect(new Set(CASOS.map(c => c.pergunta)).size).toBe(200);
  expect(CASOS.filter(c => c.reserva)).toHaveLength(65);
  for (const c of CASOS) if (c.esperado !== 'pergunta') expect(validarPedido(pedidoEmCampos(c.esperado), HOJE_TESTE), c.pergunta).toEqual(c.esperado);
});
