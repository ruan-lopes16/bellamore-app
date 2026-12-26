import { Package } from 'lucide-react';
import { normalizarBusca } from '@shared/busca';
import { Sk } from '@/components/Skeleton';

const tipos = [
  {
    nome: /\b(balm|batom|labial|labios)\b/,
    fundo: '#fae4ec', cor: '#b24063',
    desenho: <><path d="M22 29V17q0-2 2-3l8-3q2-1 2 2v16" fill="currentColor"/><rect x="20" y="25" width="16" height="20" rx="3"/><path d="M20 31h16M25 35v6"/></>,
  },
  {
    nome: /\b(espuma|mousse|shampoo|sabonete|higienizador)\b/,
    fundo: '#ebe5fe', cor: '#6544b0',
    desenho: <><rect x="18" y="22" width="20" height="24" rx="5"/><rect x="23" y="15" width="10" height="7" rx="1"/><path d="M28 15v-5h12l1 2M21 28h14v11H21z"/><circle cx="15" cy="13" r="3"/><circle cx="9" cy="20" r="1.5"/></>,
  },
  {
    nome: /\b(oleo|esmalte|cuticulas?|verniz)\b/,
    fundo: '#fff0d5', cor: '#99521f',
    desenho: <><rect x="17" y="23" width="22" height="22" rx="4"/><path d="M23 23V11h10v12" fill="currentColor"/><path d="M22 27h12M28 30q-8 10 0 10t0-10"/></>,
  },
  {
    nome: /\b(serum|tonico|essencia|perfume)\b/,
    fundo: '#f8e4f7', cor: '#963c91',
    desenho: <><rect x="17" y="23" width="22" height="23" rx="6"/><path d="M24 17v-4a4 4 0 0 1 8 0v4"/><rect x="21" y="17" width="14" height="6" rx="1.5" fill="currentColor"/><path d="M21 30h14v10H21zM25 35h6"/></>,
  },
  {
    nome: /\b(sobrancelhas?|cilios|rimel|brow|lash)\b/,
    fundo: '#f2e6df', cor: '#9c604a',
    desenho: <><rect x="15" y="22" width="11" height="24" rx="3"/><path d="M17 22v-5h7v5M15 29h11M15 40h11"/><g transform="rotate(14 37 26)"><rect x="33" y="8" width="9" height="15" rx="2" fill="currentColor"/><path d="M37.5 23v21M35 35h5m-5 3h5m-5 3h5"/></g></>,
  },
  {
    nome: /\b(gel|limpeza|creme|hidratante|protetor|locao|esfoliante)\b/,
    fundo: '#dbf2ee', cor: '#227e77',
    desenho: <><path d="M16 11h24l-4 29H20z"/><rect x="20" y="40" width="16" height="5" rx="1.5"/><path d="M17 15h22M23 32h10M24 35h8"/><path d="M28 19q-7 9 0 9t0-9" fill="currentColor"/></>,
  },
];

/** A miniatura é decorativa. A caixa neutra serve para qualquer nome novo no catálogo. */
export function Embalagem({ nome }: { nome: string }) {
  const texto = normalizarBusca(nome);
  const tipo = tipos.find(t => t.nome.test(texto));
  return (
    <span aria-hidden="true" className="embalagem"
      style={{ background: tipo?.fundo ?? 'var(--color-primary-soft)', color: tipo?.cor ?? 'var(--color-accent)' }}>
      {tipo ? (
        <svg width="56" height="56" viewBox="0 0 56 56" fill="none" stroke="currentColor"
          strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          {tipo.desenho}
        </svg>
      ) : <Package strokeWidth={1.25} style={{ width: '60%', height: '60%' }} />}
    </span>
  );
}

/** Mesmo espaço da linha no celular e do cartão em telas maiores. */
export function CarregandoProdutos() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2.5">
      {[1,2,3,4,5,6,7,8].map(i => <Sk key={i} className="h-[61px] sm:h-[193px] rounded-[10px]" />)}
    </div>
  );
}

export const prefereMenosMovimento = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** O carrinho já recebeu a unidade quando o próximo quadro mede o botão móvel ou o título lateral. */
export function indicarCarrinho(botao: HTMLElement) {
  const imagem = botao.querySelector<HTMLElement>('.embalagem');
  if (!imagem || !imagem.animate || prefereMenosMovimento()) return;
  const origem = imagem.getBoundingClientRect();
  requestAnimationFrame(() => {
    if (!imagem.isConnected) return;
    // O botão fixo tem prioridade quando o título do painel também está visível no telefone.
    const alvo = document.querySelector<HTMLElement>('button[data-carrinho]');
    const destino = (alvo?.offsetWidth ? alvo : document.querySelector('h2[data-carrinho]'))?.getBoundingClientRect();
    if (!destino?.width || destino.top < 0 || destino.top >= innerHeight) return;
    document.querySelector('.a-caminho')?.remove();
    const voo = imagem.cloneNode(true) as HTMLElement;
    voo.classList.add('a-caminho');
    Object.assign(voo.style, {
      top: origem.top + 'px', left: origem.left + 'px', width: origem.width + 'px', height: origem.height + 'px',
    });
    document.body.append(voo);
    const x = destino.x + destino.width / 2 - origem.x - origem.width / 2;
    const y = destino.y + destino.height / 2 - origem.y - origem.height / 2;
    const quadros = Array.from({ length: 13 }, (_, i) => {
      const t = i / 12;
      const arco = 4 * t * (1 - t);
      return {
        transform: `translate(${x * t + 18 * arco}px,${y * t - arco * 54}px) scale(${1 - t * .76}) rotate(${arco * -12}deg)`,
        opacity: Math.min(.9, (1 - t) * 4),
      };
    });
    const anim = voo.animate(quadros, { duration: 320, easing: 'cubic-bezier(.32,.72,0,1)' });
    anim.onfinish = anim.oncancel = () => voo.remove();
  });
}
