require('dotenv').config();

const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');

// =====================================================
// MÓDULOS CENTRAIS NOVOS
// =====================================================

const {
    iniciarBaseDados,
    fecharBaseDados,
    safeJson
} = require('./modules/db');

const {
    registarRotasEncomendas,
    normalizarEncomendaParaSaida
} = require('./modules/encomendas');

const {
    registarRotasPecas
} = require('./modules/pecas');

const {
    registarRotasMateriais
} = require('./modules/materiais');

const {
    registarRotasFilamentos
} = require('./modules/filamentos');

const {
    registarRotasStock
} = require('./modules/stock');

const {
    registarRotasClientes
} = require('./modules/clientes');

const {
    registarRotasSettings
} = require('./modules/settings');

const {
    registarRotasIA3DLeitura
} = require('./modules/ia3d_leitura');

// =====================================================
// MÓDULOS EXISTENTES DAS IMPRESSORAS
// =====================================================

const {
    criarHandlerStatusImpressora,
    obterSessaoMQTT,
    esperarMQTT,
    pedirEstadoCompletoMQTT,
    fecharSessoesMQTT
} = require('./modules/status_impressao');

const {
    criarHandlerComandoImpressora
} = require('./modules/comandos_impressora');

const {
    criarHandlerListarFicheirosImpressora,
    criarHandlerListarTimelapsesImpressora,
    criarHandlerDownloadFicheiroFTP
} = require('./modules/ftp_impressora');

const {
    criarHandlerCameraMJPEG
} = require('./modules/camera_impressora');

// =====================================================
// APP
// =====================================================

const app = express();
const PORT = process.env.PORT || 4000;
const FFMPEG_PATH = process.env.FFMPEG_PATH || 'ffmpeg';

let DB = null;
let caminhos = null;

let dbGet = null;
let dbAll = null;
let dbRun = null;

// =====================================================
// ARRANQUE PRINCIPAL
// =====================================================

async function iniciarAplicacao() {
    const dbContexto = await iniciarBaseDados({
        ROOT_DIR: __dirname
    });

    DB = dbContexto.db;
    caminhos = dbContexto.caminhos;

    dbGet = dbContexto.dbGet;
    dbAll = dbContexto.dbAll;
    dbRun = dbContexto.dbRun;

    configurarMiddleware();
    configurarPaginas();
    configurarRotasAPI();
    configurarRotasImpressoras();
    configurarErros();

    app.listen(PORT, () => {
        console.log('======================================');
        console.log('  3D Manager iniciado com sucesso');
        console.log(`  Abrir: http://localhost:${PORT}`);
        console.log('======================================');
    });
}

// =====================================================
// MIDDLEWARE
// =====================================================

function configurarMiddleware() {
    app.use(express.json({ limit: '120mb' }));
    app.use(express.urlencoded({ extended: true, limit: '120mb' }));

    app.use(express.static(caminhos.PUBLIC_DIR));
    app.use('/uploads', express.static(caminhos.UPLOADS_DIR));
}

// =====================================================
// PÁGINAS
// =====================================================

function configurarPaginas() {
    const indexPath = path.join(caminhos.PUBLIC_DIR, 'index.html');

    app.get('/', (req, res) => {
        res.sendFile(indexPath);
    });

    app.get('/dashboard', (req, res) => {
        res.redirect('/#dashboard');
    });

    app.get('/pecas', (req, res) => {
        res.redirect('/#pecas');
    });

    app.get('/materiais', (req, res) => {
        res.redirect('/#materiais');
    });

    app.get('/filamentos', (req, res) => {
        res.redirect('/#filamentos');
    });

    app.get('/encomendas', (req, res) => {
        res.redirect('/#encomendas');
    });

    app.get('/impressoras', (req, res) => {
        res.redirect('/#impressoras');
    });

    app.get('/settings', (req, res) => {
        res.redirect('/#settings');
    });
}

// =====================================================
// ROTAS API PRINCIPAIS
// =====================================================

function configurarRotasAPI() {
    const deps = criarDepsBase();

    app.get('/api/health', (req, res) => {
        res.json({
            sucesso: true,
            nome: '3D Manager',
            estado: 'online',
            data: new Date().toISOString()
        });
    });

    app.get('/api/dashboard', rotaDashboard);

    registarRotasClientes(app, deps);
    registarRotasPecas(app, deps);
    registarRotasMateriais(app, deps);
    registarRotasFilamentos(app, deps);
    registarRotasStock(app, deps);
    registarRotasEncomendas(app, deps);
    registarRotasSettings(app, deps);

    registarRotasIA3DLeitura(app, {
        ...deps,
        GEMINI_API_KEY: process.env.GEMINI_API_KEY || '',
        MODELO_GEMINI: process.env.MODELO_GEMINI || 'gemini-2.5-flash'
    });
}

function criarDepsBase() {
    return {
        ROOT_DIR: caminhos.ROOT_DIR,
        PUBLIC_DIR: caminhos.PUBLIC_DIR,
        UPLOADS_DIR: caminhos.UPLOADS_DIR,
        MODELOS_DIR: caminhos.MODELOS_DIR,
        FOTOS_DIR: caminhos.FOTOS_DIR,
        PRINT_FILES_DIR: caminhos.PRINT_FILES_DIR,
        DATABASE_DIR: caminhos.DATABASE_DIR,
        DB_PATH: caminhos.DB_PATH,

        db: DB,
        dbGet,
        dbAll,
        dbRun,
        safeJson
    };
}

// =====================================================
// DASHBOARD
// =====================================================

async function rotaDashboard(req, res) {
    try {
        const totalPecas = await dbGet(`SELECT COUNT(*) AS total FROM pecas_3d`);
        const totalMateriais = await dbGet(`SELECT COUNT(*) AS total FROM materiais_base`);
        const totalFilamentos = await dbGet(`SELECT COUNT(*) AS total FROM filamentos`);
        const totalEncomendas = await dbGet(`SELECT COUNT(*) AS total FROM encomendas`);
        const totalClientes = await dbGet(`SELECT COUNT(*) AS total FROM clientes`);
        const totalImpressoras = await dbGet(`SELECT COUNT(*) AS total FROM impressoras`);

        const encomendasAbertas = await dbGet(`
            SELECT COUNT(*) AS total
            FROM encomendas
            WHERE estado NOT IN ('Entregue', 'Concluída', 'Cancelada', 'Cancelado')
        `);

        const encomendasUrgentes = await dbGet(`
            SELECT COUNT(*) AS total
            FROM encomendas
            WHERE prioridade = 'Urgente'
              AND estado NOT IN ('Entregue', 'Concluída', 'Cancelada', 'Cancelado')
        `);

        const encomendasAtrasadas = await dbGet(`
            SELECT COUNT(*) AS total
            FROM encomendas
            WHERE estado NOT IN ('Entregue', 'Concluída', 'Cancelada', 'Cancelado')
              AND data_entrega_prevista IS NOT NULL
              AND data_entrega_prevista != ''
              AND date(data_entrega_prevista) < date('now')
        `);

        const valorAberto = await dbGet(`
            SELECT COALESCE(SUM(preco_estimado), 0) AS total
            FROM encomendas
            WHERE estado NOT IN ('Entregue', 'Concluída', 'Cancelada', 'Cancelado')
        `);

        const maisDemoradas = await dbAll(`
            SELECT *,
            CAST(julianday('now') - julianday(COALESCE(NULLIF(data_entrada, ''), criado_em)) AS INTEGER) AS dias_aberta
            FROM encomendas
            WHERE estado NOT IN ('Entregue', 'Concluída', 'Cancelada', 'Cancelado')
            ORDER BY dias_aberta DESC, criado_em ASC
            LIMIT 10
        `);

        const estadosEncomendas = await dbAll(`
            SELECT estado, COUNT(*) AS total
            FROM encomendas
            GROUP BY estado
            ORDER BY total DESC
        `);

        const prioridadesEncomendas = await dbAll(`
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

        const stockMateriaisBaixo = await dbGet(`
            SELECT COUNT(*) AS total
            FROM materiais_base
            WHERE quantidade_disponivel > 0
              AND qtd_minima_stock > 0
              AND quantidade_disponivel <= qtd_minima_stock
        `);

        const stockMateriaisEsgotado = await dbGet(`
            SELECT COUNT(*) AS total
            FROM materiais_base
            WHERE quantidade_disponivel <= 0
        `);

        const filamentosQuaseVazios = await dbGet(`
            SELECT COUNT(*) AS total
            FROM filamentos
            WHERE estado != 'Arquivada'
              AND peso_restante_gramas > 0
              AND qtd_minima_stock > 0
              AND peso_restante_gramas <= qtd_minima_stock
        `);

        const filamentosEsgotados = await dbGet(`
            SELECT COUNT(*) AS total
            FROM filamentos
            WHERE estado != 'Arquivada'
              AND peso_restante_gramas <= 0
        `);

        const valorStockMateriais = await dbGet(`
            SELECT COALESCE(SUM(
                CASE
                    WHEN unidade = 'kg' THEN quantidade_disponivel * preco_kg
                    WHEN unidade = 'g' THEN (quantidade_disponivel / 1000.0) * preco_kg
                    ELSE quantidade_disponivel * preco
                END
            ), 0) AS total
            FROM materiais_base
        `);

        const valorStockFilamentos = await dbGet(`
            SELECT COALESCE(SUM((peso_restante_gramas / 1000.0) * preco_kg), 0) AS total
            FROM filamentos
            WHERE estado != 'Arquivada'
        `);

        const impressoras = await dbAll(`
            SELECT *
            FROM impressoras
            ORDER BY criado_em DESC
            LIMIT 8
        `);

        res.json({
            total_pecas: Number(totalPecas?.total || 0),
            total_materiais: Number(totalMateriais?.total || 0),
            total_filamentos: Number(totalFilamentos?.total || 0),
            total_encomendas: Number(totalEncomendas?.total || 0),
            total_clientes: Number(totalClientes?.total || 0),
            total_impressoras: Number(totalImpressoras?.total || 0),

            encomendas_abertas: Number(encomendasAbertas?.total || 0),
            encomendas_urgentes: Number(encomendasUrgentes?.total || 0),
            encomendas_atrasadas: Number(encomendasAtrasadas?.total || 0),
            valor_encomendas_abertas: arredondarMoeda(valorAberto?.total || 0),

            materiais_stock_baixo: Number(stockMateriaisBaixo?.total || 0),
            materiais_esgotados: Number(stockMateriaisEsgotado?.total || 0),
            filamentos_quase_vazios: Number(filamentosQuaseVazios?.total || 0),
            filamentos_esgotados: Number(filamentosEsgotados?.total || 0),

            valor_stock_materiais: arredondarMoeda(valorStockMateriais?.total || 0),
            valor_stock_filamentos: arredondarMoeda(valorStockFilamentos?.total || 0),
            valor_stock_total: arredondarMoeda(
                Number(valorStockMateriais?.total || 0) +
                Number(valorStockFilamentos?.total || 0)
            ),

            mais_demoradas: maisDemoradas.map(normalizarEncomendaParaSaida),
            estados_encomendas: estadosEncomendas,
            prioridades_encomendas: prioridadesEncomendas,
            impressoras: impressoras.map(normalizarImpressoraParaSaida)
        });

    } catch (err) {
        return erroServidor(res, err);
    }
}

// =====================================================
// UPLOAD DE FICHEIROS DAS IMPRESSORAS
// =====================================================

const storageImpressoras = multer.diskStorage({
    destination: function (req, file, cb) {
        const impressoraId = String(req.params.id || 'sem_impressora');
        const pasta = path.join(caminhos.PRINT_FILES_DIR, impressoraId);

        if (!fs.existsSync(pasta)) {
            fs.mkdirSync(pasta, { recursive: true });
        }

        cb(null, pasta);
    },

    filename: function (req, file, cb) {
        const ext = path.extname(file.originalname).toLowerCase();

        const base = path
            .basename(file.originalname, ext)
            .replace(/[^\w\-]+/g, '_')
            .substring(0, 80);

        cb(null, `${Date.now()}_${base}${ext}`);
    }
});

const uploadImpressora = multer({
    storage: storageImpressoras,
    limits: {
        fileSize: 700 * 1024 * 1024
    },
    fileFilter: function (req, file, cb) {
        const ext = path.extname(file.originalname).toLowerCase();
        const permitidos = ['.3mf', '.gcode', '.gco', '.stl'];

        if (!permitidos.includes(ext)) {
            cb(new Error('Só são permitidos ficheiros 3MF, GCODE, GCO ou STL.'));
            return;
        }

        cb(null, true);
    }
});

// =====================================================
// ROTAS DAS IMPRESSORAS
// =====================================================

function configurarRotasImpressoras() {
    const handlerStatusImpressora = criarHandlerStatusImpressora({
        obterImpressoraOu404,
        obterSessaoMQTT,
        esperarMQTT,
        pedirEstadoCompletoMQTT,
        dbGet,
        dbRun,
        safeJson
    });

    const handlerComandoImpressora = criarHandlerComandoImpressora({
        obterImpressoraOu404,
        registarEventoImpressora
    });

    const handlerListarFicheirosImpressora = criarHandlerListarFicheirosImpressora({
        obterImpressoraOu404,
        registarEventoImpressora
    });

    const handlerListarTimelapsesImpressora = criarHandlerListarTimelapsesImpressora({
        obterImpressoraOu404,
        registarEventoImpressora
    });

    const handlerDownloadFicheiroFTP = criarHandlerDownloadFicheiroFTP({
        obterImpressoraOu404,
        registarEventoImpressora
    });

    const handlerCameraMJPEG = criarHandlerCameraMJPEG({
        obterImpressoraOu404,
        ffmpegPath: FFMPEG_PATH
    });

    // -------------------------------------------------
    // CRUD IMPRESSORAS
    // -------------------------------------------------

    app.post('/api/impressoras', async (req, res) => {
        try {
            const dados = normalizarDadosImpressora(req.body);

            if (!dados.nome) {
                return res.status(400).json({
                    erro: 'O nome da impressora é obrigatório.'
                });
            }

            const result = await dbRun(`
                INSERT INTO impressoras
                (
                    nome,
                    fabricante,
                    modelo,
                    tipo,
                    estado,
                    ip,
                    access_code,
                    serial_number,
                    porta_mqtt,
                    porta_camera,
                    porta_ftp,
                    camera_tipo,
                    camera_path,
                    url_camera,
                    url_interface,
                    volume_impressao,
                    notas,
                    atualizado_em
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
            `, [
                dados.nome,
                dados.fabricante,
                dados.modelo,
                dados.tipo,
                dados.estado,
                dados.ip,
                dados.access_code,
                dados.serial_number,
                dados.porta_mqtt,
                dados.porta_camera,
                dados.porta_ftp,
                dados.camera_tipo,
                dados.camera_path,
                dados.url_camera,
                dados.url_interface,
                dados.volume_impressao,
                dados.notas
            ]);

            await registarEventoImpressora(
                result.lastID,
                'criacao',
                'Impressora criada no sistema.',
                esconderSegredosImpressora(dados)
            );

            res.json({
                sucesso: true,
                id: result.lastID,
                mensagem: 'Impressora guardada com sucesso.'
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    app.get('/api/impressoras', async (req, res) => {
        try {
            const rows = await dbAll(`
                SELECT *
                FROM impressoras
                ORDER BY criado_em DESC
            `);

            res.json(rows.map(normalizarImpressoraParaSaida));

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    app.get('/api/impressoras/:id', async (req, res) => {
        try {
            const impressora = await obterImpressoraOu404(req.params.id, res);
            if (!impressora) return;

            const ficheirosLocais = await dbAll(`
                SELECT *
                FROM impressora_ficheiros
                WHERE impressora_id = ?
                ORDER BY criado_em DESC
            `, [req.params.id]);

            const eventos = await dbAll(`
                SELECT *
                FROM impressora_eventos
                WHERE impressora_id = ?
                ORDER BY criado_em DESC
                LIMIT 40
            `, [req.params.id]);

            res.json({
                ...normalizarImpressoraParaSaida(impressora),
                ficheiros: ficheirosLocais,
                eventos
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    app.put('/api/impressoras/:id', async (req, res) => {
        try {
            const existente = await obterImpressoraOu404(req.params.id, res);
            if (!existente) return;

            const body = { ...req.body };

            if (!String(body.access_code || body.accessCode || '').trim()) {
                body.access_code = existente.access_code || '';
            }

            if (!String(body.serial_number || body.serialNumber || '').trim()) {
                body.serial_number = existente.serial_number || '';
            }

            const dados = normalizarDadosImpressora({
                ...existente,
                ...body
            });

            if (!dados.nome) {
                return res.status(400).json({
                    erro: 'O nome da impressora é obrigatório.'
                });
            }

            await dbRun(`
                UPDATE impressoras
                SET
                    nome = ?,
                    fabricante = ?,
                    modelo = ?,
                    tipo = ?,
                    estado = ?,
                    ip = ?,
                    access_code = ?,
                    serial_number = ?,
                    porta_mqtt = ?,
                    porta_camera = ?,
                    porta_ftp = ?,
                    camera_tipo = ?,
                    camera_path = ?,
                    url_camera = ?,
                    url_interface = ?,
                    volume_impressao = ?,
                    notas = ?,
                    atualizado_em = CURRENT_TIMESTAMP
                WHERE id = ?
            `, [
                dados.nome,
                dados.fabricante,
                dados.modelo,
                dados.tipo,
                dados.estado,
                dados.ip,
                dados.access_code,
                dados.serial_number,
                dados.porta_mqtt,
                dados.porta_camera,
                dados.porta_ftp,
                dados.camera_tipo,
                dados.camera_path,
                dados.url_camera,
                dados.url_interface,
                dados.volume_impressao,
                dados.notas,
                req.params.id
            ]);

            if (typeof fecharSessoesMQTT === 'function') {
                fecharSessoesMQTT(String(req.params.id));
            }

            await registarEventoImpressora(
                req.params.id,
                'edicao',
                'Dados da impressora actualizados.',
                esconderSegredosImpressora(dados)
            );

            res.json({
                sucesso: true,
                mensagem: 'Impressora actualizada com sucesso.'
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    app.delete('/api/impressoras/:id', async (req, res) => {
        try {
            const impressora = await obterImpressoraOu404(req.params.id, res);
            if (!impressora) return;

            if (typeof fecharSessoesMQTT === 'function') {
                fecharSessoesMQTT(String(req.params.id));
            }

            const ficheiros = await dbAll(`
                SELECT *
                FROM impressora_ficheiros
                WHERE impressora_id = ?
            `, [req.params.id]);

            ficheiros.forEach(ficheiro => {
                const caminhoAbsoluto = path.join(caminhos.ROOT_DIR, ficheiro.caminho.replace(/^\//, ''));
                apagarFicheiroSeExistir(caminhoAbsoluto);
            });

            const pasta = path.join(caminhos.PRINT_FILES_DIR, String(req.params.id));
            apagarPastaSeVazia(pasta);

            await dbRun(`DELETE FROM impressora_ficheiros WHERE impressora_id = ?`, [req.params.id]);
            await dbRun(`DELETE FROM impressora_eventos WHERE impressora_id = ?`, [req.params.id]);
            await dbRun(`DELETE FROM impressoras WHERE id = ?`, [req.params.id]);

            res.json({
                sucesso: true,
                mensagem: 'Impressora eliminada com sucesso.'
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // STATUS / COMANDOS / CÂMARA / FTP
    // -------------------------------------------------

    app.get('/api/impressoras/:id/status', handlerStatusImpressora);

    app.post('/api/impressoras/:id/command', handlerComandoImpressora);

    app.get('/api/impressoras/:id/camera.mjpeg', handlerCameraMJPEG);

    app.get('/api/impressoras/:id/printer-files', handlerListarFicheirosImpressora);

    app.get('/api/impressoras/:id/timelapses', handlerListarTimelapsesImpressora);

    app.get('/api/impressoras/:id/ftp/download', handlerDownloadFicheiroFTP);

    app.post('/api/impressoras/:id/print-existing', async (req, res, next) => {
        req.body = req.body || {};
        req.body.comando = 'print_existing';
        req.body.remote_path = req.body.remote_path || req.body.path;

        return handlerComandoImpressora(req, res, next);
    });

    // -------------------------------------------------
    // FICHEIROS LOCAIS DAS IMPRESSORAS
    // -------------------------------------------------

    app.get('/api/impressoras/:id/files', async (req, res) => {
        try {
            await obterImpressoraOu404(req.params.id, res);

            const ficheiros = await dbAll(`
                SELECT *
                FROM impressora_ficheiros
                WHERE impressora_id = ?
                ORDER BY criado_em DESC
            `, [req.params.id]);

            res.json(ficheiros);

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    app.post(
        '/api/impressoras/:id/files',
        uploadImpressora.single('ficheiro_impressao'),
        async (req, res) => {
            try {
                const impressora = await obterImpressoraOu404(req.params.id, res);
                if (!impressora) return;

                const ficheiro = req.file;

                if (!ficheiro) {
                    return res.status(400).json({
                        erro: 'Tens de escolher um ficheiro de impressão.'
                    });
                }

                const ext = path.extname(ficheiro.originalname).toLowerCase();

                const result = await dbRun(`
                    INSERT INTO impressora_ficheiros
                    (
                        impressora_id,
                        nome_original,
                        nome_guardado,
                        caminho,
                        tamanho,
                        tipo,
                        origem
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                `, [
                    req.params.id,
                    ficheiro.originalname,
                    ficheiro.filename,
                    `/uploads/print_files/${req.params.id}/${ficheiro.filename}`,
                    ficheiro.size,
                    ext,
                    'local'
                ]);

                await registarEventoImpressora(
                    req.params.id,
                    'upload_ficheiro_local',
                    'Ficheiro guardado localmente.',
                    {
                        ficheiro: ficheiro.originalname
                    }
                );

                res.json({
                    sucesso: true,
                    id: result.lastID,
                    mensagem: 'Ficheiro guardado localmente com sucesso.'
                });

            } catch (err) {
                return erroServidor(res, err);
            }
        }
    );

    app.delete('/api/impressoras/:id/files/:fileId', async (req, res) => {
        try {
            await obterImpressoraOu404(req.params.id, res);

            const ficheiro = await dbGet(`
                SELECT *
                FROM impressora_ficheiros
                WHERE id = ? AND impressora_id = ?
            `, [
                req.params.fileId,
                req.params.id
            ]);

            if (!ficheiro) {
                return res.status(404).json({
                    erro: 'Ficheiro não encontrado.'
                });
            }

            const caminhoAbsoluto = path.join(
                caminhos.ROOT_DIR,
                ficheiro.caminho.replace(/^\//, '')
            );

            apagarFicheiroSeExistir(caminhoAbsoluto);

            await dbRun(`
                DELETE FROM impressora_ficheiros
                WHERE id = ? AND impressora_id = ?
            `, [
                req.params.fileId,
                req.params.id
            ]);

            res.json({
                sucesso: true,
                mensagem: 'Ficheiro eliminado com sucesso.'
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });
}

// =====================================================
// HELPERS IMPRESSORAS
// =====================================================

function normalizarDadosImpressora(body = {}) {
    const modelo = String(body.modelo || '').trim();

    const portaCamera = Number(
        body.porta_camera ||
        body.portaCamera ||
        portaCameraPorModelo(modelo)
    );

    const portaMqtt = Number(body.porta_mqtt || body.portaMqtt || 8883);
    const portaFtp = Number(body.porta_ftp || body.portaFtp || 990);

    const dados = {
        nome: String(body.nome || '').trim(),
        fabricante: String(body.fabricante || 'Bambu Lab').trim(),
        modelo,
        tipo: String(body.tipo || 'FDM').trim(),
        estado: String(body.estado || 'Offline').trim(),

        ip: String(body.ip || '').trim(),
        access_code: String(body.access_code || body.accessCode || '').trim(),
        serial_number: String(body.serial_number || body.serialNumber || '').trim(),

        porta_mqtt: portaMqtt || 8883,
        porta_camera: portaCamera || 322,
        porta_ftp: portaFtp || 990,

        camera_tipo: String(body.camera_tipo || body.cameraTipo || 'RTSPS').trim(),
        camera_path: String(body.camera_path || body.cameraPath || '').trim(),
        url_camera: String(body.url_camera || body.urlCamera || '').trim(),
        url_interface: String(body.url_interface || body.urlInterface || '').trim(),

        volume_impressao: String(body.volume_impressao || body.volumeImpressao || '').trim(),
        notas: String(body.notas || '').trim()
    };

    if (!dados.url_interface && dados.ip) {
        dados.url_interface = gerarUrlInterface(dados);
    }

    if (!dados.url_camera && dados.ip) {
        dados.url_camera = gerarUrlCamera(dados);
    }

    return dados;
}

function normalizarImpressoraParaSaida(row) {
    if (!row) return null;

    return {
        id: row.id,
        nome: row.nome || '',
        fabricante: row.fabricante || 'Bambu Lab',
        modelo: row.modelo || '',
        tipo: row.tipo || 'FDM',
        estado: row.estado || 'Offline',

        ip: row.ip || '',
        access_code: '',
        serial_number: row.serial_number ? '********' : '',

        porta_mqtt: Number(row.porta_mqtt || 8883),
        porta_camera: Number(row.porta_camera || portaCameraPorModelo(row.modelo)),
        porta_ftp: Number(row.porta_ftp || 990),

        camera_tipo: row.camera_tipo || 'RTSPS',
        camera_path: row.camera_path || '',
        url_camera: '',
        url_interface: row.url_interface || gerarUrlInterface(row),

        volume_impressao: row.volume_impressao || '',
        notas: row.notas || '',

        criado_em: row.criado_em,
        atualizado_em: row.atualizado_em,

        access_code_configurado: Boolean(row.access_code),
        serial_number_configurado: Boolean(row.serial_number),

        camera_url_sugerida: row.id ? `/api/impressoras/${row.id}/camera.mjpeg` : '',
        camera_mjpeg_url: row.id ? `/api/impressoras/${row.id}/camera.mjpeg` : '',
        interface_url_sugerida: gerarUrlInterface(row),

        ultimo_estado: safeJson(row.ultimo_estado_json, null),
        ultima_leitura_em: row.ultima_leitura_em || ''
    };
}

function esconderSegredosImpressora(dados) {
    return {
        ...dados,
        access_code: dados.access_code ? '********' : '',
        serial_number: dados.serial_number ? '********' : ''
    };
}

function portaCameraPorModelo(modelo = '') {
    const m = String(modelo || '').toLowerCase();

    if (
        m.includes('x1') ||
        m.includes('x1c') ||
        m.includes('x1 carbon') ||
        m.includes('h2')
    ) {
        return 322;
    }

    if (
        m.includes('p1') ||
        m.includes('p1p') ||
        m.includes('p1s') ||
        m.includes('a1') ||
        m.includes('a1 mini')
    ) {
        return 6000;
    }

    return 322;
}

function gerarUrlInterface(impressora) {
    if (!impressora?.ip) return '';

    return `http://${impressora.ip}`;
}

function gerarUrlCamera(impressora) {
    if (!impressora?.ip) return '';

    const ip = impressora.ip;
    const porta = Number(impressora.porta_camera || portaCameraPorModelo(impressora.modelo));
    const tipo = String(impressora.camera_tipo || 'RTSPS').toUpperCase();
    const pathCamera = normalizarCameraPath(impressora.camera_path);

    if (impressora.url_camera) {
        return impressora.url_camera;
    }

    if (tipo === 'MJPEG' || tipo === 'HTTP') {
        return `http://${ip}:${porta}${pathCamera || '/video'}`;
    }

    if (tipo === 'RTSP') {
        return `rtsp://${ip}:${porta}${pathCamera || '/streaming/live/1'}`;
    }

    return `rtsps://${ip}:${porta}${pathCamera || '/streaming/live/1'}`;
}

function normalizarCameraPath(cameraPath) {
    const valor = String(cameraPath || '').trim();

    if (!valor) return '';
    if (valor.startsWith('/')) return valor;

    return `/${valor}`;
}

async function obterImpressoraOu404(id, res) {
    const impressora = await dbGet(`
        SELECT *
        FROM impressoras
        WHERE id = ?
    `, [id]);

    if (!impressora) {
        res.status(404).json({
            erro: 'Impressora não encontrada.'
        });

        return null;
    }

    return impressora;
}

async function registarEventoImpressora(impressoraId, tipo, mensagem, dados = {}) {
    try {
        await dbRun(`
            INSERT INTO impressora_eventos
            (
                impressora_id,
                tipo,
                mensagem,
                dados_json
            )
            VALUES (?, ?, ?, ?)
        `, [
            impressoraId,
            tipo,
            mensagem,
            JSON.stringify(dados || {})
        ]);

    } catch (err) {
        console.warn('Não foi possível registar evento da impressora:', err.message);
    }
}

// =====================================================
// HELPERS GERAIS
// =====================================================

function apagarFicheiroSeExistir(caminho) {
    try {
        if (caminho && fs.existsSync(caminho)) {
            fs.unlinkSync(caminho);
        }

    } catch (err) {
        console.warn('Não foi possível apagar ficheiro:', caminho, err.message);
    }
}

function apagarPastaSeVazia(caminho) {
    try {
        if (caminho && fs.existsSync(caminho)) {
            const conteudo = fs.readdirSync(caminho);

            if (!conteudo.length) {
                fs.rmdirSync(caminho);
            }
        }

    } catch (err) {
        console.warn('Não foi possível apagar pasta:', caminho, err.message);
    }
}

function arredondarMoeda(valor) {
    return Math.round(Number(valor || 0) * 100) / 100;
}

function erroServidor(res, err) {
    console.error(err);

    return res.status(500).json({
        erro: err.message || 'Erro interno do servidor.'
    });
}

// =====================================================
// ERROS
// =====================================================

function configurarErros() {
    app.use((err, req, res, next) => {
        console.error(err);

        res.status(400).json({
            erro: err.message || 'Erro no servidor.'
        });
    });

    app.use((req, res) => {
        res.status(404).json({
            erro: 'Rota não encontrada.'
        });
    });
}

// =====================================================
// FECHO LIMPO
// =====================================================

process.on('SIGINT', async () => {
    console.log('\nA fechar 3D Manager...');

    try {
        if (typeof fecharSessoesMQTT === 'function') {
            fecharSessoesMQTT();
        }

        await fecharBaseDados();

    } catch (err) {
        console.error('Erro ao fechar aplicação:', err.message);
    }

    process.exit(0);
});

process.on('SIGTERM', async () => {
    console.log('\nA fechar 3D Manager...');

    try {
        if (typeof fecharSessoesMQTT === 'function') {
            fecharSessoesMQTT();
        }

        await fecharBaseDados();

    } catch (err) {
        console.error('Erro ao fechar aplicação:', err.message);
    }

    process.exit(0);
});

// =====================================================
// INICIAR
// =====================================================

iniciarAplicacao().catch(err => {
    console.error('Erro crítico ao iniciar o 3D Manager:', err);
    process.exit(1);
});