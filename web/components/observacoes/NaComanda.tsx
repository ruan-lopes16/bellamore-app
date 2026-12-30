'use client';

/**
 * @file observacoes/NaComanda.tsx
 * As observações dentro da comanda: o lembrete no começo e, com a comanda fechada, o convite para
 * anotar o que mudou, enquanto o atendimento ainda está fresco.
 */
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, Pencil, Plus } from 'lucide-react';
import { Gaveta } from '@/components/Gaveta';
import { usePermissoes } from '@/components/PermissoesProvider';
import { useScrollLock } from '@/lib/useScrollLock';
import { linhasDaObservacao, temAnotacao } from '@shared/observacoes';
import { chaveDiaBRT, hojeBRT } from '@shared/periodos';
import { primeiroNome } from '@shared/saudacao';
import type { AlvoObs } from './EditorObservacao';
import { LinhasDaObservacao, ObservacoesDoHorario, resumoDoHorario, type ClienteObs } from './LeituraObservacao';
import { useObservacoes } from './useObservacoes';

type Props = { cliente: ClienteObs; servicoIds: string[]; recado?: string | null };

/** O que lembrar desta cliente, em poucas linhas. O toque abre a observação inteira. */
export function LembreteDaComanda(p: Props) {
  const obs = useObservacoes([p.cliente.id]);
  const [aberta, setAberta] = useState(false);
  if (!obs.disponivel || obs.carregando || obs.erro) return null;
  const linhas = resumoDoHorario(obs.de(p.cliente.id, p.servicoIds), p.recado);
  if (!linhas.length) return null;
  return (
    <>
      <button type="button" className="obs-comanda" aria-haspopup="dialog" onClick={() => setAberta(true)}>
        <LinhasDaObservacao linhas={linhas} />
        <ChevronRight size={17} aria-hidden />
      </button>
      {aberta && <ObservacaoEmGaveta {...p} aoFechar={() => setAberta(false)} />}
    </>
  );
}

function ObservacaoEmGaveta({ aoFechar, ...p }: Props & { aoFechar: () => void }) {
  useScrollLock();
  return createPortal(
    // Os eventos do portal sobem pela árvore do React: não podem chegar aos atalhos da comanda.
    <div className="contents" onKeyDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
      <Gaveta titulo={p.cliente.nome} apoio="O que lembrar neste atendimento" aoFechar={aoFechar} focoNoFechar>
        <div className="gaveta-corpo"><ObservacoesDoHorario {...p} /></div>
      </Gaveta>
    </div>,
    document.body,
  );
}

/** Um convite por procedimento feito, na tela de comanda concluída. */
export function ObservacaoAoFechar({ cliente, servicoIds, aoEditar }: {
  cliente: ClienteObs; servicoIds: string[]; aoEditar: (alvo: AlvoObs) => void;
}) {
  const { pode } = usePermissoes();
  const obs = useObservacoes([cliente.id]);
  if (!obs.disponivel || obs.carregando || obs.erro || !pode('clientes.editar')) return null;
  const itens = obs.de(cliente.id, servicoIds);
  const hoje = hojeBRT();
  return (
    <>
      {itens.map(item => {
        const tem = temAnotacao(item);
        const deHoje = tem && chaveDiaBRT(item.observacao!.atualizado_em) === hoje;
        const texto = !tem ? `${primeiroNome(cliente.nome)} ainda não tem observação ${itens.length > 1 ? `em ${item.servico.nome.toLowerCase()}` : 'neste serviço'}.`
          : deHoje ? 'Observação atualizada hoje.'
          : linhasDaObservacao([item], hoje).at(-1)?.texto ?? 'Nada marcado para sair no aviso.';
        return (
          <div key={item.servico.id} className="obs-fim">
            <div>
              <b>{itens.length > 1 ? item.servico.nome : tem ? 'Mudou algo no atendimento?' : 'O que lembrar da próxima vez?'}</b>
              <p>{texto}</p>
            </div>
            <button type="button" className="cmd-botao pequeno" aria-haspopup="dialog" onClick={() => aoEditar({ cliente, item })}>
              {tem ? <Pencil size={15} /> : <Plus size={15} />}{tem ? 'Atualizar' : 'Anotar'}
            </button>
          </div>
        );
      })}
    </>
  );
}
