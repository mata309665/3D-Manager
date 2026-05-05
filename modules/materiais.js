// =====================================================
// 3D MANAGER - MATERIAIS.JS
// Gestão de materiais base, stock simples e movimentos
// Uso interno do app.js
// =====================================================

'use strict';

const express = require('express');

// =====================================================
// CONFIGURAÇÕES
// =====================================================

const ESTADOS_STOCK = [
    'Em stock',
    'Stock baixo',
    'Esgotado'
];

const UNIDADES_MATERIAL = [
    'g',
    'kg',
    'un',
    'm',
    'ml',
    'l'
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

function criarRotasMateriais(deps = {}) {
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
            estados_stock: ESTADOS_STOCK,
            unidades: UNIDADES_MATERIAL,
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
                FROM materiais_base
            `);

            const emStock = await dbGet(`
                SELECT COUNT(*) AS total
                FROM materiais_base
                WHERE estado_stock = 'Em stock'
            `);

            const stockBaixo = await dbGet(`
                SELECT COUNT(*) AS total
                FROM materiais_base
                WHERE estado_stock = 'Stock baixo'
            `);

            const esgotados = await dbGet(`
                SELECT COUNT(*) AS total
                FROM materiais_base
                WHERE estado_stock = 'Esgotado'
            `);

            const valorStock = await dbGet(`
                SELECT COALESCE(SUM(
                    CASE
                        WHEN unidade = 'kg' THEN quantidade_disponivel * preco_kg
                        WHEN unidade = 'g' THEN (quantidade_disponivel / 1000.0) * preco_kg
                        ELSE quantidade_disponivel * preco
                    END
                ), 0) AS total
                FROM materiais_base
            `);

            const porEstado = await dbAll(`
                SELECT estado_stock, COUNT(*) AS total
                FROM materiais_base
                GROUP BY estado_stock
                ORDER BY total DESC
            `);

            const porTipo = await dbAll(`
                SELECT tipo, COUNT(*) AS total
                FROM materiais_base
                GROUP BY tipo
                ORDER BY total DESC
            `);

            res.json({
                total: Number(total?.total || 0),
                em_stock: Number(emStock?.total || 0),
                stock_baixo: Number(stockBaixo?.total || 0),
                esgotados: Number(esgotados?.total || 0),
                valor_estimado_stock: arredondarMoeda(valorStock?.total || 0),
                por_estado: porEstado,
                por_tipo: porTipo
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // LISTAR MATERIAIS
    // -------------------------------------------------

    router.get('/', async (req, res) => {
        try {
            const filtro = criarFiltroListagem(req.query || {});

            const rows = await dbAll(`
                SELECT *
                FROM materiais_base
                ${filtro.where}
                ORDER BY
                    CASE estado_stock
                        WHEN 'Esgotado' THEN 1
                        WHEN 'Stock baixo' THEN 2
                        WHEN 'Em stock' THEN 3
                        ELSE 4
                    END ASC,
                    nome_material ASC,
                    marca ASC
            `, filtro.params);

            res.json(rows.map(normalizarMaterialParaSaida));

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // OBTER UM MATERIAL
    // -------------------------------------------------

    router.get('/:id', async (req, res) => {
        try {
            const material = await obterMaterialOu404(req.params.id, res, deps);
            if (!material) return;

            const movimentos = await obterMovimentosMaterial(req.params.id, deps);

            res.json({
                ...normalizarMaterialParaSaida(material),
                movimentos
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // CRIAR MATERIAL
    // -------------------------------------------------

    router.post('/', async (req, res) => {
        try {
            const dados = normalizarDadosMaterial(req.body || {});
            const validacao = validarMaterial(dados);

            if (!validacao.valido) {
                return res.status(400).json({
                    erro: validacao.erros[0],
                    erros: validacao.erros
                });
            }

            const result = await dbRun(`
                INSERT INTO materiais_base
                (
                    nome_material,
                    tipo,
                    marca,
                    referencia,

                    preco,
                    preco_kg,

                    fornecedor,
                    url,

                    quantidade_total,
                    quantidade_disponivel,
                    unidade,
                    qtd_minima_stock,

                    localizacao,
                    estado_stock,

                    notas,
                    atualizado_em
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
            `, [
                dados.nome_material,
                dados.tipo,
                dados.marca,
                dados.referencia,

                dados.preco,
                dados.preco_kg,

                dados.fornecedor,
                dados.url,

                dados.quantidade_total,
                dados.quantidade_disponivel,
                dados.unidade,
                dados.qtd_minima_stock,

                dados.localizacao,
                calcularEstadoStock(dados),

                dados.notas
            ]);

            if (dados.quantidade_disponivel > 0) {
                await registarMovimentoMaterial({
                    material_id: result.lastID,
                    tipo_movimento: 'entrada',
                    quantidade: dados.quantidade_disponivel,
                    unidade: dados.unidade,
                    quantidade_antes: 0,
                    quantidade_depois: dados.quantidade_disponivel,
                    motivo: 'Stock inicial',
                    notas: 'Movimento criado automaticamente ao criar o material.'
                }, deps);
            }

            const materialCriado = await dbGet(`
                SELECT *
                FROM materiais_base
                WHERE id = ?
            `, [result.lastID]);

            res.json({
                sucesso: true,
                id: result.lastID,
                mensagem: 'Material guardado com sucesso.',
                material: normalizarMaterialParaSaida(materialCriado)
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // EDITAR MATERIAL
    // -------------------------------------------------

    router.put('/:id', async (req, res) => {
        try {
            const existente = await obterMaterialOu404(req.params.id, res, deps);
            if (!existente) return;

            const dados = normalizarDadosMaterial({
                ...normalizarMaterialParaSaida(existente),
                ...req.body
            });

            const validacao = validarMaterial(dados);

            if (!validacao.valido) {
                return res.status(400).json({
                    erro: validacao.erros[0],
                    erros: validacao.erros
                });
            }

            const quantidadeAntes = normalizarNumero(existente.quantidade_disponivel);
            const quantidadeDepois = dados.quantidade_disponivel;

            await dbRun(`
                UPDATE materiais_base
                SET
                    nome_material = ?,
                    tipo = ?,
                    marca = ?,
                    referencia = ?,

                    preco = ?,
                    preco_kg = ?,

                    fornecedor = ?,
                    url = ?,

                    quantidade_total = ?,
                    quantidade_disponivel = ?,
                    unidade = ?,
                    qtd_minima_stock = ?,

                    localizacao = ?,
                    estado_stock = ?,

                    notas = ?,
                    atualizado_em = CURRENT_TIMESTAMP
                WHERE id = ?
            `, [
                dados.nome_material,
                dados.tipo,
                dados.marca,
                dados.referencia,

                dados.preco,
                dados.preco_kg,

                dados.fornecedor,
                dados.url,

                dados.quantidade_total,
                dados.quantidade_disponivel,
                dados.unidade,
                dados.qtd_minima_stock,

                dados.localizacao,
                calcularEstadoStock(dados),

                dados.notas,
                req.params.id
            ]);

            if (quantidadeAntes !== quantidadeDepois) {
                await registarMovimentoMaterial({
                    material_id: req.params.id,
                    tipo_movimento: 'ajuste',
                    quantidade: quantidadeDepois - quantidadeAntes,
                    unidade: dados.unidade,
                    quantidade_antes: quantidadeAntes,
                    quantidade_depois: quantidadeDepois,
                    motivo: 'Ajuste manual',
                    notas: 'Stock alterado durante a edição do material.'
                }, deps);
            }

            const materialAtualizado = await dbGet(`
                SELECT *
                FROM materiais_base
                WHERE id = ?
            `, [req.params.id]);

            res.json({
                sucesso: true,
                mensagem: 'Material actualizado com sucesso.',
                material: normalizarMaterialParaSaida(materialAtualizado)
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // MOVIMENTO DE STOCK
    // -------------------------------------------------

    router.post('/:id/stock', async (req, res) => {
        try {
            const material = await obterMaterialOu404(req.params.id, res, deps);
            if (!material) return;

            const movimento = normalizarDadosMovimentoStock(req.body || {});

            const validacao = validarMovimentoStock(movimento);

            if (!validacao.valido) {
                return res.status(400).json({
                    erro: validacao.erros[0],
                    erros: validacao.erros
                });
            }

            const quantidadeAntes = normalizarNumero(material.quantidade_disponivel);
            const quantidadeDepois = calcularQuantidadeDepoisMovimento(
                quantidadeAntes,
                movimento
            );

            if (quantidadeDepois < 0) {
                return res.status(400).json({
                    erro: 'O movimento deixa o stock negativo.'
                });
            }

            await dbRun(`
                UPDATE materiais_base
                SET quantidade_disponivel = ?,
                    estado_stock = ?,
                    atualizado_em = CURRENT_TIMESTAMP
                WHERE id = ?
            `, [
                quantidadeDepois,
                calcularEstadoStock({
                    ...material,
                    quantidade_disponivel: quantidadeDepois
                }),
                req.params.id
            ]);

            await registarMovimentoMaterial({
                material_id: req.params.id,
                tipo_movimento: movimento.tipo_movimento,
                quantidade: movimento.quantidade,
                unidade: material.unidade || movimento.unidade,
                quantidade_antes: quantidadeAntes,
                quantidade_depois: quantidadeDepois,
                motivo: movimento.motivo,
                notas: movimento.notas,
                encomenda_id: movimento.encomenda_id
            }, deps);

            const materialAtualizado = await dbGet(`
                SELECT *
                FROM materiais_base
                WHERE id = ?
            `, [req.params.id]);

            res.json({
                sucesso: true,
                mensagem: 'Movimento de stock registado com sucesso.',
                material: normalizarMaterialParaSaida(materialAtualizado)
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
            const material = await obterMaterialOu404(req.params.id, res, deps);
            if (!material) return;

            const movimentos = await obterMovimentosMaterial(req.params.id, deps);

            res.json({
                material: normalizarMaterialParaSaida(material),
                movimentos
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // APAGAR MATERIAL
    // -------------------------------------------------

    router.delete('/:id', async (req, res) => {
        try {
            const material = await obterMaterialOu404(req.params.id, res, deps);
            if (!material) return;

            await dbRun(`
                DELETE FROM stock_movimentos
                WHERE material_id = ?
            `, [req.params.id]);

            await dbRun(`
                DELETE FROM materiais_base
                WHERE id = ?
            `, [req.params.id]);

            res.json({
                sucesso: true,
                mensagem: 'Material eliminado com sucesso.'
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    return router;
}

function registarRotasMateriais(app, deps = {}) {
    app.use('/api/materiais-base', criarRotasMateriais(deps));
}

// =====================================================
// NORMALIZAÇÃO
// =====================================================

function normalizarDadosMaterial(body = {}) {
    const quantidadeTotal = normalizarNumero(
        body.quantidade_total ??
        body.quantidadeTotal ??
        body.quantidade ??
        0
    );

    const quantidadeDisponivelRecebida =
        body.quantidade_disponivel ??
        body.quantidadeDisponivel ??
        null;

    const quantidadeDisponivel = quantidadeDisponivelRecebida === null || quantidadeDisponivelRecebida === undefined || quantidadeDisponivelRecebida === ''
        ? quantidadeTotal
        : normalizarNumero(quantidadeDisponivelRecebida);

    return {
        nome_material: String(body.nome_material || body.nomeMaterial || '').trim(),
        tipo: String(body.tipo || '').trim(),
        marca: String(body.marca || '').trim(),
        referencia: String(body.referencia || '').trim(),

        preco: normalizarNumero(body.preco ?? 0),
        preco_kg: normalizarNumero(body.preco_kg ?? body.precoKg ?? 0),

        fornecedor: String(body.fornecedor || '').trim(),
        url: String(body.url || '').trim(),

        quantidade_total: quantidadeTotal,
        quantidade_disponivel: quantidadeDisponivel,
        unidade: normalizarUnidade(body.unidade || 'g'),
        qtd_minima_stock: normalizarNumero(
            body.qtd_minima_stock ??
            body.qtdMinimaStock ??
            body.stock_minimo ??
            body.stockMinimo ??
            0
        ),

        localizacao: String(body.localizacao || '').trim(),
        estado_stock: normalizarEstadoStock(body.estado_stock || body.estadoStock || ''),

        notas: String(body.notas || '').trim()
    };
}

function normalizarMaterialParaSaida(row = {}) {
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
        estado_stock: row.estado_stock || 'Em stock',

        notas: row.notas || '',

        criado_em: row.criado_em,
        atualizado_em: row.atualizado_em
    };

    material.estado_stock = calcularEstadoStock(material);
    material.percentagem_stock = calcularPercentagemStock(material);
    material.valor_estimado_stock = calcularValorEstimadoStock(material);
    material.stock_baixo = material.estado_stock === 'Stock baixo';
    material.esgotado = material.estado_stock === 'Esgotado';

    return material;
}

function normalizarDadosMovimentoStock(body = {}) {
    return {
        tipo_movimento: normalizarTipoMovimento(body.tipo_movimento || body.tipoMovimento || 'ajuste'),
        quantidade: normalizarNumero(body.quantidade ?? 0),
        unidade: normalizarUnidade(body.unidade || 'g'),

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
// STOCK
// =====================================================

function calcularEstadoStock(material = {}) {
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

function calcularPercentagemStock(material = {}) {
    const total = normalizarNumero(material.quantidade_total);
    const disponivel = normalizarNumero(material.quantidade_disponivel);

    if (total <= 0) {
        return disponivel > 0 ? 100 : 0;
    }

    const percentagem = (disponivel / total) * 100;

    return Math.max(0, Math.min(100, arredondarNumero(percentagem, 2)));
}

function calcularValorEstimadoStock(material = {}) {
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

async function registarMovimentoMaterial(dados = {}, deps = {}) {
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
        'material',
        dados.material_id || null,

        dados.material_id || null,
        null,
        dados.encomenda_id || null,

        normalizarTipoMovimento(dados.tipo_movimento),
        normalizarNumero(dados.quantidade),
        normalizarUnidade(dados.unidade || 'g'),

        normalizarNumero(dados.quantidade_antes),
        normalizarNumero(dados.quantidade_depois),

        String(dados.motivo || '').trim(),
        String(dados.notas || '').trim()
    ]);

    return result.lastID;
}

async function obterMovimentosMaterial(materialId, deps = {}) {
    const { dbAll } = deps;

    const rows = await dbAll(`
        SELECT *
        FROM stock_movimentos
        WHERE material_id = ?
        ORDER BY criado_em DESC, id DESC
        LIMIT 100
    `, [materialId]);

    return rows.map(normalizarMovimentoStockParaSaida);
}

// =====================================================
// BUSCAS / FILTROS
// =====================================================

async function obterMaterialOu404(id, res, deps = {}) {
    const { dbGet } = deps;

    const material = await dbGet(`
        SELECT *
        FROM materiais_base
        WHERE id = ?
    `, [id]);

    if (!material) {
        res.status(404).json({
            erro: 'Material não encontrado.'
        });

        return null;
    }

    return material;
}

function criarFiltroListagem(query = {}) {
    const where = [];
    const params = [];

    const pesquisa = String(query.q || query.pesquisa || '').trim();

    if (pesquisa) {
        where.push(`
            (
                nome_material LIKE ?
                OR tipo LIKE ?
                OR marca LIKE ?
                OR referencia LIKE ?
                OR fornecedor LIKE ?
                OR localizacao LIKE ?
                OR notas LIKE ?
            )
        `);

        const termo = `%${pesquisa}%`;

        params.push(termo, termo, termo, termo, termo, termo, termo);
    }

    if (query.tipo) {
        where.push(`tipo = ?`);
        params.push(String(query.tipo).trim());
    }

    if (query.marca) {
        where.push(`marca = ?`);
        params.push(String(query.marca).trim());
    }

    if (query.estado_stock) {
        where.push(`estado_stock = ?`);
        params.push(normalizarEstadoStock(query.estado_stock));
    }

    if (query.stock_baixo === '1' || query.stock_baixo === 'true') {
        where.push(`estado_stock = 'Stock baixo'`);
    }

    if (query.esgotado === '1' || query.esgotado === 'true') {
        where.push(`estado_stock = 'Esgotado'`);
    }

    if (query.em_stock === '1' || query.em_stock === 'true') {
        where.push(`estado_stock = 'Em stock'`);
    }

    return {
        where: where.length ? `WHERE ${where.join(' AND ')}` : '',
        params
    };
}

// =====================================================
// VALIDAÇÕES
// =====================================================

function validarMaterial(dados = {}) {
    const erros = [];

    if (!dados.nome_material) {
        erros.push('O nome do material é obrigatório.');
    }

    if (dados.preco < 0) {
        erros.push('O preço não pode ser negativo.');
    }

    if (dados.preco_kg < 0) {
        erros.push('O preço por kg não pode ser negativo.');
    }

    if (dados.quantidade_total < 0) {
        erros.push('A quantidade total não pode ser negativa.');
    }

    if (dados.quantidade_disponivel < 0) {
        erros.push('A quantidade disponível não pode ser negativa.');
    }

    if (dados.qtd_minima_stock < 0) {
        erros.push('O stock mínimo não pode ser negativo.');
    }

    if (!UNIDADES_MATERIAL.includes(dados.unidade)) {
        erros.push('Unidade inválida.');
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

    if (!UNIDADES_MATERIAL.includes(dados.unidade)) {
        erros.push('Unidade inválida.');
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
            throw new Error(`modules/materiais.js: falta dependência ${nome}.`);
        }
    });
}

// =====================================================
// HELPERS GERAIS
// =====================================================

function normalizarEstadoStock(valor) {
    const texto = String(valor || '').trim();

    const encontrado = ESTADOS_STOCK.find(estado => {
        return estado.toLowerCase() === texto.toLowerCase();
    });

    return encontrado || 'Em stock';
}

function normalizarUnidade(valor) {
    const texto = String(valor || 'g').trim().toLowerCase();

    const encontrado = UNIDADES_MATERIAL.find(unidade => {
        return unidade.toLowerCase() === texto;
    });

    return encontrado || 'g';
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
    criarRotasMateriais,
    registarRotasMateriais,

    normalizarDadosMaterial,
    normalizarMaterialParaSaida,

    normalizarDadosMovimentoStock,
    normalizarMovimentoStockParaSaida,

    obterMaterialOu404,
    obterMovimentosMaterial,
    registarMovimentoMaterial,

    calcularEstadoStock,
    calcularPercentagemStock,
    calcularValorEstimadoStock,
    calcularQuantidadeDepoisMovimento,

    criarFiltroListagem,

    validarMaterial,
    validarMovimentoStock,

    ESTADOS_STOCK,
    UNIDADES_MATERIAL,
    TIPOS_MOVIMENTO_STOCK
};