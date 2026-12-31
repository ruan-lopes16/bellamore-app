'use client';

import Link from 'next/link';
import { useEffect, useRef, type KeyboardEvent } from 'react';
import { AlertCircle, ArrowRight, ArrowUp, Info, Square } from 'lucide-react';
import type { TipoPedido } from '@shared/assistente/pedido';
import type { Sugestao } from '@shared/assistente/relatorios';
import { MENSAGEM_ASSISTENTE } from '@shared/assistente/evento';
import { perfilDoAssistente } from '@shared/assistente/acesso';
import { APRESENTACAO } from '@shared/assistente/telas';
import { sugestoesPara } from '@shared/assistente/relatorios';
import { CAMPO_ASSISTENTE, useAssistente, type Mensagem } from './AssistenteProvider';
import { CartaoRelatorio } from './CartaoRelatorio';

const PASSO: Record<TipoPedido, string> = {
  resumo: 'Somando os números', comparar: 'Somando os atendimentos', explicar_lucro: 'Comparando os períodos',
  simular_comissao: 'Refazendo as contas', margem_servicos: 'Calculando o que sobra', clientes_ausentes: 'Procurando quem não voltou',
  ajuda: 'Buscando o passo a passo', fora: 'Procurando',
};
const LIMITE = 500;

export function ListaSugestoes({ itens }: { itens: Sugestao[] }) {
  const { pedir } = useAssistente();
  return (
    <ul className="as-ideias">
      {itens.map(s => (
        <li key={s.texto}><button type="button" onClick={() => pedir(s)}><span>{s.texto}</span><ArrowRight size={16} aria-hidden /></button></li>
      ))}
    </ul>
  );
}

function RespostaDaMensagem({ m }: { m: Mensagem }) {
  const { mudar, repetir, fechar, usuario } = useAssistente();
  if (m.estado === 'erro') {
    // Cota, chave e permissão não mudam ao repetir a pergunta: oferece o que ainda funciona.
    const semVolta = m.motivo === 'cota' || m.motivo === 'desligado' || m.motivo === 'sem_permissao';
    return (
      <>
        <div role="alert" className="cmd-aviso erro">
          <AlertCircle size={18} aria-hidden /><span>{m.erro}</span>
          {!semVolta && <button type="button" className="cmd-botao pequeno" onClick={() => repetir(m.id)}>Tentar de novo</button>}
        </div>
        {semVolta && m.motivo !== 'sem_permissao' && <ListaSugestoes itens={sugestoesPara(usuario).slice(0, 3)} />}
      </>
    );
  }
  const r = m.resposta;
  if (!r || (m.estado === 'buscando' && r.estado !== 'pronto')) return <p className="as-espera" role="status"><i aria-hidden />{m.tipo ? PASSO[m.tipo] : 'Lendo a sua pergunta'}…</p>;
  switch (r.estado) {
    case 'pronto': return <CartaoRelatorio m={m} r={r.relatorio} />;
    case 'vazio': return <><p>{r.texto}</p><CartaoRelatorio m={m} r={null} /></>;
    case 'sem_acesso':
    case 'nao_sei': return <><p>{r.texto}</p><ListaSugestoes itens={r.sugestoes} /></>;
    case 'escolher_pessoa': return (
      <>
        <p>{r.texto}</p>
        <div className="as-escolhas" role="group" aria-label="Pessoas">
          {r.opcoes.map(p => <button key={p.id} type="button" className="cmd-botao pequeno" onClick={() => mudar(m.id, m.pedido!, p.id)}>{p.nome}{!p.ativo && ' (inativa)'}</button>)}
        </div>
      </>
    );
    case 'confirmar': return (
      <>
        <p>{r.texto}</p>
        <div className="as-escolhas" role="group" aria-label="O que você quis dizer">
          {r.opcoes.map(o => <button key={o.texto} type="button" className="cmd-botao pequeno" onClick={() => mudar(m.id, o.pedido)}>{o.texto}</button>)}
        </div>
      </>
    );
    case 'ajuda': return (
      <section className="as-cartao" aria-label={r.ajuda.titulo}>
        <h3>{r.ajuda.titulo}</h3>
        <ol>{r.ajuda.passos.map(p => <li key={p}>{p}</li>)}</ol>
        {[...(r.ajuda.nota ? [r.ajuda.nota] : []), ...r.notas].map(n => <p key={n} className="as-nota"><Info size={15} aria-hidden />{n}</p>)}
        <div><Link href={r.ajuda.ir.href} onClick={fechar} className="cmd-botao pequeno">{r.ajuda.ir.rotulo}</Link></div>
      </section>
    );
  }
}

export function Conversa() {
  const { mensagens } = useAssistente();
  const fim = useRef<HTMLElement>(null);
  const ultima = mensagens.at(-1);
  // Leva à pergunta nova e, de novo, quando a resposta chega: só então há altura para rolar até ela.
  const chegou = !!ultima && ultima.estado !== 'lendo' && !!(ultima.resposta || ultima.erro);
  useEffect(() => {
    const calmo = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    fim.current?.scrollIntoView?.({ block: 'start', behavior: calmo ? 'auto' : 'smooth' });
  }, [ultima?.id, chegou]);
  return mensagens.map(m => (
    <article key={m.id} ref={m === ultima ? fim : undefined} className="as-msg">
      <h2>{m.pergunta}</h2>
      <div className="as-resposta" aria-live="polite" aria-busy={m.estado === 'lendo' || m.estado === 'buscando'}>
        <RespostaDaMensagem m={m} />
      </div>
    </article>
  ));
}

export function CampoPergunta() {
  const { rascunho, escrever, perguntar, ocupado, parar, escrita, usuario } = useAssistente();
  const enviar = () => perguntar(rascunho);
  function teclar(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    if (!e.repeat) enviar();
  }
  return (
    <>
      <form className="as-campo" onSubmit={e => { e.preventDefault(); enviar(); }}>
        <textarea id={CAMPO_ASSISTENTE} rows={1} maxLength={LIMITE} value={rascunho} disabled={!escrita}
          onChange={e => escrever(e.target.value)} onKeyDown={teclar}
          placeholder={escrita ? APRESENTACAO[perfilDoAssistente(usuario)].campo : 'Escolha uma pergunta pronta'} aria-label="Pergunte ao Assistente" aria-describedby="assistente-aviso" />
        {ocupado
          ? <button type="button" onClick={parar} aria-label="Parar" title="Parar"><Square size={15} fill="currentColor" /></button>
          : <button type="submit" disabled={!rascunho.trim() || !escrita} aria-label="Enviar" title="Enviar"><ArrowUp size={19} /></button>}
      </form>
      <p id="assistente-aviso" className="as-aviso">
        {escrita ? 'Não escreva dados de saúde, documentos ou senhas.' : MENSAGEM_ASSISTENTE.desligado}
      </p>
    </>
  );
}
