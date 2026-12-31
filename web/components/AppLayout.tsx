import { getAppContext, ErroVinculosError, type AppContext } from '@/lib/auth/server-context';
import Sidebar from '@/components/Sidebar';
import { obterPerfil } from '@/lib/auth/perfil';
import { AreaEstudio } from '@/components/BarraEstudio';
import { PermissoesProvider } from '@/components/PermissoesProvider';
import ConvitesRecebidosBanner from '@/components/ConvitesRecebidosBanner';
import { PrivacyProvider } from '@/components/privacy';
import ErroPermissoes from '@/components/ErroPermissoes';
import TravaSessao from '@/components/TravaSessao';
import ErroVinculos from '@/components/ErroVinculos';
import { EmpresaAtivaProvider } from '@/components/EmpresaAtivaProvider';
import { AssistenteProvider } from '@/components/assistente/AssistenteProvider';
import { configModelo } from '@/lib/assistente/cloudflare';
import type { PermissoesUsuario } from '@shared/permissoes';

/** Permissões que falharam ao carregar: o menu mostra só o que não depende de chave. */
const NADA_LIBERADO: PermissoesUsuario = { isOwner: false, papel: null, chaves: [] };

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  let ctx: AppContext;
  try {
    ctx = await getAppContext();
  } catch (err) {
    // Leitura dos vínculos falhou: tela própria com "Tentar de novo" e "Sair" (nunca login/criar-empresa).
    if (err instanceof ErroVinculosError) {
      return (
        <main className="min-h-screen px-4" style={{ background: 'var(--color-bg)' }}>
          <ErroVinculos />
        </main>
      );
    }
    throw err;
  }
  const { empresa, empresaId, permissoes, role, isOwner, vinculos } = ctx;
  const perfil = permissoes ? { id: ctx.user.id, ...await obterPerfil(ctx.supabase, ctx.user.id) } : null;

  return (
    <TravaSessao userId={ctx.user.id} empresaId={empresaId} permissoes={permissoes}>
    <div className="bm-estudio min-h-screen" style={{ background: 'var(--color-bg)' }}>
      {/* Só diz se a chave existe; ela nunca sai do servidor. */}
      <AssistenteProvider empresaId={empresaId} usuarioId={ctx.user.id} permissoes={permissoes ?? NADA_LIBERADO} escrita={configModelo(process.env) !== null}>
      <a className="bm-pular" href="#conteudo-principal">Pular para o conteúdo</a>
      <Sidebar
        perfil={perfil}
        empresaId={empresaId}
        empresaNome={empresa.nome}
        empresaLogo={empresa.logo_url ?? null}
        empresaSegmento={empresa.segmento ?? 'Estúdio'}
        permissoes={permissoes ?? NADA_LIBERADO}
        vinculos={vinculos}
      />
      {/* Desktop: margin-left da sidebar (--bm-rail, que muda ao recolher o menu). Mobile: a bottom nav come o rodape e a
          status bar translucida come o topo, entao os dois lados reservam a
          safe area em vez de usar um padding fixo.
          overflow-y-visible é explícito (não só a ausência da classe): por spec,
          "overflow-x: hidden" sozinho faz o overflow-y computado virar "auto" em
          vez de "visible" quando o eixo oposto não é declarado. Isso transformava
          este <main> num scroll container de verdade — e no iOS Safari um
          scroll container aninhado entre <body> e um modal position:fixed quebra
          o fixed (o modal passa a se mover/voltar com o toque, "elástico", em vez
          de ficar preso à tela). Sem efeito visual: este <main> nunca precisou
          rolar por conta própria, a altura sempre acompanha o conteúdo. */}
      <main id="conteudo-principal" tabIndex={-1} className="bm-conteudo lg:ml-[var(--bm-rail)] pt-[var(--bm-mobile-content-top)] lg:pt-6 pb-[var(--bm-mobile-content-bottom)] lg:pb-10 px-4 lg:px-8 overflow-x-hidden overflow-y-visible min-w-0">
        {/* Empresa ativa resolvida no servidor: as telas client leem daqui (useEmpresaAtiva). */}
        <EmpresaAtivaProvider value={{ empresaId, role, isOwner }}>
          <PermissoesProvider value={permissoes}>
            <ConvitesRecebidosBanner />
            {/* RPC de permissões falhou: erro com "Tentar de novo" no lugar da página, nada liberado. */}
            <AreaEstudio>
              {permissoes ? <PrivacyProvider>{children}</PrivacyProvider> : <ErroPermissoes />}
            </AreaEstudio>
          </PermissoesProvider>
        </EmpresaAtivaProvider>
      </main>
      </AssistenteProvider>
    </div>
    </TravaSessao>
  );
}
