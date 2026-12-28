'use client';

/**
 * Busca na agenda inteira (não só no período aberto): cliente, serviço ou profissional. Primeiro o
 * que vem, depois o que já passou. Tocar em um resultado abre o dia dele com o detalhe.
 */
import { useEffect, useState } from 'react';
import { SearchX } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { Retrato } from '@/components/Retrato';
import { Sk } from '@/components/Skeleton';
import { casaBusca, normalizarBusca } from '@shared/busca';
import { mensagemErroBanco } from '@shared/erros';
import { chaveDiaBRT, hojeBRT, horaBRT, instanteMs, rotuloDiaCurto } from '@shared/periodos';
import type { CategoriaCustom } from '@shared/categorias';
import { corDoAg, nomesServicosDoAg, primeiroNome, STATUS, type Ag } from './atendimento';
import { padraoSemAcento } from './visoes';

const supabase = createClient();
/** Quantos mostrar de cada lado (os mais próximos de hoje). */
const LIMITE = 20;
const COLUNAS = `id, data_hora_inicio, data_hora_fim, status, comanda_id,
  cliente:clientes!agendamentos_cliente_id_fkey(id,nome),
  profissional:users!agendamentos_profissional_id_fkey(id,nome),
  servico:servicos(id,nome,duracao_minutos,categoria,categoria_id)`;
const LINHAS = 'agendamento_servicos(servico_id,valor,duracao_minutos,ordem,servico:servicos(id,nome,categoria,categoria_id))';

type Resultado = { proximos: Ag[]; passados: Ag[] };

/** Ids dos cadastros cujo nome tem o termo: o banco aproxima e `casaBusca` decide (sem acento). */
async function idsPeloNome(tabela: 'clientes' | 'servicos', empresaId: string, termo: string): Promise<string[]> {
  const { data, error } = await supabase.from(tabela).select('id, nome').eq('empresa_id', empresaId)
    .ilike('nome', padraoSemAcento(normalizarBusca(termo))).order('nome').limit(150);
  if (error) throw error;
  return ((data ?? []) as { id: string; nome: string }[]).filter(x => casaBusca(termo, x.nome)).map(x => x.id);
}

async function procurar(termo: string, empresaId: string, profissionais: { id: string; nome: string }[], profIds: string[] | null): Promise<Resultado> {
  const [clientes, servicos] = await Promise.all([idsPeloNome('clientes', empresaId, termo), idsPeloNome('servicos', empresaId, termo)]);
  const profs = profissionais.filter(p => casaBusca(termo, p.nome)).map(p => p.id);
  const agora = new Date().toISOString();

  const lado = async (futuro: boolean) => {
    const base = (colunas: string) => {
      let q = supabase.from('agendamentos').select(colunas).eq('empresa_id', empresaId).neq('status', 'cancelado');
      if (profIds) q = q.in('profissional_id', profIds);
      return futuro ? q.gte('data_hora_inicio', agora) : q.lt('data_hora_inicio', agora);
    };
    const ordem = { ascending: futuro };
    const consultas = [
      clientes.length && base(`${COLUNAS}, ${LINHAS}`).in('cliente_id', clientes),
      profs.length && base(`${COLUNAS}, ${LINHAS}`).in('profissional_id', profs),
      servicos.length && base(`${COLUNAS}, ${LINHAS}`).in('servico_id', servicos),
      // O serviço procurado pode ser o segundo do atendimento. O filtro na relação traria só a linha
      // dele, por isso os nomes vêm de uma segunda cópia da relação.
      servicos.length && base(`${COLUNAS}, ${LINHAS}, achado:agendamento_servicos!inner(servico_id)`).in('achado.servico_id', servicos),
    ].filter(q => typeof q !== 'number').map(q => q.order('data_hora_inicio', ordem).limit(LIMITE));
    const respostas = await Promise.all(consultas);
    const erro = respostas.find(r => r.error)?.error;
    if (erro) throw erro;
    const unicos = new Map((respostas.flatMap(r => r.data ?? []) as unknown as Ag[]).map(a => [a.id, a]));
    const sinal = futuro ? 1 : -1;
    return [...unicos.values()].sort((a, b) => sinal * (instanteMs(a.data_hora_inicio) - instanteMs(b.data_hora_inicio))).slice(0, LIMITE);
  };
  const [proximos, passados] = await Promise.all([lado(true), lado(false)]);
  return { proximos, passados };
}

export function AchadosAgenda({ termo, empresaId, profissionais, profIds, categorias, onAbrir, onVoltar }: {
  termo: string;
  empresaId: string;
  profissionais: { id: string; nome: string }[];
  /** Mesmo recorte de profissionais da tela; `null` = todas. */
  profIds: string[] | null;
  categorias: CategoriaCustom[];
  onAbrir: (dia: string, id: string) => void;
  onVoltar: () => void;
}) {
  const [estado, setEstado] = useState<{ termo: string; resultado?: Resultado; erro?: string } | null>(null);
  const [tentativa, tentar] = useState(0);
  const profs = profIds?.join(',') ?? '';

  useEffect(() => {
    let vivo = true;
    const espera = window.setTimeout(() => {
      procurar(termo, empresaId, profissionais, profs ? profs.split(',') : null)
        .then(resultado => { if (vivo) setEstado({ termo, resultado }); })
        .catch(e => { if (vivo) setEstado({ termo, erro: mensagemErroBanco(e as { code?: string; message?: string }, 'procurar na agenda') }); });
    }, 250);
    return () => { vivo = false; clearTimeout(espera); };
  }, [termo, empresaId, profissionais, profs, tentativa]);

  const pronto = estado?.termo === termo ? estado : null;
  const { proximos = [], passados = [] } = pronto?.resultado ?? {};
  const total = proximos.length + passados.length;

  const lista = (titulo: string, itens: Ag[]) => itens.length > 0 && (
    <section>
      <h3>{titulo}{itens.length === LIMITE && <small> ({LIMITE} mais próximos de hoje)</small>}</h3>
      <ul>
        {itens.map(a => {
          const dia = chaveDiaBRT(a.data_hora_inicio);
          return (
            <li key={a.id}>
              <button type="button" onClick={() => onAbrir(dia, a.id)}>
                <Retrato nome={a.cliente?.nome ?? '?'} tam={38} />
                <span className="achado-quem">
                  <b>{a.cliente?.nome ?? 'Sem cliente'}</b>
                  <small><i style={{ background: corDoAg(a, categorias) }} />{nomesServicosDoAg(a)}{a.profissional && ` com ${primeiroNome(a.profissional.nome)}`}</small>
                </span>
                <span className={`situacao ${a.status}`}>{STATUS[a.status]?.label ?? a.status}</span>
                <span className="achado-quando"><b>{dia === hojeBRT() ? 'Hoje' : rotuloDiaCurto(dia)}</b><small>{dia.slice(0, 4) !== hojeBRT().slice(0, 4) && `${dia.slice(0, 4)}, `}{horaBRT(a.data_hora_inicio)}</small></span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );

  return (
    <div className="achados" aria-busy={!pronto} onKeyDown={e => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const botoes = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('li button'));
      const i = botoes.indexOf(e.target as HTMLButtonElement);
      if (i < 0) return;
      e.preventDefault();
      botoes[i + (e.key === 'ArrowDown' ? 1 : -1)]?.focus();
    }}>
      <div className="achados-topo">
        <h2 aria-live="polite">{!pronto ? `Procurando “${termo}”` : pronto.erro ? 'Não deu para procurar' : `${total} ${total === 1 ? 'horário encontrado' : 'horários encontrados'}`}</h2>
        <button type="button" onClick={onVoltar}>Voltar para a agenda</button>
      </div>
      {!pronto ? (
        <div className="flex flex-col gap-3 p-4">{[0, 1, 2].map(i => <Sk key={i} className="h-11 rounded-lg" />)}</div>
      ) : pronto.erro ? (
        <p role="alert" className="achados-vazio">{pronto.erro} <button type="button" onClick={() => { setEstado(null); tentar(tentativa + 1); }}>Tentar de novo</button></p>
      ) : total === 0 ? (
        <p className="achados-vazio"><SearchX size={22} />Nenhum horário com “{termo}”. Tente só o primeiro nome da cliente ou o nome do serviço.</p>
      ) : (
        <>{lista('De hoje em diante', proximos)}{lista('Já passaram', passados)}</>
      )}
    </div>
  );
}
