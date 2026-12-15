/*
 * Calculadoras complementares: Folha e trabalhista, Empresa (Simples, MEI, preço, reforma) e Finanças pessoais.
 * Cada calculadora é descrita por campos + função de cálculo; este arquivo desenha formulário, resultado, tabelas,
 * memória de cálculo e gráficos. Os cálculos ficam nos motores (motor/trabalhista.js, motor/empresa.js, motor/financas.js).
 */
(function () {
  'use strict';
  const M = window.Motor;
  const TR = M.trabalhista, EM = M.empresa, FI = M.financas, P = M.parametros;
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[ch]));
  const brl = v => (v == null || isNaN(v)) ? '—' : Number(v).toLocaleString('pt-BR', {style: 'currency', currency: 'BRL'});
  const pct = (v, d) => (v == null || isNaN(v)) ? '—' : (v * 100).toLocaleString('pt-BR', {minimumFractionDigits: d == null ? 2 : d, maximumFractionDigits: d == null ? 2 : d}) + '%';
  const num = (v, d) => Number(v).toLocaleString('pt-BR', {maximumFractionDigits: d == null ? 2 : d});
  const dataBR = s => s ? String(s).slice(0, 10).split('-').reverse().join('/') : '';
  const hoje = () => new Date().toISOString().slice(0, 10);
  const CHAVE = 'calc-regimes:ferramentas:v1';

  /* ---------- opções comuns ---------- */
  const REGIMES_EMP = [['presumido', 'Lucro Presumido'], ['real', 'Lucro Real'], ['simples', 'Simples (Anexos I, II, III ou V)'], ['simplesIV', 'Simples Anexo IV']];
  const ANOS = P.ANOS.map(a => [String(a), String(a)]);
  const SN_ANOS = [['2026', '2026'], ['2027', '2027 (tabelas da reforma)'], ['2028', '2028 (tabelas da reforma)'], ['2029', '2029'], ['2030', '2030'], ['2031', '2031'], ['2032', '2032'], ['2033', '2033']];
  const REDUCOES = [['0', 'Sem redução'], ['0.3', '30% (profissões regulamentadas)'], ['0.4', '40% (hotelaria, parques)'], ['0.5', '50% (imóveis)'], ['0.6', '60% (saúde, educação, alimentos)'], ['0.7', '70% (locação)'], ['1', '100% (alíquota zero)']];
  const ref = v => ({cbs: v.refCbs, ibs: v.refIbs});
  const CAMPOS_REF = [
    {id: 'refCbs', r: 'CBS de referência', t: 'pct', p: 0.113, d: 'TCU, 28/10/2026; o Senado fixa até 15/12/2026'},
    {id: 'refIbs', r: 'IBS de referência', t: 'pct', p: 0.187, d: 'Resolução CGIBS nº 14/2026'}
  ];

  /* ---------- tradução de resultados dos motores ---------- */
  const tabMem = mem => ({titulo: 'Memória de cálculo', memoria: mem});
  const kp = (r, v, d, destaque) => ({r, v, d, destaque});

  /* =========================================================== */
  const GRUPOS = {
    folha: {titulo: 'Folha e trabalhista', desc: 'Tabelas de 2026: INSS até o teto de R$ 8.475,55, IRRF com a redução da Lei 15.270/2025 e salário mínimo de R$ 1.621.'},
    empresa: {titulo: 'Empresa: Simples, MEI, preço e reforma', desc: 'Apuração do Simples, formação de preço de 2026 a 2033, CBS/IBS/IS, MEI e comparativos de contratação.'},
    financas: {titulo: 'Finanças pessoais', desc: 'Renda fixa com IR regressivo, financiamentos, juros e planejamento da aposentadoria.'}
  };

  const F = [];   // definições

  /* ====================== FOLHA ====================== */
  F.push({id: 'liquido', g: 'folha', titulo: 'Salário líquido', resumo: 'Do bruto ao líquido: INSS, IRRF, horas extras, comissões com DSR, adicionais e FGTS.',
    campos: [
      {id: 'salario', r: 'Salário base', t: 'moeda', p: 3000},
      {id: 'dependentes', r: 'Dependentes para IR', t: 'int', p: 0},
      {id: 'horasExtras50', r: 'Horas extras a 50%', t: 'num', p: 0},
      {id: 'horasExtras100', r: 'Horas extras a 100%', t: 'num', p: 0},
      {id: 'comissoes', r: 'Comissões do mês', t: 'moeda', p: 0},
      {id: 'diasUteis', r: 'Dias úteis do mês', t: 'int', p: 25, d: 'Para o DSR sobre horas extras e comissões'},
      {id: 'domingosFeriados', r: 'Domingos e feriados', t: 'int', p: 5},
      {id: 'insalubridade', r: 'Insalubridade', t: 'sel', p: '0', o: [['0', 'Não'], ['0.1', 'Grau mínimo (10%)'], ['0.2', 'Grau médio (20%)'], ['0.4', 'Grau máximo (40%)']]},
      {id: 'periculosidade', r: 'Periculosidade (30%)', t: 'chk', p: false},
      {id: 'valeTransporte', r: 'Custo mensal do vale-transporte', t: 'moeda', p: 0, d: 'Desconto de até 6% do salário'},
      {id: 'pensao', r: 'Pensão alimentícia', t: 'moeda', p: 0},
      {id: 'outrosProventos', r: 'Outros proventos tributáveis', t: 'moeda', p: 0},
      {id: 'outrosDescontos', r: 'Outros descontos', t: 'moeda', p: 0},
      {id: 'aprendiz', r: 'Jovem aprendiz (FGTS de 2%)', t: 'chk', p: false}
    ],
    calcular: v => {
      const r = TR.salarioLiquido(v);
      return {kpis: [kp('Salário líquido', brl(r.liquido), 'a receber no mês', true), kp('Salário bruto', brl(r.bruto)), kp('INSS', brl(r.inss.valor), pct(r.inss.efetiva) + ' efetivo'), kp('IRRF', brl(r.irrf.imposto), r.irrf.reducao ? 'com redução de ' + brl(r.irrf.reducao) : ''), kp('FGTS (pago pela empresa)', brl(r.fgts))],
        blocos: [tabMem(r.memoria)]};
    }});

  F.push({id: 'bruto', g: 'folha', titulo: 'Salário bruto a partir do líquido', resumo: 'Informe o líquido desejado e veja o bruto necessário, os descontos e o custo para a empresa.',
    campos: [
      {id: 'liquido', r: 'Salário líquido desejado', t: 'moeda', p: 4000},
      {id: 'dependentes', r: 'Dependentes para IR', t: 'int', p: 0},
      {id: 'valeTransporte', r: 'Custo mensal do vale-transporte', t: 'moeda', p: 0},
      {id: 'pensao', r: 'Pensão alimentícia', t: 'moeda', p: 0},
      {id: 'regime', r: 'Regime da empresa', t: 'sel', p: 'presumido', o: REGIMES_EMP}
    ],
    calcular: v => {
      const r = TR.brutoDoLiquido(v);
      const c = TR.custoEmpregado({salario: r.salarioNecessario, regime: v.regime});
      return {kpis: [kp('Salário bruto necessário', brl(r.salarioNecessario), 'para receber ' + brl(v.liquido), true), kp('INSS', brl(r.inss.valor)), kp('IRRF', brl(r.irrf.imposto)), kp('Custo mensal para a empresa', brl(c.total), num(c.fator, 2) + '× o salário')],
        blocos: [tabMem(r.memoria)]};
    }});

  F.push({id: 'custo', g: 'folha', titulo: 'Custo do empregado para a empresa', resumo: 'Salário, provisões de 13º e férias, FGTS, INSS patronal por regime e benefícios.',
    campos: [
      {id: 'salario', r: 'Salário', t: 'moeda', p: 3000},
      {id: 'regime', r: 'Regime da empresa', t: 'sel', p: 'presumido', o: REGIMES_EMP},
      {id: 'rat', r: 'RAT × FAP', t: 'pct', p: 0.02, d: '1% a 3% conforme o risco, ajustado pelo FAP', se: v => v.regime === 'presumido' || v.regime === 'real' || v.regime === 'simplesIV'},
      {id: 'terceiros', r: 'Terceiros (Sistema S, salário-educação)', t: 'pct', p: 0.058, d: 'Conforme o FPAS da atividade', se: v => v.regime === 'presumido' || v.regime === 'real'},
      {id: 'valeTransporte', r: 'Custo do vale-transporte', t: 'moeda', p: 0},
      {id: 'valeRefeicao', r: 'Vale-refeição/alimentação', t: 'moeda', p: 0},
      {id: 'planoSaude', r: 'Plano de saúde', t: 'moeda', p: 0},
      {id: 'outrosBeneficios', r: 'Outros benefícios', t: 'moeda', p: 0},
      {id: 'provisaoMulta', r: 'Provisionar a multa de 40% do FGTS', t: 'chk', p: false},
      {id: 'aprendiz', r: 'Jovem aprendiz (FGTS de 2%)', t: 'chk', p: false}
    ],
    calcular: v => {
      const r = TR.custoEmpregado(v);
      return {kpis: [kp('Custo mensal', brl(r.total), num(r.fator, 2) + '× o salário', true), kp('Custo anual', brl(r.anual)), kp('FGTS no mês', brl(r.fgts)), kp('INSS patronal e terceiros', brl(r.inssPatronal), r.encargos.total ? pct(r.encargos.total) : 'dentro do DAS')],
        blocos: [tabMem(r.memoria)]};
    }});

  F.push({id: 'decimo', g: 'folha', titulo: '13º salário', resumo: '1ª e 2ª parcelas com INSS e IRRF (com a redução até R$ 5 mil), prazos e custo para a empresa.',
    campos: [
      {id: 'salario', r: 'Salário', t: 'moeda', p: 3000},
      {id: 'mediaVariaveis', r: 'Média de horas extras e comissões', t: 'moeda', p: 0},
      {id: 'meses', r: 'Meses trabalhados no ano', t: 'int', p: 12, d: 'Conta o mês com 15 dias ou mais'},
      {id: 'dependentes', r: 'Dependentes para IR', t: 'int', p: 0},
      {id: 'ano', r: 'Ano', t: 'int', p: 2026},
      {id: 'regime', r: 'Regime da empresa', t: 'sel', p: 'presumido', o: REGIMES_EMP}
    ],
    calcular: v => {
      const r = TR.decimoTerceiro(v);
      return {kpis: [kp('1ª parcela', brl(r.primeira), 'até ' + r.prazos.primeira + ', sem descontos', true), kp('2ª parcela', brl(r.segunda), 'até ' + r.prazos.segunda), kp('Total líquido', brl(r.liquidoTotal), 'INSS ' + brl(r.inss) + ' e IRRF ' + brl(r.irrf)), kp('Custo para a empresa', brl(r.custo))],
        avisos: ['IRRF do 13º: tributação exclusiva, com deduções legais (INSS e dependentes). PREMISSA: sem desconto simplificado.'],
        blocos: [tabMem(r.memoria)]};
    }});

  F.push({id: 'ferias', g: 'folha', titulo: 'Férias', resumo: 'Férias com 1/3, venda de até 10 dias, adiantamento do 13º, prazo de pagamento e custo para a empresa.',
    campos: [
      {id: 'salario', r: 'Salário', t: 'moeda', p: 3000},
      {id: 'mediaVariaveis', r: 'Média de horas extras e comissões', t: 'moeda', p: 0},
      {id: 'diasVendidos', r: 'Dias vendidos (abono)', t: 'int', p: 0, d: 'Até 10 dias (1/3 das férias)'},
      {id: 'inicio', r: 'Início das férias', t: 'data', p: ''},
      {id: 'adiantar13', r: 'Adiantar a 1ª parcela do 13º', t: 'chk', p: false},
      {id: 'dependentes', r: 'Dependentes para IR', t: 'int', p: 0},
      {id: 'regime', r: 'Regime da empresa', t: 'sel', p: 'presumido', o: REGIMES_EMP}
    ],
    calcular: v => {
      const r = TR.ferias(v);
      return {kpis: [kp('Líquido a receber', brl(r.liquido), r.prazoPagamento ? 'pagar até ' + dataBR(r.prazoPagamento) : 'até 2 dias antes do início', true), kp('Férias + 1/3', brl(r.ferias + r.terco)), kp('Abono pecuniário + 1/3', brl(r.abono), 'sem INSS e sem IRRF'), kp('Custo para a empresa', brl(r.custo))],
        blocos: [tabMem(r.memoria)]};
    }});

  const camposRescisao = (fixo) => [
    {id: 'salario', r: 'Último salário', t: 'moeda', p: 3000},
    {id: 'mediaVariaveis', r: 'Média de variáveis (horas extras, comissões)', t: 'moeda', p: 0},
    {id: 'admissao', r: 'Data de admissão', t: 'data', p: '2023-03-10'},
    {id: 'desligamento', r: 'Data do desligamento', t: 'data', p: hoje()},
    fixo ? null : {id: 'motivo', r: 'Motivo', t: 'sel', p: 'semJustaCausa', o: Object.entries(TR.MOTIVOS)},
    {id: 'aviso', r: 'Aviso prévio', t: 'sel', p: fixo ? 'trabalhado' : 'indenizado', o: fixo ? [['trabalhado', 'Cumprido (trabalhado)'], ['dispensado', 'Dispensado pela empresa'], ['naoCumprido', 'Não cumprido (desconta 30 dias)']] : [['indenizado', 'Indenizado'], ['trabalhado', 'Trabalhado']],
      se: v => fixo || ['semJustaCausa', 'rescisaoIndireta', 'acordo'].includes(v.motivo)},
    {id: 'feriasVencidas', r: 'Férias vencidas não gozadas (períodos)', t: 'int', p: 0},
    {id: 'feriasEmDobro', r: 'Férias vencidas fora do prazo (em dobro)', t: 'chk', p: false, se: v => v.feriasVencidas > 0},
    {id: 'saldoFgts', r: 'Saldo atual do FGTS', t: 'moeda', p: 0, d: 'Para a multa; veja no app FGTS'},
    {id: 'fimContratoPrevisto', r: 'Fim previsto do contrato', t: 'data', p: '', se: v => v.motivo === 'antecipadaEmpregador'},
    {id: 'dependentes', r: 'Dependentes para IR', t: 'int', p: 0}
  ].filter(Boolean);
  const calcRescisao = fixo => v => {
    const r = TR.rescisao(fixo ? Object.assign({}, v, {motivo: 'pedidoDemissao'}) : v);
    const s = n => n ? 'sim' : 'não';
    return {
      kpis: [kp('Líquido da rescisão', brl(r.liquido), 'pagar até ' + dataBR(r.prazoPagamento), true), kp('Verbas brutas', brl(r.bruto), 'descontos ' + brl(r.totalDescontos)),
        kp('Multa do FGTS', brl(r.fgts.multa), r.fgts.multaPercentual ? pct(r.fgts.multaPercentual, 0) + ' do saldo' : 'não há multa'),
        kp('Saque do FGTS', brl(r.fgts.saque), r.fgts.saque ? 'saldo estimado ' + brl(r.fgts.saldoEstimado) : 'sem saque neste motivo')],
      avisos: [r.nomeMotivo + '. Tempo de casa: ' + r.anosCompletos + ' ano(s); aviso prévio de ' + r.avisoDias + ' dias (Lei 12.506/2011)' + (r.avisoIndenizadoDias ? ', ' + r.avisoIndenizadoDias + ' indenizados; projeção até ' + dataBR(r.projecao) : '') + '.',
        r.seguroDesemprego ? 'Tem direito a pedir seguro-desemprego, se cumprir os requisitos de tempo (Lei 7.998/1990).' : 'Este motivo não dá direito a seguro-desemprego.'],
      blocos: [
        {titulo: 'Verbas', tabela: {cab: ['Verba', 'Valor', 'INSS', 'IRRF', 'FGTS', 'Fundamento'], num: [1], linhas: r.verbas.map(x => [x.nome, brl(x.valor), s(x.inss), s(x.ir), s(x.fgts), x.fund])}},
        {titulo: 'Descontos', tabela: {cab: ['Desconto', 'Valor', 'Fundamento'], num: [1], linhas: r.descontos.length ? r.descontos.map(x => [x.nome, brl(x.valor), x.fund]) : [['Nenhum', brl(0), '']]}},
        {titulo: 'FGTS', tabela: {cab: ['Item', 'Valor'], num: [1], linhas: [['Depósito sobre as verbas da rescisão (8%)', brl(r.fgts.depositoRescisao)], ['Saldo estimado após o depósito', brl(r.fgts.saldoEstimado)], ['Multa rescisória', brl(r.fgts.multa)], ['Valor que pode sacar', brl(r.fgts.saque)]]}}
      ]};
  };
  F.push({id: 'rescisao', g: 'folha', titulo: 'Rescisão trabalhista', resumo: 'Todas as verbas por motivo: aviso proporcional, 13º, férias, multa e saque do FGTS, INSS e IRRF.', campos: camposRescisao(false), calcular: calcRescisao(false)});
  F.push({id: 'rescisaoPedido', g: 'folha', titulo: 'Rescisão por pedido de demissão', resumo: 'Saldo de salário, 13º e férias proporcionais com 1/3, e o desconto do aviso não cumprido.', campos: camposRescisao(true), calcular: calcRescisao(true)});

  F.push({id: 'jornada', g: 'folha', titulo: 'Impacto do fim da escala 6x1', resumo: 'Quanto custam as jornadas de 42 h e 40 h sem corte de salário: hora extra, contratação ou reorganização.',
    campos: [
      {id: 'salario', r: 'Salário médio', t: 'moeda', p: 2500},
      {id: 'empregados', r: 'Número de empregados', t: 'int', p: 10},
      {id: 'jornadaAtual', r: 'Jornada atual (h/semana)', t: 'int', p: 44},
      {id: 'novaJornada', r: 'Nova jornada', t: 'sel', p: '42', o: [['42', '42 h (desde 15/12/2026)'], ['40', '40 h (desde 16/12/2027)']]},
      {id: 'regime', r: 'Regime da empresa', t: 'sel', p: 'presumido', o: REGIMES_EMP},
      {id: 'contratarSalario', r: 'Salário de quem seria contratado', t: 'moeda', p: 0, d: 'Vazio: o mesmo salário médio'}
    ],
    calcular: v => {
      const r = TR.impactoJornada(Object.assign({}, v, {novaJornada: +v.novaJornada}));
      const melhor = r.custoHoraExtra <= r.custoContratar ? 'hora extra' : 'contratar';
      return {kpis: [kp('Hora de trabalho', brl(r.horaNova), '+' + pct(r.aumentoHora) + ' sobre ' + brl(r.horaAtual), true), kp('Horas a repor por mês', num(r.horasPerdidasMes, 0) + ' h', num(r.pessoasEquivalentes, 2) + ' pessoa(s) equivalente(s)'),
        kp('Opção A: hora extra', brl(r.custoHoraExtra), 'por mês, com DSR e encargos'), kp('Opção B: contratar', brl(r.custoContratar), r.contratacoes + ' contratação(ões)')],
        avisos: ['EC 141/2026: jornada máxima de 42 h e escala 5x2 a partir de 15/12/2026; 40 h a partir de 16/12/2027, sem redução de salário.',
          'Opção C, reorganizar a equipe (rodízio, horários, produtividade), não tem custo direto; com ' + num(r.pessoasEquivalentes, 2) + ' pessoa(s) equivalente(s), a ' + melhor + ' sai mais barata entre A e B.',
          'Hora extra habitual pode ser incorporada à remuneração e limita-se a 2 horas por dia (CLT, art. 59).'],
        blocos: [tabMem(r.memoria)]};
    }});

  F.push({id: 'escala', g: 'folha', titulo: 'Planejador de escala 5x2', resumo: 'Monte a escala com duas folgas por semana, rodízio de domingos e cobertura mínima por dia.',
    campos: [
      {id: 'empregados', r: 'Número de empregados', t: 'int', p: 6},
      {id: 'diasAbertos', r: 'Dias de funcionamento', t: 'multi', p: ['1', '2', '3', '4', '5', '6'], o: [['0', 'Dom'], ['1', 'Seg'], ['2', 'Ter'], ['3', 'Qua'], ['4', 'Qui'], ['5', 'Sex'], ['6', 'Sáb']]},
      {id: 'minimoPorDia', r: 'Mínimo de pessoas por dia', t: 'int', p: 4},
      {id: 'jornadaSemanal', r: 'Jornada semanal', t: 'sel', p: '42', o: [['42', '42 h'], ['40', '40 h']]},
      {id: 'domingoFolgaACada', r: 'Folga no domingo a cada (semanas)', t: 'int', p: 3, d: 'Comércio: ao menos 1 domingo a cada 3 semanas (Lei 10.101/2000, art. 6º)', se: v => (v.diasAbertos || []).includes('0')},
      {id: 'semanas', r: 'Semanas na escala', t: 'int', p: 4}
    ],
    calcular: v => {
      const r = TR.escala5x2(Object.assign({}, v, {jornadaSemanal: +v.jornadaSemanal, diasAbertos: (v.diasAbertos || []).map(Number)}));
      const hd = r.horasDia, h = Math.floor(hd), m = Math.round((hd - h) * 60);
      const blocos = r.grade.map(g => ({titulo: 'Semana ' + g.semana, tabela: {cab: ['Empregado'].concat(r.dias), centro: true,
        linhas: g.linhas.map(l => ['Pessoa ' + l.empregado].concat(l.dias.map((t, d) => r.abertos.includes(d) ? (t ? 'Trabalha' : 'Folga') : 'Fechado')))
          .concat([['Na loja'].concat(g.cobertura.map((n, d) => r.abertos.includes(d) ? String(n) : '—'))])}}));
      return {kpis: [kp('Jornada diária', h + 'h' + (m ? String(m).padStart(2, '0') : ''), '5 dias por semana', true), kp('Intervalo mínimo', r.intervalo >= 1 ? '1 hora' : r.intervalo ? '15 minutos' : 'não obrigatório', 'CLT, art. 71'),
        kp('Dias sem cobertura mínima', String(r.faltas.length), r.faltas.length ? 'veja os avisos' : 'cobertura atendida')],
        avisos: [r.sugestao].concat(r.faltas.slice(0, 8)), blocos};
    }});

  /* ====================== EMPRESA ====================== */
  F.push({id: 'apuracaoSimples', g: 'empresa', titulo: 'Apuração do Simples Nacional', resumo: 'DAS do mês com segregação por anexo, ICMS-ST, monofásico, ISS retido, exportação, sublimite e Fator R; tabelas da reforma em 2027 e 2028.',
    campos: [
      {id: 'ano', r: 'Ano', t: 'sel', p: '2026', o: SN_ANOS},
      {id: 'rbt12', r: 'Receita dos últimos 12 meses (RBT12)', t: 'moeda', p: 600000},
      {id: 'folha12', r: 'Folha dos últimos 12 meses (Fator R)', t: 'moeda', p: 0, d: 'Salários, pró-labore e encargos'},
      {id: 'receitas', r: 'Receitas do mês', t: 'lista', p: [{anexo: 'comercio', valor: 50000}], campos: [
        {id: 'anexo', r: 'Atividade', t: 'sel', p: 'comercio', o: Object.entries(EM.ANEXOS)},
        {id: 'valor', r: 'Valor', t: 'moeda', p: 0},
        {id: 'st', r: 'ICMS-ST', t: 'chk', p: false}, {id: 'monofasico', r: 'PIS/COFINS monofásico', t: 'chk', p: false},
        {id: 'issRetido', r: 'ISS retido', t: 'chk', p: false}, {id: 'exportacao', r: 'Exportação', t: 'chk', p: false}]}
    ],
    calcular: v => {
      const r = EM.apuracaoSimples(Object.assign({}, v, {ano: +v.ano}));
      if (r.erro) return {erro: r.erro};
      return {kpis: [kp('DAS do mês', brl(r.total), 'vence no dia 20 do mês seguinte', true), kp('RBT12', brl(r.rbt12), r.acimaSublimite ? 'acima do sublimite de R$ 3,6 mi' : ''), kp('Fator R', pct(r.fatorR), r.fatorR >= 0.28 ? 'Anexo III para atividades do Fator R' : 'Anexo V para atividades do Fator R')],
        avisos: r.acimaSublimite ? ['RBT12 acima de R$ 3,6 milhões: ICMS e ISS saem do DAS e são apurados como nas demais empresas (LC 123/2006, arts. 19 e 20).'] : [],
        blocos: [
          {titulo: 'Por receita', tabela: {cab: ['Atividade', 'Receita', 'Faixa', 'Alíq. efetiva', 'Excluídos', 'DAS'], num: [1, 3, 5], linhas: r.linhas.map(l => [l.anexo + (l.nota ? ' — ' + l.nota : ''), brl(l.valor), l.faixa + 'ª', pct(l.efetiva), l.exclusoes.join(', ') || '—', brl(l.das)])}},
          {titulo: 'Por tributo', tabela: {cab: ['Tributo', 'Valor'], num: [1], linhas: r.porTributo.map(t => [t.tributo, brl(t.valor)])}},
          tabMem(r.memoria)]};
    }});

  F.push({id: 'fatorR', g: 'empresa', titulo: 'Fator R (Anexo III ou V)', resumo: 'Em qual anexo a empresa paga, o DAS nos dois e quanto de pró-labore falta para chegar a 28%, com INSS e IR do sócio.',
    campos: [
      {id: 'ano', r: 'Ano', t: 'sel', p: '2026', o: SN_ANOS},
      {id: 'receitaMensal', r: 'Receita média mensal', t: 'moeda', p: 50000},
      {id: 'folha12', r: 'Folha dos últimos 12 meses', t: 'moeda', p: 120000, d: 'Salários, pró-labore, 13º, férias e FGTS'},
      {id: 'proLaboreAtual', r: 'Pró-labore atual do sócio', t: 'moeda', p: 3000}
    ],
    calcular: v => {
      const r = EM.fatorR(Object.assign({}, v, {ano: +v.ano}));
      return {kpis: [kp('Fator R', pct(r.fatorR), r.anexo, true), kp('DAS no Anexo III', brl(r.das3)), kp('DAS no Anexo V', brl(r.das5)),
        r.faltaMes ? kp('Pró-labore a mais por mês', brl(r.faltaMes), r.vale ? 'vale a pena: ganho de ' + brl(r.economiaMes) + '/mês' : 'não compensa: custo maior que a economia') : kp('Situação', 'Já no Anexo III', 'folha de 28% ou mais')],
        avisos: [r.regra2027], blocos: [tabMem(r.memoria)]};
    }});

  F.push({id: 'preco', g: 'empresa', titulo: 'Preço de venda (2026 a 2033)', resumo: 'Markup divisor no Simples, Simples Híbrido, Presumido e Real, com créditos, CBS/IBS por fora e a transição ano a ano.',
    campos: [
      {id: 'regime', r: 'Regime', t: 'sel', p: 'simples', o: [['simples', 'Simples Nacional'], ['hibrido', 'Simples Híbrido (CBS/IBS por fora, 2027+)'], ['presumido', 'Lucro Presumido'], ['real', 'Lucro Real']]},
      {id: 'ano', r: 'Ano', t: 'sel', p: '2026', o: ANOS},
      {id: 'atividade', r: 'Atividade', t: 'sel', p: 'comercio', o: [['comercio', 'Comércio'], ['industria', 'Indústria'], ['servicos', 'Serviços']]},
      {id: 'custo', r: 'Custo de compra (valor pago, por unidade)', t: 'moeda', p: 100},
      {id: 'rbt12', r: 'RBT12', t: 'moeda', p: 600000, se: v => v.regime === 'simples' || v.regime === 'hibrido'},
      {id: 'anexo', r: 'Anexo do serviço', t: 'sel', p: 'servicos', o: [['servicos', 'Anexo III'], ['servicos4', 'Anexo IV'], ['servicos5', 'Anexo V']], se: v => v.atividade === 'servicos' && (v.regime === 'simples' || v.regime === 'hibrido')},
      {id: 'icmsVenda', r: 'ICMS na venda', t: 'pct', p: 0.18, se: v => v.atividade !== 'servicos' && (v.regime === 'presumido' || v.regime === 'real')},
      {id: 'icmsCompra', r: 'ICMS na compra (crédito)', t: 'pct', p: 0.12, se: v => v.atividade !== 'servicos' && (v.regime === 'presumido' || v.regime === 'real')},
      {id: 'issVenda', r: 'ISS', t: 'pct', p: 0.05, se: v => v.atividade === 'servicos' && (v.regime === 'presumido' || v.regime === 'real')},
      {id: 'despesasFixas', r: 'Despesas fixas (% do preço)', t: 'pct', p: 0.10},
      {id: 'comissao', r: 'Comissão', t: 'pct', p: 0.03},
      {id: 'frete', r: 'Frete', t: 'pct', p: 0},
      {id: 'outras', r: 'Outras despesas variáveis', t: 'pct', p: 0, d: 'Taxa de cartão, marketplace etc.'},
      {id: 'margem', r: 'Margem de lucro líquido desejada', t: 'pct', p: 0.10},
      {id: 'creditoCbsIbsCompra', r: 'Fornecedor do regime regular (crédito de CBS/IBS)', t: 'chk', p: true, se: v => v.regime !== 'simples' && +v.ano >= 2027},
      {id: 'reducao', r: 'Redução de CBS/IBS do produto', t: 'sel', p: '0', o: REDUCOES, se: v => +v.ano >= 2027 && v.regime !== 'simples'},
      {id: 'adicionalIrpj', r: 'Lucro acima de R$ 20 mil/mês (adicional de IRPJ)', t: 'chk', p: false, se: v => v.regime === 'presumido' || v.regime === 'real'},
      {id: 'acimaLimitePresumido', r: 'Receita acima de R$ 5 mi/ano (acréscimo LC 224/239)', t: 'chk', p: false, se: v => v.regime === 'presumido'}
    ].concat(CAMPOS_REF.map(c => Object.assign({}, c, {se: v => +v.ano >= 2027}))),
    calcular: v => {
      const e = Object.assign({}, v, {ano: +v.ano, reducao: +v.reducao, referencia: ref(v)});
      const r = EM.precoVenda(e);
      if (r.erro) return {erro: r.erro};
      const anos = EM.precoVendaAnos(e);
      return {kpis: [kp('Preço de venda', brl(r.preco), r.cbsIbs ? 'sem CBS/IBS; nota: ' + brl(r.precoNota) : 'preço ao cliente', true), kp('Markup', num(r.markup, 4) + '×', 'sobre o custo líquido'), kp('Custo líquido de créditos', brl(r.custoLiquido), r.credito ? 'créditos de ' + brl(r.credito) : 'sem créditos')],
        blocos: [
          {titulo: 'Composição do preço', tabela: {cab: ['Item', '% do preço', 'Valor'], num: [1, 2], linhas: r.composicao.map(x => [x.item, pct(x.percentual), brl(x.valor)]).concat([['Custo líquido', pct(r.custoLiquido / r.preco), brl(r.custoLiquido)]])}},
          {titulo: 'Mesmo produto de 2026 a 2033', tabela: {cab: ['Ano', 'Preço', 'CBS/IBS na nota', 'Total ao cliente'], num: [1, 2, 3], linhas: anos.map(a => [String(a.ano), a.erro ? '—' : brl(a.preco), a.erro ? '—' : brl(a.cbsIbs), a.erro ? a.erro : brl(a.precoNota)])}},
          tabMem(r.memoria)]};
    }});

  F.push({id: 'apuracaoReforma', g: 'empresa', titulo: 'Apuração de CBS, IBS e IS', resumo: 'Débito e crédito pela LC 214/2025, com reduções de 30%, 60% e 100%, saldo credor e Imposto Seletivo.',
    campos: [
      {id: 'ano', r: 'Ano', t: 'sel', p: '2027', o: ANOS}
    ].concat(CAMPOS_REF).concat([
      {id: 'vendas', r: 'Vendas (valor sem CBS/IBS)', t: 'lista', p: [{valor: 100000, reducao: '0'}], campos: [{id: 'valor', r: 'Valor', t: 'moeda', p: 0}, {id: 'reducao', r: 'Redução', t: 'sel', p: '0', o: REDUCOES}]},
      {id: 'compras', r: 'Compras (valor sem CBS/IBS)', t: 'lista', p: [{valor: 40000, reducao: '0', creditavel: true}], campos: [{id: 'valor', r: 'Valor', t: 'moeda', p: 0}, {id: 'reducao', r: 'Redução', t: 'sel', p: '0', o: REDUCOES}, {id: 'creditavel', r: 'Dá crédito', t: 'chk', p: true}]},
      {id: 'seletivo', r: 'Produtos com Imposto Seletivo', t: 'lista', p: [], campos: [{id: 'valor', r: 'Base', t: 'moeda', p: 0}, {id: 'aliquota', r: 'Alíquota', t: 'pct', p: 0}]},
      {id: 'saldoCredorCbs', r: 'Saldo credor anterior de CBS', t: 'moeda', p: 0},
      {id: 'saldoCredorIbs', r: 'Saldo credor anterior de IBS', t: 'moeda', p: 0}]),
    calcular: v => {
      const r = EM.apuracaoReforma(Object.assign({}, v, {ano: +v.ano, referencia: ref(v)}));
      const s = x => x >= 0 ? brl(x) + ' a pagar' : brl(-x) + ' de saldo credor';
      return {kpis: [kp('Total a pagar', brl(r.aPagar), r.teste ? 'ano de teste: compensado com PIS/COFINS' : 'CBS + IBS + IS', true), kp('CBS', s(r.cbs.saldo), 'débito ' + brl(r.cbs.debito) + ' − crédito ' + brl(r.cbs.credito)), kp('IBS', s(r.ibs.saldo), 'débito ' + brl(r.ibs.debito) + ' − crédito ' + brl(r.ibs.credito)), kp('Imposto Seletivo', brl(r.seletivo), 'sem crédito')],
        avisos: ['Crédito financeiro: só gera crédito a compra com CBS/IBS extintos (pagos pelo fornecedor ou recolhidos no split payment), conforme o art. 47 da LC 214/2025.'],
        blocos: [tabMem(r.memoria)]};
    }});

  F.push({id: 'custoNfe', g: 'empresa', titulo: 'Custo de compra na reforma (XML da NF-e)', resumo: 'Envie o XML da nota de compra e veja, produto a produto, o custo de hoje e o de cada ano até 2033.',
    campos: [
      {id: 'xml', r: 'XML da NF-e de compra', t: 'arquivo', p: '', d: 'O arquivo é lido no seu navegador e não é enviado a lugar nenhum'},
      {id: 'regimeComprador', r: 'Regime da sua empresa', t: 'sel', p: 'presumido', o: [['presumido', 'Lucro Presumido'], ['real', 'Lucro Real'], ['simples', 'Simples Nacional'], ['hibrido', 'Simples Híbrido']]},
      {id: 'revenda', r: 'Compra para revenda ou insumo (gera crédito)', t: 'chk', p: true},
      {id: 'ipiZerado', r: 'IPI zerado a partir de 2027', t: 'chk', p: true}
    ].concat(CAMPOS_REF),
    calcular: v => {
      if (!v.xml) return {vazio: 'Escolha o XML de uma NF-e de compra para ver os custos.'};
      const r = EM.custoCompraNfe(Object.assign({}, v, {referencia: ref(v)}));
      const anos = r.totalPorAno.map(a => String(a.ano));
      return {kpis: [kp('Custo hoje (2026)', brl(r.totalPorAno[0].custo), r.itens.length + ' item(ns) da nota ' + esc(r.nota.numero), true), kp('Custo em 2027', brl(r.totalPorAno[1].custo)), kp('Custo em 2033', brl(r.totalPorAno[r.totalPorAno.length - 1].custo))],
        avisos: ['Emitente: ' + r.nota.emitente + ', emissão ' + dataBR(r.nota.emissao) + '.'].concat(r.premissas.map(p => 'PREMISSA: ' + p)),
        blocos: [{titulo: 'Custo por produto (já descontados os créditos)', tabela: {cab: ['Produto', 'Qtd.'].concat(anos), num: anos.map((_, i) => i + 2),
          linhas: r.itens.map(it => [it.descricao + (it.ncm ? ' (NCM ' + it.ncm + ')' : ''), num(it.quantidade, 3) + ' ' + (it.unidade || '')].concat(it.porAno.map(a => brl(a.custo))))
            .concat([['Total', ''].concat(r.totalPorAno.map(a => brl(a.custo)))])}}]};
    }});

  F.push({id: 'mei', g: 'empresa', titulo: 'Excesso de faturamento do MEI', resumo: 'Passou do limite? Até 20% ou acima, quando sai do MEI, prazo para comunicar e DAS a pagar; limites de 2027 e 2028.',
    campos: [
      {id: 'ano', r: 'Ano', t: 'sel', p: '2026', o: [['2026', '2026 (limite R$ 81 mil)'], ['2027', '2027 (limite R$ 110 mil)'], ['2028', '2028 (limite R$ 140 mil)']]},
      {id: 'faturamento', r: 'Faturamento no ano', t: 'moeda', p: 90000},
      {id: 'mesesAtividade', r: 'Meses de atividade no ano', t: 'int', p: 12, d: 'Quem abriu no ano tem limite proporcional'},
      {id: 'atividade', r: 'Atividade', t: 'sel', p: 'comercio', o: [['comercio', 'Comércio'], ['industria', 'Indústria'], ['servicos', 'Serviços']]}
    ],
    calcular: v => {
      const r = EM.excessoMei(Object.assign({}, v, {ano: +v.ano}));
      return {kpis: [kp('Situação', r.excesso ? (r.percentualExcesso <= 0.2 ? 'Excesso de até 20%' : 'Excesso acima de 20%') : 'Dentro do limite', r.excesso ? brl(r.excesso) + ' acima' : 'limite ' + brl(r.limite), true), kp('Limite no período', brl(r.limite)), kp('DAS a pagar', brl(r.das)), kp('Comunicar', r.prazoComunicacao || '—', r.desenquadramentoDesde ? 'efeitos desde ' + r.desenquadramentoDesde : '')],
        avisos: [r.situacao, 'Limites do MEI pela LC 238/2026: R$ 81 mil até 2026, R$ 110 mil em 2027 e R$ 140 mil a partir de 2028.'],
        blocos: [tabMem(r.memoria)]};
    }});

  const kpComp = (a, b, nomeB) => [
    kp('Custo anual para a empresa', 'CLT ' + brl(a.custoAnual), nomeB + ' ' + brl(b.custoAnual), true),
    kp('Líquido anual do trabalhador', 'CLT ' + brl(a.liquidoAnual), nomeB + ' ' + brl(b.liquidoAnual)),
    kp('FGTS depositado (CLT)', brl(a.fgtsAnual), 'por ano')];
  F.push({id: 'cltMei', g: 'empresa', titulo: 'Comparativo CLT × MEI', resumo: 'Custo para a empresa e líquido do trabalhador na contratação CLT e como MEI, com os riscos.',
    campos: [
      {id: 'salario', r: 'Salário CLT', t: 'moeda', p: 3000},
      {id: 'valorMei', r: 'Valor mensal pago ao MEI', t: 'moeda', p: 4000},
      {id: 'atividade', r: 'Atividade do MEI', t: 'sel', p: 'servicos', o: [['servicos', 'Serviços (ISS)'], ['comercio', 'Comércio/indústria (ICMS)'], ['ambos', 'Os dois']]},
      {id: 'art18B', r: 'Serviço de hidráulica, elétrica, pintura, alvenaria, carpintaria ou reparo de veículos', t: 'chk', p: false, d: 'A contratante paga 20% de CPP (LC 123/2006, art. 18-B)'},
      {id: 'regime', r: 'Regime da contratante', t: 'sel', p: 'presumido', o: REGIMES_EMP},
      {id: 'ano', r: 'Ano', t: 'sel', p: '2026', o: [['2026', '2026'], ['2027', '2027'], ['2028', '2028']]}
    ],
    calcular: v => {
      const r = EM.cltXmei(Object.assign({}, v, {ano: +v.ano}));
      return {kpis: kpComp(r.clt, r.mei, 'MEI').concat([kp('DAS-MEI', brl(r.mei.das), 'por mês')]),
        avisos: (r.acimaLimite ? ['O valor anual (' + brl(+v.valorMei * 12) + ') passa do limite do MEI de ' + brl(r.limite) + ': não cabe como MEI.'] : []).concat(r.riscos)};
    }});
  F.push({id: 'cltPj', g: 'empresa', titulo: 'Comparativo CLT × PJ (Simples)', resumo: 'Custo para a empresa e líquido do trabalhador na CLT e como PJ no Simples (Anexos III, IV e V).',
    campos: [
      {id: 'salario', r: 'Salário CLT', t: 'moeda', p: 8000},
      {id: 'valorPj', r: 'Valor mensal pago à PJ', t: 'moeda', p: 10000},
      {id: 'anexo', r: 'Anexo da PJ', t: 'sel', p: 'servicos5', o: [['servicos5', 'Anexo III ou V (Fator R)'], ['servicos', 'Anexo III'], ['servicos4', 'Anexo IV']]},
      {id: 'proLabore', r: 'Pró-labore do sócio', t: 'moeda', p: 2800, d: '28% do faturamento leva ao Anexo III'},
      {id: 'contador', r: 'Contabilidade e taxas por mês', t: 'moeda', p: 300},
      {id: 'regime', r: 'Regime da contratante', t: 'sel', p: 'presumido', o: REGIMES_EMP},
      {id: 'ano', r: 'Ano', t: 'sel', p: '2026', o: SN_ANOS}
    ],
    calcular: v => {
      const r = EM.cltXpj(Object.assign({}, v, {ano: +v.ano}));
      return {kpis: kpComp(r.clt, r.pj, 'PJ').concat([kp('Simples da PJ', r.pj.anexo, 'efetiva ' + pct(r.pj.efetiva) + '; Fator R ' + pct(r.pj.fatorR))]),
        blocos: [{titulo: 'Contas da PJ por mês', tabela: {cab: ['Item', 'Valor'], num: [1], linhas: [['Faturamento', brl(+v.valorPj)], ['(−) DAS', brl(r.pj.das)], ['(−) CPP do Anexo IV', brl(r.pj.cppAnexoIV)], ['(−) INSS do pró-labore (11%)', brl(r.pj.inssProLabore)], ['(−) IRRF do pró-labore', brl(r.pj.irrfProLabore)], ['(−) Contabilidade e taxas', brl(r.pj.contador)], ['Líquido do sócio (pró-labore + lucro)', brl(r.pj.liquidoMensal)]]}}],
        avisos: r.riscos};
    }});

  F.push({id: 'ganhoPj', g: 'empresa', titulo: 'Ganho de capital PJ', resumo: 'Venda de bem do imobilizado com depreciação, IRPJ, adicional e CSLL no Presumido ou no Real.',
    campos: [
      {id: 'valorVenda', r: 'Valor de venda', t: 'moeda', p: 150000},
      {id: 'custoAquisicao', r: 'Custo de aquisição', t: 'moeda', p: 200000},
      {id: 'depreciacaoAcumulada', r: 'Depreciação acumulada', t: 'moeda', p: 120000},
      {id: 'regime', r: 'Regime', t: 'sel', p: 'presumido', o: [['presumido', 'Lucro Presumido'], ['real', 'Lucro Real']]},
      {id: 'baseTrimestreSemGanho', r: 'Base do IRPJ do trimestre sem o ganho', t: 'moeda', p: 40000, d: 'Lucro presumido ou real do trimestre, para o adicional'},
      {id: 'prejuizoCompensavel', r: 'Prejuízo fiscal a compensar', t: 'moeda', p: 0, se: v => v.regime === 'real'}
    ],
    calcular: v => {
      const r = EM.ganhoCapitalPj(v);
      return {kpis: [kp(r.perda ? 'Perda de capital' : 'Ganho de capital', brl(r.ganho), 'valor contábil ' + brl(r.valorContabil), true), kp('IRPJ', brl(r.irpj)), kp('CSLL', brl(r.csll)), kp('Líquido da venda', brl(r.liquidoVenda))],
        avisos: [r.aviso], blocos: [tabMem(r.memoria)]};
    }});

  F.push({id: 'cnpjPf', g: 'empresa', titulo: 'CNPJ da pessoa física (2027)', resumo: 'Autônomo, motorista, produtor rural, transportador ou quem aluga ou vende imóveis: precisa do CNPJ e de nota a partir de 2027?',
    campos: [
      {id: 'atividade', r: 'Atividade', t: 'sel', p: 'autonomo', o: [['autonomo', 'Autônomo / prestador de serviço / vendedor'], ['motorista', 'Motorista ou entregador (com ou sem aplicativo)'], ['locacao', 'Aluguel de imóveis'], ['vendaImoveis', 'Venda de imóveis'], ['produtorRural', 'Produtor rural'], ['transportador', 'Transportador autônomo de cargas']]},
      {id: 'ano', r: 'Ano', t: 'sel', p: '2027', o: [['2027', '2027'], ['2028', '2028']]},
      {id: 'receitaAnual', r: 'Receita bruta anual da atividade', t: 'moeda', p: 60000},
      {id: 'locacaoAnoAnterior', r: 'Aluguéis recebidos no ano anterior', t: 'moeda', p: 0, se: v => v.atividade === 'locacao'},
      {id: 'imoveisLocadosAnoAnterior', r: 'Imóveis alugados no ano anterior', t: 'int', p: 0, se: v => v.atividade === 'locacao'},
      {id: 'vendasAnoAnterior', r: 'Imóveis vendidos no ano anterior', t: 'int', p: 0, se: v => v.atividade === 'vendaImoveis'},
      {id: 'construidosAnoAnterior', r: 'Imóveis construídos vendidos no ano anterior', t: 'int', p: 0, se: v => v.atividade === 'vendaImoveis'},
      {id: 'mei', r: 'Já é MEI', t: 'chk', p: false},
      {id: 'optanteRegular', r: 'Vai optar pelo regime regular de CBS/IBS', t: 'chk', p: false}
    ],
    calcular: v => {
      const r = EM.cnpjPessoaFisica(Object.assign({}, v, {ano: +v.ano, pf: {locacaoAnoAnterior: v.locacaoAnoAnterior, imoveisLocadosAnoAnterior: v.imoveisLocadosAnoAnterior, vendasAnoAnterior: v.vendasAnoAnterior, construidosAnoAnterior: v.construidosAnoAnterior}}));
      return {kpis: [kp('Precisa de CNPJ em ' + (r.ano || v.ano) + '?', r.precisa ? 'Sim' : 'Não', r.dispensadoAte ? 'dispensado até ' + r.dispensadoAte : '', true), kp('Contribuinte de CBS/IBS', r.contribuinte ? 'Sim' : 'Não'), kp('Limite do nanoempreendedor', r.limiteNano ? brl(r.limiteNano) : '—', '50% do limite do MEI')],
        avisos: [r.resultado].concat(r.motivos.map(m => 'Motivo: ' + m)).concat([r.observacao || '']).filter(Boolean),
        blocos: [{titulo: 'Fundamentos', lista: r.fundamentos}]};
    }});

  /* ====================== FINANÇAS ====================== */
  F.push({id: 'rendaFixa', g: 'financas', titulo: 'Comparativo de renda fixa', resumo: 'CDB, LCI, LCA, CRI, CRA e poupança em pós, pré e IPCA+, com IR regressivo, IOF e líquido no vencimento.',
    campos: [
      {id: 'valor', r: 'Valor aplicado', t: 'moeda', p: 10000},
      {id: 'dias', r: 'Prazo (dias corridos)', t: 'int', p: 365},
      {id: 'tipo', r: 'Rentabilidade', t: 'sel', p: 'pos', o: [['pos', 'Pós-fixado (% do CDI)'], ['pre', 'Pré-fixado'], ['ipca', 'IPCA + taxa']]},
      {id: 'percentualCdi', r: '% do CDI', t: 'pct', p: 1, se: v => v.tipo === 'pos'},
      {id: 'taxaPre', r: 'Taxa pré ao ano', t: 'pct', p: 0.13, se: v => v.tipo === 'pre'},
      {id: 'taxaIpca', r: 'Taxa acima do IPCA ao ano', t: 'pct', p: 0.07, se: v => v.tipo === 'ipca'},
      {id: 'cdi', r: 'CDI ao ano', t: 'pct', p: 0.1365, d: 'Selic de 13,75% desde 04/11/2026', se: v => v.tipo === 'pos'},
      {id: 'ipca', r: 'IPCA projetado ao ano', t: 'pct', p: 0.0463, se: v => v.tipo === 'ipca'},
      {id: 'selic', r: 'Selic ao ano (poupança)', t: 'pct', p: 0.1375},
      {id: 'tr', r: 'TR ao mês (poupança)', t: 'pct', p: 0.0015, d: 'Estimativa; confira a TR do mês no Banco Central'},
      {id: 'produtos', r: 'Produtos', t: 'multi', p: ['cdb', 'lci', 'lca', 'cri', 'cra', 'poupanca'], o: [['cdb', 'CDB'], ['lci', 'LCI'], ['lca', 'LCA'], ['cri', 'CRI'], ['cra', 'CRA'], ['poupanca', 'Poupança']]}
    ],
    calcular: v => {
      const r = FI.rendaFixa(v);
      const top = r.produtos[0];
      return {kpis: [kp('Melhor líquido', top.produto, brl(top.liquido) + ' de rendimento', true), kp('Taxa bruta ao ano', pct(r.taxaBrutaAno)), kp('IR no prazo', pct(r.aliquotaIr, 1), r.aliquotaIof ? 'IOF de ' + pct(r.aliquotaIof, 0) : 'sem IOF (30 dias ou mais)')],
        avisos: [r.nota, 'A MP 1.303/2025 não foi aprovada: em 2026 continuam a tabela regressiva de IR e a isenção de LCI, LCA, CRI e CRA para pessoa física.'],
        blocos: [{titulo: 'Resultado no vencimento', tabela: {cab: ['Produto', 'Rendimento bruto', 'IOF', 'IR', 'Rendimento líquido', 'Valor final', 'Líquido ao ano'], num: [1, 2, 3, 4, 5, 6],
          linhas: r.produtos.map(p => [p.produto, brl(p.bruto), brl(p.iof), brl(p.ir), brl(p.liquido), brl(p.final), pct(p.rentLiquidaAno)])}}]};
    }});

  F.push({id: 'sacPrice', g: 'financas', titulo: 'Empréstimo: SAC × Price', resumo: 'Os dois sistemas lado a lado, com tabela de amortização, juros totais e evolução do saldo devedor.',
    campos: [
      {id: 'valor', r: 'Valor financiado', t: 'moeda', p: 100000},
      {id: 'periodicidade', r: 'Taxa informada', t: 'sel', p: 'mensal', o: [['mensal', 'ao mês'], ['anual', 'ao ano']]},
      {id: 'taxa', r: 'Taxa de juros', t: 'pct', p: 0.01},
      {id: 'meses', r: 'Prazo (meses)', t: 'int', p: 120},
      {id: 'seguroMensal', r: 'Seguro e taxas por mês', t: 'moeda', p: 0}
    ],
    calcular: v => {
      const r = FI.amortizacao(v.periodicidade === 'anual' ? {valor: v.valor, taxaAnual: v.taxa, meses: v.meses, seguroMensal: v.seguroMensal} : {valor: v.valor, taxaMensal: v.taxa, meses: v.meses, seguroMensal: v.seguroMensal});
      const linhas = r.sac.tabela.map((s, i) => [String(s.parcela), brl(s.prestacao), brl(s.saldo), brl(r.price.tabela[i].prestacao), brl(r.price.tabela[i].saldo)]);
      return {kpis: [kp('SAC: 1ª e última parcela', brl(r.sac.primeira), 'até ' + brl(r.sac.ultima), true), kp('Price: parcela fixa', brl(r.price.prestacao)), kp('Juros totais', 'SAC ' + brl(r.sac.juros), 'Price ' + brl(r.price.juros)), kp('O SAC economiza', brl(r.economiaSac), 'em juros')],
        avisos: ['Taxa equivalente: ' + pct(r.taxaMensal, 4) + ' ao mês = ' + pct(r.taxaAnual) + ' ao ano.'],
        blocos: [{titulo: 'Saldo devedor', grafico: {series: [{nome: 'SAC', pontos: r.sac.tabela.map(x => [x.parcela, x.saldo])}, {nome: 'Price', pontos: r.price.tabela.map(x => [x.parcela, x.saldo])}], eixoX: 'parcela'}},
          {titulo: 'Tabela de amortização', recolhida: true, tabela: {cab: ['Parcela', 'SAC: prestação', 'SAC: saldo', 'Price: prestação', 'Price: saldo'], num: [1, 2, 3, 4], linhas}}]};
    }});

  F.push({id: 'juros', g: 'financas', titulo: 'Juros simples × compostos', resumo: 'Montante e juros nos dois regimes, com aportes, e a evolução ao longo do tempo.',
    campos: [
      {id: 'capital', r: 'Capital inicial', t: 'moeda', p: 10000},
      {id: 'taxa', r: 'Taxa por período', t: 'pct', p: 0.01},
      {id: 'periodos', r: 'Número de períodos', t: 'int', p: 60},
      {id: 'aporte', r: 'Aporte por período', t: 'moeda', p: 500}
    ],
    calcular: v => {
      const r = FI.juros(v);
      return {kpis: [kp('Montante com juros compostos', brl(r.compostos.montante), 'juros de ' + brl(r.compostos.juros), true), kp('Montante com juros simples', brl(r.simples.montante), 'juros de ' + brl(r.simples.juros)), kp('Diferença', brl(r.diferenca)), kp('Total aportado', brl(r.aportado))],
        blocos: [{titulo: 'Evolução do montante', grafico: {series: [{nome: 'Compostos', pontos: r.linhas.map(x => [x.periodo, x.compostos])}, {nome: 'Simples', pontos: r.linhas.map(x => [x.periodo, x.simples])}, {nome: 'Aportado', pontos: r.linhas.map(x => [x.periodo, x.aportado])}], eixoX: 'período'}}]};
    }});

  F.push({id: 'liberdade', g: 'financas', titulo: 'Liberdade financeira', resumo: 'Patrimônio na aposentadoria e quanto dá para sacar por mês, preservando ou consumindo o patrimônio, em valores de hoje.',
    campos: [
      {id: 'idade', r: 'Idade atual', t: 'int', p: 30},
      {id: 'idadeAposentar', r: 'Idade para parar de trabalhar', t: 'int', p: 60},
      {id: 'expectativa', r: 'Até que idade o dinheiro deve durar', t: 'int', p: 90},
      {id: 'patrimonio', r: 'Patrimônio investido hoje', t: 'moeda', p: 50000},
      {id: 'aporte', r: 'Aporte mensal', t: 'moeda', p: 2000},
      {id: 'rentabilidade', r: 'Rentabilidade ao ano', t: 'pct', p: 0.10},
      {id: 'inflacao', r: 'Inflação ao ano', t: 'pct', p: 0.04},
      {id: 'gastoDesejado', r: 'Renda mensal desejada (valores de hoje)', t: 'moeda', p: 8000}
    ],
    calcular: v => {
      const r = FI.liberdade(v);
      return {kpis: [kp('Patrimônio ao parar', brl(r.patrimonioAposentadoria), 'em valores de hoje', true), kp('Saque preservando o patrimônio', brl(r.saquePerpetuo), 'por mês'), kp('Saque consumindo até ' + v.expectativa + ' anos', brl(r.saqueExaurindo), 'por mês'),
        r.patrimonioNecessario ? kp('Para ' + brl(v.gastoDesejado) + '/mês para sempre', brl(r.patrimonioNecessario), 'aporte necessário: ' + brl(r.aporteNecessario) + '/mês') : null].filter(Boolean),
        avisos: ['Rentabilidade real (acima da inflação): ' + pct(r.rentabilidadeReal) + ' ao ano. Não considera IR sobre os rendimentos nem taxas.'],
        blocos: [{titulo: 'Evolução do patrimônio (valores de hoje)', grafico: {series: [{nome: 'Patrimônio', pontos: r.evolucao.map(x => [x.idade, x.patrimonio])}], eixoX: 'idade'}}]};
    }});

  /* ====================== REGIMES (sobre o motor da Calculadora Geral) ====================== */
  const R = M.regimes;
  const ATIV = [['comercio', 'Comércio (Anexo I)'], ['industria', 'Indústria (Anexo II)'], ['servicos', 'Serviços (Anexo III)'], ['servicos4', 'Serviços (Anexo IV)'], ['servicos5', 'Serviços com Fator R (Anexo III ou V)']];
  const COMPRADOR = [['pf', 'Consumidor final / não contribuinte'], ['pj_real', 'Empresa do Lucro Real'], ['pj_presumido', 'Empresa do Lucro Presumido'], ['pj_simples_regular', 'Empresa do Simples Híbrido']];
  const camposRegimes = [
    {id: 'atividade', r: 'Atividade', t: 'sel', p: 'comercio', o: ATIV},
    {id: 'receita', r: 'Faturamento mensal', t: 'moeda', p: 100000},
    {id: 'folha', r: 'Folha mensal (com pró-labore)', t: 'moeda', p: 15000},
    {id: 'margem', r: 'Lucro antes dos impostos (% do faturamento)', t: 'pct', p: 0.20},
    {id: 'compras', r: 'Compras com crédito (% do faturamento)', t: 'pct', p: 0.40},
    {id: 'icms', r: 'ICMS nas vendas', t: 'pct', p: 0.18, se: v => v.atividade === 'comercio' || v.atividade === 'industria'},
    {id: 'iss', r: 'ISS', t: 'pct', p: 0.05, se: v => !(v.atividade === 'comercio' || v.atividade === 'industria')},
    {id: 'fatorR', r: 'Atividade sujeita ao Fator R', t: 'chk', p: true, se: v => v.atividade === 'servicos5'},
    {id: 'comprador', r: 'Quem compra de você', t: 'sel', p: 'pf', o: COMPRADOR},
    {id: 'reducaoCbsIbs', r: 'Redução de CBS/IBS da atividade', t: 'sel', p: '0', o: REDUCOES.filter(x => x[0] !== '0.4' && x[0] !== '1')},
    {id: 'encargos', r: 'Encargos além da CPP de 20%', t: 'pct', p: 0.078, d: 'RAT/FAP e terceiros (Presumido e Real)'}
  ];
  const entradaRegimes = (v, ano) => ({atividade: v.atividade, receita: v.receita, folha: v.folha, margem: v.margem, compras: v.compras, icms: v.icms, iss: v.iss, fatorR: v.fatorR,
    ano: ano, meses: 1, referencia: ref(v), comprador: v.comprador, reducaoCbsIbs: +v.reducaoCbsIbs || 0, encargos: v.encargos});

  F.push({id: 'planejamento', g: 'empresa', titulo: 'Planejamento tributário (4 regimes)', resumo: 'Lucro Real, Lucro Presumido, Simples Nacional e Simples Híbrido lado a lado, ano a ano até 2033, e o mais econômico.',
    campos: [{id: 'ano', r: 'Ano', t: 'sel', p: '2027', o: ANOS}].concat(camposRegimes, CAMPOS_REF),
    calcular: v => {
      const r = R.calcular(entradaRegimes(v, +v.ano));
      const ord = R.ORDEM.filter(k => k !== 'ret');
      const melhor = r.ranking[0] ? r.regimes[r.ranking[0]] : null;
      const anos = P.ANOS.map(a => R.calcular(entradaRegimes(v, a)));
      return {kpis: [melhor ? kp('Mais econômico em ' + v.ano, melhor.nome, 'tributos de ' + brl(melhor.total) + ' por mês (' + pct(melhor.efetiva) + ')', true) : kp('Resultado', '—'),
        kp('Anexo do Simples', r.anexo || '—', r.faixa ? r.faixa.faixa + 'ª faixa, efetiva ' + pct(r.faixa.efetiva) : ''),
        r.fatorR != null ? kp('Fator R', pct(r.fatorR)) : null].filter(Boolean),
        avisos: (r.avisos || []).concat(['Mesma base da Calculadora Geral Tributária; para sócios, distribuição de lucros e PDF, abra a Calculadora Geral.']),
        blocos: [
          {titulo: 'Comparação em ' + v.ano + ' (por mês)', tabela: {cab: ['Regime', 'Tributos', 'Carga', 'Lucro depois dos tributos', 'Crédito para o comprador'], num: [1, 2, 3, 4],
            linhas: ord.map(k => { const x = r.regimes[k]; return x.elegivel ? [x.nome + (r.ranking[0] === k ? ' (menor carga)' : ''), brl(x.total), pct(x.efetiva), brl(x.sobra), brl(x.creditoComprador || 0)] : [x.nome, 'não se aplica', '—', '—', x.motivo || '']; })}},
          {titulo: 'Tributos por mês de 2026 a 2033', tabela: {cab: ['Ano'].concat(ord.map(k => R.NOMES[k])), num: [1, 2, 3, 4],
            linhas: anos.map(a => [String(a.ano)].concat(ord.map(k => a.regimes[k].elegivel ? brl(a.regimes[k].total) : '—')))}}]};
    }});

  F.push({id: 'simplesHibrido', g: 'empresa', titulo: 'Simples integral × Simples Híbrido', resumo: 'CBS/IBS dentro do DAS ou por fora: quanto a empresa paga e quanto de crédito o cliente PJ aproveita, de 2027 a 2033.',
    campos: camposRegimes.map(c => c.id === 'comprador' ? Object.assign({}, c, {p: 'pj_real'}) : c).concat(CAMPOS_REF),
    calcular: v => {
      const anos = P.ANOS.filter(a => a >= 2027).map(a => R.calcular(entradaRegimes(v, a)));
      const r = anos[0];
      const s = r.regimes.simples, h = r.regimes.simplesFora;
      if (!s.elegivel) return {erro: 'A empresa não pode optar pelo Simples: ' + (s.motivo || 'atividade vedada ou receita acima do limite') + '.'};
      const toma = R.COMPRADOR_TOMA_CREDITO.includes(v.comprador);
      const custoCliente = x => toma ? (+v.receita - (x.creditoComprador || 0)) : +v.receita;
      const melhorEmpresa = s.total <= h.total ? 'integral' : 'híbrido';
      return {kpis: [kp('Tributos em 2027', 'Integral ' + brl(s.total), 'Híbrido ' + brl(h.total), true),
        kp('Crédito para o cliente', 'Integral ' + brl(s.creditoComprador || 0), 'Híbrido ' + brl(h.creditoComprador || 0)),
        kp('Custo líquido para o cliente', 'Integral ' + brl(custoCliente(s)), 'Híbrido ' + brl(custoCliente(h)))],
        avisos: ['Para a empresa, o Simples ' + melhorEmpresa + ' paga menos em 2027. ' + (toma ? 'Seu cliente toma crédito: o Híbrido deixa a compra ' + brl(custoCliente(s) - custoCliente(h)) + ' mais barata para ele por mês.' : 'Seu cliente não toma crédito: o crédito do Híbrido não tem valor para ele.'),
          'A opção pelo Híbrido é semestral, feita no Portal do Simples (LC 214/2025, art. 41, § 3º e § 4º).'],
        blocos: [{titulo: 'Ano a ano (por mês)', tabela: {cab: ['Ano', 'Integral: tributos', 'Integral: crédito ao cliente', 'Híbrido: tributos', 'Híbrido: crédito ao cliente'], num: [1, 2, 3, 4],
          linhas: anos.map(a => [String(a.ano), brl(a.regimes.simples.total), brl(a.regimes.simples.creditoComprador || 0), brl(a.regimes.simplesFora.total), brl(a.regimes.simplesFora.creditoComprador || 0)])}}]};
    }});

  F.push({id: 'lc224', g: 'empresa', titulo: 'IRPJ e CSLL no Presumido: LC 224/2025 e LC 239/2026', resumo: 'O acréscimo na presunção acima de R$ 5 milhões: 10% em 2026 e 20% a partir de 2027. Antes e depois e o aumento da carga.',
    campos: [
      {id: 'atividade', r: 'Atividade', t: 'sel', p: 'comercio', o: [['comercio', 'Comércio e indústria (8% e 12%)'], ['servicos', 'Serviços em geral (32% e 32%)'], ['transporte', 'Transporte de cargas (8% e 12%)'], ['hospitalar', 'Serviços hospitalares (8% e 12%)'], ['revenda', 'Revenda de combustíveis (1,6% e 12%)']]},
      {id: 'receitaAnual', r: 'Receita bruta anual', t: 'moeda', p: 12000000},
      {id: 'ano', r: 'Ano', t: 'sel', p: '2027', o: [['2026', '2026 (acréscimo de 10%; CSLL desde abril)'], ['2027', '2027 (20%; CSLL a 20% desde março)'], ['2028', '2028 em diante (20%)']]}
    ],
    calcular: v => {
      const pres = {comercio: [0.08, 0.12], servicos: [0.32, 0.32], transporte: [0.08, 0.12], hospitalar: [0.08, 0.12], revenda: [0.016, 0.12]}[v.atividade] || [0.08, 0.12];
      const ano = +v.ano, rec = Math.max(0, +v.receitaAnual || 0);
      const frac = rec > 5000000 ? 1 - 5000000 / rec : 0;
      const tri = rec / 4;
      const calc = (aIR, aCS) => {
        const bIR = tri * pres[0] * (1 + aIR * frac), bCS = tri * pres[1] * (1 + aCS * frac);
        const irpj = 0.15 * bIR + 0.10 * Math.max(0, bIR - 60000), csll = 0.09 * bCS;
        return {bIR, bCS, irpj: irpj * 4, csll: csll * 4, total: (irpj + csll) * 4};
      };
      const antes = calc(0, 0);
      const depois = calc(P.acrescimoPresuncao(ano, 'IRPJ', 12), P.acrescimoPresuncao(ano, 'CSLL', 12));
      const so10 = calc(0.10, ano === 2026 ? P.acrescimoPresuncao(2026, 'CSLL', 12) : 0.10);
      return {kpis: [kp('IRPJ + CSLL no ano', brl(depois.total), 'regra de ' + ano, true), kp('Sem o acréscimo', brl(antes.total), 'presunção original'), kp('Aumento', brl(depois.total - antes.total), antes.total ? '+' + pct(depois.total / antes.total - 1) : ''),
        ano >= 2027 ? kp('Só pela LC 239/2026', brl(depois.total - so10.total), 'de 10% para 20%') : null].filter(Boolean),
        avisos: [frac ? pct(frac) + ' da receita está acima de R$ 5 milhões; só essa parte tem o acréscimo (LC 224/2025, art. 4º, § 5º).' : 'Receita até R$ 5 milhões no ano: não há acréscimo.',
          'Há ações judiciais questionando o acréscimo (lucro presumido como "benefício fiscal"); o cálculo segue a lei em vigor.'],
        blocos: [{titulo: 'Por trimestre', tabela: {cab: ['', 'Sem acréscimo', 'Regra de ' + ano], num: [1, 2], linhas: [
          ['Receita do trimestre', brl(tri), brl(tri)], ['Base do IRPJ', brl(antes.bIR), brl(depois.bIR)], ['Base da CSLL', brl(antes.bCS), brl(depois.bCS)],
          ['IRPJ (15% + adicional acima de R$ 60 mil)', brl(antes.irpj / 4), brl(depois.irpj / 4)], ['CSLL 9%', brl(antes.csll / 4), brl(depois.csll / 4)]]}}]};
    }});

  F.push({id: 'assistente', g: 'empresa', titulo: 'Assistente da Reforma Tributária', resumo: 'Perguntas sobre CBS, IBS, créditos, split payment e transição, respondidas pela base da calculadora, com a fonte citada.',
    campos: [],
    calcular: () => window.AssistenteUI ? {montar: el => window.AssistenteUI.montar(el)} : {vazio: 'Módulo do assistente não carregado.'}});

  /* =========================================================== */
  /* Interface                                                    */
  /* =========================================================== */
  let grupoAtual = null, atual = null, valores = {}, timer = null;
  function lerSalvo() { try { return JSON.parse(localStorage.getItem(CHAVE)) || {}; } catch (e) { return {}; } }
  function salvar() { try { const s = lerSalvo(); const v = Object.assign({}, valores); delete v.xml; s[atual.id] = v; localStorage.setItem(CHAVE, JSON.stringify(s)); } catch (e) {} }

  function parseNum(s) {
    if (typeof s === 'number') return s;
    s = String(s || '').trim().replace(/[R$\s%]/g, '');
    if (!s) return 0;
    if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
    const v = parseFloat(s);
    return isNaN(v) ? 0 : v;
  }
  const fmtMoeda = v => (+v || 0).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2});
  const fmtPct = v => ((+v || 0) * 100).toLocaleString('pt-BR', {maximumFractionDigits: 4});

  function htmlCampo(c, v, prefixo) {
    const id = (prefixo || 'fe-') + c.id;
    const val = v === undefined ? c.p : v;
    const dica = c.d ? '<p class="hint">' + esc(c.d) + '</p>' : '';
    if (c.t === 'chk') return '<div class="fe-campo" data-campo="' + c.id + '"><label class="check"><input type="checkbox" id="' + id + '" data-id="' + c.id + '"' + (val ? ' checked' : '') + '> ' + esc(c.r) + '</label>' + dica + '</div>';
    if (c.t === 'sel') return '<div class="fe-campo" data-campo="' + c.id + '"><label for="' + id + '">' + esc(c.r) + '</label><select id="' + id + '" data-id="' + c.id + '">' + c.o.map(([k, r]) => '<option value="' + esc(k) + '"' + (String(val) === String(k) ? ' selected' : '') + '>' + esc(r) + '</option>').join('') + '</select>' + dica + '</div>';
    if (c.t === 'multi') return '<fieldset class="fe-campo fe-multi" data-campo="' + c.id + '"><legend>' + esc(c.r) + '</legend>' + c.o.map(([k, r]) => '<label class="check"><input type="checkbox" data-id="' + c.id + '" data-multi="' + esc(k) + '"' + ((val || []).map(String).includes(String(k)) ? ' checked' : '') + '> ' + esc(r) + '</label>').join('') + dica + '</fieldset>';
    if (c.t === 'arquivo') return '<div class="fe-campo" data-campo="' + c.id + '"><label for="' + id + '">' + esc(c.r) + '</label><input type="file" id="' + id + '" data-id="' + c.id + '" accept=".xml,text/xml,application/xml">' + dica + '</div>';
    if (c.t === 'data') return '<div class="fe-campo" data-campo="' + c.id + '"><label for="' + id + '">' + esc(c.r) + '</label><input type="date" id="' + id + '" data-id="' + c.id + '" value="' + esc(val || '') + '">' + dica + '</div>';
    if (c.t === 'moeda') return '<div class="fe-campo" data-campo="' + c.id + '"><label for="' + id + '">' + esc(c.r) + '</label><div class="campo-moeda"><span aria-hidden="true">R$</span><input type="text" inputmode="decimal" autocomplete="off" id="' + id + '" data-id="' + c.id + '" data-tipo="moeda" value="' + esc(fmtMoeda(val)) + '"></div>' + dica + '</div>';
    if (c.t === 'pct') return '<div class="fe-campo" data-campo="' + c.id + '"><label for="' + id + '">' + esc(c.r) + '</label><div class="campo-pct"><input type="text" inputmode="decimal" autocomplete="off" id="' + id + '" data-id="' + c.id + '" data-tipo="pct" value="' + esc(fmtPct(val)) + '"><span class="sufixo" aria-hidden="true">%</span></div>' + dica + '</div>';
    return '<div class="fe-campo" data-campo="' + c.id + '"><label for="' + id + '">' + esc(c.r) + '</label><input type="text" inputmode="decimal" autocomplete="off" id="' + id + '" data-id="' + c.id + '" data-tipo="' + c.t + '" value="' + esc(val == null ? '' : String(val).replace('.', ',')) + '">' + dica + '</div>';
  }
  function htmlLista(c, lista) {
    const linhas = (lista || []).map((item, i) => '<div class="fe-linha" data-lista="' + c.id + '" data-i="' + i + '">' +
      c.campos.map(sub => htmlCampo(sub, item[sub.id], 'fe-' + c.id + '-' + i + '-')).join('') +
      '<button type="button" class="btn-secundario fe-remover" data-acao="remover" data-lista="' + c.id + '" data-i="' + i + '">Remover</button></div>').join('');
    return '<fieldset class="fe-campo fe-lista" data-campo="' + c.id + '"><legend>' + esc(c.r) + '</legend>' + (linhas || '<p class="hint">Nenhum item.</p>') +
      '<button type="button" class="btn-secundario" data-acao="adicionar" data-lista="' + c.id + '">+ Adicionar</button></fieldset>';
  }

  function desenharForm() {
    const f = $('fe-form');
    f.innerHTML = atual.campos.map(c => c.t === 'lista' ? htmlLista(c, valores[c.id]) : htmlCampo(c, valores[c.id])).join('');
    visibilidade();
  }
  function visibilidade() {
    atual.campos.forEach(c => { const el = $('fe-form').querySelector('[data-campo="' + c.id + '"]'); if (el) el.hidden = c.se ? !c.se(valores) : false; });
  }
  function lerCampo(c, el) {
    if (c.t === 'chk') return el.checked;
    if (c.t === 'sel' || c.t === 'data') return el.value;
    if (c.t === 'pct') return parseNum(el.value) / 100;
    if (c.t === 'int') return Math.round(parseNum(el.value));
    return parseNum(el.value);
  }
  function lerForm() {
    const f = $('fe-form');
    atual.campos.forEach(c => {
      if (c.t === 'arquivo') return;
      if (c.t === 'multi') { valores[c.id] = [...f.querySelectorAll('[data-id="' + c.id + '"][data-multi]')].filter(x => x.checked).map(x => x.dataset.multi); return; }
      if (c.t === 'lista') {
        valores[c.id] = [...f.querySelectorAll('.fe-linha[data-lista="' + c.id + '"]')].map(lin => {
          const o = {};
          c.campos.forEach(sub => { const el = lin.querySelector('[data-id="' + sub.id + '"]'); if (el) o[sub.id] = lerCampo(sub, el); });
          return o;
        });
        return;
      }
      const el = f.querySelector(':scope > [data-campo="' + c.id + '"] [data-id="' + c.id + '"]');
      if (el) valores[c.id] = lerCampo(c, el);
    });
  }

  function tabelaHtml(t) {
    const numCols = new Set(t.num || []);
    return '<div class="tablewrap"><table class="fe-tab' + (t.centro ? ' fe-centro' : '') + '"><thead><tr>' + t.cab.map((h, i) => '<th' + (numCols.has(i) ? ' class="n"' : '') + ' scope="col">' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' +
      t.linhas.map(l => '<tr>' + l.map((x, i) => '<td' + (numCols.has(i) ? ' class="n"' : '') + (x === 'Folga' ? ' class="fe-folga"' : '') + '>' + esc(x) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
  }
  function fmtMem(l) {
    const v = l.valor;
    if (typeof v !== 'number') return String(v == null ? '' : v);
    if (/^Fator R$|^Alíquota/.test(l.etapa)) return pct(v);
    if (/^Acréscimo/.test(l.etapa)) return pct(v) + ' da receita';
    if (/divisor/i.test(l.etapa)) return num(v, 4);
    if (/^Horas/.test(l.etapa)) return num(v, 0) + ' h';
    return brl(v);
  }
  function memoriaHtml(mem) {
    return '<div class="tablewrap memo"><table><thead><tr><th scope="col">Etapa</th><th scope="col">Cálculo</th><th scope="col" class="n">Valor</th><th scope="col">Fundamento</th></tr></thead><tbody>' +
      mem.map(l => '<tr><td>' + esc(l.etapa) + '</td><td>' + esc(l.formula) + '</td><td class="n">' + esc(fmtMem(l)) + '</td><td>' + esc(l.fundamento) + '</td></tr>').join('') + '</tbody></table></div>';
  }
  function graficoSvg(g) {
    const W = 720, H = 260, ml = 70, mr = 14, mt = 14, mb = 30;
    const todos = g.series.flatMap(s => s.pontos);
    if (!todos.length) return '';
    const xs = todos.map(p => p[0]), ys = todos.map(p => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y1 = Math.max(...ys, 1), y0 = Math.min(0, ...ys);
    const X = x => ml + (x - x0) / ((x1 - x0) || 1) * (W - ml - mr), Y = y => mt + (1 - (y - y0) / ((y1 - y0) || 1)) * (H - mt - mb);
    const cores = ['var(--ink)', 'var(--gold)', 'var(--mut)'];
    const ticks = [0, 0.25, 0.5, 0.75, 1].map(f => y0 + (y1 - y0) * f);
    const abrev = v => Math.abs(v) >= 1e6 ? 'R$ ' + num(v / 1e6, 1) + ' mi' : Math.abs(v) >= 1e3 ? 'R$ ' + num(v / 1e3, 0) + ' mil' : brl(v);
    return '<figure class="fe-graf"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Gráfico: ' + esc(g.series.map(s => s.nome).join(', ')) + '">' +
      ticks.map(t => '<line x1="' + ml + '" x2="' + (W - mr) + '" y1="' + Y(t) + '" y2="' + Y(t) + '" stroke="var(--line)" /><text x="' + (ml - 6) + '" y="' + (Y(t) + 4) + '" text-anchor="end" font-size="11" fill="var(--mut)">' + esc(abrev(t)) + '</text>').join('') +
      '<text x="' + (W - mr) + '" y="' + (H - 8) + '" text-anchor="end" font-size="11" fill="var(--mut)">' + esc(g.eixoX + ' ' + num(x1, 0)) + '</text><text x="' + ml + '" y="' + (H - 8) + '" font-size="11" fill="var(--mut)">' + esc(num(x0, 0)) + '</text>' +
      g.series.map((s, i) => '<polyline fill="none" stroke="' + cores[i % 3] + '" stroke-width="2.5"' + (i === 2 ? ' stroke-dasharray="5 4"' : '') + ' points="' + s.pontos.map(p => X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1)).join(' ') + '" />').join('') +
      '</svg><figcaption class="fe-legenda">' + g.series.map((s, i) => '<span><i style="background:' + cores[i % 3] + '"></i>' + esc(s.nome) + '</span>').join('') + '</figcaption></figure>';
  }
  function desenharResultado(r) {
    const box = $('fe-res');
    if (r.erro) { box.innerHTML = '<p class="status bad" role="alert">' + esc(r.erro) + '</p>'; return; }
    if (r.vazio) { box.innerHTML = '<p class="hint">' + esc(r.vazio) + '</p>'; return; }
    if (typeof r.montar === 'function') { box.innerHTML = ''; r.montar(box); return; }
    let h = '<div class="kpis">' + (r.kpis || []).map(k => '<div class="kpi' + (k.destaque ? ' destaque' : '') + '"><span class="r">' + esc(k.r) + '</span><span class="v">' + esc(k.v) + '</span>' + (k.d ? '<span class="d">' + esc(k.d) + '</span>' : '') + '</div>').join('') + '</div>';
    (r.avisos || []).filter(Boolean).forEach(a => { h += '<p class="aviso fe-aviso">' + esc(a) + '</p>'; });
    (r.blocos || []).forEach(b => {
      let corpo = '';
      if (b.tabela) corpo = tabelaHtml(b.tabela);
      if (b.memoria) corpo = memoriaHtml(b.memoria);
      if (b.grafico) corpo = graficoSvg(b.grafico);
      if (b.lista) corpo = '<ul>' + b.lista.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>';
      h += b.memoria || b.recolhida ? '<details class="card secao fe-bloco"><summary><h2>' + esc(b.titulo) + '</h2></summary>' + corpo + '</details>'
        : '<section class="card fe-bloco"><h2>' + esc(b.titulo) + '</h2>' + corpo + '</section>';
    });
    h += '<p class="hint fe-rodape">Estimativa para apoio; confira os dados e as premissas. Não substitui o parecer nem o cálculo oficial.</p>';
    box.innerHTML = h;
  }
  function calcular() {
    lerForm();
    visibilidade();
    try { desenharResultado(atual.calcular(Object.assign({}, valores))); }
    catch (err) { desenharResultado({erro: err && err.message ? err.message : 'Confira os dados informados.'}); }
    salvar();
  }

  function abrirGrupo(g) {
    grupoAtual = g;
    const G = GRUPOS[g];
    $('fe-lista').hidden = false; $('fe-ferr').hidden = true;
    $('fe-grupo-tit').textContent = G.titulo;
    $('fe-grupo-desc').textContent = G.desc;
    $('fe-cards').innerHTML = F.filter(f => f.g === g).map(f => '<button type="button" class="escolha-card" data-ferr="' + f.id + '"><b>' + esc(f.titulo) + '</b><span>' + esc(f.resumo) + '</span></button>').join('');
    window.scrollTo(0, 0);
  }
  // opcoes: {preset: valores fixados pelo item de menu, titulo, resumo, trilha: texto do caminho no menu}
  function abrir(id, opcoes) {
    const o = opcoes || {};
    atual = F.find(f => f.id === id);
    if (!atual) return;
    const salvo = lerSalvo()[id] || {};
    valores = {};
    atual.campos.forEach(c => { valores[c.id] = salvo[c.id] !== undefined ? salvo[c.id] : (Array.isArray(c.p) ? JSON.parse(JSON.stringify(c.p)) : c.p); });
    Object.assign(valores, o.preset || {});
    $('fe-lista').hidden = true; $('fe-ferr').hidden = false;
    $('fe-voltar').textContent = '← ' + (o.trilha || GRUPOS[atual.g].titulo);
    $('fe-voltar').dataset.trilha = o.trilha ? '1' : '';
    $('fe-tit').textContent = o.titulo || atual.titulo;
    const lay = document.querySelector('#fe-ferr .fe-layout'); if (lay) lay.classList.toggle('fe-sem-form', !atual.campos.length);
    $('fe-desc').textContent = o.resumo || atual.resumo;
    desenharForm();
    calcular();
    window.scrollTo(0, 0);
    $('fe-tit').focus();
  }

  function ligar() {
    $('fe-cards').addEventListener('click', e => { const b = e.target.closest('[data-ferr]'); if (b) abrir(b.dataset.ferr); });
    $('fe-voltar').addEventListener('click', () => { if ($('fe-voltar').dataset.trilha && window.Menu) window.Menu.inicio(window.Menu.secaoAtual()); else abrirGrupo(atual.g); });
    const form = $('fe-form');
    form.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(calcular, 250); });
    form.addEventListener('change', e => {
      const el = e.target;
      if (el.type === 'file') {
        const arq = el.files && el.files[0];
        if (!arq) return;
        if (arq.size > 5e6) { desenharResultado({erro: 'Arquivo grande demais para uma NF-e (máximo de 5 MB).'}); return; }
        arq.text().then(t => { valores[el.dataset.id] = t; calcular(); });
        return;
      }
      if (el.dataset.tipo === 'moeda') el.value = fmtMoeda(parseNum(el.value));
      lerForm();
      const antes = JSON.stringify(atual.campos.map(c => c.se ? c.se(valores) : true));
      calcular();
      if (antes !== JSON.stringify(atual.campos.map(c => c.se ? c.se(valores) : true))) visibilidade();
    });
    form.addEventListener('click', e => {
      const b = e.target.closest('[data-acao]');
      if (!b) return;
      lerForm();
      const c = atual.campos.find(x => x.id === b.dataset.lista);
      if (b.dataset.acao === 'adicionar') { const novo = {}; c.campos.forEach(s => { novo[s.id] = s.p; }); valores[c.id] = (valores[c.id] || []).concat([novo]); }
      if (b.dataset.acao === 'remover') valores[c.id].splice(+b.dataset.i, 1);
      desenharForm();
      calcular();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ligar); else ligar();

  window.Ferramentas = {abrirGrupo, abrir, GRUPOS, lista: F};
})();
