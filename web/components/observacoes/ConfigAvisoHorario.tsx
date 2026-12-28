'use client';

/**
 * @file observacoes/ConfigAvisoHorario.tsx
 * Configurações > Notificações: quanto tempo antes o aviso sai e se leva a observação. Vale para
 * todo o estúdio, por isso só a dona muda. Sem a 115 nada aparece.
 */
import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { ANTECEDENCIAS, carregarConfigAviso, rotuloAntecedencia, salvarConfigAviso, type ConfigAviso } from '@shared/observacoes-consultas';
import { PreviaDoAviso } from './PreviaDoAviso';

/** Configuração do aviso da empresa. `null` = sem a 115 (o aviso segue 30 min antes). */
export function useConfigAviso(empresaId: string) {
  const [config, setConfig] = useState<ConfigAviso | null>(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    if (!empresaId) return;
    let vivo = true;
    carregarConfigAviso(createClient(), empresaId)
      .then(c => { if (vivo) setConfig(c); })
      .catch(e => { if (vivo) setErro((e as Error).message); });
    return () => { vivo = false; };
  }, [empresaId]);
  return { config, setConfig, erro };
}

export function ConfigAvisoHorario({ empresaId, config, aoMudar }: { empresaId: string; config: ConfigAviso; aoMudar: (c: ConfigAviso) => void }) {
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  async function mudar(parte: Partial<ConfigAviso>) {
    if (salvando) return;
    const nova = { ...config, ...parte };
    aoMudar(nova); setSalvando(true); setMsg(null);
    try {
      await salvarConfigAviso(createClient(), empresaId, nova);
      setMsg({ ok: true, texto: 'Aviso salvo para todo o estúdio.' });
    } catch (e) {
      aoMudar(config);
      setMsg({ ok: false, texto: (e as Error).message });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="obs-config">
      <div className="pc-campo">Quanto tempo antes do horário
        <div className="ag-visao" role="group" aria-label="Quanto tempo antes do horário">
          {ANTECEDENCIAS.map(a => <button key={a.valor} type="button" aria-pressed={config.antecedencia === a.valor} disabled={salvando} onClick={() => { if (config.antecedencia !== a.valor) void mudar({ antecedencia: a.valor }); }}>{a.rotulo}</button>)}
        </div>
        <small>Vale para todo o estúdio.</small>
      </div>
      <label className="pc-marcar obs-config-linha">
        <input type="checkbox" checked={config.comObservacao} disabled={salvando} onChange={e => void mudar({ comObservacao: e.target.checked })} />
        <span>Mostrar a observação no aviso<small>Também aparece com o celular bloqueado. Desligado, vão só nome, serviço e hora.</small></span>
      </label>
      <PreviaDoAviso titulo="Marina Alves às 11:30" apoio={`Design com tintura, em ${rotuloAntecedencia(config.antecedencia)}`}
        linhas={config.comObservacao ? [
          { tipo: 'andamento', texto: 'Deixando crescer: cauda, lado esquerdo. Não tirar nenhum fio desse lado' },
          { tipo: 'campos', texto: 'Tintura 3 Castanho médio + 1 Mel, tempo de ação 12 min' },
        ] : []} />
      {msg && <p className="text-[13px]" role={msg.ok ? 'status' : 'alert'} style={{ color: msg.ok ? 'var(--color-green)' : 'var(--color-rose)' }}>{msg.texto}</p>}
    </div>
  );
}
