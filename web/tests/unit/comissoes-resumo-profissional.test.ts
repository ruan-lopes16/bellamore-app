import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { comissoesPorProfissional, normalizarComissoes, proporcaoPaga, type ComissaoDetalheRow } from '@shared/comissoes';

const ler = (p: string) => readFileSync(join(__dirname, '..', '..', '..', p), 'utf8');
const linha = (id: string, valor: number, extra: Partial<ComissaoDetalheRow> = {}): ComissaoDetalheRow => ({
  id, profissional_id: 'p1', agendamento_id: `a-${id}`, valor_servico: String(valor), percentual: '40',
  valor_comissao: String(valor * 0.4), status: 'pendente', created_at: '2026-12-10T15:00:00Z',
  profissional: { nome: 'Ana' }, ...extra,
});

describe('resumo da profissional em Comissões', () => {
  it('soma o bruto e conta cada serviço, com o extra da comanda', () => {
    const [p] = comissoesPorProfissional(normalizarComissoes([
      linha('1', 100.1), linha('2', 50.2, { status: 'pago' }),
      linha('3', 30, { agendamento_id: null, comanda_item_id: 'i1' }),
    ]));
    expect(p.bruto).toBe(180.3);
    expect(p.servicos).toBe(3);
    expect(p.atendimentos).toBe(2);
  });

  it('ajuste de comanda reaberta muda o bruto, mas não é um serviço feito', () => {
    const [p] = comissoesPorProfissional(normalizarComissoes([
      linha('1', 100), linha('2', -20, { agendamento_id: null, ajuste_descricao: 'Ajuste da comanda de 10/11/2026' }),
    ]));
    expect(p.bruto).toBe(80);
    expect(p.servicos).toBe(1);
  });

  it('a barra fica entre 0 e 1, mesmo com ajuste negativo', () => {
    expect(proporcaoPaga({ total: 100, pago: 25, pendente: 75 })).toBe(0.25);
    expect(proporcaoPaga({ total: 80, pago: 100, pendente: -20 })).toBe(1);
    expect(proporcaoPaga({ total: -20, pago: 0, pendente: -20 })).toBe(0);
    expect(proporcaoPaga({ total: 0, pago: 0, pendente: 0 })).toBe(1);
  });

  it('site e app: nenhuma aberta ao entrar, resumo ao tocar e histórico à parte', () => {
    const web = ler('web/app/(app)/comissoes/ComissoesGestorView.tsx') + ler('web/app/(app)/comissoes/CartaoComissao.tsx');
    const app = ler('mobile/app/(empresa)/comissoes.tsx');
    for (const src of [web, app]) {
      expect(src).toContain('const [abertaId, setAbertaId] = useState<string | null>(null)');
      expect(src).not.toContain('?? profissionais[0]');
      for (const t of ['Bruto dos serviços', 'Serviços feitos', 'prof.bruto', 'prof.servicos', 'Ver histórico', 'proporcaoPaga(prof)'])
        expect(src).toContain(t);
    }
    expect(web).toContain("useSearchParams().get('historico')");
    expect(app).toContain("BackHandler.addEventListener('hardwareBackPress'");
  });
});
