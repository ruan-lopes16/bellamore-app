'use client';

/**
 * Gaveta de criar e editar serviço: nome, categoria, duração, preço, custo, insumos e se está
 * disponível para agendar. Excluir confirma aqui dentro; serviço já usado só pode ser desativado.
 */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, Info, NotebookPen, Trash2, X } from 'lucide-react';
import { CampoReais, Deslizante, LinhaChave } from '@/components/Campos';
import { CategoriaPicker } from '@/components/CategoriaPicker';
import { Gaveta } from '@/components/Gaveta';
import { SearchSelect } from '@/components/SearchSelect';
import { useModelosObs } from '@/components/observacoes/useObservacoes';
import { avancarComEnter } from '@/lib/formNav';
import { createClient } from '@/lib/supabase/client';
import { useScrollLock } from '@/lib/useScrollLock';
import type { CategoriaCustom, CategoriaServico } from '@shared/categorias';
import { parseValorBR } from '@shared/comanda-fechamento';
import { formatarDuracao } from '@shared/dominio';
import { mensagemErroBanco } from '@shared/erros';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { camposDaObservacao, servicoDaObservacao } from '@shared/observacoes';
import { buscarTodasPaginas } from '@shared/paginacao';
import { DURACOES_PADRAO, lerPrecoServico, validarServico } from '@shared/servicos';
import {
  mapearInsumosCarregados, quantidadeInsumo, sincronizarInsumos,
  MSG_SERVICO_USADO, SELECT_INSUMOS_SERVICO, type InsumoItem,
} from '@shared/servicos-consultas';
import { margemServico, type Servico } from './tipos';

const supabase = createClient();

export type EdicaoServico =
  | { modo: 'criar'; categoria?: CategoriaServico; categoriaId?: string }
  | { modo: 'editar'; servico: Servico };

type ProdutoInsumo = { id: string; nome: string; unidade: string; preco_custo: number | null };

const emReais = (n: number) => n.toFixed(2).replace('.', ',');

export function ServicoGaveta({ empresaId, edicao, customs, onClose, onSalvo, onCustomCriada, onExcluir, onDesativar, onObservacoes }: {
  empresaId: string;
  edicao: EdicaoServico;
  customs: CategoriaCustom[];
  onClose: () => void;
  onSalvo: (s: Servico, novo: boolean) => void;
  onCustomCriada: (c: CategoriaCustom) => void;
  /** Exclui e devolve o motivo quando não dá; sem retorno, a tela fecha a gaveta. */
  onExcluir: (s: Servico) => Promise<string | null>;
  onDesativar: (s: Servico) => void;
  /** Leva aos campos da observação deste serviço (115). */
  onObservacoes?: () => void;
}) {
  useScrollLock();
  const [excluir, setExcluir] = useState(false);
  const editando = edicao.modo === 'editar' ? edicao.servico : null;
  return (
    <Gaveta titulo={editando ? 'Editar serviço' : 'Novo serviço'} apoio={excluir ? undefined : editando?.nome} aoFechar={onClose}>
      {excluir && editando
        ? <ExcluirServico servico={editando} onVoltar={() => setExcluir(false)} onExcluir={onExcluir} onDesativar={onDesativar}/>
        : <FormServico empresaId={empresaId} edicao={edicao} customs={customs} onClose={onClose} onSalvo={onSalvo}
            onCustomCriada={onCustomCriada} onPedirExclusao={() => setExcluir(true)} onObservacoes={onObservacoes}/>}
    </Gaveta>
  );
}

function FormServico({ empresaId, edicao, customs, onClose, onSalvo, onCustomCriada, onPedirExclusao, onObservacoes }: {
  empresaId: string;
  edicao: EdicaoServico;
  customs: CategoriaCustom[];
  onClose: () => void;
  onSalvo: (s: Servico, novo: boolean) => void;
  onCustomCriada: (c: CategoriaCustom) => void;
  onPedirExclusao: () => void;
  onObservacoes?: () => void;
}) {
  const modelosObs = useModelosObs();
  const editando = edicao.modo === 'editar' ? edicao.servico : null;
  const categoriaIdInicial: string | null = edicao.modo === 'editar' ? (edicao.servico.categoria_id ?? null) : (edicao.categoriaId ?? null);
  const categoriaInicial: string | null = categoriaIdInicial
    ? null
    : (edicao.modo === 'editar' ? (edicao.servico.categoria ?? 'outros') : (edicao.categoria ?? 'outros'));

  const [nome,        setNome]        = useState(editando?.nome      ?? '');
  const [descricao,   setDescricao]   = useState(editando?.descricao ?? '');
  const [categoria,   setCategoria]   = useState<string | null>(categoriaInicial);
  const [categoriaId, setCategoriaId] = useState<string | null>(categoriaIdInicial);
  const [preco,       setPreco]       = useState(editando ? emReais(editando.preco) : '');
  const [custo,       setCusto]       = useState(editando && editando.custo > 0 ? emReais(editando.custo) : '');
  const [duracao,     setDuracao]     = useState(editando?.duracao_minutos ?? 60);
  /** Duração digitada: fica como texto para poder apagar e escrever de novo. */
  const [horas,       setHoras]       = useState(String(Math.floor(duracao / 60)));
  const [minutos,     setMinutos]     = useState(String(duracao % 60));
  const [ativo,       setAtivo]       = useState(editando?.ativo ?? true);
  const [salvando,    setSalvando]    = useState(false);
  const [criadoId,    setCriadoId]    = useState<string | null>(null);
  const [erro,        setErro]        = useState('');
  const erroRef = useRef<HTMLParagraphElement>(null);

  // ── Insumos ────────────────────────────────────────────────
  const [produtos,    setProdutos]    = useState<ProdutoInsumo[]>([]);
  const [insumos,     setInsumos]     = useState<InsumoItem[]>([]);
  const [addProdId,   setAddProdId]   = useState('');
  // Receita gravada (ids de produto): a gravação é por diferença contra ela.
  const [insumosOriginais, setInsumosOriginais] = useState<string[]>([]);
  // Em edição, só deixa salvar depois de carregar os insumos (senão a sincronização apagaria a receita).
  const [insumosCarregados, setInsumosCarregados] = useState(!editando);
  const editandoId = editando?.id;

  useEffect(() => {
    let ativo = true;
    (async () => {
      // Paginado (o PostgREST corta em 1000 linhas); erro de qualquer página avisa e não deixa lista parcial calada.
      let errProds: { message?: string } | null = null;
      const prods = await buscarTodasPaginas<ProdutoInsumo>(async (de, ate) => {
        const r = await supabase.from('produtos').select('id, nome, unidade, preco_custo')
          .eq('empresa_id', empresaId).eq('ativo', true).order('nome').order('id').range(de, ate);
        if (r.error) errProds = r.error;
        return r;
      });
      if (!ativo) return;
      if (errProds) setErro(mensagemErroBanco(errProds, 'carregar os produtos'));
      setProdutos(prods);

      // Insumos já vinculados (só na edição)
      if (editandoId) {
        const { data: ins, error: errInsCarga } = await supabase.from('servico_produtos')
          .select(SELECT_INSUMOS_SERVICO)
          .eq('servico_id', editandoId);
        if (!ativo) return;
        if (errInsCarga) {
          setErro(mensagemErroBanco(errInsCarga, 'carregar os insumos do serviço') + ' Feche e abra o serviço de novo para editar.');
          return;
        }
        const carregados = mapearInsumosCarregados((ins ?? []) as unknown[]);
        setInsumos(carregados);
        setInsumosOriginais(carregados.map(i => i.produto_id));
        setInsumosCarregados(true);
      }
    })();
    return () => { ativo = false; };
  }, [empresaId, editandoId]);

  useEffect(() => { if (erro) erroRef.current?.scrollIntoView({ block: 'nearest' }); }, [erro]);

  function escolherDuracao(total: number) {
    setDuracao(total);
    setHoras(String(Math.floor(total / 60)));
    setMinutos(String(total % 60));
  }
  /** Horas ou minutos digitados. Zero não vale: mantém a última duração até a pessoa terminar de escrever. */
  function digitarDuracao(h: string, m: string) {
    setHoras(h); setMinutos(m);
    const total = (parseInt(h, 10) || 0) * 60 + Math.min(parseInt(m, 10) || 0, 59);
    if (total > 0) setDuracao(total);
  }

  function adicionarInsumo(prodId: string) {
    setAddProdId('');
    if (!prodId || insumos.some(i => i.produto_id === prodId)) return;
    const prod = produtos.find(p => p.id === prodId);
    if (prod) setInsumos(prev => [...prev, { produto_id: prodId, nome: prod.nome, unidade: prod.unidade, quantidade: '1' }]);
  }

  // Quanto os insumos custam por atendimento, pelo custo de cada produto no Estoque.
  const custoDe = (i: InsumoItem) => {
    const unitario = Number(produtos.find(p => p.id === i.produto_id)?.preco_custo ?? 0);
    return unitario > 0 ? unitario * quantidadeInsumo(i.quantidade) : 0;
  };
  const custoInsumos = Math.round(insumos.reduce((s, i) => s + custoDe(i), 0) * 100) / 100;

  const precoNum = lerPrecoServico(preco);
  const custoNum = parseValorBR(custo);
  const margem = margemServico({ preco: precoNum, custo: custoNum });

  // Insumos gravados por diferença (shared/servicos-consultas.ts, igual ao app): uma falha nunca
  // apaga a receita inteira. Em edição, salvar espera os insumos carregarem.
  const podeSalvar = nome.trim().length > 0 && preco.trim().length > 0 && insumosCarregados;

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!podeSalvar || salvando) return;
    const msgInvalido = validarServico({ nome, preco: precoNum, duracao });
    if (msgInvalido) { setErro(msgInvalido); return; }
    setErro(''); setSalvando(true);

    const payload = {
      empresa_id:      empresaId,
      nome:            nome.trim(),
      descricao:       descricao.trim() || null,
      categoria:       categoriaId ? null : categoria,
      categoria_id:    categoriaId,
      preco:           precoNum,
      custo:           custoNum,
      duracao_minutos: duracao,
      ativo,
    };

    // Depois de criar, uma nova tentativa (falha nos insumos) edita o mesmo serviço, nunca duplica.
    const idSalvar = editando?.id ?? criadoId;
    let salvo: Servico;
    if (idSalvar) {
      const { data, error } = await supabase
        .from('servicos').update(payload).eq('id', idSalvar).eq('empresa_id', empresaId).select();
      if (error || !data || data.length === 0) {
        setSalvando(false);
        setErro(mensagemErroBanco(error ?? { code: '42501' }, 'salvar o serviço'));
        return;
      }
      salvo = data[0] as Servico;
    } else {
      const { data, error } = await supabase
        .from('servicos').insert(payload).select().single();
      if (error || !data) {
        setSalvando(false);
        setErro(mensagemErroBanco(error ?? { code: '42501' }, 'criar o serviço'));
        return;
      }
      salvo = data as Servico;
      setCriadoId(salvo.id);
    }
    const errIns = await sincronizarInsumos(supabase, salvo.id, insumosOriginais, insumos);
    setSalvando(false);
    if (errIns) { setErro(`${editando ? 'Serviço salvo' : 'Serviço criado'}, mas os insumos não: ${errIns}`); return; }
    onSalvo(salvo, !editando);
  }

  const dono = editando && modelosObs.disponivel
    ? modelosObs.servicos.find(s => s.id === servicoDaObservacao(modelosObs.modelos, editando.id)) : undefined;
  const camposObs = dono ? camposDaObservacao(modelosObs.modelos, dono).map(c => c.nome).join(', ') : '';

  return (
    <form className="gaveta-form" onSubmit={salvar} onKeyDown={avancarComEnter}>
      <div className="gaveta-corpo">
        <label className="pc-campo">Nome do serviço
          <input value={nome} onChange={e => setNome(e.target.value)} placeholder="Ex.: Design de sobrancelha" autoComplete="off" required/>
        </label>

        <div className="pc-campo" role="group" aria-label="Categoria">
          <span>Categoria</span>
          <CategoriaPicker empresaId={empresaId} customs={customs} categoria={categoria} categoriaId={categoriaId}
            onSelect={(c, id) => { setCategoria(c); setCategoriaId(id); }} onCustomCriada={onCustomCriada}/>
        </div>

        <div className="pc-campo" role="group" aria-label="Duração">
          <span className="cat-dur-topo">Duração
            <span>
              <input className="pc-entrada" value={horas} aria-label="Horas" inputMode="numeric" autoComplete="off"
                onChange={e => digitarDuracao(e.target.value.replace(/\D/g, '').slice(0, 2), minutos)} onBlur={() => escolherDuracao(duracao)}/> h
              <input className="pc-entrada" value={minutos} aria-label="Minutos" inputMode="numeric" autoComplete="off"
                onChange={e => digitarDuracao(horas, e.target.value.replace(/\D/g, '').slice(0, 2))} onBlur={() => escolherDuracao(duracao)}/> min
            </span>
          </span>
          <Deslizante rotulo="Duração" min={5} max={240} passo={5} valor={duracao} texto={formatarDuracao(duracao)} onChange={escolherDuracao}/>
          <div className="pc-filtros cat-atalhos" role="group" aria-label="Durações mais usadas">
            {DURACOES_PADRAO.map(d => (
              <button key={d} type="button" aria-pressed={duracao === d} onClick={() => escolherDuracao(d)}>{formatarDuracao(d)}</button>
            ))}
          </div>
        </div>

        <div className="pc-dupla">
          <label className="pc-campo">Preço cobrado
            <CampoReais valor={preco} onChange={setPreco} required/>
          </label>
          <label className="pc-campo"><span>Custo <i>(opcional)</i></span>
            <CampoReais valor={custo} onChange={setCusto}/>
          </label>
        </div>

        <div className="pc-campo" role="group" aria-label="Insumos por atendimento">
          <span>Insumos por atendimento <i>(opcional)</i></span>
          {insumos.length > 0 && (
            <ul className="cat-insumos">
              {insumos.map(ins => (
                <li key={ins.produto_id}>
                  <span>{ins.nome}</span>
                  <input className="pc-entrada" value={ins.quantidade} inputMode="decimal" autoComplete="off" aria-label={`Quantidade de ${ins.nome}`}
                    onChange={e => setInsumos(prev => prev.map(i => i.produto_id === ins.produto_id ? { ...i, quantidade: e.target.value } : i))}/>
                  <small>{ins.unidade}</small>
                  <b>{custoDe(ins) > 0 ? fmtBRL(custoDe(ins)) : ''}</b>
                  <button type="button" className="cmd-icone" aria-label={`Tirar ${ins.nome}`} title="Tirar"
                    onClick={() => setInsumos(prev => prev.filter(i => i.produto_id !== ins.produto_id))}><X size={16}/></button>
                </li>
              ))}
            </ul>
          )}
          <SearchSelect
            options={produtos
              .filter(p => !insumos.some(i => i.produto_id === p.id))
              .map(p => ({ value: p.id, label: p.nome, sub: p.unidade }))}
            value={addProdId} onChange={adicionarInsumo} placeholder="Adicionar insumo do estoque"/>
          {custoInsumos > 0 && Math.abs(custoInsumos - custoNum) >= 0.01
            ? <p className="cat-usar">Os insumos somam {fmtBRL(custoInsumos)}. <button type="button" onClick={() => setCusto(emReais(custoInsumos))}>Usar como custo</button></p>
            : <small>Serve de receita e para calcular o custo. O estoque não baixa sozinho: registre a saída no Estoque.</small>}
        </div>

        {margem !== null && (
          <div className="cat-sobra">
            <p>De cada {fmtBRL(precoNum)}, sobram <b>{fmtBRL(Math.max(0, precoNum - custoNum))}</b></p>
            <span aria-hidden><i style={{ flexGrow: Math.max(0, margem) }}/><i className="custo" style={{ flexGrow: Math.min(100, 100 - margem) }}/></span>
            <small>Margem de {margem}%, antes da comissão e da taxa do cartão.</small>
          </div>
        )}
        {margem !== null && margem <= 0 && <p className="pc-nota ambar"><Info size={17}/><span>O custo é igual ou maior que o preço: este serviço não deixa ganho.</span></p>}

        <label className="pc-campo"><span>Descrição <i>(opcional)</i></span>
          <textarea value={descricao} onChange={e => setDescricao(e.target.value)} rows={2} placeholder="O que está incluído, cuidados, detalhes"/>
        </label>

        {editando && onObservacoes && modelosObs.disponivel && (
          <div className="obs-atalho">
            <span className="pc-icone"><NotebookPen size={18} aria-hidden/></span>
            <span><b>Observação do atendimento</b><small>{camposObs || 'Sem campos ainda'}</small></span>
            <button type="button" className="cmd-botao pequeno" onClick={onObservacoes}>Mudar</button>
          </div>
        )}

        <LinhaChave titulo="Disponível para agendar" ligado={ativo} onChange={setAtivo}>
          {ativo ? 'Aparece na agenda, na comanda e nos pacotes.' : 'Inativo: some das escolhas, e o histórico continua.'}
        </LinhaChave>

        {erro && <p ref={erroRef} role="alert" className="pc-nota rosa"><AlertCircle size={17}/><span>{erro}</span></p>}
      </div>
      <div className="gaveta-pe">
        {editando && <button type="button" className="cmd-botao pc-lixo" aria-label="Excluir serviço" title="Excluir serviço" onClick={onPedirExclusao}><Trash2 size={18}/></button>}
        <button type="button" className="cmd-botao" onClick={onClose}>Cancelar</button>
        <button type="submit" className="cmd-botao cheio" disabled={!podeSalvar || salvando}>
          {salvando ? 'Salvando...' : editando ? 'Salvar alterações' : 'Criar serviço'}
        </button>
      </div>
    </form>
  );
}

/** Confirma a exclusão. Serviço que já foi usado não sai: oferece desativar (igual ao app). */
function ExcluirServico({ servico, onVoltar, onExcluir, onDesativar }: {
  servico: Servico;
  onVoltar: () => void;
  onExcluir: (s: Servico) => Promise<string | null>;
  onDesativar: (s: Servico) => void;
}) {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const usado = erro === MSG_SERVICO_USADO;

  async function excluir() {
    setOcupado(true); setErro('');
    const falha = await onExcluir(servico);
    // Sem falha a gaveta já fechou.
    if (falha) { setOcupado(false); setErro(falha); }
  }

  return (
    <div className="gaveta-form">
      <div className="gaveta-corpo">
        <p className="pc-nota rosa"><Trash2 size={17}/><span>Excluir {servico.nome}? Não dá para desfazer.</span></p>
        {erro && <p role="alert" className="pc-nota ambar"><AlertCircle size={17}/><span>{erro}</span></p>}
        {usado && !servico.ativo && <p className="text-sm text-text-2">Ele já está inativo: não aparece mais nas escolhas.</p>}
      </div>
      <div className="gaveta-pe">
        <button type="button" className="cmd-botao" onClick={onVoltar} disabled={ocupado} data-foco-inicial>Voltar</button>
        {usado
          ? servico.ativo && <button type="button" className="cmd-botao cheio" onClick={() => onDesativar(servico)}>Desativar</button>
          : <button type="button" className="cmd-botao pc-perigo" onClick={excluir} disabled={ocupado}>{ocupado ? 'Excluindo...' : 'Excluir'}</button>}
      </div>
    </div>
  );
}
