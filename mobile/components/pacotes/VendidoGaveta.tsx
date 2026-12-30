/**
 * Pacote de uma cliente: quanto falta usar, validade, cobrança, sessões e as ações que a pessoa pode
 * fazer (marcar combo como utilizado, excluir, agendar). Validade e valor não mudam aqui.
 */
import { Text, View } from 'react-native';
import { CalendarPlus, CheckCircle2, Trash2 } from 'lucide-react-native';
import { Gaveta } from '@/components/Gaveta';
import { Botao, F, Nota } from '@/components/Pecas';
import { SecretText } from '@/components/Secret';
import { GerenciarSessoes } from '@/components/pacotes/GerenciarSessoes';
import { SelosVendido, fmtData } from '@/components/pacotes/pecas';
import type { PacoteVendido } from '@/hooks/usePacotes';
import { useTema } from '@/lib/tema';
import { formatarMoeda } from '@shared/moeda';
import { estaACobrar, resumoSaldoPacote } from '@shared/pacotes';
import { textoItens } from '@shared/pacotes-cartao';

export function VendidoGaveta({ v, empresaId, acoes, marcando, onMarcarCombo, onExcluir, onAgendar, onMudou, onClose }: {
  v: PacoteVendido;
  empresaId: string;
  acoes: { excluir: boolean; marcarCombo: boolean; gerenciarSessoes: boolean; lancarAvulsa: boolean; vincularDeOutras: boolean };
  marcando: boolean;
  onMarcarCombo: () => void;
  onExcluir: () => void;
  onAgendar: () => void;
  /** Uma sessão mudou: a lista recarrega, com a gaveta aberta. */
  onMudou: () => void;
  onClose: () => void;
}) {
  const { C } = useTema();
  const aCobrar = estaACobrar(v);
  const ativo = v.statusExibido === 'ativo';
  const dados: { titulo: string; valor: string; sigiloso?: boolean }[] = [
    { titulo: 'Entram', valor: textoItens(v.pacote.servicos) },
    ...(v.pacote.controla_sessoes ? [{ titulo: 'Saldo', valor: resumoSaldoPacote(v.pacote.servicos, v.usadas).texto }] : []),
    { titulo: 'Vendido em', valor: v.data_inicio ? fmtData(v.data_inicio) : '—' },
    { titulo: 'Válido até', valor: fmtData(v.data_validade) },
    { titulo: aCobrar ? 'Valor a cobrar' : 'Valor pago', valor: v.valor_pago != null ? formatarMoeda(v.valor_pago) : '—', sigiloso: true },
    ...(v.observacao ? [{ titulo: 'Observação', valor: v.observacao }] : []),
  ];
  const texto = { flex: 1, fontFamily: F.semi, fontSize: 14.5, lineHeight: 20, color: C.text, textAlign: 'right' } as const;
  return (
    <Gaveta titulo={v.cliente.nome} apoio={v.pacote.nome} aoFechar={onClose}
      pe={
        <>
          {ativo && !v.pacote.controla_sessoes && acoes.marcarCombo && (
            <Botao icone={CheckCircle2} texto={marcando ? 'Salvando…' : 'Marcar como utilizado'} onPress={onMarcarCombo} disabled={marcando} />
          )}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {acoes.excluir && <Botao perigo icone={Trash2} texto="Excluir" rotulo={`Excluir o pacote vendido de ${v.cliente.nome}`} onPress={onExcluir} />}
            {ativo && v.cliente.id
              ? <Botao flex={1} cheio icone={CalendarPlus} texto="Agendar" onPress={onAgendar} />
              : <Botao flex={1} cheio texto="Fechar" onPress={onClose} />}
          </View>
        </>
      }>
      <SelosVendido v={v} />
      <View>
        {dados.map((d, i) => (
          <View key={d.titulo} style={{ flexDirection: 'row', gap: 16, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: C.linha }}>
            <Text style={{ fontFamily: F.normal, fontSize: 14.5, lineHeight: 20, color: C.text3 }}>{d.titulo}</Text>
            {d.sigiloso ? <SecretText style={texto}>{d.valor}</SecretText> : <Text style={texto}>{d.valor}</Text>}
          </View>
        ))}
      </View>
      {aCobrar && <Nota tom="ambar" texto="Vendido com “Cobrar na comanda”. O pagamento entra quando a comanda da cliente for fechada." />}
      {v.pacote.controla_sessoes && acoes.gerenciarSessoes && (
        <GerenciarSessoes pc={v} empresaId={empresaId} podeLancarAvulsa={acoes.lancarAvulsa} vincularDeOutras={acoes.vincularDeOutras} onChanged={onMudou} />
      )}
    </Gaveta>
  );
}
