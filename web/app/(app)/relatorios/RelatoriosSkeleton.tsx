import { Sk } from '@/components/Skeleton';
import { SkCabecalho } from '@/components/SkCabecalho';

/**
 * Skeletons de Relatórios — uma definição só, compartilhada pelo `loading.tsx`
 * (skeleton de navegação do App Router) e pelas abas (gate `loading` do fetch,
 * que re-dispara a cada troca de período). Assim os dois não divergem.
 *
 * O cabeçalho e as abas ficam no lugar enquanto o período carrega: só as áreas
 * de dados trocam, para o seletor não piscar na navegação.
 */

/** Faixa de números: as mesmas caixas de `Numeros` (rótulo, valor, complemento). */
export function NumerosRelatorioSkeleton({ n = 4 }: { n?: number }) {
  return (
    <div className="pc-numeros rel-numeros" data-n={n} style={{ '--n': n } as React.CSSProperties}>
      {Array.from({ length: n }, (_, i) => (
        <div key={i}>
          <Sk className="h-3.5 w-24 max-w-full" />
          <Sk className="mt-2 h-6 w-28 max-w-full" />
          <Sk className="mt-2 h-3 w-24 max-w-full" />
        </div>
      ))}
    </div>
  );
}

/** Painel do gráfico de faturamento: barras da mesma altura do gráfico. */
export function GraficoRelatorioSkeleton() {
  return (
    <div className="pc-painel">
      <div className="pc-topo"><Sk className="h-4 w-44" /></div>
      <div className="pc-corpo">
        <div className="flex items-end gap-2" style={{ height: 210 }}>
          {[45, 70, 50, 85, 40, 65, 55, 78, 36, 60, 90, 48].map((h, i) => (
            <Sk key={i} className="flex-1 rounded-t-md" style={{ height: `${h}%` }} />
          ))}
        </div>
      </div>
    </div>
  );
}

/** Painel com ranking ou lista. */
export function PainelRelatorioSkeleton({ linhas = 5 }: { linhas?: number }) {
  return (
    <div className="pc-painel">
      <div className="pc-topo"><Sk className="h-4 w-48" /></div>
      <div className="pc-corpo flex flex-col gap-5 pt-2">
        {Array.from({ length: linhas }, (_, i) => (
          <div key={i}>
            <div className="flex justify-between gap-4"><Sk className="h-3.5" style={{ width: `${30 + ((i * 17) % 26)}%` }} /><Sk className="h-3.5 w-20" /></div>
            <Sk className="mt-2.5 h-2" style={{ width: `${Math.max(16, 96 - i * 17)}%` }} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Skeleton da página inteira, no 1º paint real: números, gráfico e os dois primeiros painéis. */
export default function RelatoriosSkeleton() {
  return (
    <div className="bm-page">
      <SkCabecalho titulo="Relatórios" apoio acoes={1}
        abas={['Visão geral', 'Serviços', 'Equipe', 'Clientes', 'Estoque', 'Comissões', 'Avaliações']}
        linha2={<><Sk className="h-[42px] w-[560px] max-w-full rounded-[11px]" /><Sk className="h-[42px] w-48 rounded-full" /></>} />
      <div className="rel-pilha">
        <NumerosRelatorioSkeleton n={4} />
        <GraficoRelatorioSkeleton />
        <div className="es-duas"><PainelRelatorioSkeleton /><PainelRelatorioSkeleton /></div>
      </div>
    </div>
  );
}
