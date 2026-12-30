'use client';

/**
 * Gaveta de entrada e saída. Aberta por "Usei" ou "Perdi ou venceu" já é saída e mostra só os motivos
 * do grupo; aberta pela linha do produto, deixa escolher entrada ou saída.
 *
 * Grava por `movimentar_estoque` (088) ou `registrar_saida_estoque` (112): a função confere o saldo no
 * banco e devolve o saldo real; o gatilho atualiza `produtos.estoque_atual`.
 */
import { useState } from 'react';
import Link from 'next/link';
import { AlertCircle, ArrowDown, ArrowUp, Info, Minus, Plus } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useScrollLock } from '@/lib/useScrollLock';
import { Gaveta } from '@/components/Gaveta';
import { SearchSelect } from '@/components/SearchSelect';
import { Secret } from '@/components/privacy';
import { formatarQuantidadeBR, parseQuantidadeBR, rotuloCategoriaProduto } from '@shared/estoque';
import { movimentarEstoque, registrarSaida, type ProdutoEstoque } from '@shared/estoque-consultas';
import { GRUPOS_MOTIVO, MOTIVOS_SAIDA, erroMotivoSaida, type GrupoMotivo, type MotivoSaida } from '@shared/estoque-motivos';
import { Desenho, Nivel, textoSaldo } from './pecas';

const supabase = createClient();

export function MovimentoModal({ produto: produtoInicial, produtos, tipoInicial = 'entrada', grupo, podeVender, onComprar, onClose, onSalvo }: {
  /** null = escolher na gaveta (aberta pela aba Hoje). */
  produto: ProdutoEstoque | null;
  produtos: ProdutoEstoque[];
  tipoInicial?: 'entrada' | 'saida';
  /** "Usei" ou "Perdi ou venceu": já é saída e mostra só os motivos do grupo. */
  grupo?: 'uso' | 'perda';
  podeVender: boolean;
  /** Troca a entrada simples pela compra com valor (só com a migration 112). */
  onComprar?: (produto: ProdutoEstoque | null) => void;
  onClose: () => void;
  onSalvo: (produto: ProdutoEstoque, novoEstoque: number, tipo: 'entrada' | 'saida', qtd: number) => void;
}) {
  useScrollLock();

  const [produtoId, setProdutoId] = useState(produtoInicial?.id ?? '');
  const produto = produtoInicial ?? produtos.find(p => p.id === produtoId) ?? null;
  const [motivo,   setMotivo]   = useState<MotivoSaida | null>(null);
  const [todos,    setTodos]    = useState(!grupo);
  const [tipo,     setTipo]     = useState<'entrada' | 'saida'>(tipoInicial);
  const [qtd,      setQtd]      = useState('');
  const [obs,      setObs]      = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro,     setErro]     = useState('');

  const qtdNum = parseQuantidadeBR(qtd);
  const saldo = produto?.estoque_atual ?? 0;
  const novoEstoque = tipo === 'entrada' ? saldo + qtdNum : saldo - qtdNum;
  const eVenda = tipo === 'saida' && motivo === 'venda';
  const falta = tipo === 'saida' && qtdNum > saldo;
  const abaixo = !!produto && produto.estoque_minimo > 0 && novoEstoque <= produto.estoque_minimo;
  // Em venda, só o aviso com o caminho para Vendas (senão ele ficaria abaixo da dobra).
  const gruposVisiveis: GrupoMotivo[] = eVenda ? ['venda'] : todos ? GRUPOS_MOTIVO.map(g => g.key) : [grupo!];

  /** Não fecha enquanto grava: o saldo da lista só atualiza pelo callback depois do sucesso. */
  const fechar = () => { if (!salvando) onClose(); };
  const somar = (n: number) => { setErro(''); setQtd(formatarQuantidadeBR(Math.max(0, qtdNum + n))); };

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (salvando || eVenda) return;
    if (!produto) { setErro('Escolha o produto.'); return; }
    if (qtdNum <= 0) { setErro('Informe uma quantidade válida.'); return; }
    const erroMotivo = tipo === 'saida' ? erroMotivoSaida(motivo, obs) : null;
    if (erroMotivo) { setErro(erroMotivo); return; }
    if (falta) { setErro(`Estoque insuficiente. Disponível: ${formatarQuantidadeBR(saldo)} ${produto.unidade}`); return; }
    setErro(''); setSalvando(true);
    try {
      const dados = { empresaId: produto.empresa_id, produto, quantidade: qtdNum };
      const r = tipo === 'saida'
        ? await registrarSaida(supabase, { ...dados, motivo, detalhe: obs })
        : await movimentarEstoque(supabase, { ...dados, tipo, motivo: obs });
      onSalvo(produto, r.novoSaldo, tipo, qtdNum);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível movimentar o estoque.');
      setSalvando(false);
    }
  }

  return (
    <Gaveta rotulo="Movimentação de estoque" aoFechar={fechar}
      titulo={grupo === 'uso' ? 'O que você usou?' : grupo === 'perda' ? 'O que perdeu ou venceu?' : 'Movimentar estoque'}>
      <form className="gaveta-form" onSubmit={salvar}>
        <div className="gaveta-corpo">
          {!produtoInicial && (
            <div className="pc-campo">Produto
              <SearchSelect value={produtoId} onChange={v => { setProdutoId(v); setErro(''); }} placeholder="Qual produto?"
                options={produtos.map(p => ({ value: p.id, label: p.nome, sub: textoSaldo(p) }))}/>
            </div>
          )}

          {/* "Usei" e "Perdi" já são saída */}
          {!grupo && (
            <div className="ag-visao es-tipo" role="group" aria-label="Tipo de movimentação">
              <button type="button" aria-pressed={tipo === 'entrada'} onClick={() => { setTipo('entrada'); setErro(''); }}><ArrowUp size={17}/>Entrada</button>
              <button type="button" aria-pressed={tipo === 'saida'} onClick={() => { setTipo('saida'); setErro(''); }}><ArrowDown size={17}/>Saída</button>
            </div>
          )}

          {/* Deixa claro qual item está sendo movimentado; a barra acompanha a quantidade digitada. */}
          {produto && (
            <div className="es-resumo">
              <Desenho produto={produto} tam={52}/>
              <div>
                <b>{produto.nome}</b>
                <small>{rotuloCategoriaProduto(produto.categoria)}{produto.tipo === 'venda' ? ', vendido em Vendas' : ''}</small>
                <Nivel atual={eVenda ? saldo : Math.max(0, novoEstoque)} minimo={produto.estoque_minimo}/>
                <p><span>Tem <b><Secret>{textoSaldo(produto)}</Secret></b></span><span>{produto.estoque_minimo > 0 ? `mínimo ${formatarQuantidadeBR(produto.estoque_minimo)}` : 'sem mínimo'}</span></p>
              </div>
            </div>
          )}

          {tipo === 'entrada' && onComprar && (
            <button type="button" className="pc-link justify-self-start" onClick={() => onComprar(produto)}>Foi uma compra? Registre com o valor pago</button>
          )}

          {tipo === 'saida' && (
            <div className="es-motivos" role="group" aria-label="Motivo da saída">
              {GRUPOS_MOTIVO.filter(g => gruposVisiveis.includes(g.key)).map(g => (
                <fieldset key={g.key} className="es-campo-grupo">
                  <legend>{todos ? g.rotulo : 'Motivo'}</legend>
                  <div className="es-opcoes">
                    {MOTIVOS_SAIDA.filter(m => m.grupo === g.key).map(m => (
                      <button key={m.key} type="button" aria-pressed={motivo === m.key} onClick={() => { setMotivo(m.key); setErro(''); }}>{m.rotulo}</button>
                    ))}
                  </div>
                </fieldset>
              ))}
              {(!todos || eVenda) && (
                <button type="button" className="pc-link" onClick={() => { setTodos(true); if (eVenda) setMotivo(null); }}>Foi outro motivo</button>
              )}
            </div>
          )}

          {eVenda ? (
            <div className="pc-nota marca es-venda"><Info size={17}/>
              <div>
                <p>Venda se registra em Vendas ou na comanda da cliente: assim o dinheiro entra no faturamento e o estoque baixa sozinho.</p>
                {podeVender && <Link href="/vendas" className="cmd-botao cheio">Ir para Vendas</Link>}
              </div>
            </div>
          ) : <>
            <div className="pc-campo">
              <label htmlFor="es-quantidade">Quantidade{produto ? ` (${produto.unidade})` : ''}</label>
              <div className="es-quantidade">
                <div className="es-qtd">
                  <button type="button" aria-label="Tirar um" disabled={qtdNum <= 0} onClick={() => somar(-1)}><Minus size={18}/></button>
                  <input id="es-quantidade" value={qtd} onChange={e => { setQtd(e.target.value); setErro(''); }} inputMode="decimal" placeholder="0" autoComplete="off"
                    data-foco-inicial={produtoInicial ? true : undefined}/>
                  <button type="button" aria-label="Somar um" onClick={() => somar(1)}><Plus size={18}/></button>
                </div>
                {[5, 10].map(n => <button key={n} type="button" className="cmd-botao" onClick={() => somar(n)} aria-label={`Somar ${n}`}>+{n}</button>)}
              </div>
            </div>
            <label className="pc-campo">
              {tipo === 'saida' && motivo === 'outro' ? 'Qual foi o motivo?'
                : <span>{tipo === 'saida' ? 'Detalhe' : 'Motivo'} <i>(opcional)</i></span>}
              <input value={obs} onChange={e => { setObs(e.target.value); setErro(''); }} maxLength={200} autoComplete="off"
                placeholder={tipo === 'saida' ? 'Ex.: sala 2, cliente alérgica, frasco vazou' : 'Ex.: veio de outra unidade'}/>
            </label>
            {/* Como fica o estoque depois */}
            {produto && qtdNum > 0 && !erro && (
              <p aria-live="polite" className={`pc-nota ${falta ? 'rosa' : abaixo ? 'ambar' : ''}`}><Info size={17}/><span>
                {falta ? <>Só há {formatarQuantidadeBR(saldo)} {produto.unidade} em estoque.</>
                  : <>Fica com <b>{formatarQuantidadeBR(novoEstoque)} {produto.unidade}</b>{abaixo && `, no limite do mínimo (${formatarQuantidadeBR(produto.estoque_minimo)})`}.</>}
              </span></p>
            )}
          </>}
          {erro && <p role="alert" className="pc-nota rosa"><AlertCircle size={17}/><span>{erro}</span></p>}
        </div>
        <div className="gaveta-pe">
          <button type="button" className="cmd-botao" onClick={fechar}>Cancelar</button>
          <button type="submit" className="cmd-botao cheio" disabled={!produto || qtdNum <= 0 || salvando || eVenda || (tipo === 'saida' && !motivo)}>
            {salvando ? 'Salvando...' : tipo === 'entrada' ? 'Registrar entrada' : 'Registrar saída'}
          </button>
        </div>
      </form>
    </Gaveta>
  );
}
