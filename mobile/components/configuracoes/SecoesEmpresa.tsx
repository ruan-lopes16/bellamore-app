/**
 * @file SecoesEmpresa.tsx
 * Assuntos do estúdio em Configurações: horários, meta, reserva e cancelamento, saldo e repasse da
 * taxa. Só desenham e avisam a mudança; quem grava é a tela. Mesmos textos e contas do web.
 */
import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { CalendarDays, ChevronLeft, ChevronRight, Clock, Copy, Info, Minus, Plus, type LucideIcon } from 'lucide-react-native';
import { PRAZOS_SALDO, SALDO_PAGA } from '@shared/configuracoes-empresa';
import { parseValorMonetario } from '@shared/despesas';
import { DIAS, diasAbertosNoMes, faixaDaSemana, horasPorSemana, minutosDoDia, repetirSegunda, type DiaSemana, type HorarioDia, type Horarios } from '@shared/horario-estudio';
import { formatMoeda, maskHora, maskMoeda, parseMoeda } from '@shared/mascaras';
import { metasDoAno, nomeDoMes, type MetasDoMes } from '@shared/metas-mensais';
import { formatarMoeda } from '@shared/moeda';
import { hojeBRT } from '@shared/periodos';
import { TEXTO_REPASSE, type RegrasSaldo } from '@shared/saldo-cliente';
import { Alternar, Entrada, Grupo, Interruptor } from '@/components/Formulario';
import { BotaoTexto, Campo, F, Filtros, Marcar, Nota, Opcoes, Painel } from '@/components/Pecas';
import { Toque } from '@/components/Toque';
import { useTema } from '@/lib/tema';

// ── Horários ──────────────────────────────────────────────────

function CampoHora({ valor, rotulo, errado, aoMudar }: { valor: string; rotulo: string; errado: boolean; aoMudar: (v: string) => void }) {
  const { C } = useTema();
  return (
    <TextInput value={valor} onChangeText={v => aoMudar(maskHora(v))} accessibilityLabel={rotulo} keyboardType="number-pad" maxLength={5} selectTextOnFocus
      placeholder="00:00" placeholderTextColor={C.text4}
      style={{ width: 66, minHeight: 42, borderWidth: 1, borderColor: errado ? C.rose : C.border, borderRadius: 10, backgroundColor: C.bg, textAlign: 'center', fontFamily: F.semi, fontSize: 14.5, color: C.text }} />
  );
}

export function SecaoHorarios({ horarios, mudar }: { horarios: Horarios; mudar: (h: Horarios) => void }) {
  const { C } = useTema();
  const [de, ate] = faixaDaSemana(horarios);
  const mudarDia = (dia: DiaSemana, parte: Partial<HorarioDia>) => mudar({ ...horarios, [dia]: { ...horarios[dia], ...parte } });
  return (
    <>
      <Painel>
        {DIAS.map(({ key, label }, i) => {
          const h = horarios[key], nome = label.replace('-feira', '');
          const inicio = minutosDoDia(h.inicio), fim = minutosDoDia(h.fim);
          const errado = h.aberto && (inicio === null || fim === null || fim <= inicio);
          const pos = (m: number) => `${((m - de) / (ate - de)) * 100}%` as `${number}%`;
          return (
            <View key={key} style={{ paddingHorizontal: 14, paddingVertical: 11, gap: 9, borderTopWidth: i ? 1 : 0, borderTopColor: C.linha }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 42 }}>
                <Interruptor rotulo={`Abrir ${label.toLowerCase()}`} valor={h.aberto} aoMudar={v => mudarDia(key, { aberto: v })} />
                <Text style={{ flex: 1, fontFamily: F.semi, fontSize: 14.5, color: h.aberto ? C.text : C.text3 }}>{nome}</Text>
                {h.aberto ? (
                  <>
                    <CampoHora valor={h.inicio} rotulo={`${label}, abre às`} errado={errado} aoMudar={v => mudarDia(key, { inicio: v })} />
                    <Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}>às</Text>
                    <CampoHora valor={h.fim} rotulo={`${label}, fecha às`} errado={errado} aoMudar={v => mudarDia(key, { fim: v })} />
                  </>
                ) : <Text style={{ fontFamily: F.medio, fontSize: 14, color: C.text3 }}>Fechado</Text>}
              </View>
              {h.aberto && !errado && (
                <View accessible={false} style={{ height: 5, borderRadius: 3, backgroundColor: C.trilho, overflow: 'hidden' }}>
                  <View style={{ position: 'absolute', top: 0, bottom: 0, left: pos(inicio!), width: `${((fim! - inicio!) / (ate - de)) * 100}%`, borderRadius: 3, backgroundColor: C.accent }} />
                </View>
              )}
              {errado && <Text accessibilityRole="alert" style={{ fontFamily: F.semi, fontSize: 13, color: C.redTexto }}>O fechamento precisa vir depois da abertura.</Text>}
            </View>
          );
        })}
      </Painel>
      <View style={{ paddingHorizontal: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
          <Clock size={16} color={C.text3} strokeWidth={2} />
          <Text style={{ flex: 1, fontFamily: F.normal, fontSize: 14, color: C.text2 }}>Aberto <Text style={{ fontFamily: F.forte, color: C.text }}>{horasPorSemana(horarios)}</Text> por semana</Text>
        </View>
        <BotaoTexto icone={Copy} texto="Usar o horário de segunda até sexta" onPress={() => mudar(repetirSegunda(horarios))} />
      </View>
    </>
  );
}

// ── Meta do mês ───────────────────────────────────────────────

const PASSO_META = 500;

/** Meta de cada mês do ano. Campo vazio segue a meta geral, que aparece apagada no lugar. */
function MetasPorMes({ metas, geral, mudar }: { metas: MetasDoMes; geral: string; mudar: (metas: MetasDoMes) => void }) {
  const { C } = useTema();
  const mesAtual = hojeBRT().slice(0, 7);
  const [ano, setAno] = useState(() => Number(mesAtual.slice(0, 4)));
  const meses = metasDoAno(ano, metas, geral);
  const total = meses.reduce((t, m) => t + m.vale, 0);
  const seta = (Icone: LucideIcon, rotulo: string, d: number) => (
    <Toque onPress={() => setAno(a => a + d)} accessibilityRole="button" accessibilityLabel={rotulo} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
      <Icone size={19} color={C.text3} strokeWidth={2} />
    </Toque>
  );
  return (
    <Painel style={{ padding: 16, gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ flex: 1, fontFamily: F.forte, fontSize: 16, color: C.text }}>Meta de cada mês</Text>
        {seta(ChevronLeft, 'Ano anterior', -1)}
        <Text style={{ fontFamily: F.forte, fontSize: 15, color: C.text }}>{ano}</Text>
        {seta(ChevronRight, 'Próximo ano', 1)}
      </View>
      <Text style={{ fontFamily: F.normal, fontSize: 14, lineHeight: 20, color: C.text3 }}>Preencha só os meses diferentes. Mês vazio usa a meta geral.</Text>
      {[0, 2, 4, 6, 8, 10].map(i => (
        <View key={i} style={{ flexDirection: 'row', gap: 12 }}>
          {meses.slice(i, i + 2).map(m => (
            <Entrada key={m.mes} flex={1} titulo={m.mes === mesAtual ? `${m.nome} (atual)` : m.nome} accessibilityLabel={`Meta de ${m.nome} de ${ano}`} value={m.propria}
              onChangeText={v => mudar({ ...metas, [m.mes]: maskMoeda(v) })} keyboardType="number-pad" placeholder={geral || 'Sem meta'} />
          ))}
        </View>
      ))}
      {total > 0 && <Text style={{ fontFamily: F.normal, fontSize: 14, color: C.text3 }}>Soma de {ano}: <Text style={{ fontFamily: F.forte, color: C.text }}>{formatarMoeda(total)}</Text></Text>}
    </Painel>
  );
}

export function SecaoMeta({ meta, metasMes, horarios, mudar, mudarMeses }: {
  meta: string; metasMes: MetasDoMes | null; horarios: Horarios; mudar: (meta: string) => void; mudarMeses: (metas: MetasDoMes) => void;
}) {
  const { C } = useTema();
  const valor = parseMoeda(meta);
  // A conta por dia é do mês atual: usa a meta dele quando há uma.
  const hoje = hojeBRT();
  const propria = parseMoeda(metasMes?.[hoje.slice(0, 7)] ?? '');
  const doMes = propria || valor;
  const dias = diasAbertosNoMes(horarios, hoje);
  const andar = (d: number) => {
    // Vai de R$ 500 em R$ 500 a partir do valor digitado: 30.250 + 500 → 30.500.
    const novo = d > 0 ? (Math.floor(valor / PASSO_META) + 1) * PASSO_META : (Math.ceil(valor / PASSO_META) - 1) * PASSO_META;
    mudar(novo > 0 ? formatMoeda(novo) : '');
  };
  const botao = (Icone: LucideIcon, rotulo: string, d: number, off = false) => (
    <Toque onPress={() => andar(d)} disabled={off} accessibilityRole="button" accessibilityLabel={rotulo}
      style={{ width: 46, height: 46, borderRadius: 23, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center', opacity: off ? 0.4 : 1 }}>
      <Icone size={19} color={C.primaryTexto} strokeWidth={2} />
    </Toque>
  );
  return (
    <>
      <Painel style={{ padding: 16, gap: 14 }}>
        <Text style={{ fontFamily: F.normal, fontSize: 14, lineHeight: 20, color: C.text3 }}>{metasMes ? 'Meta geral de faturamento bruto: vale em todo mês sem meta própria.' : 'Meta de faturamento bruto do mês.'} Aparece como barra de progresso no Início.</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          {botao(Minus, 'Baixar a meta em R$ 500', -1, valor <= 0)}
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 6 }}>
            <Text style={{ fontFamily: F.medio, fontSize: 16, color: C.text3 }}>R$</Text>
            <TextInput value={meta} onChangeText={v => mudar(maskMoeda(v))} accessibilityLabel="Meta mensal de receita" keyboardType="number-pad" placeholder="0,00" placeholderTextColor={C.text4}
              style={{ minWidth: 90, flexShrink: 1, paddingVertical: 6, fontFamily: F.forte, fontSize: 28, letterSpacing: -0.8, color: C.text, width: Math.max(90, (meta.length || 4) * 16.5) }} />
          </View>
          {botao(Plus, 'Subir a meta em R$ 500', 1)}
        </View>
      </Painel>
      <Nota icone={CalendarDays} texto={
        doMes <= 0 ? 'Sem meta definida, o Início mostra só o faturamento.'
          : dias > 0 ? <>{propria > 0 ? `Pela meta de ${nomeDoMes(hoje)}, são` : 'São'} <Text style={{ fontFamily: F.forte }}>{formatarMoeda(Math.round((doMes / dias) * 100) / 100)}</Text> por dia aberto, em {dias} {dias === 1 ? 'dia' : 'dias'} deste mês.</>
            : 'Marque os dias em que o estúdio abre, em Horários, para ver a meta por dia.'
      } />
      {metasMes && <MetasPorMes metas={metasMes} geral={meta} mudar={mudarMeses} />}
    </>
  );
}

// ── Reserva e cancelamento ────────────────────────────────────

export type ModoTaxa = 'percentual' | 'fixo';
export type CamposTaxas = {
  taxaAtiva: boolean; taxaModo: ModoTaxa; taxaValor: string; taxaAplicaCancelado: boolean; taxaAplicaFaltou: boolean;
  reservaAtiva: boolean; reservaModo: ModoTaxa; reservaValor: string;
};
const MODOS: { valor: ModoTaxa; rotulo: string }[] = [{ valor: 'percentual', rotulo: '% do serviço' }, { valor: 'fixo', rotulo: 'Valor fixo (R$)' }];
/** Serviço usado no exemplo do rodapé. */
const EXEMPLO = 150;

function cobrado(modo: ModoTaxa, valor: string): string {
  const v = parseValorMonetario(valor) ?? 0;
  return formatarMoeda(modo === 'percentual' ? Math.round(EXEMPLO * v) / 100 : v);
}

function ModoEValor({ modo, valor, rotulos, onModo, onValor }: { modo: ModoTaxa; valor: string; rotulos: Record<ModoTaxa, string>; onModo: (m: ModoTaxa) => void; onValor: (v: string) => void }) {
  return (
    <>
      <Campo titulo="Modo de cobrança">
        <Opcoes rotulo="Modo de cobrança" opcoes={MODOS} marcada={o => o === modo} aoEscolher={o => onModo(o as ModoTaxa)} />
      </Campo>
      <Entrada titulo={`${rotulos[modo]} (${modo === 'percentual' ? '%' : 'R$'})`} value={valor} onChangeText={onValor} placeholder="0,00" keyboardType="decimal-pad" selectTextOnFocus />
    </>
  );
}

export function SecaoReserva({ campos, mudar }: { campos: CamposTaxas; mudar: (parte: Partial<CamposTaxas>) => void }) {
  const { taxaAplicaCancelado, taxaAplicaFaltou } = campos;
  const cobraCancelamento = campos.taxaAtiva && (taxaAplicaCancelado || taxaAplicaFaltou);
  const quando = taxaAplicaCancelado && taxaAplicaFaltou ? 'quem cancelar ou faltar' : taxaAplicaCancelado ? 'quem cancelar' : 'quem faltar';
  return (
    <>
      <Grupo>
        <Alternar titulo="Taxa de reserva" apoio="Ao agendar, sugere um valor de reserva, que você pode mudar, para cobrar da cliente na marcação."
          valor={campos.reservaAtiva} aoMudar={v => mudar({ reservaAtiva: v })} />
        {campos.reservaAtiva && (
          <ModoEValor modo={campos.reservaModo} valor={campos.reservaValor} rotulos={{ percentual: 'Percentual sugerido', fixo: 'Valor sugerido' }}
            onModo={reservaModo => mudar({ reservaModo })} onValor={reservaValor => mudar({ reservaValor })} />
        )}
      </Grupo>
      <Grupo>
        <Alternar titulo="Taxa de cancelamento" apoio="Quando a cliente cancela ou falta, o app pergunta se você quer cobrar. A cobrança fica pendente no Financeiro."
          valor={campos.taxaAtiva} aoMudar={v => mudar({ taxaAtiva: v })} />
        {campos.taxaAtiva && (
          <>
            <ModoEValor modo={campos.taxaModo} valor={campos.taxaValor} rotulos={{ percentual: 'Percentual da taxa', fixo: 'Valor da taxa' }}
              onModo={taxaModo => mudar({ taxaModo })} onValor={taxaValor => mudar({ taxaValor })} />
            <View>
              <Marcar texto="Aplicar quando o agendamento for cancelado" marcado={taxaAplicaCancelado} aoMudar={v => mudar({ taxaAplicaCancelado: v })} />
              <Marcar texto="Aplicar quando a cliente faltar" marcado={taxaAplicaFaltou} aoMudar={v => mudar({ taxaAplicaFaltou: v })} />
            </View>
          </>
        )}
      </Grupo>
      <Nota icone={Info} texto={
        `Exemplo, em um serviço de ${formatarMoeda(EXEMPLO)}: ${campos.reservaAtiva ? `a reserva sugerida é ${cobrado(campos.reservaModo, campos.reservaValor)}` : 'não há reserva'}`
        + (cobraCancelamento ? `, e ${quando} deve ${cobrado(campos.taxaModo, campos.taxaValor)}, se você confirmar.` : ', e cancelar ou faltar não custa nada.')
      } />
    </>
  );
}

// ── Saldo da cliente e repasse da taxa (109) ──────────────────

export type CamposSaldo = { saldoExpiraAtivo: boolean; saldoValidadeDias: string; regrasSaldo: RegrasSaldo };

export function SecaoSaldo({ campos, mudar }: { campos: CamposSaldo; mudar: (parte: Partial<CamposSaldo>) => void }) {
  const { C } = useTema();
  const { regrasSaldo } = campos;
  const mudarRegra = (parte: Partial<RegrasSaldo>) => mudar({ regrasSaldo: { ...regrasSaldo, ...parte } });
  return (
    <>
      <Text style={{ paddingHorizontal: 4, fontFamily: F.normal, fontSize: 14, lineHeight: 20, color: C.text3 }}>
        Pagamento adiantado e devolução viram saldo, que a cliente usa na comanda como forma de pagamento.
      </Text>
      <Grupo>
        <Alternar titulo="Saldo de cliente expira" apoio="Vale para os próximos lançamentos. Cada lançamento pode ter outra validade."
          valor={campos.saldoExpiraAtivo} aoMudar={v => mudar({ saldoExpiraAtivo: v })} />
        {campos.saldoExpiraAtivo && (
          <>
            <Entrada titulo="Validade (dias)" value={campos.saldoValidadeDias} onChangeText={v => mudar({ saldoValidadeDias: v.replace(/\D/g, '') })} placeholder="90" keyboardType="number-pad" />
            <Filtros margem={0} itens={PRAZOS_SALDO.map(p => ({ key: p.dias, label: p.label }))} ativo={campos.saldoValidadeDias} onChange={dias => mudar({ saldoValidadeDias: dias })} />
          </>
        )}
        {/* Sem a 109 estas escolhas não existem no banco: ficam escondidas e não são gravadas. */}
        {regrasSaldo.disponivel && (
          <Alternar titulo="Troco da comanda pode virar saldo" apoio="Na comanda, o troco pode ficar como saldo da cliente em vez de ser devolvido (só com cliente cadastrada)."
            valor={regrasSaldo.aceitaTroco} aoMudar={v => mudarRegra({ aceitaTroco: v })} />
        )}
      </Grupo>
      {regrasSaldo.disponivel && (
        <Grupo titulo="O saldo pode pagar">
          <View>
            {SALDO_PAGA.map(p => <Alternar key={p.key} titulo={p.label} valor={regrasSaldo[p.key]} aoMudar={v => mudarRegra({ [p.key]: v })} />)}
          </View>
        </Grupo>
      )}
    </>
  );
}

/** Quem paga a taxa do cartão: o estúdio ou, com o repasse, a cliente (109). Sem a 109 nada aparece. */
export function RepasseDaTaxa({ regras, mudar }: { regras: RegrasSaldo; mudar: (r: RegrasSaldo) => void }) {
  if (!regras.disponivel) return null;
  return (
    <Grupo titulo="Repasse da taxa">
      <Alternar titulo="Permitir repassar a taxa à cliente"
        apoio={`Cada pagamento no cartão ganha a opção na comanda. A cliente paga o acréscimo e o estúdio recebe o valor cheio. ${TEXTO_REPASSE}`}
        valor={regras.repassePermitido} aoMudar={v => mudar({ ...regras, repassePermitido: v })} />
      <Alternar titulo="Já vir marcado em todo pagamento no cartão" valor={regras.repassePermitido && regras.repassePadrao}
        disabled={!regras.repassePermitido} aoMudar={v => mudar({ ...regras, repassePadrao: v })} />
    </Grupo>
  );
}
