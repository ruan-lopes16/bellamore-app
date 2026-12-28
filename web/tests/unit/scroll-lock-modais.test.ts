import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const read = (file: string) => readFileSync(resolve(__dirname, '../..', file), 'utf8');

/**
 * Recorta o inicio do corpo de um componente para checar que a chamada do hook
 * esta nele, e nao em outro componente do mesmo arquivo. A janela de 3000
 * caracteres cobre com folga a assinatura mais longa do projeto (NovoAgModal da
 * Agenda) ate a primeira linha do corpo.
 */
function inicioDoComponente(src: string, nome: string): string {
  const inicio = src.indexOf(`function ${nome}(`);
  expect(inicio, `componente ${nome} nao encontrado no arquivo`).toBeGreaterThan(-1);
  return src.slice(inicio, inicio + 3000);
}

const modaisAutonomos: [string, string[]][] = [
  ['app/(app)/agenda/page.tsx',        ['NovoAgModal', 'NovoBloqueioModal', 'AvaliacaoModal']],
  ['app/(app)/clientes/page.tsx',      ['NovoClienteModal']],
  ['app/(app)/clientes/[id]/page.tsx', ['NovoAgModal']],
  ['app/(app)/equipe/ConvidarGaveta.tsx', ['ConvidarGaveta']],
  ['app/(app)/equipe/PessoaGaveta.tsx',   ['PessoaGaveta']],
  ['app/(app)/estoque/ProdutoModal.tsx',   ['ProdutoModal']],
  ['app/(app)/estoque/MovimentoModal.tsx', ['MovimentoModal']],
  ['app/(app)/estoque/CompraModal.tsx',    ['CompraModal']],
  ['app/(app)/estoque/UnidadesModal.tsx',  ['UnidadesModal']],
  ['app/(app)/financeiro/DespesaGaveta.tsx',  ['LancarGaveta', 'EditarDespesaGaveta']],
  ['app/(app)/financeiro/RetiradaGaveta.tsx', ['RetiradaGaveta']],
  ['components/pacotes/PacoteForm.tsx',        ['PacoteForm']],
  ['components/pacotes/VenderPacoteModal.tsx', ['VenderPacoteModal']],
  ['app/(app)/pacotes/VendidoGaveta.tsx',      ['VendidoGaveta']],
  ['app/(app)/servicos/ServicoGaveta.tsx',     ['ServicoGaveta']],
  ['app/(app)/servicos/CategoriasGaveta.tsx',  ['CategoriasGaveta']],
];

describe('trava de scroll nos modais autonomos', () => {
  it.each(modaisAutonomos)('%s importa o hook', (arquivo) => {
    expect(read(arquivo)).toContain("import { useScrollLock } from '@/lib/useScrollLock';");
  });

  it.each(modaisAutonomos.flatMap(([arquivo, comps]) =>
    comps.map((comp) => [arquivo, comp] as [string, string]),
  ))('%s: %s chama useScrollLock()', (arquivo, componente) => {
    expect(inicioDoComponente(read(arquivo), componente)).toContain('useScrollLock();');
  });
});

describe('trava de scroll nos modais embutidos', () => {
  it('condiciona a trava ao estado que abre cada modal', () => {
    // lg:hidden — o modal nem existe no desktop, travar la seria bug
    expect(read('app/(app)/agenda/page.tsx'))
      .toContain('useScrollLock(!!agSel, { apenasMobile: true })');
    expect(read('components/Sidebar.tsx'))
      .toContain('useScrollLock(maisAberto, { apenasMobile: true })');

    expect(read('app/(app)/comissoes/ComissoesGestorView.tsx'))
      .toContain('useScrollLock(!!pagando)');
    // ConfirmDialog faz `if (!open) return null` — o hook fica acima do early
    // return, senao viola as regras dos hooks.
    expect(read('components/ConfirmDialog.tsx'))
      .toContain('useScrollLock(open)');
  });

  it('nenhum componente com .bm-modal ficou sem a trava', () => {
    // 23 componentes: 17 autonomos (16 + ConfirmarPagamentoTaxaModal, forma
    // de pagamento das taxas) + 5 embutidos da entrega de zoom, mais o
    // DetalheAtendimentoModal do historico da cliente.
    const porArquivo: Record<string, number> = {
      'app/(app)/agenda/page.tsx':                   6, // + Detalhes em gaveta (Semana e lista do Mês) e Bloqueios pendentes
      'app/(app)/clientes/page.tsx':                 1,
      'app/(app)/clientes/[id]/page.tsx':            2, // remover cliente virou ConfirmDialog, que tem a própria trava
      'app/(app)/comissoes/ComissoesGestorView.tsx': 1,
      'app/(app)/equipe/ConvidarGaveta.tsx':         1, // etapa 5: editar os dados acontece dentro da gaveta da pessoa
      'app/(app)/equipe/PessoaGaveta.tsx':           1,
      'app/(app)/estoque/ProdutoModal.tsx':          1, // etapa 3 do protótipo: cada gaveta no próprio arquivo
      'app/(app)/estoque/MovimentoModal.tsx':        1,
      'app/(app)/estoque/CompraModal.tsx':           1,
      'app/(app)/estoque/UnidadesModal.tsx':         1,
      'app/(app)/financeiro/DespesaGaveta.tsx':      2, // etapa 4 do protótipo: Lançar e Editar despesa; confirmações no ConfirmDialog
      'app/(app)/financeiro/RetiradaGaveta.tsx':     1,
      'components/pacotes/PacoteForm.tsx':           1, // pacotes: modais extraídos da página (Task 5)
      'components/pacotes/VenderPacoteModal.tsx':    1,
      'app/(app)/pacotes/VendidoGaveta.tsx':         1, // etapa 5: as sessões ficam dentro da gaveta do vendido
      'app/(app)/servicos/ServicoGaveta.tsx':        1,
      'app/(app)/servicos/CategoriasGaveta.tsx':     1,
      'components/ConfirmDialog.tsx':                1,
      'components/Sidebar.tsx':                      1,
    };

    for (const [arquivo, esperado] of Object.entries(porArquivo)) {
      const src = read(arquivo);
      expect(src, `${arquivo} nao importa o hook`)
        .toContain("import { useScrollLock } from '@/lib/useScrollLock';");
      // A linha de import nao casa: ela nao tem parentese depois do nome.
      const chamadas = src.match(/useScrollLock\(/g) ?? [];
      expect(chamadas.length, `${arquivo} deveria ter ${esperado} chamada(s)`)
        .toBe(esperado);
    }
  });
});
