'use client';

import { AlertCircle, Loader2 } from 'lucide-react';

/**
 * Barra que só aparece quando há algo por salvar. Fica presa ao pé do conteúdo (acima do menu do
 * celular), então o botão nunca se perde no fim de um formulário comprido.
 */
export function BarraSalvar({ texto, erro, salvando, desligado, salvar, descartar }: {
  texto: string;
  erro?: string;
  salvando: boolean;
  desligado?: boolean;
  salvar: () => void;
  descartar: () => void;
}) {
  return (
    <div className="cf-salvar" role="group" aria-label="Alterações por salvar">
      {erro
        ? <p className="erro" role="alert"><AlertCircle size={17} aria-hidden/> {erro}</p>
        : <p role="status">{texto}</p>}
      <span>
        <button type="button" className="cmd-botao" onClick={descartar} disabled={salvando}>Descartar</button>
        <button type="button" className="cmd-botao cheio" onClick={salvar} disabled={salvando || desligado}>
          {salvando && <Loader2 size={16} className="animate-spin" aria-hidden/>}{salvando ? 'Salvando…' : 'Salvar'}
        </button>
      </span>
    </div>
  );
}
