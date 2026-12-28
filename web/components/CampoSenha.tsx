'use client';

import { useState, type InputHTMLAttributes } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { forcaSenha } from '@/lib/senha';

/** Campo de senha com o olho para conferir o que foi digitado. */
export function CampoSenha({ valor, onChange, rotulo, className = 'pc-entrada', ...input }: {
  valor: string;
  onChange: (v: string) => void;
  /** Completa "Mostrar …" no botão. */
  rotulo?: string;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'>) {
  const [ver, setVer] = useState(false);
  return (
    <span className="cf-senha">
      <input {...input} className={className} type={ver ? 'text' : 'password'} value={valor} onChange={e => onChange(e.target.value)}
        autoCapitalize="none" autoCorrect="off" spellCheck={false}/>
      <button type="button" onClick={() => setVer(v => !v)} aria-pressed={ver} aria-label={`Mostrar ${rotulo ?? 'a senha'}`}>
        {ver ? <EyeOff size={18}/> : <Eye size={18}/>}
      </button>
    </span>
  );
}

/** Quatro barras e uma palavra: ajuda a escolher, não bloqueia (a regra é `validarNovaSenha`). */
export function ForcaDaSenha({ senha }: { senha: string }) {
  const { nivel, texto } = forcaSenha(senha);
  return (
    <span className="cf-forca" data-n={nivel}>
      <i/><i/><i/><i/>
      <span role="status">{texto}</span>
    </span>
  );
}
