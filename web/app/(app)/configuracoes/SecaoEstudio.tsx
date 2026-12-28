'use client';

import { useRef, useState, type ChangeEvent } from 'react';
import Image from 'next/image';
import { Loader2, Upload } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { maskCNPJ, maskComCursor, maskPhone } from '@/lib/masks';
import { mensagemErroBanco } from '@shared/erros';
import { SEGMENTOS_EMPRESA, caminhoLogoEmpresa, dadosDoCnpj, enderecoDoViaCep, validarArquivoLogo } from '@shared/configuracoes-empresa';
import type { CamposEmpresa, MudarCampos } from './tipos';

const supabase = createClient();

/** Nome, logo e endereço. CEP e CNPJ completos buscam o que falta sozinhos. */
export function SecaoEstudio({ empresaId, campos, mudar, logoGravada, avisar }: {
  empresaId: string;
  campos: CamposEmpresa;
  mudar: MudarCampos;
  /** A logo é gravada na hora do envio, sem esperar o Salvar. */
  logoGravada: (url: string) => void;
  avisar: (texto: string, erro?: boolean) => void;
}) {
  const arquivo = useRef<HTMLInputElement>(null);
  const [previa, setPrevia] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erroLogo, setErroLogo] = useState('');
  const [buscandoCep, setBuscandoCep] = useState(false);
  const [buscandoCnpj, setBuscandoCnpj] = useState(false);
  const logo = previa || campos.logoUrl;

  async function buscarCEP(valor: string) {
    const d = valor.replace(/\D/g, '');
    if (d.length !== 8) return;
    setBuscandoCep(true);
    try {
      const res  = await fetch(`https://viacep.com.br/ws/${d}/json/`);
      // Regra única (web e app): rua/bairro/cidade/UF e o número limpo para preencher.
      const achado = enderecoDoViaCep(res.ok ? await res.json() : null);
      if (achado) {
        mudar({ rua: achado.rua ?? '', bairro: achado.bairro ?? '', cidade: achado.cidade ?? '', uf: achado.uf ?? '', numero: '' });
      }
    } catch { /* sem internet ou serviço fora: a pessoa preenche à mão */ }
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
      const dados = dadosDoCnpj(await res.json(), { nome: campos.nome, telefone: campos.telefone });
      const end = dados.endereco;
      mudar({
        ...(dados.nome ? { nome: dados.nome } : {}),
        ...(dados.telefone ? { telefone: dados.telefone } : {}),
        ...(end ? {
          ...(end.cep ? { cep: end.cep } : {}),
          rua: end.rua ?? '', numero: end.numero ?? '', bairro: end.bairro ?? '', cidade: end.cidade ?? '', uf: end.uf ?? '',
        } : {}),
      });
    } catch { /* idem */ }
    finally { setBuscandoCnpj(false); }
  }

  async function enviarLogo(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    // Tipos e tamanho iguais ao app (shared).
    const erroArquivo = validarArquivoLogo(file.type, file.size);
    if (erroArquivo) { setErroLogo(erroArquivo); return; }

    // Prévia imediata, sem esperar o envio.
    setPrevia(URL.createObjectURL(file));
    setEnviando(true);
    setErroLogo('');

    // Nome único com a hora: evita que o Storage sirva a logo antiga do cache.
    const ext  = file.name.split('.').pop()?.toLowerCase() ?? 'jpg';
    const path = caminhoLogoEmpresa(empresaId, ext);
    const { error } = await supabase.storage.from('logos').upload(path, file);
    if (error) {
      setErroLogo('Não foi possível enviar a logo. Tente de novo.');
      setPrevia('');
      setEnviando(false);
      return;
    }

    const { data: { publicUrl } } = supabase.storage.from('logos').getPublicUrl(path);
    // Grava na hora e confere as linhas, igual ao app (0 linhas = RLS recusou).
    const { data: linhas, error: erroGravar } = await supabase.from('empresas')
      .update({ logo_url: publicUrl }).eq('id', empresaId).select('id');
    setEnviando(false);
    if (erroGravar || !linhas || linhas.length === 0) {
      setErroLogo(mensagemErroBanco(erroGravar ?? { code: '42501' }, 'salvar a logo'));
      setPrevia('');
      return;
    }
    logoGravada(publicUrl);
    avisar('Logo atualizada!');
  }

  return (
    <div className="cf-campos">
      <div className="cf-logo">
        <button type="button" onClick={() => arquivo.current?.click()} disabled={enviando} className={logo ? 'com' : undefined}
          aria-label={logo ? 'Trocar a logo' : 'Enviar a logo'}>
          {logo
            ? <Image src={logo} alt="Logo do estúdio" width={80} height={80} unoptimized/>
            : <Upload size={22} aria-hidden/>}
        </button>
        <div>
          <b>Logo</b>
          <small>PNG, JPG ou WebP de até 2 MB. Aparece no menu assim que o envio termina.</small>
          <button type="button" className="cmd-botao pequeno" onClick={() => arquivo.current?.click()} disabled={enviando}>
            {enviando && <Loader2 size={14} className="animate-spin" aria-hidden/>}
            {enviando ? 'Enviando…' : logo ? 'Trocar logo' : 'Enviar logo'}
          </button>
        </div>
        <input ref={arquivo} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={enviarLogo} tabIndex={-1} aria-hidden/>
      </div>
      {erroLogo && <p role="alert" className="pc-nota rosa">{erroLogo}</p>}

      <div className="pc-dupla">
        <label className="pc-campo"><span>Nome do estúdio</span>
          <input value={campos.nome} onChange={e => mudar({ nome: e.target.value })} aria-required placeholder="Ex: Studio Bella" autoComplete="organization"/>
        </label>
        <label className="pc-campo"><span>Segmento</span>
          <select value={campos.segmento} onChange={e => mudar({ segmento: e.target.value })}>
            {SEGMENTOS_EMPRESA.map(op => <option key={op} value={op}>{op}</option>)}
          </select>
        </label>
        <label className="pc-campo"><span>CNPJ <i>opcional</i></span>
          <span className="cf-busca">
            <input className="pc-entrada" value={campos.cnpj} placeholder="00.000.000/0001-00" inputMode="numeric" maxLength={18} autoComplete="off"
              onChange={e => maskComCursor(e.target, maskCNPJ, m => { mudar({ cnpj: m }); void buscarCNPJ(m); })}/>
            {buscandoCnpj && <Loader2 size={16} className="animate-spin" aria-label="Buscando os dados do CNPJ"/>}
          </span>
        </label>
        <label className="pc-campo"><span>Telefone</span>
          <input value={campos.telefone} onChange={e => maskComCursor(e.target, maskPhone, m => mudar({ telefone: m }))}
            placeholder="(11) 99999-9999" inputMode="numeric" maxLength={15} autoComplete="off"/>
        </label>
      </div>

      <h3>Endereço</h3>
      <div className="pc-dupla">
        <label className="pc-campo"><span>CEP</span>
          <span className="cf-busca">
            <input className="pc-entrada" value={campos.cep} placeholder="00000-000" inputMode="numeric" maxLength={9} autoComplete="off"
              onChange={e => {
                const masked = e.target.value.replace(/\D/g, '').replace(/^(\d{5})(\d{0,3})$/, '$1-$2').replace(/-$/, '');
                mudar({ cep: masked });
                void buscarCEP(masked);
              }}/>
            {buscandoCep && <Loader2 size={16} className="animate-spin" aria-label="Buscando o endereço"/>}
          </span>
        </label>
        <label className="pc-campo"><span>Número</span>
          <input value={campos.numero} onChange={e => mudar({ numero: e.target.value })} placeholder="123" autoComplete="off"/>
        </label>
      </div>
      <label className="pc-campo"><span>Logradouro</span>
        <input value={campos.rua} onChange={e => mudar({ rua: e.target.value })} autoComplete="off"/>
      </label>
      <label className="pc-campo"><span>Complemento <i>opcional</i></span>
        <input value={campos.complemento} onChange={e => mudar({ complemento: e.target.value })} placeholder="Apto, sala, bloco…" autoComplete="off"/>
      </label>
      <div className="cf-cidade">
        <label className="pc-campo"><span>Bairro</span>
          <input value={campos.bairro} onChange={e => mudar({ bairro: e.target.value })} autoComplete="off"/>
        </label>
        <label className="pc-campo"><span>Cidade</span>
          <input value={campos.cidade} onChange={e => mudar({ cidade: e.target.value })} autoComplete="off"/>
        </label>
        <label className="pc-campo"><span>UF</span>
          <input value={campos.uf} onChange={e => mudar({ uf: e.target.value.replace(/[^a-zA-Z]/g, '').slice(0, 2).toUpperCase() })} maxLength={2} autoComplete="off"/>
        </label>
      </div>
    </div>
  );
}
