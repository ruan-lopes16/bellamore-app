'use client';

/**
 * Conversa do Assistente. Vive na moldura do app: a mesma conversa aparece na tela e no painel e
 * continua ao trocar de tela. Fica só na memória e some ao recarregar.
 */
import dynamic from 'next/dynamic';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { pedidoEmCampos, type Pedido, type TipoPedido } from '@shared/assistente/pedido';
import type { MotivoAssistente } from '@shared/assistente/evento';
import type { Catalogo, Conferencia } from '@shared/assistente/conferir';
import type { Resposta, Sugestao } from '@shared/assistente/relatorios';
import type { Simulacao } from '@shared/assistente/calculos';
import type { Frase } from '@shared/assistente/frase';
import { hojeBRT } from '@shared/periodos';
import { pode, type PermissoesUsuario } from '@shared/permissoes';
import { createClient } from '@/lib/supabase/client';
import { enviarPergunta } from '@/lib/assistente/perguntar';

const PainelAssistente = dynamic(() => import('./PainelAssistente'), { ssr: false });

export type Mensagem = {
  id: number;
  pergunta: string;
  estado: 'lendo' | 'buscando' | 'pronta' | 'erro';
  /** Mostra o que está sendo feito, antes de o pedido ficar completo. */
  tipo?: TipoPedido;
  pedido?: Pedido;
  /** Escolha feita na tela quando o nome serve para mais de uma pessoa. */
  pessoaId?: string;
  resposta?: Resposta;
  erro?: string;
  motivo?: MotivoAssistente;
};

type Assistente = {
  /** `false` sem a permissão: nenhum botão do Assistente aparece. */
  liberado: boolean;
  /** `false` sem a chave no servidor: só as perguntas prontas funcionam. */
  escrita: boolean;
  usuario: PermissoesUsuario;
  mensagens: Mensagem[];
  /** Equipe e serviços, para trocar a pessoa ou o serviço de uma resposta. Fica no aparelho. */
  catalogo: Catalogo | null;
  ocupado: boolean;
  rascunho: string;
  escrever: (texto: string) => void;
  /** Pergunta digitada: passa pela IA. */
  perguntar: (texto: string) => void;
  /** Pergunta pronta: já tem o pedido, não usa a IA. */
  pedir: (s: Sugestao) => void;
  /** Troca período, agrupamento ou pessoa de uma resposta, sem a IA. */
  mudar: (id: number, pedido: Pedido, pessoaId?: string) => void;
  simular: (id: number, novo: { simulacao: Simulacao; texto: Frase }) => void;
  repetir: (id: number) => void;
  parar: () => void;
  nova: () => void;
  painel: boolean;
  /** Abre o painel, com um texto já escrito se vier. Na tela do Assistente, leva o foco ao campo. */
  abrir: (texto?: string) => void;
  fechar: () => void;
};

const Ctx = createContext<Assistente | null>(null);

export function useAssistente(): Assistente {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAssistente fora do AssistenteProvider.');
  return v;
}

export const CAMPO_ASSISTENTE = 'assistente-campo';
const semContexto = (p?: Pedido) => !p || p.tipo === 'fora' || p.tipo === 'ajuda';

export function AssistenteProvider({ empresaId, usuarioId, permissoes, escrita, children }: {
  empresaId: string; usuarioId: string; permissoes: PermissoesUsuario; escrita: boolean; children: ReactNode;
}) {
  const liberado = pode(permissoes, 'assistente.usar');
  const caminho = usePathname();
  const naTela = caminho === '/assistente';
  const [mensagens, setMensagens] = useState<Mensagem[]>([]);
  const [catalogo, setCatalogo] = useState<Catalogo | null>(null);
  const [rascunho, escrever] = useState('');
  // O painel vale para a tela em que foi aberto: ao trocar de tela, fecha sozinho.
  const [painelEm, abrirEm] = useState<string | null>(null);
  // Mudou a empresa, a pessoa ou o acesso: a conversa antiga não pode continuar na tela.
  const acesso = JSON.stringify([empresaId, usuarioId, permissoes]);
  const [acessoVisto, verAcesso] = useState(acesso);
  if (acesso !== acessoVisto) { verAcesso(acesso); setMensagens([]); setCatalogo(null); escrever(''); }
  const proximo = useRef(0);
  /** Última execução de cada mensagem: resposta atrasada de um pedido antigo é ignorada. */
  const vezes = useRef(new Map<number, number>());
  const envio = useRef<AbortController | null>(null);
  /** Acesso para o qual o catálogo já foi pedido. */
  const temCatalogo = useRef<string | null>(null);
  useEffect(() => () => envio.current?.abort(), []);

  const trocar = useCallback((id: number, mudanca: Partial<Mensagem>) => {
    setMensagens(l => l.map(m => (m.id === id ? { ...m, ...mudanca } : m)));
  }, []);
  const comecar = useCallback((id: number) => {
    const vez = (vezes.current.get(id) ?? 0) + 1;
    vezes.current.set(id, vez);
    return () => vezes.current.get(id) === vez;
  }, []);

  const executar = useCallback(async (id: number, pedido: Pedido, pessoaId?: string) => {
    const vale = comecar(id);
    trocar(id, { estado: 'buscando', tipo: pedido.tipo, pedido, pessoaId, erro: undefined, motivo: undefined });
    try {
      const { responderPedido, carregarCatalogo } = await import('@shared/assistente/relatorios');
      // Já trocaram de opção: não vale a pena consultar.
      if (!vale()) return;
      const ctx = { empresaId, usuarioId, permissoes, hoje: hojeBRT() };
      // Só para as listas de troca: se falhar, a resposta sai do mesmo jeito, sem elas.
      if (!temCatalogo.current) { temCatalogo.current = acesso; carregarCatalogo(createClient(), ctx).then(c => { if (temCatalogo.current === acesso) setCatalogo(c); }, () => { temCatalogo.current = null; }); }
      const resposta = await responderPedido(createClient(), ctx, pedido, pessoaId);
      if (vale()) trocar(id, { estado: 'pronta', resposta });
    } catch {
      if (vale()) trocar(id, { estado: 'erro', resposta: undefined, erro: 'Não consegui buscar os números. Confira a conexão.' });
    }
  }, [comecar, trocar, empresaId, usuarioId, permissoes, acesso]);

  const enviar = useCallback(async (id: number, texto: string, antes: Mensagem | undefined) => {
    const vale = comecar(id);
    envio.current?.abort();
    const controle = new AbortController();
    envio.current = controle;
    trocar(id, { estado: 'lendo', tipo: undefined, erro: undefined, motivo: undefined });
    try {
      let lido: Catalogo;
      let leitura: typeof import('@shared/assistente/conferir');
      let permitidas: typeof import('@shared/assistente/relatorios').opcoesPara;
      try {
        const [{ carregarCatalogo, opcoesPara }, modulo] = await Promise.all([import('@shared/assistente/relatorios'), import('@shared/assistente/conferir')]);
        leitura = modulo;
        permitidas = opcoesPara;
        lido = await carregarCatalogo(createClient(), { empresaId, usuarioId, permissoes, hoje: hojeBRT() });
      } catch {
        // Sem conferir, a resposta poderia ser de outra coisa: melhor mostrar o erro.
        if (vale()) trocar(id, { estado: 'erro', erro: 'Não consegui buscar os números. Confira a conexão.' });
        return;
      }
      if (!vale()) return;
      temCatalogo.current = acesso;
      setCatalogo(lido);
      const anterior = antes?.pedido ?? null;
      const concluir = async (c: Conferencia) => {
        if (!c.ok) { trocar(id, { estado: 'pronta', resposta: { estado: 'confirmar', texto: c.texto, opcoes: permitidas(permissoes, c.opcoes) } }); return; }
        const { pedido } = c;
        // "E em novembro?" sobre a mesma pessoa: aproveita a escolha já feita na tela.
        const mesma = anterior && 'pessoa' in pedido && 'pessoa' in anterior && pedido.pessoa === anterior.pessoa;
        await executar(id, pedido, mesma ? antes?.pessoaId : undefined);
      };
      // Pergunta clara: o app lê sozinho, na hora e sem gastar a cota da IA.
      const direta = leitura.lerSemIA(texto, anterior, lido);
      if (direta) { await concluir(direta); return; }
      const r = await enviarPergunta(
        { empresaId, pergunta: texto, anterior: anterior ? pedidoEmCampos(anterior) : null },
        controle.signal, tipo => { if (vale()) trocar(id, { tipo: tipo ?? undefined }); },
      );
      if (!vale()) return;
      if (!r.ok) { trocar(id, { estado: 'erro', erro: r.texto, motivo: r.motivo }); return; }
      await concluir(leitura.conferir(texto, r.pedido, anterior, lido));
    } catch {
      // Cancelada pela pessoa: `parar` ou `nova` já cuidaram da mensagem.
    }
  }, [comecar, trocar, executar, empresaId, usuarioId, permissoes, acesso]);

  const criar = useCallback((pergunta: string, estado: Mensagem['estado']) => {
    const id = ++proximo.current;
    setMensagens(l => [...l, { id, pergunta, estado }]);
    return id;
  }, []);

  const parar = useCallback(() => {
    envio.current?.abort();
    for (const [id, vez] of vezes.current) vezes.current.set(id, vez + 1);
    setMensagens(l => l.map(m => (m.estado === 'lendo' || m.estado === 'buscando'
      ? { ...m, estado: 'erro', resposta: undefined, erro: 'Você parou esta pergunta.' } : m)));
  }, []);

  const ocupado = mensagens.some(m => m.estado === 'lendo' || m.estado === 'buscando');
  const painel = liberado && painelEm === caminho && !naTela;

  const valor = useMemo<Assistente>(() => {
    const antesDe = (id: number) => mensagens.findLast(m => m.id < id && !semContexto(m.pedido));
    return {
      liberado, escrita, usuario: permissoes, mensagens, catalogo, ocupado, rascunho, escrever,
      perguntar(texto) {
        const pergunta = texto.trim();
        if (!pergunta || ocupado || !escrita) return;
        escrever('');
        const id = criar(pergunta, 'lendo');
        void enviar(id, pergunta, antesDe(id));
      },
      pedir(s) { void executar(criar(s.texto, 'buscando'), s.pedido); },
      mudar(id, pedido, pessoaId) { void executar(id, pedido, pessoaId); },
      simular(id, novo) {
        setMensagens(l => l.map(m => {
          if (m.id !== id || m.resposta?.estado !== 'pronto' || m.resposta.relatorio.tipo !== 'simular_comissao' || m.pedido?.tipo !== 'simular_comissao') return m;
          return {
            ...m, pedido: { ...m.pedido, percentual: novo.simulacao.percentual },
            resposta: { estado: 'pronto', relatorio: { ...m.resposta.relatorio, ...novo } },
          };
        }));
      },
      repetir(id) {
        const m = mensagens.find(x => x.id === id);
        if (!m) return;
        if (m.pedido) void executar(id, m.pedido, m.pessoaId);
        else void enviar(id, m.pergunta, antesDe(id));
      },
      parar,
      nova() { parar(); setMensagens([]); escrever(''); },
      painel,
      abrir(texto) {
        if (!liberado) return;
        if (texto !== undefined) escrever(texto);
        if (naTela) document.getElementById(CAMPO_ASSISTENTE)?.focus();
        else abrirEm(caminho);
      },
      fechar() { abrirEm(null); },
    };
  }, [liberado, escrita, permissoes, mensagens, catalogo, ocupado, rascunho, painel, naTela, caminho, criar, enviar, executar, parar]);

  return <Ctx.Provider value={valor}>{children}{painel && <PainelAssistente />}</Ctx.Provider>;
}
