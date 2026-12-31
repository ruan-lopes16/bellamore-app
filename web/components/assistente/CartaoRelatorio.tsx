'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { ChevronRight, Info } from 'lucide-react';
import { Entendi } from './Entendi';
import { pedeComparacao } from '@shared/assistente/conferir';
import { refazerSimulacao, type Relatorio } from '@shared/assistente/relatorios';
import { porcento, type Frase } from '@shared/assistente/frase';
import { exportacaoDoRelatorio } from '@shared/exportacao/assistente';
import { formatarMoeda } from '@shared/moeda';
import { ExportButton } from '@/components/ExportButton';
import { Secret } from '@/components/privacy';
import { useAssistente, type Mensagem } from './AssistenteProvider';

type De<T extends Relatorio['tipo']> = Extract<Relatorio, { tipo: T }>;
/** Barras na tela; o resto fica na tabela. */
const MAXIMO_BARRAS = 8;

const Dinheiro = ({ v, sinal = false }: { v: number; sinal?: boolean }) => <Secret>{sinal && v > 0 ? '+' : ''}{formatarMoeda(v)}</Secret>;

const Texto = ({ frase }: { frase: Frase }) => (
  <p>{frase.map((p, i) => (p.tom === 'valor' ? <Secret key={i}><b>{p.t}</b></Secret> : p.tom === 'forte' ? <b key={i}>{p.t}</b> : p.t))}</p>
);

function Opcoes<T extends string>({ rotulo, itens, atual, escolher }: {
  rotulo: string; itens: readonly (readonly [T, string])[]; atual: T; escolher: (v: T) => void;
}) {
  return (
    <div className="as-opcoes" role="group" aria-label={rotulo}>
      <span aria-hidden>{rotulo}</span>
      {itens.map(([v, nome]) => <button key={v} type="button" aria-pressed={v === atual} onClick={() => { if (v !== atual) escolher(v); }}>{nome}</button>)}
    </div>
  );
}

function Tabela({ cabecalho, linhas }: { cabecalho: string[]; linhas: { chave: string; celulas: ReactNode[] }[] }) {
  return (
    <div className="as-tabela" tabIndex={0} role="region" aria-label="Tabela da resposta">
      <table>
        <thead><tr>{cabecalho.map(c => <th key={c} scope="col">{c}</th>)}</tr></thead>
        <tbody>
          {linhas.map(l => <tr key={l.chave}>{l.celulas.map((c, i) => (i === 0 ? <th key={i} scope="row">{c}</th> : <td key={i}>{c}</td>))}</tr>)}
        </tbody>
      </table>
    </div>
  );
}

function Resumo({ r, comparado }: { r: De<'resumo'>; comparado: boolean }) {
  const compara = comparado && r.linhas.some(l => l.anterior !== null);
  const valor = (v: number | null, formato: 'moeda' | 'numero') => (v === null ? '—' : formato === 'moeda' ? <Dinheiro v={v} /> : v);
  return <Tabela cabecalho={['Indicador', compara ? 'Agora' : 'Valor', ...(compara ? ['Antes'] : [])]}
    linhas={r.linhas.map(l => ({ chave: l.id, celulas: [l.rotulo, valor(l.valor, l.formato), ...(compara ? [valor(l.anterior, l.formato)] : [])] }))} />;
}

function Comparar({ r }: { r: De<'comparar'> }) {
  const [ver, mostrar] = useState<'barras' | 'tabela'>('barras');
  const { itens } = r.comparacao;
  const maior = Math.max(...itens.map(i => i.valor), 0);
  const fora = itens.length - MAXIMO_BARRAS;
  /** Atendimentos em vez de dinheiro: é o que a gestora vê sem a permissão do faturamento. */
  const valor = (v: number) => (r.emQuantidade ? v : <Dinheiro v={v} />);
  return (
    <>
      <Opcoes rotulo="Ver como" itens={[['barras', 'Barras'], ['tabela', 'Tabela']]} atual={ver} escolher={mostrar} />
      <p className="as-total"><span>Total</span><b>{valor(r.comparacao.total)}</b></p>
      {ver === 'tabela'
        ? <Tabela cabecalho={r.emQuantidade ? ['Nome', 'Atendimentos'] : ['Nome', 'Qtd.', 'Total', 'Média']} linhas={itens.map(i => ({
          chave: i.chave, celulas: r.emQuantidade ? [i.nome, i.quantidade] : [i.nome, i.quantidade, <Dinheiro key="v" v={i.valor} />, i.media === null ? '—' : <Dinheiro key="m" v={i.media} />],
        }))} />
        : <>
          <ul className="as-barras">
            {itens.slice(0, MAXIMO_BARRAS).map(i => (
              <li key={i.chave}>
                <span>{i.nome}</span><b>{valor(i.valor)}</b>
                <i aria-hidden><i style={{ width: `${maior > 0 ? Math.max(0, i.valor / maior) * 100 : 0}%` }} /></i>
              </li>
            ))}
          </ul>
          {fora > 0 && <p className="as-apoio">Mais {fora} na tabela.</p>}
        </>}
    </>
  );
}

/** O que ajudou o lucro vai para a direita; o que tirou, para a esquerda. */
function Lucro({ r }: { r: De<'explicar_lucro'> }) {
  const maior = Math.max(...r.partes.map(p => Math.abs(p.valor)), 0.01);
  return (
    <>
      <p className="as-de-para"><span>Antes <b><Dinheiro v={r.lucroAnterior} /></b></span><span>Agora <b><Dinheiro v={r.lucroAtual} /></b></span></p>
      <ul className="as-efeitos">
        {r.partes.map(p => (
          <li key={p.rotulo} data-sinal={p.valor >= 0 ? 'mais' : 'menos'}>
            <span>{p.rotulo}</span>
            <i aria-hidden><i style={{ width: `${(Math.abs(p.valor) / maior) * 50}%` }} /></i>
            <b><Dinheiro v={p.valor} sinal /></b>
          </li>
        ))}
      </ul>
    </>
  );
}

function Simular({ r, id }: { r: De<'simular_comissao'>; id: number }) {
  const { simular } = useAssistente();
  const s = r.simulacao;
  const nova = porcento(s.percentual);
  return (
    <>
      <label className="as-regua">
        <span>Nova comissão <b>{nova}</b></span>
        <input type="range" min={0} max={100} step={0.5} value={s.percentual} aria-valuetext={nova}
          onChange={e => simular(id, refazerSimulacao(r.pessoa, r.base, Number(e.target.value)))} />
      </label>
      <Tabela cabecalho={['Valores', s.percentualAtual === null ? 'Hoje' : `Hoje, ${porcento(s.percentualAtual)}`, `Com ${nova}`]} linhas={[
        { chave: 'comissao', celulas: ['Comissão', <Dinheiro key="a" v={s.comissaoAtual} />, <Dinheiro key="n" v={s.comissaoNova} />] },
        { chave: 'lucro', celulas: ['Lucro do estúdio', <Dinheiro key="a" v={s.lucroAtual} />, <Dinheiro key="n" v={s.lucroNovo} />] },
      ]} />
    </>
  );
}

const Margem = ({ r }: { r: De<'margem_servicos'> }) => (
  <Tabela cabecalho={['Serviço', 'Preço', 'Sobra', 'Por hora']} linhas={r.itens.map(i => ({
    chave: i.id, celulas: [i.nome, <Dinheiro key="p" v={i.preco} />, <Dinheiro key="s" v={i.sobra} />, <b key="h"><Dinheiro v={i.porHora} /></b>],
  }))} />
);

function Ausentes({ r }: { r: De<'clientes_ausentes'> }) {
  const { fechar } = useAssistente();
  const [tudo, abrir] = useState(false);
  const lista = tudo ? r.clientes : r.clientes.slice(0, 10);
  return (
    <>
      <ul className="as-clientes">
        {lista.map(c => (
          <li key={c.clienteId}>
            <Link href={`/clientes/${encodeURIComponent(c.clienteId)}`} onClick={fechar}>
              <span><b>{c.nome}</b><small>Última visita há {c.diasSemVisita} dias</small></span><ChevronRight size={17} aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
      {r.clientes.length > lista.length && <div><button type="button" className="cmd-botao pequeno" onClick={() => abrir(true)}>Ver todas ({r.clientes.length})</button></div>}
    </>
  );
}

function Corpo({ r, id, comparado }: { r: Relatorio; id: number; comparado: boolean }) {
  switch (r.tipo) {
    case 'resumo': return <Resumo r={r} comparado={comparado} />;
    case 'comparar': return <Comparar r={r} />;
    case 'explicar_lucro': return <Lucro r={r} />;
    case 'simular_comissao': return <Simular r={r} id={id} />;
    case 'margem_servicos': return r.itens.length ? <Margem r={r} /> : null;
    case 'clientes_ausentes': return r.clientes.length ? <Ausentes r={r} /> : null;
  }
}

const temLinhas = (r: Relatorio) => (r.tipo === 'margem_servicos' ? r.itens.length > 0 : r.tipo === 'clientes_ausentes' ? r.clientes.length > 0 : true);

/** Pediu um número só (faturamento de alguém, um serviço, o Pix): a frase já é a resposta. */
const direta = (r: Relatorio, m: Mensagem) => (r.tipo === 'resumo' ? r.indicador !== 'geral'
  : r.tipo === 'comparar' && m.pedido?.tipo === 'comparar' && (!!m.pedido.metodo || (!!m.pedido.servico && m.pedido.agrupar === 'servico')));

/** `r` nulo: período sem movimento. Fica só o que foi entendido, para tentar outro. */
export function CartaoRelatorio({ m, r }: { m: Mensagem; r: Relatorio | null }) {
  const pediu = pedeComparacao(m.pergunta);
  const [aberto, abrir] = useState(false);
  const [comparado, comparar] = useState(pediu);
  if (!r) return <Entendi m={m} />;
  const buscando = m.estado === 'buscando';
  const curta = direta(r, m);
  const mostraCartao = !curta || aberto;
  // Aviso sobre comparação só interessa a quem está comparando.
  const notas = r.notas.filter(n => comparado || !n.startsWith('Sem comparação'));
  // O arquivo leva o que está na tela: sem comparação, sem a coluna "Antes".
  const exportar = temLinhas(r)
    ? exportacaoDoRelatorio(r.tipo === 'resumo' && !comparado ? { ...r, notas, linhas: r.linhas.map(l => ({ ...l, anterior: null })) } : r) : null;
  const temAntes = r.tipo === 'resumo' && r.linhas.some(l => l.anterior !== null);
  const avisos = (lista: string[]) => lista.map(n => <p key={n} className="as-nota"><Info size={15} aria-hidden />{n}</p>);
  return (
    <>
      <Entendi m={m} />
      <div className="as-frase" data-buscando={buscando || undefined}>
        <Texto frase={r.texto} />
        {r.tipo === 'resumo' && comparado && r.mudanca && <Texto frase={r.mudanca} />}
      </div>
      {buscando && <p className="as-espera" role="status"><i aria-hidden />Atualizando…</p>}
      {!mostraCartao && avisos(notas)}
      {mostraCartao && (
        <section className="as-cartao" aria-label={r.titulo} data-buscando={buscando || undefined}>
          <div className="as-topo">
            <h3>{r.titulo}</h3>
            {exportar && <ExportButton variant="icone" disabled={buscando} definicao={exportar.definicao} getLinhas={() => exportar.linhas} />}
          </div>
          <div className="as-corpo" inert={buscando}><Corpo r={r} id={m.id} comparado={comparado} /></div>
          {avisos([...notas, r.fonte])}
        </section>
      )}
      {(curta || temAntes) && (
        <div className="as-escolhas">
          {curta && <button type="button" className="cmd-botao pequeno" aria-expanded={aberto} onClick={() => abrir(!aberto)}>{aberto ? 'Fechar detalhes' : 'Ver detalhes'}</button>}
          {temAntes && <button type="button" className="cmd-botao pequeno" aria-pressed={comparado} onClick={() => comparar(!comparado)}>{comparado ? 'Tirar comparação' : 'Comparar com antes'}</button>}
        </div>
      )}
    </>
  );
}
