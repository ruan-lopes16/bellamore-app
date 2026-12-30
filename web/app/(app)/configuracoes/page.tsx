'use client';

import { Suspense, useEffect, useEffectEvent, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Bell, ChevronLeft, ChevronRight, Clock, CreditCard, Lock, Palette, PiggyBank, ShieldCheck, Store, Target, User, type LucideIcon,
} from 'lucide-react';
import { AvisoTela, type AvisoDeTela } from '@/components/AvisoTela';
import { BarraSalvar } from '@/components/BarraSalvar';
import { CabecalhoTela } from '@/components/CabecalhoTela';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import { ParametroDeEntrada } from '@/components/ParametroDeEntrada';
import { usePermissoes } from '@/components/PermissoesProvider';
import { CartoesConfig } from '@/components/configuracoes/CartoesConfig';
import { PermissoesPanel } from '@/components/permissoes/PermissoesPanel';
import { percorrerItens } from '@/lib/atalhosTeclado';
import { maskPhone, validaCNPJ } from '@/lib/masks';
import { createClient } from '@/lib/supabase/client';
import {
  colunasAlteradas, montarPayloadEmpresa, salvarPreferenciaNotificacao, temAlteracoes, type PreferenciaNotificacao,
} from '@shared/configuracoes-empresa';
import { mensagemErroBanco } from '@shared/erros';
import { carregarMetasMensais, metasAlteradas, salvarMetasMensais, type MetasDoMes } from '@shared/metas-mensais';
import { ErroDeCarga } from '../estoque/pecas';
import { ConfiguracoesSkeleton } from './ConfiguracoesSkeleton';
import { RepasseDaTaxa } from './RepasseDaTaxa';
import { SecaoAparencia } from './SecaoAparencia';
import { SecaoAvisos } from './SecaoAvisos';
import { SecaoEstudio } from './SecaoEstudio';
import { SecaoHorarios } from './SecaoHorarios';
import { SecaoMeta } from './SecaoMeta';
import { SecaoPerfil, type CamposPerfil } from './SecaoPerfil';
import { SecaoReserva } from './SecaoReserva';
import { SecaoSaldo } from './SecaoSaldo';
import {
  CAMPOS_VAZIOS, assuntosAlterados, buscarEmpresa, camposDaEmpresa, diaComHorarioInvalido, diasValidos, formDaEmpresa, listarNomes,
  type CamposEmpresa, type EmpresaRow, type Secao,
} from './tipos';

const supabase = createClient();

const SECOES_EMPRESA: Secao[] = ['dados', 'horarios', 'meta', 'cartoes', 'reserva', 'saldo'];
const PERFIL_VAZIO: CamposPerfil = { nome: '', telefone: '' };

/** Metas por mês: só a dona edita, então só ela carrega. Falha não pode virar "sem metas". */
const buscarMetas = (dona: boolean, empresaId: string): Promise<MetasDoMes | null | 'erro'> =>
  dona ? carregarMetasMensais(supabase, empresaId).catch(() => 'erro' as const) : Promise.resolve(null);

type Item = { key: Secao; label: string };
const ICONES: Record<Secao, LucideIcon> = {
  dados: Store, horarios: Clock, meta: Target, cartoes: CreditCard, reserva: ShieldCheck, saldo: PiggyBank,
  permissoes: Lock, perfil: User, notificacoes: Bell, aparencia: Palette,
};

/** useSearchParams exige Suspense nesta versão do Next (build estático). */
export default function ConfiguracoesPage() {
  return <Suspense fallback={<ConfiguracoesSkeleton/>}><ConfiguracoesConteudo/></Suspense>;
}

/** Enter em qualquer campo salva, como o botão da barra. */
function Formulario({ enviar, children }: { enviar: (e: FormEvent) => void; children: ReactNode }) {
  return (
    <form noValidate onSubmit={enviar}>
      {children}
      <button type="submit" className="sr-only" tabIndex={-1} aria-hidden>Salvar</button>
    </form>
  );
}

/** Troca só o `?aba=` do endereço, sem navegar. */
function guardarNoEndereco(secao: Secao | null) {
  const url = new URL(window.location.href);
  url.searchParams.delete('membro');
  if (secao) url.searchParams.set('aba', secao); else url.searchParams.delete('aba');
  window.history.replaceState(null, '', url);
}

function ConfiguracoesConteudo() {
  // Empresa ativa resolvida no servidor (cookie validado), nunca uma empresa qualquer de empresa_membros.
  const { empresaId } = useEmpresaAtiva();
  const router = useRouter();
  const params = useSearchParams();
  const { pode, papel } = usePermissoes();
  // Dados da empresa: só a dona. Taxas e saldo: chave 'config.taxas' (a dona sempre tem).
  const isOwner = pode('dona');
  const podeEditarTaxa = pode('config.taxas');
  const verEmpresa    = pode('dona') || pode('config.taxas');
  const verPermissoes = pode('dona') || papel === 'gestor';

  const grupos: { titulo: string; itens: Item[] }[] = [
    { titulo: 'Estúdio', itens: isOwner ? [
      { key: 'dados', label: 'Dados do estúdio' },
      { key: 'horarios', label: 'Horários' },
      { key: 'meta', label: 'Meta do mês' },
    ] : [] },
    { titulo: 'Cobrança', itens: verEmpresa ? [
      { key: 'cartoes', label: 'Cartões e taxas' },
      { key: 'reserva', label: 'Reserva e cancelamento' },
      { key: 'saldo', label: 'Saldo da cliente' },
    ] : [] },
    { titulo: 'Pessoas', itens: verPermissoes ? [{ key: 'permissoes', label: 'Permissões' }] : [] },
    { titulo: 'Você', itens: [
      { key: 'perfil', label: 'Meu perfil' },
      { key: 'notificacoes', label: 'Notificações' },
      { key: 'aparencia', label: pode('agenda.ver_equipe') ? 'Aparência e agenda' : 'Aparência' },
    ] },
  ].filter(g => g.itens.length > 0) as { titulo: string; itens: Item[] }[];
  const itens = grupos.flatMap(g => g.itens);
  const nomeDe = (s: Secao) => itens.find(i => i.key === s)?.label ?? '';

  // Assunto inicial: o da URL (se a pessoa puder vê-lo), senão o primeiro da lista.
  const abaDaUrl = params.get('aba');
  const membroDaUrl = params.get('membro');
  const [secao, setSecao] = useState<Secao>(() =>
    abaDaUrl === 'empresa' && verEmpresa ? (isOwner ? 'dados' : 'cartoes')
      : itens.find(i => i.key === abaDaUrl)?.key ?? itens[0].key);
  // Celular: começa no índice (a não ser que a URL já aponte um assunto); no computador ele fica sempre ao lado.
  const [noIndice, setNoIndice] = useState(!abaDaUrl);
  const titulo = useRef<HTMLHeadingElement>(null);
  const menu = useRef<HTMLElement>(null);

  const [loading, setLoading] = useState(true);
  const [erroCarga, setErroCarga] = useState('');
  const [tentativa, setTentativa] = useState(0);

  // `base` é o que veio do banco: o Salvar grava só o que mudou em relação a ela
  // (formulário antigo nunca devolve ao banco um endereço sem o CEP gravado em outro lugar).
  const [campos, setCampos] = useState<CamposEmpresa>(CAMPOS_VAZIOS);
  const [base, setBase] = useState<CamposEmpresa>(CAMPOS_VAZIOS);
  const [perfil, setPerfil] = useState<CamposPerfil>(PERFIL_VAZIO);
  const [perfilBase, setPerfilBase] = useState<CamposPerfil>(PERFIL_VAZIO);

  const [userId, setUserId] = useState('');
  const [foto, setFoto] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [emailPendente, setEmailPendente] = useState('');
  // Preferências de notificação (por usuário, migration 077)
  const [notifResumo, setNotifResumo] = useState(true);
  const [notifLembrete, setNotifLembrete] = useState(true);

  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState<AvisoDeTela | null>(null);
  // Permissões têm rascunho próprio: sair com ele aberto pede confirmação.
  const [rascunhoPermissoes, setRascunhoPermissoes] = useState(false);
  const [destino, setDestino] = useState<Secao | null>(null);

  const metasPorSalvar = metasAlteradas(base.metasMes, campos.metasMes);
  const mudouEmpresa = verEmpresa && (temAlteracoes(formDaEmpresa(base), formDaEmpresa(campos)) || Object.keys(metasPorSalvar).length > 0);
  const mudouPerfil = temAlteracoes(perfilBase, perfil);
  const porSalvar = [...(mudouEmpresa ? assuntosAlterados(base, campos) : []), ...(mudouPerfil ? ['perfil' as Secao] : [])];

  function avisar(texto: string, comErro = false) {
    setAviso(a => ({ chave: (a?.chave ?? 0) + 1, texto, erro: comErro }));
  }
  function mudar(parte: Partial<CamposEmpresa>) { setErro(''); setCampos(c => ({ ...c, ...parte })); }

  function mostrarSecao(s: Secao) {
    setSecao(s); setNoIndice(false); setErro('');
    // O endereço acompanha o assunto: recarregar ou guardar o link volta para o mesmo lugar.
    guardarNoEndereco(s);
    // No celular o índice some, então o foco vai para o título do assunto.
    requestAnimationFrame(() => { if (!menu.current?.offsetParent) titulo.current?.focus(); });
  }
  function abrirSecao(s: Secao) {
    if (secao === 'permissoes' && s !== secao && rascunhoPermissoes) { setDestino(s); return; }
    mostrarSecao(s);
  }
  function voltarAoIndice() {
    setNoIndice(true);
    guardarNoEndereco(null);
    requestAnimationFrame(() => menu.current?.querySelector<HTMLElement>('[aria-current]')?.focus());
  }

  const aplicarEmpresa = useEffectEvent((empresa: EmpresaRow, metas: MetasDoMes | null) => {
    const c = camposDaEmpresa(empresa, metas);
    setCampos(c); setBase(c);
  });

  useEffect(() => {
    let vivo = true;
    void (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!vivo) return;
      if (!user) { setErroCarga('Sua sessão terminou. Entre de novo para continuar.'); setLoading(false); return; }
      const [rEmpresa, rMetas, rPerfil] = await Promise.all([
        buscarEmpresa(supabase, empresaId),
        buscarMetas(isOwner, empresaId),
        supabase.from('users').select('nome, telefone, foto_url, notif_resumo_diario, notif_lembrete_atendimento').eq('id', user.id).single(),
      ]);
      if (!vivo) return;
      setLoading(false);
      // Sem os dados, um formulário vazio pareceria um cadastro apagado: mostra o erro no lugar.
      if (rPerfil.error || rMetas === 'erro' || (verEmpresa && (rEmpresa.error || !rEmpresa.data))) {
        setErroCarga('Não foi possível carregar as configurações. Confira a internet.');
        return;
      }
      setErroCarga('');
      if (rEmpresa.data) aplicarEmpresa(rEmpresa.data, rMetas);
      const p = { nome: rPerfil.data.nome ?? '', telefone: maskPhone(rPerfil.data.telefone ?? '') };
      setPerfil(p); setPerfilBase(p);
      setFoto(rPerfil.data.foto_url ?? null);
      setNotifResumo(rPerfil.data.notif_resumo_diario ?? true);
      setNotifLembrete(rPerfil.data.notif_lembrete_atendimento ?? true);
      setUserId(user.id);
      setEmail(user.email ?? '');
      setEmailPendente(user.new_email ?? '');
    })();
    return () => { vivo = false; };
  }, [empresaId, verEmpresa, isOwner, tentativa]);

  // Ao voltar para a tela (PWA retomado, outra aba), relê a empresa se nada foi editado aqui:
  // senão a tela seguia mostrando o endereço de quando foi aberta, sem o CEP salvo depois.
  const podeReler = useEffectEvent(() => verEmpresa && !loading && !erroCarga && !mudouEmpresa && !salvando);
  useEffect(() => {
    async function aoVoltar() {
      if (document.visibilityState !== 'visible' || !podeReler()) return;
      const [{ data }, metas] = await Promise.all([buscarEmpresa(supabase, empresaId), buscarMetas(isOwner, empresaId)]);
      if (data && metas !== 'erro' && podeReler()) aplicarEmpresa(data, metas);
    }
    document.addEventListener('visibilitychange', aoVoltar);
    return () => document.removeEventListener('visibilitychange', aoVoltar);
  }, [empresaId, isOwner]);

  // Fechar ou recarregar a aba com algo por salvar: o navegador pergunta antes.
  const pendencia = porSalvar.length > 0 || rascunhoPermissoes;
  useEffect(() => {
    if (!pendencia) return;
    const segurar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', segurar);
    return () => window.removeEventListener('beforeunload', segurar);
  }, [pendencia]);

  /** Grava a empresa. Devolve a mensagem de erro, ou null quando deu certo. */
  async function salvarEmpresa(): Promise<string | null> {
    if (!isOwner && !podeEditarTaxa) return 'Você não tem permissão para editar as configurações.';
    if (isOwner && !campos.nome.trim()) return 'Informe o nome do estúdio.';
    // O CNPJ só é enviado pela dona; a gestora nem vê o campo, então não pode travar nele.
    if (isOwner && campos.cnpj.trim() && !validaCNPJ(campos.cnpj)) return 'CNPJ inválido. Verifique os dígitos.';
    if (isOwner && temAlteracoes(base.horarios, campos.horarios)) {
      const dia = diaComHorarioInvalido(campos.horarios);
      if (dia) return `Confira o horário de ${dia.toLowerCase()}: o fechamento precisa vir depois da abertura.`;
    }
    if (campos.saldoExpiraAtivo && diasValidos(campos.saldoValidadeDias) == null) return 'Informe a validade em dias.';
    // Dados da empresa só a dona. Quem salva só com config.taxas manda SÓ as colunas taxa_*
    // (o trigger da 083 recusa qualquer outra coluna vinda de quem não é a dona) — regra de shared.
    // E só as colunas que mudaram desde a carga (colunasAlteradas): campo intocado não é regravado.
    const enviados = campos;
    const antes = formDaEmpresa(base), atual = formDaEmpresa(enviados);
    const payload = montarPayloadEmpresa({
      ehDona: isOwner,
      podeTaxas: podeEditarTaxa,
      dados: colunasAlteradas(antes.dados, atual.dados),
      taxas: colunasAlteradas(antes.taxas, atual.taxas),
    });
    if (Object.keys(payload).length > 0) {
      const { data: atualizadas, error } = await supabase.from('empresas').update(payload).eq('id', empresaId).select('id');
      // 0 linhas sem erro = RLS recusou (sem config.taxas no banco): não mostra "salvas".
      if (error || !atualizadas || atualizadas.length === 0) {
        return mensagemErroBanco(error ?? { code: '42501' }, 'salvar as configurações da empresa');
      }
      setBase({ ...enviados, metasMes: base.metasMes });
    }
    const erroMetas = await salvarMetasMensais(supabase, empresaId, metasPorSalvar);
    if (erroMetas) return mensagemErroBanco(erroMetas, 'salvar as metas por mês');
    setBase(enviados);
    return null;
  }

  async function salvarPerfil(): Promise<string | null> {
    const enviado = perfil;
    if (!enviado.nome.trim()) return 'Informe o seu nome.';
    const { data: atualizadas, error } = await supabase.from('users').update({
      nome:     enviado.nome.trim(),
      telefone: enviado.telefone.trim() || null,
    }).eq('id', userId).select('id');
    if (error || !atualizadas || atualizadas.length === 0) return mensagemErroBanco(error ?? { code: '42501' }, 'salvar o seu perfil');
    setPerfilBase(enviado);
    return null;
  }

  /** Um Salvar só: grava o que mudou na empresa e no perfil, esteja a pessoa em que assunto estiver. */
  async function salvar(e?: FormEvent) {
    e?.preventDefault();
    if (salvando) return;
    if (!mudouEmpresa && !mudouPerfil) { avisar('Nenhuma alteração para salvar.'); return; }
    setSalvando(true); setErro('');
    const falha = (mudouEmpresa ? await salvarEmpresa() : null) ?? (mudouPerfil ? await salvarPerfil() : null);
    setSalvando(false);
    if (falha) { setErro(falha); return; }
    avisar(mudouEmpresa ? 'Configurações salvas!' : 'Perfil atualizado!');
    // Menu lateral e cabeçalho mostram o nome e a logo lidos no servidor.
    router.refresh();
  }

  function descartar() { setErro(''); setCampos(base); setPerfil(perfilBase); }

  /** Interruptor de notificação: salva na hora, sem esperar o Salvar. */
  async function alterarPrefNotif(campo: PreferenciaNotificacao, valor: boolean) {
    const setter = campo === 'notif_resumo_diario' ? setNotifResumo : setNotifLembrete;
    setter(valor);
    // Regra única (web e app): confere erro E linhas — 0 linhas sem erro não é "salvo".
    try {
      await salvarPreferenciaNotificacao(supabase, userId, campo, valor);
    } catch (e) {
      setter(!valor);
      avisar(e instanceof Error ? e.message : 'Não deu pra salvar a preferência. Tente de novo.', true);
    }
  }

  if (loading) return <ConfiguracoesSkeleton/>;
  if (erroCarga) {
    return (
      <div className="bm-page">
        <CabecalhoTela titulo="Configurações"/>
        <ErroDeCarga tentar={() => { setLoading(true); setTentativa(t => t + 1); }}>{erroCarga}</ErroDeCarga>
      </div>
    );
  }

  return (
    <div className="bm-page">
      <ParametroDeEntrada parametro="conta" abrir={valor => { if (valor === 'perfil') abrirSecao('perfil'); }}/>
      <CabecalhoTela titulo="Configurações" apoio="Dados do estúdio, cobrança, permissões e suas preferências"/>

      <div className={noIndice ? 'cf no-indice' : 'cf'}>
        <nav ref={menu} aria-label="Assuntos" className="cf-menu" onKeyDown={percorrerItens}>
          {grupos.map(g => (
            <div key={g.titulo} role="group" aria-label={g.titulo}>
              {g.itens.map(it => {
                const Icone = ICONES[it.key];
                return (
                  <button key={it.key} type="button" data-item onClick={() => abrirSecao(it.key)} aria-current={secao === it.key ? 'page' : undefined}>
                    <Icone size={18} aria-hidden/>
                    <span>{it.label}</span>
                    {porSalvar.includes(it.key) && <i title="Falta salvar"><span className="sr-only">, falta salvar</span></i>}
                    <ChevronRight size={17} aria-hidden/>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="cf-lado">
          <button type="button" className="cf-voltar" onClick={voltarAoIndice}><ChevronLeft size={18} aria-hidden/> Configurações</button>
          <section className="pc-painel cf-painel" aria-labelledby="cf-titulo" key={secao}>
            <h2 id="cf-titulo" ref={titulo} tabIndex={-1}>{nomeDe(secao)}</h2>

            {SECOES_EMPRESA.includes(secao) && secao !== 'cartoes' && (
              <Formulario enviar={salvar}>
                {secao === 'dados' && (
                  <SecaoEstudio empresaId={empresaId} campos={campos} mudar={mudar} avisar={avisar}
                    logoGravada={logoUrl => { setCampos(c => ({ ...c, logoUrl })); setBase(b => ({ ...b, logoUrl })); router.refresh(); }}/>
                )}
                {secao === 'horarios' && <SecaoHorarios horarios={campos.horarios} mudar={horarios => mudar({ horarios })}/>}
                {secao === 'meta' && (
                  <SecaoMeta meta={campos.metaMensal} metasMes={campos.metasMes} horarios={campos.horarios} mudar={mudar}/>
                )}
                {secao === 'reserva' && <SecaoReserva campos={campos} mudar={mudar} podeEditar={podeEditarTaxa}/>}
                {secao === 'saldo' && <SecaoSaldo campos={campos} mudar={mudar} podeEditar={podeEditarTaxa}/>}
              </Formulario>
            )}
            {secao === 'cartoes' && (
              <>
                <CartoesConfig empresaId={empresaId}/>
                <RepasseDaTaxa regras={campos.regrasSaldo} mudar={regrasSaldo => mudar({ regrasSaldo })} podeEditar={podeEditarTaxa}/>
              </>
            )}
            {secao === 'permissoes' && userId && (
              <PermissoesPanel empresaId={empresaId} meuUserId={userId} membroInicial={membroDaUrl ?? undefined} aoSujar={setRascunhoPermissoes}/>
            )}
            {secao === 'perfil' && (
              <SecaoPerfil perfil={perfil} mudar={p => { setErro(''); setPerfil(a => ({ ...a, ...p })); }} enviar={salvar}
                foto={foto} email={email} pendente={emailPendente} emailPedido={setEmailPendente} avisar={avisar}
                papel={isOwner ? 'Proprietária' : papel === 'gestor' ? 'Gestão' : 'Profissional'}/>
            )}
            {secao === 'notificacoes' && (
              <SecaoAvisos empresaId={empresaId} dona={isOwner} resumo={notifResumo} lembrete={notifLembrete} mudar={alterarPrefNotif}/>
            )}
            {secao === 'aparencia' && <SecaoAparencia empresaId={empresaId} userId={userId} verEquipe={pode('agenda.ver_equipe')}/>}
          </section>

          {porSalvar.length > 0 && !rascunhoPermissoes && (
            <BarraSalvar texto={`Falta salvar: ${listarNomes(porSalvar.map(nomeDe))}.`} erro={erro} salvando={salvando}
              salvar={() => void salvar()} descartar={descartar}/>
          )}
        </div>
      </div>

      <ConfirmDialog open={destino !== null} variant="warning" title="Descartar as alterações não salvas?"
        message="As mudanças em Permissões ainda não foram salvas." confirmLabel="Descartar" cancelLabel="Continuar editando"
        onCancel={() => setDestino(null)}
        onConfirm={() => { setRascunhoPermissoes(false); if (destino) mostrarSecao(destino); setDestino(null); }}/>
      <AvisoTela aviso={aviso} sair={() => setAviso(null)}/>
    </div>
  );
}
