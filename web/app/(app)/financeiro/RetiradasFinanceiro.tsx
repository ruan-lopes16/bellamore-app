'use client';

/** Aba Retiradas (só a dona): o que saiu para ela no mês e os empréstimos que ainda voltam para o estúdio. */
import { ChevronRight, Plus, Undo2, Wallet } from 'lucide-react';
import { Secret } from '@/components/privacy';
import { Vazio } from '@/components/Vazio';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { hojeBRT } from '@shared/periodos';
import type { RetiradaSocia } from '@/types';
import { situacaoRetirada } from './RetiradaGaveta';
import { dataCurta, infoMetodo } from './tipos';

export function RetiradasFinanceiro({ retiradas, todas, devolvido, aDonaDeve, retiradasMes, nomeDoMes, onAbrir, onNova }: {
  /** As do mês exibido. */
  retiradas: RetiradaSocia[];
  /** Todas, para achar empréstimos em aberto de outros meses. */
  todas: RetiradaSocia[];
  /** Soma devolvida por lançamento. */
  devolvido: Record<string, number>;
  aDonaDeve: number;
  retiradasMes: number;
  nomeDoMes: string;
  onAbrir: (r: RetiradaSocia) => void;
  onNova: () => void;
}) {
  const hoje = hojeBRT();
  const doMes = new Set(retiradas.map(r => r.id));
  const abertosDeOutrosMeses = todas.filter(r => !doMes.has(r.id) && situacaoRetirada(r, devolvido[r.id] ?? 0, hoje).aberto);

  const linha = (r: RetiradaSocia) => {
    const { saldo, parcela, aberto, quitado, numeroParcela } = situacaoRetirada(r, devolvido[r.id] ?? 0, hoje);
    const emprestimo = r.tipo === 'emprestimo';
    const rotulo = emprestimo ? 'Empréstimo' : 'Retirada';
    return (
      <li key={r.id}>
        <button type="button" className="pc-linha" data-item onClick={() => onAbrir(r)}>
          <span className={`pc-icone ${emprestimo ? 'ambar' : ''}`}>{emprestimo ? <Undo2 size={18}/> : <Wallet size={18}/>}</span>
          <span className="pc-meio">
            <b>{r.descricao || rotulo}</b>
            <small className="fin-frase">
              {r.descricao && `${rotulo}, `}{dataCurta(r.data)}{r.metodo && `, ${infoMetodo(r.metodo).label}`}
              {aberto && <>, devolvido <Secret>{fmtBRL(devolvido[r.id] ?? 0)}</Secret>, faltam <Secret>{fmtBRL(saldo)}</Secret></>}
              {parcela && aberto && <>, parcela {numeroParcela}/{r.total_parcelas}</>}
              {r.convertido_em && `, virou retirada em ${dataCurta(r.convertido_em)}`}
            </small>
          </span>
          {parcela?.atrasada && aberto && <span className="pc-selo rosa">Atrasada</span>}
          {quitado && <span className="pc-selo verde">Quitado</span>}
          <span className="pc-valor"><Secret>{fmtBRL(Number(r.valor))}</Secret></span>
          <ChevronRight size={17} className="fin-seta" aria-hidden/>
        </button>
      </li>
    );
  };

  return (
    <div className="fin-pilha">
      <p className={`pc-nota ${aDonaDeve > 0 ? 'ambar' : ''}`}><Undo2 size={17}/><span>
        {aDonaDeve > 0 ? <>A dona deve ao estúdio <b><Secret>{fmtBRL(aDonaDeve)}</Secret></b>, de empréstimos ainda não devolvidos.</> : 'Nenhum empréstimo em aberto.'}
      </span></p>
      <section className="pc-painel" aria-label="Retiradas da dona">
        <div className="pc-topo">
          <h2>Retiradas de {nomeDoMes}</h2>
          <div className="fin-acoes">
            <b className="pc-valor"><Secret>{fmtBRL(retiradasMes)}</Secret></b>
            <button type="button" className="cmd-botao pequeno" onClick={onNova}><Plus size={15}/>Registrar</button>
          </div>
        </div>
        {retiradas.length > 0
          ? <ul className="pc-lista">{retiradas.map(linha)}</ul>
          : <Vazio icone={Wallet} titulo="Nenhuma retirada ou empréstimo neste mês">O pró-labore entra aqui e não conta como despesa do estúdio.</Vazio>}
      </section>
      {abertosDeOutrosMeses.length > 0 && (
        <section className="pc-painel" aria-label="Empréstimos em aberto de outros meses">
          <div className="pc-topo"><h2>Empréstimos em aberto de outros meses</h2></div>
          <ul className="pc-lista">{abertosDeOutrosMeses.map(linha)}</ul>
        </section>
      )}
    </div>
  );
}
