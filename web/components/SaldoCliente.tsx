'use client';

/**
 * Saldo da cliente na ficha (spec docs/specs/2026-12-11-saldo-cliente.md): disponível, extrato,
 * "Adicionar saldo" (qualquer membro) e "Devolver ou corrigir" (só gestora/dona; a RLS confere).
 * As regras ficam em `@shared/saldo-cliente`; as leituras e gravações em `@shared/saldo-cliente-consultas`.
 */
import { ModalTeclado } from '@/components/ModalTeclado';
import { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { Wallet, Plus, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { Sk } from '@/components/Skeleton';
import { Secret } from '@/components/privacy';
import { METODOS_ADIANTADO } from '@/components/PagamentoAdiantadoCampo';
import { parseValorBR } from '@shared/comanda-fechamento';
import { formatarMoeda } from '@shared/moeda';
import { mensagemErroBanco } from '@shared/erros';
import {
  buildCreditoSaldoInsert, buildAjusteSaldoInsert, validarCredito, dataMovimento, tituloMovimento,
  MSG_AJUSTE_ACIMA, MSG_VALIDADE_INVALIDA,
  type CreditoCliente, type MetodoCredito, type MovimentoSaldo,
} from '@shared/saldo-cliente';
import {
  carregarCreditosCliente, carregarExtratoCliente, carregarValidadePadraoEmpresa, lancarCredito, lancarAjuste,
} from '@shared/saldo-cliente-consultas';

const supabase = createClient();

const INPUT = 'w-full h-10 px-3 text-sm rounded-lg border border-border bg-surface focus:outline-none focus:border-accent transition';
const dataBR = (iso: string) => format(new Date(iso), 'dd/MM/yyyy');

type Modal = null | 'adicionar' | { ajustar: CreditoCliente };

export function SaldoCliente({ empresaId, clienteId, podeAjustar, onMudou }: {
  empresaId: string;
  clienteId: string;
  /** Gestora ou dona: pode devolver/corrigir um crédito. */
  podeAjustar: boolean;
  /** Depois de gravar (ex.: recarregar o histórico da ficha). */
  onMudou?: () => void;
}) {
  const [creditos, setCreditos] = useState<CreditoCliente[] | null>(null);
  const [extrato, setExtrato] = useState<MovimentoSaldo[]>([]);
  const [erro, setErro] = useState('');
  const [versao, setVersao] = useState(0);
  const [modal, setModal] = useState<Modal>(null);

  useEffect(() => {
    let vivo = true;
    setErro('');
    setCreditos(null);
    Promise.all([carregarCreditosCliente(supabase, clienteId), carregarExtratoCliente(supabase, empresaId, clienteId)])
      .then(([c, e]) => { if (vivo) { setCreditos(c); setExtrato(e); } })
      .catch(e => { if (vivo) { setCreditos([]); setErro(mensagemErroBanco(e as { message?: string }, 'carregar o saldo')); } });
    return () => { vivo = false; };
  }, [empresaId, clienteId, versao]);

  const validos = (creditos ?? []).filter(c => !c.vencido && c.restante > 0);
  const disponivel = Math.round(validos.reduce((s, c) => s + c.restante, 0) * 100) / 100;
  const vencePrimeiro = validos.filter(c => c.expira_em).sort((a, b) => a.expira_em!.localeCompare(b.expira_em!))[0];
  const restantePorCredito = new Map((creditos ?? []).map(c => [c.credito_id, c]));

  function gravou() { setModal(null); setVersao(v => v + 1); onMudou?.(); }

  return (
    <section className="rounded-[10px] border border-border bg-surface">
      <div className="px-4 pt-3.5 pb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[14.5px] font-semibold text-text">Saldo</h2>
        <button type="button" onClick={() => setModal('adicionar')}
          className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-primary hover:underline">
          <Plus size={13} strokeWidth={2.2}/> Adicionar saldo
        </button>
      </div>
      {creditos === null ? (
        <div className="px-4 pb-4"><Sk className="h-10 w-full"/></div>
      ) : erro ? (
        <div className="px-4 pb-4 text-[12.5px] text-rose" role="alert">
          {erro}{' '}
          <button type="button" className="font-semibold underline" onClick={() => setVersao(v => v + 1)}>Tentar de novo</button>
        </div>
      ) : (
        <>
          <div className="px-4 pb-3">
            <p className="text-[22px] font-semibold text-text tabular-nums flex items-center gap-2">
              <Wallet size={18} strokeWidth={2} className="text-text-3"/><Secret>{formatarMoeda(disponivel)}</Secret>
            </p>
            {vencePrimeiro && (
              <p className="text-[12px] text-text-3">
                Vence em {dataBR(vencePrimeiro.expira_em!)}: <Secret>{formatarMoeda(vencePrimeiro.restante)}</Secret>
              </p>
            )}
            {extrato.length === 0 && <p className="text-[13px] text-text-4">Sem saldo.</p>}
          </div>
          {extrato.length > 0 && (
            <div className="divide-y divide-[var(--color-border-soft)] border-t border-[var(--color-border-soft)]">
              {extrato.map(m => {
                const credito = m.tipo === 'credito' ? restantePorCredito.get(m.id) : undefined;
                const positivo = m.tipo === 'credito';
                return (
                  <div key={m.id} className="px-4 py-2.5 flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-semibold text-text break-words">{tituloMovimento(m)}</p>
                      <p className="text-[12px] text-text-3 break-words">
                        {dataBR(dataMovimento(m))}
                        {m.observacao ? ` · ${m.observacao}` : ''}
                        {credito?.vencido && credito.restante > 0 ? ' · Vencido' : ''}
                        {credito?.expira_em && !credito.vencido ? ` · vale até ${dataBR(credito.expira_em)}` : ''}
                      </p>
                      {podeAjustar && credito && credito.restante > 0 && (
                        <button type="button" onClick={() => setModal({ ajustar: credito })}
                          className="text-[12px] font-semibold text-text-2 underline hover:text-primary">
                          Devolver ou corrigir
                        </button>
                      )}
                    </div>
                    <span className={`text-[13px] font-semibold tabular-nums ${positivo ? 'text-green' : 'text-text-2'}`}>
                      <Secret>{`${positivo ? '+' : '−'} ${formatarMoeda(m.valor)}`}</Secret>
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {modal === 'adicionar' && (
        <ModalAdicionar empresaId={empresaId} clienteId={clienteId} onFechar={() => setModal(null)} onGravou={gravou}/>
      )}
      {modal && modal !== 'adicionar' && (
        <ModalAjustar empresaId={empresaId} clienteId={clienteId} credito={modal.ajustar}
          onFechar={() => setModal(null)} onGravou={gravou}/>
      )}
    </section>
  );
}

function Moldura({ titulo, onFechar, children }: { titulo: string; onFechar: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4" onClick={onFechar}>
      <ModalTeclado aoFechar={onFechar} role="dialog" aria-modal="true" aria-label={titulo} onClick={e => e.stopPropagation()}
        className="w-full sm:max-w-md bg-surface rounded-t-2xl sm:rounded-2xl p-5 flex flex-col gap-3 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[16px] font-semibold text-text">{titulo}</h3>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="text-text-3 hover:text-text"><X size={18}/></button>
        </div>
        {children}
      </ModalTeclado>
    </div>
  );
}

function ModalAdicionar({ empresaId, clienteId, onFechar, onGravou }: {
  empresaId: string; clienteId: string; onFechar: () => void; onGravou: () => void;
}) {
  const [valor, setValor] = useState('');
  const [metodo, setMetodo] = useState<MetodoCredito | null>(null);
  const [naoExpira, setNaoExpira] = useState(true);
  const [dias, setDias] = useState('90');
  const [obs, setObs] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  // Validade pré-preenchida pela configuração da empresa.
  useEffect(() => {
    carregarValidadePadraoEmpresa(supabase, empresaId)
      .then(d => { if (d != null) { setNaoExpira(false); setDias(String(d)); } })
      .catch(() => {});
  }, [empresaId]);

  async function salvar() {
    const v = parseValorBR(valor);
    const msg = validarCredito(v);
    if (msg) { setErro(msg); return; }
    const d = Number(dias);
    if (!naoExpira && (!Number.isInteger(d) || d < 1)) { setErro(MSG_VALIDADE_INVALIDA); return; }
    setSalvando(true); setErro('');
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Sessão expirada. Entre de novo.');
      const payload = buildCreditoSaldoInsert({
        empresaId, clienteId, valor: v, metodo, validadeDias: naoExpira ? null : d, observacao: obs, userId: user.id,
      }, new Date().toISOString());
      if (!payload) throw new Error('Informe o valor pago.');
      await lancarCredito(supabase, payload);
      onGravou();
    } catch (e) {
      setErro(mensagemErroBanco(e as { message?: string }, 'adicionar o saldo'));
      setSalvando(false);
    }
  }

  return (
    <Moldura titulo="Adicionar saldo" onFechar={onFechar}>
      <label className="text-[12.5px] font-medium text-text-2">Valor pago
        <div className="relative mt-1">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-text-3 text-sm font-bold">R$</span>
          <input value={valor} onChange={e => setValor(e.target.value)} inputMode="decimal" placeholder="0,00" className={`${INPUT} pl-9`}/>
        </div>
      </label>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Forma de pagamento">
        {METODOS_ADIANTADO.map(m => (
          <button key={m.key} type="button" aria-pressed={metodo === m.key}
            onClick={() => setMetodo(metodo === m.key ? null : (m.key as MetodoCredito))}
            className={`px-2.5 py-1 rounded-lg text-[12px] font-semibold border transition ${
              metodo === m.key ? 'bg-primary text-white border-primary' : 'bg-bg text-text-2 border-border hover:border-primary/40'}`}>
            {m.label}
          </button>
        ))}
      </div>
      <label className="flex items-center gap-2 text-[13px] text-text-2">
        <input type="checkbox" checked={naoExpira} onChange={e => setNaoExpira(e.target.checked)} className="w-4 h-4 accent-primary"/>
        Não expira
      </label>
      {!naoExpira && (
        <label className="text-[12.5px] font-medium text-text-2">Validade (dias)
          <input value={dias} onChange={e => setDias(e.target.value.replace(/\D/g, ''))} inputMode="numeric" className={`${INPUT} mt-1 w-28`}/>
        </label>
      )}
      <label className="text-[12.5px] font-medium text-text-2">Observação (opcional)
        <input value={obs} onChange={e => setObs(e.target.value)} className={`${INPUT} mt-1`}/>
      </label>
      {erro && <p role="alert" className="text-[12.5px] text-rose">{erro}</p>}
      <button type="button" onClick={salvar} disabled={salvando}
        className="h-10 rounded-lg bg-primary text-white text-sm font-semibold disabled:opacity-60">
        {salvando ? 'Salvando' : 'Adicionar'}
      </button>
    </Moldura>
  );
}

function ModalAjustar({ empresaId, clienteId, credito, onFechar, onGravou }: {
  empresaId: string; clienteId: string; credito: CreditoCliente; onFechar: () => void; onGravou: () => void;
}) {
  const [valor, setValor] = useState(credito.restante.toFixed(2).replace('.', ','));
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    const v = parseValorBR(valor);
    if (!(v > 0)) { setErro('Informe o valor.'); return; }
    if (v > credito.restante + 0.005) { setErro(MSG_AJUSTE_ACIMA); return; }
    if (!motivo.trim()) { setErro('Informe o motivo.'); return; }
    setSalvando(true); setErro('');
    try {
      await lancarAjuste(supabase, buildAjusteSaldoInsert({ empresaId, clienteId, creditoId: credito.credito_id, valor: v, observacao: motivo }));
      onGravou();
    } catch (e) {
      setErro(mensagemErroBanco(e as { message?: string }, 'corrigir o saldo'));
      setSalvando(false);
    }
  }

  return (
    <Moldura titulo="Devolver ou corrigir" onFechar={onFechar}>
      <p className="text-[12.5px] text-text-3">
        Resta <Secret>{formatarMoeda(credito.restante)}</Secret> deste crédito.
        O valor sai do saldo e do faturamento de hoje. A devolução do dinheiro à cliente é feita por fora.
      </p>
      <label className="text-[12.5px] font-medium text-text-2">Valor
        <div className="relative mt-1">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-text-3 text-sm font-bold">R$</span>
          <input value={valor} onChange={e => setValor(e.target.value)} inputMode="decimal" className={`${INPUT} pl-9`}/>
        </div>
      </label>
      <label className="text-[12.5px] font-medium text-text-2">Motivo
        <input value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="Ex.: devolvido em dinheiro" className={`${INPUT} mt-1`}/>
      </label>
      {erro && <p role="alert" className="text-[12.5px] text-rose">{erro}</p>}
      <button type="button" onClick={salvar} disabled={salvando}
        className="h-10 rounded-lg bg-primary text-white text-sm font-semibold disabled:opacity-60">
        {salvando ? 'Salvando' : 'Confirmar'}
      </button>
    </Moldura>
  );
}
