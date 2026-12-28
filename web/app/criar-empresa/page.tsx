import { redirect } from 'next/navigation';
import Link from 'next/link';
import { CloudOff } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { carregarVinculosAtivos } from '@/lib/auth/empresa-ativa';
import { Quadro, Recado } from '@/components/entrada/Quadro';
import ConvitesRecebidosBanner from '@/components/ConvitesRecebidosBanner';
import CriarEmpresaForm from './CriarEmpresaForm';

/**
 * Criar o estúdio. Quem já tem vínculo ativo com alguma empresa vai para o painel: criar uma 2ª
 * empresa por engano (link antigo do e-mail, voltar no navegador) não é possível por aqui.
 * Erro ao ler os vínculos mostra um aviso com "Tentar de novo", nunca o formulário: a RPC
 * `criar_empresa_completo` não confere vínculo existente, então só se cria com "sem vínculo" confirmado.
 */
export default async function CriarEmpresaPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login?next=/criar-empresa');

  let temVinculo = false;
  let erroVinculos = false;
  try {
    temVinculo = (await carregarVinculosAtivos(supabase, user.id)).length > 0;
  } catch {
    erroVinculos = true;
  }
  if (temVinculo) redirect('/dashboard');

  if (erroVinculos) {
    return (
      <Quadro frase="Seu estúdio começa aqui.">
        <Recado icone={CloudOff} tom="rosa" titulo="Não foi possível conferir suas empresas.">
          <p className="en-apoio" role="alert">Confira a conexão e tente de novo.</p>
          <Link href="/criar-empresa" prefetch={false} className="cmd-botao cheio en-botao">Tentar de novo</Link>
        </Recado>
      </Quadro>
    );
  }

  return <CriarEmpresaForm banner={<ConvitesRecebidosBanner semEmpresa />} />;
}
