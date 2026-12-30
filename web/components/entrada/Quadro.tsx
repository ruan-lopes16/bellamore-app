'use client';

import Image from 'next/image';
import { useEffect, useRef, type ReactNode } from 'react';
import {
  Brush, CalendarCheck, Droplets, Eye, Feather, Flower2, Gem, Hand, Heart, Leaf, Loader2, Scissors, Sparkles, Wind, type LucideIcon,
} from 'lucide-react';

type Pilula = [LucideIcon, string];
/** Serviços de um estúdio passando devagar, como um dia de agenda. Só enfeite: nada aqui é dado real. */
const FAIXAS: { tempo: number; itens: Pilula[] }[] = [
  { tempo: 58, itens: [[Scissors, 'Corte'], [Eye, 'Sobrancelha'], [Droplets, 'Hidratação'], [Hand, 'Manicure']] },
  { tempo: 74, itens: [[Sparkles, 'Limpeza de pele'], [Brush, 'Maquiagem'], [Leaf, 'Massagem'], [CalendarCheck, 'Retorno']] },
  { tempo: 64, itens: [[Wind, 'Escova'], [Feather, 'Depilação'], [Gem, 'Unhas em gel'], [Flower2, 'Spa dos pés'], [Heart, 'Dia da noiva']] },
];

function Capa({ frase }: { frase: string }) {
  return (
    <div className="en-capa" aria-hidden>
      <div className="en-marca">
        <Image unoptimized src="/icon.png" alt="" width={46} height={46}/>
        <b>Bellamore</b>
      </div>
      <div className="en-faixas">
        {FAIXAS.map(f => (
          <div key={f.tempo} style={{ animationDuration: `${f.tempo}s` }}>
            {/* Quatro voltas da mesma fila: a animação anda metade e recomeça sem emenda. */}
            {[0, 1, 2, 3].flatMap(v => f.itens.map(([Icone, nome]) => <span key={`${v}${nome}`}><i><Icone size={18}/></i>{nome}</span>))}
          </div>
        ))}
      </div>
      <p>{frase}</p>
    </div>
  );
}

/**
 * Moldura das telas de entrar, criar conta, convite e senha: capa roxa ao lado (em cima no celular) e o
 * conteúdo. Com mouse e teclado, o primeiro campo vazio já recebe o foco; no toque não, para o teclado
 * não cobrir a tela. Quando `etapa` muda e não há campo para focar, o foco vai para o título novo.
 */
export function Quadro({ frase, etapa, children }: { frase: string; etapa?: string | number; children: ReactNode }) {
  const caixa = useRef<HTMLDivElement>(null);
  const primeira = useRef(etapa);
  useEffect(() => {
    const campos = [...(caixa.current?.querySelectorAll<HTMLInputElement>('form input') ?? [])];
    const campo = campos.find(c => !c.value) ?? campos[0];
    if (campo && window.matchMedia('(hover: hover) and (pointer: fine)').matches) { campo.focus(); return; }
    if (primeira.current === etapa) return;
    const titulo = caixa.current?.querySelector('h1');
    if (titulo) { titulo.tabIndex = -1; titulo.focus({ preventScroll: true }); }
  }, [etapa]);
  return (
    <main className="entrada">
      <Capa frase={frase}/>
      <div className="en-lado"><div ref={caixa} className="en-caixa">{children}</div></div>
    </main>
  );
}

/** Botão principal do formulário, com espera. */
export function BotaoEnviar({ espera, texto, esperando, disabled }: { espera: boolean; texto: string; esperando: string; disabled?: boolean }) {
  return (
    <button type="submit" className="cmd-botao cheio en-botao" disabled={espera || disabled} aria-busy={espera}>
      {espera && <Loader2 size={18} className="animate-spin" aria-hidden/>}{espera ? esperando : texto}
    </button>
  );
}

/** Tela sem formulário: carregando, erro ou tudo certo. */
export function Recado({ icone: Icone, tom = 'marca', titulo, children }: {
  icone: LucideIcon;
  tom?: 'marca' | 'verde' | 'rosa';
  titulo: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="en-recado">
      <span className={`en-icone ${tom}`} aria-hidden><Icone size={30} strokeWidth={1.8}/></span>
      <h1>{titulo}</h1>
      {children}
    </div>
  );
}
