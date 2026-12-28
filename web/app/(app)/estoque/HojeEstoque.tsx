'use client';

/** Aba "Hoje" do Estoque: o que aconteceu (quatro botões), o que falta comprar e o que mexeu por último. */
import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CircleCheck, Hand, PackageMinus, PackagePlus, PackageSearch, ShoppingBag } from 'lucide-react';
import { Vazio } from '@/components/Vazio';
import { formatarQuantidadeBR, statusEstoque } from '@shared/estoque';
import { sugestaoCompra } from '@shared/estoque-compra';
import type { MovimentoEstoque, ProdutoEstoque } from '@shared/estoque-consultas';
import { Desenho, ErroDeCarga, LinhaMovimento, LinhasCarregando, Nivel } from './pecas';

/** Quantos produtos em falta aparecem antes de "Ver todos". */
const FALTA_A_VISTA = 6;

export function HojeEstoque({ loading, produtos, alertas, movimentos, loadingMov, erroMov, compras, podeVender, onComprar, onSaida, onEntrada, onVerMovimentos, onTentarMov }: {
  loading: boolean;
  produtos: Map<string, ProdutoEstoque>;
  alertas: ProdutoEstoque[];
  movimentos: MovimentoEstoque[];
  loadingMov: boolean;
  erroMov: string;
  /** Migration 112 aplicada: sem ela, "Comprei" vira a entrada simples. */
  compras: boolean;
  podeVender: boolean;
  onComprar: (iniciais: ProdutoEstoque[]) => void;
  onSaida: (grupo: 'uso' | 'perda') => void;
  onEntrada: () => void;
  onVerMovimentos: () => void;
  onTentarMov: () => void;
}) {
  const [todos, setTodos] = useState(false);
  const falta = [...alertas].sort((a, b) =>
    Number(statusEstoque(b.estoque_atual, b.estoque_minimo) === 'critico') - Number(statusEstoque(a.estoque_atual, a.estoque_minimo) === 'critico')
    || a.nome.localeCompare(b.nome, 'pt-BR'));
  const aVista = todos ? falta : falta.slice(0, FALTA_A_VISTA);
  const conteudo = (Icone: typeof ShoppingBag, titulo: string, apoio: string, cor = '') => (
    <>
      <span aria-hidden className={`pc-icone ${cor}`}><Icone size={22} strokeWidth={1.8}/></span>
      <span><b>{titulo}</b><small>{apoio}</small></span>
    </>
  );
  return (
    <>
      <section aria-label="O que aconteceu?" className={`es-acoes ${podeVender ? '' : 'tres'}`}>
        <button type="button" data-item className="es-acao" disabled={loading} onClick={() => (compras ? onComprar([]) : onEntrada())}>
          {conteudo(PackagePlus, 'Comprei', compras ? 'Quantidade e quanto pagou' : 'Chegou produto', 'verde')}
        </button>
        <button type="button" data-item className="es-acao" disabled={loading} onClick={() => onSaida('uso')}>
          {conteudo(Hand, 'Usei', 'Atendimento, limpeza, teste')}
        </button>
        {podeVender && (
          <Link href="/vendas" data-item className="es-acao">
            {conteudo(ShoppingBag, 'Vendi', 'Abre a tela de Vendas')}
          </Link>
        )}
        <button type="button" data-item className="es-acao" disabled={loading} onClick={() => onSaida('perda')}>
          {conteudo(PackageMinus, 'Perdi ou venceu', 'Venceu, quebrou ou sumiu', 'rosa')}
        </button>
      </section>

      <div className="es-duas">
        <section className="pc-painel" aria-label="Precisa comprar">
          <div className="pc-topo">
            <h2>Precisa comprar</h2>
            {compras && falta.length > 1 && <button type="button" className="pc-link" onClick={() => onComprar(falta)}>Comprei a lista toda</button>}
          </div>
          {loading ? <LinhasCarregando/>
            : falta.length === 0 ? (
              produtos.size === 0
                ? <Vazio icone={PackageSearch} titulo="Nenhum produto cadastrado ainda">Toque em Comprei ou cadastre na aba Produtos.</Vazio>
                : <Vazio icone={CircleCheck} titulo="Está tudo em dia">Nenhum produto abaixo do mínimo.</Vazio>
            ) : <>
              <ul className="pc-lista">
                {aVista.map(p => {
                  const acabou = p.estoque_atual <= 0;
                  return (
                    <li key={p.id} className="pc-linha">
                      <Desenho produto={p}/>
                      <span className="pc-meio es-falta">
                        <b>{p.nome}</b>
                        <Nivel atual={p.estoque_atual} minimo={p.estoque_minimo}/>
                        <small>
                          <span className={acabou ? 'rosa' : 'ambar'}>{acabou ? 'Acabou' : `Restam ${formatarQuantidadeBR(p.estoque_atual)} ${p.unidade}`}</span>
                          , compre {formatarQuantidadeBR(sugestaoCompra(p))} {p.unidade}
                        </small>
                      </span>
                      {compras && <button type="button" className="cmd-botao pequeno" onClick={() => onComprar([p])} aria-label={`Comprei ${p.nome}`}>Comprei</button>}
                    </li>
                  );
                })}
              </ul>
              {falta.length > FALTA_A_VISTA && (
                <div className="pc-rodape">
                  <span>{falta.length} produtos</span>
                  <button type="button" className="pc-link" aria-expanded={todos} onClick={() => setTodos(!todos)}>{todos ? 'Ver menos' : 'Ver todos'}</button>
                </div>
              )}
            </>}
        </section>

        <section className="pc-painel" aria-label="Últimas movimentações">
          <div className="pc-topo">
            <h2>Últimas do mês</h2>
            <button type="button" className="pc-link" onClick={onVerMovimentos}>Ver todas<ArrowRight size={16}/></button>
          </div>
          {loadingMov || loading ? <LinhasCarregando n={5}/>
            : erroMov ? <div className="pc-corpo"><ErroDeCarga tentar={onTentarMov}>{erroMov}</ErroDeCarga></div>
            : movimentos.length === 0 ? <Vazio icone={PackageSearch} titulo="Nenhuma movimentação neste mês">Compras, usos e vendas aparecem aqui.</Vazio>
            : <ul className="pc-lista">{movimentos.slice(0, 5).map(m => <LinhaMovimento key={m.id} m={m} produto={produtos.get(m.produto_id)}/>)}</ul>}
        </section>
      </div>
    </>
  );
}
