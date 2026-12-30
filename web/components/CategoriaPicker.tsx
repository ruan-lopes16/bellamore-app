'use client';

/**
 * Escolha da categoria no cadastro do serviço: as da empresa, as sugestões que ela ainda não tem (a
 * categoria é criada junto com o serviço, pela 118), "Sem categoria" e "Nova", que cria sem sair do
 * cadastro. A paleta, os ícones e as sugestões também servem ao editor e à criação do estúdio.
 */
import { useState } from 'react';
import { Check, Plus } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { CategoriaIcon, CategoriaIconCustom } from '@/components/CategoriaIcon';
import {
  CATEGORIA_LABEL, CATEGORIA_COR, CATEGORIA_PALETA, ICONES_CATEGORIA, bgDaCor, nomeDeCategoriaRepetido, sugestoesRestantes,
  type CategoriaCustom, type CategoriaServico,
} from '@shared/categorias';
import { salvarCategoria } from '@shared/categorias-consultas';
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
  const semCategoria = !categoriaId && (!categoria || categoria === 'outros');
  return (
    <>
      <div className="pc-filtros cat-escolha">
        {customs.map(c => (
          <button key={c.id} type="button" aria-pressed={categoriaId === c.id} onClick={() => onSelect(null, c.id)}>
            <CategoriaIconCustom name={c.icone} size={15} style={{ color: tintaNoTema(c.cor) }}/>{c.nome}
          </button>
        ))}
        <button type="button" aria-pressed={semCategoria} onClick={() => onSelect('outros', null)}>Sem categoria</button>
        <button type="button" className="cat-nova" aria-expanded={criando} onClick={() => setCriando(v => !v)}><Plus size={15}/>Nova</button>
      </div>
      {criando && <NovaCategoria empresaId={empresaId} customs={customs} onFechar={() => setCriando(false)}
        onCriada={c => { onCustomCriada(c); onSelect(null, c.id); setCriando(false); }}/>}
      <Sugeridas customs={customs} escolhida={categoriaId ? null : categoria} onEscolher={k => onSelect(k, null)}/>
    </>
  );
}

function Sugeridas({ customs, escolhida, onEscolher }: { customs: CategoriaCustom[]; escolhida: string | null; onEscolher: (k: CategoriaServico) => void }) {
  const sugestoes = sugestoesRestantes(customs);
  if (!sugestoes.length) return null;
  return (
    <div className="cat-sugestoes">
      <small>Sugestões</small>
      <SugestoesCategoria sugestoes={sugestoes} marcadas={escolhida ? [escolhida] : []} onEscolher={onEscolher}/>
    </div>
  );
}

/** Botões das sugestões. Com `marcadas`, viram escolhas; sem, cada toque adiciona. */
export function SugestoesCategoria({ sugestoes, marcadas, onEscolher, disabled = false }: {
  sugestoes: CategoriaServico[]; marcadas?: string[]; onEscolher: (k: CategoriaServico) => void; disabled?: boolean;
}) {
  return (
    <div className="pc-filtros cat-escolha" role="group" aria-label="Sugestões de categoria">
      {sugestoes.map(k => (
        <button key={k} type="button" disabled={disabled} aria-pressed={marcadas?.includes(k)}
          aria-label={marcadas ? undefined : `Adicionar ${CATEGORIA_LABEL[k]}`} onClick={() => onEscolher(k)}>
          {!marcadas && <Plus size={15} aria-hidden/>}
          <CategoriaIcon categoria={k} size={15} style={{ color: tintaNoTema(CATEGORIA_COR[k]) }}/>{CATEGORIA_LABEL[k]}
        </button>
      ))}
    </div>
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
  const [icone, setIcone] = useState<string>(ICONES_CATEGORIA[0]);
  const [erro, setErro]   = useState('');
  const [salvando, setSalvando] = useState(false);

  async function criar() {
    if (salvando) return;
    if (!nome.trim()) { setErro('Dê um nome à categoria.'); return; }
    if (nomeDeCategoriaRepetido(nome, customs)) { setErro('Já existe uma categoria com esse nome.'); return; }
    setErro(''); setSalvando(true);
    try {
      onCriada(await salvarCategoria(supabase, empresaId, { nome, cor, icone }));
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível criar a categoria.');
      setSalvando(false);
    }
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
        {ICONES_CATEGORIA.map((n, i) => (
          <button key={n} type="button" onClick={() => onChange(n)} aria-label={`Ícone ${i + 1}`} aria-pressed={icone === n}
            style={icone === n ? { background: fundoNoTema(cor, bgDaCor(cor)), color: tintaNoTema(cor), boxShadow: `inset 0 0 0 2px ${tintaNoTema(cor)}` } : undefined}>
            <CategoriaIconCustom name={n} size={18}/>
          </button>
        ))}
      </div>
    </div>
  );
}
