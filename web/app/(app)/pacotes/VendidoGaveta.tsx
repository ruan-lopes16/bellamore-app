'use client';

/**
 * Pacote de uma cliente: quanto falta usar, validade, cobrança, sessões (GerenciarSessoes) e as ações
 * que a pessoa pode fazer (marcar combo como utilizado, excluir). Validade e valor não mudam aqui.
 */
import Link from 'next/link';
import { CalendarPlus, Trash2 } from 'lucide-react';
import { Gaveta } from '@/components/Gaveta';
import { GerenciarSessoes } from '@/components/pacotes/GerenciarSessoes';
import { useScrollLock } from '@/lib/useScrollLock';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { estaACobrar, resumoSaldoPacote } from '@shared/pacotes';
import { SelosVendido } from './Vendidos';
import { fmtData, textoItens, type Vendido } from './tipos';

export function VendidoGaveta({ v, empresaId, acoes, marcando, onMarcarCombo, onExcluir, onMudou, onClose }: {
  v: Vendido;
  empresaId: string;
  acoes: { excluir: boolean; marcarCombo: boolean; gerenciarSessoes: boolean; lancarAvulsa: boolean; vincularDeOutras: boolean };
  marcando: boolean;
  onMarcarCombo: () => void;
  onExcluir: () => void;
  /** Uma sessão mudou: a tela recarrega, com a gaveta aberta. */
  onMudou: () => void;
  onClose: () => void;
}) {
  useScrollLock();
  const aCobrar = estaACobrar(v);
  const ativo = v.statusExibido === 'ativo';
  return (
    <Gaveta titulo={v.cliente.nome} apoio={v.pacote.nome} aoFechar={onClose} focoNoFechar>
      <div className="gaveta-corpo">
        <SelosVendido v={v}/>
        <dl className="pac-dados">
          <div><dt>Entram</dt><dd>{textoItens(v.pacote.servicos)}</dd></div>
          {v.pacote.controla_sessoes && <div><dt>Saldo</dt><dd>{resumoSaldoPacote(v.pacote.servicos, v.usadas).texto}</dd></div>}
          <div><dt>Vendido em</dt><dd>{v.data_inicio ? fmtData(v.data_inicio) : '—'}</dd></div>
          <div><dt>Válido até</dt><dd>{fmtData(v.data_validade)}</dd></div>
          <div><dt>{aCobrar ? 'Valor a cobrar' : 'Valor pago'}</dt><dd>{v.valor_pago != null ? fmtBRL(v.valor_pago) : '—'}</dd></div>
          {v.observacao && <div><dt>Observação</dt><dd>{v.observacao}</dd></div>}
        </dl>
        {aCobrar && <p className="pc-nota ambar"><span>Vendido com “Cobrar na comanda”. O pagamento entra quando a comanda da cliente for fechada.</span></p>}
        {v.pacote.controla_sessoes && acoes.gerenciarSessoes && (
          <GerenciarSessoes
            pc={{ id: v.id, cliente: v.cliente, total: v.total, pacote: { nome: v.pacote.nome, servicos: v.pacote.servicos.map(s => ({ servico_id: s.servico_id, nome: s.nome })) } }}
            empresaId={empresaId}
            podeLancarAvulsa={acoes.lancarAvulsa}
            vincularDeOutras={acoes.vincularDeOutras}
            onChanged={onMudou}/>
        )}
      </div>
      <div className="gaveta-pe">
        {acoes.excluir && (
          <button type="button" className="cmd-botao pc-lixo" onClick={onExcluir} title="Excluir pacote vendido" aria-label={`Excluir o pacote vendido de ${v.cliente.nome}`}><Trash2 size={18}/></button>
        )}
        {ativo && !v.pacote.controla_sessoes && acoes.marcarCombo && (
          <button type="button" className="cmd-botao" onClick={onMarcarCombo} disabled={marcando}>{marcando ? 'Salvando...' : 'Marcar como utilizado'}</button>
        )}
        {ativo && v.cliente.id
          ? <Link href={`/clientes/${v.cliente.id}?agendar=1`} className="cmd-botao cheio"><CalendarPlus size={17}/>Agendar</Link>
          : <button type="button" className="cmd-botao cheio" onClick={onClose}>Fechar</button>}
      </div>
    </Gaveta>
  );
}
