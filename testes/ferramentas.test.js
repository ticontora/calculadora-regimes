// Calculadoras complementares: folha (2026), empresa e finanças. Valores conferidos à mão.
const test = require('node:test');
const assert = require('node:assert');
const T = require('../motor/trabalhista.js');
const E = require('../motor/empresa.js');
const F = require('../motor/financas.js');
const eq = (a, b) => assert.strictEqual(Math.round(a * 100) / 100, b);

test('INSS 2026 progressivo: R$ 3.000 = R$ 248,60; teto = R$ 988,09', () => {
  eq(T.inssEmpregado(3000).valor, 248.6);
  eq(T.inssEmpregado(20000).valor, 988.09);
});
test('salário de R$ 6.000: INSS 641,51, IRRF 385,10 (tabela 564,85 − redução 179,75), líquido 4.973,39', () => {
  const r = T.salarioLiquido({salario: 6000});
  eq(r.inss.valor, 641.51); eq(r.irrf.imposto, 385.1); eq(r.liquido, 4973.39);
});
test('até R$ 5 mil o IRRF é zero pela redução da Lei 15.270', () => { eq(T.salarioLiquido({salario: 5000}).irrf.imposto, 0); });
test('bruto a partir do líquido devolve o bruto original', () => {
  const liq = T.salarioLiquido({salario: 6000}).liquido;
  assert.ok(Math.abs(T.brutoDoLiquido({liquido: liq}).salarioNecessario - 6000) < 0.02);
});
test('férias de R$ 3.000: líquido 3.631,40 (INSS 368,60 sobre 4.000; sem IRRF)', () => { eq(T.ferias({salario: 3000}).liquido, 3631.4); });
test('13º de R$ 6.000: 1ª parcela 3.000; INSS 641,51', () => { const r = T.decimoTerceiro({salario: 6000, meses: 12}); eq(r.primeira, 3000); eq(r.inss, 641.51); });
test('rescisão sem justa causa: aviso de 39 dias com 3 anos; 13º de 2026 inteiro mesmo com projeção em 2027', () => {
  const r = T.rescisao({salario: 3000, admissao: '2023-03-10', desligamento: '2026-11-30', motivo: 'semJustaCausa', aviso: 'indenizado'});
  assert.strictEqual(r.avisoDias, 39);
  assert.ok(r.verbas.some(v => /13º proporcional de 2026 \(12\/12\)/.test(v.nome)));
  assert.strictEqual(r.fgts.multaPercentual, 0.4);
});
test('rescisão: projeção que passa de 31/12 soma avos dos dois anos', () => {
  const r = T.rescisao({salario: 3000, admissao: '2026-02-20', desligamento: '2026-12-20', motivo: 'semJustaCausa', aviso: 'indenizado'});
  assert.strictEqual(r.avos13, 11);
});
test('justa causa: sem 13º e sem férias proporcionais; acordo: multa de 20% e saque de 80%', () => {
  const j = T.rescisao({salario: 3000, admissao: '2020-01-01', desligamento: '2026-06-15', motivo: 'justaCausa'});
  assert.ok(!j.verbas.some(v => /13º|proporcionais/.test(v.nome)));
  const a = T.rescisao({salario: 3000, admissao: '2020-01-01', desligamento: '2026-06-15', motivo: 'acordo', saldoFgts: 10000});
  assert.strictEqual(a.fgts.multaPercentual, 0.2);
  eq(a.fgts.saque, Math.round(a.fgts.saldoEstimado * 0.8 * 100) / 100);
});
test('custo do empregado no Simples (Anexos I–III, V) não tem INSS patronal', () => { eq(T.custoEmpregado({salario: 3000, regime: 'simples'}).inssPatronal, 0); });

test('MEI: limites de 2026, 2027 e 2028 (LC 238/2026)', () => {
  assert.deepStrictEqual([2026, 2027, 2028].map(E.limiteMei), [81000, 110000, 140000]);
  const r = E.excessoMei({ano: 2026, faturamento: 90000, atividade: 'comercio'});
  eq(r.das, 360);   // excesso de 9.000 × 4% (1ª faixa do Anexo I)
});
test('apuração do Simples: ICMS-ST fora do DAS e Fator R de 33% leva ao Anexo III', () => {
  const r = E.apuracaoSimples({ano: 2026, rbt12: 600000, folha12: 200000, receitas: [{anexo: 'comercio', valor: 10000, st: true}, {anexo: 'servicos5', valor: 10000}]});
  assert.ok(r.linhas[0].exclusoes.includes('ICMS-ST'));
  assert.ok(/Anexo III/.test(r.linhas[1].anexo));
  eq(r.linhas[1].das, 1056);   // 10.000 × 10,56% (3ª faixa do Anexo III)
});
test('preço no Presumido 2027 desconta crédito de ICMS e de CBS/IBS da compra', () => {
  const p = E.precoVenda({regime: 'presumido', ano: 2027, custo: 100, atividade: 'comercio', icmsVenda: 0.18, icmsCompra: 0.18, referencia: {cbs: 0.113, ibs: 0.187}});
  eq(p.credito, Math.round((18 + 100 * 0.113 / 1.113) * 100) / 100);
});
test('apuração CBS/IBS 2027: débito − crédito e Imposto Seletivo sem crédito', () => {
  const r = E.apuracaoReforma({ano: 2027, referencia: {cbs: 0.113, ibs: 0.187}, vendas: [{valor: 100000}], compras: [{valor: 40000}], seletivo: [{valor: 10000, aliquota: 0.1}]});
  eq(r.cbs.saldo, 6720); eq(r.ibs.saldo, 60); eq(r.seletivo, 1000);
});
test('CNPJ da PF: motorista conta 25% da receita; nanoempreendedor dispensado até 2028', () => {
  const m = E.cnpjPessoaFisica({atividade: 'motorista', receitaAnual: 200000, ano: 2027});
  assert.strictEqual(m.precisa, false); assert.strictEqual(m.dispensadoAte, '31/12/2028');
  const a = E.cnpjPessoaFisica({atividade: 'autonomo', receitaAnual: 60000, ano: 2027});
  assert.strictEqual(a.precisa, true);
});

test('SAC × Price: R$ 100 mil a 1% a.m. em 120 meses', () => {
  const r = F.amortizacao({valor: 100000, taxaMensal: 0.01, meses: 120});
  eq(r.sac.primeira, 1833.33); eq(r.price.prestacao, 1434.71);
});
test('renda fixa: IR regressivo e IOF', () => {
  assert.deepStrictEqual([90, 200, 500, 800].map(F.aliquotaIr), [0.225, 0.2, 0.175, 0.15]);
  assert.strictEqual(F.aliquotaIof(1), 0.96); assert.strictEqual(F.aliquotaIof(30), 0);
});
