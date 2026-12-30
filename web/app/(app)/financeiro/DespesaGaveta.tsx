'use client';

/**
 * Gaveta "Lançar" (despesa ou retirada da dona) e a ficha de uma despesa já lançada. É um formulário
 * só: a despesa nova e a editada seguem as mesmas regras de repetição, parcelas e pagamento.
 */
import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Info, Trash2 } from 'lucide-react';
import { EntradaData } from '@/components/EntradaData';
import { createClient } from '@/lib/supabase/client';
import { avancarComEnter } from '@/lib/formNav';
import { useScrollLock } from '@/lib/useScrollLock';
import { Gaveta } from '@/components/Gaveta';
import { usePermissoes } from '@/components/PermissoesProvider';
import {
  calcularRecorrenciaAtePorParcelas, chaveDespesa, clampParcelaAtual, dividirValorCompra,
  formatValorMonetarioInput, parseValorMonetario, planejarExclusaoRecorrencia,
} from '@shared/despesas';
import { carregarSerieRecorrente, excluirRecorrencia } from '@shared/despesas-consultas';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { hojeBRT } from '@shared/periodos';
import { FormRetirada } from './RetiradaGaveta';
import { Alternador, CampoReais, CATEGORIAS_DESP, Opcoes, PERIODICIDADES, dataCurta, type Despesa, type Periodicidade } from './tipos';

const supabase = createClient();
const SEM_PERMISSAO = 'Não foi possível salvar: você não tem permissão para lançar ou editar despesas.';

/** Botão "Lançar": despesa ou, para a dona, retirada. */
export function LancarGaveta({ empresaId, inicial, podeDespesa, podeRetirada, onClose, onSalvo }: {
  empresaId: string;
  inicial: 'despesa' | 'retirada';
  podeDespesa: boolean;
  podeRetirada: boolean;
  onClose: () => void;
  onSalvo: (mensagem: string) => void;
}) {
  useScrollLock();
  const [tipo, setTipo] = useState(inicial);
  const topo = podeDespesa && podeRetirada
    ? <Alternador rotulo="O que lançar" valor={tipo} onChange={setTipo}
        opcoes={[{ key: 'despesa', label: 'Despesa' }, { key: 'retirada', label: 'Retirada da dona' }]}/>
    : null;
  return (
    <Gaveta titulo="Lançar" rotulo={tipo === 'despesa' ? 'Nova despesa' : 'Registrar retirada'} aoFechar={onClose}>
      {tipo === 'despesa'
        ? <FormDespesa empresaId={empresaId} despesa={null} topo={topo} onClose={onClose} onSalvo={onSalvo}/>
        : <FormRetirada empresaId={empresaId} editando={null} topo={topo} onClose={onClose} onSalvo={onSalvo}/>}
    </Gaveta>
  );
}

export function EditarDespesaGaveta({ despesa, jaPaga = false, onClose, onSalvo }: {
  despesa: Despesa;
  /** Aberta por "Pagar" quando faltava o valor: já vem com "Paga" marcado. */
  jaPaga?: boolean;
  onClose: () => void;
  onSalvo: (mensagem: string) => void;
}) {
  useScrollLock();
  return (
    <Gaveta titulo="Editar despesa" apoio={despesa.descricao} aoFechar={onClose}>
      <FormDespesa empresaId={despesa.empresa_id ?? ''} despesa={despesa} jaPaga={jaPaga} onClose={onClose} onSalvo={onSalvo}/>
    </Gaveta>
  );
}

function FormDespesa({ empresaId, despesa: ed, jaPaga = false, topo, onClose, onSalvo }: {
  empresaId: string;
  /** null = despesa nova. */
  despesa: Despesa | null;
  jaPaga?: boolean;
  topo?: React.ReactNode;
  onClose: () => void;
  onSalvo: (mensagem: string) => void;
}) {
  const { pode } = usePermissoes();
  const podeExcluir = pode('dona');
  const hoje = hojeBRT();
  const [descricao, setDescricao] = useState(ed?.descricao ?? '');
  const [modoValor, setModoValor] = useState<'parcela' | 'total'>(ed?.valor_total_compra ? 'total' : 'parcela');
  /** Valor da parcela (ou da despesa avulsa); com `modoValor` = 'total', o valor da compra inteira. */
  const [valor, setValor] = useState(ed ? formatValorMonetarioInput(Number(ed.valor_total_compra ?? ed.valor)) : '');
  const [categoria, setCategoria] = useState(ed?.categoria ?? '');
  const [vencimento, setVencimento] = useState(ed ? ed.data_vencimento ?? '' : hoje);
  const [recorrente, setRecorrente] = useState(ed?.recorrente ?? false);
  const [periodicidade, setPeriodicidade] = useState<Periodicidade>((ed?.periodicidade ?? 'mensal') as Periodicidade);
  const [fim, setFim] = useState<'sem' | 'data' | 'parcelas'>(ed?.total_parcelas ? 'parcelas' : ed?.recorrencia_ate ? 'data' : 'sem');
  const [ate, setAte] = useState(ed?.recorrencia_ate ?? '');
  const [parcelaAtual, setParcelaAtual] = useState(String(ed?.parcela_atual ?? 1));
  const [totalParcelas, setTotalParcelas] = useState(ed?.total_parcelas ? String(ed.total_parcelas) : '');
  const [paga, setPaga] = useState(jaPaga || ed?.status === 'pago');
  const [pagaEm, setPagaEm] = useState(ed?.data_pagamento ?? hoje);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [excluir, setExcluir] = useState(false);
  const lixo = useRef<HTMLButtonElement>(null);

  // Parcelas só existem na repetição mensal: trocar a periodicidade volta para a data.
  const emParcelas = recorrente && periodicidade === 'mensal' && fim === 'parcelas';
  const nParcelas = emParcelas ? parseInt(totalParcelas, 10) || 0 : 0;
  const nAtual = nParcelas > 0 ? clampParcelaAtual(parseInt(parcelaAtual, 10) || 1, nParcelas) : 1;
  const doTotal = emParcelas && modoValor === 'total';
  const valorNum = parseValorMonetario(valor);
  const valorParcela = doTotal && valorNum && nParcelas > 0 ? dividirValorCompra(valorNum, nParcelas).valorParcelaAtual : null;
  const ultimaParcela = emParcelas && nParcelas > 0 && vencimento ? calcularRecorrenciaAtePorParcelas(vencimento, nParcelas, nAtual) : null;

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (salvando || !descricao.trim()) return;
    if (!valorNum || valorNum <= 0) { setErro(doTotal ? 'Informe o valor total da compra.' : 'Informe um valor maior que zero.'); return; }
    if (emParcelas && nParcelas < 1) { setErro('Informe a quantidade de parcelas.'); return; }
    if (emParcelas && !vencimento) { setErro('Informe a data de vencimento para calcular o término das parcelas.'); return; }
    // A lista de cada mês é montada pelo vencimento ou pelo pagamento: sem os dois a despesa sumiria.
    if (!vencimento && !paga) { setErro('Informe o vencimento: sem ele a despesa não aparece em nenhum mês.'); return; }
    if (paga && !pagaEm) { setErro('Informe o dia do pagamento.'); return; }
    setErro(''); setSalvando(true);

    const campos = {
      descricao:          descricao.trim(),
      categoria:          categoria || null,
      valor:              valorParcela ?? valorNum,
      recorrente,
      periodicidade:      recorrente ? periodicidade : null,
      data_vencimento:    vencimento || null,
      recorrencia_ate:    recorrente ? (emParcelas ? ultimaParcela : fim === 'data' ? ate || null : null) : null,
      parcela_atual:      emParcelas ? nAtual : null,
      total_parcelas:     emParcelas ? nParcelas : null,
      valor_total_compra: doTotal ? valorNum : null,
    };
    const pagamento = paga ? { status: 'pago', data_pagamento: pagaEm } : { status: 'pendente', data_pagamento: null };
    const nome = campos.descricao;

    if (!ed) {
      const { error } = await supabase.from('despesas').insert({ empresa_id: empresaId, ...campos, ...pagamento });
      setSalvando(false);
      if (error) { setErro(error.message); return; }
      onSalvo(`${nome} lançada: ${fmtBRL(campos.valor)}.`);
      return;
    }
    // Situação e data do pagamento só vão no UPDATE quando a pessoa mexeu nelas.
    const mudouPagamento = paga !== (ed.status === 'pago') || (paga && pagaEm !== ed.data_pagamento);
    const { data: salvas, error } = await supabase.from('despesas')
      .update({ ...campos, ...(mudouPagamento ? pagamento : {}) }).eq('id', ed.id).select('id');
    setSalvando(false);
    if (error) { setErro(error.message); return; }
    // RLS recusando o UPDATE devolve 0 linhas sem erro (sucesso falso).
    if (!salvas || salvas.length === 0) { setErro(SEM_PERMISSAO); return; }
    onSalvo(`${nome} atualizada.`);
  }

  /** A mesma caixa de valor muda de sentido: converte para o número continuar certo. */
  function trocarModoValor(modo: 'parcela' | 'total') {
    if (modo === modoValor) return;
    if (valorNum && nParcelas > 0) {
      setValor(formatValorMonetarioInput(modo === 'parcela'
        ? dividirValorCompra(valorNum, nParcelas).valorParcelaAtual
        : Math.round(valorNum * nParcelas * 100) / 100));
    }
    setModoValor(modo);
  }

  /** Sem parcelas não existe "valor total": o campo volta a mostrar o valor de um lançamento. */
  const sairDasParcelas = () => { if (emParcelas) trocarModoValor('parcela'); };

  if (excluir && ed) {
    return <ExcluirDespesa despesa={ed} onExcluida={() => onSalvo(`${ed.descricao} excluída.`)}
      onVoltar={() => { setExcluir(false); requestAnimationFrame(() => lixo.current?.focus()); }}/>;
  }

  return (
    <form className="gaveta-form" onSubmit={salvar} onKeyDown={avancarComEnter}>
      <div className="gaveta-corpo">
        {topo}
        <label className="pc-campo">
          O que é
          <input value={descricao} onChange={e => setDescricao(e.target.value)} placeholder="Ex.: aluguel da sala" required autoComplete="off" data-foco-inicial/>
        </label>
        <label className="pc-campo">
          {doTotal ? 'Valor total da compra' : emParcelas ? 'Valor da parcela' : 'Valor'}
          <CampoReais valor={valor} onChange={v => { setValor(v); setErro(''); }}/>
          {valorParcela !== null && <small>Cada parcela fica em {fmtBRL(valorParcela)}.</small>}
        </label>
        <div className="pc-campo">
          Categoria
          <div className="pc-filtros" role="group" aria-label="Categoria">
            {CATEGORIAS_DESP.map(c => (
              <button key={c} type="button" aria-pressed={categoria === c} onClick={() => setCategoria(c === categoria ? '' : c)}>{c}</button>
            ))}
          </div>
        </div>
        <label className="pc-campo">
          Vencimento
          <EntradaData value={vencimento} onChange={e => { setVencimento(e.target.value); setErro(''); }}/>
        </label>

        <div className="pc-bloco">
          <label className="pc-marcar">
            <input type="checkbox" checked={recorrente} onChange={e => { sairDasParcelas(); setRecorrente(e.target.checked); }}/>
            Despesa recorrente
          </label>
          {recorrente && <>
            <Opcoes rotulo="De quanto em quanto tempo" opcoes={PERIODICIDADES} valor={periodicidade} onChange={v => {
              if (!v) return;
              setPeriodicidade(v);
              if (v !== 'mensal' && fim === 'parcelas') { sairDasParcelas(); setFim('sem'); }
            }}/>
            <Alternador rotulo="Até quando repete" valor={fim} onChange={f => { if (f !== 'parcelas') sairDasParcelas(); setFim(f); }} opcoes={[
              { key: 'sem', label: 'Sem fim' }, { key: 'data', label: 'Até uma data' },
              ...(periodicidade === 'mensal' ? [{ key: 'parcelas' as const, label: 'Em parcelas' }] : []),
            ]}/>
            {fim === 'data' && (
              <label className="pc-campo">Repetir até
                <EntradaData value={ate} min={vencimento || undefined} onChange={e => setAte(e.target.value)}/>
              </label>
            )}
            {emParcelas && <>
              <div className="pc-dupla">
                <label className="pc-campo">Esta é a parcela
                  <input value={parcelaAtual} onChange={e => setParcelaAtual(e.target.value.replace(/\D/g, ''))} inputMode="numeric" autoComplete="off"/>
                </label>
                <label className="pc-campo">De quantas
                  <input value={totalParcelas} onChange={e => { setTotalParcelas(e.target.value.replace(/\D/g, '')); setErro(''); }} inputMode="numeric" placeholder="Ex.: 10" autoComplete="off"/>
                </label>
              </div>
              <Alternador rotulo="O que é o valor informado" valor={modoValor} onChange={trocarModoValor}
                opcoes={[{ key: 'parcela', label: 'Valor da parcela' }, { key: 'total', label: 'Valor total' }]}/>
            </>}
            <p className="pc-nota"><Info size={17}/><span>{
              ultimaParcela ? `A última parcela vence em ${dataCurta(ultimaParcela)}.${restantes(nAtual, nParcelas)}`
                : emParcelas ? 'Informe o vencimento e o número de parcelas para ver quando termina.'
                : periodicidade === 'mensal' ? 'Nos próximos meses ela aparece em "Costuma se repetir" para você lançar com um toque.'
                : 'Fica marcada como recorrente. A sugestão para lançar de novo só existe nas mensais.'
            }</span></p>
          </>}
        </div>

        <div className="pc-bloco">
          <label className="pc-marcar">
            <input type="checkbox" checked={paga} onChange={e => setPaga(e.target.checked)}/>
            {ed ? 'Paga' : 'Já foi paga'}
          </label>
          {paga && (
            <label className="pc-campo">Paga em
              <EntradaData value={pagaEm} onChange={e => setPagaEm(e.target.value)}/>
            </label>
          )}
        </div>
        {erro && <p role="alert" className="pc-nota rosa"><AlertCircle size={17}/><span>{erro}</span></p>}
      </div>
      <div className="gaveta-pe">
        {ed && podeExcluir && <button ref={lixo} type="button" className="cmd-botao pc-lixo" aria-label="Excluir despesa" title="Excluir despesa" onClick={() => { setErro(''); setExcluir(true); }}><Trash2 size={18}/></button>}
        <button type="button" className="cmd-botao" onClick={onClose}>Cancelar</button>
        <button type="submit" className="cmd-botao cheio" disabled={salvando || !descricao.trim() || !valor}>
          {salvando ? 'Salvando...' : ed ? 'Salvar alterações' : 'Registrar'}
        </button>
      </div>
    </form>
  );
}

/** ' Depois desta faltam 3.' (vazio na última). */
const restantes = (atual: number, total: number) => {
  const n = total - atual;
  return n <= 0 ? '' : ` Depois desta ${n === 1 ? 'falta 1' : `faltam ${n}`}.`;
};

type Lancamento = { id: string; status: string; data_vencimento: string | null };

/**
 * Excluir é só da dona (policy 'despesas: owner pode deletar'). Na recorrente, mostra o que será
 * apagado (só este ou a série) e impede que o lançamento volte em "Costuma se repetir".
 */
function ExcluirDespesa({ despesa, onVoltar, onExcluida }: { despesa: Despesa; onVoltar: () => void; onExcluida: () => void }) {
  const { pode } = usePermissoes();
  const podeExcluir = pode('dona');
  const [escopo, setEscopo] = useState<'uma' | 'serie'>('uma');
  const [incluirPagos, setIncluirPagos] = useState(false);
  const [serie, setSerie] = useState<Lancamento[] | null>(null);
  const [excluindo, setExcluindo] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    if (!despesa.recorrente || !despesa.empresa_id) return;
    let vivo = true;
    carregarSerieRecorrente(supabase, despesa.empresa_id, despesa)
      .then(r => { if (vivo) setSerie(r); })
      .catch(e => { if (vivo) setErro((e as Error).message); });
    return () => { vivo = false; };
  }, [despesa]);

  const plano = serie ? planejarExclusaoRecorrencia(serie, escopo, despesa.id, incluirPagos) : null;
  const pagos = (n: number) => `${n} pago${n !== 1 ? 's' : ''}`;

  async function excluirRecorrente() {
    if (!despesa.empresa_id || !serie || !plano) return;
    if (plano.apagar.length === 0) {
      setErro('Nada a apagar: os lançamentos pagos são mantidos. Marque "apagar também os pagos" se quiser removê-los.');
      return;
    }
    setExcluindo(true); setErro('');
    try {
      const restantes = serie.filter(l => !plano.apagar.includes(l.id) && l.data_vencimento)
        .sort((a, b) => (b.data_vencimento ?? '').localeCompare(a.data_vencimento ?? ''));
      await excluirRecorrencia(supabase, despesa.empresa_id, {
        chave: chaveDespesa(despesa), escopo, apagar: plano.apagar,
        // Sem vencimento: o mês de hoje em Brasília (em UTC, a noite do último dia caía no mês seguinte).
        mesPulado: despesa.data_vencimento ?? hojeBRT(),
        modeloRestante: restantes[0] ? { id: restantes[0].id, data_vencimento: restantes[0].data_vencimento! } : undefined,
      });
      onExcluida();
    } catch (e) { setErro((e as Error).message); }
    setExcluindo(false);
  }

  async function excluir() {
    if (despesa.recorrente) { await excluirRecorrente(); return; }
    setExcluindo(true); setErro('');
    // .select('id') transforma uma recusa da RLS em mensagem (antes: sucesso falso).
    const { data: apagadas, error } = await supabase.from('despesas').delete().eq('id', despesa.id).select('id');
    setExcluindo(false);
    if (error) { setErro(error.message); return; }
    if (!apagadas || apagadas.length === 0) { setErro('Só a dona pode excluir despesas.'); return; }
    onExcluida();
  }

  return (
    <div className="gaveta-form">
      <div className="gaveta-corpo">
        <p className="pc-nota rosa"><Trash2 size={17}/><span>Excluir {despesa.descricao}, de {fmtBRL(Number(despesa.valor))}? Não dá para desfazer.</span></p>
        {despesa.recorrente && <>
          <fieldset className="es-campo-grupo">
            <legend>O que apagar</legend>
            <label className="pc-marcar"><input type="radio" name="fin-escopo" checked={escopo === 'uma'} onChange={() => setEscopo('uma')}/>Só este lançamento (não volta neste mês)</label>
            <label className="pc-marcar"><input type="radio" name="fin-escopo" checked={escopo === 'serie'} onChange={() => setEscopo('serie')}/>A série inteira (nunca mais é sugerida)</label>
          </fieldset>
          <div className="pc-campo" aria-live="polite">
            {!serie && !erro && <small>Carregando lançamentos...</small>}
            {plano && <small>{plano.apagar.length === 1 ? '1 será apagado' : `${plano.apagar.length} serão apagados`}{plano.mantidas > 0 ? `, ${pagos(plano.mantidas)} mantido${plano.mantidas !== 1 ? 's' : ''}` : ''}.</small>}
            {plano && plano.pagas > 0 && (
              <label className="pc-marcar"><input type="checkbox" checked={incluirPagos} onChange={e => setIncluirPagos(e.target.checked)}/>Apagar também os {pagos(plano.pagas)}</label>
            )}
          </div>
          {incluirPagos && plano && plano.pagas > 0 && <p className="pc-nota ambar"><Info size={17}/><span>Atenção: lucro e relatórios dos meses passados vão mudar.</span></p>}
        </>}
        {erro && <p role="alert" className="pc-nota rosa"><AlertCircle size={17}/><span>{erro}</span></p>}
      </div>
      <div className="gaveta-pe">
        <button type="button" className="cmd-botao" onClick={onVoltar} data-foco-inicial autoFocus>Voltar</button>
        {podeExcluir && <button type="button" className="cmd-botao pc-perigo" onClick={excluir} disabled={excluindo || (despesa.recorrente && !serie)}>
          {excluindo ? 'Excluindo...' : 'Excluir'}
        </button>}
      </div>
    </div>
  );
}
