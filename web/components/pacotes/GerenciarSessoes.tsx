'use client';

/**
 * @file GerenciarSessoes.tsx
 * Sessões de um pacote vendido, dentro da gaveta dele: listar, lançar avulsa, vincular atendimento concluído, editar e
 * excluir (com confirmação). Toda escrita em `pacote_uso` vai com `.select('id')` e é conferida por
 * `erroEscritaPacoteUso`: desde a 093 só escreve quem tem "pacotes.vender", ou o atendimento é dela
 * / "agenda.gerenciar_outras" — a RLS recusa devolvendo 0 linhas.
 */
import { useEffect, useState } from 'react';
import { AlertCircle, CalendarCheck, Pencil, Plus, Trash2 } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { EntradaData } from '@/components/EntradaData';
import { createClient } from '@/lib/supabase/client';
import { Sessoes } from '@/components/Campos';
import { Sk } from '@/components/Skeleton';
import { SearchSelect } from '@/components/SearchSelect';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { desfazerVinculoPacote, erroEscritaPacoteUso } from '@shared/pacotes-consultas';
import { buscarTodasOuLancar } from '@shared/kpis-financeiros-consultas';
import { mensagemErroBanco } from '@shared/erros';
import { hojeBRT } from '@shared/periodos';
import { TITULO_EXCLUIR_SESSAO, textoExcluirSessao } from '@shared/pacotes';
import { atendimentosVinculaveis } from '@shared/permissoes';

const supabase = createClient();

type PacoteUsoRow = {
  id: string;
  servico_id: string | null;
  agendamento_id: string | null;
  observacao: string | null;
  created_at: string;
  servico?: { nome: string } | null;
};
type AgConcluido = {
  id: string; data_hora_inicio: string; servico_id: string | null; profissional_id: string | null;
  /** Pacote a que o atendimento já estava ligado (ex.: combo); o desfazer volta a ele. */
  pacote_cliente_id: string | null;
  servico?: { nome: string } | null;
};

/** Pacote vendido aberto na gaveta. `total` null = sessões ilimitadas. */
export type PacoteParaSessoes = {
  id: string;
  cliente: { id: string; nome: string };
  pacote: { nome: string; servicos: { servico_id: string; nome: string }[] };
  total: number | null;
};

export function GerenciarSessoes({
  pc, empresaId, podeLancarAvulsa, vincularDeOutras, onChanged,
}: {
  pc:        PacoteParaSessoes;
  empresaId: string;
  /** Sessão sem atendimento só com "pacotes.vender" (acoesPacoteVendido, igual à RLS da 093). */
  podeLancarAvulsa: boolean;
  /** Sem "agenda.gerenciar_outras" só os atendimentos da própria pessoa podem ser vinculados. */
  vincularDeOutras: boolean;
  onChanged: () => void;   // recarrega a página; NÃO fecha a gaveta
}) {
  const servicosPac = pc.pacote.servicos;
  const servUnicoId = servicosPac.length === 1 ? servicosPac[0].servico_id : '';
  const opcServico = servicosPac.map(s => ({ value: s.servico_id, label: s.nome }));

  const [sessoes,    setSessoes]    = useState<PacoteUsoRow[]>([]);
  const [candidatos, setCandidatos] = useState<AgConcluido[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [erroCarga,  setErroCarga]  = useState<string | null>(null);
  const [erro,       setErro]       = useState('');
  const [busy,       setBusy]       = useState(false);

  // adicionar avulsa
  const [addOpen,  setAddOpen]  = useState(false);
  const [novoServ, setNovoServ] = useState(servUnicoId);
  const [novaData, setNovaData] = useState(() => hojeBRT());
  const [novaObs,  setNovaObs]  = useState('');

  // vincular atendimento
  const [vincOpen, setVincOpen] = useState(false);
  const [vincAg,   setVincAg]   = useState('');

  // edição de sessão
  const [editId,  setEditId]  = useState<string | null>(null);
  const [edServ,  setEdServ]  = useState('');
  const [edData,  setEdData]  = useState('');
  const [edObs,   setEdObs]   = useState('');

  // exclusão (com confirmação)
  const [confirmExcluir, setConfirmExcluir] = useState<PacoteUsoRow | null>(null);

  async function carregar() {
    setLoading(true); setErroCarga(null);
    const { data: { user } } = await supabase.auth.getUser();
    const [rUso, rAg, rLink] = await Promise.all([
      supabase.from('pacote_uso')
        .select('id, servico_id, agendamento_id, observacao, created_at, servico:servicos(nome)')
        .eq('pacote_cliente_id', pc.id).order('created_at', { ascending: false }),
      supabase.from('agendamentos')
        // pacote_cliente_id: o desfazer do vínculo volta ao valor anterior (atendimento de combo segue no combo).
        .select('id, data_hora_inicio, servico_id, pacote_cliente_id, profissional_id, servico:servicos(nome)')
        .eq('empresa_id', empresaId).eq('cliente_id', pc.cliente.id).eq('status', 'concluido')
        .order('data_hora_inicio', { ascending: false }).limit(100),
      // Paginada: acima de 1000 sessões vinculadas a lista cortaria e mostraria atendimentos já vinculados.
      buscarTodasOuLancar<{ agendamento_id: string }>((de, ate) => supabase.from('pacote_uso').select('agendamento_id, id')
        .eq('empresa_id', empresaId).not('agendamento_id', 'is', null).order('id').range(de, ate))
        .then(data => ({ data, error: null }), (e: unknown) => ({ data: null, error: { message: e instanceof Error ? e.message : String(e) } })),
    ]);
    if (rUso.error) setErroCarga(mensagemErroBanco(rUso.error, 'carregar as sessões'));
    else if (rAg.error) setErroCarga(mensagemErroBanco(rAg.error, 'carregar os atendimentos da cliente'));
    else if (rLink.error) setErroCarga(mensagemErroBanco(rLink.error, 'carregar os atendimentos vinculados'));
    if (!rUso.error) setSessoes((rUso.data ?? []) as unknown as PacoteUsoRow[]);
    if (!rAg.error && !rLink.error) {
      const linkados = new Set((rLink.data ?? []).map(x => x.agendamento_id));
      const livres = ((rAg.data ?? []) as unknown as AgConcluido[]).filter(a => !linkados.has(a.id));
      setCandidatos(atendimentosVinculaveis(livres, user?.id ?? null, vincularDeOutras));
    }
    setLoading(false);
  }
  useEffect(() => { carregar(); /* eslint-disable-next-line */ }, []);

  const refresh = async () => { await carregar(); onChanged(); };

  async function addAvulsa() {
    if (opcServico.length > 1 && !novoServ) { setErro('Escolha o serviço da sessão.'); return; }
    setBusy(true); setErro('');
    const rAvulsa = await supabase.from('pacote_uso').insert({
      empresa_id:        empresaId,
      pacote_cliente_id: pc.id,
      servico_id:        novoServ || servUnicoId || null,
      observacao:        novaObs.trim() || null,
      created_at:        `${novaData}T12:00:00`,
    }).select('id');
    setBusy(false);
    const falhaAvulsa = erroEscritaPacoteUso(rAvulsa, 'lançar a sessão');
    if (falhaAvulsa) { setErro(falhaAvulsa); return; }
    setAddOpen(false); setNovaObs(''); setNovoServ(servUnicoId); setNovaData(hojeBRT());
    refresh();
  }

  async function vincularAtendimento() {
    if (!vincAg) { setErro('Escolha o atendimento.'); return; }
    const ag = candidatos.find(a => a.id === vincAg);
    if (!ag) return;
    setBusy(true); setErro('');
    // 1º o vínculo no atendimento, com .select: a policy de UPDATE de agendamentos só deixa a
    // própria agenda (ou a de outra com "agenda.gerenciar_outras"). Antes o UPDATE vinha depois
    // e sem conferência: a sessão era lançada e o atendimento seguia contando como faturamento.
    const { data: vinculados, error: e0 } = await supabase.from('agendamentos')
      .update({ pacote_cliente_id: pc.id }).eq('id', ag.id).eq('empresa_id', empresaId).select('id');
    if (e0) { setBusy(false); setErro(mensagemErroBanco(e0, 'vincular o atendimento')); return; }
    if (!vinculados || vinculados.length === 0) { setBusy(false); setErro('Você não tem permissão para alterar este atendimento.'); return; }
    const rSessao = await supabase.from('pacote_uso').insert({
      empresa_id:        empresaId,
      pacote_cliente_id: pc.id,
      servico_id:        ag.servico_id,
      agendamento_id:    ag.id,
      created_at:        ag.data_hora_inicio,
    }).select('id');
    const falhaSessao = erroEscritaPacoteUso(rSessao, 'lançar a sessão');
    if (falhaSessao) {
      // Desfaz o vínculo voltando ao pacote ANTERIOR (null tiraria um atendimento de combo do combo e o
      // faria contar como faturamento); se nem o desfazer passar, avisa para conferir o atendimento.
      const falhaDesfazer = await desfazerVinculoPacote(supabase, empresaId, ag.id, ag.pacote_cliente_id ?? null);
      setBusy(false); setErro(falhaDesfazer ?? falhaSessao);
      return;
    }
    setBusy(false); setVincOpen(false); setVincAg('');
    refresh();
  }

  function abrirEdicao(s: PacoteUsoRow) {
    setEditId(s.id);
    setEdServ(s.servico_id ?? '');
    setEdData(format(parseISO(s.created_at), 'yyyy-MM-dd'));
    setEdObs(s.observacao ?? '');
  }
  async function salvarEdicao() {
    if (!editId) return;
    setBusy(true); setErro('');
    const rEdicao = await supabase.from('pacote_uso').update({
      servico_id: edServ || null,
      observacao: edObs.trim() || null,
      created_at: `${edData}T12:00:00`,
    }).eq('id', editId).select('id');
    setBusy(false);
    const falhaEdicao = erroEscritaPacoteUso(rEdicao, 'editar a sessão');
    if (falhaEdicao) { setErro(falhaEdicao); return; }
    setEditId(null);
    refresh();
  }
  async function excluirSessao(id: string) {
    setBusy(true); setErro('');
    const rExclusao = await supabase.from('pacote_uso').delete().eq('id', id).select('id');
    setBusy(false);
    setConfirmExcluir(null);
    const falhaExclusao = erroEscritaPacoteUso(rExclusao, 'excluir a sessão');
    if (falhaExclusao) { setErro(falhaExclusao); return; }
    refresh();
  }

  const total    = pc.total;
  const usadas   = sessoes.length;
  const esgotado = total != null && usadas >= total;

  return (
    <section className="pac-sessoes" aria-label="Gerenciar sessões">
      <div className="pac-sessoes-topo">
        <h3>Sessões</h3>
        <span>{erroCarga ? '—' : usadas}{total != null ? ` de ${total}` : ''} {usadas === 1 && total == null ? 'usada' : 'usadas'}{total == null && ', sem limite'}</span>
      </div>
      {!erroCarga && <Sessoes total={total} usadas={usadas}/>}

      {erroCarga && (
        <p role="alert" className="pc-nota rosa"><AlertCircle size={17}/><span>{erroCarga} <button type="button" onClick={carregar}>Tentar de novo</button></span></p>
      )}

      {loading ? (
        <div className="flex flex-col gap-2">{[1,2,3].map(i => <Sk key={i} className="h-12 rounded-[10px]"/>)}</div>
      ) : erroCarga ? null : sessoes.length === 0 ? (
        <p className="pac-vazio">Nenhuma sessão registrada. Elas entram sozinhas quando o atendimento é concluído.</p>
      ) : (
        <ul className="pac-usos">
          {sessoes.map(s => editId === s.id ? (
            <li key={s.id} className="pc-bloco">
              <h4>Editar sessão</h4>
              <CamposSessao opcServico={opcServico} serv={edServ} setServ={setEdServ} data={edData} setData={setEdData} obs={edObs} setObs={setEdObs}/>
              <div className="pac-acoes">
                <button type="button" className="cmd-botao pequeno" onClick={() => setEditId(null)}>Cancelar</button>
                <button type="button" className="cmd-botao pequeno cheio" onClick={salvarEdicao} disabled={busy}>Salvar</button>
              </div>
            </li>
          ) : (
            <li key={s.id}>
              <span className="pc-meio">
                <b>{s.servico?.nome ?? 'Sem serviço'}</b>
                <small>{format(parseISO(s.created_at), 'dd/MM/yyyy')}, {s.agendamento_id ? 'pelo atendimento' : 'avulsa'}{s.observacao ? `. ${s.observacao}` : ''}</small>
              </span>
              <button type="button" className="cmd-icone" onClick={() => abrirEdicao(s)} title="Editar sessão" aria-label={`Editar a sessão de ${format(parseISO(s.created_at), 'dd/MM')}`}><Pencil size={16}/></button>
              <button type="button" className="cmd-icone" onClick={() => setConfirmExcluir(s)} disabled={busy} title="Excluir sessão" aria-label={`Excluir a sessão de ${format(parseISO(s.created_at), 'dd/MM')}`}><Trash2 size={16}/></button>
            </li>
          ))}
        </ul>
      )}

      {erro && <p role="alert" className="pc-nota rosa"><AlertCircle size={17}/><span>{erro}</span></p>}

      {/* Adicionar avulsa */}
      {addOpen && (
        <div className="pc-bloco">
          <h4>Nova sessão avulsa</h4>
          <CamposSessao opcServico={opcServico} serv={novoServ} setServ={setNovoServ} data={novaData} setData={setNovaData} obs={novaObs} setObs={setNovaObs}/>
          <div className="pac-acoes">
            <button type="button" className="cmd-botao pequeno" onClick={() => setAddOpen(false)}>Cancelar</button>
            <button type="button" className="cmd-botao pequeno cheio" onClick={addAvulsa} disabled={busy}>Adicionar</button>
          </div>
        </div>
      )}

      {/* Vincular atendimento já realizado */}
      {vincOpen && (
        <div className="pc-bloco">
          <h4>Vincular atendimento concluído</h4>
          {candidatos.length === 0 ? (
            <p className="pac-vazio">Nenhum atendimento concluído da cliente sem vínculo.</p>
          ) : (
            <SearchSelect
              options={candidatos.map(a => ({
                value: a.id,
                label: `${format(parseISO(a.data_hora_inicio), 'dd/MM/yyyy')} · ${a.servico?.nome ?? 'Serviço'}`,
              }))}
              value={vincAg} onChange={setVincAg}
              placeholder="Escolher atendimento"
            />
          )}
          <div className="pac-acoes">
            <button type="button" className="cmd-botao pequeno" onClick={() => setVincOpen(false)}>Cancelar</button>
            <button type="button" className="cmd-botao pequeno cheio" onClick={vincularAtendimento} disabled={busy || candidatos.length === 0}>Vincular</button>
          </div>
        </div>
      )}

      {!addOpen && !vincOpen && (
        <div className="pac-acoes">
          {podeLancarAvulsa && (
            <button type="button" className="cmd-botao pequeno" onClick={() => { setErro(''); setAddOpen(true); setVincOpen(false); }} disabled={!!erroCarga}
              title={esgotado ? 'As sessões deste pacote já acabaram' : undefined}>
              <Plus size={15}/>Sessão avulsa{esgotado ? ' (pacote já esgotado)' : ''}
            </button>
          )}
          <button type="button" className="cmd-botao pequeno" onClick={() => { setErro(''); setVincOpen(true); setAddOpen(false); }} disabled={!!erroCarga}>
            <CalendarCheck size={15}/>Vincular atendimento já realizado
          </button>
        </div>
      )}

      <ConfirmDialog
        open={confirmExcluir !== null}
        title={TITULO_EXCLUIR_SESSAO}
        message={textoExcluirSessao(!!confirmExcluir?.agendamento_id)}
        confirmLabel="Excluir sessão"
        variant="danger"
        loading={busy}
        onConfirm={() => { if (confirmExcluir) excluirSessao(confirmExcluir.id); }}
        onCancel={() => setConfirmExcluir(null)}
      />
    </section>
  );
}

/** Serviço (quando o pacote tem mais de um), data e observação da sessão. */
function CamposSessao({ opcServico, serv, setServ, data, setData, obs, setObs }: {
  opcServico: { value: string; label: string }[];
  serv: string; setServ: (v: string) => void;
  data: string; setData: (v: string) => void;
  obs: string; setObs: (v: string) => void;
}) {
  return (
    <>
      {opcServico.length > 1 && <SearchSelect options={opcServico} value={serv} onChange={setServ} placeholder="Serviço"/>}
      <EntradaData className="pc-entrada" aria-label="Data da sessão" value={data} onChange={e => setData(e.target.value)}/>
      <input className="pc-entrada" aria-label="Observação da sessão" value={obs} onChange={e => setObs(e.target.value)} placeholder="Observação (opcional)" autoComplete="off"/>
    </>
  );
}
