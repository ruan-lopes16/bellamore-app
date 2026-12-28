'use client';

/**
 * Categorias dos serviços: as 8 fixas só informam quantos serviços têm; as da empresa abrem para
 * mudar nome, cor e ícone. Criar e editar acontecem aqui dentro e voltam para a lista.
 * Regras: nome único na empresa (inclusive contra as fixas), cor e ícone das paletas prontas; só
 * gestora e dona gravam (RLS); excluir deixa os serviços sem categoria (on delete set null).
 */
import { useState, type FormEvent } from 'react';
import { AlertCircle, ArrowLeft, ChevronRight, Lock, Plus, Trash2 } from 'lucide-react';
import { CategoriaIcon, CategoriaIconCustom } from '@/components/CategoriaIcon';
import { EscolherCor, EscolherIcone } from '@/components/CategoriaPicker';
import { Gaveta } from '@/components/Gaveta';
import { fundoNoTema, tintaNoTema } from '@/lib/cores';
import { createClient } from '@/lib/supabase/client';
import { useScrollLock } from '@/lib/useScrollLock';
import { CATEGORIA_ICONES, CATEGORIA_PALETA, bgDaCor, type CategoriaCustom, type CategoriaServico } from '@shared/categorias';
import { CATEGORIAS, type GrupoCategoria } from './tipos';

const supabase = createClient();
const quantos = (n: number) => `${n} ${n === 1 ? 'serviço' : 'serviços'}`;

export function CategoriasGaveta({ empresaId, grupos, contagem, customs, onClose, onSalva, onExcluida }: {
  empresaId: string;
  grupos: GrupoCategoria[];
  contagem: Record<string, number>;
  customs: CategoriaCustom[];
  onClose: () => void;
  onSalva: (c: CategoriaCustom, nova: boolean) => void;
  onExcluida: (id: string) => void;
}) {
  useScrollLock();
  /** null = lista; 'nova' ou a categoria aberta. */
  const [aberta, setAberta] = useState<CategoriaCustom | 'nova' | null>(null);

  if (aberta) {
    const categoria = aberta === 'nova' ? null : aberta;
    return (
      <Gaveta titulo={categoria ? 'Editar categoria' : 'Nova categoria'} aoFechar={onClose}>
        <EditorCategoria key={categoria?.id ?? 'nova'} empresaId={empresaId} categoria={categoria} customs={customs} usos={categoria ? contagem[categoria.id] ?? 0 : 0}
          onVoltar={() => setAberta(null)}
          onSalva={(c, nova) => { onSalva(c, nova); setAberta(null); }}
          onExcluida={id => { onExcluida(id); setAberta(null); }}/>
      </Gaveta>
    );
  }
  return (
    <Gaveta titulo="Categorias" apoio="Organizam a lista e dão a cor na agenda" aoFechar={onClose}>
      <div className="gaveta-corpo">
        <ul className="cat-categorias">
          {grupos.map(g => {
            const custom = g.categoriaId ? customs.find(c => c.id === g.categoriaId) : undefined;
            const conteudo = <>
              <Amostra cor={g.cor} icone={custom?.icone} fixa={g.categoriaKey}/>
              <span className="pc-meio"><b>{g.label}</b><small>{quantos(contagem[g.chave] ?? 0)}</small></span>
            </>;
            return (
              <li key={g.chave}>
                {custom
                  ? <button type="button" onClick={() => setAberta(custom)}>{conteudo}<span className="sr-only">Editar categoria</span><ChevronRight size={17} aria-hidden/></button>
                  : <div>{conteudo}<span className="cat-fixa" title="Categoria fixa do sistema"><Lock size={13} aria-hidden/>Fixa</span></div>}
              </li>
            );
          })}
        </ul>
      </div>
      <div className="gaveta-pe">
        <button type="button" className="cmd-botao cheio" onClick={() => setAberta('nova')}><Plus size={17}/>Nova categoria</button>
      </div>
    </Gaveta>
  );
}

function Amostra({ cor, icone, fixa }: { cor: string; icone?: string; fixa?: string }) {
  return (
    <span className="pc-icone" aria-hidden style={{ background: fundoNoTema(cor, CATEGORIAS.find(c => c.key === fixa)?.bg ?? bgDaCor(cor)), color: tintaNoTema(cor) }}>
      {icone ? <CategoriaIconCustom name={icone} size={19}/> : <CategoriaIcon categoria={(fixa ?? 'outros') as CategoriaServico} size={19}/>}
    </span>
  );
}

function EditorCategoria({ empresaId, categoria, customs, usos, onVoltar, onSalva, onExcluida }: {
  empresaId: string;
  /** null = criar uma categoria nova. */
  categoria: CategoriaCustom | null;
  customs: CategoriaCustom[];
  /** Quantos serviços usam esta categoria (aviso ao excluir). */
  usos: number;
  onVoltar: () => void;
  onSalva: (c: CategoriaCustom, nova: boolean) => void;
  onExcluida: (id: string) => void;
}) {
  const [nome,  setNome]  = useState(categoria?.nome ?? '');
  const [cor,   setCor]   = useState(categoria?.cor ?? CATEGORIA_PALETA[0].cor);
  const [icone, setIcone] = useState<string>(categoria?.icone ?? CATEGORIA_ICONES[0]);
  const [erro,  setErro]  = useState('');
  const [busy,  setBusy]  = useState(false);
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const limpo = nome.trim();
    if (!limpo) { setErro('Dê um nome à categoria.'); return; }
    const usados = new Set([
      ...CATEGORIAS.map(c => c.label.toLowerCase()),
      ...customs.filter(c => c.id !== categoria?.id).map(c => c.nome.toLowerCase()),
    ]);
    if (usados.has(limpo.toLowerCase())) { setErro('Já existe uma categoria com esse nome.'); return; }
    setBusy(true); setErro('');
    const q = categoria
      ? supabase.from('categorias_servico').update({ nome: limpo, cor, icone }).eq('id', categoria.id).select('*').single()
      : supabase.from('categorias_servico').insert({ empresa_id: empresaId, nome: limpo, cor, icone }).select('*').single();
    const { data, error } = await q;
    setBusy(false);
    if (error) {
      setErro(error.message.includes('uniq') ? 'Já existe uma categoria com esse nome.' : 'Sem permissão (só gestora ou dona).');
      return;
    }
    onSalva(data as CategoriaCustom, !categoria);
  }

  async function excluir() {
    if (!categoria) return;
    setBusy(true); setErro('');
    const { data, error } = await supabase.from('categorias_servico').delete().eq('id', categoria.id).select('id');
    setBusy(false);
    if (error || !data || data.length === 0) { setErro('Sem permissão para excluir (só gestora ou dona).'); return; }
    onExcluida(categoria.id);
  }

  return (
    <form className="gaveta-form" onSubmit={salvar}>
      <div className="gaveta-corpo">
        <button type="button" className="pc-link cat-voltar" onClick={onVoltar}><ArrowLeft size={16}/>Todas as categorias</button>
        <div className="cat-previa">
          <Amostra cor={cor} icone={icone}/>
          <label className="pc-campo">Nome
            <input value={nome} onChange={e => setNome(e.target.value)} placeholder="Ex.: Massagem" autoComplete="off" autoFocus/>
          </label>
        </div>
        <EscolherCor cor={cor} onChange={setCor}/>
        <EscolherIcone icone={icone} onChange={setIcone} cor={cor}/>
        {erro && <p role="alert" className="pc-nota rosa"><AlertCircle size={17}/><span>{erro}</span></p>}
        {confirmarExclusao && (
          <p role="alert" className="pc-nota rosa"><Trash2 size={17}/>
            <span>{usos > 0 ? `${usos} serviço(s) usam esta categoria e ficarão sem categoria. Excluir mesmo assim?` : 'Excluir esta categoria?'}</span>
          </p>
        )}
      </div>
      <div className="gaveta-pe">
        {confirmarExclusao ? <>
          <button type="button" className="cmd-botao" onClick={() => setConfirmarExclusao(false)}>Manter</button>
          <button type="button" className="cmd-botao pc-perigo" onClick={excluir} disabled={busy}>{busy ? 'Excluindo...' : 'Excluir'}</button>
        </> : <>
          {categoria && <button type="button" className="cmd-botao pc-lixo" aria-label="Excluir categoria" title="Excluir categoria" onClick={() => setConfirmarExclusao(true)}><Trash2 size={18}/></button>}
          <button type="button" className="cmd-botao" onClick={onVoltar}>Cancelar</button>
          <button type="submit" className="cmd-botao cheio" disabled={busy}>{busy ? 'Salvando...' : 'Salvar'}</button>
        </>}
      </div>
    </form>
  );
}
