import { describe, expect, it } from 'vitest';
import {
  CATEGORIA_PALETA,
  CATEGORIA_ICONES,
  bgDaCor,
  ICONES_CATEGORIA,
  SUGESTOES_CATEGORIA,
  gruposDeCategoria,
  nomeDeCategoriaRepetido,
  resolverCategoriaServico,
  sugestoesRestantes,
  type CategoriaCustom,
} from '@shared/categorias';

const custom: CategoriaCustom = {
  id: 'c1', empresa_id: 'e1', nome: 'Massagem', cor: '#DC2626', icone: 'Heart',
};

describe('paleta e icones curados', () => {
  it('tem 10 cores e 12 icones', () => {
    expect(CATEGORIA_PALETA).toHaveLength(10);
    expect(CATEGORIA_ICONES).toHaveLength(12);
  });
  it('bgDaCor devolve o bg do par ou cinza para cor fora da paleta', () => {
    expect(bgDaCor('#DC2626')).toBe('#FEF2F2');
    expect(bgDaCor('#123456')).toBe('#F3F4F6');
  });
});

describe('resolverCategoriaServico', () => {
  it('categoria built-in conhecida', () => {
    const r = resolverCategoriaServico('cilios', null, []);
    expect(r.tipo).toBe('builtin');
    expect(r.chave).toBe('cilios');
    expect(r.label).toBe('Cílios');
    expect(r.cor).toBe('#4F46E5');
    expect(r.iconeBuiltin).toBe('cilios');
  });

  it('categoria_id com custom presente na lista', () => {
    const r = resolverCategoriaServico(null, 'c1', [custom]);
    expect(r.tipo).toBe('custom');
    expect(r.chave).toBe('c1');
    expect(r.label).toBe('Massagem');
    expect(r.cor).toBe('#DC2626');
    expect(r.bg).toBe('#FEF2F2');
    expect(r.iconeCustom).toBe('Heart');
  });

  it('categoria_id apontando para custom ausente (categoria apagada) cai em sem categoria', () => {
    const r = resolverCategoriaServico(null, 'c-removida', [custom]);
    expect(r.tipo).toBe('nenhuma');
    expect(r.chave).toBe('outros');
    expect(r.label).toBe('Sem categoria');
    expect(r.iconeBuiltin).toBe('outros');
  });

  it('ambos nulos cai em sem categoria', () => {
    expect(resolverCategoriaServico(null, null, []).chave).toBe('outros');
    expect(resolverCategoriaServico(undefined, undefined, []).tipo).toBe('nenhuma');
  });

  it('categoria texto fora das 8 chaves, sem categoria_id, cai em sem categoria', () => {
    const r = resolverCategoriaServico('massagem-legada', null, []);
    expect(r.chave).toBe('outros');
    expect(r.tipo).toBe('nenhuma');
  });
});

describe('categorias da empresa e sugestões', () => {
  const lash: CategoriaCustom = { id: 'c2', empresa_id: 'e1', nome: 'Lash', cor: '#4F46E5', icone: 'cilios', origem: 'cilios' };
  it('empresa nova começa sem categoria e com as 7 sugestões ("outros" não é uma delas)', () => {
    expect(gruposDeCategoria([], [])).toEqual([]);
    expect(sugestoesRestantes([])).toEqual(SUGESTOES_CATEGORIA);
    expect(SUGESTOES_CATEGORIA).toHaveLength(7);
    expect(SUGESTOES_CATEGORIA).not.toContain('outros');
  });
  it('não sugere de novo a que foi renomeada nem a criada com o mesmo nome', () => {
    const unhas = { ...custom, id: 'c3', nome: ' UNHAS ' };
    expect(sugestoesRestantes([lash, unhas])).toEqual(SUGESTOES_CATEGORIA.filter(k => k !== 'cilios' && k !== 'unhas'));
  });
  it('A a Z, chave antiga só se estiver em uso e "Sem categoria" por último', () => {
    const g = gruposDeCategoria([custom, lash], [{ categoria: 'pele' }, { categoria: 'outros' }, { categoria_id: 'c1' }, {}]);
    expect(g.map(x => x.label)).toEqual(['Lash', 'Massagem', 'Pele', 'Sem categoria']);
    expect(g.map(x => !!x.categoriaId)).toEqual([true, true, false, false]);
  });
  it('nome repetido ignora maiúsculas e a própria categoria', () => {
    expect(nomeDeCategoriaRepetido('massagem ', [custom])).toBe(true);
    expect(nomeDeCategoriaRepetido('Massagem', [custom], 'c1')).toBe(false);
    expect(nomeDeCategoriaRepetido('Cílios', [custom])).toBe(false);
  });
  it('os desenhos das sugestões também podem ser escolhidos', () => {
    expect(new Set(ICONES_CATEGORIA).size).toBe(19);
  });
});
