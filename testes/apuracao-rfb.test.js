// API da Apuração Assistida da CBS: conversão do retorno, mescla incremental e servidor intermediário.
const test = require('node:test');
const assert = require('node:assert');
const R = require('../motor/apuracao-rfb.js');
const A = require('../motor/apuracao.js');

const CH1 = '35261212345678000190550010000000011000000011';
const CH2 = '35261298765432000110550010000000021000000022';

const DEBITOS = {tiqueteSolicitacao: 't1', ni: '12345678', niConsumidor: '12345678000190', geradoEm: '2026-12-10T12:00:00Z', apuracao: [
  {pa: '11/2026', debitos: [{origem: 0, documento: 55, chave: CH1, emissao: '2026-11-05T10:00:00Z', registro: '2026-11-05T10:01:00Z', atualizacao: '2026-12-01T00:00:00Z',
    cbs: {apurado: 900, extinto: 600, saldoDevedor: 300}}]}]};
const CREDITOS = {tiqueteSolicitacao: 't2', ni: '12345678', niConsumidor: '12345678000190', geradoEm: '2026-12-10T12:00:00Z', apuracao: [
  {pa: '11/2026', creditos: [{origem: 0, documento: 55, chave: CH2, emissao: '2026-11-08T10:00:00Z', registro: '2026-11-08T10:00:00Z', atualizacao: '2026-12-02T00:00:00Z',
    cbs: {apurado: 450, apropriacao: {aApropriar: 150, apropriado: 300, utilizacao: {utilizado: 100, naoUtilizado: {saldoCredor: 200}}}}}]}]};

test('débitos viram linhas do extrato: extinto = apurado − saldo devedor', () => {
  const c = R.converter('debitos', DEBITOS);
  assert.strictEqual(c.linhas.length, 1);
  const l = c.linhas[0];
  assert.strictEqual(l.lado, 'debito'); assert.strictEqual(l.chave, CH1); assert.strictEqual(l.competencia, '2026-11');
  assert.strictEqual(l.vcbs, 900); assert.strictEqual(l.extCbs, 600); assert.strictEqual(l.emit.cnpj, '12345678');
  assert.strictEqual(l.vibs, null); assert.strictEqual(l.vbc, null); assert.strictEqual(l.modelo, '55');
});

test('créditos: apropriado vira o efetivado; situação parcial no Gestor', () => {
  const c = R.converter('creditos', CREDITOS);
  const l = c.linhas[0];
  assert.strictEqual(l.aprCbs, 300); assert.strictEqual(l.vcbs, 450); assert.strictEqual(l.rfb.saldoCredor, 200);
  const base = A.montarBase({fisco: c.linhas}, []);
  const d = base.docs[0];
  assert.strictEqual(A.situacao(d, 'cbs'), 'apropriado_parcial');
  assert.strictEqual(A.naoEfetivado(d, 'cbs'), 150);
});

test('arquivo sem movimento devolve lista vazia, sem erro', () => {
  const c = R.converter('debitos', {ni: '12345678', geradoEm: '2026-12-10T00:00:00Z', apuracao: []});
  assert.deepStrictEqual(c.linhas, []); assert.deepStrictEqual(c.erros, []);
});

test('mescla incremental: atualiza por chave, ignora versão mais antiga e preserva o nome da contraparte', () => {
  const v1 = R.converter('debitos', DEBITOS).linhas;
  v1[0].dest = {cnpj: '98765432000110', nome: 'Cliente X'};
  const novo = JSON.parse(JSON.stringify(DEBITOS));
  novo.apuracao[0].debitos[0].cbs = {apurado: 900, extinto: 900, saldoDevedor: 0};
  novo.apuracao[0].debitos[0].atualizacao = '2026-12-09T00:00:00Z';
  const r = R.mesclar(v1, R.converter('debitos', novo).linhas);
  assert.strictEqual(r.atualizadas, 1); assert.strictEqual(r.linhas[0].extCbs, 900); assert.strictEqual(r.linhas[0].dest.nome, 'Cliente X');
  const velho = JSON.parse(JSON.stringify(DEBITOS)); velho.apuracao[0].debitos[0].atualizacao = '2026-11-01T00:00:00Z';
  const r2 = R.mesclar(r.linhas, R.converter('debitos', velho).linhas);
  assert.strictEqual(r2.ignoradas, 1); assert.strictEqual(r2.linhas[0].extCbs, 900);
});

test('sem base, alíquota e IBS na API: a conciliação compara só a CBS', () => {
  const fisco = R.converter('debitos', DEBITOS).linhas;
  const xml = [{chave: CH1, emit: {cnpj: '12345678000190', nome: 'Empresa'}, dest: {cnpj: '98765432000110', nome: 'Cliente'}, data: '2026-11-05', vbc: 10000, pcbs: 9, vcbs: 900, vibs: 100}];
  const base = A.montarBase({fisco, xml}, [{cnpj: '12345678000190', nome: 'Empresa'}]);
  const conc = A.conciliar(base.docs, 'xml', 'debito');
  assert.strictEqual(conc.grupos.conciliado.length, 1, JSON.stringify(conc.grupos.divergente.map(x => x.campos)));
  xml[0].vcbs = 950;
  const conc2 = A.conciliar(A.montarBase({fisco, xml}, []).docs, 'xml', 'debito');
  assert.deepStrictEqual(conc2.grupos.divergente[0].campos, ['vcbs']);
});

test('pagamentos e DARF', () => {
  const p = R.converterPagamentos({apuracao: [{dataArrecadacao: '2026-12-05', pagamentos: [{numeroDARF: '07', tipo: 1, composicao: [{pa: '11/2026', vencimento: '2026-12-20', chaveDFE: CH2, principal: 50, multa: 0, juros: 0, total: 50}]}]}]});
  assert.strictEqual(p[0].tipo, 'RAD'); assert.strictEqual(p[0].competencia, '2026-11'); assert.strictEqual(p[0].total, 50);
  const ok = R.lerDarf({cdRetorno: 'DARF_GERADO', darf: {codigoBarras: '8581', chavePIX: 'pix', linkDarfPDF: 'https://x.receita.fazenda.gov.br/d.pdf'}, informacoesPagamento: {dataMaximaPagamento: '2026-12-31', valorDarfPrincipal: 300, valorDarfTotal: 300}});
  assert.ok(ok.ok); assert.strictEqual(ok.total, 300); assert.ok(R.linkSeguro(ok.pdf));
  assert.ok(!R.linkSeguro('https://gov.br.exemplo.com/x')); assert.ok(!R.linkSeguro('http://receita.gov.br/x'));
  const nao = R.lerDarf({cdRetorno: 'DADOS_DE_ENTRADA_INVALIDOS', dadosInvalidos: ['pa']});
  assert.ok(!nao.ok); assert.deepStrictEqual(nao.invalidos, ['pa']);
});

test('cota diária conta só pedidos aceitos e reinicia à meia-noite de Brasília', () => {
  const h = [
    {apelido: 'a', api: 'debitos', tiquete: '1', criadaEm: '2026-12-15T02:59:00Z'}, // 23:59 do dia 14 em Brasília
    {apelido: 'a', api: 'debitos', tiquete: '2', criadaEm: '2026-12-15T03:01:00Z'},
    {apelido: 'a', api: 'debitos', criadaEm: '2026-12-15T04:00:00Z'}, // falhou no envio
    {apelido: 'a', api: 'creditos', tiquete: '3', criadaEm: '2026-12-15T04:00:00Z'}];
  assert.strictEqual(R.usadasHoje(h, 'a', 'debitos', Date.parse('2026-12-15T15:00:00Z')), 1);
  assert.ok(R.vencida({situacao: 'PENDENTE', criadaEm: '2026-12-15T10:00:00Z'}, Date.parse('2026-12-15T14:01:00Z')));
  assert.ok(!R.vencida({situacao: 'CONCLUIDA', criadaEm: '2026-12-15T10:00:00Z'}, Date.parse('2026-12-15T14:01:00Z')));
});

/* ---------- servidor intermediário, com a Receita simulada ---------- */
const CHAVE = 'uma-frase-de-acesso-bem-comprida-123';
const ENV = {CHAVE_ACESSO: CHAVE, RFB_CREDENCIAIS: JSON.stringify([
  {apelido: 'cliente-a', cnpj: '12.345.678/0001-90', clientId: 'id-a', clientSecret: 'segredo-a', ambiente: 'producao'},
  {apelido: 'cliente-b', cnpj: '98765432', clientId: 'id-b', clientSecret: 'segredo-b', ambiente: 'restrita'},
  {apelido: 'incompleta', cnpj: '11111111'}])};

function receitaFalsa() {
  const chamadas = [];
  const fetchFalso = async (url, op) => {
    op = op || {};
    chamadas.push({url: String(url), metodo: op.method || 'GET', headers: op.headers || {}, body: op.body});
    const u = String(url);
    const r = (obj, status) => new Response(JSON.stringify(obj), {status: status || 200, headers: {'Content-Type': 'application/json'}});
    if (u.endsWith('/token')) return r({access_token: 'tk-' + chamadas.length, expires_in: 3600, token_type: 'Bearer'});
    if (/\/(debitos|creditos|pagamentos|pcont|rad)\/\d{8}$/.test(u)) return r({tiqueteSolicitacao: 'TQ1', tEASegundos: 30}, 201);
    if (/\/situacao\/TQ1$/.test(u)) return r({situacao: 'CONCLUIDA'});
    if (/\/download\/TQ1$/.test(u)) return r({urlAssinada: 'https://s3.exemplo/arq?X-Amz=1', urlAssinadaExpiraEm: new Date(Date.now() + 600000).toISOString()});
    if (u.startsWith('https://s3.exemplo/')) return r(DEBITOS);
    return r({codigoErro: 'X', mensagemErro: 'rota falsa'}, 404);
  };
  return {chamadas, fetchFalso};
}
async function worker() { return (await import('../worker/apuracao-rfb.mjs')).default; }
const req = (caminho, op) => new Request('https://w.exemplo' + caminho, Object.assign({headers: {'X-Chave-Acesso': CHAVE, 'Origin': 'https://ticontora.github.io', 'Content-Type': 'application/json'}}, op || {}));

test('servidor: recusa sem chave, lista empresas sem CNPJ nem credencial', async () => {
  const W = await worker();
  const sem = await W.fetch(new Request('https://w.exemplo/empresas'), ENV);
  assert.strictEqual(sem.status, 401);
  const curta = await W.fetch(req('/empresas'), {CHAVE_ACESSO: 'curta'});
  assert.strictEqual(curta.status, 503);
  const r = await W.fetch(req('/empresas'), ENV);
  const j = await r.json();
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(j.empresas.map(e => [e.apelido, e.ambiente, e.completa]), [['cliente-a', 'producao', true], ['cliente-b', 'restrita', true], ['incompleta', 'producao', false]]);
  const texto = JSON.stringify(j);
  assert.ok(!/segredo|id-a|12345678|98765432/.test(texto), 'vazou dado sensível: ' + texto);
  assert.strictEqual(r.headers.get('Access-Control-Allow-Origin'), 'https://ticontora.github.io');
});

test('servidor: fluxo completo solicitar → situação → resultado, com token reaproveitado', async () => {
  const W = await worker();
  const {chamadas, fetchFalso} = receitaFalsa();
  const original = global.fetch; global.fetch = fetchFalso;
  try {
    const env = Object.assign({}, ENV, {RFB_CREDENCIAIS: ENV.RFB_CREDENCIAIS.replace(/id-a/g, 'id-fluxo')});
    const s = await W.fetch(req('/solicitar', {method: 'POST', body: JSON.stringify({apelido: 'cliente-a', tipo: 'debitos'})}), env);
    assert.strictEqual(s.status, 201);
    assert.strictEqual((await s.json()).tiquete, 'TQ1');
    const tk = chamadas.find(c => c.url.endsWith('/token'));
    assert.strictEqual(tk.headers.Authorization, 'Basic ' + Buffer.from('id-fluxo:segredo-a').toString('base64'));
    assert.strictEqual(tk.body, 'grant_type=client_credentials');
    const sol = chamadas.find(c => /\/debitos\//.test(c.url));
    assert.strictEqual(sol.url, 'https://api.receitafederal.gov.br/apuracao-cbs/v2/debitos/12345678');
    assert.deepStrictEqual(JSON.parse(sol.body), {urlRetorno: ''});
    const st = await (await W.fetch(req('/situacao?apelido=cliente-a&tiquete=TQ1'), env)).json();
    assert.strictEqual(st.situacao, 'CONCLUIDA');
    const res = await W.fetch(req('/resultado?apelido=cliente-a&tiquete=TQ1'), env);
    assert.strictEqual(res.status, 200);
    assert.strictEqual((await res.json()).apuracao[0].debitos[0].chave, CH1);
    const s3 = chamadas.find(c => c.url.startsWith('https://s3.exemplo/'));
    assert.ok(!s3.headers.Authorization, 'URL assinada não pode receber o token');
    assert.strictEqual(chamadas.filter(c => c.url.endsWith('/token')).length, 1, 'token deve ser reaproveitado');
  } finally { global.fetch = original; }
});

test('servidor: ambiente restrito, DARF RAD validado e cota de 4 por dia', async () => {
  const W = await worker();
  const {chamadas, fetchFalso} = receitaFalsa();
  const original = global.fetch; global.fetch = fetchFalso;
  try {
    const env = Object.assign({}, ENV, {RFB_CREDENCIAIS: ENV.RFB_CREDENCIAIS.replace(/id-b/g, 'id-cota')});
    const ruim = await W.fetch(req('/darf/rad', {method: 'POST', body: JSON.stringify({apelido: 'cliente-b', chaves: ['123'], opcao: 'PAGAMENTO_TOTAL'})}), env);
    assert.strictEqual(ruim.status, 400);
    const parcialErrado = await W.fetch(req('/darf/rad', {method: 'POST', body: JSON.stringify({apelido: 'cliente-b', chaves: [CH1, CH2], opcao: 'PAGAMENTO_PARCIAL', valores: [10]})}), env);
    assert.strictEqual(parcialErrado.status, 400);
    for (let i = 0; i < 4; i++) {
      const ok = await W.fetch(req('/darf/rad', {method: 'POST', body: JSON.stringify({apelido: 'cliente-b', chaves: [CH1, CH2], opcao: 'PAGAMENTO_PARCIAL', valores: [10.5, 2]})}), env);
      assert.strictEqual(ok.status, 201, 'chamada ' + (i + 1));
    }
    const quinta = await W.fetch(req('/darf/rad', {method: 'POST', body: JSON.stringify({apelido: 'cliente-b', chaves: [CH1], opcao: 'PAGAMENTO_TOTAL'})}), env);
    assert.strictEqual(quinta.status, 429);
    const rad = chamadas.find(c => /\/rad\//.test(c.url));
    assert.strictEqual(rad.url, 'https://api.receitafederal.gov.br/prr-apuracao-cbs/v2/rad/98765432');
    assert.deepStrictEqual(JSON.parse(rad.body), {urlRetorno: '', chaveDFE: [CH1, CH2], opcaoPagamento: 'PAGAMENTO_PARCIAL', valorDarfParcial: [10.5, 2]});
    const pc = await W.fetch(req('/darf/pcont', {method: 'POST', body: JSON.stringify({apelido: 'cliente-b', pa: '13/2026', opcao: 'PAGAMENTO_TOTAL'})}), env);
    assert.strictEqual(pc.status, 400);
    const tq = await W.fetch(req('/situacao?apelido=cliente-b&tiquete=' + encodeURIComponent('../x')), env);
    assert.strictEqual(tq.status, 400);
  } finally { global.fetch = original; }
});

/* ---------- Assistente da Reforma (Workers AI simulado) ---------- */
const BASE_JSON = require('../dados/base-reforma-curada.json');
function envIA(respostaIA, falhar) {
  const chamadas = [];
  return {chamadas, env: Object.assign({}, ENV, {
    AI: {run: async (modelo, entrada) => { chamadas.push({modelo, entrada}); if (falhar && falhar(modelo)) throw new Error('5035 modelo indisponível'); return {response: respostaIA}; }},
  })};
}
const pathBase = require('path').join(__dirname, '..', 'dados');
async function comBase(fn) {
  const original = global.fetch;
  global.fetch = async u => {
    const m = String(u).match(/dados\/(base-reforma\/[\w.-]+|base-reforma\.json)$/);
    if (m && require('fs').existsSync(pathBase + '/' + m[1])) return new Response(require('fs').readFileSync(pathBase + '/' + m[1], 'utf8'), {status: 200});
    return new Response('{}', {status: 404});
  };
  try { return await fn(); } finally { global.fetch = original; }
}

test('base da reforma: todo trecho tem id único, título, texto, tags e fonte', () => {
  const ids = new Set();
  for (const t of BASE_JSON.trechos) {
    assert.ok(t.id && t.titulo && t.texto && t.tags && t.fonte, JSON.stringify(t).slice(0, 80));
    assert.ok(!ids.has(t.id), 'id repetido ' + t.id); ids.add(t.id);
  }
  assert.ok(BASE_JSON.trechos.length >= 20);
});

test('assistente: responde só com os trechos achados, tira CNPJ e cita fontes', async () => {
  const W = await worker();
  const {chamadas, env} = envIA('Na locação a redução é de 70% [1].');
  await comBase(async () => {
    const r = await W.fetch(req('/assistente', {method: 'POST', body: JSON.stringify({pergunta: 'Qual a redução no aluguel de imóveis do CNPJ 15.435.766/0001-76?'})}), env);
    const j = await r.json();
    assert.strictEqual(r.status, 200, JSON.stringify(j));
    assert.match(j.resposta, /70%/);
    assert.ok(j.fontes.some(f => f.id === 'imoveis-reducao'));
    const enviado = JSON.stringify(chamadas[0].entrada);
    assert.ok(!/15\.435|15435766/.test(enviado), 'CNPJ foi para a IA');
    assert.match(enviado, /art\. 261|arts\. 251, 260 e 261/);
    assert.match(enviado, /Você é a Margô/);
    assert.strictEqual(chamadas[0].modelo, '@cf/google/gemma-4-26b-a4b-it');
  });
});

test('assistente: sem trecho relevante não chama a IA; modelo indisponível cai para o próximo', async () => {
  const W = await worker();
  const a = envIA('x');
  await comBase(async () => {
    // pergunta longa sem trecho: resposta pronta, sem gastar IA
    const r = await (await W.fetch(req('/assistente', {method: 'POST', body: JSON.stringify({pergunta: 'zorbitron xablau quizumba flimflam brontossauro zigurate quimera'})}), a.env)).json();
    const oi = await (await W.fetch(req('/assistente', {method: 'POST', body: JSON.stringify({pergunta: 'Oi!'})}), a.env)).json();
    assert.ok(oi.resposta.length > 10 && oi.semBase);
    assert.ok(r.semBase); assert.strictEqual(a.chamadas.length, 0);
    // conversa curta sem trecho: a IA responde com leveza, sem fontes e sem guardar na memória
    const papo = await (await W.fetch(req('/assistente', {method: 'POST', body: JSON.stringify({pergunta: 'zorbitron xablau'})}), a.env)).json();
    assert.strictEqual(a.chamadas.length, 1); assert.ok(papo.semBase); assert.deepStrictEqual(papo.fontes, []); assert.ok(!papo.chave);
    assert.match(a.chamadas[0].entrada.messages[0].content, /não afirme nenhuma regra/);
    const b = envIA('Resposta [1].', m => m.includes('gemma'));
    const r2 = await (await W.fetch(req('/assistente', {method: 'POST', body: JSON.stringify({pergunta: 'O que muda em 2027 com a CBS?'})}), b.env)).json();
    assert.strictEqual(r2.modelo, '@cf/zai-org/glm-4.7-flash');
    const semIA = await W.fetch(req('/assistente', {method: 'POST', body: JSON.stringify({pergunta: 'O que muda em 2027?'})}), ENV);
    assert.strictEqual(semIA.status, 503);
  });
});

test('Margô: pergunta de cálculo puxa o guia passo a passo e a memória entra na conversa', async () => {
  const W = await worker();
  const {chamadas, env} = envIA('Passo 1 [1].');
  await comBase(async () => {
    const r = await (await W.fetch(req('/assistente', {method: 'POST', body: JSON.stringify({pergunta: 'Como calcular a CBS e o IBS de uma venda de R$ 1.000? Quero o passo a passo.',
      historico: [{papel: 'usuario', texto: 'Sou do regime regular, CNPJ 15.435.766/0001-76'}, {papel: 'iva', texto: 'Certo, posso ajudar.'}]})}), env)).json();
    assert.ok(r.fontes.slice(0, 2).some(f => f.id === 'guia-calculo-basico'), JSON.stringify(r.fontes));
    const msgs = chamadas[0].entrada.messages;
    assert.strictEqual(msgs[1].role, 'user'); assert.strictEqual(msgs[2].role, 'assistant');
    assert.ok(!/15\.435/.test(JSON.stringify(msgs)), 'CNPJ do histórico foi para a IA');
    const r2 = await (await W.fetch(req('/assistente', {method: 'POST', body: JSON.stringify({pergunta: 'Quem é você e de onde vêm suas fontes?'})}), env)).json();
    assert.ok(r2.fontes.some(f => f.id === 'sobre-iva'), JSON.stringify(r2.fontes));
  });
});

test('gerador: redação antiga é descartada e artigo citado vira trecho próprio', async () => {
  const L = await import('../scripts/base-reforma-lib.mjs');
  const t = L.dividirLei(['Art. 1º A Constituição passa a vigorar:', '"Art. 156-A. Lei complementar instituirá o IBS.', 'Art. 2º Esta lei entra em vigor.', 'Parágrafo único. Antigo.', 'Parágrafo único. Novo. (Redação dada pela Lei Complementar nº 227, de 2026)'].join('\n'), {id: 'ec', sigla: 'EC', url: 'u'});
  assert.deepStrictEqual(t.map(x => x.id), ['ec-art-1', 'ec-art-cit-156-a', 'ec-art-2']);
  assert.ok(!/Antigo/.test(t[2].texto) && /Novo/.test(t[2].texto));
});

test('Margô funciona sem chave de acesso, recusa outra origem e limita por visitante', async () => {
  const W = await worker();
  const {env} = envIA('Resposta [1].');
  const env2 = Object.assign({}, env, {IA_LIMITE_IP: '2'});
  await comBase(async () => {
    const pedir = (origem, ip) => W.fetch(new Request('https://w.exemplo/assistente', {method: 'POST', headers: {'Origin': origem, 'Content-Type': 'application/json', 'CF-Connecting-IP': ip}, body: JSON.stringify({pergunta: 'O que muda em 2027 com a CBS?'})}), env2);
    assert.strictEqual((await pedir('https://ticontora.github.io', '10.0.0.9')).status, 200);
    assert.strictEqual((await pedir('https://site-estranho.com', '10.0.0.9')).status, 403);
    assert.strictEqual((await pedir('https://ticontora.github.io', '10.0.0.9')).status, 200);
    assert.strictEqual((await pedir('https://ticontora.github.io', '10.0.0.9')).status, 429);
    assert.strictEqual((await pedir('https://ticontora.github.io', '10.0.0.8')).status, 200);
    // as rotas da Receita continuam exigindo a chave
    assert.strictEqual((await W.fetch(new Request('https://w.exemplo/empresas'), env2)).status, 401);
  });
});

test('Margô: memória responde a mesma pergunta na hora, 👎 apaga e 👍 mantém; conversa em andamento não usa a memória', () => comBase(async () => {
  const W = await worker();
  const kv = new Map();
  const {chamadas, env} = envIA('A CBS é a contribuição federal que substitui o PIS e a Cofins, calculada por fora [1].');
  env.TOKENS = {get: async k => kv.has(k) ? kv.get(k) : null, put: async (k, v) => { kv.set(k, v); }, delete: async k => { kv.delete(k); }};
  const pedir = (corpo, rota) => W.fetch(new Request('https://x.workers.dev' + (rota || '/assistente'), {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(corpo)}), env).then(r => r.json());
  const p1 = await pedir({pergunta: 'O que é a CBS na memória?', historico: []});
  assert.ok(p1.chave && !p1.daMemoria);
  assert.strictEqual(chamadas.length, 1);
  const p2 = await pedir({pergunta: 'o que é a cbs na memoria', historico: []});
  assert.strictEqual(p2.daMemoria, true);
  assert.strictEqual(p2.resposta, p1.resposta);
  assert.strictEqual(chamadas.length, 1, 'a segunda vez não chama a IA');
  // modelo Gemma sem o modo de pensar
  assert.deepStrictEqual(chamadas[0].entrada.chat_template_kwargs, {enable_thinking: false});
  // continuação de conversa vai sempre à IA
  await pedir({pergunta: 'O que é a CBS na memória?', historico: [{papel: 'usuario', texto: 'E no Simples?'}, {papel: 'iva', texto: 'ok'}]});
  assert.strictEqual(chamadas.length, 2);
  assert.deepStrictEqual(await pedir({chave: p1.chave, util: true}, '/assistente/avaliar'), {ok: true});
  assert.strictEqual(JSON.parse(kv.get('mem:' + p1.chave)).boas, 1);
  await pedir({chave: p1.chave, util: false}, '/assistente/avaliar');
  assert.ok(!kv.has('mem:' + p1.chave));
  const p3 = await pedir({pergunta: 'O que é a CBS na memória?', historico: []});
  assert.ok(!p3.daMemoria);
  assert.strictEqual(chamadas.length, 3);
  const ruim = await W.fetch(new Request('https://x.workers.dev/assistente/avaliar', {method: 'POST', body: JSON.stringify({chave: '../x', util: false})}), env);
  assert.strictEqual(ruim.status, 400);
}));
