'use client';

/**
 * Escolha da categoria no cadastro do serviço: as 8 fixas, as da empresa e "Nova", que cria uma sem
 * sair do cadastro. A paleta e os ícones também servem ao editor de categorias.
 */
import { useState } from 'react';
import { Check, Plus } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { CategoriaIcon, CategoriaIconCustom } from '@/components/CategoriaIcon';
import {
  ALL_CATEGORIAS, CATEGORIA_LABEL, CATEGORIA_COR, CATEGORIA_PALETA, CATEGORIA_ICONES, bgDaCor,
  type CategoriaCustom,
} from '@shared/categorias';
import { fundoNoTema, pontoNoTema, tintaNoTema } from '@/lib/cores';

const supabase = createClient();

type Props = {
  empresaId: string;
  customs: CategoriaCustom[];
  categoria: string | null;
  categoriaId: string | null;
  onSelect: (categoria: string | null, categoriaId: string | null) => void;
  onCustomCriada: (c: CategoriaCustom) => void;
};

export function CategoriaPicker({ empresaId, customs, categoria, categoriaId, onSelect, onCustomCriada }: Props) {
  const [criando, setCriando] = useState(false);
  return (
    <>
      <div className="pc-filtros cat-escolha">
        {ALL_CATEGORIAS.map(k => {
          const ativo = categoria === k && !categoriaId;
          return (
            <button key={k} type="button" aria-pressed={ativo} onClick={() => onSelect(k, null)}>
              <CategoriaIcon categoria={k} size={15} style={{ color: tintaNoTema(CATEGORIA_COR[k]) }}/>{CATEGORIA_LABEL[k]}
            </button>
          );
        })}
        {customs.map(c => (
          <button key={c.id} type="button" aria-pressed={categoriaId === c.id} onClick={() => onSelect(null, c.id)}>
            <CategoriaIconCustom name={c.icone} size={15} style={{ color: tintaNoTema(c.cor) }}/>{c.nome}
          </button>
        ))}
        <button type="button" className="cat-nova" aria-expanded={criando} onClick={() => setCriando(v => !v)}><Plus size={15}/>Nova</button>
      </div>
      {criando && <NovaCategoria empresaId={empresaId} customs={customs} onFechar={() => setCriando(false)}
        onCriada={c => { onCustomCriada(c); onSelect(null, c.id); setCriando(false); }}/>}
    </>
  );
}

function NovaCategoria({ empresaId, customs, onCriada, onFechar }: {
  empresaId: string;
  customs: CategoriaCustom[];
  onCriada: (c: CategoriaCustom) => void;
  onFechar: () => void;
}) {
  const [nome, setNome]   = useState('');
  const [cor,  setCor]    = useState(CATEGORIA_PALETA[0].cor);
  const [icone, setIcone] = useState<string>(CATEGORIA_ICONES[0]);
  const [erro, setErro]   = useState('');
  const [salvando, setSalvando] = useState(false);

  async function criar() {
    const limpo = nome.trim();
    if (!limpo) { setErro('Dê um nome à categoria.'); return; }
    const usados = new Set<string>([
      ...ALL_CATEGORIAS.map(k => CATEGORIA_LABEL[k].toLowerCase()),
      ...customs.map(c => c.nome.toLowerCase()),
    ]);
    if (usados.has(limpo.toLowerCase())) { setErro('Já existe uma categoria com esse nome.'); return; }
    setErro(''); setSalvando(true);
    const { data, error } = await supabase
      .from('categorias_servico')
      .insert({ empresa_id: empresaId, nome: limpo, cor, icone })
      .select('*')
      .single();
    setSalvando(false);
    if (error) {
      setErro(
        error.message.includes('categorias_servico_empresa_nome_uniq')
          ? 'Já existe uma categoria com esse nome.'
          : 'Sem permissão para criar categoria (só gestor/dono).',
      );
      return;
    }
    onCriada(data as CategoriaCustom);
  }

  return (
    <div className="cat-criar" role="group" aria-label="Nova categoria">
      <label className="pc-campo">Nome da categoria
        <input autoFocus value={nome} onChange={e => setNome(e.target.value)} placeholder="Ex.: Massagem" autoComplete="off"
          onKeyDown={e => {
            // Enter cria a categoria: não pode avançar nem enviar o cadastro do serviço.
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); e.stopPropagation(); void criar(); }
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onFechar(); }
          }}/>
      </label>
      <EscolherCor cor={cor} onChange={setCor}/>
      <EscolherIcone icone={icone} cor={cor} onChange={setIcone}/>
      {erro && <p role="alert" className="pc-nota rosa">{erro}</p>}
      <div className="flex gap-2">
        <button type="button" className="cmd-botao pequeno" onClick={onFechar}>Cancelar</button>
        <button type="button" className="cmd-botao pequeno cheio" onClick={criar} disabled={salvando}>{salvando ? 'Salvando...' : 'Criar categoria'}</button>
      </div>
    </div>
  );
}

/** Amostras da paleta de categorias. */
export function EscolherCor({ cor, onChange }: { cor: string; onChange: (cor: string) => void }) {
  return (
    <div className="pc-campo" role="group" aria-label="Cor">
      <span>Cor</span>
      <div className="cat-cores">
        {CATEGORIA_PALETA.map((p, i) => (
          <button key={p.cor} type="button" onClick={() => onChange(p.cor)} aria-label={`Cor ${i + 1}`} aria-pressed={cor === p.cor}
            style={{ background: pontoNoTema(p.cor) }}>{cor === p.cor && <Check size={16} strokeWidth={3}/>}</button>
        ))}
      </div>
    </div>
  );
}

export function EscolherIcone({ icone, onChange, cor }: { icone: string; onChange: (nome: string) => void; cor: string }) {
  return (
    <div className="pc-campo" role="group" aria-label="Ícone">
      <span>Ícone</span>
      <div className="cat-icones">
        {CATEGORIA_ICONES.map((n, i) => (
          <button key={n} type="button" onClick={() => onChange(n)} aria-label={`Ícone ${i + 1}`} aria-pressed={icone === n}
            style={icone === n ? { background: fundoNoTema(cor, bgDaCor(cor)), color: tintaNoTema(cor), boxShadow: `inset 0 0 0 2px ${tintaNoTema(cor)}` } : undefined}>
            <CategoriaIconCustom name={n} size={18}/>
          </button>
        ))}
      </div>
    </div>
  );
}
