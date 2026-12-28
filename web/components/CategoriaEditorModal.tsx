'use client';

/**
 * Editor de UMA categoria de serviço (padrão do dono, 2026-12): substitui o botão "Categorias" da
 * tela Serviços. Abre pelo lápis da categoria (editar/excluir) ou por "+ Nova categoria" (criar).
 * Mesmas regras de antes: nome único na empresa (inclusive contra as 8 fixas), cor e ícone das
 * paletas curadas; escrita só para gestora/dona (RLS); excluir solta os serviços (on delete set null).
 */
import { ModalTeclado } from '@/components/ModalTeclado';
import { useState } from 'react';
import { X, Trash2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useScrollLock } from '@/lib/useScrollLock';
import { CategoriaIconCustom } from '@/components/CategoriaIcon';
import { CATEGORIA_PALETA, CATEGORIA_ICONES, type CategoriaCustom } from '@shared/categorias';
import { fundoNoTema, pontoNoTema, tintaNoTema } from '@/lib/cores';

const supabase = createClient();

export function CategoriaEditorModal({
  empresaId, categoria, nomesFixos, customs, usos, onClose, onSalva, onExcluida,
}: {
  empresaId: string;
  /** null = criar uma categoria nova. */
  categoria: CategoriaCustom | null;
  /** Rótulos das 8 categorias fixas (não podem ser repetidos). */
  nomesFixos: string[];
  customs: CategoriaCustom[];
  /** Quantos serviços usam esta categoria (aviso ao excluir). */
  usos: number;
  onClose: () => void;
  onSalva: (c: CategoriaCustom, nova: boolean) => void;
  onExcluida: (id: string) => void;
}) {
  useScrollLock();
  const [nome,  setNome]  = useState(categoria?.nome ?? '');
  const [cor,   setCor]   = useState(categoria?.cor ?? CATEGORIA_PALETA[0].cor);
  const [icone, setIcone] = useState<string>(categoria?.icone ?? CATEGORIA_ICONES[0]);
  const [erro,  setErro]  = useState('');
  const [busy,  setBusy]  = useState(false);
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);

  async function salvar() {
    const limpo = nome.trim();
    if (!limpo) { setErro('Dê um nome à categoria.'); return; }
    const usados = new Set([
      ...nomesFixos.map(n => n.toLowerCase()),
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
    <ModalTeclado aria-label="Categoria" aoFechar={onClose} className="bm-modal fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-surface rounded-2xl shadow-xl w-full max-w-sm max-h-[90dvh] overflow-y-auto p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="font-serif text-xl text-text">{categoria ? 'Editar categoria' : 'Nova categoria'}</h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="w-8 h-8 rounded-xl hover:bg-bg flex items-center justify-center text-text-3"><X size={16} /></button>
        </div>
        <div>
          <label className="block text-xs font-semibold text-text-2 uppercase tracking-wide mb-1" htmlFor="cat-nome">Nome</label>
          <input id="cat-nome" value={nome} onChange={e => setNome(e.target.value)} data-foco-inicial
            className="w-full h-10 px-3 rounded-xl border border-border bg-bg text-sm focus:outline-none focus:border-accent" />
        </div>
        <div>
          <p className="text-xs font-semibold text-text-2 uppercase tracking-wide mb-1.5">Cor</p>
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIA_PALETA.map(p => (
              <button key={p.cor} type="button" onClick={() => setCor(p.cor)} aria-label={`Cor ${p.cor}`} aria-pressed={cor === p.cor}
                className="w-8 h-8 rounded-full border-2" style={{ background: fundoNoTema(p.cor, p.bg), borderColor: cor === p.cor ? tintaNoTema(p.cor) : 'transparent' }}>
                <span className="block w-3.5 h-3.5 rounded-full mx-auto" style={{ background: pontoNoTema(p.cor) }} />
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="text-xs font-semibold text-text-2 uppercase tracking-wide mb-1.5">Ícone</p>
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIA_ICONES.map(n => (
              <button key={n} type="button" onClick={() => setIcone(n)} aria-label={`Ícone ${n}`} aria-pressed={icone === n}
                className="w-9 h-9 rounded-lg border flex items-center justify-center"
                style={{ borderColor: icone === n ? cor : 'var(--color-border)', color: icone === n ? cor : 'var(--color-ink3)' }}>
                <CategoriaIconCustom name={n} size={16} />
              </button>
            ))}
          </div>
        </div>
        {erro && <p className="text-sm text-red">{erro}</p>}
        {categoria && (
          confirmarExclusao ? (
            <div className="rounded-xl bg-red-soft p-3 text-sm text-red flex flex-col gap-2">
              <span>{usos > 0 ? `${usos} serviço(s) usam esta categoria e ficarão sem categoria.` : 'Excluir esta categoria?'}</span>
              <div className="flex gap-2">
                <button type="button" onClick={() => setConfirmarExclusao(false)} className="flex-1 h-9 rounded-lg border border-border bg-surface text-text-2 text-sm font-semibold">Cancelar</button>
                <button type="button" onClick={excluir} disabled={busy} className="flex-1 h-9 rounded-lg bg-red text-on-solid text-sm font-bold disabled:opacity-50">Excluir</button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmarExclusao(true)} className="self-start flex items-center gap-1.5 text-sm font-semibold text-red">
              <Trash2 size={14} /> Excluir categoria
            </button>
          )
        )}
        <div className="flex gap-3">
          <button type="button" onClick={onClose} className="flex-1 h-10 rounded-xl border border-border text-text-2 text-sm font-semibold hover:bg-bg transition">Cancelar</button>
          <button type="button" onClick={salvar} disabled={busy} className="flex-1 h-10 rounded-xl bg-primary text-on-solid text-sm font-bold disabled:opacity-50">
            {busy ? 'Salvando...' : 'Salvar'}
          </button>
        </div>
      </div>
    </ModalTeclado>
  );
}
