import { View, ActivityIndicator } from 'react-native';
import { CalendarDays, LayoutDashboard, MoreHorizontal, Receipt, Users } from 'lucide-react-native';
import { Tabs, useSegments } from 'expo-router';
import { BannerConvites } from '@/components/BannerConvites';
import { useTemaGlobal } from '@/lib/tema';
import { BarraAbas, type Aba } from '@/components/BarraAbas';
import { useBadgesMenu } from '@/hooks/useNotificacoes';
import { SemAcesso } from '@/components/SemAcesso';
import { usePermissoes } from '@/lib/permissions';
import { permissaoDaRota } from '@shared/permissoes';

/** A aba que fica acesa nas telas que não são aba: a da área a que a tela pertence. */
function donaDaRota(rota: string): string {
  if (rota === 'agendamento/[id]' || rota === 'novo-agendamento') return 'agenda';
  if (rota === 'novo-cliente' || rota.startsWith('cliente/')) return 'clientes';
  return 'mais';
}

export default function EmpresaLayout() {
  const { C } = useTemaGlobal();
  const { sino, comandas } = useBadgesMenu();
  const { pode, permissoesCarregadas, permissoesErro } = usePermissoes();
  // Guarda por rota, com o mesmo mapa do `exigirAcesso` do web: protege também o deep link.
  const segments = useSegments();
  const acesso = permissaoDaRota(segments);
  // Permissões ainda chegando: a tela protegida espera (nunca abre nem expulsa antes da hora).
  // Com erro, o _layout raiz já cobre tudo com "Tentar de novo".
  const esperando = !!acesso && !permissoesCarregadas && !permissoesErro;
  const semAcesso = !!acesso && permissoesCarregadas && !pode(acesso);

  // As mesmas cinco do web no celular. Financeiro fica em "Mais", com o resto do Caixa.
  const abas: Aba[] = [
    { rota: 'dashboard', nome: 'Início', icone: LayoutDashboard },
    { rota: 'agenda', nome: 'Agenda', icone: CalendarDays, ponto: !!sino },
    ...(pode('comanda.fechar') ? [{ rota: 'nova-comanda', nome: 'Comanda', icone: Receipt, ponto: !!comandas }] : []),
    { rota: 'clientes', nome: 'Clientes', icone: Users },
    { rota: 'mais', nome: 'Mais', icone: MoreHorizontal },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
    <Tabs screenOptions={{ headerShown: false }} tabBar={p => <BarraAbas {...p} abas={abas} dona={donaDaRota} />}>
      {abas.map(a => <Tabs.Screen key={a.rota} name={a.rota} options={{ title: a.nome }} />)}
      {!abas.some(a => a.rota === 'nova-comanda') && <Tabs.Screen name="nova-comanda" options={{ href: null }} />}
      {/* Rotas que não são aba: sem isto o expo-router as exibe como abas */}
      {[
        'agendamento/[id]', 'cliente/[id]', 'cliente/[id]/anamnese', 'cliente/[id]/editar',
        'comissoes', 'configuracoes', 'convidar-profissional',
        'editar-pacote/[id]', 'editar-produto/[id]', 'editar-profissional/[id]', 'editar-servico/[id]',
        'equipe', 'estoque', 'financeiro', 'notificacoes', 'nova-despesa', 'nova-retirada',
        'novo-agendamento', 'novo-cliente', 'novo-pacote', 'novo-produto', 'novo-servico', 'observacoes-servicos',
        'pacotes', 'relatorios', 'servicos', 'vendas',
      ].map((name) => (
        <Tabs.Screen key={name} name={name} options={{ href: null }} />
      ))}
    </Tabs>
    <BannerConvites />
    {esperando && (
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={C.primaryTexto} />
      </View>
    )}
    {semAcesso && <SemAcesso />}
    </View>
  );
}
