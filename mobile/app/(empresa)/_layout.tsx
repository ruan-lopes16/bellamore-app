import { View, ActivityIndicator } from 'react-native';
import { Home, CalendarDays, Users, Wallet, MoreHorizontal } from 'lucide-react-native';
import { Tabs, useSegments } from 'expo-router';
import { BannerConvites } from '@/components/BannerConvites';
import { usePreferenciaTema, PALETA_ESCURA } from '@/lib/tema';
import { SemAcesso } from '@/components/SemAcesso';
import { usePermissoes } from '@/lib/permissions';
import { permissaoDaRota } from '@shared/permissoes';

export default function EmpresaLayout() {
  // Barra de abas no tema da pessoa (modo escuro); as telas não migradas seguem claras.
  const escuro = usePreferenciaTema().esquema === 'escuro';
  const { pode, permissoesCarregadas, permissoesErro } = usePermissoes();
  // Guarda por rota, com o mesmo mapa do `exigirAcesso` do web: protege também o deep link.
  const segments = useSegments();
  const acesso = permissaoDaRota(segments);
  // Permissões ainda chegando: a tela protegida espera (nunca abre nem expulsa antes da hora).
  // Com erro, o _layout raiz já cobre tudo com "Tentar de novo".
  const esperando = !!acesso && !permissoesCarregadas && !permissoesErro;
  const semAcesso = !!acesso && permissoesCarregadas && !pode(acesso);

  return (
    <View style={{ flex: 1 }}>
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: escuro ? PALETA_ESCURA.accent : '#2C1750',
        tabBarInactiveTintColor: escuro ? PALETA_ESCURA.text3 : '#685E79',
        tabBarStyle: escuro
          ? { borderTopColor: PALETA_ESCURA.border, backgroundColor: PALETA_ESCURA.surface }
          : { borderTopColor: '#f3e8ff' },
      }}
    >
      <Tabs.Screen name="dashboard"   options={{ title: 'Início',       tabBarIcon: ({ color }) => <Home color={color} size={20} /> }} />
      <Tabs.Screen name="agenda"      options={{ title: 'Agenda',       tabBarIcon: ({ color }) => <CalendarDays color={color} size={20} /> }} />
      <Tabs.Screen name="clientes"    options={{ title: 'Clientes',     tabBarIcon: ({ color }) => <Users color={color} size={20} /> }} />
      <Tabs.Screen name="financeiro"  options={{ title: 'Financeiro',   tabBarIcon: ({ color }) => <Wallet color={color} size={20} />,
        href: pode('financeiro.ver') ? undefined : null,
      }} />
      <Tabs.Screen name="mais"        options={{ title: 'Mais',         tabBarIcon: ({ color }) => <MoreHorizontal color={color} size={20} /> }} />
      {/* Rotas que não são aba: sem isto o expo-router as exibe como abas */}
      {[
        'agendamento/[id]', 'cliente/[id]', 'cliente/[id]/anamnese', 'cliente/[id]/editar',
        'comissoes', 'configuracoes', 'convidar-profissional',
        'editar-pacote/[id]', 'editar-produto/[id]', 'editar-profissional/[id]', 'editar-servico/[id]',
        'equipe', 'estoque', 'notificacoes', 'nova-comanda', 'nova-despesa', 'nova-retirada',
        'novo-agendamento', 'novo-cliente', 'novo-pacote', 'novo-produto', 'novo-servico', 'observacoes-servicos',
        'pacotes', 'relatorios', 'servicos', 'vendas',
      ].map((name) => (
        <Tabs.Screen key={name} name={name} options={{ href: null }} />
      ))}
    </Tabs>
    <BannerConvites />
    {esperando && (
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: escuro ? PALETA_ESCURA.bg : '#F4F1EE', alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={escuro ? PALETA_ESCURA.primaryTexto : '#2C1654'} />
      </View>
    )}
    {semAcesso && <SemAcesso />}
    </View>
  );
}
