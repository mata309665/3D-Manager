// =====================================================
// 3D MANAGER - IA3D_CONTEXTO.JS
// Contexto de leitura para a IA3D
// A IA3D pode ler dados e ficheiros permitidos,
// mas NÃO pode alterar a base de dados nem executar SQL livre.
// Uso interno do app.js / modules/ia3d_leitura.js
// =====================================================

'use strict';

const path = require('path');
const fs = require('fs');

// =====================================================
// CONFIGURAÇÕES
// =====================================================

const IA3D_CONFIG_PADRAO = {
    modo: 'leitura',

    pode_ler_db: true,
    pode_ler_ficheiros: true,

    pode_modificar_db: false,
    pode_executar_sql: false,

    max_pecas: 60,
    max_materiais: 80,
    max_filamentos: 100,
    max_encomendas: 120,
    max_clientes: 80,
    max_impressoras: 50,
    max_movimentos_stock: 80,

    max_ficheiros_contexto: 50,
    max_caracteres_por_ficheiro: 18000,

    incluir_ficheiros_projecto: true,
    incluir_estrutura_projecto: true,
    incluir_dados_db: true
};

const FICHEIROS_PERMITIDOS_PADRAO = [
    'app.js',

    'public/index.html',
    'public/pecas.html',
    'public/materiais.html',
    'public/filamentos.html',
    'public/encomendas.html',
    'public/impressoras.html',
    'public/settings.html',

    'public/css/app.css',
    'public/css/index.css',
    'public/css/pecas.css',
    'public/css/materiais.css',
    'public/css/filamentos.css',
    'public/css/encomendas.css',
    'public/css/impressoras.css',
    'public/css/settings.css',

    'public/js/common.js',
    'public/js/dashboard.js',
    'public/js/pecas.js',
    'public/js/materiais.js',
    'public/js/filamentos.js',
    'public/js/encomendas.js',
    'public/js/impressoras.js',
    'public/js/settings.js',

    'modules/db.js',
    'modules/custos_encomendas.js',
    'modules/encomendas.js',
    'modules/pecas.js',
    'modules/materiais.js',
    'modules/filamentos.js',
    'modules/stock.js',
    'modules/clientes.js',
    'modules/settings.js',

    'modules/status_impressao.js',
    'modules/comandos_impressora.js',
    'modules/ftp_impressora.js',
    'modules/camera_impressora.js'
];

const PASTAS_ESTRUTURA_PERMITIDAS = [
    'public',
    'public/css',
    'public/js',
    'modules'
];

// =====================================================
// CONTEXTO PRINCIPAL
// =====================================================

async function obterContextoIA3D(deps = {}, opcoes = {}) {
    validarDependenciasLeitura(deps);

    const config = normalizarConfigIA3D(opcoes);

    const contexto = {
        ia3d: {
            modo: 'leitura',
            pode_ler_db: true,
            pode_ler_ficheiros: true,
            pode_modificar_db: false,
            pode_executar_sql: false,
            aviso: 'A IA3D está em modo apenas leitura. Não pode alterar dados, apagar dados, criar registos ou executar SQL livre.'
        },

        gerado_em: new Date().toISOString(),

        resumo: {},
        dados: {},
        estrutura_projecto: [],
        ficheiros_projecto: []
    };

    if (config.incluir_dados_db && config.pode_ler_db) {
        contexto.resumo = await obterResumoSistemaIA3D(deps);
        contexto.dados = await obterDadosBaseDadosIA3D(deps, config);
    }

    if (config.incluir_estrutura_projecto && config.pode_ler_ficheiros) {
        contexto.estrutura_projecto = obterEstruturaProjectoIA3D(deps, config);
    }

    if (config.incluir_ficheiros_projecto && config.pode_ler_ficheiros) {
        contexto.ficheiros_projecto = obterConteudoFicheirosProjectoIA3D(deps, config);
    }

    return contexto;
}

// =====================================================
// RESUMO DO SISTEMA
// =====================================================

async function obterResumoSistemaIA3D(deps = {}) {
    const { dbGet } = deps;

    const [
        totalPecas,
        totalMateriais,
        totalFilamentos,
        totalEncomendas,
        totalClientes,
        totalImpressoras,
        encomendasAbertas,
        encomendasUrgentes,
        encomendasAtrasadas,
        valorEncomendasAbertas,
        stockMateriaisBaixo,
        stockMateriaisEsgotado,
        filamentosQuaseVazios,
        filamentosEsgotados,
        valorStockMateriais,
        valorStockFilamentos
    ] = await Promise.all([
        contarTabela(dbGet, 'pecas_3d'),
        contarTabela(dbGet, 'materiais_base'),
        contarTabela(dbGet, 'filamentos'),
        contarTabela(dbGet, 'encomendas'),
        contarTabela(dbGet, 'clientes'),
        contarTabela(dbGet, 'impressoras'),

        dbGet(`
            SELECT COUNT(*) AS total
            FROM encomendas
            WHERE estado NOT IN ('Entregue', 'Concluída', 'Cancelada', 'Cancelado')
        `),

        dbGet(`
            SELECT COUNT(*) AS total
            FROM encomendas
            WHERE prioridade = 'Urgente'
              AND estado NOT IN ('Entregue', 'Concluída', 'Cancelada', 'Cancelado')
        `),

        dbGet(`
            SELECT COUNT(*) AS total
            FROM encomendas
            WHERE estado NOT IN ('Entregue', 'Concluída', 'Cancelada', 'Cancelado')
              AND data_entrega_prevista IS NOT NULL
              AND data_entrega_prevista != ''
              AND date(data_entrega_prevista) < date('now')
        `),

        dbGet(`
            SELECT COALESCE(SUM(preco_estimado), 0) AS total
            FROM encomendas
            WHERE estado NOT IN ('Entregue', 'Concluída', 'Cancelada', 'Cancelado')
        `),

        dbGet(`
            SELECT COUNT(*) AS total
            FROM materiais_base
            WHERE quantidade_disponivel > 0
              AND qtd_minima_stock > 0
              AND quantidade_disponivel <= qtd_minima_stock
        `),

        dbGet(`
            SELECT COUNT(*) AS total
            FROM materiais_base
            WHERE quantidade_disponivel <= 0
        `),

        dbGet(`
            SELECT COUNT(*) AS total
            FROM filamentos
            WHERE estado != 'Arquivada'
              AND peso_restante_gramas > 0
              AND qtd_minima_stock > 0
              AND peso_restante_gramas <= qtd_minima_stock
        `),

        dbGet(`
            SELECT COUNT(*) AS total
            FROM filamentos
            WHERE estado != 'Arquivada'
              AND peso_restante_gramas <= 0
        `),

        dbGet(`
            SELECT COALESCE(SUM(
                CASE
                    WHEN unidade = 'kg' THEN quantidade_disponivel * preco_kg
                    WHEN unidade = 'g' THEN (quantidade_disponivel / 1000.0) * preco_kg
                    ELSE quantidade_disponivel * preco
                END
            ), 0) AS total
            FROM materiais_base
        `),

        dbGet(`
            SELECT COALESCE(SUM((peso_restante_gramas / 1000.0) * preco_kg), 0) AS total
            FROM filamentos
            WHERE estado != 'Arquivada'
        `)
    ]);

    return {
        total_pecas: numero(totalPecas?.total),
        total_materiais: numero(totalMateriais?.total),
        total_filamentos: numero(totalFilamentos?.total),
        total_encomendas: numero(totalEncomendas?.total),
        total_clientes: numero(totalClientes?.total),
        total_impressoras: numero(totalImpressoras?.total),

        encomendas_abertas: numero(encomendasAbertas?.total),
        encomendas_urgentes: numero(encomendasUrgentes?.total),
        encomendas_atrasadas: numero(encomendasAtrasadas?.total),
        valor_encomendas_abertas: moeda(valorEncomendasAbertas?.total),

        materiais_stock_baixo: numero(stockMateriaisBaixo?.total),
        materiais_esgotados: numero(stockMateriaisEsgotado?.total),
        filamentos_quase_vazios: numero(filamentosQuaseVazios?.total),
        filamentos_esgotados: numero(filamentosEsgotados?.total),

        valor_stock_materiais: moeda(valorStockMateriais?.total),
        valor_stock_filamentos: moeda(valorStockFilamentos?.total),
        valor_stock_total: moeda(
            numero(valorStockMateriais?.total) +
            numero(valorStockFilamentos?.total)
        )
    };
}

async function contarTabela(dbGet, tabela) {
    try {
        return await dbGet(`SELECT COUNT(*) AS total FROM ${tabela}`);
    } catch {
        return { total: 0 };
    }
}

// =====================================================
// DADOS DA BASE DE DADOS
// =====================================================

async function obterDadosBaseDadosIA3D(deps = {}, config = IA3D_CONFIG_PADRAO) {
    const dados = {};

    dados.pecas_recentes = await obterPecasIA3D(deps, config);
    dados.materiais = await obterMateriaisIA3D(deps, config);
    dados.filamentos = await obterFilamentosIA3D(deps, config);
    dados.encomendas = await obterEncomendasIA3D(deps, config);
    dados.clientes = await obterClientesIA3D(deps, config);
    dados.impressoras = await obterImpressorasIA3D(deps, config);
    dados.stock_movimentos = await obterMovimentosStockIA3D(deps, config);
    dados.settings = await obterSettingsIA3D(deps);

    return dados;
}

// =====================================================
// PEÇAS
// =====================================================

async function obterPecasIA3D(deps = {}, config = IA3D_CONFIG_PADRAO) {
    const { dbAll } = deps;

    const rows = await dbAll(`
        SELECT
            p.*,
            COUNT(DISTINCT f.id) AS total_fotos,
            COUNT(DISTINCT m.id) AS total_mesas_registadas
        FROM pecas_3d p
        LEFT JOIN pecas_fotos f ON f.peca_id = p.id
        LEFT JOIN pecas_3mf_mesas m ON m.peca_id = p.id
        GROUP BY p.id
        ORDER BY p.criado_em DESC
        LIMIT ?
    `, [config.max_pecas]);

    return rows.map(row => ({
        id: row.id,
        nome_peca: row.nome_peca || '',
        categoria: row.categoria || '',
        descricao: row.descricao || '',
        valor_peca: moeda(row.valor_peca),
        extensao: row.extensao || '',
        tipo_ficheiro: row.tipo_ficheiro || '',
        caminho: row.caminho || '',
        peso_estimado_gramas: numero(row.peso_estimado_gramas),
        tempo_estimado_minutos: numero(row.tempo_estimado_minutos),
        material_recomendado: row.material_recomendado || '',
        cor_recomendada: row.cor_recomendada || '',
        total_objectos: numero(row.total_objectos),
        total_mesas: numero(row.total_mesas),
        total_fotos: numero(row.total_fotos),
        total_mesas_registadas: numero(row.total_mesas_registadas),
        estado: row.estado || '',
        notas: row.notas || '',
        criado_em: row.criado_em,
        atualizado_em: row.atualizado_em
    }));
}

// =====================================================
// MATERIAIS
// =====================================================

async function obterMateriaisIA3D(deps = {}, config = IA3D_CONFIG_PADRAO) {
    const { dbAll } = deps;

    const rows = await dbAll(`
        SELECT *
        FROM materiais_base
        ORDER BY
            CASE
                WHEN quantidade_disponivel <= 0 THEN 1
                WHEN qtd_minima_stock > 0 AND quantidade_disponivel <= qtd_minima_stock THEN 2
                ELSE 3
            END ASC,
            nome_material ASC
        LIMIT ?
    `, [config.max_materiais]);

    return rows.map(row => ({
        id: row.id,
        nome_material: row.nome_material || '',
        tipo: row.tipo || '',
        marca: row.marca || '',
        referencia: row.referencia || '',
        preco: moeda(row.preco),
        preco_kg: moeda(row.preco_kg),
        fornecedor: row.fornecedor || '',
        quantidade_total: numero(row.quantidade_total),
        quantidade_disponivel: numero(row.quantidade_disponivel),
        unidade: row.unidade || 'g',
        qtd_minima_stock: numero(row.qtd_minima_stock),
        estado_stock: calcularEstadoStockMaterial(row),
        localizacao: row.localizacao || '',
        notas: row.notas || '',
        criado_em: row.criado_em,
        atualizado_em: row.atualizado_em
    }));
}

// =====================================================
// FILAMENTOS
// =====================================================

async function obterFilamentosIA3D(deps = {}, config = IA3D_CONFIG_PADRAO) {
    const { dbAll } = deps;

    const rows = await dbAll(`
        SELECT
            f.*,
            i.nome AS impressora_nome,
            i.modelo AS impressora_modelo
        FROM filamentos f
        LEFT JOIN impressoras i ON i.id = f.impressora_id
        ORDER BY
            CASE
                WHEN f.estado = 'Esgotada' OR f.peso_restante_gramas <= 0 THEN 1
                WHEN f.estado = 'Quase vazia'
                  OR (
                        f.qtd_minima_stock > 0
                        AND f.peso_restante_gramas > 0
                        AND f.peso_restante_gramas <= f.qtd_minima_stock
                     ) THEN 2
                WHEN f.estado = 'Em uso' THEN 3
                WHEN f.estado = 'Nova' THEN 4
                ELSE 5
            END ASC,
            f.tipo_filamento ASC,
            f.cor ASC
        LIMIT ?
    `, [config.max_filamentos]);

    return rows.map(row => ({
        id: row.id,
        nome_material: row.nome_material || '',
        tipo_filamento: row.tipo_filamento || '',
        marca: row.marca || '',
        cor: row.cor || '',
        cor_hex: row.cor_hex || '',
        preco_kg: moeda(row.preco_kg),
        preco_bobine: moeda(row.preco_bobine),
        peso_inicial_gramas: numero(row.peso_inicial_gramas),
        peso_restante_gramas: numero(row.peso_restante_gramas),
        peso_usado_gramas: Math.max(
            0,
            moedaNumero(numero(row.peso_inicial_gramas) - numero(row.peso_restante_gramas))
        ),
        percentagem_restante: calcularPercentagem(
            row.peso_restante_gramas,
            row.peso_inicial_gramas
        ),
        qtd_minima_stock: numero(row.qtd_minima_stock),
        estado: calcularEstadoFilamento(row),
        fornecedor: row.fornecedor || '',
        impressora_id: row.impressora_id ?? null,
        impressora_nome: row.impressora_nome || '',
        impressora_modelo: row.impressora_modelo || '',
        ams_id: row.ams_id || '',
        ams_slot: row.ams_slot || '',
        localizacao: row.localizacao || '',
        notas: row.notas || '',
        criado_em: row.criado_em,
        atualizado_em: row.atualizado_em
    }));
}

// =====================================================
// ENCOMENDAS
// =====================================================

async function obterEncomendasIA3D(deps = {}, config = IA3D_CONFIG_PADRAO) {
    const { dbAll } = deps;

    const rows = await dbAll(`
        SELECT
            e.*,

            c.valor_por_100g,
            c.valor_base_impressao,
            c.custos_administrativos,
            c.valor_mao_obra,
            c.custos_equipamento_extra,
            c.outros_custos,
            c.custo_total,
            c.preco_final,
            c.lucro_estimado,
            c.margem_percentagem

        FROM encomendas e
        LEFT JOIN encomenda_custos c ON c.encomenda_id = e.id
        ORDER BY
            CASE
                WHEN e.estado IN ('Entregue', 'Concluída', 'Cancelada', 'Cancelado') THEN 1
                ELSE 0
            END ASC,
            CASE e.prioridade
                WHEN 'Urgente' THEN 1
                WHEN 'Alta' THEN 2
                WHEN 'Normal' THEN 3
                WHEN 'Baixa' THEN 4
                ELSE 5
            END ASC,
            date(COALESCE(NULLIF(e.data_entrega_prevista, ''), e.criado_em)) ASC,
            e.criado_em DESC
        LIMIT ?
    `, [config.max_encomendas]);

    return rows.map(row => ({
        id: row.id,

        cliente_id: row.cliente_id ?? null,
        cliente: row.cliente || '',
        contacto: row.contacto || '',

        descricao: row.descricao || '',
        estado: row.estado || '',
        prioridade: row.prioridade || 'Normal',

        material: row.material || '',
        filamento_id: row.filamento_id ?? null,

        ficheiros_ids: safeJson(row.ficheiros_ids, []),
        cores: safeJson(row.cores, []),

        peso_gramas: numero(row.peso_gramas),

        custo_base_peso: moeda(row.custo_base_peso),
        preco_estimado: moeda(row.preco_estimado),

        custos: {
            valor_por_100g: moeda(row.valor_por_100g),
            valor_base_impressao: moeda(row.valor_base_impressao),
            custos_administrativos: moeda(row.custos_administrativos),
            valor_mao_obra: moeda(row.valor_mao_obra),
            custos_equipamento_extra: moeda(row.custos_equipamento_extra),
            outros_custos: moeda(row.outros_custos),
            custo_total: moeda(row.custo_total),
            preco_final: moeda(row.preco_final),
            lucro_estimado: moeda(row.lucro_estimado),
            margem_percentagem: numero(row.margem_percentagem)
        },

        data_entrada: row.data_entrada || '',
        data_entrega_prevista: row.data_entrega_prevista || '',
        data_entrega_real: row.data_entrega_real || '',

        atrasada: verificarEncomendaAtrasada(row),
        fechada: verificarEncomendaFechada(row),

        estado_pagamento: row.estado_pagamento || '',
        valor_pago: moeda(row.valor_pago),
        metodo_pagamento: row.metodo_pagamento || '',

        notas: row.notas || '',
        observacoes_cliente: row.observacoes_cliente || '',
        observacoes_internas: row.observacoes_internas || '',

        criado_em: row.criado_em,
        atualizado_em: row.atualizado_em
    }));
}

// =====================================================
// CLIENTES
// =====================================================

async function obterClientesIA3D(deps = {}, config = IA3D_CONFIG_PADRAO) {
    const { dbAll } = deps;

    const rows = await dbAll(`
        SELECT *
        FROM clientes
        ORDER BY total_gasto DESC, total_encomendas DESC, nome ASC
        LIMIT ?
    `, [config.max_clientes]);

    return rows.map(row => ({
        id: row.id,
        nome: row.nome || '',
        contacto: row.contacto || '',
        email: row.email || '',
        morada: row.morada || '',
        nif: row.nif || '',
        total_encomendas: numero(row.total_encomendas),
        total_gasto: moeda(row.total_gasto),
        ultima_encomenda_em: row.ultima_encomenda_em || '',
        notas: row.notas || '',
        criado_em: row.criado_em,
        atualizado_em: row.atualizado_em
    }));
}

// =====================================================
// IMPRESSORAS
// =====================================================

async function obterImpressorasIA3D(deps = {}, config = IA3D_CONFIG_PADRAO) {
    const { dbAll } = deps;

    const rows = await dbAll(`
        SELECT *
        FROM impressoras
        ORDER BY criado_em DESC
        LIMIT ?
    `, [config.max_impressoras]);

    return rows.map(row => ({
        id: row.id,
        nome: row.nome || '',
        fabricante: row.fabricante || '',
        modelo: row.modelo || '',
        tipo: row.tipo || '',
        estado: row.estado || '',
        ip: row.ip || '',
        access_code_configurado: Boolean(row.access_code),
        serial_number_configurado: Boolean(row.serial_number),
        porta_mqtt: numero(row.porta_mqtt),
        porta_camera: numero(row.porta_camera),
        porta_ftp: numero(row.porta_ftp),
        camera_tipo: row.camera_tipo || '',
        volume_impressao: row.volume_impressao || '',
        ultimo_estado: safeJson(row.ultimo_estado_json, null),
        ultima_leitura_em: row.ultima_leitura_em || '',
        notas: row.notas || '',
        criado_em: row.criado_em,
        atualizado_em: row.atualizado_em
    }));
}

// =====================================================
// MOVIMENTOS DE STOCK
// =====================================================

async function obterMovimentosStockIA3D(deps = {}, config = IA3D_CONFIG_PADRAO) {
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
    `, [config.max_movimentos_stock]);

    return rows.map(row => ({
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
        quantidade: numero(row.quantidade),
        unidade: row.unidade || 'g',
        quantidade_antes: numero(row.quantidade_antes),
        quantidade_depois: numero(row.quantidade_depois),

        motivo: row.motivo || '',
        notas: row.notas || '',
        criado_em: row.criado_em
    }));
}

// =====================================================
// SETTINGS
// =====================================================

async function obterSettingsIA3D(deps = {}) {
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

// =====================================================
// ESTRUTURA DO PROJECTO
// =====================================================

function obterEstruturaProjectoIA3D(deps = {}, config = IA3D_CONFIG_PADRAO) {
    const ROOT_DIR = obterRootDir(deps);
    const resultado = [];

    PASTAS_ESTRUTURA_PERMITIDAS.forEach(pastaRelativa => {
        const pastaAbsoluta = path.join(ROOT_DIR, pastaRelativa);

        if (!fs.existsSync(pastaAbsoluta)) return;

        try {
            const itens = fs.readdirSync(pastaAbsoluta, { withFileTypes: true })
                .filter(item => !item.name.startsWith('.'))
                .filter(item => !deveIgnorarFicheiroOuPasta(item.name))
                .map(item => ({
                    nome: item.name,
                    tipo: item.isDirectory() ? 'pasta' : 'ficheiro',
                    caminho: path
                        .join(pastaRelativa, item.name)
                        .replace(/\\/g, '/')
                }));

            resultado.push({
                pasta: pastaRelativa,
                itens
            });

        } catch (err) {
            resultado.push({
                pasta: pastaRelativa,
                erro: err.message
            });
        }
    });

    return resultado;
}

// =====================================================
// CONTEÚDO DOS FICHEIROS DO PROJECTO
// =====================================================

function obterConteudoFicheirosProjectoIA3D(deps = {}, config = IA3D_CONFIG_PADRAO) {
    const ROOT_DIR = obterRootDir(deps);
    const maxFicheiros = numero(config.max_ficheiros_contexto) || IA3D_CONFIG_PADRAO.max_ficheiros_contexto;
    const maxCaracteres = numero(config.max_caracteres_por_ficheiro) || IA3D_CONFIG_PADRAO.max_caracteres_por_ficheiro;

    const ficheirosPermitidos = Array.isArray(config.ficheiros_permitidos)
        ? config.ficheiros_permitidos
        : FICHEIROS_PERMITIDOS_PADRAO;

    return ficheirosPermitidos
        .slice(0, maxFicheiros)
        .map(rel => normalizarCaminhoRelativo(rel))
        .filter(Boolean)
        .filter(rel => caminhoRelativoSeguro(rel))
        .map(rel => {
            const absoluto = path.join(ROOT_DIR, rel);

            if (!fs.existsSync(absoluto)) {
                return null;
            }

            try {
                const stat = fs.statSync(absoluto);

                if (!stat.isFile()) {
                    return null;
                }

                if (stat.size > 1200 * 1024) {
                    return {
                        caminho: rel,
                        tamanho: stat.size,
                        conteudo: '[Ficheiro demasiado grande para leitura directa.]',
                        truncado: true
                    };
                }

                const conteudo = fs.readFileSync(absoluto, 'utf8');

                return {
                    caminho: rel,
                    tamanho: stat.size,
                    conteudo: conteudo.slice(0, maxCaracteres),
                    truncado: conteudo.length > maxCaracteres
                };

            } catch (err) {
                return {
                    caminho: rel,
                    erro: err.message
                };
            }
        })
        .filter(Boolean);
}

// =====================================================
// LOGS DA IA3D
// =====================================================

async function registarLogIA3DLeitura(deps = {}, dados = {}) {
    const { dbRun } = deps;

    if (typeof dbRun !== 'function') {
        return null;
    }

    try {
        const result = await dbRun(`
            INSERT INTO ia3d_logs
            (
                tipo,
                pagina,
                pergunta,
                resposta,
                contexto_resumo_json
            )
            VALUES (?, ?, ?, ?, ?)
        `, [
            'leitura',
            String(dados.pagina || '').trim(),
            String(dados.pergunta || '').trim(),
            String(dados.resposta || '').trim(),
            JSON.stringify(dados.contexto_resumo || {})
        ]);

        return result.lastID;

    } catch (err) {
        console.warn('Não foi possível registar log da IA3D:', err.message);
        return null;
    }
}

// =====================================================
// TEXTO BASE DO SISTEMA PARA A IA3D
// =====================================================

function criarInstrucaoSistemaIA3D(contexto = {}, extras = {}) {
    return `
Tu és a IA3D, a assistente técnica do sistema local "3D Manager".

Regras obrigatórias:
- Responde sempre em português de Portugal.
- Usa linguagem clara, directa e profissional.
- Estás em modo APENAS LEITURA.
- Não podes criar, editar, apagar ou modificar dados.
- Não podes executar SQL.
- Não podes pedir alterações directas à base de dados.
- Não inventes dados que não estejam no contexto.
- Quando não houver informação suficiente, diz claramente o que falta.
- Podes analisar a base de dados apresentada no contexto.
- Podes analisar os ficheiros permitidos apresentados no contexto.
- Podes sugerir alterações, mas não as executar.

Página actual:
${extras.pagina || 'desconhecida'}

Contexto real do sistema:
${JSON.stringify(contexto, null, 2)}
`;
}

// =====================================================
// CONFIGURAÇÃO
// =====================================================

function normalizarConfigIA3D(opcoes = {}) {
    const config = {
        ...IA3D_CONFIG_PADRAO,
        ...opcoes
    };

    config.modo = 'leitura';

    config.pode_ler_db = config.pode_ler_db !== false;
    config.pode_ler_ficheiros = config.pode_ler_ficheiros !== false;

    config.pode_modificar_db = false;
    config.pode_executar_sql = false;

    config.max_pecas = limitarNumero(config.max_pecas, 1, 300);
    config.max_materiais = limitarNumero(config.max_materiais, 1, 300);
    config.max_filamentos = limitarNumero(config.max_filamentos, 1, 400);
    config.max_encomendas = limitarNumero(config.max_encomendas, 1, 400);
    config.max_clientes = limitarNumero(config.max_clientes, 1, 300);
    config.max_impressoras = limitarNumero(config.max_impressoras, 1, 150);
    config.max_movimentos_stock = limitarNumero(config.max_movimentos_stock, 1, 300);

    config.max_ficheiros_contexto = limitarNumero(config.max_ficheiros_contexto, 1, 100);
    config.max_caracteres_por_ficheiro = limitarNumero(config.max_caracteres_por_ficheiro, 1000, 50000);

    return config;
}

// =====================================================
// VALIDAÇÕES
// =====================================================

function validarDependenciasLeitura(deps = {}) {
    const obrigatorias = [
        'dbGet',
        'dbAll'
    ];

    obrigatorias.forEach(nome => {
        if (typeof deps[nome] !== 'function') {
            throw new Error(`modules/ia3d_contexto.js: falta dependência ${nome}.`);
        }
    });
}

// =====================================================
// HELPERS DE ESTADO
// =====================================================

function calcularEstadoStockMaterial(material = {}) {
    const quantidade = numero(material.quantidade_disponivel);
    const minimo = numero(material.qtd_minima_stock);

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

    const restante = numero(filamento.peso_restante_gramas);
    const inicial = numero(filamento.peso_inicial_gramas);
    const minimo = numero(filamento.qtd_minima_stock);

    if (restante <= 0) {
        return 'Esgotada';
    }

    if (minimo > 0 && restante <= minimo) {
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

    if (inicial > 0 && restante >= inicial) {
        return 'Nova';
    }

    return 'Em uso';
}

function verificarEncomendaFechada(encomenda = {}) {
    return [
        'Entregue',
        'Concluída',
        'Cancelada',
        'Cancelado'
    ].includes(encomenda.estado);
}

function verificarEncomendaAtrasada(encomenda = {}) {
    if (verificarEncomendaFechada(encomenda)) return false;
    if (!encomenda.data_entrega_prevista) return false;

    const hoje = dataHojeISO();

    return String(encomenda.data_entrega_prevista).slice(0, 10) < hoje;
}

// =====================================================
// HELPERS DE CAMINHOS
// =====================================================

function obterRootDir(deps = {}) {
    return deps.ROOT_DIR || path.resolve(__dirname, '..');
}

function normalizarCaminhoRelativo(caminho) {
    return String(caminho || '')
        .trim()
        .replace(/\\/g, '/')
        .replace(/^\/+/, '');
}

function caminhoRelativoSeguro(caminho) {
    const rel = normalizarCaminhoRelativo(caminho);

    if (!rel) return false;
    if (rel.includes('..')) return false;
    if (path.isAbsolute(rel)) return false;
    if (deveIgnorarFicheiroOuPasta(rel)) return false;

    return true;
}

function deveIgnorarFicheiroOuPasta(nome) {
    const lower = String(nome || '').toLowerCase();

    const bloqueados = [
        'node_modules',
        '.git',
        '.env',
        'database',
        'uploads',
        'package-lock.json',
        '3d_manager.db'
    ];

    return bloqueados.some(item => lower.includes(item));
}

// =====================================================
// HELPERS GERAIS
// =====================================================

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

function numero(valor) {
    if (valor === null || valor === undefined || valor === '') {
        return 0;
    }

    if (typeof valor === 'string') {
        valor = valor
            .replace(/\s+/g, '')
            .replace(',', '.');
    }

    const n = Number(valor);

    if (!Number.isFinite(n)) {
        return 0;
    }

    return n;
}

function moeda(valor) {
    return Math.round(numero(valor) * 100) / 100;
}

function moedaNumero(valor) {
    return Math.round(numero(valor) * 100) / 100;
}

function calcularPercentagem(parte, total) {
    const p = numero(parte);
    const t = numero(total);

    if (t <= 0) {
        return p > 0 ? 100 : 0;
    }

    const percentagem = (p / t) * 100;

    return Math.max(0, Math.min(100, Math.round(percentagem * 100) / 100));
}

function limitarNumero(valor, minimo, maximo) {
    const n = numero(valor);

    if (n < minimo) return minimo;
    if (n > maximo) return maximo;

    return n;
}

function dataHojeISO() {
    const hoje = new Date();

    const ano = hoje.getFullYear();
    const mes = String(hoje.getMonth() + 1).padStart(2, '0');
    const dia = String(hoje.getDate()).padStart(2, '0');

    return `${ano}-${mes}-${dia}`;
}

// =====================================================
// EXPORTS
// =====================================================

module.exports = {
    IA3D_CONFIG_PADRAO,
    FICHEIROS_PERMITIDOS_PADRAO,
    PASTAS_ESTRUTURA_PERMITIDAS,

    obterContextoIA3D,

    obterResumoSistemaIA3D,
    obterDadosBaseDadosIA3D,

    obterPecasIA3D,
    obterMateriaisIA3D,
    obterFilamentosIA3D,
    obterEncomendasIA3D,
    obterClientesIA3D,
    obterImpressorasIA3D,
    obterMovimentosStockIA3D,
    obterSettingsIA3D,

    obterEstruturaProjectoIA3D,
    obterConteudoFicheirosProjectoIA3D,

    registarLogIA3DLeitura,
    criarInstrucaoSistemaIA3D,

    normalizarConfigIA3D,

    calcularEstadoStockMaterial,
    calcularEstadoFilamento,
    verificarEncomendaAtrasada,
    verificarEncomendaFechada,

    safeJson
};