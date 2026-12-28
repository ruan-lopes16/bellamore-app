import { useState, useCallback, useMemo, useEffect } from 'react';
import { RefreshControl, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { FlashList } from '@shopify/flash-list';
import { ArrowUpDown, Cake, Plus, Search, Users } from 'lucide-react-native';

import { Toque } from '@/components/Toque';
import { usePermissoes } from '@/lib/permissions';
import { BotaoExportar } from '@/components/BotaoExportar';
import { CabecalhoTela, BotaoCriar, Espacador, FaixaTopo } from '@/components/CabecalhoTela';
import { definicaoClientes } from '@shared/exportacao/clientes';
import { useClientes } from '@/hooks/useClientes';
import { hojeBRT } from '@shared/periodos';
import {
  contarFiltros, filtrarClientes, tagsDaLinha, textoUltimaVisita, textoListaVazia,
  ROTULO_FILTRO, FILTROS_CLIENTES,
  type Agregado, type ClienteBase, type FiltroClientes,
} from '@shared/clientes-segmentos';
import { BarraDeStatus, comTemaDoUsuario, useTema } from '@/lib/tema';
import { tomTagCliente } from '@/lib/corTagCliente';
import { BarraBusca } from '@/components/BarraBusca';
import { Botao, F, Filtros, Linha, Painel, Retrato, Selo, Vazio } from '@/components/Pecas';
import { ordenarClientes, type OrdemClientes } from '@shared/clientes-ficha';
import { aniversariantesProximos } from '@shared/dashboard';
import { SkLista } from '@/components/Esqueleto';

// ── Linha da lista ───────────────────────────────────────────

function ClienteItem({ item, agregado, hoje, primeira, ultima, aniversario }: {
  item: ClienteBase; agregado: Agregado | undefined; hoje: string; primeira: boolean; ultima: boolean;
  /** Dias até o aniversário, quando cai nos próximos dias. */
  aniversario?: number;
}) {
  const { C } = useTema();
  // No celular só cabe a situação principal (igual ao web).
  const tag = tagsDaLinha(item, agregado, hoje)[0];
  const raio = (dentro: boolean) => (dentro ? 16 : 0);
  return (
    <View style={{
      marginHorizontal: 16, backgroundColor: C.surface, overflow: 'hidden', borderColor: C.border,
      borderLeftWidth: 1, borderRightWidth: 1, borderTopWidth: primeira ? 1 : 0, borderBottomWidth: ultima ? 1 : 0,
      borderTopLeftRadius: raio(primeira), borderTopRightRadius: raio(primeira), borderBottomLeftRadius: raio(ultima), borderBottomRightRadius: raio(ultima),
    }}>
      <Linha primeira={primeira} onPress={() => router.push(`/(empresa)/cliente/${item.id}` as any)}
        antes={<Retrato nome={item.nome} />} titulo={item.nome} apoio={textoUltimaVisita(agregado?.ultimaVisita)}
        depois={aniversario !== undefined
          ? <Selo tom="rosa" icone={Cake} texto={aniversario === 0 ? 'hoje' : aniversario === 1 ? 'amanhã' : `em ${aniversario} dias`} />
          : tag ? <Selo tom={tomTagCliente(tag)} texto={tag} /> : undefined} />
    </View>
  );
}

/** Ordem da lista: um toque alterna entre a última visita e o nome. */
function BotaoOrdem({ ordem, onPress }: { ordem: OrdemClientes; onPress: () => void }) {
  return (
    <Toque onPress={onPress} accessibilityRole="button" accessibilityLabel={`Ordenar a lista. Agora por ${ordem === 'recente' ? 'última visita' : 'nome'}`}
      style={{ minHeight: 42, paddingHorizontal: 13, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: 'rgba(255,255,255,0.13)' }}>
      <ArrowUpDown size={16} color="#FFFFFF" strokeWidth={2} />
      <Text style={{ fontFamily: F.semi, fontSize: 14, color: '#FFFFFF' }}>{ordem === 'recente' ? 'Última visita' : 'Nome'}</Text>
    </Toque>
  );
}

// ── Tela principal ───────────────────────────────────────────

function Clientes() {
  const { C } = useTema();
  const { pode } = usePermissoes();

  const [filtro, setFiltro] = useState<FiltroClientes>('todas');
  // Vindo de Relatórios, abre já no grupo tocado.
  const { filtro: filtroPedido } = useLocalSearchParams<{ filtro?: string }>();
  useEffect(() => {
    if (!filtroPedido) return;
    if (filtroPedido in ROTULO_FILTRO) setFiltro(filtroPedido as FiltroClientes);
    router.setParams({ filtro: '' });
  }, [filtroPedido]);
  const [busca, setBusca] = useState('');
  const [ordem, setOrdem] = useState<OrdemClientes>('recente');

  const { data: base, isLoading, isError, refetch } = useClientes();
  const hoje = hojeBRT();
  const todas = base?.clientes;
  const agregados = base?.agregados;
  const contagem = useMemo(
    () => (todas && agregados ? contarFiltros(todas, agregados, hoje) : null),
    [todas, agregados, hoje],
  );
  const clientes = useMemo(() => {
    if (!todas || !agregados) return [];
    const lista = filtrarClientes(todas, agregados, filtro, busca, hoje);
    // Aniversariantes seguem a ordem do dia (igual ao web).
    return filtro === 'aniversariantes' ? lista : ordenarClientes(lista, agregados, ordem);
  }, [todas, agregados, filtro, busca, ordem, hoje]);
  const aniversarios = useMemo(
    () => new Map(aniversariantesProximos((todas ?? []).filter((c) => c.ativo !== false), hoje, { limite: Infinity }).map((a) => [a.id, a.diasAte])),
    [todas, hoje],
  );
  // Linha de filtros com contagem (os 6 cartões de segmento viraram estes filtros no redesign).
  const filtros = FILTROS_CLIENTES.map((f) => ({ key: f, label: ROTULO_FILTRO[f], n: contagem && !isError ? contagem[f] : '—' }));


  const onRefresh = useCallback(() => { refetch(); }, [refetch]);


  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <BarraDeStatus comFundo />

      <FlashList
        data={clientes}
        keyExtractor={(item) => item.id}
        estimatedItemSize={60}
        refreshControl={
          <RefreshControl refreshing={isLoading} onRefresh={onRefresh} tintColor={C.accent} />
        }
        contentContainerStyle={{ paddingBottom: 100 }}
        // Elemento (não função inline): uma função nova a cada render remontaria o cabeçalho a cada
        // tecla da busca, fechando o teclado.
        ListHeaderComponent={(
          <>
            <FaixaTopo marginBottom={14}>
              <CabecalhoTela rotulo="Atendimento" titulo="Clientes"
                apoio={contagem && !isError ? `${contagem.todas} ${contagem.todas === 1 ? 'cliente ativa' : 'clientes ativas'}` : undefined}
                acoesTopo={
                  <BotaoExportar
                    redondo
                    disabled={isLoading || isError || !base}
                    definicao={definicaoClientes()}
                    getLinhas={() => clientes.map((c) => ({ nome: c.nome, telefone: c.telefone ?? null, email: c.email ?? null, dataNascimento: c.data_nascimento ?? null, criadoEm: c.created_at }))}
                    cor={C.text2}
                  />
                }>
                <BarraBusca valor={busca} onChange={setBusca} placeholder="Buscar por nome, telefone ou e-mail" style={{ width: '100%' }} />
                {filtro !== 'aniversariantes' && (
                  <BotaoOrdem ordem={ordem} onPress={() => setOrdem(ordem === 'recente' ? 'nome' : 'recente')} />
                )}
                <Espacador />
                {pode('clientes.cadastrar') && (
                  <BotaoCriar rotulo="Nova cliente" onPress={() => router.push('/(empresa)/novo-cliente' as any)} />
                )}
              </CabecalhoTela>
            </FaixaTopo>

            {/* Filtros com contagem */}
            <Filtros style={{ marginBottom: 14 }} itens={filtros} ativo={filtro} onChange={(f) => setFiltro(f as FiltroClientes)} />

            {/* Aviso de erro de carga */}
            {isError && (
              <View accessibilityRole="alert" style={{ marginHorizontal: 16, marginBottom: 14, padding: 14, borderRadius: 13, backgroundColor: C.roseSoft }}>
                <Text style={{ fontFamily: F.semi, fontSize: 14, color: C.rose }}>
                  Não foi possível carregar os clientes. Puxe para atualizar.
                </Text>
              </View>
            )}
          </>
        )}
        renderItem={({ item, index }) => (
          <ClienteItem item={item} agregado={agregados?.get(item.id)} hoje={hoje} aniversario={aniversarios.get(item.id)}
            primeira={index === 0} ultima={index === clientes.length - 1} />
        )}
        ListFooterComponent={clientes.length > 0 ? (
          <Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text3, textAlign: 'center', marginTop: 14 }}>
            {clientes.length} {clientes.length === 1 ? 'cliente' : 'clientes'}
          </Text>
        ) : null}
        ListEmptyComponent={() => isError ? null : isLoading ? <SkLista linhas={8} style={{ marginHorizontal: 16 }} /> : (
          <Painel style={{ marginHorizontal: 16 }}>
            <Vazio icone={busca.trim() || filtro !== 'todas' ? Search : Users} titulo={textoListaVazia(filtro, busca)}
              acao={busca.trim() || filtro !== 'todas'
                ? <Botao texto="Ver todas" onPress={() => { setBusca(''); setFiltro('todas'); }} />
                : pode('clientes.cadastrar') ? <Botao cheio icone={Plus} texto="Nova cliente" onPress={() => router.push('/(empresa)/novo-cliente' as any)} /> : undefined} />
          </Painel>
        )}
      />
    </View>
  );
}

export default comTemaDoUsuario(Clientes);
