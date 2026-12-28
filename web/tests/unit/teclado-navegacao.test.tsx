import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AreaEstudio } from '@/components/BarraEstudio';
import { ExportButton } from '@/components/ExportButton';
import { ModalTeclado } from '@/components/ModalTeclado';

vi.mock('next/navigation', () => ({ usePathname: () => '/clientes' }));
vi.mock('@/lib/supabase/client', () => ({ createClient: vi.fn() }));
vi.mock('@/lib/export', () => ({ exportToXLSX: vi.fn(), exportToPDF: vi.fn() }));

afterEach(cleanup);

function Edicao() {
  const [editar, abrir] = useState(false);
  const [aviso, confirmar] = useState(false);
  return <>
    <button onClick={() => abrir(true)}>Editar</button>
    {editar && <ModalTeclado aria-label="Edição" aoFechar={() => abrir(false)}>
      <input aria-label="Cliente" />
      <button disabled>Inativo</button>
      <button onClick={() => confirmar(true)}>Salvar</button>
      {aviso && <ModalTeclado aria-label="Aviso" aoFechar={() => confirmar(false)}>
        <button>Confirmar</button>
        <button data-foco-inicial>Voltar</button>
      </ModalTeclado>}
    </ModalTeclado>}
  </>;
}

describe('Foco entre regiões do sistema', () => {
  it('recupera o teclado se a ação que tinha foco desaparece', async () => {
    const fechar = vi.fn();
    const { rerender } = render(<ModalTeclado aoFechar={fechar}><button>Remover item</button></ModalTeclado>);
    expect(screen.getByText('Remover item')).toHaveFocus();
    rerender(<ModalTeclado aoFechar={fechar}><input aria-label="Adicionar item" /></ModalTeclado>);
    const adicionar = screen.getByLabelText('Adicionar item');
    await waitFor(() => expect(adicionar).toHaveFocus());
    fireEvent.keyDown(adicionar, { key: 'Escape' });
    expect(fechar).toHaveBeenCalledOnce();
  });

  it('mantém o ciclo de Tab no diálogo superior e devolve o foco a cada acionador ao sair', async () => {
    render(<Edicao />);
    const editar = screen.getByText('Editar');
    editar.focus();
    fireEvent.click(editar);
    const cliente = screen.getByLabelText('Cliente');
    const salvar = screen.getByText('Salvar');
    expect(cliente).toHaveFocus();
    fireEvent.keyDown(cliente, { key: 'Tab', shiftKey: true });
    expect(salvar).toHaveFocus();
    fireEvent.keyDown(salvar, { key: 'Tab' });
    expect(cliente).toHaveFocus();
    salvar.focus();
    fireEvent.click(salvar);
    const voltar = screen.getByText('Voltar');
    expect(voltar).toHaveFocus();
    editar.focus();
    expect(voltar).toHaveFocus();
    fireEvent.keyDown(voltar, { key: 'Escape' });
    await waitFor(() => expect(salvar).toHaveFocus());
    fireEvent.keyDown(salvar, { key: 'Escape' });
    await waitFor(() => expect(editar).toHaveFocus());
  });

  it('as setas percorrem apenas abas disponíveis do mesmo grupo', () => {
    const ativar = vi.fn();
    render(<AreaEstudio>
      <div role="tablist">
        <button role="tab">Ativas</button>
        <button role="tab" disabled>Novas</button>
        <button role="tab" tabIndex={-1} onClick={ativar}>Inativas</button>
      </div>
      <div role="tablist"><button role="tab">Hoje</button></div>
    </AreaEstudio>);
    const ativas = screen.getByText('Ativas');
    const inativas = screen.getByText('Inativas');
    fireEvent.keyDown(ativas, { key: 'ArrowRight' });
    expect(inativas).toHaveFocus();
    expect(ativar).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(inativas, { key: 'ArrowRight' });
    expect(ativas).toHaveFocus();
  });

  it('percorre os formatos de exportação no portal e cancela sem gerar um arquivo', () => {
    const linhas = vi.fn(() => []);
    render(<ExportButton definicao={{ arquivo: 'teste', titulo: 'Teste', colunas: [] }} getLinhas={linhas} />);
    const exportar = screen.getByRole('button', { name: 'Exportar' });
    fireEvent.keyDown(exportar, { key: 'ArrowUp' });
    const pdf = screen.getByRole('menuitem', { name: /PDF/ });
    const excel = screen.getByRole('menuitem', { name: /Excel/ });
    expect(pdf).toHaveFocus();
    fireEvent.keyDown(pdf, { key: 'ArrowDown' });
    expect(excel).toHaveFocus();
    fireEvent.keyDown(excel, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(exportar).toHaveFocus();
    expect(linhas).not.toHaveBeenCalled();
  });
});
