// @vitest-environment jsdom
import { useState } from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PGlite } from '@electric-sql/pglite';
import {
  camposIcone, CORES_ICONE, DESENHOS_PRODUTO, erroIconeSemColuna, visualProduto, type EscolhaIcone,
} from '@shared/icone-produto';
import { SeletorIconeProduto } from '@/components/IconeProduto';

afterEach(cleanup);
const desenho = (chave: string) => DESENHOS_PRODUTO.find(d => d.chave === chave)!.pecas;
const VAZIO: EscolhaIcone = { icone: null, icone_cor: null };

describe('ícone do produto', () => {
  it('a escolha vale mais que o nome; sem escolha ou com chave desconhecida, vale o nome', () => {
    expect(visualProduto({ nome: 'Batom rosa' }).pecas).toBe(desenho('batom'));
    expect(visualProduto({ nome: 'Batom rosa', icone: 'pote', icone_cor: 'azul' })).toMatchObject({ pecas: desenho('pote'), chaveCor: 'azul' });
    expect(visualProduto({ nome: 'Batom rosa', icone: 'do_futuro', icone_cor: 'neon' })).toMatchObject({ pecas: desenho('batom'), chaveCor: 'rosa' });
    expect(visualProduto({ nome: 'Kit 2026' })).toMatchObject({ pecas: desenho('caixa'), cores: null });
  });

  it('grava só o que mudou, inclusive a volta para o automático', () => {
    expect(camposIcone(VAZIO)).toEqual({});
    expect(camposIcone(VAZIO, {})).toEqual({});
    expect(camposIcone({ icone: 'pote', icone_cor: null })).toEqual({ icone: 'pote' });
    expect(camposIcone(VAZIO, { icone: 'pote', icone_cor: 'azul' })).toEqual(VAZIO);
  });

  it('explica a falta da 114 e não esconde outros erros', () => {
    expect(erroIconeSemColuna({ code: 'PGRST204', message: "Could not find the 'icone' column" })).toContain('114');
    expect(erroIconeSemColuna({ code: '42501', message: 'icone' })).toBeNull();
  });

  it('escolhe desenho e cor, e "Automático" desfaz os dois', () => {
    let atual = VAZIO;
    function Tela() {
      const [v, setV] = useState(VAZIO);
      return <SeletorIconeProduto nome="Batom" valor={v} onChange={n => { atual = n; setV(n); }}/>;
    }
    render(<Tela/>);
    expect(screen.getByRole('button', { name: 'Automático' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Pote' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cor azul' }));
    expect(atual).toEqual({ icone: 'pote', icone_cor: 'azul' });
    expect(screen.getByRole('button', { name: 'Pote' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Automático' }));
    expect(atual).toEqual(VAZIO);
  });

  it('a 114 aceita todas as chaves e o nulo, recusa formato estranho e pode rodar de novo', async () => {
    const db = new PGlite();
    await db.exec('create table public.produtos (id serial primary key, nome text)');
    const sql = readFileSync(resolve(__dirname, '../../../supabase/migrations/114_icone_produto.sql'), 'utf8');
    await db.exec(sql);
    await db.exec(sql);
    const gravar = (icone: string | null, cor: string | null) =>
      db.query('insert into public.produtos (nome, icone, icone_cor) values ($1, $2, $3)', ['x', icone, cor]);
    for (const d of DESENHOS_PRODUTO) await gravar(d.chave, null);
    for (const x of CORES_ICONE) await gravar(null, x.chave);
    await gravar(null, null);
    await expect(gravar('<svg>', null)).rejects.toThrow();
    await expect(gravar(null, '#fff; x')).rejects.toThrow();
    await db.close();
  }, 30000);
});
