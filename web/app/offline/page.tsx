'use client';

import { WifiOff } from 'lucide-react';

export default function OfflinePage() {
  return (
    <main className="entrada en-offline">
      <span className="en-ondas" aria-hidden><i/><i/><WifiOff size={38} strokeWidth={1.8}/></span>
      <h1>Sem conexão</h1>
      <p className="en-apoio">Verifique sua internet e tente novamente.</p>
      <button type="button" onClick={() => window.location.reload()} className="cmd-botao cheio en-botao">Tentar novamente</button>
    </main>
  );
}
