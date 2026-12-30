/**
 * @file observacoes.ts
 * Observações de atendimento por cliente e procedimento: regras iguais no web, no app e no aviso.
 * Explicação geral em `docs/observacoes-atendimento.md`; banco na migration 115.
 *
 * Três coisas:
 * 1. MODELO: quais campos existem. Os da categoria valem para todos os serviços dela; cada serviço
 *    pode ter os seus, ou usar a mesma observação de outro (manutenção usa a da extensão).
 * 2. OBSERVAÇÃO: os valores de uma cliente em um procedimento, mais o que está em andamento
 *    (temporário, com lado, motivo e prazo).
 * 3. HISTÓRICO: o que mudou. Sai sozinho ao salvar (`diferencas`).
 *
 * O que vem do banco é jsonb livre: todo valor passa por `valorDe`, que ignora o que não tem o
 * formato do campo. Nada aqui lança por causa de um dado antigo.
 */
import { normalizarBusca } from './busca';
import { ehCurvatura } from './olho-cilios';

// ── Tipos ─────────────────────────────────────────────────────

export type TipoCampo = 'opcao' | 'varias' | 'tempo' | 'formula' | 'mapa' | 'medida' | 'texto' | 'foto';

export type CampoObs = {
  id: string;
  nome: string;
  tipo: TipoCampo;
  /** Sai no aviso antes do horário. */
  aviso: boolean;
  /** Opções, em `opcao` e `varias`. */
  ops?: string[];
  /** Unidade, em `medida`. */
  un?: string;
};
export type CampoComDono = CampoObs & { dono: 'categoria' | 'servico' };

export type Formula = { marca: string; itens: { n: string; p: number }[] };
/** Milímetros das sete partes de cada olho, de dentro para fora. */
export type MapaCilios = { iguais: boolean; d: number[]; e: number[] };
export type ValorObs = string | number | string[] | Formula | MapaCilios;
export type Valores = Record<string, ValorObs>;

export type Lado = '' | 'esquerdo' | 'direito' | 'os dois';
export type EmAndamento = {
  id: string; oque: string; onde: string; lado: Lado; motivo: string; cuidado: string;
  /** AAAA-MM-DD. */
  desde: string;
  /** AAAA-MM-DD, ou null sem prazo. */
  ate: string | null;
};

/** Uma linha do histórico: o que mudou, como estava e como ficou. */
export type Mudanca = [nome: string, de: string, para: string];

export type ServicoObs = {
  id: string; nome: string; categoria?: string | null; categoria_id?: string | null;
  /** Nome, cor e sugestão de origem (118) da categoria da empresa, quando o serviço usa uma. */
  personalizada?: { nome: string; cor: string; origem?: string | null } | null;
};

export type ModeloObs = {
  categoria: string | null; categoria_id: string | null; servico_id: string | null;
  usa_servico_id: string | null; campos: CampoObs[]; atualizado_em: string;
};

export type ObservacaoCliente = {
  id: string; cliente_id: string; servico_id: string;
  valores: Valores; andamento: EmAndamento[];
  /** Texto exato do banco (com microssegundos): volta em `p_base` para achar edição simultânea. */
  atualizado_em: string;
  autor: string | null;
};

// ── Catálogo ──────────────────────────────────────────────────

/** Nome do tipo, ícone lucide (igual nas duas plataformas) e exemplo. */
export const TIPOS_CAMPO: Readonly<Record<TipoCampo, { nome: string; icone: string; exemplo: string }>> = {
  opcao:   { nome: 'Escolher uma',      icone: 'CircleDot',  exemplo: 'Curvatura, formato, molde' },
  varias:  { nome: 'Escolher várias',   icone: 'ListChecks', exemplo: 'O que evitar, como retirar' },
  tempo:   { nome: 'Tempo',             icone: 'Timer',      exemplo: 'Minutos de ação ou de pausa' },
  formula: { nome: 'Cor ou mistura',    icone: 'Palette',    exemplo: 'Tintura e proporção' },
  mapa:    { nome: 'Mapping de cílios', icone: 'Eye',        exemplo: 'Tamanho em cada parte do olho' },
  medida:  { nome: 'Medida',            icone: 'Ruler',      exemplo: 'Número com unidade' },
  texto:   { nome: 'Texto',             icone: 'Type',       exemplo: 'Qualquer anotação' },
  foto:    { nome: 'Foto',              icone: 'Camera',     exemplo: 'Referência do resultado' },
};
export const ORDEM_TIPOS = Object.keys(TIPOS_CAMPO) as TipoCampo[];
export const UNIDADES = ['mm', 'cm', 'ml', 'g', '%'] as const;

/** Tons para reconhecer a cor de longe. São amostras de produto, não cores do tema. */
export const TONS: Readonly<Record<string, string>> = {
  Preto: '#1E1B1D', Grafite: '#55555C', 'Castanho escuro': '#3C271D', 'Castanho médio': '#62402B',
  'Castanho claro': '#8D6242', Mel: '#B57E40', Loiro: '#CBA36D', Avermelhado: '#7D3524',
};
export const NOMES_TONS = Object.keys(TONS);

/** Milímetros de partida de cada modelo de extensão, de dentro para fora. */
export const MODELOS_CILIOS: Readonly<Record<string, readonly number[]>> = {
  Natural: [8, 9, 10, 10, 10, 9, 9], Boneca: [8, 10, 11, 12, 11, 10, 8], Gatinho: [8, 9, 10, 11, 12, 13, 12],
  Fox: [7, 8, 9, 10, 12, 13, 13], Esquilo: [8, 9, 10, 11, 13, 11, 9],
};
export const MM_MIN = 5;
export const MM_MAX = 18;
export const TEMPO_MAX = 180;

export const SITUACOES = ['Deixando crescer', 'Recuperando', 'Em teste', 'Não mexer'] as const;
export const LADOS: readonly { valor: Exclude<Lado, ''>; rotulo: string }[] = [
  { valor: 'esquerdo', rotulo: 'Esquerdo' }, { valor: 'direito', rotulo: 'Direito' }, { valor: 'os dois', rotulo: 'Os dois' },
];

const campo = (id: string, nome: string, tipo: TipoCampo, aviso: 0 | 1, extra: Pick<CampoObs, 'ops' | 'un'> = {}): CampoObs =>
  ({ id, nome, tipo, aviso: !!aviso, ...extra });
const PELE: CampoObs[] = [
  campo('pele_tipo', 'Tipo de pele', 'opcao', 0, { ops: ['Normal', 'Seca', 'Oleosa', 'Mista', 'Sensível'] }),
  campo('pele_evitar', 'Evitar', 'varias', 1, { ops: ['Ácidos', 'Vapor', 'Extração', 'Fragrância', 'Esfoliante'] }),
];

/** Campos prontos por sugestão de categoria. A criada do zero começa vazia. */
const PRONTOS_CATEGORIA: Readonly<Record<string, readonly CampoObs[]>> = {
  cilios: [
    campo('cilios_cola', 'Cola', 'opcao', 0, { ops: ['Rápida', 'Média', 'Sensível', 'Hipoalergênica'] }),
    campo('cilios_olhos', 'Olhos', 'varias', 0, { ops: ['Lacrimeja', 'Usa lente', 'Pálpebra caída', 'Pisca muito'] }),
  ],
  sobrancelhas: [
    campo('sobr_formato', 'Formato', 'opcao', 0, { ops: ['Natural', 'Arqueado', 'Reto', 'Mais cheio'] }),
    campo('sobr_retirada', 'Retirada', 'varias', 0, { ops: ['Pinça', 'Linha', 'Cera', 'Navalha'] }),
  ],
  unhas: [
    campo('unhas_formato', 'Formato', 'opcao', 1, { ops: ['Quadrada', 'Redonda', 'Amendoada', 'Bailarina', 'Stiletto'] }),
    campo('unhas_comprimento', 'Comprimento', 'opcao', 0, { ops: ['Curto', 'Médio', 'Longo'] }),
    campo('unhas_cuticula', 'Cutícula', 'opcao', 1, { ops: ['Tirar', 'Só empurrar', 'Não mexer'] }),
  ],
  pele: PELE,
  dermaplaning: PELE,
  depilacao: [
    campo('depil_metodo', 'Método', 'opcao', 1, { ops: ['Linha', 'Cera quente', 'Cera fria', 'Roll-on'] }),
    campo('depil_depois', 'Como a pele fica', 'texto', 0),
  ],
  maquiagem: [
    campo('make_base', 'Base', 'texto', 1),
    campo('make_acabamento', 'Acabamento', 'opcao', 1, { ops: ['Matte', 'Natural', 'Glow'] }),
  ],
};

/** Campos prontos pelo nome do serviço, na ordem de conferência. `em` limita às categorias. */
const PRONTOS_SERVICO: readonly { nome: RegExp; em?: readonly string[]; campos: readonly CampoObs[] }[] = [
  { nome: /\b(lash|lifting|permanente)\b/, em: ['cilios', 'outros'], campos: [
    campo('lash_molde', 'Molde', 'opcao', 1, { ops: ['PP', 'P', 'M', 'G', 'GG'] }),
    campo('lash_passo1', 'Passo 1', 'tempo', 1), campo('lash_passo2', 'Passo 2', 'tempo', 1),
    campo('lash_tintura', 'Tintura', 'opcao', 0, { ops: ['Sem', 'Preta', 'Castanha'] })] },
  { nome: /\b(extens\w*|fio a fio|volume|hibrido|mega|manutencao|alongamento)\b/, em: ['cilios'], campos: [
    campo('ext_modelo', 'Modelo', 'opcao', 1, { ops: Object.keys(MODELOS_CILIOS) }),
    campo('ext_tecnica', 'Técnica', 'opcao', 0, { ops: ['Fio a fio', 'Híbrido', 'Volume russo', 'Mega volume'] }),
    campo('ext_curvatura', 'Curvatura', 'opcao', 1, { ops: ['B', 'C', 'CC', 'D', 'L', 'M'] }),
    campo('ext_espessura', 'Espessura', 'opcao', 1, { ops: ['0.05', '0.07', '0.10', '0.12', '0.15'] }),
    campo('ext_mapping', 'Mapping', 'mapa', 1)] },
  { nome: /\bhenna\b/, campos: [
    campo('henna_cor', 'Henna', 'formula', 1), campo('henna_tempo', 'Tempo de ação', 'tempo', 1)] },
  { nome: /\b(tintura|coloracao|tint)\b/, em: ['sobrancelhas', 'cilios', 'outros'], campos: [
    campo('tint_cor', 'Tintura', 'formula', 1), campo('tint_tempo', 'Tempo de ação', 'tempo', 1),
    campo('tint_oxidante', 'Oxidante', 'opcao', 0, { ops: ['10 vol', '20 vol'] })] },
  { nome: /\b(brow|lamin\w*)\b/, em: ['sobrancelhas', 'outros'], campos: [
    campo('brow_passo1', 'Passo 1', 'tempo', 1), campo('brow_passo2', 'Passo 2', 'tempo', 1),
    campo('brow_nutricao', 'Nutrição', 'texto', 0)] },
  { nome: /\b(manicure|pedicure|esmalt\w*|gel|maos?|pes?|fibra|alongamento)\b/, em: ['unhas'], campos: [campo('unhas_cor', 'Cor', 'texto', 1)] },
  { nome: /\blimpeza\b/, em: ['pele', 'outros'], campos: [
    campo('limpeza_vapor', 'Vapor', 'tempo', 0),
    campo('limpeza_extracao', 'Extração', 'opcao', 1, { ops: ['Completa', 'Só zona T', 'Não fazer'] })] },
  { nome: /\b(hidra\w*|mascara)\b/, em: ['pele', 'outros'], campos: [
    campo('hidra_mascara', 'Máscara', 'texto', 1), campo('hidra_tempo', 'Tempo da máscara', 'tempo', 1)] },
  { nome: /\b(massagem|drenagem|relaxante)\b/, campos: [
    campo('massagem_pressao', 'Pressão', 'opcao', 1, { ops: ['Leve', 'Média', 'Firme'] }),
    campo('massagem_area', 'Não tocar em', 'texto', 1)] },
];
const TODOS_DE_SERVICO = PRONTOS_SERVICO.flatMap(m => m.campos);

/** Exemplo, lugar e cuidado que aparecem no formulário de "Em andamento", por sugestão de categoria. */
const EXEMPLOS: Readonly<Record<string, { exemplo: string; onde: string; cuidado: string }>> = {
  sobrancelhas: { exemplo: 'deixando a sobrancelha esquerda crescer', onde: 'Cauda, arco, início', cuidado: 'Não tirar nenhum fio desse lado' },
  cilios: { exemplo: 'olho esquerdo irritado, recuperando', onde: 'Canto de fora, canto de dentro', cuidado: 'Usar fio mais curto nesse lado' },
  unhas: { exemplo: 'unha do anelar lascada, recuperando', onde: 'Unha do dedo anelar', cuidado: 'Não lixar por cima' },
  pele: { exemplo: 'pele sensível depois do ácido, recuperando', onde: 'Testa, bochechas, queixo', cuidado: 'Sem ácido e sem vapor' },
  dermaplaning: { exemplo: 'pele sensível depois do ácido, recuperando', onde: 'Testa, bochechas, queixo', cuidado: 'Não passar a lâmina nessa área' },
  depilacao: { exemplo: 'deixando o buço crescer', onde: 'Axila, buço, virilha', cuidado: 'Não passar cera nessa área' },
  maquiagem: { exemplo: 'alergia no olho, recuperando', onde: 'Pálpebra, lábio', cuidado: 'Não usar cílio postiço' },
};
export function exemploEmAndamento(categoria: string): { exemplo: string; onde: string; cuidado: string } {
  return EXEMPLOS[categoria] ?? { exemplo: '', onde: 'Parte ou região', cuidado: 'O que a profissional precisa lembrar' };
}

// ── Leitura tolerante do que vem do banco ─────────────────────

const ehObjeto = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const texto = (v: unknown): string => (typeof v === 'string' ? v : '');
const data = (v: unknown): string | null => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

/** Campos de `observacao_modelos.campos`. Item sem id, nome ou tipo conhecido fica de fora. */
export function lerCampos(bruto: unknown): CampoObs[] {
  if (!Array.isArray(bruto)) return [];
  return bruto.flatMap((c): CampoObs[] => {
    if (!ehObjeto(c) || !texto(c.id) || !texto(c.nome) || !ORDEM_TIPOS.includes(c.tipo as TipoCampo)) return [];
    const tipo = c.tipo as TipoCampo;
    return [{
      id: texto(c.id), nome: texto(c.nome), tipo, aviso: c.aviso === true,
      ...(temOpcoes(tipo) ? { ops: Array.isArray(c.ops) ? c.ops.filter((o): o is string => typeof o === 'string' && !!o) : [] } : {}),
      ...(tipo === 'medida' ? { un: texto(c.un) } : {}),
    }];
  });
}

/** `observacoes_cliente.andamento`. Item sem "o quê" fica de fora. */
export function lerAndamento(bruto: unknown): EmAndamento[] {
  if (!Array.isArray(bruto)) return [];
  return bruto.flatMap((x, i): EmAndamento[] => {
    if (!ehObjeto(x) || !texto(x.oque).trim()) return [];
    const lado = LADOS.find(l => l.valor === x.lado)?.valor ?? '';
    return [{
      id: texto(x.id) || `i${i}`, oque: texto(x.oque), onde: texto(x.onde), lado,
      motivo: texto(x.motivo), cuidado: texto(x.cuidado), desde: data(x.desde) ?? '', ate: data(x.ate),
    }];
  });
}

export const temOpcoes = (t: TipoCampo): boolean => t === 'opcao' || t === 'varias';
const ehMm = (v: unknown): v is number[] => Array.isArray(v) && v.length === 7 && v.every(n => typeof n === 'number' && Number.isFinite(n));

/** Valor do campo, se existir e tiver o formato do tipo; senão `null`. */
export function valorDe(c: Pick<CampoObs, 'id' | 'tipo'>, valores: Record<string, unknown> | null | undefined): ValorObs | null {
  const v = valores?.[c.id];
  switch (c.tipo) {
    case 'tempo': case 'medida': return typeof v === 'number' && Number.isFinite(v) ? v : null;
    case 'varias': {
      const l = Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x) : [];
      return l.length ? l : null;
    }
    case 'formula': {
      if (!ehObjeto(v)) return null;
      const itens = (Array.isArray(v.itens) ? v.itens : []).flatMap(i =>
        ehObjeto(i) && texto(i.n) ? [{ n: texto(i.n), p: typeof i.p === 'number' && i.p > 0 ? i.p : 1 }] : []);
      const marca = texto(v.marca).trim();
      return itens.length || marca ? { marca, itens } : null;
    }
    case 'mapa': return ehObjeto(v) && ehMm(v.d) && ehMm(v.e) ? { iguais: v.iguais === true, d: v.d, e: v.e } : null;
    default: return typeof v === 'string' && v.trim() ? v : null;
  }
}

// ── Modelo: quais campos valem para um serviço ────────────────

/** Chave da categoria do serviço: a personalizada, a fixa ou 'outros'. */
export const categoriaDoServico = (s: Pick<ServicoObs, 'categoria' | 'categoria_id'>): string => s.categoria_id || s.categoria || 'outros';
/** Sugestão de onde a categoria veio: é ela que traz os campos prontos. Sem origem, a própria chave. */
export const origemDaCategoria = (s: Pick<ServicoObs, 'categoria' | 'categoria_id' | 'personalizada'>): string => s.personalizada?.origem || categoriaDoServico(s);

const doServico = (modelos: ModeloObs[], id: string) => modelos.find(m => m.servico_id === id);
const daCategoria = (modelos: ModeloObs[], chave: string) => modelos.find(m => m.categoria_id === chave || (m.categoria !== null && m.categoria === chave));

/** Serviço que guarda a observação: o próprio, ou o que ele usa (manutenção usa a extensão). */
export function servicoDaObservacao(modelos: ModeloObs[], servicoId: string): string {
  return doServico(modelos, servicoId)?.usa_servico_id ?? servicoId;
}

/** Serviços que usam a observação deste. */
export function servicosQueUsam<T extends { id: string }>(modelos: ModeloObs[], servicos: T[], servicoId: string): T[] {
  return servicos.filter(s => s.id !== servicoId && servicoDaObservacao(modelos, s.id) === servicoId);
}

/** `origem` é a sugestão de onde a categoria veio, para os campos prontos valerem com outro nome. */
export function camposDaCategoria(modelos: ModeloObs[], categoria: string, origem?: string | null): CampoObs[] {
  return daCategoria(modelos, categoria)?.campos ?? [...(PRONTOS_CATEGORIA[origem || categoria] ?? [])];
}

/** Campos só do serviço: os gravados, ou os prontos pelo nome. */
export function camposDoServico(modelos: ModeloObs[], servico: ServicoObs): CampoObs[] {
  const gravado = doServico(modelos, servico.id);
  if (gravado) return gravado.campos;
  const nome = normalizarBusca(servico.nome), cat = origemDaCategoria(servico);
  return [...(PRONTOS_SERVICO.find(m => m.nome.test(nome) && (!m.em || m.em.includes(cat)))?.campos ?? [])];
}

/** `atualizado_em` do modelo gravado (vai em `p_base`), ou null quando ainda vale o pronto. */
export function versaoDoModelo(modelos: ModeloObs[], alvo: { categoria: string } | { servicoId: string }): string | null {
  return ('servicoId' in alvo ? doServico(modelos, alvo.servicoId) : daCategoria(modelos, alvo.categoria))?.atualizado_em ?? null;
}

/**
 * Todos os campos da observação de um serviço, os dele antes dos da categoria. Com `valores`, um
 * campo pronto que já tem algo anotado continua na lista mesmo que o serviço tenha mudado de nome.
 */
export function camposDaObservacao(modelos: ModeloObs[], servico: ServicoObs, valores?: Record<string, unknown>): CampoComDono[] {
  const proprios = camposDoServico(modelos, servico);
  if (valores && !doServico(modelos, servico.id)) {
    for (const c of TODOS_DE_SERVICO) if (!proprios.some(p => p.id === c.id) && valorDe(c, valores) !== null) proprios.push(c);
  }
  return [
    ...proprios.map(c => ({ ...c, dono: 'servico' as const })),
    ...camposDaCategoria(modelos, categoriaDoServico(servico), origemDaCategoria(servico)).map(c => ({ ...c, dono: 'categoria' as const })),
  ];
}

/** Outro serviço da mesma categoria que uma "manutenção" costuma repetir, para sugerir a ligação. */
export function sugestaoDeLigacao(modelos: ModeloObs[], servicos: ServicoObs[], servico: ServicoObs): ServicoObs | null {
  if (!/\bmanutencao\b/.test(normalizarBusca(servico.nome)) || doServico(modelos, servico.id)) return null;
  if (servicosQueUsam(modelos, servicos, servico.id).length) return null;
  const candidatos = servicos.filter(s => s.id !== servico.id && categoriaDoServico(s) === categoriaDoServico(servico)
    && !/\bmanutencao\b/.test(normalizarBusca(s.nome)) && servicoDaObservacao(modelos, s.id) === s.id
    && camposDoServico(modelos, s).some(c => c.id.startsWith('ext_') || c.id.startsWith('unhas_')));
  return candidatos.length === 1 ? candidatos[0] : null;
}

// ── Valor em texto ────────────────────────────────────────────

export const ddmm = (dia: string): string => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
const minuscula = (s: string) => (s ? s[0].toLowerCase() + s.slice(1) : s);
const semPonto = (s: string) => s.trim().replace(/\.+$/, '');

/** Valor em texto corrido, para o aviso, o histórico e os resumos. Vazio quando não há valor. */
export function valorEmTexto(c: CampoObs, valores: Record<string, unknown> | null | undefined): string {
  const v = valorDe(c, valores);
  if (v === null) return '';
  switch (c.tipo) {
    case 'tempo': return `${v} min`;
    case 'medida': return `${String(v).replace('.', ',')} ${c.un ?? ''}`.trim();
    case 'varias': return (v as string[]).join(', ');
    case 'formula': {
      const f = v as Formula;
      if (!f.itens.length) return f.marca.trim();
      return f.itens.length === 1 ? f.itens[0].n : f.itens.map(i => `${i.p} ${i.n}`).join(' + ');
    }
    case 'mapa': {
      const m = v as MapaCilios;
      return m.iguais ? m.d.join(' ') : `dir. ${m.d.join(' ')}, esq. ${m.e.join(' ')}`;
    }
    case 'foto': return 'com foto';
    default: return String(v).trim();
  }
}

const ladoEmTexto = (l: Lado) => (!l ? '' : l === 'os dois' ? 'os dois lados' : `lado ${l}`);
/** "Deixando crescer: cauda, lado esquerdo". */
export function andamentoEmTexto(x: EmAndamento): string {
  const onde = [semPonto(x.onde), ladoEmTexto(x.lado)].filter(Boolean).join(', ');
  return `${semPonto(x.oque)}${onde ? `: ${minuscula(onde)}` : ''}`;
}
export const prazoVenceu = (x: Pick<EmAndamento, 'ate'>, hoje: string): boolean => !!x.ate && x.ate < hoje;

/** Motivo e prazo numa frase, para o bloco de leitura. */
export function motivoEPrazo(x: EmAndamento, hoje: string): string {
  const motivo = semPonto(x.motivo) ? `Motivo: ${minuscula(semPonto(x.motivo))}. ` : '';
  if (!x.ate) return `${motivo}Sem prazo.`;
  if (prazoVenceu(x, hoje)) return `${motivo}O prazo era ${ddmm(x.ate)}. Já acabou?`;
  const n = Math.round((Date.parse(`${x.ate}T00:00:00Z`) - Date.parse(`${hoje}T00:00:00Z`)) / 86_400_000);
  return `${motivo}Até ${ddmm(x.ate)}, ${n === 0 ? 'termina hoje' : n === 1 ? 'falta 1 dia' : `faltam ${n} dias`}.`;
}

// ── Aviso e resumos ───────────────────────────────────────────

/** "12 min" sozinho não diz nada: tempo, medida e escolha levam o nome do campo junto. */
function campoNoAviso(c: CampoObs, valores: Record<string, unknown>): string {
  const t = valorEmTexto(c, valores);
  if (!t) return '';
  if (c.tipo === 'varias' && /evitar/i.test(c.nome)) return `Evitar ${t.toLowerCase()}`;
  if (c.tipo === 'texto' || c.tipo === 'formula' || c.tipo === 'varias') return t;
  if (c.tipo === 'foto') return '';
  return `${c.nome}${/\d$/.test(c.nome) ? ':' : ''} ${t}`;
}

export type LinhaResumo = { tipo: 'recado' | 'andamento' | 'campos'; texto: string };

/** A observação de um procedimento, com os campos já resolvidos. */
export type ObservacaoDoServico = {
  /** Serviço que guarda a observação. */
  servico: ServicoObs;
  /** Serviços do atendimento que caem nesta observação. */
  feitos: ServicoObs[];
  campos: CampoComDono[];
  observacao: ObservacaoCliente | null;
};

/**
 * As observações de um atendimento, uma por procedimento. Dois serviços que usam a mesma observação
 * (extensão e manutenção) viram uma só. `todos` são os serviços da empresa.
 */
export function observacoesDosServicos(p: {
  clienteId: string | null | undefined; servicoIds: string[];
  todos: ServicoObs[]; modelos: ModeloObs[]; observacoes: ObservacaoCliente[];
}): ObservacaoDoServico[] {
  const saida: ObservacaoDoServico[] = [];
  for (const id of [...new Set(p.servicoIds)]) {
    const feito = p.todos.find(s => s.id === id);
    if (!feito) continue;
    const chave = servicoDaObservacao(p.modelos, id);
    const ja = saida.find(o => o.servico.id === chave);
    if (ja) { ja.feitos.push(feito); continue; }
    const servico = p.todos.find(s => s.id === chave) ?? feito;
    const observacao = p.observacoes.find(o => o.cliente_id === p.clienteId && o.servico_id === chave) ?? null;
    saida.push({ servico, feitos: [feito], campos: camposDaObservacao(p.modelos, servico, observacao?.valores), observacao });
  }
  return saida;
}

/** Tem algo escrito. Uma observação toda apagada continua no banco (pelo histórico), mas vale como vazia. */
export function temAnotacao(o: ObservacaoDoServico): boolean {
  return !!o.observacao && (o.observacao.andamento.length > 0 || o.campos.some(c => valorDe(c, o.observacao!.valores) !== null));
}

/**
 * As observações escritas de uma cliente, uma por procedimento. A de um serviço que passou a usar a
 * de outro fica guardada no banco e não aparece aqui.
 */
export function observacoesDaCliente(p: {
  clienteId: string; todos: ServicoObs[]; modelos: ModeloObs[]; observacoes: ObservacaoCliente[];
}): ObservacaoDoServico[] {
  const comLinha = new Set(p.observacoes.filter(o => o.cliente_id === p.clienteId).map(o => o.servico_id));
  return p.todos.filter(s => comLinha.has(s.id) && servicoDaObservacao(p.modelos, s.id) === s.id)
    .flatMap(s => observacoesDosServicos({ ...p, servicoIds: [s.id, ...servicosQueUsam(p.modelos, p.todos, s.id).map(u => u.id)] }))
    .filter(temAnotacao)
    .sort((a, b) => a.servico.nome.localeCompare(b.servico.nome, 'pt-BR'));
}

/** O que está em andamento, em uma linha para o aviso. Prazo vencido vira pergunta, não some. */
function andamentoNoAviso(x: EmAndamento, hoje: string): string {
  const t = andamentoEmTexto(x);
  if (prazoVenceu(x, hoje)) return `Confirme se já acabou: ${minuscula(t)} (prazo ${ddmm(x.ate!)})`;
  return `${t}${semPonto(x.cuidado) ? `. ${semPonto(x.cuidado)}` : ''}`;
}

/** Campos marcados "No aviso" de uma observação, numa linha. */
export function camposNoAviso(campos: CampoObs[], valores: Record<string, unknown>): string {
  return campos.filter(c => c.aviso).map(c => campoNoAviso(c, valores)).filter(Boolean).join(' · ');
}

/**
 * Linhas da observação para o aviso e os resumos: o recado do horário, o que está em andamento e os
 * campos marcados. Com mais de um procedimento, os campos levam o nome do serviço.
 */
export function linhasDaObservacao(obs: ObservacaoDoServico[], hoje: string, recado?: string | null): LinhaResumo[] {
  const linhas: LinhaResumo[] = [];
  if (recado?.trim()) linhas.push({ tipo: 'recado', texto: recado.trim() });
  for (const o of obs) for (const x of o.observacao?.andamento ?? []) linhas.push({ tipo: 'andamento', texto: andamentoNoAviso(x, hoje) });
  for (const o of obs) {
    const t = o.observacao ? camposNoAviso(o.campos, o.observacao.valores) : '';
    if (t) linhas.push({ tipo: 'campos', texto: obs.length > 1 ? `${o.servico.nome}: ${t}` : t });
  }
  return linhas;
}

// ── Edição (usada pelos formulários do web e do app) ──────────

export type Rascunho = { valores: Valores; andamento: EmAndamento[] };

const copiaMapa = (mm: readonly number[]): MapaCilios => ({ iguais: true, d: [...mm], e: [...mm] });
/** Campo de escolha com os modelos de extensão (Natural, Gatinho...), que dá as medidas de partida. */
export const campoDoModelo = (campos: CampoObs[]): CampoObs | undefined => campos.find(c => c.tipo === 'opcao' && c.ops?.some(o => MODELOS_CILIOS[o]));
/** Curvatura escolhida, para o desenho dos fios. */
export function curvaturaDe(campos: CampoObs[], valores: Record<string, unknown>): string | undefined {
  const c = campos.find(x => x.tipo === 'opcao' && !!x.ops?.length && x.ops.every(ehCurvatura));
  return c ? (valorDe(c, valores) as string | null) ?? undefined : undefined;
}
export const mapaIgualAoModelo = (m: MapaCilios | null, modelo: string | null | undefined): boolean =>
  !!m?.iguais && !!modelo && m.d.join() === MODELOS_CILIOS[modelo]?.join();
export const mapaDoModelo = (modelo: string): MapaCilios => copiaMapa(MODELOS_CILIOS[modelo] ?? MODELOS_CILIOS.Natural);

/** Copia sem as chaves vazias, para "apagar" um valor não virar uma mudança falsa. */
export function comValor(valores: Valores, id: string, v: ValorObs | null | undefined): Valores {
  const saida = { ...valores };
  if (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)) delete saida[id];
  else saida[id] = v;
  return saida;
}

/** Valores prontos para gravar: sem campos vazios, mas com o que é de campos que saíram do modelo. */
export function valoresParaGravar(campos: CampoObs[], valores: Valores): Valores {
  let saida = valores;
  for (const c of campos) {
    const v = valorDe(c, saida);
    saida = comValor(saida, c.id, typeof v === 'string' ? v.trim() : v);
  }
  return saida;
}

/**
 * Toca numa opção: `opcao` marca ou desmarca, `varias` liga ou desliga. Trocar o modelo da extensão
 * traz as medidas dele, a não ser que a pessoa já tenha ajustado o mapping.
 */
export function escolherOpcao(valores: Valores, c: CampoObs, opcao: string, campos: CampoObs[]): Valores {
  if (c.tipo === 'varias') {
    const l = (valorDe(c, valores) as string[] | null) ?? [];
    // Na ordem do campo, para "A, B" e "B, A" não virarem uma mudança.
    const novo = l.includes(opcao) ? l.filter(o => o !== opcao) : [...l, opcao];
    const ordem = (o: string) => { const i = c.ops?.indexOf(o) ?? -1; return i < 0 ? 999 : i; };
    return comValor(valores, c.id, novo.sort((a, b) => ordem(a) - ordem(b)));
  }
  const antes = valorDe(c, valores) as string | null;
  const depois = antes === opcao ? null : opcao;
  let saida = comValor(valores, c.id, depois);
  const mapa = campos.find(x => x.tipo === 'mapa');
  if (mapa && depois && MODELOS_CILIOS[depois] && campoDoModelo(campos)?.id === c.id) {
    const atual = valorDe(mapa, valores) as MapaCilios | null;
    if (!atual || mapaIgualAoModelo(atual, antes)) saida = comValor(saida, mapa.id, mapaDoModelo(depois));
  }
  return saida;
}

/** Soma `delta` a uma parte do olho, entre 5 e 18 mm. Com os olhos iguais, muda os dois. */
export function ajustarMm(m: MapaCilios, lado: 'd' | 'e', parte: number, delta: number): MapaCilios {
  const muda = (l: number[]) => l.map((v, i) => (i === parte ? Math.min(MM_MAX, Math.max(MM_MIN, v + delta)) : v));
  if (m.iguais) { const d = muda(m.d); return { iguais: true, d, e: [...d] }; }
  return { ...m, [lado]: muda(m[lado]) };
}
export const igualarOlhos = (m: MapaCilios, iguais: boolean): MapaCilios => (iguais ? { iguais, d: [...m.d], e: [...m.d] } : { ...m, iguais });

/** Mais ou menos `delta` minutos. O primeiro toque em "mais" começa em 5. */
export function ajustarTempo(atual: number | null, delta: number): number | null {
  const n = (atual ?? (delta > 0 ? 5 - delta : 0)) + delta;
  return n > 0 ? Math.min(TEMPO_MAX, n) : null;
}

/** Junta à mistura o próximo tom ainda não usado. */
export function maisUmaCor(f: Formula | null): Formula {
  const base = f ?? { marca: '', itens: [] };
  const ordem = ['Castanho médio', 'Mel', 'Castanho claro', 'Grafite', 'Castanho escuro', 'Loiro', 'Avermelhado', 'Preto'];
  return { ...base, itens: [...base.itens, { n: ordem.find(t => !base.itens.some(i => i.n === t)) ?? 'Preto', p: 1 }] };
}

/** Texto digitado (com vírgula) → número da medida, ou null. */
export function lerMedida(t: string): number | null {
  const s = t.trim().replace(',', '.');
  return /^\d{1,5}(\.\d{0,2})?$/.test(s) ? Number(s) : null;
}

/** Tira espaços e ponto final do item em andamento, antes de guardar. */
export function arrumarAndamento(x: EmAndamento): EmAndamento {
  return { ...x, oque: semPonto(x.oque), onde: semPonto(x.onde), motivo: semPonto(x.motivo), cuidado: semPonto(x.cuidado) };
}

// ── Histórico ─────────────────────────────────────────────────

const PRIMEIRA: Mudanca = ['Primeira observação', '', ''];

/** O histórico se escreve sozinho: compara o que estava com o que ficou. Lista vazia = nada mudou. */
export function diferencas(campos: CampoObs[], antes: Rascunho | null, depois: Rascunho): Mudanca[] {
  const l: Mudanca[] = [];
  for (const c of campos) {
    const x = valorDe(c, antes?.valores), y = valorDe(c, depois.valores);
    if (JSON.stringify(x) === JSON.stringify(y)) continue;
    if (c.tipo === 'mapa' && x && y) {
      const a = x as MapaCilios, b = y as MapaCilios;
      for (const [k, n] of [['d', 'direito'], ['e', 'esquerdo']] as const) {
        if (a[k].join() !== b[k].join()) l.push([`${c.nome}, olho ${n}`, a[k].join(' '), b[k].join(' ')]);
      }
      continue;
    }
    if (c.tipo === 'formula' && x && y && valorEmTexto(c, antes!.valores) === valorEmTexto(c, depois.valores)) {
      l.push([`${c.nome}, marca`, (x as Formula).marca, (y as Formula).marca || 'apagado']);
      continue;
    }
    if (c.tipo === 'foto') { l.push([c.nome, '', y ? (x ? 'foto trocada' : 'foto nova') : 'foto tirada']); continue; }
    l.push([c.nome, valorEmTexto(c, antes?.valores), valorEmTexto(c, depois.valores) || 'apagado']);
  }
  const eram = antes?.andamento ?? [];
  for (const x of depois.andamento) {
    const o = eram.find(i => i.id === x.id);
    if (!o) l.push(['Em andamento', '', andamentoEmTexto(x)]);
    else if (JSON.stringify(o) !== JSON.stringify(x)) {
      const de = andamentoEmTexto(o), para = andamentoEmTexto(x);
      if (de !== para) l.push(['Em andamento', de, para]);
      if (o.ate !== x.ate) l.push([`Prazo de ${minuscula(semPonto(x.oque))}`, o.ate ? ddmm(o.ate) : 'sem prazo', x.ate ? ddmm(x.ate) : 'sem prazo']);
      if (o.cuidado !== x.cuidado) l.push([`Cuidado de ${minuscula(semPonto(x.oque))}`, o.cuidado, x.cuidado || 'apagado']);
      if (o.motivo !== x.motivo) l.push([`Motivo de ${minuscula(semPonto(x.oque))}`, o.motivo, x.motivo || 'apagado']);
    }
  }
  for (const o of eram) if (!depois.andamento.some(x => x.id === o.id)) l.push(['Terminou', andamentoEmTexto(o), '']);
  return l;
}

/** O que vai para o banco: a primeira vez não lista campo por campo. */
export function mudancasParaGravar(campos: CampoObs[], antes: Rascunho | null, depois: Rascunho): Mudanca[] {
  const l = diferencas(campos, antes, depois);
  return !antes && l.length ? [PRIMEIRA] : l;
}

// ── Montagem dos campos (Serviços e pacotes > Observações) ────

/** `null` = pode salvar; senão, o que falta. */
export function erroDoCampo(c: { nome: string; tipo: TipoCampo | null; ops: string[] }): string | null {
  if (!c.nome.trim()) return 'Dê um nome ao campo.';
  if (!c.tipo) return 'Escolha como a equipe preenche.';
  if (temOpcoes(c.tipo) && !c.ops.length) return 'Inclua pelo menos uma opção.';
  return null;
}

/** Move o campo uma posição, sem sair da lista. */
export function moverCampo(l: CampoObs[], id: string, delta: -1 | 1): CampoObs[] {
  const i = l.findIndex(c => c.id === id), j = i + delta;
  if (i < 0 || j < 0 || j >= l.length) return l;
  const n = [...l];
  [n[i], n[j]] = [n[j], n[i]];
  return n;
}

/** Valores de mentira, só para mostrar como o aviso fica com os campos escolhidos. */
export function valoresDeExemplo(campos: CampoObs[]): Valores {
  const v: Valores = {};
  for (const c of campos) {
    if (c.tipo === 'opcao') { if (c.ops?.length) v[c.id] = c.ops[Math.min(1, c.ops.length - 1)]; }
    else if (c.tipo === 'varias') { if (c.ops?.length) v[c.id] = c.ops.slice(0, 2); }
    else if (c.tipo === 'tempo') v[c.id] = 12;
    else if (c.tipo === 'medida') v[c.id] = 10;
    else if (c.tipo === 'formula') v[c.id] = { marca: '', itens: [{ n: 'Castanho médio', p: 3 }, { n: 'Mel', p: 1 }] };
    else if (c.tipo === 'mapa') v[c.id] = mapaDoModelo('Boneca');
    else if (c.tipo === 'texto') v[c.id] = `${c.nome} de exemplo`;
  }
  return v;
}
