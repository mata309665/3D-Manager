// =====================================================
// 3D MANAGER - SETTINGS.JS
// Gestão de definições gerais do sistema
// Uso interno do app.js
// =====================================================

'use strict';

const express = require('express');

// =====================================================
// DEFINIÇÕES PADRÃO
// =====================================================

const SETTINGS_PADRAO = {
    sistema: {
        nome: '3D Manager',
        moeda: 'EUR',
        idioma: 'pt-PT',
        tema: 'industrial',
        empresa: '',
        contacto: '',
        email: ''
    },

    encomendas: {
        valor_por_100g: 4,
        preco_minimo: 5,
        custos_administrativos_padrao: 0,
        mao_obra_padrao: 0,
        equipamento_extra_padrao: 0,
        outros_custos_padrao: 0,
        prioridade_padrao: 'Normal',
        estado_padrao: 'Pendente'
    },

    stock: {
        unidade_padrao: 'g',
        stock_minimo_filamento: 100,
        stock_minimo_material: 0,
        avisar_stock_baixo: true,
        avisar_esgotado: true
    },

    pecas: {
        estado_padrao: 'Activa',
        aceitar_stl: true,
        aceitar_obj: true,
        aceitar_3mf: true,
        max_fotos: 12
    },

    impressoras: {
        fabricante_padrao: 'Bambu Lab',
        porta_mqtt_padrao: 8883,
        porta_camera_x1_h2: 322,
        porta_camera_p1_a1: 6000,
        porta_ftp_padrao: 990
    },

    ia3d: {
        modo: 'leitura',
        pode_ler_db: true,
        pode_ler_ficheiros: true,
        pode_modificar_db: false,
        pode_executar_sql: false,
        max_ficheiros_contexto: 40,
        max_caracteres_por_ficheiro: 16000
    }
};

// =====================================================
// ROTAS
// =====================================================

function criarRotasSettings(deps = {}) {
    validarDependencias(deps);

    const router = express.Router();

    const {
        dbGet,
        dbAll,
        dbRun
    } = deps;

    // -------------------------------------------------
    // OBTER TODAS AS DEFINIÇÕES
    // -------------------------------------------------

    router.get('/', async (req, res) => {
        try {
            const settings = await obterTodasSettings(deps);

            res.json(settings);

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // OBTER DEFINIÇÕES COM PADRÕES
    // -------------------------------------------------

    router.get('/completo', async (req, res) => {
        try {
            const settings = await obterSettingsComPadroes(deps);

            res.json(settings);

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // OBTER DEFINIÇÕES PADRÃO
    // -------------------------------------------------

    router.get('/padrao', async (req, res) => {
        res.json(SETTINGS_PADRAO);
    });

    // -------------------------------------------------
    // OBTER UMA CHAVE
    // -------------------------------------------------

    router.get('/:chave', async (req, res) => {
        try {
            const chave = normalizarChave(req.params.chave);

            const row = await dbGet(`
                SELECT *
                FROM settings
                WHERE chave = ?
            `, [chave]);

            if (!row) {
                return res.status(404).json({
                    erro: 'Definição não encontrada.',
                    chave
                });
            }

            res.json({
                chave: row.chave,
                valor: safeJson(row.valor, row.valor),
                atualizado_em: row.atualizado_em
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // GUARDAR VÁRIAS DEFINIÇÕES
    // -------------------------------------------------

    router.post('/', async (req, res) => {
        try {
            const body = req.body || {};
            const validacao = validarSettings(body);

            if (!validacao.valido) {
                return res.status(400).json({
                    erro: validacao.erros[0],
                    erros: validacao.erros
                });
            }

            const entradas = converterSettingsParaEntradas(body);

            if (!entradas.length) {
                return res.status(400).json({
                    erro: 'Não foram recebidas definições para guardar.'
                });
            }

            const guardadas = [];

            for (const entrada of entradas) {
                await guardarSetting(entrada.chave, entrada.valor, deps);
                guardadas.push(entrada.chave);
            }

            res.json({
                sucesso: true,
                mensagem: 'Definições guardadas com sucesso.',
                guardadas,
                settings: await obterSettingsComPadroes(deps)
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // GUARDAR UMA CHAVE
    // -------------------------------------------------

    router.put('/:chave', async (req, res) => {
        try {
            const chave = normalizarChave(req.params.chave);
            const valor = req.body?.valor;

            const validacao = validarSettingIndividual(chave, valor);

            if (!validacao.valido) {
                return res.status(400).json({
                    erro: validacao.erros[0],
                    erros: validacao.erros
                });
            }

            await guardarSetting(chave, valor, deps);

            res.json({
                sucesso: true,
                mensagem: 'Definição guardada com sucesso.',
                chave,
                valor
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // REPOR PADRÕES
    // -------------------------------------------------

    router.post('/repor-padrao', async (req, res) => {
        try {
            const forcar = req.body?.forcar === true || req.body?.forcar === 'true';

            if (!forcar) {
                return res.status(409).json({
                    erro: 'Esta acção vai repor as definições padrão. Confirma com forcar=true.',
                    requer_confirmacao: true
                });
            }

            await dbRun(`DELETE FROM settings`);

            const entradas = converterSettingsParaEntradas(SETTINGS_PADRAO);

            for (const entrada of entradas) {
                await guardarSetting(entrada.chave, entrada.valor, deps);
            }

            res.json({
                sucesso: true,
                mensagem: 'Definições repostas para os valores padrão.',
                settings: await obterSettingsComPadroes(deps)
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // APAGAR UMA CHAVE
    // -------------------------------------------------

    router.delete('/:chave', async (req, res) => {
        try {
            const chave = normalizarChave(req.params.chave);

            await dbRun(`
                DELETE FROM settings
                WHERE chave = ?
            `, [chave]);

            res.json({
                sucesso: true,
                mensagem: 'Definição eliminada com sucesso.',
                chave
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    return router;
}

function registarRotasSettings(app, deps = {}) {
    app.use('/api/settings', criarRotasSettings(deps));
}

// =====================================================
// FUNÇÕES PRINCIPAIS
// =====================================================

async function obterTodasSettings(deps = {}) {
    const { dbAll } = deps;

    const rows = await dbAll(`
        SELECT chave, valor, atualizado_em
        FROM settings
        ORDER BY chave ASC
    `);

    const settings = {};

    rows.forEach(row => {
        atribuirValorPorCaminho(
            settings,
            row.chave,
            safeJson(row.valor, row.valor)
        );
    });

    return settings;
}

async function obterSettingsComPadroes(deps = {}) {
    const atuais = await obterTodasSettings(deps);

    return mergeProfundo(
        clonarObjeto(SETTINGS_PADRAO),
        atuais
    );
}

async function obterSetting(chave, fallback = null, deps = {}) {
    const { dbGet } = deps;

    const row = await dbGet(`
        SELECT valor
        FROM settings
        WHERE chave = ?
    `, [normalizarChave(chave)]);

    if (!row) {
        return fallback;
    }

    return safeJson(row.valor, row.valor);
}

async function guardarSetting(chave, valor, deps = {}) {
    const { dbRun } = deps;
    const chaveFinal = normalizarChave(chave);

    await dbRun(`
        INSERT INTO settings (chave, valor, atualizado_em)
        VALUES (?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(chave)
        DO UPDATE SET
            valor = excluded.valor,
            atualizado_em = CURRENT_TIMESTAMP
    `, [
        chaveFinal,
        typeof valor === 'string' ? valor : JSON.stringify(valor)
    ]);

    return chaveFinal;
}

// =====================================================
// CONVERSÃO
// =====================================================

function converterSettingsParaEntradas(settings = {}, prefixo = '') {
    const entradas = [];

    Object.entries(settings || {}).forEach(([chave, valor]) => {
        const caminho = prefixo
            ? `${prefixo}.${normalizarChaveSimples(chave)}`
            : normalizarChaveSimples(chave);

        if (
            valor &&
            typeof valor === 'object' &&
            !Array.isArray(valor)
        ) {
            entradas.push(...converterSettingsParaEntradas(valor, caminho));
            return;
        }

        entradas.push({
            chave: caminho,
            valor
        });
    });

    return entradas;
}

function atribuirValorPorCaminho(obj, caminho, valor) {
    const partes = String(caminho || '')
        .split('.')
        .map(parte => parte.trim())
        .filter(Boolean);

    if (!partes.length) return;

    let atual = obj;

    partes.forEach((parte, index) => {
        if (index === partes.length - 1) {
            atual[parte] = valor;
            return;
        }

        if (!atual[parte] || typeof atual[parte] !== 'object') {
            atual[parte] = {};
        }

        atual = atual[parte];
    });
}

// =====================================================
// VALIDAÇÕES
// =====================================================

function validarSettings(settings = {}) {
    const erros = [];

    if (settings.encomendas) {
        validarNumeroMinimo(
            erros,
            settings.encomendas.valor_por_100g,
            0.01,
            'O valor por 100 g tem de ser superior a zero.'
        );

        validarNumeroMinimo(
            erros,
            settings.encomendas.preco_minimo,
            0,
            'O preço mínimo não pode ser negativo.'
        );

        validarNumeroMinimo(
            erros,
            settings.encomendas.custos_administrativos_padrao,
            0,
            'Os custos administrativos padrão não podem ser negativos.'
        );

        validarNumeroMinimo(
            erros,
            settings.encomendas.mao_obra_padrao,
            0,
            'A mão de obra padrão não pode ser negativa.'
        );

        validarNumeroMinimo(
            erros,
            settings.encomendas.equipamento_extra_padrao,
            0,
            'O equipamento extra padrão não pode ser negativo.'
        );
    }

    if (settings.stock) {
        validarNumeroMinimo(
            erros,
            settings.stock.stock_minimo_filamento,
            0,
            'O stock mínimo de filamento não pode ser negativo.'
        );

        validarNumeroMinimo(
            erros,
            settings.stock.stock_minimo_material,
            0,
            'O stock mínimo de material não pode ser negativo.'
        );
    }

    if (settings.ia3d) {
        if (settings.ia3d.pode_modificar_db === true) {
            erros.push('A IA3D está configurada apenas para leitura. Não pode modificar a base de dados.');
        }

        if (settings.ia3d.pode_executar_sql === true) {
            erros.push('A IA3D não pode executar SQL.');
        }
    }

    return {
        valido: erros.length === 0,
        erros
    };
}

function validarSettingIndividual(chave, valor) {
    const obj = {};
    atribuirValorPorCaminho(obj, chave, valor);

    return validarSettings(obj);
}

function validarNumeroMinimo(erros, valor, minimo, mensagem) {
    if (valor === undefined || valor === null || valor === '') {
        return;
    }

    const numero = Number(valor);

    if (!Number.isFinite(numero) || numero < minimo) {
        erros.push(mensagem);
    }
}

function validarDependencias(deps = {}) {
    const obrigatorias = [
        'dbGet',
        'dbAll',
        'dbRun'
    ];

    obrigatorias.forEach(nome => {
        if (typeof deps[nome] !== 'function') {
            throw new Error(`modules/settings.js: falta dependência ${nome}.`);
        }
    });
}

// =====================================================
// HELPERS
// =====================================================

function normalizarChave(chave) {
    return String(chave || '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '_')
        .replace(/[^a-z0-9_.-]/g, '');
}

function normalizarChaveSimples(chave) {
    return String(chave || '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '_')
        .replace(/[^a-z0-9_-]/g, '');
}

function safeJson(valor, fallback = null) {
    try {
        if (valor === null || valor === undefined || valor === '') {
            return fallback;
        }

        if (typeof valor === 'object') {
            return valor;
        }

        return JSON.parse(valor);
    } catch {
        return fallback;
    }
}

function clonarObjeto(obj) {
    return JSON.parse(JSON.stringify(obj));
}

function mergeProfundo(base, extra) {
    Object.entries(extra || {}).forEach(([chave, valor]) => {
        if (
            valor &&
            typeof valor === 'object' &&
            !Array.isArray(valor) &&
            base[chave] &&
            typeof base[chave] === 'object' &&
            !Array.isArray(base[chave])
        ) {
            mergeProfundo(base[chave], valor);
            return;
        }

        base[chave] = valor;
    });

    return base;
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
    criarRotasSettings,
    registarRotasSettings,

    obterTodasSettings,
    obterSettingsComPadroes,
    obterSetting,
    guardarSetting,

    converterSettingsParaEntradas,
    atribuirValorPorCaminho,

    validarSettings,
    validarSettingIndividual,

    SETTINGS_PADRAO
};