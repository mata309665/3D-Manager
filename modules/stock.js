// =====================================================
// 3D MANAGER - STOCK.JS
// Gestão central de stock: materiais, filamentos e movimentos
// Uso interno do app.js
// =====================================================

'use strict';

const express = require('express');

// =====================================================
// CONFIGURAÇÕES
// =====================================================

const ORIGENS_STOCK = [
    'material',
    'filamento'
];

const TIPOS_MOVIMENTO_STOCK = [
    'entrada',
    'saida',
    'ajuste',
    'perda',
    'consumo',
    'correcao'
];

const ESTADOS_STOCK_MATERIAL = [
    'Em stock',
    'Stock baixo',
    'Esgotado'
];

const ESTADOS_FILAMENTO = [
    'Nova',
    'Em uso',
    'Quase vazia',
    'Esgotada',
    'Arquivada'
];

// =====================================================
// ROTAS
// =====================================================

function criarRotasStock(deps = {}) {
    validarDependencias(deps);

    const router = express.Router();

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
            origens: ORIGENS_STOCK,
            tipos_movimento: TIPOS_MOVIMENTO_STOCK,
            estados_material: ESTADOS_STOCK_MATERIAL,
            estados_filamento: ESTADOS_FILAMENTO
        });
    });

    // -------------------------------------------------
    // RESUMO GLOBAL
    // -------------------------------------------------

    router.get('/resumo', async (req, res) => {
        try {
            const resumoMateriais = await obterResumoMateriais(deps);
            const resumoFilamentos = await obterResumoFilamentos(deps);
            const movimentosRecentes = await obterMovimentosRecentes(deps, 15);

            res.json({
                materiais: resumoMateriais,
                filamentos: resumoFilamentos,
                geral: {
                    valor_estimado_total: arredondarMoeda(
                        resumoMateriais.valor_estimado_stock +
                        resumoFilamentos.valor_estimado_stock
                    ),
                    total_itens_stock_baixo:
                        resumoMateriais.stock_baixo +
                        resumoFilamentos.quase_vazias,
                    total_itens_esgotados:
                        resumoMateriais.esgotados +
                        resumoFilamentos.esgotadas
                },
                movimentos_recentes: movimentosRecentes
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // VALOR TOTAL EM STOCK
    // -------------------------------------------------

    router.get('/valor', async (req, res) => {
        try {
            const resumoMateriais = await obterResumoMateriais(deps);
            const resumoFilamentos = await obterResumoFilamentos(deps);

            res.json({
                materiais: resumoMateriais.valor_estimado_stock,
                filamentos: resumoFilamentos.valor_estimado_stock,
                total: arredondarMoeda(
                    resumoMateriais.valor_estimado_stock +
                    resumoFilamentos.valor_estimado_stock
                )
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // STOCK BAIXO
    // -------------------------------------------------

    router.get('/baixo', async (req, res) => {
        try {
            const materiais = await dbAll(`
                SELECT *
                FROM materiais_base
                WHERE estado_stock = 'Stock baixo'
                   OR (
                        qtd_minima_stock > 0
                        AND quantidade_disponivel > 0
                        AND quantidade_disponivel <= qtd_minima_stock
                   )
                ORDER BY nome_material ASC
            `);

            const filamentos = await dbAll(`
                SELECT
                    f.*,
                    i.nome AS impressora_nome,
                    i.modelo AS impressora_modelo
                FROM filamentos f
                LEFT JOIN impressoras i ON i.id = f.impressora_id
                WHERE f.estado = 'Quase vazia'
                   OR (
                        f.qtd_minima_stock > 0
                        AND f.peso_restante_gramas > 0
                        AND f.peso_restante_gramas <= f.qtd_minima_stock
                   )
                ORDER BY f.tipo_filamento ASC, f.cor ASC
            `);

            res.json({
                materiais: materiais.map(normalizarMaterialStock),
                filamentos: filamentos.map(normalizarFilamentoStock),
                total: materiais.length + filamentos.length
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // ESGOTADOS
    // -------------------------------------------------

    router.get('/esgotado', async (req, res) => {
        try {
            const materiais = await dbAll(`
                SELECT *
                FROM materiais_base
                WHERE estado_stock = 'Esgotado'
                   OR quantidade_disponivel <= 0
                ORDER BY nome_material ASC
            `);

            const filamentos = await dbAll(`
                SELECT
                    f.*,
                    i.nome AS impressora_nome,
                    i.modelo AS impressora_modelo
                FROM filamentos f
                LEFT JOIN impressoras i ON i.id = f.impressora_id
                WHERE f.estado = 'Esgotada'
                   OR f.peso_restante_gramas <= 0
                ORDER BY f.tipo_filamento ASC, f.cor ASC
            `);

            res.json({
                materiais: materiais.map(normalizarMaterialStock),
                filamentos: filamentos.map(normalizarFilamentoStock),
                total: materiais.length + filamentos.length
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // CONSOLIDADO DE MATERIAIS
    // -------------------------------------------------

    router.get('/consolidado/materiais', async (req, res) => {
        try {
            const rows = await dbAll(`
                SELECT
                    COALESCE(NULLIF(tipo, ''), 'Sem tipo') AS tipo,
                    COALESCE(NULLIF(nome_material, ''), 'Sem nome') AS nome_material,
                    COALESCE(NULLIF(marca, ''), 'Sem marca') AS marca,
                    unidade,
                    COUNT(*) AS total_registos,
                    COALESCE(SUM(quantidade_total), 0) AS quantidade_total,
                    COALESCE(SUM(quantidade_disponivel), 0) AS quantidade_disponivel,
                    COALESCE(SUM(qtd_minima_stock), 0) AS stock_minimo_total,
                    COALESCE(SUM(
                        CASE
                            WHEN unidade = 'kg' THEN quantidade_disponivel * preco_kg
                            WHEN unidade = 'g' THEN (quantidade_disponivel / 1000.0) * preco_kg
                            ELSE quantidade_disponivel * preco
                        END
                    ), 0) AS valor_estimado
                FROM materiais_base
                GROUP BY tipo, nome_material, marca, unidade
                ORDER BY nome_material ASC, marca ASC
            `);

            res.json(rows.map(row => ({
                tipo: row.tipo,
                nome_material: row.nome_material,
                marca: row.marca,
                unidade: row.unidade || 'g',
                total_registos: Number(row.total_registos || 0),
                quantidade_total: arredondarNumero(row.quantidade_total || 0, 3),
                quantidade_disponivel: arredondarNumero(row.quantidade_disponivel || 0, 3),
                stock_minimo_total: arredondarNumero(row.stock_minimo_total || 0, 3),
                valor_estimado: arredondarMoeda(row.valor_estimado || 0),
                estado_stock: calcularEstadoStockMaterial({
                    quantidade_disponivel: row.quantidade_disponivel,
                    qtd_minima_stock: row.stock_minimo_total
                })
            })));

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // CONSOLIDADO DE FILAMENTOS
    // -------------------------------------------------

    router.get('/consolidado/filamentos', async (req, res) => {
        try {
            const rows = await dbAll(`
                SELECT
                    COALESCE(NULLIF(tipo_filamento, ''), 'Sem tipo') AS tipo_filamento,
                    COALESCE(NULLIF(marca, ''), 'Sem marca') AS marca,
                    COALESCE(NULLIF(cor, ''), 'Sem cor') AS cor,
                    COALESCE(NULLIF(cor_hex, ''), '') AS cor_hex,
                    COUNT(*) AS total_bobines,
                    COALESCE(SUM(peso_inicial_gramas), 0) AS peso_inicial_total,
                    COALESCE(SUM(peso_restante_gramas), 0) AS peso_restante_total,
                    COALESCE(SUM((peso_restante_gramas / 1000.0) * preco_kg), 0) AS valor_estimado,
                    COALESCE(SUM(
                        CASE
                            WHEN peso_restante_gramas <= 0 THEN 1
                            ELSE 0
                        END
                    ), 0) AS bobines_esgotadas,
                    COALESCE(SUM(
                        CASE
                            WHEN qtd_minima_stock > 0
                             AND peso_restante_gramas > 0
                             AND peso_restante_gramas <= qtd_minima_stock THEN 1
                            ELSE 0
                        END
                    ), 0) AS bobines_quase_vazias
                FROM filamentos
                WHERE estado != 'Arquivada'
                GROUP BY tipo_filamento, marca, cor, cor_hex
                ORDER BY tipo_filamento ASC, cor ASC, marca ASC
            `);

            res.json(rows.map(row => ({
                tipo_filamento: row.tipo_filamento,
                marca: row.marca,
                cor: row.cor,
                cor_hex: row.cor_hex,
                cor_css: row.cor_hex ? `#${row.cor_hex}` : '',
                total_bobines: Number(row.total_bobines || 0),
                peso_inicial_total: arredondarNumero(row.peso_inicial_total || 0, 2),
                peso_restante_total: arredondarNumero(row.peso_restante_total || 0, 2),
                peso_restante_kg: arredondarNumero((row.peso_restante_total || 0) / 1000, 3),
                valor_estimado: arredondarMoeda(row.valor_estimado || 0),
                bobines_esgotadas: Number(row.bobines_esgotadas || 0),
                bobines_quase_vazias: Number(row.bobines_quase_vazias || 0)
            })));

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // MOVIMENTOS DE STOCK
    // -------------------------------------------------

    router.get('/movimentos', async (req, res) => {
        try {
            const filtro = criarFiltroMovimentos(req.query || {});

            const rows = await dbAll(`
                SELECT
                    sm.*,

                    mb.nome_material AS material_nome,
                    mb.marca AS material_marca,

                    f.nome_material AS filamento_nome,
                    f.tipo_filamento AS filamento_tipo,
                    f.marca AS filamento_marca,
                    f.cor AS filamento_cor,

                    e.cliente AS encomenda_cliente,
                    e.descricao AS encomenda_descricao
                FROM stock_movimentos sm
                LEFT JOIN materiais_base mb ON mb.id = sm.material_id
                LEFT JOIN filamentos f ON f.id = sm.filamento_id
                LEFT JOIN encomendas e ON e.id = sm.encomenda_id
                ${filtro.where}
                ORDER BY sm.criado_em DESC, sm.id DESC
                LIMIT ?
            `, [
                ...filtro.params,
                filtro.limite
            ]);

            res.json(rows.map(normalizarMovimentoStockParaSaida));

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // CRIAR MOVIMENTO CENTRAL DE STOCK
    // -------------------------------------------------

    router.post('/movimento', async (req, res) => {
        try {
            const movimento = normalizarDadosMovimentoStock(req.body || {});
            const validacao = validarMovimentoStock(movimento);

            if (!validacao.valido) {
                return res.status(400).json({
                    erro: validacao.erros[0],
                    erros: validacao.erros
                });
            }

            let resultado = null;

            if (movimento.origem_tipo === 'material') {
                resultado = await aplicarMovimentoMaterial(movimento, deps);
            }

            if (movimento.origem_tipo === 'filamento') {
                resultado = await aplicarMovimentoFilamento(movimento, deps);
            }

            res.json({
                sucesso: true,
                mensagem: 'Movimento de stock registado com sucesso.',
                resultado
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // CONSUMO POR ENCOMENDA
    // -------------------------------------------------

    router.post('/consumir-encomenda', async (req, res) => {
        try {
            const dados = normalizarConsumoEncomenda(req.body || {});
            const validacao = validarConsumoEncomenda(dados);

            if (!validacao.valido) {
                return res.status(400).json({
                    erro: validacao.erros[0],
                    erros: validacao.erros
                });
            }

            const encomenda = await dbGet(`
                SELECT *
                FROM encomendas
                WHERE id = ?
            `, [dados.encomenda_id]);

            if (!encomenda) {
                return res.status(404).json({
                    erro: 'Encomenda não encontrada.'
                });
            }

            const movimento = {
                origem_tipo: dados.origem_tipo,
                origem_id: dados.origem_id,
                tipo_movimento: 'consumo',
                quantidade: dados.quantidade,
                unidade: 'g',
                motivo: dados.motivo || `Consumo associado à encomenda #${dados.encomenda_id}`,
                notas: dados.notas,
                encomenda_id: dados.encomenda_id
            };

            let resultado = null;

            if (dados.origem_tipo === 'material') {
                resultado = await aplicarMovimentoMaterial(movimento, deps);
            }

            if (dados.origem_tipo === 'filamento') {
                resultado = await aplicarMovimentoFilamento(movimento, deps);
            }

            res.json({
                sucesso: true,
                mensagem: 'Consumo registado com sucesso.',
                encomenda_id: dados.encomenda_id,
                resultado
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // MOVIMENTOS DE UMA ENCOMENDA
    // -------------------------------------------------

    router.get('/encomenda/:id', async (req, res) => {
        try {
            const encomenda = await dbGet(`
                SELECT *
                FROM encomendas
                WHERE id = ?
            `, [req.params.id]);

            if (!encomenda) {
                return res.status(404).json({
                    erro: 'Encomenda não encontrada.'
                });
            }

            const movimentos = await dbAll(`
                SELECT
                    sm.*,
                    mb.nome_material AS material_nome,
                    f.nome_material AS filamento_nome,
                    f.tipo_filamento AS filamento_tipo,
                    f.cor AS filamento_cor
                FROM stock_movimentos sm
                LEFT JOIN materiais_base mb ON mb.id = sm.material_id
                LEFT JOIN filamentos f ON f.id = sm.filamento_id
                WHERE sm.encomenda_id = ?
                ORDER BY sm.criado_em DESC, sm.id DESC
            `, [req.params.id]);

            res.json({
                encomenda_id: Number(req.params.id),
                encomenda: {
                    id: encomenda.id,
                    cliente: encomenda.cliente,
                    descricao: encomenda.descricao,
                    estado: encomenda.estado
                },
                movimentos: movimentos.map(normalizarMovimentoStockParaSaida)
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // ITEM DE STOCK
    // -------------------------------------------------

    router.get('/item/:tipo/:id', async (req, res) => {
        try {
            const tipo = normalizarOrigemStock(req.params.tipo);
            const id = Number(req.params.id);

            if (!ORIGENS_STOCK.includes(tipo) || !Number.isInteger(id) || id <= 0) {
                return res.status(400).json({
                    erro: 'Item de stock inválido.'
                });
            }

            if (tipo === 'material') {
                const material = await dbGet(`
                    SELECT *
                    FROM materiais_base
                    WHERE id = ?
                `, [id]);

                if (!material) {
                    return res.status(404).json({
                        erro: 'Material não encontrado.'
                    });
                }

                const movimentos = await dbAll(`
                    SELECT *
                    FROM stock_movimentos
                    WHERE material_id = ?
                    ORDER BY criado_em DESC, id DESC
                    LIMIT 100
                `, [id]);

                return res.json({
                    tipo: 'material',
                    item: normalizarMaterialStock(material),
                    movimentos: movimentos.map(normalizarMovimentoStockParaSaida)
                });
            }

            if (tipo === 'filamento') {
                const filamento = await dbGet(`
                    SELECT
                        f.*,
                        i.nome AS impressora_nome,
                        i.modelo AS impressora_modelo
                    FROM filamentos f
                    LEFT JOIN impressoras i ON i.id = f.impressora_id
                    WHERE f.id = ?
                `, [id]);

                if (!filamento) {
                    return res.status(404).json({
                        erro: 'Filamento não encontrado.'
                    });
                }

                const movimentos = await dbAll(`
                    SELECT *
                    FROM stock_movimentos
                    WHERE filamento_id = ?
                    ORDER BY criado_em DESC, id DESC
                    LIMIT 100
                `, [id]);

                return res.json({
                    tipo: 'filamento',
                    item: normalizarFilamentoStock(filamento),
                    movimentos: movimentos.map(normalizarMovimentoStockParaSaida)
                });
            }

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    return router;
}

function registarRotasStock(app, deps = {}) {
    app.use('/api/stock', criarRotasStock(deps));
}

// =====================================================
// RESUMOS
// =====================================================

async function obterResumoMateriais(deps = {}) {
    const { dbGet } = deps;

    const total = await dbGet(`
        SELECT COUNT(*) AS total
        FROM materiais_base
    `);

    const emStock = await dbGet(`
        SELECT COUNT(*) AS total
        FROM materiais_base
        WHERE quantidade_disponivel > 0
          AND (
                qtd_minima_stock <= 0
                OR quantidade_disponivel > qtd_minima_stock
          )
    `);

    const stockBaixo = await dbGet(`
        SELECT COUNT(*) AS total
        FROM materiais_base
        WHERE quantidade_disponivel > 0
          AND qtd_minima_stock > 0
          AND quantidade_disponivel <= qtd_minima_stock
    `);

    const esgotados = await dbGet(`
        SELECT COUNT(*) AS total
        FROM materiais_base
        WHERE quantidade_disponivel <= 0
    `);

    const valor = await dbGet(`
        SELECT COALESCE(SUM(
            CASE
                WHEN unidade = 'kg' THEN quantidade_disponivel * preco_kg
                WHEN unidade = 'g' THEN (quantidade_disponivel / 1000.0) * preco_kg
                ELSE quantidade_disponivel * preco
            END
        ), 0) AS total
        FROM materiais_base
    `);

    return {
        total: Number(total?.total || 0),
        em_stock: Number(emStock?.total || 0),
        stock_baixo: Number(stockBaixo?.total || 0),
        esgotados: Number(esgotados?.total || 0),
        valor_estimado_stock: arredondarMoeda(valor?.total || 0)
    };
}

async function obterResumoFilamentos(deps = {}) {
    const { dbGet } = deps;

    const total = await dbGet(`
        SELECT COUNT(*) AS total
        FROM filamentos
        WHERE estado != 'Arquivada'
    `);

    const novas = await dbGet(`
        SELECT COUNT(*) AS total
        FROM filamentos
        WHERE estado = 'Nova'
    `);

    const emUso = await dbGet(`
        SELECT COUNT(*) AS total
        FROM filamentos
        WHERE estado = 'Em uso'
    `);

    const quaseVazias = await dbGet(`
        SELECT COUNT(*) AS total
        FROM filamentos
        WHERE peso_restante_gramas > 0
          AND qtd_minima_stock > 0
          AND peso_restante_gramas <= qtd_minima_stock
          AND estado != 'Arquivada'
    `);

    const esgotadas = await dbGet(`
        SELECT COUNT(*) AS total
        FROM filamentos
        WHERE peso_restante_gramas <= 0
          AND estado != 'Arquivada'
    `);

    const peso = await dbGet(`
        SELECT COALESCE(SUM(peso_restante_gramas), 0) AS total
        FROM filamentos
        WHERE estado != 'Arquivada'
    `);

    const valor = await dbGet(`
        SELECT COALESCE(SUM((peso_restante_gramas / 1000.0) * preco_kg), 0) AS total
        FROM filamentos
        WHERE estado != 'Arquivada'
    `);

    return {
        total: Number(total?.total || 0),
        novas: Number(novas?.total || 0),
        em_uso: Number(emUso?.total || 0),
        quase_vazias: Number(quaseVazias?.total || 0),
        esgotadas: Number(esgotadas?.total || 0),
        total_gramas_disponivel: arredondarNumero(peso?.total || 0, 2),
        total_kg_disponivel: arredondarNumero((peso?.total || 0) / 1000, 3),
        valor_estimado_stock: arredondarMoeda(valor?.total || 0)
    };
}

async function obterMovimentosRecentes(deps = {}, limite = 20) {
    const { dbAll } = deps;

    const rows = await dbAll(`
        SELECT
            sm.*,

            mb.nome_material AS material_nome,
            mb.marca AS material_marca,

            f.nome_material AS filamento_nome,
            f.tipo_filamento AS filamento_tipo,
            f.marca AS filamento_marca,
            f.cor AS filamento_cor,

            e.cliente AS encomenda_cliente,
            e.descricao AS encomenda_descricao
        FROM stock_movimentos sm
        LEFT JOIN materiais_base mb ON mb.id = sm.material_id
        LEFT JOIN filamentos f ON f.id = sm.filamento_id
        LEFT JOIN encomendas e ON e.id = sm.encomenda_id
        ORDER BY sm.criado_em DESC, sm.id DESC
        LIMIT ?
    `, [limite]);

    return rows.map(normalizarMovimentoStockParaSaida);
}

// =====================================================
// APLICAR MOVIMENTOS
// =====================================================

async function aplicarMovimentoMaterial(movimento = {}, deps = {}) {
    const {
        dbGet,
        dbRun
    } = deps;

    const material = await dbGet(`
        SELECT *
        FROM materiais_base
        WHERE id = ?
    `, [movimento.origem_id]);

    if (!material) {
        throw new Error('Material não encontrado.');
    }

    const quantidadeAntes = normalizarNumero(material.quantidade_disponivel);
    const quantidadeDepois = calcularQuantidadeDepoisMovimento(quantidadeAntes, movimento);

    if (quantidadeDepois < 0) {
        throw new Error('O movimento deixa o stock do material negativo.');
    }

    const estadoStock = calcularEstadoStockMaterial({
        ...material,
        quantidade_disponivel: quantidadeDepois
    });

    await dbRun(`
        UPDATE materiais_base
        SET quantidade_disponivel = ?,
            estado_stock = ?,
            atualizado_em = CURRENT_TIMESTAMP
        WHERE id = ?
    `, [
        quantidadeDepois,
        estadoStock,
        movimento.origem_id
    ]);

    const movimentoId = await inserirMovimentoStock({
        origem_tipo: 'material',
        origem_id: movimento.origem_id,

        material_id: movimento.origem_id,
        filamento_id: null,
        encomenda_id: movimento.encomenda_id,

        tipo_movimento: movimento.tipo_movimento,
        quantidade: movimento.quantidade,
        unidade: material.unidade || movimento.unidade || 'g',

        quantidade_antes: quantidadeAntes,
        quantidade_depois: quantidadeDepois,

        motivo: movimento.motivo,
        notas: movimento.notas
    }, deps);

    const atualizado = await dbGet(`
        SELECT *
        FROM materiais_base
        WHERE id = ?
    `, [movimento.origem_id]);

    return {
        movimento_id: movimentoId,
        tipo: 'material',
        item: normalizarMaterialStock(atualizado)
    };
}

async function aplicarMovimentoFilamento(movimento = {}, deps = {}) {
    const {
        dbGet,
        dbRun
    } = deps;

    const filamento = await dbGet(`
        SELECT *
        FROM filamentos
        WHERE id = ?
    `, [movimento.origem_id]);

    if (!filamento) {
        throw new Error('Filamento não encontrado.');
    }

    const pesoAntes = normalizarNumero(filamento.peso_restante_gramas);
    const pesoDepois = calcularQuantidadeDepoisMovimento(pesoAntes, movimento);

    if (pesoDepois < 0) {
        throw new Error('O movimento deixa a bobine com peso negativo.');
    }

    const estado = calcularEstadoFilamento({
        ...filamento,
        peso_restante_gramas: pesoDepois
    });

    await dbRun(`
        UPDATE filamentos
        SET peso_restante_gramas = ?,
            estado = ?,
            atualizado_em = CURRENT_TIMESTAMP
        WHERE id = ?
    `, [
        pesoDepois,
        estado,
        movimento.origem_id
    ]);

    const movimentoId = await inserirMovimentoStock({
        origem_tipo: 'filamento',
        origem_id: movimento.origem_id,

        material_id: null,
        filamento_id: movimento.origem_id,
        encomenda_id: movimento.encomenda_id,

        tipo_movimento: movimento.tipo_movimento,
        quantidade: movimento.quantidade,
        unidade: 'g',

        quantidade_antes: pesoAntes,
        quantidade_depois: pesoDepois,

        motivo: movimento.motivo,
        notas: movimento.notas
    }, deps);

    const atualizado = await dbGet(`
        SELECT *
        FROM filamentos
        WHERE id = ?
    `, [movimento.origem_id]);

    return {
        movimento_id: movimentoId,
        tipo: 'filamento',
        item: normalizarFilamentoStock(atualizado)
    };
}

async function inserirMovimentoStock(dados = {}, deps = {}) {
    const { dbRun } = deps;

    const result = await dbRun(`
        INSERT INTO stock_movimentos
        (
            origem_tipo,
            origem_id,

            material_id,
            filamento_id,
            encomenda_id,

            tipo_movimento,
            quantidade,
            unidade,

            quantidade_antes,
            quantidade_depois,

            motivo,
            notas
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
        dados.origem_tipo,
        dados.origem_id || null,

        dados.material_id || null,
        dados.filamento_id || null,
        dados.encomenda_id || null,

        normalizarTipoMovimento(dados.tipo_movimento),
        normalizarNumero(dados.quantidade),
        dados.unidade || 'g',

        normalizarNumero(dados.quantidade_antes),
        normalizarNumero(dados.quantidade_depois),

        String(dados.motivo || '').trim(),
        String(dados.notas || '').trim()
    ]);

    return result.lastID;
}

// =====================================================
// NORMALIZAÇÃO
// =====================================================

function normalizarDadosMovimentoStock(body = {}) {
    return {
        origem_tipo: normalizarOrigemStock(body.origem_tipo || body.origemTipo || body.tipo || ''),
        origem_id: normalizarIdOuNull(body.origem_id ?? body.origemId ?? body.id),

        tipo_movimento: normalizarTipoMovimento(body.tipo_movimento || body.tipoMovimento || 'ajuste'),
        quantidade: normalizarNumero(body.quantidade ?? 0),
        unidade: String(body.unidade || 'g').trim() || 'g',

        motivo: String(body.motivo || '').trim(),
        notas: String(body.notas || '').trim(),

        encomenda_id: normalizarIdOuNull(body.encomenda_id ?? body.encomendaId)
    };
}

function normalizarConsumoEncomenda(body = {}) {
    return {
        encomenda_id: normalizarIdOuNull(body.encomenda_id ?? body.encomendaId),
        origem_tipo: normalizarOrigemStock(body.origem_tipo || body.origemTipo || body.tipo || ''),
        origem_id: normalizarIdOuNull(body.origem_id ?? body.origemId ?? body.id),

        quantidade: normalizarNumero(
            body.quantidade ??
            body.peso_gramas ??
            body.pesoGramas ??
            0
        ),

        motivo: String(body.motivo || '').trim(),
        notas: String(body.notas || '').trim()
    };
}

function normalizarMaterialStock(row = {}) {
    const material = {
        id: row.id,

        nome_material: row.nome_material || '',
        tipo: row.tipo || '',
        marca: row.marca || '',
        referencia: row.referencia || '',

        preco: normalizarNumero(row.preco),
        preco_kg: normalizarNumero(row.preco_kg),

        fornecedor: row.fornecedor || '',
        url: row.url || '',

        quantidade_total: normalizarNumero(row.quantidade_total),
        quantidade_disponivel: normalizarNumero(row.quantidade_disponivel),
        unidade: row.unidade || 'g',
        qtd_minima_stock: normalizarNumero(row.qtd_minima_stock),

        localizacao: row.localizacao || '',
        estado_stock: row.estado_stock || '',

        notas: row.notas || '',

        criado_em: row.criado_em,
        atualizado_em: row.atualizado_em
    };

    material.estado_stock = calcularEstadoStockMaterial(material);
    material.percentagem_stock = calcularPercentagemStockMaterial(material);
    material.valor_estimado_stock = calcularValorMaterial(material);
    material.stock_baixo = material.estado_stock === 'Stock baixo';
    material.esgotado = material.estado_stock === 'Esgotado';

    return material;
}

function normalizarFilamentoStock(row = {}) {
    const filamento = {
        id: row.id,

        nome_material: row.nome_material || '',
        tipo_filamento: row.tipo_filamento || '',
        marca: row.marca || '',
        cor: row.cor || '',
        cor_hex: normalizarCorHex(row.cor_hex || ''),
        cor_css: normalizarCorHex(row.cor_hex || '') ? `#${normalizarCorHex(row.cor_hex || '')}` : '',

        preco_kg: normalizarNumero(row.preco_kg),
        preco_bobine: normalizarNumero(row.preco_bobine),

        peso_inicial_gramas: normalizarNumero(row.peso_inicial_gramas),
        peso_restante_gramas: normalizarNumero(row.peso_restante_gramas),
        peso_bobine_vazia_gramas: normalizarNumero(row.peso_bobine_vazia_gramas),

        qtd_minima_stock: normalizarNumero(row.qtd_minima_stock),

        fornecedor: row.fornecedor || '',
        url: row.url || '',

        impressora_id: row.impressora_id ?? null,
        impressora_nome: row.impressora_nome || '',
        impressora_modelo: row.impressora_modelo || '',
        ams_id: row.ams_id || '',
        ams_slot: row.ams_slot || '',

        localizacao: row.localizacao || '',
        estado: row.estado || '',

        notas: row.notas || '',

        criado_em: row.criado_em,
        atualizado_em: row.atualizado_em
    };

    filamento.estado = calcularEstadoFilamento(filamento);
    filamento.percentagem_restante = calcularPercentagemFilamento(filamento);
    filamento.valor_estimado_stock = calcularValorFilamento(filamento);
    filamento.peso_usado_gramas = Math.max(
        0,
        arredondarNumero(filamento.peso_inicial_gramas - filamento.peso_restante_gramas, 2)
    );

    filamento.quase_vazia = filamento.estado === 'Quase vazia';
    filamento.esgotada = filamento.estado === 'Esgotada';
    filamento.em_ams = Boolean(
        filamento.impressora_id ||
        filamento.ams_id ||
        filamento.ams_slot
    );

    return filamento;
}

function normalizarMovimentoStockParaSaida(row = {}) {
    return {
        id: row.id,

        origem_tipo: row.origem_tipo || '',
        origem_id: row.origem_id ?? null,

        material_id: row.material_id ?? null,
        material_nome: row.material_nome || '',
        material_marca: row.material_marca || '',

        filamento_id: row.filamento_id ?? null,
        filamento_nome: row.filamento_nome || '',
        filamento_tipo: row.filamento_tipo || '',
        filamento_marca: row.filamento_marca || '',
        filamento_cor: row.filamento_cor || '',

        encomenda_id: row.encomenda_id ?? null,
        encomenda_cliente: row.encomenda_cliente || '',
        encomenda_descricao: row.encomenda_descricao || '',

        tipo_movimento: row.tipo_movimento || '',
        quantidade: normalizarNumero(row.quantidade),
        unidade: row.unidade || 'g',

        quantidade_antes: normalizarNumero(row.quantidade_antes),
        quantidade_depois: normalizarNumero(row.quantidade_depois),

        motivo: row.motivo || '',
        notas: row.notas || '',

        criado_em: row.criado_em
    };
}

// =====================================================
// CÁLCULOS
// =====================================================

function calcularEstadoStockMaterial(material = {}) {
    const quantidade = normalizarNumero(material.quantidade_disponivel);
    const minimo = normalizarNumero(material.qtd_minima_stock);

    if (quantidade <= 0) {
        return 'Esgotado';
    }

    if (minimo > 0 && quantidade <= minimo) {
        return 'Stock baixo';
    }

    return 'Em stock';
}

function calcularEstadoFilamento(filamento = {}) {
    const estadoManual = String(filamento.estado || '').trim();

    if (estadoManual === 'Arquivada') {
        return 'Arquivada';
    }

    const pesoRestante = normalizarNumero(filamento.peso_restante_gramas);
    const pesoInicial = normalizarNumero(filamento.peso_inicial_gramas);
    const minimo = normalizarNumero(filamento.qtd_minima_stock);

    if (pesoRestante <= 0) {
        return 'Esgotada';
    }

    if (minimo > 0 && pesoRestante <= minimo) {
        return 'Quase vazia';
    }

    if (
        estadoManual === 'Em uso' ||
        filamento.impressora_id ||
        filamento.ams_id ||
        filamento.ams_slot
    ) {
        return 'Em uso';
    }

    if (pesoInicial > 0 && pesoRestante >= pesoInicial) {
        return 'Nova';
    }

    return 'Em uso';
}

function calcularPercentagemStockMaterial(material = {}) {
    const total = normalizarNumero(material.quantidade_total);
    const disponivel = normalizarNumero(material.quantidade_disponivel);

    if (total <= 0) {
        return disponivel > 0 ? 100 : 0;
    }

    return Math.max(
        0,
        Math.min(100, arredondarNumero((disponivel / total) * 100, 2))
    );
}

function calcularPercentagemFilamento(filamento = {}) {
    const inicial = normalizarNumero(filamento.peso_inicial_gramas);
    const restante = normalizarNumero(filamento.peso_restante_gramas);

    if (inicial <= 0) {
        return restante > 0 ? 100 : 0;
    }

    return Math.max(
        0,
        Math.min(100, arredondarNumero((restante / inicial) * 100, 2))
    );
}

function calcularValorMaterial(material = {}) {
    const unidade = String(material.unidade || 'g').toLowerCase();
    const quantidade = normalizarNumero(material.quantidade_disponivel);
    const precoKg = normalizarNumero(material.preco_kg);
    const preco = normalizarNumero(material.preco);

    if (unidade === 'kg') {
        return arredondarMoeda(quantidade * precoKg);
    }

    if (unidade === 'g') {
        return arredondarMoeda((quantidade / 1000) * precoKg);
    }

    return arredondarMoeda(quantidade * preco);
}

function calcularValorFilamento(filamento = {}) {
    const restante = normalizarNumero(filamento.peso_restante_gramas);
    const precoKg = normalizarNumero(filamento.preco_kg);

    return arredondarMoeda((restante / 1000) * precoKg);
}

function calcularQuantidadeDepoisMovimento(quantidadeAntes, movimento = {}) {
    const antes = normalizarNumero(quantidadeAntes);
    const quantidade = normalizarNumero(movimento.quantidade);
    const tipo = normalizarTipoMovimento(movimento.tipo_movimento);

    if (tipo === 'entrada') {
        return arredondarNumero(antes + quantidade, 3);
    }

    if (
        tipo === 'saida' ||
        tipo === 'perda' ||
        tipo === 'consumo'
    ) {
        return arredondarNumero(antes - quantidade, 3);
    }

    if (tipo === 'ajuste' || tipo === 'correcao') {
        return arredondarNumero(antes + quantidade, 3);
    }

    return antes;
}

// =====================================================
// FILTROS
// =====================================================

function criarFiltroMovimentos(query = {}) {
    const where = [];
    const params = [];

    const limite = Math.min(
        Math.max(Number(query.limite || query.limit || 100), 1),
        500
    );

    if (query.origem_tipo || query.origemTipo) {
        where.push(`sm.origem_tipo = ?`);
        params.push(normalizarOrigemStock(query.origem_tipo || query.origemTipo));
    }

    if (query.tipo_movimento || query.tipoMovimento) {
        where.push(`sm.tipo_movimento = ?`);
        params.push(normalizarTipoMovimento(query.tipo_movimento || query.tipoMovimento));
    }

    if (query.material_id || query.materialId) {
        where.push(`sm.material_id = ?`);
        params.push(Number(query.material_id || query.materialId));
    }

    if (query.filamento_id || query.filamentoId) {
        where.push(`sm.filamento_id = ?`);
        params.push(Number(query.filamento_id || query.filamentoId));
    }

    if (query.encomenda_id || query.encomendaId) {
        where.push(`sm.encomenda_id = ?`);
        params.push(Number(query.encomenda_id || query.encomendaId));
    }

    if (query.data_inicio || query.dataInicio) {
        where.push(`date(sm.criado_em) >= date(?)`);
        params.push(normalizarData(query.data_inicio || query.dataInicio));
    }

    if (query.data_fim || query.dataFim) {
        where.push(`date(sm.criado_em) <= date(?)`);
        params.push(normalizarData(query.data_fim || query.dataFim));
    }

    const pesquisa = String(query.q || query.pesquisa || '').trim();

    if (pesquisa) {
        where.push(`
            (
                sm.motivo LIKE ?
                OR sm.notas LIKE ?
                OR mb.nome_material LIKE ?
                OR f.nome_material LIKE ?
                OR f.tipo_filamento LIKE ?
                OR f.cor LIKE ?
                OR e.cliente LIKE ?
                OR e.descricao LIKE ?
            )
        `);

        const termo = `%${pesquisa}%`;

        params.push(termo, termo, termo, termo, termo, termo, termo, termo);
    }

    return {
        where: where.length ? `WHERE ${where.join(' AND ')}` : '',
        params,
        limite
    };
}

// =====================================================
// VALIDAÇÕES
// =====================================================

function validarMovimentoStock(dados = {}) {
    const erros = [];

    if (!ORIGENS_STOCK.includes(dados.origem_tipo)) {
        erros.push('Origem de stock inválida.');
    }

    if (!dados.origem_id) {
        erros.push('ID da origem de stock em falta.');
    }

    if (!TIPOS_MOVIMENTO_STOCK.includes(dados.tipo_movimento)) {
        erros.push('Tipo de movimento inválido.');
    }

    if (dados.quantidade <= 0 && !['ajuste', 'correcao'].includes(dados.tipo_movimento)) {
        erros.push('A quantidade tem de ser superior a zero.');
    }

    if (dados.quantidade === 0 && ['ajuste', 'correcao'].includes(dados.tipo_movimento)) {
        erros.push('O ajuste não pode ser zero.');
    }

    return {
        valido: erros.length === 0,
        erros
    };
}

function validarConsumoEncomenda(dados = {}) {
    const erros = [];

    if (!dados.encomenda_id) {
        erros.push('ID da encomenda em falta.');
    }

    if (!ORIGENS_STOCK.includes(dados.origem_tipo)) {
        erros.push('Origem de stock inválida.');
    }

    if (!dados.origem_id) {
        erros.push('ID da origem de stock em falta.');
    }

    if (dados.quantidade <= 0) {
        erros.push('A quantidade consumida tem de ser superior a zero.');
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
            throw new Error(`modules/stock.js: falta dependência ${nome}.`);
        }
    });
}

// =====================================================
// HELPERS GERAIS
// =====================================================

function normalizarOrigemStock(valor) {
    const texto = String(valor || '')
        .trim()
        .toLowerCase();

    const mapa = {
        material: 'material',
        materiais: 'material',
        materia: 'material',
        filamento: 'filamento',
        filamentos: 'filamento',
        bobine: 'filamento',
        bobina: 'filamento'
    };

    return mapa[texto] || '';
}

function normalizarTipoMovimento(valor) {
    const texto = String(valor || 'ajuste')
        .trim()
        .toLowerCase()
        .replace('ç', 'c')
        .replace('ã', 'a');

    const mapa = {
        entrada: 'entrada',
        saida: 'saida',
        saída: 'saida',
        ajuste: 'ajuste',
        perda: 'perda',
        consumo: 'consumo',
        correcao: 'correcao',
        correção: 'correcao'
    };

    return mapa[texto] || 'ajuste';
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

function normalizarCorHex(cor) {
    if (cor === null || cor === undefined) return '';

    let valor = String(cor).trim();

    if (!valor) return '';

    valor = valor.replace(/^#/, '');

    if (/^[0-9a-fA-F]{6}$/.test(valor)) {
        return valor.toUpperCase();
    }

    if (/^[0-9a-fA-F]{8}$/.test(valor)) {
        return valor.substring(0, 6).toUpperCase();
    }

    return '';
}

function arredondarMoeda(valor) {
    return Math.round(normalizarNumero(valor) * 100) / 100;
}

function arredondarNumero(valor, casas = 2) {
    const numero = normalizarNumero(valor);
    const factor = Math.pow(10, casas);

    return Math.round(numero * factor) / factor;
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
    criarRotasStock,
    registarRotasStock,

    obterResumoMateriais,
    obterResumoFilamentos,
    obterMovimentosRecentes,

    aplicarMovimentoMaterial,
    aplicarMovimentoFilamento,
    inserirMovimentoStock,

    normalizarDadosMovimentoStock,
    normalizarConsumoEncomenda,
    normalizarMaterialStock,
    normalizarFilamentoStock,
    normalizarMovimentoStockParaSaida,

    calcularEstadoStockMaterial,
    calcularEstadoFilamento,
    calcularPercentagemStockMaterial,
    calcularPercentagemFilamento,
    calcularValorMaterial,
    calcularValorFilamento,
    calcularQuantidadeDepoisMovimento,

    criarFiltroMovimentos,

    validarMovimentoStock,
    validarConsumoEncomenda,

    ORIGENS_STOCK,
    TIPOS_MOVIMENTO_STOCK,
    ESTADOS_STOCK_MATERIAL,
    ESTADOS_FILAMENTO
};