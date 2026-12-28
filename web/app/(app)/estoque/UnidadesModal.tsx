'use client';

/**
 * @file estoque/UnidadesModal.tsx
 * Ajuste das unidades de medida que aparecem no cadastro de produto da empresa.
 * Grava em `estoque_unidades_empresa` (migration 088); produtos já cadastrados nunca mudam.
 */

import { useState } from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { Gaveta } from '@/components/Gaveta';
import { useScrollLock } from '@/lib/useScrollLock';
import {
  GRUPOS_UNIDADE, UNIDADES_PRODUTO, UNIDADES_PADRAO, normalizarUnidadesVisiveis,
} from '@shared/estoque';
import { salvarUnidadesVisiveis } from '@shared/estoque-consultas';

const supabase = createClient();

export function UnidadesModal({ empresaId, visiveis, onClose, onSalvo }: {
  empresaId: string;
  /** Unidades visíveis hoje (null = padrão). */
  visiveis: string[] | null;
  onClose: () => void;
  onSalvo: (unidades: string[]) => void;
}) {
  useScrollLock();

  const [ligadas,  setLigadas]  = useState<string[]>(() => normalizarUnidadesVisiveis(visiveis ?? UNIDADES_PADRAO));
  const [salvando, setSalvando] = useState(false);
  const [erro,     setErro]     = useState('');

  function alternar(chave: string) {
    setLigadas(prev => prev.includes(chave) ? prev.filter(c => c !== chave) : [...prev, chave]);
  }

  /** Não fecha (fundo, X, Cancelar) enquanto grava. */
  const fechar = () => { if (!salvando) onClose(); };

  async function salvar() {
    setErro(''); setSalvando(true);
    try {
      const lista = await salvarUnidadesVisiveis(supabase, empresaId, ligadas);
      onSalvo(lista);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível ajustar as unidades.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Gaveta titulo="Unidades de medida" apoio="Escolha as que aparecem ao cadastrar um produto." aoFechar={fechar}>
      <div className="gaveta-form">
        <div className="gaveta-corpo">
          {GRUPOS_UNIDADE.map(g => (
            <fieldset key={g.key} className="es-campo-grupo">
              <legend>{g.label}</legend>
              <div className="pc-filtros es-unidades">
                {UNIDADES_PRODUTO.filter(u => u.grupo === g.key).map(u => (
                  <button key={u.key} type="button" onClick={() => alternar(u.key)} aria-pressed={ligadas.includes(u.key)}>
                    {u.label} <small>{u.key}</small>
                  </button>
                ))}
              </div>
            </fieldset>
          ))}
          <button type="button" className="pc-link justify-self-start" onClick={() => setLigadas(normalizarUnidadesVisiveis(UNIDADES_PADRAO))}>
            <RotateCcw size={16}/>Restaurar padrão
          </button>
          {erro && <p role="alert" className="pc-nota rosa"><AlertCircle size={17}/><span>{erro}</span></p>}
        </div>
        <div className="gaveta-pe">
          <button type="button" className="cmd-botao" onClick={fechar} disabled={salvando}>Cancelar</button>
          <button type="button" className="cmd-botao cheio" onClick={salvar} disabled={ligadas.length === 0 || salvando}>
            {salvando ? 'Salvando...' : 'Salvar'}
          </button>
        </div>
      </div>
    </Gaveta>
  );
}
