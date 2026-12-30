'use client';

/**
 * @file observacoes/ModelosObservacao.tsx
 * Serviços e pacotes > Observações: quais campos cada categoria e cada serviço têm, o que sai no
 * aviso e quais serviços dividem a mesma observação. Cada mudança grava na hora.
 */
import { useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowLeft, ArrowUp, Bell, Link2, NotebookPen, Plus, Trash2, X } from 'lucide-react';
import { AvisoTela, type AvisoDeTela } from '@/components/AvisoTela';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Gaveta } from '@/components/Gaveta';
import { Sk } from '@/components/Skeleton';
import { Vazio } from '@/components/Vazio';
import { pontoNoTema } from '@/lib/cores';
import { createClient } from '@/lib/supabase/client';
import { useScrollLock } from '@/lib/useScrollLock';
import { compararNome, normalizarBusca } from '@shared/busca';
import {
  ORDEM_TIPOS, TIPOS_CAMPO, UNIDADES,
  camposDaCategoria, camposDaObservacao, camposDoServico, categoriaDoServico, erroDoCampo, linhasDaObservacao, moverCampo, servicoDaObservacao,
  servicosQueUsam, sugestaoDeLigacao, temOpcoes, valoresDeExemplo, versaoDoModelo,
  type CampoObs, type TipoCampo,
} from '@shared/observacoes';
import { contarAnotacoesDoCampo, salvarModeloObs, type AlvoModelo } from '@shared/observacoes-consultas';
import { hojeBRT } from '@shared/periodos';
import { novoUuid } from '@shared/uuid';
import { ICONE_DO_TIPO } from './iconesDoCampo';
import { PreviaDoAviso } from './PreviaDoAviso';
import { atualizarModelos, atualizarObservacoes, useModelosObs } from './useObservacoes';

/** Categoria da tela de Serviços; `origem` é a sugestão de onde ela veio. */
export type CategoriaDosModelos = { chave: string; label: string; cor: string; categoriaId?: string; origem?: string | null };
type Escolha = { categoria: string; servico: string | null };
type Remocao = { campo: CampoObs; anotadas: number | null };

const minuscula = (t: string) => t.toLowerCase();
const novoAviso = (a: Omit<AvisoDeTela, 'chave'>): AvisoDeTela => ({ ...a, chave: Date.now() });

export function ModelosObservacao({ categorias, servicoInicial }: { categorias: CategoriaDosModelos[]; servicoInicial?: string | null }) {
  const { empresaId, modelos, servicos: todos, carregando, erro, recarregar } = useModelosObs();
  const servicos = todos.filter(s => s.ativo || s.id === servicoInicial);
  const comServico = categorias.filter(c => servicos.some(s => categoriaDoServico(s) === c.chave));
  const doLink = servicos.find(s => s.id === servicoInicial);

  const [escolha, setEscolha] = useState<Escolha | null>(null);
  /** Só no celular: a lista ou o que foi escolhido nela. */
  const [vendoLista, setVendoLista] = useState(!servicoInicial);
  /** Lista já na tela enquanto grava. */
  const [gravando, setGravando] = useState<CampoObs[] | null>(null);
  const [campo, setCampo] = useState<CampoObs | 'novo' | null>(null);
  const [remover, setRemover] = useState<Remocao | null>(null);
  const [aviso, setAviso] = useState<AvisoDeTela | null>(null);

  if (erro) {
    return <div className="pc-painel obs-modelo"><p role="alert" className="obs-erro">{erro}</p><button type="button" className="cmd-botao pequeno" onClick={recarregar}>Tentar de novo</button></div>;
  }
  if (carregando) {
    return (
      <div className="obs-modelos" role="status" aria-label="Carregando os campos">
        <div className="pc-painel obs-indice">{[1, 2, 3, 4, 5, 6].map(i => <Sk key={i} className="h-5 m-3" />)}</div>
        <div className="pc-painel obs-modelo"><Sk className="h-6 w-52 mb-6" />{[1, 2, 3].map(i => <Sk key={i} className="h-14 mb-3" />)}</div>
      </div>
    );
  }
  if (!comServico.length || !empresaId) return <Vazio icone={NotebookPen} titulo="Nenhum serviço ativo">Cadastre um serviço para escolher o que a equipe anota nele.</Vazio>;

  const atual: Escolha = escolha ?? (doLink ? { categoria: categoriaDoServico(doLink), servico: doLink.id } : { categoria: comServico[0].chave, servico: null });
  const cat = comServico.find(c => c.chave === atual.categoria) ?? comServico[0];
  const daCat = (c: string) => servicos.filter(s => categoriaDoServico(s) === c).sort((a, b) => compararNome(a.nome, b.nome));
  const servico = atual.servico ? servicos.find(s => s.id === atual.servico) ?? null : null;
  const ligadoA = servico ? todos.find(s => s.id === servicoDaObservacao(modelos, servico.id) && s.id !== servico.id) ?? null : null;
  const proprios = gravando ?? (servico ? camposDoServico(modelos, servico) : camposDaCategoria(modelos, cat.chave, cat.origem));
  const alvo: AlvoModelo = servico ? { servicoId: servico.id } : { categoria: cat.chave, personalizada: !!cat.categoriaId };
  const versao = versaoDoModelo(modelos, servico ? { servicoId: servico.id } : { categoria: cat.chave });
  const ocupado = gravando !== null;

  /** Grava a lista inteira de campos do alvo. Devolve a versão nova, ou `null` se falhou. */
  async function gravar(campos: CampoObs[], texto: string, opcoes: { usa?: string | null; desfazer?: CampoObs[] } = {}): Promise<boolean> {
    if (ocupado) return false;
    setGravando(campos);
    try {
      const base = await salvarModeloObs(createClient(), { empresaId: empresaId!, alvo, campos, usa: opcoes.usa ?? null, base: versao });
      const { desfazer } = opcoes;
      setAviso(novoAviso({
        texto,
        desfazer: desfazer && (() => {
          salvarModeloObs(createClient(), { empresaId: empresaId!, alvo, campos: desfazer, usa: null, base })
            .catch(e => setAviso(novoAviso({ texto: (e as Error).message, erro: true })))
            .finally(() => void atualizarModelos());
        }),
      }));
      if (opcoes.usa !== undefined) void atualizarObservacoes();
      return true;
    } catch (e) {
      setAviso(novoAviso({ texto: (e as Error).message, erro: true }));
      return false;
    } finally {
      await atualizarModelos().catch(() => {});
      setGravando(null);
    }
  }

  const ligar = (id: string | null) => {
    const nome = id && todos.find(s => s.id === id)?.nome;
    void gravar(proprios, nome ? `${servico!.nome} agora usa a observação de ${minuscula(nome)}.` : `${servico!.nome} voltou a ter observação própria.`, { usa: id });
  };

  async function pedirRemocao(c: CampoObs) {
    setCampo(null);
    const anotadas = await contarAnotacoesDoCampo(createClient(), empresaId!, c.id);
    if (anotadas === 0) void tirar(c);
    else setRemover({ campo: c, anotadas });
  }
  const tirar = (c: CampoObs) => gravar(proprios.filter(x => x.id !== c.id), `Campo “${c.nome}” removido.`, { desfazer: proprios });

  const escolher = (categoria: string, s: string | null) => { setEscolha({ categoria, servico: s }); setVendoLista(false); };
  const irmaos = servico ? daCat(cat.chave).filter(s => s.id !== servico.id && servicoDaObservacao(modelos, s.id) === s.id) : [];
  const podeLigar = !!servico && irmaos.length > 0 && !servicosQueUsam(modelos, todos, servico.id).length;
  const sugestao = servico && podeLigar && !ligadoA ? sugestaoDeLigacao(modelos, servicos, servico) : null;

  // Prévia com valores de mentira, na ordem em que os campos saem no aviso.
  const exemplo = servico ? todos.find(s => s.id === servicoDaObservacao(modelos, servico.id)) ?? servico : daCat(cat.chave)[0];
  const camposDoExemplo = camposDaObservacao(modelos, exemplo);
  const linhas = linhasDaObservacao([{
    servico: exemplo, feitos: [exemplo], campos: camposDoExemplo,
    observacao: { id: '', cliente_id: '', servico_id: exemplo.id, valores: valoresDeExemplo(camposDoExemplo), andamento: [], atualizado_em: '', autor: null },
  }], hojeBRT());
  const nAtivos = daCat(cat.chave).length;

  return (
    <div className="obs-modelos" data-lista={vendoLista}>
      <nav className="pc-painel obs-indice" aria-label="Categorias e serviços">
        {comServico.map(c => (
          <div key={c.chave}>
            <button type="button" aria-current={cat.chave === c.chave && !servico} onClick={() => escolher(c.chave, null)}>
              <i style={{ background: pontoNoTema(c.cor) }} /><span>{c.label}</span><small>{camposDaCategoria(modelos, c.chave, c.origem).length || ''}</small>
            </button>
            {daCat(c.chave).map(s => {
              const n = camposDoServico(modelos, s).length;
              return (
                <button key={s.id} type="button" className="servico" aria-current={servico?.id === s.id} onClick={() => escolher(c.chave, s.id)}>
                  <span>{s.nome}</span>
                  {servicoDaObservacao(modelos, s.id) !== s.id ? <Link2 size={15} aria-label="Usa a observação de outro serviço" /> : <small>{n ? `+${n}` : ''}</small>}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="obs-modelo-lado">
        <button type="button" className="pc-link obs-voltar" onClick={() => setVendoLista(true)}><ArrowLeft size={17} />Categorias e serviços</button>
        <section className="pc-painel obs-modelo" aria-label={servico?.nome ?? cat.label}>
          <header>
            <h2>{servico?.nome ?? cat.label}</h2>
            <p>{servico ? 'Campos que a equipe preenche para cada cliente' : `Vale para ${nAtivos === 1 ? 'o serviço' : `os ${nAtivos} serviços`} desta categoria`}</p>
          </header>

          {podeLigar && (
            <label className="pc-campo">Observação deste serviço
              <select className="pc-entrada" value={ligadoA?.id ?? ''} disabled={ocupado} onChange={e => ligar(e.target.value || null)}>
                <option value="">Própria</option>
                {irmaos.map(s => <option key={s.id} value={s.id}>A mesma de {minuscula(s.nome)}</option>)}
                {ligadoA && !irmaos.some(s => s.id === ligadoA.id) && <option value={ligadoA.id}>A mesma de {minuscula(ligadoA.nome)}</option>}
              </select>
            </label>
          )}
          {sugestao && (
            <p className="pc-nota marca"><Link2 size={17} /><span>A manutenção costuma repetir o que foi feito em {minuscula(sugestao.nome)}. <button type="button" disabled={ocupado} onClick={() => ligar(sugestao.id)}>Usar a mesma observação</button></span></p>
          )}

          {ligadoA ? (
            <p className="pc-nota"><Link2 size={18} /><span><b>Usa a mesma observação de {minuscula(ligadoA.nome)}.</b> O que for anotado em um aparece no outro. O que já existia só neste serviço fica guardado e volta se você escolher “Própria”.</span></p>
          ) : (
            <>
              {servico && (
                <>
                  <p className="obs-subtitulo">De todo serviço de {minuscula(cat.label)}<button type="button" className="pc-link" onClick={() => escolher(cat.chave, null)}>Mudar</button></p>
                  <ul className="obs-herdados">
                    {camposDaCategoria(modelos, cat.chave, cat.origem).map(c => {
                      const Icone = ICONE_DO_TIPO[c.tipo];
                      return <li key={c.id}><Icone size={16} aria-hidden />{c.nome}{c.aviso && <Bell size={14} aria-label="Sai no aviso" />}</li>;
                    })}
                    {!camposDaCategoria(modelos, cat.chave, cat.origem).length && <li className="nenhum">Nenhum campo na categoria.</li>}
                  </ul>
                  <p className="obs-subtitulo">Só de {minuscula(servico.nome)}</p>
                </>
              )}
              {proprios.length > 0 ? (
                <ul className="obs-lista-campos">
                  {proprios.map((c, i) => {
                    const Icone = ICONE_DO_TIPO[c.tipo];
                    return (
                      <li key={c.id}>
                        <span className="pc-icone"><Icone size={18} aria-hidden /></span>
                        <button type="button" className="editar-campo" aria-haspopup="dialog" onClick={() => setCampo(c)}>
                          <b>{c.nome}</b><small>{c.ops?.join(', ') ?? TIPOS_CAMPO[c.tipo].nome}</small>
                        </button>
                        {c.tipo !== 'foto' && (
                          <label className="pc-marcar obs-no-aviso">
                            <input type="checkbox" checked={c.aviso} disabled={ocupado} aria-label={`${c.nome} no aviso`}
                              onChange={e => { const v = e.target.checked; void gravar(proprios.map(x => (x.id === c.id ? { ...x, aviso: v } : x)), `${c.nome} ${v ? 'sai' : 'não sai mais'} no aviso.`); }} />
                            No aviso
                          </label>
                        )}
                        <span className="obs-ordem">
                          <button type="button" aria-label={`Subir ${c.nome}`} disabled={ocupado || i === 0} onClick={() => void gravar(moverCampo(proprios, c.id, -1), 'Ordem salva.')}><ArrowUp size={16} /></button>
                          <button type="button" aria-label={`Descer ${c.nome}`} disabled={ocupado || i === proprios.length - 1} onClick={() => void gravar(moverCampo(proprios, c.id, 1), 'Ordem salva.')}><ArrowDown size={16} /></button>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : <p className="obs-dica obs-sem-campos">{servico ? 'Este serviço usa só os campos da categoria.' : 'Esta categoria ainda não tem campos.'}</p>}
              <button type="button" className="cmd-botao" aria-haspopup="dialog" disabled={ocupado} onClick={() => setCampo('novo')}><Plus size={17} />Adicionar campo</button>
            </>
          )}
        </section>
      </div>

      <aside className="obs-previa" aria-label="Como chega no celular">
        <p>Como chega no celular</p>
        <PreviaDoAviso titulo="Marina Alves às 11:30" apoio={`${exemplo.nome}, em 30 min`} linhas={linhas} />
        <p>{linhas.length ? 'Vai primeiro o que está em andamento, depois os campos marcados, nesta ordem. O celular corta textos longos.' : 'Marque “No aviso” em um campo para ele aparecer aqui.'}</p>
      </aside>

      {campo && (
        <JanelaDoCampo campo={campo === 'novo' ? null : campo} onde={servico ? minuscula(servico.nome) : `toda a categoria ${cat.label}`}
          outros={proprios.filter(c => campo === 'novo' || c.id !== campo.id)}
          aoFechar={() => setCampo(null)} aoRemover={campo === 'novo' ? undefined : () => void pedirRemocao(campo)}
          aoSalvar={async c => {
            const existe = proprios.some(x => x.id === c.id);
            if (await gravar(existe ? proprios.map(x => (x.id === c.id ? c : x)) : [...proprios, c], `Campo “${c.nome}” ${existe ? 'atualizado' : 'criado'}.`)) setCampo(null);
          }} />
      )}
      <ConfirmDialog open={!!remover} title={`Remover “${remover?.campo.nome}”?`} confirmLabel="Remover"
        message={remover?.anotadas ? `${remover.anotadas === 1 ? '1 cliente tem' : `${remover.anotadas} clientes têm`} algo anotado neste campo. A anotação some das telas e do aviso.` : 'O que já foi anotado neste campo some das telas e do aviso.'}
        onCancel={() => setRemover(null)} onConfirm={() => { const r = remover; setRemover(null); if (r) void tirar(r.campo); }} />
      <AvisoTela aviso={aviso} sair={() => setAviso(null)} />
    </div>
  );
}

/** Criar ou editar um campo. O tipo não muda depois de criado, para não perder o que já foi anotado. */
function JanelaDoCampo({ campo, onde, outros, aoFechar, aoSalvar, aoRemover }: {
  campo: CampoObs | null; onde: string; outros: CampoObs[];
  aoFechar: () => void; aoSalvar: (c: CampoObs) => Promise<void>; aoRemover?: () => void;
}) {
  useScrollLock();
  const [nome, setNome] = useState(campo?.nome ?? '');
  const [tipo, setTipo] = useState<TipoCampo | null>(campo?.tipo ?? null);
  const [aviso, setAviso] = useState(campo?.aviso ?? true);
  const [ops, setOps] = useState<string[]>(campo?.ops ?? []);
  const [un, setUn] = useState(campo?.un ?? 'mm');
  const [nova, setNova] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  /** Opções com a que ficou digitada, ou `null` se ela repete outra. */
  function comNova(): string[] | null {
    const o = nova.trim();
    if (!o) return ops;
    return ops.some(x => normalizarBusca(x) === normalizarBusca(o)) ? null : [...ops, o];
  }
  function incluir() {
    const l = comNova();
    if (!l) { setErro('Esta opção já está na lista.'); return; }
    setOps(l); setNova(''); setErro('');
  }
  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (salvando) return;
    const lista = tipo && temOpcoes(tipo) ? comNova() : ops;
    if (!lista) { setErro('Esta opção já está na lista.'); return; }
    const falta = erroDoCampo({ nome, tipo, ops: lista });
    if (falta || !tipo) { setErro(falta ?? ''); return; }
    if (outros.some(c => normalizarBusca(c.nome) === normalizarBusca(nome))) { setErro('Já existe um campo com este nome aqui.'); return; }
    setSalvando(true); setErro('');
    await aoSalvar({
      id: campo?.id ?? `k${novoUuid().replaceAll('-', '').slice(0, 12)}`, nome: nome.trim(), tipo, aviso: tipo !== 'foto' && aviso,
      ...(temOpcoes(tipo) ? { ops: lista } : {}), ...(tipo === 'medida' ? { un } : {}),
    });
    setSalvando(false);
  }

  return createPortal(
    <Gaveta titulo={campo ? 'Editar campo' : 'Novo campo'} apoio={`Em ${onde}`} aoFechar={aoFechar} className="obs-gaveta">
      <form className="gaveta-form" onSubmit={salvar}>
        <div className="gaveta-corpo obs-form-campo">
          <label className="pc-campo">Nome do campo
            <input value={nome} maxLength={60} placeholder="Exemplo: tempo de ação" autoComplete="off" onChange={e => setNome(e.target.value)} />
          </label>
          <div className="pc-campo">Como a equipe preenche
            <div className="obs-tipos" role="group" aria-label="Como a equipe preenche">
              {ORDEM_TIPOS.map(t => {
                const Icone = ICONE_DO_TIPO[t];
                return (
                  <button key={t} type="button" aria-pressed={tipo === t} disabled={!!campo && tipo !== t} onClick={() => { setTipo(t); setErro(''); }}>
                    <Icone size={19} aria-hidden /><span><b>{TIPOS_CAMPO[t].nome}</b><small>{TIPOS_CAMPO[t].exemplo}</small></span>
                  </button>
                );
              })}
            </div>
            {campo && <small>O tipo não muda depois de criado, para não perder o que já foi anotado.</small>}
          </div>
          {tipo && temOpcoes(tipo) && (
            <div className="pc-campo">Opções
              {ops.length > 0 && (
                <div className="pc-filtros obs-opcoes">
                  {ops.map(o => <button key={o} type="button" aria-label={`Tirar ${o}`} onClick={() => setOps(l => l.filter(x => x !== o))}>{o}<X size={14} aria-hidden /></button>)}
                </div>
              )}
              <span className="obs-nova-opcao">
                <input className="pc-entrada" value={nova} maxLength={60} placeholder="Escreva uma opção e tecle Enter" aria-label="Nova opção" autoComplete="off" enterKeyHint="done"
                  onChange={e => setNova(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && nova.trim() && !e.nativeEvent.isComposing) { e.preventDefault(); incluir(); } }} />
                <button type="button" className="cmd-botao" disabled={!nova.trim()} onClick={incluir}>Incluir</button>
              </span>
            </div>
          )}
          {tipo === 'medida' && (
            <div className="pc-campo">Unidade
              <div className="pc-filtros" role="group" aria-label="Unidade">
                {UNIDADES.map(u => <button key={u} type="button" aria-pressed={un === u} onClick={() => setUn(u)}>{u}</button>)}
              </div>
            </div>
          )}
          {tipo !== 'foto' && <label className="pc-marcar"><input type="checkbox" checked={aviso} onChange={e => setAviso(e.target.checked)} />Mostrar no aviso antes do horário</label>}
        </div>
        {erro && <p role="alert" className="obs-erro obs-erro-pe">{erro}</p>}
        <div className="gaveta-pe">
          {aoRemover && <button type="button" className="cmd-botao obs-remover" disabled={salvando} onClick={aoRemover}><Trash2 size={16} />Remover</button>}
          <button type="button" className="cmd-botao" disabled={salvando} onClick={aoFechar}>Cancelar</button>
          <button type="submit" className="cmd-botao cheio" disabled={salvando}>{salvando ? 'Salvando...' : 'Salvar'}</button>
        </div>
      </form>
    </Gaveta>,
    document.body,
  );
}
