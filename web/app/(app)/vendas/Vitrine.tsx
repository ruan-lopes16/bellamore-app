import type { ProdutoComIcone } from '@shared/icone-produto';
import { IconeProduto } from '@/components/IconeProduto';
import { Sk } from '@/components/Skeleton';

/** Miniatura do cartão do produto; `.embalagem` cuida do tamanho e do voo até o carrinho. */
export function Embalagem({ produto }: { produto: ProdutoComIcone }) {
  return <IconeProduto produto={produto} className="embalagem"/>;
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
