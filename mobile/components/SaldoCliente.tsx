/**
 * Saldo da cliente na ficha (igual ao web, web/components/SaldoCliente.tsx): disponível, extrato,
 * "Adicionar saldo" (qualquer membro) e "Devolver ou corrigir" (só gestora/dona; a RLS confere).
 * Regras em `@shared/saldo-cliente`; leituras e gravações em `@shared/saldo-cliente-consultas`.
 */
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Plus } from 'lucide-react-native';
import { Atalho, Botao, Campo, CampoTexto, Erro, F, Folha, Linha, Opcoes, Painel, TituloPainel } from '@/components/Pecas';
import { Interruptor } from '@/components/Formulario';
import { Sk } from '@/components/Esqueleto';
import { supabase } from '@/lib/supabase';
import { useTema } from '@/lib/tema';
import { SecretText } from '@/components/Secret';
import { parseValorBR } from '@shared/comanda-fechamento';
import { formatarMoeda } from '@shared/moeda';
import { mensagemErroBanco } from '@shared/erros';
import {
  buildCreditoSaldoInsert, buildAjusteSaldoInsert, validarCredito, dataMovimento, tituloMovimento,
  MSG_AJUSTE_ACIMA, MSG_VALIDADE_INVALIDA,
  type CreditoCliente, type MetodoCredito, type MovimentoSaldo,
} from '@shared/saldo-cliente';
import {
  carregarCreditosCliente, carregarExtratoCliente, carregarValidadePadraoEmpresa, lancarCredito, lancarAjuste,
} from '@shared/saldo-cliente-consultas';

const METODOS: { key: MetodoCredito; label: string }[] = [
  { key: 'pix', label: 'PIX' }, { key: 'dinheiro', label: 'Dinheiro' },
  { key: 'credito', label: 'Crédito' }, { key: 'debito', label: 'Débito' },
];
const dataBR = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
};
const db = supabase as any;

type ModalAberto = null | 'adicionar' | { ajustar: CreditoCliente };

export function SaldoCliente({ empresaId, clienteId, podeAjustar, onMudou }: {
  empresaId: string; clienteId: string; podeAjustar: boolean; onMudou?: () => void;
}) {
  const { C } = useTema();
  const [creditos, setCreditos] = useState<CreditoCliente[] | null>(null);
  const [extrato, setExtrato] = useState<MovimentoSaldo[]>([]);
  const [erro, setErro] = useState('');
  const [versao, setVersao] = useState(0);
  const [modal, setModal] = useState<ModalAberto>(null);

  useEffect(() => {
    let vivo = true;
    setErro('');
    setCreditos(null);
    Promise.all([carregarCreditosCliente(db, clienteId), carregarExtratoCliente(db, empresaId, clienteId)])
      .then(([c, e]) => { if (vivo) { setCreditos(c); setExtrato(e); } })
      .catch(e => { if (vivo) { setCreditos([]); setErro(mensagemErroBanco(e as { message?: string }, 'carregar o saldo')); } });
    return () => { vivo = false; };
  }, [empresaId, clienteId, versao]);

  const validos = (creditos ?? []).filter(c => !c.vencido && c.restante > 0);
  const disponivel = Math.round(validos.reduce((s, c) => s + c.restante, 0) * 100) / 100;
  const vencePrimeiro = validos.filter(c => c.expira_em).sort((a, b) => a.expira_em!.localeCompare(b.expira_em!))[0];
  const porCredito = new Map((creditos ?? []).map(c => [c.credito_id, c]));
  const gravou = () => { setModal(null); setVersao(v => v + 1); onMudou?.(); };

  return (
    <Painel>
      <TituloPainel titulo="Saldo" acao={<Atalho icone={Plus} texto="Adicionar" onPress={() => setModal('adicionar')} />} />
      {creditos === null ? (
        <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 8 }}><Sk w={130} h={28} r={8} /><Sk w="60%" h={12} /></View>
      ) : erro ? (
        <View style={{ paddingHorizontal: 16, paddingBottom: 16 }}><Erro texto={erro} aoTentar={() => setVersao(v => v + 1)} /></View>
      ) : (
        <>
          <View style={{ paddingHorizontal: 16, paddingBottom: 14 }}>
            <SecretText style={{ fontFamily: F.forte, fontSize: 26, letterSpacing: -0.6, color: disponivel > 0 ? C.greenTexto : C.text }}>{formatarMoeda(disponivel)}</SecretText>
            {vencePrimeiro && (
              <Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}>Vence em {dataBR(vencePrimeiro.expira_em!)}: {formatarMoeda(vencePrimeiro.restante)}</Text>
            )}
            {extrato.length === 0 && <Text style={{ fontFamily: F.normal, fontSize: 14, color: C.text3 }}>Sem saldo.</Text>}
          </View>
          {extrato.map(m => {
            const credito = m.tipo === 'credito' ? porCredito.get(m.id) : undefined;
            const positivo = m.tipo === 'credito';
            const detalhes = [
              dataBR(dataMovimento(m)),
              m.observacao,
              credito?.vencido && credito.restante > 0 ? 'vencido' : null,
              credito?.expira_em && !credito.vencido ? `vale até ${dataBR(credito.expira_em)}` : null,
            ].filter(Boolean).join(', ');
            return (
              <Linha key={m.id} titulo={tituloMovimento(m)} apoio={detalhes}
                depois={<SecretText style={{ fontFamily: F.semi, fontSize: 14.5, color: positivo ? C.greenTexto : C.text2 }}>
                  {`${positivo ? '+' : '−'} ${formatarMoeda(m.valor)}`}
                </SecretText>}>
                {podeAjustar && credito && credito.restante > 0 && <Atalho texto="Devolver ou corrigir" onPress={() => setModal({ ajustar: credito })} />}
              </Linha>
            );
          })}
        </>
      )}

      {modal === 'adicionar' && (
        <ModalAdicionar empresaId={empresaId} clienteId={clienteId} onFechar={() => setModal(null)} onGravou={gravou}/>
      )}
      {modal && modal !== 'adicionar' && (
        <ModalAjustar empresaId={empresaId} clienteId={clienteId} credito={modal.ajustar} onFechar={() => setModal(null)} onGravou={gravou}/>
      )}
    </Painel>
  );
}

function ModalAdicionar({ empresaId, clienteId, onFechar, onGravou }: {
  empresaId: string; clienteId: string; onFechar: () => void; onGravou: () => void;
}) {
  const { C } = useTema();
  const [valor, setValor] = useState('');
  const [metodo, setMetodo] = useState<MetodoCredito | null>(null);
  const [naoExpira, setNaoExpira] = useState(true);
  const [dias, setDias] = useState('90');
  const [obs, setObs] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    carregarValidadePadraoEmpresa(db, empresaId)
      .then(d => { if (d != null) { setNaoExpira(false); setDias(String(d)); } })
      .catch(() => {});
  }, [empresaId]);

  async function salvar() {
    const v = parseValorBR(valor);
    const msg = validarCredito(v);
    if (msg) { setErro(msg); return; }
    const d = Number(dias);
    if (!naoExpira && (!Number.isInteger(d) || d < 1)) { setErro(MSG_VALIDADE_INVALIDA); return; }
    setSalvando(true); setErro('');
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Sessão expirada. Entre de novo.');
      const payload = buildCreditoSaldoInsert({
        empresaId, clienteId, valor: v, metodo, validadeDias: naoExpira ? null : d, observacao: obs, userId: user.id,
      }, new Date().toISOString());
      if (!payload) throw new Error('Informe o valor pago.');
      await lancarCredito(db, payload);
      onGravou();
    } catch (e) {
      setErro(mensagemErroBanco(e as { message?: string }, 'adicionar o saldo'));
      setSalvando(false);
    }
  }

  return (
    <Folha titulo="Adicionar saldo" aoFechar={onFechar} pe={<Botao cheio texto={salvando ? 'Salvando' : 'Adicionar'} onPress={salvar} disabled={salvando} />}>
      <Campo titulo="Valor pago (R$)"><CampoTexto accessibilityLabel="Valor pago" value={valor} onChangeText={setValor} keyboardType="decimal-pad" placeholder="0,00" /></Campo>
      <Campo titulo="Como foi pago">
        <Opcoes rotulo="Forma de pagamento" opcoes={METODOS.map(m => ({ valor: m.key, rotulo: m.label }))} marcada={m => metodo === m}
          aoEscolher={m => setMetodo(metodo === m ? null : m as MetodoCredito)} />
      </Campo>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}>
        <Text style={{ fontFamily: F.medio, fontSize: 15, color: C.text, flex: 1 }}>Não expira</Text>
        <Interruptor rotulo="Não expira" valor={naoExpira} aoMudar={setNaoExpira} />
      </View>
      {!naoExpira && <Campo titulo="Validade (dias)"><CampoTexto accessibilityLabel="Validade em dias" value={dias} onChangeText={t => setDias(t.replace(/\D/g, ''))} keyboardType="number-pad" /></Campo>}
      <Campo titulo="Observação (opcional)"><CampoTexto accessibilityLabel="Observação" value={obs} onChangeText={setObs} /></Campo>
      {!!erro && <Erro texto={erro} />}
    </Folha>
  );
}

function ModalAjustar({ empresaId, clienteId, credito, onFechar, onGravou }: {
  empresaId: string; clienteId: string; credito: CreditoCliente; onFechar: () => void; onGravou: () => void;
}) {
  const { C } = useTema();
  const [valor, setValor] = useState(credito.restante.toFixed(2).replace('.', ','));
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    const v = parseValorBR(valor);
    if (!(v > 0)) { setErro('Informe o valor.'); return; }
    if (v > credito.restante + 0.005) { setErro(MSG_AJUSTE_ACIMA); return; }
    if (!motivo.trim()) { setErro('Informe o motivo.'); return; }
    setSalvando(true); setErro('');
    try {
      await lancarAjuste(db, buildAjusteSaldoInsert({ empresaId, clienteId, creditoId: credito.credito_id, valor: v, observacao: motivo }));
      onGravou();
    } catch (e) {
      setErro(mensagemErroBanco(e as { message?: string }, 'corrigir o saldo'));
      setSalvando(false);
    }
  }

  return (
    <Folha titulo="Devolver ou corrigir" aoFechar={onFechar} pe={<Botao cheio texto={salvando ? 'Salvando' : 'Confirmar'} onPress={salvar} disabled={salvando} />}>
      <Text style={{ fontFamily: F.normal, fontSize: 14.5, lineHeight: 21, color: C.text2 }}>
        Resta {formatarMoeda(credito.restante)} deste crédito. O valor sai do saldo e do faturamento de hoje. A devolução do dinheiro à cliente é feita por fora.
      </Text>
      <Campo titulo="Valor (R$)"><CampoTexto accessibilityLabel="Valor" value={valor} onChangeText={setValor} keyboardType="decimal-pad" /></Campo>
      <Campo titulo="Motivo"><CampoTexto accessibilityLabel="Motivo" value={motivo} onChangeText={setMotivo} placeholder="Ex.: devolvido em dinheiro" /></Campo>
      {!!erro && <Erro texto={erro} />}
    </Folha>
  );
}
