/**
 * Pessoa da equipe: contato, números do mês, comissão a pagar, permissões, papel e situação.
 * Mesmo conteúdo da gaveta do web; editar os dados abre a tela própria do app.
 */
import { Linking, Text, View } from 'react-native';
import { router } from 'expo-router';
import { CalendarDays, CheckCircle2, ChevronRight, HandCoins,  Pencil, Phone, Power, PowerOff, Shield, UserCog, type LucideIcon } from 'lucide-react-native';
import { IconeWhats } from '@/components/IconeWhats';
import { Gaveta } from '@/components/Gaveta';
import { AcaoDaLinha, Botao, F, Linha, Nota, Numeros, Painel, QuadroIcone, Retrato, Selo } from '@/components/Pecas';
import { SecretText } from '@/components/Secret';
import { useTema } from '@/lib/tema';
import { rotuloContrato, rotuloPapelEquipe, textoPercentual } from '@shared/equipe';
import type { MembroEquipe } from '@shared/equipe-consultas';
import { toWhatsApp } from '@shared/mascaras';
import { formatarMoeda } from '@shared/moeda';

export function PessoaGaveta({ membro, mes, visiveis, excecoes, rotulosExcecoes, veSelo, podeGerenciar, podeAlterarRole, podePagar, pagando, onFechar, onToggle, onPagar, onAlterarRole }: {
  membro: MembroEquipe;
  mes: string;
  /** Números que a pessoa logada pode ver (`numerosVisiveis`): sem a chave, "—" em vez de zeros falsos. */
  visiveis: { producao: boolean; comissao: boolean };
  /** Exceções individuais de permissão: quantas e quais. */
  excecoes: number;
  rotulosExcecoes: string[];
  /** Só dona e gestora abrem a aba Permissões. */
  veSelo: boolean;
  /** Editar, ativar e desativar: mesma regra do web (`podeGerenciarMembro`). */
  podeGerenciar: boolean;
  podeAlterarRole: boolean;
  /** `comissoes.pagar`: o banco exige essa chave no UPDATE de `comissoes`. */
  podePagar: boolean;
  pagando: boolean;
  onFechar: () => void;
  onToggle: () => void;
  onPagar: () => void;
  onAlterarRole: () => void;
}) {
  const { C } = useTema();
  const temPendente = visiveis.comissao && membro.comissao_pendente > 0;
  const telefone = membro.user.telefone;
  const ir = (rota: string) => { onFechar(); router.push(rota as any); };
  const veComissoes = () => ir('/(empresa)/comissoes');
  const legenda = { fontFamily: F.normal, fontSize: 13.5, color: C.text3 } as const;
  const seta = <ChevronRight size={17} color={C.text4} strokeWidth={2} />;

  return (
    <Gaveta titulo={membro.user.nome} apoio={`${rotuloPapelEquipe(membro.role)}${membro.tipo_contrato ? `, ${rotuloContrato(membro.tipo_contrato)}` : ''}`} aoFechar={onFechar} corpo={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Retrato nome={membro.user.nome} tamanho={56} />
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Selo texto={membro.ativo ? 'Ativa' : 'Desativada'} tom={membro.ativo ? 'verde' : 'neutro'} />
          {!!membro.user.email && <Text numberOfLines={1} style={legenda}>{membro.user.email}</Text>}
          {!!telefone && <Text style={legenda}>{telefone}</Text>}
        </View>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {/* toWhatsApp não duplica o DDI de número já salvo com 55. */}
        {!!telefone && <AcaoDaLinha icone={IconeWhats as unknown as LucideIcon} texto="WhatsApp" cor={C.greenTexto} onPress={() => Linking.openURL(`https://wa.me/${toWhatsApp(telefone)}`)} />}
        {!!telefone && <AcaoDaLinha icone={Phone} texto="Ligar" onPress={() => Linking.openURL(`tel:${telefone}`)} />}
        {membro.ativo && visiveis.producao && <AcaoDaLinha icone={CalendarDays} texto="Agenda" onPress={() => ir(`/(empresa)/agenda?profissional=${membro.user_id}`)} />}
        {podeGerenciar && <AcaoDaLinha icone={Pencil} texto="Editar dados" onPress={() => ir(`/(empresa)/editar-profissional/${membro.id}`)} />}
      </View>

      <View style={{ gap: 7 }}>
        <Numeros destaquePrimeiro itens={[
          { rotulo: 'Faturado', valor: visiveis.producao ? formatarMoeda(membro.total_mes) : '—', sigiloso: true },
          { rotulo: 'Atendimentos', valor: visiveis.producao ? String(membro.atendimentos_mes) : '—', sigiloso: true },
          { rotulo: 'Comissão', valor: visiveis.comissao ? formatarMoeda(membro.comissao_mes) : '—', sigiloso: true },
        ]} />
        <Text style={legenda}>Em {mes.toLowerCase()}, comissão de <SecretText>{textoPercentual(membro.percentual_comissao)}%</SecretText> por atendimento.</Text>
      </View>

      {/* Sem comissoes.ver_todas a RLS esconde as comissões da colega: nunca "Comissão em dia" falso. */}
      {membro.ativo && !visiveis.comissao && <Text style={legenda}>Comissão pendente: —</Text>}
      {temPendente && (
        <Nota tom="ambar" icone={HandCoins} texto={<><SecretText style={{ fontFamily: F.forte }}>{formatarMoeda(membro.comissao_pendente)}</SecretText> de comissão a pagar no mês.</>}>
          {podePagar && (membro.ativo
            ? <Botao texto={pagando ? 'Registrando…' : 'Pagar'} rotulo={`Pagar a comissão do mês de ${membro.user.nome}`} onPress={onPagar} disabled={pagando} />
            : <Botao texto="Pagar em Comissões" onPress={veComissoes} />)}
        </Nota>
      )}
      {visiveis.comissao && membro.comissao_pendente_anterior > 0 && (
        <Nota tom="ambar" icone={HandCoins} texto={<><SecretText style={{ fontFamily: F.forte }}>{formatarMoeda(membro.comissao_pendente_anterior)}</SecretText> de meses anteriores.</>}>
          <Botao texto="Pagar em Comissões" onPress={veComissoes} />
        </Nota>
      )}
      {membro.ativo && visiveis.comissao && !temPendente && membro.comissao_pendente_anterior === 0 && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
          <CheckCircle2 size={16} color={C.greenTexto} strokeWidth={2} />
          <Text style={{ fontFamily: F.semi, fontSize: 14, color: C.greenTexto }}>Comissão em dia</Text>
        </View>
      )}

      {((veSelo && membro.role !== 'owner') || podeAlterarRole || podeGerenciar) && (
        <Painel>
          {veSelo && membro.role !== 'owner' && (
            <Linha primeira antes={<QuadroIcone icone={Shield} />} titulo="Permissões" depois={seta}
              apoio={excecoes > 0 ? `${excecoes} ${excecoes === 1 ? 'exceção' : 'exceções'}: ${rotulosExcecoes.join(', ')}` : 'Iguais às do papel'}
              onPress={() => ir(`/(empresa)/configuracoes?aba=permissoes&membro=${membro.user_id}`)} />
          )}
          {podeAlterarRole && (
            <Linha primeira={!veSelo} antes={<QuadroIcone icone={UserCog} />} titulo={membro.role === 'gestor' ? 'Rebaixar para profissional' : 'Promover a gestora'} onPress={onAlterarRole} />
          )}
          {podeGerenciar && (
            <Linha primeira={!podeAlterarRole && (!veSelo || membro.role === 'owner')} onPress={onToggle}
              antes={<QuadroIcone icone={membro.ativo ? PowerOff : Power} tom={membro.ativo ? 'rosa' : 'verde'} />}
              titulo={membro.ativo ? 'Desativar profissional' : 'Reativar profissional'} />
          )}
        </Painel>
      )}
    </Gaveta>
  );
}
