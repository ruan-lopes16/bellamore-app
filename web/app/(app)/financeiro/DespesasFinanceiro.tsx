'use client';

/** Aba Despesas: as que costumam se repetir e ainda não foram lançadas, busca, filtros e a lista do mês. */
import { useMemo, useState, type RefObject } from 'react';
import { Banknote, CirclePlus, Repeat, Search, SearchX, SkipForward } from 'lucide-react';
import { Secret } from '@/components/privacy';
import { Vazio } from '@/components/Vazio';
import { filtrarPorBusca } from '@shared/busca';
import { chaveDespesa, textoRecorrentesPendentes, type DespesaRecorrenteTemplate } from '@shared/despesas';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { LinhaDespesa, type AcoesDespesa } from './LinhaDespesa';
import type { Despesa } from './tipos';

type Filtro = 'todas' | 'pendente' | 'pago';
const soma = (l: Despesa[]) => l.reduce((s, d) => s + Number(d.valor), 0);

export function DespesasFinanceiro({ despesas, recorrentes, lancando, acoes, campoBusca, onLancarTodas, onDescartar, onNova }: {
  despesas: Despesa[];
  recorrentes: DespesaRecorrenteTemplate[];
  lancando: boolean;
  acoes: AcoesDespesa;
  campoBusca: RefObject<HTMLInputElement | null>;
  onLancarTodas: () => void;
  onDescartar: (t: DespesaRecorrenteTemplate & { id?: string }, acao: 'pular' | 'encerrar') => void;
  onNova: () => void;
}) {
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todas');
  const pendentes = useMemo(() => despesas.filter(d => d.status === 'pendente'), [despesas]);
  const pagas = useMemo(() => despesas.filter(d => d.status === 'pago'), [despesas]);
  const visiveis = useMemo(() => {
    const base = filtro === 'todas' ? despesas : filtro === 'pago' ? pagas : pendentes;
    return filtrarPorBusca(base, busca, d => [d.descricao, d.categoria]);
  }, [despesas, pagas, pendentes, filtro, busca]);
  const filtros: [Filtro, string, number][] = [['todas', 'Todas', despesas.length], ['pendente', 'A pagar', pendentes.length], ['pago', 'Pagas', pagas.length]];

  return (
    <div className="fin-pilha">
      {recorrentes.length > 0 && (
        <section className="pc-painel" aria-label="Costuma se repetir">
          <div className="pc-topo fin-repete">
            <div><h2>Costuma se repetir</h2><p className="fin-apoio">{textoRecorrentesPendentes(recorrentes.length)}</p></div>
            {acoes.podeEditar && (
              <button type="button" className="cmd-botao cheio pequeno" onClick={onLancarTodas} disabled={lancando}>
                <CirclePlus size={16}/>{lancando ? 'Lançando...' : recorrentes.length === 1 ? 'Lançar agora' : `Lançar as ${recorrentes.length}`}
              </button>
            )}
          </div>
          <ul className="pc-lista">
            {recorrentes.map((t, i) => (
              <li key={chaveDespesa(t) + i} className="pc-linha fin-quebra">
                <span className="pc-icone neutro"><Repeat size={18}/></span>
                <span className="pc-meio"><b>{t.descricao}</b><small>{t.categoria ? `${t.categoria}, ` : ''}<Secret>{fmtBRL(Number(t.valor))}</Secret> da última vez</small></span>
                {acoes.podeEditar && (
                  <span className="fin-acoes">
                    <button type="button" className="cmd-botao pequeno" onClick={() => onDescartar(t, 'pular')} disabled={lancando}><SkipForward size={15}/>Pular este mês</button>
                    <button type="button" className="cmd-botao pequeno" onClick={() => onDescartar(t, 'encerrar')} disabled={lancando}>Encerrar série</button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="fin-ferramentas">
        <div className="ag-busca pc-busca relative sm:max-w-md">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-3 pointer-events-none" strokeWidth={2}/>
          <input ref={campoBusca} data-busca type="search" value={busca} onChange={e => setBusca(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Escape' && busca) { e.preventDefault(); setBusca(''); }
              else if (e.key === 'Enter' && busca.trim() && visiveis[0] && acoes.podeEditar && !e.nativeEvent.isComposing) acoes.onAbrir(visiveis[0]);
            }}
            placeholder="Buscar despesa ou categoria" aria-label="Buscar despesa ou categoria" autoComplete="off"
            className="w-full pl-9 pr-3 border border-border bg-surface text-[14px] text-text placeholder:text-text-3 focus:outline-none focus:border-accent transition"/>
          <kbd aria-hidden>/</kbd>
        </div>
        <div className="pc-filtros" role="group" aria-label="Situação das despesas">
          {filtros.map(([k, rotulo, n]) => <button key={k} type="button" aria-pressed={filtro === k} onClick={() => setFiltro(k)}>{rotulo}<small>{n}</small></button>)}
        </div>
        <p className="fin-somas">
          <span>A pagar <b><Secret>{fmtBRL(soma(pendentes))}</Secret></b></span>
          <span>Pagas <b><Secret>{fmtBRL(soma(pagas))}</Secret></b></span>
        </p>
      </div>

      <section className="pc-painel" aria-label="Despesas do mês">
        {visiveis.length > 0 ? (
          <ul className="pc-lista">{visiveis.map(d => <LinhaDespesa key={d.id} despesa={d} acoes={acoes}/>)}</ul>
        ) : busca.trim() ? (
          <Vazio icone={SearchX} titulo={`Nenhuma despesa encontrada para “${busca.trim()}”`}
            acao={<button type="button" className="cmd-botao" onClick={() => { setBusca(''); setFiltro('todas'); }}>Limpar busca</button>}>Tente outra palavra ou troque o mês.</Vazio>
        ) : filtro !== 'todas' && despesas.length > 0 ? (
          <Vazio icone={Banknote} titulo={filtro === 'pago' ? 'Nenhuma despesa paga neste mês' : 'Nada a pagar neste mês'}/>
        ) : (
          <Vazio icone={Banknote} titulo="Nenhuma despesa neste mês"
            acao={acoes.podeEditar && <button type="button" className="cmd-botao cheio" onClick={onNova}>Lançar despesa</button>}>
            Lance o aluguel, as contas e as compras para o lucro sair certo.
          </Vazio>
        )}
      </section>
    </div>
  );
}
