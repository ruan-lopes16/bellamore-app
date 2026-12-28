'use client';

/**
 * @file comissoes/ComissoesGestorView.tsx
 * Comissões da equipe. Fonte, períodos e regras ÚNICOS, os mesmos do app
 * (mobile/app/(empresa)/comissoes.tsx): carregarComissoesDoPeriodo (created_at
 * em Brasília), PERIODOS_COMISSAO, @shared/comissoes. "Pagar" = só as
 * pendentes do período exibido; o que ficou de antes se paga à parte ("Pagar também").
 * A tela abre com os 3 números e a lista. Tocar numa profissional abre o resumo dela na própria
 * linha (bruto, comissão, serviços); "Ver histórico" leva às comissões uma a uma, em
 * `?historico=<id>`, para o voltar do navegador e do celular funcionar.
 * Segurar o botão paga direto; um toque curto abre a confirmação.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AlertCircle, ChevronLeft, Percent, X } from 'lucide-react';
import { AvisoTela, type AvisoDeTela } from '@/components/AvisoTela';
import { CabecalhoTela } from '@/components/CabecalhoTela';
import { useEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import { ExportButton } from '@/components/ExportButton';
import { ModalTeclado } from '@/components/ModalTeclado';
import { usePermissoes } from '@/components/PermissoesProvider';
import { Secret } from '@/components/privacy';
import { Vazio } from '@/components/Vazio';
import { continuarEm, percorrerItens } from '@/lib/atalhosTeclado';
import { createClient } from '@/lib/supabase/client';
import { useAtalhos } from '@/lib/useAtalhos';
import { useScrollLock } from '@/lib/useScrollLock';
import {
  MENSAGEM_PAGAMENTO_PARCIAL, comissoesPorProfissional, normalizarComissoes, pendentesAnteriores, resumoComissoes,
  type ComissaoItem, type ComissoesDaProfissional,
} from '@shared/comissoes';
import { carregarComissoesDoPeriodo, pagarComissoes } from '@shared/comissoes-consultas';
import { definicaoComissoes, type LinhaComissao } from '@shared/exportacao/comissoes';
import { carregarComissoesPendentes } from '@shared/kpis-financeiros-consultas';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { chaveDiaBRT, hojeBRT, limitesPeriodoComissao, rotuloDataBR, rotuloPeriodoComissao, type PeriodoComissao } from '@shared/periodos';
import { CartaoComissao } from './CartaoComissao';
import { CartoesComissoesSkeleton, HistoricoComissoesSkeleton, NumerosComissoesSkeleton } from './ComissoesSkeleton';
import { HistoricoComissoes } from './HistoricoComissoes';
import { PeriodoComissoes, datasDoPeriodo } from './PeriodoComissoes';

const supabase = createClient();

type Pendente = Awaited<ReturnType<typeof carregarComissoesPendentes>>[number];

/** Quem não teve comissão no período, mas tem algo de antes a receber, também aparece na lista. */
const semPeriodo = (profissionalId: string, nome: string): ComissoesDaProfissional => ({
  profissionalId, nome, itens: [], bruto: 0, servicos: 0, total: 0, pendente: 0, pago: 0, atendimentos: 0, percentual: null, idsPendentes: [],
});

export default function ComissoesGestorView() {
  const { empresaId } = useEmpresaAtiva();
  const { pode } = usePermissoes();
  // O UPDATE de `comissoes` no banco exige `comissoes.pagar` (ver_todas só lista).
  const podePagar = pode('comissoes.pagar');
  const [loading, setLoading] = useState(true);
  const [periodo, setPeriodo] = useState<PeriodoComissao>('mes');
  const [deslocamento, setDeslocamento] = useState(0);
  const [itens, setItens] = useState<ComissaoItem[]>([]);
  const [pendentes, setPendentes] = useState<Pendente[]>([]);
  const [erroCarga, setErroCarga] = useState('');
  /** Nome e foto da equipe, inclusive de quem já saiu: o que falta pagar não some com a pessoa. */
  const [equipe, setEquipe] = useState<Record<string, { nome: string; foto: string | null }>>({});
  /** Profissional com o resumo aberto na lista (null = todas fechadas). */
  const [abertaId, setAbertaId] = useState<string | null>(null);
  /** Profissional do histórico na tela (null = lista). */
  const histId = useSearchParams().get('historico');
  const abriuHistorico = useRef(false);
  const voltarRef = useRef<HTMLButtonElement>(null);
  const campoBusca = useRef<HTMLInputElement>(null);
  const [pagando, setPagando] = useState<{ id: string; anteriores: boolean } | null>(null);
  useScrollLock(!!pagando);
  /** Profissional com o pagamento sendo gravado. */
  const [salvando, setSalvando] = useState<string | null>(null);
  const [aviso, setAviso] = useState<AvisoDeTela | null>(null);
  const reqRef = useRef(0);

  const hoje = hojeBRT();
  const limites = useMemo(() => limitesPeriodoComissao(periodo, hoje, deslocamento), [periodo, hoje, deslocamento]);
  const periodoLabel = rotuloPeriodoComissao(periodo, limites);

  const avisar = (texto: string, erro = false) => setAviso(a => ({ chave: (a?.chave ?? 0) + 1, texto, erro }));

  /** `silencioso`: depois de um pagamento, relê sem trocar a lista pelo esqueleto. */
  const fetchData = useCallback(async (silencioso = false) => {
    if (!empresaId) return;
    const req = ++reqRef.current;
    if (!silencioso) setLoading(true);
    setErroCarga('');
    try {
      const [rows, abertas] = await Promise.all([
        carregarComissoesDoPeriodo(supabase, empresaId, limites),
        carregarComissoesPendentes(supabase, empresaId),
      ]);
      if (req !== reqRef.current) return;   // resposta velha
      setItens(normalizarComissoes(rows));
      setPendentes(abertas);
    } catch (e) {
      if (req !== reqRef.current) return;
      setItens([]);
      setPendentes([]);
      setErroCarga((e as Error).message || 'erro desconhecido');
    }
    if (req === reqRef.current) setLoading(false);
  }, [empresaId, limites]);

  // A carga dispara com a empresa e o período; o estado muda quando o banco responde.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { fetchData(); }, [fetchData]);

  // Só enfeite e nome de quem não aparece no período: se falhar, a tela segue com as iniciais.
  useEffect(() => {
    if (!empresaId) return;
    let ativo = true;
    (async () => {
      const { data } = await supabase.from('empresa_membros').select('user_id, user:users(nome, foto_url)').eq('empresa_id', empresaId);
      if (!ativo || !data) return;
      const linhas = data as unknown as { user_id: string; user: { nome: string | null; foto_url: string | null } | null }[];
      setEquipe(Object.fromEntries(linhas.filter(m => m.user?.nome).map(m => [m.user_id, { nome: m.user!.nome!, foto: m.user!.foto_url }])));
    })();
    return () => { ativo = false; };
  }, [empresaId]);

  const profissionais = useMemo(() => comissoesPorProfissional(itens), [itens]);
  const anteriores = useMemo(() => pendentesAnteriores(pendentes, limites), [pendentes, limites]);
  const resumo = useMemo(() => resumoComissoes(itens), [itens]);
  const pendenteAnterior = Object.values(anteriores).reduce((t, p) => t + Math.round(p.valor * 100), 0) / 100;
  const bruto = profissionais.reduce((t, p) => t + Math.round(p.bruto * 100), 0) / 100;
  const servicos = profissionais.reduce((t, p) => t + p.servicos, 0);

  const cartoes = useMemo(() => {
    const noPeriodo = new Set(profissionais.map(p => p.profissionalId));
    const soAntes = Object.entries(anteriores).filter(([id, p]) => !noPeriodo.has(id) && p.valor !== 0)
      .map(([id]) => semPeriodo(id, equipe[id]?.nome ?? 'Profissional'))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    return [...profissionais, ...soAntes];
  }, [profissionais, anteriores, equipe]);

  const doHistorico = histId ? profissionais.find(p => p.profissionalId === histId) ?? null : null;
  const nomeHistorico = histId ? doHistorico?.nome ?? equipe[histId]?.nome : undefined;

  function abrirHistorico(id: string) {
    abriuHistorico.current = true;
    window.history.pushState(null, '', `?historico=${encodeURIComponent(id)}`);
  }
  /** Aberto por aqui, volta no navegador; vindo de um link direto, só tira o parâmetro. */
  function fecharHistorico() {
    if (abriuHistorico.current) window.history.back();
    else window.history.replaceState(null, '', window.location.pathname);
  }
  // Troca de vista: o histórico começa no topo; na volta, o foco retorna à profissional.
  const histAnterior = useRef(histId);
  useEffect(() => {
    const antes = histAnterior.current;
    if (antes === histId) return;
    histAnterior.current = histId;
    if (histId) {
      window.scrollTo(0, 0);
      voltarRef.current?.focus({ preventScroll: true });
    } else if (antes) {
      abriuHistorico.current = false;
      setAbertaId(antes);
      document.getElementById(`prof-${antes}`)?.focus();
    }
  }, [histId]);

  function trocarPeriodo(p: PeriodoComissao) { setPeriodo(p); setDeslocamento(0); }

  useAtalhos({
    '[': () => setDeslocamento(x => x - 1),
    ']': deslocamento < 0 && (() => setDeslocamento(x => x + 1)),
    '/': !!histId && (() => campoBusca.current?.focus()),
    Escape: !!histId && fecharHistorico,
  });

  /** O que o pagamento marca: as pendentes do período exibido ou, à parte, as de antes dele. */
  function aPagar(id: string, deAntes: boolean): { ids: string[]; valor: number } {
    if (deAntes) return anteriores[id] ?? { ids: [], valor: 0 };
    const prof = profissionais.find(p => p.profissionalId === id);
    return { ids: prof?.idsPendentes ?? [], valor: prof?.pendente ?? 0 };
  }

  /** Nunca marca linhas que o banco não confirmou. */
  async function marcarPago(id: string, deAntes: boolean) {
    const { ids } = aPagar(id, deAntes);
    if (!empresaId || !podePagar || salvando || ids.length === 0) return;
    const nome = cartoes.find(p => p.profissionalId === id)?.nome;
    setSalvando(id);
    const r = await pagarComissoes(supabase, empresaId, ids);
    await fetchData(true);
    setSalvando(null);
    setPagando(null);
    continuarEm(`prof-${id}`);
    if (r.naoConfirmados.length > 0) avisar(r.erro ? `Erro ao registrar o pagamento: ${r.erro}` : MENSAGEM_PAGAMENTO_PARCIAL, true);
    else avisar(nome ? `Pagamento registrado para ${nome}.` : 'Pagamento registrado!');
  }

  // No histórico, exporta só as comissões dela.
  const exportRows: LinhaComissao[] = (histId ? doHistorico?.itens ?? [] : itens).map(c => ({
    profissional: c.profissionalNome,
    dia: chaveDiaBRT(c.dataAtendimento ?? c.criadaEm),
    servico: c.servicoNome,
    valorServico: c.valorServico,
    percentual: c.percentual,
    comissao: c.valorComissao,
    pago: c.status === 'pago',
  }));

  const conferindo = pagando && { ...pagando, ...aPagar(pagando.id, pagando.anteriores), nome: cartoes.find(p => p.profissionalId === pagando.id)?.nome ?? '' };

  return (
    <div className="bm-page" onKeyDown={e => percorrerItens(e)}>
      <CabecalhoTela titulo={!histId ? 'Comissões' : nomeHistorico ? `Histórico de ${nomeHistorico}` : 'Histórico'}
        apoio={datasDoPeriodo(limites)}
        acoesTopo={
          <ExportButton
            disabled={loading || !!erroCarga}
            variant="icone"
            definicao={definicaoComissoes(periodoLabel)}
            getLinhas={() => exportRows}
          />
        }>
        <PeriodoComissoes periodo={periodo} limites={limites} hoje={hoje} deslocamento={deslocamento} onPeriodo={trocarPeriodo} onDeslocar={setDeslocamento}/>
      </CabecalhoTela>

      {histId && (
        <button ref={voltarRef} type="button" className="pc-link cms-voltar" onClick={fecharHistorico}><ChevronLeft size={17}/> Comissões</button>
      )}

      {erroCarga ? (
        <div role="alert" className="cmd-aviso erro">
          <AlertCircle size={18}/>
          <span>Não foi possível carregar as comissões: {erroCarga}</span>
          <button type="button" className="cmd-botao pequeno" onClick={() => fetchData()}>Tentar de novo</button>
        </div>
      ) : histId ? (
        loading ? <HistoricoComissoesSkeleton/>
          : <HistoricoComissoes key={histId} itens={doHistorico?.itens ?? []} periodo={periodo} campoBusca={campoBusca}/>
      ) : loading ? (
        <>
          <NumerosComissoesSkeleton/>
          <h2 className="cms-secao">Profissionais</h2>
          <CartoesComissoesSkeleton/>
        </>
      ) : (
        <>
          <dl className="pc-numeros cms-resumo" data-n={3} style={{ '--n': 3 } as React.CSSProperties}>
            <div>
              <dt>Comissões do período</dt>
              <dd><b><Secret>{fmtBRL(resumo.total)}</Secret></b>
                <small>{servicos === 0 ? 'nenhum serviço' : <>{servicos} {servicos === 1 ? 'serviço' : 'serviços'}, <Secret>{fmtBRL(bruto)}</Secret> brutos</>}</small></dd>
            </div>
            <div>
              <dt>Já pago</dt>
              <dd><b><Secret>{fmtBRL(resumo.pago)}</Secret></b>
                <small>{resumo.total > 0 ? `${Math.round(Math.min(1, Math.max(0, resumo.pago / resumo.total)) * 100)}% do período` : 'nada neste período'}</small></dd>
            </div>
            <div className={resumo.pendente > 0 ? 'rosa' : undefined}>
              <dt>A pagar</dt>
              <dd><b><Secret>{fmtBRL(resumo.pendente)}</Secret></b>
                <small>{pendenteAnterior !== 0 ? <>+ <Secret>{fmtBRL(pendenteAnterior)}</Secret> de períodos anteriores</> : resumo.pendente !== 0 ? 'neste período' : 'tudo em dia'}</small></dd>
            </div>
          </dl>

          {cartoes.length === 0 ? (
            <section className="pc-painel mt-4"><Vazio icone={Percent} titulo="Sem comissões">Nenhum atendimento concluído no período.</Vazio></section>
          ) : (
            <section aria-labelledby="titulo-profissionais">
              <h2 id="titulo-profissionais" className="cms-secao">Profissionais</h2>
              <div className="cms-lista">
                {cartoes.map((prof, i) => (
                  <CartaoComissao key={prof.profissionalId} prof={prof} foto={equipe[prof.profissionalId]?.foto} ordem={i}
                    anterior={anteriores[prof.profissionalId]?.valor ?? 0}
                    aberta={prof.profissionalId === abertaId} podePagar={podePagar} ocupada={salvando === prof.profissionalId}
                    onAbrir={() => setAbertaId(a => a === prof.profissionalId ? null : prof.profissionalId)}
                    onPagar={() => marcarPago(prof.profissionalId, false)}
                    onConferir={deAntes => setPagando({ id: prof.profissionalId, anteriores: deAntes })}
                    onHistorico={() => abrirHistorico(prof.profissionalId)}/>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {conferindo && (
        <ModalTeclado aria-label="Pagamento de comissão" aoFechar={() => !salvando && setPagando(null)}
          className="bm-modal fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={() => !salvando && setPagando(null)}>
          <div className="bm-entra-modal cms-janela" onClick={e => e.stopPropagation()}>
            <div className="cms-janela-topo">
              <div>
                <p>Confirmar pagamento</p>
                <h3>{conferindo.nome}</h3>
              </div>
              <button type="button" className="cmd-icone" onClick={() => !salvando && setPagando(null)} aria-label="Fechar"><X size={18}/></button>
            </div>
            <div className="cms-janela-valor">
              <p>{conferindo.anteriores ? `Pendentes de antes de ${rotuloDataBR(limites.startDate)}` : `Pendentes de ${periodoLabel}`}</p>
              <b><Secret>{fmtBRL(conferindo.valor)}</Secret></b>
              <small>{conferindo.ids.length} {conferindo.ids.length === 1 ? 'comissão' : 'comissões'}. O registro não tem como ser desfeito por aqui.</small>
            </div>
            <div className="cms-janela-pe">
              <button type="button" className="cmd-botao" disabled={!!salvando} onClick={() => setPagando(null)}>Cancelar</button>
              <button type="button" className="cmd-botao cheio" disabled={!!salvando || conferindo.ids.length === 0}
                onClick={() => marcarPago(conferindo.id, conferindo.anteriores)}>{salvando ? 'Salvando…' : 'Confirmar pagamento'}</button>
            </div>
          </div>
        </ModalTeclado>
      )}
      <AvisoTela aviso={aviso} sair={() => setAviso(null)}/>
    </div>
  );
}
