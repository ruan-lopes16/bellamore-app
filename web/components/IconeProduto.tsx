'use client';

import type { CSSProperties } from 'react';
import {
  CORES_ICONE, DESENHOS_PRODUTO, visualProduto, type EscolhaIcone, type Peca, type ProdutoComIcone,
} from '@shared/icone-produto';
import { fundoNoTema, pontoNoTema, tintaNoTema } from '@/lib/cores';

function Pecas({ pecas }: { pecas: Peca[] }) {
  return pecas.map((peca, i) => {
    if (peca.tag === 'g') return <g key={i} transform={peca.transform}><Pecas pecas={peca.pecas}/></g>;
    const { tag: Tag, preenchido, ...medidas } = peca;
    return <Tag key={i} {...medidas} fill={preenchido ? 'currentColor' : undefined}/>;
  });
}

/** Miniatura do produto: a escolhida no cadastro ou a que combina com o nome. É decorativa. */
export function IconeProduto({ produto, className, style }: {
  produto: ProdutoComIcone; className: string; style?: CSSProperties;
}) {
  const { pecas, cores } = visualProduto(produto);
  return (
    <span aria-hidden="true" className={className}
      style={{ background: cores ? fundoNoTema(cores.cor, cores.fundo) : 'var(--color-primary-soft)', color: cores ? tintaNoTema(cores.cor) : 'var(--color-accent)', ...style }}>
      <svg width="56" height="56" viewBox="0 0 56 56" fill="none" stroke="currentColor"
        strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <Pecas pecas={pecas}/>
      </svg>
    </span>
  );
}

const MINIATURA = 'flex items-center justify-center rounded-[9px] [&>svg]:w-full [&>svg]:h-full';
const anel = (ativo: boolean) => ativo ? 'ring-2 ring-primary ring-offset-2 ring-offset-surface' : 'hover:opacity-80';

/** Escolha do desenho e da cor no cadastro do produto. "Automático" desfaz as duas. */
export function SeletorIconeProduto({ nome, valor, onChange }: {
  nome: string; valor: EscolhaIcone; onChange: (v: EscolhaIcone) => void;
}) {
  const { chaveCor } = visualProduto({ nome, ...valor });
  const automatico = !valor.icone && !valor.icone_cor;
  return (
    <div role="group" aria-label="Ícone no PDV">
      <div className="flex items-center gap-3 mb-3">
        <IconeProduto produto={{ nome, ...valor }} className={`${MINIATURA} w-14 h-14 flex-shrink-0`}/>
        <p className="flex-1 min-w-0 text-xs text-text-3">
          {automatico ? 'Escolhido sozinho pelo nome do produto.' : 'Escolhido por você.'}
        </p>
        <button type="button" aria-pressed={automatico} onClick={() => onChange({ icone: null, icone_cor: null })}
          className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition ${
            automatico ? 'bg-primary-soft border-primary/30 text-primary' : 'bg-bg border-border text-text-3 hover:border-accent'
          }`}>
          Automático
        </button>
      </div>
      <div className="grid grid-cols-6 sm:grid-cols-9 gap-2.5 mb-3.5">
        {DESENHOS_PRODUTO.map(d => (
          <button key={d.chave} type="button" title={d.rotulo} aria-label={d.rotulo} aria-pressed={valor.icone === d.chave}
            onClick={() => onChange({ ...valor, icone: d.chave })}
            className={`rounded-[9px] transition ${anel(valor.icone === d.chave)}`}>
            <IconeProduto produto={{ nome: '', icone: d.chave, icone_cor: valor.icone_cor }} className={`${MINIATURA} w-full aspect-square p-0.5`}/>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-3">
        {CORES_ICONE.map(x => (
          <button key={x.chave} type="button" title={x.rotulo} aria-label={`Cor ${x.rotulo.toLowerCase()}`}
            aria-pressed={chaveCor === x.chave} onClick={() => onChange({ ...valor, icone_cor: x.chave })}
            className={`w-7 h-7 rounded-full transition ${anel(chaveCor === x.chave)}`} style={{ background: pontoNoTema(x.cor) }}/>
        ))}
      </div>
    </div>
  );
}
