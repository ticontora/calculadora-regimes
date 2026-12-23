/*
 * Iva, a Assistente da Reforma Tributária: personagem no canto da tela com o balão
 * "Como posso te ajudar na reforma hoje?". Um clique abre a conversa.
 *
 * Respostas: servidor do escritório (worker/apuracao-rfb.mjs, rota /assistente, aberta ao site)
 * com Workers AI, usando só a base oficial em dados/base-reforma/.
 * Memória: a conversa fica neste navegador (localStorage) e as últimas trocas vão junto com cada
 * pergunta, para a Iva entender a continuação ("e no Simples?"). O botão "Nova conversa" apaga tudo.
 */
(function () {
  'use strict';
  const K = 'calc-regimes:assistente:v1', K_BALAO = 'calc-regimes:assistente:balao';
  const SERVIDOR = 'https://apuracao-rfb.ti-abb.workers.dev';
  const MAX_MSGS = 40;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const ls = (() => { try { return window.localStorage; } catch (e) { return null; } })();
  const ss = (() => { try { return window.sessionStorage; } catch (e) { return null; } })();
  const lerMsgs = () => { try { const v = JSON.parse((ls && ls.getItem(K)) || 'null'); return v && Array.isArray(v.msgs) ? v.msgs : []; } catch (e) { return []; } };
  let msgs = lerMsgs(); // {papel: 'usuario'|'iva', texto, fontes?, erro?}
  const salvar = () => { try { ls && ls.setItem(K, JSON.stringify({msgs: msgs.slice(-MAX_MSGS)})); } catch (e) { /* cheio */ } };
  let enviando = false, aberto = false;

  const SUGESTOES = ['O que muda em 2027 com a CBS?', 'Como calcular CBS e IBS de uma venda de R$ 1.000?', 'Como funciona o crédito se o fornecedor não pagar?', 'Qual a redução no aluguel de imóveis?'];

  // Desenho original da Iva: rosto redondo, coque dourado, óculos, sorriso
  const AVATAR = '<svg viewBox="0 0 64 64" aria-hidden="true" class="iva-av">' +
    '<circle cx="32" cy="32" r="31" fill="#14213d"/>' +
    '<circle cx="32" cy="14" r="8" fill="#d4a72c"/>' +
    '<path d="M14 30c0-11 8-18 18-18s18 7 18 18v4H14z" fill="#d4a72c"/>' +
    '<ellipse cx="32" cy="35" rx="15" ry="16" fill="#f3d2b3"/>' +
    '<path d="M17 30c4-7 10-10 15-10s11 3 15 10c-5-3-10-4-15-4s-10 1-15 4z" fill="#d4a72c"/>' +
    '<circle cx="26" cy="35" r="5" fill="none" stroke="#14213d" stroke-width="2"/><circle cx="38" cy="35" r="5" fill="none" stroke="#14213d" stroke-width="2"/>' +
    '<path d="M31 35h2" stroke="#14213d" stroke-width="2"/>' +
    '<circle cx="26" cy="35" r="1.6" fill="#14213d"/><circle cx="38" cy="35" r="1.6" fill="#14213d"/>' +
    '<path d="M26 43c3 3 9 3 12 0" fill="none" stroke="#b3543d" stroke-width="2" stroke-linecap="round"/>' +
    '<circle cx="21" cy="41" r="2" fill="#f0a98f" opacity=".7"/><circle cx="43" cy="41" r="2" fill="#f0a98f" opacity=".7"/>' +
    '<path d="M20 56c3-4 7-6 12-6s9 2 12 6" fill="#e9eef7"/></svg>';

  function formatar(txt, fontes) {
    let h = esc(txt).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\n{2,}/g, '</p><p>').replace(/\n/g, '<br>');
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
      '<div class="iva-balao" id="iva-balao" hidden><button type="button" class="iva-balao-txt" data-iva="abrir">Oi, eu sou a <b>Iva</b>! Como posso te ajudar na reforma hoje?</button>' +
      '<button type="button" class="iva-balao-x" data-iva="fechar-balao" aria-label="Fechar balão">×</button></div>' +
      '<button type="button" class="iva-botao" id="iva-botao" data-iva="abrir" aria-label="Conversar com a Iva, assistente da Reforma Tributária" aria-expanded="false" aria-controls="iva-painel">' + AVATAR + '</button>' +
      '<section class="iva-painel" id="iva-painel" role="dialog" aria-label="Conversa com a Iva" hidden>' +
        '<header class="iva-cab">' + AVATAR + '<div><b>Iva</b><span>Assistente da Reforma Tributária</span></div>' +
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
      else if (a === 'nova') { msgs = []; salvar(); desenhar(); document.getElementById('iva-txt').focus(); }
      else if (a === 'sugestao') perguntar(b.textContent);
    });
    document.getElementById('iva-form').addEventListener('submit', e => {
      e.preventDefault();
      const t = document.getElementById('iva-txt');
      const v = t.value.trim(); if (!v) return;
      t.value = ''; perguntar(v);
    });
    document.getElementById('iva-txt').addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); document.getElementById('iva-form').requestSubmit(); }
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && aberto) fechar(); });
    // balão aparece um pouco depois de abrir a página, uma vez por sessão (até ser fechado)
    if (!(ss && ss.getItem(K_BALAO))) setTimeout(() => { if (!aberto) document.getElementById('iva-balao').hidden = false; }, 1500);
    desenhar();
  }
  function esconderBalao() { const b = document.getElementById('iva-balao'); if (b) b.hidden = true; try { ss && ss.setItem(K_BALAO, '1'); } catch (e) { /* ok */ } }

  function abrir() {
    montar(); aberto = true; esconderBalao();
    document.getElementById('iva-painel').hidden = false;
    document.getElementById('iva-botao').setAttribute('aria-expanded', 'true');
    document.getElementById('iva').classList.add('iva-aberta');
    desenhar();
    setTimeout(() => document.getElementById('iva-txt').focus(), 50);
  }
  function fechar() {
    aberto = false;
    document.getElementById('iva-painel').hidden = true;
    document.getElementById('iva-botao').setAttribute('aria-expanded', 'false');
    document.getElementById('iva').classList.remove('iva-aberta');
    document.getElementById('iva-botao').focus();
  }

  function desenhar() {
    const box = document.getElementById('iva-msgs'); if (!box) return;
    const boasVindas = '<div class="iva-msg iva-ela"><p>Oi! Eu sou a <b>Iva</b>, a assistente da Reforma Tributária desta calculadora. Tiro dúvidas sobre CBS, IBS, Imposto Seletivo, créditos, Simples, imóveis e a transição até 2033, e mostro o passo a passo dos cálculos, sempre com a fonte oficial. Lembro da nossa conversa neste navegador.</p></div>';
    box.innerHTML = boasVindas + (msgs.length ? msgs.map(m => m.papel === 'usuario'
      ? '<div class="iva-msg iva-eu"><p>' + esc(m.texto) + '</p></div>'
      : '<div class="iva-msg iva-ela' + (m.erro ? ' iva-erro' : '') + '">' + (m.erro ? '<p>' + esc(m.texto) + '</p>' : formatar(m.texto, m.fontes || [])) +
        (m.fontes && m.fontes.length ? '<details class="iva-fontes"><summary>Fontes (' + m.fontes.length + ')</summary><ol>' + m.fontes.map(f => '<li><b>' + esc(f.titulo) + '</b> — ' + esc(f.fonte) + '</li>').join('') + '</ol></details>' : '') + '</div>').join('')
      : '<div class="iva-sugestoes">' + SUGESTOES.map(s => '<button type="button" data-iva="sugestao">' + esc(s) + '</button>').join('') + '</div>') +
      (enviando ? '<div class="iva-msg iva-ela iva-pensando"><p><span class="iva-pontos"><i></i><i></i><i></i></span> Consultando as leis… (leva de 10 a 40 segundos)</p></div>' : '');
    box.scrollTop = box.scrollHeight;
    const env = document.querySelector('#iva-form .iva-enviar'); if (env) env.disabled = enviando;
  }

  async function perguntar(p) {
    if (enviando || !p) return;
    if (!aberto) abrir();
    const historico = msgs.filter(m => !m.erro).slice(-6).map(m => ({papel: m.papel, texto: String(m.texto).slice(0, 700)}));
    msgs.push({papel: 'usuario', texto: p}); enviando = true; salvar(); desenhar();
    let resp;
    try {
      const r = await fetch(SERVIDOR + '/assistente', {method: 'POST', mode: 'cors', credentials: 'omit', cache: 'no-store',
        headers: {'Content-Type': 'application/json'}, body: JSON.stringify({pergunta: p, historico})});
      let j = null; try { j = await r.json(); } catch (e) { j = null; }
      resp = r.ok ? {papel: 'iva', texto: j.resposta || '', fontes: j.fontes || []}
        : {papel: 'iva', erro: true, texto: (j && j.erro && j.erro.mensagem) || ('Não consegui responder agora (HTTP ' + r.status + ').')};
    } catch (e) {
      resp = {papel: 'iva', erro: true, texto: 'Não consegui falar com o servidor. Confira a internet e tente de novo.'};
    }
    msgs.push(resp); enviando = false; salvar(); desenhar();
    const t = document.getElementById('iva-txt'); if (t) t.focus();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar); else montar();
  window.AssistenteUI = {abrir, fechar, perguntar, montar: el => { if (el) el.innerHTML = '<section class="card"><p>A Iva abriu no canto da tela. Se fechar, é só clicar nela de novo.</p></section>'; abrir(); }};
})();
