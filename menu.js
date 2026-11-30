/*
 * Menu de calculadoras: seções e itens. Desenha o menu da tela inicial, a barra lateral (telas largas)
 * e a gaveta do celular. Cada item abre um modo da calculadora, uma aba da Calculadora Societária
 * ou uma calculadora complementar (ferramentas.js), com valores pré-ajustados quando o item pede.
 * Endereço direto de cada item: #c=<id>.
 */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[ch]));

  // a: {modo} | {modo: 'co', aba} | {ferr, preset, titulo}
  const SECOES = [
    {id: 'regimes', titulo: 'Regimes e planejamento', itens: [
      {id: 'geral', titulo: 'Calculadora Geral Tributária', resumo: 'Simples, Híbrido, Presumido e Real de 2026 a 2033, com sócios e PDF.', a: {modo: 'regimes'}},
      {id: 'planejamento', titulo: 'Planejamento tributário (4 regimes)', a: {ferr: 'planejamento'}},
      {id: 'simples-hibrido', titulo: 'Simples integral × Simples Híbrido', a: {ferr: 'simplesHibrido'}},
      {id: 'lc224', titulo: 'IRPJ e CSLL no Presumido (LC 224 e LC 239)', a: {ferr: 'lc224'}},
      {id: 'fator-r', titulo: 'Fator R (Anexo III ou V)', a: {ferr: 'fatorR'}},
      {id: 'ganho-pj', titulo: 'Ganho de capital da empresa', a: {ferr: 'ganhoPj'}}
    ]},
    {id: 'simples', titulo: 'Simples Nacional e MEI', itens: [
      {id: 'apuracao-simples', titulo: 'Apuração do Simples (DAS)', a: {ferr: 'apuracaoSimples', preset: {ano: '2026'}}},
      {id: 'apuracao-simples-rt', titulo: 'Apuração do Simples na reforma (2027+)', a: {ferr: 'apuracaoSimples', preset: {ano: '2027'}, titulo: 'Apuração do Simples na Reforma Tributária', resumo: 'O DAS com as tabelas de 2027 em diante, com CBS e IBS dentro da guia.'}},
      {id: 'mei', titulo: 'MEI: limite, DAS e excesso', a: {ferr: 'mei'}},
      {id: 'clt-mei', titulo: 'CLT × MEI', a: {ferr: 'cltMei'}},
      {id: 'clt-pj', titulo: 'CLT × PJ', a: {ferr: 'cltPj'}}
    ]},
    {id: 'reforma', titulo: 'Reforma Tributária (CBS, IBS e IS)', itens: [
      {id: 'apuracao-reforma', titulo: 'Apuração de CBS, IBS e Imposto Seletivo', a: {ferr: 'apuracaoReforma'}},
      {id: 'gestor', titulo: 'Gestor de Apuração Assistida', resumo: 'Crédito e débito nota a nota, conciliação e fila de ações da carteira.', a: {modo: 'apuracao'}},
      {id: 'custo-nfe', titulo: 'Custo de compra pelo XML da NF-e', a: {ferr: 'custoNfe'}},
      {id: 'cnpj-pf', titulo: 'CNPJ da pessoa física (nanoempreendedor)', a: {ferr: 'cnpjPf'}},
      {id: 'assistente', titulo: 'Assistente da Reforma (desligado)', a: {ferr: 'assistente'}, off: true}
    ]},
    {id: 'preco', titulo: 'Preço de venda', itens: [
      {id: 'preco-simples', titulo: 'Simples Nacional', a: {ferr: 'preco', preset: {regime: 'simples', ano: '2026'}, titulo: 'Preço de venda: Simples Nacional'}},
      {id: 'preco-simples-rt', titulo: 'Simples Nacional na reforma', a: {ferr: 'preco', preset: {regime: 'simples', ano: '2027'}, titulo: 'Preço de venda: Simples Nacional na Reforma Tributária'}},
      {id: 'preco-hibrido-rt', titulo: 'Simples Híbrido na reforma', a: {ferr: 'preco', preset: {regime: 'hibrido', ano: '2027'}, titulo: 'Preço de venda: Simples Híbrido na Reforma Tributária'}},
      {id: 'preco-presumido', titulo: 'Lucro Presumido', a: {ferr: 'preco', preset: {regime: 'presumido', ano: '2026'}, titulo: 'Preço de venda: Lucro Presumido'}},
      {id: 'preco-presumido-rt', titulo: 'Lucro Presumido na reforma', a: {ferr: 'preco', preset: {regime: 'presumido', ano: '2027'}, titulo: 'Preço de venda: Lucro Presumido na Reforma Tributária'}},
      {id: 'preco-real', titulo: 'Lucro Real', a: {ferr: 'preco', preset: {regime: 'real', ano: '2026'}, titulo: 'Preço de venda: Lucro Real'}},
      {id: 'preco-real-rt', titulo: 'Lucro Real na reforma', a: {ferr: 'preco', preset: {regime: 'real', ano: '2027'}, titulo: 'Preço de venda: Lucro Real na Reforma Tributária'}}
    ]},
    {id: 'folha', titulo: 'Folha e trabalhista', itens: [
      {id: 'liquido', titulo: 'Salário líquido', a: {ferr: 'liquido'}},
      {id: 'bruto', titulo: 'Salário bruto a partir do líquido', a: {ferr: 'bruto'}},
      {id: 'custo', titulo: 'Custo do empregado', a: {ferr: 'custo'}},
      {id: 'decimo', titulo: '13º salário', a: {ferr: 'decimo'}},
      {id: 'ferias', titulo: 'Férias', a: {ferr: 'ferias'}},
      {id: 'rescisao', titulo: 'Rescisão', a: {ferr: 'rescisao'}},
      {id: 'rescisao-pedido', titulo: 'Pedido de demissão', a: {ferr: 'rescisaoPedido'}},
      {id: 'jornada', titulo: 'Fim da escala 6x1 (jornada de 40h)', a: {ferr: 'jornada'}},
      {id: 'escala', titulo: 'Escala 5x2', a: {ferr: 'escala'}}
    ]},
    {id: 'imoveis', titulo: 'Imóveis, obras e patrimônio', itens: [
      {id: 'imob', titulo: 'Calculadora Imobiliária', resumo: 'Venda e locação por PF ou PJ, CBS/IBS com redutores.', a: {modo: 'imob'}},
      {id: 'obra', titulo: 'Construção e incorporação', a: {modo: 'co', aba: 'obra'}},
      {id: 'venda-imovel', titulo: 'Venda de imóveis', a: {modo: 'co', aba: 'venda'}},
      {id: 'gcap', titulo: 'Ganho de capital PF', a: {modo: 'co', aba: 'gcap'}},
      {id: 'itbi', titulo: 'ITBI', a: {modo: 'co', aba: 'itbi'}},
      {id: 'itcmd', titulo: 'ITCMD (herança e doação)', a: {modo: 'co', aba: 'itcmd'}},
      {id: 'icms', titulo: 'ICMS dos 27 estados', a: {modo: 'co', aba: 'icms'}}
    ]},
    {id: 'pf', titulo: 'Finanças pessoais', itens: [
      {id: 'renda-fixa', titulo: 'Renda fixa com IR', a: {ferr: 'rendaFixa'}},
      {id: 'sac-price', titulo: 'Financiamento SAC × Price', a: {ferr: 'sacPrice'}},
      {id: 'juros', titulo: 'Juros simples × compostos', a: {ferr: 'juros'}},
      {id: 'liberdade', titulo: 'Liberdade financeira', a: {ferr: 'liberdade'}}
    ]}
  ];
  const ITENS = [];
  SECOES.forEach(s => s.itens.forEach(i => { i.secao = s; ITENS.push(i); }));
  const porId = id => ITENS.find(i => i.id === id);
  const GRUPO_FERR = {folha: 'folha', pf: 'financas'};
  let atual = null;

  function resumoDe(i) {
    if (i.resumo) return i.resumo;
    const f = i.a.ferr && window.Ferramentas && window.Ferramentas.lista.find(x => x.id === i.a.ferr);
    return (i.a.resumo || (f && f.resumo)) || '';
  }

  function ir(id, semHash) {
    const i = porId(id);
    if (!i) return;
    atual = i;
    fecharGaveta();
    const a = i.a;
    if (a.ferr) {
      const f = window.Ferramentas.lista.find(x => x.id === a.ferr);
      window.mostrarModo(GRUPO_FERR[i.secao.id] || (f ? f.g : 'empresa'));
      window.Ferramentas.abrir(a.ferr, {preset: a.preset, titulo: a.titulo || i.titulo, resumo: a.resumo, trilha: i.secao.titulo});
      document.querySelector('.topo .sub').textContent = i.secao.titulo + ' › ' + i.titulo;
    } else {
      window.mostrarModo(a.modo);
      if (a.aba) { const b = document.querySelector('#main-co [data-aba="' + a.aba + '"]'); if (b) b.click(); }
    }
    if (!semHash) history.replaceState(null, '', '#c=' + i.id);
    marcar();
    window.scrollTo(0, 0);
  }

  function inicio(secaoId) {
    atual = null;
    fecharGaveta();
    if (/^#c=/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);
    window.mostrarModo(null);
    marcar();
    const sec = secaoId && document.querySelector('#mn-home .mn-secao[data-secao="' + secaoId + '"]');
    if (sec) { sec.scrollIntoView({block: 'start'}); const a = sec.querySelector('.mn-item'); if (a) a.focus({preventScroll: true}); }
  }

  function htmlSecoes(compacto) {
    return SECOES.map(s => '<section class="mn-secao" data-secao="' + s.id + '">' +
      '<h3 class="mn-tit"><button type="button" class="mn-abre" aria-expanded="true" data-secao="' + s.id + '">' + esc(s.titulo) + ' <span class="mn-qtd">' + s.itens.length + '</span></button></h3>' +
      '<ul class="mn-itens">' + s.itens.map(i => '<li><a href="#c=' + i.id + '" class="mn-item' + (i.off ? ' mn-off' : '') + '" data-item="' + i.id + '">' +
        '<b>' + esc(i.titulo) + '</b>' + (compacto ? '' : '<span>' + esc(resumoDe(i)) + '</span>') + '</a></li>').join('') + '</ul></section>').join('');
  }

  function marcar() {
    document.querySelectorAll('.mn-item').forEach(a => {
      const on = !!atual && a.dataset.item === atual.id;
      a.classList.toggle('mn-atual', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    document.body.classList.toggle('mn-com-lateral', !!atual);
  }

  function filtrar(caixa, alvo) {
    const q = caixa.value.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    alvo.querySelectorAll('.mn-secao').forEach(sec => {
      let vis = 0;
      sec.querySelectorAll('.mn-item').forEach(a => {
        const ok = !q || a.textContent.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(q);
        a.parentNode.hidden = !ok; if (ok) vis++;
      });
      sec.hidden = !vis;
      if (q) { sec.classList.remove('mn-fechada'); }
    });
  }

  function abrirGaveta() { $('mn-gaveta').hidden = false; document.body.classList.add('mn-gaveta-aberta'); const c = $('mn-busca-gaveta'); if (c) c.focus(); }
  function fecharGaveta() { const g = $('mn-gaveta'); if (g && !g.hidden) { g.hidden = true; document.body.classList.remove('mn-gaveta-aberta'); } }

  function montar() {
    // tela inicial
    const home = document.querySelector('#escolha .escolha-cards');
    if (home) {
      home.outerHTML = '<div class="mn-home" id="mn-home">' +
        '<label class="mn-busca"><span class="sr">Procurar calculadora</span><input type="search" id="mn-busca-home" placeholder="Procurar calculadora (ex.: férias, ITBI, preço)" autocomplete="off"></label>' +
        '<div class="mn-grade">' + htmlSecoes(false) + '</div>' +
        '<p class="mn-total">' + ITENS.filter(i => !i.off).length + ' calculadoras em ' + SECOES.length + ' seções.</p></div>';
    }
    // barra lateral e gaveta
    const app = $('app');
    const lateral = document.createElement('nav');
    lateral.className = 'mn-lateral'; lateral.id = 'mn-lateral'; lateral.setAttribute('aria-label', 'Calculadoras');
    lateral.innerHTML = '<a href="#" class="mn-home-link" data-home="1">← Todas as calculadoras</a>' + htmlSecoes(true);
    app.appendChild(lateral);
    const gav = document.createElement('div');
    gav.className = 'mn-gaveta'; gav.id = 'mn-gaveta'; gav.hidden = true;
    gav.innerHTML = '<div class="mn-fundo" data-fechar="1"></div><nav class="mn-painel" aria-label="Calculadoras">' +
      '<div class="mn-painel-topo"><b>Calculadoras</b><button type="button" class="mn-fechar" data-fechar="1" aria-label="Fechar menu">×</button></div>' +
      '<label class="mn-busca"><span class="sr">Procurar calculadora</span><input type="search" id="mn-busca-gaveta" placeholder="Procurar" autocomplete="off"></label>' +
      '<a href="#" class="mn-home-link" data-home="1">← Início</a>' + htmlSecoes(true) + '</nav>';
    app.appendChild(gav);
    // botão do topo
    const trocar = $('btn-trocar');
    const bt = document.createElement('button');
    bt.type = 'button'; bt.className = 'btn-topo btn-menu'; bt.id = 'btn-menu'; bt.innerHTML = '<span aria-hidden="true">☰</span> Menu';
    bt.setAttribute('aria-controls', 'mn-gaveta');
    trocar.parentNode.insertBefore(bt, trocar);
    trocar.textContent = 'Início';

    // eventos (delegação: o menu é desenhado depois do calculadora.js)
    document.addEventListener('click', e => {
      const it = e.target.closest('.mn-item');
      if (it) { e.preventDefault(); ir(it.dataset.item); return; }
      if (e.target.closest('[data-home]')) { e.preventDefault(); inicio(); return; }
      if (e.target.closest('[data-fechar]')) { fecharGaveta(); return; }
      const ab = e.target.closest('.mn-abre');
      if (ab) { const sec = ab.closest('.mn-secao'); const f = sec.classList.toggle('mn-fechada'); ab.setAttribute('aria-expanded', String(!f)); }
    });
    bt.addEventListener('click', () => { if ($('mn-gaveta').hidden) abrirGaveta(); else fecharGaveta(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') fecharGaveta(); });
    trocar.addEventListener('click', () => { atual = null; if (/^#c=/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search); marcar(); });
    $('mn-busca-home').addEventListener('input', e => filtrar(e.target, $('mn-home')));
    $('mn-busca-gaveta').addEventListener('input', e => filtrar(e.target, gav));
    // aba da Societária trocada à mão: acompanha no menu
    document.querySelectorAll('#main-co [data-aba]').forEach(b => b.addEventListener('click', () => {
      const i = ITENS.find(x => x.a.modo === 'co' && x.a.aba === b.dataset.aba);
      if (i && atual && atual.a.modo === 'co' && atual !== i) { atual = i; history.replaceState(null, '', '#c=' + i.id); marcar(); }
    }));
    // as seções da lateral começam fechadas, menos a do item aberto
    lateral.querySelectorAll('.mn-secao').forEach(s => s.classList.add('mn-fechada'));

    // endereço direto
    const m = location.hash.match(/^#c=([\w-]+)$/);
    if (m && porId(m[1])) {
      $('intro').hidden = true; $('app').hidden = false;
      ir(m[1], true);
    }
    window.addEventListener('hashchange', () => { const h = location.hash.match(/^#c=([\w-]+)$/); if (h && porId(h[1]) && (!atual || atual.id !== h[1])) ir(h[1], true); });
  }

  // abre a seção da lateral do item atual
  const marcarBase = marcar;
  marcar = function () {
    marcarBase();
    const lat = $('mn-lateral');
    if (lat && atual) lat.querySelectorAll('.mn-secao').forEach(s => { if (s.dataset.secao === atual.secao.id) { s.classList.remove('mn-fechada'); s.querySelector('.mn-abre').setAttribute('aria-expanded', 'true'); } });
  };

  window.Menu = {SECOES, ITENS, ir, inicio, secaoAtual: () => atual && atual.secao.id};
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar); else montar();
})();
