'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Maximize2, Plus } from 'lucide-react';
import { perfilDoAssistente } from '@shared/assistente/acesso';
import { APRESENTACAO, sugestoesDaTela } from '@shared/assistente/telas';
import { Gaveta } from '@/components/Gaveta';
import { PrivacyProvider } from '@/components/privacy';
import { useScrollLock } from '@/lib/useScrollLock';
import { useTelaEstreita } from '@/lib/useTelaEstreita';
import { useAssistente } from './AssistenteProvider';
import { CampoPergunta, Conversa, ListaSugestoes } from './Conversa';

/** Assistente ao lado da tela aberta. No celular, sobe de baixo sem abrir o teclado sozinho. */
export default function PainelAssistente() {
  const { mensagens, fechar, nova, usuario } = useAssistente();
  const caminho = usePathname();
  const estreita = useTelaEstreita();
  useScrollLock();
  return (
    <PrivacyProvider>
      <Gaveta titulo="Assistente" aoFechar={fechar} focoNoFechar={estreita} className="as-gaveta" acoes={<>
        {mensagens.length > 0 && <button type="button" onClick={nova} aria-label="Nova conversa" title="Nova conversa"><Plus size={18} /></button>}
        <Link href="/assistente" onClick={fechar} aria-label="Abrir em tela inteira" title="Tela inteira"><Maximize2 size={16} /></Link>
      </>}>
        <div className="gaveta-corpo as-fio">
          {mensagens.length ? <Conversa /> : <>
            <p className="as-apoio">{APRESENTACAO[perfilDoAssistente(usuario)].apoio} Ou comece por uma destas:</p>
            <ListaSugestoes itens={sugestoesDaTela(caminho, usuario)} />
          </>}
        </div>
        <div className="as-pe"><CampoPergunta /></div>
      </Gaveta>
    </PrivacyProvider>
  );
}
