'use client';

/**
 * @file comissoes/ComissoesProfissionalView.tsx
 * Minhas comissões (profissional). Mesma fonte, períodos e regras da gestão
 * e do app: carregarComissoesDoPeriodo (created_at em Brasília) filtrado
 * pela própria profissional, PERIODOS_COMISSAO e @shared/comissoes.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { CabecalhoTela } from '@/components/CabecalhoTela';
import { CategoriaIcon, CategoriaIconCustom } from '@/components/CategoriaIcon';
import { useEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import { Secret } from '@/components/privacy';
import { fundoNoTema, tintaNoTema } from '@/lib/cores';
import { createClient } from '@/lib/supabase/client';
import { useAtalhos } from '@/lib/useAtalhos';
import { resolverCategoriaServico, type CategoriaCustom } from '@shared/categorias';
import { normalizarComissoes, type ComissaoItem } from '@shared/comissoes';
import { carregarComissoesDoPeriodo } from '@shared/comissoes-consultas';
import { resumoComissoesProfissional } from '@shared/kpis-financeiros';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { hojeBRT, limitesPeriodoComissao, type PeriodoComissao } from '@shared/periodos';
import { HistoricoComissoesSkeleton, NumerosComissoesSkeleton } from './ComissoesSkeleton';
import { HistoricoComissoes } from './HistoricoComissoes';
import { PeriodoComissoes, datasDoPeriodo } from './PeriodoComissoes';

const supabase = createClient();

export default function ComissoesProfissionalView() {
  const { empresaId } = useEmpresaAtiva();
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [periodo, setPeriodo] = useState<PeriodoComissao>('mes');
  const [deslocamento, setDeslocamento] = useState(0);
  const [itens, setItens] = useState<ComissaoItem[]>([]);
  const [erroCarga, setErroCarga] = useState('');
  const [categoriasCustom, setCategoriasCustom] = useState<CategoriaCustom[]>([]);
  const campoBusca = useRef<HTMLInputElement>(null);
  const reqRef = useRef(0);

  const hoje = hojeBRT();
  const limites = useMemo(() => limitesPeriodoComissao(periodo, hoje, deslocamento), [periodo, hoje, deslocamento]);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) setUserId(user.id);
    })();
  }, []);

  const fetchData = useCallback(async () => {
    if (!empresaId || !userId) return;
    const req = ++reqRef.current;
    setLoading(true);
    setErroCarga('');
    try {
      const [rows, rCat] = await Promise.all([
        carregarComissoesDoPeriodo(supabase, empresaId, limites, { profissionalId: userId }),
        supabase.from('categorias_servico').select('*').eq('empresa_id', empresaId).order('nome'),
      ]);
      if (rCat.error) throw new Error(rCat.error.message);
      if (req !== reqRef.current) return;   // resposta velha
      setItens(normalizarComissoes(rows));
      setCategoriasCustom((rCat.data ?? []) as CategoriaCustom[]);
    } catch (e) {
      if (req !== reqRef.current) return;
      setItens([]);
      setErroCarga((e as Error).message || 'erro desconhecido');
    }
    if (req === reqRef.current) setLoading(false);
  }, [empresaId, userId, limites]);

  // A carga dispara com a empresa e o período; o estado muda quando o banco responde.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { fetchData(); }, [fetchData]);

  const resumo = useMemo(() => resumoComissoesProfissional(
    itens.map(c => ({ agendamento_id: c.agendamentoId, valor_servico: c.valorServico, valor_comissao: c.valorComissao, status: c.status })),
  ), [itens]);

  useAtalhos({
    '[': () => setDeslocamento(x => x - 1),
    ']': deslocamento < 0 && (() => setDeslocamento(x => x + 1)),
    '/': () => campoBusca.current?.focus(),
  });

  function icone(c: ComissaoItem) {
    const r = resolverCategoriaServico(c.servicoCategoria, c.servicoCategoriaId, categoriasCustom);
    return (
      <span className="pc-icone" style={{ background: fundoNoTema(r.cor, r.bg), color: tintaNoTema(r.cor) }}>
        {r.iconeCustom ? <CategoriaIconCustom name={r.iconeCustom} size={18}/> : <CategoriaIcon categoria={r.iconeBuiltin ?? 'outros'} size={18}/>}
      </span>
    );
  }

  return (
    <div className="bm-page">
      <CabecalhoTela titulo="Minhas comissões" apoio={datasDoPeriodo(limites)}>
        <PeriodoComissoes periodo={periodo} limites={limites} hoje={hoje} deslocamento={deslocamento}
          onPeriodo={p => { setPeriodo(p); setDeslocamento(0); }} onDeslocar={setDeslocamento}/>
      </CabecalhoTela>

      {erroCarga ? (
        <div role="alert" className="cmd-aviso erro">
          <AlertCircle size={18}/>
          <span>Não foi possível carregar suas comissões: {erroCarga}</span>
          <button type="button" className="cmd-botao pequeno" onClick={fetchData}>Tentar de novo</button>
        </div>
      ) : loading ? (
        <>
          <NumerosComissoesSkeleton n={4}/>
          <div className="mt-4"><HistoricoComissoesSkeleton/></div>
        </>
      ) : (
        <>
          <dl className="pc-numeros" style={{ '--n': 4 } as React.CSSProperties}>
            <div>
              <dt>Bruto produzido</dt>
              <dd><b><Secret>{fmtBRL(resumo.faturamentoBruto)}</Secret></b><small>{resumo.atendimentos} {resumo.atendimentos === 1 ? 'atendimento' : 'atendimentos'}</small></dd>
            </div>
            <div>
              <dt>Total comissão</dt>
              <dd><b><Secret>{fmtBRL(resumo.comissaoTotal)}</Secret></b><small>Comissão média <Secret>{fmtBRL(resumo.comissaoMedia)}</Secret></small></dd>
            </div>
            <div className={resumo.comissaoPaga > 0 ? 'verde' : undefined}>
              <dt>Recebido</dt>
              <dd><b><Secret>{fmtBRL(resumo.comissaoPaga)}</Secret></b></dd>
            </div>
            <div className={resumo.comissaoPendente > 0 ? 'ambar' : undefined}>
              <dt>A receber</dt>
              <dd><b><Secret>{fmtBRL(resumo.comissaoPendente)}</Secret></b></dd>
            </div>
          </dl>
          <div className="mt-4"><HistoricoComissoes itens={itens} periodo={periodo} campoBusca={campoBusca} icone={icone}/></div>
        </>
      )}
    </div>
  );
}
