import { describe, expect, it } from 'vitest';
import {
  MODELOS_CILIOS, ajustarMm, ajustarTempo, camposDaObservacao, camposDoServico, comValor, diferencas, erroDoCampo,
  escolherOpcao, igualarOlhos, lerAndamento, lerCampos, lerMedida, linhasDaObservacao, maisUmaCor, mapaDoModelo, motivoEPrazo,
  moverCampo, mudancasParaGravar, observacoesDosServicos, servicoDaObservacao, sugestaoDeLigacao, valorDe, valorEmTexto,
  valoresDeExemplo, valoresParaGravar, versaoDoModelo,
  type CampoObs, type EmAndamento, type MapaCilios, type ModeloObs, type ObservacaoCliente, type ServicoObs,
} from '@shared/observacoes';
import { desenhoDoOlho, ordemDoOlho } from '@shared/olho-cilios';

const sv = (id: string, nome: string, categoria: string | null, categoria_id: string | null = null): ServicoObs => ({ id, nome, categoria, categoria_id });
const TINT = sv('tint', 'Design com tintura', 'sobrancelhas'), EXT = sv('ext', 'Extensão fio a fio', 'cilios'), MANUT = sv('manut', 'Manutenção de extensão', 'cilios');
const modelo = (m: Partial<ModeloObs>): ModeloObs => ({ categoria: null, categoria_id: null, servico_id: null, usa_servico_id: null, campos: [], atualizado_em: 'v1', ...m });
const and = (x: Partial<EmAndamento> = {}): EmAndamento => ({ id: 'g1', oque: 'Deixando crescer', onde: 'Cauda', lado: 'esquerdo', motivo: 'Falha de uma retirada antiga', cuidado: 'Não tirar nenhum fio desse lado', desde: '2026-11-01', ate: '2027-01-15', ...x });
const obs = (o: Partial<ObservacaoCliente>): ObservacaoCliente => ({ id: 'o', cliente_id: 'c1', servico_id: 'tint', valores: {}, andamento: [], atualizado_em: 'x', autor: null, ...o });
const ids = (l: CampoObs[]) => l.map(c => c.id);
const campo = (id: string) => [...camposDoServico([], EXT), ...camposDoServico([], TINT)].find(c => c.id === id)!;

describe('campos prontos', () => {
  it('saem do nome do serviço e da categoria', () => {
    expect(ids(camposDaObservacao([], TINT))).toEqual(['tint_cor', 'tint_tempo', 'tint_oxidante', 'sobr_formato', 'sobr_retirada']);
    expect(ids(camposDoServico([], EXT))).toContain('ext_mapping');
    const de = (nome: string, cat: string) => ids(camposDoServico([], sv('x', nome, cat)))[0] ?? null;
    expect([de('Lash lifting', 'cilios'), de('Volume russo', 'cilios'), de('Design com henna', 'sobrancelhas'), de('Brow lamination', 'sobrancelhas'),
      de('Laminação', 'sobrancelhas'), de('Limpeza de pele com máscara', 'pele'), de('Hidratação', 'pele'), de('Massagem relaxante', 'outros'), de('Manicure', 'unhas')])
      .toEqual(['lash_molde', 'ext_modelo', 'henna_cor', 'brow_passo1', 'brow_passo1', 'limpeza_vapor', 'hidra_mascara', 'massagem_pressao', 'unhas_cor']);
    // Palavra parecida fora do contexto não traz campo errado.
    expect([de('Design simples', 'sobrancelhas'), de('Volume capilar', 'outros'), de('Despesas', 'outros')]).toEqual([null, null, null]);
  });
  it('categoria personalizada começa vazia e recebe os campos dela', () => {
    const s = sv('x', 'Tranças', 'outros', 'cat-1');
    expect(camposDaObservacao([], s)).toEqual([]);
    const c: CampoObs = { id: 'k1', nome: 'Cor do fio', tipo: 'texto', aviso: true };
    expect(camposDaObservacao([modelo({ categoria_id: 'cat-1', campos: [c] })], s)).toEqual([{ ...c, dono: 'categoria' }]);
    // Serviço com categoria personalizada não herda a fixa "outros".
    expect(camposDaObservacao([modelo({ categoria: 'outros', campos: [c] })], s)).toEqual([]);
  });
  it('lista gravada substitui a pronta, mesmo vazia', () => {
    const m = [modelo({ servico_id: 'tint', campos: [] })];
    expect(camposDoServico(m, TINT)).toEqual([]);
    expect(versaoDoModelo(m, { servicoId: 'tint' })).toBe('v1');
    expect(versaoDoModelo(m, { categoria: 'sobrancelhas' })).toBeNull();
  });
  it('serviço renomeado não perde o que já foi anotado', () => {
    const novo = sv('tint', 'Design premium', 'sobrancelhas');
    expect(ids(camposDaObservacao([], novo, { tint_tempo: 12 }))).toEqual(['tint_tempo', 'sobr_formato', 'sobr_retirada']);
    expect(ids(camposDaObservacao([modelo({ servico_id: 'tint' })], novo, { tint_tempo: 12 }))).toEqual(['sobr_formato', 'sobr_retirada']);
  });
  it('ids dos campos prontos não se repetem entre serviços e categorias', () => {
    const l = [EXT, TINT, sv('a', 'Lash', 'cilios'), sv('b', 'Henna', 'sobrancelhas'), sv('c', 'Brow', 'sobrancelhas'), sv('d', 'Gel', 'unhas'), sv('e', 'Limpeza', 'pele'), sv('f', 'Hidratação', 'pele'), sv('g', 'Massagem', 'outros')]
      .flatMap(s => ids(camposDoServico([], s)));
    expect(new Set(l).size).toBe(l.length);
    expect(l.every(i => /^\w+$/.test(i))).toBe(true);
  });
});

describe('ligação entre serviços', () => {
  const m = [modelo({ servico_id: 'manut', usa_servico_id: 'ext' })];
  it('manutenção usa a observação da extensão', () => {
    expect(servicoDaObservacao(m, 'manut')).toBe('ext');
    expect(servicoDaObservacao(m, 'ext')).toBe('ext');
  });
  it('sugere a ligação só quando há um candidato claro e ninguém decidiu ainda', () => {
    expect(sugestaoDeLigacao([], [EXT, MANUT, TINT], MANUT)).toBe(EXT);
    expect(sugestaoDeLigacao([], [EXT, MANUT, sv('ext2', 'Volume russo', 'cilios')], MANUT)).toBeNull();
    expect(sugestaoDeLigacao(m, [EXT, MANUT], MANUT)).toBeNull();
    expect(sugestaoDeLigacao([], [EXT, MANUT], EXT)).toBeNull();
  });
  it('atendimento com extensão e manutenção mostra uma observação só', () => {
    const o = obs({ servico_id: 'ext', valores: { ext_curvatura: 'CC' } });
    const r = observacoesDosServicos({ clienteId: 'c1', servicoIds: ['manut', 'ext', 'tint', 'tint', 'sumiu'], todos: [EXT, MANUT, TINT], modelos: m, observacoes: [o] });
    expect(r.map(x => [x.servico.id, x.feitos.map(f => f.id), x.observacao?.id ?? null])).toEqual([['ext', ['manut', 'ext'], 'o'], ['tint', ['tint'], null]]);
  });
});

describe('leitura tolerante do banco', () => {
  it('valor fora do formato do campo é ignorado', () => {
    const c = (tipo: CampoObs['tipo']) => ({ id: 'x', tipo });
    expect([valorDe(c('tempo'), { x: '12' }), valorDe(c('varias'), { x: 'A' }), valorDe(c('mapa'), { x: { d: [1], e: [1] } }), valorDe(c('formula'), { x: {} }), valorDe(c('texto'), { x: '  ' }), valorDe(c('texto'), null)])
      .toEqual([null, null, null, null, null, null]);
    expect(valorDe(c('formula'), { x: { itens: [{ n: 'Mel' }, { p: 2 }, null] } })).toEqual({ marca: '', itens: [{ n: 'Mel', p: 1 }] });
  });
  it('campos e itens em andamento quebrados ficam de fora', () => {
    expect(lerCampos([{ id: 'a', nome: 'A', tipo: 'opcao', aviso: true, ops: ['x', 1, ''] }, { id: 'b', nome: 'B', tipo: 'novo' }, null, 3])).toEqual([{ id: 'a', nome: 'A', tipo: 'opcao', aviso: true, ops: ['x'] }]);
    expect(lerCampos('x')).toEqual([]);
    expect(lerAndamento([{ oque: ' ' }, { oque: 'Em teste', lado: 'norte', ate: 'amanhã' }])).toEqual([{ id: 'i1', oque: 'Em teste', onde: '', lado: '', motivo: '', cuidado: '', desde: '', ate: null }]);
  });
});

describe('valor em texto', () => {
  it('cada tipo', () => {
    const t = (tipo: CampoObs['tipo'], v: unknown, un?: string) => valorEmTexto({ id: 'x', nome: 'X', tipo, aviso: true, un }, { x: v });
    expect([t('tempo', 12), t('medida', 1.5, 'mm'), t('varias', ['A', 'B']), t('formula', { marca: 'RefectoCil', itens: [{ n: 'Castanho médio', p: 3 }, { n: 'Mel', p: 1 }] }), t('formula', { marca: 'RefectoCil', itens: [] }), t('foto', 'a/b.jpg')])
      .toEqual(['12 min', '1,5 mm', 'A, B', '3 Castanho médio + 1 Mel', 'RefectoCil', 'com foto']);
    expect(t('mapa', mapaDoModelo('Boneca'))).toBe('8 10 11 12 11 10 8');
    expect(t('mapa', { iguais: false, d: [8, 8, 8, 8, 8, 8, 8], e: [9, 9, 9, 9, 9, 9, 9] })).toBe('dir. 8 8 8 8 8 8 8, esq. 9 9 9 9 9 9 9');
  });
  it('motivo e prazo em frase', () => {
    expect(motivoEPrazo(and(), '2027-01-14')).toBe('Motivo: falha de uma retirada antiga. Até 15/01, falta 1 dia.');
    expect(motivoEPrazo(and({ motivo: '' }), '2027-01-15')).toBe('Até 15/01, termina hoje.');
    expect(motivoEPrazo(and({ motivo: '' }), '2027-01-16')).toBe('O prazo era 15/01. Já acabou?');
    expect(motivoEPrazo(and({ motivo: '', ate: null }), '2027-01-16')).toBe('Sem prazo.');
  });
});

describe('linhas do aviso', () => {
  const monta = (o: Partial<ObservacaoCliente>, servicoIds = ['tint']) =>
    observacoesDosServicos({ clienteId: 'c1', servicoIds, todos: [TINT, EXT], modelos: [], observacoes: [obs(o)] });
  it('recado, em andamento e só os campos marcados', () => {
    const r = monta({ valores: { tint_tempo: 12, tint_cor: { marca: '', itens: [{ n: 'Mel', p: 1 }] }, sobr_formato: 'Reto' }, andamento: [and()] });
    expect(linhasDaObservacao(r, '2026-12-28', ' casamento ')).toEqual([
      { tipo: 'recado', texto: 'casamento' },
      { tipo: 'andamento', texto: 'Deixando crescer: cauda, lado esquerdo. Não tirar nenhum fio desse lado' },
      { tipo: 'campos', texto: 'Mel · Tempo de ação 12 min' },
    ]);
  });
  it('prazo vencido vira pergunta em vez de sumir', () => {
    expect(linhasDaObservacao(monta({ andamento: [and()] }), '2027-01-20')[0].texto).toBe('Confirme se já acabou: deixando crescer: cauda, lado esquerdo (prazo 15/01)');
  });
  it('dois procedimentos: os campos levam o nome do serviço', () => {
    expect(linhasDaObservacao(monta({ valores: { tint_tempo: 12 } }, ['tint', 'ext']), '2026-12-28')).toEqual([{ tipo: 'campos', texto: 'Design com tintura: Tempo de ação 12 min' }]);
  });
  it('"Evitar" lê como frase e a prévia usa todos os campos', () => {
    const pele = sv('p', 'Limpeza de pele', 'pele');
    const r = observacoesDosServicos({ clienteId: 'c1', servicoIds: ['p'], todos: [pele], modelos: [], observacoes: [obs({ servico_id: 'p', valores: { pele_evitar: ['Ácidos', 'Vapor'], limpeza_extracao: 'Só zona T' } })] });
    expect(linhasDaObservacao(r, '2026-12-28')[0].texto).toBe('Extração Só zona T · Evitar ácidos, vapor');
    const v = valoresDeExemplo(camposDaObservacao([], EXT));
    expect(camposDaObservacao([], EXT).every(c => valorDe(c, v) !== null)).toBe(true);
  });
});

describe('edição', () => {
  const campos = camposDaObservacao([], EXT), md = campo('ext_modelo');
  it('trocar o modelo leva o mapping junto, menos quando ele já foi ajustado', () => {
    let v = escolherOpcao({}, md, 'Boneca', campos);
    expect(v.ext_mapping).toEqual({ iguais: true, d: MODELOS_CILIOS.Boneca, e: MODELOS_CILIOS.Boneca });
    v = escolherOpcao(v, md, 'Fox', campos);
    expect((v.ext_mapping as MapaCilios).d).toEqual(MODELOS_CILIOS.Fox);
    const ajustado = { ...v, ext_mapping: ajustarMm(v.ext_mapping as MapaCilios, 'd', 0, 1) };
    expect((escolherOpcao(ajustado, md, 'Natural', campos).ext_mapping as MapaCilios).d[0]).toBe(8);
    expect(escolherOpcao(v, md, 'Fox', campos)).not.toHaveProperty('ext_modelo'); // tocar de novo desmarca
  });
  it('mapping: limites e olhos iguais', () => {
    const m = mapaDoModelo('Natural');
    expect(ajustarMm(m, 'd', 6, 50)).toMatchObject({ iguais: true, d: [8, 9, 10, 10, 10, 9, 18], e: [8, 9, 10, 10, 10, 9, 18] });
    const soltos = ajustarMm(igualarOlhos(m, false), 'e', 0, -9);
    expect([soltos.d[0], soltos.e[0]]).toEqual([8, 5]);
    expect(igualarOlhos(soltos, true).e[0]).toBe(8);
    expect(MODELOS_CILIOS.Natural).toEqual([8, 9, 10, 10, 10, 9, 9]); // o modelo não muda
  });
  it('várias opções guardam a ordem do campo', () => {
    const c: CampoObs = { id: 'x', nome: 'X', tipo: 'varias', aviso: true, ops: ['A', 'B', 'C'] };
    const v = escolherOpcao(escolherOpcao({}, c, 'C', [c]), c, 'A', [c]);
    expect(v).toEqual({ x: ['A', 'C'] });
    expect(escolherOpcao(escolherOpcao(v, c, 'A', [c]), c, 'C', [c])).toEqual({});
  });
  it('tempo, medida e mistura', () => {
    expect([ajustarTempo(null, 1), ajustarTempo(null, -1), ajustarTempo(1, -1), ajustarTempo(180, 1)]).toEqual([5, null, null, 180]);
    expect([lerMedida('1,5'), lerMedida(' 10 '), lerMedida(''), lerMedida('1,2,3'), lerMedida('-1')]).toEqual([1.5, 10, null, null, null]);
    expect(maisUmaCor(maisUmaCor(null)).itens.map(i => i.n)).toEqual(['Castanho médio', 'Mel']);
  });
  it('gravar tira o vazio e preserva o valor de campo que saiu do modelo', () => {
    expect(valoresParaGravar(campos, { ext_modelo: 'Fox', ext_mapping: 'x', antigo: 'fica' } as never)).toEqual({ ext_modelo: 'Fox', antigo: 'fica' });
    expect(comValor({ a: 1 }, 'a', '')).toEqual({});
  });
  it('campo novo: o que falta e a ordem', () => {
    expect([erroDoCampo({ nome: ' ', tipo: 'texto', ops: [] }), erroDoCampo({ nome: 'X', tipo: null, ops: [] }), erroDoCampo({ nome: 'X', tipo: 'opcao', ops: [] }), erroDoCampo({ nome: 'X', tipo: 'texto', ops: [] })])
      .toEqual(['Dê um nome ao campo.', 'Escolha como a equipe preenche.', 'Inclua pelo menos uma opção.', null]);
    expect(ids(moverCampo(campos, 'ext_tecnica', -1)).slice(0, 2)).toEqual(['ext_tecnica', 'ext_modelo']);
    expect(moverCampo(campos, 'ext_modelo', -1)).toBe(campos);
  });
});

describe('histórico escrito sozinho', () => {
  const campos = camposDaObservacao([], TINT);
  const antes = { valores: { tint_tempo: 10, tint_cor: { marca: 'A', itens: [{ n: 'Mel', p: 1 }] } }, andamento: [and()] };
  it('valor, marca, prazo, cuidado e o que terminou', () => {
    const depois = { valores: { tint_tempo: 12, tint_cor: { marca: 'B', itens: [{ n: 'Mel', p: 1 }] }, sobr_formato: 'Reto' }, andamento: [and({ ate: null, cuidado: 'Só pinça' }), and({ id: 'g2', oque: 'Em teste', onde: '', lado: '' })] };
    expect(diferencas(campos, antes, depois)).toEqual([
      ['Tintura, marca', 'A', 'B'], ['Tempo de ação', '10 min', '12 min'], ['Formato', '', 'Reto'],
      ['Prazo de deixando crescer', '15/01', 'sem prazo'], ['Cuidado de deixando crescer', 'Não tirar nenhum fio desse lado', 'Só pinça'], ['Em andamento', '', 'Em teste'],
    ]);
    expect(diferencas(campos, antes, { valores: {}, andamento: [] })).toEqual([['Tintura', 'Mel', 'apagado'], ['Tempo de ação', '10 min', 'apagado'], ['Terminou', 'Deixando crescer: cauda, lado esquerdo', '']]);
  });
  it('nada mudou não grava; a primeira vez é uma linha só', () => {
    expect(mudancasParaGravar(campos, antes, antes)).toEqual([]);
    expect(mudancasParaGravar(campos, null, { valores: {}, andamento: [] })).toEqual([]);
    expect(mudancasParaGravar(campos, null, antes)).toEqual([['Primeira observação', '', '']]);
  });
  it('mapping conta por olho', () => {
    const c = camposDaObservacao([], EXT), d = mapaDoModelo('Natural');
    expect(diferencas(c, { valores: { ext_mapping: d }, andamento: [] }, { valores: { ext_mapping: ajustarMm(igualarOlhos(d, false), 'e', 0, 1) }, andamento: [] }))
      .toEqual([['Mapping, olho esquerdo', '8 9 10 10 10 9 9', '9 9 10 10 10 9 9']]);
  });
});

describe('desenho do olho', () => {
  it('sem número inválido e espelhado entre os lados', () => {
    for (const [nome, mm] of Object.entries(MODELOS_CILIOS)) for (const lado of ['d', 'e'] as const) {
      const t = JSON.stringify(desenhoDoOlho(mm, lado, 'CC'));
      expect(t, nome).not.toMatch(/NaN|undefined|Infinity/);
    }
    expect(desenhoDoOlho(MODELOS_CILIOS.Fox, 'd').iris + desenhoDoOlho(MODELOS_CILIOS.Fox, 'e').iris).toBeCloseTo(240);
    expect(ordemDoOlho('d')).toEqual([...ordemDoOlho('e')].reverse());
  });
});
