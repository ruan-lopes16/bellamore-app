'use client';

import { ChartColumn, ListChecks } from 'lucide-react';
import { sugestoesPara } from '@shared/assistente/relatorios';
import { perfilDoAssistente } from '@shared/assistente/acesso';
import { APRESENTACAO, duvidasDeUso } from '@shared/assistente/telas';
import { BotaoCriar, CabecalhoTela } from '@/components/CabecalhoTela';
import { useAssistente } from '@/components/assistente/AssistenteProvider';
import { CampoPergunta, Conversa, ListaSugestoes } from '@/components/assistente/Conversa';

export default function AssistentePage() {
  const { mensagens, nova, usuario } = useAssistente();
  const comecou = mensagens.length > 0;
  const duvidas = duvidasDeUso(usuario);
  const { apoio, grupo } = APRESENTACAO[perfilDoAssistente(usuario)];
  return (
    <div className="bm-page as-tela">
      <CabecalhoTela titulo="Assistente" apoio={comecou ? undefined : apoio}
        acoesTopo={comecou ? <BotaoCriar rotulo="Nova conversa" onClick={nova} /> : undefined} />
      <div className="as-coluna">
        <div className="as-fio">
          {comecou ? <Conversa /> : <>
            <section className="as-grupo"><h2><ChartColumn size={18} aria-hidden />{grupo}</h2><ListaSugestoes itens={sugestoesPara(usuario)} /></section>
            {duvidas.length > 0 && <section className="as-grupo"><h2><ListChecks size={18} aria-hidden />Usar o app</h2><ListaSugestoes itens={duvidas} /></section>}
          </>}
        </div>
        <div className="as-pe"><CampoPergunta /></div>
      </div>
    </div>
  );
}
