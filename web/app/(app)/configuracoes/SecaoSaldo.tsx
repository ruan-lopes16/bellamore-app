'use client';

import { LinhaChave } from '@/components/Campos';
import type { RegrasSaldo } from '@shared/saldo-cliente';
import type { CamposEmpresa, MudarCampos } from './tipos';

const PRAZOS = [
  { dias: '30', label: '30 dias' }, { dias: '60', label: '60 dias' }, { dias: '90', label: '90 dias' },
  { dias: '180', label: '6 meses' }, { dias: '365', label: '1 ano' },
];
const PAGA: { key: 'pagaServicos' | 'pagaExtras' | 'pagaProdutos' | 'pagaPacotes'; label: string }[] = [
  { key: 'pagaServicos', label: 'Serviços (atendimentos)' },
  { key: 'pagaExtras', label: 'Serviços extras da comanda' },
  { key: 'pagaProdutos', label: 'Produtos' },
  { key: 'pagaPacotes', label: 'Pacotes' },
];

export function SecaoSaldo({ campos, mudar, podeEditar }: { campos: CamposEmpresa; mudar: MudarCampos; podeEditar: boolean }) {
  const { regrasSaldo } = campos;
  const mudarRegra = (parte: Partial<RegrasSaldo>) => mudar({ regrasSaldo: { ...regrasSaldo, ...parte } });
  return (
    <>
      <p className="cf-apoio">Pagamento adiantado e devolução viram saldo, que a cliente usa na comanda como forma de pagamento.</p>
      <LinhaChave titulo="Saldo de cliente expira" ligado={campos.saldoExpiraAtivo} disabled={!podeEditar} onChange={v => mudar({ saldoExpiraAtivo: v })}>
        Vale para os próximos lançamentos. Cada lançamento pode ter outra validade.
      </LinhaChave>
      {campos.saldoExpiraAtivo && (
        <div className="cf-dentro cf-prazo">
          <label className="pc-campo"><span>Validade (dias)</span>
            <input value={campos.saldoValidadeDias} onChange={e => mudar({ saldoValidadeDias: e.target.value.replace(/\D/g, '') })}
              inputMode="numeric" placeholder="90" disabled={!podeEditar} aria-label="Validade do saldo em dias" autoComplete="off"/>
          </label>
          <div className="pc-filtros" role="group" aria-label="Prazos comuns">
            {PRAZOS.map(p => (
              <button key={p.dias} type="button" disabled={!podeEditar} aria-pressed={campos.saldoValidadeDias === p.dias}
                onClick={() => mudar({ saldoValidadeDias: p.dias })}>{p.label}</button>
            ))}
          </div>
        </div>
      )}
      {regrasSaldo.disponivel && (
        <>
          <LinhaChave titulo="Troco da comanda pode virar saldo" ligado={regrasSaldo.aceitaTroco} disabled={!podeEditar} onChange={v => mudarRegra({ aceitaTroco: v })}>
            Na comanda, o troco pode ficar como saldo da cliente em vez de ser devolvido (só com cliente cadastrada).
          </LinhaChave>
          <h3>O saldo pode pagar</h3>
          {PAGA.map(p => (
            <LinhaChave key={p.key} titulo={p.label} ligado={regrasSaldo[p.key]} disabled={!podeEditar} onChange={v => mudarRegra({ [p.key]: v })}/>
          ))}
        </>
      )}
    </>
  );
}
