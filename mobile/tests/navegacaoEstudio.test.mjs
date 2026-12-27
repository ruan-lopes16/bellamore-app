import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { destinosDoEstudio, filaDoDia } from '../lib/navegacaoEstudio.ts';

test('cada resultado aponta para uma rota existente no próprio grupo', () => {
  for (const profissional of [true, false]) {
    const itens = destinosDoEstudio(profissional, () => true);
    const grupo = profissional ? '/(profissional)/' : '/(empresa)/';
    assert.equal(new Set(itens.map(i => i.rota)).size, itens.length);
    for (const { rota } of itens) {
      assert.ok(rota.startsWith(grupo));
      assert.ok(existsSync(new URL('../app' + rota + '.tsx', import.meta.url)), rota);
    }
  }
});

test('a profissional não recebe atalhos da gestão, mesmo se tiver permissões avulsas', () => {
  const itens = destinosDoEstudio(true, () => true).map(i => i.nome);
  assert.ok(itens.includes('Agendar horário'));
  assert.ok(itens.includes('Comissões'));
  for (const nome of ['Clientes', 'Vendas', 'Comanda', 'Estoque', 'Financeiro', 'Equipe', 'Relatórios']) {
    assert.ok(!itens.includes(nome), nome);
  }
});

test('a busca gerencial verifica a permissão de cada destino', () => {
  const itens = destinosDoEstudio(false, acao => acao === 'vendas.acessar').map(i => i.nome);
  assert.ok(itens.includes('Vendas'));
  assert.ok(itens.includes('Serviços'));
  for (const nome of ['Comanda', 'Estoque', 'Financeiro', 'Equipe', 'Relatórios', 'Comissões']) {
    assert.ok(!itens.includes(nome), nome);
  }
});

const agora = Date.parse('2026-03-10T14:00:00Z');
const horario = (hora, status) => ({ data_hora_inicio: '2026-03-10T' + hora + ':00-03:00', status });

test('o próximo horário considera o fuso e ignora cancelados, sem esconder atrasos em aberto', () => {
  const atraso = horario('10:00', 'agendado');
  const proximo = horario('11:10', 'confirmado');
  const lista = [atraso, horario('11:00', 'cancelado'), proximo, horario('12:00', 'concluido')];
  assert.deepEqual(filaDoDia(lista, agora, false), { proximo, alternavel: true, visiveis: [atraso, proximo] });
  assert.deepEqual(filaDoDia(lista, agora, true).visiveis, lista);
});

test('ao encerrar o dia a agenda completa segue disponível e nenhuma ação é inventada', () => {
  for (const lista of [[], [horario('11:00', 'faltou'), horario('11:30', 'concluido')]]) {
    assert.deepEqual(filaDoDia(lista, agora, false), { proximo: undefined, alternavel: false, visiveis: lista });
  }
});
