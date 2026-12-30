'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { X } from 'lucide-react';
import { BotaoEnviar, Quadro } from '@/components/entrada/Quadro';
import { maskPhone } from '@/lib/masks';
import { createClient } from '@/lib/supabase/client';
import { serializarEnderecoEmpresa } from '@shared/endereco';
import { SugestoesCategoria } from '@/components/CategoriaPicker';
import { CATEGORIA_LABEL, SUGESTOES_CATEGORIA, type CategoriaServico } from '@shared/categorias';
import { adicionarCategorias } from '@shared/categorias-consultas';
import { mensagemErroBanco } from '@shared/erros';

/**
 * Formulário de criar o estúdio, em três passos: o nome, o contato e as categorias de serviço (os dois
 * últimos opcionais). As categorias são sugestões: nada vem marcado e tudo se edita depois. A página
 * (server) só o mostra para quem ainda não tem vínculo ativo; `banner` é o aviso de convites
 * recebidos, renderizado pela página.
 */
export default function CriarEmpresaForm({ banner }: { banner?: ReactNode }) {
  const router = useRouter();
  const supabase = createClient();

  const [passo, setPasso] = useState<1 | 2 | 3>(1);
  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [endereco, setEndereco] = useState('');
  const [sugestoes, setSugestoes] = useState<CategoriaServico[]>([]);
  const [proprias, setProprias] = useState<string[]>([]);
  const [outra, setOutra] = useState('');
  const [erro, setErro] = useState('');
  const [loading, setLoading] = useState(false);

  async function criar() {
    setErro('');
    setLoading(true);

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.push('/login'); return; }

    const { data: empresaId, error } = await supabase.rpc('criar_empresa_completo', {
      p_nome:     nome.trim(),
      p_telefone: telefone.trim() || null,
      // Mesmo formato de Configurações e do app (JSON de shared); a tela só tem um campo.
      p_endereco: serializarEnderecoEmpresa({ rua: endereco }),
    });
    if (error) { setLoading(false); setErro(mensagemErroBanco(error, 'criar o estúdio')); return; }

    // O estúdio já existe: se as categorias falharem, ele abre sem elas, e as sugestões continuam em Serviços.
    const cats = escolhidas();
    if (typeof empresaId === 'string' && cats.sugestoes.length + cats.proprias.length > 0) {
      await adicionarCategorias(supabase, empresaId, cats.sugestoes, cats.proprias)
        .catch(e => console.error('[criar-empresa] categorias:', e instanceof Error ? e.message : String(e)));
    }

    // Segue em espera até o painel abrir: um segundo toque criaria outro estúdio.
    router.push('/dashboard');
    router.refresh();
  }

  /** As escolhas com o que ficou digitado em "Outra". Nome igual ao de uma sugestão marca a sugestão. */
  function escolhidas(): { sugestoes: CategoriaServico[]; proprias: string[] } {
    const nome = outra.trim(), igual = (n: string) => n.toLowerCase() === nome.toLowerCase();
    const sugestao = SUGESTOES_CATEGORIA.find(k => igual(CATEGORIA_LABEL[k]));
    if (sugestao) return { sugestoes: sugestoes.includes(sugestao) ? sugestoes : [...sugestoes, sugestao], proprias };
    return { sugestoes, proprias: !nome || proprias.some(igual) ? proprias : [...proprias, nome] };
  }
  function adicionarOutra() {
    const e = escolhidas();
    setSugestoes(e.sugestoes); setProprias(e.proprias); setOutra('');
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (loading || !nome.trim()) return;
    if (passo < 3) setPasso(passo === 1 ? 2 : 3); else void criar();
  }

  return (
    <Quadro frase="Três respostas e a agenda está pronta." etapa={passo}>
      {banner}
      <div className="en-progresso" role="progressbar" aria-label="Criar o estúdio" aria-valuemin={1} aria-valuemax={3} aria-valuenow={passo} aria-valuetext={`Passo ${passo} de 3`}>
        <i className="on"/><i className={passo >= 2 ? 'on' : undefined}/><i className={passo === 3 ? 'on' : undefined}/>
      </div>
      <div className="en-passo" key={passo}>
        <h1>{passo === 1 ? 'Como se chama o estúdio?' : passo === 2 ? 'Como falar com o estúdio?' : 'O que o estúdio faz?'}</h1>
        <p className="en-apoio">{passo === 1 ? 'É o nome que aparece no menu e nos recibos.' : passo === 2 ? 'Você poderá editar essas informações depois em Configurações.' : 'Escolha ou escreva as categorias dos serviços. Dá para mudar tudo depois em Serviços.'}</p>
        <form onSubmit={enviar}>
          {passo === 1 ? (
            <label className="pc-campo"><span>Nome do estúdio / salão</span>
              <input className="pc-entrada en-grande" type="text" autoComplete="organization" value={nome} onChange={e => setNome(e.target.value)} placeholder="Ex: Studio Bella Arte" required/>
            </label>
          ) : passo === 2 ? (
            <>
              <label className="pc-campo"><span>Telefone <i>opcional</i></span>
                <input className="pc-entrada" type="tel" autoComplete="tel-national" value={telefone} onChange={e => setTelefone(maskPhone(e.target.value))} placeholder="(11) 99999-9999" maxLength={15}/>
              </label>
              <label className="pc-campo"><span>Endereço <i>opcional</i></span>
                <input className="pc-entrada" type="text" autoComplete="street-address" value={endereco} onChange={e => setEndereco(e.target.value)} placeholder="Rua, número, bairro"/>
              </label>
            </>
          ) : (
            <>
              <SugestoesCategoria sugestoes={SUGESTOES_CATEGORIA} marcadas={sugestoes} disabled={loading}
                onEscolher={k => setSugestoes(v => (v.includes(k) ? v.filter(x => x !== k) : [...v, k]))}/>
              {proprias.length > 0 && (
                <div className="pc-filtros cat-escolha" role="group" aria-label="Suas categorias">
                  {proprias.map(n => (
                    <button key={n} type="button" aria-pressed aria-label={`Tirar ${n}`} disabled={loading} onClick={() => setProprias(v => v.filter(x => x !== n))}>{n}<X size={14} aria-hidden/></button>
                  ))}
                </div>
              )}
              <label className="pc-campo"><span>Outra categoria <i>opcional</i></span>
                <span className="en-outra">
                  <input className="pc-entrada" type="text" autoComplete="off" value={outra} onChange={e => setOutra(e.target.value)} placeholder="Ex: Massagem" maxLength={40}
                    onKeyDown={e => { if (e.key === 'Enter' && outra.trim() && !e.nativeEvent.isComposing) { e.preventDefault(); adicionarOutra(); } }}/>
                  <button type="button" className="cmd-botao" disabled={!outra.trim() || loading} onClick={adicionarOutra}>Adicionar</button>
                </span>
              </label>
            </>
          )}
          {erro && <p role="alert" className="en-erro">{erro}</p>}
          <div className="en-botoes">
            {passo > 1 && <button type="button" className="cmd-botao en-botao" disabled={loading} onClick={() => { setErro(''); setPasso(passo === 3 ? 2 : 1); }}>Voltar</button>}
            <BotaoEnviar espera={loading} disabled={!nome.trim()} texto={passo < 3 ? 'Continuar' : 'Criar estúdio'} esperando="Criando..."/>
          </div>
        </form>
      </div>
    </Quadro>
  );
}
