import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { conferirSessao, erroEhSemLogin, mesmoAcesso, type ClienteDbTrava } from '@shared/trava-sessao';
import { carregarUltimosAcessos, descreverAcesso } from '@shared/ultimos-acessos';
import type { PermissoesUsuario } from '@shared/permissoes';

const h = vi.hoisted(() => ({
  db: null as unknown as Record<string, unknown>, refresh: vi.fn(), replace: vi.fn(),
  evento: null as null | ((e: string) => void),
}));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({
  from: (t: string) => (h.db as unknown as ClienteDbTrava).from(t),
  rpc: (f: string, a: Record<string, unknown>) => (h.db as unknown as ClienteDbTrava).rpc(f, a),
  auth: {
    getUser: () => (h.db as unknown as ClienteDbTrava).auth.getUser(), signOut: vi.fn(),
    onAuthStateChange: (f: (e: string) => void) => { h.evento = f; return { data: { subscription: { unsubscribe() {} } } }; },
  },
}) }));
const router = { refresh: h.refresh };
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/estoque' }));
import TravaSessao from '@/components/TravaSessao';

const EU = { userId: 'u1', empresaId: 'e1' };
type Op = { user?: string | null; erroAuth?: unknown; role?: string | null; owner?: string; chaves?: string[]; erroDb?: boolean; erroRpc?: boolean };
function falso(o: Op = {}): ClienteDbTrava {
  const { user = 'u1', role = 'gestor', owner = 'dona', chaves = ['estoque.acessar'] } = o;
  return {
    auth: { getUser: async () => ({ data: { user: user ? { id: user } : null }, error: o.erroAuth ?? null }) },
    from: (t: string) => {
      const linhas = t === 'empresas' ? [{ owner_id: owner }] : role ? [{ role }] : [];
      const q: Record<string, unknown> = {};
      q.select = q.eq = () => q;
      q.limit = async () => (o.erroDb ? { data: null, error: { message: 'x' } } : { data: linhas, error: null });
      return q;
    },
    rpc: async () => (o.erroRpc ? { data: null, error: { message: 'x' } } : { data: chaves.map(chave => ({ chave, permitido: true })), error: null }),
  };
}

describe('conferirSessao', () => {
  it.each<[string, Op, string]>([
    ['logada com vínculo', {}, 'ok'],
    ['sem sessão', { user: null, erroAuth: { name: 'AuthSessionMissingError', status: 400 } }, 'sem-login'],
    ['sessão revogada', { user: null, erroAuth: { status: 403 } }, 'sem-login'],
    ['outra pessoa entrou neste navegador', { user: 'u2' }, 'sem-login'],
    ['desativada', { role: null }, 'sem-vinculo'],
    ['dona sem linha de vínculo', { role: null, owner: 'u1' }, 'ok'],
    ['sem internet', { user: null, erroAuth: { name: 'AuthRetryableFetchError', status: 0 } }, 'indisponivel'],
    ['servidor fora', { user: null, erroAuth: { status: 503 } }, 'indisponivel'],
    ['banco com erro nunca vira "sem vínculo"', { erroDb: true }, 'indisponivel'],
    ['permissões com erro', { erroRpc: true }, 'indisponivel'],
  ])('%s → %s', async (_n, op, estado) => { expect((await conferirSessao(falso(op), EU)).estado).toBe(estado); });
  it('nunca lança e 429 não desloga', async () => {
    const db = falso(); db.auth.getUser = async () => { throw new Error('rede'); };
    expect((await conferirSessao(db, EU)).estado).toBe('indisponivel');
    expect(erroEhSemLogin({ status: 429 })).toBe(false);
  });
  it('mesmoAcesso ignora a ordem e como a dona foi reconhecida; percebe chave e papel', () => {
    const p = (chaves: string[], papel: 'gestor' | 'profissional' | null = 'gestor', isOwner = false) => ({ isOwner, papel, chaves }) as unknown as PermissoesUsuario;
    expect(mesmoAcesso(p(['a', 'b']), p(['b', 'a']))).toBe(true);
    expect(mesmoAcesso(p(['a', 'b']), p(['a']))).toBe(false);
    expect(mesmoAcesso(p(['a']), p(['a'], 'profissional'))).toBe(false);
    expect(mesmoAcesso(p(['a']), p(['a'], null, true))).toBe(true);
  });
});

describe('TravaSessao (web)', () => {
  const perms = { isOwner: false, papel: 'gestor', chaves: ['estoque.acessar'] } as PermissoesUsuario;
  const abrir = async (op: Op) => {
    h.db = falso(op) as unknown as Record<string, unknown>;
    await act(async () => { render(<TravaSessao {...EU} permissoes={perms}><p>dados do salão</p></TravaSessao>); });
  };
  beforeEach(() => {
    vi.useFakeTimers(); h.refresh.mockClear(); h.replace.mockClear();
    vi.stubGlobal('location', { search: '?a=1', replace: h.replace, reload: vi.fn() });
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('tudo certo: mostra a tela e não recarrega', async () => {
    await abrir({});
    expect(screen.getByText('dados do salão')).toBeTruthy();
    expect(h.refresh).not.toHaveBeenCalled(); expect(h.replace).not.toHaveBeenCalled();
  });
  it('sem login: os dados somem e volta ao login guardando a tela', async () => {
    await abrir({ user: null, erroAuth: { status: 403 } });
    expect(screen.queryByText('dados do salão')).toBeNull();
    expect(h.replace).toHaveBeenCalledWith('/login?next=%2Festoque%3Fa%3D1');
  });
  it('desativada com a tela aberta: some no minuto seguinte', async () => {
    await abrir({});
    h.db = falso({ role: null }) as unknown as Record<string, unknown>;
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(screen.queryByText('dados do salão')).toBeNull();
    expect(screen.getByRole('alert').textContent).toContain('Sem acesso');
  });
  it('permissão retirada: relê no servidor', async () => {
    await abrir({ chaves: [] });
    expect(h.refresh).toHaveBeenCalledTimes(1);
  });
  it('sem internet: avisa, mantém a tela e o aviso some quando volta', async () => {
    await abrir({ erroDb: true });
    expect(screen.getByText('dados do salão')).toBeTruthy();
    expect(screen.getByRole('status')).toBeTruthy();
    h.db = falso() as unknown as Record<string, unknown>;
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(screen.queryByRole('status')).toBeNull();
  });
  it('saiu em outra aba: fecha na hora', async () => {
    await abrir({});
    await act(async () => { h.evento?.('SIGNED_OUT'); });
    expect(screen.queryByText('dados do salão')).toBeNull();
    expect(h.replace).toHaveBeenCalledWith('/login');
  });
});

describe('últimos acessos', () => {
  it('sem a 113 o cartão some; outro erro aparece', async () => {
    expect(await carregarUltimosAcessos({ rpc: async () => ({ data: null, error: { code: 'PGRST202', message: '' } }) }, 'e1')).toBeNull();
    await expect(carregarUltimosAcessos({ rpc: async () => ({ data: null, error: { code: '42501', message: 'x' } }) }, 'e1')).rejects.toThrow();
  });
  it('descreve papel, horário de Brasília e quem foi desativada', () => {
    const a = { id: '1', user_id: 'u', nome: 'Ana', papel: 'owner', ativo: true, entrou_em: '2026-12-26T13:32:00Z' };
    expect(descreverAcesso(a)).toBe('Dona · 26/12/2026 10:32');
    expect(descreverAcesso({ ...a, papel: 'profissional', ativo: false })).toBe('Profissional (desativada) · 26/12/2026 10:32');
  });
});
