/**
 * Achado da verificação visual (2026-11-21): o cabeçalho do cartão da profissional na Equipe era um
 * <button> com outro <button> (lápis) e links dentro — HTML inválido e erro de hidratação no React.
 * Etapa 5 do protótipo (2026-12-27): uma lista só, para computador e celular. Cada linha é um botão, e
 * telefone, WhatsApp, editar e permissões ficam na gaveta da pessoa.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const ler = (arquivo: string) => readFileSync(join(__dirname, '..', '..', 'app', '(app)', 'equipe', arquivo), 'utf8').replace(/\r\n/g, '\n');

describe('Equipe: linha da profissional sem botão aninhado', () => {
  it('cada linha é um botão só, sem botões ou links dentro', () => {
    const lista = ler('ListaEquipe.tsx');
    const linha = lista.slice(lista.indexOf('function Linha('));
    expect(linha.startsWith('function Linha(')).toBe(true);
    expect(linha.match(/<button/g)).toHaveLength(1);
    expect(linha).toContain('onClick={() => onAbrir(prof)}');
    expect(linha).toContain('aria-label={`Abrir perfil de ${prof.user.nome}`}');
    expect(linha).not.toMatch(/<a |<Link /);
  });
  it('contato, editar e permissões ficam na gaveta da pessoa', () => {
    const gaveta = ler('PessoaGaveta.tsx');
    expect(gaveta).toContain('contatosCliente(prof.user.telefone)');
    expect(gaveta).toContain('Editar dados');
    expect(gaveta).toContain('/configuracoes?aba=permissoes&membro=');
  });
});
