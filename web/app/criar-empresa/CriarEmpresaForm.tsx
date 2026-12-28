'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { BotaoEnviar, Quadro } from '@/components/entrada/Quadro';
import { maskPhone } from '@/lib/masks';
import { createClient } from '@/lib/supabase/client';
import { serializarEnderecoEmpresa } from '@shared/endereco';
import { mensagemErroBanco } from '@shared/erros';

/**
 * Formulário de criar o estúdio, em dois passos: o nome e, depois, o contato (opcional). A página
 * (server) só o mostra para quem ainda não tem vínculo ativo; `banner` é o aviso de convites
 * recebidos, renderizado pela página.
 */
export default function CriarEmpresaForm({ banner }: { banner?: ReactNode }) {
  const router = useRouter();
  const supabase = createClient();

  const [passo, setPasso] = useState<1 | 2>(1);
  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [endereco, setEndereco] = useState('');
  const [erro, setErro] = useState('');
  const [loading, setLoading] = useState(false);

  async function criar() {
    setErro('');
    setLoading(true);

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.push('/login'); return; }

    const { error } = await supabase.rpc('criar_empresa_completo', {
      p_nome:     nome.trim(),
      p_telefone: telefone.trim() || null,
      // Mesmo formato de Configurações e do app (JSON de shared); a tela só tem um campo.
      p_endereco: serializarEnderecoEmpresa({ rua: endereco }),
    });
    if (error) { setLoading(false); setErro(mensagemErroBanco(error, 'criar o estúdio')); return; }

    // Segue em espera até o painel abrir: um segundo toque criaria outro estúdio.
    router.push('/dashboard');
    router.refresh();
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (loading || !nome.trim()) return;
    if (passo === 1) setPasso(2); else void criar();
  }

  return (
    <Quadro frase="Duas respostas e a agenda está pronta." etapa={passo}>
      {banner}
      <div className="en-progresso" role="progressbar" aria-label="Criar o estúdio" aria-valuemin={1} aria-valuemax={2} aria-valuenow={passo} aria-valuetext={`Passo ${passo} de 2`}>
        <i className="on"/><i className={passo === 2 ? 'on' : undefined}/>
      </div>
      <div className="en-passo" key={passo}>
        <h1>{passo === 1 ? 'Como se chama o estúdio?' : 'Como falar com o estúdio?'}</h1>
        <p className="en-apoio">{passo === 1 ? 'É o nome que aparece no menu e nos recibos.' : 'Você poderá editar essas informações depois em Configurações.'}</p>
        <form onSubmit={enviar}>
          {passo === 1 ? (
            <label className="pc-campo"><span>Nome do estúdio / salão</span>
              <input className="pc-entrada en-grande" type="text" autoComplete="organization" value={nome} onChange={e => setNome(e.target.value)} placeholder="Ex: Studio Bella Arte" required/>
            </label>
          ) : (
            <>
              <label className="pc-campo"><span>Telefone <i>opcional</i></span>
                <input className="pc-entrada" type="tel" autoComplete="tel-national" value={telefone} onChange={e => setTelefone(maskPhone(e.target.value))} placeholder="(11) 99999-9999" maxLength={15}/>
              </label>
              <label className="pc-campo"><span>Endereço <i>opcional</i></span>
                <input className="pc-entrada" type="text" autoComplete="street-address" value={endereco} onChange={e => setEndereco(e.target.value)} placeholder="Rua, número, bairro"/>
              </label>
            </>
          )}
          {erro && <p role="alert" className="en-erro">{erro}</p>}
          <div className="en-botoes">
            {passo === 2 && <button type="button" className="cmd-botao en-botao" disabled={loading} onClick={() => { setErro(''); setPasso(1); }}>Voltar</button>}
            <BotaoEnviar espera={loading} disabled={!nome.trim()} texto={passo === 1 ? 'Continuar' : 'Criar estúdio'} esperando="Criando..."/>
          </div>
        </form>
      </div>
    </Quadro>
  );
}
