/*
 * Folha e trabalhista (2026): INSS progressivo, IRRF com a redução da Lei 15.270/2025, salário líquido,
 * salário bruto a partir do líquido, custo do empregado, 13º, férias, rescisão e jornada (EC 141/2026).
 * Sem DOM. Valores mensais em R$. Cada função devolve valores e memória de cálculo com fundamento.
 */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./parametros.js'), require('./renda-pf.js'));
  else { raiz.Motor = raiz.Motor || {}; raiz.Motor.trabalhista = fabrica(raiz.Motor.parametros, raiz.Motor.rendaPF); }
})(typeof self !== 'undefined' ? self : this, function (P, PF) {
  'use strict';

  /* ---------- Parâmetros 2026 ---------- */
  const T = {
    // Salário mínimo 2026: R$ 1.621,00 (Decreto de 2026). Faixas do INSS do empregado: Portaria Interministerial MPS/MF nº 13/2026
    salarioMinimo: 1621.00,
    inss: [[1621.00, 0.075], [2902.84, 0.09], [4354.27, 0.12], [8475.55, 0.14]],
    tetoInss: 8475.55,
    fgts: 0.08, fgtsAprendiz: 0.02,                // Lei 8.036/1990, art. 15
    cppPatronal: 0.20,                              // Lei 8.212/1991, art. 22, I
    ratPadrao: 0.02, terceirosPadrao: 0.058,        // RAT 1% a 3% × FAP; terceiros (Sistema S, salário-educação) PREMISSA 5,8%
    multaFgts: {semJustaCausa: 0.40, rescisaoIndireta: 0.40, acordo: 0.20},  // Lei 8.036, art. 18; CLT, art. 484-A
    saqueFgts: {semJustaCausa: 1, rescisaoIndireta: 1, acordo: 0.8},
    valeTransporteDesconto: 0.06,                   // Lei 7.418/1985, art. 4º, parágrafo único
    divisorHoras: 220,                              // 44 h × 5
    jornada: [{desde: '2026-12-15', semanal: 42}, {desde: '2027-12-16', semanal: 40}],  // EC 141/2026 (promulgada em 16/10/2026)
    fonteInss: 'Lei 8.212/1991, art. 20; Portaria Interministerial MPS/MF nº 13/2026',
    fonteIrrf: 'Lei 7.713/1988; Lei 15.191/2025 (tabela); Lei 15.270/2025 (redução)'
  };

  const c = v => Math.round(v * 100) / 100;
  const brl = v => (v || 0).toLocaleString('pt-BR', {style: 'currency', currency: 'BRL'});
  const pct = v => (v * 100).toLocaleString('pt-BR', {maximumFractionDigits: 2}) + '%';
  const L = (etapa, formula, valor, fundamento) => ({etapa, formula, valor, fundamento: fundamento || ''});

  /* ---------- INSS e IRRF ---------- */
  function inssEmpregado(base) {
    let ant = 0, total = 0;
    const faixas = [];
    for (const [teto, aliq] of T.inss) {
      if (base <= ant) break;
      const parte = Math.min(base, teto) - ant;
      total += parte * aliq;
      faixas.push({de: ant, ate: Math.min(base, teto), aliquota: aliq, valor: parte * aliq});
      ant = teto;
    }
    return {valor: c(total), faixas, efetiva: base > 0 ? total / base : 0, noTeto: base >= T.tetoInss};
  }

  // IRRF mensal: deduções legais (INSS, dependentes, pensão) ou desconto simplificado, o que for melhor; redução da Lei 15.270
  function irrf(rendimento, inss, dependentes, pensao, permitirSimplificado) {
    const legais = (inss || 0) + (dependentes || 0) * P.DEDUCAO_DEPENDENTE_MENSAL + (pensao || 0);
    const r = PF.irpfMensal(rendimento, legais, permitirSimplificado === false ? false : undefined);
    r.usouSimplificado = r.deducao > legais + 0.001;
    r.legais = legais;
    return r;
  }

  /* ---------- Salário líquido ---------- */
  // e: salario, horasExtras50, horasExtras100, comissoes, diasUteis, domingosFeriados, insalubridade ('', 0.1, 0.2, 0.4),
  //    periculosidade (bool), dependentes, pensao, valeTransporte (custo mensal), outrosDescontos, outrosProventos, aprendiz
  function salarioLiquido(e) {
    const S = Math.max(0, +e.salario || 0);
    const hora = S / (e.divisor || T.divisorHoras);
    const he50 = (+e.horasExtras50 || 0) * hora * 1.5;
    const he100 = (+e.horasExtras100 || 0) * hora * 2;
    const com = Math.max(0, +e.comissoes || 0);
    const variaveis = he50 + he100 + com;
    const du = +e.diasUteis || 25, df = +e.domingosFeriados || 5;
    const dsr = variaveis > 0 ? variaveis / du * df : 0;                       // Lei 605/1949, art. 7º; Súmula 172 TST
    const insal = (+e.insalubridade || 0) * T.salarioMinimo;                  // CLT, art. 192 (base: salário mínimo)
    const peric = e.periculosidade ? S * 0.30 : 0;                            // CLT, art. 193, § 1º
    const outrosP = Math.max(0, +e.outrosProventos || 0);
    const bruto = S + he50 + he100 + com + dsr + insal + peric + outrosP;
    const inss = inssEmpregado(bruto);
    const ir = irrf(bruto, inss.valor, +e.dependentes || 0, +e.pensao || 0);
    const vt = e.valeTransporte ? Math.min(+e.valeTransporte, S * T.valeTransporteDesconto) : 0;
    const outrosD = Math.max(0, +e.outrosDescontos || 0) + Math.max(0, +e.pensao || 0);
    const descontos = inss.valor + ir.imposto + vt + outrosD;
    const liquido = bruto - descontos;
    const fgts = bruto * (e.aprendiz ? T.fgtsAprendiz : T.fgts);
    const mem = [L('Salário base', brl(S), S, 'Contrato de trabalho')];
    if (he50) mem.push(L('Horas extras 50%', (+e.horasExtras50) + ' h × ' + brl(hora) + ' × 1,5', he50, 'CF, art. 7º, XVI; CLT, art. 59'));
    if (he100) mem.push(L('Horas extras 100%', (+e.horasExtras100) + ' h × ' + brl(hora) + ' × 2', he100, 'Lei 605/1949, art. 9º'));
    if (com) mem.push(L('Comissões', brl(com), com, 'Informado'));
    if (dsr) mem.push(L('DSR sobre variáveis', brl(variaveis) + ' ÷ ' + du + ' dias úteis × ' + df + ' domingos e feriados', dsr, 'Lei 605/1949, art. 7º; Súmula 172 do TST'));
    if (insal) mem.push(L('Adicional de insalubridade', pct(+e.insalubridade) + ' × salário mínimo ' + brl(T.salarioMinimo), insal, 'CLT, art. 192'));
    if (peric) mem.push(L('Adicional de periculosidade', '30% × ' + brl(S), peric, 'CLT, art. 193, § 1º'));
    if (outrosP) mem.push(L('Outros proventos tributáveis', brl(outrosP), outrosP, 'Informado'));
    mem.push(L('Salário bruto', 'soma dos proventos', bruto, ''));
    mem.push(L('(−) INSS', inss.faixas.map(f => pct(f.aliquota)).join(' + ') + ' por faixa' + (inss.noTeto ? ' (no teto)' : ''), -inss.valor, T.fonteInss));
    mem.push(L('Base do IRRF', brl(bruto) + ' − ' + (ir.usouSimplificado ? 'desconto simplificado ' + brl(ir.deducao) : 'deduções legais ' + brl(ir.deducao)), ir.base, 'Lei 9.250/1995, art. 4º'));
    mem.push(L('IRRF pela tabela', 'tabela progressiva mensal', ir.impostoTabela, T.fonteIrrf));
    if (ir.reducao) mem.push(L('(−) Redução da Lei 15.270/2025', 'pelo rendimento bruto de ' + brl(bruto), -ir.reducao, 'Lei 15.270/2025, art. 3º-A'));
    mem.push(L('(−) IRRF', '', -ir.imposto, T.fonteIrrf));
    if (vt) mem.push(L('(−) Vale-transporte', 'até 6% do salário base', -vt, 'Lei 7.418/1985, art. 4º, parágrafo único'));
    if (outrosD) mem.push(L('(−) Outros descontos e pensão', brl(outrosD), -outrosD, 'Informado'));
    mem.push(L('Salário líquido', '', liquido, ''));
    mem.push(L('FGTS depositado pela empresa (não sai do salário)', pct(e.aprendiz ? T.fgtsAprendiz : T.fgts) + ' × ' + brl(bruto), fgts, 'Lei 8.036/1990, art. 15'));
    return {bruto: c(bruto), inss, irrf: ir, vt: c(vt), outrosDescontos: c(outrosD), descontos: c(descontos), liquido: c(liquido), fgts: c(fgts), dsr: c(dsr), memoria: mem};
  }

  // Bruto necessário para um líquido desejado (busca binária sobre o cálculo direto)
  function brutoDoLiquido(e) {
    const alvo = Math.max(0, +e.liquido || 0);
    let lo = alvo, hi = alvo * 2 + 20000;
    for (let i = 0; i < 80; i++) {
      const m = (lo + hi) / 2;
      if (salarioLiquido(Object.assign({}, e, {salario: m, horasExtras50: 0, horasExtras100: 0, comissoes: 0})).liquido < alvo) lo = m; else hi = m;
    }
    const salario = c(hi);
    return Object.assign(salarioLiquido(Object.assign({}, e, {salario, horasExtras50: 0, horasExtras100: 0, comissoes: 0})), {salarioNecessario: salario});
  }

  /* ---------- Encargos da empresa por regime ---------- */
  // regime: 'presumido' | 'real' | 'simples' (Anexos I, II, III e V: CPP no DAS) | 'simplesIV' (CPP fora do DAS, sem terceiros)
  function encargosPatronais(regime, rat, terceiros) {
    const r = rat == null ? T.ratPadrao : rat;
    const t = terceiros == null ? T.terceirosPadrao : terceiros;
    if (regime === 'simples') return {cpp: 0, rat: 0, terceiros: 0, total: 0, nota: 'CPP incluída no DAS (LC 123/2006, art. 13, VI)'};
    if (regime === 'simplesIV') return {cpp: T.cppPatronal, rat: r, terceiros: 0, total: T.cppPatronal + r, nota: 'Anexo IV: CPP e RAT fora do DAS; terceiros dispensados (LC 123/2006, art. 13, § 3º, e art. 18, § 5º-C)'};
    return {cpp: T.cppPatronal, rat: r, terceiros: t, total: T.cppPatronal + r + t, nota: 'Lei 8.212/1991, art. 22, I e II; terceiros conforme FPAS'};
  }

  // Custo do empregado: salário + provisões de 13º e férias + FGTS + encargos + benefícios
  function custoEmpregado(e) {
    const S = Math.max(0, +e.salario || 0);
    const enc = encargosPatronais(e.regime || 'presumido', e.rat == null || e.rat === '' ? null : +e.rat, e.terceiros == null || e.terceiros === '' ? null : +e.terceiros);
    const decimo = S / 12, ferias = S / 12, terco = S / 36;
    const baseEnc = S + decimo + ferias + terco;
    const fgts = baseEnc * (e.aprendiz ? T.fgtsAprendiz : T.fgts);
    const inssPat = baseEnc * enc.total;
    const multa = e.provisaoMulta ? fgts * T.multaFgts.semJustaCausa : 0;
    const vtCusto = Math.max(0, +e.valeTransporte || 0);
    const vtDesc = Math.min(vtCusto, S * T.valeTransporteDesconto);
    const beneficios = Math.max(0, vtCusto - vtDesc) + Math.max(0, +e.valeRefeicao || 0) + Math.max(0, +e.planoSaude || 0) + Math.max(0, +e.outrosBeneficios || 0);
    const total = S + decimo + ferias + terco + fgts + inssPat + multa + beneficios;
    const mem = [
      L('Salário', brl(S), S, ''),
      L('Provisão de 13º', brl(S) + ' ÷ 12', decimo, 'Lei 4.090/1962'),
      L('Provisão de férias', brl(S) + ' ÷ 12', ferias, 'CLT, art. 129'),
      L('Provisão de 1/3 de férias', brl(S) + ' ÷ 36', terco, 'CF, art. 7º, XVII'),
      L('FGTS', pct(e.aprendiz ? T.fgtsAprendiz : T.fgts) + ' × ' + brl(baseEnc), fgts, 'Lei 8.036/1990, art. 15'),
      L('INSS patronal, RAT e terceiros', pct(enc.total) + ' × ' + brl(baseEnc), inssPat, enc.nota)
    ];
    if (multa) mem.push(L('Provisão da multa de 40% do FGTS', '40% × FGTS do mês', multa, 'Lei 8.036/1990, art. 18, § 1º (só se houver dispensa sem justa causa)'));
    if (beneficios) mem.push(L('Benefícios (líquidos do desconto de VT)', brl(beneficios), beneficios, 'Informado'));
    mem.push(L('Custo mensal total', '', total, ''));
    return {salario: S, total: c(total), anual: c(total * 12), fator: S ? total / S : 0, fgts: c(fgts), inssPatronal: c(inssPat), encargos: enc, beneficios: c(beneficios), memoria: mem};
  }

  /* ---------- Datas ---------- */
  const D = s => { const [a, m, d] = String(s).split('-').map(Number); return new Date(Date.UTC(a, m - 1, d)); };
  const iso = d => d.toISOString().slice(0, 10);
  const addDias = (d, n) => new Date(d.getTime() + n * 864e5);
  const fimMes = (a, m) => new Date(Date.UTC(a, m + 1, 0)).getUTCDate();
  function addMeses(d, n) {
    const a = d.getUTCFullYear(), m = d.getUTCMonth() + n, dia = d.getUTCDate();
    const alvo = new Date(Date.UTC(a, m, 1));
    return new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth(), Math.min(dia, fimMes(alvo.getUTCFullYear(), alvo.getUTCMonth()))));
  }
  const anosCompletos = (ini, fim) => { let n = 0; while (addMeses(ini, 12 * (n + 1)) <= addDias(fim, 1)) n++; return n; };

  // Avos de 13º no ano de 'fim': meses do ano com 15 dias ou mais trabalhados (Lei 4.090/1962, art. 1º, § 2º)
  function avos13(admissao, fim) {
    const ano = fim.getUTCFullYear();
    let n = 0;
    for (let m = 0; m <= fim.getUTCMonth(); m++) {
      const ini = new Date(Date.UTC(ano, m, 1)), ult = new Date(Date.UTC(ano, m, fimMes(ano, m)));
      const a = admissao > ini ? admissao : ini, b = fim < ult ? fim : ult;
      const dias = Math.floor((b - a) / 864e5) + 1;
      if (dias >= 15) n++;
    }
    return n;
  }
  // Avos de férias proporcionais: meses do período aquisitivo em curso, fração de 15 dias ou mais conta (CLT, art. 146, parágrafo único)
  function avosFerias(admissao, fim) {
    const anos = anosCompletos(admissao, fim);
    const inicio = addMeses(admissao, 12 * anos);
    let n = 0;
    while (n < 12 && addMeses(inicio, n + 1) <= addDias(fim, 1)) n++;
    const resto = Math.floor((addDias(fim, 1) - addMeses(inicio, n)) / 864e5);
    if (n < 12 && resto >= 15) n++;
    return {avos: n, inicioPeriodo: iso(inicio)};
  }

  /* ---------- 13º salário ---------- */
  function decimoTerceiro(e) {
    const S = Math.max(0, +e.salario || 0) + Math.max(0, +e.mediaVariaveis || 0);
    const meses = Math.min(12, Math.max(0, Math.round(+e.meses || 12)));
    const total = S * meses / 12;
    const primeira = total / 2;
    const inss = inssEmpregado(total);
    const ir = irrf(total, inss.valor, +e.dependentes || 0, +e.pensao || 0, false);
    const segunda = total - primeira - inss.valor - ir.imposto - Math.max(0, +e.pensao || 0);
    const enc = encargosPatronais(e.regime || 'presumido');
    const custo = total * (1 + T.fgts + enc.total);
    const ano = +e.ano || 2026;
    const mem = [
      L('13º integral do período', brl(S) + ' × ' + meses + '/12', total, 'Lei 4.090/1962, art. 1º'),
      L('1ª parcela (sem descontos)', '50% de ' + brl(total), primeira, 'Lei 4.749/1965, art. 2º: até 30/11/' + ano),
      L('(−) INSS sobre o 13º total', 'tabela progressiva, em separado do salário', -inss.valor, T.fonteInss + '; Decreto 3.048/1999, art. 214, § 6º'),
      L('IRRF pela tabela', 'base ' + brl(ir.base) + ' (deduções legais; tributação exclusiva)', ir.impostoTabela, 'Lei 7.713/1988, art. 26'),
      L('(−) Redução da Lei 15.270/2025', 'também vale para o 13º', -ir.reducao, 'Lei 15.270/2025'),
      L('(−) IRRF', '', -ir.imposto, T.fonteIrrf),
      L('2ª parcela líquida', 'total − 1ª parcela − INSS − IRRF', segunda, 'Lei 4.749/1965, art. 1º: até 20/12/' + ano),
      L('Custo para a empresa', brl(total) + ' × (1 + FGTS 8% + encargos ' + pct(enc.total) + ')', custo, enc.nota)
    ];
    return {total: c(total), primeira: c(primeira), segunda: c(segunda), inss: inss.valor, irrf: ir.imposto, liquidoTotal: c(primeira + segunda), custo: c(custo),
      prazos: {primeira: '30/11/' + ano, segunda: '20/12/' + ano}, memoria: mem};
  }

  /* ---------- Férias ---------- */
  // e: salario, mediaVariaveis, diasGozo (padrão 30), diasVendidos (0 a 10), adiantar13 (bool), dependentes, regime, inicio (data)
  function ferias(e) {
    const S = Math.max(0, +e.salario || 0) + Math.max(0, +e.mediaVariaveis || 0);
    const vend = Math.min(10, Math.max(0, Math.round(+e.diasVendidos || 0)));
    const gozo = Math.max(0, Math.min(30 - vend, Math.round(+e.diasGozo || (30 - vend))));
    const valorFerias = S / 30 * gozo;
    const terco = valorFerias / 3;
    const abono = S / 30 * vend, tercoAbono = abono / 3;   // abono pecuniário e seu 1/3: sem INSS e sem IRRF
    const inss = inssEmpregado(valorFerias + terco);
    const ir = irrf(valorFerias + terco, inss.valor, +e.dependentes || 0, 0);
    const adiant = e.adiantar13 ? (Math.max(0, +e.salario || 0)) / 2 : 0;
    const liquido = valorFerias + terco + abono + tercoAbono - inss.valor - ir.imposto + adiant;
    const enc = encargosPatronais(e.regime || 'presumido');
    const custo = (valorFerias + terco) * (1 + T.fgts + enc.total) + abono + tercoAbono + adiant;
    let prazo = '';
    if (e.inicio) prazo = iso(addDias(D(e.inicio), -2));
    const mem = [
      L('Férias', brl(S) + ' ÷ 30 × ' + gozo + ' dias', valorFerias, 'CLT, art. 142'),
      L('1/3 constitucional', brl(valorFerias) + ' ÷ 3', terco, 'CF, art. 7º, XVII')
    ];
    if (vend) {
      mem.push(L('Abono pecuniário (venda de ' + vend + ' dias)', brl(S) + ' ÷ 30 × ' + vend, abono, 'CLT, art. 143'));
      mem.push(L('1/3 sobre o abono', brl(abono) + ' ÷ 3', tercoAbono, 'CLT, art. 143; sem INSS (Lei 8.212, art. 28, § 9º, "e", 6) e sem IRRF'));
    }
    mem.push(L('(−) INSS sobre férias e 1/3', 'tabela progressiva', -inss.valor, T.fonteInss + '; STF, Tema 985'));
    mem.push(L('(−) IRRF sobre férias e 1/3', 'em separado do salário do mês; redução da Lei 15.270 de ' + brl(ir.reducao), -ir.imposto, T.fonteIrrf));
    if (adiant) mem.push(L('Adiantamento da 1ª parcela do 13º', '50% do salário', adiant, 'Lei 4.749/1965, art. 2º, § 2º (pedido até janeiro)'));
    mem.push(L('Líquido a receber', '', liquido, prazo ? 'Pagamento até ' + prazo.split('-').reverse().join('/') + ' (2 dias antes do início; CLT, art. 145)' : 'CLT, art. 145: até 2 dias antes do início'));
    mem.push(L('Custo para a empresa', 'férias e 1/3 com FGTS e encargos + abono + adiantamento', custo, enc.nota));
    return {ferias: c(valorFerias), terco: c(terco), abono: c(abono + tercoAbono), inss: inss.valor, irrf: ir.imposto, adiantamento13: c(adiant), liquido: c(liquido), custo: c(custo), prazoPagamento: prazo, memoria: mem};
  }

  /* ---------- Rescisão ---------- */
  const MOTIVOS = {
    semJustaCausa: 'Dispensa sem justa causa', pedidoDemissao: 'Pedido de demissão', justaCausa: 'Dispensa por justa causa',
    acordo: 'Acordo entre as partes (art. 484-A)', rescisaoIndireta: 'Rescisão indireta', fimContrato: 'Término do contrato por prazo determinado',
    antecipadaEmpregador: 'Término antecipado do contrato a prazo, pelo empregador (art. 479)'
  };
  // e: salario, mediaVariaveis, admissao, desligamento, motivo, aviso ('indenizado' | 'trabalhado' | 'dispensado' | 'naoCumprido'),
  //    feriasVencidas (0, 1 ou 2 períodos), feriasEmDobro, saldoFgts, dependentes, fimContratoPrevisto (art. 479)
  function rescisao(e) {
    const S = Math.max(0, +e.salario || 0), Sm = S + Math.max(0, +e.mediaVariaveis || 0);
    const adm = D(e.admissao), des = D(e.desligamento);
    if (!(des >= adm)) throw new Error('A data de desligamento precisa ser igual ou posterior à admissão.');
    const motivo = MOTIVOS[e.motivo] ? e.motivo : 'semJustaCausa';
    const anos = anosCompletos(adm, des);
    const avisoDias = Math.min(90, 30 + 3 * anos);                       // Lei 12.506/2011
    const dispensaPeloEmpregador = ['semJustaCausa', 'rescisaoIndireta', 'acordo'].includes(motivo);
    let avisoIndenizadoDias = 0;
    if (dispensaPeloEmpregador && e.aviso !== 'trabalhado') avisoIndenizadoDias = motivo === 'acordo' ? Math.round(avisoDias / 2) : avisoDias;
    if (dispensaPeloEmpregador && e.aviso === 'trabalhado' && avisoDias > 30) avisoIndenizadoDias = motivo === 'acordo' ? 0 : avisoDias - 30; // dias além dos 30 trabalhados
    const projecao = motivo === 'acordo' ? Math.round(avisoDias / 2) : avisoIndenizadoDias;
    const fimProjetado = addDias(des, projecao);                         // OJ 82 da SDI-1 do TST
    const diasMes = des.getUTCDate();
    const saldo = S / 30 * Math.min(30, diasMes);
    const verbas = [];
    const add = (nome, valor, inss, ir, fgts, fund) => { if (valor > 0.004) verbas.push({nome, valor: c(valor), inss, ir, fgts, fund}); };
    add('Saldo de salário (' + diasMes + ' dias)', saldo, true, true, true, 'CLT, art. 462');
    const avisoValor = Sm / 30 * avisoIndenizadoDias;
    add('Aviso prévio indenizado (' + avisoIndenizadoDias + ' dias)', avisoValor, false, false, true, 'CLT, art. 487, § 1º; Lei 12.506/2011' + (motivo === 'acordo' ? '; art. 484-A, I, "a"' : ''));
    let avos13 = 0, avosFer = 0;
    if (motivo !== 'justaCausa') {
      // 13º do ano do desligamento e, se a projeção do aviso passar de 31/12, também os avos do ano seguinte
      for (let a = des.getUTCFullYear(); a <= fimProjetado.getUTCFullYear(); a++) {
        const fimAno = a < fimProjetado.getUTCFullYear() ? new Date(Date.UTC(a, 11, 31)) : fimProjetado;
        const n = avos13Calc(adm, fimAno);
        if (!n) continue;
        avos13 += n;
        add('13º proporcional de ' + a + ' (' + n + '/12)', Sm * n / 12, true, true, true, 'Lei 4.090/1962, art. 3º' + (a > des.getUTCFullYear() ? '; projeção do aviso (OJ 82 da SDI-1 do TST)' : ''));
      }
    }
    const venc = Math.min(2, Math.max(0, Math.round(+e.feriasVencidas || 0)));
    if (venc) {
      const fv = Sm * venc * (e.feriasEmDobro ? 2 : 1);
      add('Férias vencidas (' + venc + ' período' + (venc > 1 ? 's' : '') + (e.feriasEmDobro ? ', em dobro' : '') + ')', fv, false, false, false, 'CLT, arts. 137 e 146');
      add('1/3 sobre férias vencidas', fv / 3, false, false, false, 'CF, art. 7º, XVII');
    }
    if (motivo !== 'justaCausa') {
      const af = avosFerias(adm, fimProjetado);
      avosFer = af.avos;
      const fp = Sm * avosFer / 12;
      add('Férias proporcionais (' + avosFer + '/12)', fp, false, false, false, 'CLT, art. 146, parágrafo único; Súmula 171 do TST');
      add('1/3 sobre férias proporcionais', fp / 3, false, false, false, 'CF, art. 7º, XVII');
    }
    if (motivo === 'antecipadaEmpregador' && e.fimContratoPrevisto) {
      const restantes = Math.max(0, Math.round((D(e.fimContratoPrevisto) - des) / 864e5));
      add('Indenização do art. 479 (metade dos ' + restantes + ' dias restantes)', S / 30 * restantes / 2, false, false, false, 'CLT, art. 479');
    }
    // Descontos
    const descontos = [];
    const baseInssMes = verbas.filter(v => v.inss && !/^13º/.test(v.nome)).reduce((s, v) => s + v.valor, 0);
    const base13 = verbas.filter(v => /^13º/.test(v.nome)).reduce((s, v) => s + v.valor, 0);
    const inssMes = inssEmpregado(baseInssMes), inss13 = inssEmpregado(base13);
    const irMes = irrf(baseInssMes, inssMes.valor, +e.dependentes || 0, 0);
    const ir13 = irrf(base13, inss13.valor, +e.dependentes || 0, 0, false);
    if (inssMes.valor) descontos.push({nome: 'INSS sobre saldo de salário', valor: inssMes.valor, fund: T.fonteInss});
    if (inss13.valor) descontos.push({nome: 'INSS sobre 13º', valor: inss13.valor, fund: T.fonteInss});
    if (irMes.imposto) descontos.push({nome: 'IRRF sobre saldo de salário', valor: irMes.imposto, fund: T.fonteIrrf});
    if (ir13.imposto) descontos.push({nome: 'IRRF sobre 13º (exclusivo)', valor: ir13.imposto, fund: T.fonteIrrf});
    if (motivo === 'pedidoDemissao' && e.aviso === 'naoCumprido') descontos.push({nome: 'Aviso prévio não cumprido (30 dias)', valor: c(S), fund: 'CLT, art. 487, § 2º'});
    const bruto = verbas.reduce((s, v) => s + v.valor, 0);
    const totalDesc = descontos.reduce((s, d) => s + d.valor, 0);
    // FGTS
    const baseFgtsRescisao = verbas.filter(v => v.fgts).reduce((s, v) => s + v.valor, 0);
    const fgtsRescisao = baseFgtsRescisao * T.fgts;
    const saldoFgts = Math.max(0, +e.saldoFgts || 0) + fgtsRescisao;
    const multaPct = T.multaFgts[motivo] || 0;
    const multa = saldoFgts * multaPct;
    const saque = (T.saqueFgts[motivo] || 0) * saldoFgts;
    const liquido = bruto - totalDesc;
    const prazo = iso(addDias(des, 10));                                   // CLT, art. 477, § 6º
    return {
      motivo, nomeMotivo: MOTIVOS[motivo], anosCompletos: anos, avisoDias, avisoIndenizadoDias, projecao: iso(fimProjetado), avos13, avosFerias: avosFer,
      verbas, descontos, bruto: c(bruto), totalDescontos: c(totalDesc), liquido: c(liquido),
      fgts: {depositoRescisao: c(fgtsRescisao), saldoEstimado: c(saldoFgts), multaPercentual: multaPct, multa: c(multa), saque: c(saque)},
      seguroDesemprego: ['semJustaCausa', 'rescisaoIndireta'].includes(motivo),
      prazoPagamento: prazo
    };
  }
  const avos13Calc = avos13;

  /* ---------- Jornada: fim da escala 6x1 (EC 141/2026) ---------- */
  // e: salario, empregados, jornadaAtual (44), novaJornada (42 ou 40), regime, contratarSalario (opcional)
  function impactoJornada(e) {
    const S = Math.max(0, +e.salario || 0), n = Math.max(1, Math.round(+e.empregados || 1));
    const atual = +e.jornadaAtual || 44, nova = +e.novaJornada || 42;
    const divAtual = atual * 5, divNovo = nova * 5;
    const horaAtual = S / divAtual, horaNova = S / divNovo;
    const horasPerdidasMes = (atual - nova) * 5 * n;                    // horas por mês a repor para manter a cobertura
    const enc = encargosPatronais(e.regime || 'presumido');
    const fatorEnc = 1 + T.fgts + enc.total;
    // A) hora extra de 50% + DSR (1/6) + encargos
    const he = horasPerdidasMes * horaNova * 1.5;
    const custoHE = (he + he / 6) * fatorEnc;
    // B) contratar: pessoas equivalentes às horas perdidas
    const fte = horasPerdidasMes / divNovo;
    const custoUm = custoEmpregado({salario: +e.contratarSalario || S, regime: e.regime || 'presumido'}).total;
    const custoContratar = Math.ceil(fte) * custoUm;
    return {
      horaAtual: c(horaAtual), horaNova: c(horaNova), aumentoHora: horaAtual ? horaNova / horaAtual - 1 : 0,
      horasPerdidasMes, pessoasEquivalentes: fte, custoHoraExtra: c(custoHE), custoContratar: c(custoContratar), contratacoes: Math.ceil(fte),
      reorganizar: 0, vigencias: T.jornada,
      memoria: [
        L('Valor da hora hoje', brl(S) + ' ÷ ' + divAtual + ' h', horaAtual, 'CLT, art. 64'),
        L('Valor da hora com ' + nova + ' h/semana', brl(S) + ' ÷ ' + divNovo + ' h (salário mantido)', horaNova, 'EC 141/2026: redução sem corte de salário'),
        L('Horas a repor por mês', '(' + atual + ' − ' + nova + ') h × 5 semanas × ' + n + ' empregado(s)', horasPerdidasMes, 'PREMISSA: manter a mesma cobertura de horas'),
        L('Opção A: hora extra', horasPerdidasMes + ' h × ' + brl(horaNova) + ' × 1,5 + DSR (1/6) + encargos ' + pct(fatorEnc - 1), custoHE, 'CF, art. 7º, XVI; Súmula 172 do TST'),
        L('Opção B: contratar', Math.ceil(fte) + ' pessoa(s) (' + fte.toFixed(2).replace('.', ',') + ' equivalentes) × custo de ' + brl(custoUm), custoContratar, 'Custo do empregado com encargos e provisões')
      ]
    };
  }

  /* ---------- Escala 5x2 ---------- */
  // e: empregados, diasAbertos (lista 0=dom..6=sáb), minimoPorDia, jornadaSemanal (42/40), domingoFolgaACada (semanas)
  function escala5x2(e) {
    const n = Math.max(1, Math.round(+e.empregados || 1));
    const abertos = (e.diasAbertos && e.diasAbertos.length ? e.diasAbertos : [1, 2, 3, 4, 5, 6]).map(Number);
    const semanas = Math.max(1, Math.round(+e.semanas || 4));
    const minimo = Math.max(0, Math.round(+e.minimoPorDia || 1));
    const jornada = +e.jornadaSemanal || 42;
    const horasDia = jornada / 5;
    const NOMES = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    const domingoAberto = abertos.includes(0);
    const cada = Math.max(1, Math.round(+e.domingoFolgaACada || 3));    // Lei 10.101/2000, art. 6º, parágrafo único (comércio: 1 domingo a cada 3 semanas)
    const grade = [];
    for (let s = 0; s < semanas; s++) {
      const cobertura = Array(7).fill(0);
      const linhas = [];
      for (let i = 0; i < n; i++) {
        const folgas = new Set();
        if (!domingoAberto) folgas.add(0);
        else if ((s + i) % cada === 0) folgas.add(0);
        // dias fechados contam como folga
        for (let d = 0; d < 7; d++) if (!abertos.includes(d)) folgas.add(d);
        // completa duas folgas escolhendo o dia aberto com maior cobertura prevista, girando por pessoa
        const candidatos = abertos.filter(d => d !== 0).map((d, k, arr) => arr[(k + i + s) % arr.length]);
        for (const d of candidatos) { if (folgas.size >= 2) break; if (!folgas.has(d) && cobertura[d] + (n - i) > minimo) folgas.add(d); }
        for (const d of candidatos) { if (folgas.size >= 2) break; folgas.add(d); }
        const dias = [];
        for (let d = 0; d < 7; d++) { const trab = !folgas.has(d) && abertos.includes(d); dias.push(trab); if (trab) cobertura[d]++; }
        linhas.push({empregado: i + 1, dias, trabalha: dias.filter(Boolean).length});
      }
      grade.push({semana: s + 1, linhas, cobertura});
    }
    const faltas = [];
    grade.forEach(g => abertos.forEach(d => { if (g.cobertura[d] < minimo) faltas.push('Semana ' + g.semana + ', ' + NOMES[d] + ': ' + g.cobertura[d] + ' de ' + minimo); }));
    const intervalo = horasDia > 6 ? 1 : horasDia > 4 ? 0.25 : 0;          // CLT, art. 71
    return {grade, dias: NOMES, horasDia, intervalo, faltas, jornada, abertos,
      sugestao: faltas.length ? 'Faltam pessoas em ' + faltas.length + ' dia(s): contrate, reduza o mínimo por dia ou feche um dia.' : 'A cobertura mínima foi atendida em todas as semanas.'};
  }

  return {T, inssEmpregado, irrf, salarioLiquido, brutoDoLiquido, encargosPatronais, custoEmpregado, decimoTerceiro, ferias, rescisao, MOTIVOS,
    impactoJornada, escala5x2, avos13, avosFerias, anosCompletos: (a, b) => anosCompletos(D(a), D(b))};
});
