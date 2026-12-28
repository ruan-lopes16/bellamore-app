import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const readWeb = (f: string) => readFileSync(resolve(__dirname, '../..', f), 'utf8');

describe('agenda web — cancelado oculto', () => {
  const src = readWeb('app/(app)/agenda/page.tsx');

  it('filtra cancelado nas duas queries de agendamentos (dia e mês)', () => {
    // fetchDia: filtro dentro da própria query de agendamentos do dia.
    expect(src).toMatch(/from\('agendamentos'\)[\s\S]{0,800}\.neq\('status', 'cancelado'\)/);
    // fetchMes: filtro na query dos itens do calendário.
    expect(src).toMatch(/select\(`id, data_hora_inicio, status,[\s\S]{0,500}\.neq\('status', 'cancelado'\)/);
    // backstop: exatamente essas duas ocorrências, nada a mais.
    const ocorrencias = src.match(/\.neq\('status', 'cancelado'\)/g) ?? [];
    expect(ocorrencias.length).toBe(2);
  });

  it('deriva a lista visível sem os cancelados', () => {
    expect(src).toMatch(/const agsVisiveis\s*=\s*useMemo\(/);
    expect(src).toMatch(/ags\.filter\(\s*a\s*=>\s*a\.status !== 'cancelado'\s*\)/);
    // O filtro do agsVisiveis é exatamente o check de cancelado — sem faltou, sem AND/OR.
    expect(src).toMatch(/agsVisiveis\s*=\s*useMemo\(\s*\n?\s*\(\)\s*=>\s*ags\.filter\(a => a\.status !== 'cancelado'\),\s*\n?\s*\[ags\],?\s*\n?\s*\)/);
  });

  it('as três chamadas de view recebem a lista sem cancelados, não o ags cru', () => {
    // TimelineView recebe agsVisiveis; SemanaView e ListaDia recebem agsDaLista, que é
    // agsVisiveis filtrado pela barra de busca (nunca o ags cru, com cancelados).
    // agsDaTela = agsVisiveis recortado ao dia (Dia e Mês) ou à semana carregada.
    expect(src).toMatch(/agsDaTela = useMemo\(\s*\(\) => porSemana \? agsVisiveis : agsVisiveis\.filter\(/);
    expect((src.match(/ags=\{agsDaTela\}/g) ?? []).length).toBeGreaterThanOrEqual(1);
    expect((src.match(/ags=\{agsDaLista\}/g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect(src).toMatch(/agsDaLista = useMemo\(\s*\(\) => filtrarPorBusca\(agsDaTela,/);
    // Nenhum call site pode continuar passando ags={ags}.
    expect(src).not.toMatch(/ags=\{ags\}/);
    // O Exportar também precisa da lista filtrada — senão o PDF/XLSX sai com
    // a linha cancelada que já sumiu da tela (mudarStatus não refaz o fetch).
    expect(src).not.toMatch(/getLinhas=\{\(\) => ags\}/);
    expect(src).toMatch(/getLinhas=\{\(\) => agsDaTela\.map/);
  });

  it('mantém "faltou" visível e riscado na timeline', () => {
    const cartao = readWeb('app/(app)/agenda/CartaoDia.tsx');
    expect(cartao).toMatch(/const falta = ag\.status === 'faltou'/);
    expect(cartao).toContain("falta && 'falta'");
    expect(readWeb('app/agenda.css')).toMatch(/\.cartao-dia\.falta b \{\s*text-decoration: line-through;/);
  });
});

const readRepo = (f: string) => readFileSync(resolve(__dirname, '../../..', f), 'utf8');

describe('histórico da cliente no app nativo — cancelado visível', () => {
  // O perfil do app usa a fonte única carregarHistoricoCliente (shared/clientes-consultas).
  const hook = readRepo('mobile/hooks/useClientes.ts');
  const src = readRepo('shared/clientes-consultas.ts');

  it('useClienteDetalhe usa a fonte única, que não filtra cancelado no histórico', () => {
    expect(hook).toContain('carregarHistoricoCliente(');
    // 'cancelado' (masculino) não pode ser filtrado; 'cancelada' (feminino, das taxas) é permitido.
    expect(hook).not.toMatch(/\.neq\('status', 'cancelado'\)/);
    expect(src).not.toMatch(/\.neq\('status', 'cancelado'\)/);
  });

  it('contagem de atendimentos e total gasto seguem só sobre concluído', () => {
    expect(src).toContain("ags.filter(a => a.status === 'concluido')");
  });

  it('a query de histórico continua escopada à cliente', () => {
    expect(src).toMatch(/\.from\('agendamentos'\)[\s\S]{0,400}\.eq\('cliente_id', clienteId\)/);
  });
});
