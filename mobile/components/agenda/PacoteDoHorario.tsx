/**
 * Pacote no agendamento: usar uma sessão de um pacote que a cliente já tem ou vender um agora.
 * A regra de quais pacotes valem fica na tela; aqui é só a escolha.
 */
import { useState } from 'react';
import { Text, View } from 'react-native';
import { Check, ChevronDown, Gift, X } from 'lucide-react-native';
import { Grupo } from '@/components/Formulario';
import { BotaoIcone, BotaoTexto, Erro, F, Nota } from '@/components/Pecas';
import { Toque } from '@/components/Toque';
import { useTema } from '@/lib/tema';
import { formatarMoeda } from '@shared/moeda';
import type { PacoteClienteOpt } from '@shared/pacotes';
import type { PacoteCatalogo } from '@shared/pacotes-consultas';
import { chaveDiaBRT, rotuloDataBR } from '@shared/periodos';

const SESSOES_NA_LISTA = 8;

/** Data de uma sessão; nunca lança em data inválida. */
function dataDaSessao(iso: string | null): string {
  return iso && !Number.isNaN(Date.parse(iso)) ? rotuloDataBR(chaveDiaBRT(iso)) : 'Sem data';
}

/** As sessões do pacote escolhido: quantas foram, quantas faltam e a lista. */
function SessoesDoPacote({ p }: { p: PacoteClienteOpt }) {
  const { C } = useTema();
  const [aberta, setAberta] = useState(false);
  const feitas = `${p.usadas}${p.total != null ? ` de ${p.total}` : ''} ${p.usadas === 1 ? 'sessão feita' : 'sessões feitas'}`;
  const faltam = p.restantes != null ? `${p.restantes} ${p.restantes === 1 ? 'pendente' : 'pendentes'}` : '';
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: C.linha, paddingTop: 10, gap: 6 }}>
      <Toque onPress={() => setAberta(v => !v)} disabled={p.sessoes.length === 0} accessibilityRole="button" accessibilityState={{ expanded: aberta }}
        style={{ minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={{ flex: 1, fontFamily: F.medio, fontSize: 13.5, color: C.text2 }}>{p.sessoes.length === 0 ? 'Nenhuma sessão feita ainda.' : [feitas, faltam].filter(Boolean).join(', ')}</Text>
        {p.sessoes.length > 0 && <View style={{ transform: [{ rotate: aberta ? '180deg' : '0deg' }] }}><ChevronDown size={17} color={C.text3} strokeWidth={2} /></View>}
      </Toque>
      {aberta && p.sessoes.slice(0, SESSOES_NA_LISTA).map(s => (
        <View key={s.id} style={{ flexDirection: 'row', gap: 10 }}>
          <Text numberOfLines={1} style={{ flex: 1, fontFamily: F.medio, fontSize: 13.5, color: C.text2 }}>{s.servico ?? 'Sessão'}</Text>
          <Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}>{dataDaSessao(s.data)}, {s.viaAg ? 'agendada' : 'avulsa'}</Text>
        </View>
      ))}
      {aberta && p.sessoes.length > SESSOES_NA_LISTA && <Text style={{ fontFamily: F.normal, fontSize: 13, color: C.text3 }}>E mais {p.sessoes.length - SESSOES_NA_LISTA}.</Text>}
    </View>
  );
}

export function PacoteDoHorario({ opcoes, escolhido, aoEscolher, vendidoAgora, aoTirar, aviso, erro, aoTentar, catalogo, aoVender, travado }: {
  opcoes: PacoteClienteOpt[]; escolhido: PacoteClienteOpt | undefined; aoEscolher: (p: PacoteClienteOpt) => void;
  /** Nome do pacote vendido agora que não entra na lista (combo): fica vinculado mesmo assim. */
  vendidoAgora: string | null; aoTirar: () => void;
  aviso: string; erro: string; aoTentar: () => void;
  /** Pacotes à venda. Vazio quando já há um pacote escolhido ou a pessoa não pode vender. */
  catalogo: PacoteCatalogo[]; aoVender: (p: PacoteCatalogo) => void; travado: boolean;
}) {
  const { C } = useTema();
  const [vendendo, setVendendo] = useState(false);
  return (
    <Grupo titulo="Pacote" apoio={opcoes.length > 0 ? 'Usar um pacote consome 1 sessão dele.' : undefined}>
      {opcoes.length > 0 && (
        <View style={{ gap: 8 }}>
          {opcoes.map(p => {
            const on = escolhido?.id === p.id;
            return (
              <View key={p.id} style={{ borderWidth: 1, borderColor: on ? C.accent : C.border, borderRadius: 13, backgroundColor: on ? C.primarySoft : C.bg, paddingHorizontal: 13, paddingBottom: on ? 10 : 0 }}>
                <Toque onPress={() => aoEscolher(p)} disabled={travado} accessibilityRole="checkbox" accessibilityState={{ checked: on, disabled: travado }}
                  style={{ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Gift size={18} color={on ? C.primaryTexto : C.text3} strokeWidth={2} />
                  <View style={{ flex: 1, minWidth: 0, paddingVertical: 8 }}>
                    <Text style={{ fontFamily: F.semi, fontSize: 15, color: on ? C.primaryTexto : C.text }}>{p.nome}</Text>
                    <Text style={{ fontFamily: F.normal, fontSize: 13.5, color: on ? C.text2 : C.text3 }}>{p.saldoTexto}</Text>
                  </View>
                  {on && <Check size={18} color={C.primaryTexto} strokeWidth={2.4} />}
                </Toque>
                {on && <SessoesDoPacote p={p} />}
              </View>
            );
          })}
        </View>
      )}
      {vendidoAgora && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 13, paddingLeft: 13, paddingRight: 4, minHeight: 50, backgroundColor: C.greenSoft }}>
          <Text style={{ flex: 1, fontFamily: F.semi, fontSize: 14, color: C.greenTexto }}>Pacote vendido agora: {vendidoAgora}</Text>
          {!travado && <BotaoIcone icone={X} rotulo="Não usar pacote neste atendimento" onPress={aoTirar} />}
        </View>
      )}
      {!!aviso && <Nota tom="ambar" texto={aviso} />}
      {!!erro && <Erro texto={erro} aoTentar={aoTentar} />}
      {catalogo.length > 0 && (
        <View style={{ gap: 8 }}>
          {!vendendo ? <BotaoTexto texto="Vender um pacote agora" disabled={travado} onPress={() => setVendendo(true)} /> : (
            <>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {catalogo.map(p => (
                  <Toque key={p.id} disabled={travado} onPress={() => aoVender(p)} accessibilityRole="button" accessibilityLabel={`Vender ${p.nome}, ${formatarMoeda(p.preco)}`}
                    style={{ minHeight: 44, borderWidth: 1, borderColor: C.border, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 7, justifyContent: 'center', backgroundColor: C.bg }}>
                    <Text style={{ fontFamily: F.semi, fontSize: 14, color: C.text }}>{p.nome}</Text>
                    <Text style={{ fontFamily: F.normal, fontSize: 13, color: C.text3 }}>{formatarMoeda(p.preco)}</Text>
                  </Toque>
                ))}
              </View>
              <Text style={{ fontFamily: F.normal, fontSize: 13.5, lineHeight: 19, color: C.text3 }}>A venda abre com "Cobrar na comanda": o valor entra ao fechar a comanda.</Text>
            </>
          )}
        </View>
      )}
    </Grupo>
  );
}
