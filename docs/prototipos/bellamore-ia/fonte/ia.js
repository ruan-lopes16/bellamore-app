/* ─────────────────────────────────────────────────────────────
   Assistente (IA): conversa, relatórios, simulação, ações com confirmação e foto da nota.
   As respostas são roteirizadas, mas todos os números saem das mesmas contas das outras telas.
   ───────────────────────────────────────────────────────────── */
NAV.ia = ['Assistente', 'messages-square', 'J']; SETORES[0][1].push('ia'); ORDEM.splice(1, 0, 'ia');
Object.assign(U, { ia: [], iaQ: '', iaOuve: false, iaLimQ: null, iaCfg: { gestao: true, prof: true, mudar: true, resumo: true }, iaSalvos: [
  { nome: 'Fechamento por profissional', rep: 'Toda segunda, 8h', r: 'compar', st: { por: 'prof', per: 'dez', v: 'barras' } },
  { nome: 'O que mudou no lucro', rep: 'Todo dia 1º', r: 'explicar', st: {} },
  { nome: 'Serviços que rendem menos', rep: 'Quando eu abrir', r: 'margem', st: {} }] });

const PERS = { dez: ['Dezembro', ['2026-12-01', HOJE], '1 a 17/12'], nov: ['Novembro', ['2026-11-01', '2026-11-30'], '1 a 30/11'], dois: ['Os dois meses', ['2026-11-01', HOJE], '1/11 a 17/12'] };
const fonte = t => `<p class="ia-f">${ic('database', 15)}<span>${t}</span></p>`;
const chips = (rot, l, at, ac) => `<div class="ia-ch" role="group" aria-label="${rot}"><span>${rot}</span>${l.map(([k, n]) => `<button type="button" data-a="${ac}|${k}" aria-pressed="${k === at}">${n}</button>`).join('')}</div>`;
const acoesRel = i => `<div class="ia-a"><button type="button" class="bt m s" data-a="iaSalvar:${i}">${ic('bookmark', 16)}Salvar relatório</button><button type="button" class="bt m" data-a="exportar:Relatório do assistente">${ic('download', 16)}Exportar</button></div>`;
const feitoOk = (t, bt) => `<div class="nota v" data-e="pop">${ic('circle-check', 19)}<span class="cresce">${t}</span>${bt || ''}</div>`;

/* ── Contas das respostas ── */
function agrupar(por, per, pr) {
  const c = contas(per, pr), m = {}, poe = (k, v) => { const x = m[k] ||= { v: 0, n: 0 }; x.v += v; x.n++; };
  if (por === 'forma') return Object.entries(c.pag).map(([k, x]) => ({ n: nomeMetodo(k), v: x.v, q: x.n })).filter(x => x.v > 0).sort((a, b) => b.v - a.v);
  c.at.forEach(a => por === 'prof' ? poe(prof(a.prof).nome, a.valor) : por === 'dia' ? poe(maiu(DIASL[dt(a.dia).getDay()]), a.valor) : poe(serv(a.sv).nome, a.valor));
  D.extras.filter(e => noPer(e.dia, per) && (!pr || e.prof === pr)).forEach(e => poe(por === 'prof' ? prof(e.prof).nome : por === 'dia' ? maiu(DIASL[dt(e.dia).getDay()]) : e.nome, e.valor));
  return Object.entries(m).map(([n, x]) => ({ n, v: x.v, q: x.n })).sort((a, b) => b.v - a.v);
}
const rende = () => D.servicos.filter(s => s.ativo).map(s => { const p = atende().find(i => D.faz[i].includes(s.id)), com = s.preco * (prof(p)?.pct || 0) / 100, sobra = s.preco - s.custo - com; return { s, com, sobra, h: sobra / s.dur * 60 }; }).sort((a, b) => a.h - b.h);
const paraVoltar = () => D.clientes.filter(c => !c.arquivada && !D.contatadas.includes(c.id) && visitas(c.id).length && diasEntre(visitas(c.id)[0].dia, HOJE) > 40 && !D.agenda.some(a => a.cli === c.id && a.dia >= HOJE && vivos(a))).sort((a, b) => visitas(a.id)[0].dia.localeCompare(visitas(b.id)[0].dia)).slice(0, 4);
const convite = (c, tom) => { const v = visitas(c.id)[0], s = serv(v.sv).nome.toLowerCase(); return tom === 'direta' ? `Oi, ${primeiro(c.nome)}! Aqui é do Bellamore. Seu último horário de ${s} foi em ${br(v.dia)}. Quer marcar o próximo? Tenho vagas esta semana.` : `Oi, ${primeiro(c.nome)}, tudo bem? Aqui é do Bellamore. Lembramos de você por aqui: faz ${diasEntre(v.dia, HOJE)} dias desde o seu horário de ${s}. Se quiser voltar, separo um horário com carinho.`; };

/* ── Uma função por tipo de resposta: recebe a mensagem e a posição dela ── */
const R = {
  compar(m, i) {
    const s = m.st, pr = meuPr(), l = agrupar(s.por, PERS[s.per][1], pr), t = l.reduce((x, y) => x + y.v, 0), mx = l[0]?.v || 1, topo = l[0], n = { prof: 'por profissional', serv: 'por serviço', dia: 'por dia da semana', forma: 'por forma de pagamento' }[s.por];
    return `<p>${topo ? `<b>${topo.n}</b> ${s.por === 'forma' ? 'concentra' : 'lidera com'} ${din(topo.v)}, ${Math.round(topo.v / t * 100)}% do total${l[1] ? `. Em seguida vem ${l[1].n}, com ${din(l[1].v)}` : ''}.` : 'Não há registros nesse período.'}${pr ? ' São só os seus atendimentos.' : ''}</p>
    <section class="pn ia-p"><div class="fl ent quebra"><h3>Faturamento ${n}</h3><b class="num">${din(t)}</b></div>
      ${chips('Período', Object.entries(PERS).map(([k, x]) => [k, x[0]]), s.per, `iaSt:${i}|per`)}${chips('Agrupar por', [...(pr ? [] : [['prof', 'Profissional']]), ['serv', 'Serviço'], ['dia', 'Dia da semana'], ...(pr ? [] : [['forma', 'Pagamento']])], s.por, `iaSt:${i}|por`)}${chips('Ver como', [['barras', 'Barras'], ['tabela', 'Tabela']], s.v, `iaSt:${i}|v`)}
      ${s.v === 'tabela' ? `<div class="tb-r"><table class="tb ia-t"><thead><tr><th>Nome</th><th class="d">Qtd.</th><th class="d">Total</th><th class="d">Média</th></tr></thead><tbody>${l.map(x => `<tr><td>${x.n}</td><td class="d">${x.q}</td><td class="d num">${din(x.v)}</td><td class="d">${din(x.v / x.q)}</td></tr>`).join('')}</tbody></table></div>`
        : `<ul class="ia-b">${l.slice(0, 8).map(x => `<li data-k="${x.n}" data-f><span class="fl ent"><span class="corta">${x.n}</span><b class="num">${din(x.v)}</b></span>${barra(x.v / mx * 100)}</li>`).join('')}</ul>${l.length > 8 ? `<p class="aux pq">Mais ${l.length - 8} na tabela.</p>` : ''}`}
      ${acoesRel(i)}</section>${fonte(s.por === 'forma' ? `Pagamentos recebidos de ${PERS[s.per][2]}.` : `Atendimentos concluídos e extras de comanda, ${PERS[s.per][2]}. Venda de produto não entra.`)}`;
  },
  explicar(m, i) {
    const a = contas(['2026-11-01', '2026-11-17']), b = contas(['2026-12-01', HOJE]), d = b.lucro - a.lucro;
    const l = [['Serviços e extras', b.servicos + b.extras - a.servicos - a.extras], ['Venda de produtos', b.vendas - a.vendas], ['Reservas e saldo de clientes', b.taxas + b.saldo - a.taxas - a.saldo], ['Despesas pagas', a.despesas - b.despesas], ['Comissões', a.comissoes - b.comissoes], ['Taxas de cartão', a.cartao - b.cartao]].filter(x => Math.abs(x[1]) >= 1).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])), mx = Math.max(...l.map(x => Math.abs(x[1])));
    return `<p>O lucro ${d >= 0 ? 'subiu' : 'caiu'} <b>${din(Math.abs(d))}</b> em relação aos mesmos dias de novembro. O que mais pesou foi <b>${l[0][0].toLowerCase()}</b>, que ${l[0][1] >= 0 ? 'ajudou' : 'tirou'} ${din(Math.abs(l[0][1]))}.</p>
    <section class="pn ia-p"><div class="fl ent quebra"><h3>De novembro para dezembro</h3><span>${din(a.lucro)} para <b class="num">${din(b.lucro)}</b></span></div>
      <ul class="ia-d">${l.map(([n, v]) => `<li><span>${n}</span><i class="${v >= 0 ? 'mais' : 'menos'}" aria-hidden="true"><i style="width:${Math.abs(v) / mx * 50}%"></i></i><b class="num ${v >= 0 ? 'pos' : 'neg'}">${v >= 0 ? '+\u00a0' : ''}${din(v)}</b></li>`).join('')}</ul>${acoesRel(i)}</section>
    ${fonte('Contas do Financeiro, de 1 a 17 de cada mês. Lucro antes das retiradas.')}<div class="ia-s">${pergunta('Quais serviços rendem menos por hora?')}${pergunta('E se a comissão da Beatriz for 45%?')}</div>`;
  },
  simular(m, i) {
    const p = prof('bia'), c = contas(['2026-12-01', HOJE]), base = comissoesDe('bia', ['2026-12-01', HOJE]), nova = base.bruto * m.st.pct / 100, dif = nova - base.total;
    return `<p>Com <b>${m.st.pct}%</b>, a comissão de Beatriz em dezembro ${Math.abs(dif) < .01 ? 'fica como está hoje' : `${dif > 0 ? 'subiria' : 'cairia'} ${din(Math.abs(dif))}, e o lucro ${dif > 0 ? 'cairia' : 'subiria'} o mesmo valor`}.</p>
    <section class="pn ia-p"><h3>Simulação, nada é salvo</h3><label class="ia-sl"><span class="fl ent"><span>Comissão de ${primeiro(p.nome)}</span><b class="num">${m.st.pct}%</b></span><input type="range" min="20" max="60" step="1" value="${m.st.pct}" data-i="iaSim:${i}" aria-label="Porcentagem de comissão"></label>
      <dl class="ia-n"><div class="aux pq"><dt></dt><dd>hoje, ${p.pct}%</dd><dd>com ${m.st.pct}%</dd></div><div><dt>Comissão</dt><dd>${din(base.total)}</dd><dd class="num">${din(nova)}</dd></div><div><dt>Lucro do estúdio</dt><dd>${din(c.lucro)}</dd><dd class="num">${din(c.lucro - dif)}</dd></div></dl></section>
    ${fonte(`${plural(base.l.length, 'serviço', 'serviços')} de Beatriz, de 1 a 17/12. A comissão atual continua em ${p.pct}%.`)}`;
  },
  margem(m, i) {
    const l = rende(), x = l[0];
    return `<p><b>${x.s.nome}</b> é o que menos rende: sobram ${din(x.sobra)} em ${dur(x.s.dur)}, ou ${din(x.h)} por hora de cadeira.</p>
    <section class="pn ia-p"><h3>O que sobra por serviço</h3><div class="tb-r"><table class="tb ia-t"><thead><tr><th>Serviço</th><th class="d op">Preço</th><th class="d">Sobra</th><th class="d">Por hora</th></tr></thead><tbody>${l.slice(0, 6).map(y => `<tr><td>${y.s.nome}</td><td class="d op">${din(y.s.preco)}</td><td class="d">${din(y.sobra)}</td><td class="d num">${din(y.h)}</td></tr>`).join('')}</tbody></table></div>${acoesRel(i)}</section>
    ${fonte('Preço menos material cadastrado e comissão. Aluguel, taxa de cartão e outras contas fixas não entram.')}<div class="ia-s">${pergunta('Aumente 10% nos serviços de sobrancelhas')}</div>`;
  },
  precos(m, i) {
    const s = m.st, l = s.ids.map(serv), novo = x => s.arred ? Math.round((s.de[x.id] * (1 + s.pct / 100)) / 5) * 5 : cent(s.de[x.id] * (1 + s.pct / 100)), ok = s.alvo && s.ids.filter(k => !s.fora.includes(k)).every(k => serv(k).preco === s.alvo[k]);
    if (ok) { const n = s.ids.length - s.fora.length; return feitoOk(`<b>${plural(n, 'preço atualizado', 'preços atualizados')}.</b> Vale para os próximos horários. Os já marcados ficam com o valor combinado.`, `<button type="button" class="bt m" data-a="iaPrVolta:${i}">Voltar aos antigos</button>`); }
    return `<p>Preparei a mudança. Confira antes: <b>nada foi alterado ainda</b>.</p><section class="pn ia-p conf"><h3>Preços de sobrancelhas</h3>${chips('Aumento', [[5, '5%'], [10, '10%'], [15, '15%']], s.pct, `iaSt:${i}|pct`)}
      <ul class="ia-l">${l.map(x => `<li><label class="fl"><input type="checkbox" class="cx" data-i="iaFora:${i}|${x.id}" ${s.fora.includes(x.id) ? '' : 'checked'}><span class="cresce">${x.nome}</span><span class="aux">${din(s.de[x.id])}</span>${ic('arrow-right', 15)}<b class="num">${din(novo(x))}</b></label></li>`).join('')}</ul>
      <label class="ch"><input type="checkbox" data-i="iaArr:${i}" ${s.arred ? 'checked' : ''}>Arredondar de 5 em 5 reais</label>
      <div class="ia-a"><button type="button" class="bt p" data-a="iaPrOk:${i}" ${s.fora.length === s.ids.length ? 'disabled' : ''}>Alterar ${plural(s.ids.length - s.fora.length, 'preço', 'preços')}</button><button type="button" class="bt" data-a="iaTira:${i}">Descartar</button></div></section>${fonte('Serviços ativos da categoria. A mudança entra no histórico com o seu nome.')}`;
  },
  agendar(m, i) {
    const s = m.st, c = cliente(s.cli), sv = serv(s.sv), a = s.id && atend(s.id);
    if (a) return feitoOk(`<b>${c.nome} está marcada</b> para ${longa(a.dia)}, às ${hhmm(a.ini)}, com ${prof(a.prof).nome}.`, `<button type="button" class="bt m" data-a="diaAg:${a.dia}">Ver na agenda</button>`);
    const lv = livres(s.dia, s.prof, sv.dur), perto = lv.slice().sort((x, y) => Math.abs(x - 900) - Math.abs(y - 900)), op = [perto[0], ...perto.filter(h => Math.abs(h - perto[0]) >= 60 ).slice(0, 2)].filter(h => h != null).sort((x, y) => x - y), h = s.ini ?? perto[0];
    if (h == null) return `<p>${prof(s.prof).nome} não tem horário livre em ${longa(s.dia)}.</p>`;
    return `<p>${lv.includes(900) ? 'O horário está livre.' : `Às 15:00 ${primeiro(prof(s.prof).nome)} está ocupada. O mais perto é ${hhmm(perto[0])}.`} Confira para marcar.</p><section class="pn ia-p conf"><div class="fl">${rt(c, 46)}<span class="cresce"><b class="forte" style="font-size:16px">${c.nome}</b><br><span class="aux">${sv.nome}, ${dur(sv.dur)}, ${din(sv.preco)}</span></span></div>
      <dl class="dt"><div><dt>${ic('calendar-days', 18)}Dia</dt><dd>${maiu(longa(s.dia))}</dd></div><div><dt>${ic('user-round', 18)}Com</dt><dd>${prof(s.prof).nome}</dd></div></dl>${chips('Horário', op.map(x => [x, hhmm(x)]), h, `iaSt:${i}|ini`)}
      <div class="ia-a"><button type="button" class="bt p" data-a="iaAgOk:${i}|${h}">Marcar às ${hhmm(h)}</button><button type="button" class="bt" data-a="novoPara:${c.id}">Abrir formulário</button></div></section>${fonte('Agenda, bloqueios e horário de funcionamento.')}`;
  },
  voltar(m, i) {
    const s = m.st, l = s.ids.map(cliente), n = l.filter(c => !D.contatadas.includes(c.id)).length;
    if (!l.length) return '<p>Nenhuma cliente está sumida agora. Todas têm visita recente ou horário marcado.</p>';
    return `<p>${n ? `Separei <b>${plural(n, 'cliente', 'clientes')}</b> sem visita há mais de 40 dias e sem horário marcado.` : 'Você já chamou todas desta lista.'} As mensagens são rascunhos: <b>você revisa e envia</b>.</p><section class="pn ia-p"><h3>Para chamar de volta</h3>${chips('Tom', [['carinhosa', 'Carinhosa'], ['direta', 'Direta']], s.tom, `iaTom:${i}`)}
      <ul class="ia-v">${l.map(c => { const f = D.contatadas.includes(c.id), v = visitas(c.id)[0]; return `<li data-k="${c.id}"><div class="fl">${rt(c, 40)}<span class="cresce"><b class="forte">${c.nome}</b><br><span class="aux pq">${serv(v.sv).nome}, há ${diasEntre(v.dia, HOJE)} dias</span></span>${f ? `<span class="sl v">${ic('check', 14)}Chamada</span>` : `<button type="button" class="bt m" data-a="iaZap:${c.id}">${ic('message-circle', 16)}Abrir no WhatsApp</button>`}</div>${f ? '' : `<textarea class="in" rows="3" data-i="iaMsg:${i}|${c.id}" aria-label="Mensagem para ${c.nome}">${esc(s.msg[c.id] ?? convite(c, s.tom))}</textarea>`}</li>`; }).join('')}</ul></section>${fonte('Última visita e agenda. Anamnese e observações não são usadas.')}`;
  },
  nota(m) {
    const t = cent(NOTA.reduce((s, x) => s + x[3], 0));
    return `<p>Li a nota da <b>Casa da Beleza</b>, de 16/12: ${plural(NOTA.length, 'produto', 'produtos')}, ${din(t)}. Um item precisa da sua confirmação.</p><section class="pn ia-p conf"><h3>O que encontrei</h3><ul class="ia-l">${NOTA.map(([p, q, un, v, lido, duv]) => `<li class="fl">${desenho(prod(p), 38)}<span class="cresce"><b class="forte">${prod(p).nome}</b><br><span class="aux pq">Na nota: “${lido}”</span>${duv ? `<br><span class="sl a" style="margin-top:4px">${ic('circle-question-mark', 14)}É este produto?</span>` : ''}</span><span style="text-align:right">${q} ${un}<br><b class="num">${din(v)}</b></span></li>`).join('')}</ul>
      <div class="ia-a"><button type="button" class="bt p" data-a="iaNotaOk">Conferir e salvar</button><button type="button" class="bt" data-a="iaFoto">Trocar foto</button></div></section>${fonte('Nada entra no estoque nem no Financeiro até você salvar no “Comprei”.')}`;
  },
  ajuda() { return `<p>Abra a comanda fechada pelo dia em que ela aconteceu e toque em <b>Editar</b>.</p><ol class="ia-o"><li>Em Comanda, volte até o dia do atendimento.</li><li>Abra a comanda fechada e toque em Editar.</li><li>Mude o que precisar e confira o resumo antes de salvar.</li></ol><p class="nota l">${ic('info', 18)}<span>A diferença de valor entra no mês atual como ajuste. O mês original não muda.</span></p><div class="ia-a"><button type="button" class="bt p" data-a="ir:comanda">${ic('receipt', 17)}Ir para Comanda</button></div>`; },
  sempode() { return `<p>Seu acesso não inclui os números do estúdio. Posso mostrar o seu faturamento, as suas comissões e a sua agenda.</p><div class="ia-s">${pergunta('Quanto eu faturei por serviço?')}${pergunta('Quem posso chamar de volta?')}</div>`; },
  semacao() { return '<p>A dona desligou as mudanças pelo assistente. Você ainda pode fazer isso pela própria tela.</p>'; },
  saude() { return `<p>Não leio a ficha de anamnese nem indico tratamento. São dados de saúde e ficam fora do assistente.</p><div class="ia-a"><button type="button" class="bt" data-a="ir:clientes">${ic('users', 17)}Abrir Clientes</button></div>`; },
  naosei() { return `<p>Neste protótipo, respondo só aos exemplos abaixo. No app, você poderá perguntar com as suas palavras.</p><div class="ia-s">${exemplos().flatMap(g => g[2]).slice(0, 5).map(pergunta).join('')}</div>`; },
};
const NOTA = [['pads', 10, 'pares', 28, 'PAD GEL CILIOS C/10'], ['mascara', 500, 'g', 152.5, 'MASC CALMANTE 500G'], ['luvas', 1, 'caixa', 64.9, 'LUVA NITR P CX50', true]];

/* ── Da pergunta para a resposta ── */
function entender(q) {
  const t = semAcento(q), tem = (...l) => l.some(x => t.includes(x)), g = gestao();
  if (tem('anamnese', 'alergi', 'tratamento')) return ['saude', {}];
  if (tem('reabr', 'como faco', 'como eu')) return ['ajuda', {}];
  if (tem('marque', 'marca ', 'agende')) return U.iaCfg.mudar ? ['agendar', { cli: 'c2', sv: 'hidra', prof: 'ana', dia: mais(HOJE, 1) }] : ['semacao', {}];
  if (tem('chamar', 'sumid', 'voltar', 'de volta')) return ['voltar', { ids: paraVoltar().map(c => c.id), tom: 'carinhosa', msg: {} }];
  if (tem('aumente', 'reajust')) { if (!g) return ['sempode', {}]; if (!U.iaCfg.mudar) return ['semacao', {}]; const l = D.servicos.filter(s => s.cat === 'sobrancelhas' && s.ativo); return ['precos', { ids: l.map(s => s.id), de: Object.fromEntries(l.map(s => [s.id, s.preco])), pct: 10, fora: [], arred: false }]; }
  if (tem('e se', 'simul')) return g ? ['simular', { pct: 45 }] : ['sempode', {}];
  if (tem('rende', 'margem', 'sobra')) return g ? ['margem', {}] : ['sempode', {}];
  if (tem('lucro', 'por que', 'porque')) return g ? ['explicar', {}] : ['sempode', {}];
  if (tem('fatur', 'compar', 'relatorio', 'vend')) return ['compar', { por: tem('servico') || !g ? 'serv' : tem('dia da semana') ? 'dia' : tem('pagamento') ? 'forma' : 'prof', per: tem('novembro') ? 'nov' : 'dez', v: 'barras' }];
  return ['naosei', {}];
}
const PASSO_IA = { compar: 'Somando os atendimentos', explicar: 'Comparando os dois meses', simular: 'Refazendo as contas', margem: 'Calculando o que sobra', precos: 'Separando os serviços', agendar: 'Olhando a agenda', voltar: 'Procurando quem não voltou', nota: 'Conferindo os produtos' };
const exemplos = () => gestao() ? [
  ['Entender os números', 'chart-column', ['Compare o faturamento por profissional', 'Por que o lucro mudou?', 'Quais serviços rendem menos por hora?', 'E se a comissão da Beatriz for 45%?']],
  ['Resolver sem sair daqui', 'list-checks', ['Marque a Júlia com a Ana amanhã às 15h', 'Aumente 10% nos serviços de sobrancelhas', 'Quem posso chamar de volta?', 'Como reabro uma comanda?']],
] : [['Sobre o seu trabalho', 'chart-column', ['Quanto eu faturei por serviço?', 'Quem posso chamar de volta?']], ['Usar o app', 'list-checks', ['Como reabro uma comanda?']]];
/** Sugestões mudam com a tela de onde a pessoa chamou. */
const daTela = () => { const g = gestao(); return ({ financeiro: ['Por que o lucro mudou?', 'Compare o faturamento por forma de pagamento'], relatorios: ['Compare o faturamento por profissional', 'Compare o faturamento por dia da semana'], servicos: ['Quais serviços rendem menos por hora?', 'Aumente 10% nos serviços de sobrancelhas'], comissoes: g ? ['E se a comissão da Beatriz for 45%?'] : ['Quanto eu faturei por serviço?'], clientes: ['Quem posso chamar de volta?'], cliente: ['Quem posso chamar de volta?'], agenda: ['Marque a Júlia com a Ana amanhã às 15h', 'Quem posso chamar de volta?'], comanda: ['Como reabro uma comanda?'] })[U.rota] || exemplos().flatMap(x => x[2]).slice(0, 3); };
function pergunta(t) { return `<button type="button" class="ia-q" data-a="iaP:${esc(t)}"><span>${t}</span>${ic('arrow-right', 16)}</button>`; }

const conversa = () => U.ia.map((m, i) => m.fora ? '' : `<article class="ia-m" data-k="m${m.id}" data-e>${m.q ? `<h2 class="ia-u">${m.foto ? ic('image', 17) : ''}${esc(m.q)}</h2>` : ''}<div class="ia-r" aria-live="polite">${m.pensa ? `<p class="ia-w" role="status"><i></i>${PASSO_IA[m.r] || 'Procurando'}…</p>` : R[m.r](m, i)}</div></article>`).join('');
const campoIA = () => `<form class="ia-c" data-a="iaEnviar">${podeVer('estoque') ? `<button type="button" class="tq" data-a="iaFoto" aria-label="Enviar foto de uma nota" data-dica="Foto da nota">${ic('camera', 20)}</button>` : ''}<input data-i="iaQ" data-foco value="${esc(U.iaQ)}" placeholder="${U.iaOuve ? 'Ouvindo…' : 'Pergunte ou peça algo'}" aria-label="Pergunte ou peça algo" autocomplete="off"><button type="button" class="tq" data-a="iaVoz" aria-pressed="${U.iaOuve}" aria-label="Falar" data-dica="Falar">${ic('mic', 20)}</button><button class="bt p q" aria-label="Enviar">${ic('arrow-up', 20)}</button></form>`;

/* ── Tela inteira ── */
T.ia = {
  semCriar: true, vazio: ['messages-square', 'Ainda sem dados para consultar', 'Com os primeiros atendimentos, o assistente começa a responder sobre o seu estúdio.'],
  ver() {
    const g = gestao(), lista = `<section class="pn"><div class="pn-t"><h2>Relatórios salvos</h2></div><ul>${U.iaSalvos.map((s, n) => `<li><button type="button" class="li" data-a="iaAbre:${n}"><span class="cresce"><b class="forte">${esc(s.nome)}</b><span class="aux pq">${s.rep}</span></span>${ic('chevron-right', 18, 'seta')}</button></li>`).join('')}</ul></section>`;
    return `<div class="ia ${U.ia.length ? '' : 'novo'}">${cab('Assistente', U.ia.length ? '' : g ? 'Pergunte sobre o estúdio, monte um relatório ou peça uma mudança.' : 'Pergunte sobre os seus atendimentos, comissões e clientes.', `${U.ia.length ? `<button type="button" class="bt" aria-label="Nova conversa" data-a="iaNova">${ic('plus', 17)}<span class="ia-nv">Nova conversa</span></button>` : ''}${g ? `<button type="button" class="bt q ia-sv" data-a="iaSalvosV" aria-label="Relatórios salvos" data-dica="Relatórios salvos">${ic('bookmark', 18)}</button>` : ''}${U.perfil === 'ana' ? `<button type="button" class="bt q" data-a="iaAjustes" aria-label="Ajustes do assistente" data-dica="Ajustes">${ic('sliders-horizontal', 18)}</button>` : ''}`)}
      <div class="ia-g ${g ? '' : 'so'}"><div class="ia-col"><div class="ia-fio">${U.ia.length ? conversa() : exemplos().map(([t, i, l]) => `<section class="ia-ex"><h2>${ic(i, 18)}${t}</h2>${l.map(pergunta).join('')}</section>`).join('') + (podeVer('estoque') ? `<button type="button" class="pn ia-ft toca" data-a="iaFoto"><span class="ico-p v" style="width:46px;height:46px">${ic('camera', 22)}</span><span class="cresce"><b class="forte">Fotografar uma nota de compra</b><br><span class="aux">Preencho o “Comprei” e você só confere.</span></span>${ic('arrow-right', 18)}</button>` : '')}</div><div class="ia-pe">${campoIA()}<p class="aux pq">Confira antes de decidir. Nenhuma mudança é feita sem a sua confirmação.</p></div></div>${g ? `<aside class="ia-lado">${lista}</aside>` : ''}</div></div>`;
  },
};
A.iaSalvosV = () => abrir({ tipo: 'gaveta', rotulo: 'Relatórios salvos', ver: () => `${cmT('Relatórios salvos')}<div class="cm-c"><ul>${U.iaSalvos.map((s, n) => `<li><button type="button" class="li" style="padding-inline:0" data-a="iaAbre:${n}"><span class="cresce"><b class="forte">${esc(s.nome)}</b><span class="aux pq">${s.rep}</span></span>${ic('chevron-right', 18, 'seta')}</button></li>`).join('')}</ul></div>` });

/* ── Painel ao lado, de qualquer tela ── */
const painelIA = () => camadas.find(c => c.ia);
A.ia = () => {
  if (U.rota === 'ia') return $('#tela [data-i=iaQ]')?.focus(); if (painelIA()) return fecharTudo(); fecharTudo();
  const c = abrir({ tipo: 'gaveta', rotulo: 'Assistente', ver: () => `<div class="cm-t"><h2>Assistente</h2>${U.ia.length ? `<button type="button" class="tq" data-a="iaNova" aria-label="Nova conversa" data-dica="Nova conversa">${ic('plus', 20)}</button>` : ''}<button type="button" class="tq" data-a="ir:ia" aria-label="Abrir em tela inteira" data-dica="Tela inteira">${ic('maximize-2', 18)}</button><button type="button" class="tq" data-a="fechar" aria-label="Fechar">${ic('x', 20)}</button></div><div class="cm-c ia-fio">${U.ia.length ? conversa() : `<p class="aux">Você está em <b class="forte">${T[U.rota].titulo || NAV[U.rota]?.[0]}</b>. Algumas ideias para esta tela:</p><div class="ia-s">${daTela().map(pergunta).join('')}</div>`}</div><div class="ia-pe">${campoIA()}</div>` });
  c.ia = true; c.el.classList.add('ia-gav');
};
let seqIA = 0;
function perguntar(q, r, st, op = {}) {
  const m = { id: ++seqIA, q, r, st, pensa: true, ...op }; U.ia.push(m); U.iaQ = ''; $$('[data-i=iaQ]').forEach(e => { e.value = ''; });
  if (U.rota !== 'ia' && !painelIA()) A.ia(); else pintar();
  const vai = () => { const e = $(`${painelIA() ? '.ia-gav' : '#tela'} [data-k="m${m.id}"]`); if (e) e.scrollIntoView({ block: 'start', behavior: calmo() ? 'auto' : 'smooth' }); };
  vai(); setTimeout(() => { m.pensa = false; pintar(); vai(); }, calmo() ? 250 : 850);
}
A.iaP = q => perguntar(q, ...entender(q));
A.iaEnviar = () => { const q = U.iaQ.trim(); if (q) A.iaP(q); else negar($('.ia-c')); }; E.iaQ = v => { U.iaQ = v; };
A.iaPal = () => A.iaP(U.pq.trim());
A.iaNova = () => { U.ia = []; pintar(); $('[data-i=iaQ]')?.focus(); };
A.iaTira = i => { U.ia[i].fora = true; if (U.ia.every(m => m.fora)) U.ia = []; pintar(); avisar('Descartado. Nada foi alterado.', { icone: 'x' }); };
A.iaVoz = () => { if (U.iaOuve) { U.iaOuve = false; return pintar(); } U.iaOuve = true; pintar(); setTimeout(() => { if (!U.iaOuve) return; U.iaOuve = false; U.iaQ = gestao() ? 'Marque a Júlia com a Ana amanhã às 15h' : 'Quem posso chamar de volta?'; $$('[data-i=iaQ]').forEach(e => { e.value = U.iaQ; }); pintar(); avisar('Fala simulada. Confira o texto e envie.', { icone: 'mic' }); }, 1700); };
A.iaSt = s => { const [i, k, v] = s.split('|'); U.ia[i].st[k] = /^\d+$/.test(v) ? +v : v; pintar(); };
A.iaTom = s => { const [i, v] = s.split('|'); Object.assign(U.ia[i].st, { tom: v, msg: {} }); pintar(); };
E.iaMsg = (v, s) => { const [i, c] = s.split('|'); U.ia[i].st.msg[c] = v; }; E.iaSim = (v, i) => { U.ia[i].st.pct = +v; pintar(); };
E.iaFora = (v, s) => { const [i, k] = s.split('|'), st = U.ia[i].st; st.fora = v ? st.fora.filter(x => x !== k) : [...st.fora, k]; pintar(); }; E.iaArr = (v, i) => { U.ia[i].st.arred = v; pintar(); };
A.iaPrOk = i => { const s = U.ia[i].st, f = k => s.arred ? Math.round(s.de[k] * (1 + s.pct / 100) / 5) * 5 : cent(s.de[k] * (1 + s.pct / 100)); s.alvo = Object.fromEntries(s.ids.map(k => [k, f(k)])); mudar(() => s.ids.filter(k => !s.fora.includes(k)).forEach(k => { serv(k).preco = s.alvo[k]; }), 'Preços atualizados.'); };
A.iaPrVolta = i => { const s = U.ia[i].st; mudar(() => s.ids.filter(k => !s.fora.includes(k)).forEach(k => { serv(k).preco = s.de[k]; }), 'Preços antigos de volta.', { icone: 'undo-2' }); };
A.iaAgOk = x => { const [i, h] = x.split('|').map(Number), s = U.ia[i].st, sv = serv(s.sv); s.id = 'ia' + Date.now(); mudar(() => D.agenda.push({ id: s.id, dia: s.dia, ini: h, fim: h + sv.dur, prof: s.prof, cli: s.cli, sv: s.sv, valor: sv.preco, status: 'agendado', mais: [], obs: '' }), `${primeiro(cliente(s.cli).nome)} agendada: ${br(s.dia)}, ${hhmm(h)}.`, { icone: 'calendar-check' }); };
A.iaZap = id => { A.contatar(id); A.whats(primeiro(cliente(id).nome)); };
A.iaAbre = n => { const s = U.iaSalvos[n]; if (camadas.length) fecharTudo(); perguntar(s.nome, s.r, { ...s.st }); };

/* ── Salvar relatório ── */
A.iaSalvar = i => {
  const m = U.ia[i]; U.iaS = { nome: m.q.replace(/\?$/, ''), rep: 'Quando eu abrir', app: true, mail: false };
  abrir({ rotulo: 'Salvar relatório', larg: 460, ver: () => { const f = U.iaS, r = f.rep !== 'Quando eu abrir'; return `${cmT('Salvar relatório')}<form class="cm-c pilha" data-a="iaSalvarOk:${i}"><label class="cp">Nome<input class="in" data-foco data-i="iaS:nome" value="${esc(f.nome)}" autocomplete="off"></label><div class="cp">Atualizar<div class="fi" role="group">${['Quando eu abrir', 'Toda segunda, 8h', 'Todo dia 1º'].map(x => `<button type="button" data-a="iaRep:${x}" aria-pressed="${f.rep === x}">${x}</button>`).join('')}</div></div>${r ? `<div class="pilha" data-k="r" data-e="altura" style="gap:8px"><label class="ch"><input type="checkbox" data-i="iaS:app" ${f.app ? 'checked' : ''}>Avisar no app</label><label class="ch"><input type="checkbox" data-i="iaS:mail" ${f.mail ? 'checked' : ''}>Enviar por e-mail em PDF</label></div>` : ''}<button hidden></button></form><div class="cm-p"><button type="button" class="bt" data-a="fechar">Cancelar</button><button type="button" class="bt p" data-a="iaSalvarOk:${i}" ${f.nome.trim() ? '' : 'disabled'}>Salvar</button></div>`; } });
};
E.iaS = (v, k) => { U.iaS[k] = v; pintar(); }; A.iaRep = v => { U.iaS.rep = v; pintar(); };
A.iaSalvarOk = i => { const f = U.iaS, m = U.ia[i]; if (!f.nome.trim()) return; U.iaSalvos.unshift({ nome: f.nome.trim(), rep: f.rep, r: m.r, st: { ...m.st } }); fechar(); pintar(); avisar('Relatório salvo no Assistente.', { icone: 'bookmark' }); };

/* ── Foto da nota ── */
A.iaFoto = () => {
  if (!podeVer('estoque')) return avisar('Seu perfil não tem acesso ao estoque.', { icone: 'lock' }); U.iaLe = false;
  abrir({ rotulo: 'Foto da nota', larg: 440, ver: () => `${cmT('Foto da nota')}<div class="cm-c"><div class="ia-nota ${U.iaLe ? 'le' : ''}"><div class="papel"><b>CASA DA BELEZA LTDA</b><span>16/12/2026 14:32</span><hr>${NOTA.map(x => `<span class="fl ent"><span>${x[4]}</span><span>${nbr(x[3])}</span></span>`).join('')}<hr><span class="fl ent"><b>TOTAL</b><b>${nbr(NOTA.reduce((t, x) => t + x[3], 0))}</b></span><span>PIX</span></div></div><p class="aux" style="margin-top:14px" role="status">${U.iaLe ? 'Lendo os produtos…' : 'Exemplo de nota. No app, abre a câmera ou a galeria.'}</p></div><div class="cm-p"><button type="button" class="bt" data-a="fechar">Cancelar</button><button type="button" class="bt p" data-a="iaLer" ${U.iaLe ? 'disabled' : ''}>Ler esta nota</button></div>` });
 
};
A.iaLer = () => { U.iaLe = true; pintar(); setTimeout(() => { if (camadas.at(-1)?.rotulo !== 'Foto da nota') return; fechar(true); perguntar('Foto da nota de compra', 'nota', {}, { foto: true }); }, calmo() ? 300 : 1500); };
A.iaNotaOk = () => { A.compra(); U.cp.l = NOTA.map(([p, q, un, v]) => ({ p, q, v, cx: un === 'caixa' })); U.cp.forn = 'Casa da Beleza'; U.cp.dia = '2026-12-16'; pintar(); };

/* ── Ajustes: só a dona ── */
A.iaAjustes = () => abrir({ tipo: 'gaveta', rotulo: 'Ajustes do assistente', ver: () => { const c = U.iaCfg, ch = (k, t, s) => `<label class="ia-aj"><span class="cresce"><b class="forte">${t}</b><br><span class="aux pq">${s}</span></span><span class="ch"><input type="checkbox" data-i="iaCfg:${k}" ${c[k] ? 'checked' : ''}></span></label>`; return `${cmT('Ajustes do assistente')}<div class="cm-c"><h3>Uso em dezembro</h3><div class="fl ent" style="margin:8px 0 6px"><span>142 de 500 perguntas</span><span class="aux pq">volta a zero em 1º/01</span></div>${barra(28.4)}<p class="aux pq" style="margin:6px 0 20px">Números de exemplo. Ao chegar no limite, o assistente pausa e o resto do app continua normal.</p>
  <h3>Quem pode usar</h3>${ch('gestao', 'Gestão', 'Segue as permissões de cada pessoa')}${ch('prof', 'Profissionais', 'Só os próprios atendimentos, comissões e clientes')}<h3 style="margin-top:20px">O que pode fazer</h3>${ch('mudar', 'Preparar mudanças', 'Agendar e trocar preços, sempre com confirmação')}${ch('resumo', 'Mostrar avisos nas telas', 'No Início e na ficha da cliente')}
  <p class="nota l" style="margin-top:20px">${ic('lock', 18)}<span><b>Sempre fora do assistente:</b> anamnese, observações da cliente e senhas. Isso não pode ser ligado.</span></p></div>`; } });
E.iaCfg = (v, k) => { U.iaCfg[k] = v; pintar(); };
const usaIA = () => U.perfil === 'ana' || U.iaCfg[gestao() ? 'gestao' : 'prof'];
const btIA = () => usaIA() ? `<button type="button" class="tq" data-k="ia" data-a="ia" aria-label="Perguntar ao assistente" data-dica="Assistente|Ctrl I">${ic('messages-square', 20)}</button>` : '';

addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i' && !e.shiftKey && !T[U.rota].fora && usaIA()) { e.preventDefault(); A.ia(); } });

/* ── Dentro das telas que já existem ── */
const linhaIA = (i, t, s, q, b) => `<li class="li"><span class="ico-p">${ic(i, 18)}</span><span class="cresce"><b class="forte">${t}</b><span class="aux pq">${s}</span></span><button type="button" class="bt m" data-a="iaP:${esc(q)}">${b}</button></li>`;
const inicio0 = T.inicio.ver;
T.inicio.ver = function () {
  const h = inicio0.call(this); if (!usaIA() || !U.iaCfg.resumo) return h;
  const n = paraVoltar().length, x = gestao() && rende()[0], l = [];
  if (x) l.push(linhaIA('clock', `${x.s.nome} rende ${curto(x.h)} por hora`, `É o menor entre os seus serviços. O melhor rende ${curto(rende().at(-1).h)}.`, 'Quais serviços rendem menos por hora?', 'Ver serviços'));
  if (n) l.push(linhaIA('heart', `${plural(n, 'cliente pode', 'clientes podem')} voltar`, 'Mais de 40 dias sem visita e sem horário marcado.', 'Quem posso chamar de volta?', 'Ver mensagens'));
  return h.replace('<div class="gr g2" style="margin-top:16px">', `<section class="pn" style="margin-top:16px" aria-label="O assistente percebeu"><div class="pn-t"><h2>O assistente percebeu</h2></div><ul>${l.join('')}</ul></section>$&`);
};
const cliente0 = T.cliente.ver;
T.cliente.ver = function () {
  const h = cliente0.call(this), c = cliente(U.arg) || D.clientes[0], v = visitas(c.id); if (!usaIA() || !U.iaCfg.resumo || !v.length) return h;
  const conta = {}; v.forEach(a => conta[a.sv] = (conta[a.sv] || 0) + 1); const fav = Object.entries(conta).sort((a, b) => b[1] - a[1])[0], pv = D.vendidos.find(p => p.cli === c.id && sitPac(p) === 'ativo'), sd = saldoDe(c.id);
  const f = [`Veio ${plural(v.length, 'vez', 'vezes')}, a última há ${plural(diasEntre(v[0].dia, HOJE), 'dia', 'dias')}, para ${serv(v[0].sv).nome.toLowerCase()} com ${primeiro(prof(v[0].prof).nome)}.`, fav[1] > 1 ? `O que mais faz é ${serv(fav[0]).nome.toLowerCase()}.` : '', pv ? `Tem ${plural(livresPac(pv), 'sessão', 'sessões')} no pacote ${pacote(pv.pac).nome}, até ${br(pv.vence)}.` : '', sd > 0 ? `Tem ${din(sd)} de saldo para usar.` : ''].filter(Boolean).join(' ');
  return h.replace('</header>', `</header><section class="pn ia-res" aria-label="Resumo do assistente"><span class="ico-p">${ic('messages-square', 18)}</span><div class="cresce"><h2>Antes de atender</h2><p>${f}</p><p class="aux pq">Resumo do assistente. Alergias e cuidados ficam na aba Anamnese.</p></div></section>`);
};
const rel0 = T.relatorios.ver;
T.relatorios.ver = function () { return rel0.call(this).replace('<button type="button" class="bt q" data-a="exportar:Relatório"', m => (usaIA() ? `<button type="button" class="bt s" data-a="ia">${ic('messages-square', 17)}Montar relatório</button>` : '') + m); };
const compra0 = A.compra;
A.compra = s => { compra0(s); const c = camadas.at(-1), v0 = c.ver; c.ver = () => usaIA() && podeVer('estoque') ? v0().replace('<ul class="cp-l">', `<button type="button" class="bt s larga" data-a="iaFoto">${ic('camera', 18)}Preencher pela foto da nota</button>$&`) : v0(); pintar(); };
const achados0 = achados;
achados = function () { const r = achados0(), q = U.pq.trim(); if (q && usaIA()) r.push(['Assistente', `Perguntar “${esc(q)}”`, '', ic('messages-square', 19), 'iaPal']); return r; };
