// =====================================================
// 3D MANAGER - CUSTOS_ENCOMENDAS.JS
// Cálculo de preços, custos, lucro e margem das encomendas
// Uso interno do app.js / modules/encomendas.js
// =====================================================

'use strict';

// =====================================================
// CONFIGURAÇÃO PADRÃO
// =====================================================

const CONFIG_CUSTOS_PADRAO = {
    // Regra principal:
    // 4 € por cada 100 g de impressão
    valor_por_100g: 4,

    // Nenhuma encomenda deve ficar abaixo deste valor base
    preco_minimo: 5,

    // Valores padrão opcionais
    custos_administrativos_padrao: 0,
    mao_obra_padrao: 0,
    equipamento_extra_padrao: 0,
    outros_custos_padrao: 0,

    // Permite margem manual no futuro, se quiseres
    margem_manual_percentagem: 0
};

// =====================================================
// CÁLCULO PRINCIPAL
// =====================================================

function calcularCustosEncomenda(dados = {}, configuracao = {}) {
    const config = {
        ...CONFIG_CUSTOS_PADRAO,
        ...configuracao
    };

    const pesoGramas = normalizarNumero(
        dados.peso_gramas ??
        dados.pesoGramas ??
        dados.peso ??
        0
    );

    const valorPor100g = normalizarNumero(
        dados.valor_por_100g ??
        dados.valorPor100g ??
        config.valor_por_100g
    );

    const precoMinimo = normalizarNumero(
        dados.preco_minimo ??
        dados.precoMinimo ??
        config.preco_minimo
    );

    const valorBaseImpressao = calcularValorBaseImpressao({
        peso_gramas: pesoGramas,
        valor_por_100g: valorPor100g,
        preco_minimo: precoMinimo
    });

    const custosAdministrativos = normalizarNumero(
        dados.custos_administrativos ??
        dados.custosAdministrativos ??
        config.custos_administrativos_padrao
    );

    const valorMaoObra = normalizarNumero(
        dados.valor_mao_obra ??
        dados.valorMaoObra ??
        dados.mao_obra ??
        dados.maoObra ??
        config.mao_obra_padrao
    );

    const custosEquipamentoExtra = normalizarNumero(
        dados.custos_equipamento_extra ??
        dados.custosEquipamentoExtra ??
        dados.equipamento_extra ??
        dados.equipamentoExtra ??
        config.equipamento_extra_padrao
    );

    const outrosCustos = normalizarNumero(
        dados.outros_custos ??
        dados.outrosCustos ??
        config.outros_custos_padrao
    );

    const custoTotal = arredondarMoeda(
        valorBaseImpressao +
        custosAdministrativos +
        valorMaoObra +
        custosEquipamentoExtra +
        outrosCustos
    );

    const precoFinalManual = dados.preco_final ?? dados.precoFinal ?? null;

    const precoFinal = precoFinalManual !== null && precoFinalManual !== undefined && precoFinalManual !== ''
        ? Math.max(precoMinimo, arredondarMoeda(normalizarNumero(precoFinalManual)))
        : Math.max(precoMinimo, custoTotal);

    const lucroEstimado = calcularLucroEstimado({
        preco_final: precoFinal,
        custo_total: custoTotal
    });

    const margemPercentagem = calcularMargemPercentagem({
        lucro_estimado: lucroEstimado,
        preco_final: precoFinal
    });

    return {
        peso_gramas: pesoGramas,

        valor_por_100g: valorPor100g,
        preco_minimo: precoMinimo,

        valor_base_impressao: valorBaseImpressao,

        custos_administrativos: custosAdministrativos,
        descricao_custos_administrativos: normalizarTexto(
            dados.descricao_custos_administrativos ??
            dados.descricaoCustosAdministrativos ??
            ''
        ),

        valor_mao_obra: valorMaoObra,
        descricao_mao_obra: normalizarTexto(
            dados.descricao_mao_obra ??
            dados.descricaoMaoObra ??
            ''
        ),

        custos_equipamento_extra: custosEquipamentoExtra,
        descricao_equipamento_extra: normalizarTexto(
            dados.descricao_equipamento_extra ??
            dados.descricaoEquipamentoExtra ??
            ''
        ),

        outros_custos: outrosCustos,
        descricao_outros_custos: normalizarTexto(
            dados.descricao_outros_custos ??
            dados.descricaoOutrosCustos ??
            ''
        ),

        custo_total: custoTotal,
        preco_final: arredondarMoeda(precoFinal),

        lucro_estimado: lucroEstimado,
        margem_percentagem: margemPercentagem,

        resumo: criarResumoCustos({
            peso_gramas: pesoGramas,
            valor_por_100g: valorPor100g,
            preco_minimo: precoMinimo,
            valor_base_impressao: valorBaseImpressao,
            custos_administrativos: custosAdministrativos,
            valor_mao_obra: valorMaoObra,
            custos_equipamento_extra: custosEquipamentoExtra,
            outros_custos: outrosCustos,
            custo_total: custoTotal,
            preco_final: precoFinal,
            lucro_estimado: lucroEstimado,
            margem_percentagem: margemPercentagem
        })
    };
}

// =====================================================
// VALOR BASE DA IMPRESSÃO
// =====================================================

function calcularValorBaseImpressao(dados = {}) {
    const pesoGramas = normalizarNumero(
        dados.peso_gramas ??
        dados.pesoGramas ??
        dados.peso ??
        0
    );

    const valorPor100g = normalizarNumero(
        dados.valor_por_100g ??
        dados.valorPor100g ??
        CONFIG_CUSTOS_PADRAO.valor_por_100g
    );

    const precoMinimo = normalizarNumero(
        dados.preco_minimo ??
        dados.precoMinimo ??
        CONFIG_CUSTOS_PADRAO.preco_minimo
    );

    if (pesoGramas <= 0) {
        return arredondarMoeda(precoMinimo);
    }

    const valor = (pesoGramas / 100) * valorPor100g;

    return arredondarMoeda(Math.max(precoMinimo, valor));
}

// =====================================================
// LUCRO / MARGEM
// =====================================================

function calcularLucroEstimado(dados = {}) {
    const precoFinal = normalizarNumero(
        dados.preco_final ??
        dados.precoFinal ??
        0
    );

    const custoTotal = normalizarNumero(
        dados.custo_total ??
        dados.custoTotal ??
        0
    );

    return arredondarMoeda(precoFinal - custoTotal);
}

function calcularMargemPercentagem(dados = {}) {
    const lucroEstimado = normalizarNumero(
        dados.lucro_estimado ??
        dados.lucroEstimado ??
        0
    );

    const precoFinal = normalizarNumero(
        dados.preco_final ??
        dados.precoFinal ??
        0
    );

    if (precoFinal <= 0) {
        return 0;
    }

    return arredondarNumero((lucroEstimado / precoFinal) * 100, 2);
}

function calcularPercentagemAcimaDoBase(dados = {}) {
    const valorBase = normalizarNumero(
        dados.valor_base_impressao ??
        dados.valorBaseImpressao ??
        0
    );

    const precoFinal = normalizarNumero(
        dados.preco_final ??
        dados.precoFinal ??
        0
    );

    if (valorBase <= 0) {
        return 0;
    }

    return arredondarNumero(((precoFinal - valorBase) / valorBase) * 100, 2);
}

// =====================================================
// NORMALIZAÇÃO DE DADOS
// =====================================================

function normalizarDadosCustosEncomenda(body = {}, configuracao = {}) {
    const custos = calcularCustosEncomenda(body, configuracao);

    return {
        peso_gramas: custos.peso_gramas,

        valor_por_100g: custos.valor_por_100g,
        preco_minimo: custos.preco_minimo,

        valor_base_impressao: custos.valor_base_impressao,

        custos_administrativos: custos.custos_administrativos,
        descricao_custos_administrativos: custos.descricao_custos_administrativos,

        valor_mao_obra: custos.valor_mao_obra,
        descricao_mao_obra: custos.descricao_mao_obra,

        custos_equipamento_extra: custos.custos_equipamento_extra,
        descricao_equipamento_extra: custos.descricao_equipamento_extra,

        outros_custos: custos.outros_custos,
        descricao_outros_custos: custos.descricao_outros_custos,

        custo_total: custos.custo_total,
        preco_final: custos.preco_final,

        lucro_estimado: custos.lucro_estimado,
        margem_percentagem: custos.margem_percentagem,

        dados_json: JSON.stringify({
            resumo: custos.resumo,
            percentagem_acima_base: calcularPercentagemAcimaDoBase(custos)
        })
    };
}

function normalizarCustoParaSaida(row = {}) {
    const custo = {
        id: row.id,
        encomenda_id: row.encomenda_id,

        peso_gramas: normalizarNumero(row.peso_gramas),

        valor_por_100g: normalizarNumero(row.valor_por_100g),
        valor_base_impressao: normalizarNumero(row.valor_base_impressao),

        custos_administrativos: normalizarNumero(row.custos_administrativos),
        descricao_custos_administrativos: row.descricao_custos_administrativos || '',

        valor_mao_obra: normalizarNumero(row.valor_mao_obra),
        descricao_mao_obra: row.descricao_mao_obra || '',

        custos_equipamento_extra: normalizarNumero(row.custos_equipamento_extra),
        descricao_equipamento_extra: row.descricao_equipamento_extra || '',

        outros_custos: normalizarNumero(row.outros_custos),
        descricao_outros_custos: row.descricao_outros_custos || '',

        custo_total: normalizarNumero(row.custo_total),
        preco_final: normalizarNumero(row.preco_final),

        lucro_estimado: normalizarNumero(row.lucro_estimado),
        margem_percentagem: normalizarNumero(row.margem_percentagem),

        dados: safeJson(row.dados_json, null),

        criado_em: row.criado_em,
        atualizado_em: row.atualizado_em
    };

    custo.percentagem_acima_base = calcularPercentagemAcimaDoBase({
        valor_base_impressao: custo.valor_base_impressao,
        preco_final: custo.preco_final
    });

    return custo;
}

// =====================================================
// RESUMO HUMANO
// =====================================================

function criarResumoCustos(dados = {}) {
    const pesoGramas = normalizarNumero(dados.peso_gramas);
    const valorPor100g = normalizarNumero(dados.valor_por_100g);
    const precoMinimo = normalizarNumero(dados.preco_minimo);

    const valorBaseImpressao = normalizarNumero(dados.valor_base_impressao);
    const custosAdministrativos = normalizarNumero(dados.custos_administrativos);
    const valorMaoObra = normalizarNumero(dados.valor_mao_obra);
    const custosEquipamentoExtra = normalizarNumero(dados.custos_equipamento_extra);
    const outrosCustos = normalizarNumero(dados.outros_custos);

    const custoTotal = normalizarNumero(dados.custo_total);
    const precoFinal = normalizarNumero(dados.preco_final);
    const lucroEstimado = normalizarNumero(dados.lucro_estimado);
    const margemPercentagem = normalizarNumero(dados.margem_percentagem);

    return {
        linha_base: `${pesoGramas} g a ${formatarMoeda(valorPor100g)} por 100 g`,
        preco_minimo: formatarMoeda(precoMinimo),

        valor_base_impressao: formatarMoeda(valorBaseImpressao),
        custos_administrativos: formatarMoeda(custosAdministrativos),
        mao_obra: formatarMoeda(valorMaoObra),
        equipamento_extra: formatarMoeda(custosEquipamentoExtra),
        outros_custos: formatarMoeda(outrosCustos),

        custo_total: formatarMoeda(custoTotal),
        preco_final: formatarMoeda(precoFinal),

        lucro_estimado: formatarMoeda(lucroEstimado),
        margem_percentagem: `${margemPercentagem}%`,

        percentagem_acima_base: `${calcularPercentagemAcimaDoBase({
            valor_base_impressao: valorBaseImpressao,
            preco_final: precoFinal
        })}%`
    };
}

// =====================================================
// VALIDAÇÕES
// =====================================================

function validarCustosEncomenda(dados = {}) {
    const erros = [];

    const pesoGramas = normalizarNumero(
        dados.peso_gramas ??
        dados.pesoGramas ??
        0
    );

    const valorPor100g = normalizarNumero(
        dados.valor_por_100g ??
        dados.valorPor100g ??
        CONFIG_CUSTOS_PADRAO.valor_por_100g
    );

    if (pesoGramas < 0) {
        erros.push('O peso em gramas não pode ser negativo.');
    }

    if (valorPor100g <= 0) {
        erros.push('O valor por 100 g tem de ser superior a zero.');
    }

    validarNumeroNaoNegativo(erros, dados.custos_administrativos, 'Os custos administrativos não podem ser negativos.');
    validarNumeroNaoNegativo(erros, dados.valor_mao_obra, 'A mão de obra não pode ser negativa.');
    validarNumeroNaoNegativo(erros, dados.custos_equipamento_extra, 'Os custos de equipamento extra não podem ser negativos.');
    validarNumeroNaoNegativo(erros, dados.outros_custos, 'Os outros custos não podem ser negativos.');

    return {
        valido: erros.length === 0,
        erros
    };
}

function validarNumeroNaoNegativo(erros, valor, mensagem) {
    if (valor === null || valor === undefined || valor === '') {
        return;
    }

    const numero = Number(valor);

    if (!Number.isFinite(numero) || numero < 0) {
        erros.push(mensagem);
    }
}

// =====================================================
// HELPERS GERAIS
// =====================================================

function normalizarNumero(valor) {
    if (valor === null || valor === undefined || valor === '') {
        return 0;
    }

    if (typeof valor === 'string') {
        valor = valor
            .replace(/\s+/g, '')
            .replace(',', '.');
    }

    const numero = Number(valor);

    if (!Number.isFinite(numero)) {
        return 0;
    }

    return numero;
}

function normalizarTexto(valor) {
    return String(valor || '').trim();
}

function arredondarMoeda(valor) {
    return Math.round(normalizarNumero(valor) * 100) / 100;
}

function arredondarNumero(valor, casas = 2) {
    const numero = normalizarNumero(valor);
    const factor = Math.pow(10, casas);

    return Math.round(numero * factor) / factor;
}

function formatarMoeda(valor) {
    return `${arredondarMoeda(valor).toFixed(2)} €`;
}

function safeJson(valor, fallback = null) {
    try {
        if (!valor) return fallback;

        if (typeof valor === 'object') {
            return valor;
        }

        return JSON.parse(valor);
    } catch {
        return fallback;
    }
}

// =====================================================
// EXPORTS
// =====================================================

module.exports = {
    CONFIG_CUSTOS_PADRAO,

    calcularCustosEncomenda,
    calcularValorBaseImpressao,
    calcularLucroEstimado,
    calcularMargemPercentagem,
    calcularPercentagemAcimaDoBase,

    normalizarDadosCustosEncomenda,
    normalizarCustoParaSaida,

    criarResumoCustos,
    validarCustosEncomenda,

    normalizarNumero,
    arredondarMoeda,
    arredondarNumero,
    formatarMoeda
};