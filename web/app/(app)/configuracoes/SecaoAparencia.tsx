'use client';

import { useEffect, useState } from 'react';
import { Alternador, LinhaChave } from '@/components/Campos';
import {
  atalhosLigados, definirAtalhos, definirMenosMovimento, definirTemaEscuro, menosMovimento, temaEscuro,
} from '@/lib/aparelho';
import { createClient } from '@/lib/supabase/client';
import { carregarPreferenciaAgenda, salvarPreferenciaAgenda, type PreferenciaAgenda } from '@shared/agenda-consultas';

const supabase = createClient();

const TEMAS = [{ escuro: false, label: 'Claro' }, { escuro: true, label: 'Escuro' }];
const ABERTURAS: { key: PreferenciaAgenda; label: string }[] = [
  { key: 'propria', label: 'Minha agenda' },
  { key: 'todas', label: 'Todas as profissionais' },
];

/**
 * "Minha agenda abre em": preferência da pessoa para a agenda da empresa (própria ou todas as
 * profissionais). Só para quem tem `agenda.ver_equipe`. Salva na hora e mostra o retorno da
 * gravação (inclusive o erro em português); a troca manual do filtro na agenda não altera isto.
 */
function AgendaAbreEm({ empresaId, userId }: { empresaId: string; userId: string }) {
  const [valor, setValor] = useState<PreferenciaAgenda | null>('propria');
  const [carregada, setCarregada] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  useEffect(() => {
    if (!empresaId || !userId) return;
    let ativo = true;
    carregarPreferenciaAgenda(supabase, empresaId, userId)
      .then(v => { if (ativo) { setValor(v); setCarregada(true); } })
      .catch(e => { if (ativo) setMsg({ ok: false, texto: e instanceof Error ? e.message : 'Não foi possível carregar a preferência.' }); });
    return () => { ativo = false; };
  }, [empresaId, userId]);

  async function escolher(novo: PreferenciaAgenda) {
    if (valor === null || novo === valor || salvando) return;
    const anterior = valor;
    setValor(novo); setSalvando(true); setMsg(null);
    try {
      await salvarPreferenciaAgenda(supabase, empresaId, novo);
      setMsg({ ok: true, texto: 'Preferência salva.' });
    } catch (e) {
      setValor(anterior);
      setMsg({ ok: false, texto: e instanceof Error ? e.message : 'Não foi possível salvar a preferência.' });
    } finally {
      setSalvando(false);
    }
  }

  // Sem a 094 (preferência null) o campo não existe: nada para salvar.
  if (valor === null) return null;
  return (
    <>
      <h3>Agenda</h3>
      <div className="cf-abre">
        <span id="cf-abre">Minha agenda abre em</span>
        <Alternador rotulo="Minha agenda abre em" opcoes={ABERTURAS} valor={valor} disabled={salvando || (!carregada && !msg)} onChange={escolher}/>
      </div>
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'cf-certo' : 'pc-nota rosa'}>{msg.texto}</p>}
    </>
  );
}

/** Tema, movimento e atalhos valem só neste aparelho; a abertura da agenda acompanha a conta. */
export function SecaoAparencia({ empresaId, userId, verEquipe }: { empresaId: string; userId: string; verEquipe: boolean }) {
  const [escuro, setEscuro] = useState(temaEscuro);
  const [calmo, setCalmo] = useState(menosMovimento);
  const [atalhos, setAtalhos] = useState(atalhosLigados);

  return (
    <>
      <div className="cf-temas" role="group" aria-label="Tema">
        {TEMAS.map(t => (
          <button key={t.label} type="button" aria-pressed={escuro === t.escuro} onClick={() => { setEscuro(t.escuro); definirTemaEscuro(t.escuro); }}>
            <span className={t.escuro ? 'cf-mini escuro' : 'cf-mini'} aria-hidden><i/><span><u/><b/><b/></span></span>
            {t.label}
          </button>
        ))}
      </div>
      <LinhaChave titulo="Reduzir movimento" ligado={calmo} onChange={v => { setCalmo(v); definirMenosMovimento(v); }}>
        As telas abrem sem deslizar nem crescer. Ajuda quem sente tontura com animações ou usa um celular mais lento. Vale só neste aparelho.
      </LinhaChave>
      {/* Só serve com teclado: some no celular e no tablet de toque. */}
      <div className="cf-so-teclado">
        <LinhaChave titulo="Atalhos do teclado" ligado={atalhos} onChange={v => { setAtalhos(v); definirAtalhos(v); }}>
          Uma tecla faz a ação da tela: N cria um novo item e / vai para a busca. Desligue se abrirem sem querer; Ctrl K continua valendo.
        </LinhaChave>
      </div>
      {verEquipe && empresaId && userId && <AgendaAbreEm empresaId={empresaId} userId={userId}/>}
    </>
  );
}
