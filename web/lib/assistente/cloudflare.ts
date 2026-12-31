/**
 * Conversa com a Cloudflare Workers AI (plano grátis), sempre em streaming e com modelo reserva.
 * Único arquivo que conhece o serviço. Só roda no servidor: a chave nunca vai ao navegador.
 */
export type NivelModelo = 'simples' | 'avancado' | 'imagem';
/** Em ordem de uso: o primeiro é o principal; os outros entram se ele falhar. */
export type ModelosAssistente = Record<NivelModelo, string[]>;
export type ConfigModelo = { conta: string; chave: string; modelos: ModelosAssistente };
export type UsoModelo = { modelo: string; entrada: number; saida: number };
export type MotivoFalha = 'cota' | 'indisponivel';

/** Todos funcionam no plano grátis (página de preços lida em 2026-12-30). */
export const MODELOS_PADRAO: ModelosAssistente = {
  simples: ['@cf/zai-org/glm-4.7-flash', '@cf/openai/gpt-oss-20b'],
  avancado: ['@cf/openai/gpt-oss-120b', '@cf/zai-org/glm-4.7-flash'],
  imagem: ['@cf/google/gemma-4-26b-a4b-it', '@cf/meta/llama-4-scout-17b-16e-instruct'],
};

/** Código da Cloudflare para "cota grátis do dia acabou". A cota é da conta: outro modelo não resolve. */
const CODIGO_COTA = 3036;

/** Lê a configuração do servidor; `null` = sem chave. Modelos: "principal,reserva". */
export function configModelo(env: Record<string, string | undefined>): ConfigModelo | null {
  const conta = env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const chave = env.CLOUDFLARE_AI_TOKEN?.trim();
  if (!conta || !chave) return null;
  const lista = (v: string | undefined, padrao: string[]) => {
    const itens = (v ?? '').split(',').map(x => x.trim()).filter(Boolean);
    return itens.length ? itens : padrao;
  };
  return {
    conta, chave,
    modelos: {
      simples: lista(env.ASSISTENTE_MODELO_SIMPLES, MODELOS_PADRAO.simples),
      avancado: lista(env.ASSISTENTE_MODELO_AVANCADO, MODELOS_PADRAO.avancado),
      imagem: lista(env.ASSISTENTE_MODELO_IMAGEM, MODELOS_PADRAO.imagem),
    },
  };
}

export type Ferramenta = { type: 'function'; function: { name: string; description: string; parameters: object } };
export type OpcoesChamada = { buscar?: typeof fetch; sinal?: AbortSignal };

type Pedaco = {
  choices?: { delta?: { tool_calls?: { index?: number; function?: { name?: string; arguments?: string } }[] }; finish_reason?: string | null }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
  error?: unknown;
  errors?: unknown[];
};
type Tentativa =
  | { ok: true; args: unknown; uso: UsoModelo }
  /** `parar`: o reserva falharia pelo mesmo motivo (cota, chave recusada ou pessoa cancelou). */
  | { ok: false; motivo: MotivoFalha; parar: boolean };

/** Linhas "data:" de uma resposta em streaming, mesmo que a rede corte no meio de uma letra. */
async function* linhasDados(corpo: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const leitor = corpo.getReader();
  const decodificador = new TextDecoder();
  let resto = '';
  try {
    for (;;) {
      const { done, value } = await leitor.read();
      resto += done ? decodificador.decode() + '\n' : decodificador.decode(value, { stream: true });
      const linhas = resto.split('\n');
      resto = linhas.pop() ?? '';
      for (const l of linhas) if (l.startsWith('data:')) yield l.slice(5).trim();
      if (done) return;
    }
  } finally {
    await leitor.cancel().catch(() => {});
  }
}

async function tentar(
  cfg: ConfigModelo, modelo: string, mensagens: object[], ferramenta: Ferramenta,
  limite: { tokens: number; ms: number }, aoReceber: (args: string) => void, { buscar = fetch, sinal }: OpcoesChamada,
): Promise<Tentativa> {
  const prazo = AbortSignal.timeout(limite.ms);
  // Os gpt-oss e o Llama usam `max_tokens`; GLM e Gemma também aceitam desligar o raciocínio, que gasta cota.
  const ajustes = /glm|gemma/.test(modelo)
    ? { max_completion_tokens: limite.tokens, chat_template_kwargs: { enable_thinking: false } }
    : { max_tokens: limite.tokens };
  try {
    const res = await buscar(`https://api.cloudflare.com/client/v4/accounts/${cfg.conta}/ai/v1/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.chave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: modelo, messages: mensagens, tools: [ferramenta], temperature: 0,
        stream: true, stream_options: { include_usage: true }, ...ajustes,
      }),
      signal: sinal ? AbortSignal.any([prazo, sinal]) : prazo,
    });
    if (!res.ok || !res.body) {
      const erro = await res.json().catch(() => null) as { errors?: { code?: number }[] } | null;
      if (res.status === 429 && erro?.errors?.some(e => e.code === CODIGO_COTA)) return { ok: false, motivo: 'cota', parar: true };
      return { ok: false, motivo: 'indisponivel', parar: res.status === 401 };
    }
    const partes = new Map<number, { nome: string; args: string }>();
    const uso: UsoModelo = { modelo, entrada: 0, saida: 0 };
    let terminou = false;
    for await (const linha of linhasDados(res.body)) {
      if (linha === '[DONE]') { terminou = true; break; }
      if (!linha) continue;
      const p = JSON.parse(linha) as Pedaco;
      if (p.error || p.errors?.length) return { ok: false, motivo: 'indisponivel', parar: false };
      if (p.usage) { uso.entrada = p.usage.prompt_tokens ?? 0; uso.saida = p.usage.completion_tokens ?? 0; }
      for (const c of p.choices?.[0]?.delta?.tool_calls ?? []) {
        const parte = partes.get(c.index ?? 0) ?? { nome: '', args: '' };
        parte.nome += c.function?.name ?? '';
        parte.args += c.function?.arguments ?? '';
        partes.set(c.index ?? 0, parte);
        if (partes.size === 1 && parte.nome === ferramenta.function.name) aoReceber(parte.args);
      }
      if (p.choices?.[0]?.finish_reason) terminou = true;
    }
    if (!terminou) return { ok: false, motivo: 'indisponivel', parar: false };
    const [unica] = partes.values();
    let args: unknown = null;
    if (partes.size === 1 && unica.nome === ferramenta.function.name) {
      try { args = JSON.parse(unica.args); } catch { /* resposta quebrada = não entendeu */ }
    }
    return { ok: true, args, uso };
  } catch {
    return { ok: false, motivo: 'indisponivel', parar: !!sinal?.aborted };
  }
}

export type RespostaChamada = { ok: true; args: unknown; uso: UsoModelo } | { ok: false; motivo: MotivoFalha };

/**
 * Pede uma chamada de função ao modelo do nível. Se ele estiver fora do ar, lento, retirado ou
 * interromper a resposta, passa para o reserva. `falhos` evita insistir em quem já falhou nesta pergunta.
 * `args` vem sem conferência: quem chama valida.
 */
export async function chamarModelo(
  cfg: ConfigModelo,
  c: {
    nivel: NivelModelo; mensagens: object[]; ferramenta: Ferramenta; limite: { tokens: number; ms: number };
    falhos?: Set<string>; aoReceber?: (args: string) => void; aoTrocar?: () => void;
  },
  opcoes: OpcoesChamada = {},
): Promise<RespostaChamada> {
  const falhos = c.falhos ?? new Set<string>();
  let primeira = true;
  for (const modelo of cfg.modelos[c.nivel]) {
    if (falhos.has(modelo)) continue;
    if (!primeira) c.aoTrocar?.();
    primeira = false;
    const r = await tentar(cfg, modelo, c.mensagens, c.ferramenta, c.limite, c.aoReceber ?? (() => {}), opcoes);
    if (r.ok) return r;
    if (r.parar) return { ok: false, motivo: r.motivo };
    falhos.add(modelo);
  }
  return { ok: false, motivo: 'indisponivel' };
}
