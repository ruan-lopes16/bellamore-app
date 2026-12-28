/**
 * Sessões de um pacote vendido, dentro da gaveta dele: lançar avulsa, ligar a um atendimento concluído,
 * editar e excluir. Mesmas regras do web (`web/components/pacotes/GerenciarSessoes.tsx`).
 */
import { useEffect, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { format, parseISO } from 'date-fns';
import { CalendarCheck, Pencil, Plus, Trash2 } from 'lucide-react-native';
import { Sk } from '@/components/Esqueleto';
import { Botao, BotaoIcone, Campo, CampoEscolha, CampoTexto, Erro, F, ListaEmFolha, Opcoes } from '@/components/Pecas';
import { Sessoes } from '@/components/pacotes/pecas';
import type { PacoteVendido } from '@/hooks/usePacotes';
import { supabase } from '@/lib/supabase';
import { useTema } from '@/lib/tema';
import { useAuthStore } from '@/stores/authStore';
import { mensagemErroBanco } from '@shared/erros';
import { TITULO_EXCLUIR_SESSAO, textoExcluirSessao } from '@shared/pacotes';
import { textoSessoes } from '@shared/pacotes-cartao';
import { desfazerVinculoPacote, erroEscritaPacoteUso } from '@shared/pacotes-consultas';
import { atendimentosVinculaveis } from '@shared/permissoes';
import { diaDeDataBR, mascararDataBR } from '@shared/comanda-alteracoes';

type UsoRow = {
  id: string;
  servico_id: string | null;
  agendamento_id: string | null;
  observacao: string | null;
  created_at: string;
  servico?: { nome: string } | null;
};
type AgConcluido = {
  id: string;
  data_hora_inicio: string;
  servico_id: string | null;
  profissional_id: string | null;
  /** Pacote a que o atendimento já estava ligado (ex.: combo); o desfazer volta a ele. */
  pacote_cliente_id: string | null;
  servico?: { nome: string } | null;
};

const hojeMascara = () => format(new Date(), 'dd/MM/yyyy');
const dataDe = (iso: string) => format(parseISO(iso), 'dd/MM/yyyy');

export function GerenciarSessoes({ pc, empresaId, podeLancarAvulsa, vincularDeOutras, onChanged }: {
  pc: PacoteVendido;
  empresaId: string;
  /** Sessão sem atendimento só com "pacotes.vender" (acoesPacoteVendido, igual à RLS da 093). */
  podeLancarAvulsa: boolean;
  /** Sem "agenda.gerenciar_outras" só os atendimentos da própria pessoa podem ser vinculados. */
  vincularDeOutras: boolean;
  onChanged: () => void;
}) {
  const { C } = useTema();
  const userId = useAuthStore(s => s.user?.id ?? null);
  const servicosPac = pc.pacote.servicos;
  const servUnicoId = servicosPac.length === 1 ? servicosPac[0].servico_id : '';
  const multi = servicosPac.length > 1;

  const [sessoes, setSessoes] = useState<UsoRow[]>([]);
  const [candidatos, setCandidatos] = useState<AgConcluido[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');
  /** A lista não carregou: sem ela não dá para lançar nem vincular. */
  const [erroCarga, setErroCarga] = useState('');
  const [busy, setBusy] = useState(false);

  // adicionar avulsa
  const [addOpen, setAddOpen] = useState(false);
  const [novoServ, setNovoServ] = useState(servUnicoId);
  const [novaData, setNovaData] = useState(hojeMascara());
  const [novaObs, setNovaObs] = useState('');

  // vincular atendimento
  const [vincOpen, setVincOpen] = useState(false);
  const [vincAg, setVincAg] = useState('');
  const [escolhendo, setEscolhendo] = useState(false);

  // edição de sessão
  const [editId, setEditId] = useState<string | null>(null);
  const [edServ, setEdServ] = useState('');
  const [edData, setEdData] = useState('');
  const [edObs, setEdObs] = useState('');

  async function carregar() {
    setLoading(true); setErro(''); setErroCarga('');
    const [rUso, rAg] = await Promise.all([
      supabase.from('pacote_uso')
        .select('id, servico_id, agendamento_id, observacao, created_at, servico:servicos(nome)')
        .eq('pacote_cliente_id', pc.id).order('created_at', { ascending: false }),
      supabase.from('agendamentos')
        // pacote_cliente_id: o desfazer do vínculo volta ao valor anterior (atendimento de combo segue no combo).
        .select('id, data_hora_inicio, servico_id, pacote_cliente_id, profissional_id, servico:servicos(nome)')
        .eq('empresa_id', empresaId).eq('cliente_id', pc.cliente.id).eq('status', 'concluido')
        .order('data_hora_inicio', { ascending: false }).limit(100),
    ]);
    if (rUso.error || rAg.error) {
      setErroCarga(mensagemErroBanco(rUso.error ?? rAg.error, 'carregar as sessões'));
      setLoading(false);
      return;
    }
    const ags = (rAg.data ?? []) as unknown as AgConcluido[];
    // Só os candidatos deste cliente: atendimento que já lançou sessão em qualquer pacote fica de fora.
    const rLink = ags.length > 0
      ? await supabase.from('pacote_uso').select('agendamento_id')
        .eq('empresa_id', empresaId).in('agendamento_id', ags.map((a) => a.id))
      : { data: [], error: null };
    if (rLink.error) { setErroCarga(mensagemErroBanco(rLink.error, 'carregar os atendimentos')); setLoading(false); return; }
    setSessoes((rUso.data ?? []) as unknown as UsoRow[]);
    const linkados = new Set(((rLink.data ?? []) as { agendamento_id: string }[]).map((x) => x.agendamento_id));
    setCandidatos(atendimentosVinculaveis(ags.filter((a) => !linkados.has(a.id)), userId, vincularDeOutras));
    setLoading(false);
  }
  useEffect(() => { carregar(); /* eslint-disable-next-line */ }, []);

  const refresh = async () => { await carregar(); onChanged(); };

  async function addAvulsa() {
    if (multi && !novoServ) { setErro('Escolha o serviço da sessão.'); return; }
    const iso = diaDeDataBR(novaData);
    if (!iso) { setErro('Data inválida. Use DD/MM/AAAA.'); return; }
    setBusy(true); setErro('');
    const rAvulsa = await supabase.from('pacote_uso').insert({
      empresa_id: empresaId,
      pacote_cliente_id: pc.id,
      servico_id: novoServ || servUnicoId || null,
      observacao: novaObs.trim() || null,
      created_at: `${iso}T12:00:00`,
    }).select('id');
    setBusy(false);
    const falhaAvulsa = erroEscritaPacoteUso(rAvulsa, 'lançar a sessão');
    if (falhaAvulsa) { setErro(falhaAvulsa); return; }
    setAddOpen(false); setNovaObs(''); setNovoServ(servUnicoId); setNovaData(hojeMascara());
    refresh();
  }

  async function vincularAtendimento() {
    if (!vincAg) { setErro('Escolha o atendimento.'); return; }
    const ag = candidatos.find((a) => a.id === vincAg);
    if (!ag) return;
    setBusy(true); setErro('');
    // 1º o vínculo no atendimento, com .select: a policy de UPDATE de agendamentos só deixa a
    // própria agenda (ou a de outra com "agenda.gerenciar_outras"). Antes o UPDATE vinha depois
    // e sem conferência: a sessão era lançada e o atendimento seguia contando como faturamento.
    const { data: vinculados, error: e0 } = await supabase.from('agendamentos')
      .update({ pacote_cliente_id: pc.id }).eq('id', ag.id).eq('empresa_id', empresaId).select('id');
    if (e0) { setBusy(false); setErro(mensagemErroBanco(e0, 'alterar o atendimento')); return; }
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

  function abrirEdicao(s: UsoRow) {
    setErro('');
    setEditId(s.id);
    setEdServ(s.servico_id ?? '');
    setEdData(format(parseISO(s.created_at), 'dd/MM/yyyy'));
    setEdObs(s.observacao ?? '');
  }
  async function salvarEdicao() {
    if (!editId) return;
    const iso = diaDeDataBR(edData);
    if (!iso) { setErro('Data inválida. Use DD/MM/AAAA.'); return; }
    setBusy(true); setErro('');
    const rEdicao = await supabase.from('pacote_uso').update({
      servico_id: edServ || null,
      observacao: edObs.trim() || null,
      created_at: `${iso}T12:00:00`,
    }).eq('id', editId).select('id');
    setBusy(false);
    const falhaEdicao = erroEscritaPacoteUso(rEdicao, 'editar a sessão');
    if (falhaEdicao) { setErro(falhaEdicao); return; }
    setEditId(null);
    refresh();
  }
  function excluirSessao(id: string, vinculadaAAtendimento: boolean) {
    Alert.alert(
      TITULO_EXCLUIR_SESSAO,
      textoExcluirSessao(!!vinculadaAAtendimento),
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir', style: 'destructive', onPress: async () => {
            setBusy(true); setErro('');
            const rExclusao = await supabase.from('pacote_uso').delete().eq('id', id).select('id');
            setBusy(false);
            const falhaExclusao = erroEscritaPacoteUso(rExclusao, 'excluir a sessão');
            if (falhaExclusao) { setErro(falhaExclusao); return; }
            refresh();
          },
        },
      ],
    );
  }

  const total = pc.total_sessoes;
  const usadas = sessoes.length;
  const esgotado = total != null && usadas >= total;

  /** Serviço (quando o pacote tem mais de um), data e observação da sessão. */
  const campos = (serv: string, setServ: (v: string) => void, data: string, setData: (v: string) => void, obs: string, setObs: (v: string) => void) => (
    <>
      {multi && (
        <Campo titulo="Serviço">
          <Opcoes rotulo="Serviço da sessão" marcada={o => o === serv} aoEscolher={setServ} opcoes={servicosPac.map(s => ({ valor: s.servico_id, rotulo: s.nome }))} />
        </Campo>
      )}
      <Campo titulo="Data"><CampoTexto accessibilityLabel="Data da sessão" value={data} onChangeText={v => setData(mascararDataBR(v))} keyboardType="numeric" placeholder="DD/MM/AAAA" /></Campo>
      <Campo titulo="Observação"><CampoTexto accessibilityLabel="Observação da sessão" value={obs} onChangeText={setObs} placeholder="Opcional" autoCapitalize="sentences" /></Campo>
    </>
  );
  const bloco = (titulo: string, conteudo: React.ReactNode, cancelar: () => void, texto: string, confirmar: () => void, parado = false) => (
    <View style={{ gap: 14, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface2 }}>
      <Text accessibilityRole="header" style={{ fontFamily: F.forte, fontSize: 15, color: C.text }}>{titulo}</Text>
      {conteudo}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Botao flex={1} texto="Cancelar" onPress={cancelar} disabled={busy} />
        <Botao flex={1} cheio texto={texto} onPress={confirmar} disabled={busy || parado} />
      </View>
    </View>
  );
  const apoio = { fontFamily: F.normal, fontSize: 13.5, lineHeight: 19, color: C.text3 } as const;
  const escolhido = candidatos.find(a => a.id === vincAg);

  return (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 8, paddingTop: 16, borderTopWidth: 1, borderTopColor: C.linha }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
          <Text accessibilityRole="header" style={{ fontFamily: F.forte, fontSize: 16, letterSpacing: -0.2, color: C.text }}>Sessões</Text>
          <Text style={{ ...apoio, fontFamily: F.medio }}>{loading || erroCarga ? '—' : textoSessoes({ controlaSessoes: true, total, usadas })}</Text>
        </View>
        {!loading && !erroCarga && <Sessoes total={total} usadas={usadas} />}
      </View>

      {loading ? (
        <View style={{ gap: 8 }}>{[1, 2, 3].map(i => <Sk key={i} h={46} r={10} />)}</View>
      ) : erroCarga ? (
        <Erro texto={erroCarga} aoTentar={carregar} />
      ) : sessoes.length === 0 ? (
        <Text style={apoio}>Nenhuma sessão registrada. Elas entram sozinhas quando o atendimento é concluído.</Text>
      ) : (
        <View>
          {sessoes.map((s, i) => editId === s.id ? (
            <View key={s.id} style={{ paddingVertical: 8 }}>
              {bloco('Editar sessão', campos(edServ, setEdServ, edData, setEdData, edObs, setEdObs), () => setEditId(null), 'Salvar', salvarEdicao)}
            </View>
          ) : (
            <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 56, borderTopWidth: i ? 1 : 0, borderTopColor: C.linha }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ fontFamily: F.semi, fontSize: 14.5, color: C.text }}>{s.servico?.nome ?? 'Sem serviço'}</Text>
                <Text style={apoio}>{dataDe(s.created_at)}, {s.agendamento_id ? 'pelo atendimento' : 'avulsa'}{s.observacao ? `. ${s.observacao}` : ''}</Text>
              </View>
              <BotaoIcone icone={Pencil} rotulo={`Editar a sessão de ${dataDe(s.created_at)}`} onPress={() => abrirEdicao(s)} />
              <BotaoIcone icone={Trash2} rotulo={`Excluir a sessão de ${dataDe(s.created_at)}`} onPress={() => excluirSessao(s.id, !!s.agendamento_id)} disabled={busy} />
            </View>
          ))}
        </View>
      )}

      {!!erro && <Erro texto={erro} />}

      {addOpen && bloco('Nova sessão avulsa', campos(novoServ, setNovoServ, novaData, setNovaData, novaObs, setNovaObs), () => setAddOpen(false), 'Adicionar', addAvulsa)}

      {vincOpen && bloco('Vincular atendimento concluído',
        candidatos.length === 0
          ? <Text style={apoio}>Nenhum atendimento concluído da cliente sem vínculo.</Text>
          : <CampoEscolha rotulo="Escolher atendimento" vazio="Escolher atendimento" onPress={() => setEscolhendo(true)}
              valor={escolhido ? `${escolhido.servico?.nome ?? 'Serviço'}, ${dataDe(escolhido.data_hora_inicio)}` : null} />,
        () => { setVincOpen(false); setVincAg(''); }, 'Vincular', vincularAtendimento, candidatos.length === 0 || !vincAg)}

      {!addOpen && !vincOpen && !loading && !erroCarga && (
        <View style={{ gap: 8 }}>
          {podeLancarAvulsa && (
            <Botao icone={Plus} texto={`Sessão avulsa${esgotado ? ' (pacote já esgotado)' : ''}`} onPress={() => { setErro(''); setAddOpen(true); setVincOpen(false); setEditId(null); }} />
          )}
          <Botao icone={CalendarCheck} texto="Vincular atendimento já realizado" onPress={() => { setErro(''); setVincOpen(true); setAddOpen(false); setEditId(null); }} />
        </View>
      )}

      {escolhendo && (
        <ListaEmFolha titulo="Escolher atendimento" busca="Buscar serviço" aoFechar={() => setEscolhendo(false)} aoEscolher={id => { setVincAg(id); setEscolhendo(false); }}
          itens={candidatos.map(a => ({ chave: a.id, rotulo: a.servico?.nome ?? 'Serviço', valor: dataDe(a.data_hora_inicio), marcado: a.id === vincAg }))} />
      )}
    </View>
  );
}
