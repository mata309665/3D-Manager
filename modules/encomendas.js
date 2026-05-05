// =====================================================
// 3D MANAGER - ENCOMENDAS.JS
// Gestão de encomendas, prioridades, datas e custos
// Uso interno do app.js
// =====================================================

'use strict';

const express = require('express');

const {
    normalizarDadosCustosEncomenda,
    normalizarCustoParaSaida,
    calcularCustosEncomenda
} = require('./custos_encomendas');

// =====================================================
// CONFIGURAÇÕES
// =====================================================

const ESTADOS_ENCOMENDA = [
    'Pendente',
    'Em análise',
    'A aguardar ficheiro',
    'A aguardar aprovação',
    'A imprimir',
    'Em acabamento',
    'Pronta para entrega',
    'Entregue',
    'Concluída',
    'Cancelada'
];

const PRIORIDADES_ENCOMENDA = [
    'Baixa',
    'Normal',
    'Alta',
    'Urgente'
];

const ESTADOS_FECHADOS = [
    'Entregue',
    'Concluída',
    'Cancelada',
    'Cancelado'
];

// =====================================================
// REGISTAR ROTAS
// =====================================================

function criarRotasEncomendas(deps = {}) {
    const router = express.Router();

    validarDependencias(deps);

    const {
        dbGet,
        dbAll,
        dbRun
    } = deps;

    // -------------------------------------------------
    // OPÇÕES
    // -------------------------------------------------

    router.get('/opcoes', async (req, res) => {
        res.json({
            estados: ESTADOS_ENCOMENDA,
            prioridades: PRIORIDADES_ENCOMENDA,
            estados_fechados: ESTADOS_FECHADOS
        });
    });

    // -------------------------------------------------
    // RESUMO
    // -------------------------------------------------

    router.get('/resumo', async (req, res) => {
        try {
            const total = await dbGet(`
                SELECT COUNT(*) AS total
                FROM encomendas
            `);

            const abertas = await dbGet(`
                SELECT COUNT(*) AS total
                FROM encomendas
                WHERE estado NOT IN (${placeholders(ESTADOS_FECHADOS)})
            `, ESTADOS_FECHADOS);

            const urgentes = await dbGet(`
                SELECT COUNT(*) AS total
                FROM encomendas
                WHERE prioridade = 'Urgente'
                  AND estado NOT IN (${placeholders(ESTADOS_FECHADOS)})
            `, ESTADOS_FECHADOS);

            const atrasadas = await dbGet(`
                SELECT COUNT(*) AS total
                FROM encomendas
                WHERE estado NOT IN (${placeholders(ESTADOS_FECHADOS)})
                  AND data_entrega_prevista IS NOT NULL
                  AND data_entrega_prevista != ''
                  AND date(data_entrega_prevista) < date('now')
            `, ESTADOS_FECHADOS);

            const valorAberto = await dbGet(`
                SELECT COALESCE(SUM(preco_estimado), 0) AS total
                FROM encomendas
                WHERE estado NOT IN (${placeholders(ESTADOS_FECHADOS)})
            `, ESTADOS_FECHADOS);

            const porEstado = await dbAll(`
                SELECT estado, COUNT(*) AS total
                FROM encomendas
                GROUP BY estado
                ORDER BY total DESC
            `);

            const porPrioridade = await dbAll(`
                SELECT prioridade, COUNT(*) AS total
                FROM encomendas
                GROUP BY prioridade
                ORDER BY
                    CASE prioridade
                        WHEN 'Urgente' THEN 1
                        WHEN 'Alta' THEN 2
                        WHEN 'Normal' THEN 3
                        WHEN 'Baixa' THEN 4
                        ELSE 5
                    END ASC
            `);

            res.json({
                total: Number(total?.total || 0),
                abertas: Number(abertas?.total || 0),
                urgentes: Number(urgentes?.total || 0),
                atrasadas: Number(atrasadas?.total || 0),
                valor_aberto: arredondarMoeda(valorAberto?.total || 0),
                por_estado: porEstado,
                por_prioridade: porPrioridade
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // LISTAR ENCOMENDAS
    // -------------------------------------------------

    router.get('/', async (req, res) => {
        try {
            const filtro = criarFiltroListagem(req.query || {});

            const rows = await dbAll(`
                SELECT
                    e.*,

                    c.id AS custo_id,
                    c.valor_por_100g AS custo_valor_por_100g,
                    c.valor_base_impressao AS custo_valor_base_impressao,
                    c.custos_administrativos AS custo_custos_administrativos,
                    c.descricao_custos_administrativos AS custo_descricao_custos_administrativos,
                    c.valor_mao_obra AS custo_valor_mao_obra,
                    c.descricao_mao_obra AS custo_descricao_mao_obra,
                    c.custos_equipamento_extra AS custo_custos_equipamento_extra,
                    c.descricao_equipamento_extra AS custo_descricao_equipamento_extra,
                    c.outros_custos AS custo_outros_custos,
                    c.descricao_outros_custos AS custo_descricao_outros_custos,
                    c.custo_total AS custo_custo_total,
                    c.preco_final AS custo_preco_final,
                    c.lucro_estimado AS custo_lucro_estimado,
                    c.margem_percentagem AS custo_margem_percentagem,
                    c.dados_json AS custo_dados_json,
                    c.criado_em AS custo_criado_em,
                    c.atualizado_em AS custo_atualizado_em

                FROM encomendas e
                LEFT JOIN encomenda_custos c ON c.encomenda_id = e.id
                ${filtro.where}
                ORDER BY
                    CASE
                        WHEN e.estado IN (${placeholders(ESTADOS_FECHADOS)}) THEN 1
                        ELSE 0
                    END ASC,

                    CASE e.prioridade
                        WHEN 'Urgente' THEN 1
                        WHEN 'Alta' THEN 2
                        WHEN 'Normal' THEN 3
                        WHEN 'Baixa' THEN 4
                        ELSE 5
                    END ASC,

                    CASE
                        WHEN e.data_entrega_prevista IS NULL OR e.data_entrega_prevista = '' THEN 1
                        ELSE 0
                    END ASC,

                    date(e.data_entrega_prevista) ASC,
                    date(COALESCE(NULLIF(e.data_entrada, ''), e.criado_em)) ASC,
                    e.id DESC
            `, [
                ...filtro.params,
                ...ESTADOS_FECHADOS
            ]);

            res.json(rows.map(normalizarEncomendaParaSaida));

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // OBTER UMA ENCOMENDA
    // -------------------------------------------------

    router.get('/:id', async (req, res) => {
        try {
            const encomenda = await obterEncomendaOu404(req.params.id, res, deps);
            if (!encomenda) return;

            const custos = await obterCustosDaEncomenda(req.params.id, deps);
            const pecas = await obterPecasDaEncomenda(encomenda.ficheiros_ids, deps);

            res.json({
                ...normalizarEncomendaParaSaida(encomenda),
                custos,
                pecas_associadas: pecas
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // CRIAR ENCOMENDA
    // -------------------------------------------------

    router.post('/', async (req, res) => {
        try {
            const dados = normalizarDadosEncomenda(req.body || {});
            const validacao = validarEncomenda(dados);

            if (!validacao.valido) {
                return res.status(400).json({
                    erro: validacao.erros[0],
                    erros: validacao.erros
                });
            }

            const custos = normalizarDadosCustosEncomenda({
                ...req.body,
                peso_gramas: dados.peso_gramas
            });

            const result = await dbRun(`
                INSERT INTO encomendas
                (
                    cliente_id,
                    cliente,
                    contacto,
                    descricao,
                    estado,
                    prioridade,
                    material,
                    filamento_id,
                    ficheiros_ids,
                    cores,
                    peso_gramas,
                    custo_base_peso,
                    preco_estimado,
                    data_entrada,
                    data_entrega_prevista,
                    data_entrega_real,
                    estado_pagamento,
                    valor_pago,
                    metodo_pagamento,
                    notas,
                    observacoes_cliente,
                    observacoes_internas,
                    atualizado_em
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
            `, [
                dados.cliente_id,
                dados.cliente,
                dados.contacto,
                dados.descricao,
                dados.estado,
                dados.prioridade,
                dados.material,
                dados.filamento_id,
                JSON.stringify(dados.ficheiros_ids),
                JSON.stringify(dados.cores),
                dados.peso_gramas,
                custos.valor_base_impressao,
                custos.preco_final,
                dados.data_entrada,
                dados.data_entrega_prevista,
                dados.data_entrega_real,
                dados.estado_pagamento,
                dados.valor_pago,
                dados.metodo_pagamento,
                dados.notas,
                dados.observacoes_cliente,
                dados.observacoes_internas
            ]);

            await guardarCustosEncomenda(result.lastID, custos, deps);

            await atualizarResumoClienteSeExistir(dados.cliente_id, deps);

            const encomendaCriada = await dbGet(`
                SELECT *
                FROM encomendas
                WHERE id = ?
            `, [result.lastID]);

            const custosCriados = await obterCustosDaEncomenda(result.lastID, deps);

            res.json({
                sucesso: true,
                id: result.lastID,
                mensagem: 'Encomenda criada com sucesso.',
                encomenda: {
                    ...normalizarEncomendaParaSaida(encomendaCriada),
                    custos: custosCriados
                }
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // ACTUALIZAR ENCOMENDA
    // -------------------------------------------------

    router.put('/:id', async (req, res) => {
        try {
            const existente = await obterEncomendaOu404(req.params.id, res, deps);
            if (!existente) return;

            const custosExistentes = await obterCustosDaEncomenda(req.params.id, deps);

            const dados = normalizarDadosEncomenda({
                ...normalizarEncomendaParaSaida(existente),
                ...req.body
            });

            const validacao = validarEncomenda(dados);

            if (!validacao.valido) {
                return res.status(400).json({
                    erro: validacao.erros[0],
                    erros: validacao.erros
                });
            }

            const custos = normalizarDadosCustosEncomenda({
                ...custosExistentes,
                ...req.body,
                peso_gramas: dados.peso_gramas
            });

            await dbRun(`
                UPDATE encomendas
                SET
                    cliente_id = ?,
                    cliente = ?,
                    contacto = ?,
                    descricao = ?,
                    estado = ?,
                    prioridade = ?,
                    material = ?,
                    filamento_id = ?,
                    ficheiros_ids = ?,
                    cores = ?,
                    peso_gramas = ?,
                    custo_base_peso = ?,
                    preco_estimado = ?,
                    data_entrada = ?,
                    data_entrega_prevista = ?,
                    data_entrega_real = ?,
                    estado_pagamento = ?,
                    valor_pago = ?,
                    metodo_pagamento = ?,
                    notas = ?,
                    observacoes_cliente = ?,
                    observacoes_internas = ?,
                    atualizado_em = CURRENT_TIMESTAMP
                WHERE id = ?
            `, [
                dados.cliente_id,
                dados.cliente,
                dados.contacto,
                dados.descricao,
                dados.estado,
                dados.prioridade,
                dados.material,
                dados.filamento_id,
                JSON.stringify(dados.ficheiros_ids),
                JSON.stringify(dados.cores),
                dados.peso_gramas,
                custos.valor_base_impressao,
                custos.preco_final,
                dados.data_entrada,
                dados.data_entrega_prevista,
                dados.data_entrega_real,
                dados.estado_pagamento,
                dados.valor_pago,
                dados.metodo_pagamento,
                dados.notas,
                dados.observacoes_cliente,
                dados.observacoes_internas,
                req.params.id
            ]);

            await guardarCustosEncomenda(req.params.id, custos, deps);

            await atualizarResumoClienteSeExistir(dados.cliente_id, deps);

            const encomendaAtualizada = await dbGet(`
                SELECT *
                FROM encomendas
                WHERE id = ?
            `, [req.params.id]);

            const custosAtualizados = await obterCustosDaEncomenda(req.params.id, deps);

            res.json({
                sucesso: true,
                mensagem: 'Encomenda actualizada com sucesso.',
                encomenda: {
                    ...normalizarEncomendaParaSaida(encomendaAtualizada),
                    custos: custosAtualizados
                }
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // ACTUALIZAR ESTADO
    // -------------------------------------------------

    router.patch('/:id/estado', async (req, res) => {
        try {
            const existente = await obterEncomendaOu404(req.params.id, res, deps);
            if (!existente) return;

            const estado = normalizarEstado(req.body.estado || '');

            if (!ESTADOS_ENCOMENDA.includes(estado)) {
                return res.status(400).json({
                    erro: 'Estado inválido.',
                    estados: ESTADOS_ENCOMENDA
                });
            }

            const dataEntregaReal =
                estado === 'Entregue' || estado === 'Concluída'
                    ? (req.body.data_entrega_real || dataHojeISO())
                    : (req.body.data_entrega_real ?? existente.data_entrega_real ?? '');

            await dbRun(`
                UPDATE encomendas
                SET estado = ?,
                    data_entrega_real = ?,
                    atualizado_em = CURRENT_TIMESTAMP
                WHERE id = ?
            `, [
                estado,
                dataEntregaReal,
                req.params.id
            ]);

            res.json({
                sucesso: true,
                mensagem: 'Estado da encomenda actualizado com sucesso.',
                estado,
                data_entrega_real: dataEntregaReal
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // ACTUALIZAR PRIORIDADE
    // -------------------------------------------------

    router.patch('/:id/prioridade', async (req, res) => {
        try {
            const existente = await obterEncomendaOu404(req.params.id, res, deps);
            if (!existente) return;

            const prioridade = normalizarPrioridade(req.body.prioridade || '');

            if (!PRIORIDADES_ENCOMENDA.includes(prioridade)) {
                return res.status(400).json({
                    erro: 'Prioridade inválida.',
                    prioridades: PRIORIDADES_ENCOMENDA
                });
            }

            await dbRun(`
                UPDATE encomendas
                SET prioridade = ?,
                    atualizado_em = CURRENT_TIMESTAMP
                WHERE id = ?
            `, [
                prioridade,
                req.params.id
            ]);

            res.json({
                sucesso: true,
                mensagem: 'Prioridade actualizada com sucesso.',
                prioridade
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // OBTER / ACTUALIZAR CUSTOS
    // -------------------------------------------------

    router.get('/:id/custos', async (req, res) => {
        try {
            const existente = await obterEncomendaOu404(req.params.id, res, deps);
            if (!existente) return;

            const custos = await obterCustosDaEncomenda(req.params.id, deps);

            res.json({
                encomenda_id: Number(req.params.id),
                custos
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    router.put('/:id/custos', async (req, res) => {
        try {
            const existente = await obterEncomendaOu404(req.params.id, res, deps);
            if (!existente) return;

            const custosExistentes = await obterCustosDaEncomenda(req.params.id, deps);

            const custos = normalizarDadosCustosEncomenda({
                ...custosExistentes,
                ...req.body,
                peso_gramas: req.body.peso_gramas ?? existente.peso_gramas
            });

            await guardarCustosEncomenda(req.params.id, custos, deps);

            await dbRun(`
                UPDATE encomendas
                SET peso_gramas = ?,
                    custo_base_peso = ?,
                    preco_estimado = ?,
                    atualizado_em = CURRENT_TIMESTAMP
                WHERE id = ?
            `, [
                custos.peso_gramas,
                custos.valor_base_impressao,
                custos.preco_final,
                req.params.id
            ]);

            const custosAtualizados = await obterCustosDaEncomenda(req.params.id, deps);

            res.json({
                sucesso: true,
                mensagem: 'Custos da encomenda actualizados com sucesso.',
                custos: custosAtualizados
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // APAGAR ENCOMENDA
    // -------------------------------------------------

    router.delete('/:id', async (req, res) => {
        try {
            const existente = await obterEncomendaOu404(req.params.id, res, deps);
            if (!existente) return;

            await dbRun(`
                DELETE FROM encomenda_custos
                WHERE encomenda_id = ?
            `, [req.params.id]);

            await dbRun(`
                DELETE FROM encomendas
                WHERE id = ?
            `, [req.params.id]);

            await atualizarResumoClienteSeExistir(existente.cliente_id, deps);

            res.json({
                sucesso: true,
                mensagem: 'Encomenda eliminada com sucesso.'
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    return router;
}

function registarRotasEncomendas(app, deps = {}) {
    app.use('/api/encomendas', criarRotasEncomendas(deps));
}

// =====================================================
// NORMALIZAÇÃO PRINCIPAL
// =====================================================

function normalizarDadosEncomenda(body = {}) {
    const pesoGramas = normalizarNumero(
        body.peso_gramas ??
        body.pesoGramas ??
        0
    );

    return {
        cliente_id: normalizarIdOuNull(body.cliente_id ?? body.clienteId),
        cliente: String(body.cliente || '').trim(),
        contacto: String(body.contacto || '').trim(),

        descricao: String(body.descricao || '').trim(),
        estado: normalizarEstado(body.estado || 'Pendente'),
        prioridade: normalizarPrioridade(body.prioridade || 'Normal'),

        material: String(body.material || '').trim(),
        filamento_id: normalizarIdOuNull(body.filamento_id ?? body.filamentoId),

        ficheiros_ids: normalizarArray(body.ficheiros_ids ?? body.ficheirosIds ?? []),
        cores: normalizarArray(body.cores || []),

        peso_gramas: pesoGramas,

        data_entrada: normalizarData(body.data_entrada ?? body.dataEntrada) || dataHojeISO(),
        data_entrega_prevista: normalizarData(body.data_entrega_prevista ?? body.dataEntregaPrevista),
        data_entrega_real: normalizarData(body.data_entrega_real ?? body.dataEntregaReal),

        estado_pagamento: String(body.estado_pagamento || body.estadoPagamento || 'Pendente').trim(),
        valor_pago: normalizarNumero(body.valor_pago ?? body.valorPago ?? 0),
        metodo_pagamento: String(body.metodo_pagamento || body.metodoPagamento || '').trim(),

        notas: String(body.notas || '').trim(),
        observacoes_cliente: String(body.observacoes_cliente || body.observacoesCliente || '').trim(),
        observacoes_internas: String(body.observacoes_internas || body.observacoesInternas || '').trim()
    };
}

function normalizarEncomendaParaSaida(row = {}) {
    const encomenda = {
        id: row.id,

        cliente_id: row.cliente_id ?? null,
        cliente: row.cliente || '',
        contacto: row.contacto || '',

        descricao: row.descricao || '',
        estado: row.estado || 'Pendente',
        prioridade: row.prioridade || 'Normal',

        material: row.material || '',
        filamento_id: row.filamento_id ?? null,

        ficheiros_ids: normalizarArray(row.ficheiros_ids || []),
        cores: normalizarArray(row.cores || []),

        peso_gramas: normalizarNumero(row.peso_gramas),

        custo_base_peso: normalizarNumero(row.custo_base_peso),
        preco_estimado: normalizarNumero(row.preco_estimado),

        data_entrada: row.data_entrada || '',
        data_entrega_prevista: row.data_entrega_prevista || '',
        data_entrega_real: row.data_entrega_real || '',

        estado_pagamento: row.estado_pagamento || 'Pendente',
        valor_pago: normalizarNumero(row.valor_pago),
        metodo_pagamento: row.metodo_pagamento || '',

        notas: row.notas || '',
        observacoes_cliente: row.observacoes_cliente || '',
        observacoes_internas: row.observacoes_internas || '',

        criado_em: row.criado_em,
        atualizado_em: row.atualizado_em,

        dias_aberta: calcularDiasAberta(row),
        atrasada: verificarEncomendaAtrasada(row),
        fechada: ESTADOS_FECHADOS.includes(row.estado)
    };

    const custo = normalizarCustoDaListagem(row);

    if (custo) {
        encomenda.custos = custo;
        encomenda.preco_estimado = custo.preco_final;
        encomenda.custo_base_peso = custo.valor_base_impressao;
    }

    return encomenda;
}

function normalizarCustoDaListagem(row = {}) {
    if (!row.custo_id) {
        return null;
    }

    return normalizarCustoParaSaida({
        id: row.custo_id,
        encomenda_id: row.id,

        peso_gramas: row.peso_gramas,

        valor_por_100g: row.custo_valor_por_100g,
        valor_base_impressao: row.custo_valor_base_impressao,

        custos_administrativos: row.custo_custos_administrativos,
        descricao_custos_administrativos: row.custo_descricao_custos_administrativos,

        valor_mao_obra: row.custo_valor_mao_obra,
        descricao_mao_obra: row.custo_descricao_mao_obra,

        custos_equipamento_extra: row.custo_custos_equipamento_extra,
        descricao_equipamento_extra: row.custo_descricao_equipamento_extra,

        outros_custos: row.custo_outros_custos,
        descricao_outros_custos: row.custo_descricao_outros_custos,

        custo_total: row.custo_custo_total,
        preco_final: row.custo_preco_final,

        lucro_estimado: row.custo_lucro_estimado,
        margem_percentagem: row.custo_margem_percentagem,

        dados_json: row.custo_dados_json,

        criado_em: row.custo_criado_em,
        atualizado_em: row.custo_atualizado_em
    });
}

// =====================================================
// CUSTOS
// =====================================================

async function obterCustosDaEncomenda(encomendaId, deps = {}) {
    const { dbGet } = deps;

    const row = await dbGet(`
        SELECT *
        FROM encomenda_custos
        WHERE encomenda_id = ?
        ORDER BY id DESC
        LIMIT 1
    `, [encomendaId]);

    if (!row) {
        return null;
    }

    return normalizarCustoParaSaida(row);
}

async function guardarCustosEncomenda(encomendaId, custos, deps = {}) {
    const { dbGet, dbRun } = deps;

    const existente = await dbGet(`
        SELECT id
        FROM encomenda_custos
        WHERE encomenda_id = ?
        ORDER BY id DESC
        LIMIT 1
    `, [encomendaId]);

    if (existente) {
        await dbRun(`
            UPDATE encomenda_custos
            SET
                peso_gramas = ?,
                valor_por_100g = ?,
                valor_base_impressao = ?,

                custos_administrativos = ?,
                descricao_custos_administrativos = ?,

                valor_mao_obra = ?,
                descricao_mao_obra = ?,

                custos_equipamento_extra = ?,
                descricao_equipamento_extra = ?,

                outros_custos = ?,
                descricao_outros_custos = ?,

                custo_total = ?,
                preco_final = ?,

                lucro_estimado = ?,
                margem_percentagem = ?,

                dados_json = ?,
                atualizado_em = CURRENT_TIMESTAMP
            WHERE id = ?
        `, [
            custos.peso_gramas,
            custos.valor_por_100g,
            custos.valor_base_impressao,

            custos.custos_administrativos,
            custos.descricao_custos_administrativos,

            custos.valor_mao_obra,
            custos.descricao_mao_obra,

            custos.custos_equipamento_extra,
            custos.descricao_equipamento_extra,

            custos.outros_custos,
            custos.descricao_outros_custos,

            custos.custo_total,
            custos.preco_final,

            custos.lucro_estimado,
            custos.margem_percentagem,

            custos.dados_json,
            existente.id
        ]);

        return existente.id;
    }

    const result = await dbRun(`
        INSERT INTO encomenda_custos
        (
            encomenda_id,

            peso_gramas,
            valor_por_100g,
            valor_base_impressao,

            custos_administrativos,
            descricao_custos_administrativos,

            valor_mao_obra,
            descricao_mao_obra,

            custos_equipamento_extra,
            descricao_equipamento_extra,

            outros_custos,
            descricao_outros_custos,

            custo_total,
            preco_final,

            lucro_estimado,
            margem_percentagem,

            dados_json,
            atualizado_em
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    `, [
        encomendaId,

        custos.peso_gramas,
        custos.valor_por_100g,
        custos.valor_base_impressao,

        custos.custos_administrativos,
        custos.descricao_custos_administrativos,

        custos.valor_mao_obra,
        custos.descricao_mao_obra,

        custos.custos_equipamento_extra,
        custos.descricao_equipamento_extra,

        custos.outros_custos,
        custos.descricao_outros_custos,

        custos.custo_total,
        custos.preco_final,

        custos.lucro_estimado,
        custos.margem_percentagem,

        custos.dados_json
    ]);

    return result.lastID;
}

// =====================================================
// PEÇAS ASSOCIADAS
// =====================================================

async function obterPecasDaEncomenda(ids = [], deps = {}) {
    const { dbAll } = deps;
    const listaIds = normalizarArray(ids);

    if (!listaIds.length) {
        return [];
    }

    const idsNumericos = listaIds
        .map(id => Number(id))
        .filter(id => Number.isInteger(id) && id > 0);

    if (!idsNumericos.length) {
        return [];
    }

    const rows = await dbAll(`
        SELECT p.*,
               COUNT(f.id) AS total_fotos
        FROM pecas_3d p
        LEFT JOIN pecas_fotos f ON f.peca_id = p.id
        WHERE p.id IN (${placeholders(idsNumericos)})
        GROUP BY p.id
        ORDER BY p.nome_peca ASC
    `, idsNumericos);

    const resultado = [];

    for (const peca of rows) {
        const fotos = await dbAll(`
            SELECT *
            FROM pecas_fotos
            WHERE peca_id = ?
            ORDER BY criado_em DESC
        `, [peca.id]);

        const mesas = await dbAll(`
            SELECT *
            FROM pecas_3mf_mesas
            WHERE peca_id = ?
            ORDER BY indice ASC
        `, [peca.id]);

        resultado.push({
            ...peca,
            fotos,
            mesas
        });
    }

    return resultado;
}

// =====================================================
// CLIENTES
// =====================================================

async function atualizarResumoClienteSeExistir(clienteId, deps = {}) {
    const { dbGet, dbRun } = deps;

    if (!clienteId) return;

    const cliente = await dbGet(`
        SELECT id
        FROM clientes
        WHERE id = ?
    `, [clienteId]);

    if (!cliente) return;

    const resumo = await dbGet(`
        SELECT
            COUNT(*) AS total_encomendas,
            COALESCE(SUM(preco_estimado), 0) AS total_gasto,
            MAX(criado_em) AS ultima_encomenda_em
        FROM encomendas
        WHERE cliente_id = ?
    `, [clienteId]);

    await dbRun(`
        UPDATE clientes
        SET total_encomendas = ?,
            total_gasto = ?,
            ultima_encomenda_em = ?,
            atualizado_em = CURRENT_TIMESTAMP
        WHERE id = ?
    `, [
        Number(resumo?.total_encomendas || 0),
        arredondarMoeda(resumo?.total_gasto || 0),
        resumo?.ultima_encomenda_em || null,
        clienteId
    ]);
}

// =====================================================
// BUSCAS / 404
// =====================================================

async function obterEncomendaOu404(id, res, deps = {}) {
    const { dbGet } = deps;

    const encomenda = await dbGet(`
        SELECT *
        FROM encomendas
        WHERE id = ?
    `, [id]);

    if (!encomenda) {
        res.status(404).json({
            erro: 'Encomenda não encontrada.'
        });

        return null;
    }

    return encomenda;
}

// =====================================================
// FILTROS
// =====================================================

function criarFiltroListagem(query = {}) {
    const where = [];
    const params = [];

    const pesquisa = String(query.q || query.pesquisa || '').trim();

    if (pesquisa) {
        where.push(`
            (
                e.cliente LIKE ?
                OR e.contacto LIKE ?
                OR e.descricao LIKE ?
                OR e.material LIKE ?
                OR e.notas LIKE ?
            )
        `);

        const termo = `%${pesquisa}%`;

        params.push(termo, termo, termo, termo, termo);
    }

    if (query.estado) {
        where.push(`e.estado = ?`);
        params.push(normalizarEstado(query.estado));
    }

    if (query.prioridade) {
        where.push(`e.prioridade = ?`);
        params.push(normalizarPrioridade(query.prioridade));
    }

    if (query.abertas === '1' || query.abertas === 'true') {
        where.push(`e.estado NOT IN (${placeholders(ESTADOS_FECHADOS)})`);
        params.push(...ESTADOS_FECHADOS);
    }

    if (query.fechadas === '1' || query.fechadas === 'true') {
        where.push(`e.estado IN (${placeholders(ESTADOS_FECHADOS)})`);
        params.push(...ESTADOS_FECHADOS);
    }

    if (query.atrasadas === '1' || query.atrasadas === 'true') {
        where.push(`
            e.estado NOT IN (${placeholders(ESTADOS_FECHADOS)})
            AND e.data_entrega_prevista IS NOT NULL
            AND e.data_entrega_prevista != ''
            AND date(e.data_entrega_prevista) < date('now')
        `);

        params.push(...ESTADOS_FECHADOS);
    }

    if (query.data_inicio) {
        where.push(`date(e.data_entrada) >= date(?)`);
        params.push(normalizarData(query.data_inicio));
    }

    if (query.data_fim) {
        where.push(`date(e.data_entrada) <= date(?)`);
        params.push(normalizarData(query.data_fim));
    }

    return {
        where: where.length ? `WHERE ${where.join(' AND ')}` : '',
        params
    };
}

// =====================================================
// VALIDAÇÕES
// =====================================================

function validarEncomenda(dados = {}) {
    const erros = [];

    if (!dados.cliente) {
        erros.push('O cliente é obrigatório.');
    }

    if (!ESTADOS_ENCOMENDA.includes(dados.estado)) {
        erros.push('O estado da encomenda é inválido.');
    }

    if (!PRIORIDADES_ENCOMENDA.includes(dados.prioridade)) {
        erros.push('A prioridade da encomenda é inválida.');
    }

    if (dados.peso_gramas < 0) {
        erros.push('O peso em gramas não pode ser negativo.');
    }

    if (dados.valor_pago < 0) {
        erros.push('O valor pago não pode ser negativo.');
    }

    if (
        dados.data_entrada &&
        dados.data_entrega_prevista &&
        dados.data_entrega_prevista < dados.data_entrada
    ) {
        erros.push('A data prevista de entrega não pode ser anterior à data de entrada.');
    }

    if (
        dados.data_entrada &&
        dados.data_entrega_real &&
        dados.data_entrega_real < dados.data_entrada
    ) {
        erros.push('A data real de entrega não pode ser anterior à data de entrada.');
    }

    return {
        valido: erros.length === 0,
        erros
    };
}

function validarDependencias(deps = {}) {
    const obrigatorias = [
        'dbGet',
        'dbAll',
        'dbRun'
    ];

    obrigatorias.forEach(nome => {
        if (typeof deps[nome] !== 'function') {
            throw new Error(`modules/encomendas.js: falta dependência ${nome}.`);
        }
    });
}

// =====================================================
// HELPERS DE ESTADO / PRIORIDADE
// =====================================================

function normalizarEstado(valor) {
    const texto = String(valor || '').trim();

    const encontrado = ESTADOS_ENCOMENDA.find(estado => {
        return estado.toLowerCase() === texto.toLowerCase();
    });

    return encontrado || 'Pendente';
}

function normalizarPrioridade(valor) {
    const texto = String(valor || '').trim();

    const encontrado = PRIORIDADES_ENCOMENDA.find(prioridade => {
        return prioridade.toLowerCase() === texto.toLowerCase();
    });

    return encontrado || 'Normal';
}

function verificarEncomendaAtrasada(row = {}) {
    if (!row.data_entrega_prevista) return false;
    if (ESTADOS_FECHADOS.includes(row.estado)) return false;

    const hoje = dataHojeISO();

    return row.data_entrega_prevista < hoje;
}

function calcularDiasAberta(row = {}) {
    const inicio = row.data_entrada || String(row.criado_em || '').slice(0, 10);

    if (!inicio) return 0;

    const fim = row.data_entrega_real || dataHojeISO();

    const dataInicio = new Date(`${inicio}T00:00:00`);
    const dataFim = new Date(`${fim}T00:00:00`);

    if (Number.isNaN(dataInicio.getTime()) || Number.isNaN(dataFim.getTime())) {
        return 0;
    }

    const diff = dataFim.getTime() - dataInicio.getTime();

    return Math.max(0, Math.floor(diff / 86400000));
}

// =====================================================
// HELPERS GERAIS
// =====================================================

function normalizarArray(valor) {
    if (Array.isArray(valor)) {
        return valor
            .map(item => String(item).trim())
            .filter(Boolean);
    }

    if (typeof valor === 'string') {
        const texto = valor.trim();

        if (!texto) return [];

        try {
            const parsed = JSON.parse(texto);

            if (Array.isArray(parsed)) {
                return parsed
                    .map(item => String(item).trim())
                    .filter(Boolean);
            }
        } catch {
            return texto
                .split(',')
                .map(item => item.trim())
                .filter(Boolean);
        }
    }

    return [];
}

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

function normalizarIdOuNull(valor) {
    const id = Number(valor);

    if (!Number.isInteger(id) || id <= 0) {
        return null;
    }

    return id;
}

function normalizarData(valor) {
    const texto = String(valor || '').trim();

    if (!texto) return '';

    const match = texto.match(/^(\d{4})-(\d{2})-(\d{2})/);

    if (!match) return '';

    return `${match[1]}-${match[2]}-${match[3]}`;
}

function dataHojeISO() {
    const hoje = new Date();

    const ano = hoje.getFullYear();
    const mes = String(hoje.getMonth() + 1).padStart(2, '0');
    const dia = String(hoje.getDate()).padStart(2, '0');

    return `${ano}-${mes}-${dia}`;
}

function arredondarMoeda(valor) {
    return Math.round(normalizarNumero(valor) * 100) / 100;
}

function placeholders(lista) {
    return lista.map(() => '?').join(',');
}

function erroServidor(res, err) {
    console.error(err);

    return res.status(500).json({
        erro: err.message || 'Erro interno do servidor.'
    });
}

// =====================================================
// EXPORTS
// =====================================================

module.exports = {
    criarRotasEncomendas,
    registarRotasEncomendas,

    normalizarDadosEncomenda,
    normalizarEncomendaParaSaida,

    obterEncomendaOu404,
    obterCustosDaEncomenda,
    guardarCustosEncomenda,
    obterPecasDaEncomenda,

    criarFiltroListagem,

    validarEncomenda,

    ESTADOS_ENCOMENDA,
    PRIORIDADES_ENCOMENDA,
    ESTADOS_FECHADOS,

    calcularCustosEncomenda
};