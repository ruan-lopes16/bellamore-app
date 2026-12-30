'use client';

/**
 * Retiradas e empréstimos da dona (só ela vê e grava, pela RLS): o formulário de lançar e editar, e a
 * ficha do lançamento, com devoluções, conversão em retirada definitiva e exclusão.
 */
import { useState } from 'react';
import { AlertCircle, Ban, Check, Info, Pencil, Trash2, Undo2 } from 'lucide-react';
import { EntradaData } from '@/components/EntradaData';
import { createClient } from '@/lib/supabase/client';
import { avancarComEnter } from '@/lib/formNav';
import { useScrollLock } from '@/lib/useScrollLock';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Gaveta } from '@/components/Gaveta';
import { Secret } from '@/components/privacy';
import { dividirValorCompra, formatValorMonetarioInput, parseValorMonetario } from '@shared/despesas';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { hojeBRT } from '@shared/periodos';
import {
  montarDevolucaoInsert, montarRetiradaSociaInsert, saldoEmprestimo, statusParcela,
} from '@shared/retiradas-socia';
import type { MetodoPagamentoRetirada, RetiradaSocia, RetiradaSociaDevolucao, RetiradaSociaTipo } from '@/types';
import { Alternador, CampoReais, FORMAS, Opcoes, dataCurta, infoMetodo } from './tipos';

const supabase = createClient();
const SEM_PERMISSAO = 'Verifique se você é a dona da conta.';
type Forma = MetodoPagamentoRetirada | '';

/** Situação de um lançamento: quanto voltou, o que falta e em que parcela está. */
export function situacaoRetirada(r: RetiradaSocia, devolvido: number, hoje: string) {
  const saldo = saldoEmprestimo(Number(r.valor), devolvido);
  const emprestimo = r.tipo === 'emprestimo';
  const parcela = emprestimo && r.parcelado && r.valor_parcela && r.primeira_parcela_em
    ? statusParcela(r.valor_parcela, r.primeira_parcela_em, r.total_parcelas ?? 0, devolvido, hoje) : null;
  const encerrado = emprestimo && (!!r.convertido_em || saldo <= 0);
  return {
    saldo, parcela,
    /** Empréstimo que ainda espera devolução. */
    aberto: emprestimo && !encerrado,
    quitado: emprestimo && !r.convertido_em && saldo <= 0,
    numeroParcela: parcela ? Math.min(parcela.parcelasQuitadas + (parcela.proximaParcelaEm ? 1 : 0), r.total_parcelas ?? 0) : 0,
  };
}

export function FormRetirada({ empresaId, editando, topo, onClose, onSalvo }: {
  empresaId: string;
  editando: RetiradaSocia | null;
  topo?: React.ReactNode;
  onClose: () => void;
  onSalvo: (mensagem: string) => void;
}) {
  const [tipo, setTipo] = useState<RetiradaSociaTipo>(editando?.tipo ?? 'retirada');
  const [valor, setValor] = useState(editando ? formatValorMonetarioInput(Number(editando.valor)) : '');
  const [data, setData] = useState(editando?.data ?? hojeBRT());
  const [descricao, setDescricao] = useState(editando?.descricao ?? '');
  const [metodo, setMetodo] = useState<Forma>(editando?.metodo ?? '');
  const [parcelado, setParcelado] = useState(editando?.parcelado ?? false);
  const [totalParcelas, setTotalParcelas] = useState(editando?.total_parcelas ? String(editando.total_parcelas) : '');
  const [valorParcela, setValorParcela] = useState(editando?.valor_parcela ? formatValorMonetarioInput(Number(editando.valor_parcela)) : '');
  const [primeiraParcela, setPrimeiraParcela] = useState(editando?.primeira_parcela_em ?? '');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  const valorNum = parseValorMonetario(valor);
  const nParc = parseInt(totalParcelas, 10) || 0;
  const sugestaoParcela = valorNum && nParc >= 2 ? formatValorMonetarioInput(dividirValorCompra(valorNum, nParc).valorBase) : '';
  const emprestimo = tipo === 'emprestimo';

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (salvando) return;
    setErro('');
    const criadoPor = (await supabase.auth.getUser()).data.user?.id ?? null;
    const built = montarRetiradaSociaInsert({
      empresaId, tipo, valorInput: valor, data, descricao,
      metodo: metodo || null,
      parcelado: emprestimo && parcelado,
      totalParcelasInput: totalParcelas,
      valorParcelaInput: valorParcela || sugestaoParcela,
      primeiraParcelaEm: primeiraParcela,
    }, criadoPor);
    if (!built.ok) { setErro(built.erro); return; }

    setSalvando(true);
    const p = built.payload;
    const { data: gravadas, error } = editando
      ? await supabase.from('retiradas_socia').update({
        valor: p.valor, data: p.data, descricao: p.descricao, metodo: p.metodo,
        parcelado: p.parcelado, total_parcelas: p.total_parcelas,
        valor_parcela: p.valor_parcela, primeira_parcela_em: p.primeira_parcela_em,
      }).eq('id', editando.id).select('id')
      : await supabase.from('retiradas_socia').insert(p).select('id');
    setSalvando(false);
    if (error || !gravadas?.length) { setErro(`Não foi possível salvar. ${SEM_PERMISSAO}`); return; }
    onSalvo(editando ? 'Lançamento atualizado.' : `${emprestimo ? 'Empréstimo' : 'Retirada'} de ${fmtBRL(p.valor)} registrad${emprestimo ? 'o' : 'a'}.`);
  }

  return (
    <form className="gaveta-form" onSubmit={salvar} onKeyDown={avancarComEnter}>
      <div className="gaveta-corpo">
        {topo}
        <div className="pc-campo">
          Volta para o estúdio?
          <div className="es-opcoes com-detalhe" role="group" aria-label="Volta para o estúdio?">
            <button type="button" disabled={!!editando} aria-pressed={!emprestimo} onClick={() => setTipo('retirada')}>Retirada<small>não devolve</small></button>
            <button type="button" disabled={!!editando} aria-pressed={emprestimo} onClick={() => setTipo('emprestimo')}>Empréstimo<small>ela devolve</small></button>
          </div>
          {editando && <small>O tipo não pode ser alterado. Para mudar, exclua e recrie.</small>}
        </div>
        <div className="pc-dupla">
          <label className="pc-campo">Valor
            <CampoReais valor={valor} onChange={v => { setValor(v); setErro(''); }} required data-foco-inicial/>
          </label>
          <label className="pc-campo">Dia
            <EntradaData value={data} onChange={e => setData(e.target.value)} required/>
          </label>
        </div>
        <label className="pc-campo">
          <span>Descrição <i>(opcional)</i></span>
          <input value={descricao} onChange={e => setDescricao(e.target.value)} placeholder="Ex.: pró-labore" autoComplete="off"/>
        </label>
        <div className="pc-campo">
          <span>De onde saiu <i>(opcional)</i></span>
          <Opcoes rotulo="De onde saiu" opcoes={FORMAS} valor={metodo} onChange={setMetodo} soltar/>
        </div>

        {emprestimo && (
          <div className="pc-bloco">
            <Alternador rotulo="Como ela devolve" valor={parcelado ? 'parcelas' : 'avulsa'} onChange={v => setParcelado(v === 'parcelas')}
              opcoes={[{ key: 'avulsa', label: 'Devolução avulsa' }, { key: 'parcelas', label: 'Em parcelas' }]}/>
            {parcelado && <>
              <div className="pc-dupla">
                <label className="pc-campo">Nº de parcelas
                  <input value={totalParcelas} onChange={e => setTotalParcelas(e.target.value.replace(/\D/g, ''))} inputMode="numeric" placeholder="Ex.: 3" autoComplete="off"/>
                </label>
                <label className="pc-campo">Valor da parcela
                  <CampoReais valor={valorParcela} onChange={setValorParcela} placeholder={sugestaoParcela || '0,00'}/>
                </label>
              </div>
              <p className="pc-campo"><small>Em branco = divide o valor pelas parcelas.</small></p>
              <label className="pc-campo">1ª parcela em
                <EntradaData value={primeiraParcela} onChange={e => setPrimeiraParcela(e.target.value)}/>
              </label>
            </>}
          </div>
        )}
        <p className="pc-nota"><Info size={17}/><span>{emprestimo
          ? 'Sai do caixa agora e volta quando for devolvido. Não muda o lucro do estúdio.'
          : 'Sai do caixa, mas não diminui o lucro do estúdio.'}</span></p>
        {erro && <p role="alert" className="pc-nota rosa"><AlertCircle size={17}/><span>{erro}</span></p>}
      </div>
      <div className="gaveta-pe">
        <button type="button" className="cmd-botao" onClick={onClose}>Cancelar</button>
        <button type="submit" className="cmd-botao cheio" disabled={salvando || !valor}>{salvando ? 'Salvando...' : editando ? 'Salvar alterações' : 'Registrar'}</button>
      </div>
    </form>
  );
}

/** Ficha de um lançamento. `onMudou` relê a tela sem fechar; `onSalvo` fecha. */
export function RetiradaGaveta({ retirada: r, devolucoes, empresaId, onClose, onSalvo, onMudou }: {
  retirada: RetiradaSocia;
  devolucoes: RetiradaSociaDevolucao[];
  empresaId: string;
  onClose: () => void;
  onSalvo: (mensagem: string) => void;
  onMudou: (mensagem: string) => void;
}) {
  useScrollLock();
  const devolvido = devolucoes.reduce((s, d) => s + Number(d.valor), 0);
  const { saldo, parcela, aberto, quitado, numeroParcela } = situacaoRetirada(r, devolvido, hojeBRT());
  const [editando, setEditando] = useState(false);
  const [confirmar, setConfirmar] = useState<'converter' | 'excluir' | RetiradaSociaDevolucao | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const emprestimo = r.tipo === 'emprestimo';

  if (editando) {
    return (
      <Gaveta titulo="Editar lançamento" aoFechar={onClose}>
        <FormRetirada empresaId={empresaId} editando={r} onClose={() => setEditando(false)} onSalvo={onSalvo}/>
      </Gaveta>
    );
  }

  async function converter() {
    setOcupado(true);
    const { data, error } = await supabase.from('retiradas_socia')
      .update({ convertido_em: hojeBRT() }).eq('id', r.id).select('id');
    setOcupado(false); setConfirmar(null);
    if (error || !data?.length) { setErro(`Não foi possível converter. ${SEM_PERMISSAO}`); return; }
    onSalvo(`${fmtBRL(saldo)} viraram retirada definitiva.`);
  }

  async function excluir() {
    setOcupado(true);
    const { data, error } = await supabase.from('retiradas_socia').delete().eq('id', r.id).select('id');
    setOcupado(false); setConfirmar(null);
    if (error || !data?.length) { setErro(`Não foi possível excluir. ${SEM_PERMISSAO}`); return; }
    onSalvo('Lançamento excluído.');
  }

  async function excluirDevolucao(d: RetiradaSociaDevolucao) {
    setOcupado(true);
    const { data, error } = await supabase.from('retiradas_socia_devolucoes').delete().eq('id', d.id).select('id');
    setOcupado(false); setConfirmar(null);
    if (error || !data?.length) { setErro(`Não foi possível excluir a devolução. ${SEM_PERMISSAO}`); return; }
    onMudou('Devolução excluída.');
  }

  return (
    <>
      <Gaveta titulo={emprestimo ? 'Empréstimo' : 'Retirada'} aoFechar={onClose}
        apoio={`${r.descricao ? `${r.descricao}, em ` : 'Em '}${dataCurta(r.data)}${r.metodo ? `, ${infoMetodo(r.metodo).label}` : ''}`}>
        <div className="gaveta-form">
          <div className="gaveta-corpo">
            <p className="fin-grande"><Secret>{fmtBRL(Number(r.valor))}</Secret></p>
            {r.convertido_em && <p className="pc-nota"><Ban size={17}/><span>Convertido em retirada em {dataCurta(r.convertido_em)}.</span></p>}
            {emprestimo && (
              <div className="fin-devolvido">
                <p><b>Devolvido</b><span><Secret>{fmtBRL(devolvido)}</Secret> de <Secret>{fmtBRL(Number(r.valor))}</Secret></span></p>
                <span className="fin-barra" aria-hidden><i style={{ width: `${Number(r.valor) > 0 ? Math.min(100, (devolvido / Number(r.valor)) * 100) : 0}%` }}/></span>
                {aberto && <p><small>Faltam <Secret>{fmtBRL(saldo)}</Secret>{parcela && <>, parcela {numeroParcela} de {r.total_parcelas}{parcela.proximaParcelaEm && ` em ${dataCurta(parcela.proximaParcelaEm)}`}</>}</small>
                  {parcela?.atrasada && <span className="pc-selo rosa">Atrasada</span>}</p>}
              </div>
            )}
            {quitado && <p className="pc-nota"><Check size={17}/><span>Tudo devolvido.</span></p>}
            {devolucoes.length > 0 && (
              <ul className="fin-devolucoes" aria-label="Devoluções">
                {[...devolucoes].sort((a, b) => b.data.localeCompare(a.data)).map(d => (
                  <li key={d.id}>
                    <span>{dataCurta(d.data)}{d.metodo && <small>, {infoMetodo(d.metodo).label}</small>}</span>
                    <b className="pc-valor entrou"><Secret>{fmtBRL(Number(d.valor))}</Secret></b>
                    <button type="button" className="cmd-icone tirar" onClick={() => setConfirmar(d)} aria-label={`Excluir devolução de ${dataCurta(d.data)}`}><Trash2 size={16}/></button>
                  </li>
                ))}
              </ul>
            )}
            {aberto && <FormDevolucao key={saldo} retirada={r} saldo={saldo} empresaId={empresaId} onSalvo={onMudou}/>}
            {aberto && <button type="button" className="cmd-botao" onClick={() => { setErro(''); setConfirmar('converter'); }}><Ban size={17}/>Converter em retirada, sem devolver</button>}
            {erro && <p role="alert" className="pc-nota rosa"><AlertCircle size={17}/><span>{erro}</span></p>}
          </div>
          <div className="gaveta-pe">
            <button type="button" className="cmd-botao pc-lixo" aria-label="Excluir lançamento" title="Excluir lançamento" onClick={() => { setErro(''); setConfirmar('excluir'); }}><Trash2 size={18}/></button>
            <button type="button" className="cmd-botao" onClick={() => setEditando(true)}><Pencil size={16}/>Editar</button>
            <button type="button" className="cmd-botao cheio" onClick={onClose}>Fechar</button>
          </div>
        </div>
      </Gaveta>
      <ConfirmDialog open={confirmar === 'converter'} variant="warning" loading={ocupado}
        title={`${fmtBRL(saldo)} não serão devolvidos`} confirmLabel="Converter"
        message={'O saldo em aberto vira uma retirada definitiva na data de hoje. Sai do "a dona deve" e passa a contar em "Retiradas da dona" no mês atual.'}
        onConfirm={converter} onCancel={() => setConfirmar(null)}/>
      <ConfirmDialog open={confirmar === 'excluir'} loading={ocupado} confirmLabel="Excluir"
        title={`Excluir ${emprestimo ? 'empréstimo' : 'retirada'} de ${fmtBRL(Number(r.valor))}?`}
        message="Isso apaga o lançamento e todas as devoluções ligadas a ele. Não dá pra desfazer."
        onConfirm={excluir} onCancel={() => setConfirmar(null)}/>
      {confirmar && typeof confirmar === 'object' && (
        <ConfirmDialog open loading={ocupado} confirmLabel="Excluir"
          title={`Excluir devolução de ${fmtBRL(Number(confirmar.valor))}?`}
          message={`Registrada em ${dataCurta(confirmar.data)}. O valor volta para o que a dona deve.`}
          onConfirm={() => excluirDevolucao(confirmar)} onCancel={() => setConfirmar(null)}/>
      )}
    </>
  );
}

function FormDevolucao({ retirada, saldo, empresaId, onSalvo }: {
  retirada: RetiradaSocia; saldo: number; empresaId: string; onSalvo: (mensagem: string) => void;
}) {
  const sugestao = retirada.valor_parcela && saldo > 0 ? Math.min(Number(retirada.valor_parcela), saldo) : saldo;
  const [valor, setValor] = useState(formatValorMonetarioInput(sugestao));
  const [data, setData] = useState(hojeBRT());
  const [metodo, setMetodo] = useState<Forma>('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const valorNum = parseValorMonetario(valor);
  const sobra = valorNum && valorNum > saldo ? valorNum - saldo : 0;

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (salvando) return;
    setErro('');
    const built = montarDevolucaoInsert(retirada.id, empresaId, valor, data, metodo || null);
    if (!built.ok) { setErro(built.erro); return; }
    setSalvando(true);
    const { data: gravadas, error } = await supabase.from('retiradas_socia_devolucoes').insert(built.payload).select('id');
    setSalvando(false);
    if (error || !gravadas?.length) { setErro(`Não foi possível salvar. ${SEM_PERMISSAO}`); return; }
    onSalvo(`Devolução de ${fmtBRL(built.payload.valor)} registrada.`);
  }

  return (
    <form className="pc-bloco" onSubmit={salvar} onKeyDown={avancarComEnter}>
      <h3>Registrar devolução</h3>
      <div className="pc-dupla">
        <label className="pc-campo">Valor devolvido
          <CampoReais valor={valor} onChange={v => { setValor(v); setErro(''); }}/>
        </label>
        <label className="pc-campo">Dia
          <EntradaData value={data} onChange={e => setData(e.target.value)}/>
        </label>
      </div>
      {sobra > 0 && <p className="pc-nota ambar"><Info size={17}/><span>Isso quita o empréstimo e sobra {fmtBRL(sobra)}.</span></p>}
      <div className="pc-campo">
        <span>Forma de pagamento <i>(opcional)</i></span>
        <Opcoes rotulo="Forma de pagamento" opcoes={FORMAS} valor={metodo} onChange={setMetodo} soltar/>
      </div>
      {erro && <p role="alert" className="pc-nota rosa"><AlertCircle size={17}/><span>{erro}</span></p>}
      <button type="submit" className="cmd-botao cheio" disabled={salvando || !valorNum}><Undo2 size={17}/>{salvando ? 'Salvando...' : `Devolver${valorNum ? ` ${fmtBRL(valorNum)}` : ''}`}</button>
    </form>
  );
}
