'use client';

/**
 * Saldo da cliente na ficha (spec docs/specs/2026-12-11-saldo-cliente.md): disponível, extrato,
 * "Adicionar saldo" (qualquer membro) e "Devolver ou corrigir" (só gestora/dona; a RLS confere).
 * As regras ficam em `@shared/saldo-cliente`; as leituras e gravações em `@shared/saldo-cliente-consultas`.
 */
import { ModalTeclado } from '@/components/ModalTeclado';
import { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { Info, Plus, X } from 'lucide-react';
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

const dataBR = (iso: string) => format(new Date(iso), 'dd/MM/yyyy');

/** Movimentos do extrato à vista ao abrir a ficha. */
const LINHAS = 4;
/** Valores que as pessoas mais deixam pagos. */
const SUGESTOES = [30, 50, 100, 150];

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
  /** Extrato longo: começa pelos últimos movimentos. */
  const [tudo, setTudo] = useState(false);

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
    <section className="pc-painel">
      <div className="pc-topo">
        <h2>Saldo</h2>
        <button type="button" onClick={() => setModal('adicionar')} aria-label="Adicionar saldo" className="cmd-botao pequeno"><Plus size={15}/>Adicionar</button>
      </div>
      {creditos === null ? (
        <div className="pc-corpo"><Sk className="h-10 w-full"/></div>
      ) : erro ? (
        <div className="pc-corpo text-[13.5px] text-rose" role="alert">
          {erro}{' '}
          <button type="button" className="font-semibold underline" onClick={() => setVersao(v => v + 1)}>Tentar de novo</button>
        </div>
      ) : (
        <>
          <div className="pc-corpo">
            <p className={`text-[27px] font-bold tracking-[-0.035em] leading-tight ${disponivel > 0 ? 'text-green' : 'text-text'}`}>
              <Secret>{formatarMoeda(disponivel)}</Secret>
            </p>
            {vencePrimeiro && (
              <p className="text-[13.5px] text-text-3 mt-0.5">
                Vence em {dataBR(vencePrimeiro.expira_em!)}: <Secret>{formatarMoeda(vencePrimeiro.restante)}</Secret>
              </p>
            )}
            {extrato.length === 0 && <p className="text-[13.5px] text-text-3 mt-0.5">Sem saldo. O que ela pagar adiantado aparece aqui.</p>}
          </div>
          {(tudo ? extrato : extrato.slice(0, LINHAS)).map(m => {
            const credito = m.tipo === 'credito' ? restantePorCredito.get(m.id) : undefined;
            const positivo = m.tipo === 'credito';
            return (
              <div key={m.id} className="pc-linha border-t border-[var(--color-border-soft)]">
                <div className="pc-meio">
                  <b>{tituloMovimento(m)}</b>
                  <small>
                    {dataBR(dataMovimento(m))}
                    {m.observacao ? ` · ${m.observacao}` : ''}
                    {credito?.vencido && credito.restante > 0 ? ' · Vencido' : ''}
                    {credito?.expira_em && !credito.vencido ? ` · vale até ${dataBR(credito.expira_em)}` : ''}
                  </small>
                  {podeAjustar && credito && credito.restante > 0 && (
                    <button type="button" onClick={() => setModal({ ajustar: credito })} className="pc-link justify-self-start !min-h-[30px] !text-[13px]">
                      Devolver ou corrigir
                    </button>
                  )}
                </div>
                <span className={`pc-valor${positivo ? ' entrou' : ''}`}><Secret>{`${positivo ? '+' : '−'} ${formatarMoeda(m.valor)}`}</Secret></span>
              </div>
            );
          })}
          {extrato.length > LINHAS && !tudo && (
            <button type="button" className="cmd-mais" onClick={() => setTudo(true)}>Ver todos os {extrato.length} movimentos</button>
          )}
        </>
      )}

      {modal === 'adicionar' && (
        <ModalAdicionar empresaId={empresaId} clienteId={clienteId} disponivel={disponivel} onFechar={() => setModal(null)} onGravou={gravou}/>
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
        className="w-full sm:max-w-md bg-surface rounded-t-[20px] sm:rounded-[18px] p-5 pb-[calc(20px+env(safe-area-inset-bottom,0px))] flex flex-col gap-3.5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[19px] font-bold tracking-[-0.02em] text-text">{titulo}</h3>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="cmd-icone"><X size={18}/></button>
        </div>
        {children}
      </ModalTeclado>
    </div>
  );
}

function ModalAdicionar({ empresaId, clienteId, disponivel, onFechar, onGravou }: {
  empresaId: string; clienteId: string; disponivel: number; onFechar: () => void; onGravou: () => void;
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
      <div className="pc-filtros !mx-0 !px-0" role="group" aria-label="Valores rápidos">
        {SUGESTOES.map(v => (
          <button key={v} type="button" aria-pressed={parseValorBR(valor) === v} onClick={() => setValor(`${v},00`)}>R$ {v}</button>
        ))}
      </div>
      <label className="pc-campo">Valor pago
        <input value={valor} onChange={e => setValor(e.target.value)} inputMode="decimal" placeholder="R$ 0,00" data-foco-inicial/>
      </label>
      <div className="pc-campo" role="group" aria-label="Forma de pagamento">Como ela pagou
        <div className="pc-filtros !mx-0 !px-0 !flex-wrap">
          {METODOS_ADIANTADO.map(m => (
            <button key={m.key} type="button" aria-pressed={metodo === m.key} onClick={() => setMetodo(metodo === m.key ? null : (m.key as MetodoCredito))}>{m.label}</button>
          ))}
        </div>
      </div>
      <label className="pc-marcar">
        <input type="checkbox" checked={naoExpira} onChange={e => setNaoExpira(e.target.checked)}/>
        Não expira
      </label>
      {!naoExpira && (
        <label className="pc-campo">Validade (dias)
          <input value={dias} onChange={e => setDias(e.target.value.replace(/\D/g, ''))} inputMode="numeric"/>
        </label>
      )}
      <label className="pc-campo"><span>Observação <i>(opcional)</i></span>
        <input value={obs} onChange={e => setObs(e.target.value)} placeholder="Pagamento adiantado"/>
      </label>
      {parseValorBR(valor) > 0 && (
        <p className="pc-nota marca"><Info size={17}/><span>
          O saldo passa de <Secret>{formatarMoeda(disponivel)}</Secret> para <Secret>{formatarMoeda(disponivel + parseValorBR(valor))}</Secret>. Entra no faturamento de hoje.
        </span></p>
      )}
      {erro && <p role="alert" className="pc-nota rosa">{erro}</p>}
      <button type="button" onClick={salvar} disabled={salvando} className="cmd-botao cheio !min-h-[46px]">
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
      <p className="pc-nota">
        <span>Resta <Secret>{formatarMoeda(credito.restante)}</Secret> deste crédito.
        O valor sai do saldo e do faturamento de hoje. A devolução do dinheiro à cliente é feita por fora.</span>
      </p>
      <label className="pc-campo">Valor
        <input value={valor} onChange={e => setValor(e.target.value)} inputMode="decimal"/>
      </label>
      <label className="pc-campo">Motivo
        <input value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="Ex.: devolvido em dinheiro"/>
      </label>
      {erro && <p role="alert" className="pc-nota rosa">{erro}</p>}
      <button type="button" onClick={salvar} disabled={salvando} className="cmd-botao cheio !min-h-[46px]">
        {salvando ? 'Salvando' : 'Confirmar'}
      </button>
    </Moldura>
  );
}
