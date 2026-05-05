// =====================================================
// 3D MANAGER - FILAMENTOS.JS
// Gestão de filamentos / bobines físicas, stock e AMS
// Uso interno do app.js
// =====================================================

'use strict';

const express = require('express');

// =====================================================
// CONFIGURAÇÕES
// =====================================================

const ESTADOS_FILAMENTO = [
    'Nova',
    'Em uso',
    'Quase vazia',
    'Esgotada',
    'Arquivada'
];

const TIPOS_FILAMENTO = [
    'PLA',
    'PLA+',
    'PETG',
    'ABS',
    'ASA',
    'TPU',
    'PA',
    'PC',
    'PVA',
    'Bambu PLA',
    'Bambu PETG',
    'Outro'
];

const TIPOS_MOVIMENTO_STOCK = [
    'entrada',
    'saida',
    'ajuste',
    'perda',
    'consumo',
    'correcao'
];

// =====================================================
// ROTAS
// =====================================================

function criarRotasFilamentos(deps = {}) {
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
            estados: ESTADOS_FILAMENTO,
            tipos_filamento: TIPOS_FILAMENTO,
            tipos_movimento_stock: TIPOS_MOVIMENTO_STOCK
        });
    });

    // -------------------------------------------------
    // RESUMO
    // -------------------------------------------------

    router.get('/resumo', async (req, res) => {
        try {
            const total = await dbGet(`
                SELECT COUNT(*) AS total
                FROM filamentos
            `);

            const emUso = await dbGet(`
                SELECT COUNT(*) AS total
                FROM filamentos
                WHERE estado = 'Em uso'
            `);

            const novas = await dbGet(`
                SELECT COUNT(*) AS total
                FROM filamentos
                WHERE estado = 'Nova'
            `);

            const quaseVazias = await dbGet(`
                SELECT COUNT(*) AS total
                FROM filamentos
                WHERE estado = 'Quase vazia'
            `);

            const esgotadas = await dbGet(`
                SELECT COUNT(*) AS total
                FROM filamentos
                WHERE estado = 'Esgotada'
            `);

            const totalGramas = await dbGet(`
                SELECT COALESCE(SUM(peso_restante_gramas), 0) AS total
                FROM filamentos
                WHERE estado != 'Arquivada'
            `);

            const valorStock = await dbGet(`
                SELECT COALESCE(SUM((peso_restante_gramas / 1000.0) * preco_kg), 0) AS total
                FROM filamentos
                WHERE estado != 'Arquivada'
            `);

            const porMaterial = await dbAll(`
                SELECT
                    tipo_filamento,
                    COUNT(*) AS total_bobines,
                    COALESCE(SUM(peso_restante_gramas), 0) AS total_gramas
                FROM filamentos
                WHERE estado != 'Arquivada'
                GROUP BY tipo_filamento
                ORDER BY total_gramas DESC
            `);

            const porEstado = await dbAll(`
                SELECT estado, COUNT(*) AS total
                FROM filamentos
                GROUP BY estado
                ORDER BY
                    CASE estado
                        WHEN 'Esgotada' THEN 1
                        WHEN 'Quase vazia' THEN 2
                        WHEN 'Em uso' THEN 3
                        WHEN 'Nova' THEN 4
                        WHEN 'Arquivada' THEN 5
                        ELSE 6
                    END ASC
            `);

            const porCor = await dbAll(`
                SELECT
                    cor,
                    cor_hex,
                    COUNT(*) AS total_bobines,
                    COALESCE(SUM(peso_restante_gramas), 0) AS total_gramas
                FROM filamentos
                WHERE estado != 'Arquivada'
                GROUP BY cor, cor_hex
                ORDER BY total_gramas DESC
                LIMIT 30
            `);

            res.json({
                total: Number(total?.total || 0),
                novas: Number(novas?.total || 0),
                em_uso: Number(emUso?.total || 0),
                quase_vazias: Number(quaseVazias?.total || 0),
                esgotadas: Number(esgotadas?.total || 0),
                total_gramas_disponivel: arredondarNumero(totalGramas?.total || 0, 2),
                total_kg_disponivel: arredondarNumero((totalGramas?.total || 0) / 1000, 3),
                valor_estimado_stock: arredondarMoeda(valorStock?.total || 0),
                por_material: porMaterial.map(item => ({
                    tipo_filamento: item.tipo_filamento || 'Sem tipo',
                    total_bobines: Number(item.total_bobines || 0),
                    total_gramas: arredondarNumero(item.total_gramas || 0, 2),
                    total_kg: arredondarNumero((item.total_gramas || 0) / 1000, 3)
                })),
                por_estado: porEstado,
                por_cor: porCor.map(item => ({
                    cor: item.cor || '',
                    cor_hex: item.cor_hex || '',
                    total_bobines: Number(item.total_bobines || 0),
                    total_gramas: arredondarNumero(item.total_gramas || 0, 2),
                    total_kg: arredondarNumero((item.total_gramas || 0) / 1000, 3)
                }))
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // LISTAR FILAMENTOS
    // -------------------------------------------------

    router.get('/', async (req, res) => {
        try {
            const filtro = criarFiltroListagem(req.query || {});

            const rows = await dbAll(`
                SELECT
                    f.*,
                    i.nome AS impressora_nome,
                    i.modelo AS impressora_modelo
                FROM filamentos f
                LEFT JOIN impressoras i ON i.id = f.impressora_id
                ${filtro.where}
                ORDER BY
                    CASE f.estado
                        WHEN 'Esgotada' THEN 1
                        WHEN 'Quase vazia' THEN 2
                        WHEN 'Em uso' THEN 3
                        WHEN 'Nova' THEN 4
                        WHEN 'Arquivada' THEN 5
                        ELSE 6
                    END ASC,
                    f.tipo_filamento ASC,
                    f.cor ASC,
                    f.marca ASC,
                    f.criado_em DESC
            `, filtro.params);

            res.json(rows.map(normalizarFilamentoParaSaida));

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // OBTER UM FILAMENTO
    // -------------------------------------------------

    router.get('/:id', async (req, res) => {
        try {
            const filamento = await obterFilamentoOu404(req.params.id, res, deps);
            if (!filamento) return;

            const movimentos = await obterMovimentosFilamento(req.params.id, deps);

            res.json({
                ...normalizarFilamentoParaSaida(filamento),
                movimentos
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // CRIAR FILAMENTO / BOBINE
    // -------------------------------------------------

    router.post('/', async (req, res) => {
        try {
            const dados = normalizarDadosFilamento(req.body || {});
            const validacao = validarFilamento(dados);

            if (!validacao.valido) {
                return res.status(400).json({
                    erro: validacao.erros[0],
                    erros: validacao.erros
                });
            }

            dados.estado = calcularEstadoFilamento(dados);

            const result = await dbRun(`
                INSERT INTO filamentos
                (
                    nome_material,
                    tipo_filamento,
                    marca,
                    cor,
                    cor_hex,

                    preco_kg,
                    preco_bobine,

                    peso_inicial_gramas,
                    peso_restante_gramas,
                    peso_bobine_vazia_gramas,

                    qtd_minima_stock,

                    fornecedor,
                    url,

                    impressora_id,
                    ams_id,
                    ams_slot,

                    localizacao,
                    estado,

                    notas,
                    atualizado_em
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
            `, [
                dados.nome_material,
                dados.tipo_filamento,
                dados.marca,
                dados.cor,
                dados.cor_hex,

                dados.preco_kg,
                dados.preco_bobine,

                dados.peso_inicial_gramas,
                dados.peso_restante_gramas,
                dados.peso_bobine_vazia_gramas,

                dados.qtd_minima_stock,

                dados.fornecedor,
                dados.url,

                dados.impressora_id,
                dados.ams_id,
                dados.ams_slot,

                dados.localizacao,
                dados.estado,

                dados.notas
            ]);

            if (dados.peso_restante_gramas > 0) {
                await registarMovimentoFilamento({
                    filamento_id: result.lastID,
                    tipo_movimento: 'entrada',
                    quantidade: dados.peso_restante_gramas,
                    unidade: 'g',
                    quantidade_antes: 0,
                    quantidade_depois: dados.peso_restante_gramas,
                    motivo: 'Stock inicial',
                    notas: 'Movimento criado automaticamente ao criar a bobine.'
                }, deps);
            }

            const filamentoCriado = await dbGet(`
                SELECT *
                FROM filamentos
                WHERE id = ?
            `, [result.lastID]);

            res.json({
                sucesso: true,
                id: result.lastID,
                mensagem: 'Filamento guardado com sucesso.',
                filamento: normalizarFilamentoParaSaida(filamentoCriado)
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // EDITAR FILAMENTO
    // -------------------------------------------------

    router.put('/:id', async (req, res) => {
        try {
            const existente = await obterFilamentoOu404(req.params.id, res, deps);
            if (!existente) return;

            const dados = normalizarDadosFilamento({
                ...normalizarFilamentoParaSaida(existente),
                ...req.body
            });

            const validacao = validarFilamento(dados);

            if (!validacao.valido) {
                return res.status(400).json({
                    erro: validacao.erros[0],
                    erros: validacao.erros
                });
            }

            const pesoAntes = normalizarNumero(existente.peso_restante_gramas);
            const pesoDepois = dados.peso_restante_gramas;

            dados.estado = calcularEstadoFilamento(dados);

            await dbRun(`
                UPDATE filamentos
                SET
                    nome_material = ?,
                    tipo_filamento = ?,
                    marca = ?,
                    cor = ?,
                    cor_hex = ?,

                    preco_kg = ?,
                    preco_bobine = ?,

                    peso_inicial_gramas = ?,
                    peso_restante_gramas = ?,
                    peso_bobine_vazia_gramas = ?,

                    qtd_minima_stock = ?,

                    fornecedor = ?,
                    url = ?,

                    impressora_id = ?,
                    ams_id = ?,
                    ams_slot = ?,

                    localizacao = ?,
                    estado = ?,

                    notas = ?,
                    atualizado_em = CURRENT_TIMESTAMP
                WHERE id = ?
            `, [
                dados.nome_material,
                dados.tipo_filamento,
                dados.marca,
                dados.cor,
                dados.cor_hex,

                dados.preco_kg,
                dados.preco_bobine,

                dados.peso_inicial_gramas,
                dados.peso_restante_gramas,
                dados.peso_bobine_vazia_gramas,

                dados.qtd_minima_stock,

                dados.fornecedor,
                dados.url,

                dados.impressora_id,
                dados.ams_id,
                dados.ams_slot,

                dados.localizacao,
                dados.estado,

                dados.notas,
                req.params.id
            ]);

            if (pesoAntes !== pesoDepois) {
                await registarMovimentoFilamento({
                    filamento_id: req.params.id,
                    tipo_movimento: 'ajuste',
                    quantidade: pesoDepois - pesoAntes,
                    unidade: 'g',
                    quantidade_antes: pesoAntes,
                    quantidade_depois: pesoDepois,
                    motivo: 'Ajuste manual',
                    notas: 'Peso restante alterado durante a edição da bobine.'
                }, deps);
            }

            const filamentoAtualizado = await dbGet(`
                SELECT *
                FROM filamentos
                WHERE id = ?
            `, [req.params.id]);

            res.json({
                sucesso: true,
                mensagem: 'Filamento actualizado com sucesso.',
                filamento: normalizarFilamentoParaSaida(filamentoAtualizado)
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // MOVIMENTO DE STOCK DA BOBINE
    // -------------------------------------------------

    router.post('/:id/stock', async (req, res) => {
        try {
            const filamento = await obterFilamentoOu404(req.params.id, res, deps);
            if (!filamento) return;

            const movimento = normalizarDadosMovimentoStock(req.body || {});
            const validacao = validarMovimentoStock(movimento);

            if (!validacao.valido) {
                return res.status(400).json({
                    erro: validacao.erros[0],
                    erros: validacao.erros
                });
            }

            const pesoAntes = normalizarNumero(filamento.peso_restante_gramas);
            const pesoDepois = calcularPesoDepoisMovimento(pesoAntes, movimento);

            if (pesoDepois < 0) {
                return res.status(400).json({
                    erro: 'O movimento deixa a bobine com peso negativo.'
                });
            }

            const estadoAtualizado = calcularEstadoFilamento({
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
                estadoAtualizado,
                req.params.id
            ]);

            await registarMovimentoFilamento({
                filamento_id: req.params.id,
                tipo_movimento: movimento.tipo_movimento,
                quantidade: movimento.quantidade,
                unidade: 'g',
                quantidade_antes: pesoAntes,
                quantidade_depois: pesoDepois,
                motivo: movimento.motivo,
                notas: movimento.notas,
                encomenda_id: movimento.encomenda_id
            }, deps);

            const filamentoAtualizado = await dbGet(`
                SELECT *
                FROM filamentos
                WHERE id = ?
            `, [req.params.id]);

            res.json({
                sucesso: true,
                mensagem: 'Movimento de stock registado com sucesso.',
                filamento: normalizarFilamentoParaSaida(filamentoAtualizado)
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // HISTÓRICO DE STOCK
    // -------------------------------------------------

    router.get('/:id/stock', async (req, res) => {
        try {
            const filamento = await obterFilamentoOu404(req.params.id, res, deps);
            if (!filamento) return;

            const movimentos = await obterMovimentosFilamento(req.params.id, deps);

            res.json({
                filamento: normalizarFilamentoParaSaida(filamento),
                movimentos
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // ASSOCIAR A IMPRESSORA / AMS
    // -------------------------------------------------

    router.patch('/:id/ams', async (req, res) => {
        try {
            const filamento = await obterFilamentoOu404(req.params.id, res, deps);
            if (!filamento) return;

            const impressoraId = normalizarIdOuNull(req.body.impressora_id ?? req.body.impressoraId);
            const amsId = String(req.body.ams_id || req.body.amsId || '').trim();
            const amsSlot = String(req.body.ams_slot || req.body.amsSlot || '').trim();

            await dbRun(`
                UPDATE filamentos
                SET impressora_id = ?,
                    ams_id = ?,
                    ams_slot = ?,
                    estado = ?,
                    atualizado_em = CURRENT_TIMESTAMP
                WHERE id = ?
            `, [
                impressoraId,
                amsId,
                amsSlot,
                calcularEstadoFilamento({
                    ...filamento,
                    estado: 'Em uso',
                    impressora_id: impressoraId,
                    ams_id: amsId,
                    ams_slot: amsSlot
                }),
                req.params.id
            ]);

            const atualizado = await dbGet(`
                SELECT *
                FROM filamentos
                WHERE id = ?
            `, [req.params.id]);

            res.json({
                sucesso: true,
                mensagem: 'Filamento associado ao AMS/impressora com sucesso.',
                filamento: normalizarFilamentoParaSaida(atualizado)
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // REMOVER DA IMPRESSORA / AMS
    // -------------------------------------------------

    router.patch('/:id/remover-ams', async (req, res) => {
        try {
            const filamento = await obterFilamentoOu404(req.params.id, res, deps);
            if (!filamento) return;

            await dbRun(`
                UPDATE filamentos
                SET impressora_id = NULL,
                    ams_id = '',
                    ams_slot = '',
                    estado = ?,
                    atualizado_em = CURRENT_TIMESTAMP
                WHERE id = ?
            `, [
                calcularEstadoFilamento({
                    ...filamento,
                    impressora_id: null,
                    ams_id: '',
                    ams_slot: ''
                }),
                req.params.id
            ]);

            const atualizado = await dbGet(`
                SELECT *
                FROM filamentos
                WHERE id = ?
            `, [req.params.id]);

            res.json({
                sucesso: true,
                mensagem: 'Filamento removido do AMS/impressora com sucesso.',
                filamento: normalizarFilamentoParaSaida(atualizado)
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // ARQUIVAR
    // -------------------------------------------------

    router.patch('/:id/arquivar', async (req, res) => {
        try {
            const filamento = await obterFilamentoOu404(req.params.id, res, deps);
            if (!filamento) return;

            await dbRun(`
                UPDATE filamentos
                SET estado = 'Arquivada',
                    atualizado_em = CURRENT_TIMESTAMP
                WHERE id = ?
            `, [req.params.id]);

            res.json({
                sucesso: true,
                mensagem: 'Filamento arquivado com sucesso.'
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // APAGAR FILAMENTO
    // -------------------------------------------------

    router.delete('/:id', async (req, res) => {
        try {
            const filamento = await obterFilamentoOu404(req.params.id, res, deps);
            if (!filamento) return;

            await dbRun(`
                DELETE FROM stock_movimentos
                WHERE filamento_id = ?
            `, [req.params.id]);

            await dbRun(`
                DELETE FROM filamentos
                WHERE id = ?
            `, [req.params.id]);

            res.json({
                sucesso: true,
                mensagem: 'Filamento eliminado com sucesso.'
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    return router;
}

function registarRotasFilamentos(app, deps = {}) {
    app.use('/api/filamentos', criarRotasFilamentos(deps));
}

// =====================================================
// NORMALIZAÇÃO
// =====================================================

function normalizarDadosFilamento(body = {}) {
    const pesoInicial = normalizarNumero(
        body.peso_inicial_gramas ??
        body.pesoInicialGramas ??
        body.peso_inicial ??
        body.pesoInicial ??
        1000
    );

    const pesoRestanteRecebido =
        body.peso_restante_gramas ??
        body.pesoRestanteGramas ??
        body.peso_restante ??
        body.pesoRestante ??
        null;

    const pesoRestante = pesoRestanteRecebido === null || pesoRestanteRecebido === undefined || pesoRestanteRecebido === ''
        ? pesoInicial
        : normalizarNumero(pesoRestanteRecebido);

    const tipo = String(body.tipo_filamento || body.tipoFilamento || body.tipo || '').trim();

    return {
        nome_material: String(
            body.nome_material ||
            body.nomeMaterial ||
            body.nome ||
            criarNomeMaterialAutomatico(body)
        ).trim(),

        tipo_filamento: tipo,
        marca: String(body.marca || '').trim(),
        cor: String(body.cor || '').trim(),
        cor_hex: normalizarCorHex(body.cor_hex || body.corHex || ''),

        preco_kg: normalizarNumero(body.preco_kg ?? body.precoKg ?? 0),
        preco_bobine: normalizarNumero(body.preco_bobine ?? body.precoBobine ?? 0),

        peso_inicial_gramas: pesoInicial,
        peso_restante_gramas: pesoRestante,
        peso_bobine_vazia_gramas: normalizarNumero(
            body.peso_bobine_vazia_gramas ??
            body.pesoBobineVaziaGramas ??
            body.peso_bobine_vazia ??
            body.pesoBobineVazia ??
            0
        ),

        qtd_minima_stock: normalizarNumero(
            body.qtd_minima_stock ??
            body.qtdMinimaStock ??
            body.stock_minimo ??
            body.stockMinimo ??
            100
        ),

        fornecedor: String(body.fornecedor || '').trim(),
        url: String(body.url || '').trim(),

        impressora_id: normalizarIdOuNull(body.impressora_id ?? body.impressoraId),
        ams_id: String(body.ams_id || body.amsId || '').trim(),
        ams_slot: String(body.ams_slot || body.amsSlot || '').trim(),

        localizacao: String(body.localizacao || '').trim(),
        estado: normalizarEstadoFilamento(body.estado || ''),

        notas: String(body.notas || '').trim()
    };
}

function criarNomeMaterialAutomatico(body = {}) {
    const tipo = String(body.tipo_filamento || body.tipoFilamento || body.tipo || '').trim();
    const marca = String(body.marca || '').trim();
    const cor = String(body.cor || '').trim();

    return [tipo, marca, cor]
        .filter(Boolean)
        .join(' ')
        .trim();
}

function normalizarFilamentoParaSaida(row = {}) {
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
        estado: row.estado || 'Nova',

        notas: row.notas || '',

        criado_em: row.criado_em,
        atualizado_em: row.atualizado_em
    };

    filamento.estado = calcularEstadoFilamento(filamento);
    filamento.percentagem_restante = calcularPercentagemRestante(filamento);
    filamento.valor_restante = calcularValorRestanteFilamento(filamento);
    filamento.peso_usado_gramas = calcularPesoUsado(filamento);

    filamento.quase_vazia = filamento.estado === 'Quase vazia';
    filamento.esgotada = filamento.estado === 'Esgotada';
    filamento.em_ams = Boolean(filamento.impressora_id || filamento.ams_id || filamento.ams_slot);

    return filamento;
}

function normalizarDadosMovimentoStock(body = {}) {
    return {
        tipo_movimento: normalizarTipoMovimento(body.tipo_movimento || body.tipoMovimento || 'ajuste'),
        quantidade: normalizarNumero(body.quantidade ?? 0),
        unidade: 'g',

        motivo: String(body.motivo || '').trim(),
        notas: String(body.notas || '').trim(),

        encomenda_id: normalizarIdOuNull(body.encomenda_id ?? body.encomendaId)
    };
}

function normalizarMovimentoStockParaSaida(row = {}) {
    return {
        id: row.id,

        origem_tipo: row.origem_tipo || '',
        origem_id: row.origem_id ?? null,

        material_id: row.material_id ?? null,
        filamento_id: row.filamento_id ?? null,
        encomenda_id: row.encomenda_id ?? null,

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
// STOCK / CÁLCULOS
// =====================================================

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

function calcularPercentagemRestante(filamento = {}) {
    const inicial = normalizarNumero(filamento.peso_inicial_gramas);
    const restante = normalizarNumero(filamento.peso_restante_gramas);

    if (inicial <= 0) {
        return restante > 0 ? 100 : 0;
    }

    const percentagem = (restante / inicial) * 100;

    return Math.max(0, Math.min(100, arredondarNumero(percentagem, 2)));
}

function calcularValorRestanteFilamento(filamento = {}) {
    const restante = normalizarNumero(filamento.peso_restante_gramas);
    const precoKg = normalizarNumero(filamento.preco_kg);

    return arredondarMoeda((restante / 1000) * precoKg);
}

function calcularPesoUsado(filamento = {}) {
    const inicial = normalizarNumero(filamento.peso_inicial_gramas);
    const restante = normalizarNumero(filamento.peso_restante_gramas);

    return Math.max(0, arredondarNumero(inicial - restante, 2));
}

function calcularPesoDepoisMovimento(pesoAntes, movimento = {}) {
    const antes = normalizarNumero(pesoAntes);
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

async function registarMovimentoFilamento(dados = {}, deps = {}) {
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
        'filamento',
        dados.filamento_id || null,

        null,
        dados.filamento_id || null,
        dados.encomenda_id || null,

        normalizarTipoMovimento(dados.tipo_movimento),
        normalizarNumero(dados.quantidade),
        'g',

        normalizarNumero(dados.quantidade_antes),
        normalizarNumero(dados.quantidade_depois),

        String(dados.motivo || '').trim(),
        String(dados.notas || '').trim()
    ]);

    return result.lastID;
}

async function obterMovimentosFilamento(filamentoId, deps = {}) {
    const { dbAll } = deps;

    const rows = await dbAll(`
        SELECT *
        FROM stock_movimentos
        WHERE filamento_id = ?
        ORDER BY criado_em DESC, id DESC
        LIMIT 100
    `, [filamentoId]);

    return rows.map(normalizarMovimentoStockParaSaida);
}

// =====================================================
// BUSCAS / FILTROS
// =====================================================

async function obterFilamentoOu404(id, res, deps = {}) {
    const { dbGet } = deps;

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
        res.status(404).json({
            erro: 'Filamento não encontrado.'
        });

        return null;
    }

    return filamento;
}

function criarFiltroListagem(query = {}) {
    const where = [];
    const params = [];

    const pesquisa = String(query.q || query.pesquisa || '').trim();

    if (pesquisa) {
        where.push(`
            (
                f.nome_material LIKE ?
                OR f.tipo_filamento LIKE ?
                OR f.marca LIKE ?
                OR f.cor LIKE ?
                OR f.fornecedor LIKE ?
                OR f.localizacao LIKE ?
                OR f.notas LIKE ?
            )
        `);

        const termo = `%${pesquisa}%`;

        params.push(termo, termo, termo, termo, termo, termo, termo);
    }

    if (query.tipo_filamento || query.tipo) {
        where.push(`f.tipo_filamento = ?`);
        params.push(String(query.tipo_filamento || query.tipo).trim());
    }

    if (query.marca) {
        where.push(`f.marca = ?`);
        params.push(String(query.marca).trim());
    }

    if (query.cor) {
        where.push(`f.cor LIKE ?`);
        params.push(`%${String(query.cor).trim()}%`);
    }

    if (query.estado) {
        where.push(`f.estado = ?`);
        params.push(normalizarEstadoFilamento(query.estado));
    }

    if (query.quase_vazia === '1' || query.quase_vazia === 'true') {
        where.push(`f.estado = 'Quase vazia'`);
    }

    if (query.esgotada === '1' || query.esgotada === 'true') {
        where.push(`f.estado = 'Esgotada'`);
    }

    if (query.disponivel === '1' || query.disponivel === 'true') {
        where.push(`f.estado NOT IN ('Esgotada', 'Arquivada')`);
        where.push(`f.peso_restante_gramas > 0`);
    }

    if (query.em_ams === '1' || query.em_ams === 'true') {
        where.push(`(f.impressora_id IS NOT NULL OR f.ams_id != '' OR f.ams_slot != '')`);
    }

    if (query.impressora_id) {
        where.push(`f.impressora_id = ?`);
        params.push(Number(query.impressora_id));
    }

    if (query.ams_id) {
        where.push(`f.ams_id = ?`);
        params.push(String(query.ams_id).trim());
    }

    if (query.ams_slot) {
        where.push(`f.ams_slot = ?`);
        params.push(String(query.ams_slot).trim());
    }

    return {
        where: where.length ? `WHERE ${where.join(' AND ')}` : '',
        params
    };
}

// =====================================================
// VALIDAÇÕES
// =====================================================

function validarFilamento(dados = {}) {
    const erros = [];

    if (!dados.nome_material) {
        erros.push('O nome do filamento é obrigatório.');
    }

    if (dados.preco_kg < 0) {
        erros.push('O preço por kg não pode ser negativo.');
    }

    if (dados.preco_bobine < 0) {
        erros.push('O preço da bobine não pode ser negativo.');
    }

    if (dados.peso_inicial_gramas < 0) {
        erros.push('O peso inicial não pode ser negativo.');
    }

    if (dados.peso_restante_gramas < 0) {
        erros.push('O peso restante não pode ser negativo.');
    }

    if (dados.peso_restante_gramas > dados.peso_inicial_gramas && dados.peso_inicial_gramas > 0) {
        erros.push('O peso restante não pode ser superior ao peso inicial.');
    }

    if (dados.peso_bobine_vazia_gramas < 0) {
        erros.push('O peso da bobine vazia não pode ser negativo.');
    }

    if (dados.qtd_minima_stock < 0) {
        erros.push('O stock mínimo não pode ser negativo.');
    }

    if (!ESTADOS_FILAMENTO.includes(dados.estado)) {
        erros.push('Estado do filamento inválido.');
    }

    return {
        valido: erros.length === 0,
        erros
    };
}

function validarMovimentoStock(dados = {}) {
    const erros = [];

    if (!TIPOS_MOVIMENTO_STOCK.includes(dados.tipo_movimento)) {
        erros.push('Tipo de movimento de stock inválido.');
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

function validarDependencias(deps = {}) {
    const obrigatorias = [
        'dbGet',
        'dbAll',
        'dbRun'
    ];

    obrigatorias.forEach(nome => {
        if (typeof deps[nome] !== 'function') {
            throw new Error(`modules/filamentos.js: falta dependência ${nome}.`);
        }
    });
}

// =====================================================
// HELPERS GERAIS
// =====================================================

function normalizarEstadoFilamento(valor) {
    const texto = String(valor || '').trim();

    const encontrado = ESTADOS_FILAMENTO.find(estado => {
        return estado.toLowerCase() === texto.toLowerCase();
    });

    return encontrado || 'Nova';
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
    criarRotasFilamentos,
    registarRotasFilamentos,

    normalizarDadosFilamento,
    normalizarFilamentoParaSaida,

    normalizarDadosMovimentoStock,
    normalizarMovimentoStockParaSaida,

    obterFilamentoOu404,
    obterMovimentosFilamento,
    registarMovimentoFilamento,

    calcularEstadoFilamento,
    calcularPercentagemRestante,
    calcularValorRestanteFilamento,
    calcularPesoUsado,
    calcularPesoDepoisMovimento,

    criarFiltroListagem,

    validarFilamento,
    validarMovimentoStock,

    ESTADOS_FILAMENTO,
    TIPOS_FILAMENTO,
    TIPOS_MOVIMENTO_STOCK
};