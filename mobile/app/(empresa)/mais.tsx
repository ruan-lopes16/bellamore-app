/**
 * Menu "Mais" do app (redesign Fichário, 2026-12): faixa roxa no topo e os mesmos setores do menu
 * do computador (Atendimento, Caixa, Gestão), com contadores de pendência; Ajustes sem título, com
 * "Sair" no fim. Cada item segue a mesma chave de permissão da rota.
 */
import { ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import {
  BarChart2, Bell, ChevronRight, LogOut, Package, Percent, Receipt, Settings, ShoppingCart, Tag, Users, Wallet, type LucideIcon,
} from 'lucide-react-native';

import { F, Linha, Painel, QuadroIcone, Selo } from '@/components/Pecas';
import { useSairDaConta } from '@/hooks/useSairDaConta';
import { useAuthStore } from '@/stores/authStore';
import { usePermissoes } from '@/lib/permissions';
import { SeletorEmpresa } from '@/components/SeletorEmpresa';
import { useBadgesMenu } from '@/hooks/useNotificacoes';
import { comTemaDoUsuario, useTema } from '@/lib/tema';
import { CabecalhoTela, FaixaTopo } from '@/components/CabecalhoTela';

type Item = { chave: string; icone: LucideIcon; rotulo: string; onPress: () => void; contador?: { n: number; tom: 'rosa' | 'ambar' }; perigo?: boolean };

/** Contador igual ao do menu web: rosa pede ação, âmbar pede atenção. */
function Grupo({ titulo, itens }: { titulo?: string; itens: Item[] }) {
  const { C } = useTema();
  if (itens.length === 0) return null;
  return (
    <View style={{ gap: 8 }}>
      {titulo ? <Text accessibilityRole="header" style={{ fontFamily: F.semi, fontSize: 14, color: C.text3, marginLeft: 4 }}>{titulo}</Text> : null}
      <Painel>
        {itens.map((it, i) => {
          const max = it.chave === 'notificacoes' ? 9 : 99;
          const n = it.contador?.n ?? 0;
          return (
            <Linha key={it.chave} primeira={i === 0} onPress={it.onPress} rotulo={n > 0 ? `${it.rotulo}, ${n}` : it.rotulo}
              antes={<QuadroIcone icone={it.icone} tom={it.perigo ? 'rosa' : 'marca'} tamanho={36} />}
              titulo={<Text style={{ fontFamily: F.semi, fontSize: 15, color: it.perigo ? C.rose : C.text }}>{it.rotulo}</Text>}
              depois={it.perigo ? undefined : (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  {n > 0 && <Selo tom={it.contador!.tom} texto={n > max ? `${max}+` : String(n)} />}
                  <ChevronRight size={17} color={C.text4} strokeWidth={2} />
                </View>
              )} />
          );
        })}
      </Painel>
    </View>
  );
}

function Mais() {
  const { C } = useTema();
  const { empresaAtiva } = useAuthStore();
  const sairDaConta = useSairDaConta();
  const { pode } = usePermissoes();

  // Sino e badges Comissões/Comanda pela regra única da Sidebar web (`badgesDoMenu`): comissões
  // todas com `comissoes.ver_todas` (senão as próprias); comandas com `comanda.fechar`, só as
  // próprias sem `agenda.gerenciar_outras`. Erro na 1ª carga (isError) → sem número, nunca um falso.
  const { sino, comissoes: pendentes, comandas: comandasAbertas } = useBadgesMenu();

  const ir = (rota: string) => () => router.push(rota as any);
  const so = (cond: boolean, it: Item): Item[] => (cond ? [it] : []);

  // A Comanda também é aba; aqui ela mostra quantas ainda não foram fechadas.
  const atendimento: Item[] = [
    ...so(pode('comanda.fechar'), { chave: 'comanda', icone: Receipt, rotulo: 'Comanda', onPress: ir('/(empresa)/nova-comanda'), contador: { n: comandasAbertas ?? 0, tom: 'rosa' } }),
  ];
  const caixa: Item[] = [
    ...so(pode('financeiro.ver'), { chave: 'financeiro', icone: Wallet, rotulo: 'Financeiro', onPress: ir('/(empresa)/financeiro') }),
    ...so(pode('vendas.acessar'), { chave: 'vendas', icone: ShoppingCart, rotulo: 'Vendas', onPress: ir('/(empresa)/vendas') }),
    ...so(pode('comissoes.ver_todas'), { chave: 'comissoes', icone: Percent, rotulo: 'Comissões', onPress: ir('/(empresa)/comissoes'), contador: { n: pendentes ?? 0, tom: 'ambar' } }),
    ...so(pode('financeiro.ver'), { chave: 'relatorios', icone: BarChart2, rotulo: 'Relatórios', onPress: ir('/(empresa)/relatorios') }),
  ];
  // Serviços e pacotes são sempre visíveis; os demais itens seguem as chaves de permissão.
  const gestao: Item[] = [
    ...so(pode('equipe.gerenciar'), { chave: 'equipe', icone: Users, rotulo: 'Equipe', onPress: ir('/(empresa)/equipe') }),
    { chave: 'servicos', icone: Tag, rotulo: 'Serviços e pacotes', onPress: ir('/(empresa)/servicos') },
    ...so(pode('estoque.acessar'), { chave: 'estoque', icone: Package, rotulo: 'Estoque', onPress: ir('/(empresa)/estoque') }),
  ];
  const ajustes: Item[] = [
    { chave: 'notificacoes', icone: Bell, rotulo: 'Notificações', onPress: ir('/(empresa)/notificacoes'), contador: { n: sino ?? 0, tom: 'rosa' } },
    { chave: 'configuracoes', icone: Settings, rotulo: 'Configurações', onPress: ir('/(empresa)/configuracoes') },
    { chave: 'sair', icone: LogOut, rotulo: 'Sair', onPress: sairDaConta, perigo: true },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 28 }}>
        <FaixaTopo>
          <CabecalhoTela rotulo={empresaAtiva?.nome} titulo="Mais" semOlho />
        </FaixaTopo>

        <View style={{ gap: 18, paddingHorizontal: 16 }}>
          {/* Trocar empresa (só com 2+ vínculos) */}
          <SeletorEmpresa />
          <Grupo titulo="Atendimento" itens={atendimento} />
          <Grupo titulo="Caixa" itens={caixa} />
          <Grupo titulo="Gestão" itens={gestao} />
          <Grupo itens={ajustes} />
          <Text style={{ fontFamily: F.normal, fontSize: 12.5, color: C.text4, textAlign: 'center' }}>versão 0.1.0</Text>
        </View>
      </ScrollView>
    </View>
  );
}

export default comTemaDoUsuario(Mais);
