'use client';

/**
 * @file notificacoes/page.tsx
 * Central de notificações, igual ao app (regras e consultas em shared):
 *
 * - **Alertas** — calculados na hora (`carregarDadosAlertas` + `alertasCalculados`): agendamentos
 *   de hoje, estoque baixo, despesas vencendo, comissões pendentes, comandas não fechadas e
 *   aniversariantes dos próximos 7 dias. Cada um só aparece com a permissão correspondente.
 * - **Avisos** — linhas gravadas em `notificacoes` (`carregarAvisos`), só da pessoa na empresa
 *   ativa, com filtro Todas/Não lidas, paginação e "marcar como lida" conferido no banco.
 *
 * Datas sempre em Brasília (o "hoje" antigo desta tela saía em UTC). Ao marcar avisos como lidos,
 * dispara `EVENTO_SINO` para a Sidebar recalcular o sino.
 */

import { useEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import { useState, useEffect, useEffectEvent, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Bell, CalendarDays, DollarSign, Gift, Wallet, Check, CheckCheck, ChevronRight,
  Package, Ban, X, Receipt, ClipboardList, KeyRound, SlidersHorizontal,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { CabecalhoTela } from '@/components/CabecalhoTela';
import { Vazio } from '@/components/Vazio';
import { percorrerItens } from '@/lib/atalhosTeclado';
import { ErroDeCarga } from '../estoque/pecas';
import { NotificacoesSkeleton, SkAvisos } from './NotificacoesSkeleton';
import { usePermissoes } from '@/components/PermissoesProvider';
import {
  alertasCalculados, alertaTemRota, avisoTemRota, resumoAgendamentosHoje, rotaDoAviso, rotaDoDestino,
  rotuloNaoLidas, separarAlertas, tipoNotificacao, TEXTOS_NOTIFICACOES as T, TIPOS_NOTIFICACAO, VISUAL_ALERTA,
  type Alerta, type CorAviso,
} from '@shared/notificacoes';
import {
  carregarAvisos, carregarDadosAlertas, contarAvisosNaoLidos, marcarLidas, marcarTodasLidas,
  type AvisoRow,
} from '@shared/notificacoes-consultas';
import { rotuloDataHoraBRT } from '@shared/periodos';
import { EVENTO_SINO } from '@/lib/sino';

const supabase = createClient();

/** Nome do ícone lucide (shared) → componente. */
const ICONES: Record<string, React.ElementType> = {
  CalendarDays, Package, DollarSign, Wallet, Receipt, Gift, ClipboardList, Ban, Check, X, KeyRound,
};
const icone = (nome: string) => ICONES[nome] ?? Bell;
/** Cor do aviso (token de shared) → tom do ícone. */
const TOM: Record<CorAviso, string> = { primary: 'marca', amber: 'ambar', green: 'verde', red: 'rosa', rose: 'rosa' };

type Filtro = 'todas' | 'nao_lidas';

/** Tela do alerta (no web todo destino tem tela; a regra é a mesma do app). */
const hrefAlerta = (a: Alerta) => (alertaTemRota(a.destino, 'web') ? rotaDoDestino(a.destino, 'web') : '/notificacoes');

export default function NotificacoesPage() {
  const { empresaId } = useEmpresaAtiva();
  const permissoes = usePermissoes();
  const router = useRouter();

  const [userId, setUserId] = useState<string | null>(null);

  // Alertas: null = carregando ou com erro (nunca lista vazia por falha).
  const [alertas,      setAlertas]      = useState<Alerta[] | null>(null);
  const [erroAlertas,  setErroAlertas]  = useState('');
  const [agsExpandido, setAgsExpandido] = useState(false);

  // Avisos
  const [filtro,       setFiltro]       = useState<Filtro>('todas');
  const [avisos,       setAvisos]       = useState<AvisoRow[] | null>(null);
  const [pagina,       setPagina]       = useState(0);
  const [temMais,      setTemMais]      = useState(false);
  const [carregandoMais, setCarregandoMais] = useState(false);
  const [erroAvisos,   setErroAvisos]   = useState('');
  const [naoLidas,     setNaoLidas]     = useState<number | null>(null);
  const [marcando,     setMarcando]     = useState(false);
  const [aviso,        setAviso]        = useState('');
  // Resposta atrasada de um filtro anterior não sobrescreve a lista atual.
  const reqAvisos = useRef(0);

  const reqAlertas = useRef(0);
  const reqContagem = useRef(0);

  async function carregarAlertas(id: string) {
    const req = ++reqAlertas.current;
    setErroAlertas(''); setAlertas(null);
    try {
      const dados = await carregarDadosAlertas(supabase, empresaId, { userId: id, pode: permissoes.pode });
      if (req === reqAlertas.current) setAlertas(alertasCalculados(dados, permissoes, { userId: id }));
    } catch (e) {
      if (req === reqAlertas.current) setErroAlertas(e instanceof Error ? e.message : T.erroAlertas);
    }
  }

  async function contar(id: string) {
    const req = ++reqContagem.current;
    try {
      const total = await contarAvisosNaoLidos(supabase, empresaId, id);
      if (req === reqContagem.current) setNaoLidas(total);
    } catch {
      if (req === reqContagem.current) setNaoLidas(null);
    }
  }

  async function carregarPagina(p: number, selecao = filtro, id = userId) {
    if (!id) return;
    const req = ++reqAvisos.current;
    setErroAvisos('');
    if (p === 0) setAvisos(null); else setCarregandoMais(true);
    try {
      const r = await carregarAvisos(supabase, empresaId, id, { soNaoLidas: selecao === 'nao_lidas', pagina: p });
      if (req !== reqAvisos.current) return;
      setAvisos(prev => (p === 0 ? r.avisos : [...(prev ?? []), ...r.avisos]));
      setTemMais(r.temMais);
      setPagina(p);
    } catch (e) {
      if (req !== reqAvisos.current) return;
      setErroAvisos(e instanceof Error ? e.message : T.erroAvisos);
    } finally {
      if (req === reqAvisos.current) setCarregandoMais(false);
    }
  }

  // Inicia as três consultas em paralelo após autenticar. Trocar de filtro só recarrega os avisos.
  const iniciar = useEffectEvent((id: string) => {
    setUserId(id);
    void carregarAlertas(id);
    void carregarPagina(0, filtro, id);
    void contar(id);
  });
  useEffect(() => {
    let ativo = true;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (ativo && user) iniciar(user.id);
    })();
    return () => {
      ativo = false;
      reqAlertas.current += 1;
      reqAvisos.current += 1;
      reqContagem.current += 1;
    };
  }, [empresaId, permissoes]);

  function trocarFiltro(novo: Filtro) {
    if (novo === filtro) return;
    setFiltro(novo);
    void carregarPagina(0, novo);
  }

  function avisarSino() {
    window.dispatchEvent(new Event(EVENTO_SINO));
  }

  /** Marca um aviso: a tela só muda o que o banco confirmou. */
  async function marcarUma(id: string) {
    setAviso('');
    try {
      const { confirmados } = await marcarLidas(supabase, [id]);
      if (confirmados.length === 0) { setAviso(T.avisoNaoMarcado); return; }
      setAvisos(prev => {
        if (!prev) return prev;
        return filtro === 'nao_lidas' ? prev.filter(a => a.id !== id) : prev.map(a => (a.id === id ? { ...a, lida: true } : a));
      });
      setNaoLidas(n => (n === null ? n : Math.max(0, n - 1)));
      avisarSino();
    } catch (e) {
      setAviso(e instanceof Error ? e.message : T.erroMarcar);
    }
  }

  async function marcarTodas() {
    if (!userId) return;
    setMarcando(true); setAviso('');
    try {
      await marcarTodasLidas(supabase, empresaId, userId);
      await Promise.all([carregarPagina(0), contar(userId)]);
      avisarSino();
    } catch (e) {
      setAviso(e instanceof Error ? e.message : T.erroMarcarTodas);
    } finally {
      setMarcando(false);
    }
  }

  /** Abrir um aviso marca como lido e leva para a tela dele (aviso sem tela própria só marca). */
  function abrirAviso(a: AvisoRow) {
    if (!a.lida) marcarUma(a.id);
    if (avisoTemRota(a.tipo, 'web')) router.push(rotaDoAviso(a.tipo, 'web', undefined, a.agendamento_id));
  }

  const { agendamentos: alertasAg, outros: outrosAlertas } = separarAlertas(alertas ?? []);
  const resumoAg = resumoAgendamentosHoje(alertasAg);
  const urgentes = (alertas ?? []).filter(a => a.urgente).length;

  // ── Render ────────────────────────────────────────────────────

  if (!userId && alertas === null && avisos === null && !erroAlertas) return <NotificacoesSkeleton/>;

  return (
    <div className="bm-page">
      <CabecalhoTela titulo={T.titulo}
        apoio={naoLidas === null ? undefined : naoLidas === 0 ? 'Tudo lido' : rotuloNaoLidas(naoLidas)}
        acoesTopo={<Link href="/configuracoes?aba=notificacoes" className="cmd-botao pequeno"><SlidersHorizontal size={16} aria-hidden/> Escolher avisos</Link>}/>

      <div className="nt" onKeyDown={percorrerItens}>
        {/* ── Alertas (calculados na hora) ── */}
        <section className="pc-painel" aria-labelledby="nt-alertas" aria-busy={alertas === null && !erroAlertas}>
          <div className="pc-topo">
            <h2 id="nt-alertas">{T.secaoAlertas}</h2>
            {alertas && alertas.length > 0 && <span className={urgentes > 0 ? 'pc-selo rosa' : 'pc-selo ambar'}>{alertas.length}</span>}
          </div>
          {erroAlertas ? (
            <div className="pc-corpo"><ErroDeCarga tentar={() => { if (userId) void carregarAlertas(userId); }}>{erroAlertas}</ErroDeCarga></div>
          ) : alertas === null ? (
            <SkAvisos/>
          ) : alertas.length === 0 ? (
            <Vazio icone={Check} titulo={T.semAlertasTitulo}>{T.semAlertas}</Vazio>
          ) : (
            <ul className="pc-lista">
              {/* Agendamentos de hoje: 1 linha-resumo expansível em vez do "paredão" de N linhas. */}
              {resumoAg && (() => {
                const Icon = icone(VISUAL_ALERTA.agendamentos.icone);
                return (
                  <li>
                    <button type="button" data-item className="pc-linha" onClick={() => setAgsExpandido(x => !x)} aria-expanded={agsExpandido}>
                      <span className={`pc-icone ${TOM[VISUAL_ALERTA.agendamentos.cor]}`} aria-hidden><Icon size={19}/></span>
                      <span className="pc-meio"><b>{resumoAg.titulo}</b><small>{resumoAg.descricao}</small></span>
                      <ChevronRight size={17} className="nt-seta" aria-hidden/>
                    </button>
                    {agsExpandido && (
                      <ul className="nt-dentro">
                        {alertasAg.map(a => (
                          <li key={a.id}>
                            <Link href={hrefAlerta(a)} data-item className="pc-linha">
                              <span className="pc-meio"><b>{a.titulo}</b><small>{a.descricao}</small></span>
                              <ChevronRight size={17} className="nt-seta" aria-hidden/>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })()}
              {outrosAlertas.map((alerta, i) => {
                const visual = VISUAL_ALERTA[alerta.grupo];
                const Icon = icone(visual.icone);
                return (
                  <li key={alerta.id} className="bm-stagger" style={{ '--bm-i': i, '--bm-step': '40ms' } as React.CSSProperties}>
                    <Link href={hrefAlerta(alerta)} data-item className="pc-linha">
                      <span className={`pc-icone ${TOM[visual.cor]}`} aria-hidden><Icon size={19}/></span>
                      <span className="pc-meio"><b>{alerta.titulo}</b><small>{alerta.descricao}</small></span>
                      {alerta.urgente && <span className="pc-selo rosa">Urgente</span>}
                      <ChevronRight size={17} className="nt-seta" aria-hidden/>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* ── Avisos (gravados no banco) ── */}
        <section className="pc-painel" aria-labelledby="nt-avisos" aria-busy={avisos === null && !erroAvisos}>
          <div className="pc-topo nt-topo">
            <h2 id="nt-avisos">{T.secaoAvisos}</h2>
            <div className="pc-filtros" role="group" aria-label="Filtrar notificações">
              <button type="button" aria-pressed={filtro === 'todas'} onClick={() => trocarFiltro('todas')}>{T.filtroTodas}</button>
              <button type="button" aria-pressed={filtro === 'nao_lidas'} onClick={() => trocarFiltro('nao_lidas')}>
                {T.filtroNaoLidas}{!!naoLidas && <small>{naoLidas}</small>}
              </button>
            </div>
            {(naoLidas ?? 0) > 0 && (
              <button type="button" onClick={marcarTodas} disabled={marcando} className="cmd-botao pequeno nt-todas">
                <CheckCheck size={16} aria-hidden/> {marcando ? T.marcando : T.marcarTodas}
              </button>
            )}
          </div>
          {aviso && <p role="alert" className="pc-nota rosa nt-erro">{aviso}</p>}

          {erroAvisos && avisos === null ? (
            <div className="pc-corpo"><ErroDeCarga tentar={() => void carregarPagina(0)}>{erroAvisos}</ErroDeCarga></div>
          ) : avisos === null ? (
            <SkAvisos/>
          ) : avisos.length === 0 ? (
            <Vazio icone={Bell} titulo={filtro === 'nao_lidas' ? T.semAvisosNaoLidos : T.semAvisos}
              acao={filtro === 'nao_lidas' ? <button type="button" className="cmd-botao" onClick={() => trocarFiltro('todas')}>Ver todos</button> : undefined}/>
          ) : (
            <>
              <ul className="pc-lista">
                {avisos.map((n, i) => {
                  const t = tipoNotificacao(n.tipo);
                  const visual = t ? TIPOS_NOTIFICACAO[t] : null;
                  const Icon = visual ? icone(visual.icone) : Bell;
                  return (
                    <li key={n.id} className={n.lida ? 'nt-aviso bm-stagger' : 'nt-aviso novo bm-stagger'} style={{ '--bm-i': i % 8, '--bm-step': '40ms' } as React.CSSProperties}>
                      <button type="button" data-item onClick={() => abrirAviso(n)} className="pc-linha">
                        <span className={`pc-icone ${visual ? TOM[visual.cor] : 'neutro'}`} aria-hidden><Icon size={19}/></span>
                        <span className="pc-meio">
                          <b>{n.titulo}{!n.lida && <span className="sr-only"> (não lido)</span>}</b>
                          {n.mensagem && <small className="nt-texto">{n.mensagem}</small>}
                          <small>{visual ? `${visual.rotulo}, ` : ''}<time dateTime={n.created_at}>{rotuloDataHoraBRT(n.created_at)}</time></small>
                        </span>
                      </button>
                      {!n.lida && (
                        <button type="button" onClick={() => marcarUma(n.id)} title={T.marcarUma} aria-label={T.marcarUma} className="cmd-icone"><Check size={18}/></button>
                      )}
                    </li>
                  );
                })}
              </ul>
              {erroAvisos && <div className="pc-corpo"><ErroDeCarga tentar={() => void carregarPagina(pagina + 1)}>{erroAvisos}</ErroDeCarga></div>}
              {temMais && !erroAvisos && (
                <div className="pc-rodape">
                  <button type="button" onClick={() => carregarPagina(pagina + 1)} disabled={carregandoMais} className="cmd-botao">
                    {carregandoMais ? T.carregando : T.mostrarMais}
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
