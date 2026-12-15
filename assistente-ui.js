/*
 * Assistente da Reforma Tributária: conversa curta, respondida pelo servidor do escritório
 * (worker/apuracao-rfb.mjs, rota /assistente) com Workers AI, usando só a base dados/base-reforma.json.
 * Usa o mesmo servidor e a mesma chave de acesso da aba Receita Federal do Gestor.
 * A conversa fica só na memória desta página (some ao recarregar).
 */
(function () {
  'use strict';
  const K_RFB = 'calc-regimes:apuracao:rfb:v1', K_CHAVE = 'calc-regimes:apuracao:rfb:chave';
  const URL_PADRAO = 'https://apuracao-rfb.ti-abb.workers.dev';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const ss = (() => { try { return window.sessionStorage; } catch (e) { return null; } })();
  const chave = () => (ss && ss.getItem(K_CHAVE)) || '';
  function servidor() {
    try { const st = JSON.parse(localStorage.getItem(K_RFB) || 'null'); if (st && st.url) return st.url; } catch (e) { /* ok */ }
    return URL_PADRAO;
  }
  const conversa = []; // {p, r, fontes, erro}
  let caixa = null, enviando = false;

  const SUGESTOES = ['O que muda em 2027 com a CBS?', 'Como funciona o crédito se o fornecedor não pagar?', 'Qual a redução de CBS e IBS no aluguel de imóveis?', 'Simples Híbrido ou Simples integral: qual a diferença?'];

  function formatar(txt, fontes) {
    // escapa, mantém quebras de linha e transforma [n] em referência à fonte
    let h = esc(txt).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\n{2,}/g, '</p><p>').replace(/\n/g, '<br>');
    h = h.replace(/\[(\d{1,2}(?:\s*,\s*\d{1,2})*)\]/g, (m, lista) => {
      const ns = lista.split(',').map(x => Number(x.trim())).filter(n => fontes[n - 1]);
      return ns.length ? '<sup class="as-ref" title="' + esc(ns.map(n => fontes[n - 1].titulo + ' — ' + fontes[n - 1].fonte).join(' | ')) + '">[' + ns.join(', ') + ']</sup>' : m;
    });
    return '<p>' + h + '</p>';
  }

  function desenhar() {
    if (!caixa) return;
    const temChave = !!chave();
    caixa.innerHTML =
      '<section class="card as-card">' +
      '<p class="aviso fe-aviso">Responde só com a base de textos da reforma desta calculadora e cita a fonte de cada informação. Não escreva CNPJ, CPF nem nome de cliente: números longos são apagados antes do envio.</p>' +
      (temChave ? '' : '<form class="as-chave" data-as="chave"><label>Chave de acesso do servidor do escritório<input type="password" name="chave" autocomplete="off" required placeholder="a mesma da aba Receita Federal do Gestor"></label><button class="btn" type="submit">Liberar</button></form>') +
      '<div class="as-conversa" aria-live="polite">' +
      (conversa.length ? conversa.map(c => '<div class="as-msg as-eu"><p>' + esc(c.p) + '</p></div>' +
        (c.erro ? '<div class="as-msg as-ia as-erro"><p>' + esc(c.erro) + '</p></div>'
          : c.r == null ? '<div class="as-msg as-ia as-pensando"><p>Consultando a base… (a IA gratuita leva de 10 a 40 segundos)</p></div>'
            : '<div class="as-msg as-ia">' + formatar(c.r, c.fontes || []) +
              (c.fontes && c.fontes.length ? '<details class="as-fontes"><summary>Fontes (' + c.fontes.length + ')</summary><ol>' + c.fontes.map(f => '<li><b>' + esc(f.titulo) + '</b> — ' + esc(f.fonte) + '</li>').join('') + '</ol></details>' : '') +
              '</div>')).join('')
        : '<div class="as-sugestoes"><p class="hint">Experimente:</p>' + SUGESTOES.map(s => '<button type="button" class="btn-secundario" data-as="sugestao">' + esc(s) + '</button>').join('') + '</div>') +
      '</div>' +
      '<form class="as-form" data-as="perguntar"><label class="sr" for="as-pergunta">Sua pergunta</label>' +
      '<textarea id="as-pergunta" name="pergunta" rows="2" maxlength="600" placeholder="Pergunte sobre CBS, IBS, créditos, Simples, imóveis, transição…"' + (temChave ? '' : ' disabled') + '></textarea>' +
      '<button class="btn" type="submit"' + (temChave && !enviando ? '' : ' disabled') + '>' + (enviando ? 'Aguarde…' : 'Perguntar') + '</button></form>' +
      '<p class="hint">Resposta gerada por IA (modelo aberto no Cloudflare Workers AI), limitada a cerca de 40 perguntas por dia. Confira a fonte antes de decidir; não substitui parecer.</p>' +
      '</section>';
    const ult = caixa.querySelector('.as-conversa .as-msg:last-child');
    if (ult && conversa.length) ult.scrollIntoView({block: 'nearest'});
  }

  async function perguntar(p) {
    if (enviando || !p) return;
    const item = {p, r: null};
    conversa.push(item); enviando = true; desenhar();
    try {
      const r = await fetch(servidor().replace(/\/+$/, '') + '/assistente', {method: 'POST', mode: 'cors', credentials: 'omit', cache: 'no-store',
        headers: {'Content-Type': 'application/json', 'X-Chave-Acesso': chave()}, body: JSON.stringify({pergunta: p})});
      let j = null; try { j = await r.json(); } catch (e) { j = null; }
      if (!r.ok) {
        item.erro = (j && j.erro && j.erro.mensagem) || ('O servidor respondeu HTTP ' + r.status + '.');
        if (r.status === 401) { try { ss.removeItem(K_CHAVE); } catch (e) { /* ok */ } }
      } else { item.r = j.resposta || ''; item.fontes = j.fontes || []; }
    } catch (e) {
      item.erro = 'Não foi possível falar com o servidor do escritório.';
    }
    enviando = false; desenhar();
    const t = caixa && caixa.querySelector('#as-pergunta'); if (t && !t.disabled) t.focus();
  }

  function montar(el) {
    caixa = el;
    desenhar();
    if (el.dataset.asLigado) return;
    el.dataset.asLigado = '1';
    el.addEventListener('submit', e => {
      const f = e.target.closest('[data-as]'); if (!f) return;
      e.preventDefault();
      if (f.dataset.as === 'chave') { try { ss.setItem(K_CHAVE, f.chave.value); } catch (err) { /* ok */ } desenhar(); return; }
      const t = f.pergunta.value.trim(); f.pergunta.value = ''; perguntar(t);
    });
    el.addEventListener('click', e => { const b = e.target.closest('[data-as="sugestao"]'); if (b) perguntar(b.textContent); });
    el.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && e.target.id === 'as-pergunta') { e.preventDefault(); e.target.form.requestSubmit(); } });
  }

  window.AssistenteUI = {montar};
})();
