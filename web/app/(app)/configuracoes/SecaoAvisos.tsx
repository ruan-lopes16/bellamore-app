'use client';

import { useEffect, useState } from 'react';
import { Bell, BellOff, BellRing, Loader2 } from 'lucide-react';
import { LinhaChave } from '@/components/Campos';
import { ConfigAvisoHorario, useConfigAviso } from '@/components/observacoes/ConfigAvisoHorario';
import { registrarEInscrever } from '@/components/SwRegister';
import type { PreferenciaNotificacao } from '@shared/configuracoes-empresa';
import { fraseDoAviso } from '@shared/observacoes-consultas';

type PermissaoPush = 'default' | 'granted' | 'denied' | 'sem-suporte';

/**
 * Estado das notificações no aparelho atual. O pedido de permissão só acontece no clique: no
 * Safari/iOS, chamar Notification.requestPermission() fora de um gesto direto da pessoa é negado em
 * silêncio, sem janela nenhuma (é por isso que não roda sozinho em lugar nenhum do app).
 */
function StatusPushDispositivo({ frase }: { frase: string }) {
  const [permissao, setPermissao] = useState<PermissaoPush | null>(null);
  const [ativando, setAtivando] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    const apto = 'serviceWorker' in navigator && 'PushManager' in window && typeof Notification !== 'undefined';
    // eslint-disable-next-line react-hooks/set-state-in-effect -- só o navegador sabe a permissão; no servidor não há resposta
    setPermissao(apto ? Notification.permission : 'sem-suporte');
  }, []);

  async function ativar() {
    setAtivando(true); setErro('');
    try {
      const resultado = await Notification.requestPermission();
      setPermissao(resultado);
      if (resultado === 'granted') await registrarEInscrever();
    } catch (e) {
      setErro(e instanceof Error && e.message ? e.message : 'Não foi possível ativar as notificações.');
    } finally {
      setAtivando(false);
    }
  }

  if (permissao === null) return null;
  const Icone = permissao === 'granted' ? BellRing : permissao === 'default' ? Bell : BellOff;
  return (
    <div className="cf-aparelho" data-estado={permissao}>
      <span className={`pc-icone ${permissao === 'granted' ? 'verde' : permissao === 'default' ? 'marca' : 'neutro'}`} aria-hidden><Icone size={19}/></span>
      <div>
        <b>
          {permissao === 'granted' ? 'Ativadas neste aparelho'
            : permissao === 'denied' ? 'Bloqueadas neste aparelho'
            : permissao === 'default' ? 'Ativar notificações'
            : 'Sem notificações neste navegador'}
        </b>
        <small>
          {permissao === 'granted' ? `Você recebe o resumo do dia e um aviso ${frase}.`
            : permissao === 'denied' ? 'Ative em Ajustes do aparelho > Notificações > Bellamore (não dá para pedir de novo por aqui).'
            : permissao === 'default' ? `Receba o resumo do dia e um aviso ${frase}, direto na tela do celular.`
            : 'No iPhone, adicione o Bellamore à Tela de Início e abra por lá. As escolhas abaixo valem para os seus outros aparelhos.'}
        </small>
        {erro && <small role="alert" className="erro">{erro}</small>}
      </div>
      {(permissao === 'default' || erro) && (
        <button type="button" className="cmd-botao cheio" onClick={ativar} disabled={ativando}>
          {ativando && <Loader2 size={16} className="animate-spin" aria-hidden/>}{ativando ? 'Ativando…' : 'Ativar'}
        </button>
      )}
    </div>
  );
}

/** Estado neste aparelho e preferência por tipo (de cada pessoa); a antecedência é do estúdio, só a dona muda. */
export function SecaoAvisos({ empresaId, dona, resumo, lembrete, mudar }: {
  empresaId: string;
  dona: boolean;
  resumo: boolean;
  lembrete: boolean;
  mudar: (campo: PreferenciaNotificacao, valor: boolean) => void;
}) {
  // Antecedência e observação no aviso (115): valem para o estúdio todo, então só a dona muda.
  const aviso = useConfigAviso(empresaId);
  const frase = fraseDoAviso(aviso.config);
  return (
    <>
      <StatusPushDispositivo frase={frase}/>
      <LinhaChave titulo="Resumo do dia" ligado={resumo} onChange={v => mudar('notif_resumo_diario', v)}>1x por dia, às 07:00</LinhaChave>
      <LinhaChave titulo="Lembrete de atendimento" ligado={lembrete} onChange={v => mudar('notif_lembrete_atendimento', v)}>{frase}</LinhaChave>
      {aviso.erro && <p role="alert" className="obs-erro">{aviso.erro}</p>}
      {dona && aviso.config && <ConfigAvisoHorario empresaId={empresaId} config={aviso.config} aoMudar={aviso.setConfig}/>}
    </>
  );
}
