import { DIAS_SEMANA_ABREV, chaveDiaExibido, hojeBRT } from '@shared/periodos';
import type { OcupacaoDoDia } from '@shared/clientes-agendadas';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import type { useDatasAgenda } from './teclado';
import { ocupacaoDoDia } from './visoes';

/**
 * Os sete dias da semana aberta, cada um com a barra de quanto já está ocupado. As setas do teclado
 * mudam a data (`botaoData`, de `useDatasAgenda`).
 */
export function FaixaSemana({ dias, diaSel, porDia, profissionais, botaoData, onEscolher, className = '' }: {
  dias: Date[];
  diaSel: string;
  /** Vazio enquanto a contagem carrega: as barras ficam zeradas, sem número inventado. */
  porDia?: Record<string, OcupacaoDoDia>;
  profissionais: number;
  botaoData: ReturnType<typeof useDatasAgenda>;
  onEscolher: (d: Date) => void;
  className?: string;
}) {
  const hoje = hojeBRT();
  return (
    <div role="group" aria-label="Dias da semana. Use as setas para mudar de data." className={`faixa-semana ${className}`}>
      {dias.map(d => {
        const dia = chaveDiaExibido(d);
        const n = porDia?.[dia]?.horarios ?? 0;
        return (
          <button type="button" key={dia} {...botaoData(d)} onClick={() => onEscolher(d)}
            aria-pressed={dia === diaSel} aria-current={dia === hoje ? 'date' : undefined}
            aria-label={[format(d, "EEEE, d 'de' MMMM", { locale: ptBR }), porDia && `${n} ${n === 1 ? 'horário' : 'horários'}`].filter(Boolean).join(', ')}>
            <span>{DIAS_SEMANA_ABREV[d.getDay()]}</span>
            <b>{d.getDate()}</b>
            <i className="ocupacao" aria-hidden><i style={{ width: `${ocupacaoDoDia(porDia?.[dia]?.minutos ?? 0, profissionais) * 100}%` }} /></i>
          </button>
        );
      })}
    </div>
  );
}
