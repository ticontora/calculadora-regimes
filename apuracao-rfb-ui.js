/*
 * Aba "Receita Federal" do Gestor de Apuração Assistida: consulta débitos, créditos e pagamentos de CBS
 * e gera DARF (PCONT e RAD) pela API oficial, através do servidor intermediário do escritório
 * (worker/apuracao-rfb.mjs). Credenciais da Receita nunca passam por aqui.
 *
 * Guardado neste navegador: endereço do servidor e histórico de solicitações (localStorage).
 * A chave de acesso ao servidor fica só na sessão (sessionStorage): some ao fechar a aba.
 */
(function () {
  'use strict';
  const R = window.Motor.apuracaoRfb;
  const K = 'calc-regimes:apuracao:rfb:v1', K_CHAVE = 'calc-regimes:apuracao:rfb:chave';
  const INTERVALO = 60000; // consulta a situação a cada minuto enquanto a aba está aberta
  const ls = (() => { try { return window.localStorage; } catch (e) { return null; } })();
  const ss = (() => { try { return window.sessionStorage; } catch (e) { return null; } })();
  const ler = () => { try { return JSON.parse((ls && ls.getItem(K)) || 'null'); } catch (e) { return null; } };
  const URL_PADRAO = 'https://apuracao-rfb.ti-abb.workers.dev'; // servidor do escritório (Cloudflare Worker)
  let st = Object.assign({url: URL_PADRAO, solicitacoes: [], pagamentos: {}, empresas: [], empresa: '', ni: {}}, ler() || {});
  const salvar = () => { try { ls && ls.setItem(K, JSON.stringify(st)); } catch (e) { /* cheio */ } };
  const chave = () => (ss && ss.getItem(K_CHAVE)) || '';
  if (!st.url) st.url = URL_PADRAO;
  let api = null, timer = null, ocupado = false, erroConexao = '';

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const brl = v => new Intl.NumberFormat('pt-BR', {style: 'currency', currency: 'BRL'}).format(v || 0);
  const quando = iso => iso ? new Date(iso).toLocaleString('pt-BR', {dateStyle: 'short', timeStyle: 'short'}) : '';
  const COR = {PENDENTE: 'info', EM_PROCESSAMENTO: 'info', CONCLUIDA: 'ok', ERRO: 'bad', EXPIRADA: 'bad', FALHA_ENVIO: 'bad'};
  const chip = (t, c) => '<span class="aa-chip ' + (c || '') + '">' + esc(t) + '</span>';

  /* ---------- servidor ---------- */
  function urlOk(u) {
    try { const x = new URL(u); return x.protocol === 'https:' || x.hostname === 'localhost' || x.hostname === '127.0.0.1'; } catch (e) { return false; }
  }
  async function chamar(metodo, rota, corpo) {
    if (!st.url || !urlOk(st.url)) throw new Error('Informe o endereço do servidor (https).');
    if (!chave()) throw new Error('Digite a chave de acesso do servidor.');
    let r;
    try {
      r = await fetch(st.url.replace(/\/+$/, '') + rota, {
        method: metodo, mode: 'cors', credentials: 'omit', cache: 'no-store',
        headers: Object.assign({'X-Chave-Acesso': chave()}, corpo ? {'Content-Type': 'application/json'} : {}),
        body: corpo ? JSON.stringify(corpo) : undefined,
      });
    } catch (e) {
      throw new Error('Não foi possível falar com o servidor. Confira o endereço e se ele está publicado.');
    }
    let j = null; try { j = await r.json(); } catch (e) { j = null; }
    if (!r.ok) { const e = new Error((j && j.erro && j.erro.mensagem) || ('Servidor respondeu HTTP ' + r.status + '.')); e.status = r.status; e.codigo = j && j.erro && j.erro.codigo; e.dados = j; throw e; }
    return j;
  }

  async function carregarEmpresas() {
    const j = await chamar('GET', '/empresas');
    st.empresas = (j.empresas || []).map(e => ({apelido: e.apelido, ambiente: e.ambiente, completa: e.completa, cotas: e.cotas}));
    if (!st.empresas.some(e => e.apelido === st.empresa)) st.empresa = (st.empresas.find(e => e.completa) || {}).apelido || '';
    erroConexao = ''; salvar();
  }

  /* ---------- solicitações ---------- */
  function usadas(apelido, tipo) {
    const loc = R.usadasHoje(st.solicitacoes, apelido, tipo, Date.now());
    const emp = st.empresas.find(e => e.apelido === apelido);
    return Math.max(loc, emp && emp.cotas ? emp.cotas[tipo] || 0 : 0);
  }
  async function solicitar(tipo, extra) {
    if (ocupado) return;
    const ap = st.empresa;
    if (!ap) { api.msg('Escolha a empresa.', 'bad'); return; }
    ocupado = true; api.msg('Enviando à Receita…');
    const s = {id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), apelido: ap, api: tipo, criadaEm: new Date().toISOString(), situacao: 'PENDENTE'};
    try {
      const rota = tipo === 'pcont' ? '/darf/pcont' : tipo === 'rad' ? '/darf/rad' : '/solicitar';
      const j = await chamar('POST', rota, Object.assign({apelido: ap}, tipo === 'pcont' || tipo === 'rad' ? extra : {tipo}));
      s.tiquete = j.tiquete; s.tEASegundos = j.tEASegundos;
      if (extra) s.pedido = extra;
      api.msg(R.TIPOS[tipo] + ': pedido aceito pela Receita. O resultado chega em alguns minutos; esta aba confere sozinha a cada minuto.', 'ok');
    } catch (e) {
      s.situacao = 'FALHA_ENVIO'; s.erro = e.message;
      api.msg(e.message, 'bad');
    }
    st.solicitacoes.unshift(s); st.solicitacoes = st.solicitacoes.slice(0, 200);
    salvar(); ocupado = false; api.render(); agendar();
  }

  async function acompanhar(s) {
    if (!s.tiquete || R.FINAIS.indexOf(s.situacao) >= 0 || s.situacao === 'FALHA_ENVIO') return;
    if (R.vencida(s, Date.now())) { s.situacao = 'EXPIRADA'; s.erro = 'Sem resposta em 240 minutos: a Receita encerra o pedido. Faça outro.'; return; }
    const j = await chamar('GET', '/situacao?apelido=' + encodeURIComponent(s.apelido) + '&tiquete=' + encodeURIComponent(s.tiquete));
    s.situacao = j.situacao || s.situacao;
    if (j.codigoErro || j.mensagemErro) s.erro = (j.codigoErro ? j.codigoErro + ': ' : '') + (j.mensagemErro || '');
    if (s.situacao === 'CONCLUIDA') await baixar(s);
  }

  async function baixar(s) {
    const arq = await chamar('GET', '/resultado?apelido=' + encodeURIComponent(s.apelido) + '&tiquete=' + encodeURIComponent(s.tiquete));
    s.concluidaEm = new Date().toISOString();
    if (s.api === 'debitos' || s.api === 'creditos') {
      const c = R.converter(s.api, arq);
      if (c.ni) st.ni[s.apelido] = c.ni;
      c.linhas.forEach(l => { const lado = l.lado === 'debito' ? l.emit : l.dest; if (!lado.nome) lado.nome = s.apelido; });
      const r = api.aplicarFisco(c.linhas, c.geradoEm);
      s.resumo = c.linhas.length ? r.incluidas + ' nova(s), ' + r.atualizadas + ' atualizada(s)' + (r.ignoradas ? ', ' + r.ignoradas + ' mais antiga(s) ignorada(s)' : '') : 'Nada mudou desde a última consulta';
      if (c.erros.length) s.resumo += ' · ' + c.erros.length + ' item(ns) sem chave';
    } else if (s.api === 'pagamentos' || s.api === 'recolhimentos') {
      const p = R.converterPagamentos(arq);
      const ant = st.pagamentos[s.apelido] || [];
      const id = x => [x.numeroDARF, x.chave, x.competencia, x.total].join('|');
      const mapa = new Map(ant.map(x => [id(x), x])); p.forEach(x => mapa.set(id(x), x));
      st.pagamentos[s.apelido] = [...mapa.values()].sort((a, b) => (b.dataArrecadacao || '').localeCompare(a.dataArrecadacao || '')).slice(0, 500);
      s.resumo = p.length + ' registro(s)';
    } else {
      s.darf = R.lerDarf(arq);
      s.resumo = s.darf.ok ? 'DARF gerado: ' + brl(s.darf.total) : 'DARF não gerado: ' + s.darf.mensagem;
    }
  }

  async function verificarTodas(manual) {
    const abertas = st.solicitacoes.filter(s => s.tiquete && R.FINAIS.indexOf(s.situacao) < 0 && s.situacao !== 'FALHA_ENVIO');
    if (!abertas.length) { if (manual) api.msg('Nenhum pedido aguardando.', 'ok'); return; }
    if (!chave()) { if (manual) api.msg('Digite a chave de acesso do servidor para acompanhar os pedidos.', 'bad'); return; }
    let falha = '';
    for (const s of abertas) { try { await acompanhar(s); } catch (e) { falha = e.message; if (e.status === 404 && /indispon/i.test(e.message)) falha = ''; } }
    salvar();
    if (falha) api.msg(falha, 'bad'); else if (manual) api.msg('Pedidos conferidos.', 'ok');
    api.render();
  }
  function agendar() {
    clearInterval(timer); timer = null;
    const abertas = st.solicitacoes.some(s => s.tiquete && R.FINAIS.indexOf(s.situacao) < 0 && s.situacao !== 'FALHA_ENVIO');
    if (abertas && chave()) timer = setInterval(() => {
      const visivel = document.getElementById('main-apuracao') && !document.getElementById('main-apuracao').hidden;
      if (visivel && !document.hidden) verificarTodas(false);
    }, INTERVALO);
  }

  /* ---------- tela ---------- */
  function htmlConexao() {
    const conectado = !!(st.url && chave() && st.empresas.length && !erroConexao);
    return '<section class="card"><div class="aa-cardcab"><h3>Conexão com a Receita Federal</h3>' + (conectado ? chip('Conectado', 'ok') : chip('Não conectado', 'warn')) + '</div>' +
      '<p class="aa-nota">A consulta passa pelo servidor do escritório, onde ficam as credenciais da API. Este navegador guarda só o endereço do servidor; a chave de acesso vale até fechar a aba.</p>' +
      '<div class="grade2"><label>Endereço do servidor<input type="url" id="rfb-url" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://apuracao-rfb.seu-usuario.workers.dev" value="' + esc(st.url) + '"></label>' +
      '<label>Chave de acesso do servidor<input type="password" id="rfb-chave" autocomplete="off" placeholder="' + (chave() ? '•••••••• (digitada nesta sessão)' : 'a frase definida em CHAVE_ACESSO') + '"></label></div>' +
      '<div class="acoes"><button type="button" class="btn" data-rfb="conectar">' + (conectado ? 'Atualizar empresas' : 'Conectar') + '</button>' +
      (chave() ? '<button type="button" class="btn-secundario" data-rfb="sair">Esquecer a chave</button>' : '') + '</div>' +
      (erroConexao ? '<p class="aa-alerta critico">' + esc(erroConexao) + '</p>' : '') +
      '<details class="aa-layout"><summary>Como preparar (uma vez por escritório)</summary><ol class="aa-lista">' +
      '<li>Para cada empresa: no portal <b>Serviços da Receita Federal</b> ou em <b>consumo.tributos.gov.br</b>, use "Gerar Credencial de Acesso para API" com a conta gov.br da empresa ou do procurador. Saem um client_id e um client_secret.</li>' +
      '<li>Publique o arquivo <code>worker/apuracao-rfb.mjs</code> como Cloudflare Worker e cadastre como <b>segredos</b> do Worker: <code>CHAVE_ACESSO</code> e <code>RFB_CREDENCIAIS</code> (as instruções estão no topo do arquivo). Credenciais nunca vão para o GitHub nem para esta tela.</li>' +
      '<li>Cole aqui o endereço do Worker e a chave de acesso, e clique em Conectar.</li></ol></details></section>';
  }

  function htmlConsultas() {
    if (!st.empresas.length) return '';
    const emp = st.empresas.find(e => e.apelido === st.empresa);
    const bt = (tipo, rot) => {
      const n = usadas(st.empresa, tipo), fim = n >= R.COTA_DIARIA;
      return '<div class="rfb-acao"><button type="button" class="btn' + (tipo === 'debitos' || tipo === 'creditos' ? '' : '-secundario') + '" data-rfb="solicitar" data-v="' + tipo + '"' + (fim || !emp || !emp.completa ? ' disabled' : '') + '>' + rot + '</button>' +
        '<small>' + n + ' de ' + R.COTA_DIARIA + ' hoje</small></div>';
    };
    return '<section class="card"><div class="aa-cardcab"><h3>Consultar a apuração</h3></div>' +
      '<div class="grade2"><label>Empresa<select id="rfb-empresa">' + st.empresas.map(e => '<option value="' + esc(e.apelido) + '"' + (e.apelido === st.empresa ? ' selected' : '') + (e.completa ? '' : ' disabled') + '>' + esc(e.apelido) + (e.ambiente === 'restrita' ? ' (piloto)' : '') + (e.completa ? '' : ' — credencial incompleta') + '</option>').join('') + '</select></label></div>' +
      '<div class="rfb-acoes">' + bt('debitos', 'Buscar débitos') + bt('creditos', 'Buscar créditos') + bt('pagamentos', 'Buscar pagamentos') + bt('recolhimentos', 'Buscar recolhimentos') + '</div>' +
      '<p class="aa-nota">Cada consulta traz só o que mudou desde a anterior concluída (até 8 dias para trás); sem consulta nos últimos 3 meses, começa no dia 1º do mês. Os débitos e créditos entram como "Apuração do Fisco" e aparecem nas abas Créditos e débitos, Conciliação e Automações. A Receita aceita 4 consultas por dia de cada tipo. ' +
      'A API traz só a <b>CBS</b>: o IBS não vem dela, e base de cálculo, alíquota e fornecedor só aparecem se você também importar os XMLs.</p>' +
      (emp && emp.ambiente === 'restrita' ? '<p class="aa-alerta info">Empresa no ambiente de produção restrita (piloto): dados de teste.</p>' : '') +
      '<p class="aa-alerta atencao">Em 2026 a CBS é de teste: os valores não geram cobrança. Use para validar cadastros, notas e o seu ERP.</p></section>';
  }

  function htmlDarf() {
    if (!st.empresas.length) return '';
    const rad = st.ni[st.empresa] && api.radPendentes ? api.radPendentes(st.ni[st.empresa]) : [];
    const mes = new Date(); mes.setMonth(mes.getMonth() - 1);
    const paPadrao = String(mes.getMonth() + 1).padStart(2, '0') + '/' + mes.getFullYear();
    return '<section class="card"><div class="aa-cardcab"><h3>Gerar DARF da CBS</h3></div>' +
      '<div class="rfb-darfs"><form class="rfb-form" data-rfb-form="pcont"><h4>Pagamento pelo contribuinte (PCONT)</h4>' +
      '<label>Período de apuração<input name="pa" required pattern="(0[1-9]|1[0-2])/20[0-9]{2}" placeholder="mm/aaaa" value="' + paPadrao + '"></label>' +
      '<label>Valor<select name="opcao"><option value="PAGAMENTO_TOTAL">Saldo total do período</option><option value="PAGAMENTO_PARCIAL">Parcial</option></select></label>' +
      '<label class="rfb-parcial">Valor parcial (R$)<input name="valor" inputmode="decimal" placeholder="0,00"></label>' +
      '<button type="submit" class="btn-secundario">Pedir DARF</button><small>' + usadas(st.empresa, 'pcont') + ' de ' + R.COTA_DIARIA + ' hoje</small></form>' +
      '<form class="rfb-form" data-rfb-form="rad"><h4>Recolhimento pelo adquirente (RAD)</h4>' +
      '<label>Chaves das notas (uma por linha, até 99)<textarea name="chaves" rows="4" spellcheck="false" placeholder="44 dígitos por linha">' + esc(rad.map(x => x.chave).join('\n')) + '</textarea></label>' +
      (rad.length ? '<p class="aa-nota">Preenchido com ' + rad.length + ' nota(s) aprovadas para RAD na aba Automações (' + brl(rad.reduce((s, x) => s + x.valor, 0)) + ').</p>' : '') +
      '<label>Valor<select name="opcao"><option value="PAGAMENTO_TOTAL">Total de cada nota</option><option value="PAGAMENTO_PARCIAL">Parcial (um valor por linha, na mesma ordem)</option></select></label>' +
      '<label class="rfb-parcial">Valores parciais (um por linha)<textarea name="valores" rows="3" inputmode="decimal">' + esc(rad.map(x => String(x.valor.toFixed(2)).replace('.', ',')).join('\n')) + '</textarea></label>' +
      '<button type="submit" class="btn-secundario">Pedir DARF</button><small>Mínimo de R$ 10,00 somando as notas · ' + usadas(st.empresa, 'rad') + ' de ' + R.COTA_DIARIA + ' hoje</small></form></div>' +
      '<p class="aa-nota">Pedir o DARF não paga nada: ele volta com código de barras, PIX e link do PDF para quem for pagar.</p></section>';
  }

  function htmlDarfResultado(s) {
    const d = s.darf; if (!d) return '';
    if (!d.ok) return '<div class="aa-alerta critico">' + esc(d.mensagem) + (d.invalidos && d.invalidos.length ? '<br><small>' + esc(JSON.stringify(d.invalidos).slice(0, 300)) + '</small>' : '') + '</div>';
    const link = d.pdf && R.linkSeguro(d.pdf) ? '<a href="' + esc(d.pdf) + '" target="_blank" rel="noopener noreferrer">Abrir PDF do DARF</a>' : (d.pdf ? '<small>Link do PDF fora do domínio gov.br, não aberto por segurança: ' + esc(d.pdf.slice(0, 80)) + '</small>' : '');
    return '<div class="rfb-darf"><b>' + brl(d.total) + '</b> até ' + esc(d.vencimento.split('-').reverse().join('/')) + (d.multa || d.juros ? ' <small>(principal ' + brl(d.principal) + ', multa ' + brl(d.multa) + ', juros ' + brl(d.juros) + ')</small>' : '') +
      (d.codigoBarras ? '<div class="rfb-copia"><span class="mono">' + esc(d.codigoBarras) + '</span><button type="button" class="aa-link" data-rfb="copiar" data-v="' + esc(d.codigoBarras) + '">Copiar código de barras</button></div>' : '') +
      (d.pix ? '<div class="rfb-copia"><span class="mono">' + esc(d.pix.slice(0, 40)) + '…</span><button type="button" class="aa-link" data-rfb="copiar" data-v="' + esc(d.pix) + '">Copiar PIX</button></div>' : '') + link + '</div>';
  }

  function htmlPedidos() {
    const l = st.solicitacoes.filter(s => !st.empresa || s.apelido === st.empresa).slice(0, 30);
    if (!l.length) return '';
    const abertas = l.some(s => s.tiquete && R.FINAIS.indexOf(s.situacao) < 0 && s.situacao !== 'FALHA_ENVIO');
    return '<section class="card"><div class="aa-cardcab"><h3>Pedidos à Receita</h3>' + (abertas ? '<button type="button" class="btn-secundario" data-rfb="verificar">Conferir agora</button>' : '') + '</div>' +
      '<div class="tablewrap"><table class="aa-tbl"><thead><tr><th>Pedido</th><th>Enviado</th><th>Situação</th><th>Resultado</th></tr></thead><tbody>' +
      l.map(s => '<tr><td>' + esc(R.TIPOS[s.api] || s.api) + '<br><small>' + esc(s.apelido) + '</small></td><td>' + esc(quando(s.criadaEm)) + '</td>' +
        '<td>' + chip(s.situacao === 'FALHA_ENVIO' ? 'Não enviado' : (R.SITUACOES[s.situacao] || s.situacao), COR[s.situacao]) + (s.tEASegundos > 0 && R.FINAIS.indexOf(s.situacao) < 0 ? '<br><small>previsão ' + Math.ceil(s.tEASegundos / 60) + ' min</small>' : '') + '</td>' +
        '<td>' + (s.resumo ? esc(s.resumo) : '') + (s.erro ? '<br><small class="bad">' + esc(s.erro) + '</small>' : '') + htmlDarfResultado(s) + '</td></tr>').join('') +
      '</tbody></table></div><div class="acoes"><button type="button" class="aa-link" data-rfb="limpar-hist">Apagar histórico de pedidos deste navegador</button></div></section>';
  }

  function htmlPagamentos() {
    const p = st.pagamentos[st.empresa] || [];
    if (!p.length) return '';
    return '<section class="card"><div class="aa-cardcab"><h3>Pagamentos e recolhimentos de CBS</h3><span class="aa-nota">' + p.length + ' registro(s)</span></div>' +
      '<div class="tablewrap"><table class="aa-tbl"><thead><tr><th>Arrecadação</th><th>DARF</th><th>Tipo</th><th>Competência</th><th>Nota (RAD)</th><th class="n">Principal</th><th class="n">Multa + juros</th><th class="n">Total</th></tr></thead><tbody>' +
      p.slice(0, 100).map(x => '<tr><td>' + esc(x.dataArrecadacao.split('-').reverse().join('/')) + '</td><td class="mono">' + esc(x.numeroDARF) + '</td><td>' + esc(x.tipo) + '</td><td>' + esc(x.competencia.split('-').reverse().join('/')) + '</td><td class="mono"><small>' + esc(x.chave) + '</small></td>' +
        '<td class="n">' + brl(x.principal) + '</td><td class="n">' + brl(x.multa + x.juros) + '</td><td class="n">' + brl(x.total) + '</td></tr>').join('') + '</tbody></table></div></section>';
  }

  function html(ctx) {
    api = ctx;
    return '<div class="rfb">' + htmlConexao() + htmlConsultas() + htmlPedidos() + htmlDarf() + htmlPagamentos() + '</div>';
  }

  /* ---------- eventos ---------- */
  const numBR = t => { const s = String(t || '').trim().replace(/\s/g, ''); return s.indexOf(',') >= 0 ? Number(s.replace(/\./g, '').replace(',', '.')) : Number(s); };
  function ligar(main) {
    main.addEventListener('click', async e => {
      const b = e.target.closest('[data-rfb]'); if (!b) return;
      const a = b.dataset.rfb;
      if (a === 'conectar') {
        const u = (document.getElementById('rfb-url').value || '').trim(), k = document.getElementById('rfb-chave').value;
        if (!urlOk(u)) { api.msg('O endereço precisa começar com https://', 'bad'); return; }
        st.url = u; salvar();
        if (k) { try { ss && ss.setItem(K_CHAVE, k); } catch (err) { /* sem sessão */ } }
        b.disabled = true; api.msg('Conectando…');
        try { await carregarEmpresas(); api.msg(st.empresas.length + ' empresa(s) no servidor.', 'ok'); agendar(); }
        catch (err) { erroConexao = err.message; if (err.status === 401) { try { ss && ss.removeItem(K_CHAVE); } catch (x) { /* ok */ } } api.msg(err.message, 'bad'); }
        api.render();
      } else if (a === 'sair') {
        try { ss && ss.removeItem(K_CHAVE); } catch (err) { /* ok */ }
        st.empresas = []; salvar(); clearInterval(timer); api.render(); api.msg('Chave esquecida neste navegador.', 'ok');
      } else if (a === 'solicitar') {
        solicitar(b.dataset.v);
      } else if (a === 'verificar') {
        b.disabled = true; await verificarTodas(true);
      } else if (a === 'copiar') {
        try { await navigator.clipboard.writeText(b.dataset.v); api.msg('Copiado.', 'ok'); } catch (err) { api.msg('Não foi possível copiar; selecione o texto.', 'bad'); }
      } else if (a === 'limpar-hist') {
        api.confirmar('Apagar o histórico de pedidos e os pagamentos guardados neste navegador? Os dados que já entraram no Gestor ficam.', () => {
          st.solicitacoes = []; st.pagamentos = {}; salvar(); api.render(); api.msg('Histórico apagado.', 'ok');
        }, 'Apagar');
      }
    });
    main.addEventListener('change', e => {
      if (e.target.id === 'rfb-empresa') { st.empresa = e.target.value; salvar(); api.render(); }
    });
    main.addEventListener('submit', e => {
      const f = e.target.closest('[data-rfb-form]'); if (!f) return;
      e.preventDefault();
      const tipo = f.dataset.rfbForm, opcao = f.opcao.value;
      if (tipo === 'pcont') {
        const pa = f.pa.value.trim();
        if (!/^(0[1-9]|1[0-2])\/20\d\d$/.test(pa)) { api.msg('Período no formato mm/aaaa.', 'bad'); return; }
        const pedido = {pa, opcao};
        if (opcao === 'PAGAMENTO_PARCIAL') { const v = Math.round(numBR(f.valor.value) * 100) / 100; if (!(v > 0)) { api.msg('Informe o valor parcial.', 'bad'); return; } pedido.valor = v; }
        api.confirmar('Pedir à Receita o DARF de CBS de ' + pa + (pedido.valor ? ' no valor de ' + brl(pedido.valor) : ' pelo saldo total') + '? Isso usa 1 das 4 chamadas do dia.', () => solicitar('pcont', pedido), 'Pedir DARF');
      } else {
        const chaves = f.chaves.value.split(/\s+/).map(s => s.replace(/\D/g, '')).filter(Boolean);
        if (!chaves.length || chaves.length > 99 || chaves.some(c => c.length !== 44)) { api.msg('De 1 a 99 chaves, cada uma com 44 dígitos.', 'bad'); return; }
        if (new Set(chaves).size !== chaves.length) { api.msg('Há chave repetida.', 'bad'); return; }
        const pedido = {chaves, opcao};
        if (opcao === 'PAGAMENTO_PARCIAL') {
          const v = f.valores.value.split(/\n/).map(s => s.trim()).filter(Boolean).map(s => Math.round(numBR(s) * 100) / 100);
          if (v.length !== chaves.length || v.some(x => !(x > 0))) { api.msg('Um valor por chave, na mesma ordem.', 'bad'); return; }
          if (v.reduce((s, x) => s + x, 0) < 10) { api.msg('A soma precisa ser de pelo menos R$ 10,00.', 'bad'); return; }
          pedido.valores = v;
        }
        api.confirmar('Pedir à Receita o DARF de RAD para ' + chaves.length + ' nota(s)? Isso usa 1 das 4 chamadas do dia.', () => solicitar('rad', pedido), 'Pedir DARF');
      }
    });
  }

  let ligado = false;
  window.ApuracaoRfbUI = {
    html,
    // chamado depois de desenhar a aba
    depois(main) { if (!ligado) { ligar(main); ligado = true; } agendar(); },
    abertas: () => st.solicitacoes.filter(s => s.tiquete && R.FINAIS.indexOf(s.situacao) < 0 && s.situacao !== 'FALHA_ENVIO').length,
    _estado: () => st,
  };
})();
