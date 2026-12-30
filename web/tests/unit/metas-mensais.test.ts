import { describe, expect, it, vi } from 'vitest';
import { carregarMetaDoMes, carregarMetasMensais, metasAlteradas, metasDoAno, salvarMetasMensais } from '@shared/metas-mensais';
import { CAMPOS_VAZIOS, assuntosAlterados } from '@/app/(app)/configuracoes/tipos';

const banco = (r: { data?: unknown; error?: unknown }) => {
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'eq']) q[m] = () => q;
  q.order = q.maybeSingle = async () => ({ data: null, error: null, ...r });
  return { from: () => q, rpc: vi.fn(async () => ({ error: null })) };
};

describe('metas por mês', () => {
  it('vale a do mês; na falta, a geral; sem a 116, a geral', async () => {
    expect(await carregarMetaDoMes(banco({ data: { valor: '45000.00' } }), 'e', '2027-01', 30000)).toBe(45000);
    expect(await carregarMetaDoMes(banco({}), 'e', '2027-01', '30000')).toBe(30000);
    expect(await carregarMetaDoMes(banco({ error: { code: 'PGRST205' } }), 'e', '2027-01', null)).toBe(0);
    await expect(carregarMetaDoMes(banco({ error: { code: '500' } }), 'e', '2027-01', 1)).rejects.toBeTruthy();
  });
  it('carrega para o formulário; null só quando falta a 116', async () => {
    expect(await carregarMetasMensais(banco({ data: [{ mes: '2027-01-01', valor: 45000 }] }), 'e')).toEqual({ '2027-01': '45.000,00' });
    expect(await carregarMetasMensais(banco({ error: { code: '42P01' } }), 'e')).toBeNull();
    await expect(carregarMetasMensais(banco({ error: { code: '500' } }), 'e')).rejects.toBeTruthy();
  });
  it('envia só o que mudou; apagar ou zerar volta para a geral', () => {
    const antes = { '2027-01': '10,00', '2027-02': '20,00', '2027-03': '30,00' };
    expect(metasAlteradas(antes, { ...antes, '2027-02': '', '2027-03': '0,00', '2027-04': '40,00', '2027-05': '' }))
      .toEqual({ '2027-02': null, '2027-03': null, '2027-04': 40 });
    expect(metasAlteradas(antes, null)).toEqual({});
  });
  it('não chama o banco sem mudança', async () => {
    const db = banco({});
    expect(await salvarMetasMensais(db, 'e', {})).toBeNull();
    expect(db.rpc).not.toHaveBeenCalled();
    await salvarMetasMensais(db, 'e', { '2027-01': 5 });
    expect(db.rpc).toHaveBeenCalledWith('salvar_metas_mensais', { p_empresa: 'e', p_metas: { '2027-01': 5 } });
  });
  it('ano completo com a meta que vale em cada mês', () => {
    const ano = metasDoAno(2027, { '2027-12': '90,00' }, '50,00');
    expect(ano).toHaveLength(12);
    expect(ano[0]).toEqual({ mes: '2027-01', nome: 'Janeiro', propria: '', vale: 50 });
    expect(ano[11].vale).toBe(90);
  });
  it('mexer só na meta de um mês já conta como alteração do assunto Meta', () => {
    const a = { ...CAMPOS_VAZIOS, metasMes: {} };
    expect([...assuntosAlterados(a, { ...a, metasMes: { '2027-01': '10,00' } })]).toEqual(['meta']);
    expect([...assuntosAlterados(a, { ...a, metasMes: { '2027-01': '' } })]).toEqual([]);
  });
});
