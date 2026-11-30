/*
 * Finanças pessoais: renda fixa (CDB, LCI, LCA, CRI, CRA, poupança) com IR regressivo e IOF, SAC × Price,
 * juros simples × compostos com aportes e liberdade financeira. Sem DOM.
 */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else { raiz.Motor = raiz.Motor || {}; raiz.Motor.financas = fabrica(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const c = v => Math.round(v * 100) / 100;

  // IR regressivo (Lei 11.033/2004, art. 1º). A MP 1.303/2025 não foi aprovada: a tabela continua valendo em 2026.
  function aliquotaIr(dias) { return dias <= 180 ? 0.225 : dias <= 360 ? 0.20 : dias <= 720 ? 0.175 : 0.15; }
  // IOF regressivo nos primeiros 29 dias (Decreto 6.306/2007, anexo): 96% no 1º dia até 0% no 30º
  const IOF = [96, 93, 90, 86, 83, 80, 76, 73, 70, 66, 63, 60, 56, 53, 50, 46, 43, 40, 36, 33, 30, 26, 23, 20, 16, 13, 10, 6, 3, 0];
  function aliquotaIof(dias) { return dias >= 30 ? 0 : IOF[Math.max(0, dias - 1)] / 100; }
  const ISENTOS = {lci: 'LCI', lca: 'LCA', cri: 'CRI', cra: 'CRA'};  // isentos para PF: Lei 11.033/2004, art. 3º, II e IV

  // e: valor, dias, tipo ('pos'|'pre'|'ipca'), percentualCdi, taxaPre (a.a.), taxaIpca (a.a. sobre o IPCA), cdi (a.a.), ipca (a.a.),
  //    selic (a.a.), tr (a.m.), produtos: lista de chaves (cdb, lci, lca, cri, cra, poupanca)
  function rendaFixa(e) {
    const V = Math.max(0, +e.valor || 0), dias = Math.max(1, Math.round(+e.dias || 365));
    const anos = dias / 365, du = Math.round(dias * 252 / 365);
    const cdi = +e.cdi || 0, ipca = +e.ipca || 0, selic = +e.selic || cdi;
    let taxaAno;
    if (e.tipo === 'pre') taxaAno = +e.taxaPre || 0;
    else if (e.tipo === 'ipca') taxaAno = (1 + ipca) * (1 + (+e.taxaIpca || 0)) - 1;
    else taxaAno = Math.pow(1 + cdi, 1) - 1, taxaAno = Math.pow(1 + taxaAno, 1 / 252) - 1, taxaAno = Math.pow(1 + taxaAno * (+e.percentualCdi || 1), 252) - 1;
    const brutoFator = e.tipo === 'pre' || e.tipo === 'ipca' ? Math.pow(1 + taxaAno, anos) : Math.pow(1 + taxaAno, du / 252);
    const rendBruto = V * (brutoFator - 1);
    const produtos = (e.produtos && e.produtos.length ? e.produtos : ['cdb', 'lci', 'lca', 'poupanca']);
    const ir = aliquotaIr(dias), iof = aliquotaIof(dias);
    const lin = produtos.map(p => {
      if (p === 'poupanca') {
        // Lei 8.177/1991, art. 12, com a Lei 12.703/2012: Selic acima de 8,5% → 0,5% a.m. + TR; senão 70% da Selic + TR
        const mensal = selic > 0.085 ? 0.005 : Math.pow(1 + selic * 0.7, 1 / 12) - 1;
        const tr = +e.tr || 0;
        const meses = Math.floor(dias / 30);                               // rende só no aniversário mensal
        const f = Math.pow((1 + mensal) * (1 + tr), meses);
        const rend = V * (f - 1);
        return {produto: 'Poupança', bruto: c(rend), ir: 0, iof: 0, liquido: c(rend), final: c(V + rend), rentLiquidaAno: Math.pow(f, 365 / dias) - 1, isento: true,
          nota: 'rende a cada aniversário mensal; isenta de IR (Lei 8.981/1995, art. 68, III)'};
      }
      const isento = !!ISENTOS[p];
      const vIof = isento ? 0 : rendBruto * iof;
      const vIr = isento ? 0 : (rendBruto - vIof) * ir;
      const liq = rendBruto - vIof - vIr;
      return {produto: ISENTOS[p] || p.toUpperCase(), bruto: c(rendBruto), iof: c(vIof), ir: c(vIr), liquido: c(liq), final: c(V + liq), rentLiquidaAno: Math.pow(1 + liq / V, 365 / dias) - 1, isento,
        nota: isento ? 'isento de IR para pessoa física (Lei 11.033/2004, art. 3º)' : 'IR de ' + (ir * 100).toString().replace('.', ',') + '% (prazo de ' + dias + ' dias)' + (iof ? ', IOF de ' + Math.round(iof * 100) + '%' : '')};
    });
    // taxa de um isento equivalente ao CDB (gross-up)
    const equivalente = (1 - ir);
    return {valor: V, dias, taxaBrutaAno: taxaAno, aliquotaIr: ir, aliquotaIof: iof, produtos: lin.sort((a, b) => b.liquido - a.liquido), fatorIsentoEquivale: equivalente,
      nota: 'Um título isento que paga X% do CDI equivale a um CDB tributado que paga X ÷ ' + equivalente.toFixed(3).replace('.', ',') + ' neste prazo.'};
  }

  // Sistemas de amortização. e: valor, taxaMensal (ou taxaAnual), meses, seguroMensal, tarifa
  function amortizacao(e) {
    const V = Math.max(0, +e.valor || 0), n = Math.max(1, Math.round(+e.meses || 12));
    const i = e.taxaMensal != null && e.taxaMensal !== '' ? +e.taxaMensal : Math.pow(1 + (+e.taxaAnual || 0), 1 / 12) - 1;
    const extra = (+e.seguroMensal || 0) + (+e.tarifa || 0);
    const sac = [], price = [];
    let sdS = V, sdP = V;
    const amortS = V / n;
    const pmt = i === 0 ? V / n : V * i / (1 - Math.pow(1 + i, -n));
    let jurosS = 0, jurosP = 0, pagoS = 0, pagoP = 0;
    for (let k = 1; k <= n; k++) {
      const jS = sdS * i; sdS -= amortS; jurosS += jS; pagoS += amortS + jS + extra;
      sac.push({parcela: k, prestacao: c(amortS + jS + extra), juros: c(jS), amortizacao: c(amortS), saldo: c(Math.max(0, sdS))});
      const jP = sdP * i, aP = pmt - jP; sdP -= aP; jurosP += jP; pagoP += pmt + extra;
      price.push({parcela: k, prestacao: c(pmt + extra), juros: c(jP), amortizacao: c(aP), saldo: c(Math.max(0, sdP))});
    }
    return {taxaMensal: i, taxaAnual: Math.pow(1 + i, 12) - 1, sac: {tabela: sac, primeira: sac[0].prestacao, ultima: sac[n - 1].prestacao, juros: c(jurosS), total: c(pagoS)},
      price: {tabela: price, prestacao: c(pmt + extra), juros: c(jurosP), total: c(pagoP)}, economiaSac: c(jurosP - jurosS)};
  }

  // Juros simples × compostos. e: capital, taxa (por período), periodos, aporte (por período)
  function juros(e) {
    const C = Math.max(0, +e.capital || 0), i = +e.taxa || 0, n = Math.max(1, Math.round(+e.periodos || 12)), a = Math.max(0, +e.aporte || 0);
    const linhas = [];
    let comp = C, simp = C, aportado = C;
    for (let k = 1; k <= n; k++) {
      comp = comp * (1 + i) + a;
      aportado += a;
      simp = C * (1 + i * k) + a * k + a * i * (k * (k - 1) / 2);   // aportes também a juros simples
      linhas.push({periodo: k, simples: c(simp), compostos: c(comp), aportado: c(aportado)});
    }
    return {simples: {montante: c(simp), juros: c(simp - aportado)}, compostos: {montante: c(comp), juros: c(comp - aportado)}, aportado: c(aportado), diferenca: c(comp - simp), linhas};
  }

  // Liberdade financeira em valores de hoje (rentabilidade real). e: idade, idadeAposentar, expectativa, patrimonio, aporte (mensal),
  //   rentabilidade (a.a. nominal), inflacao (a.a.), gastoDesejado (mensal, em valores de hoje)
  function liberdade(e) {
    const idade = +e.idade || 30, apos = Math.max(idade + 1, +e.idadeAposentar || 60), fim = Math.max(apos + 1, +e.expectativa || 90);
    const real = (1 + (+e.rentabilidade || 0)) / (1 + (+e.inflacao || 0)) - 1;
    const im = Math.pow(1 + real, 1 / 12) - 1;
    const mAcum = (apos - idade) * 12, mSaque = (fim - apos) * 12;
    let P = Math.max(0, +e.patrimonio || 0);
    const evolucao = [{idade, patrimonio: c(P)}];
    for (let k = 1; k <= mAcum; k++) { P = P * (1 + im) + (+e.aporte || 0); if (k % 12 === 0) evolucao.push({idade: idade + k / 12, patrimonio: c(P)}); }
    const perpetuo = P * im;                                                   // preserva o patrimônio real
    const exaurindo = im === 0 ? P / mSaque : P * im / (1 - Math.pow(1 + im, -mSaque));
    let Q = P;
    const g = +e.gastoDesejado || exaurindo;
    for (let k = 1; k <= mSaque; k++) { Q = Q * (1 + im) - g; if (k % 12 === 0) evolucao.push({idade: apos + k / 12, patrimonio: c(Math.max(0, Q))}); }
    // patrimônio necessário para o gasto desejado (renda perpétua) e aporte necessário para chegar lá
    const necessario = im > 0 && e.gastoDesejado ? +e.gastoDesejado / im : null;
    let aporteNec = null;
    if (necessario != null) {
      const fv0 = (+e.patrimonio || 0) * Math.pow(1 + im, mAcum);
      aporteNec = im === 0 ? (necessario - fv0) / mAcum : Math.max(0, (necessario - fv0) * im / (Math.pow(1 + im, mAcum) - 1));
    }
    return {rentabilidadeReal: real, patrimonioAposentadoria: c(P), saquePerpetuo: c(perpetuo), saqueExaurindo: c(exaurindo),
      patrimonioNecessario: necessario && c(necessario), aporteNecessario: aporteNec != null ? c(aporteNec) : null, duraAte: Q >= 0 ? fim : null, evolucao};
  }

  return {aliquotaIr, aliquotaIof, rendaFixa, amortizacao, juros, liberdade};
});
