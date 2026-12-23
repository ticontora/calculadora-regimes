#!/usr/bin/env node
// Reconstrói a base do Assistente da Reforma a partir das fontes oficiais (dados/fontes-reforma.json)
// e dos guias curados (dados/base-reforma-curada.json).
//
// Saída em dados/base-reforma/:
//   indice.json   documentos, índice de busca e situação de cada fonte (lido pelo servidor)
//   p-NNN.json    textos, em fragmentos de até 40 documentos (o servidor só baixa o que precisa)
//   alteracoes.md registro de quando cada fonte mudou
//
// Se uma fonte não puder ser baixada, os trechos da execução anterior são mantidos.
// Uso: node scripts/atualizar-base-reforma.mjs [--offline]   (offline: só reprocessa curados + anteriores)
import fs from 'node:fs';
import path from 'node:path';
import {decodificar, htmlParaTexto, dividirLei, dividirPagina, montarIndice, hash} from './base-reforma-lib.mjs';

const RAIZ = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SAIDA = path.join(RAIZ, 'dados/base-reforma');
const POR_FRAG = 40;
const offline = process.argv.includes('--offline');
const agora = new Date().toISOString();

const fontes = JSON.parse(fs.readFileSync(path.join(RAIZ, 'dados/fontes-reforma.json'), 'utf8')).fontes;
const curada = JSON.parse(fs.readFileSync(path.join(RAIZ, 'dados/base-reforma-curada.json'), 'utf8'));

// Execução anterior (para reaproveitar fonte que falhar e para registrar mudanças)
let anterior = null;
let docsAnteriores = []; // [id, titulo, citação, curado, posição da fonte, texto]
try {
  anterior = JSON.parse(fs.readFileSync(path.join(SAIDA, 'indice.json'), 'utf8'));
  if ((anterior.versao || 0) >= 4) for (const f of fs.readdirSync(SAIDA).filter(n => /^p-\d+\.json$/.test(n)).sort()) docsAnteriores = docsAnteriores.concat(JSON.parse(fs.readFileSync(path.join(SAIDA, f), 'utf8')));
} catch (e) { anterior = null; }
const situacaoAnterior = Object.fromEntries(((anterior && anterior.fontes) || []).map(f => [f.id, f]));

async function baixar(url) {
  let ultimo;
  for (let t = 0; t < 3; t++) {
    try {
      const c = new AbortController();
      const timer = setTimeout(() => c.abort(), 60000);
      const r = await fetch(url, {signal: c.signal, headers: {'User-Agent': 'Mozilla/5.0 (calculadora-regimes; atualizacao semanal da base da reforma)', 'Accept': 'text/html,application/xhtml+xml'}});
      clearTimeout(timer);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const bytes = new Uint8Array(await r.arrayBuffer());
      return decodificar(bytes, r.headers.get('content-type'));
    } catch (e) { ultimo = e; await new Promise(ok => setTimeout(ok, 3000 * (t + 1))); }
  }
  throw ultimo;
}

const docs = [];
const situacao = [];
const alteracoes = [];

// 1) Guias e resumos curados (vêm primeiro e têm prioridade na busca)
for (const t of curada.trechos) docs.push({id: t.id, titulo: t.titulo, contexto: '', tags: t.tags || '', texto: t.texto, fonte: t.fonte, url: t.url || '', curado: 1});

// 2) Fontes oficiais
for (const f of fontes) {
  const ant = situacaoAnterior[f.id];
  let trechos = null, erro = null, textoHash = null;
  if (!offline) {
    try {
      const html = await baixar(f.url);
      const texto = htmlParaTexto(html, f.tipo !== 'lei');
      textoHash = hash(texto);
      trechos = f.tipo === 'lei' ? dividirLei(texto, f) : dividirPagina(texto, f);
      if (!trechos.length) throw new Error('nenhum trecho reconhecido (layout da página mudou?)');
      if (ant && ant.trechos && trechos.length < ant.trechos * 0.5) throw new Error('trechos caíram de ' + ant.trechos + ' para ' + trechos.length + ' (mantida a versão anterior)');
    } catch (e) { erro = String(e && e.message || e); trechos = null; }
  }
  if (!trechos) {
    // reaproveita o que havia
    const pos = fontes.findIndex(x => x.id === f.id);
    trechos = docsAnteriores.filter(d => d[4] === pos).map(d => ({id: d[0], titulo: d[1], contexto: '', texto: d[5] || '', fonte: d[2], url: f.url})).filter(t => t.texto);
  }
  const mudou = textoHash && (!ant || ant.hash !== textoHash);
  if (mudou && ant) alteracoes.push('- ' + agora.slice(0, 10) + ': ' + f.sigla + ' mudou (' + (ant.trechos || 0) + ' → ' + trechos.length + ' trechos). ' + f.url);
  situacao.push({id: f.id, sigla: f.sigla, nome: f.nome, orgao: f.orgao, url: f.url, trechos: trechos.length,
    hash: textoHash || (ant && ant.hash) || null, verificadoEm: textoHash ? agora : (ant && ant.verificadoEm) || null,
    alteradoEm: mudou ? agora : (ant && ant.alteradoEm) || (textoHash ? agora : null), erro});
  for (const t of trechos) docs.push(Object.assign({}, t, {fonteId: f.id, curado: 0}));
  console.log((erro ? '✗ ' : '✓ ') + f.sigla + ': ' + trechos.length + ' trechos' + (erro ? ' — ' + erro : '') + (mudou ? ' (mudou)' : ''));
}

// 3) Índice (fatiado por termo) + fragmentos de texto
//   indice.json  situação das fontes e contagens (pequeno)
//   t-NN.json    termo → [[posição do documento, peso]]  (fatia = fnv(termo) % FATIAS_TERMOS)
//   p-NNN.json   [[id, titulo, citação, curado, posição da fonte, texto], ...]  (posição = fragmento*POR_FRAG + i)
const FATIAS_TERMOS = 64;
const termos = montarIndice(docs);
fs.mkdirSync(SAIDA, {recursive: true});
for (const f of fs.readdirSync(SAIDA).filter(n => /^[pt]-\d+\.json$/.test(n))) fs.unlinkSync(path.join(SAIDA, f));
for (let i = 0; i < docs.length; i += POR_FRAG) {
  const n = i / POR_FRAG;
  const frag = docs.slice(i, i + POR_FRAG).map(d => [d.id, d.titulo, d.fonte, d.curado, d.fonteId ? fontes.findIndex(f => f.id === d.fonteId) : -1,
    (d.contexto ? '[' + d.contexto + ']\n' : '') + d.texto]);
  fs.writeFileSync(path.join(SAIDA, 'p-' + String(n).padStart(3, '0') + '.json'), JSON.stringify(frag));
}
const fatias = Array.from({length: FATIAS_TERMOS}, () => ({}));
for (const w in termos) fatias[parseInt(hash(w), 16) % FATIAS_TERMOS][w] = termos[w];
fatias.forEach((f, i) => fs.writeFileSync(path.join(SAIDA, 't-' + String(i).padStart(2, '0') + '.json'), JSON.stringify(f)));
const nCurados = docs.filter(d => d.curado).length;
const indice = {versao: 4, geradoEm: agora, porFragmento: POR_FRAG, fatiasTermos: FATIAS_TERMOS, nDocs: docs.length, nCurados, fontes: situacao};
fs.writeFileSync(path.join(SAIDA, 'indice.json'), JSON.stringify(indice, null, 1));

// cópia simples dos curados no endereço antigo (servidores ainda na versão anterior)
fs.writeFileSync(path.join(RAIZ, 'dados/base-reforma.json'), JSON.stringify(curada, null, 1));

const reg = path.join(SAIDA, 'alteracoes.md');
const cab = '# Alterações nas fontes do Assistente da Reforma\n\nRegistrado pela rotina semanal (scripts/atualizar-base-reforma.mjs).\n\n';
const corpo = fs.existsSync(reg) ? fs.readFileSync(reg, 'utf8').replace(cab, '') : '';
if (alteracoes.length || !fs.existsSync(reg)) fs.writeFileSync(reg, cab + alteracoes.join('\n') + (alteracoes.length ? '\n' : '') + corpo);

const maior = Math.max(...fs.readdirSync(SAIDA).filter(n => /^t-/.test(n)).map(n => fs.statSync(path.join(SAIDA, n)).size));
console.log('Base: ' + docs.length + ' documentos, ' + Object.keys(termos).length + ' termos; maior fatia do índice: ' + Math.round(maior / 1024) + ' KB.');
if (situacao.some(s => s.erro && !s.trechos)) process.exitCode = 0; // não derruba a rotina: o erro fica registrado em indice.json
