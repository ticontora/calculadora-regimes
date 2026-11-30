// LC 239/2026: acréscimo na presunção do Presumido sobe de 10% para 20% (IRPJ em jan/2027, CSLL em mar/2027)
const test = require('node:test');
const assert = require('node:assert');
const P = require('../motor/parametros.js');
const M = require('../motor/regimes.js');
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' ≠ ' + b);

test('percentuais do acréscimo por ano e tributo', () => {
  near(P.acrescimoPresuncao(2026, 'IRPJ', 1), 0.10);
  near(P.acrescimoPresuncao(2026, 'CSLL', 12), 0.10 * 9 / 12);
  near(P.acrescimoPresuncao(2027, 'IRPJ', 1), 0.20);
  near(P.acrescimoPresuncao(2027, 'CSLL', 12), (0.10 * 2 + 0.20 * 10) / 12);
  near(P.acrescimoPresuncao(2027, 'CSLL', 1), 0.20);
  near(P.acrescimoPresuncao(2030, 'CSLL', 12), 0.20);
});

test('comércio acima de R$ 5 mi/ano em 2028: presunção do IRPJ = 8% × (1 + 20% × parte excedente)', () => {
  const r = M.calcular({atividade: 'comercio', receita: 10000000 / 12, folha: 0, margem: 0.2, compras: 0, icms: 0, iss: 0, ano: 2028, meses: 1, referencia: {cbs: 0.113, ibs: 0.187}});
  const p = r.regimes.presumido;
  const irpj15 = p.memoria.find(l => l.etapa === 'IRPJ 15%').valor;
  const rb = p.memoria.find(l => /Receita bruta/.test(l.etapa));
  const base = rb ? rb.valor : 10000000 / 12;
  const frac = p.memoria.find(l => /Acréscimo/.test(l.etapa)).valor;
  assert.ok(Math.abs(frac - (1 - 5000000 / (base * 12))) < 1e-9);
  near(Math.round(irpj15 * 100) / 100, Math.round(base * 0.08 * (1 + 0.20 * frac) * 0.15 * 100) / 100);
});
