/** Alternância Dia / Mês da agenda do app, na mesma tela. */
import { SmoothTabs } from '@/components/SmoothTabs';

export type VisaoAgenda = 'dia' | 'mes';

const OPCOES: { key: VisaoAgenda; label: string }[] = [
  { key: 'dia', label: 'Dia' },
  { key: 'mes', label: 'Mês' },
];

export function AlternarVisao({ visao, onMudar }: { visao: VisaoAgenda; onMudar: (v: VisaoAgenda) => void }) {
  return <SmoothTabs variant="segmented" tabs={OPCOES} active={visao} onChange={v => onMudar(v as VisaoAgenda)} style={{ marginHorizontal: 16, marginBottom: 12 }} />;
}
