// =====================================================
// 3D MANAGER - CLIENTES.JS
// Gestão de clientes, histórico de encomendas e resumo comercial
// Uso interno do app.js
// =====================================================

'use strict';

const express = require('express');

// =====================================================
// CONFIGURAÇÕES
// =====================================================

const CAMPOS_CLIENTE_EDITAVEIS = [
    'nome',
    'contacto',
    'email',
    'morada',
    'nif',
    'notas'
];

// =====================================================
// ROTAS
// =====================================================

function criarRotasClientes(deps = {}) {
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
            campos_editaveis: CAMPOS_CLIENTE_EDITAVEIS
        });
    });

    // -------------------------------------------------
    // RESUMO
    // -------------------------------------------------

    router.get('/resumo', async (req, res) => {
        try {
            const total = await dbGet(`
                SELECT COUNT(*) AS total
                FROM clientes
            `);

            const comEncomendas = await dbGet(`
                SELECT COUNT(*) AS total
                FROM clientes
                WHERE total_encomendas > 0
            `);

            const semEncomendas = await dbGet(`
                SELECT COUNT(*) AS total
                FROM clientes
                WHERE total_encomendas <= 0 OR total_encomendas IS NULL
            `);

            const valorTotal = await dbGet(`
                SELECT COALESCE(SUM(total_gasto), 0) AS total
                FROM clientes
            `);

            const topClientes = await dbAll(`
                SELECT *
                FROM clientes
                WHERE total_encomendas > 0
                ORDER BY total_gasto DESC, total_encomendas DESC
                LIMIT 10
            `);

            const recentes = await dbAll(`
                SELECT *
                FROM clientes
                ORDER BY criado_em DESC
                LIMIT 10
            `);

            res.json({
                total: Number(total?.total || 0),
                com_encomendas: Number(comEncomendas?.total || 0),
                sem_encomendas: Number(semEncomendas?.total || 0),
                valor_total_clientes: arredondarMoeda(valorTotal?.total || 0),
                top_clientes: topClientes.map(normalizarClienteParaSaida),
                recentes: recentes.map(normalizarClienteParaSaida)
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // LISTAR CLIENTES
    // -------------------------------------------------

    router.get('/', async (req, res) => {
        try {
            const filtro = criarFiltroListagem(req.query || {});

            const rows = await dbAll(`
                SELECT *
                FROM clientes
                ${filtro.where}
                ORDER BY
                    CASE
                        WHEN total_encomendas > 0 THEN 0
                        ELSE 1
                    END ASC,
                    nome ASC,
                    criado_em DESC
            `, filtro.params);

            res.json(rows.map(normalizarClienteParaSaida));

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // OBTER UM CLIENTE
    // -------------------------------------------------

    router.get('/:id', async (req, res) => {
        try {
            const cliente = await obterClienteOu404(req.params.id, res, deps);
            if (!cliente) return;

            const encomendas = await obterEncomendasCliente(req.params.id, deps);

            res.json({
                ...normalizarClienteParaSaida(cliente),
                encomendas
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // CRIAR CLIENTE
    // -------------------------------------------------

    router.post('/', async (req, res) => {
        try {
            const dados = normalizarDadosCliente(req.body || {});
            const validacao = validarCliente(dados);

            if (!validacao.valido) {
                return res.status(400).json({
                    erro: validacao.erros[0],
                    erros: validacao.erros
                });
            }

            const duplicado = await procurarClienteDuplicado(dados, deps);

            if (duplicado && req.body.forcar_criacao !== true && req.body.forcar_criacao !== 'true') {
                return res.status(409).json({
                    erro: 'Já existe um cliente com dados semelhantes.',
                    cliente_existente: normalizarClienteParaSaida(duplicado),
                    pode_forcar: true
                });
            }

            const result = await dbRun(`
                INSERT INTO clientes
                (
                    nome,
                    contacto,
                    email,
                    morada,
                    nif,
                    notas,
                    total_encomendas,
                    total_gasto,
                    ultima_encomenda_em,
                    atualizado_em
                )
                VALUES (?, ?, ?, ?, ?, ?, 0, 0, NULL, CURRENT_TIMESTAMP)
            `, [
                dados.nome,
                dados.contacto,
                dados.email,
                dados.morada,
                dados.nif,
                dados.notas
            ]);

            const clienteCriado = await dbGet(`
                SELECT *
                FROM clientes
                WHERE id = ?
            `, [result.lastID]);

            res.json({
                sucesso: true,
                id: result.lastID,
                mensagem: 'Cliente criado com sucesso.',
                cliente: normalizarClienteParaSaida(clienteCriado)
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // EDITAR CLIENTE
    // -------------------------------------------------

    router.put('/:id', async (req, res) => {
        try {
            const existente = await obterClienteOu404(req.params.id, res, deps);
            if (!existente) return;

            const dados = normalizarDadosCliente({
                ...normalizarClienteParaSaida(existente),
                ...req.body
            });

            const validacao = validarCliente(dados);

            if (!validacao.valido) {
                return res.status(400).json({
                    erro: validacao.erros[0],
                    erros: validacao.erros
                });
            }

            const duplicado = await procurarClienteDuplicado(dados, deps, req.params.id);

            if (duplicado && req.body.forcar_edicao !== true && req.body.forcar_edicao !== 'true') {
                return res.status(409).json({
                    erro: 'Já existe outro cliente com dados semelhantes.',
                    cliente_existente: normalizarClienteParaSaida(duplicado),
                    pode_forcar: true
                });
            }

            await dbRun(`
                UPDATE clientes
                SET
                    nome = ?,
                    contacto = ?,
                    email = ?,
                    morada = ?,
                    nif = ?,
                    notas = ?,
                    atualizado_em = CURRENT_TIMESTAMP
                WHERE id = ?
            `, [
                dados.nome,
                dados.contacto,
                dados.email,
                dados.morada,
                dados.nif,
                dados.notas,
                req.params.id
            ]);

            const clienteAtualizado = await dbGet(`
                SELECT *
                FROM clientes
                WHERE id = ?
            `, [req.params.id]);

            res.json({
                sucesso: true,
                mensagem: 'Cliente actualizado com sucesso.',
                cliente: normalizarClienteParaSaida(clienteAtualizado)
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // ACTUALIZAR RESUMO DO CLIENTE
    // -------------------------------------------------

    router.patch('/:id/resumo', async (req, res) => {
        try {
            const cliente = await obterClienteOu404(req.params.id, res, deps);
            if (!cliente) return;

            await atualizarResumoCliente(req.params.id, deps);

            const atualizado = await dbGet(`
                SELECT *
                FROM clientes
                WHERE id = ?
            `, [req.params.id]);

            res.json({
                sucesso: true,
                mensagem: 'Resumo do cliente actualizado com sucesso.',
                cliente: normalizarClienteParaSaida(atualizado)
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // ENCOMENDAS DO CLIENTE
    // -------------------------------------------------

    router.get('/:id/encomendas', async (req, res) => {
        try {
            const cliente = await obterClienteOu404(req.params.id, res, deps);
            if (!cliente) return;

            const encomendas = await obterEncomendasCliente(req.params.id, deps);

            res.json({
                cliente: normalizarClienteParaSaida(cliente),
                encomendas
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // LIGAR ENCOMENDAS ANTIGAS AO CLIENTE
    // -------------------------------------------------

    router.post('/:id/associar-encomendas', async (req, res) => {
        try {
            const cliente = await obterClienteOu404(req.params.id, res, deps);
            if (!cliente) return;

            const usarContacto = req.body.usar_contacto !== false && req.body.usar_contacto !== 'false';
            const usarNome = req.body.usar_nome !== false && req.body.usar_nome !== 'false';

            const condicoes = [];
            const params = [];

            if (usarNome && cliente.nome) {
                condicoes.push(`LOWER(cliente) = LOWER(?)`);
                params.push(cliente.nome);
            }

            if (usarContacto && cliente.contacto) {
                condicoes.push(`contacto = ?`);
                params.push(cliente.contacto);
            }

            if (!condicoes.length) {
                return res.status(400).json({
                    erro: 'Não há nome/contacto suficiente para associar encomendas.'
                });
            }

            params.push(req.params.id);

            const result = await dbRun(`
                UPDATE encomendas
                SET cliente_id = ?,
                    atualizado_em = CURRENT_TIMESTAMP
                WHERE cliente_id IS NULL
                  AND (${condicoes.join(' OR ')})
            `, [
                req.params.id,
                ...params.slice(0, -1)
            ]);

            await atualizarResumoCliente(req.params.id, deps);

            const atualizado = await dbGet(`
                SELECT *
                FROM clientes
                WHERE id = ?
            `, [req.params.id]);

            res.json({
                sucesso: true,
                mensagem: 'Encomendas associadas ao cliente com sucesso.',
                alteradas: result.changes || 0,
                cliente: normalizarClienteParaSaida(atualizado)
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // APAGAR CLIENTE
    // -------------------------------------------------

    router.delete('/:id', async (req, res) => {
        try {
            const cliente = await obterClienteOu404(req.params.id, res, deps);
            if (!cliente) return;

            const totalEncomendas = await dbGet(`
                SELECT COUNT(*) AS total
                FROM encomendas
                WHERE cliente_id = ?
            `, [req.params.id]);

            const forcar = req.query.forcar === '1' ||
                req.query.forcar === 'true' ||
                req.body?.forcar === true ||
                req.body?.forcar === 'true';

            if (Number(totalEncomendas?.total || 0) > 0 && !forcar) {
                return res.status(409).json({
                    erro: 'Este cliente tem encomendas associadas. Para apagar, tens de confirmar a remoção da ligação às encomendas.',
                    total_encomendas: Number(totalEncomendas?.total || 0),
                    pode_forcar: true
                });
            }

            await dbRun(`
                UPDATE encomendas
                SET cliente_id = NULL,
                    atualizado_em = CURRENT_TIMESTAMP
                WHERE cliente_id = ?
            `, [req.params.id]);

            await dbRun(`
                DELETE FROM clientes
                WHERE id = ?
            `, [req.params.id]);

            res.json({
                sucesso: true,
                mensagem: 'Cliente eliminado com sucesso.'
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    return router;
}

function registarRotasClientes(app, deps = {}) {
    app.use('/api/clientes', criarRotasClientes(deps));
}

// =====================================================
// NORMALIZAÇÃO
// =====================================================

function normalizarDadosCliente(body = {}) {
    return {
        nome: String(body.nome || '').trim(),
        contacto: normalizarContacto(body.contacto || ''),
        email: normalizarEmail(body.email || ''),
        morada: String(body.morada || '').trim(),
        nif: normalizarNIF(body.nif || ''),
        notas: String(body.notas || '').trim()
    };
}

function normalizarClienteParaSaida(row = {}) {
    return {
        id: row.id,

        nome: row.nome || '',
        contacto: row.contacto || '',
        email: row.email || '',
        morada: row.morada || '',
        nif: row.nif || '',

        notas: row.notas || '',

        total_encomendas: Number(row.total_encomendas || 0),
        total_gasto: arredondarMoeda(row.total_gasto || 0),
        ultima_encomenda_em: row.ultima_encomenda_em || '',

        criado_em: row.criado_em,
        atualizado_em: row.atualizado_em,

        tem_contacto: Boolean(row.contacto),
        tem_email: Boolean(row.email),
        tem_nif: Boolean(row.nif)
    };
}

function normalizarEncomendaClienteParaSaida(row = {}) {
    return {
        id: row.id,

        cliente_id: row.cliente_id ?? null,
        cliente: row.cliente || '',
        contacto: row.contacto || '',

        descricao: row.descricao || '',
        estado: row.estado || 'Pendente',
        prioridade: row.prioridade || 'Normal',

        material: row.material || '',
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

        criado_em: row.criado_em,
        atualizado_em: row.atualizado_em
    };
}

// =====================================================
// CLIENTES / ENCOMENDAS
// =====================================================

async function obterClienteOu404(id, res, deps = {}) {
    const { dbGet } = deps;

    const cliente = await dbGet(`
        SELECT *
        FROM clientes
        WHERE id = ?
    `, [id]);

    if (!cliente) {
        res.status(404).json({
            erro: 'Cliente não encontrado.'
        });

        return null;
    }

    return cliente;
}

async function obterEncomendasCliente(clienteId, deps = {}) {
    const { dbAll } = deps;

    const rows = await dbAll(`
        SELECT *
        FROM encomendas
        WHERE cliente_id = ?
        ORDER BY
            CASE
                WHEN estado IN ('Entregue', 'Concluída', 'Cancelada', 'Cancelado') THEN 1
                ELSE 0
            END ASC,
            date(COALESCE(NULLIF(data_entrega_prevista, ''), criado_em)) ASC,
            criado_em DESC
    `, [clienteId]);

    return rows.map(normalizarEncomendaClienteParaSaida);
}

async function atualizarResumoCliente(clienteId, deps = {}) {
    const {
        dbGet,
        dbRun
    } = deps;

    const cliente = await dbGet(`
        SELECT *
        FROM clientes
        WHERE id = ?
    `, [clienteId]);

    if (!cliente) {
        return null;
    }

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
        SET
            total_encomendas = ?,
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

    return {
        total_encomendas: Number(resumo?.total_encomendas || 0),
        total_gasto: arredondarMoeda(resumo?.total_gasto || 0),
        ultima_encomenda_em: resumo?.ultima_encomenda_em || null
    };
}

async function atualizarResumoTodosClientes(deps = {}) {
    const {
        dbAll
    } = deps;

    const clientes = await dbAll(`
        SELECT id
        FROM clientes
        ORDER BY id ASC
    `);

    const resultados = [];

    for (const cliente of clientes) {
        const resumo = await atualizarResumoCliente(cliente.id, deps);

        resultados.push({
            cliente_id: cliente.id,
            resumo
        });
    }

    return resultados;
}

async function procurarClienteDuplicado(dados = {}, deps = {}, ignorarId = null) {
    const {
        dbGet
    } = deps;

    const condicoes = [];
    const params = [];

    if (dados.email) {
        condicoes.push(`LOWER(email) = LOWER(?)`);
        params.push(dados.email);
    }

    if (dados.contacto) {
        condicoes.push(`contacto = ?`);
        params.push(dados.contacto);
    }

    if (dados.nif) {
        condicoes.push(`nif = ?`);
        params.push(dados.nif);
    }

    if (dados.nome) {
        condicoes.push(`LOWER(nome) = LOWER(?)`);
        params.push(dados.nome);
    }

    if (!condicoes.length) {
        return null;
    }

    let sql = `
        SELECT *
        FROM clientes
        WHERE (${condicoes.join(' OR ')})
    `;

    if (ignorarId) {
        sql += ` AND id != ?`;
        params.push(ignorarId);
    }

    sql += ` ORDER BY id ASC LIMIT 1`;

    return await dbGet(sql, params);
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
                nome LIKE ?
                OR contacto LIKE ?
                OR email LIKE ?
                OR morada LIKE ?
                OR nif LIKE ?
                OR notas LIKE ?
            )
        `);

        const termo = `%${pesquisa}%`;

        params.push(termo, termo, termo, termo, termo, termo);
    }

    if (query.com_encomendas === '1' || query.com_encomendas === 'true') {
        where.push(`total_encomendas > 0`);
    }

    if (query.sem_encomendas === '1' || query.sem_encomendas === 'true') {
        where.push(`(total_encomendas <= 0 OR total_encomendas IS NULL)`);
    }

    if (query.com_email === '1' || query.com_email === 'true') {
        where.push(`email IS NOT NULL AND email != ''`);
    }

    if (query.com_contacto === '1' || query.com_contacto === 'true') {
        where.push(`contacto IS NOT NULL AND contacto != ''`);
    }

    if (query.com_nif === '1' || query.com_nif === 'true') {
        where.push(`nif IS NOT NULL AND nif != ''`);
    }

    if (query.valor_minimo) {
        where.push(`total_gasto >= ?`);
        params.push(normalizarNumero(query.valor_minimo));
    }

    if (query.total_encomendas_minimo) {
        where.push(`total_encomendas >= ?`);
        params.push(Number(query.total_encomendas_minimo));
    }

    return {
        where: where.length ? `WHERE ${where.join(' AND ')}` : '',
        params
    };
}

// =====================================================
// VALIDAÇÕES
// =====================================================

function validarCliente(dados = {}) {
    const erros = [];

    if (!dados.nome) {
        erros.push('O nome do cliente é obrigatório.');
    }

    if (dados.email && !validarEmail(dados.email)) {
        erros.push('O email do cliente é inválido.');
    }

    if (dados.nif && !validarNIFBasico(dados.nif)) {
        erros.push('O NIF deve ter 9 dígitos.');
    }

    if (dados.contacto && dados.contacto.length < 6) {
        erros.push('O contacto parece demasiado curto.');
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
            throw new Error(`modules/clientes.js: falta dependência ${nome}.`);
        }
    });
}

// =====================================================
// HELPERS GERAIS
// =====================================================

function normalizarContacto(valor) {
    return String(valor || '')
        .trim()
        .replace(/[^\d+]/g, '');
}

function normalizarEmail(valor) {
    return String(valor || '')
        .trim()
        .toLowerCase();
}

function normalizarNIF(valor) {
    return String(valor || '')
        .trim()
        .replace(/[^\d]/g, '')
        .substring(0, 9);
}

function validarEmail(email) {
    const texto = String(email || '').trim();

    if (!texto) return true;

    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(texto);
}

function validarNIFBasico(nif) {
    const texto = String(nif || '').trim();

    if (!texto) return true;

    return /^\d{9}$/.test(texto);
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

function arredondarMoeda(valor) {
    return Math.round(normalizarNumero(valor) * 100) / 100;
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
    criarRotasClientes,
    registarRotasClientes,

    normalizarDadosCliente,
    normalizarClienteParaSaida,
    normalizarEncomendaClienteParaSaida,

    obterClienteOu404,
    obterEncomendasCliente,

    atualizarResumoCliente,
    atualizarResumoTodosClientes,

    procurarClienteDuplicado,
    criarFiltroListagem,

    validarCliente,

    normalizarContacto,
    normalizarEmail,
    normalizarNIF,

    CAMPOS_CLIENTE_EDITAVEIS
};