/**
 * Ícone dos produtos à venda (PDV): desenhos e cores usados pelo web e pelo app.
 * A escolha fica em `produtos.icone` e `produtos.icone_cor` (migration 114). Sem escolha, o desenho
 * sai do nome do produto; nome desconhecido usa a caixa.
 * Um desenho ou cor novos só precisam entrar aqui: o banco confere o formato da chave, não a lista.
 */
import { normalizarBusca } from './busca';

type Traco = { preenchido?: boolean };
/** Peças do desenho, numa grade de 56 x 56. Os nomes são os das tags SVG. */
export type Peca =
  | ({ tag: 'path'; d: string } & Traco)
  | ({ tag: 'rect'; x: number; y: number; width: number; height: number; rx?: number } & Traco)
  | ({ tag: 'circle'; cx: number; cy: number; r: number } & Traco)
  | { tag: 'g'; transform: string; pecas: Peca[] };

const p = (d: string, preenchido = false): Peca => ({ tag: 'path', d, preenchido });
const r = (x: number, y: number, width: number, height: number, rx = 0, preenchido = false): Peca =>
  ({ tag: 'rect', x, y, width, height, rx, preenchido });
const c = (cx: number, cy: number, raio: number, preenchido = false): Peca => ({ tag: 'circle', cx, cy, r: raio, preenchido });

/** Pares fixos do tema claro (fundo pastel e traço escuro). No escuro o web mistura a cor ao painel (web/lib/cores.ts). */
export const CORES_ICONE = [
  { chave: 'rosa',     rotulo: 'Rosa',     fundo: '#fae4ec', cor: '#b24063' },
  { chave: 'magenta',  rotulo: 'Magenta',  fundo: '#f8e4f7', cor: '#963c91' },
  { chave: 'lilas',    rotulo: 'Lilás',    fundo: '#ebe5fe', cor: '#6544b0' },
  { chave: 'azul',     rotulo: 'Azul',     fundo: '#dfecfd', cor: '#2a5ea8' },
  { chave: 'verde',    rotulo: 'Verde',    fundo: '#dbf2ee', cor: '#1f746d' },
  { chave: 'ambar',    rotulo: 'Âmbar',    fundo: '#fff0d5', cor: '#99521f' },
  { chave: 'marrom',   rotulo: 'Marrom',   fundo: '#f2e6df', cor: '#8f5541' },
  { chave: 'grafite',  rotulo: 'Grafite',  fundo: '#e8e8ec', cor: '#4b4a57' },
] as const;
export type CorIcone = (typeof CORES_ICONE)[number]['chave'];

type Desenho = { chave: string; rotulo: string; cor: CorIcone; nome?: RegExp; pecas: Peca[] };

/** Os que têm `nome` também são escolhidos sozinhos, na ordem da lista. */
export const DESENHOS_PRODUTO: readonly Desenho[] = [
  { chave: 'batom', rotulo: 'Batom', cor: 'rosa', nome: /\b(balm|batom|labial|labios)\b/,
    pecas: [p('M22 29V17q0-2 2-3l8-3q2-1 2 2v16', true), r(20, 25, 16, 20, 3), p('M20 31h16M25 35v6')] },
  { chave: 'espuma', rotulo: 'Espuma ou shampoo', cor: 'lilas', nome: /\b(espuma|mousse|shampoo|sabonete|higienizador)\b/,
    pecas: [r(18, 22, 20, 24, 5), r(23, 15, 10, 7, 1), p('M28 15v-5h12l1 2M21 28h14v11H21z'), c(15, 13, 3), c(9, 20, 1.5)] },
  { chave: 'esmalte', rotulo: 'Esmalte ou óleo', cor: 'ambar', nome: /\b(oleo|esmalte|cuticulas?|verniz)\b/,
    pecas: [r(17, 23, 22, 22, 4), p('M23 23V11h10v12', true), p('M22 27h12M28 30q-8 10 0 10t0-10')] },
  { chave: 'serum', rotulo: 'Sérum ou perfume', cor: 'magenta', nome: /\b(serum|tonico|essencia|perfume)\b/,
    pecas: [r(17, 23, 22, 23, 6), p('M24 17v-4a4 4 0 0 1 8 0v4'), r(21, 17, 14, 6, 1.5, true), p('M21 30h14v10H21zM25 35h6')] },
  { chave: 'cilios', rotulo: 'Cílios e sobrancelhas', cor: 'marrom', nome: /\b(sobrancelhas?|cilios|rimel|brow|lash)\b/,
    pecas: [r(15, 22, 11, 24, 3), p('M17 22v-5h7v5M15 29h11M15 40h11'),
      { tag: 'g', transform: 'rotate(14 37 26)', pecas: [r(33, 8, 9, 15, 2, true), p('M37.5 23v21M35 35h5m-5 3h5m-5 3h5')] }] },
  { chave: 'bisnaga', rotulo: 'Creme em bisnaga', cor: 'verde', nome: /\b(gel|limpeza|creme|hidratante|protetor|locao|esfoliante)\b/,
    pecas: [p('M16 11h24l-4 29H20z'), r(20, 40, 16, 5, 1.5), p('M17 15h22M23 32h10M24 35h8'), p('M28 19q-7 9 0 9t0-9', true)] },
  { chave: 'pote', rotulo: 'Pote', cor: 'rosa',
    pecas: [r(12, 17, 32, 9, 2.5, true), p('M14 26v14q0 5 5 5h18q5 0 5-5V26'), p('M21 33h14v6H21z')] },
  { chave: 'spray', rotulo: 'Spray', cor: 'azul',
    pecas: [r(20, 24, 17, 22, 4), p('M24 24v-5h9v5'), p('M22 11h12v8H24z', true), p('M16 12l-4-2M16 15h-5M16 18l-4 2M24 31h9v8h-9z')] },
  { chave: 'maquiagem', rotulo: 'Maquiagem', cor: 'magenta',
    pecas: [c(28, 20, 11), c(28, 20, 7), p('M15 31h26v9q0 5-5 5H20q-5 0-5-5z'), p('M21 36h14v3H21z', true)] },
  { chave: 'pincel', rotulo: 'Pincel', cor: 'marrom',
    pecas: [p('M23 24q-3-8 5-15 8 7 5 15z', true), r(23, 24, 10, 7, 1), p('M25 31h6l-1.5 15h-3z')] },
  { chave: 'escova', rotulo: 'Escova ou pente', cor: 'azul',
    pecas: [r(19, 9, 13, 23, 6), p('M23 32h5v12q0 2-2.5 2t-2.5-2z', true), p('M32 14h5M32 18h5M32 22h5M32 26h5')] },
  { chave: 'sache', rotulo: 'Sachê ou máscara', cor: 'verde',
    pecas: [p('M16 11h24v34H16zM16 16h24M16 41h24'), p('M22 30q0-6 6-6t6 6q0 7-6 7t-6-7z'), p('M25.5 29h.01M30.5 29h.01M26 33h4')] },
  { chave: 'garrafa', rotulo: 'Bebida', cor: 'azul',
    pecas: [r(24, 9, 8, 5, 1, true), p('M25 14v5q-6 3-6 9v14q0 4 4 4h10q4 0 4-4V28q0-6-6-9v-5M19 30h18v9H19z')] },
  { chave: 'lanche', rotulo: 'Doce ou lanche', cor: 'ambar',
    pecas: [p('M18 29h20l-3 16H21z'), p('M16 29q-1-6 5-7 0-8 7-10 7 2 7 10 6 1 5 7z', true), p('M25 34l1 7M31 34l-1 7')] },
  { chave: 'joia', rotulo: 'Acessório ou joia', cor: 'grafite',
    pecas: [c(28, 34, 12), p('M22 11h12l4 5-10 9-10-9z', true)] },
  { chave: 'roupa', rotulo: 'Roupa', cor: 'lilas',
    pecas: [p('M21 12l-11 6 4 8 5-2v21h18V24l5 2 4-8-11-6q-7 7-14 0z')] },
  { chave: 'presente', rotulo: 'Kit ou presente', cor: 'rosa',
    pecas: [r(12, 21, 32, 7, 1.5, true), p('M15 28v17h26V28M28 28v17'), p('M28 21q-12-1-9-7t9 7q6-13 9-7t-9 7')] },
  { chave: 'caixa', rotulo: 'Caixa', cor: 'grafite',
    pecas: [p('M12 19l16-8 16 8v18l-16 8-16-8zM12 19l16 8 16-8M28 27v18M20 15l16 8')] },
];

/** O que a tela conhece do produto. As colunas não vêm em banco sem a 114. */
export type ProdutoComIcone = { nome: string; icone?: string | null; icone_cor?: string | null };
export type EscolhaIcone = { icone: string | null; icone_cor: string | null };

/**
 * Desenho e cores do produto. `cores` nulo = nome desconhecido e sem escolha: a tela usa a cor
 * neutra do tema. Chave desconhecida (versão antiga do app) cai no automático.
 */
export function visualProduto(produto: ProdutoComIcone) {
  const nome = normalizarBusca(produto.nome);
  const desenho = DESENHOS_PRODUTO.find(d => d.chave === produto.icone)
    ?? DESENHOS_PRODUTO.find(d => d.nome?.test(nome));
  const cor = CORES_ICONE.find(x => x.chave === produto.icone_cor)
    ?? CORES_ICONE.find(x => x.chave === desenho?.cor);
  return {
    pecas: (desenho ?? DESENHOS_PRODUTO[DESENHOS_PRODUTO.length - 1]).pecas,
    cores: cor ? { fundo: cor.fundo, cor: cor.cor } : null,
    chaveCor: cor?.chave ?? null,
  };
}

/** Só o que mudou vai na gravação: sem mexer no ícone, o cadastro salva também em banco sem a 114. */
export function camposIcone(escolha: EscolhaIcone, original?: Partial<EscolhaIcone> | null): Partial<EscolhaIcone> {
  const campos: Partial<EscolhaIcone> = {};
  if (escolha.icone !== (original?.icone ?? null)) campos.icone = escolha.icone;
  if (escolha.icone_cor !== (original?.icone_cor ?? null)) campos.icone_cor = escolha.icone_cor;
  return campos;
}

/** Mensagem para banco sem a 114; null = outro erro. */
export function erroIconeSemColuna(error: { code?: string; message?: string } | null): string | null {
  return (error?.code === 'PGRST204' || error?.code === '42703') && /icone/.test(error.message ?? '')
    ? 'A escolha de ícone ainda não está liberada no banco (migration 114). Volte para "Automático" para salvar o resto.'
    : null;
}
