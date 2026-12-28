'use client';

import { useEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import { useState, useEffect, useLayoutEffect, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ParametroDeEntrada } from '@/components/ParametroDeEntrada';
import { ConfigAvisoHorario, useConfigAviso } from '@/components/observacoes/ConfigAvisoHorario';
import { fraseDoAviso } from '@shared/observacoes-consultas';
import { createClient } from '@/lib/supabase/client';
import { Sk } from '@/components/Skeleton';
import { CabecalhoTela } from '@/components/CabecalhoTela';
import { AlertCircle, Check, Upload, Building2, User, Clock, Moon, Sun, Loader2, ImageIcon, Mail, Target, Ban, Banknote, Bell, KeyRound, ChevronRight, ChevronLeft } from 'lucide-react';
import { validaCNPJ, maskCNPJ, maskPhone, maskMoeda, parseMoeda, formatMoeda, maskComCursor } from '@/lib/masks';
import { registrarEInscrever } from '@/components/SwRegister';
import Image from 'next/image';
import { usePermissoes } from '@/components/PermissoesProvider';
import { PermissoesPanel } from '@/components/permissoes/PermissoesPanel';
import { mensagemErroBanco } from '@shared/erros';
import { carregarPreferenciaAgenda, salvarPreferenciaAgenda, type PreferenciaAgenda } from '@shared/agenda-consultas';
import { CartoesConfig } from '@/components/configuracoes/CartoesConfig';
import { parseValorBR } from '@shared/comanda-fechamento';
import { lerEnderecoEmpresa, serializarEnderecoEmpresa } from '@shared/endereco';
import {
  MENSAGEM_EMAIL_CONFIRMACAO, validarTrocaEmail, salvarPreferenciaNotificacao,
  SEGMENTOS_EMPRESA, enderecoDoViaCep, dadosDoCnpj, caminhoLogoEmpresa, validarArquivoLogo, montarPayloadEmpresa,
  colunasAlteradas, temAlteracoes,
} from '@shared/configuracoes-empresa';
import { validarNovaSenha, SENHA_MINIMA } from '@/lib/senha';
import { regrasSaldoDaLinha, REGRAS_SALDO_SEM_109, TEXTO_REPASSE, type RegrasSaldo, type LinhaRegrasSaldo } from '@shared/saldo-cliente';

const supabase = createClient();

/** Linha da empresa ativa (carga inicial e releitura ao voltar à tela). */
function buscarEmpresa(empresaId: string) {
  return supabase.from('empresas').select('*').eq('id', empresaId).single();
}
type EmpresaRow = NonNullable<Awaited<ReturnType<typeof buscarEmpresa>>['data']>;

/** Dias de validade do saldo: inteiro maior que zero, ou null. */
function diasValidos(v: string): number | null {
  const n = Number(v.trim());
  return Number.isInteger(n) && n > 0 ? n : null;
}

type DiaSemana = 'seg' | 'ter' | 'qua' | 'qui' | 'sex' | 'sab' | 'dom';
type HorarioDia = { aberto: boolean; inicio: string; fim: string };
type Horarios    = Record<DiaSemana, HorarioDia>;

const DIAS: { key: DiaSemana; label: string }[] = [
  { key: 'seg', label: 'Segunda-feira' },
  { key: 'ter', label: 'Terça-feira'   },
  { key: 'qua', label: 'Quarta-feira'  },
  { key: 'qui', label: 'Quinta-feira'  },
  { key: 'sex', label: 'Sexta-feira'   },
  { key: 'sab', label: 'Sábado'        },
  { key: 'dom', label: 'Domingo'       },
];

const HORARIO_DEFAULT: Horarios = {
  seg: { aberto: true,  inicio: '08:00', fim: '18:00' },
  ter: { aberto: true,  inicio: '08:00', fim: '18:00' },
  qua: { aberto: true,  inicio: '08:00', fim: '18:00' },
  qui: { aberto: true,  inicio: '08:00', fim: '18:00' },
  sex: { aberto: true,  inicio: '08:00', fim: '18:00' },
  sab: { aberto: true,  inicio: '08:00', fim: '13:00' },
  dom: { aberto: false, inicio: '08:00', fim: '12:00' },
};

const inputCls = "w-full h-10 px-3.5 rounded-lg border border-border bg-bg text-text text-sm placeholder:text-text-4 focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition";
const labelCls = "block text-[12.5px] font-medium text-text-2 mb-1.5";

const SECTION_COLORS = {
  primary: { bg: 'var(--color-primary-soft)', fg: 'var(--color-primary)' },
  accent:  { bg: 'var(--color-accent-soft)',  fg: 'var(--color-accent)'  },
  green:   { bg: 'var(--color-green-soft)',   fg: 'var(--color-green)'   },
  rose:    { bg: 'var(--color-rose-soft)',    fg: 'var(--color-rose)'    },
} as const;

type SectionColor = keyof typeof SECTION_COLORS;

/**
 * Painel de um assunto (redesign Fichário, 2026-12): título simples, sem ícone colorido.
 * `icon`/`color` ficam na assinatura por compatibilidade, mas não aparecem.
 */
function SectionCard({ title, children }: {
  title: string; icon?: React.ElementType; children: React.ReactNode; color?: SectionColor;
}) {
  return (
    <section className="rounded-[10px] border border-border bg-surface p-5 flex flex-col gap-4">
      <h2 className="text-[15px] font-semibold text-text">{title}</h2>
      {children}
    </section>
  );
}

type PermissaoPush = 'default' | 'granted' | 'denied' | 'sem-suporte';

/**
 * Card de status/ativação do push no aparelho atual. O pedido de permissão
 * só acontece no clique — no Safari/iOS, chamar Notification.requestPermission()
 * fora de um gesto direto do usuário é negado silenciosamente, sem popup
 * nenhum (é por isso que não roda automático em lugar nenhum do app).
 */
function StatusPushDispositivo({ frase }: { frase: string }) {
  const [permissao, setPermissao] = useState<PermissaoPush>('sem-suporte');
  const [ativando,  setAtivando]  = useState(false);

  useEffect(() => {
    const apto = 'serviceWorker' in navigator && 'PushManager' in window && typeof Notification !== 'undefined';
    setPermissao(apto ? (Notification.permission as PermissaoPush) : 'sem-suporte');
  }, []);

  async function ativar() {
    setAtivando(true);
    try {
      const resultado = await Notification.requestPermission();
      setPermissao(resultado as PermissaoPush);
      if (resultado === 'granted') await registrarEInscrever();
    } catch {
      // Falha silenciosa: o card continua mostrando o estado atual.
    } finally {
      setAtivando(false);
    }
  }

  if (permissao === 'sem-suporte') return null;

  // Linha de status deste aparelho, dentro do card único de Notificações (igual ao app).
  return (
    <div className="pb-4 mb-1" style={{ borderBottom: '1px solid var(--color-border-soft)' }}>
      <div className="flex items-center gap-4">
        <div className="w-10 h-10 rounded-[10px] flex items-center justify-center flex-shrink-0" style={{ background: permissao === 'granted' ? 'var(--color-green-soft)' : 'var(--color-primary-soft)' }}>
          <Bell size={18} style={{ color: permissao === 'granted' ? 'var(--color-green)' : 'var(--color-primary)' }}/>
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontFamily: 'var(--font-sans)', fontSize: 14, fontWeight: 700, color: 'var(--color-ink)' }}>
            {permissao === 'granted' ? 'Ativadas neste aparelho'
              : permissao === 'denied' ? 'Bloqueadas neste aparelho'
              : 'Ativar notificações'}
          </p>
          <p style={{ fontFamily: 'var(--font-sans)', fontSize: 12, color: 'var(--color-ink3)', marginTop: 2 }}>
            {permissao === 'granted' ? `Você recebe o resumo do dia e um aviso ${frase}.`
              : permissao === 'denied' ? 'Ative em Ajustes do aparelho > Notificações > Bellamore (não dá para pedir de novo por aqui).'
              : `Receba o resumo do dia e um aviso ${frase}, direto na tela do celular.`}
          </p>
        </div>
        {permissao === 'default' && (
          <button type="button" onClick={ativar} disabled={ativando}
            className="press flex-shrink-0 h-9 px-4 rounded-lg text-on-solid text-xs font-bold transition disabled:opacity-60"
            style={{ background: 'var(--color-primary)' }}>
            {ativando ? 'Ativando…' : 'Ativar'}
          </button>
        )}
      </div>
    </div>
  );
}

function ToggleLinha({ label, desc, checked, onToggle }: {
  label: string; desc: string; checked: boolean; onToggle: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center gap-3">
      <button type="button" onClick={() => onToggle(!checked)}
        className={`relative w-10 h-5 rounded-full transition flex-shrink-0 cursor-pointer ${checked ? 'bg-primary' : 'bg-border'}`}>
        <span className={`absolute top-0.5 w-4 h-4 rounded-full shadow transition-all ${checked ? 'left-[22px] bg-on-solid' : 'left-0.5 bg-white'}`}/>
      </button>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ fontFamily: 'var(--font-sans)', fontSize: 13, fontWeight: 600, color: 'var(--color-ink)' }}>{label}</p>
        <p style={{ fontFamily: 'var(--font-sans)', fontSize: 11.5, color: 'var(--color-ink3)' }}>{desc}</p>
      </div>
    </div>
  );
}

/**
 * "Minha agenda abre em": preferência da pessoa para a agenda da empresa (própria ou todas as
 * profissionais). Só para quem tem `agenda.ver_equipe`. Salva na hora e mostra o retorno da
 * gravação (inclusive o erro em português); a troca manual do filtro na agenda não altera isto.
 */
function CardAgendaAbreEm({ empresaId, userId }: { empresaId: string; userId: string }) {
  const [valor, setValor] = useState<PreferenciaAgenda | null>('propria');
  const [carregada, setCarregada] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  useEffect(() => {
    if (!empresaId || !userId) return;
    let ativo = true;
    carregarPreferenciaAgenda(supabase, empresaId, userId)
      .then(v => { if (ativo) { setValor(v); setCarregada(true); } })
      .catch(e => { if (ativo) setMsg({ ok: false, texto: e instanceof Error ? e.message : 'Não foi possível carregar a preferência.' }); });
    return () => { ativo = false; };
  }, [empresaId, userId]);

  async function escolher(novo: PreferenciaAgenda) {
    if (valor === null || novo === valor || salvando) return;
    const anterior = valor;
    setValor(novo); setSalvando(true); setMsg(null);
    try {
      await salvarPreferenciaAgenda(supabase, empresaId, novo);
      setMsg({ ok: true, texto: 'Preferência salva.' });
    } catch (e) {
      setValor(anterior);
      setMsg({ ok: false, texto: e instanceof Error ? e.message : 'Não foi possível salvar a preferência.' });
    } finally {
      setSalvando(false);
    }
  }

  // Sem a 094 (preferência null) o campo não existe: nada para salvar.
  if (valor === null) return null;
  const opcoes: { v: PreferenciaAgenda; label: string }[] = [
    { v: 'propria', label: 'Minha agenda' },
    { v: 'todas',   label: 'Todas as profissionais' },
  ];
  return (
    <SectionCard title="Minha agenda abre em" icon={Clock} color="primary">
      <div className="flex flex-wrap gap-2">
        {opcoes.map(o => (
          <button key={o.v} type="button" onClick={() => escolher(o.v)} disabled={salvando || (!carregada && !msg)}
            className="press h-10 px-4 rounded-lg border text-sm font-semibold transition disabled:opacity-50"
            style={valor === o.v
              ? { background: 'var(--color-primary)', color: 'var(--color-on-solid)', borderColor: 'var(--color-primary)' }
              : { background: 'var(--color-surface)', color: 'var(--color-ink2)', borderColor: 'var(--color-border)' }}>
            {o.label}
          </button>
        ))}
      </div>
      {msg && (
        <p className="text-xs" role={msg.ok ? 'status' : 'alert'} style={{ color: msg.ok ? 'var(--color-green)' : 'var(--color-rose)' }}>{msg.texto}</p>
      )}
    </SectionCard>
  );
}

/**
 * Card único de Notificações: status/ativação neste aparelho + preferência por tipo (independente de
 * dono/gestora/profissional). Antes eram 2 cards com o mesmo assunto; o app já usava um só.
 */
function CardPreferenciasNotificacao({ empresaId, dona, notifResumo, notifLembrete, onChange }: {
  empresaId: string; dona: boolean; notifResumo: boolean; notifLembrete: boolean;
  onChange: (campo: 'notif_resumo_diario' | 'notif_lembrete_atendimento', valor: boolean) => void;
}) {
  // Antecedência e observação no aviso (115): valem para o estúdio todo, então só a dona muda.
  const aviso = useConfigAviso(empresaId);
  const frase = fraseDoAviso(aviso.config);
  return (
    <SectionCard title="Notificações" icon={Bell} color="accent">
      <StatusPushDispositivo frase={frase} />
      <div className="flex flex-col gap-4">
        <ToggleLinha label="Resumo do dia" desc="1x por dia, às 07:00"
          checked={notifResumo} onToggle={v => onChange('notif_resumo_diario', v)}/>
        <ToggleLinha label="Lembrete de atendimento" desc={frase}
          checked={notifLembrete} onToggle={v => onChange('notif_lembrete_atendimento', v)}/>
      </div>
      {aviso.erro && <p role="alert" className="obs-erro">{aviso.erro}</p>}
      {dona && aviso.config && <ConfigAvisoHorario empresaId={empresaId} config={aviso.config} aoMudar={aviso.setConfig}/>}
    </SectionCard>
  );
}

type AbaConfig = 'empresa' | 'permissoes' | 'perfil';
/** Assuntos do índice lateral. Cada um abre sozinho (sem rolar uma página longa). */
type Secao = 'dados' | 'horarios' | 'meta' | 'cartoes' | 'reserva' | 'permissoes' | 'perfil' | 'notificacoes' | 'aparencia';
const SECOES_EMPRESA: Secao[] = ['dados', 'horarios', 'meta', 'cartoes', 'reserva'];
const SECOES_PERFIL: Secao[] = ['perfil', 'notificacoes', 'aparencia'];

/** useSearchParams exige Suspense nesta versão do Next (build estático). */
export default function ConfiguracoesPage() {
  return <Suspense fallback={null}><ConfiguracoesConteudo/></Suspense>;
}

function ConfiguracoesConteudo() {
  const empresaAtiva = useEmpresaAtiva();
  const router = useRouter();
  const params = useSearchParams();
  const { pode, papel } = usePermissoes();
  const verEmpresa    = pode('dona') || pode('config.taxas');
  const verPermissoes = pode('dona') || papel === 'gestor';
  const abaDaUrl = params.get('aba');
  const membroDaUrl = params.get('membro');

  // Assunto inicial: o da URL (se o usuário puder vê-lo), senão o primeiro da Empresa (quem puder) ou Meu perfil.
  const primeiraDaEmpresa: Secao = pode('dona') ? 'dados' : 'cartoes';
  const [secao, setSecao] = useState<Secao>(() => {
    if (abaDaUrl === 'permissoes' && verPermissoes) return 'permissoes';
    if (abaDaUrl === 'perfil') return 'perfil';
    if (abaDaUrl === 'empresa' && verEmpresa) return primeiraDaEmpresa;
    return verEmpresa ? primeiraDaEmpresa : 'perfil';
  });
  // Celular: começa no índice (a não ser que a URL já aponte um assunto); no computador o índice fica sempre ao lado.
  const [noIndice, setNoIndice] = useState(!abaDaUrl);
  const aba: AbaConfig = SECOES_EMPRESA.includes(secao) ? 'empresa' : secao === 'permissoes' ? 'permissoes' : 'perfil';
  function abrirSecao(s: Secao) { setSecao(s); setNoIndice(false); setErro(''); }
  const [loading,  setLoading]  = useState(true);
  const [darkMode, setDarkMode] = useState(false);

  useEffect(() => {
    const stored = localStorage.getItem('bellamore_dark_mode') === 'true';
    setDarkMode(stored);
    document.documentElement.classList.toggle('dark', stored);
  }, []);

  function toggleDark() {
    const next = !darkMode;
    setDarkMode(next);
    localStorage.setItem('bellamore_dark_mode', String(next));
    document.documentElement.classList.toggle('dark', next);
  }

  const [empresaId, setEmpresaId] = useState('');
  const [userId,    setUserId]    = useState('');
  // Dados da empresa: só a dona. Taxas de reserva/cancelamento: chave 'config.taxas' (a dona sempre tem).
  const isOwner = pode('dona');
  const podeEditarTaxa = pode('config.taxas');

  // Campos taxa de cancelamento
  const [taxaAtiva, setTaxaAtiva] = useState(false);
  const [taxaModo, setTaxaModo] = useState<'percentual' | 'fixo'>('percentual');
  const [taxaValor, setTaxaValor] = useState('0');
  const [taxaAplicaCancelado, setTaxaAplicaCancelado] = useState(true);
  const [taxaAplicaFaltou, setTaxaAplicaFaltou] = useState(true);

  // Campos taxa de reserva
  const [reservaAtiva, setReservaAtiva] = useState(false);
  const [reservaModo, setReservaModo] = useState<'percentual' | 'fixo'>('percentual');
  const [reservaValor, setReservaValor] = useState('0');
  const [saldoExpiraAtivo, setSaldoExpiraAtivo] = useState(false);
  const [saldoValidadeDias, setSaldoValidadeDias] = useState('90');
  // 109: o que o saldo paga, troco como saldo e repasse da taxa (sem a 109: escondido e não enviado)
  const [regrasSaldo, setRegrasSaldo] = useState<RegrasSaldo>(REGRAS_SALDO_SEM_109);


  // Campos empresa
  const [nome,      setNome]      = useState('');
  const [segmento,  setSegmento]  = useState('Estúdio');
  const [cnpj,      setCnpj]      = useState('');
  const [telefone,  setTelefone]  = useState('');
  const [cep,        setCep]        = useState('');
  const [rua,        setRua]        = useState('');
  const [numero,     setNumero]     = useState('');
  const [complemento,setComplemento]= useState('');
  const [bairro,     setBairro]     = useState('');
  const [cidade,     setCidade]     = useState('');
  const [uf,         setUf]         = useState('');
  const [logoUrl,   setLogoUrl]   = useState('');
  const [logoPreview,setLogoPreview] = useState('');
  const [horarios,    setHorarios]    = useState<Horarios>(HORARIO_DEFAULT);
  const [metaMensal,  setMetaMensal]  = useState('');

  const [buscandoCep,  setBuscandoCep]  = useState(false);
  const [buscandoCnpj, setBuscandoCnpj] = useState(false);

  // Campos perfil
  const [perfilNome,     setPerfilNome]     = useState('');
  const [perfilTelefone, setPerfilTelefone] = useState('');
  const [perfilEmail,    setPerfilEmail]    = useState('');

  // Preferências de notificação (por usuário, migration 077)
  const [notifResumo,   setNotifResumo]   = useState(true);
  const [notifLembrete, setNotifLembrete] = useState(true);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadando, setUploadando] = useState(false);

  const [salvando, setSalvando] = useState(false);
  const [toast,    setToast]    = useState('');
  const [erro,     setErro]     = useState('');

  // Fluxo de troca de e-mail
  const [emailPendente,  setEmailPendente]  = useState('');
  const [alterandoEmail, setAlterandoEmail] = useState(false);
  const [novoEmail,      setNovoEmail]      = useState('');
  const [novoEmailConf,  setNovoEmailConf]  = useState('');
  const [enviandoLink,   setEnviandoLink]   = useState(false);
  const [erroEmail,      setErroEmail]      = useState('');
  const [emailEnviado,   setEmailEnviado]   = useState('');

  // Troca de senha logada (o Supabase não exige a senha atual)
  const [novaSenha,      setNovaSenha]      = useState('');
  const [novaSenhaConf,  setNovaSenhaConf]  = useState('');
  const [trocandoSenha,  setTrocandoSenha]  = useState(false);
  const [msgSenha,       setMsgSenha]       = useState<{ ok: boolean; texto: string } | null>(null);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  }

  useEffect(() => {
    (async () => {
      setLoading(true);
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      setUserId(user.id);
      setPerfilEmail(user.email ?? '');
      setEmailPendente(user.new_email ?? '');

      // Empresa ativa resolvida no servidor (cookie validado), nunca uma empresa qualquer de empresa_membros.
      const membro = { empresa_id: empresaAtiva.empresaId };
      if (!membro) return;

      setEmpresaId(membro.empresa_id);

      const [{ data: empresa }, { data: perfil }] = await Promise.all([
        buscarEmpresa(membro.empresa_id),
        supabase.from('users').select('nome, telefone, notif_resumo_diario, notif_lembrete_atendimento').eq('id', user.id).single(),
      ]);

      if (empresa) aplicarEmpresa(empresa);

      if (perfil) {
        setPerfilNome(perfil.nome ?? '');
        setPerfilTelefone(maskPhone(perfil.telefone ?? ''));
        setNotifResumo(perfil.notif_resumo_diario ?? true);
        setNotifLembrete(perfil.notif_lembrete_atendimento ?? true);
      }

      setLoading(false);
    })();
  }, []);

  /** Preenche o formulário da empresa com a linha do banco (carga inicial e ao voltar à tela). */
  function aplicarEmpresa(empresa: EmpresaRow) {
        setNome(empresa.nome ?? '');
        setSegmento(empresa.segmento ?? 'Estúdio');
        setCnpj(maskCNPJ(empresa.cnpj ?? ''));
        setTelefone(maskPhone(empresa.telefone ?? ''));
        setLogoUrl(empresa.logo_url ?? '');
        setLogoPreview(empresa.logo_url ?? '');
        setMetaMensal(empresa.meta_mensal ? formatMoeda(Number(empresa.meta_mensal)) : '');

        setTaxaAtiva(empresa.taxa_cancelamento_ativa ?? false);
        setTaxaModo((empresa.taxa_cancelamento_modo as 'percentual' | 'fixo') ?? 'percentual');
        setTaxaValor(String(empresa.taxa_cancelamento_valor ?? 0).replace('.', ','));
        setTaxaAplicaCancelado(empresa.taxa_cancelamento_aplica_cancelado ?? true);
        setTaxaAplicaFaltou(empresa.taxa_cancelamento_aplica_faltou ?? true);

        setReservaAtiva(empresa.taxa_reserva_ativa ?? false);
        setReservaModo((empresa.taxa_reserva_modo as 'percentual' | 'fixo') ?? 'percentual');
        setReservaValor(String(empresa.taxa_reserva_valor ?? 0).replace('.', ','));
        setSaldoExpiraAtivo(empresa.saldo_expira_ativo ?? false);
        setSaldoValidadeDias(String(empresa.saldo_validade_dias != null ? empresa.saldo_validade_dias : 90));
        setRegrasSaldo(regrasSaldoDaLinha(empresa as LinhaRegrasSaldo));


        if (empresa.horario_funcionamento) {
          setHorarios({ ...HORARIO_DEFAULT, ...(empresa.horario_funcionamento as Horarios) });
        }

        // Endereço da empresa pela regra única de shared (JSON; lê também o formato antigo por vírgula).
        const end = lerEnderecoEmpresa(empresa.endereco);
        setCep(end.cep); setRua(end.rua); setNumero(end.numero); setComplemento(end.complemento);
        setBairro(end.bairro); setCidade(end.cidade); setUf(end.uf);
  }

  // Colunas da empresa como o formulário está agora (as mesmas que o Salvar grava).
  function dadosDoFormulario() {
    return {
      nome:                  nome.trim(),
      segmento:              segmento        || SEGMENTOS_EMPRESA[0],
      cnpj:                  cnpj.trim()     || null,
      telefone:              telefone.trim() || null,
      endereco:              serializarEnderecoEmpresa({ cep, rua, numero, complemento, bairro, cidade, uf }),
      logo_url:              logoUrl         || null,
      horario_funcionamento: horarios,
      meta_mensal:           parseMoeda(metaMensal),
    };
  }
  function taxasDoFormulario() {
    return {
      taxa_cancelamento_ativa:             taxaAtiva,
      taxa_cancelamento_modo:              taxaModo,
      taxa_cancelamento_valor:             parseValorBR(taxaValor),
      taxa_cancelamento_aplica_cancelado:  taxaAplicaCancelado,
      taxa_cancelamento_aplica_faltou:     taxaAplicaFaltou,
      taxa_reserva_ativa: reservaAtiva,
      taxa_reserva_modo:  reservaModo,
      taxa_reserva_valor: parseValorBR(reservaValor),
      saldo_expira_ativo:  saldoExpiraAtivo,
      saldo_validade_dias: saldoExpiraAtivo ? diasValidos(saldoValidadeDias) : null,
      ...(regrasSaldo.disponivel ? {
        saldo_paga_servicos:    regrasSaldo.pagaServicos,
        saldo_paga_extras:      regrasSaldo.pagaExtras,
        saldo_paga_produtos:    regrasSaldo.pagaProdutos,
        saldo_paga_pacotes:     regrasSaldo.pagaPacotes,
        saldo_aceita_troco:     regrasSaldo.aceitaTroco,
        taxa_repasse_permitido: regrasSaldo.repassePermitido,
        taxa_repasse_padrao:    regrasSaldo.repassePermitido && regrasSaldo.repassePadrao,
      } : {}),
    };
  }
  type FormEmpresa = { dados: ReturnType<typeof dadosDoFormulario>; taxas: ReturnType<typeof taxasDoFormulario> };

  // O que o formulário carregou do banco: o Salvar grava só o que mudou em relação a isto
  // (formulário antigo nunca devolve ao banco um endereço sem o CEP gravado em outro lugar).
  const carregadoRef = useRef<FormEmpresa | null>(null);
  const formAtualRef = useRef<() => FormEmpresa>(() => ({ dados: dadosDoFormulario(), taxas: taxasDoFormulario() }));
  const [versaoCarga, setVersaoCarga] = useState(0);
  // Capture os valores antes do primeiro clique em Salvar, inclusive na volta do PWA.
  useLayoutEffect(() => { formAtualRef.current = () => ({ dados: dadosDoFormulario(), taxas: taxasDoFormulario() }); });
  useLayoutEffect(() => {
    if (!loading) carregadoRef.current = formAtualRef.current();
  }, [loading, versaoCarga]);

  // Ao voltar para a tela (PWA retomado, outra aba), relê a empresa se nada foi editado aqui:
  // senão a tela seguia mostrando o endereço de quando foi aberta, sem o CEP salvo depois.
  useEffect(() => {
    if (!empresaId) return;
    async function aoVoltar() {
      if (document.visibilityState !== 'visible' || !carregadoRef.current) return;
      if (temAlteracoes(carregadoRef.current, formAtualRef.current())) return;
      const { data } = await buscarEmpresa(empresaId);
      if (!data || !carregadoRef.current || temAlteracoes(carregadoRef.current, formAtualRef.current())) return;
      aplicarEmpresa(data);
      setVersaoCarga(v => v + 1);
    }
    document.addEventListener('visibilitychange', aoVoltar);
    return () => document.removeEventListener('visibilitychange', aoVoltar);
  }, [empresaId]);

  async function buscarCEP(valor: string) {
    const d = valor.replace(/\D/g, '');
    if (d.length !== 8) return;
    setBuscandoCep(true);
    try {
      const res  = await fetch(`https://viacep.com.br/ws/${d}/json/`);
      // Regra única (web e app): rua/bairro/cidade/UF e o número limpo para preencher.
      const achado = enderecoDoViaCep(res.ok ? await res.json() : null);
      if (achado) {
        setRua(achado.rua ?? '');
        setBairro(achado.bairro ?? '');
        setCidade(achado.cidade ?? '');
        setUf(achado.uf ?? '');
        setNumero('');
      }
    } catch {}
    finally { setBuscandoCep(false); }
  }

  async function buscarCNPJ(valor: string) {
    const d = valor.replace(/\D/g, '');
    if (d.length !== 14) return;
    setBuscandoCnpj(true);
    try {
      const res = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${d}`);
      if (!res.ok) return;
      // Regra única (web e app): nome/telefone só preenchem vazios; endereço só com logradouro.
      const dados = dadosDoCnpj(await res.json(), { nome, telefone });
      if (dados.nome) setNome(dados.nome);
      if (dados.telefone) setTelefone(dados.telefone);
      const end = dados.endereco;
      if (end) {
        if (end.cep) setCep(end.cep);
        setRua(end.rua ?? '');
        setNumero(end.numero ?? '');
        setBairro(end.bairro ?? '');
        setCidade(end.cidade ?? '');
        setUf(end.uf ?? '');
      }
    } catch {}
    finally { setBuscandoCnpj(false); }
  }

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    // Tipos e tamanho iguais ao app (shared).
    const erroArquivo = validarArquivoLogo(file.type, file.size);
    if (erroArquivo) { setErro(erroArquivo); return; }

    // Prévia imediata via blob URL (sempre correto, sem cache)
    const objectUrl = URL.createObjectURL(file);
    setLogoPreview(objectUrl);
    setUploadando(true);
    setErro('');

    // Nome único com timestamp → evita CDN cache do Supabase Storage
    const ext  = file.name.split('.').pop()?.toLowerCase() ?? 'jpg';
    const path = caminhoLogoEmpresa(empresaId, ext);

    const { error } = await supabase.storage.from('logos').upload(path, file);

    if (error) {
      showToast('Erro ao enviar logo. Tente novamente.');
      setErro(`Erro no upload: ${error.message}`);
      setLogoPreview(logoUrl);
      setUploadando(false);
      return;
    }

    const { data: { publicUrl } } = supabase.storage.from('logos').getPublicUrl(path);
    setLogoUrl(publicUrl);
    setLogoPreview(objectUrl); // mantém blob URL na prévia até o usuário salvar

    // Grava na hora e confere as linhas, igual ao app (0 linhas = RLS recusou).
    const { data: linhasLogo, error: erroLogo } = await supabase.from('empresas')
      .update({ logo_url: publicUrl }).eq('id', empresaId).select('id');

    setUploadando(false);
    if (erroLogo || !linhasLogo || linhasLogo.length === 0) {
      setErro(mensagemErroBanco(erroLogo ?? { code: '42501' }, 'salvar a logo'));
      return;
    }
    showToast('Logo atualizada!');
  }

  async function salvarEmpresa(e: React.FormEvent) {
    e.preventDefault();
    if (!isOwner && !podeEditarTaxa) { setErro('Você não tem permissão para editar as configurações.'); return; }
    // O CNPJ só é enviado pela dona; a gestora nem vê o campo, então não pode travar nele.
    if (isOwner && cnpj.trim() && !validaCNPJ(cnpj)) { setErro('CNPJ inválido. Verifique os dígitos.'); return; }
    if (saldoExpiraAtivo && diasValidos(saldoValidadeDias) == null) { setErro('Informe a validade em dias.'); return; }
    // Dados da empresa só a dona. Quem salva só com config.taxas manda SÓ as colunas taxa_*
    // (o trigger da 083 recusa qualquer outra coluna vinda de quem não é a dona) — regra de shared.
    // E só as colunas que mudaram desde a carga (colunasAlteradas): campo intocado não é regravado.
    const atual = formAtualRef.current();
    const base = carregadoRef.current;
    const payload = montarPayloadEmpresa({
      ehDona: isOwner,
      podeTaxas: podeEditarTaxa,
      dados: colunasAlteradas(base?.dados ?? null, atual.dados),
      taxas: colunasAlteradas(base?.taxas ?? null, atual.taxas),
    });
    if (Object.keys(payload).length === 0) { showToast('Nenhuma alteração para salvar.'); return; }
    setSalvando(true); setErro('');
    const { data: atualizadas, error } = await supabase.from('empresas').update(payload).eq('id', empresaId).select('id');

    setSalvando(false);
    // 0 linhas sem erro = RLS recusou (sem config.taxas no banco): não mostra "salvas".
    if (error || !atualizadas || atualizadas.length === 0) {
      setErro(mensagemErroBanco(error ?? { code: '42501' }, 'salvar as configurações da empresa'));
      return;
    }
    carregadoRef.current = atual;
    showToast('Configurações salvas!');
    setTimeout(() => window.location.reload(), 1000);
  }

  async function salvarPerfil(e: React.FormEvent) {
    e.preventDefault();
    setSalvando(true); setErro('');

    const { error } = await supabase.from('users').update({
      nome:     perfilNome.trim(),
      telefone: perfilTelefone.trim() || null,
    }).eq('id', userId);

    setSalvando(false);
    if (error) { setErro(error.message); return; }
    showToast('Perfil atualizado!');
    router.refresh();
  }

  /** Toggle de preferência de notificação — salva na hora, sem esperar "Salvar perfil". */
  async function alterarPrefNotif(campo: 'notif_resumo_diario' | 'notif_lembrete_atendimento', valor: boolean) {
    const setter = campo === 'notif_resumo_diario' ? setNotifResumo : setNotifLembrete;
    setter(valor);
    // Regra única (web e app): confere erro E linhas — 0 linhas sem erro não é "salvo".
    try {
      await salvarPreferenciaNotificacao(supabase, userId, campo, valor);
    } catch (e) {
      setter(!valor);
      showToast(e instanceof Error ? e.message : 'Não deu pra salvar a preferência. Tente de novo.');
    }
  }

  async function solicitarMudancaEmail() {
    setErroEmail('');
    // Mesma validação do app (shared): formato, confirmação e diferente do atual, sem diferenciar maiúsculas.
    const erroValidacao = validarTrocaEmail(novoEmail, novoEmailConf, perfilEmail);
    if (erroValidacao) { setErroEmail(erroValidacao); return; }
    const email = novoEmail.trim().toLowerCase();

    setEnviandoLink(true);
    const { error } = await supabase.auth.updateUser({ email });
    setEnviandoLink(false);

    if (error) { setErroEmail(error.message); return; }

    setEmailEnviado(email);
    setEmailPendente(email);
    setAlterandoEmail(false);
    setNovoEmail('');
    setNovoEmailConf('');
  }

  /** Troca a senha de quem está logado: nova + confirmação, mínimo SENHA_MINIMA. */
  async function trocarSenha() {
    setMsgSenha(null);
    const erroSenha = validarNovaSenha(novaSenha, novaSenhaConf);
    if (erroSenha) { setMsgSenha({ ok: false, texto: erroSenha }); return; }
    setTrocandoSenha(true);
    const { error } = await supabase.auth.updateUser({ password: novaSenha });
    setTrocandoSenha(false);
    if (error) {
      setMsgSenha({ ok: false, texto: /different from the old/i.test(error.message)
        ? 'A nova senha deve ser diferente da atual.'
        : 'Não foi possível trocar a senha. Tente de novo.' });
      return;
    }
    setNovaSenha(''); setNovaSenhaConf('');
    setMsgSenha({ ok: true, texto: 'Senha alterada.' });
  }

  function setHorarioDia(dia: DiaSemana, campo: keyof HorarioDia, valor: boolean | string) {
    setHorarios(prev => ({ ...prev, [dia]: { ...prev[dia], [campo]: valor } }));
  }

  type Grupo = { titulo: string; itens: { key: Secao; label: string }[] };
  const grupoEstudio: Grupo = { titulo: 'Estúdio', itens: [
    { key: 'dados', label: 'Dados do estúdio' },
    { key: 'horarios', label: 'Horários de funcionamento' },
    { key: 'meta', label: 'Meta do mês' },
  ] };
  const grupoCobranca: Grupo = { titulo: 'Cobrança', itens: [
    { key: 'cartoes', label: 'Cartões e taxas' },
    { key: 'reserva', label: 'Reserva e cancelamento' },
  ] };
  const grupoPessoas: Grupo = { titulo: 'Pessoas', itens: [{ key: 'permissoes', label: 'Permissões' }] };
  const grupoVoce: Grupo = { titulo: 'Você', itens: [
    { key: 'perfil', label: 'Meu perfil' },
    { key: 'notificacoes', label: 'Notificações' },
    { key: 'aparencia', label: pode('agenda.ver_equipe') ? 'Aparência e agenda' : 'Aparência' },
  ] };
  const GRUPOS: Grupo[] = [
    ...(isOwner ? [grupoEstudio] : []),
    ...(verEmpresa ? [grupoCobranca] : []),
    ...(verPermissoes ? [grupoPessoas] : []),
    grupoVoce,
  ];

  if (loading) {
    return (
      <div className="bm-page">
        <div className="mb-5"><Sk className="h-3 w-16 mb-2"/><Sk className="h-8 w-48"/></div>
        <div className="lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-5 lg:items-start">
          <div className="rounded-[10px] border border-border bg-surface p-2 flex flex-col gap-1.5">
            {[1, 2, 3, 4, 5, 6, 7, 8].map(i => <Sk key={i} className="h-8 rounded-[7px]"/>)}
          </div>
          <div className="hidden lg:flex flex-col gap-4 max-w-2xl">
            <Sk className="h-28 rounded-[10px]"/>
            <Sk className="h-80 rounded-[10px]"/>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bm-page">
      <ParametroDeEntrada parametro="conta" abrir={valor => { if (valor === 'perfil') abrirSecao('perfil'); }} />
      {toast && (
        <div className="bm-entra-aviso-topo fixed top-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 bg-green text-on-solid px-5 py-3 rounded-[10px] shadow-lg font-semibold text-sm">
          <Check size={16} strokeWidth={2.5}/> {toast}
        </div>
      )}

      <CabecalhoTela titulo="Configurações" apoio="Dados do estúdio, cobrança, permissões e suas preferências"/>

      <div className="lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-5 lg:items-start">
      {/* Índice: no computador sempre ao lado; no celular é a primeira tela */}
      <nav aria-label="Assuntos" className={`${noIndice ? '' : 'hidden lg:block'} flex flex-col gap-4 lg:gap-1 lg:rounded-[10px] lg:border lg:border-border lg:bg-surface lg:p-2 lg:sticky lg:top-4`}>
        {GRUPOS.map((g, gi) => (
          <div key={g.titulo} className={gi > 0 ? 'lg:mt-1.5 lg:pt-2 lg:border-t lg:border-border-soft' : ''}>
            <p className="text-[10.5px] font-bold uppercase tracking-[0.09em] text-text-3 px-1 lg:px-2.5 pt-1 lg:pt-1.5 pb-1.5 lg:pb-1 select-none">{g.titulo}</p>
            <div className="rounded-[10px] border border-border bg-surface divide-y divide-[var(--color-border-soft)] lg:rounded-none lg:border-0 lg:bg-transparent lg:divide-y-0">
              {g.itens.map(it => {
                const on = secao === it.key;
                return (
                  <button key={it.key} type="button" onClick={() => abrirSecao(it.key)} aria-current={on ? 'page' : undefined}
                    className={`w-full flex items-center justify-between gap-2 text-left text-[14px] lg:text-[13.5px] px-4 py-3 lg:px-2.5 lg:py-2 lg:rounded-[7px] transition ${
                      on ? 'lg:bg-[var(--color-primary-soft)] lg:text-[var(--color-primary)] lg:font-semibold text-text' : 'text-text lg:text-text-2 hover:bg-bg'
                    }`}>
                    {it.label}
                    <ChevronRight size={15} className="text-text-4 lg:hidden flex-shrink-0"/>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className={`${noIndice ? 'hidden lg:block' : ''} min-w-0`}>
      <button type="button" onClick={() => setNoIndice(true)}
        className="lg:hidden inline-flex items-center gap-1 -ml-1 mb-3 text-[13.5px] font-medium" style={{ color: 'var(--color-primary)' }}>
        <ChevronLeft size={16}/> Configurações
      </button>

      {/* ══ TAB: EMPRESA ══ */}
      {aba === 'empresa' && verEmpresa && (
        <form onSubmit={salvarEmpresa} className="max-w-2xl flex flex-col gap-4">

          {isOwner && secao === 'dados' && (<>

          {/* Logo — primeiro para reflexo imediato */}
          <SectionCard title="Logo" icon={ImageIcon} color="accent">
            <div className="flex items-center gap-5">
              <div
                onClick={() => isOwner && fileInputRef.current?.click()}
                className={`w-20 h-20 rounded-[10px] border-2 border-dashed flex items-center justify-center overflow-hidden flex-shrink-0 transition ${
                  isOwner ? 'border-border hover:border-accent cursor-pointer' : 'border-border cursor-not-allowed opacity-60'
                }`}
                style={{ background: logoPreview ? '#fff' : undefined }}>
                {logoPreview ? (
                  <Image src={logoPreview} alt="Logo" width={80} height={80} className="w-full h-full object-contain" unoptimized/>
                ) : (
                  <Upload size={20} className="text-text-4"/>
                )}
              </div>
              <div className="flex flex-col gap-2">
                <p className="text-sm text-text font-semibold">
                  {uploadando ? 'Enviando...' : logoPreview ? 'Logo carregada' : 'Nenhuma logo'}
                </p>
                <p className="text-xs text-text-4">PNG, JPG até 2 MB. Ao fazer upload, a logo já aparece na sidebar.</p>
                {isOwner && (
                  <button type="button" onClick={() => fileInputRef.current?.click()} disabled={uploadando}
                    className="w-fit h-8 px-3 rounded-lg border border-border text-xs font-semibold text-text-2 hover:bg-bg transition disabled:opacity-50 flex items-center gap-1.5">
                    {uploadando && <Loader2 size={12} className="animate-spin"/>}
                    {uploadando ? 'Enviando...' : 'Escolher arquivo'}
                  </button>
                )}
              </div>
              <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleLogoUpload}/>
            </div>
          </SectionCard>

          {/* Dados gerais */}
          <SectionCard title="Dados da empresa" icon={Building2} color="primary">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>Nome do salão *</label>
                <input value={nome} onChange={e => setNome(e.target.value)} required
                  placeholder="Ex: Studio Bella" className={inputCls} disabled={!isOwner}/>
              </div>
              <div>
                <label className={labelCls}>Segmento</label>
                <select
                  value={segmento}
                  onChange={e => setSegmento(e.target.value)}
                  disabled={!isOwner}
                  className={`${inputCls} cursor-pointer`}
                >
                  {SEGMENTOS_EMPRESA.map(op => (
                    <option key={op} value={op}>{op}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>CNPJ</label>
                <div className="relative">
                  <input
                    value={cnpj}
                    onChange={e => maskComCursor(e.target, maskCNPJ, m => { setCnpj(m); buscarCNPJ(m); })}
                    placeholder="00.000.000/0001-00" inputMode="numeric" maxLength={18}
                    className={inputCls} disabled={!isOwner}/>
                  {buscandoCnpj && <Loader2 size={14} className="absolute right-3 top-3 text-text-4 animate-spin"/>}
                </div>
              </div>
              <div>
                <label className={labelCls}>Telefone</label>
                <input value={telefone} onChange={e => maskComCursor(e.target, maskPhone, setTelefone)}
                  placeholder="(11) 99999-9999" inputMode="numeric" maxLength={15}
                  className={inputCls} disabled={!isOwner}/>
              </div>
            </div>

            {/* CEP + Número na mesma linha */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>CEP</label>
                <div className="relative">
                  <input
                    value={cep}
                    onChange={e => {
                      const masked = e.target.value.replace(/\D/g, '').replace(/^(\d{5})(\d{0,3})$/, '$1-$2').replace(/-$/, '');
                      setCep(masked);
                      buscarCEP(masked);
                    }}
                    placeholder="00000-000" inputMode="numeric" maxLength={9}
                    className={inputCls} disabled={!isOwner}/>
                  {buscandoCep && <Loader2 size={14} className="absolute right-3 top-3 text-text-4 animate-spin"/>}
                </div>
              </div>
              <div>
                <label className={labelCls}>Número</label>
                <input value={numero} onChange={e => setNumero(e.target.value)}
                  placeholder="123" className={inputCls} disabled={!isOwner}/>
              </div>
            </div>

            <div>
              <label className={labelCls}>Logradouro</label>
              <input value={rua} onChange={e => setRua(e.target.value)}
                className={inputCls} disabled={!isOwner}/>
            </div>

            <div>
              <label className={labelCls}>Complemento</label>
              <input value={complemento} onChange={e => setComplemento(e.target.value)}
                placeholder="Apto, sala, bloco... (opcional)" className={inputCls} disabled={!isOwner}/>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>Bairro</label>
                <input value={bairro} onChange={e => setBairro(e.target.value)}
                  className={inputCls} disabled={!isOwner}/>
              </div>
              <div className="grid grid-cols-[1fr_72px] gap-3">
                <div>
                  <label className={labelCls}>Cidade</label>
                  <input value={cidade} onChange={e => setCidade(e.target.value)}
                    className={inputCls} disabled={!isOwner}/>
                </div>
                <div>
                  <label className={labelCls}>UF</label>
                  <input value={uf} onChange={e => setUf(e.target.value.replace(/[^a-zA-Z]/g, '').slice(0, 2).toUpperCase())}
                    maxLength={2} className={inputCls} disabled={!isOwner}/>
                </div>
              </div>
            </div>
          </SectionCard>

          </>)}

          {isOwner && secao === 'meta' && (<>
          {/* Meta mensal */}
          <SectionCard title="Meta mensal de receita" icon={Target} color="accent">
            <p className="text-xs text-text-3 -mt-2">
              Define a meta de faturamento bruto para o mês. Aparece como barra de progresso no Dashboard.
            </p>
            <div>
              <label className={labelCls}>Meta de receita bruta</label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-3 text-sm font-bold">R$</span>
                <input
                  value={metaMensal}
                  onChange={e => maskComCursor(e.target, maskMoeda, setMetaMensal)}
                  inputMode="decimal"
                  placeholder="0,00"
                  disabled={!isOwner}
                  className={`${inputCls} pl-9`}
                />
              </div>
            </div>
          </SectionCard>

          </>)}

          {secao === 'reserva' && (<>
          {/* Taxa de cancelamento */}
          <SectionCard title="Taxa de cancelamento" icon={Ban} color="rose">
            <p className="text-xs text-text-3 -mt-2">
              Quando ativada, uma cobrança pendente é lançada automaticamente no Financeiro
              sempre que um agendamento é cancelado ou o cliente falta.
            </p>
            <div className="flex items-center gap-3">
              <button type="button"
                onClick={() => podeEditarTaxa && setTaxaAtiva(v => !v)}
                disabled={!podeEditarTaxa}
                className={`relative w-10 h-5 rounded-full transition flex-shrink-0 ${taxaAtiva ? 'bg-primary' : 'bg-border'} ${!podeEditarTaxa ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}>
                <span className={`absolute top-0.5 w-4 h-4 rounded-full shadow transition-all ${taxaAtiva ? 'left-[22px] bg-on-solid' : 'left-0.5 bg-white'}`}/>
              </button>
              <span className="text-sm text-text font-semibold">Cobrar taxa automaticamente</span>
            </div>
            {taxaAtiva && (
              <>
                <div>
                  <label className={labelCls}>Modo de cobrança</label>
                  <div className="flex gap-2">
                    <button type="button" disabled={!podeEditarTaxa}
                      onClick={() => setTaxaModo('percentual')}
                      className={`flex-1 h-10 rounded-lg border text-sm font-semibold transition ${taxaModo === 'percentual' ? 'border-primary bg-primary-soft text-primary' : 'border-border text-text-2'}`}>
                      % do serviço
                    </button>
                    <button type="button" disabled={!podeEditarTaxa}
                      onClick={() => setTaxaModo('fixo')}
                      className={`flex-1 h-10 rounded-lg border text-sm font-semibold transition ${taxaModo === 'fixo' ? 'border-primary bg-primary-soft text-primary' : 'border-border text-text-2'}`}>
                      Valor fixo (R$)
                    </button>
                  </div>
                </div>
                <div>
                  <label className={labelCls}>{taxaModo === 'percentual' ? 'Percentual da taxa' : 'Valor da taxa'}</label>
                  <div className="relative">
                    {taxaModo === 'fixo' && (
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-3 text-sm font-bold">R$</span>
                    )}
                    <input value={taxaValor} onChange={e => setTaxaValor(e.target.value)}
                      inputMode="decimal" placeholder="0,00" disabled={!podeEditarTaxa}
                      className={`${inputCls} ${taxaModo === 'percentual' ? 'pr-9' : 'pl-9'}`}/>
                    {taxaModo === 'percentual' && (
                      <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-text-3 text-sm font-bold">%</span>
                    )}
                  </div>
                </div>
                <div className="flex flex-col gap-2">
                  <label className="flex items-center gap-2 text-sm text-text-2">
                    <input type="checkbox" checked={taxaAplicaCancelado} disabled={!podeEditarTaxa}
                      onChange={e => setTaxaAplicaCancelado(e.target.checked)}
                      className="w-4 h-4 rounded border-border accent-primary"/>
                    Aplicar quando o agendamento for cancelado
                  </label>
                  <label className="flex items-center gap-2 text-sm text-text-2">
                    <input type="checkbox" checked={taxaAplicaFaltou} disabled={!podeEditarTaxa}
                      onChange={e => setTaxaAplicaFaltou(e.target.checked)}
                      className="w-4 h-4 rounded border-border accent-primary"/>
                    Aplicar quando o cliente faltar
                  </label>
                </div>
              </>
            )}
          </SectionCard>

          {/* Taxa de reserva */}
          <SectionCard title="Taxa de reserva" icon={Banknote} color="accent">
            <p className="text-xs text-text-3 -mt-2">
              Quando ativada, o formulário de novo agendamento sugere um valor de
              taxa de reserva (editável) a ser cobrado do cliente no momento da
              marcação.
            </p>
            <div className="flex items-center gap-3">
              <button type="button"
                onClick={() => podeEditarTaxa && setReservaAtiva(v => !v)}
                disabled={!podeEditarTaxa}
                className={`relative w-10 h-5 rounded-full transition flex-shrink-0 ${reservaAtiva ? 'bg-primary' : 'bg-border'} ${!podeEditarTaxa ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}>
                <span className={`absolute top-0.5 w-4 h-4 rounded-full shadow transition-all ${reservaAtiva ? 'left-[22px] bg-on-solid' : 'left-0.5 bg-white'}`}/>
              </button>
              <span className="text-sm text-text font-semibold">Sugerir taxa de reserva ao agendar</span>
            </div>
            {reservaAtiva && (
              <>
                <div>
                  <label className={labelCls}>Modo de cobrança</label>
                  <div className="flex gap-2">
                    <button type="button" disabled={!podeEditarTaxa}
                      onClick={() => setReservaModo('percentual')}
                      className={`flex-1 h-10 rounded-lg border text-sm font-semibold transition ${reservaModo === 'percentual' ? 'border-primary bg-primary-soft text-primary' : 'border-border text-text-2'}`}>
                      % do serviço
                    </button>
                    <button type="button" disabled={!podeEditarTaxa}
                      onClick={() => setReservaModo('fixo')}
                      className={`flex-1 h-10 rounded-lg border text-sm font-semibold transition ${reservaModo === 'fixo' ? 'border-primary bg-primary-soft text-primary' : 'border-border text-text-2'}`}>
                      Valor fixo (R$)
                    </button>
                  </div>
                </div>
                <div>
                  <label className={labelCls}>{reservaModo === 'percentual' ? 'Percentual sugerido' : 'Valor sugerido'}</label>
                  <div className="relative">
                    {reservaModo === 'fixo' && (
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-3 text-sm font-bold">R$</span>
                    )}
                    <input value={reservaValor} onChange={e => setReservaValor(e.target.value)}
                      inputMode="decimal" placeholder="0,00" disabled={!podeEditarTaxa}
                      className={`${inputCls} ${reservaModo === 'percentual' ? 'pr-9' : 'pl-9'}`}/>
                    {reservaModo === 'percentual' && (
                      <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-text-3 text-sm font-bold">%</span>
                    )}
                  </div>
                </div>
              </>
            )}
          </SectionCard>

          <SectionCard title="Saldo de cliente" icon={Banknote} color="accent">
            <div className="flex items-center gap-3">
              <button type="button"
                onClick={() => podeEditarTaxa && setSaldoExpiraAtivo(v => !v)}
                disabled={!podeEditarTaxa}
                className={`relative w-10 h-5 rounded-full transition flex-shrink-0 ${saldoExpiraAtivo ? 'bg-primary' : 'bg-border'} ${!podeEditarTaxa ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}>
                <span className={`absolute top-0.5 w-4 h-4 rounded-full shadow transition-all ${saldoExpiraAtivo ? 'left-[22px] bg-on-solid' : 'left-0.5 bg-white'}`}/>
              </button>
              <span className="text-sm text-text font-semibold">Saldo de cliente expira?</span>
            </div>
            {saldoExpiraAtivo && (
              <div>
                <label className={labelCls}>Validade (dias)</label>
                <input value={saldoValidadeDias} onChange={e => setSaldoValidadeDias(e.target.value.replace(/\D/g, ''))}
                  inputMode="numeric" placeholder="90" disabled={!podeEditarTaxa}
                  aria-label="Validade do saldo em dias" className={inputCls}/>
              </div>
            )}
            <p className="text-xs text-text-3">
              Vale para os próximos lançamentos. Cada lançamento pode ter outra validade.
            </p>
            {regrasSaldo.disponivel && (() => {
              const opcao = (k: Exclude<keyof RegrasSaldo, 'disponivel'>, titulo: string, desc?: string, travada = false) => (
                <label key={k} className={`flex items-start gap-2.5 py-1.5 ${!podeEditarTaxa || travada ? 'opacity-60' : 'cursor-pointer'}`}>
                  <input type="checkbox" checked={regrasSaldo[k]} disabled={!podeEditarTaxa || travada}
                    onChange={e => setRegrasSaldo(r => ({ ...r, [k]: e.target.checked }))}
                    className="mt-0.5 w-4 h-4 flex-shrink-0" style={{ accentColor: 'var(--color-primary)' }}/>
                  <span>
                    <span className="block text-sm text-text font-semibold">{titulo}</span>
                    {desc && <span className="block text-xs text-text-3">{desc}</span>}
                  </span>
                </label>
              );
              return (
                <>
                  <div className="border-t border-border pt-3">
                    <p className={labelCls}>O saldo pode pagar</p>
                    <div className="grid sm:grid-cols-2 gap-x-6">
                      {opcao('pagaServicos', 'Serviços (atendimentos)')}
                      {opcao('pagaExtras', 'Serviços extras da comanda')}
                      {opcao('pagaProdutos', 'Produtos')}
                      {opcao('pagaPacotes', 'Pacotes')}
                    </div>
                    {opcao('aceitaTroco', 'Troco da comanda pode virar saldo',
                      'Na comanda, o troco pode ficar como saldo da cliente em vez de ser devolvido (só com cliente cadastrada).')}
                  </div>
                  <div className="border-t border-border pt-3">
                    <p className={labelCls}>Taxa da maquininha</p>
                    {opcao('repassePermitido', 'Permitir repassar a taxa à cliente',
                      `Cada pagamento no cartão ganha a opção na comanda. A cliente paga o acréscimo e o salão recebe o valor cheio. ${TEXTO_REPASSE}`)}
                    {opcao('repassePadrao', 'Já vir marcado em todo pagamento no cartão', undefined, !regrasSaldo.repassePermitido)}
                  </div>
                </>
              );
            })()}
          </SectionCard>

          </>)}

          {/* Cartões: maquininhas, bandeiras e taxas */}
          {secao === 'cartoes' && (
          <SectionCard title="Cartões e taxas" icon={Banknote} color="green">
            {empresaId && <CartoesConfig empresaId={empresaId}/>}
          </SectionCard>
          )}

          {isOwner && secao === 'horarios' && (<>
          {/* Horários */}
          <SectionCard title="Horários de funcionamento" icon={Clock} color="green">
            <div className="flex flex-col gap-3">
              {DIAS.map(({ key, label }) => {
                const h = horarios[key];
                return (
                  <div key={key} className="flex flex-wrap items-center gap-3 sm:gap-4">
                    <button type="button"
                      onClick={() => isOwner && setHorarioDia(key, 'aberto', !h.aberto)}
                      disabled={!isOwner}
                      className={`relative w-10 h-5 rounded-full transition flex-shrink-0 ${h.aberto ? 'bg-primary' : 'bg-border'} ${!isOwner ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}>
                      <span className={`absolute top-0.5 w-4 h-4 rounded-full shadow transition-all ${h.aberto ? 'left-[22px] bg-on-solid' : 'left-0.5 bg-white'}`}/>
                    </button>
                    <span className={`text-sm w-20 sm:w-32 flex-shrink-0 ${h.aberto ? 'text-text font-semibold' : 'text-text-4'}`}>{label}</span>
                    {h.aberto ? (
                      <div className="flex items-center gap-2 flex-1 min-w-0 basis-full sm:basis-auto">
                        <input type="time" value={h.inicio} onChange={e => setHorarioDia(key, 'inicio', e.target.value)}
                          disabled={!isOwner}
                          className="flex-1 min-w-0 h-9 px-2 rounded-lg border border-border bg-bg text-sm text-text focus:outline-none focus:border-accent transition disabled:opacity-60 disabled:cursor-not-allowed"/>
                        <span className="text-text-4 text-sm">até</span>
                        <input type="time" value={h.fim} onChange={e => setHorarioDia(key, 'fim', e.target.value)}
                          disabled={!isOwner}
                          className="flex-1 min-w-0 h-9 px-2 rounded-lg border border-border bg-bg text-sm text-text focus:outline-none focus:border-accent transition disabled:opacity-60 disabled:cursor-not-allowed"/>
                      </div>
                    ) : (
                      <span className="text-sm text-text-4 italic">Fechado</span>
                    )}
                  </div>
                );
              })}
            </div>
          </SectionCard>

          </>)}

          {erro && (
            <div className="flex items-center gap-2 bg-red-soft rounded-lg px-3 py-2.5 border border-red/20">
              <AlertCircle size={14} className="text-red flex-shrink-0"/>
              <p className="text-sm text-red">{erro}</p>
            </div>
          )}

          {(isOwner || podeEditarTaxa) && secao !== 'cartoes' && (
            <div className="pb-6">
              <button type="submit" disabled={salvando || uploadando}
                className="press h-10 rounded-lg bg-primary text-on-solid font-semibold text-[13.5px] transition disabled:opacity-50 flex items-center justify-center gap-2 px-5">
                <Check size={16} strokeWidth={2.5}/> {salvando ? 'Salvando...' : 'Salvar configurações'}
              </button>
            </div>
          )}
        </form>
      )}

      {/* ══ TAB: PERMISSÕES ══ */}
      {aba === 'permissoes' && verPermissoes && empresaId && userId && (
        <PermissoesPanel empresaId={empresaId} meuUserId={userId} membroInicial={membroDaUrl ?? undefined}/>
      )}

      {/* ══ TAB: MEU PERFIL ══ */}
      {aba === 'perfil' && (
        <form onSubmit={salvarPerfil} className="max-w-2xl flex flex-col gap-4">
          {secao === 'perfil' && (<>
          <SectionCard title="Meu perfil" icon={User} color="rose">
            <div>
              <label className={labelCls}>Nome *</label>
              <input value={perfilNome} onChange={e => setPerfilNome(e.target.value)} required
                placeholder="Seu nome completo" className={inputCls}/>
            </div>
            <div>
              <label className={labelCls}>Telefone</label>
              <input value={perfilTelefone} onChange={e => maskComCursor(e.target, maskPhone, setPerfilTelefone)}
                placeholder="(11) 99999-9999" inputMode="numeric" maxLength={15} className={inputCls}/>
            </div>
            <div className="flex flex-col gap-2">
              <label className={labelCls}>E-mail</label>

              {/* Estado normal: e-mail atual + botão Alterar */}
              {!alterandoEmail && (
                <div className="flex items-center gap-2">
                  <input value={perfilEmail} disabled
                    className={`${inputCls} flex-1 opacity-60 cursor-not-allowed`}/>
                  <button type="button"
                    onClick={() => { setAlterandoEmail(true); setErroEmail(''); setEmailEnviado(''); }}
                    className="flex-shrink-0 h-10 px-4 rounded-lg border border-border text-xs font-semibold text-text-2 hover:bg-bg2 transition">
                    Alterar
                  </button>
                </div>
              )}

              {/* Confirmação pendente */}
              {emailPendente && !alterandoEmail && (
                <div className="flex items-start gap-2 rounded-lg px-3 py-2.5 border"
                  style={{ background: 'var(--color-amber-soft)', borderColor: 'rgba(255,170,0,0.25)' }}>
                  <Mail size={14} style={{ color: 'var(--color-amber)', marginTop: 1, flexShrink: 0 }}/>
                  <div>
                    <p className="text-xs font-semibold" style={{ color: 'var(--color-amber)' }}>Confirmação pendente</p>
                    <p className="text-xs mt-0.5" style={{ color: 'var(--color-ink3)' }}>
                      Novo e-mail: <span className="font-semibold">{emailPendente}</span>. Verifique a caixa de entrada e clique no link enviado.
                    </p>
                  </div>
                </div>
              )}

              {/* Link enviado com sucesso */}
              {emailEnviado && !alterandoEmail && (
                <div className="flex items-center gap-2 rounded-lg px-3 py-2.5 border"
                  style={{ background: 'var(--color-green-soft)', borderColor: 'rgba(52,201,146,0.25)' }}>
                  <Check size={14} style={{ color: 'var(--color-green)', flexShrink: 0 }}/>
                  <p className="text-xs font-semibold" style={{ color: 'var(--color-green)' }}>
                    {MENSAGEM_EMAIL_CONFIRMACAO}
                  </p>
                </div>
              )}

              {/* Formulário de troca */}
              {alterandoEmail && (
                <div className="flex flex-col gap-3 p-4 rounded-[10px] border"
                  style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}>
                  <p className="text-xs" style={{ color: 'var(--color-ink3)' }}>
                    E-mail atual: <span className="font-semibold" style={{ color: 'var(--color-ink2)' }}>{perfilEmail}</span>
                  </p>
                  <div>
                    <label className={labelCls}>Novo e-mail</label>
                    <input value={novoEmail} onChange={e => setNovoEmail(e.target.value)}
                      type="email" placeholder="novo@email.com" className={inputCls} autoFocus/>
                  </div>
                  <div>
                    <label className={labelCls}>Confirmar novo e-mail</label>
                    <input value={novoEmailConf} onChange={e => setNovoEmailConf(e.target.value)}
                      type="email" placeholder="novo@email.com" className={inputCls}/>
                  </div>
                  {erroEmail && (
                    <div className="flex items-center gap-2 rounded-lg px-3 py-2 border border-red/20"
                      style={{ background: 'var(--color-red-soft)' }}>
                      <AlertCircle size={13} style={{ color: 'var(--color-rose)', flexShrink: 0 }}/>
                      <p className="text-xs" style={{ color: 'var(--color-rose)' }}>{erroEmail}</p>
                    </div>
                  )}
                  <p className="text-xs" style={{ color: 'var(--color-ink4)' }}>
                    Um link de confirmação será enviado para o novo endereço. Seu e-mail atual só é substituído após você clicar nesse link.
                  </p>
                  <div className="flex gap-2">
                    <button type="button"
                      onClick={() => { setAlterandoEmail(false); setNovoEmail(''); setNovoEmailConf(''); setErroEmail(''); }}
                      className="h-9 px-4 rounded-lg border border-border text-xs font-semibold transition"
                      style={{ color: 'var(--color-ink2)' }}>
                      Cancelar
                    </button>
                    <button type="button" onClick={solicitarMudancaEmail}
                      disabled={enviandoLink || !novoEmail || !novoEmailConf}
                      className="press h-9 px-4 rounded-lg text-on-solid text-xs font-bold transition disabled:opacity-40 flex items-center gap-1.5"
                      style={{ background: 'var(--color-primary)' }}>
                      {enviandoLink && <Loader2 size={12} className="animate-spin"/>}
                      {enviandoLink ? 'Enviando...' : 'Enviar link de confirmação'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </SectionCard>

          <SectionCard title="Trocar senha" icon={KeyRound} color="primary">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>Nova senha</label>
                <input type="password" value={novaSenha} onChange={e => setNovaSenha(e.target.value)}
                  autoComplete="new-password" placeholder={`mínimo ${SENHA_MINIMA} caracteres`} className={inputCls}/>
              </div>
              <div>
                <label className={labelCls}>Confirmar nova senha</label>
                <input type="password" value={novaSenhaConf} onChange={e => setNovaSenhaConf(e.target.value)}
                  autoComplete="new-password" placeholder="repita a senha" className={inputCls}/>
              </div>
            </div>
            {msgSenha && (
              <p className="text-xs" role={msgSenha.ok ? 'status' : 'alert'}
                style={{ color: msgSenha.ok ? 'var(--color-green)' : 'var(--color-rose)' }}>{msgSenha.texto}</p>
            )}
            <div>
              <button type="button" onClick={trocarSenha} disabled={trocandoSenha || !novaSenha || !novaSenhaConf}
                className="press h-9 px-4 rounded-lg text-on-solid text-xs font-bold transition disabled:opacity-40 flex items-center gap-1.5"
                style={{ background: 'var(--color-primary)' }}>
                {trocandoSenha && <Loader2 size={12} className="animate-spin"/>}
                {trocandoSenha ? 'Trocando...' : 'Trocar senha'}
              </button>
            </div>
          </SectionCard>

          </>)}

          {secao === 'notificacoes' && (
            <CardPreferenciasNotificacao empresaId={empresaId ?? ''} dona={isOwner} notifResumo={notifResumo} notifLembrete={notifLembrete} onChange={alterarPrefNotif}/>
          )}

          {secao === 'aparencia' && (<>
          <SectionCard title="Aparência" icon={Moon} color="primary">
            <div className="flex gap-2">
              {[{ escuro: false, label: 'Claro', Icone: Sun }, { escuro: true, label: 'Escuro', Icone: Moon }].map(({ escuro, label, Icone }) => {
                const on = darkMode === escuro;
                return (
                  <button key={label} type="button" onClick={() => { if (!on) toggleDark(); }} aria-pressed={on}
                    className={`flex-1 sm:flex-none sm:w-36 h-10 rounded-lg border inline-flex items-center justify-center gap-2 text-[13.5px] font-medium transition ${
                      on ? 'text-on-solid border-transparent' : 'bg-surface border-border text-text-2 hover:bg-bg'
                    }`}
                    style={on ? { background: 'var(--color-primary)' } : undefined}>
                    <Icone size={15}/> {label}
                  </button>
                );
              })}
            </div>
          </SectionCard>
          {pode('agenda.ver_equipe') && empresaId && userId && <CardAgendaAbreEm empresaId={empresaId} userId={userId}/>}
          </>)}

          {erro && (
            <div className="flex items-center gap-2 bg-red-soft rounded-lg px-3 py-2.5 border border-red/20">
              <AlertCircle size={14} className="text-red flex-shrink-0"/>
              <p className="text-sm text-red">{erro}</p>
            </div>
          )}

          {secao === 'perfil' && (
          <div className="pb-6">
            <button type="submit" disabled={salvando}
              className="press h-10 rounded-lg bg-primary text-on-solid font-semibold text-[13.5px] transition disabled:opacity-50 flex items-center justify-center gap-2 px-5">
              <Check size={16} strokeWidth={2.5}/> {salvando ? 'Salvando...' : 'Salvar perfil'}
            </button>
          </div>
          )}
        </form>
      )}
      </div>
      </div>
    </div>
  );
}
