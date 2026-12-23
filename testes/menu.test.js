// Menu: todo item aponta para algo que existe, e as 34 calculadoras de referência têm entrada.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const raiz = path.join(__dirname, '..');
const menu = fs.readFileSync(path.join(raiz, 'menu.js'), 'utf8');
const ferr = fs.readFileSync(path.join(raiz, 'ferramentas.js'), 'utf8');
const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
const itens = [...menu.matchAll(/\{id: '([\w-]+)', titulo: '[^']*'(?:, resumo: '[^']*')?, a: \{([^}]*)\}/g)].map(m => ({id: m[1], a: m[2]}));

test('menu tem as 7 seções e ids únicos', () => {
  assert.strictEqual((menu.match(/, itens: \[/g) || []).length, 7);
  assert.strictEqual(new Set(itens.map(i => i.id)).size, itens.length);
});
test('cada item aponta para uma calculadora, modo ou aba que existe', () => {
  const ids = new Set([...ferr.matchAll(/F\.push\(\{id: '(\w+)'/g)].map(m => m[1]));
  for (const i of itens) {
    const f = i.a.match(/ferr: '(\w+)'/), md = i.a.match(/modo: '(\w+)'/), ab = i.a.match(/aba: '(\w+)'/);
    if (f) assert.ok(ids.has(f[1]), i.id + ' → ' + f[1]);
    else if (ab) assert.ok(html.includes('data-aba="' + ab[1] + '"'), i.id + ' → aba ' + ab[1]);
    else assert.ok(['regimes', 'imob', 'apuracao'].includes(md[1]), i.id);
  }
});
test('as 34 calculadoras do calculadoracontabil.com.br (lista de 30/11/2026) têm entrada no menu', () => {
  const ref = ['planejamento', 'simples-hibrido', 'lc224', 'fator-r', 'ganho-pj', 'apuracao-simples', 'apuracao-simples-rt', 'mei', 'clt-mei', 'clt-pj',
    'apuracao-reforma', 'custo-nfe', 'cnpj-pf', 'preco-simples', 'preco-simples-rt', 'preco-hibrido-rt', 'preco-presumido', 'preco-presumido-rt',
    'preco-real', 'preco-real-rt', 'liquido', 'bruto', 'custo', 'decimo', 'ferias', 'rescisao', 'rescisao-pedido', 'jornada', 'escala',
    'renda-fixa', 'sac-price', 'juros', 'liberdade'];
  assert.strictEqual(ref.length, 33); // a 34ª (assistente da reforma) é a personagem Margô, fora do menu desde 23/12/2026
  assert.ok(require('fs').readFileSync(require('path').join(__dirname, '..', 'assistente-ui.js'), 'utf8').includes('Margô'));
  const ids = new Set(itens.map(i => i.id));
  ref.forEach(r => assert.ok(ids.has(r), r));
});
