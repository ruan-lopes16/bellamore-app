import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { telaConfiguracoes } from './fixtures/telas';

const raiz = join(process.cwd(), '..');
const ler = (p: string) => readFileSync(join(raiz, p), 'utf8');
const AGENDA_WEB = ler('web/app/(app)/agenda/page.tsx');
const FICHA_WEB = ler('web/app/(app)/clientes/[id]/page.tsx');
const AGENDA_APP = ler('mobile/app/(empresa)/novo-agendamento.tsx');
const CONFIG_WEB = telaConfiguracoes();
const CONFIG_APP = ler('mobile/app/(empresa)/configuracoes.tsx');

describe('Saldo da cliente — telas', () => {
  it('agendamento grava o adiantado como crédito de saldo (web, ficha e app)', () => {
    for (const f of [AGENDA_WEB, FICHA_WEB, AGENDA_APP]) {
      expect(f).toContain('buildCreditoSaldoInsert');
      expect(f).not.toContain('buildPagamentoAdiantadoInsert');
    }
  });
  it('agendamento mostra o saldo disponível da cliente (web, ficha e app)', () => {
    for (const f of [AGENDA_WEB, FICHA_WEB, AGENDA_APP]) expect(f).toContain('carregarSaldoDisponivel');
  });
  it('configurações têm a expiração do saldo (web e app)', () => {
    for (const f of [CONFIG_WEB, CONFIG_APP]) {
      expect(f).toContain('saldo_expira_ativo');
      expect(f).toContain('saldo_validade_dias');
      expect(f).toMatch(/Informe a validade em dias\.|return MSG_VALIDADE_INVALIDA/);
    }
  });
});

const COMANDA_WEB = ler('web/app/(app)/comanda/page.tsx');
const COMANDA_APP = ler('mobile/app/(empresa)/nova-comanda.tsx');

describe('Saldo da cliente — comanda', () => {
  it('carrega o saldo e cria o split de saldo (web e app)', () => {
    for (const f of [COMANDA_WEB, COMANDA_APP]) {
      expect(f).toContain('carregarSaldoDisponivel');
      expect(f).toContain('saldoParaUsar');
      expect(f).toMatch(/metodo:\s*'saldo'/);
      expect(f).toContain('Não usar saldo');
    }
  });
});

describe('Saldo da cliente — ficha', () => {
  it('ficha mostra o cartão de saldo (web e app)', () => {
    expect(ler('web/app/(app)/clientes/[id]/page.tsx')).toContain('<SaldoCliente');
    expect(ler('mobile/app/(empresa)/cliente/[id].tsx')).toContain('<SaldoCliente');
  });
  it('componentes lançam crédito e ajuste (web e app)', () => {
    for (const p of ['web/components/SaldoCliente.tsx', 'mobile/components/SaldoCliente.tsx']) {
      const f = ler(p);
      expect(f).toContain('lancarCredito');
      expect(f).toContain('lancarAjuste');
      expect(f).toContain('Não expira');
      expect(f).not.toContain('…');
    }
  });
});

describe('Saldo da cliente — financeiro', () => {
  it('financeiro mostra o saldo de clientes em aberto (web e app)', () => {
    expect(ler('web/app/(app)/financeiro/page.tsx')).toContain('carregarSaldoEmAberto');
    expect(ler('mobile/app/(empresa)/financeiro.tsx')).toContain('carregarSaldoEmAberto');
  });
});
