// Funções puras do gerador da base do Assistente da Reforma (usadas pelo script e pelos testes).
// A tokenização tem de ser idêntica à do servidor (worker/apuracao-rfb.mjs, termosIA).

export const sem = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export const PARADAS = new Set('a o e de da do das dos em no na nos nas um uma para por com que qual quais como quando onde se ou ao aos sobre mais menos ser sao e eh vai fica tem ter isso esse essa este esta minha meu'.split(' '));
export const termosIA = t => sem(t).split(/[^a-z0-9%,]+/).map(w => w.replace(/^,+|,+$/g, '')).filter(w => w.length > 1 && !PARADAS.has(w)).map(w => w.replace(/(oes|aes|eis|ais|es|s)$/, ''));

const ENT = {nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", ordm: 'º', ordf: 'ª', sect: '§', deg: '°', ndash: '–', mdash: '—', laquo: '«', raquo: '»', hellip: '…', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', middot: '·',
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', atilde: 'ã', otilde: 'õ', Atilde: 'Ã', Otilde: 'Õ',
  acirc: 'â', ecirc: 'ê', ocirc: 'ô', Acirc: 'Â', Ecirc: 'Ê', Ocirc: 'Ô', agrave: 'à', Agrave: 'À', ccedil: 'ç', Ccedil: 'Ç', uuml: 'ü'};
export function entidades(s) {
  return s.replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-zA-Z]+);/g, (m, n) => ENT[n] != null ? ENT[n] : m);
}

// Decodifica respeitando o charset (o Planalto ainda usa windows-1252 em várias páginas)
export function decodificar(bytes, contentType) {
  let cs = (String(contentType || '').match(/charset=([\w-]+)/i) || [])[1];
  if (!cs) {
    const cabeca = new TextDecoder('latin1').decode(bytes.slice(0, 4000));
    cs = (cabeca.match(/charset=["']?([\w-]+)/i) || [])[1];
  }
  cs = (cs || '').toLowerCase();
  // UTF-8 só se o conteúdo for UTF-8 válido; senão windows-1252 (o Planalto mistura e nem sempre declara)
  if (!cs || cs === 'utf-8' || cs === 'utf8') {
    try { return new TextDecoder('utf-8', {fatal: true}).decode(bytes); } catch (e) { cs = 'windows-1252'; }
  }
  if (cs === 'iso-8859-1' || cs === 'latin1') cs = 'windows-1252';
  try { return new TextDecoder(cs).decode(bytes); } catch (e) { return new TextDecoder('windows-1252').decode(bytes); }
}

// HTML → texto em linhas. Remove o que foi revogado (riscado) e marca títulos de página.
export function htmlParaTexto(html, marcarTitulos) {
  let s = String(html)
    .replace(/\s*[\r\n]+\s*/g, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|nav|header|footer)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(strike|s|del)\b[\s\S]*?<\/\1>/gi, ' ');
  if (marcarTitulos) s = s.replace(/<h([1-3])\b[^>]*>/gi, '\n§§T ');
  s = s.replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h\d|table|section|article|dd|dt)>/gi, '\n')
    .replace(/<(p|div|tr|li|table|section|article)\b[^>]*>/gi, '\n')
    .replace(/<\/t[dh]>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  s = entidades(s).replace(/\u00a0/g, ' ');
  return s.split('\n').map(l => l.replace(/[ \t\r\f\v]+/g, ' ').trim()).filter(l => l && !/^[.\s…]+$/.test(l)).join('\n');
}

const TETO = 1600;
// Quebra um texto longo em partes de até TETO caracteres, preferindo fronteiras de parágrafo
export function fatiar(texto, teto) {
  const max = teto || TETO, partes = [];
  let atual = '';
  for (const l of texto.split('\n')) {
    if (atual && (atual.length + l.length + 1) > max) { partes.push(atual); atual = ''; }
    if (l.length > max) { for (let i = 0; i < l.length; i += max) partes.push(l.slice(i, i + max)); continue; }
    atual += (atual ? '\n' : '') + l;
  }
  if (atual) partes.push(atual);
  return partes;
}

const RE_ART = /^Art\.\s*(\d{1,4}(?:\.\d{3})*)\s*[ºo°]?\s*(-\s*[A-Z]{1,2})?\b/;
const RE_ART_CITADO = /^["“”']\s*Art\.\s*(\d{1,4}(?:\.\d{3})*)\s*[ºo°]?\s*(-\s*[A-Z]{1,2})?\b/;
const RE_ESTRUTURA = /^(LIVRO|T[ÍI]TULO|CAP[ÍI]TULO|SE[ÇC][ÃA]O|Se[çc][ãa]o|SUBSE[ÇC][ÃA]O|Subse[çc][ãa]o)\s+[IVXLCDM]+\b/;

// Quando o Planalto mostra a redação antiga e logo depois a nova "(Redação dada pela ...)", fica só a nova
const RE_ROTULO = /^(§\s*\d+º?|Parágrafo único|[IVXLCDM]+\s*[-–]|[a-z]\))/;
export function semRedacaoAntiga(linhas) {
  const fora = new Set();
  linhas.forEach((l, i) => {
    if (!/\((Reda[çc][ãa]o dada|Vide reda)/i.test(l)) return;
    const r = (l.match(RE_ROTULO) || [])[1];
    if (!r) return;
    for (let j = i - 1; j >= Math.max(0, i - 3); j--) {
      if (fora.has(j)) continue;
      const rj = (linhas[j].match(RE_ROTULO) || [])[1];
      if (rj && rj.replace(/\s/g, '') === r.replace(/\s/g, '') && !/\(Reda[çc][ãa]o dada/i.test(linhas[j])) { fora.add(j); break; }
    }
  });
  return linhas.filter((l, i) => !fora.has(i));
}

const rotulo = a => a.startsWith('anexo-') ? 'Anexo ' + a.slice(6) : a.startsWith('cit-') ? 'texto dado ao art. ' + a.slice(4) + ' da norma alterada' : 'art. ' + a;
// Texto de lei → um trecho por artigo (artigos longos em partes), com o capítulo como contexto
export function dividirLei(texto, fonte) {
  const linhas = texto.split('\n');
  const trechos = [];
  let estrutura = {}, art = null, artPai = null, buf = [], capAtual = '';
  const fechar = () => {
    if (!art || !buf.length) return;
    const corpo = semRedacaoAntiga(buf).join('\n');
    const partes = fatiar(corpo);
    partes.forEach((p, i) => trechos.push({
      id: fonte.id + (art.startsWith('anexo') ? '-' : '-art-') + art.toLowerCase() + (partes.length > 1 ? '-p' + (i + 1) : ''),
      titulo: fonte.sigla + ', ' + rotulo(art) + (partes.length > 1 ? ' (parte ' + (i + 1) + ' de ' + partes.length + ')' : ''),
      contexto: capAtual,
      texto: p,
      fonte: fonte.sigla + ', ' + rotulo(art),
      url: fonte.url,
    }));
  };
  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i];
    const e = l.match(RE_ESTRUTURA);
    if (e) {
      const nivel = sem(e[1]).replace(/^sub/, 'sub');
      const prox = linhas[i + 1] && !RE_ART.test(linhas[i + 1]) && !RE_ESTRUTURA.test(linhas[i + 1]) && linhas[i + 1].length < 160 ? ' – ' + linhas[i + 1] : '';
      estrutura[nivel] = l + prox;
      const ordem = ['livro', 'titulo', 'capitulo', 'secao', 'subsecao'];
      ordem.slice(ordem.indexOf(nivel) + 1).forEach(k => delete estrutura[k]);
      continue;
    }
    const ax = l.match(/^ANEXO\s+([IVXLCDM]+)\b/);
    if (ax) {
      fechar();
      art = 'anexo-' + ax[1]; buf = [l];
      capAtual = 'Anexos';
      continue;
    }
    const cit = l.match(RE_ART_CITADO);
    if (cit && art && !art.startsWith('anexo')) {
      // artigo de outra norma reescrito por esta lei (ex.: EC 132 alterando a Constituição)
      fechar();
      const n = cit[1].replace(/\./g, '') + (cit[2] ? cit[2].replace(/\s/g, '') : '');
      artPai = artPai || art;
      art = 'cit-' + n;
      buf = [l];
      continue;
    }
    const m = l.match(RE_ART);
    if (m) {
      fechar();
      artPai = null;
      art = m[1].replace(/\./g, '') + (m[2] ? m[2].replace(/\s/g, '') : '');
      buf = [l];
      capAtual = ['livro', 'titulo', 'capitulo', 'secao', 'subsecao'].map(k => estrutura[k]).filter(Boolean).join(' › ');
      continue;
    }
    if (art) buf.push(l);
  }
  fechar();
  // artigos repetidos (ex.: texto citado de outra lei) ganham sufixo para o id ficar único
  const vistos = {};
  trechos.forEach(t => { if (vistos[t.id]) t.id += '-' + (++vistos[t.id]); else vistos[t.id] = 1; });
  return trechos;
}

// Página comum → trechos por título (h1–h3)
export function dividirPagina(texto, fonte) {
  const blocos = texto.split('\n§§T ').map(b => b.replace(/^§§T /, ''));
  const trechos = [];
  blocos.forEach((b, i) => {
    const linhas = b.split('\n');
    const tit = (linhas[0] || '').slice(0, 120);
    const corpo = b.trim();
    if (corpo.length < 80) return;
    fatiar(corpo).forEach((p, j) => trechos.push({
      id: fonte.id + '-' + (i + 1) + (j ? '-' + (j + 1) : ''),
      titulo: fonte.sigla + (tit ? ' — ' + tit : ''),
      contexto: '', texto: p, fonte: fonte.sigla, url: fonte.url,
    }));
  });
  return trechos;
}

// Índice invertido: termo → [[posição do documento, peso]]. Termos que aparecem em quase tudo são descartados.
export function montarIndice(docs) {
  const postings = {};
  docs.forEach((d, i) => {
    const conta = {};
    termosIA((d.tags || '') + ' ' + d.titulo + ' ' + (d.contexto || '')).forEach(w => { conta[w] = (conta[w] || 0) + 3; });
    termosIA(d.texto).forEach(w => { conta[w] = Math.min(6, (conta[w] || 0) + 1); });
    for (const w in conta) (postings[w] = postings[w] || []).push([i, Math.min(9, conta[w])]);
  });
  const limite = Math.max(30, docs.length * 0.08);
  for (const w in postings) {
    if (w.length < 2 || /^\d{5,}$/.test(w)) { delete postings[w]; continue; }
    // termo muito comum (cbs, ibs, 2027...): vale só onde está no título, nas etiquetas ou repetido
    if (postings[w].length > limite) postings[w] = postings[w].filter(p => p[1] >= 3).sort((a, b) => b[1] - a[1]).slice(0, 150);
    else if (postings[w].length > 60) postings[w] = postings[w].filter(p => p[1] > 1);
    if (!postings[w].length) delete postings[w];
  }
  return postings;
}

export function hash(s) {
  // FNV-1a 32 bits: só para detectar mudança de texto
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}
