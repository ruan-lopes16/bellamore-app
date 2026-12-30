'use client';

/**
 * Categorias dos serviços: todas são da empresa, com editar e excluir. As sugestões que ela ainda não
 * tem aparecem embaixo, para adicionar com um toque. Categoria com serviços não sai: a tela diz quantos
 * são (o banco também recusa, 118). Só quem gerencia serviços chega aqui.
 */
import { useState, type FormEvent } from 'react';
import { AlertCircle, ArrowLeft, Pencil, Plus, Trash2 } from 'lucide-react';
import { CategoriaIconCustom } from '@/components/CategoriaIcon';
import { EscolherCor, EscolherIcone, SugestoesCategoria } from '@/components/CategoriaPicker';
import { Gaveta } from '@/components/Gaveta';
import { fundoNoTema, tintaNoTema } from '@/lib/cores';
import { createClient } from '@/lib/supabase/client';
import { useScrollLock } from '@/lib/useScrollLock';
import {
  CATEGORIA_LABEL, CATEGORIA_PALETA, ICONES_CATEGORIA, bgDaCor, nomeDeCategoriaRepetido, sugestoesRestantes,
  type CategoriaCustom, type CategoriaServico, type GrupoCategoria,
} from '@shared/categorias';
import { adicionarCategorias, excluirCategoria, motivoParaNaoExcluir, salvarCategoria } from '@shared/categorias-consultas';

const supabase = createClient();
const quantos = (n: number) => `${n} ${n === 1 ? 'serviço' : 'serviços'}`;
const mensagem = (e: unknown, padrao: string) => (e instanceof Error && e.message ? e.message : padrao);

export function CategoriasGaveta({ empresaId, grupos, contagem, customs, onClose, onSalva, onExcluida }: {
  empresaId: string;
  /** Todas, inclusive as que ainda não viraram linha da empresa (banco sem a 118) e "Sem categoria". */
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
  /** Categoria em que tocaram na lixeira: mostra o motivo ou pede a confirmação. */
  const [excluindo, setExcluindo] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  async function excluir(c: CategoriaCustom) {
    setOcupado(true); setErro('');
    try {
      await excluirCategoria(supabase, empresaId, c.id);
      setExcluindo(null);
      onExcluida(c.id);
    } catch (e) { setErro(mensagem(e, 'Não foi possível excluir a categoria.')); }
    setOcupado(false);
  }
  async function adicionar(k: CategoriaServico) {
    if (ocupado) return;
    setOcupado(true); setErro(''); setExcluindo(null);
    try {
      for (const c of await adicionarCategorias(supabase, empresaId, [k])) onSalva(c, true);
    } catch (e) { setErro(mensagem(e, `Não foi possível adicionar ${CATEGORIA_LABEL[k]}.`)); }
    setOcupado(false);
  }

  if (aberta) {
    const categoria = aberta === 'nova' ? null : aberta;
    return (
      <Gaveta titulo={categoria ? 'Editar categoria' : 'Nova categoria'} aoFechar={onClose}>
        <EditorCategoria key={categoria?.id ?? 'nova'} empresaId={empresaId} categoria={categoria} customs={customs}
          onVoltar={() => setAberta(null)}
          onSalva={(c, nova) => { onSalva(c, nova); setAberta(null); }}/>
      </Gaveta>
    );
  }
  // Sem a 118, o serviço ainda pode estar ligado à chave antiga: a categoria aparece, mas não é uma linha para editar.
  const antigas = grupos.filter(g => !g.categoriaId && g.chave !== 'outros');
  const sugestoes = sugestoesRestantes(customs).filter(k => !antigas.some(g => g.chave === k));
  return (
    <Gaveta titulo="Categorias" apoio="Organizam a lista e dão a cor na agenda" aoFechar={onClose}>
      <div className="gaveta-corpo">
        {customs.length + antigas.length === 0 && <p className="cat-dica">Nenhuma categoria ainda. Adicione as sugestões que combinam com o estúdio ou crie as suas.</p>}
        <ul className="cat-categorias">
          {customs.map(c => {
            const n = contagem[c.id] ?? 0, motivo = motivoParaNaoExcluir(n);
            return (
              <li key={c.id}>
                <div className="cat-linha-categoria">
                  <Amostra cor={c.cor} icone={c.icone}/>
                  <span className="pc-meio"><b>{c.nome}</b><small>{quantos(n)}</small></span>
                  <button type="button" className="cmd-icone" aria-label={`Editar ${c.nome}`} onClick={() => { setErro(''); setExcluindo(null); setAberta(c); }}><Pencil size={17}/></button>
                  <button type="button" className="cmd-icone" aria-label={`Excluir ${c.nome}`} aria-expanded={excluindo === c.id}
                    onClick={() => { setErro(''); setExcluindo(v => (v === c.id ? null : c.id)); }}><Trash2 size={17}/></button>
                </div>
                {excluindo === c.id && (motivo
                  ? <p role="alert" className="pc-nota cat-motivo"><AlertCircle size={17}/><span>{motivo}</span></p>
                  : (
                    <div role="alertdialog" aria-label={`Excluir ${c.nome}?`} className="cat-confirmar">
                      <span>Excluir {c.nome}?</span>
                      <button type="button" className="cmd-botao pequeno" onClick={() => setExcluindo(null)} disabled={ocupado}>Manter</button>
                      <button type="button" className="cmd-botao pequeno pc-perigo" onClick={() => void excluir(c)} disabled={ocupado} autoFocus>{ocupado ? 'Excluindo...' : 'Excluir'}</button>
                    </div>
                  ))}
              </li>
            );
          })}
          {antigas.map(g => (
            <li key={g.chave}>
              <div className="cat-linha-categoria">
                <Amostra cor={g.cor} icone={g.chave}/>
                <span className="pc-meio"><b>{g.label}</b><small>{quantos(contagem[g.chave] ?? 0)}</small></span>
              </div>
            </li>
          ))}
        </ul>
        {erro && <p role="alert" className="pc-nota rosa"><AlertCircle size={17}/><span>{erro}</span></p>}
        {sugestoes.length > 0 && (
          <div className="cat-sugestoes">
            <h3>Sugestões</h3>
            <SugestoesCategoria sugestoes={sugestoes} onEscolher={k => void adicionar(k)} disabled={ocupado}/>
          </div>
        )}
      </div>
      <div className="gaveta-pe">
        <button type="button" className="cmd-botao cheio" onClick={() => { setErro(''); setAberta('nova'); }}><Plus size={17}/>Nova categoria</button>
      </div>
    </Gaveta>
  );
}

function Amostra({ cor, icone }: { cor: string; icone: string }) {
  return (
    <span className="pc-icone" aria-hidden style={{ background: fundoNoTema(cor, bgDaCor(cor)), color: tintaNoTema(cor) }}>
      <CategoriaIconCustom name={icone} size={19}/>
    </span>
  );
}

function EditorCategoria({ empresaId, categoria, customs, onVoltar, onSalva }: {
  empresaId: string;
  /** null = criar uma categoria nova. */
  categoria: CategoriaCustom | null;
  customs: CategoriaCustom[];
  onVoltar: () => void;
  onSalva: (c: CategoriaCustom, nova: boolean) => void;
}) {
  const [nome,  setNome]  = useState(categoria?.nome ?? '');
  const [cor,   setCor]   = useState(categoria?.cor ?? CATEGORIA_PALETA[0].cor);
  const [icone, setIcone] = useState<string>(categoria?.icone ?? ICONES_CATEGORIA[0]);
  const [erro,  setErro]  = useState('');
  const [busy,  setBusy]  = useState(false);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!nome.trim()) { setErro('Dê um nome à categoria.'); return; }
    if (nomeDeCategoriaRepetido(nome, customs, categoria?.id)) { setErro('Já existe uma categoria com esse nome.'); return; }
    setBusy(true); setErro('');
    try {
      onSalva(await salvarCategoria(supabase, empresaId, { id: categoria?.id, nome, cor, icone }), !categoria);
    } catch (e) {
      setErro(mensagem(e, 'Não foi possível salvar a categoria.'));
      setBusy(false);
    }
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
      </div>
      <div className="gaveta-pe">
        <button type="button" className="cmd-botao" onClick={onVoltar}>Cancelar</button>
        <button type="submit" className="cmd-botao cheio" disabled={busy}>{busy ? 'Salvando...' : 'Salvar'}</button>
      </div>
    </form>
  );
}
