/** "Meu perfil" das duas áreas: nome e telefone (vão com o Salvar da tela), e-mail, senha e sair. */
import { Text, View } from 'react-native';
import { LogOut } from 'lucide-react-native';
import { maskPhone } from '@shared/mascaras';
import { Entrada, Grupo } from '@/components/Formulario';
import { F, Linha, Painel, QuadroIcone, Retrato, TituloPainel } from '@/components/Pecas';
import { useSairDaConta } from '@/hooks/useSairDaConta';
import { useTema } from '@/lib/tema';
import { TrocarEmail } from './TrocarEmail';
import { TrocarSenha } from './TrocarSenha';

export type CamposPerfil = { nome: string; telefone: string };

export function MinhaConta({ perfil, papel, mudar }: { perfil: CamposPerfil; papel: string; mudar: (parte: Partial<CamposPerfil>) => void }) {
  const { C } = useTema();
  const sairDaConta = useSairDaConta();
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 4, paddingVertical: 4 }}>
        <Retrato nome={perfil.nome} tamanho={58} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={2} style={{ fontFamily: F.forte, fontSize: 18, letterSpacing: -0.2, color: C.text }}>{perfil.nome || 'Seu nome'}</Text>
          <Text style={{ fontFamily: F.normal, fontSize: 14, color: C.text3 }}>{papel}</Text>
        </View>
      </View>
      <Grupo titulo="Seus dados">
        <Entrada titulo="Nome" obrigatorio value={perfil.nome} onChangeText={nome => mudar({ nome })} placeholder="Seu nome completo" autoCapitalize="words" />
        <Entrada titulo="Telefone" value={perfil.telefone} onChangeText={v => mudar({ telefone: maskPhone(v) })} placeholder="(00) 00000-0000" keyboardType="phone-pad" />
      </Grupo>
      <Painel>
        <TituloPainel titulo="Acesso" />
        <TrocarEmail />
        <TrocarSenha />
        <Linha antes={<QuadroIcone icone={LogOut} tom="rosa" />} titulo={<Text style={{ fontFamily: F.semi, fontSize: 15, color: C.rose }}>Sair da conta</Text>}
          apoio="Este aparelho deixa de receber os seus avisos" onPress={sairDaConta} />
      </Painel>
    </>
  );
}
