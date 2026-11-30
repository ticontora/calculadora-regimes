/*
 * Ferramentas de empresa: apuração do Simples com segregação, preço de venda (Simples, Híbrido, Presumido e Real, 2026–2033),
 * apuração de CBS/IBS/IS por débito e crédito, custo de compra pelo XML da NF-e, Fator R com pró-labore necessário,
 * excesso de faturamento do MEI, CLT × MEI, CLT × PJ, ganho de capital PJ e CNPJ da pessoa física na reforma.
 * Sem DOM. Reaproveita o motor de regimes (alíquotas, partilha do Simples) e o da folha.
 */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./parametros.js'), require('./simples.js'), require('./regimes.js'), require('./renda-pf.js'), require('./trabalhista.js'), require('./imobiliario.js'));
  else { raiz.Motor = raiz.Motor || {}; const M = raiz.Motor; M.empresa = fabrica(M.parametros, M.simples, M.regimes, M.rendaPF, M.trabalhista, M.imobiliario); }
})(typeof self !== 'undefined' ? self : this, function (P, S, R, PF, TR, IM) {
  'use strict';

  const c = v => Math.round(v * 100) / 100;
  const brl = v => (v || 0).toLocaleString('pt-BR', {style: 'currency', currency: 'BRL'});
  const pct = v => (v * 100).toLocaleString('pt-BR', {maximumFractionDigits: 2}) + '%';
  const L = (etapa, formula, valor, fundamento) => ({etapa, formula, valor, fundamento: fundamento || ''});
  const ANEXOS = {comercio: 'Anexo I (comércio)', industria: 'Anexo II (indústria)', servicos: 'Anexo III (serviços)', servicos4: 'Anexo IV (serviços)', servicos5: 'Anexo V (serviços)'};
  const SUBLIMITE = 3600000;   // LC 123/2006, art. 19 e art. 20
  const LIMITE_SIMPLES = 4800000;

  /* ---------- MEI ---------- */
  // LC 123/2006, art. 18-A, § 1º, com a LC 238/2026: R$ 81 mil até 2026, R$ 110 mil em 2027 e R$ 140 mil a partir de 2028
  const limiteMei = ano => ano >= 2028 ? 140000 : ano === 2027 ? 110000 : 81000;
  const DAS_MEI = {inss: 0.05, icms: 1, iss: 5};  // 5% do salário mínimo + R$ 1 de ICMS e/ou R$ 5 de ISS (art. 18-A, § 3º, V)
  const dasMei = (atividade, sm) => (sm || TR.T.salarioMinimo) * DAS_MEI.inss + (atividade === 'servicos' ? DAS_MEI.iss : atividade === 'ambos' ? DAS_MEI.iss + DAS_MEI.icms : DAS_MEI.icms);

  // Excesso de faturamento do MEI (art. 18-A, § 7º, III, e § 8º, III; art. 3º, § 9º-A e § 10)
  function excessoMei(e) {
    const ano = +e.ano || 2026;
    const meses = Math.min(12, Math.max(1, Math.round(+e.mesesAtividade || 12)));
    const limite = limiteMei(ano) * meses / 12;
    const fat = Math.max(0, +e.faturamento || 0);
    const excesso = Math.max(0, fat - limite);
    const pctExc = limite ? excesso / limite : 0;
    const tabela = e.atividade === 'servicos' ? 'servicos' : e.atividade === 'industria' ? 'industria' : 'comercio';
    const mem = [L('Limite do MEI no período', brl(limiteMei(ano)) + (meses < 12 ? ' ÷ 12 × ' + meses + ' meses' : ''), limite, 'LC 123/2006, art. 18-A, § 1º e § 2º (LC 238/2026)'),
      L('Faturamento', brl(fat), fat, 'Informado')];
    let situacao, das = 0, desde, prazo;
    if (!excesso) {
      situacao = 'Dentro do limite: continua MEI.';
    } else if (pctExc <= 0.2) {
      // até 20%: desenquadra em 1º de janeiro seguinte; DAS sobre o excesso pelas alíquotas do Simples (1ª faixa)
      const aliq = S.faixaDoAno(tabela, 0, ano).nominal;
      das = excesso * aliq;
      situacao = 'Excesso de até 20%: continua MEI até 31/12/' + ano + ' e passa a ME no Simples em 1º/1/' + (ano + 1) + '.';
      desde = '01/01/' + (ano + 1);
      prazo = 'até o último dia útil de janeiro de ' + (ano + 1);
      mem.push(L('Excesso', brl(excesso) + ' (' + pct(pctExc) + ' do limite)', excesso, 'art. 18-A, § 7º, III'));
      mem.push(L('DAS complementar sobre o excesso', brl(excesso) + ' × ' + pct(aliq) + ' (1ª faixa do ' + ANEXOS[tabela] + ')', das, 'LC 123/2006, art. 18-A, § 7º, III, e Resolução CGSN 140/2018, art. 105'));
    } else {
      // acima de 20%: desenquadramento retroativo ao início do ano (ou da atividade); recolhe como ME sobre tudo
      const rbt12 = fat * 12 / meses;
      const ef = S.aliquotaEfetiva(rbt12, tabela, ano);
      const total = fat * ef.efetiva;
      const pago = dasMei(e.atividade) * meses;
      das = Math.max(0, total - pago);
      situacao = 'Excesso acima de 20%: desenquadramento retroativo a ' + (meses < 12 ? 'início da atividade' : '1º/1/' + ano) + '; todo o faturamento do ano vai para o Simples como ME.';
      desde = meses < 12 ? 'início da atividade' : '01/01/' + ano;
      prazo = 'até o último dia útil do mês seguinte ao do excesso';
      mem.push(L('Excesso', brl(excesso) + ' (' + pct(pctExc) + ' do limite)', excesso, 'art. 18-A, § 7º, III, "b"'));
      mem.push(L('Simples sobre todo o faturamento', brl(fat) + ' × alíquota efetiva ' + pct(ef.efetiva) + ' (RBT12 anualizada ' + brl(rbt12) + ')', total, 'LC 123/2006, art. 18; PREMISSA: receita proporcionalizada'));
      mem.push(L('(−) DAS-MEI já pagos', meses + ' × ' + brl(dasMei(e.atividade)), -pago, 'art. 18-A, § 3º, V'));
      mem.push(L('Diferença a pagar (com acréscimos de mora)', '', das, 'Resolução CGSN 140/2018'));
    }
    return {ano, limite: c(limite), excesso: c(excesso), percentualExcesso: pctExc, situacao, das: c(das), desenquadramentoDesde: desde, prazoComunicacao: prazo, limites: {2026: 81000, 2027: 110000, 2028: 140000}, memoria: mem};
  }

  /* ---------- Apuração do Simples com segregação ---------- */
  // e: ano, rbt12, receitas: [{anexo, valor, st, monofasico, issRetido, exportacao}], folha12 (Fator R), uf
  function apuracaoSimples(e) {
    const ano = +e.ano || 2026;
    const rbt12 = Math.max(0, +e.rbt12 || 0);
    const linhas = [], totais = {};
    const mem = [];
    const fatorR = rbt12 > 0 ? (+e.folha12 || 0) / rbt12 : 0;
    const acimaSub = rbt12 > SUBLIMITE;
    if (rbt12 > LIMITE_SIMPLES) return {erro: 'RBT12 acima de R$ 4,8 milhões: a empresa está fora do Simples Nacional.'};
    (e.receitas || []).forEach((r, i) => {
      const valor = Math.max(0, +r.valor || 0);
      if (!valor) return;
      let tabela = r.anexo;
      let nota = '';
      if (tabela === 'servicos5' && fatorR >= P.FATOR_R_MINIMO) { tabela = 'servicos'; nota = 'Fator R ' + pct(fatorR) + ': Anexo III'; }
      else if (tabela === 'servicos5') nota = 'Fator R ' + pct(fatorR) + ' abaixo de 28%: Anexo V';
      const ef = S.aliquotaEfetiva(rbt12, tabela, ano);
      const fatias = Object.assign({}, S.partilha(tabela, ef.indice, ano));
      const excl = [];
      const tira = (k, motivo) => { if (fatias[k] !== undefined) { excl.push(motivo); delete fatias[k]; } };
      if (r.st) tira('icms', 'ICMS-ST');
      if (r.monofasico) { tira('pis', 'PIS monofásico'); tira('cofins', 'COFINS monofásica'); }
      if (r.issRetido) tira('iss', 'ISS retido');
      if (r.exportacao) ['icms', 'iss', 'pis', 'cofins', 'ipi', 'cbs', 'ibs'].forEach(k => tira(k, 'exportação'));
      if (acimaSub) { tira('icms', 'sublimite'); tira('iss', 'sublimite'); }
      const soma = Object.keys(fatias).reduce((s, k) => s + fatias[k], 0);
      const das = valor * ef.efetiva * soma / 100;
      const reparte = S.repartirDas(valor * ef.efetiva, valor, Object.assign({}, S.partilha(tabela, ef.indice, ano)));
      const mantidos = reparte.filter(x => fatias[x.chave] !== undefined);
      mantidos.forEach(x => { totais[x.codigo] = (totais[x.codigo] || 0) + x.valor; });
      const dasReal = mantidos.reduce((s, x) => s + x.valor, 0);
      linhas.push({anexo: ANEXOS[tabela] || tabela, valor, faixa: ef.faixa, nominal: ef.nominal, efetiva: ef.efetiva, exclusoes: [...new Set(excl)], das: c(dasReal), nota});
      mem.push(L('Receita ' + (i + 1) + ' – ' + (ANEXOS[tabela] || tabela), brl(valor) + ' × efetiva ' + pct(ef.efetiva) + ' (' + ef.faixa + 'ª faixa)' + (excl.length ? ', sem ' + [...new Set(excl)].join(', ') : '') + (nota ? '; ' + nota : ''), dasReal,
        'LC 123/2006, art. 18, §§ 1º e 1º-A' + (excl.length ? ' e § 4º-A' : '') + (ano >= 2027 ? '; LC 214/2025, anexos de transição' : '')));
      void das;
    });
    const total = Object.values(totais).reduce((s, v) => s + v, 0);
    if (acimaSub) mem.push(L('Sublimite estadual', 'RBT12 ' + brl(rbt12) + ' acima de R$ 3,6 milhões: ICMS e ISS apurados fora do DAS', 0, 'LC 123/2006, arts. 19 e 20'));
    return {ano, rbt12, fatorR, acimaSublimite: acimaSub, linhas, porTributo: Object.keys(totais).map(k => ({tributo: k, valor: c(totais[k])})), total: c(total), memoria: mem,
      vencimento: 'dia 20 do mês seguinte (Resolução CGSN 140/2018, art. 40)'};
  }

  /* ---------- Fator R ---------- */
  // e: receitaMensal (ou rbt12), folha12, proLaboreAtual, ano
  function fatorR(e) {
    const ano = +e.ano || 2026;
    const rbt12 = +e.rbt12 || (+e.receitaMensal || 0) * 12;
    const receitaMes = +e.receitaMensal || rbt12 / 12;
    const folha12 = Math.max(0, +e.folha12 || 0);
    const r = rbt12 ? folha12 / rbt12 : 0;
    const e3 = S.aliquotaEfetiva(rbt12, 'servicos', ano), e5 = S.aliquotaEfetiva(rbt12, 'servicos5', ano);
    const das3 = receitaMes * e3.efetiva, das5 = receitaMes * e5.efetiva;
    const falta12 = Math.max(0, P.FATOR_R_MINIMO * rbt12 - folha12);
    const faltaMes = falta12 / 12;
    const plAtual = Math.max(0, +e.proLaboreAtual || 0);
    const plNovo = plAtual + faltaMes;
    // custo do pró-labore extra para o sócio: INSS 11% (até o teto) + IRRF a mais
    const inssA = PF.inssProLabore(plAtual), inssN = PF.inssProLabore(plNovo);
    const irA = PF.irpfMensal(plAtual, inssA).imposto, irN = PF.irpfMensal(plNovo, inssN).imposto;
    const custoExtra = (inssN - inssA) + (irN - irA);
    const economia = r >= P.FATOR_R_MINIMO ? 0 : das5 - das3 - custoExtra;
    const mem = [
      L('Fator R', brl(folha12) + ' ÷ ' + brl(rbt12), r, 'LC 123/2006, art. 18, § 5º-J e § 24'),
      L('DAS no Anexo III', brl(receitaMes) + ' × ' + pct(e3.efetiva), das3, 'Anexo III'),
      L('DAS no Anexo V', brl(receitaMes) + ' × ' + pct(e5.efetiva), das5, 'Anexo V')
    ];
    if (falta12) {
      mem.push(L('Folha que falta para 28%', '28% × ' + brl(rbt12) + ' − ' + brl(folha12), falta12, 'em 12 meses'));
      mem.push(L('Pró-labore a mais por mês', brl(falta12) + ' ÷ 12', faltaMes, 'PREMISSA: aumento distribuído nos 12 meses'));
      mem.push(L('Custo extra do sócio (INSS 11% + IRRF)', 'pró-labore de ' + brl(plAtual) + ' para ' + brl(plNovo), custoExtra, 'Lei 8.212/1991, art. 21; Lei 15.270/2025'));
      mem.push(L('Ganho líquido por mês', 'DAS V − DAS III − custo extra', economia, ''));
    }
    return {ano, rbt12, fatorR: r, anexo: r >= P.FATOR_R_MINIMO ? 'Anexo III' : 'Anexo V', das3: c(das3), das5: c(das5), faltaMes: c(faltaMes), custoExtra: c(custoExtra), economiaMes: c(economia), vale: economia > 0,
      regra2027: 'A partir de 2027, a folha e a receita do Fator R passam a ser as dos 12 meses anteriores ao mês anterior ao da apuração (LC 214/2025, que alterou a LC 123/2006, art. 18).', memoria: mem};
  }

  /* ---------- CLT × MEI e CLT × PJ ---------- */
  function clt(salario, regime) {
    const sl = TR.salarioLiquido({salario});
    const d13 = TR.decimoTerceiro({salario, meses: 12});
    const fer = TR.ferias({salario});
    const custo = TR.custoEmpregado({salario, regime: regime || 'presumido'});
    const liquidoAnual = sl.liquido * 11 + fer.liquido + d13.liquidoTotal;   // 11 meses de salário + mês de férias + 13º
    const fgtsAnual = salario * 13.333 * TR.T.fgts;
    return {liquidoMensal: sl.liquido, liquidoAnual: c(liquidoAnual), fgtsAnual: c(fgtsAnual), custoAnual: custo.anual, custoMensal: custo.total};
  }
  // e: salario (CLT), valorMei (mensal pago ao MEI), atividade, art18B (serviços de hidráulica, elétrica etc.), regime da contratante
  function cltXmei(e) {
    const S0 = Math.max(0, +e.salario || 0), V = Math.max(0, +e.valorMei || S0);
    const a = clt(S0, e.regime);
    const das = dasMei(e.atividade || 'servicos');
    const cpp = e.art18B ? V * 0.20 : 0;                                    // LC 123/2006, art. 18-B: contratante recolhe 20% de CPP
    const meiLiq = (V - das) * 12;
    const ano = +e.ano || 2026;
    const acimaLimite = V * 12 > limiteMei(ano);
    return {clt: a, mei: {custoAnual: c((V + cpp) * 12), liquidoAnual: c(meiLiq), das, cppContratante: c(cpp)}, acimaLimite, limite: limiteMei(ano),
      diferencaCusto: c(a.custoAnual - (V + cpp) * 12), diferencaLiquido: c(meiLiq - (a.liquidoAnual + a.fgtsAnual)),
      riscos: ['Se houver pessoalidade, habitualidade, subordinação e salário, há vínculo de emprego (CLT, arts. 2º e 3º) e a empresa responde por todas as verbas.',
        'O MEI só pode prestar a atividade permitida na sua inscrição e com até ' + (ano >= 2027 ? 'dois empregados' : 'um empregado') + '.',
        'MEI não tem 13º, férias, FGTS nem seguro-desemprego; a aposentadoria pelo DAS-MEI é por idade, de um salário mínimo.']};
  }
  // e: salario (CLT), valorPj (mensal), anexo ('servicos'|'servicos5'|'servicos4'), proLabore, contador, regime da contratante
  function cltXpj(e) {
    const S0 = Math.max(0, +e.salario || 0), V = Math.max(0, +e.valorPj || S0);
    const ano = +e.ano || 2026;
    const a = clt(S0, e.regime);
    const pl = Math.max(TR.T.salarioMinimo, +e.proLabore || TR.T.salarioMinimo);
    let tabela = e.anexo || 'servicos5';
    const r = (pl * 12) / (V * 12);
    if (tabela === 'servicos5' && r >= P.FATOR_R_MINIMO) tabela = 'servicos';
    const ef = S.aliquotaEfetiva(V * 12, tabela, ano);
    const das = V * ef.efetiva;
    const cppIV = tabela === 'servicos4' ? pl * 0.20 : 0;
    const inss = PF.inssProLabore(pl);
    const irpl = PF.irpfMensal(pl, inss).imposto;
    const contador = Math.max(0, +e.contador || 0);
    const liqMes = V - das - cppIV - inss - irpl - contador;                // pró-labore líquido + lucro distribuído (isento até R$ 50 mil/mês)
    return {clt: a, pj: {anexo: ANEXOS[tabela], fatorR: r, efetiva: ef.efetiva, das: c(das), inssProLabore: inss, irrfProLabore: irpl, cppAnexoIV: c(cppIV), contador,
      liquidoMensal: c(liqMes), liquidoAnual: c(liqMes * 12), custoAnual: c(V * 12)},
      diferencaCusto: c(a.custoAnual - V * 12), diferencaLiquido: c(liqMes * 12 - (a.liquidoAnual + a.fgtsAnual)),
      riscos: ['Contratar como PJ quem trabalha como empregado é fraude à CLT (art. 9º); a Justiça do Trabalho reconhece o vínculo.',
        'Distribuição de lucro acima de R$ 50 mil por mês da mesma empresa tem retenção de 10% (Lei 9.250/1995, art. 6º-A).']};
  }

  /* ---------- Preço de venda (markup divisor) ---------- */
  // e: regime ('simples'|'hibrido'|'presumido'|'real'), ano, custo (preço de compra pago), atividade ('comercio'|'industria'|'servicos'),
  //    rbt12 e anexo (Simples), icmsVenda, icmsCompra, ipiCompra (não creditável no comércio), issVenda,
  //    despesasFixas, comissao, frete, outras (em % do preço), margem (% de lucro líquido desejado), referencia {cbs, ibs},
  //    creditoCbsIbsCompra (bool: compra de fornecedor do regime regular), reducao (0 a 1), adicionalIrpj (bool), acimaLimitePresumido (bool)
  function precoVenda(e) {
    const ano = +e.ano || 2026;
    const regime = e.regime || 'simples';
    const custo = Math.max(0, +e.custo || 0);
    const pf = v => Math.max(0, +v || 0);
    const desp = pf(e.despesasFixas) + pf(e.comissao) + pf(e.frete) + pf(e.outras);
    const margem = pf(e.margem);
    const servico = e.atividade === 'servicos';
    const trans = P.TRANSICAO_ICMS_ISS[ano] || 0;
    const fIcms = 1 - trans;
    const icmsV = servico ? 0 : pf(e.icmsVenda) * fIcms, issV = servico ? pf(e.issVenda) * fIcms : 0;
    const icmsC = servico ? 0 : pf(e.icmsCompra) * fIcms;
    const ali = R.aliquotasCbsIbs(ano, e.referencia || P.REFERENCIA_CBS_IBS);
    const t = ali.teste ? 0 : ali.cbs + ali.ibs;
    const red = Math.min(1, pf(e.reducao));
    const tv = t * (1 - red);
    const reforma = ano >= P.INICIO_OPCAO_FORA_DAS;
    const mem = [], itens = [];
    // custo líquido de créditos
    let credito = 0;
    const regular = regime === 'presumido' || regime === 'real' || regime === 'hibrido';
    if (regular && !servico && icmsC && regime !== 'hibrido') credito += custo * icmsC;
    if (regime === 'real' && !reforma) credito += custo * (0.0165 + 0.076);                          // PIS/COFINS não cumulativos
    if (regular && reforma && e.creditoCbsIbsCompra !== false) credito += custo * t / (1 + t);        // compra com CBS/IBS "por fora" já somados ao valor pago
    if (regime === 'hibrido' && !servico && icmsC) credito += 0;                                       // no Simples o ICMS das compras não gera crédito
    const custoLiq = custo - credito;
    mem.push(L('Custo de compra', brl(custo), custo, 'Informado'));
    if (credito) mem.push(L('(−) Créditos na compra', (regular && icmsC && regime !== 'hibrido' ? 'ICMS ' : '') + (regime === 'real' && !reforma ? '+ PIS/COFINS 9,25% ' : '') + (reforma && regular && e.creditoCbsIbsCompra !== false ? '+ CBS/IBS da compra' : ''), -credito, 'LC 87/1996, art. 20; Leis 10.637/2002 e 10.833/2003; LC 214/2025, art. 47'));
    // percentuais sobre o preço (por dentro)
    let porDentro = 0, porFora = 0, irCs = 0;
    if (regime === 'simples' || regime === 'hibrido') {
      const tabela = servico ? (e.anexo || 'servicos') : (e.atividade === 'industria' ? 'industria' : 'comercio');
      const ef = S.aliquotaEfetiva(Math.max(+e.rbt12 || 0, 1), tabela, ano);
      let aliq = ef.efetiva;
      if (regime === 'hibrido' && reforma) {
        const fat = S.partilha(tabela, ef.indice, ano);
        const fora = (fat.cbs || 0) + (fat.ibs || 0);
        aliq = ef.efetiva * (1 - fora / 100);
        porFora = tv;
        itens.push(['DAS sem CBS/IBS', aliq]);
        itens.push(['CBS/IBS na nota (por fora)', tv]);
      } else itens.push(['DAS (alíquota efetiva)', aliq]);
      porDentro = aliq;
      mem.push(L('Alíquota do DAS', ANEXOS[tabela] + ', RBT12 ' + brl(+e.rbt12 || 0) + ': efetiva ' + pct(ef.efetiva) + (regime === 'hibrido' && reforma ? ', sem a parte de CBS/IBS: ' + pct(aliq) : ''), aliq, 'LC 123/2006, art. 18' + (regime === 'hibrido' ? '; LC 214/2025, art. 41, § 3º' : '')));
    } else {
      porDentro += icmsV + issV;
      if (icmsV) itens.push(['ICMS' + (trans ? ' (' + pct(fIcms) + ' da alíquota)' : ''), icmsV]);
      if (issV) itens.push(['ISS' + (trans ? ' (' + pct(fIcms) + ' da alíquota)' : ''), issV]);
      if (!reforma) {
        const pc = regime === 'real' ? 0.0925 : 0.0365;
        porDentro += pc;
        itens.push([regime === 'real' ? 'PIS/COFINS não cumulativos 9,25%' : 'PIS/COFINS cumulativos 3,65%', pc]);
      } else {
        porFora = tv;
        itens.push(['CBS/IBS na nota (por fora)' + (red ? ' com redução de ' + pct(red) : ''), tv]);
      }
      if (regime === 'presumido') {
        const cfg = P.ATIVIDADES[servico ? 'servicos' : 'comercio'];
        const acrIR = e.acimaLimitePresumido ? P.acrescimoPresuncao(ano, 'IRPJ', 1) : 0, acrCS = e.acimaLimitePresumido ? P.acrescimoPresuncao(ano, 'CSLL', 1) : 0;
        irCs = cfg.pIR * (1 + acrIR) * (0.15 + (e.adicionalIrpj ? 0.10 : 0)) + cfg.pCS * (1 + acrCS) * 0.09;
        porDentro += irCs;
        itens.push(['IRPJ e CSLL presumidos' + (e.adicionalIrpj ? ' (com adicional)' : '') + (e.acimaLimitePresumido ? ' (com acréscimo LC 224/239)' : ''), irCs]);
      }
    }
    // Lucro Real: IRPJ/CSLL sobre o lucro → margem antes do IR = margem ÷ (1 − 34%)
    const aliqIR = regime === 'real' ? (0.15 + (e.adicionalIrpj ? 0.10 : 0) + 0.09) : 0;
    const margemAntes = regime === 'real' ? margem / (1 - aliqIR) : margem;
    const divisor = 1 - porDentro - desp - margemAntes;
    if (divisor <= 0.05) return {erro: 'A soma de tributos, despesas e margem passa de 95% do preço: reduza a margem ou as despesas.'};
    const preco = custoLiq / divisor;                     // preço sem CBS/IBS por fora
    const cbsIbsFora = porFora * (preco - preco * (icmsV + issV));   // base de CBS/IBS sem ICMS/ISS (LC 214/2025, art. 12, § 2º)
    const precoNota = preco + cbsIbsFora;
    mem.push(L('Markup divisor', '1 − tributos por dentro ' + pct(porDentro) + ' − despesas ' + pct(desp) + ' − margem ' + pct(margemAntes) + (regime === 'real' ? ' (margem líquida ' + pct(margem) + ' ÷ (1 − ' + pct(aliqIR) + '))' : ''), divisor, 'Formação de preço'));
    mem.push(L('Preço de venda' + (porFora ? ' sem CBS/IBS' : ''), brl(custoLiq) + ' ÷ ' + divisor.toFixed(4).replace('.', ','), preco, ''));
    if (porFora) mem.push(L('CBS/IBS destacados na nota', pct(porFora) + ' × (preço − ICMS/ISS)', cbsIbsFora, 'LC 214/2025, arts. 12 e 14'));
    if (porFora) mem.push(L('Total da nota para o cliente', '', precoNota, ''));
    return {ano, regime, preco: c(preco), precoNota: c(precoNota), cbsIbs: c(cbsIbsFora), custoLiquido: c(custoLiq), credito: c(credito), divisor, markup: custoLiq ? preco / custoLiq : 0,
      composicao: itens.map(([n, p]) => ({item: n, percentual: p, valor: c(preco * p)})).concat([{item: 'Despesas (fixas, comissão, frete, outras)', percentual: desp, valor: c(preco * desp)}, {item: 'Margem' + (regime === 'real' ? ' antes do IR' : ''), percentual: margemAntes, valor: c(preco * margemAntes)}]),
      memoria: mem};
  }
  function precoVendaAnos(e) { return P.ANOS.map(a => Object.assign({ano: a}, precoVenda(Object.assign({}, e, {ano: a})))); }

  /* ---------- Apuração CBS/IBS/IS (débito e crédito) ---------- */
  // e: ano, referencia, vendas [{valor, reducao}], compras [{valor, reducao, creditavel}], seletivo [{valor, aliquota}], saldoCredorAnterior
  function apuracaoReforma(e) {
    const ano = +e.ano || 2027;
    const ali = R.aliquotasCbsIbs(ano, e.referencia || P.REFERENCIA_CBS_IBS);
    const soma = (lista, f) => (lista || []).reduce((s, x) => s + f(x), 0);
    const reduz = x => 1 - Math.min(1, Math.max(0, +x.reducao || 0));
    const debCbs = soma(e.vendas, x => (+x.valor || 0) * ali.cbs * reduz(x));
    const debIbs = soma(e.vendas, x => (+x.valor || 0) * ali.ibs * reduz(x));
    const cred = (e.compras || []).filter(x => x.creditavel !== false);
    const crCbs = soma(cred, x => (+x.valor || 0) * ali.cbs * reduz(x));
    const crIbs = soma(cred, x => (+x.valor || 0) * ali.ibs * reduz(x));
    const antC = Math.max(0, +e.saldoCredorCbs || 0), antI = Math.max(0, +e.saldoCredorIbs || 0);
    const is = soma(e.seletivo, x => (+x.valor || 0) * (+x.aliquota || 0));
    const cbs = debCbs - crCbs - antC, ibs = debIbs - crIbs - antI;
    return {ano, aliquotas: ali, teste: !!ali.teste,
      cbs: {debito: c(debCbs), credito: c(crCbs + antC), saldo: c(cbs)}, ibs: {debito: c(debIbs), credito: c(crIbs + antI), saldo: c(ibs)},
      seletivo: c(ano >= 2027 ? is : 0), aPagar: c(Math.max(0, cbs) + Math.max(0, ibs) + (ano >= 2027 ? is : 0)),
      memoria: [
        L('Alíquotas de ' + ano, 'CBS ' + pct(ali.cbs) + ' e IBS ' + pct(ali.ibs) + (ali.teste ? ' (teste: compensadas com PIS/COFINS)' : ''), ali.cbs + ali.ibs, 'EC 132/2023, ADCT, arts. 125 a 129; LC 214/2025, arts. 343 a 348'),
        L('Débito de CBS', 'soma das vendas × CBS × (1 − redução)', debCbs, 'LC 214/2025, art. 12; reduções dos arts. 127 a 138 e 261'),
        L('Débito de IBS', 'soma das vendas × IBS × (1 − redução)', debIbs, 'LC 214/2025, art. 12'),
        L('(−) Crédito de CBS', 'compras com crédito' + (antC ? ' + saldo credor anterior' : ''), -(crCbs + antC), 'LC 214/2025, art. 47 (crédito financeiro)'),
        L('(−) Crédito de IBS', 'compras com crédito' + (antI ? ' + saldo credor anterior' : ''), -(crIbs + antI), 'LC 214/2025, art. 47'),
        L('Imposto Seletivo', ano >= 2027 ? 'base × alíquota de cada produto (sem crédito)' : 'começa em 2027', ano >= 2027 ? is : 0, 'LC 214/2025, arts. 409 a 434')
      ]};
  }

  /* ---------- Custo de compra pelo XML da NF-e ---------- */
  function tag(xml, nome) { const m = xml.match(new RegExp('<' + nome + '>([^<]*)</' + nome + '>')); return m ? m[1] : ''; }
  function num(xml, nome) { const v = parseFloat(tag(xml, nome)); return isNaN(v) ? 0 : v; }
  function lerNfe(xml) {
    const txt = String(xml || '');
    if (!/<infNFe/.test(txt)) throw new Error('O arquivo não parece um XML de NF-e (sem a tag infNFe).');
    const itens = [];
    const re = /<det\b[^>]*>([\s\S]*?)<\/det>/g;
    let m;
    while ((m = re.exec(txt))) {
      const d = m[1];
      const icmsBloco = (d.match(/<ICMS>([\s\S]*?)<\/ICMS>/) || ['', ''])[1];
      itens.push({descricao: tag(d, 'xProd'), ncm: tag(d, 'NCM'), cfop: tag(d, 'CFOP'), quantidade: num(d, 'qCom'), unidade: tag(d, 'uCom'),
        valorProduto: num(d, 'vProd'), desconto: num(d, 'vDesc'), frete: num(d, 'vFrete'), seguro: num(d, 'vSeg'), outras: num(d, 'vOutro'),
        icms: num(icmsBloco, 'vICMS'), icmsSt: num(icmsBloco, 'vICMSST'), ipi: num(d, 'vIPI'),
        pis: num((d.match(/<PIS>([\s\S]*?)<\/PIS>/) || ['', ''])[1], 'vPIS'), cofins: num((d.match(/<COFINS>([\s\S]*?)<\/COFINS>/) || ['', ''])[1], 'vCOFINS')});
    }
    return {emitente: tag((txt.match(/<emit>([\s\S]*?)<\/emit>/) || ['', ''])[1], 'xNome'), numero: tag(txt, 'nNF'), emissao: tag(txt, 'dhEmi').slice(0, 10), itens};
  }
  // e: xml, regimeComprador ('presumido'|'real'|'simples'|'hibrido'), referencia, revenda (bool: compra para revenda/insumo), ipiZerado (bool)
  function custoCompraNfe(e) {
    const nf = lerNfe(e.xml);
    const reg = e.regimeComprador || 'presumido';
    const ref = e.referencia || P.REFERENCIA_CBS_IBS;
    const regular = reg === 'presumido' || reg === 'real';
    const anos = P.ANOS.filter(a => a >= 2026);
    const linhas = nf.itens.map(it => {
      const pago = it.valorProduto - it.desconto + it.frete + it.seguro + it.outras + it.ipi + it.icmsSt;
      // hoje: créditos conforme o regime do comprador
      let credHoje = 0;
      if (regular && e.revenda !== false && !it.icmsSt) credHoje += it.icms;
      if (reg === 'real' && e.revenda !== false) credHoje += it.pis + it.cofins;
      const hoje = pago - credHoje;
      // PREMISSA: o fornecedor mantém o valor líquido de tributos sobre consumo (sem ICMS, PIS e COFINS) e é do regime regular
      const liquido = it.valorProduto - it.desconto + it.frete + it.seguro + it.outras - it.icms - it.pis - it.cofins;
      const porAno = anos.map(ano => {
        if (ano <= 2026) return {ano, custo: c(hoje)};
        const ali = R.aliquotasCbsIbs(ano, ref);
        const fIcms = 1 - (P.TRANSICAO_ICMS_ISS[ano] || 0);
        const aliqIcms = (it.valorProduto - it.desconto) ? it.icms / (it.valorProduto - it.desconto + it.frete + it.seguro + it.outras) : 0;
        const icmsAno = aliqIcms * fIcms;
        const valorComIcms = liquido / (1 - icmsAno);
        const icmsV = valorComIcms * icmsAno;
        const cbsIbs = (valorComIcms - icmsV) * (ali.cbs + ali.ibs);
        const ipi = e.ipiZerado === false ? it.ipi : 0;
        const st = it.icmsSt * fIcms;
        const pagoAno = valorComIcms + cbsIbs + ipi + st;
        let cred = 0;
        if ((regular || reg === 'hibrido') && e.revenda !== false) cred += cbsIbs;
        if (regular && e.revenda !== false && !it.icmsSt) cred += icmsV;
        return {ano, custo: c(pagoAno - cred), pago: c(pagoAno)};
      });
      return {descricao: it.descricao, ncm: it.ncm, quantidade: it.quantidade, unidade: it.unidade, pagoHoje: c(pago), custoHoje: c(hoje), porAno,
        unitarioHoje: it.quantidade ? c(hoje / it.quantidade) : null};
    });
    const totalPorAno = anos.map((ano, i) => ({ano, custo: c(linhas.reduce((s, l) => s + l.porAno[i].custo, 0))}));
    return {nota: {emitente: nf.emitente, numero: nf.numero, emissao: nf.emissao}, regimeComprador: reg, itens: linhas, totalPorAno,
      premissas: ['O fornecedor mantém o valor da mercadoria sem ICMS, PIS e COFINS e passa a ser do regime regular de CBS/IBS.',
        'CBS/IBS calculados pela alíquota de referência de cada ano, sobre o valor sem ICMS (LC 214/2025, art. 12, § 2º).',
        e.ipiZerado === false ? 'IPI mantido.' : 'IPI zerado a partir de 2027 (LC 214/2025; exceto produtos com industrialização incentivada na Zona Franca de Manaus).',
        'Comprador do Simples (sem Híbrido) não toma crédito de CBS/IBS; no Híbrido, toma.']};
  }

  /* ---------- Ganho de capital PJ (venda de bem do imobilizado) ---------- */
  // e: valorVenda, custoAquisicao, depreciacaoAcumulada, regime ('presumido'|'real'), baseTrimestreSemGanho (lucro presumido/real do trimestre), prejuizoCompensavel
  function ganhoCapitalPj(e) {
    const venda = Math.max(0, +e.valorVenda || 0), custo = Math.max(0, +e.custoAquisicao || 0), dep = Math.max(0, +e.depreciacaoAcumulada || 0);
    const contabil = Math.max(0, custo - dep);
    const ganho = venda - contabil;
    const reg = e.regime || 'presumido';
    const outras = Math.max(0, +e.baseTrimestreSemGanho || 0);
    let base = Math.max(0, ganho);
    let comp = 0;
    if (reg === 'real' && e.prejuizoCompensavel) { comp = Math.min(+e.prejuizoCompensavel, 0.30 * Math.max(0, outras + base)); }
    const baseTotal = Math.max(0, outras + base - comp);
    const limite = 60000;                                        // adicional: R$ 20 mil × 3 meses
    const irpj = 0.15 * baseTotal + 0.10 * Math.max(0, baseTotal - limite);
    const irpjSem = 0.15 * outras + 0.10 * Math.max(0, outras - limite);
    const irpjGanho = irpj - irpjSem;
    const csllGanho = 0.09 * (baseTotal - outras);
    return {ganho: c(ganho), valorContabil: c(contabil), irpj: c(Math.max(0, irpjGanho)), csll: c(Math.max(0, csllGanho)), total: c(Math.max(0, irpjGanho) + Math.max(0, csllGanho)),
      liquidoVenda: c(venda - Math.max(0, irpjGanho) - Math.max(0, csllGanho)), perda: ganho < 0,
      memoria: [
        L('Valor contábil', brl(custo) + ' − depreciação acumulada ' + brl(dep), contabil, 'RIR/2018, art. 501; Lei 9.430/1996, art. 52 (Presumido: depreciação contábil comprovada)'),
        L('Ganho de capital', brl(venda) + ' − ' + brl(contabil), ganho, reg === 'presumido' ? 'Lei 9.430/1996, art. 25, II: soma-se integralmente à base presumida' : 'Lei 9.430/1996: compõe o lucro real'),
        L('IRPJ sobre o ganho', '15% + adicional de 10% sobre a base do trimestre acima de R$ 60 mil', irpjGanho, 'Lei 9.249/1995, art. 3º'),
        L('CSLL sobre o ganho', '9% × ' + brl(baseTotal - outras), csllGanho, 'Lei 7.689/1988, art. 3º'),
        L('PIS/COFINS', 'não incidem na venda de bem do ativo não circulante (até 2026)', 0, 'Lei 9.718/1998, art. 3º, § 2º, IV; Leis 10.637 e 10.833, art. 1º, § 3º, VI')
      ],
      aviso: 'A partir de 2027, a venda de bem do ativo por contribuinte do regime regular pode ter CBS/IBS (LC 214/2025, art. 4º). Confira o caso.'};
  }

  /* ---------- CNPJ da pessoa física na reforma (a partir de 2027) ---------- */
  // e: atividade ('autonomo'|'motorista'|'locacao'|'vendaImoveis'|'produtorRural'|'transportador'), receitaAnual, ano, mei (bool), optanteRegular (bool),
  //    locação/venda: campos pf da Calculadora Imobiliária
  function cnpjPessoaFisica(e) {
    const ano = +e.ano || 2027;
    const rec = Math.max(0, +e.receitaAnual || 0);
    const nanoLimite = limiteMei(ano) * 0.5;
    const motivos = [];
    let precisa = false, dispensadoAte = null, contribuinte = false;
    const fund = [];
    if (e.mei) return {precisa: false, contribuinte: false, resultado: 'MEI já tem CNPJ e recolhe CBS/IBS dentro do DAS-MEI.', motivos: [], fundamentos: ['LC 123/2006, art. 18-A; LC 214/2025, art. 41']};
    if (e.optanteRegular) { contribuinte = true; precisa = true; motivos.push('optou pelo regime regular de CBS/IBS'); }
    switch (e.atividade) {
      case 'locacao': case 'vendaImoveis': {
        const r = IM.pfContribuinte({operacao: e.atividade === 'locacao' ? 'locacao' : 'venda', locacao: {aluguel: rec / 12}, pf: e.pf || {}}, ano);
        if (r.sim) { contribuinte = true; precisa = true; motivos.push(...r.motivos); }
        else motivos.push(e.atividade === 'locacao' ? 'aluguéis abaixo do limite do art. 251 (ou até 3 imóveis): não é contribuinte' : 'vendas abaixo dos limites do art. 251: não é contribuinte');
        fund.push('LC 214/2025, art. 251');
        break;
      }
      case 'produtorRural':
        if (rec >= 3600000) { contribuinte = true; precisa = true; motivos.push('receita de R$ 3,6 milhões ou mais: contribuinte (art. 164)'); }
        else { motivos.push('produtor rural com receita abaixo de R$ 3,6 milhões não é contribuinte, salvo opção (art. 164)'); dispensadoAte = '31/12/2028'; }
        fund.push('LC 214/2025, art. 164; Ato Conjunto RFB/CGIBS nº 8/2026');
        break;
      case 'transportador':
        motivos.push('transportador autônomo de cargas: identificação pelo CPF'); dispensadoAte = '31/12/2028';
        fund.push('LC 214/2025, art. 169; Ato Conjunto RFB/CGIBS nº 8/2026');
        if (!e.optanteRegular) break;
        // eslint-disable-next-line no-fallthrough
      default: {
        const considerada = e.atividade === 'motorista' ? rec * 0.25 : rec;
        if (considerada < nanoLimite) {
          motivos.push('nanoempreendedor: receita ' + (e.atividade === 'motorista' ? 'considerada (25% do bruto) ' : '') + brl(considerada) + ' abaixo de ' + brl(nanoLimite) + ' (50% do limite do MEI de ' + ano + ')');
          dispensadoAte = '31/12/2028';
          fund.push('LC 214/2025, art. 26, IV' + (e.atividade === 'motorista' ? ' e § 10' : '') + '; Ato Conjunto RFB/CGIBS nº 6/2026');
        } else {
          contribuinte = true; precisa = true;
          motivos.push('receita ' + (e.atividade === 'motorista' ? 'considerada ' : '') + brl(considerada) + ' acima do limite do nanoempreendedor (' + brl(nanoLimite) + '): contribuinte de CBS/IBS');
          fund.push('LC 214/2025, arts. 21 e 26, IV');
        }
      }
    }
    if (precisa && !e.optanteRegular && dispensadoAte) precisa = false;
    const resultado = precisa
      ? 'Precisa de inscrição no CNPJ (o "CNPJ técnico", sem virar empresa) e de emitir nota fiscal com CBS/IBS a partir de 1º/1/2027.'
      : dispensadoAte
        ? 'Dispensado de CNPJ e de nota fiscal até ' + dispensadoAte + (contribuinte ? '' : '; não é contribuinte de CBS/IBS') + '.'
        : 'Não precisa de CNPJ para CBS/IBS: não é contribuinte nessa atividade.';
    return {ano, precisa, contribuinte, dispensadoAte, resultado, motivos, limiteNano: nanoLimite,
      fundamentos: fund.concat(['Decreto 13.075/2026 (inscrição no CNPJ da PF contribuinte a partir de 1º/1/2027)']),
      observacao: 'O CNPJ da pessoa física vale só para CBS/IBS: ela continua pessoa física no IRPF e no carnê-leão. Se a receita passar do limite do MEI, avalie abrir MEI ou ME.'};
  }

  return {limiteMei, dasMei, excessoMei, apuracaoSimples, fatorR, cltXmei, cltXpj, precoVenda, precoVendaAnos, apuracaoReforma, lerNfe, custoCompraNfe, ganhoCapitalPj, cnpjPessoaFisica, ANEXOS};
});
