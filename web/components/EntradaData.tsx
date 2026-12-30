import type { ComponentPropsWithRef } from 'react';
import { CalendarDays } from 'lucide-react';

/**
 * Campo de data, sempre "28/12/2026". No iPhone o campo do sistema escreve "28 de dez. de 2026", que
 * não cabe em meia coluna: em telas de toque o texto dele some (o toque ainda abre o calendário do
 * aparelho) e a data curta aparece no lugar. No computador fica o campo do navegador, que aceita digitar.
 * @param mostrar data exibida (yyyy-MM-dd) quando o campo usa `defaultValue`; senão vale `value`
 */
export function EntradaData({ mostrar, className = 'pc-entrada', ...input }: { mostrar?: string } & Omit<ComponentPropsWithRef<'input'>, 'type'>) {
  const data = mostrar ?? String(input.value ?? '');
  return (
    <span className="entrada-data">
      <input {...input} type="date" className={className} />
      <span aria-hidden data-vazio={!data || undefined}>{data ? data.split('-').reverse().join('/') : 'dd/mm/aaaa'}<CalendarDays size={17} /></span>
    </span>
  );
}
