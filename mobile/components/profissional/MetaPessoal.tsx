/**
 * @file MetaPessoal.tsx
 * Minha meta do mês: a barra de progresso e a folha para definir, mudar ou tirar a meta. É pessoal,
 * separada da meta do estúdio; `useDefinirMetaPessoal` já grava só na empresa ativa (migration 079).
 */
import { useState } from 'react';
import { Text, View } from 'react-native';
import { progressoMetaPessoal } from '@shared/dashboard-profissional';
import { mensagemErroBanco } from '@shared/erros';
import { formatMoeda, maskMoeda, parseMoeda } from '@shared/mascaras';
import { formatarMoeda } from '@shared/moeda';
import { Entrada } from '@/components/Formulario';
import { Gaveta } from '@/components/Gaveta';
import { Atalho, Botao, Erro, F } from '@/components/Pecas';
import { SecretText } from '@/components/Secret';
import { useDefinirMetaPessoal } from '@/hooks/useProfissional';
import { useTema } from '@/lib/tema';

function EditarMeta({ meta, fechar }: { meta: number | null; fechar: () => void }) {
  const definirMeta = useDefinirMetaPessoal();
  const [valor, setValor] = useState(meta ? formatMoeda(meta) : '');
  const [erro, setErro] = useState('');
  async function salvar(novo: number | null) {
    setErro('');
    try { await definirMeta.mutateAsync(novo); fechar(); } catch (e) { setErro(mensagemErroBanco(e as Error, 'salvar a meta')); }
  }
  const numero = parseMoeda(valor);
  return (
    <Gaveta titulo="Minha meta do mês" apoio="Só você define e vê a sua meta." aoFechar={fechar}
      pe={<View style={{ flexDirection: 'row', gap: 10 }}>
        {meta !== null && <Botao texto="Tirar a meta" onPress={() => void salvar(null)} disabled={definirMeta.isPending} />}
        <Botao flex={1} cheio texto={definirMeta.isPending ? 'Salvando…' : 'Salvar meta'} onPress={() => void salvar(numero)} disabled={definirMeta.isPending || numero <= 0} />
      </View>}>
      <Entrada titulo="Quanto quer faturar no mês (R$)" value={valor} onChangeText={v => setValor(maskMoeda(v))} placeholder="0,00" keyboardType="number-pad" autoFocus />
      {!!erro && <Erro texto={erro} />}
    </Gaveta>
  );
}

export function MetaPessoal({ meta, faturado }: { meta: number | null; faturado: number }) {
  const { C } = useTema();
  const [editando, setEditando] = useState(false);
  const p = progressoMetaPessoal(faturado, meta);
  const batida = p.temMeta && p.percentual >= 100;
  return (
    <View style={{ gap: 7 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <Text style={{ flex: 1, fontFamily: F.semi, fontSize: 13.5, color: C.text2 }}>
          Minha meta do mês{p.temMeta && <>, <SecretText style={{ fontFamily: F.semi, fontSize: 13.5, color: C.text2 }}>{formatarMoeda(meta!)}</SecretText></>}
        </Text>
        <Atalho texto={p.temMeta ? 'Mudar' : 'Definir meta'} onPress={() => setEditando(true)} />
      </View>
      {p.temMeta ? (
        <>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: C.trilho, overflow: 'hidden' }}>
            <View style={{ height: 8, borderRadius: 4, width: `${p.percentual}%`, backgroundColor: batida ? C.green : C.accent }} />
          </View>
          <Text style={{ fontFamily: batida ? F.semi : F.normal, fontSize: 13, color: batida ? C.greenTexto : C.text3 }}>
            {batida ? 'Meta atingida!' : <>{p.percentual}% concluído, faltam <SecretText style={{ fontFamily: F.semi, fontSize: 13, color: C.text2 }}>{formatarMoeda(p.restante)}</SecretText></>}
          </Text>
        </>
      ) : <Text style={{ fontFamily: F.normal, fontSize: 13, lineHeight: 18, color: C.text3 }}>Com uma meta, você acompanha aqui quanto falta no mês.</Text>}
      {editando && <EditarMeta meta={meta} fechar={() => setEditando(false)} />}
    </View>
  );
}
