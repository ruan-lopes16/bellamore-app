import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const root = join(__dirname, '..', '..', '..');
const pagina = readFileSync(join(root, 'web/app/(app)/clientes/page.tsx'), 'utf8');

describe('Clientes web: lista com segmentos únicos', () => {
  it('usa as funções de shared em vez de regra local', () => {
    expect(pagina).toContain('@shared/clientes-segmentos');
    expect(pagina).toContain('@shared/clientes-consultas');
    for (const f of ['contarFiltros', 'filtrarClientes', 'tagsDaLinha', 'agregarClientes', 'carregarBaseClientes']) {
      expect(pagina).toContain(f + '(');
    }
    // O texto da etiqueta sai de tagsDaLinha (shared), e a cor é achada pelo mesmo rótulo.
    // A página só escolhe os rótulos dos filtros.
    expect(pagina).toContain('ROTULO_FILTRO[');
    expect(pagina).toContain('COR_TAG_CLIENTE[');
    expect(readFileSync(join(process.cwd(), 'app/(app)/clientes/corTagCliente.ts'), 'utf8')).toContain('ROTULO_SEGMENTO');
    expect(pagina).not.toMatch(/limit\(5000\)/);
    expect(pagina).not.toMatch(/visitaMap|segmentoAtivo|loadingVisitas/);
    expect(pagina).not.toMatch(/key: 'segmentos'/);
  });

  it('filtros com contagem (os cartões de segmento viraram filtros no redesign), busca', () => {
    expect(pagina).not.toContain('CARTOES_CLIENTES');
    expect(pagina).toContain('Buscar por nome, telefone ou e-mail');
    expect(pagina).toMatch(/setFiltro\(/);
    expect(pagina).toContain('FILTROS_CLIENTES'); // ordem e rótulos dos filtros em shared
  });

  it('linha mostra tags e última visita, sem valor (fica no perfil); erro vira aviso', () => {
    expect(pagina).toContain('ultimaVisita');
    expect(pagina).not.toContain('totalGasto');
    expect(pagina).toMatch(/erroCarga/);
    expect(pagina).toContain('role="alert"');
  });

  it('modal de cadastro grava o endereço serializado', () => {
    expect(pagina).toContain('serializarEndereco');
    for (const c of ['Logradouro', 'Número', 'Bairro', 'Complemento']) expect(pagina).toContain(c);
    expect(pagina).toMatch(/endereco:\s*serializarEndereco/);
  });

  it('mantém a permissão de cadastrar', () => {
    expect(pagina).toContain("pode('clientes.cadastrar')");
  });
});
