import { useState } from 'react';
import { View, Text, TextInput } from 'react-native';
import { DURACOES_PADRAO } from '@shared/servicos';
import { formatarDuracao } from '@shared/dominio';
import { F, Opcoes } from '@/components/Pecas';
import { useTema } from '@/lib/tema';


/**
 * Duração do serviço: atalhos de `DURACOES_PADRAO` mais "Personalizada" em horas e minutos
 * (mesma regra do web: minutos limitados a 59, total só muda quando > 0).
 */
export function DuracaoSeletor({ duracao, onChange }: { duracao: number; onChange: (min: number) => void }) {
  const { C } = useTema();
  const [personal, setPersonal] = useState(!DURACOES_PADRAO.includes(duracao));
  const [horas, setHoras] = useState(String(Math.floor(duracao / 60)));
  const [minutos, setMinutos] = useState(String(duracao % 60));

  function escolher(valor: number) {
    setPersonal(false);
    setHoras(String(Math.floor(valor / 60)));
    setMinutos(String(valor % 60));
    onChange(valor);
  }

  function aoMudarHoras(txt: string) {
    const limpo = txt.replace(/\D/g, '').slice(0, 2);
    setHoras(limpo);
    const total = (parseInt(limpo, 10) || 0) * 60 + Math.min(parseInt(minutos, 10) || 0, 59);
    if (total > 0) onChange(total);
  }

  function aoMudarMinutos(txt: string) {
    const limpo = txt.replace(/\D/g, '').slice(0, 2);
    setMinutos(limpo);
    const total = (parseInt(horas, 10) || 0) * 60 + Math.min(parseInt(limpo, 10) || 0, 59);
    if (total > 0) onChange(total);
  }

  const campo = {
    width: 62, minHeight: 46, borderRadius: 11, borderWidth: 1, borderColor: C.border,
    backgroundColor: C.bg, textAlign: 'center' as const, fontFamily: F.semi, fontSize: 16, color: C.text,
  };
  const unidade = { fontFamily: F.medio, fontSize: 14, color: C.text3 };

  return (
    <View style={{ gap: 12 }}>
      <Opcoes rotulo="Duração do serviço" marcada={o => (o === 'personalizada' ? personal : !personal && duracao === Number(o))}
        aoEscolher={o => (o === 'personalizada' ? setPersonal(true) : escolher(Number(o)))}
        opcoes={[...DURACOES_PADRAO.map(d => ({ valor: String(d), rotulo: formatarDuracao(d) })), { valor: 'personalizada', rotulo: 'Personalizada' }]} />
      {personal && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
          <TextInput value={horas} onChangeText={aoMudarHoras} onBlur={() => { if (horas === '') setHoras('0'); }}
            keyboardType="number-pad" placeholder="0" placeholderTextColor={C.text4} accessibilityLabel="Horas" style={campo} />
          <Text style={unidade}>h</Text>
          <TextInput value={minutos} onChangeText={aoMudarMinutos} keyboardType="number-pad" placeholder="0" placeholderTextColor={C.text4} accessibilityLabel="Minutos" style={campo}
            onBlur={() => {
              const m = parseInt(minutos, 10);
              setMinutos(Number.isNaN(m) ? '0' : String(Math.min(Math.max(m, 0), 59)));
            }} />
          <Text style={unidade}>min</Text>
          <Text accessibilityLiveRegion="polite" style={{ flex: 1, textAlign: 'right', fontFamily: F.semi, fontSize: 14, color: C.text2 }}>{formatarDuracao(duracao)}</Text>
        </View>
      )}
    </View>
  );
}
