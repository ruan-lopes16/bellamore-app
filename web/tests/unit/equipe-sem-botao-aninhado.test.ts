/**
 * Achado da verificação visual (2026-11-21): o cabeçalho do cartão da profissional na Equipe era um
 * <button> com outro <button> (lápis) e links dentro — HTML inválido e erro de hidratação no React.
 * Redesign (2026-12): a lista virou tabela/lista simples; telefone, WhatsApp, editar e exceções ficam
 * no painel da profissional, então nenhuma linha clicável tem botão ou link dentro.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const equipe = readFileSync(join(__dirname, '..', '..', 'app', '(app)', 'equipe', 'page.tsx'), 'utf8').replace(/\r\n/g, '\n');

function corpoDe(nome: string) {
  const i = equipe.indexOf(`function ${nome}(`);
  expect(i).toBeGreaterThan(-1);
  return equipe.slice(i, equipe.indexOf('\nfunction ', i + 10));
}

describe('Equipe: linha da profissional sem botão aninhado', () => {
  it('a linha clicável não tem botão nem link dentro', () => {
    const linha = corpoDe('LinhaProf');
    expect(linha).toContain('<tr onClick={onAbrir}');
    expect(linha).toContain('<button type="button" onClick={onAbrir}');
    expect(linha.match(/<button/g)?.length).toBe(1);
    expect(linha).not.toMatch(/<a |<Link /);
  });
  it('contato, editar e exceções ficam no painel', () => {
    const painel = corpoDe('PainelProf');
    expect(painel).toContain('contatosCliente(prof.user.telefone)');
    expect(painel).toContain('onClick={onEditInfo}');
    expect(painel).toContain('/configuracoes?aba=permissoes&membro=');
  });
});
