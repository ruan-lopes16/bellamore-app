// @vitest-environment jsdom
/** Telas de entrada: mensagens em português, senha conferida antes de enviar e estúdio criado em dois passos. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({
  signInWithPassword: vi.fn(), signUp: vi.fn(), resetPasswordForEmail: vi.fn(), updateUser: vi.fn(), signOut: vi.fn(),
  getUser: vi.fn(async () => ({ data: { user: { id: 'u1', user_metadata: { nome: 'Ana' } } } })),
}));
const rpc = vi.hoisted(() => vi.fn());
const rota = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), params: new URLSearchParams() }));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ auth, rpc }) }));
vi.mock('next/navigation', () => ({ useRouter: () => rota, useSearchParams: () => rota.params }));
vi.mock('next/image', () => ({ default: () => null }));

import Login from '@/app/login/page';
import Cadastro from '@/app/cadastro/page';
import * as categorias from '@shared/categorias-consultas';
import CriarEmpresaForm from '@/app/criar-empresa/CriarEmpresaForm';
import EsqueciSenha from '@/app/esqueci-senha/page';
import Redefinir from '@/app/redefinir-senha/page';
import { mensagemErroEntrada } from '@/lib/auth/erros-entrada';

let raiz: Root, caixa: HTMLDivElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as never;
  caixa = document.body.appendChild(document.createElement('div'));
  raiz = createRoot(caixa);
  vi.clearAllMocks();
  rota.params = new URLSearchParams();
});
afterEach(() => { act(() => raiz.unmount()); caixa.remove(); });

const abrir = (tela: React.ReactNode) => act(async () => { raiz.render(tela); });
const campos = () => [...caixa.querySelectorAll('input')];
function digitar(campo: HTMLInputElement, valor: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(campo, valor);
    campo.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const enviar = () => act(async () => { caixa.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
const alerta = () => caixa.querySelector('[role="alert"]')?.textContent;

describe('mensagemErroEntrada', () => {
  it.each([
    [{ message: 'Invalid login credentials' }, 'E-mail ou senha incorretos.'],
    [{ code: 'email_not_confirmed', message: 'Email not confirmed' }, 'Falta confirmar o seu e-mail pelo link que enviamos.'],
    [{ message: 'New password should be different from the old password.' }, 'A nova senha deve ser diferente da atual.'],
    [{ message: 'User already registered' }, 'Já existe uma conta com este e-mail.'],
    [{ message: 'Signups not allowed for this instance' }, 'Cadastros estão desativados. Entre em contato com o administrador.'],
    [{ status: 429, message: 'For security purposes, you can only request this after 40 seconds.' }, 'Muitas tentativas seguidas. Espere um minuto e tente de novo.'],
    [{ name: 'AuthRetryableFetchError', message: 'Failed to fetch' }, 'Sem resposta do servidor. Confira a internet e tente de novo.'],
    [{ message: 'Unexpected thing' }, 'Não foi possível entrar. Tente de novo.'],
  ])('%o', (erro, texto) => expect(mensagemErroEntrada(erro, 'entrar')).toBe(texto));
});

describe('esqueci a senha', () => {
  const pedir = async () => { await abrir(<EsqueciSenha/>); digitar(campos()[0], ' ana@example.com '); await enviar(); };
  it('confere o e-mail antes e só então envia', async () => {
    rpc.mockResolvedValue({ data: true, error: null });
    auth.resetPasswordForEmail.mockResolvedValue({ error: null });
    await pedir();
    expect(rpc).toHaveBeenCalledWith('email_cadastrado', { p_email: 'ana@example.com' });
    expect(auth.resetPasswordForEmail).toHaveBeenCalledTimes(1);
    expect(caixa.textContent).toContain('Enviamos para ana@example.com');
  });
  it('sem conta, avisa e não envia nada', async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    await pedir();
    expect(alerta()).toContain('Não encontramos uma conta');
    expect(auth.resetPasswordForEmail).not.toHaveBeenCalled();
  });
  it('limite de consultas ou queda de rede não enviam', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'PT429', message: 'Muitas tentativas seguidas.' } });
    await pedir();
    expect(alerta()).toBe('Muitas tentativas seguidas.');
    rpc.mockResolvedValue({ data: null, error: { message: 'Failed to fetch' } });
    await enviar();
    expect(alerta()).toContain('Sem resposta do servidor');
    expect(auth.resetPasswordForEmail).not.toHaveBeenCalled();
  });
  it('banco sem a 117 envia como antes, sem prometer que a conta existe', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202' } });
    auth.resetPasswordForEmail.mockResolvedValue({ error: null });
    await pedir();
    expect(caixa.textContent).toContain('estiver cadastrado');
  });
});

describe('entrar', () => {
  it('foca o e-mail e, com a senha errada, avisa sem sair da tela', async () => {
    auth.signInWithPassword.mockResolvedValue({ error: { message: 'Invalid login credentials' } });
    await abrir(<Login/>);
    expect(document.activeElement).toBe(campos()[0]);
    digitar(campos()[0], 'ana@example.com'); digitar(campos()[1], 'errada');
    await enviar();
    expect(alerta()).toBe('E-mail ou senha incorretos.');
    expect(campos()[0].value).toBe('ana@example.com');
    expect(rota.push).not.toHaveBeenCalled();
  });
  it('volta para onde a pessoa estava', async () => {
    rota.params = new URLSearchParams({ next: '/comanda' });
    auth.signInWithPassword.mockResolvedValue({ error: null });
    await abrir(<Login/>);
    digitar(campos()[0], 'ana@example.com'); digitar(campos()[1], 'certa');
    await enviar();
    expect(rota.push).toHaveBeenCalledWith('/comanda');
  });
  it('e-mail sem confirmar oferece reenviar', async () => {
    auth.signInWithPassword.mockResolvedValue({ error: { code: 'email_not_confirmed' } });
    await abrir(<Login/>);
    digitar(campos()[0], 'ana@example.com'); digitar(campos()[1], 'certa');
    await enviar();
    expect(caixa.querySelector('[role="alert"] a')!.getAttribute('href')).toBe('/verificar-email?email=ana%40example.com');
  });
});

describe('criar conta', () => {
  it('senha curta ou diferente não chega ao servidor', async () => {
    auth.signUp.mockResolvedValue({ error: null });
    await abrir(<Cadastro/>);
    const [nome, email, senha, confirmar] = campos();
    digitar(nome, 'Ana'); digitar(email, 'ana@example.com'); digitar(senha, 'curta'); digitar(confirmar, 'curta');
    await enviar();
    expect(alerta()).toContain('pelo menos');
    digitar(senha, 'segredo-novo'); digitar(confirmar, 'segredo-outro');
    await enviar();
    expect(alerta()).toBe('As senhas não coincidem.');
    expect(auth.signUp).not.toHaveBeenCalled();
    digitar(confirmar, 'segredo-novo');
    await enviar();
    expect(auth.signUp.mock.calls[0][0]).toMatchObject({ email: 'ana@example.com', options: { data: { nome: 'Ana' } } });
    expect(rota.push).toHaveBeenCalledWith('/verificar-email?email=ana%40example.com');
  });
});

describe('criar o estúdio', () => {
  it('só grava no terceiro passo, com tudo o que foi digitado', async () => {
    rpc.mockResolvedValue({ error: null });
    await abrir(<CriarEmpresaForm/>);
    digitar(campos()[0], ' Studio Bella ');
    await enviar();
    expect(rpc).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(campos()[0]);
    digitar(campos()[0], '11999998888'); digitar(campos()[1], 'Rua A, 10');
    await enviar();
    expect(rpc).not.toHaveBeenCalled();
    await enviar();
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls[0][0]).toBe('criar_empresa_completo');
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_nome: 'Studio Bella', p_telefone: '(11) 99999-8888' });
    expect(rpc.mock.calls[0][1].p_endereco).toContain('Rua A, 10');
    expect(rota.push).toHaveBeenCalledWith('/dashboard');
    await enviar();
    expect(rpc).toHaveBeenCalledTimes(1);
  });
  it('grava as categorias marcadas e digitadas no estúdio criado, e abre mesmo se elas falharem', async () => {
    rpc.mockResolvedValue({ data: 'emp-1', error: null });
    const gravar = vi.spyOn(categorias, 'adicionarCategorias').mockRejectedValue(new Error('rede'));
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
    await abrir(<CriarEmpresaForm/>);
    digitar(campos()[0], 'Studio Bella');
    await enviar(); await enviar();
    const botao = (t: string) => [...caixa.querySelectorAll<HTMLButtonElement>('form button')].find(b => b.textContent === t)!;
    await act(async () => { botao('Unhas').click(); });
    digitar(campos()[0], 'Massagem');
    await act(async () => { botao('Adicionar').click(); });
    // O que ficou digitado também vale; nome igual ao de uma sugestão marca a sugestão.
    digitar(campos()[0], 'cílios');
    await enviar();
    expect(gravar.mock.calls[0].slice(1)).toEqual(['emp-1', ['unhas', 'cilios'], ['Massagem']]);
    expect(rota.push).toHaveBeenCalledWith('/dashboard');
    gravar.mockRestore(); erro.mockRestore();
  });
  it('voltar mantém o nome', async () => {
    await abrir(<CriarEmpresaForm/>);
    digitar(campos()[0], 'Studio Bella');
    await enviar();
    await act(async () => { [...caixa.querySelectorAll('button')].find(b => b.textContent === 'Voltar')!.click(); });
    expect(campos()[0].value).toBe('Studio Bella');
  });
});

describe('redefinir a senha', () => {
  it('encerra a sessão do link depois de salvar e leva o foco ao título', async () => {
    auth.updateUser.mockResolvedValue({ error: null });
    await abrir(<Redefinir/>);
    digitar(campos()[0], 'segredo-novo'); digitar(campos()[1], 'segredo-novo');
    await enviar();
    expect(auth.updateUser).toHaveBeenCalledWith({ password: 'segredo-novo' });
    expect(auth.signOut).toHaveBeenCalledTimes(1);
    expect(document.activeElement?.textContent).toBe('Senha redefinida!');
  });
  it('sem sessão mostra o link vencido', async () => {
    auth.getUser.mockResolvedValueOnce({ data: { user: null } } as never);
    await abrir(<Redefinir/>);
    expect(alerta()).toContain('inválido ou já expirou');
    expect(campos()).toHaveLength(0);
  });
});
