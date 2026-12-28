'use client';

import { useEffect, useState } from 'react';
import { ChevronRight, UserRound, X } from 'lucide-react';
import { buscarTodasOuLancar } from '@shared/kpis-financeiros-consultas';
import { mensagemErroBanco } from '@shared/erros';
import { createClient } from '@/lib/supabase/client';
import { useScrollLock } from '@/lib/useScrollLock';
import { filtrarPorBusca } from '@shared/busca';
import { BarraBusca } from '@/components/BarraBusca';
import { ModalTeclado } from '@/components/ModalTeclado';
import { Retrato } from '@/components/Retrato';
import { Sk } from '@/components/Skeleton';

const supabase = createClient();

export type ClienteEscolhida = { id: string; nome: string; telefone?: string };

/** Quem comprou sem cadastro: mesma identidade usada na lista do dia e no fechamento. */
export const SEM_CADASTRO: ClienteEscolhida = { id: '__sem__', nome: 'Cliente sem cadastro' };

/**
 * Comanda sem horário marcado: a cliente chegou na hora ou só levou um produto. Escolhe quem é e
 * abre a comanda vazia, no dia de hoje.
 */
export function SemHorario({ empresaId, aoEscolher, aoFechar }: {
  empresaId: string;
  aoEscolher: (c: ClienteEscolhida) => void;
  aoFechar: () => void;
}) {
  useScrollLock();
  const [clientes, setClientes] = useState<ClienteEscolhida[] | null>(null);
  const [erro, setErro] = useState('');
  const [tentativa, setTentativa] = useState(0);
  const [busca, setBusca] = useState('');

  useEffect(() => {
    let vivo = true;
    buscarTodasOuLancar<ClienteEscolhida>((de, ate) => supabase.from('clientes').select('id, nome, telefone')
      .eq('empresa_id', empresaId).eq('ativo', true).order('nome').order('id').range(de, ate))
      .then(l => { if (vivo) { setClientes(l); setErro(''); } })
      .catch(e => { if (vivo) setErro(mensagemErroBanco({ message: e instanceof Error ? e.message : '' }, 'carregar as clientes')); });
    return () => { vivo = false; };
  }, [empresaId, tentativa]);

  const achadas = filtrarPorBusca(clientes ?? [], busca, c => [c.nome, c.telefone]);

  return (
    <ModalTeclado aria-label="Abrir comanda sem horário" aoFechar={aoFechar}
      className="bm-modal fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-4">
      <div className="absolute inset-0 bg-black/40" onClick={aoFechar} />
      <div className="cmd-escolha bm-entra-modal">
        <header>
          <div>
            <h2>Comanda sem horário</h2>
            <p>Para quem chegou na hora ou só levou um produto.</p>
          </div>
          <button type="button" className="cmd-icone" aria-label="Fechar" onClick={aoFechar}><X size={18} /></button>
        </header>
        <div className="px-5 pb-2"
          onKeyDown={e => { if (e.key === 'Enter' && achadas.length > 0 && busca.trim()) { e.preventDefault(); aoEscolher(achadas[0]); } }}>
          <BarraBusca valor={busca} onChange={setBusca} placeholder="Buscar por nome ou telefone" ariaLabel="Buscar cliente para a comanda" />
        </div>
        <div className="cmd-escolha-lista">
          <button type="button" onClick={() => aoEscolher(SEM_CADASTRO)}>
            <span className="cmd-escolha-sem"><UserRound size={18} /></span>
            <span><b>Sem cadastro</b><small>Fecha a comanda sem ligar a uma cliente</small></span>
            <ChevronRight size={16} aria-hidden />
          </button>
          {erro ? (
            <div className="cmd-vazio" role="alert"><p>{erro}</p>
              <button type="button" className="cmd-botao" onClick={() => { setErro(''); setTentativa(n => n + 1); }}>Tentar de novo</button>
            </div>
          ) : clientes === null ? (
            <div className="cmd-carregando">{[1, 2, 3, 4].map(i => <span key={i}><Sk className="w-[38px] h-[38px] rounded-full" /><span><Sk className="h-3.5 w-36" /></span></span>)}</div>
          ) : achadas.length === 0 ? (
            <div className="cmd-vazio"><p>{busca.trim() ? `Nenhuma cliente encontrada para “${busca.trim()}”` : 'Nenhuma cliente cadastrada ainda.'}</p></div>
          ) : (
            <>
              {achadas.slice(0, 40).map(c => (
                <button key={c.id} type="button" onClick={() => aoEscolher(c)}>
                  <Retrato nome={c.nome} tam={38} />
                  <span><b>{c.nome}</b>{c.telefone && <small>{c.telefone}</small>}</span>
                  <ChevronRight size={16} aria-hidden />
                </button>
              ))}
              {achadas.length > 40 && <p className="cmd-escolha-mais">Mais {achadas.length - 40}. Digite o nome para encontrar.</p>}
            </>
          )}
        </div>
      </div>
    </ModalTeclado>
  );
}
