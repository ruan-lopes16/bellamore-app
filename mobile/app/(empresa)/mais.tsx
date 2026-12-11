/**
 * Menu "Mais" do app (redesign Fichário, 2026-12): faixa roxa no topo e os mesmos setores do menu
 * do computador (Atendimento, Caixa, Gestão), com contadores de pendência; Ajustes sem título, com
 * "Sair" no fim. Cada item segue a mesma chave de permissão da rota.
 */
import type { ReactNode } from 'react';
import { View, Text, TouchableOpacity, ScrollView, Alert } from 'react-native';
import { router } from 'expo-router';
import {
  Tag, Users, Percent, Settings, LogOut,
  ChevronRight, Package, BarChart2, Bell, ShoppingCart, Receipt,
} from 'lucide-react-native';

import { useAuthStore } from '@/stores/authStore';
import { usePermissoes } from '@/lib/permissions';
import { SeletorEmpresa } from '@/components/SeletorEmpresa';
import { useBadgesMenu } from '@/hooks/useNotificacoes';
import { comTemaDoUsuario, useTema } from '@/lib/tema';
import { CabecalhoTela, FaixaTopo } from '@/components/CabecalhoTela';

type Item = { chave: string; icone: (cor: string) => ReactNode; rotulo: string; onPress: () => void; contador?: { n: number; cor: string } | null; perigo?: boolean };

/** Contador pequeno, igual ao do menu web: rosa pede ação, âmbar pede atenção. */
function Contador({ n, cor, max = 99 }: { n: number; cor: string; max?: number }) {
  return (
    <View style={{ minWidth: 20, height: 20, borderRadius: 6, backgroundColor: cor, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
      <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 11, color: '#fff' }}>{n > max ? `${max}+` : n}</Text>
    </View>
  );
}

function Grupo({ titulo, itens }: { titulo?: string; itens: Item[] }) {
  const { C } = useTema();
  if (itens.length === 0) return null;
  return (
    <View style={{ marginHorizontal: 16, marginBottom: 14 }}>
      {titulo ? (
        <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.text3, marginLeft: 4, marginBottom: 6 }}>{titulo}</Text>
      ) : null}
      <View style={{ backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 10, overflow: 'hidden' }}>
        {itens.map((it, i) => {
          const cor = it.perigo ? C.rose : C.primaryTexto;
          return (
            <TouchableOpacity key={it.chave} onPress={it.onPress} accessibilityRole="button" accessibilityLabel={it.rotulo}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingVertical: 11, paddingHorizontal: 16, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: C.border }}>
              {it.icone(cor)}
              <Text style={{ flex: 1, fontFamily: 'PlusJakartaSans_500Medium', fontSize: 14, color: it.perigo ? C.rose : C.text }}>{it.rotulo}</Text>
              {it.contador && it.contador.n > 0
                ? <Contador n={it.contador.n} cor={it.contador.cor} max={it.chave === 'notificacoes' ? 9 : 99} />
                : !it.perigo && <ChevronRight size={16} color={C.text4} strokeWidth={2} />}
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

function Mais() {
  const { C } = useTema();
  const { empresaAtiva, sair } = useAuthStore();
  const { pode } = usePermissoes();

  // Sino e badges Comissões/Comanda pela regra única da Sidebar web (`badgesDoMenu`): comissões
  // todas com `comissoes.ver_todas` (senão as próprias); comandas com `comanda.fechar`, só as
  // próprias sem `agenda.gerenciar_outras`. Erro na 1ª carga (isError) → sem número, nunca um falso.
  const { sino, comissoes: pendentes, comandas: comandasAbertas } = useBadgesMenu();

  function confirmarSaida() {
    Alert.alert('Sair', 'Deseja encerrar a sessão?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Sair', style: 'destructive', onPress: sair },
    ]);
  }

  const ir = (rota: string) => () => router.push(rota as any);
  const ic = (I: typeof Tag) => (cor: string) => <I size={18} color={cor} strokeWidth={1.8} />;
  const so = (cond: boolean, it: Item): Item[] => (cond ? [it] : []);

  // Comanda fica aqui porque a barra de baixo do app não tem a aba Comanda.
  const atendimento: Item[] = [
    ...so(pode('comanda.fechar'), { chave: 'comanda', icone: ic(Receipt), rotulo: 'Comanda', onPress: ir('/(empresa)/nova-comanda'), contador: { n: comandasAbertas ?? 0, cor: C.rose } }),
  ];
  // Financeiro é aba da barra de baixo; aqui ficam os outros itens do Caixa.
  const caixa: Item[] = [
    ...so(pode('vendas.acessar'), { chave: 'vendas', icone: ic(ShoppingCart), rotulo: 'Vendas', onPress: ir('/(empresa)/vendas') }),
    ...so(pode('comissoes.ver_todas'), { chave: 'comissoes', icone: ic(Percent), rotulo: 'Comissões', onPress: ir('/(empresa)/comissoes'), contador: { n: pendentes ?? 0, cor: C.amber } }),
    ...so(pode('financeiro.ver'), { chave: 'relatorios', icone: ic(BarChart2), rotulo: 'Relatórios', onPress: ir('/(empresa)/relatorios') }),
  ];
  // Serviços e pacotes são sempre visíveis; os demais itens seguem as chaves de permissão.
  const gestao: Item[] = [
    ...so(pode('equipe.gerenciar'), { chave: 'equipe', icone: ic(Users), rotulo: 'Equipe', onPress: ir('/(empresa)/equipe') }),
    { chave: 'servicos', icone: ic(Tag), rotulo: 'Serviços e pacotes', onPress: ir('/(empresa)/servicos') },
    ...so(pode('estoque.acessar'), { chave: 'estoque', icone: ic(Package), rotulo: 'Estoque', onPress: ir('/(empresa)/estoque') }),
  ];
  const ajustes: Item[] = [
    { chave: 'notificacoes', icone: ic(Bell), rotulo: 'Notificações', onPress: ir('/(empresa)/notificacoes'), contador: { n: sino ?? 0, cor: C.rose } },
    { chave: 'configuracoes', icone: ic(Settings), rotulo: 'Configurações', onPress: ir('/(empresa)/configuracoes') },
    { chave: 'sair', icone: ic(LogOut), rotulo: 'Sair', onPress: confirmarSaida, perigo: true },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 100 }}>
        <FaixaTopo marginBottom={16}>
          <CabecalhoTela rotulo={empresaAtiva?.nome} titulo="Mais" semOlho />
        </FaixaTopo>

        {/* ── Trocar empresa (só com 2+ vínculos) ── */}
        <SeletorEmpresa style={{ marginHorizontal: 16, marginBottom: 14 }} />

        <Grupo titulo="Atendimento" itens={atendimento} />
        <Grupo titulo="Caixa" itens={caixa} />
        <Grupo titulo="Gestão" itens={gestao} />
        <Grupo itens={ajustes} />

        <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text4, textAlign: 'center', marginTop: 18 }}>
          versão 0.1.0
        </Text>
      </ScrollView>
    </View>
  );
}

export default comTemaDoUsuario(Mais);
