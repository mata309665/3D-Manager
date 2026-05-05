// =====================================================
// 3D MANAGER - DB.JS
// Gestão central da base de dados SQLite
// Uso interno do app.js
// =====================================================

'use strict';

const path = require('path');
const fs = require('fs');
const sqlite3 = require('sqlite3').verbose();

// =====================================================
// ESTADO INTERNO
// =====================================================

let db = null;
let caminhos = null;

// =====================================================
// INICIALIZAÇÃO
// =====================================================

async function iniciarBaseDados(opcoes = {}) {
    const ROOT_DIR = opcoes.ROOT_DIR || path.resolve(__dirname, '..');

    caminhos = {
        ROOT_DIR,
        PUBLIC_DIR: path.join(ROOT_DIR, 'public'),
        UPLOADS_DIR: path.join(ROOT_DIR, 'uploads'),
        MODELOS_DIR: path.join(ROOT_DIR, 'uploads', 'modelos'),
        FOTOS_DIR: path.join(ROOT_DIR, 'uploads', 'fotos'),
        PRINT_FILES_DIR: path.join(ROOT_DIR, 'uploads', 'print_files'),
        DATABASE_DIR: path.join(ROOT_DIR, 'database'),
        DB_PATH: path.join(ROOT_DIR, 'database', '3d_manager.db')
    };

    criarPastasNecessarias();

    db = new sqlite3.Database(caminhos.DB_PATH);

    await dbRun(`PRAGMA foreign_keys = ON`);

    await criarTabelas();
    await migrarTabelasAntigas();

    return {
        db,
        caminhos,
        dbGet,
        dbAll,
        dbRun,
        fecharBaseDados,
        safeJson
    };
}

function obterDB() {
    if (!db) {
        throw new Error('A base de dados ainda não foi iniciada.');
    }

    return db;
}

function obterCaminhos() {
    if (!caminhos) {
        throw new Error('Os caminhos da aplicação ainda não foram iniciados.');
    }

    return caminhos;
}

function criarPastasNecessarias() {
    [
        caminhos.PUBLIC_DIR,
        caminhos.UPLOADS_DIR,
        caminhos.MODELOS_DIR,
        caminhos.FOTOS_DIR,
        caminhos.PRINT_FILES_DIR,
        caminhos.DATABASE_DIR
    ].forEach(dir => {
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
    });
}

// =====================================================
// HELPERS SQLITE
// =====================================================

function dbGet(sql, params = []) {
    return new Promise((resolve, reject) => {
        obterDB().get(sql, params, (err, row) => {
            if (err) reject(err);
            else resolve(row || null);
        });
    });
}

function dbAll(sql, params = []) {
    return new Promise((resolve, reject) => {
        obterDB().all(sql, params, (err, rows) => {
            if (err) reject(err);
            else resolve(rows || []);
        });
    });
}

function dbRun(sql, params = []) {
    return new Promise((resolve, reject) => {
        obterDB().run(sql, params, function (err) {
            if (err) reject(err);
            else resolve(this);
        });
    });
}

function fecharBaseDados() {
    return new Promise(resolve => {
        if (!db) {
            resolve();
            return;
        }

        db.close(() => {
            db = null;
            resolve();
        });
    });
}

// =====================================================
// CRIAÇÃO DAS TABELAS
// =====================================================

async function criarTabelas() {
    await criarTabelaPecas();
    await criarTabelaPecasFotos();
    await criarTabelaPecas3MFMesas();

    await criarTabelaClientes();

    await criarTabelaMateriaisBase();
    await criarTabelaFilamentos();
    await criarTabelaStockMovimentos();

    await criarTabelaEncomendas();
    await criarTabelaEncomendaCustos();

    await criarTabelaImpressoras();
    await criarTabelaImpressoraFicheiros();
    await criarTabelaImpressoraEventos();

    await criarTabelaSettings();

    await criarTabelaIA3DLogs();
}

// =====================================================
// PEÇAS 3D
// =====================================================

async function criarTabelaPecas() {
    await dbRun(`
        CREATE TABLE IF NOT EXISTS pecas_3d (
            id INTEGER PRIMARY KEY AUTOINCREMENT,

            nome_peca TEXT NOT NULL,
            categoria TEXT,
            descricao TEXT,
            valor_peca REAL DEFAULT 0,
            notas TEXT,

            nome_original TEXT NOT NULL,
            nome_guardado TEXT NOT NULL,
            caminho TEXT NOT NULL,
            extensao TEXT NOT NULL,
            tipo_ficheiro TEXT,

            tamanho INTEGER DEFAULT 0,

            peso_estimado_gramas REAL DEFAULT 0,
            tempo_estimado_minutos REAL DEFAULT 0,
            material_recomendado TEXT,
            cor_recomendada TEXT,

            total_objectos INTEGER DEFAULT 0,
            total_mesas INTEGER DEFAULT 0,

            estado TEXT DEFAULT 'Activa',

            criado_em TEXT DEFAULT CURRENT_TIMESTAMP,
            atualizado_em TEXT DEFAULT CURRENT_TIMESTAMP
        )
    `);
}

async function criarTabelaPecasFotos() {
    await dbRun(`
        CREATE TABLE IF NOT EXISTS pecas_fotos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,

            peca_id INTEGER NOT NULL,

            nome_original TEXT NOT NULL,
            nome_guardado TEXT NOT NULL,
            caminho TEXT NOT NULL,

            criado_em TEXT DEFAULT CURRENT_TIMESTAMP,

            FOREIGN KEY (peca_id) REFERENCES pecas_3d(id) ON DELETE CASCADE
        )
    `);
}

async function criarTabelaPecas3MFMesas() {
    await dbRun(`
        CREATE TABLE IF NOT EXISTS pecas_3mf_mesas (
            id INTEGER PRIMARY KEY AUTOINCREMENT,

            peca_id INTEGER NOT NULL,

            indice INTEGER DEFAULT 0,
            nome TEXT,
            descricao TEXT,

            total_objectos INTEGER DEFAULT 0,
            thumbnail_path TEXT,

            dados_json TEXT,

            criado_em TEXT DEFAULT CURRENT_TIMESTAMP,

            FOREIGN KEY (peca_id) REFERENCES pecas_3d(id) ON DELETE CASCADE
        )
    `);
}

// =====================================================
// CLIENTES
// =====================================================

async function criarTabelaClientes() {
    await dbRun(`
        CREATE TABLE IF NOT EXISTS clientes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,

            nome TEXT NOT NULL,
            contacto TEXT,
            email TEXT,
            morada TEXT,
            nif TEXT,

            notas TEXT,

            total_encomendas INTEGER DEFAULT 0,
            total_gasto REAL DEFAULT 0,
            ultima_encomenda_em TEXT,

            criado_em TEXT DEFAULT CURRENT_TIMESTAMP,
            atualizado_em TEXT DEFAULT CURRENT_TIMESTAMP
        )
    `);
}

// =====================================================
// MATERIAIS
// =====================================================

async function criarTabelaMateriaisBase() {
    await dbRun(`
        CREATE TABLE IF NOT EXISTS materiais_base (
            id INTEGER PRIMARY KEY AUTOINCREMENT,

            nome_material TEXT NOT NULL,
            tipo TEXT,
            marca TEXT,
            referencia TEXT,

            preco REAL DEFAULT 0,
            preco_kg REAL DEFAULT 0,

            fornecedor TEXT,
            url TEXT,

            quantidade_total REAL DEFAULT 0,
            quantidade_disponivel REAL DEFAULT 0,
            unidade TEXT DEFAULT 'g',
            qtd_minima_stock REAL DEFAULT 0,

            localizacao TEXT,
            estado_stock TEXT DEFAULT 'Em stock',

            notas TEXT,

            criado_em TEXT DEFAULT CURRENT_TIMESTAMP,
            atualizado_em TEXT DEFAULT CURRENT_TIMESTAMP
        )
    `);
}

// =====================================================
// FILAMENTOS / BOBINES
// =====================================================

async function criarTabelaFilamentos() {
    await dbRun(`
        CREATE TABLE IF NOT EXISTS filamentos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,

            nome_material TEXT NOT NULL,
            tipo_filamento TEXT,
            marca TEXT,
            cor TEXT,
            cor_hex TEXT,

            preco_kg REAL DEFAULT 0,
            preco_bobine REAL DEFAULT 0,

            peso_inicial_gramas REAL DEFAULT 1000,
            peso_restante_gramas REAL DEFAULT 0,
            peso_bobine_vazia_gramas REAL DEFAULT 0,

            qtd_minima_stock REAL DEFAULT 0,

            fornecedor TEXT,
            url TEXT,

            impressora_id INTEGER,
            ams_id TEXT,
            ams_slot TEXT,

            localizacao TEXT,
            estado TEXT DEFAULT 'Nova',

            notas TEXT,

            criado_em TEXT DEFAULT CURRENT_TIMESTAMP,
            atualizado_em TEXT DEFAULT CURRENT_TIMESTAMP,

            FOREIGN KEY (impressora_id) REFERENCES impressoras(id) ON DELETE SET NULL
        )
    `);
}

// =====================================================
// STOCK / MOVIMENTOS
// =====================================================

async function criarTabelaStockMovimentos() {
    await dbRun(`
        CREATE TABLE IF NOT EXISTS stock_movimentos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,

            origem_tipo TEXT NOT NULL,
            origem_id INTEGER,

            material_id INTEGER,
            filamento_id INTEGER,
            encomenda_id INTEGER,

            tipo_movimento TEXT NOT NULL,
            quantidade REAL NOT NULL,
            unidade TEXT DEFAULT 'g',

            quantidade_antes REAL,
            quantidade_depois REAL,

            motivo TEXT,
            notas TEXT,

            criado_em TEXT DEFAULT CURRENT_TIMESTAMP,

            FOREIGN KEY (material_id) REFERENCES materiais_base(id) ON DELETE SET NULL,
            FOREIGN KEY (filamento_id) REFERENCES filamentos(id) ON DELETE SET NULL,
            FOREIGN KEY (encomenda_id) REFERENCES encomendas(id) ON DELETE SET NULL
        )
    `);
}

// =====================================================
// ENCOMENDAS
// =====================================================

async function criarTabelaEncomendas() {
    await dbRun(`
        CREATE TABLE IF NOT EXISTS encomendas (
            id INTEGER PRIMARY KEY AUTOINCREMENT,

            cliente_id INTEGER,
            cliente TEXT NOT NULL,
            contacto TEXT,

            descricao TEXT,
            estado TEXT DEFAULT 'Pendente',
            prioridade TEXT DEFAULT 'Normal',

            material TEXT,
            filamento_id INTEGER,

            ficheiros_ids TEXT,
            cores TEXT,

            peso_gramas REAL DEFAULT 0,

            custo_base_peso REAL DEFAULT 0,
            preco_estimado REAL DEFAULT 0,

            data_entrada TEXT,
            data_entrega_prevista TEXT,
            data_entrega_real TEXT,

            estado_pagamento TEXT DEFAULT 'Pendente',
            valor_pago REAL DEFAULT 0,
            metodo_pagamento TEXT,

            notas TEXT,
            observacoes_cliente TEXT,
            observacoes_internas TEXT,

            criado_em TEXT DEFAULT CURRENT_TIMESTAMP,
            atualizado_em TEXT DEFAULT CURRENT_TIMESTAMP,

            FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE SET NULL,
            FOREIGN KEY (filamento_id) REFERENCES filamentos(id) ON DELETE SET NULL
        )
    `);
}

async function criarTabelaEncomendaCustos() {
    await dbRun(`
        CREATE TABLE IF NOT EXISTS encomenda_custos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,

            encomenda_id INTEGER NOT NULL,

            peso_gramas REAL DEFAULT 0,

            valor_por_100g REAL DEFAULT 4,
            valor_base_impressao REAL DEFAULT 0,

            custos_administrativos REAL DEFAULT 0,
            descricao_custos_administrativos TEXT,

            valor_mao_obra REAL DEFAULT 0,
            descricao_mao_obra TEXT,

            custos_equipamento_extra REAL DEFAULT 0,
            descricao_equipamento_extra TEXT,

            outros_custos REAL DEFAULT 0,
            descricao_outros_custos TEXT,

            custo_total REAL DEFAULT 0,
            preco_final REAL DEFAULT 0,

            lucro_estimado REAL DEFAULT 0,
            margem_percentagem REAL DEFAULT 0,

            dados_json TEXT,

            criado_em TEXT DEFAULT CURRENT_TIMESTAMP,
            atualizado_em TEXT DEFAULT CURRENT_TIMESTAMP,

            FOREIGN KEY (encomenda_id) REFERENCES encomendas(id) ON DELETE CASCADE
        )
    `);
}

// =====================================================
// IMPRESSORAS
// =====================================================

async function criarTabelaImpressoras() {
    await dbRun(`
        CREATE TABLE IF NOT EXISTS impressoras (
            id INTEGER PRIMARY KEY AUTOINCREMENT,

            nome TEXT NOT NULL,
            fabricante TEXT DEFAULT 'Bambu Lab',
            modelo TEXT,
            tipo TEXT DEFAULT 'FDM',
            estado TEXT DEFAULT 'Offline',

            ip TEXT,
            access_code TEXT,
            serial_number TEXT,

            porta_mqtt INTEGER DEFAULT 8883,
            porta_camera INTEGER DEFAULT 322,
            porta_ftp INTEGER DEFAULT 990,

            camera_tipo TEXT DEFAULT 'RTSPS',
            camera_path TEXT DEFAULT '',
            url_camera TEXT,
            url_interface TEXT,

            volume_impressao TEXT,

            ultimo_estado_json TEXT,
            ultima_leitura_em TEXT,

            notas TEXT,

            criado_em TEXT DEFAULT CURRENT_TIMESTAMP,
            atualizado_em TEXT DEFAULT CURRENT_TIMESTAMP
        )
    `);
}

async function criarTabelaImpressoraFicheiros() {
    await dbRun(`
        CREATE TABLE IF NOT EXISTS impressora_ficheiros (
            id INTEGER PRIMARY KEY AUTOINCREMENT,

            impressora_id INTEGER NOT NULL,

            nome_original TEXT NOT NULL,
            nome_guardado TEXT NOT NULL,
            caminho TEXT NOT NULL,

            tamanho INTEGER DEFAULT 0,
            tipo TEXT,
            origem TEXT DEFAULT 'local',

            criado_em TEXT DEFAULT CURRENT_TIMESTAMP,

            FOREIGN KEY (impressora_id) REFERENCES impressoras(id) ON DELETE CASCADE
        )
    `);
}

async function criarTabelaImpressoraEventos() {
    await dbRun(`
        CREATE TABLE IF NOT EXISTS impressora_eventos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,

            impressora_id INTEGER NOT NULL,

            tipo TEXT NOT NULL,
            mensagem TEXT,
            dados_json TEXT,

            criado_em TEXT DEFAULT CURRENT_TIMESTAMP,

            FOREIGN KEY (impressora_id) REFERENCES impressoras(id) ON DELETE CASCADE
        )
    `);
}

// =====================================================
// SETTINGS
// =====================================================

async function criarTabelaSettings() {
    await dbRun(`
        CREATE TABLE IF NOT EXISTS settings (
            id INTEGER PRIMARY KEY AUTOINCREMENT,

            chave TEXT UNIQUE NOT NULL,
            valor TEXT,

            atualizado_em TEXT DEFAULT CURRENT_TIMESTAMP
        )
    `);
}

// =====================================================
// IA3D - APENAS LEITURA / LOGS
// =====================================================

async function criarTabelaIA3DLogs() {
    await dbRun(`
        CREATE TABLE IF NOT EXISTS ia3d_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,

            tipo TEXT DEFAULT 'leitura',
            pagina TEXT,
            pergunta TEXT,
            resposta TEXT,

            contexto_resumo_json TEXT,

            criado_em TEXT DEFAULT CURRENT_TIMESTAMP
        )
    `);
}

// =====================================================
// MIGRAÇÕES SEGURAS
// =====================================================

async function migrarTabelasAntigas() {
    await migrarPecas();
    await migrarMateriais();
    await migrarFilamentos();
    await migrarEncomendas();
    await migrarImpressoras();
}

async function migrarPecas() {
    await garantirColuna('pecas_3d', 'categoria', `TEXT`);
    await garantirColuna('pecas_3d', 'descricao', `TEXT`);
    await garantirColuna('pecas_3d', 'tipo_ficheiro', `TEXT`);
    await garantirColuna('pecas_3d', 'peso_estimado_gramas', `REAL DEFAULT 0`);
    await garantirColuna('pecas_3d', 'tempo_estimado_minutos', `REAL DEFAULT 0`);
    await garantirColuna('pecas_3d', 'material_recomendado', `TEXT`);
    await garantirColuna('pecas_3d', 'cor_recomendada', `TEXT`);
    await garantirColuna('pecas_3d', 'total_objectos', `INTEGER DEFAULT 0`);
    await garantirColuna('pecas_3d', 'total_mesas', `INTEGER DEFAULT 0`);
    await garantirColuna('pecas_3d', 'estado', `TEXT DEFAULT 'Activa'`);
    await garantirColuna('pecas_3d', 'atualizado_em', `TEXT DEFAULT CURRENT_TIMESTAMP`);
}

async function migrarMateriais() {
    await garantirColuna('materiais_base', 'tipo', `TEXT`);
    await garantirColuna('materiais_base', 'preco_kg', `REAL DEFAULT 0`);
    await garantirColuna('materiais_base', 'fornecedor', `TEXT`);
    await garantirColuna('materiais_base', 'quantidade_total', `REAL DEFAULT 0`);
    await garantirColuna('materiais_base', 'quantidade_disponivel', `REAL DEFAULT 0`);
    await garantirColuna('materiais_base', 'unidade', `TEXT DEFAULT 'g'`);
    await garantirColuna('materiais_base', 'qtd_minima_stock', `REAL DEFAULT 0`);
    await garantirColuna('materiais_base', 'localizacao', `TEXT`);
    await garantirColuna('materiais_base', 'estado_stock', `TEXT DEFAULT 'Em stock'`);
    await garantirColuna('materiais_base', 'atualizado_em', `TEXT DEFAULT CURRENT_TIMESTAMP`);
}

async function migrarFilamentos() {
    await garantirColuna('filamentos', 'cor_hex', `TEXT`);
    await garantirColuna('filamentos', 'preco_bobine', `REAL DEFAULT 0`);
    await garantirColuna('filamentos', 'peso_inicial_gramas', `REAL DEFAULT 1000`);
    await garantirColuna('filamentos', 'peso_restante_gramas', `REAL DEFAULT 0`);
    await garantirColuna('filamentos', 'peso_bobine_vazia_gramas', `REAL DEFAULT 0`);
    await garantirColuna('filamentos', 'fornecedor', `TEXT`);
    await garantirColuna('filamentos', 'impressora_id', `INTEGER`);
    await garantirColuna('filamentos', 'ams_id', `TEXT`);
    await garantirColuna('filamentos', 'ams_slot', `TEXT`);
    await garantirColuna('filamentos', 'localizacao', `TEXT`);
    await garantirColuna('filamentos', 'estado', `TEXT DEFAULT 'Nova'`);
    await garantirColuna('filamentos', 'atualizado_em', `TEXT DEFAULT CURRENT_TIMESTAMP`);
}

async function migrarEncomendas() {
    await garantirColuna('encomendas', 'cliente_id', `INTEGER`);
    await garantirColuna('encomendas', 'prioridade', `TEXT DEFAULT 'Normal'`);
    await garantirColuna('encomendas', 'filamento_id', `INTEGER`);

    await garantirColuna('encomendas', 'custo_base_peso', `REAL DEFAULT 0`);
    await garantirColuna('encomendas', 'preco_estimado', `REAL DEFAULT 0`);

    await garantirColuna('encomendas', 'data_entrega_prevista', `TEXT`);
    await garantirColuna('encomendas', 'data_entrega_real', `TEXT`);

    await garantirColuna('encomendas', 'estado_pagamento', `TEXT DEFAULT 'Pendente'`);
    await garantirColuna('encomendas', 'valor_pago', `REAL DEFAULT 0`);
    await garantirColuna('encomendas', 'metodo_pagamento', `TEXT`);

    await garantirColuna('encomendas', 'observacoes_cliente', `TEXT`);
    await garantirColuna('encomendas', 'observacoes_internas', `TEXT`);

    await garantirColuna('encomendas', 'atualizado_em', `TEXT DEFAULT CURRENT_TIMESTAMP`);

    await garantirColuna('encomendas', 'tem_valor_agregado', `INTEGER DEFAULT 0`);
    await garantirColuna('encomendas', 'descricao_valor_agregado', `TEXT`);
    await garantirColuna('encomendas', 'valor_agregado', `REAL DEFAULT 0`);
    await garantirColuna('encomendas', 'tem_mao_obra', `INTEGER DEFAULT 1`);
    await garantirColuna('encomendas', 'valor_mao_obra', `REAL DEFAULT 2`);
}

async function migrarImpressoras() {
    await garantirColuna('impressoras', 'fabricante', `TEXT DEFAULT 'Bambu Lab'`);
    await garantirColuna('impressoras', 'access_code', `TEXT`);
    await garantirColuna('impressoras', 'serial_number', `TEXT`);
    await garantirColuna('impressoras', 'porta_mqtt', `INTEGER DEFAULT 8883`);
    await garantirColuna('impressoras', 'porta_camera', `INTEGER DEFAULT 322`);
    await garantirColuna('impressoras', 'porta_ftp', `INTEGER DEFAULT 990`);
    await garantirColuna('impressoras', 'camera_tipo', `TEXT DEFAULT 'RTSPS'`);
    await garantirColuna('impressoras', 'camera_path', `TEXT DEFAULT ''`);
    await garantirColuna('impressoras', 'ultimo_estado_json', `TEXT`);
    await garantirColuna('impressoras', 'ultima_leitura_em', `TEXT`);
    await garantirColuna('impressoras', 'atualizado_em', `TEXT DEFAULT CURRENT_TIMESTAMP`);
}

async function garantirColuna(tabela, coluna, definicao) {
    const rows = await dbAll(`PRAGMA table_info(${tabela})`);

    const existe = rows.some(row => row.name === coluna);

    if (existe) return;

    await dbRun(`ALTER TABLE ${tabela} ADD COLUMN ${coluna} ${definicao}`);
}

// =====================================================
// HELPERS GERAIS
// =====================================================

function safeJson(valor, fallback = null) {
    try {
        if (Array.isArray(valor)) return valor;

        if (valor && typeof valor === 'object') {
            return valor;
        }

        return JSON.parse(valor || '');
    } catch {
        return fallback;
    }
}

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

function dataHojeISO() {
    const hoje = new Date();

    const ano = hoje.getFullYear();
    const mes = String(hoje.getMonth() + 1).padStart(2, '0');
    const dia = String(hoje.getDate()).padStart(2, '0');

    return `${ano}-${mes}-${dia}`;
}

function arredondarMoeda(valor) {
    return Math.round(Number(valor || 0) * 100) / 100;
}

function arredondarNumero(valor, casas = 2) {
    const numero = Number(valor);

    if (!Number.isFinite(numero)) return 0;

    const factor = Math.pow(10, casas);

    return Math.round(numero * factor) / factor;
}

// =====================================================
// EXPORTS
// =====================================================

module.exports = {
    iniciarBaseDados,
    obterDB,
    obterCaminhos,
    fecharBaseDados,

    dbGet,
    dbAll,
    dbRun,

    safeJson,
    normalizarArray,
    dataHojeISO,
    arredondarMoeda,
    arredondarNumero
};