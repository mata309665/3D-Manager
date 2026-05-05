// =====================================================
// 3D MANAGER - PECAS.JS
// Gestão de peças 3D, fotos, STL/OBJ/3MF e mesas 3MF
// Uso interno do app.js
// =====================================================

'use strict';

const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');

// =====================================================
// CONFIGURAÇÕES
// =====================================================

const EXTENSOES_MODELOS_PERMITIDAS = [
    '.stl',
    '.obj',
    '.3mf'
];

const EXTENSOES_FOTOS_PERMITIDAS = [
    '.jpg',
    '.jpeg',
    '.png',
    '.webp'
];

const ESTADOS_PECA = [
    'Activa',
    'Em teste',
    'Pronta para venda',
    'Arquivada'
];

// =====================================================
// REGISTAR ROTAS
// =====================================================

function criarRotasPecas(deps = {}) {
    validarDependencias(deps);

    const router = express.Router();
    const upload = criarUploadPecas(deps);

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
            extensoes_modelos: EXTENSOES_MODELOS_PERMITIDAS,
            extensoes_fotos: EXTENSOES_FOTOS_PERMITIDAS,
            estados: ESTADOS_PECA
        });
    });

    // -------------------------------------------------
    // RESUMO
    // -------------------------------------------------

    router.get('/resumo', async (req, res) => {
        try {
            const total = await dbGet(`
                SELECT COUNT(*) AS total
                FROM pecas_3d
            `);

            const activas = await dbGet(`
                SELECT COUNT(*) AS total
                FROM pecas_3d
                WHERE estado = 'Activa'
            `);

            const prontas = await dbGet(`
                SELECT COUNT(*) AS total
                FROM pecas_3d
                WHERE estado = 'Pronta para venda'
            `);

            const arquivadas = await dbGet(`
                SELECT COUNT(*) AS total
                FROM pecas_3d
                WHERE estado = 'Arquivada'
            `);

            const porExtensao = await dbAll(`
                SELECT extensao, COUNT(*) AS total
                FROM pecas_3d
                GROUP BY extensao
                ORDER BY total DESC
            `);

            const porEstado = await dbAll(`
                SELECT estado, COUNT(*) AS total
                FROM pecas_3d
                GROUP BY estado
                ORDER BY total DESC
            `);

            res.json({
                total: Number(total?.total || 0),
                activas: Number(activas?.total || 0),
                prontas_para_venda: Number(prontas?.total || 0),
                arquivadas: Number(arquivadas?.total || 0),
                por_extensao: porExtensao,
                por_estado: porEstado
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // LISTAR PEÇAS
    // -------------------------------------------------

    router.get('/', async (req, res) => {
        try {
            const filtro = criarFiltroListagem(req.query || {});

            const rows = await dbAll(`
                SELECT
                    p.*,
                    COUNT(DISTINCT f.id) AS total_fotos,
                    COUNT(DISTINCT m.id) AS total_mesas_registadas
                FROM pecas_3d p
                LEFT JOIN pecas_fotos f ON f.peca_id = p.id
                LEFT JOIN pecas_3mf_mesas m ON m.peca_id = p.id
                ${filtro.where}
                GROUP BY p.id
                ORDER BY p.criado_em DESC, p.id DESC
            `, filtro.params);

            res.json(rows.map(normalizarPecaParaSaida));

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // OBTER UMA PEÇA
    // -------------------------------------------------

    router.get('/:id', async (req, res) => {
        try {
            const peca = await obterPecaOu404(req.params.id, res, deps);
            if (!peca) return;

            const fotos = await obterFotosDaPeca(req.params.id, deps);
            const mesas = await obterMesasDaPeca(req.params.id, deps);

            res.json({
                ...normalizarPecaParaSaida(peca),
                fotos,
                mesas
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // CRIAR PEÇA
    // -------------------------------------------------

    router.post(
        '/previsualizar-3mf',
        upload.single('modelo'),
        async (req, res) => {
            try {
                const modelo = req.file;

                if (!modelo) {
                    return res.status(400).json({
                        erro: 'Tens de enviar um ficheiro para previsualizar.'
                    });
                }

                const info3mf = await analisar3MFSePossivel({
                    peca_id: null,
                    ficheiro: modelo,
                    deps
                });

                apagarFicheiroSeExistir(modelo.path);

                res.json({
                    sucesso: true,
                    info_3mf: info3mf
                });

            } catch (err) {
                return erroServidor(res, err);
            }
        }
    );

    router.post(
        '/',
        upload.fields([
            { name: 'modelo', maxCount: 1 },
            { name: 'fotos', maxCount: 12 }
        ]),
        async (req, res) => {
            try {
                const modelo = req.files?.modelo?.[0];

                if (!modelo) {
                    return res.status(400).json({
                        erro: 'Tens de adicionar um ficheiro STL, OBJ ou 3MF.'
                    });
                }

                const dados = normalizarDadosPeca(req.body || {}, modelo);
                const validacao = validarPeca(dados);

                if (!validacao.valido) {
                    apagarFicheiroSeExistir(modelo.path);

                    const fotosRecebidas = req.files?.fotos || [];
                    fotosRecebidas.forEach(foto => apagarFicheiroSeExistir(foto.path));

                    return res.status(400).json({
                        erro: validacao.erros[0],
                        erros: validacao.erros
                    });
                }

                const result = await dbRun(`
                    INSERT INTO pecas_3d
                    (
                        nome_peca,
                        categoria,
                        descricao,
                        valor_peca,
                        notas,

                        nome_original,
                        nome_guardado,
                        caminho,
                        extensao,
                        tipo_ficheiro,
                        tamanho,

                        peso_estimado_gramas,
                        tempo_estimado_minutos,
                        material_recomendado,
                        cor_recomendada,

                        total_objectos,
                        total_mesas,

                        estado,
                        atualizado_em
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
                `, [
                    dados.nome_peca,
                    dados.categoria,
                    dados.descricao,
                    dados.valor_peca,
                    dados.notas,

                    dados.nome_original,
                    dados.nome_guardado,
                    dados.caminho,
                    dados.extensao,
                    dados.tipo_ficheiro,
                    dados.tamanho,

                    dados.peso_estimado_gramas,
                    dados.tempo_estimado_minutos,
                    dados.material_recomendado,
                    dados.cor_recomendada,

                    dados.total_objectos,
                    dados.total_mesas,

                    dados.estado
                ]);

                const pecaId = result.lastID;

                await guardarFotosDaPeca(pecaId, req.files?.fotos || [], deps);

                const info3mf = await analisar3MFSePossivel({
                    peca_id: pecaId,
                    ficheiro: modelo,
                    deps
                });

                if (info3mf?.total_mesas || info3mf?.total_objectos) {
                    await dbRun(`
                        UPDATE pecas_3d
                        SET total_mesas = ?,
                            total_objectos = ?,
                            atualizado_em = CURRENT_TIMESTAMP
                        WHERE id = ?
                    `, [
                        info3mf.total_mesas || 0,
                        info3mf.total_objectos || 0,
                        pecaId
                    ]);
                }

                const pecaCriada = await dbGet(`
                    SELECT *
                    FROM pecas_3d
                    WHERE id = ?
                `, [pecaId]);

                const fotos = await obterFotosDaPeca(pecaId, deps);
                const mesas = await obterMesasDaPeca(pecaId, deps);

                res.json({
                    sucesso: true,
                    id: pecaId,
                    mensagem: 'Peça 3D guardada com sucesso.',
                    peca: {
                        ...normalizarPecaParaSaida(pecaCriada),
                        fotos,
                        mesas
                    }
                });

            } catch (err) {
                return erroServidor(res, err);
            }
        }
    );

    // -------------------------------------------------
    // EDITAR DADOS DA PEÇA
    // -------------------------------------------------

    router.put('/:id', async (req, res) => {
        try {
            const existente = await obterPecaOu404(req.params.id, res, deps);
            if (!existente) return;

            const dados = normalizarDadosEdicaoPeca({
                ...normalizarPecaParaSaida(existente),
                ...req.body
            });

            const validacao = validarDadosEdicaoPeca(dados);

            if (!validacao.valido) {
                return res.status(400).json({
                    erro: validacao.erros[0],
                    erros: validacao.erros
                });
            }

            await dbRun(`
                UPDATE pecas_3d
                SET
                    nome_peca = ?,
                    categoria = ?,
                    descricao = ?,
                    valor_peca = ?,
                    notas = ?,

                    peso_estimado_gramas = ?,
                    tempo_estimado_minutos = ?,
                    material_recomendado = ?,
                    cor_recomendada = ?,

                    total_objectos = ?,
                    total_mesas = ?,

                    estado = ?,
                    atualizado_em = CURRENT_TIMESTAMP
                WHERE id = ?
            `, [
                dados.nome_peca,
                dados.categoria,
                dados.descricao,
                dados.valor_peca,
                dados.notas,

                dados.peso_estimado_gramas,
                dados.tempo_estimado_minutos,
                dados.material_recomendado,
                dados.cor_recomendada,

                dados.total_objectos,
                dados.total_mesas,

                dados.estado,
                req.params.id
            ]);

            const pecaAtualizada = await dbGet(`
                SELECT *
                FROM pecas_3d
                WHERE id = ?
            `, [req.params.id]);

            const fotos = await obterFotosDaPeca(req.params.id, deps);
            const mesas = await obterMesasDaPeca(req.params.id, deps);

            res.json({
                sucesso: true,
                mensagem: 'Peça actualizada com sucesso.',
                peca: {
                    ...normalizarPecaParaSaida(pecaAtualizada),
                    fotos,
                    mesas
                }
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // ADICIONAR FOTOS À PEÇA
    // -------------------------------------------------

    router.post(
        '/:id/fotos',
        upload.array('fotos', 12),
        async (req, res) => {
            try {
                const peca = await obterPecaOu404(req.params.id, res, deps);
                if (!peca) return;

                const fotos = req.files || [];

                if (!fotos.length) {
                    return res.status(400).json({
                        erro: 'Tens de adicionar pelo menos uma foto.'
                    });
                }

                await guardarFotosDaPeca(req.params.id, fotos, deps);

                res.json({
                    sucesso: true,
                    mensagem: 'Fotos adicionadas com sucesso.',
                    fotos: await obterFotosDaPeca(req.params.id, deps)
                });

            } catch (err) {
                return erroServidor(res, err);
            }
        }
    );

    // -------------------------------------------------
    // APAGAR FOTO
    // -------------------------------------------------

    router.delete('/:id/fotos/:fotoId', async (req, res) => {
        try {
            const peca = await obterPecaOu404(req.params.id, res, deps);
            if (!peca) return;

            const foto = await dbGet(`
                SELECT *
                FROM pecas_fotos
                WHERE id = ? AND peca_id = ?
            `, [
                req.params.fotoId,
                req.params.id
            ]);

            if (!foto) {
                return res.status(404).json({
                    erro: 'Foto não encontrada.'
                });
            }

            apagarFicheiroSeExistir(caminhoAbsolutoUpload(foto.caminho, deps));

            await dbRun(`
                DELETE FROM pecas_fotos
                WHERE id = ? AND peca_id = ?
            `, [
                req.params.fotoId,
                req.params.id
            ]);

            res.json({
                sucesso: true,
                mensagem: 'Foto eliminada com sucesso.'
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // LISTAR MESAS 3MF
    // -------------------------------------------------

    router.get('/:id/mesas', async (req, res) => {
        try {
            const peca = await obterPecaOu404(req.params.id, res, deps);
            if (!peca) return;

            const mesas = await obterMesasDaPeca(req.params.id, deps);

            res.json({
                peca_id: Number(req.params.id),
                total: mesas.length,
                mesas
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // REANALISAR 3MF
    // -------------------------------------------------

    router.post('/:id/reanalisar-3mf', async (req, res) => {
        try {
            const peca = await obterPecaOu404(req.params.id, res, deps);
            if (!peca) return;

            if (String(peca.extensao || '').toLowerCase() !== '.3mf') {
                return res.status(400).json({
                    erro: 'Esta peça não é um ficheiro 3MF.'
                });
            }

            const caminhoAbsoluto = caminhoAbsolutoUpload(peca.caminho, deps);

            if (!fs.existsSync(caminhoAbsoluto)) {
                return res.status(404).json({
                    erro: 'O ficheiro 3MF já não existe no disco.'
                });
            }

            await dbRun(`
                DELETE FROM pecas_3mf_mesas
                WHERE peca_id = ?
            `, [req.params.id]);

            const info3mf = await analisar3MFSePossivel({
                peca_id: req.params.id,
                ficheiro: {
                    path: caminhoAbsoluto,
                    originalname: peca.nome_original,
                    filename: peca.nome_guardado
                },
                deps
            });

            await dbRun(`
                UPDATE pecas_3d
                SET total_mesas = ?,
                    total_objectos = ?,
                    atualizado_em = CURRENT_TIMESTAMP
                WHERE id = ?
            `, [
                info3mf.total_mesas || 0,
                info3mf.total_objectos || 0,
                req.params.id
            ]);

            res.json({
                sucesso: true,
                mensagem: 'Ficheiro 3MF reanalisado com sucesso.',
                info_3mf: info3mf,
                mesas: await obterMesasDaPeca(req.params.id, deps)
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // APAGAR PEÇA
    // -------------------------------------------------

    router.delete('/:id', async (req, res) => {
        try {
            const peca = await obterPecaOu404(req.params.id, res, deps);
            if (!peca) return;

            const fotos = await obterFotosDaPeca(req.params.id, deps);
            const mesas = await obterMesasDaPeca(req.params.id, deps);

            apagarFicheiroSeExistir(caminhoAbsolutoUpload(peca.caminho, deps));

            fotos.forEach(foto => {
                apagarFicheiroSeExistir(caminhoAbsolutoUpload(foto.caminho, deps));
            });

            mesas.forEach(mesa => {
                if (mesa.thumbnail_path) {
                    apagarFicheiroSeExistir(caminhoAbsolutoUpload(mesa.thumbnail_path, deps));
                }
            });

            await dbRun(`
                DELETE FROM pecas_3mf_mesas
                WHERE peca_id = ?
            `, [req.params.id]);

            await dbRun(`
                DELETE FROM pecas_fotos
                WHERE peca_id = ?
            `, [req.params.id]);

            await dbRun(`
                DELETE FROM pecas_3d
                WHERE id = ?
            `, [req.params.id]);

            res.json({
                sucesso: true,
                mensagem: 'Peça eliminada com sucesso.'
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    return router;
}

function registarRotasPecas(app, deps = {}) {
    app.use('/api/pecas', criarRotasPecas(deps));
}

// =====================================================
// UPLOAD
// =====================================================

function criarUploadPecas(deps = {}) {
    const caminhos = obterCaminhos(deps);

    const storage = multer.diskStorage({
        destination: function (req, file, cb) {
            if (file.fieldname === 'modelo') {
                cb(null, caminhos.MODELOS_DIR);
                return;
            }

            cb(null, caminhos.FOTOS_DIR);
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

    return multer({
        storage,
        limits: {
            fileSize: 700 * 1024 * 1024
        },
        fileFilter: function (req, file, cb) {
            const ext = path.extname(file.originalname).toLowerCase();

            if (file.fieldname === 'modelo' && !EXTENSOES_MODELOS_PERMITIDAS.includes(ext)) {
                cb(new Error('Só são permitidos ficheiros STL, OBJ ou 3MF.'));
                return;
            }

            if (file.fieldname === 'fotos' && !EXTENSOES_FOTOS_PERMITIDAS.includes(ext)) {
                cb(new Error('Só são permitidas fotos JPG, JPEG, PNG ou WEBP.'));
                return;
            }

            cb(null, true);
        }
    });
}

// =====================================================
// NORMALIZAÇÃO
// =====================================================

function normalizarDadosPeca(body = {}, ficheiro) {
    const ext = path.extname(ficheiro.originalname).toLowerCase();

    return {
        nome_peca: String(body.nome_peca || body.nomePeca || '').trim(),
        categoria: String(body.categoria || '').trim(),
        descricao: String(body.descricao || '').trim(),
        valor_peca: normalizarNumero(body.valor_peca ?? body.valorPeca ?? 0),
        notas: String(body.notas || '').trim(),

        nome_original: ficheiro.originalname,
        nome_guardado: ficheiro.filename,
        caminho: `/uploads/modelos/${ficheiro.filename}`,
        extensao: ext,
        tipo_ficheiro: tipoFicheiroPorExtensao(ext),
        tamanho: Number(ficheiro.size || 0),

        peso_estimado_gramas: normalizarNumero(
            body.peso_estimado_gramas ??
            body.pesoEstimadoGramas ??
            0
        ),

        tempo_estimado_minutos: normalizarNumero(
            body.tempo_estimado_minutos ??
            body.tempoEstimadoMinutos ??
            0
        ),

        material_recomendado: String(body.material_recomendado || body.materialRecomendado || '').trim(),
        cor_recomendada: String(body.cor_recomendada || body.corRecomendada || '').trim(),

        total_objectos: normalizarInteiro(body.total_objectos ?? body.totalObjectos ?? 0),
        total_mesas: ext === '.3mf'
            ? Math.max(1, normalizarInteiro(body.total_mesas ?? body.totalMesas ?? 1))
            : normalizarInteiro(body.total_mesas ?? body.totalMesas ?? 0),

        estado: normalizarEstadoPeca(body.estado || 'Activa')
    };
}

function normalizarDadosEdicaoPeca(body = {}) {
    return {
        nome_peca: String(body.nome_peca || body.nomePeca || '').trim(),
        categoria: String(body.categoria || '').trim(),
        descricao: String(body.descricao || '').trim(),
        valor_peca: normalizarNumero(body.valor_peca ?? body.valorPeca ?? 0),
        notas: String(body.notas || '').trim(),

        peso_estimado_gramas: normalizarNumero(
            body.peso_estimado_gramas ??
            body.pesoEstimadoGramas ??
            0
        ),

        tempo_estimado_minutos: normalizarNumero(
            body.tempo_estimado_minutos ??
            body.tempoEstimadoMinutos ??
            0
        ),

        material_recomendado: String(body.material_recomendado || body.materialRecomendado || '').trim(),
        cor_recomendada: String(body.cor_recomendada || body.corRecomendada || '').trim(),

        total_objectos: normalizarInteiro(body.total_objectos ?? body.totalObjectos ?? 0),
        total_mesas: normalizarInteiro(body.total_mesas ?? body.totalMesas ?? 0),

        estado: normalizarEstadoPeca(body.estado || 'Activa')
    };
}

function normalizarPecaParaSaida(row = {}) {
    return {
        id: row.id,

        nome_peca: row.nome_peca || '',
        categoria: row.categoria || '',
        descricao: row.descricao || '',
        valor_peca: normalizarNumero(row.valor_peca),
        notas: row.notas || '',

        nome_original: row.nome_original || '',
        nome_guardado: row.nome_guardado || '',
        caminho: row.caminho || '',
        extensao: row.extensao || '',
        tipo_ficheiro: row.tipo_ficheiro || tipoFicheiroPorExtensao(row.extensao),

        tamanho: Number(row.tamanho || 0),
        tamanho_formatado: formatarBytes(row.tamanho),

        peso_estimado_gramas: normalizarNumero(row.peso_estimado_gramas),
        tempo_estimado_minutos: normalizarNumero(row.tempo_estimado_minutos),
        material_recomendado: row.material_recomendado || '',
        cor_recomendada: row.cor_recomendada || '',

        total_objectos: normalizarInteiro(row.total_objectos),
        total_mesas: normalizarInteiro(row.total_mesas),
        total_fotos: normalizarInteiro(row.total_fotos),
        total_mesas_registadas: normalizarInteiro(row.total_mesas_registadas),

        estado: row.estado || 'Activa',

        e_3mf: String(row.extensao || '').toLowerCase() === '.3mf',
        e_stl: String(row.extensao || '').toLowerCase() === '.stl',
        e_obj: String(row.extensao || '').toLowerCase() === '.obj',

        url_modelo: row.caminho || '',

        criado_em: row.criado_em,
        atualizado_em: row.atualizado_em
    };
}

function normalizarFotoParaSaida(row = {}) {
    return {
        id: row.id,
        peca_id: row.peca_id,

        nome_original: row.nome_original || '',
        nome_guardado: row.nome_guardado || '',
        caminho: row.caminho || '',
        url: row.caminho || '',

        criado_em: row.criado_em
    };
}

function normalizarMesa3MFParaSaida(row = {}) {
    return {
        id: row.id,
        peca_id: row.peca_id,

        indice: normalizarInteiro(row.indice),
        nome: row.nome || '',
        descricao: row.descricao || '',

        total_objectos: normalizarInteiro(row.total_objectos),
        thumbnail_path: row.thumbnail_path || '',
        thumbnail_url: row.thumbnail_path || '',

        dados: safeJson(row.dados_json, null),

        criado_em: row.criado_em
    };
}

// =====================================================
// VALIDAÇÕES
// =====================================================

function validarPeca(dados = {}) {
    const erros = [];

    if (!dados.nome_peca) {
        erros.push('O nome da peça é obrigatório.');
    }

    if (!EXTENSOES_MODELOS_PERMITIDAS.includes(dados.extensao)) {
        erros.push('Só são permitidos ficheiros STL, OBJ ou 3MF.');
    }

    if (dados.valor_peca < 0) {
        erros.push('O valor da peça não pode ser negativo.');
    }

    if (dados.peso_estimado_gramas < 0) {
        erros.push('O peso estimado não pode ser negativo.');
    }

    if (dados.tempo_estimado_minutos < 0) {
        erros.push('O tempo estimado não pode ser negativo.');
    }

    if (!ESTADOS_PECA.includes(dados.estado)) {
        erros.push('Estado da peça inválido.');
    }

    return {
        valido: erros.length === 0,
        erros
    };
}

function validarDadosEdicaoPeca(dados = {}) {
    const erros = [];

    if (!dados.nome_peca) {
        erros.push('O nome da peça é obrigatório.');
    }

    if (dados.valor_peca < 0) {
        erros.push('O valor da peça não pode ser negativo.');
    }

    if (dados.peso_estimado_gramas < 0) {
        erros.push('O peso estimado não pode ser negativo.');
    }

    if (dados.tempo_estimado_minutos < 0) {
        erros.push('O tempo estimado não pode ser negativo.');
    }

    if (!ESTADOS_PECA.includes(dados.estado)) {
        erros.push('Estado da peça inválido.');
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
            throw new Error(`modules/pecas.js: falta dependência ${nome}.`);
        }
    });
}

// =====================================================
// FOTOS
// =====================================================

async function guardarFotosDaPeca(pecaId, fotos = [], deps = {}) {
    const { dbRun } = deps;

    if (!Array.isArray(fotos) || !fotos.length) {
        return [];
    }

    const ids = [];

    for (const foto of fotos) {
        const result = await dbRun(`
            INSERT INTO pecas_fotos
            (
                peca_id,
                nome_original,
                nome_guardado,
                caminho
            )
            VALUES (?, ?, ?, ?)
        `, [
            pecaId,
            foto.originalname,
            foto.filename,
            `/uploads/fotos/${foto.filename}`
        ]);

        ids.push(result.lastID);
    }

    return ids;
}

async function obterFotosDaPeca(pecaId, deps = {}) {
    const { dbAll } = deps;

    const rows = await dbAll(`
        SELECT *
        FROM pecas_fotos
        WHERE peca_id = ?
        ORDER BY criado_em DESC, id DESC
    `, [pecaId]);

    return rows.map(normalizarFotoParaSaida);
}

// =====================================================
// MESAS 3MF
// =====================================================

async function obterMesasDaPeca(pecaId, deps = {}) {
    const { dbAll } = deps;

    const rows = await dbAll(`
        SELECT *
        FROM pecas_3mf_mesas
        WHERE peca_id = ?
        ORDER BY indice ASC, id ASC
    `, [pecaId]);

    return rows.map(normalizarMesa3MFParaSaida);
}

async function guardarMesa3MF(pecaId, mesa = {}, deps = {}) {
    const { dbRun } = deps;

    const result = await dbRun(`
        INSERT INTO pecas_3mf_mesas
        (
            peca_id,
            indice,
            nome,
            descricao,
            total_objectos,
            thumbnail_path,
            dados_json
        )
        VALUES (?, ?, ?, ?, ?, ?, ?)
    `, [
        pecaId,
        normalizarInteiro(mesa.indice),
        String(mesa.nome || '').trim(),
        String(mesa.descricao || '').trim(),
        normalizarInteiro(mesa.total_objectos),
        String(mesa.thumbnail_path || '').trim(),
        JSON.stringify(mesa.dados || {})
    ]);

    return result.lastID;
}

async function analisar3MFSePossivel({ peca_id, ficheiro, deps }) {
    const ext = path.extname(ficheiro.originalname || ficheiro.filename || '').toLowerCase();

    if (ext !== '.3mf') {
        return {
            e_3mf: false,
            total_mesas: 0,
            total_objectos: 0
        };
    }

    const resultado = {
        e_3mf: true,
        total_mesas: 1,
        total_objectos: 0,
        mesas: [],
        analisado_com_zip: false,
        aviso: ''
    };

    try {
        const info = tentarAnalisar3MFComAdmZip(ficheiro.path);

            if (info) {
                resultado.total_mesas = info.total_mesas || 1;
                resultado.total_objectos = info.total_objectos || 0;
                resultado.mesas = Array.isArray(info.mesas) ? info.mesas : [];
                resultado.analisado_com_zip = true;

                if (peca_id && Array.isArray(info.mesas) && info.mesas.length) {
                    for (const mesa of info.mesas) {
                        await guardarMesa3MF(peca_id, mesa, deps);
                    }

                return resultado;
            }
        }

        const mesaBase = {
            indice: 1,
            nome: 'Mesa 1',
            descricao: 'Mesa principal detectada para ficheiro 3MF.',
            total_objectos: resultado.total_objectos,
            dados: {
                origem: 'analise_basica',
                ficheiro: ficheiro.originalname || ficheiro.filename || ''
            }
        };

        resultado.mesas = [mesaBase];

        if (peca_id) {
            await guardarMesa3MF(peca_id, mesaBase, deps);
        }

        return resultado;

    } catch (err) {
        resultado.aviso = err.message;

        const mesaFallback = {
            indice: 1,
            nome: 'Mesa 1',
            descricao: 'Mesa principal registada. A análise detalhada do 3MF não foi possível.',
            total_objectos: 0,
            dados: {
                origem: 'fallback',
                erro: err.message,
                ficheiro: ficheiro.originalname || ficheiro.filename || ''
            }
        };

        resultado.mesas = [mesaFallback];

        if (peca_id) {
            await guardarMesa3MF(peca_id, mesaFallback, deps);
        }

        return resultado;
    }
}

function tentarAnalisar3MFComAdmZip(caminhoFicheiro) {
    let AdmZip = null;

    try {
        AdmZip = require('adm-zip');
    } catch {
        return null;
    }

    if (!fs.existsSync(caminhoFicheiro)) {
        return null;
    }

    const zip = new AdmZip(caminhoFicheiro);
    const entries = zip.getEntries();

    const nomes = entries.map(entry => entry.entryName);

    const ficheirosModelo = nomes.filter(nome => {
        const lower = nome.toLowerCase();

        return lower.startsWith('3d/') && lower.endsWith('.model');
    });

    const ficheirosBuild = nomes.filter(nome => {
        const lower = nome.toLowerCase();

        return (
            lower.includes('plate') ||
            lower.includes('build') ||
            lower.includes('metadata')
        );
    });

    let totalObjectos = 0;

    for (const nome of ficheirosModelo) {
        const entry = zip.getEntry(nome);

        if (!entry) continue;

        const xml = entry.getData().toString('utf8');

        const matches = xml.match(/<object\b/gi);

        if (matches) {
            totalObjectos += matches.length;
        }
    }

    let totalMesas = 1;

    const possíveisMesas = ficheirosBuild.filter(nome => {
        const lower = nome.toLowerCase();

        return (
            lower.includes('plate') &&
            (
                lower.endsWith('.json') ||
                lower.endsWith('.xml') ||
                lower.endsWith('.config') ||
                lower.endsWith('.png')
            )
        );
    });

    if (possíveisMesas.length > 0) {
        const indices = new Set();

        possíveisMesas.forEach(nome => {
            const match = nome.match(/plate[_\- ]?(\d+)/i);

            if (match) {
                indices.add(Number(match[1]));
            }
        });

        if (indices.size > 0) {
            totalMesas = indices.size;
        }
    }

    const mesas = [];

    for (let i = 1; i <= totalMesas; i++) {
        mesas.push({
            indice: i,
            nome: `Mesa ${i}`,
            descricao: 'Mesa detectada no ficheiro 3MF.',
            total_objectos: totalMesas > 0
                ? Math.round(totalObjectos / totalMesas)
                : totalObjectos,
            dados: {
                origem: 'adm_zip',
                ficheiros_modelo: ficheirosModelo,
                ficheiros_relacionados: possíveisMesas
            }
        });
    }

    return {
        total_mesas: totalMesas,
        total_objectos: totalObjectos,
        mesas
    };
}

// =====================================================
// BUSCAS / FILTROS
// =====================================================

async function obterPecaOu404(id, res, deps = {}) {
    const { dbGet } = deps;

    const peca = await dbGet(`
        SELECT *
        FROM pecas_3d
        WHERE id = ?
    `, [id]);

    if (!peca) {
        res.status(404).json({
            erro: 'Peça não encontrada.'
        });

        return null;
    }

    return peca;
}

function criarFiltroListagem(query = {}) {
    const where = [];
    const params = [];

    const pesquisa = String(query.q || query.pesquisa || '').trim();

    if (pesquisa) {
        where.push(`
            (
                p.nome_peca LIKE ?
                OR p.categoria LIKE ?
                OR p.descricao LIKE ?
                OR p.material_recomendado LIKE ?
                OR p.cor_recomendada LIKE ?
                OR p.notas LIKE ?
                OR p.nome_original LIKE ?
            )
        `);

        const termo = `%${pesquisa}%`;

        params.push(termo, termo, termo, termo, termo, termo, termo);
    }

    if (query.estado) {
        where.push(`p.estado = ?`);
        params.push(normalizarEstadoPeca(query.estado));
    }

    if (query.extensao) {
        let ext = String(query.extensao || '').trim().toLowerCase();

        if (ext && !ext.startsWith('.')) {
            ext = `.${ext}`;
        }

        where.push(`p.extensao = ?`);
        params.push(ext);
    }

    if (query.categoria) {
        where.push(`p.categoria = ?`);
        params.push(String(query.categoria).trim());
    }

    if (query.material) {
        where.push(`p.material_recomendado LIKE ?`);
        params.push(`%${String(query.material).trim()}%`);
    }

    if (query.apenas_3mf === '1' || query.apenas_3mf === 'true') {
        where.push(`p.extensao = '.3mf'`);
    }

    if (query.ativas === '1' || query.ativas === 'true') {
        where.push(`p.estado != 'Arquivada'`);
    }

    return {
        where: where.length ? `WHERE ${where.join(' AND ')}` : '',
        params
    };
}

// =====================================================
// HELPERS DE FICHEIROS
// =====================================================

function caminhoAbsolutoUpload(caminhoRelativo, deps = {}) {
    const caminhos = obterCaminhos(deps);
    const rel = String(caminhoRelativo || '').replace(/^\//, '');

    return path.join(caminhos.ROOT_DIR, rel);
}

function apagarFicheiroSeExistir(caminho) {
    try {
        if (caminho && fs.existsSync(caminho)) {
            fs.unlinkSync(caminho);
        }
    } catch (err) {
        console.warn('Não foi possível apagar ficheiro:', caminho, err.message);
    }
}

function obterCaminhos(deps = {}) {
    const ROOT_DIR = deps.ROOT_DIR || path.resolve(__dirname, '..');

    return {
        ROOT_DIR,
        UPLOADS_DIR: deps.UPLOADS_DIR || path.join(ROOT_DIR, 'uploads'),
        MODELOS_DIR: deps.MODELOS_DIR || path.join(ROOT_DIR, 'uploads', 'modelos'),
        FOTOS_DIR: deps.FOTOS_DIR || path.join(ROOT_DIR, 'uploads', 'fotos')
    };
}

// =====================================================
// HELPERS GERAIS
// =====================================================

function tipoFicheiroPorExtensao(extensao = '') {
    const ext = String(extensao || '').toLowerCase();

    if (ext === '.stl') return 'STL';
    if (ext === '.obj') return 'OBJ';
    if (ext === '.3mf') return '3MF';

    return 'Desconhecido';
}

function normalizarEstadoPeca(valor) {
    const texto = String(valor || '').trim();

    const encontrado = ESTADOS_PECA.find(estado => {
        return estado.toLowerCase() === texto.toLowerCase();
    });

    return encontrado || 'Activa';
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

function normalizarInteiro(valor) {
    const numero = Number(valor);

    if (!Number.isFinite(numero)) {
        return 0;
    }

    return Math.max(0, Math.round(numero));
}

function formatarBytes(bytes) {
    const valor = Number(bytes || 0);

    if (valor <= 0) return '0 B';

    const unidades = ['B', 'KB', 'MB', 'GB'];
    const index = Math.min(
        Math.floor(Math.log(valor) / Math.log(1024)),
        unidades.length - 1
    );

    const convertido = valor / Math.pow(1024, index);

    return `${convertido.toFixed(index === 0 ? 0 : 2)} ${unidades[index]}`;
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
    criarRotasPecas,
    registarRotasPecas,

    criarUploadPecas,

    normalizarDadosPeca,
    normalizarDadosEdicaoPeca,
    normalizarPecaParaSaida,
    normalizarFotoParaSaida,
    normalizarMesa3MFParaSaida,

    obterPecaOu404,
    obterFotosDaPeca,
    obterMesasDaPeca,
    guardarFotosDaPeca,
    guardarMesa3MF,

    analisar3MFSePossivel,
    tentarAnalisar3MFComAdmZip,

    criarFiltroListagem,

    validarPeca,
    validarDadosEdicaoPeca,

    EXTENSOES_MODELOS_PERMITIDAS,
    EXTENSOES_FOTOS_PERMITIDAS,
    ESTADOS_PECA
};
