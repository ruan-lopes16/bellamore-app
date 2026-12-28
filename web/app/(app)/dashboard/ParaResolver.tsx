'use client';

import { useState, useTransition, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Ban, Banknote, Check, CircleCheck, Package, Percent, Receipt } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { AvisoTela, type AvisoDeTela } from '@/components/AvisoTela';
import { Secret } from '@/components/privacy';
import { buildDespesaPagamentoUpdate, formatValorMonetarioInput } from '@shared/despesas';
import { formatarMoeda } from '@shared/moeda';
import { diasEntre, hojeBRT } from '@shared/periodos';

const supabase = createClient();

export type Pendencias = {
  comandas: { id: string; titulo: string; detalhe: string }[];
  /** Comandas além das listadas (a lista mostra só as mais antigas). */
  outrasComandas: number;
  bloqueios: { id: string; titulo: string; detalhe: string }[];
  outrosBloqueios: number;
  despesas: { id: string; descricao: string; valor: number; vencimento: string }[];
  comissoes: number;
  estoque: { quantidade: number; nomes: string };
};

function vence(dia: string, hoje: string): string {
  const n = diasEntre(hoje, dia);
  return n <= 0 ? 'Vence hoje' : n === 1 ? 'Vence amanhã' : `Vence em ${n} dias (${dia.slice(8, 10)}/${dia.slice(5, 7)})`;
}

function Linha({ icone: Icone, tom, titulo, detalhe, children }: {
  icone: React.ElementType; tom: 'rosa' | 'ambar'; titulo: ReactNode; detalhe: ReactNode; children: ReactNode;
}) {
  return (
    <li className="resolver">
      <span className={`resolver-icone ${tom}`}><Icone size={17} strokeWidth={2} /></span>
      <span className="min-w-0 flex-1 wrap-anywhere"><b>{titulo}</b><small>{detalhe}</small></span>
      {children}
    </li>
  );
}

/**
 * O que espera por alguém hoje. Pagar uma despesa e responder a um pedido de bloqueio acontecem aqui
 * mesmo; o resto leva para a tela certa.
 */
export function ParaResolver({ itens, hoje, meuId, podePagar }: {
  itens: Pendencias; hoje: string; meuId: string; podePagar: boolean;
}) {
  const router = useRouter();
  const [, atualizar] = useTransition();
  const [ocupado, ocupar] = useState<string | null>(null);
  /** Resolvidos nesta tela: mostram "Feito" até os dados novos chegarem sem eles. */
  const [feitos, marcar] = useState<ReadonlySet<string>>(new Set());
  const [recusando, recusar] = useState<string | null>(null);
  const [aviso, avisar] = useState<AvisoDeTela | null>(null);

  const dizer = (texto: string, extra: Partial<AvisoDeTela> = {}) => avisar(atual => ({ chave: (atual?.chave ?? 0) + 1, texto, ...extra }));
  const concluir = (id: string, sim = true) => {
    marcar(prev => { const novo = new Set(prev); if (sim) novo.add(id); else novo.delete(id); return novo; });
    atualizar(() => router.refresh());
  };

  async function pagar(d: Pendencias['despesas'][number]) {
    if (ocupado) return;
    ocupar(d.id);
    const dados = buildDespesaPagamentoUpdate(hojeBRT(), formatValorMonetarioInput(d.valor));
    // .select('id'): a RLS recusando o UPDATE devolve 0 linhas sem erro (sucesso falso).
    const r = dados && await supabase.from('despesas').update(dados).eq('id', d.id).eq('status', 'pendente').select('id');
    ocupar(null);
    if (!r || r.error || !r.data?.length) {
      dizer(r?.error?.message ?? 'Não foi possível pagar: a despesa mudou ou você não tem permissão.', { erro: true });
      atualizar(() => router.refresh());
      return;
    }
    concluir(d.id);
    dizer(`${d.descricao} paga`, { desfazer: () => void desfazer(d) });
  }

  async function desfazer(d: Pendencias['despesas'][number]) {
    const { data, error } = await supabase.from('despesas')
      .update({ status: 'pendente', data_pagamento: null, valor: d.valor })
      .eq('id', d.id).eq('status', 'pago').select('id');
    if (error || !data?.length) { dizer(error?.message ?? 'Não foi possível desfazer o pagamento.', { erro: true }); return; }
    concluir(d.id, false);
  }

  async function responder(b: Pendencias['bloqueios'][number], aprovar: boolean) {
    if (ocupado) return;
    ocupar(b.id);
    const tabela = supabase.from('agenda_bloqueios');
    const { data, error } = await (aprovar
      ? tabela.update({ situacao: 'aprovado', revisado_por: meuId, revisado_em: new Date().toISOString() })
      : tabela.delete()).eq('id', b.id).eq('situacao', 'pendente').select('id');
    ocupar(null);
    recusar(null);
    if (error || !data?.length) {
      dizer(error?.message ?? 'Esse pedido já foi respondido ou você não tem permissão.', { erro: true });
      atualizar(() => router.refresh());
      return;
    }
    concluir(b.id);
    dizer(aprovar ? 'Bloqueio aprovado' : 'Pedido recusado');
  }

  const feito = <span className="resolver-feito" role="status"><Check size={16} strokeWidth={2.4} />Feito</span>;
  const total = itens.comandas.length + (itens.outrasComandas > 0 ? 1 : 0) + itens.bloqueios.length + (itens.outrosBloqueios > 0 ? 1 : 0)
    + itens.despesas.length + (itens.comissoes > 0 ? 1 : 0) + (itens.estoque.quantidade > 0 ? 1 : 0);
  const aFazer = total - [...itens.bloqueios, ...itens.despesas].filter(x => feitos.has(x.id)).length;

  return (
    <section className="resolver-painel" aria-label="Para resolver">
      <div className="resolver-titulo">
        <h2>Para resolver</h2>
        {aFazer > 0 && <span key={aFazer}>{aFazer}</span>}
      </div>
      {total === 0 ? (
        <div className="resolver-vazio">
          <CircleCheck size={30} strokeWidth={1.6} /><b>Tudo em dia</b>
          <p>Nenhuma conta, comanda ou pedido esperando você.</p>
        </div>
      ) : (
        <ul>
          {itens.comandas.map(c => (
            <Linha key={c.id} icone={Receipt} tom="rosa" titulo={c.titulo} detalhe={c.detalhe}>
              <Link className="resolver-acao press" href={`/comanda?atendimento=${encodeURIComponent(c.id)}`} aria-label={`Fechar: ${c.titulo}`}>Fechar</Link>
            </Linha>
          ))}
          {itens.outrasComandas > 0 && (
            <Linha icone={Receipt} tom="rosa" detalhe="Atendimentos que já terminaram e não viraram comanda"
              titulo={itens.outrasComandas === 1 ? 'Mais 1 comanda não fechada' : `Mais ${itens.outrasComandas} comandas não fechadas`}>
              <Link className="resolver-acao press" href="/comanda">Ver</Link>
            </Linha>
          )}
          {itens.bloqueios.map(b => (
            <Linha key={b.id} icone={Ban} tom="ambar" titulo={b.titulo} detalhe={b.detalhe}>
              {feitos.has(b.id) ? feito : recusando === b.id ? (
                <span className="resolver-par">
                  <button type="button" className="resolver-acao press" onClick={() => recusar(null)}>Voltar</button>
                  <button type="button" className="resolver-acao nao press" disabled={ocupado !== null} autoFocus onClick={() => void responder(b, false)}>Recusar</button>
                </span>
              ) : (
                <span className="resolver-par">
                  <button type="button" className="resolver-acao press" onClick={() => recusar(b.id)} aria-label={`Recusar: ${b.titulo}`}>Recusar</button>
                  <button type="button" className="resolver-acao sim press" disabled={ocupado !== null} onClick={() => void responder(b, true)} aria-label={`Aprovar: ${b.titulo}`}>Aprovar</button>
                </span>
              )}
            </Linha>
          ))}
          {itens.outrosBloqueios > 0 && (
            <Linha icone={Ban} tom="ambar" detalhe="Pedidos esperando sua resposta na agenda"
              titulo={itens.outrosBloqueios === 1 ? 'Mais 1 pedido de bloqueio' : `Mais ${itens.outrosBloqueios} pedidos de bloqueio`}>
              <Link className="resolver-acao press" href="/agenda">Ver</Link>
            </Linha>
          )}
          {itens.despesas.map(d => (
            <Linha key={d.id} icone={Banknote} tom={diasEntre(hoje, d.vencimento) <= 1 ? 'rosa' : 'ambar'}
              titulo={<>{d.descricao}, <Secret>{formatarMoeda(d.valor)}</Secret></>} detalhe={vence(d.vencimento, hoje)}>
              {feitos.has(d.id) ? feito : podePagar ? (
                <button type="button" className="resolver-acao sim press" disabled={ocupado !== null} onClick={() => void pagar(d)} aria-label={`Marcar como paga: ${d.descricao}`}>Pagar</button>
              ) : <Link className="resolver-acao press" href="/financeiro">Ver</Link>}
            </Linha>
          ))}
          {itens.comissoes > 0 && (
            <Linha icone={Percent} tom="ambar" titulo="Comissões a pagar" detalhe={<><Secret>{formatarMoeda(itens.comissoes)}</Secret> pendentes</>}>
              <Link className="resolver-acao press" href="/comissoes" aria-label="Ver comissões a pagar">Ver</Link>
            </Linha>
          )}
          {itens.estoque.quantidade > 0 && (
            <Linha icone={Package} tom="ambar" detalhe={itens.estoque.nomes}
              titulo={`${itens.estoque.quantidade} ${itens.estoque.quantidade === 1 ? 'produto com estoque baixo' : 'produtos com estoque baixo'}`}>
              <Link className="resolver-acao press" href="/estoque" aria-label="Ver produtos com estoque baixo">Ver</Link>
            </Linha>
          )}
        </ul>
      )}
      <AvisoTela aviso={aviso} sair={() => avisar(null)} />
    </section>
  );
}
