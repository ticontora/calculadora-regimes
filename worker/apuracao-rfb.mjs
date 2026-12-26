// Servidor intermediário entre a calculadora (GitHub Pages) e as APIs da Apuração Assistida da CBS
// da Receita Federal (docs.receitafederal.gov.br/apuracao-cbs, versão 2).
//
// Por que existe: a Receita exige que client_id, client_secret e token fiquem só em servidor
// (Manual Receita Integra v1.4, "Aspectos de Segurança"). O site é estático e público, então
// nenhum desses dados pode ir para o navegador nem para o GitHub.
//
// Publicação (Cloudflare Workers, plano gratuito):
//   1. Crie um Worker e cole este arquivo.
//   2. Em Settings > Variables and Secrets, crie os SEGREDOS (tipo "Secret", nunca "Text"):
//        CHAVE_ACESSO    frase longa que a equipe digita no site para usar o servidor (mín. 24 caracteres)
//        RFB_CREDENCIAIS JSON: [{"apelido":"cliente-a","cnpj":"12345678","clientId":"...","clientSecret":"...","ambiente":"producao"}]
//                        ambiente: "producao" (beta) ou "restrita" (piloto). cnpj: base com 8 dígitos (ou os 14).
//   3. (Recomendado) Crie um KV namespace e ligue ao Worker com o nome TOKENS. Sem ele, o token e o
//      contador diário ficam só na memória da instância e podem se perder.
//   4. (Opcional) Variável ORIGENS com os endereços autorizados, separados por vírgula.
//
// Rotas (as da Receita exigem o cabeçalho X-Chave-Acesso):
//   GET  /empresas                         apelidos e ambiente (sem CNPJ e sem credenciais)
//   POST /solicitar   {apelido, tipo}      tipo: debitos | creditos | pagamentos | recolhimentos
//   POST /darf/pcont  {apelido, pa, opcao, valor}
//   POST /darf/rad    {apelido, chaves[], opcao, valores[]}
//   GET  /situacao?apelido=&tiquete=
//   GET  /resultado?apelido=&tiquete=      baixa o arquivo (URL assinada) e devolve o JSON
//   POST /assistente  {pergunta, historico} Margô, a Assistente da Reforma (Workers AI). ÚNICA rota sem chave: aberta ao site,
//                                          com limite por visitante (IA_LIMITE_IP, padrão 15/dia) e total (IA_LIMITE_DIA, padrão 40/dia)
//
// Assistente: ligue o Workers AI ao Worker com o nome AI (Bindings > Add binding > Workers AI).
// Opcional: IA_LIMITE_DIA (perguntas por dia, padrão 40) e BASE_REFORMA_URL (JSON da base).

const API = 'https://api.receitafederal.gov.br';
const URL_TOKEN = API + '/token';
const BASE = {producao: API + '/apuracao-cbs/v2', restrita: API + '/prr-apuracao-cbs/v2'};
const TIPOS = ['debitos', 'creditos', 'pagamentos', 'recolhimentos'];
const COTA_DIARIA = 4; // FAQ da Receita: até 4 chamadas por API, por dia e por credencial
const ORIGENS_PADRAO = ['https://ticontora.github.io', 'https://calculadora-regimes.vercel.app'];

const memoria = new Map(); // reserva quando não há KV

/* ---------- utilitários ---------- */
function origens(env) {
  return env.ORIGENS ? String(env.ORIGENS).split(',').map(s => s.trim()).filter(Boolean) : ORIGENS_PADRAO;
}
function cabecalhos(origin, env) {
  const ok = origens(env);
  return {
    'Access-Control-Allow-Origin': ok.includes(origin) ? origin : ok[0],
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Chave-Acesso',
    'Access-Control-Max-Age': '600',
    'Vary': 'Origin',
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  };
}
const json = (obj, status, headers) => new Response(JSON.stringify(obj), {status, headers});
const erro = (status, codigo, mensagem, headers) => json({erro: {codigo, mensagem}}, status, headers);

// Comparação em tempo constante (não revela quantos caracteres batem)
function iguais(a, b) {
  const x = new TextEncoder().encode(String(a)), y = new TextEncoder().encode(String(b));
  let dif = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) dif |= (x[i] || 0) ^ (y[i] || 0);
  return dif === 0;
}
function credenciais(env) {
  try {
    const lista = JSON.parse(env.RFB_CREDENCIAIS || '[]');
    return Array.isArray(lista) ? lista : [];
  } catch (e) { return []; }
}
const base8 = c => String(c || '').replace(/\D/g, '').slice(0, 8);
// Dia em Brasília (a cota da Receita reinicia à 00:00)
const diaBrasilia = agora => new Date(agora - 3 * 3600000).toISOString().slice(0, 10);

async function kvGet(env, k) {
  if (env.TOKENS) { const v = await env.TOKENS.get(k); return v ? JSON.parse(v) : null; }
  const m = memoria.get(k); if (!m) return null;
  if (m.ate && m.ate < Date.now()) { memoria.delete(k); return null; }
  return m.v;
}
async function kvPut(env, k, v, ttlSeg) {
  if (env.TOKENS) return env.TOKENS.put(k, JSON.stringify(v), {expirationTtl: Math.max(60, ttlSeg)});
  memoria.set(k, {v, ate: Date.now() + ttlSeg * 1000});
}
async function kvDel(env, k) { if (env.TOKENS) return env.TOKENS.delete(k); memoria.delete(k); }

/* ---------- token OAuth 2.0 (client credentials) ---------- */
// A Receita limita a 2 tokens por hora: o token (válido por 1 h) é guardado e reaproveitado.
async function token(env, cred) {
  const k = 'tk:' + cred.clientId;
  const salvo = await kvGet(env, k);
  if (salvo && salvo.expira > Date.now() + 60000) return salvo.token;
  const r = await fetch(URL_TOKEN, {
    method: 'POST',
    headers: {
      'Authorization': 'Basic ' + btoa(cred.clientId + ':' + cred.clientSecret),
      'Content-Type': 'application/x-www-form-urlencoded',
      'Accept': 'application/json',
    },
    body: 'grant_type=client_credentials',
  });
  if (!r.ok) {
    const e = new Error('A Receita recusou a credencial (HTTP ' + r.status + '). Confira o client_id/client_secret gerados em "Gerar Credencial de Acesso para API".');
    e.status = r.status === 429 ? 429 : 502; e.codigo = r.status === 429 ? 'LIMITE_TOKENS' : 'CREDENCIAL_RECUSADA';
    throw e;
  }
  const j = await r.json();
  if (!j.access_token) { const e = new Error('Resposta de token sem access_token.'); e.status = 502; e.codigo = 'TOKEN_INVALIDO'; throw e; }
  const seg = Number(j.expires_in) > 0 ? Number(j.expires_in) : 3600;
  await kvPut(env, k, {token: j.access_token, expira: Date.now() + seg * 1000}, seg);
  return j.access_token;
}

async function chamarReceita(env, cred, metodo, caminho, corpo) {
  const tk = await token(env, cred);
  const r = await fetch(BASE[cred.ambiente === 'restrita' ? 'restrita' : 'producao'] + caminho, {
    method: metodo,
    headers: Object.assign({'Authorization': 'Bearer ' + tk, 'Accept': 'application/json'}, corpo ? {'Content-Type': 'application/json'} : {}),
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  if (r.status === 401) await kvDel(env, 'tk:' + cred.clientId); // força um token novo na próxima vez
  let j = null;
  try { j = await r.json(); } catch (e) { j = null; }
  return {status: r.status, corpo: j};
}

/* ---------- cota diária por credencial e API ---------- */
async function consumirCota(env, cred, api) {
  const k = 'cota:' + cred.clientId + ':' + api + ':' + diaBrasilia(Date.now());
  const n = (await kvGet(env, k)) || 0;
  if (n >= COTA_DIARIA) return {ok: false, usadas: n};
  await kvPut(env, k, n + 1, 26 * 3600);
  return {ok: true, usadas: n + 1};
}
async function cotas(env, cred) {
  const dia = diaBrasilia(Date.now()), out = {};
  for (const api of TIPOS.concat(['pcont', 'rad'])) out[api] = (await kvGet(env, 'cota:' + cred.clientId + ':' + api + ':' + dia)) || 0;
  return out;
}

/* ---------- validação de entrada ---------- */
const TIQUETE = /^[A-Za-z0-9._:-]{1,120}$/;
const PA = /^(0[1-9]|1[0-2])\/20\d\d$/;
const OPCOES = ['PAGAMENTO_TOTAL', 'PAGAMENTO_PARCIAL'];
const valorOk = v => typeof v === 'number' && isFinite(v) && v > 0 && Math.round(v * 100) === v * 100;

async function lerCorpo(request) {
  const t = await request.text();
  if (t.length > 20000) return null;
  try { return JSON.parse(t || '{}'); } catch (e) { return null; }
}

/* ---------- Assistente da Reforma: Margô (Workers AI) ---------- */
// Base: dados/base-reforma/ no GitHub Pages, reconstruída toda semana a partir das fontes oficiais.
const BASE_DIR = 'https://ticontora.github.io/calculadora-regimes/dados/base-reforma/';
const BASE_REFORMA_URL = 'https://ticontora.github.io/calculadora-regimes/dados/base-reforma.json'; // reserva (só curados)
// Modelos do plano gratuito, em ordem de preferência (se um falhar, tenta o próximo)
const MODELOS_IA = ['@cf/google/gemma-4-26b-a4b-it', '@cf/zai-org/glm-4.7-flash', '@cf/meta/llama-3.1-8b-instruct'];
// Gemma 4 pensa antes de responder (dobra o tempo); para explicar a base pronta, o pensamento não é necessário
const OPCOES_MODELO = {'@cf/google/gemma-4-26b-a4b-it': {chat_template_kwargs: {enable_thinking: false}}};
// Memória da Margô: cada resposta boa fica guardada; a mesma pergunta depois sai na hora.
// A chave inclui a versão das fontes: quando a lei ou a base muda, ela responde de novo com o texto novo.
const MEMORIA_VERSAO = 1, MEMORIA_TTL = 90 * 86400;
const versaoBase = idx => fnv(MEMORIA_VERSAO + '|' + (idx && idx.fontes ? idx.fontes.map(f => f.hash || '').join(',') : '') + '|' + (idx ? idx.nDocs + ':' + idx.nCurados : '')).toString(36);
const chaveMemoria = (idx, pergunta) => fnv(versaoBase(idx) + '|' + [...new Set(termosIA(pergunta))].sort().join(' ')).toString(36);
const CHAVE_MEMORIA = /^[a-z0-9]{1,13}$/;
const sem = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const PARADAS = new Set('a o e de da do das dos em no na nos nas um uma para por com que qual quais como quando onde se ou ao aos sobre mais menos ser sao e eh vai fica tem ter isso esse essa este esta minha meu'.split(' '));
const termosIA = t => sem(t).split(/[^a-z0-9%,]+/).map(w => w.replace(/^,+|,+$/g, '')).filter(w => w.length > 1 && !PARADAS.has(w)).map(w => w.replace(/(oes|aes|eis|ais|es|s)$/, ''));
const fnv = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h; };
// Tira CNPJ, CPF e números longos: dado de cliente não vai para a IA
function limparPergunta(p, max) {
  return String(p || '').slice(0, max || 600)
    .replace(/\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}/g, '[número removido]')
    .replace(/\d{3}\.?\d{3}\.?\d{3}-?\d{2}/g, '[número removido]')
    .replace(/\d{9,}/g, '[número removido]').trim();
}
const cacheArq = new Map();
async function arquivoBase(env, nome) {
  const c = cacheArq.get(nome);
  if (c && c.ate > Date.now()) return c.v;
  const r = await fetch((env.BASE_REFORMA_DIR || BASE_DIR) + nome, {headers: {'Accept': 'application/json'}, cf: {cacheTtl: 3600, cacheEverything: true}});
  if (!r.ok) { const e = new Error('Não foi possível carregar a base da reforma (' + nome + ').'); e.status = 502; e.codigo = 'BASE_INDISPONIVEL'; throw e; }
  const v = await r.json();
  if (cacheArq.size > 150) cacheArq.clear();
  cacheArq.set(nome, {v, ate: Date.now() + 600000});
  return v;
}
const PERGUNTA_CALCULO = /calcul|passo a passo|exemplo|quanto (pag|fica|da|custa|sai)|como (faco|chego|apuro)|formula|conta\b|simula/;
async function buscarTrechos(env, pergunta, anterior, n) {
  const idx = await arquivoBase(env, 'indice.json');
  const pesos = {};
  termosIA(pergunta).forEach(w => { pesos[w] = 1; });
  termosIA(anterior || '').forEach(w => { if (!pesos[w]) pesos[w] = 0.4; });
  const ws = Object.keys(pesos);
  if (!ws.length) return {trechos: [], idx};
  const fatias = [...new Set(ws.map(w => fnv(w) % idx.fatiasTermos))];
  const tabelas = await Promise.all(fatias.map(f => arquivoBase(env, 't-' + String(f).padStart(2, '0') + '.json')));
  const termos = Object.assign({}, ...tabelas);
  const calc = PERGUNTA_CALCULO.test(sem(pergunta));
  const nota = {};
  for (const w of ws) for (const [d, p] of (termos[w] || [])) nota[d] = (nota[d] || 0) + p * pesos[w];
  const lista = Object.keys(nota).map(Number).map(d => [d, nota[d] * (d < idx.nCurados ? (calc ? 2.5 : 1.6) : 1)])
    .filter(x => x[1] >= 3).sort((a, b) => b[1] - a[1]).slice(0, n || 5);
  const frags = [...new Set(lista.map(x => Math.floor(x[0] / idx.porFragmento)))];
  const textos = {};
  (await Promise.all(frags.map(f => arquivoBase(env, 'p-' + String(f).padStart(3, '0') + '.json')))).forEach((arr, i) => { textos[frags[i]] = arr; });
  const trechos = lista.map(([d]) => {
    const x = textos[Math.floor(d / idx.porFragmento)][d % idx.porFragmento];
    return {id: x[0], titulo: x[1], fonte: x[2], texto: String(x[5]).slice(0, 1500)};
  });
  return {trechos, idx};
}
// Reserva: base antiga, só com os trechos curados
async function buscarReserva(env, pergunta) {
  const r = await fetch(env.BASE_REFORMA_URL || BASE_REFORMA_URL, {cf: {cacheTtl: 3600, cacheEverything: true}});
  const base = ((await r.json()).trechos || []);
  const q = termosIA(pergunta);
  return base.map(t => { const tg = ' ' + termosIA(t.tags + ' ' + t.titulo).join(' ') + ' ', tx = ' ' + termosIA(t.texto).join(' ') + ' '; let s = 0; for (const w of q) { if (tg.includes(' ' + w)) s += 3; if (tx.includes(' ' + w)) s += 1; } return {t, s}; })
    .filter(x => x.s >= 3).sort((a, b) => b.s - a.s).slice(0, 5).map(x => ({id: x.t.id, titulo: x.t.titulo, fonte: x.t.fonte, texto: x.t.texto}));
}
function textoDaIA(r) {
  if (!r) return '';
  if (typeof r === 'string') return r;
  return r.response || (r.choices && r.choices[0] && r.choices[0].message && r.choices[0].message.content) || (r.result && r.result.response) || '';
}
function identidade(idx) {
  const quando = idx && idx.geradoEm ? new Date(idx.geradoEm).toLocaleDateString('pt-BR', {timeZone: 'America/Sao_Paulo'}) : 'data desconhecida';
  const fontes = idx && idx.fontes ? idx.fontes.filter(f => f.trechos).map(f => f.sigla).join('; ') : 'LC 214/2025 e documentação da Receita Federal';
  return 'Você é a Margô, assistente da Reforma Tributária da Calculadora de Regimes Tributários; seu nome é a sigla de Mentora de Apuração da Reforma com Guias Oficiais. ' +
    'Você ajuda contadores e empresários com CBS, IBS, Imposto Seletivo, créditos, Simples Nacional, imóveis, transição de 2026 a 2033 e apuração assistida, e mostra o passo a passo dos cálculos. ' +
    'Sua base vem só de fontes oficiais (' + fontes + ') e de guias de cálculo da calculadora; ela é reconstruída toda semana, e a versão atual é de ' + quando + '. ' +
    'Você lembra da conversa atual. Você não recebe CNPJ, CPF nem nomes de clientes, e não dá parecer sobre caso concreto. ' +
    'A calculadora também tem ferramentas prontas (Planejamento tributário, Simples integral × Híbrido, Apuração de CBS/IBS, Preço de venda, Calculadora Imobiliária, Gestor de Apuração Assistida) que você pode indicar.';
}
async function perguntarIA(env, pergunta, trechos, historico, idx) {
  const contexto = trechos.map((t, i) => '[' + (i + 1) + '] ' + t.titulo + ' (fonte: ' + t.fonte + ')\n' + t.texto).join('\n\n');
  const messages = [{role: 'system', content: identidade(idx) + '\n\nREGRAS:\n' +
    '- Responda em português do Brasil, de um jeito natural e fácil de entender, como uma contadora experiente explicando para um cliente que não é da área: frases curtas, sem juridiquês, e explique cada sigla na primeira vez que aparecer (por exemplo, CBS é a contribuição federal que substitui PIS e Cofins). Converse de forma leve e acolhedora, como uma colega de trabalho que entende do assunto: pode responder a um cumprimento, usar expressões do dia a dia e, quando ajudar, terminar com uma pergunta curta para entender melhor o caso (por exemplo, se a empresa é do Simples ou quanto fatura). Não se apresente a cada resposta. Se a pessoa puxar outro assunto, responda com simpatia em uma frase e traga a conversa de volta para a reforma. Até 180 palavras; cálculos podem ser um pouco mais longos.\n' +
    '- Use SOMENTE as informações dos trechos numerados abaixo e da conversa. Indique a fonte com o número do trecho entre colchetes, como [1], no fim da frase principal; não repita a citação em toda frase.\n' +
    '- Em perguntas de cálculo, mostre o passo a passo numerado com a fórmula; se o usuário der valores, faça a conta etapa por etapa e confira o resultado. Deixe claro quando a alíquota usada é estimativa.\n' +
    '- Se os trechos não responderem (ou não houver trechos), não afirme nenhuma regra, número ou prazo: se for conversa, responda com simpatia; se for dúvida tributária, diga com naturalidade que não encontrou isso na sua base e peça para a pessoa explicar de outro jeito, ou sugira a LC 214/2025 e a Receita Federal.\n' +
    '- Nunca invente artigos, números ou prazos que não estejam nos trechos. Não dê parecer sobre caso concreto: explique a regra.\n\nTRECHOS:\n' + contexto}];
  for (const h of (historico || []).slice(-6)) messages.push({role: h.papel === 'iva' ? 'assistant' : 'user', content: limparPergunta(h.texto, 700)});
  messages.push({role: 'user', content: pergunta});
  let ultimoErro = null; const tentativas = [];
  for (const modelo of MODELOS_IA) {
    try {
      const r = await env.AI.run(modelo, Object.assign({messages, max_tokens: 2000, temperature: 0.2}, OPCOES_MODELO[modelo] || {}));
      const txt = String(textoDaIA(r)).replace(/<think>[\s\S]*?<\/think>/g, '').trim();
      if (txt) return {resposta: txt, modelo}; tentativas.push(modelo + ': vazio ' + JSON.stringify(r).slice(0, 300));
    } catch (e) { ultimoErro = e; tentativas.push(modelo + ': ' + String(e && e.message || e).slice(0, 200)); }
  }
  const e = new Error('O modelo de IA não respondeu' + (ultimoErro && /403|5035|limit|neuron/i.test(String(ultimoErro.message)) ? ' (cota gratuita do dia esgotada ou modelo indisponível no plano gratuito).' : '.'));
  e.status = 503; e.codigo = 'IA_INDISPONIVEL'; console.log(JSON.stringify(tentativas)); e.message += ' Detalhe: ' + tentativas.join(' | '); throw e;
}
const SAUDACAO = /^(oi+|ola|opa|bom dia|boa tarde|boa noite|e ai|tudo bem|obrigad[oa]|valeu|ok|blz|beleza)\b[\s!.?,]*$/;
async function assistente(env, b, h) {
  if (!env.AI) return erro(503, 'IA_NAO_LIGADA', 'O Workers AI não está ligado ao servidor (binding AI).', h);
  const pergunta = limparPergunta(b && b.pergunta);
  if (pergunta.length < 2) return erro(400, 'PERGUNTA_CURTA', 'Escreva a sua pergunta.', h);
  if (SAUDACAO.test(sem(pergunta))) {
    const agradece = /obrigad|valeu/.test(sem(pergunta));
    const op = agradece ? ['Por nada! Foi um prazer. Se aparecer outra dúvida, tô por aqui.', 'Imagina! Qualquer coisa sobre a reforma, é só chamar.', 'De nada! Boa sorte aí com as contas.']
      : ['Oi! Tudo bem por aí? Me conta: qual dúvida da reforma tá te tirando o sono hoje?', 'Olá! Que bom te ver por aqui. Quer começar pelo adiamento de 2027, pela alíquota da CBS ou por um cálculo?', 'Oi, oi! Pode mandar a pergunta, do jeito que vier. Se tiver valores, eu faço a conta com você.'];
    return json({resposta: op[Math.floor(Math.random() * op.length)], fontes: [], semBase: true}, 200, h);
  }
  const historico = Array.isArray(b.historico) ? b.historico.filter(x => x && typeof x.texto === 'string').slice(-6) : [];
  const anterior = (historico.filter(x => x.papel !== 'iva').slice(-1)[0] || {}).texto || '';
  // pergunta que não depende da conversa: tenta a memória primeiro (resposta na hora, sem gastar a cota de IA)
  const avulsa = !historico.some(x => x.papel !== 'iva');
  let chave = null;
  if (avulsa) {
    try {
      chave = chaveMemoria(await arquivoBase(env, 'indice.json'), pergunta);
      const m = await kvGet(env, 'mem:' + chave);
      if (m && m.resposta) { const rm = json({resposta: m.resposta, fontes: m.fontes || [], chave, daMemoria: true, baseAtualizadaEm: m.base}, 200, h); rm.daMemoria = true; return rm; }
    } catch (e) { chave = null; }
  }
  let trechos = [], idx = null;
  try { const r = await buscarTrechos(env, pergunta, anterior, 5); trechos = r.trechos; idx = r.idx; }
  catch (e) { trechos = await buscarReserva(env, pergunta); }
  const fontes = trechos.map(t => ({id: t.id, titulo: t.titulo, fonte: t.fonte}));
  const semTrechos = !trechos.length;
  if (semTrechos && termosIA(pergunta).length > 6) return json({resposta: 'Hum, essa eu não encontrei na minha base. Consegue me contar de outro jeito? Palavras como CBS, IBS, crédito, Simples, imóveis, transição ou split payment me ajudam a achar a regra certa.', fontes: [], semBase: true}, 200, h);
  const limite = Number(env.IA_LIMITE_DIA) > 0 ? Number(env.IA_LIMITE_DIA) : 40;
  const k = 'ia:' + diaBrasilia(Date.now());
  const n = (await kvGet(env, k)) || 0;
  if (n >= limite) return erro(429, 'COTA_IA', 'O limite de ' + limite + ' perguntas de hoje foi atingido. Volta à meia-noite.', h);
  await kvPut(env, k, n + 1, 26 * 3600);
  const r = await perguntarIA(env, pergunta, trechos, historico, idx);
  if (semTrechos) return json({resposta: r.resposta, fontes: [], semBase: true, modelo: r.modelo}, 200, h);
  if (chave && r.resposta.length > 40 && !/^N[aã]o encontrei/i.test(r.resposta)) {
    try { await kvPut(env, 'mem:' + chave, {resposta: r.resposta, fontes, pergunta, base: idx && idx.geradoEm, em: Date.now()}, MEMORIA_TTL); } catch (e) { /* memória é bônus */ }
  }
  return json({resposta: r.resposta, fontes, modelo: r.modelo, chave, usadasHoje: n + 1, limiteDia: limite, baseAtualizadaEm: idx && idx.geradoEm}, 200, h);
}

// 👍 guarda por mais tempo; 👎 apaga da memória, e a próxima pessoa recebe uma resposta nova
async function avaliar(env, b, h) {
  const chave = String((b && b.chave) || '');
  if (!CHAVE_MEMORIA.test(chave)) return erro(400, 'CHAVE_INVALIDA', 'Resposta não identificada.', h);
  const k = 'mem:' + chave, m = await kvGet(env, k);
  if (!m) return json({ok: true}, 200, h);
  if (b.util === false) await kvDel(env, k);
  else if (b.util === true) await kvPut(env, k, Object.assign(m, {boas: (m.boas || 0) + 1}), 2 * MEMORIA_TTL);
  return json({ok: true}, 200, h);
}

/* ---------- roteamento ---------- */
export default {
  async fetch(request, env) {
    env = env || {};
    const h = cabecalhos(request.headers.get('Origin') || '', env);
    if (request.method === 'OPTIONS') return new Response(null, {status: 204, headers: h});
    // Margô (Assistente da Reforma): aberta ao público do site, sem chave; protegida por origem e limite por visitante
    const caminho = new URL(request.url).pathname.replace(/\/+$/, '');
    if (request.method === 'POST' && (caminho === '/assistente' || caminho === '/assistente/avaliar')) {
      const origem = request.headers.get('Origin') || '';
      if (origem && !origens(env).includes(origem)) return erro(403, 'ORIGEM_NAO_PERMITIDA', 'Use o assistente pelo site da calculadora.', h);
      try {
        const b = await lerCorpo(request);
        if (!b) return erro(400, 'CORPO_INVALIDO', 'Corpo da requisição inválido.', h);
        if (caminho === '/assistente/avaliar') return await avaliar(env, b, h);
        const ip = request.headers.get('CF-Connecting-IP') || 'sem-ip';
        const kIp = 'ia-ip:' + fnv(ip).toString(36) + ':' + diaBrasilia(Date.now());
        const limiteIp = Number(env.IA_LIMITE_IP) > 0 ? Number(env.IA_LIMITE_IP) : 15;
        const nIp = (await kvGet(env, kIp)) || 0;
        if (nIp >= limiteIp) return erro(429, 'COTA_VISITANTE', 'Você já fez ' + limiteIp + ' perguntas hoje. Volte amanhã: o limite reinicia à meia-noite.', h);
        const resp = await assistente(env, b, h);
        if (resp.status === 200 && !resp.daMemoria) await kvPut(env, kIp, nIp + 1, 26 * 3600); // resposta da memória não gasta a cota
        return resp;
      } catch (e) { return erro(e.status || 502, e.codigo || 'FALHA', e.message || 'Falha no assistente.', h); }
    }
    if (!env.CHAVE_ACESSO || String(env.CHAVE_ACESSO).length < 24) return erro(503, 'NAO_CONFIGURADO', 'O segredo CHAVE_ACESSO não foi configurado no servidor (mínimo de 24 caracteres).', h);
    if (!iguais(request.headers.get('X-Chave-Acesso') || '', env.CHAVE_ACESSO)) return erro(401, 'CHAVE_INVALIDA', 'Chave de acesso do servidor incorreta.', h);

    const url = new URL(request.url);
    const rota = url.pathname.replace(/\/+$/, '') || '/';
    const lista = credenciais(env);
    const achar = apelido => lista.find(c => c.apelido === apelido && c.clientId && c.clientSecret && base8(c.cnpj).length === 8);

    try {
      if (request.method === 'GET' && rota === '/empresas') {
        const out = [];
        for (const c of lista) if (c.apelido) out.push({apelido: c.apelido, ambiente: c.ambiente === 'restrita' ? 'restrita' : 'producao', completa: !!achar(c.apelido), cotas: achar(c.apelido) ? await cotas(env, c) : null});
        return json({empresas: out, cotaDiaria: COTA_DIARIA}, 200, h);
      }

      if (request.method === 'POST' && (rota === '/solicitar' || rota === '/darf/pcont' || rota === '/darf/rad')) {
        const b = await lerCorpo(request);
        if (!b) return erro(400, 'CORPO_INVALIDO', 'Corpo da requisição inválido.', h);
        const cred = achar(b.apelido);
        if (!cred) return erro(404, 'EMPRESA_DESCONHECIDA', 'Apelido sem credencial completa no servidor.', h);
        let api, caminho, corpo;
        if (rota === '/solicitar') {
          if (!TIPOS.includes(b.tipo)) return erro(400, 'TIPO_INVALIDO', 'Tipo deve ser ' + TIPOS.join(', ') + '.', h);
          api = b.tipo; caminho = '/' + b.tipo + '/' + base8(cred.cnpj); corpo = {urlRetorno: ''};
        } else if (rota === '/darf/pcont') {
          if (!PA.test(b.pa || '')) return erro(400, 'PA_INVALIDO', 'Período de apuração no formato mm/aaaa.', h);
          if (!OPCOES.includes(b.opcao)) return erro(400, 'OPCAO_INVALIDA', 'Opção de pagamento inválida.', h);
          if (b.opcao === 'PAGAMENTO_PARCIAL' && !valorOk(b.valor)) return erro(400, 'VALOR_INVALIDO', 'Informe o valor do DARF parcial.', h);
          api = 'pcont'; caminho = '/pcont/' + base8(cred.cnpj);
          corpo = {urlRetorno: '', pa: b.pa, opcaoPagamento: b.opcao};
          if (b.opcao === 'PAGAMENTO_PARCIAL') corpo.valorDarfParcial = b.valor;
        } else {
          const ch = Array.isArray(b.chaves) ? b.chaves.map(String) : [];
          if (!ch.length || ch.length > 99 || ch.some(c => !/^\d{44}$/.test(c)) || new Set(ch).size !== ch.length) return erro(400, 'CHAVES_INVALIDAS', 'Informe de 1 a 99 chaves de 44 dígitos, sem repetir.', h);
          if (!OPCOES.includes(b.opcao)) return erro(400, 'OPCAO_INVALIDA', 'Opção de pagamento inválida.', h);
          api = 'rad'; caminho = '/rad/' + base8(cred.cnpj);
          corpo = {urlRetorno: '', chaveDFE: ch, opcaoPagamento: b.opcao};
          if (b.opcao === 'PAGAMENTO_PARCIAL') {
            const v = Array.isArray(b.valores) ? b.valores : [];
            if (v.length !== ch.length || !v.every(valorOk)) return erro(400, 'VALORES_INVALIDOS', 'Um valor por chave, na mesma ordem.', h);
            corpo.valorDarfParcial = v;
          }
        }
        const cota = await consumirCota(env, cred, api);
        if (!cota.ok) return erro(429, 'COTA_ESGOTADA', 'As ' + COTA_DIARIA + ' chamadas de hoje desta API já foram usadas para esta empresa. A cota reinicia à meia-noite (Brasília).', h);
        const r = await chamarReceita(env, cred, 'POST', caminho, corpo);
        if (r.status === 201 || r.status === 200) return json({tiquete: r.corpo && r.corpo.tiqueteSolicitacao, tEASegundos: r.corpo && r.corpo.tEASegundos, usadasHoje: cota.usadas}, 201, h);
        return json({erro: {codigo: (r.corpo && r.corpo.codigoErro) || 'HTTP_' + r.status, mensagem: (r.corpo && r.corpo.mensagemErro) || 'A Receita respondeu HTTP ' + r.status + '.', dadosInvalidos: r.corpo && r.corpo.dadosInvalidos}, usadasHoje: cota.usadas}, r.status >= 500 ? 502 : r.status, h);
      }

      if (request.method === 'GET' && (rota === '/situacao' || rota === '/resultado')) {
        const cred = achar(url.searchParams.get('apelido'));
        const tq = url.searchParams.get('tiquete') || '';
        if (!cred) return erro(404, 'EMPRESA_DESCONHECIDA', 'Apelido sem credencial completa no servidor.', h);
        if (!TIQUETE.test(tq)) return erro(400, 'TIQUETE_INVALIDO', 'Tíquete inválido.', h);
        if (rota === '/situacao') {
          const r = await chamarReceita(env, cred, 'GET', '/situacao/' + encodeURIComponent(tq));
          if (r.status !== 200) return json({erro: {codigo: (r.corpo && r.corpo.codigoErro) || 'HTTP_' + r.status, mensagem: (r.corpo && r.corpo.mensagemErro) || 'A Receita respondeu HTTP ' + r.status + '.'}}, r.status >= 500 ? 502 : r.status, h);
          return json(r.corpo || {}, 200, h);
        }
        const d = await chamarReceita(env, cred, 'GET', '/download/' + encodeURIComponent(tq));
        if (d.status !== 200 || !d.corpo || !d.corpo.urlAssinada) return json({erro: {codigo: (d.corpo && d.corpo.codigoErro) || 'HTTP_' + d.status, mensagem: (d.corpo && d.corpo.mensagemErro) || 'Arquivo ainda indisponível.'}}, d.status === 404 ? 404 : d.status >= 500 ? 502 : d.status, h);
        if (d.corpo.urlAssinadaExpiraEm && Date.parse(d.corpo.urlAssinadaExpiraEm) < Date.now()) return erro(410, 'URL_EXPIRADA', 'O link do arquivo expirou. Faça uma nova solicitação.', h);
        const u = new URL(d.corpo.urlAssinada);
        if (u.protocol !== 'https:') return erro(502, 'URL_SUSPEITA', 'Link do arquivo não usa HTTPS.', h);
        // GET simples, sem token e sem cabeçalhos extras (exigência da URL pré-assinada)
        const a = await fetch(u.toString());
        if (!a.ok) return erro(502, 'DOWNLOAD_FALHOU', 'Falha ao baixar o arquivo da Receita (HTTP ' + a.status + ').', h);
        const texto = await a.text();
        try { return json(JSON.parse(texto), 200, h); } catch (e) { return erro(502, 'ARQUIVO_INVALIDO', 'O arquivo da Receita não é JSON.', h); }
      }

      return erro(404, 'ROTA_INVALIDA', 'Rota inexistente.', h);
    } catch (e) {
      return erro(e.status || 502, e.codigo || 'FALHA', e.message || 'Falha ao falar com a Receita.', h);
    }
  },
};

// Para os testes automatizados
export const _interno = {diaBrasilia, iguais, base8, memoria, BASE, URL_TOKEN, limparPergunta, buscarTrechos, termosIA, fnv, cacheArq};
