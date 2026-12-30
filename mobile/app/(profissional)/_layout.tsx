import { View } from 'react-native';
import { CalendarDays, LayoutDashboard, Package, Percent, Settings, Tag } from 'lucide-react-native';
import { Tabs } from 'expo-router';
import { BannerConvites } from '@/components/BannerConvites';
import { useTemaGlobal } from '@/lib/tema';
import { BarraAbas, type Aba } from '@/components/BarraAbas';

const ABAS: Aba[] = [
  { rota: 'inicio', nome: 'Início', icone: LayoutDashboard },
  { rota: 'agenda', nome: 'Agenda', icone: CalendarDays },
  { rota: 'servicos', nome: 'Serviços', icone: Tag },
  { rota: 'pacotes', nome: 'Pacotes', icone: Package },
  { rota: 'comissoes', nome: 'Comissões', icone: Percent },
  { rota: 'configuracoes', nome: 'Ajustes', icone: Settings },
];
/** Detalhe e formulário acendem Agenda; os avisos, abertos pelo sino, acendem Início. */
const donaDaRota = (rota: string) => (rota === 'notificacoes' ? 'inicio' : 'agenda');

export default function ProfissionalLayout() {
  const { C } = useTemaGlobal();
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
    <Tabs screenOptions={{ headerShown: false }} tabBar={p => <BarraAbas {...p} abas={ABAS} dona={donaDaRota} />}>
      {ABAS.map(a => <Tabs.Screen key={a.rota} name={a.rota} options={{ title: a.nome }} />)}
      {/* Rota que não é aba */}
      <Tabs.Screen name="agendamento/[id]" options={{ href: null }} />
      {/* Exceção à decisão de 02/10 (sem telas novas aqui): só o botão do horário vazio e o "Editar" chegam nela. */}
      <Tabs.Screen name="novo-agendamento" options={{ href: null }} />
      {/* Exceção à decisão de 02/10 pedida pelo dono (paridade de Notificações): aberta pelo sino do Início. */}
      <Tabs.Screen name="notificacoes" options={{ href: null }} />
    </Tabs>
    <BannerConvites />
    </View>
  );
}
