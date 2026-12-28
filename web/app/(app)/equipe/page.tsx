'use client';

/**
 * @file equipe/page.tsx
 * Quem trabalha no estúdio: lista com o dia e o mês de cada pessoa, convites pendentes, mudanças e
 * últimos acessos. As ações ficam na gaveta da pessoa.
 *
 * - `ListaEquipe.tsx`     — uma linha por pessoa
 * - `PessoaGaveta.tsx`    — números, comissão a pagar, dados, permissões, papel e situação
 * - `ConvidarGaveta.tsx`  — convite por e-mail ou acesso criado na hora
 * - `Embaixo.tsx`         — convites pendentes e histórico
 * - `tipos.ts`            — tipos, corpo do PATCH e os horários de hoje
 */
import { useState, useEffect, useRef } from 'react';
import { SearchX, UserPlus } from 'lucide-react';
import UltimosAcessos from '@/components/equipe/UltimosAcessos';
import { useEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import { usePermissoes } from '@/components/PermissoesProvider';
import { AvisoTela, type AvisoDeTela } from '@/components/AvisoTela';
import { CabecalhoTela, BotaoCriar } from '@/components/CabecalhoTela';
import { CampoBusca } from '@/components/CampoBusca';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ExportButton } from '@/components/ExportButton';
import { Vazio } from '@/components/Vazio';
import { createClient } from '@/lib/supabase/client';
import { percorrerItens } from '@/lib/atalhosTeclado';
import { useAtalhos } from '@/lib/useAtalhos';
import { filtrarPorBusca } from '@shared/busca';
import { MENSAGEM_PAGAMENTO_PARCIAL } from '@shared/comissoes';
import { pagarComissoes } from '@shared/comissoes-consultas';
import {
  carregarConvitesPendentes, cancelarConvite, carregarHistoricoEquipe, cursorHistoricoEquipe, podeCancelarConvite,
  type ConvitePendente,
} from '@shared/convites-consultas';
import { numerosVisiveis, rotuloPapelEquipe, type LinhaHistoricoEquipe } from '@shared/equipe';
import { carregarEquipe, alterarAtivo, alterarPapel } from '@shared/equipe-consultas';
import { definicaoEquipe } from '@shared/exportacao/equipe';
import { chaveMesBRT, rotuloMesAno } from '@shared/periodos';
import { configVazia, contarExcecoes, rotulosExcecoes, podeGerenciarMembro, type ConfigPermissoes } from '@shared/permissoes';
import { carregarConfigPermissoes } from '@shared/permissoes-consultas';
import { ErroDeCarga } from '../estoque/pecas';
import { ConvidarGaveta } from './ConvidarGaveta';
import { ConvitesPendentesSecao, HistoricoEquipePainel } from './Embaixo';
import { ListaEquipeSkeleton } from './EquipeSkeleton';
import { ListaEquipe, type LinhaEquipe } from './ListaEquipe';
import { PessoaGaveta } from './PessoaGaveta';
import { carregarHoje, primeiroNome, type DadosPessoa, type HojePorPessoa, type Profissional } from './tipos';

const supabase = createClient();

/** Linhas do histórico na primeira vista e a cada "Mostrar mais". */
const HIST_INICIO = 5;
const HIST_PASSO = 10;

export default function EquipePage() {
  const empresaAtiva = useEmpresaAtiva();
  const [profs,     setProfs]     = useState<Profissional[]>([]);
  const [buscaProf, setBuscaProf] = useState('');
  const [filtro,    setFiltro]    = useState<'ativas' | 'desativadas'>('ativas');
  const [hoje,      setHoje]      = useState<HojePorPessoa | null>(null);
  const [loading,   setLoading]   = useState(true);
  const [empresaId, setEmpresaId] = useState<string | null>(null);
  const [modal,          setModal]          = useState(false);
  /** Profissional com o painel aberto (id: o painel acompanha a lista depois de salvar). */
  const [abertaId,       setAbertaId]       = useState<string | null>(null);
  const [confirmDesativar, setConfirmDesativar] = useState<Profissional | null>(null);
  const [confirmPapel,   setConfirmPapel]   = useState<Profissional | null>(null);
  const [gravando,       setGravando]       = useState(false);
  const [meuUserId, setMeuUserId] = useState<string | null>(null);
  const [meuRole,   setMeuRole]   = useState<'owner' | 'gestor' | 'profissional'>('profissional');
  const [erroCarga, setErroCarga] = useState('');
  const [aviso,     setAviso]     = useState<AvisoDeTela | null>(null);
  const contaAvisos = useRef(0);
  /** Aviso no rodapé, por cima da gaveta aberta. */
  const avisar = (texto: string, extra?: Partial<AvisoDeTela>) => setAviso({ chave: ++contaAvisos.current, texto, ...extra });
  const setErroAcao = (texto: string) => avisar(texto, { erro: true });
  const campoBusca = useRef<HTMLInputElement>(null);
  const reqRef = useRef(0);
  const [convites, setConvites] = useState<ConvitePendente[]>([]);
  const [cancelando, setCancelando] = useState<ConvitePendente | null>(null);
  const [cancelandoOcupado, setCancelandoOcupado] = useState(false);
  const cancelandoRef = useRef(false);
  const [historico, setHistorico] = useState<LinhaHistoricoEquipe[]>([]);
  const [histPagina, setHistPagina] = useState(0);
  const [histMostrar, setHistMostrar] = useState(HIST_INICIO);
  const [histTemMais, setHistTemMais] = useState(false);
  const [histDisponivel, setHistDisponivel] = useState(true);
  const [histCarregando, setHistCarregando] = useState(false);
  const [histErro, setHistErro] = useState('');
  const histReq = useRef(0);
  const [cfgPerms,  setCfgPerms]  = useState<ConfigPermissoes>(configVazia());
  const { isOwner, papel, pode } = usePermissoes();
  // O selo leva à aba Permissões, que só dona/gestora enxergam (igual ao app).
  const veSeloExcecoes = isOwner || papel === 'gestor';
  const podeEquipe = pode('equipe.gerenciar');
  /** Convites pendentes e histórico: `equipe.gerenciar`; o histórico também é da dona. */
  const veConvites = podeEquipe;
  const veHistorico = (podeEquipe || isOwner) && histDisponivel;

  /** Uma página do histórico (0 = recarrega do início); só a última requisição aplica o resultado. */
  async function carregarHistorico(empId: string, pagina: number, cursor: ReturnType<typeof cursorHistoricoEquipe> = null) {
    const minha = ++histReq.current;
    setHistCarregando(true); setHistErro('');
    try {
      const r = await carregarHistoricoEquipe(supabase, empId, cursor);
      if (minha !== histReq.current) return;
      setHistDisponivel(r.disponivel);
      setHistPagina(pagina);
      setHistTemMais(r.temMais);
      setHistorico(prev => pagina === 0 ? r.linhas : [...prev, ...r.linhas]);
    } catch (e) {
      if (minha !== histReq.current) return;
      setHistErro(e instanceof Error ? e.message : 'Não foi possível carregar o histórico.');
    }
    if (minha === histReq.current) setHistCarregando(false);
  }

  async function carregarConvites(empId: string) {
    try { setConvites(await carregarConvitesPendentes(supabase, empId)); }
    catch (e) { setErroAcao(e instanceof Error ? e.message : 'Não foi possível carregar os convites pendentes.'); }
  }

  async function confirmarCancelarConvite() {
    const c = cancelando;
    if (!c || !empresaId || cancelandoRef.current) return;
    cancelandoRef.current = true;
    setCancelandoOcupado(true);
    try {
      await cancelarConvite(supabase, empresaId, c.id);
      avisar(`Convite de ${c.nome || c.email} cancelado.`);
      setConvites(prev => prev.filter(x => x.id !== c.id));
      if (veHistorico) carregarHistorico(empresaId, 0);
    } catch (e) {
      setErroAcao(e instanceof Error ? e.message : 'Não foi possível cancelar o convite.');
      await carregarConvites(empresaId);
    }
    cancelandoRef.current = false;
    setCancelandoOcupado(false);
    setCancelando(null);
  }

  function onConvitePendente(convite: ConvitePendente | null, mensagem: string) {
    setModal(false);
    avisar(mensagem);
    if (!empresaId) return;
    if (convite) setConvites(prev => [convite, ...prev.filter(c => c.id !== convite.id)]);
    else carregarConvites(empresaId);
    if (veHistorico) carregarHistorico(empresaId, 0);
  }

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setLoading(false); return; }
      // Empresa ativa resolvida no servidor (cookie validado), nunca uma empresa qualquer de empresa_membros.
      const membro = { empresa_id: empresaAtiva.empresaId, role: empresaAtiva.role };
      if (!membro) { setLoading(false); return; }
      setEmpresaId(membro.empresa_id);
      setMeuUserId(user.id);
      setMeuRole(membro.role as 'owner' | 'gestor' | 'profissional');
      await recarregar(membro.empresa_id);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Carrega a equipe do mês atual (Brasília); só a última requisição aplica o resultado. */
  async function recarregar(empId: string, manterLista = false) {
    const minha = ++reqRef.current;
    if (!manterLista) setLoading(true);
    setErroCarga('');
    try {
      const [lista, cfg] = await Promise.all([
        carregarEquipe(supabase, empId, chaveMesBRT(new Date())),
        // Se a migration 083 ainda não rodou, a Equipe segue funcionando sem o selo.
        carregarConfigPermissoes(supabase, empId).catch(() => configVazia()),
      ]);
      if (minha !== reqRef.current) return;
      setProfs(lista);
      setCfgPerms(cfg);
    } catch (e) {
      if (minha !== reqRef.current) return;
      setErroCarga(e instanceof Error ? e.message : 'Não foi possível carregar a equipe.');
    }
    if (minha === reqRef.current) setLoading(false);
    // Barra "Hoje": some se não carregar, sem travar a lista.
    if (minha === reqRef.current) carregarHoje(supabase, empId).then(h => { if (minha === reqRef.current) setHoje(h); }, () => {});
    if (minha === reqRef.current && veConvites) carregarConvites(empId);
    if (minha === reqRef.current && (podeEquipe || isOwner)) carregarHistorico(empId, 0);
  }

  /** Grava ativo/inativo; a lista local só muda depois do sucesso. */
  async function gravarAtivo(prof: Profissional, ativo: boolean): Promise<boolean> {
    if (!empresaId) return false;
    try {
      await alterarAtivo(supabase, empresaId, prof.id, ativo);
    } catch (e) {
      setErroAcao(e instanceof Error ? e.message : 'Não foi possível salvar.');
      return false;
    }
    setProfs(prev => prev.map(p => p.id === prof.id ? { ...p, ativo } : p));
    avisar(`${primeiroNome(prof.user.nome)} foi ${ativo ? 'reativada' : 'desativada'}.`);
    if (veHistorico) carregarHistorico(empresaId, 0);
    return true;
  }

  async function toggleAtivo(prof: Profissional) {
    if (prof.ativo) {
      setConfirmDesativar(prof);
      return;
    }
    await gravarAtivo(prof, true);
  }

  async function confirmarDesativar() {
    if (!confirmDesativar || gravando) return;
    setGravando(true);
    await gravarAtivo(confirmDesativar, false);
    setGravando(false);
    setConfirmDesativar(null);
  }

  async function confirmarPapel() {
    if (!confirmPapel || gravando) return;
    setGravando(true);
    await alterarRole(confirmPapel);
    setGravando(false);
    setConfirmPapel(null);
  }

  async function alterarRole(prof: Profissional) {
    if (!empresaId || prof.role === 'owner') return;
    const novoRole = prof.role === 'gestor' ? 'profissional' : 'gestor';
    try {
      await alterarPapel(supabase, empresaId, prof.id, novoRole);
    } catch (e) {
      setErroAcao(e instanceof Error ? e.message : 'Não foi possível trocar o papel.');
      return;
    }
    setProfs(prev => prev.map(p => p.id === prof.id ? { ...p, role: novoRole } : p));
    avisar(`${primeiroNome(prof.user.nome)} agora é ${novoRole === 'gestor' ? 'gestora' : 'profissional'}.`);
    if (veHistorico) carregarHistorico(empresaId, 0);
  }

  /** Salvamento parcial: atualiza só nome/contato (e e-mail, se o login trocou) na lista (a gaveta acompanha). */
  function salvarParcial(prof: Profissional, d: { nome: string; telefone: string; email: string | null }) {
    const atualiza = (p: Profissional): Profissional => ({
      ...p, user: { ...p.user, nome: d.nome, telefone: d.telefone || null, email: d.email ?? p.user.email },
    });
    setProfs(prev => prev.map(p => p.id === prof.id ? atualiza(p) : p));
  }

  function salvarInfo(prof: Profissional, dados: DadosPessoa) {
    setProfs(prev => prev.map(p =>
      p.id === prof.id ? {
        ...p,
        percentual_comissao: dados.comissao,
        tipo_contrato: dados.tipoContrato,
        user: { ...p.user, nome: dados.nome, telefone: dados.telefone || null, email: dados.email || null },
      } : p
    ));
    avisar(`Dados de ${primeiroNome(dados.nome)} salvos.`);
    if (empresaId && veHistorico) carregarHistorico(empresaId, 0);
  }

  /** Pagar = só as pendentes do MÊS ATUAL (decisão do dono); as anteriores ficam para a tela Comissões. */
  async function pagarComissoesDoMes(prof: Profissional) {
    if (!empresaId || prof.ids_pendentes_mes.length === 0) return;
    const r = await pagarComissoes(supabase, empresaId, prof.ids_pendentes_mes);
    if (r.naoConfirmados.length > 0) {
      setErroAcao(r.erro ? `Erro ao registrar o pagamento: ${r.erro}` : MENSAGEM_PAGAMENTO_PARCIAL);
    } else avisar(`Comissão de ${primeiroNome(prof.user.nome)} registrada como paga.`);
    await recarregar(empresaId, true);
  }

  /** Readicionar quem já estava na lista mantém os números dela (faturado, pendentes) em vez de zerar. */
  function onProfSalva(nova: Profissional, mensagem?: string) {
    setProfs(prev => {
      const existe = prev.find(p => p.id === nova.id);
      if (!existe) return [...prev, nova];
      return prev.map(p => p.id === nova.id ? {
        ...nova,
        total_mes: existe.total_mes, atendimentos_mes: existe.atendimentos_mes, comissao_mes: existe.comissao_mes,
        comissao_pendente: existe.comissao_pendente, comissao_pendente_anterior: existe.comissao_pendente_anterior,
        ids_pendentes_mes: existe.ids_pendentes_mes,
      } : p);
    });
    setModal(false);
    if (mensagem) avisar(mensagem);
    if (empresaId && veHistorico) carregarHistorico(empresaId, 0);
  }

  const ativas      = profs.filter(p => p.ativo);
  const desativadas = profs.filter(p => !p.ativo);
  // Buscar procura em todo mundo: quem está desativada também aparece.
  const termo = buscaProf.trim();
  const base  = termo ? profs : filtro === 'desativadas' && desativadas.length > 0 ? desativadas : ativas;
  const profsVisiveis = filtrarPorBusca(base, buscaProf, p => [p.user.nome, p.user.email, rotuloPapelEquipe(p.role)]);
  const mesChave = chaveMesBRT(new Date());
  const mes      = rotuloMesAno(mesChave);
  const aberta   = abertaId ? profs.find(p => p.id === abertaId) ?? null : null;
  const linhas: LinhaEquipe[] = profsVisiveis.map(p => ({
    prof: p,
    visiveis: numerosVisiveis(meuUserId, p.user_id, pode),
    excecoes: veSeloExcecoes && p.role !== 'owner' ? contarExcecoes(cfgPerms, p.user_id, p.role) : 0,
  }));
  const mostraConvites = veConvites && convites.length > 0;

  function maisHistorico() {
    const proximo = histMostrar + HIST_PASSO;
    setHistMostrar(proximo);
    if (empresaId && histTemMais && proximo > historico.length) carregarHistorico(empresaId, histPagina + 1, cursorHistoricoEquipe(historico));
  }

  useAtalhos({
    '/': () => campoBusca.current?.focus(),
    n: !!empresaId && (() => setModal(true)),
  });

  return (
    <div className="bm-page" onKeyDown={e => percorrerItens(e)}>
      <CabecalhoTela titulo="Equipe"
        apoio={<><span className="capitalize">{mes}</span>{!loading && !erroCarga && <>, {ativas.length} {ativas.length === 1 ? 'pessoa ativa' : 'pessoas ativas'}{mostraConvites && `, ${convites.length} ${convites.length === 1 ? 'convite pendente' : 'convites pendentes'}`}</>}</>}
        acoesTopo={
          <ExportButton
            disabled={loading || !!erroCarga}
            variant="icone"
            definicao={definicaoEquipe(mesChave)}
            getLinhas={() => profs.map(p => {
              const v = numerosVisiveis(meuUserId, p.user_id, pode);
              return { nome: p.user.nome, telefone: p.user.telefone ?? null, percentual: p.percentual_comissao,
                atendimentosMes: v.producao ? p.atendimentos_mes : null, totalMes: v.producao ? p.total_mes : null, ativo: p.ativo };
            })}
          />
        }>
        <CampoBusca campoRef={campoBusca} valor={buscaProf} onChange={setBuscaProf} rotulo="Buscar na equipe" dica="Buscar por nome, papel ou e-mail"
          aoEnter={() => { if (termo && linhas[0]) setAbertaId(linhas[0].prof.id); }}/>
        <div className="ml-auto flex items-center gap-2">
          <BotaoCriar rotulo="Convidar" onClick={() => setModal(true)} />
        </div>
      </CabecalhoTela>

      {erroCarga && <ErroDeCarga tentar={() => empresaId && recarregar(empresaId)}>{erroCarga}</ErroDeCarga>}

      {desativadas.length > 0 && !termo && (
        <div className="pc-filtros mb-3.5" role="group" aria-label="Situação">
          <button type="button" aria-pressed={filtro === 'ativas'} onClick={() => setFiltro('ativas')}>Ativas <small>{ativas.length}</small></button>
          <button type="button" aria-pressed={filtro === 'desativadas'} onClick={() => setFiltro('desativadas')}>Desativadas <small>{desativadas.length}</small></button>
        </div>
      )}

      {loading ? <ListaEquipeSkeleton/> : erroCarga && profs.length === 0 ? null : linhas.length > 0 ? (
        <ListaEquipe linhas={linhas} hoje={hoje} onAbrir={p => setAbertaId(p.id)}/>
      ) : (
        <div className="pc-painel">
          {termo ? (
            <Vazio icone={SearchX} titulo={`Nenhuma profissional encontrada para “${termo}”`}>Confira o nome ou procure pelo e-mail.</Vazio>
          ) : (
            <Vazio icone={UserPlus} titulo="Nenhuma profissional na equipe ainda"
              acao={<button type="button" className="cmd-botao cheio" onClick={() => setModal(true)}>Convidar a primeira profissional</button>}>
              Cada pessoa entra com o próprio login e vê só o que o papel dela permite.
            </Vazio>
          )}
        </div>
      )}

      {!loading && !termo && (
        <div className="eq-embaixo">
          {(mostraConvites || veHistorico) && (
            <div>
              {mostraConvites && (
                <ConvitesPendentesSecao convites={convites} podeCancelar={(c) => podeCancelarConvite(c.role, isOwner)} onCancelar={setCancelando}/>
              )}
              {veHistorico && (
                <HistoricoEquipePainel linhas={historico} mostrar={histMostrar} profs={profs} carregando={histCarregando} erro={histErro}
                  temMais={histTemMais} onMais={maisHistorico} onTentar={() => empresaId && carregarHistorico(empresaId, 0)}/>
              )}
            </div>
          )}
          {empresaId && pode('equipe.ver_acessos') && (
            <UltimosAcessos empresaId={empresaId} fotos={Object.fromEntries(profs.map(p => [p.user_id, p.user.foto_url]))}/>
          )}
        </div>
      )}

      {aberta && empresaId && (
        <PessoaGaveta
          key={aberta.id}
          prof={aberta}
          empresaId={empresaId}
          mes={mes}
          veSelo={veSeloExcecoes}
          excecoes={veSeloExcecoes ? contarExcecoes(cfgPerms, aberta.user_id, aberta.role) : 0}
          excecoesTitulo={veSeloExcecoes ? rotulosExcecoes(cfgPerms, aberta.user_id, aberta.role).join(', ') : ''}
          visiveis={numerosVisiveis(meuUserId, aberta.user_id, pode)}
          podeAlterarRole={meuRole === 'owner' && aberta.user_id !== meuUserId}
          podeGerenciar={podeGerenciarMembro({ isOwner, userId: meuUserId ?? '' }, podeEquipe, { role: aberta.role, userId: aberta.user_id })}
          onFechar={() => setAbertaId(null)}
          onSalvo={dados => salvarInfo(aberta, dados)}
          onParcial={dados => salvarParcial(aberta, dados)}
          onToggle={() => toggleAtivo(aberta)}
          onPagar={() => pagarComissoesDoMes(aberta)}
          onAlterarRole={() => setConfirmPapel(aberta)}
        />
      )}

      {modal && empresaId && (
        <ConvidarGaveta empresaId={empresaId} isOwner={isOwner} equipe={profs} onClose={() => setModal(false)} onSalvo={onProfSalva}
          onConvitePendente={onConvitePendente}/>
      )}

      <ConfirmDialog
        open={!!cancelando}
        title="Cancelar convite"
        message={`O convite para "${cancelando?.nome || cancelando?.email}" será cancelado e ela não poderá mais aceitá-lo.`}
        confirmLabel="Cancelar convite"
        cancelLabel="Voltar"
        variant="warning"
        loading={cancelandoOcupado}
        onConfirm={confirmarCancelarConvite}
        onCancel={() => { if (!cancelandoRef.current) setCancelando(null); }}
      />

      <ConfirmDialog
        open={!!confirmPapel}
        title={confirmPapel?.role === 'gestor' ? 'Rebaixar para profissional' : 'Promover a gestora'}
        message={`${confirmPapel?.user.nome} passa a ver e fazer o que o papel ${confirmPapel?.role === 'gestor' ? 'Profissional' : 'Gestora'} permite. Você pode ajustar em Configurações, Permissões.`}
        confirmLabel={confirmPapel?.role === 'gestor' ? 'Rebaixar' : 'Promover'}
        variant="warning"
        loading={gravando}
        onConfirm={confirmarPapel}
        onCancel={() => setConfirmPapel(null)}
      />

      <ConfirmDialog
        open={!!confirmDesativar}
        title="Desativar profissional"
        message={`"${confirmDesativar?.user.nome}" não aparecerá em novos agendamentos. Esta ação pode ser desfeita reativando o perfil.`}
        confirmLabel="Desativar"
        variant="warning"
        loading={gravando}
        onConfirm={confirmarDesativar}
        onCancel={() => setConfirmDesativar(null)}
      />

      <AvisoTela aviso={aviso} sair={() => setAviso(null)}/>
    </div>
  );
}
