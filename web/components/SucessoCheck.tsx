/**
 * Check de conclusão (comanda fechada, agendamento salvo, entrada no estoque, venda).
 * O círculo entra sem passar do tamanho e o traço se desenha uma vez (`.bm-sucesso` e
 * `.bm-sucesso-traco` no globals.css, tempos de shared/movimento.ts). Sem brilho, sem quique.
 */
export function SucessoCheck({
  tamanho = 64,
  icone = 28,
  cor = 'var(--color-green)',
  fundo = 'var(--color-green-soft)',
}: { tamanho?: number; icone?: number; cor?: string; fundo?: string }) {
  return (
    <div className="bm-sucesso relative flex items-center justify-center rounded-full flex-shrink-0"
      style={{ width: tamanho, height: tamanho, background: fundo }} aria-hidden>
      <svg width={icone} height={icone} viewBox="0 0 24 24" fill="none" stroke={cor}
        strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <path className="bm-sucesso-traco" d="M20 6L9 17l-5-5" />
      </svg>
    </div>
  );
}
