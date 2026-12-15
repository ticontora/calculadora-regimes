/*
 * Apuração Assistida da CBS pela API da Receita Federal (v2): converte os arquivos de retorno
 * em linhas do "extrato do Fisco" que o Gestor de Apuração Assistida já sabe usar.
 *
 * Fonte: docs.receitafederal.gov.br/apuracao-cbs (débitos, créditos, pagamentos, DARF PCONT e RAD).
 * Funções puras: rodam no navegador e no Node (testes).
 *
 * Limites da API refletidos aqui:
 *  - Só CBS. O IBS é do Comitê Gestor e não vem nessas APIs: valor de IBS fica "sem dado" (null).
 *  - A API não traz base de cálculo, alíquota nem a contraparte: esses campos ficam null e a
 *    conciliação não acusa divergência neles. Com o XML importado, a contraparte vem da nota.
 *  - Consulta incremental: cada retorno traz só o que mudou desde a última consulta concluída
 *    (até 8 dias para trás). Por isso as linhas são mescladas por chave, nunca substituídas em bloco.
 */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else { raiz.Motor = raiz.Motor || {}; raiz.Motor.apuracaoRfb = fabrica(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TIPOS = {
    debitos: 'Débitos de CBS',
    creditos: 'Créditos de CBS',
    pagamentos: 'Pagamentos de CBS',
    recolhimentos: 'Recolhimentos como adquirente',
    pcont: 'DARF de pagamento pelo contribuinte (PCONT)',
    rad: 'DARF de recolhimento pelo adquirente (RAD)',
  };
  const COTA_DIARIA = 4;
  const SITUACOES = {PENDENTE: 'Na fila', EM_PROCESSAMENTO: 'Processando', CONCLUIDA: 'Concluída', ERRO: 'Erro', EXPIRADA: 'Expirada'};
  const FINAIS = ['CONCLUIDA', 'ERRO', 'EXPIRADA'];
  // Tabela 5.1 da documentação (origem do crédito/débito)
  const ORIGEM = {0: 'Documento fiscal', 20: 'Nota de crédito', 23: 'Nota de débito', 32: 'Evento', 52: 'Ajuste'};
  const PRAZO_MAX_MIN = 240; // a Receita encerra com erro após 240 minutos

  const r2 = v => Math.round((Number(v) || 0) * 100) / 100;
  const num = v => (v == null || v === '' ? 0 : Number(v) || 0);

  // "mm/aaaa" → "aaaa-mm"
  function competencia(pa) {
    const m = String(pa || '').match(/^(\d{2})\/(\d{4})$/);
    return m ? m[2] + '-' + m[1] : '';
  }
  const dia = iso => (String(iso || '').match(/^\d{4}-\d{2}-\d{2}/) || [''])[0];

  // Débito: o que ainda não foi extinto é o saldo devedor
  function linhaDebito(item, pa, ni) {
    const c = item.cbs || {};
    const apurado = num(c.apurado), saldo = num(c.saldoDevedor);
    const forma = num(c.extinto) > 0 ? '' : num(c.pgtoAntecipado) > 0 ? 'pagamento' : '';
    return {
      lado: 'debito', chave: String(item.chave || '').replace(/\D/g, ''),
      emit: {cnpj: ni, nome: ''}, dest: {cnpj: '', nome: ''},
      data: dia(item.emissao), competencia: competencia(pa),
      vbc: null, pcbs: null, vcbs: r2(apurado), vibs: null,
      finalidade: '', modelo: item.documento != null ? String(item.documento) : '', credPresumido: false,
      aprCbs: 0, aprIbs: 0, extCbs: r2(Math.max(0, apurado - saldo)), extIbs: 0, forma,
      rfb: {origem: item.origem, registro: item.registro, atualizacao: item.atualizacao,
        excedente: num(c.excedente), inexigivel: num(c.inexigivel), suspenso: num(c.suspenso),
        pgtoAntecipado: num(c.pgtoAntecipado), extinto: num(c.extinto), saldoDevedor: saldo},
    };
  }
  // Crédito: o apropriado é o que a Receita já reconheceu; o resto ainda depende de extinção do débito do fornecedor
  function linhaCredito(item, pa, ni) {
    const c = item.cbs || {}, ap = c.apropriacao || {}, ut = ap.utilizacao || {}, nu = ut.naoUtilizado || {};
    const apurado = num(c.apurado);
    return {
      lado: 'credito', chave: String(item.chave || '').replace(/\D/g, ''),
      emit: {cnpj: '', nome: ''}, dest: {cnpj: ni, nome: ''},
      data: dia(item.emissao), competencia: competencia(pa),
      vbc: null, pcbs: null, vcbs: r2(apurado), vibs: null,
      finalidade: '', modelo: item.documento != null ? String(item.documento) : '', credPresumido: false,
      aprCbs: r2(num(ap.apropriado)), aprIbs: 0, extCbs: 0, extIbs: 0, forma: '',
      rfb: {origem: item.origem, registro: item.registro, atualizacao: item.atualizacao,
        excedente: num(c.excedente), inapropriavel: num(ap.inapropriavel), suspenso: num(ap.suspenso), prescrito: num(ap.prescrito),
        aApropriar: num(ap.aApropriar), apropriado: num(ap.apropriado), utilizado: num(ut.utilizado), inutilizavel: num(ut.inutilizavel),
        restabelecido: num(ut.restabelecido), saldoCredor: num(nu.saldoCredor), pedidoRessarcimento: num(nu.pedidoRessarcimento)},
    };
  }

  // Converte o arquivo de débitos ou créditos. Devolve {linhas, erros, geradoEm, ni}
  function converter(tipo, arq) {
    const erros = [], linhas = [];
    if (!arq || typeof arq !== 'object') return {linhas, erros: ['Arquivo vazio ou inválido.'], geradoEm: '', ni: ''};
    const ni = String(arq.ni || '').replace(/\D/g, '');
    const chaveLista = tipo === 'debitos' ? 'debitos' : 'creditos';
    const f = tipo === 'debitos' ? linhaDebito : linhaCredito;
    (Array.isArray(arq.apuracao) ? arq.apuracao : []).forEach(ap => {
      (Array.isArray(ap[chaveLista]) ? ap[chaveLista] : []).forEach((it, i) => {
        const l = f(it, ap.pa, ni);
        if (!l.chave) { erros.push(ap.pa + ' item ' + (i + 1) + ': sem chave.'); return; }
        linhas.push(l);
      });
    });
    return {linhas, erros, geradoEm: arq.geradoEm || '', ni};
  }

  // Mescla incremental: a versão com "atualizacao" mais recente prevalece; linhas importadas
  // por CSV (sem rfb) são substituídas pela da Receita.
  function mesclar(atuais, novas) {
    const mapa = new Map((atuais || []).map(l => [l.lado + ':' + l.chave, l]));
    let incluidas = 0, atualizadas = 0, ignoradas = 0;
    (novas || []).forEach(l => {
      const k = l.lado + ':' + l.chave, ant = mapa.get(k);
      if (!ant) { mapa.set(k, l); incluidas++; return; }
      const ta = ant.rfb && Date.parse(ant.rfb.atualizacao), tn = l.rfb && Date.parse(l.rfb.atualizacao);
      if (ta && tn && tn < ta) { ignoradas++; return; }
      // Preserva dados que só a nota tem (contraparte), se a linha anterior os trazia
      const m = Object.assign({}, l);
      if (ant.emit && ant.emit.nome && !m.emit.nome) m.emit = Object.assign({}, m.emit, {nome: ant.emit.nome, cnpj: m.emit.cnpj || ant.emit.cnpj});
      if (ant.dest && ant.dest.nome && !m.dest.nome) m.dest = Object.assign({}, m.dest, {nome: ant.dest.nome, cnpj: m.dest.cnpj || ant.dest.cnpj});
      mapa.set(k, m); atualizadas++;
    });
    return {linhas: [...mapa.values()], incluidas, atualizadas, ignoradas};
  }

  // Pagamentos (PCONT e RAD) e recolhimentos: lista plana para conferência
  function converterPagamentos(arq) {
    const out = [];
    (arq && Array.isArray(arq.apuracao) ? arq.apuracao : []).forEach(ap => {
      (ap.pagamentos || []).forEach(p => (p.composicao || [{}]).forEach(c => out.push({
        dataArrecadacao: dia(ap.dataArrecadacao), numeroDARF: p.numeroDARF || '', tipo: p.tipo === 1 ? 'RAD' : p.tipo === 2 ? 'PCONT' : String(p.tipo || ''),
        competencia: competencia(c.pa), vencimento: dia(c.vencimento), chave: c.chaveDFE || '',
        principal: r2(c.principal), multa: r2(c.multa), juros: r2(c.juros), total: r2(c.total),
      })));
    });
    return out;
  }

  // Resultado de DARF (PCONT ou RAD)
  function lerDarf(arq) {
    if (!arq) return {ok: false, mensagem: 'Sem resposta.'};
    if (arq.cdRetorno !== 'DARF_GERADO') {
      return {ok: false, codigo: arq.cdRetorno || '', mensagem: arq.mensagem || 'A Receita não gerou o DARF.', invalidos: arq.dadosInvalidos || []};
    }
    const d = arq.darf || {}, p = arq.informacoesPagamento || {};
    return {ok: true, codigoBarras: d.codigoBarras || '', pix: d.chavePIX || '', pdf: d.linkDarfPDF || '',
      vencimento: dia(p.dataMaximaPagamento), principal: r2(p.valorDarfPrincipal), multa: r2(p.valorDarfMulta), juros: r2(p.valorDarfJuros), total: r2(p.valorDarfTotal)};
  }

  // Cota de 4 chamadas por API/dia/credencial, reiniciando à 00:00 de Brasília
  const diaBrasilia = ms => new Date(ms - 3 * 3600000).toISOString().slice(0, 10);
  function usadasHoje(historico, apelido, api, agoraMs) {
    const d = diaBrasilia(agoraMs);
    return (historico || []).filter(s => s.tiquete && s.apelido === apelido && s.api === api && diaBrasilia(Date.parse(s.criadaEm)) === d).length;
  }

  // Solicitação parada há mais de 240 minutos sem resposta: a Receita já a terá encerrado com erro
  function vencida(s, agoraMs) {
    return FINAIS.indexOf(s.situacao) < 0 && agoraMs - Date.parse(s.criadaEm) > PRAZO_MAX_MIN * 60000;
  }

  // Só abre link de DARF da própria Receita/gov.br, em HTTPS
  function linkSeguro(u) {
    try { const x = new URL(u); return x.protocol === 'https:' && /(^|\.)gov\.br$/.test(x.hostname); } catch (e) { return false; }
  }

  return {TIPOS, COTA_DIARIA, SITUACOES, FINAIS, ORIGEM, PRAZO_MAX_MIN,
    competencia, converter, mesclar, converterPagamentos, lerDarf, diaBrasilia, usadasHoje, vencida, linkSeguro};
});
