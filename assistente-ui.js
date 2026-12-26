/*
 * Margô, a Assistente da Reforma Tributária: personagem no canto da tela com o balão
 * "Como posso te ajudar na reforma hoje?". Um clique abre a conversa.
 *
 * Respostas: servidor do escritório (worker/apuracao-rfb.mjs, rota /assistente, aberta ao site)
 * com Workers AI, usando só a base oficial em dados/base-reforma/.
 * Memória: só durante a visita. As últimas trocas vão junto com cada pergunta, para a Margô entender
 * a continuação ("e no Simples?"). Ao recarregar o site a conversa começa do zero; nada fica salvo.
 */
(function () {
  'use strict';
  const K = 'calc-regimes:assistente:v1';
  const SERVIDOR = 'https://apuracao-rfb.ti-abb.workers.dev';
  const MAX_MSGS = 40;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const ls = (() => { try { return window.localStorage; } catch (e) { return null; } })();
  try { ls && ls.removeItem(K); } catch (e) { /* sem acesso */ } // apaga conversas guardadas por versões antigas
  let msgs = []; // {papel: 'usuario'|'iva', texto, fontes?, erro?}; vive só na memória da página
  const salvar = () => { if (msgs.length > MAX_MSGS) msgs = msgs.slice(-MAX_MSGS); };
  let enviando = false, aberto = false, perguntandoPresenca = false, timerOcioso = null;
  const OCIOSO_MS = () => Number(window.__MARGO_OCIOSO_MS) || 5 * 60 * 1000; // 5 min sem resposta da pessoa
  function agendarOcioso() {
    clearTimeout(timerOcioso);
    if (!aberto || enviando || perguntandoPresenca || !msgs.some(m => m.papel === 'usuario')) return;
    timerOcioso = setTimeout(() => { if (aberto && !enviando) { perguntandoPresenca = true; desenhar(); } }, OCIOSO_MS());
  }

  const SUGESTOES = ['O que mudou com o adiamento da cobrança para março de 2027?', 'O que muda em 2027 com a CBS?', 'Como calcular CBS e IBS de uma venda de R$ 1.000?', 'Como funciona o crédito se o fornecedor não pagar?', 'Qual a redução no aluguel de imóveis?'];

  // Desenho original da Margô: cabelo cacheado com presilha dourada, óculos redondos, blazer azul
  // ids únicos por cópia: o botão some (display:none) com o chat aberto e levaria junto os gradientes do cabeçalho
  const avatar = k => '<svg viewBox="0 0 64 64" aria-hidden="true" class="iva-av"><defs><radialGradient id="' + k + '-fundo" cx="50%" cy="35%" r="70%"><stop offset="0" stop-color="#2c4374"/><stop offset="1" stop-color="#101b36"/></radialGradient><linearGradient id="' + k + '-pele" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c98d60"/><stop offset="1" stop-color="#b47548"/></linearGradient><clipPath id="' + k + '-corte"><circle cx="32" cy="32" r="30"/></clipPath></defs><circle cx="32" cy="32" r="31" fill="url(#' + k + '-fundo)"/><g clip-path="url(#' + k + '-corte)"><g transform="translate(0 2)"><g fill="#2a1810"><circle cx="32" cy="22" r="15"/><circle cx="19" cy="27" r="8"/><circle cx="45" cy="27" r="8"/><circle cx="18" cy="36" r="7"/><circle cx="46" cy="36" r="7"/><circle cx="21" cy="17" r="7"/><circle cx="43" cy="17" r="7"/><circle cx="32" cy="10" r="7"/><circle cx="20" cy="43" r="5"/><circle cx="44" cy="43" r="5"/></g><path d="M28 42h8v8h-8z" fill="#a8693f"/><path d="M8 66c1-11 9-17 24-17s23 6 24 17z" fill="#1d2d52"/><path d="M25 49l7 9 7-9c-2-1-4-1.5-7-1.5s-5 .5-7 1.5z" fill="#f4f1ea"/><path d="M22 50l10 12-4 4-9-13zM42 50L32 62l4 4 9-13z" fill="#162444"/><circle cx="41.5" cy="56" r="1.6" fill="#e0b43a"/><ellipse cx="19.5" cy="33" rx="2.4" ry="3.2" fill="#b47548"/><ellipse cx="44.5" cy="33" rx="2.4" ry="3.2" fill="#b47548"/><circle cx="19.5" cy="37.5" r="1.5" fill="#e0b43a"/><circle cx="44.5" cy="37.5" r="1.5" fill="#e0b43a"/><ellipse cx="32" cy="32" rx="12.5" ry="14" fill="url(#' + k + '-pele)"/><path d="M19.5 29c0-9 5.5-14 12.5-14s12.5 5 12.5 14c-2-4-4-6-7-7-1.5 3-6 5-12 5-2.5 0-4.5.5-6 2z" fill="#2a1810"/><circle cx="25" cy="19" r="3.2" fill="#2a1810"/><circle cx="30" cy="16.5" r="3.4" fill="#2a1810"/><circle cx="36" cy="16.8" r="3.3" fill="#2a1810"/><circle cx="40.5" cy="20" r="3" fill="#2a1810"/><path d="M37.5 18.5l4 2.5" stroke="#e0b43a" stroke-width="1.8" stroke-linecap="round"/><path d="M23.5 28.5c1.5-1 3.5-1.2 5-.6M35.5 27.9c1.5-.6 3.5-.4 5 .6" stroke="#2a1810" stroke-width="1.2" stroke-linecap="round" fill="none"/><ellipse cx="27" cy="32.5" rx="1.5" ry="1.8" fill="#1a0f0a"/><ellipse cx="37" cy="32.5" rx="1.5" ry="1.8" fill="#1a0f0a"/><circle cx="27.6" cy="31.9" r=".5" fill="#fff"/><circle cx="37.6" cy="31.9" r=".5" fill="#fff"/><circle cx="27" cy="32.5" r="4.3" fill="#fff" fill-opacity=".12" stroke="#e0b43a" stroke-width="1.3"/><circle cx="37" cy="32.5" r="4.3" fill="#fff" fill-opacity=".12" stroke="#e0b43a" stroke-width="1.3"/><path d="M31.2 32c.5-.5 1.1-.5 1.6 0" stroke="#e0b43a" stroke-width="1.2" fill="none"/><path d="M31 36.5c.6.6 1.4.6 2 0" stroke="#8f5733" stroke-width="1" stroke-linecap="round" fill="none"/><path d="M27.5 40c2.6 2.6 6.4 2.6 9 0" stroke="#7a2f24" stroke-width="1.6" stroke-linecap="round" fill="none"/><ellipse cx="23.5" cy="38" rx="2" ry="1.2" fill="#e07a6a" opacity=".35"/><ellipse cx="40.5" cy="38" rx="2" ry="1.2" fill="#e07a6a" opacity=".35"/></g></g><circle cx="32" cy="32" r="30.5" fill="none" stroke="#e0b43a" stroke-width="1.4"/></svg>';

  function formatar(txt, fontes) {
    let h = esc(txt).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\*([^*\n]+)\*/g, '<i>$1</i>').replace(/\n{2,}/g, '</p><p>').replace(/\n/g, '<br>');
    h = h.replace(/\[(\d{1,2}(?:\s*,\s*\d{1,2})*)\]/g, (m, lista) => {
      const ns = lista.split(',').map(x => Number(x.trim())).filter(n => fontes[n - 1]);
      return ns.length ? '<sup class="iva-ref" title="' + esc(ns.map(n => fontes[n - 1].titulo + ' — ' + fontes[n - 1].fonte).join(' | ')) + '">[' + ns.join(', ') + ']</sup>' : m;
    });
    return '<p>' + h + '</p>';
  }

  function montar() {
    if (document.getElementById('iva')) return;
    const raiz = document.createElement('div');
    raiz.id = 'iva';
    raiz.innerHTML =
      '<div class="iva-balao" id="iva-balao" hidden><button type="button" class="iva-balao-txt" data-iva="abrir">Oi, eu sou a <b>Margô</b>! Como posso te ajudar na reforma hoje?</button>' +
      '<button type="button" class="iva-balao-x" data-iva="fechar-balao" aria-label="Fechar balão">×</button></div>' +
      '<button type="button" class="iva-botao" id="iva-botao" data-iva="abrir" aria-label="Conversar com a Margô, assistente da Reforma Tributária" aria-expanded="false" aria-controls="iva-painel">' + avatar('margo-b') + '<span class="iva-cont" id="iva-cont" aria-hidden="true" hidden></span></button>' +
      '<section class="iva-painel" id="iva-painel" role="dialog" aria-label="Conversa com a Margô" hidden>' +
        '<header class="iva-cab">' + avatar('margo-c') + '<div><b>Margô</b><span>Mentora de Apuração da Reforma com Guias Oficiais</span></div>' +
          '<button type="button" class="iva-acao" data-iva="nova" title="Apagar a conversa e começar de novo">Nova conversa</button>' +
          '<button type="button" class="iva-fechar" data-iva="fechar" aria-label="Fechar conversa">×</button></header>' +
        '<div class="iva-msgs" id="iva-msgs" aria-live="polite"></div>' +
        '<form class="iva-form" id="iva-form"><label class="sr" for="iva-txt">Digite sua dúvida</label>' +
          '<textarea id="iva-txt" rows="2" maxlength="600" placeholder="Digite sua dúvida sobre a reforma…"></textarea>' +
          '<button type="submit" class="iva-enviar" aria-label="Enviar">➤</button></form>' +
        '<p class="iva-nota">Respondo com as leis e a Receita Federal, citando a fonte. Não digite CNPJ, CPF nem nomes de clientes. Não substitui parecer.</p>' +
      '</section>';
    document.body.appendChild(raiz);
    raiz.addEventListener('click', e => {
      const b = e.target.closest('[data-iva]'); if (!b) return;
      const a = b.dataset.iva;
      if (a === 'abrir') abrir();
      else if (a === 'fechar') fechar();
      else if (a === 'fechar-balao') { esconderBalao(); }
      else if (a === 'nova') { msgs = []; perguntandoPresenca = false; clearTimeout(timerOcioso); desenhar(); document.getElementById('iva-txt').focus(); }
      else if (a === 'sugestao') perguntar(b.textContent);
      else if (a === 'util' || a === 'inutil') avaliar(Number(b.dataset.i), a === 'util');
      else if (a === 'sim') {
        perguntandoPresenca = false;
        msgs.push({papel: 'iva', local: true, texto: 'Que bom! Pode mandar a sua próxima dúvida.'});
        desenhar(); document.getElementById('iva-txt').focus(); agendarOcioso();
      } else if (a === 'nao') {
        perguntandoPresenca = false;
        msgs.push({papel: 'iva', local: true, texto: 'Obrigada pela conversa! Quando precisar, é só me chamar. Até logo!'});
        desenhar();
        setTimeout(() => { msgs = []; fechar(); desenhar(); }, 2500);
      }
    });
    document.getElementById('iva-form').addEventListener('submit', e => {
      e.preventDefault();
      const t = document.getElementById('iva-txt');
      const v = t.value.trim(); if (!v) return;
      t.value = ''; perguntar(v);
    });
    document.getElementById('iva-txt').addEventListener('input', () => { if (!perguntandoPresenca) agendarOcioso(); });
    document.getElementById('iva-txt').addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); document.getElementById('iva-form').requestSubmit(); }
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && aberto) fechar(); });
    // A Margô fica fora da tela de apresentação; ao entrar no sistema ela se apresenta (uma vez por visita)
    const intro = document.getElementById('intro');
    const naIntro = () => !!(intro && !intro.hidden);
    const atualizarVisivel = () => {
      raiz.classList.toggle('iva-oculta', naIntro() && !aberto);
      if (!naIntro() && !apresentou) {
        apresentou = true;
        setTimeout(() => { if (!aberto && !naIntro()) { document.getElementById('iva-balao').hidden = false; marcarNaoLida(1); } }, 1200);
      }
    };
    if (intro) new MutationObserver(atualizarVisivel).observe(intro, {attributes: true, attributeFilter: ['hidden']});
    atualizarVisivel();
    desenhar();
  }
  let apresentou = false, naoLidas = 0;
  function marcarNaoLida(n) {
    naoLidas = n === 0 ? 0 : naoLidas + n;
    const c = document.getElementById('iva-cont'), b = document.getElementById('iva-botao'); if (!c || !b) return;
    c.hidden = !naoLidas; c.textContent = naoLidas > 9 ? '9+' : String(naoLidas);
    b.setAttribute('aria-label', 'Conversar com a Margô, assistente da Reforma Tributária' + (naoLidas ? ' (' + naoLidas + (naoLidas === 1 ? ' mensagem nova)' : ' mensagens novas)') : ''));
  }
  function esconderBalao() { const b = document.getElementById('iva-balao'); if (b) b.hidden = true; }

  function abrir() {
    montar(); aberto = true; esconderBalao(); marcarNaoLida(0);
    document.getElementById('iva').classList.remove('iva-oculta');
    document.getElementById('iva-painel').hidden = false;
    document.getElementById('iva-botao').setAttribute('aria-expanded', 'true');
    document.getElementById('iva').classList.add('iva-aberta');
    desenhar(); agendarOcioso();
    setTimeout(() => document.getElementById('iva-txt').focus(), 50);
  }
  function fechar() {
    aberto = false; clearTimeout(timerOcioso); perguntandoPresenca = false;
    document.getElementById('iva-painel').hidden = true;
    document.getElementById('iva-botao').setAttribute('aria-expanded', 'false');
    document.getElementById('iva').classList.remove('iva-aberta');
    const it = document.getElementById('intro'); if (it && !it.hidden) document.getElementById('iva').classList.add('iva-oculta');
    document.getElementById('iva-botao').focus();
  }

  function rodape(m, i) {
    if (m.erro || m.local || !m.chave) return '';
    const mem = m.daMemoria ? '<span class="iva-mem" title="Essa pergunta já tinha sido respondida e avaliada antes">⚡ Já sabia essa</span>' : '';
    if (m.avaliada) return '<div class="iva-aval">' + mem + '<span>' + (m.avaliada === 'sim' ? 'Obrigada! Vou lembrar dessa.' : 'Obrigada! Da próxima vez eu refaço essa resposta.') + '</span></div>';
    return '<div class="iva-aval">' + mem + '<span>Ajudou?</span><button type="button" data-iva="util" data-i="' + i + '" aria-label="Sim, ajudou">👍</button><button type="button" data-iva="inutil" data-i="' + i + '" aria-label="Não ajudou">👎</button></div>';
  }
  function avaliar(i, util) {
    const m = msgs[i]; if (!m || !m.chave || m.avaliada) return;
    m.avaliada = util ? 'sim' : 'nao'; desenhar();
    fetch(SERVIDOR + '/assistente/avaliar', {method: 'POST', mode: 'cors', credentials: 'omit', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({chave: m.chave, util})}).catch(() => {});
  }

  function desenhar() {
    const box = document.getElementById('iva-msgs'); if (!box) return;
    const boasVindas = '<div class="iva-msg iva-ela"><p>Oi! Eu sou a <b>Margô</b>: <b>M</b>entora de <b>A</b>puração da <b>R</b>eforma com <b>G</b>uias <b>O</b>ficiais. Sou a assistente da Reforma Tributária desta calculadora. Tiro dúvidas sobre CBS, IBS, Imposto Seletivo, créditos, Simples, imóveis e a transição até 2033, e mostro o passo a passo dos cálculos, sempre com a fonte oficial. Lembro do que conversamos enquanto você estiver aqui.</p></div>';
    box.innerHTML = boasVindas + (msgs.length ? msgs.map((m, i) => m.papel === 'usuario'
      ? '<div class="iva-msg iva-eu"><p>' + esc(m.texto) + '</p></div>'
      : '<div class="iva-msg iva-ela' + (m.erro ? ' iva-erro' : '') + '">' + (m.erro ? '<p>' + esc(m.texto) + '</p>' : formatar(m.texto, m.fontes || [])) +
        (m.fontes && m.fontes.length ? '<details class="iva-fontes"><summary>Fontes (' + m.fontes.length + ')</summary><ol>' + m.fontes.map(f => '<li><b>' + esc(f.titulo) + '</b> — ' + esc(f.fonte) + '</li>').join('') + '</ol></details>' : '') + rodape(m, i) + '</div>').join('')
      : '<div class="iva-sugestoes">' + SUGESTOES.map(s => '<button type="button" data-iva="sugestao">' + esc(s) + '</button>').join('') + '</div>') +
      (perguntandoPresenca ? '<div class="iva-msg iva-ela"><p>Ei… Você ainda está aí?</p><div class="iva-sim-nao"><button type="button" data-iva="sim">Sim</button><button type="button" data-iva="nao">Não</button></div></div>' : '') +
      (enviando ? '<div class="iva-msg iva-ela iva-pensando"><p><span class="iva-pontos"><i></i><i></i><i></i></span> Margô está pensando…</p></div>' : '');
    box.scrollTop = box.scrollHeight;
    const env = document.querySelector('#iva-form .iva-enviar'); if (env) env.disabled = enviando;
  }

  async function perguntar(p) {
    if (enviando || !p) return;
    perguntandoPresenca = false; clearTimeout(timerOcioso);
    if (!aberto) abrir();
    const historico = msgs.filter(m => !m.erro && !m.local).slice(-6).map(m => ({papel: m.papel, texto: String(m.texto).slice(0, 700)}));
    msgs.push({papel: 'usuario', texto: p}); enviando = true; salvar(); desenhar();
    let resp;
    const enviar = () => fetch(SERVIDOR + '/assistente', {method: 'POST', mode: 'cors', credentials: 'omit', cache: 'no-store',
      headers: {'Content-Type': 'application/json'}, body: JSON.stringify({pergunta: p, historico})});
    try {
      let r;
      try { r = await enviar(); } catch (e) { await new Promise(ok => setTimeout(ok, 1500)); r = await enviar(); } // uma nova tentativa em falha de rede
      let j = null; try { j = await r.json(); } catch (e) { j = null; }
      resp = r.ok ? {papel: 'iva', texto: j.resposta || '', fontes: j.fontes || [], chave: j.chave || null, daMemoria: !!j.daMemoria}
        : {papel: 'iva', erro: true, texto: (j && j.erro && j.erro.mensagem) || ('Não consegui responder agora (HTTP ' + r.status + ').')};
    } catch (e) {
      resp = {papel: 'iva', erro: true, texto: 'Não consegui responder agora. Confira a internet e mande a pergunta de novo, por favor.'};
    }
    msgs.push(resp); enviando = false; salvar(); desenhar(); agendarOcioso();
    if (!aberto) marcarNaoLida(1); // respondeu com a janela fechada: conta como mensagem nova
    const t = document.getElementById('iva-txt'); if (t) t.focus();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar); else montar();
  // botões "Perguntar à Margô" espalhados pela página (ex.: quadro de novidades)
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('.nov-margo[data-pergunta]');
    if (!b) return;
    abrir(); perguntar(b.dataset.pergunta);
  });
  window.AssistenteUI = {abrir, fechar, perguntar, montar: el => { if (el) el.innerHTML = '<section class="card"><p>A Margô abriu no canto da tela. Se fechar, é só clicar nela de novo.</p></section>'; abrir(); }};
})();
