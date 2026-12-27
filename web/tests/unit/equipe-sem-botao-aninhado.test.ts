/**
 * Achado da verificação visual (2026-11-21): o cabeçalho do cartão da profissional na Equipe era um
 * <button> com outro <button> (lápis) e links dentro — HTML inválido e erro de hidratação no React.
 * Redesign (2026-12): a lista virou tabela/lista simples; telefone, WhatsApp, editar e exceções ficam
 * no painel da profissional. Cada apresentação tem um botão de abertura, sem ações aninhadas.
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
  it('tabela e lista têm um botão cada, sem botões ou links aninhados', () => {
    const linha = corpoDe('LinhaProf');
    const [tabela, lista] = linha.split('</tr>');
    expect(tabela).toContain('<tr onClick={onAbrir}');
    expect(tabela).toContain('aria-label={`Abrir perfil de ${prof.user.nome}`}');
    expect(lista).toContain('<button type="button" onClick={onAbrir}');
    expect(tabela.match(/<button/g)).toHaveLength(1);
    expect(lista.match(/<button/g)).toHaveLength(1);
    expect(linha).not.toMatch(/<a |<Link /);
  });
  it('contato, editar e exceções ficam no painel', () => {
    const painel = corpoDe('PainelProf');
    expect(painel).toContain('contatosCliente(prof.user.telefone)');
    expect(painel).toContain('onClick={onEditInfo}');
    expect(painel).toContain('/configuracoes?aba=permissoes&membro=');
  });
});
