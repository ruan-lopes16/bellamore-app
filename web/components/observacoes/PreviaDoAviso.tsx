import type { LinhaResumo } from '@shared/observacoes';

/** Como o aviso chega no celular. `titulo` e `apoio` seguem `shared/lembretes.ts`. */
export function PreviaDoAviso({ titulo, apoio, linhas }: { titulo: string; apoio: string; linhas: LinhaResumo[] }) {
  return (
    <div className="obs-push">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <small><img src="/icon.png" alt="" />Bellamore<span>agora</span></small>
      <b>{titulo}</b>
      <p>{apoio}</p>
      {linhas.map((l, i) => <p key={i} className={l.tipo}>{l.texto}</p>)}
    </div>
  );
}
