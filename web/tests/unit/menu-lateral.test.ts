// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { alternarMenu, assinarMenu, menuRecolhido, MENU_KEY, MENU_NOFLASH_SCRIPT } from '@/lib/menu-lateral';

const ler = (p: string) => readFileSync(resolve(__dirname, '../..', p), 'utf8');

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  delete document.documentElement.dataset.menu;
});

describe('menu lateral recolhido', () => {
  it('recolhe, expande, guarda a escolha e avisa quem assina', () => {
    const aviso = vi.fn();
    const parar = assinarMenu(aviso);
    alternarMenu();
    expect(menuRecolhido()).toBe(true);
    expect(localStorage.getItem(MENU_KEY)).toBe('1');
    alternarMenu();
    expect(menuRecolhido()).toBe(false);
    expect(localStorage.getItem(MENU_KEY)).toBe('0');
    parar();
    alternarMenu();
    expect(aviso).toHaveBeenCalledTimes(2);
  });

  it('com o armazenamento bloqueado continua valendo na aba', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('bloqueado'); });
    expect(() => alternarMenu()).not.toThrow();
    expect(menuRecolhido()).toBe(true);
  });

  it('o script do <head> recolhe só com a escolha salva', () => {
    new Function(MENU_NOFLASH_SCRIPT)();
    expect(menuRecolhido()).toBe(false);
    localStorage.setItem(MENU_KEY, '1');
    new Function(MENU_NOFLASH_SCRIPT)();
    expect(menuRecolhido()).toBe(true);
  });

  it('menu e conteúdo usam a mesma largura, e o botão diz se está aberto', () => {
    expect(ler('app/layout.tsx')).toContain('MENU_NOFLASH_SCRIPT');
    expect(ler('components/AppLayout.tsx')).toContain('lg:ml-[var(--bm-rail)]');
    const menu = ler('components/Sidebar.tsx');
    expect(menu).toContain('w-[var(--bm-rail)]');
    expect(menu).toContain('aria-expanded={!recolhido}');
  });

  it('o nome do estúdio aparece inteiro e o botão de recolher fica no topo', () => {
    const menu = ler('components/Sidebar.tsx');
    const topo = menu.slice(menu.indexOf('bm-rail-topo'), menu.indexOf('aria-label="Menu principal"'));
    expect(topo).toContain('{empresaNome}</p>');
    expect(topo).not.toContain('truncate');
    expect(topo).toContain('alternarMenu()');
  });

  it('a tela atual usa a cor do menu, definida no tema claro e no escuro', () => {
    const css = ler('app/globals.css');
    expect(css.match(/--color-rail-on:/g)).toHaveLength(2);
    expect(css.match(/--color-rail-on-ink:/g)).toHaveLength(2);
    expect(css).toMatch(/\.bm-rail-marca \{\s*background: var\(--color-rail-on\)/);
  });
});
