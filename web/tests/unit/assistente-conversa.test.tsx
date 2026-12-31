import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AssistenteProvider } from '@/components/assistente/AssistenteProvider';
import { BarraEstudio } from '@/components/BarraEstudio';
import Pagina from '@/app/(app)/assistente/page';
import { PrivacyProvider } from '@/components/privacy';
import { CATALOGO_PERMISSOES, type PermissoesUsuario } from '@shared/permissoes';
import type { Pedido } from '@shared/assistente/pedido';
import type { Resposta } from '@shared/assistente/relatorios';

const rota = vi.hoisted(() => ({ caminho: '/financeiro', push: vi.fn() }));
const responder = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ usePathname: () => rota.caminho, useRouter: () => ({ push: rota.push }) }));
vi.mock('next/dynamic', async () => {
  const { default: Painel } = await vi.importActual<{ default: React.ComponentType }>('@/components/assistente/PainelAssistente');
  return { default: () => Painel };
});
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }));
vi.mock('@/lib/export', () => ({ exportToXLSX: vi.fn(), exportToPDF: vi.fn() }));
vi.mock('@shared/busca-global', async o => ({ ...await o<object>(), carregarBuscaGlobal: vi.fn().mockResolvedValue({ clientes: [], servicos: [] }) }));
vi.mock('@shared/assistente/relatorios', async o => ({ ...await o<object>(), responderPedido: responder }));

const dona: PermissoesUsuario = { isOwner: true, papel: null, chaves: CATALOGO_PERMISSOES.map(p => p.chave) };
const semAcesso: PermissoesUsuario = { isOwner: false, papel: 'profissional', chaves: [] };
const comparar = (nome: string, valor = 100): Resposta => ({ estado: 'pronto', relatorio: {
  tipo: 'comparar', titulo: 'Faturamento por profissional', texto: [{ t: nome, tom: 'forte' }, { t: ' fez ' }, { t: 'R$ 100,00', tom: 'valor' }],
  notas: [], fonte: 'Atendimentos concluídos.', proprio: false,
  comparacao: { total: valor, itens: [{ chave: '1', nome, valor, quantidade: 1, media: valor, participacao: 100 }] },
} });
const servidor = (...pedidos: (Pedido | null)[]) => {
  const f = vi.fn();
  for (const p of pedidos) f.mockResolvedValueOnce(new Response(`${JSON.stringify({ fase: 'fim', pedido: p })}\n`));
  vi.stubGlobal('fetch', f);
  return f;
};
const corpoDe = (f: ReturnType<typeof vi.fn>, n: number) => JSON.parse(f.mock.calls[n][1].body);

function tela(u = dona, escrita = true, filho: React.ReactNode = <Pagina />) {
  const arvore = (x: PermissoesUsuario) => (
    <QueryClientProvider client={new QueryClient()}>
      <AssistenteProvider empresaId="e1" usuarioId="u1" permissoes={x} escrita={escrita}>
        <BarraEstudio perfil={{ id: 'u1', nome: 'Dona', foto_url: null } as never} permissoes={x} empresaId="e1" empresaNome="Studio" vinculos={[]} alertas={0} sair={vi.fn()} />
        <PrivacyProvider>{filho}</PrivacyProvider>
      </AssistenteProvider>
    </QueryClientProvider>
  );
  const r = render(arvore(u));
  return { ...r, trocarAcesso: (x: PermissoesUsuario) => r.rerender(arvore(x)) };
}
const campo = () => screen.getByLabelText('Pergunte ao Assistente');
const perguntar = (t: string) => { fireEvent.change(campo(), { target: { value: t } }); fireEvent.keyDown(campo(), { key: 'Enter' }); };

beforeEach(() => {
  rota.caminho = '/assistente'; responder.mockReset(); document.documentElement.dataset.privacy = 'off';
  HTMLDialogElement.prototype.showModal ??= function () { this.open = true; };
  HTMLDialogElement.prototype.close ??= function () { this.open = false; };
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('conversa', () => {
  it('pergunta pronta responde sem chamar a IA', async () => {
    const f = servidor();
    responder.mockResolvedValue(comparar('Ana'));
    tela();
    fireEvent.click(screen.getByRole('button', { name: 'Compare o faturamento por profissional' }));
    expect(await screen.findByRole('heading', { name: 'Faturamento por profissional' })).toBeInTheDocument();
    expect(f).not.toHaveBeenCalled();
  });

  it('pergunta digitada passa pela IA, e a continuação leva só o pedido anterior', async () => {
    const f = servidor({ tipo: 'comparar', agrupar: 'servico', periodo: { chave: 'mes' } }, { tipo: 'margem_servicos' });
    responder.mockResolvedValue(comparar('Ana'));
    tela();
    perguntar('quanto deu cada serviço');
    await screen.findByRole('heading', { name: 'Faturamento por profissional' });
    expect(corpoDe(f, 0)).toEqual({ empresaId: 'e1', pergunta: 'quanto deu cada serviço', anterior: null });
    perguntar('e a margem?');
    await waitFor(() => expect(f).toHaveBeenCalledTimes(2));
    expect(corpoDe(f, 1).anterior).toEqual({ tipo: 'comparar', agrupar: 'servico', periodo: 'mes' });
    expect(f.mock.calls[1][1].body).not.toContain('100');
  });

  it('trocar o período refaz a resposta, e a antiga que chegar atrasada é ignorada', async () => {
    servidor();
    responder.mockResolvedValueOnce(comparar('Ana'));
    tela();
    fireEvent.click(screen.getByRole('button', { name: 'Compare o faturamento por profissional' }));
    await screen.findByRole('button', { name: 'Ano' });
    let lenta!: (r: Resposta) => void;
    responder.mockReturnValueOnce(new Promise(r => { lenta = r; })).mockResolvedValueOnce(comparar('Carla'));
    fireEvent.click(screen.getByRole('button', { name: 'Ano' }));
    await waitFor(() => expect(responder).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole('button', { name: 'Mês passado' }));
    expect((await screen.findAllByText('Carla')).length).toBeGreaterThan(0);
    await act(async () => lenta(comparar('Bia')));
    expect(screen.queryByText('Bia')).toBeNull();
    expect(responder.mock.calls.at(-1)![2]).toMatchObject({ periodo: { chave: 'mes_anterior' } });
  });

  it('falha ao buscar mostra erro com "Tentar de novo", sem número antigo', async () => {
    servidor();
    responder.mockResolvedValueOnce(comparar('Ana')).mockRejectedValueOnce(new Error('rede')).mockResolvedValueOnce(comparar('Carla'));
    tela();
    fireEvent.click(screen.getByRole('button', { name: 'Compare o faturamento por profissional' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Ano' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Não consegui buscar os números');
    expect(screen.queryByText('Ana')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    // Enquanto busca de novo, o número antigo também não volta.
    expect(screen.queryByText('Ana')).toBeNull();
    expect((await screen.findAllByText('Carla')).length).toBeGreaterThan(0);
  });

  it('nome para duas pessoas: escolher não usa a IA, e a continuação lembra a escolha', async () => {
    const pedido: Pedido = { tipo: 'simular_comissao', pessoa: 'Ana', percentual: 45, periodo: { chave: 'mes' } };
    const f = servidor(pedido, { ...pedido, percentual: 50 });
    responder.mockResolvedValueOnce({ estado: 'escolher_pessoa', texto: 'Qual delas?', opcoes: [{ id: 'p1', nome: 'Ana Lima', ativo: true }, { id: 'p2', nome: 'Ana Reis', ativo: true }] });
    responder.mockResolvedValue(comparar('Ana Reis'));
    tela();
    perguntar('e se a comissão da Ana for 45%');
    fireEvent.click(await screen.findByRole('button', { name: 'Ana Reis' }));
    await waitFor(() => expect(responder.mock.calls.at(-1)![3]).toBe('p2'));
    expect(f).toHaveBeenCalledTimes(1);
    await screen.findByRole('heading', { name: 'Faturamento por profissional' });
    perguntar('e com 50%?');
    await waitFor(() => expect(responder).toHaveBeenCalledTimes(3));
    expect(responder.mock.calls[2][3]).toBe('p2');
    expect(f.mock.calls[1][1].body).not.toContain('Reis');
  });

  it('cota esgotada oferece as perguntas prontas, sem "Tentar de novo"', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ motivo: 'cota' }, { status: 429 })));
    tela();
    perguntar('oi');
    expect(await screen.findByRole('alert')).toHaveTextContent('Elas voltam às 21h');
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Por que o lucro mudou?' })).toBeInTheDocument();
  });

  it('"Parar" cancela o envio', async () => {
    let sinal!: AbortSignal;
    vi.stubGlobal('fetch', vi.fn((_: string, o: RequestInit) => { sinal = o.signal!; return new Promise((_r, x) => sinal.addEventListener('abort', () => x(new DOMException('x', 'AbortError')))); }));
    tela();
    perguntar('demorada');
    fireEvent.click(screen.getByRole('button', { name: 'Parar' }));
    expect(sinal.aborted).toBe(true);
    expect(await screen.findByRole('alert')).toHaveTextContent('Você parou');
  });

  it('sem a chave no servidor o campo fica desligado e as prontas funcionam', () => {
    tela(dona, false);
    expect(campo()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Por que o lucro mudou?' })).toBeEnabled();
  });

  it('mudou o acesso: a conversa some', async () => {
    servidor();
    responder.mockResolvedValue(comparar('Ana'));
    const { trocarAcesso } = tela();
    fireEvent.click(screen.getByRole('button', { name: 'Compare o faturamento por profissional' }));
    await screen.findByRole('heading', { name: 'Faturamento por profissional' });
    trocarAcesso({ isOwner: false, papel: 'gestor', chaves: ['assistente.usar'] });
    expect(screen.queryByText('Ana')).toBeNull();
  });

  it('modo privado esconde os valores da frase e das barras', async () => {
    document.documentElement.dataset.privacy = 'on';
    servidor();
    responder.mockResolvedValue(comparar('Ana'));
    tela();
    fireEvent.click(screen.getByRole('button', { name: 'Compare o faturamento por profissional' }));
    await screen.findByRole('heading', { name: 'Faturamento por profissional' });
    const valores = screen.getAllByText(/R\$/);
    expect(valores.length).toBeGreaterThan(1);
    for (const v of valores) expect(v.closest('.bm-secret')).toHaveAttribute('data-oculto');
  });
});

describe('painel, atalho e busca', () => {
  beforeEach(() => { rota.caminho = '/financeiro'; });
  const outra = <p>Financeiro</p>;
  const ctrlI = () => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'i', ctrlKey: true });

  it('Ctrl I abre com ideias da tela e fecha', () => {
    tela(dona, true, outra);
    ctrlI();
    const painel = screen.getByRole('dialog', { name: 'Assistente' });
    expect(within(painel).getByRole('button', { name: 'Compare o recebido por forma de pagamento' })).toBeInTheDocument();
    ctrlI();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('na tela do Assistente, Ctrl I leva ao campo', () => {
    rota.caminho = '/assistente';
    tela();
    ctrlI();
    expect(campo()).toHaveFocus();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('sem a permissão não há botão, atalho nem busca', () => {
    tela(semAcesso, true, outra);
    ctrlI();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Perguntar ao Assistente' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Busca geral' }));
    fireEvent.change(screen.getByRole('combobox', { hidden: true }), { target: { value: 'zzz' } });
    expect(screen.queryByText('Perguntar “zzz”')).toBeNull();
  });
  it('perguntar pela busca só preenche o campo: nada é enviado sozinho', () => {
    const f = servidor();
    tela(dona, true, outra);
    fireEvent.click(screen.getByRole('button', { name: 'Busca geral' }));
    fireEvent.change(screen.getByRole('combobox', { hidden: true }), { target: { value: 'maria silva' } });
    fireEvent.click(screen.getByText('Perguntar “maria silva”'));
    expect(campo()).toHaveValue('maria silva');
    expect(f).not.toHaveBeenCalled();
    expect(rota.push).not.toHaveBeenCalled();
  });
});
