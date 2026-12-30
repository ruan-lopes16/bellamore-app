/**
 * @file ListaComissoes.tsx
 * As comissões uma a uma, com busca e filtro. Serve o histórico de uma profissional (gestão) e
 * "Minhas comissões". Em trimestre, semestre e ano, um quadro por mês; nos períodos curtos, um só.
 */
import { useState } from 'react';
import { Text, View } from 'react-native';
import { Percent, Search } from 'lucide-react-native';
import { filtrarPorBusca } from '@shared/busca';
import {
  FILTROS_COMISSAO, agruparComissoesPorData, filtrarComissoes, resumoComissoes, rotuloPercentualComissao, type ComissaoItem, type FiltroComissao,
} from '@shared/comissoes';
import { formatarMoeda } from '@shared/moeda';
import { rotuloDataHoraBRT, type PeriodoComissao } from '@shared/periodos';
import { BarraBusca } from '@/components/BarraBusca';
import { F, Filtros, Linha, Painel, Selo, TituloPainel, Vazio } from '@/components/Pecas';
import { SecretText } from '@/components/Secret';
import { useTema } from '@/lib/tema';

/** Busca e filtro da lista. Ficam na tela para sobreviver à troca de período. */
export function useFiltroComissoes() {
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<FiltroComissao>('todas');
  return { busca, setBusca, filtro, setFiltro, limpar: () => { setBusca(''); setFiltro('todas'); } };
}

export function ListaComissoes({ itens, periodo, controle }: { itens: ComissaoItem[]; periodo: PeriodoComissao; controle: ReturnType<typeof useFiltroComissoes> }) {
  const { C } = useTema();
  const { busca, setBusca, filtro, setFiltro } = controle;
  const achados = filtrarPorBusca(filtrarComissoes(itens, filtro), busca, c => [c.clienteNome, c.servicoNome]);
  const grupos = agruparComissoesPorData(achados, periodo);
  const porMes = periodo === 'trimestre' || periodo === 'semestre' || periodo === 'ano';
  const quadros = porMes ? grupos : [{ chave: 'todas', rotulo: '', itens: grupos.flatMap(g => g.itens) }];
  const apoio = { fontFamily: F.normal, fontSize: 12.5, lineHeight: 17, color: C.text3 } as const;

  return (
    <>
      <BarraBusca valor={busca} onChange={setBusca} placeholder="Buscar cliente ou serviço" />
      <Filtros style={{ marginHorizontal: -16 }} itens={FILTROS_COMISSAO.map(f => ({ ...f, n: filtrarComissoes(itens, f.key).length }))} ativo={filtro} onChange={k => setFiltro(k as FiltroComissao)} />
      {achados.length === 0 ? (
        <Painel>
          {itens.length === 0
            ? <Vazio icone={Percent} titulo="Sem comissões" texto="Nenhuma comissão neste período." />
            : <Vazio icone={Search} titulo={busca.trim() ? `Nada encontrado para “${busca.trim()}”` : 'Nenhuma comissão neste filtro'} texto="Mude o filtro ou a busca." />}
        </Painel>
      ) : quadros.map(g => (
        <Painel key={g.chave}>
          {porMes && <TituloPainel titulo={g.rotulo} acao={<SecretText style={{ fontFamily: F.semi, fontSize: 14, color: C.text2 }}>{formatarMoeda(resumoComissoes(g.itens).total)}</SecretText>} />}
          {g.itens.map((c, i) => {
            const pago = c.status === 'pago';
            return (
              <Linha key={c.id} primeira={i === 0} titulo={c.servicoNome}
                apoio={[rotuloDataHoraBRT(c.dataAtendimento ?? c.criadaEm), c.clienteNome].filter(Boolean).join(', ')}
                depois={
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <SecretText style={{ fontFamily: F.forte, fontSize: 15, color: C.text }}>{formatarMoeda(c.valorComissao)}</SecretText>
                    <Text style={apoio}>{rotuloPercentualComissao(c.percentual)} de <SecretText style={apoio}>{formatarMoeda(c.valorServico)}</SecretText></Text>
                    <View><Selo texto={pago ? 'Pago' : 'Pendente'} tom={pago ? 'verde' : 'ambar'} /></View>
                  </View>
                } />
            );
          })}
        </Painel>
      ))}
    </>
  );
}
