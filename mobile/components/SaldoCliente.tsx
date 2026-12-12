/**
 * Saldo da cliente na ficha (igual ao web, web/components/SaldoCliente.tsx): disponível, extrato,
 * "Adicionar saldo" (qualquer membro) e "Devolver ou corrigir" (só gestora/dona; a RLS confere).
 * Regras em `@shared/saldo-cliente`; leituras e gravações em `@shared/saldo-cliente-consultas`.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { View, Text, TouchableOpacity, TextInput, Modal, Switch, ScrollView, ActivityIndicator } from 'react-native';
import { Plus, X } from 'lucide-react-native';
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

  const txt = (size: number, color: string, peso = '400Regular') =>
    ({ fontFamily: `PlusJakartaSans_${peso}`, fontSize: size, color });

  return (
    <View style={{ backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 12, overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 6 }}>
        <Text style={txt(14.5, C.text, '600SemiBold')}>Saldo</Text>
        <TouchableOpacity onPress={() => setModal('adicionar')} accessibilityRole="button" hitSlop={8}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Plus size={13} color={C.primaryTexto} strokeWidth={2.2}/>
          <Text style={txt(12.5, C.primaryTexto, '600SemiBold')}>Adicionar saldo</Text>
        </TouchableOpacity>
      </View>
      {creditos === null ? (
        <View style={{ padding: 14 }}><ActivityIndicator color={C.primary}/></View>
      ) : erro ? (
        <View style={{ paddingHorizontal: 14, paddingBottom: 12, gap: 6 }}>
          <Text style={txt(12.5, C.redTexto)}>{erro}</Text>
          <TouchableOpacity onPress={() => setVersao(v => v + 1)} accessibilityRole="button">
            <Text style={{ ...txt(12.5, C.redTexto, '600SemiBold'), textDecorationLine: 'underline' }}>Tentar de novo</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          <View style={{ paddingHorizontal: 14, paddingBottom: 10 }}>
            <SecretText style={txt(22, C.text, '700Bold')}>{formatarMoeda(disponivel)}</SecretText>
            {vencePrimeiro && (
              <Text style={txt(12, C.text3)}>Vence em {dataBR(vencePrimeiro.expira_em!)}: {formatarMoeda(vencePrimeiro.restante)}</Text>
            )}
            {extrato.length === 0 && <Text style={txt(13, C.text4)}>Sem saldo.</Text>}
          </View>
          {extrato.map(m => {
            const credito = m.tipo === 'credito' ? porCredito.get(m.id) : undefined;
            const positivo = m.tipo === 'credito';
            const detalhes = [
              dataBR(dataMovimento(m)),
              m.observacao,
              credito?.vencido && credito.restante > 0 ? 'Vencido' : null,
              credito?.expira_em && !credito.vencido ? `vale até ${dataBR(credito.expira_em)}` : null,
            ].filter(Boolean).join(' · ');
            return (
              <View key={m.id} style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.bg }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={txt(13, C.text, '600SemiBold')}>{tituloMovimento(m)}</Text>
                  <Text style={txt(12, C.text3)}>{detalhes}</Text>
                  {podeAjustar && credito && credito.restante > 0 && (
                    <TouchableOpacity onPress={() => setModal({ ajustar: credito })} accessibilityRole="button" hitSlop={6}>
                      <Text style={{ ...txt(12, C.text2, '600SemiBold'), textDecorationLine: 'underline' }}>Devolver ou corrigir</Text>
                    </TouchableOpacity>
                  )}
                </View>
                <SecretText style={txt(13, positivo ? C.greenTexto : C.text2, '600SemiBold')}>
                  {`${positivo ? '+' : '−'} ${formatarMoeda(m.valor)}`}
                </SecretText>
              </View>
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
    </View>
  );
}

function Folha({ titulo, onFechar, children }: { titulo: string; onFechar: () => void; children: ReactNode }) {
  const { C } = useTema();
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onFechar}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' }}>
        <View style={{ backgroundColor: C.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '90%' }}>
          <ScrollView contentContainerStyle={{ padding: 20, gap: 12 }} keyboardShouldPersistTaps="handled">
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 16, color: C.text, flex: 1 }}>{titulo}</Text>
              <TouchableOpacity onPress={onFechar} accessibilityLabel="Fechar" hitSlop={8}><X size={20} color={C.text3}/></TouchableOpacity>
            </View>
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function Campo({ rotulo, ...props }: { rotulo: string } & React.ComponentProps<typeof TextInput>) {
  const { C } = useTema();
  return (
    <View style={{ gap: 4 }}>
      <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12.5, color: C.text2 }}>{rotulo}</Text>
      <TextInput placeholderTextColor={C.text4} {...props}
        style={{ height: 42, borderWidth: 1, borderColor: C.border, borderRadius: 10, paddingHorizontal: 12, fontFamily: 'PlusJakartaSans_500Medium', fontSize: 14, color: C.text, backgroundColor: C.bg }}/>
    </View>
  );
}

function Botao({ rotulo, onPress, carregando }: { rotulo: string; onPress: () => void; carregando: boolean }) {
  const { C } = useTema();
  return (
    <TouchableOpacity onPress={onPress} disabled={carregando} accessibilityRole="button"
      style={{ height: 44, borderRadius: 10, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center', opacity: carregando ? 0.6 : 1 }}>
      <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: '#FFFFFF' }}>{carregando ? 'Salvando' : rotulo}</Text>
    </TouchableOpacity>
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
    <Folha titulo="Adicionar saldo" onFechar={onFechar}>
      <Campo rotulo="Valor pago (R$)" value={valor} onChangeText={setValor} keyboardType="decimal-pad" placeholder="0,00"/>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {METODOS.map(m => {
          const ativo = metodo === m.key;
          return (
            <TouchableOpacity key={m.key} onPress={() => setMetodo(ativo ? null : m.key)} accessibilityState={{ selected: ativo }}
              style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: ativo ? C.primary : C.border, backgroundColor: ativo ? C.primary : C.bg }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: ativo ? '#FFFFFF' : C.text2 }}>{m.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Switch value={naoExpira} onValueChange={setNaoExpira} trackColor={{ true: C.primary, false: C.border }}/>
        <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.text2, flex: 1 }}>Não expira</Text>
      </View>
      {!naoExpira && <Campo rotulo="Validade (dias)" value={dias} onChangeText={t => setDias(t.replace(/\D/g, ''))} keyboardType="number-pad"/>}
      <Campo rotulo="Observação (opcional)" value={obs} onChangeText={setObs}/>
      {!!erro && <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12.5, color: C.redTexto }}>{erro}</Text>}
      <Botao rotulo="Adicionar" onPress={salvar} carregando={salvando}/>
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
    <Folha titulo="Devolver ou corrigir" onFechar={onFechar}>
      <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12.5, color: C.text3 }}>
        Resta {formatarMoeda(credito.restante)} deste crédito. O valor sai do saldo e do faturamento de hoje. A devolução do dinheiro à cliente é feita por fora.
      </Text>
      <Campo rotulo="Valor (R$)" value={valor} onChangeText={setValor} keyboardType="decimal-pad"/>
      <Campo rotulo="Motivo" value={motivo} onChangeText={setMotivo} placeholder="Ex.: devolvido em dinheiro"/>
      {!!erro && <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12.5, color: C.redTexto }}>{erro}</Text>}
      <Botao rotulo="Confirmar" onPress={salvar} carregando={salvando}/>
    </Folha>
  );
}
