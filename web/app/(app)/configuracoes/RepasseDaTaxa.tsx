'use client';

import { LinhaChave } from '@/components/Campos';
import { TEXTO_REPASSE, type RegrasSaldo } from '@shared/saldo-cliente';

/** Quem paga a taxa do cartão: o estúdio ou, com o repasse, a cliente (109). Sem a 109 nada aparece. */
export function RepasseDaTaxa({ regras, mudar, podeEditar }: { regras: RegrasSaldo; mudar: (r: RegrasSaldo) => void; podeEditar: boolean }) {
  if (!regras.disponivel) return null;
  return (
    <section className="cf-bloco" aria-labelledby="cf-repasse">
      <h3 id="cf-repasse">Repasse da taxa</h3>
      <LinhaChave titulo="Permitir repassar a taxa à cliente" ligado={regras.repassePermitido} disabled={!podeEditar}
        onChange={v => mudar({ ...regras, repassePermitido: v })}>
        Cada pagamento no cartão ganha a opção na comanda. A cliente paga o acréscimo e o estúdio recebe o valor cheio. {TEXTO_REPASSE}
      </LinhaChave>
      <LinhaChave titulo="Já vir marcado em todo pagamento no cartão" ligado={regras.repassePermitido && regras.repassePadrao}
        disabled={!podeEditar || !regras.repassePermitido} onChange={v => mudar({ ...regras, repassePadrao: v })}/>
    </section>
  );
}
