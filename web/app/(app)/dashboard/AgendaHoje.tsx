'use client';

import { useState } from 'react';
import Link from 'next/link';
import { CalendarDays, ChevronDown, ChevronRight, Clock3, Receipt, UserRound, Wallet, X } from 'lucide-react';
import { Secret } from '@/components/privacy';
import { Retrato } from '@/components/Retrato';
import { Janela } from '@/components/Janela';
import { ObservacoesDoHorario } from '@/components/observacoes/LeituraObservacao';
import { useEditorObservacao, type AlvoObs } from '@/components/observacoes/EditorObservacao';
import { formatarMoeda } from '@shared/moeda';
import type { Atendimento } from './atendimentos';

const rotulos: Record<string, string> = {
  agendado: 'Agendado', confirmado: 'Confirmado', concluido: 'Concluído', faltou: 'Faltou',
};

export function emAberto(a: Atendimento) {
  return a.status === 'agendado' || a.status === 'confirmado';
}

function Situacao({ status }: { status: string }) {
  return <span className={`situacao ${status}`}>{rotulos[status] ?? status}</span>;
}

function Preco({ item }: { item: Atendimento }) {
  return item.pacote ? 'Pacote' : <Secret>{item.valor == null ? '—' : formatarMoeda(Number(item.valor))}</Secret>;
}

/** O ID identifica o atendimento mesmo quando a cliente tem mais de uma comanda no dia. */
export function Detalhe({ item, sair, aoAnotar }: { item: Atendimento; sair: () => void; aoAnotar: (alvo: AlvoObs) => void }) {
  return (
    <Janela titulo="Atendimento de hoje" tipo="detalhe" sair={sair}>
      <div className="janela-topo">
        <h2>Atendimento de hoje</h2>
        <button type="button" className="icone" aria-label="Fechar detalhes" data-dispensar><X size={19} /></button>
      </div>
      <div className="pessoa">
        <Retrato nome={item.nome} tam={52} />
        <div className="min-w-0 wrap-anywhere"><h3>{item.nome}</h3><p>{item.servico}</p></div>
      </div>
      <dl>
        <div>
          <dt><Clock3 size={16} />Horário</dt>
          <dd>{item.inicio}{item.fim && ` – ${item.fim}`}</dd>
        </div>
        <div>
          <dt><UserRound size={16} />Profissional</dt>
          <dd className="text-right wrap-anywhere">{item.profissional}</dd>
        </div>
        <div><dt><CalendarDays size={16} />Situação</dt><dd><Situacao status={item.status} /></dd></div>
        <div><dt><Wallet size={16} />Valor do serviço</dt><dd><Preco item={item} /></dd></div>
      </dl>
      {item.clienteId && item.status !== 'faltou' ? (
        <div className="obs-na-janela">
          <ObservacoesDoHorario cliente={{ id: item.clienteId, nome: item.nome }} servicoIds={item.servicoIds} recado={item.observacao} aoEditar={aoAnotar} />
        </div>
      ) : item.observacao && <p className="observacao whitespace-pre-line wrap-anywhere">{item.observacao}</p>}
      <div className="proximos-passos">
        {item.clienteId ? (
          <Link href={`/clientes/${encodeURIComponent(item.clienteId)}`}>Ver ficha</Link>
        ) : (
          <Link href="/agenda">Ver agenda</Link>
        )}
        {item.comanda && (
          <Link href={`/comanda?atendimento=${encodeURIComponent(item.id)}`}>
            <Receipt size={16} />{item.comanda} comanda
          </Link>
        )}
      </div>
    </Janela>
  );
}

/** Prioriza os horários em aberto. Sem pendências, exibe o dia inteiro. */
export function FilaHoje({ itens }: { itens: Atendimento[] }) {
  const [id, selecionar] = useState<string | null>(null);
  const [tudo, expandir] = useState(false);
  const selecionado = itens.find(a => a.id === id);
  const pendentes = itens.filter(emAberto);
  const podeExpandir = pendentes.length > 0 && pendentes.length < itens.length;
  const { editar, editor } = useEditorObservacao();

  return (
    <>
      <ul className="horarios">
        {(tudo || !podeExpandir ? itens : pendentes).map(item => (
          <li key={item.id}>
            <button type="button" aria-haspopup="dialog" onClick={() => selecionar(item.id)}>
              <time>{item.inicio}</time>
              <Retrato nome={item.nome} tam={34} />
              <span className="cliente-hora min-w-0 wrap-anywhere"><strong>{item.nome}</strong><small>{item.servico}</small></span>
              <span className="prof-hora wrap-anywhere">{item.profissional}</span>
              <span className="valor-hora"><Preco item={item} /></span>
              <Situacao status={item.status} />
              <ChevronRight size={15} />
            </button>
          </li>
        ))}
      </ul>
      {podeExpandir && (
        <button type="button" aria-expanded={tudo} className="ver-dia" onClick={() => expandir(!tudo)}>
          {tudo ? 'Só horários em aberto' : 'Ver todos os horários do dia'}<ChevronDown size={16} />
        </button>
      )}
      {selecionado && <Detalhe item={selecionado} sair={() => selecionar(null)} aoAnotar={alvo => { selecionar(null); editar(alvo); }} />}
      {editor}
    </>
  );
}
