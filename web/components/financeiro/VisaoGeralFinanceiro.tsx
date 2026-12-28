'use client';
/**
 * Visão Geral do Financeiro (pedido do dono, 2026-12): em vez de um mês, o total de um intervalo,
 * por padrão do primeiro registro do estúdio até hoje, com as datas ajustáveis. Mostra o
 * demonstrativo somado e o mês a mês. Mesma conta do app (`visaoGeralFinanceira`, shared).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CalendarDays, ChevronRight } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { Secret } from '@/components/privacy';
import { Sk } from '@/components/Skeleton';
import { CampoData } from '@/components/CampoData';
import { Vazio } from '@/components/Vazio';
import { getFechamentoForMonth } from '@shared/fechamentos-mensais';
import { formatarMoeda } from '@shared/moeda';
import { atalhosVisaoGeral, hojeBRT, limitesDias, rotuloDataBR, rotuloMesAno } from '@shared/periodos';
import { DADOS_VAZIOS, visaoGeralFinanceira, type DadosFinanceiros } from '@shared/kpis-financeiros';
import { carregarDadosFinanceiros, carregarInicioDosRegistros } from '@shared/kpis-financeiros-consultas';
import { Cascata } from './Cascata';
import { linhasDemonstrativo } from './demonstrativo';

const supabase = createClient();

export function VisaoGeralFinanceiro({ empresaId, onAbrirMes }: { empresaId: string; onAbrirMes: (chave: string) => void }) {
  const hoje = hojeBRT();
  const [inicio, setInicio] = useState('');      // primeiro registro (padrão do "Desde o início")
  const [ini, setIni] = useState('');
  const [fim, setFim] = useState(hoje);
  const [dados, setDados] = useState<DadosFinanceiros>(DADOS_VAZIOS);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');
  const [tentativa, setTentativa] = useState(0);
  const req = useRef(0);

  useEffect(() => {
    let ativo = true;
    carregarInicioDosRegistros(supabase, empresaId, hojeBRT())
      .then(d => { if (ativo) { setInicio(d); setIni(d); } })
      .catch(() => { if (ativo) { const d = `${hojeBRT().slice(0, 4)}-01-01`; setInicio(d); setIni(d); } });
    return () => { ativo = false; };
  }, [empresaId]);

  const atalhos = atalhosVisaoGeral(hoje, inicio || null);
  // Dois atalhos podem dar as mesmas datas (estúdio novo): marca só o primeiro.
  const escolhido = atalhos.find(a => a.ini === ini && a.fim === fim)?.key;
  const limites = useMemo(() => (ini ? limitesDias(ini, fim) : null), [ini, fim]);

  useEffect(() => {
    if (!limites) return;
    const n = ++req.current;
    setLoading(true); setErro('');
    carregarDadosFinanceiros(supabase, empresaId, limites)
      .then(d => { if (n === req.current) setDados(d); })
      .catch(e => { if (n === req.current) { setDados(DADOS_VAZIOS); setErro((e as Error).message || 'erro desconhecido'); } })
      .finally(() => { if (n === req.current) setLoading(false); });
  }, [empresaId, limites, tentativa]);

  const { kpis, meses } = useMemo(
    () => (limites ? visaoGeralFinanceira(dados, limites) : { kpis: null, meses: [] }),
    [dados, limites],
  );
  const importado = kpis?.mesesComFechamento.reduce((s, m) => s + (getFechamentoForMonth(dados.fechamentos, m)?.receitaBruta ?? 0), 0) ?? 0;
  const maior = Math.max(...meses.map(m => m.bruto), 1);
  const margem = kpis && kpis.bruto > 0 ? Math.round((kpis.lucro / kpis.bruto) * 100) : null;

  return (
    <div className="fin-pilha">
      <div className="fin-ferramentas">
        <div className="pc-filtros" role="group" aria-label="Filtros prontos">
          {atalhos.map(a => (
            <button key={a.key} type="button" aria-pressed={a.key === escolhido} onClick={() => { setIni(a.ini); setFim(a.fim); }}>{a.rotulo}</button>
          ))}
        </div>
        <div className="fin-datas">
          <CampoData rotulo="Data inicial" valor={ini} max={fim} onChange={v => { setIni(v); if (v > fim) setFim(v > hoje ? hoje : v); }}/>
          <span>até</span>
          <CampoData rotulo="Data final" valor={fim} min={ini} max={hoje} onChange={v => { setFim(v > hoje ? hoje : v); if (v < ini) setIni(v); }}/>
        </div>
        {inicio && <p className="fin-apoio">Primeiro registro do estúdio em {rotuloDataBR(inicio)}.</p>}
      </div>

      {erro ? (
        <div role="alert" className="cmd-aviso erro">
          <AlertCircle size={18}/><span>Não foi possível carregar a visão geral: {erro}</span>
          <button type="button" className="cmd-botao pequeno" onClick={() => setTentativa(t => t + 1)}>Tentar de novo</button>
        </div>
      ) : loading || !kpis ? (
        <>
          <div className="pc-numeros" style={{ '--n': 4 } as React.CSSProperties}>
            {[1, 2, 3, 4].map(i => <div key={i}><Sk className="h-3.5 w-20"/><Sk className="mt-2 h-6 w-28"/></div>)}
          </div>
          <div className="pc-painel"><div className="pc-corpo flex flex-col gap-4 pt-5">{[1, 2, 3, 4, 5, 6].map(i => <Sk key={i} className="h-5 w-full"/>)}</div></div>
        </>
      ) : (
        <div className="fin-pilha bm-stagger" key={`${ini}-${fim}`}>
          <div className="pc-numeros" style={{ '--n': 4 } as React.CSSProperties}>
            <div><span>Faturamento</span><b><Secret>{formatarMoeda(kpis.bruto)}</Secret></b><small>{meses.length} {meses.length === 1 ? 'mês' : 'meses'}</small></div>
            <div className={kpis.lucro < 0 ? 'rosa' : 'verde'}><span>Lucro</span><b><Secret>{formatarMoeda(kpis.lucro)}</Secret></b>{margem !== null && <small><Secret>{margem}%</Secret> do que entrou</small>}</div>
            <div><span>Atendimentos</span><b>{kpis.atendimentos}</b><small>concluídos</small></div>
            <div><span>Ticket médio</span><b><Secret>{formatarMoeda(kpis.ticketMedio)}</Secret></b><small>por atendimento</small></div>
          </div>

          <section className="pc-painel" aria-label="Demonstrativo do período">
            <div className="pc-topo"><h2>Total do período</h2></div>
            <div className="pc-corpo"><Cascata linhas={linhasDemonstrativo(kpis, { importado, resultado: 'Lucro do período' })}/></div>
          </section>

          <section className="pc-painel" aria-label="Mês a mês">
            <div className="pc-topo"><h2>Mês a mês</h2>{meses.length > 0 && <span className="fin-apoio">Toque para abrir o mês</span>}</div>
            {meses.length === 0 ? (
              <Vazio icone={CalendarDays} titulo="Nenhum registro no período">Escolha outras datas.</Vazio>
            ) : (
              <table className="fin-tabela">
                <thead>
                  <tr><th scope="col">Mês</th><th scope="col">Faturamento</th><th scope="col" className="larga">Taxas de cartão</th><th scope="col" className="larga">Comissões</th><th scope="col" className="larga">Despesas</th><th scope="col">Lucro</th></tr>
                </thead>
                <tbody>
                  {meses.map(m => (
                    <tr key={m.chave}>
                      <th scope="row">
                        <button type="button" data-item onClick={() => onAbrirMes(m.chave)} aria-label={`Abrir ${rotuloMesAno(m.chave)}`}>{m.rotuloAno}<ChevronRight size={15} aria-hidden/></button>
                      </th>
                      <td><Secret>{formatarMoeda(m.bruto)}</Secret><span className="fin-barra" aria-hidden><i style={{ width: `${(Math.max(0, m.bruto) / maior) * 100}%` }}/></span></td>
                      <td className="larga"><Secret>{formatarMoeda(m.taxasCartao)}</Secret></td>
                      <td className="larga"><Secret>{formatarMoeda(m.comissoes)}</Secret></td>
                      <td className="larga"><Secret>{formatarMoeda(m.despesas)}</Secret></td>
                      <td className={m.lucro < 0 ? 'fin-menos' : ''}><b><Secret>{formatarMoeda(m.lucro)}</Secret></b></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
