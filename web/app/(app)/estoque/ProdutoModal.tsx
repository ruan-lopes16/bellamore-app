'use client';

/**
 * Gaveta do produto: cadastro novo ou ficha com saldo, atalhos (entrada, saída e histórico) e edição.
 * Excluir apaga de vez só quando nada depende do produto; senão ele é desativado e some das listas.
 */
import { useState } from 'react';
import { AlertCircle, ArrowDown, ArrowUp, CalendarDays, Percent, Trash2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { avancarComEnter } from '@/lib/formNav';
import { useScrollLock } from '@/lib/useScrollLock';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Gaveta } from '@/components/Gaveta';
import { SeletorIconeProduto } from '@/components/IconeProduto';
import { SearchSelect } from '@/components/SearchSelect';
import { Secret } from '@/components/privacy';
import { mensagemErroBanco } from '@shared/erros';
import { parseValorBR } from '@shared/comanda-fechamento';
import { formatarMoeda } from '@shared/moeda';
import {
  CATEGORIAS_PRODUTO, formatarQuantidadeBR, margemVenda, montarProduto, parseQuantidadeBR, parseSaldoBR,
  rotuloCategoriaProduto, rotuloUnidade, unidadePedeQtdPorUnidade, unidadesParaSeletor,
} from '@shared/estoque';
import type { ProdutoEstoque } from '@shared/estoque-consultas';
import { camposIcone, erroIconeSemColuna, type EscolhaIcone } from '@shared/icone-produto';
import { Desenho, Nivel, textoSaldo } from './pecas';

const supabase = createClient();

/** Preço gravado → texto do campo ('6,80'); zero ou sem preço fica vazio. */
const emReais = (v?: number) => (v && v > 0 ? v.toFixed(2).replace('.', ',') : '');

export function ProdutoModal({ empresaId, produto: ed, nomeInicial = '', visiveis, onClose, onSalvo, onExcluido, onMovimentar, onHistorico }: {
  empresaId: string;
  /** null = cadastro novo. */
  produto: ProdutoEstoque | null;
  /** O que foi buscado sem achar vira o nome do cadastro novo. */
  nomeInicial?: string;
  /** Unidades visíveis da empresa (null = padrão). */
  visiveis: string[] | null;
  onClose: () => void;
  onSalvo: (p: ProdutoEstoque) => void;
  onExcluido: (id: string) => void;
  onMovimentar: (p: ProdutoEstoque, tipo: 'entrada' | 'saida') => void;
  onHistorico: (p: ProdutoEstoque) => void;
}) {
  useScrollLock();

  const [nome,       setNome]       = useState(ed?.nome      ?? nomeInicial);
  const [tipo,       setTipo]       = useState<'material' | 'venda'>(ed?.tipo ?? 'material');
  const [categoria,  setCategoria]  = useState<string>(ed?.categoria ?? 'outros');
  const [unidade,    setUnidade]    = useState(ed?.unidade   ?? unidadesParaSeletor(visiveis)[0] ?? 'un');
  const [qtdPorUn,   setQtdPorUn]   = useState((ed?.qtd_por_unidade ?? 1) > 1 ? formatarQuantidadeBR(ed!.qtd_por_unidade) : '');
  const [estAtual,   setEstAtual]   = useState(ed ? formatarQuantidadeBR(ed.estoque_atual)  : '0');
  const [estMin,     setEstMin]     = useState(ed ? formatarQuantidadeBR(ed.estoque_minimo) : '0');
  const [custo,      setCusto]      = useState(emReais(ed?.preco_custo));
  const [precoVenda, setPrecoVenda] = useState(emReais(ed?.preco_venda));
  const [icone,      setIcone]      = useState<EscolhaIcone>({ icone: ed?.icone ?? null, icone_cor: ed?.icone_cor ?? null });
  const [salvando,   setSalvando]   = useState(false);
  const [erro,       setErro]       = useState('');
  const [confirmExcluir, setConfirmExcluir] = useState(false);
  const [excluindo,      setExcluindo]      = useState(false);

  // Os atalhos trocam de gaveta: com algo digitado e não salvo, ficam desligados para não perder nada.
  const campos = JSON.stringify([nome, tipo, categoria, unidade, qtdPorUn, estAtual, estMin, custo, precoVenda, icone]);
  const [camposIniciais] = useState(campos);
  const mexeu = campos !== camposIniciais;

  const margem = margemVenda(parseValorBR(custo), parseValorBR(precoVenda));
  const dentro = parseSaldoBR(estAtual) * parseQuantidadeBR(qtdPorUn);
  const embalagem = unidade === 'cx' ? 'caixa' : 'pacote';
  const fechar = () => { if (!salvando && !excluindo) onClose(); };

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!nome.trim() || salvando) return;
    setErro(''); setSalvando(true);

    const r = montarProduto(
      { nome, tipo, categoria, unidade, qtdPorUnidade: qtdPorUn, estoqueAtual: estAtual, estoqueMinimo: estMin, precoCusto: custo, precoVenda },
      {
        empresaId,
        editando: !!ed,
        original: ed ? {
          estoque_atual: ed.estoque_atual, estoque_minimo: ed.estoque_minimo, qtd_por_unidade: ed.qtd_por_unidade,
          categoria: ed.categoria, preco_venda: ed.preco_venda,
        } : undefined,
      },
    );
    if ('erro' in r) { setErro(r.erro); setSalvando(false); return; }
    const payload = { ...r.payload, ...(tipo === 'venda' ? camposIcone(icone, ed) : {}) };

    if (ed) {
      const { data, error } = await supabase.from('produtos')
        .update(payload).eq('id', ed.id).eq('empresa_id', empresaId).select().single();
      setSalvando(false);
      // PGRST116 = nenhuma linha voltou do UPDATE (RLS sem estoque.acessar).
      if (error) { setErro(erroIconeSemColuna(error) ?? mensagemErroBanco(error.code === 'PGRST116' ? { code: '42501' } : error, 'salvar este produto')); return; }
      onSalvo(data as ProdutoEstoque);
    } else {
      const { data, error } = await supabase.from('produtos')
        .insert(payload).select().single();
      setSalvando(false);
      if (error) { setErro(erroIconeSemColuna(error) ?? mensagemErroBanco(error, 'cadastrar produto')); return; }
      onSalvo(data as ProdutoEstoque);
    }
  }

  async function excluir() {
    if (!ed) return;
    setExcluindo(true);
    const { data: apagados, error } = await supabase.from('produtos')
      .delete().eq('id', ed.id).eq('empresa_id', empresaId).select('id');
    // Erro = produto tem movimentações/vendas/comandas vinculadas (FK). 0 linhas sem erro = só a
    // dona apaga (RLS). Nos dois casos desativa em vez de excluir.
    if (error || !apagados || apagados.length === 0) {
      const { data: desativados, error: errDesativar } = await supabase.from('produtos')
        .update({ ativo: false }).eq('id', ed.id).eq('empresa_id', empresaId).select('id');
      if (errDesativar || !desativados || desativados.length === 0) {
        setExcluindo(false); setConfirmExcluir(false);
        setErro(mensagemErroBanco(errDesativar ?? { code: '42501' }, 'desativar este produto'));
        return;
      }
    }
    setExcluindo(false);
    setConfirmExcluir(false);
    onExcluido(ed.id);
  }

  return (
    <>
      <Gaveta titulo={ed ? ed.nome : 'Novo produto'} rotulo="Produto" aoFechar={fechar}
        apoio={ed ? `${rotuloCategoriaProduto(ed.categoria)}, ${ed.tipo === 'venda' ? 'para vender' : 'uso em atendimento'}` : undefined}>
        <form className="gaveta-form" onSubmit={salvar} onKeyDown={avancarComEnter}>
          <div className="gaveta-corpo">
            {ed && <>
              <div className="es-resumo">
                <Desenho produto={tipo === 'venda' ? { nome, ...icone } : { nome }} tam={64}/>
                <div>
                  <p><b className="es-grande">{textoSaldo(ed)}</b>{ed.preco_custo > 0 && <span><Secret>{formatarMoeda(Math.max(ed.estoque_atual, 0) * ed.preco_custo)}</Secret></span>}</p>
                  <Nivel atual={ed.estoque_atual} minimo={ed.estoque_minimo}/>
                  <small>{ed.estoque_minimo > 0 ? `Mínimo ${formatarQuantidadeBR(ed.estoque_minimo)} ${ed.unidade}` : 'Sem quantidade mínima'}</small>
                </div>
              </div>
              <div className="es-atalhos" title={mexeu ? 'Salve ou cancele as alterações antes' : undefined}>
                <button type="button" className="cmd-botao" disabled={mexeu} onClick={() => onMovimentar(ed, 'entrada')}><ArrowUp size={17}/>Entrada</button>
                <button type="button" className="cmd-botao" disabled={mexeu} onClick={() => onMovimentar(ed, 'saida')}><ArrowDown size={17}/>Saída</button>
                <button type="button" className="cmd-botao" disabled={mexeu} onClick={() => onHistorico(ed)}><CalendarDays size={17}/>Histórico</button>
              </div>
            </>}

            <fieldset className="es-campo-grupo">
              <legend>Para que serve</legend>
              <div className="es-opcoes com-detalhe">
                <button type="button" aria-pressed={tipo === 'material'} onClick={() => setTipo('material')}>Material ou insumo<small>Usado em atendimentos</small></button>
                <button type="button" aria-pressed={tipo === 'venda'} onClick={() => setTipo('venda')}>Para venda<small>Aparece em Vendas</small></button>
              </div>
            </fieldset>

            <label className="pc-campo">Nome do produto
              <input value={nome} onChange={e => setNome(e.target.value)} data-foco-inicial={ed ? undefined : true} autoComplete="off" required
                placeholder={tipo === 'venda' ? 'Ex.: Água de coco 350 ml' : 'Ex.: Cola para cílios 5 ml'}/>
            </label>

            <div className="pc-dupla">
              <div className="pc-campo">Categoria
                <SearchSelect value={categoria} onChange={setCategoria} aria-label="Categoria"
                  options={[
                    ...CATEGORIAS_PRODUTO.map(c => ({ value: c.key, label: c.label })),
                    // Categoria antiga, fora do catálogo: continua valendo na edição.
                    ...(ed && !CATEGORIAS_PRODUTO.some(c => c.key === ed.categoria) ? [{ value: ed.categoria, label: ed.categoria }] : []),
                  ]}/>
              </div>
              <div className="pc-campo">Unidade de medida
                <SearchSelect value={unidade} onChange={setUnidade} aria-label="Unidade de medida"
                  options={unidadesParaSeletor(visiveis, ed?.unidade).map(u => ({ value: u, label: rotuloUnidade(u) === u ? u : `${rotuloUnidade(u)} (${u})` }))}/>
              </div>
            </div>

            {/* Aparece quando a unidade é pacote ou caixa */}
            {unidadePedeQtdPorUnidade(unidade) && (
              <label className="pc-campo">Quantas unidades em cada {embalagem}
                <input value={qtdPorUn} onChange={e => setQtdPorUn(e.target.value)} inputMode="decimal" placeholder="Ex.: 12" autoComplete="off"/>
                {dentro > 0 && <small>No total, {Math.round(dentro)} unidades.</small>}
              </label>
            )}

            <div className="pc-dupla">
              <label className="pc-campo">Quantidade atual
                <input value={estAtual} onChange={e => setEstAtual(e.target.value)} inputMode="decimal" placeholder="0" autoComplete="off"/>
              </label>
              <label className="pc-campo">Quantidade mínima
                <input value={estMin} onChange={e => setEstMin(e.target.value)} inputMode="decimal" placeholder="0" autoComplete="off"/>
                <small>Avisa ao chegar nela</small>
              </label>
              <label className="pc-campo"><span>Custo de cada <i>(opcional)</i></span>
                <input value={custo} onChange={e => setCusto(e.target.value)} inputMode="decimal" placeholder="R$ 0,00" autoComplete="off"/>
              </label>
              {tipo === 'venda' && (
                <label className="pc-campo">Preço de venda
                  <input value={precoVenda} onChange={e => setPrecoVenda(e.target.value)} inputMode="decimal" placeholder="R$ 0,00" autoComplete="off"/>
                </label>
              )}
            </div>
            {tipo === 'venda' && margem !== null && (
              <p className={`pc-nota ${margem < 0 ? 'rosa' : ''}`}><Percent size={17}/><span>
                Margem de {margem}%: {formatarMoeda(parseValorBR(precoVenda) - parseValorBR(custo))} por {unidade}.
              </span></p>
            )}

            {tipo === 'venda' && (
              <fieldset className="es-campo-grupo">
                <legend>Ícone em Vendas</legend>
                <SeletorIconeProduto nome={nome} valor={icone} onChange={setIcone}/>
              </fieldset>
            )}
            {erro && <p role="alert" className="pc-nota rosa"><AlertCircle size={17}/><span>{erro}</span></p>}
          </div>
          <div className="gaveta-pe">
            {ed && (
              <button type="button" className="cmd-botao es-excluir" onClick={() => setConfirmExcluir(true)} title="Excluir produto" aria-label="Excluir produto"><Trash2 size={18}/></button>
            )}
            <button type="button" className="cmd-botao" onClick={fechar}>Cancelar</button>
            <button type="submit" className="cmd-botao cheio" disabled={!nome.trim() || salvando}>
              {salvando ? 'Salvando...' : ed ? 'Salvar alterações' : 'Cadastrar'}
            </button>
          </div>
        </form>
      </Gaveta>
      <ConfirmDialog
        open={confirmExcluir}
        title="Excluir produto?"
        message={`"${ed?.nome}" será removido do estoque. Essa ação não pode ser desfeita.`}
        confirmLabel="Excluir"
        variant="danger"
        loading={excluindo}
        onConfirm={excluir}
        onCancel={() => setConfirmExcluir(false)}
      />
    </>
  );
}
