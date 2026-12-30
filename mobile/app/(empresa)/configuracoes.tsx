/**
 * @file (empresa)/configuracoes.tsx
 * Configurações da gestão: um índice por assunto (Estúdio, Cobrança, Pessoas e Você) e cada assunto
 * na própria tela. O que mudou fica no pé, com Salvar e Descartar; o Salvar grava só as colunas que
 * mudaram. `?aba=` abre direto num assunto (se a pessoa puder vê-lo) e `?membro=` vai para Permissões.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, Image, ScrollView, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import {
  Bell, ChevronRight, Clock, CreditCard, ImageIcon, Lock, LogOut, Palette, PiggyBank, ShieldCheck, Store, Target, User, type LucideIcon,
} from 'lucide-react-native';
import { useQueryClient } from '@tanstack/react-query';

import { Toque } from '@/components/Toque';
import { useAuthStore } from '@/stores/authStore';
import { usePermissoes } from '@/lib/permissions';
import { CabecalhoTela, FaixaTopo } from '@/components/CabecalhoTela';
import { BarraSalvar, Entrada, Grupo, TelaFormulario } from '@/components/Formulario';
import { AvisoCurto, Botao, Campo, Erro, F, Linha, ListaEmFolha, CampoEscolha, Opcoes, Painel, QuadroIcone, type AvisoDaTela } from '@/components/Pecas';
import { PermissoesPanel } from '@/components/PermissoesPanel';
import { supabase } from '@/lib/supabase';
import { comTemaDoUsuario, useTema } from '@/lib/tema';
import { formatValorMonetarioInput, parseValorMonetario } from '@shared/despesas';
import { mensagemErroBanco } from '@shared/erros';
import { maskCNPJ, validaCNPJ, maskCEP, maskPhone, maskMoeda, formatMoeda, parseMoeda, digits } from '@shared/mascaras';
import { lerEnderecoEmpresa, serializarEnderecoEmpresa, type EnderecoEmpresa } from '@shared/endereco';
import { HORARIO_DEFAULT, diaComHorarioInvalido, type Horarios } from '@shared/horario-estudio';
import {
  SEGMENTOS_EMPRESA, enderecoDoViaCep, dadosDoCnpj, caminhoLogoEmpresa, validarArquivoLogo, montarPayloadEmpresa,
  MENSAGEM_ALTERACOES_NAO_SALVAS, temAlteracoes, colunasAlteradas, diasValidos, listarNomes,
} from '@shared/configuracoes-empresa';
import { salvarPreferenciaAgenda, type PreferenciaAgenda } from '@shared/agenda-consultas';
import { carregarMetasMensais, metasAlteradas, salvarMetasMensais, type MetasDoMes } from '@shared/metas-mensais';
import { MSG_VALIDADE_INVALIDA, regrasSaldoDaLinha, type RegrasSaldo, type LinhaRegrasSaldo } from '@shared/saldo-cliente';
import { chavePreferenciaAgenda, usePreferenciaAgenda } from '@/hooks/usePreferenciaAgenda';
import { useSairDaConta } from '@/hooks/useSairDaConta';
import { CartoesConfig } from '@/components/configuracoes/CartoesConfig';
import { CardNotificacoesCelular } from '@/components/configuracoes/CardNotificacoesCelular';
import { MinhaConta, type CamposPerfil } from '@/components/configuracoes/MinhaConta';
import { SecaoHorarios, SecaoMeta, SecaoReserva, SecaoSaldo, RepasseDaTaxa, type ModoTaxa } from '@/components/configuracoes/SecoesEmpresa';
import { SeletorModoTema } from '@/components/configuracoes/SeletorModoTema';

// ── Assuntos ─────────────────────────────────────────────────

type Secao = 'dados' | 'horarios' | 'meta' | 'cartoes' | 'reserva' | 'saldo' | 'permissoes' | 'perfil' | 'notificacoes' | 'aparencia';
const SECOES_EMPRESA: Secao[] = ['dados', 'horarios', 'meta', 'cartoes', 'reserva', 'saldo'];
const ICONES: Record<Secao, LucideIcon> = {
  dados: Store, horarios: Clock, meta: Target, cartoes: CreditCard, reserva: ShieldCheck, saldo: PiggyBank,
  permissoes: Lock, perfil: User, notificacoes: Bell, aparencia: Palette,
};
const abaDe = (s: Secao) => (SECOES_EMPRESA.includes(s) ? 'empresa' : s === 'permissoes' ? 'permissoes' : 'perfil');

// ── Formulário da empresa ────────────────────────────────────

type Empresa = NonNullable<ReturnType<typeof useAuthStore.getState>['empresaAtiva']>;
type CamposEmpresa = {
  nome: string; segmento: string; telefone: string; cnpj: string; metaMensal: string;
  /** Em campos, pela regra única de shared (JSON; lê também o formato antigo e texto livre). */
  /** 116: meta própria de cada mês ('yyyy-MM'). `null` = banco sem a 116 (ou ainda não lida), a tela esconde. */
  metasMes: MetasDoMes | null;
  endereco: EnderecoEmpresa;
  horarios: Horarios;
  taxaAtiva: boolean; taxaModo: ModoTaxa; taxaValor: string; taxaAplicaCancelado: boolean; taxaAplicaFaltou: boolean;
  reservaAtiva: boolean; reservaModo: ModoTaxa; reservaValor: string;
  saldoExpiraAtivo: boolean; saldoValidadeDias: string;
  /** 109: o que o saldo paga, troco como saldo e repasse da taxa (sem a 109: escondido e não enviado). */
  regrasSaldo: RegrasSaldo;
};

/** Linha da empresa → campos (abertura da tela e releitura do banco). */
function formDaEmpresa(e: Empresa | null, metasMes: MetasDoMes | null = null): CamposEmpresa {
  return {
    nome: e?.nome ?? '', segmento: e?.segmento ?? 'Estúdio', telefone: maskPhone(e?.telefone ?? ''), cnpj: maskCNPJ(e?.cnpj ?? ''),
    metaMensal: e?.meta_mensal ? formatMoeda(Number(e.meta_mensal)) : '',
    metasMes,
    endereco: lerEnderecoEmpresa(e?.endereco),
    horarios: { ...HORARIO_DEFAULT, ...((e?.horario_funcionamento ?? {}) as Partial<Horarios>) },
    taxaAtiva: e?.taxa_cancelamento_ativa ?? false,
    taxaModo: (e?.taxa_cancelamento_modo as ModoTaxa) ?? 'percentual',
    taxaValor: formatValorMonetarioInput(Number(e?.taxa_cancelamento_valor ?? 0)),
    taxaAplicaCancelado: e?.taxa_cancelamento_aplica_cancelado ?? true,
    taxaAplicaFaltou: e?.taxa_cancelamento_aplica_faltou ?? true,
    reservaAtiva: e?.taxa_reserva_ativa ?? false,
    reservaModo: (e?.taxa_reserva_modo as ModoTaxa) ?? 'percentual',
    reservaValor: formatValorMonetarioInput(Number(e?.taxa_reserva_valor ?? 0)),
    saldoExpiraAtivo: e?.saldo_expira_ativo ?? false,
    saldoValidadeDias: String(e?.saldo_validade_dias != null ? e.saldo_validade_dias : 90),
    regrasSaldo: regrasSaldoDaLinha(e as LinhaRegrasSaldo | null),
  };
}

/** Colunas que só a dona grava. */
const dadosDe = (f: CamposEmpresa) => ({
  nome:                  f.nome.trim(),
  segmento:              f.segmento || 'Estúdio',
  telefone:              f.telefone.trim() || null,
  endereco:              serializarEnderecoEmpresa(f.endereco),
  cnpj:                  f.cnpj.trim() || null,
  meta_mensal:           parseMoeda(f.metaMensal),
  horario_funcionamento: f.horarios,
});

/** Colunas liberadas por `config.taxas` (a dona sempre tem). */
const taxasDe = (f: CamposEmpresa) => ({
  taxa_cancelamento_ativa:            f.taxaAtiva,
  taxa_cancelamento_modo:             f.taxaModo,
  taxa_cancelamento_valor:            parseValorMonetario(f.taxaValor) ?? 0,
  taxa_cancelamento_aplica_cancelado: f.taxaAplicaCancelado,
  taxa_cancelamento_aplica_faltou:    f.taxaAplicaFaltou,
  taxa_reserva_ativa:   f.reservaAtiva,
  taxa_reserva_modo:    f.reservaModo,
  taxa_reserva_valor:   parseValorMonetario(f.reservaValor) ?? 0,
  saldo_expira_ativo:   f.saldoExpiraAtivo,
  saldo_validade_dias:  f.saldoExpiraAtivo ? diasValidos(f.saldoValidadeDias) : null,
  ...(f.regrasSaldo.disponivel ? {
    saldo_paga_servicos:    f.regrasSaldo.pagaServicos,
    saldo_paga_extras:      f.regrasSaldo.pagaExtras,
    saldo_paga_produtos:    f.regrasSaldo.pagaProdutos,
    saldo_paga_pacotes:     f.regrasSaldo.pagaPacotes,
    saldo_aceita_troco:     f.regrasSaldo.aceitaTroco,
    taxa_repasse_permitido: f.regrasSaldo.repassePermitido,
    taxa_repasse_padrao:    f.regrasSaldo.repassePermitido && f.regrasSaldo.repassePadrao,
  } : {}),
});

/** Assuntos da empresa com mudança ainda não salva, na ordem do índice. */
function assuntosAlterados(a: CamposEmpresa, b: CamposEmpresa): Secao[] {
  const mudou = (...campos: (keyof CamposEmpresa)[]) => campos.some(c => temAlteracoes(a[c], b[c]));
  const { repassePermitido, repassePadrao, ...saldo } = b.regrasSaldo;
  const { repassePermitido: permitidoAntes, repassePadrao: padraoAntes, ...saldoAntes } = a.regrasSaldo;
  const quais: [Secao, boolean][] = [
    ['dados', mudou('nome', 'segmento', 'telefone', 'cnpj', 'endereco')],
    ['horarios', mudou('horarios')],
    ['meta', mudou('metaMensal') || Object.keys(metasAlteradas(a.metasMes, b.metasMes)).length > 0],
    ['cartoes', repassePermitido !== permitidoAntes || repassePadrao !== padraoAntes],
    ['reserva', mudou('taxaAtiva', 'taxaModo', 'taxaValor', 'taxaAplicaCancelado', 'taxaAplicaFaltou', 'reservaAtiva', 'reservaModo', 'reservaValor')],
    ['saldo', mudou('saldoExpiraAtivo', 'saldoValidadeDias') || temAlteracoes(saldoAntes, saldo)],
  ];
  return quais.filter(([, sim]) => sim).map(([s]) => s);
}

/** Extensão → tipo, quando o seletor de imagens não informa o `mimeType`. */
const MIME_POR_EXTENSAO: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

// ── Tela ─────────────────────────────────────────────────────

function Configuracoes() {
  const { C } = useTema();
  const { empresaAtiva, user, roleAtivo, isOwner: souOwner, selecionarEmpresa } = useAuthStore();
  const qc = useQueryClient();
  const { pode, papel } = usePermissoes();
  const sairDaConta = useSairDaConta();
  const params = useLocalSearchParams<{ aba?: string; membro?: string }>();
  // Dados da empresa (logo, CNPJ, endereço, segmento, meta, horários) só a dona; as taxas seguem a
  // chave config.taxas — quem tem só ela vê só as taxas (decisão de 29/09; trigger da 083).
  const ehDona = pode('dona');
  const podeEditarTaxa = pode('config.taxas');
  const vePermissoes = pode('dona') || papel === 'gestor';

  const GRUPOS: { titulo: string; itens: { key: Secao; label: string }[] }[] = [
    { titulo: 'Estúdio', itens: ehDona ? [
      { key: 'dados', label: 'Dados do estúdio' },
      { key: 'horarios', label: 'Horários' },
      { key: 'meta', label: 'Meta do mês' },
    ] : [] },
    { titulo: 'Cobrança', itens: podeEditarTaxa ? [
      { key: 'cartoes', label: 'Cartões e taxas' },
      { key: 'reserva', label: 'Reserva e cancelamento' },
      { key: 'saldo', label: 'Saldo da cliente' },
    ] : [] },
    { titulo: 'Pessoas', itens: vePermissoes ? [{ key: 'permissoes', label: 'Permissões' }] : [] },
    { titulo: 'Você', itens: [
      { key: 'perfil', label: 'Meu perfil' },
      { key: 'notificacoes', label: 'Notificações' },
      { key: 'aparencia', label: pode('agenda.ver_equipe') ? 'Aparência e agenda' : 'Aparência' },
    ] },
  ];
  const itens = GRUPOS.flatMap(g => g.itens);
  const nomeDe = (s: Secao) => itens.find(i => i.key === s)?.label ?? '';

  /** Assunto pedido na URL, só se a pessoa pode vê-lo. */
  const pedida: Secao | null = params.aba === 'empresa'
    ? itens.find(i => SECOES_EMPRESA.includes(i.key))?.key ?? null
    : itens.find(i => i.key === params.aba)?.key ?? null;
  const [secao, setSecao] = useState<Secao>(pedida ?? itens[0].key);
  const [noIndice, setNoIndice] = useState(!pedida);
  /** Aberta por um link de outra tela: o voltar devolve para lá, não para o índice. */
  const [veioDeFora, setVeioDeFora] = useState(!!pedida);
  const aba = abaDe(secao);

  const [form, setForm] = useState<CamposEmpresa>(() => formDaEmpresa(empresaAtiva));
  const [salvoEmpresa, setSalvoEmpresa] = useState<CamposEmpresa>(form);
  const mudar = (parte: Partial<CamposEmpresa>) => { setErro(''); setForm(f => ({ ...f, ...parte })); };
  const [logoUrl,      setLogoUrl]      = useState(empresaAtiva?.logo_url ?? '');
  const [enviandoLogo, setEnviandoLogo] = useState(false);
  const [buscandoCep,  setBuscandoCep]  = useState(false);
  const [buscandoCnpj, setBuscandoCnpj] = useState(false);
  const [escolhendoSegmento, setEscolhendoSegmento] = useState(false);

  const [perfil, setPerfil] = useState<CamposPerfil>({ nome: user?.nome ?? '', telefone: maskPhone(user?.telefone ?? '') });
  const [salvoPerfil, setSalvoPerfil] = useState<CamposPerfil>(perfil);

  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState<AvisoDaTela | null>(null);
  const [rascunhoPermissoes, setRascunhoPermissoes] = useState(false);
  const avisar = (texto: string) => setAviso(a => ({ chave: (a?.chave ?? 0) + 1, texto }));

  // O Salvar grava só a aba aberta (empresa ou perfil): o que falta é sempre o dela.
  const porSalvar: Secao[] = aba === 'empresa' ? assuntosAlterados(salvoEmpresa, form)
    : aba === 'perfil' && temAlteracoes(salvoPerfil, perfil) ? ['perfil'] : [];

  // A barra de salvar ocupa o lugar do aviso curto.
  const temBarra = porSalvar.length > 0;
  useEffect(() => { if (temBarra) setAviso(null); }, [temBarra]);

  // A tela começa com a empresa do store (lida no início da sessão): se o CEP foi salvo depois
  // (no web, em outro aparelho), ela abria sem ele. Relê do banco ao abrir, se nada foi editado.
  const formEmpresaRef = useRef(form);
  const salvoEmpresaRef = useRef(salvoEmpresa);
  formEmpresaRef.current = form;
  salvoEmpresaRef.current = salvoEmpresa;
  useEffect(() => {
    if (!empresaAtiva?.id) return;
    let vivo = true;
    void (async () => {
      const [{ data }, metas] = await Promise.all([
        supabase.from('empresas').select('*').eq('id', empresaAtiva.id).single(),
        ehDona ? carregarMetasMensais(supabase, empresaAtiva.id).catch(() => null) : null,
      ]);
      if (!vivo || !data || temAlteracoes(salvoEmpresaRef.current, formEmpresaRef.current)) return;
      const novo = formDaEmpresa(data as Empresa, metas);
      setForm(novo);
      setSalvoEmpresa(novo);
      setLogoUrl((data as { logo_url?: string | null }).logo_url ?? '');
    })();
    return () => { vivo = false; };
  }, [empresaAtiva?.id]);

  /** Troca de assunto (ou volta ao índice, com `null`). Com algo por salvar em outra aba, pergunta antes. */
  function abrirSecao(nova: Secao | null) {
    const ir = () => {
      setErro(''); setVeioDeFora(false);
      if (nova) { setSecao(nova); setNoIndice(false); } else setNoIndice(true);
    };
    const saiDasPermissoes = secao === 'permissoes' && !noIndice && nova !== 'permissoes' && rascunhoPermissoes;
    const trocaDeAba = nova !== null && abaDe(nova) !== aba && porSalvar.length > 0;
    if (!saiDasPermissoes && !trocaDeAba) { ir(); return; }
    Alert.alert('Alterações não salvas', MENSAGEM_ALTERACOES_NAO_SALVAS, [
      { text: 'Continuar editando', style: 'cancel' },
      { text: 'Descartar', style: 'destructive', onPress: () => { descartar(); ir(); } },
    ]);
  }
  function descartar() {
    setErro('');
    if (aba === 'empresa') setForm(salvoEmpresa); else if (aba === 'perfil') setPerfil(salvoPerfil);
  }
  const voltar = () => { if (veioDeFora && !rascunhoPermissoes) router.back(); else abrirSecao(null); };

  // A tela fica montada entre uma visita e outra: ao voltar a ela, abre o assunto do link ou o índice.
  const primeiraVisita = useRef(true);
  const aoEntrar = useRef(() => {});
  aoEntrar.current = () => {
    if (primeiraVisita.current) { primeiraVisita.current = false; return; }
    if (!pedida) { if (!rascunhoPermissoes) abrirSecao(null); return; }
    abrirSecao(pedida);
    if (!rascunhoPermissoes && !(abaDe(pedida) !== aba && porSalvar.length > 0)) setVeioDeFora(true);
  };
  useFocusEffect(useCallback(() => { aoEntrar.current(); }, [params.aba, params.membro]));

  // Voltar do Android: do assunto para o índice (ou para a tela que abriu o link).
  const aoVoltar = useRef(voltar);
  aoVoltar.current = voltar;
  useFocusEffect(useCallback(() => {
    if (noIndice) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { aoVoltar.current(); return true; });
    return () => sub.remove();
  }, [noIndice]));

  // "Minha agenda abre em": salva na hora (não depende do botão Salvar) e mostra o retorno.
  const prefAgenda = usePreferenciaAgenda();
  const [salvandoPref, setSalvandoPref] = useState(false);
  const [msgPref, setMsgPref] = useState<{ ok: boolean; texto: string } | null>(null);
  async function escolherPrefAgenda(novo: PreferenciaAgenda) {
    if (!empresaAtiva || !user || salvandoPref || novo === (prefAgenda.data ?? 'propria')) return;
    setSalvandoPref(true); setMsgPref(null);
    try {
      await salvarPreferenciaAgenda(supabase, empresaAtiva.id, novo);
      qc.setQueryData(chavePreferenciaAgenda(empresaAtiva.id, user.id), novo);
      setMsgPref({ ok: true, texto: 'Preferência salva.' });
    } catch (e) {
      setMsgPref({ ok: false, texto: e instanceof Error ? e.message : 'Não foi possível salvar a preferência.' });
    } finally {
      setSalvandoPref(false);
    }
  }


  // ── CEP (ViaCEP) e CNPJ (BrasilAPI), iguais ao web ───────────
  const mudarEndereco = (parte: Partial<EnderecoEmpresa>) => { setErro(''); setForm(f => ({ ...f, endereco: { ...f.endereco, ...parte } })); };

  async function mudarCep(valor: string) {
    const mascarado = maskCEP(valor);
    mudarEndereco({ cep: mascarado });
    const d = digits(mascarado);
    if (d.length !== 8) return;
    setBuscandoCep(true);
    try {
      const res = await fetch(`https://viacep.com.br/ws/${d}/json/`);
      const achado = enderecoDoViaCep(res.ok ? await res.json() : null);
      if (achado) mudarEndereco(achado);
    } catch { /* sem rede: a dona preenche à mão */ }
    finally { setBuscandoCep(false); }
  }

  async function mudarCnpj(valor: string) {
    const mascarado = maskCNPJ(valor);
    mudar({ cnpj: mascarado });
    const d = digits(mascarado);
    if (d.length !== 14 || !validaCNPJ(mascarado)) return;
    setBuscandoCnpj(true);
    try {
      const res = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${d}`);
      if (!res.ok) return;
      const dados = dadosDoCnpj(await res.json(), { nome: form.nome, telefone: form.telefone });
      if (dados.nome) mudar({ nome: dados.nome });
      if (dados.telefone) mudar({ telefone: dados.telefone });
      if (dados.endereco) mudarEndereco(dados.endereco);
    } catch { /* sem rede: a dona preenche à mão */ }
    finally { setBuscandoCnpj(false); }
  }

  // ── Logo (bucket `logos`, mesmo caminho do web; grava logo_url na hora) ──
  async function trocarLogo() {
    if (!ehDona || !empresaAtiva || enviandoLogo) return;
    const permissao = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permissao.granted) {
      Alert.alert('Sem acesso às fotos', 'Permita o acesso às fotos nos ajustes do aparelho para trocar a logo.');
      return;
    }
    const escolha = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images, allowsEditing: true, aspect: [1, 1], quality: 0.8,
    });
    if (escolha.canceled || !escolha.assets?.[0]) return;
    const foto = escolha.assets[0];
    const ext = (foto.fileName ?? foto.uri).split('.').pop()?.toLowerCase() ?? 'jpg';
    const mime = foto.mimeType ?? MIME_POR_EXTENSAO[ext] ?? null;
    const erroArquivo = validarArquivoLogo(mime, foto.fileSize ?? null);
    if (erroArquivo) { Alert.alert('Logo', erroArquivo); return; }

    setEnviandoLogo(true);
    try {
      const corpo = await (await fetch(foto.uri)).arrayBuffer();
      const caminho = caminhoLogoEmpresa(empresaAtiva.id, ext === 'jpeg' ? 'jpg' : ext);
      const { error: erroUpload } = await supabase.storage.from('logos').upload(caminho, corpo, { contentType: mime ?? 'image/jpeg' });
      if (erroUpload) throw new Error('Não foi possível enviar a logo. Tente de novo.');
      const { data: { publicUrl } } = supabase.storage.from('logos').getPublicUrl(caminho);
      const { data: linhas, error } = await supabase.from('empresas')
        .update({ logo_url: publicUrl }).eq('id', empresaAtiva.id).select('id');
      if (error || !linhas || linhas.length === 0) {
        throw new Error(mensagemErroBanco(error ?? { code: '42501' }, 'salvar a logo'));
      }
      setLogoUrl(publicUrl);
      avisar('Logo atualizada!');
      selecionarEmpresa({ ...useAuthStore.getState().empresaAtiva!, logo_url: publicUrl }, roleAtivo ?? 'gestor', souOwner);
    } catch (e) {
      Alert.alert('Logo', e instanceof Error ? e.message : 'Não foi possível trocar a logo.');
    } finally {
      setEnviandoLogo(false);
    }
  }

  // ── Salvar a aba aberta ───────────────────────────────────────
  /** O que impede de gravar, ou null. */
  function oQueFalta(): string | null {
    if (aba === 'perfil') return perfil.nome.trim() ? null : 'Informe o seu nome.';
    if (ehDona && !form.nome.trim()) return 'Informe o nome do estúdio.';
    if (ehDona && form.cnpj !== salvoEmpresa.cnpj && form.cnpj.trim() && !validaCNPJ(form.cnpj)) return 'CNPJ inválido. Verifique os dígitos.';
    if (ehDona && temAlteracoes(salvoEmpresa.horarios, form.horarios)) {
      const dia = diaComHorarioInvalido(form.horarios);
      if (dia) return `Confira o horário de ${dia.toLowerCase()}: o fechamento precisa vir depois da abertura.`;
    }
    if (podeEditarTaxa && form.saldoExpiraAtivo && diasValidos(form.saldoValidadeDias) == null) return MSG_VALIDADE_INVALIDA;
    return null;
  }

  async function salvar() {
    if (!empresaAtiva || !user || salvando) return;
    const falta = oQueFalta();
    if (falta) { setErro(falta); return; }
    setErro(''); setSalvando(true);
    const naAbaEmpresa = aba === 'empresa';
    const enviado = form, perfilEnviado = perfil;

    // Empresa: dados só a dona; taxas só com config.taxas (o trigger da 083 recusa outras colunas).
    // E só as colunas que mudaram desde a carga: campo intocado (ex.: o endereço com o CEP salvo
    // em outro lugar) nunca é regravado com o valor antigo.
    const payloadEmpresa = naAbaEmpresa ? montarPayloadEmpresa({
      ehDona,
      podeTaxas: podeEditarTaxa,
      dados: colunasAlteradas(dadosDe(salvoEmpresa), dadosDe(enviado)),
      taxas: colunasAlteradas(taxasDe(salvoEmpresa), taxasDe(enviado)),
    }) : {};

    try {
      if (Object.keys(payloadEmpresa).length > 0) {
        const { data, error } = await supabase.from('empresas').update(payloadEmpresa).eq('id', empresaAtiva.id).select('id');
        // UPDATE de empresas recusado pelo RLS volta sem erro e sem linha: não finge que salvou.
        if (error || !data || data.length === 0) {
          throw new Error(mensagemErroBanco(error ?? { code: '42501' }, 'salvar as configurações da empresa'));
        }
        setSalvoEmpresa({ ...enviado, metasMes: salvoEmpresa.metasMes });
      }
      if (naAbaEmpresa && ehDona) {
        const metas = metasAlteradas(salvoEmpresa.metasMes, enviado.metasMes);
        const falha = await salvarMetasMensais(supabase, empresaAtiva.id, metas);
        if (falha) throw new Error(mensagemErroBanco(falha, 'salvar as metas por mês'));
        if (Object.keys(metas).length > 0) void qc.invalidateQueries({ queryKey: ['dash-meta'] });
      }
      if (aba === 'perfil') {
        const { data, error } = await supabase.from('users').update({
          nome:     perfilEnviado.nome.trim(),
          telefone: perfilEnviado.telefone.trim() || null,
        }).eq('id', user.id).select('id');
        if (error || !data || data.length === 0) {
          throw new Error(mensagemErroBanco(error ?? { code: '42501' }, 'salvar o perfil'));
        }
        const atual = useAuthStore.getState().user;
        if (atual) useAuthStore.setState({ user: { ...atual, nome: perfilEnviado.nome.trim(), telefone: perfilEnviado.telefone.trim() || undefined } });
      }
    } catch (e) {
      setSalvando(false);
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar.');
      return;
    }
    setSalvando(false);
    if (naAbaEmpresa) setSalvoEmpresa(enviado); else setSalvoPerfil(perfilEnviado);

    // Invalida cache para refletir mudanças
    qc.invalidateQueries({ queryKey: ['empresa'] });
    qc.invalidateQueries({ queryKey: ['user'] });

    // Re-busca a empresa atualizada e atualiza o Zustand authStore — a tela de
    // Novo agendamento lê `empresaAtiva` do authStore (não do React Query),
    // então sem isso a taxa de reserva/cancelamento só apareceria após reabrir o app.
    if (Object.keys(payloadEmpresa).length > 0) {
      const { data: empresaAtualizada } = await supabase
        .from('empresas')
        .select('*')
        .eq('id', empresaAtiva.id)
        .single();
      if (empresaAtualizada) {
        selecionarEmpresa(empresaAtualizada, roleAtivo ?? 'gestor', souOwner);
      }
    }
    avisar(naAbaEmpresa ? 'Configurações salvas!' : 'Perfil atualizado!');
  }

  const barra = temBarra
    ? <BarraSalvar texto={`Falta salvar: ${listarNomes(porSalvar.map(nomeDe))}.`} erro={erro} salvando={salvando} salvar={() => void salvar()} descartar={descartar} />
    : undefined;
  const avisoCurto = <AvisoCurto aviso={aviso} sair={() => setAviso(null)} />;

  // ── Índice ────────────────────────────────────────────────────
  if (noIndice) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 28 }}>
          <FaixaTopo>
            <CabecalhoTela titulo="Configurações" apoio="Dados do estúdio, cobrança e suas preferências" semOlho />
          </FaixaTopo>
          <View style={{ paddingHorizontal: 16, gap: 18 }}>
            {GRUPOS.filter(g => g.itens.length > 0).map(g => (
              <View key={g.titulo} style={{ gap: 8 }}>
                <Text accessibilityRole="header" style={{ paddingHorizontal: 4, fontFamily: F.semi, fontSize: 14, color: C.text3 }}>{g.titulo}</Text>
                <Painel>
                  {g.itens.map((it, i) => {
                    const pendente = porSalvar.includes(it.key);
                    return (
                      <Linha key={it.key} primeira={i === 0} rotulo={pendente ? `${it.label}, falta salvar` : it.label} titulo={it.label}
                        antes={<QuadroIcone icone={ICONES[it.key]} tamanho={36} />}
                        depois={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                          {pendente && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.rose }} />}
                          <ChevronRight size={18} color={C.text4} strokeWidth={2} />
                        </View>}
                        onPress={() => abrirSecao(it.key)} />
                    );
                  })}
                </Painel>
              </View>
            ))}
            <Botao perigo icone={LogOut} texto="Sair da conta" onPress={sairDaConta} />
          </View>
        </ScrollView>
        {barra}
        {avisoCurto}
      </View>
    );
  }

  if (secao === 'permissoes' && vePermissoes && empresaAtiva && user) {
    return <PermissoesPanel empresaId={empresaAtiva.id} meuUserId={user.id} membroInicial={params.membro || undefined} voltar={voltar} aoSujar={setRascunhoPermissoes} />;
  }

  // ── Assunto aberto ────────────────────────────────────────────
  const { endereco } = form;
  /** Campo do endereço: [rótulo, chave, dica]. */
  const campoEndereco = (titulo: string, campo: keyof EnderecoEmpresa, placeholder: string, flex?: number) => (
    <Entrada flex={flex} titulo={titulo} value={endereco[campo]} onChangeText={v => mudarEndereco({ [campo]: v })} placeholder={placeholder} />
  );
  const girando = (sim: boolean) => (sim ? <ActivityIndicator size="small" color={C.accent} /> : undefined);

  return (
    <View style={{ flex: 1 }}>
      <TelaFormulario key={secao} titulo={nomeDe(secao)} rotulo="Configurações" voltar={voltar} pe={barra}>
        {ehDona && secao === 'dados' && (<>
          <Painel style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14 }}>
            <Toque onPress={() => void trocarLogo()} disabled={enviandoLogo} accessibilityRole="button" accessibilityLabel={logoUrl ? 'Trocar a logo' : 'Enviar a logo'}
              style={{ width: 72, height: 72, borderRadius: 18, overflow: 'hidden', backgroundColor: C.bg, borderWidth: logoUrl ? 0 : 1.5, borderStyle: 'dashed', borderColor: C.text4, alignItems: 'center', justifyContent: 'center' }}>
              {enviandoLogo ? <ActivityIndicator color={C.primaryTexto} />
                : logoUrl ? <Image source={{ uri: logoUrl }} style={{ width: 72, height: 72 }} resizeMode="cover" />
                : <ImageIcon size={24} color={C.text3} strokeWidth={2} />}
            </Toque>
            <View style={{ flex: 1, minWidth: 0, gap: 8 }}>
              <Text style={{ fontFamily: F.normal, fontSize: 13.5, lineHeight: 19, color: C.text3 }}>PNG, JPG ou WebP de até 2 MB. Aparece assim que o envio termina.</Text>
              <View style={{ alignSelf: 'flex-start' }}>
                <Botao texto={enviandoLogo ? 'Enviando…' : logoUrl ? 'Trocar logo' : 'Enviar logo'} onPress={() => void trocarLogo()} disabled={enviandoLogo} />
              </View>
            </View>
          </Painel>
          <Grupo titulo="Estúdio">
            <Entrada titulo="Nome do estúdio" obrigatorio value={form.nome} onChangeText={nome => mudar({ nome })} placeholder="Ex: Studio Bella" />
            <Campo titulo="Segmento">
              <CampoEscolha rotulo="Segmento" valor={form.segmento} vazio="Escolher" onPress={() => setEscolhendoSegmento(true)} />
            </Campo>
            <Entrada titulo="CNPJ" depois={girando(buscandoCnpj)} value={form.cnpj} onChangeText={v => void mudarCnpj(v)} placeholder="00.000.000/0001-00" keyboardType="number-pad" maxLength={18}
              erro={form.cnpj.length === 18 && !validaCNPJ(form.cnpj) ? 'CNPJ inválido. Verifique os dígitos.' : undefined} apoio="Opcional. Completo, busca o nome e o endereço." />
            <Entrada titulo="Telefone" value={form.telefone} onChangeText={v => mudar({ telefone: maskPhone(v) })} placeholder="(00) 00000-0000" keyboardType="phone-pad" />
          </Grupo>
          <Grupo titulo="Endereço">
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Entrada flex={1.3} titulo={'CEP'} depois={girando(buscandoCep)} value={endereco.cep} onChangeText={v => void mudarCep(v)} placeholder="00000-000" keyboardType="number-pad" maxLength={9} />
              {campoEndereco('Número', 'numero', '123', 1)}
            </View>
            {campoEndereco('Rua', 'rua', 'Rua, avenida…')}
            {campoEndereco('Complemento', 'complemento', 'Sala, andar… (opcional)')}
            {campoEndereco('Bairro', 'bairro', 'Bairro')}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {campoEndereco('Cidade', 'cidade', 'Cidade', 3)}
              <Entrada flex={1} titulo={'UF'} value={endereco.uf} onChangeText={v => mudarEndereco({ uf: v.replace(/[^a-zA-Z]/g, '').toUpperCase() })} placeholder="SP" maxLength={2} autoCapitalize="characters" />
            </View>
          </Grupo>
        </>)}

        {ehDona && secao === 'horarios' && <SecaoHorarios horarios={form.horarios} mudar={horarios => mudar({ horarios })} />}
        {ehDona && secao === 'meta' && <SecaoMeta meta={form.metaMensal} metasMes={form.metasMes} horarios={form.horarios} mudar={v => mudar({ metaMensal: maskMoeda(v) })} mudarMeses={metasMes => mudar({ metasMes })} />}
        {podeEditarTaxa && secao === 'reserva' && <SecaoReserva campos={form} mudar={mudar} />}
        {podeEditarTaxa && secao === 'saldo' && <SecaoSaldo campos={form} mudar={mudar} />}
        {podeEditarTaxa && secao === 'cartoes' && empresaAtiva && (<>
          <CartoesConfig empresaId={empresaAtiva.id} />
          <RepasseDaTaxa regras={form.regrasSaldo} mudar={regrasSaldo => mudar({ regrasSaldo })} />
        </>)}

        {secao === 'perfil' && (
          <MinhaConta perfil={perfil} papel={ehDona ? 'Proprietária' : 'Gestão'} mudar={p => { setErro(''); setPerfil(a => ({ ...a, ...p })); }} />
        )}
        {secao === 'notificacoes' && <CardNotificacoesCelular />}
        {secao === 'aparencia' && (<>
          <Grupo titulo="Tema"><SeletorModoTema /></Grupo>
          {pode('agenda.ver_equipe') && prefAgenda.data !== null && (
            <Grupo titulo="Agenda">
              <Campo titulo="Minha agenda abre em">
                <Opcoes rotulo="Minha agenda abre em" disabled={salvandoPref || prefAgenda.isPending}
                  opcoes={([['propria', 'Minha agenda'], ['todas', 'Todas as profissionais']] as const).map(([valor, rotulo]) => ({ valor, rotulo }))}
                  marcada={v => (prefAgenda.data ?? 'propria') === v} aoEscolher={v => void escolherPrefAgenda(v as PreferenciaAgenda)} />
              </Campo>
              {prefAgenda.isError && !msgPref && <Erro texto="Não foi possível carregar a preferência." />}
              {msgPref && <Text accessibilityRole={msgPref.ok ? undefined : 'alert'} accessibilityLiveRegion="polite" style={{ fontFamily: F.semi, fontSize: 13.5, color: msgPref.ok ? C.greenTexto : C.redTexto }}>{msgPref.texto}</Text>}
            </Grupo>
          )}
        </>)}
      </TelaFormulario>
      {escolhendoSegmento && (
        <ListaEmFolha titulo="Segmento" itens={SEGMENTOS_EMPRESA.map(s => ({ chave: s, rotulo: s, marcado: s === form.segmento }))}
          aoEscolher={segmento => { mudar({ segmento }); setEscolhendoSegmento(false); }} aoFechar={() => setEscolhendoSegmento(false)} />
      )}
      {avisoCurto}
    </View>
  );
}

export default comTemaDoUsuario(Configuracoes);
