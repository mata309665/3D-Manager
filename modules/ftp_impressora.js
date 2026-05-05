// =====================================================
// 3D MANAGER - FTP_IMPRESSORA.JS
// FTPS Bambu Lab - ficheiros, timelapses e downloads
// =====================================================

'use strict';

const path = require('path');
const ftp = require('basic-ftp');

// =====================================================
// CLIENTE FTPS BAMBU LAB
// =====================================================

async function criarClienteFTPBambu(impressora) {
    if (!impressora) {
        throw new Error('Impressora inválida.');
    }

    if (!String(impressora.ip || '').trim()) {
        throw new Error('A impressora não tem IP configurado.');
    }

    if (!String(impressora.access_code || '').trim()) {
        throw new Error('A impressora não tem código de acesso configurado.');
    }

    const client = new ftp.Client(12000);
    client.ftp.verbose = false;

    await client.access({
        host: String(impressora.ip).trim(),
        port: Number(impressora.porta_ftp || 990),
        user: 'bblp',
        password: String(impressora.access_code || '').trim(),
        secure: 'implicit',
        secureOptions: {
            rejectUnauthorized: false
        }
    });

    return client;
}

// =====================================================
// LISTAGEM SEGURA DE PASTAS
// =====================================================

async function listarDiretorioSeguroFTP(client, pasta) {
    try {
        const lista = await client.list(pasta);

        return lista.map(item => ({
            nome: item.name,
            path: juntarPathFTP(pasta, item.name),
            tamanho: item.size || 0,
            tipo: item.isDirectory ? 'pasta' : 'ficheiro',
            isDirectory: Boolean(item.isDirectory),
            modificado_em: item.modifiedAt ? item.modifiedAt.toISOString() : null
        }));

    } catch {
        return [];
    }
}

// =====================================================
// LISTAR FICHEIROS DE IMPRESSÃO
// =====================================================

async function listarFicheirosImpressoraFTP(impressora) {
    const client = await criarClienteFTPBambu(impressora);

    try {
        const pastasCandidatas = [
            '/',
            '/cache',
            '/cache/print',
            '/model',
            '/models',
            '/gcode',
            '/sdcard',
            '/user',
            '/usr',
            '/print'
        ];

        const encontrados = [];

        for (const pasta of pastasCandidatas) {
            const lista = await listarDiretorioSeguroFTP(client, pasta);

            lista.forEach(item => {
                const ext = path.extname(item.nome).toLowerCase();

                if (!item.isDirectory && ['.3mf', '.gcode', '.gco'].includes(ext)) {
                    encontrados.push({
                        ...item,
                        origem: 'impressora',
                        categoria: 'ficheiro_impressao',
                        extensao: ext
                    });
                }
            });
        }

        return removerDuplicadosPorPath(encontrados);

    } finally {
        client.close();
    }
}

// =====================================================
// LISTAR TIMELAPSES
// =====================================================

async function listarTimelapsesImpressoraFTP(impressora) {
    const client = await criarClienteFTPBambu(impressora);

    try {
        const pastasCandidatas = [
            '/timelapse',
            '/timelapses',
            '/video',
            '/videos',
            '/record',
            '/records',
            '/cache/timelapse',
            '/cache/video',
            '/'
        ];

        const encontrados = [];

        for (const pasta of pastasCandidatas) {
            const lista = await listarDiretorioSeguroFTP(client, pasta);

            lista.forEach(item => {
                const ext = path.extname(item.nome).toLowerCase();

                if (!item.isDirectory && ['.mp4', '.avi', '.mov', '.mkv'].includes(ext)) {
                    encontrados.push({
                        ...item,
                        origem: 'impressora',
                        categoria: 'timelapse',
                        extensao: ext
                    });
                }
            });
        }

        return removerDuplicadosPorPath(encontrados);

    } finally {
        client.close();
    }
}

// =====================================================
// DOWNLOAD DE FICHEIRO REMOTO
// =====================================================

async function descarregarFicheiroFTPParaResposta(impressora, remotePath, res) {
    let client = null;

    try {
        const caminho = validarPathRemotoFTP(remotePath);
        const nome = path.basename(caminho);

        client = await criarClienteFTPBambu(impressora);

        res.setHeader(
            'Content-Disposition',
            `attachment; filename="${encodeURIComponent(nome)}"`
        );

        res.setHeader('Content-Type', 'application/octet-stream');

        await client.downloadTo(res, caminho);

    } finally {
        if (client) {
            client.close();
        }
    }
}

// =====================================================
// HANDLER EXPRESS - LISTAR FICHEIROS
// =====================================================

function criarHandlerListarFicheirosImpressora({
    obterImpressoraOu404,
    registarEventoImpressora
} = {}) {
    if (typeof obterImpressoraOu404 !== 'function') {
        throw new Error('criarHandlerListarFicheirosImpressora: falta obterImpressoraOu404.');
    }

    return async function handlerListarFicheirosImpressora(req, res) {
        try {
            const impressora = await obterImpressoraOu404(req.params.id, res);
            if (!impressora) return;

            const ficheiros = await listarFicheirosImpressoraFTP(impressora);

            if (typeof registarEventoImpressora === 'function') {
                await registarEventoImpressora(
                    req.params.id,
                    'listar_ficheiros_ftp',
                    'Lista de ficheiros da impressora consultada.',
                    {
                        total: ficheiros.length
                    }
                );
            }

            res.json({
                sucesso: true,
                total: ficheiros.length,
                ficheiros
            });

        } catch (err) {
            console.error(err);

            return res.status(500).json({
                erro: err.message || 'Erro ao listar ficheiros da impressora.'
            });
        }
    };
}

// =====================================================
// HANDLER EXPRESS - LISTAR TIMELAPSES
// =====================================================

function criarHandlerListarTimelapsesImpressora({
    obterImpressoraOu404,
    registarEventoImpressora
} = {}) {
    if (typeof obterImpressoraOu404 !== 'function') {
        throw new Error('criarHandlerListarTimelapsesImpressora: falta obterImpressoraOu404.');
    }

    return async function handlerListarTimelapsesImpressora(req, res) {
        try {
            const impressora = await obterImpressoraOu404(req.params.id, res);
            if (!impressora) return;

            const timelapses = await listarTimelapsesImpressoraFTP(impressora);

            if (typeof registarEventoImpressora === 'function') {
                await registarEventoImpressora(
                    req.params.id,
                    'listar_timelapses_ftp',
                    'Lista de timelapses consultada.',
                    {
                        total: timelapses.length
                    }
                );
            }

            res.json({
                sucesso: true,
                total: timelapses.length,
                timelapses
            });

        } catch (err) {
            console.error(err);

            return res.status(500).json({
                erro: err.message || 'Erro ao listar timelapses da impressora.'
            });
        }
    };
}

// =====================================================
// HANDLER EXPRESS - DOWNLOAD
// =====================================================

function criarHandlerDownloadFicheiroImpressora({
    obterImpressoraOu404,
    registarEventoImpressora
} = {}) {
    if (typeof obterImpressoraOu404 !== 'function') {
        throw new Error('criarHandlerDownloadFicheiroImpressora: falta obterImpressoraOu404.');
    }

    return async function handlerDownloadFicheiroImpressora(req, res) {
        try {
            const impressora = await obterImpressoraOu404(req.params.id, res);
            if (!impressora) return;

            const remotePath = validarPathRemotoFTP(req.query.path);

            await descarregarFicheiroFTPParaResposta(
                impressora,
                remotePath,
                res
            );

            if (typeof registarEventoImpressora === 'function') {
                await registarEventoImpressora(
                    req.params.id,
                    'download_ftp',
                    'Ficheiro descarregado da impressora.',
                    {
                        remotePath
                    }
                );
            }

        } catch (err) {
            console.error(err);

            if (!res.headersSent) {
                return res.status(500).json({
                    erro: err.message || 'Erro ao descarregar ficheiro da impressora.'
                });
            }

            try {
                res.end();
            } catch {
                // Ignorar
            }
        }
    };
}

// =====================================================
// HELPERS
// =====================================================

function removerDuplicadosPorPath(lista) {
    const mapa = new Map();

    lista.forEach(item => {
        if (!mapa.has(item.path)) {
            mapa.set(item.path, item);
        }
    });

    return [...mapa.values()].sort((a, b) => {
        return String(b.modificado_em || '').localeCompare(String(a.modificado_em || ''));
    });
}

function juntarPathFTP(pasta, nome) {
    const p = String(pasta || '/').replace(/\/+$/, '');
    const n = String(nome || '').replace(/^\/+/, '');

    if (!p || p === '/') {
        return `/${n}`;
    }

    return `${p}/${n}`;
}

function validarPathRemotoFTP(remotePath) {
    const caminho = String(remotePath || '').trim();

    if (!caminho) {
        throw new Error('Caminho remoto em falta.');
    }

    if (!caminho.startsWith('/')) {
        throw new Error('Caminho remoto inválido. O caminho tem de começar por "/".');
    }

    if (caminho.includes('..')) {
        throw new Error('Caminho remoto inválido.');
    }

    if (caminho.includes('\\')) {
        throw new Error('Caminho remoto inválido.');
    }

    return normalizarPathFTP(caminho);
}

function normalizarPathFTP(valor) {
    let caminho = String(valor || '').trim();

    caminho = caminho.replace(/\\/g, '/');
    caminho = caminho.replace(/\/+/g, '/');

    if (!caminho.startsWith('/')) {
        caminho = `/${caminho}`;
    }

    return caminho;
}

// =====================================================
// EXPORTS
// =====================================================

module.exports = {
    criarClienteFTPBambu,
    listarDiretorioSeguroFTP,
    listarFicheirosImpressoraFTP,
    listarTimelapsesImpressoraFTP,
    descarregarFicheiroFTPParaResposta,
    validarPathRemotoFTP,
    juntarPathFTP,
    removerDuplicadosPorPath,

    criarHandlerListarFicheirosImpressora,
    criarHandlerListarTimelapsesImpressora,
    criarHandlerDownloadFicheiroImpressora,

    // aliases para evitar erros se o app.js usar outro nome
    criarHandlerListarFicheirosFTP: criarHandlerListarFicheirosImpressora,
    criarHandlerListarTimelapsesFTP: criarHandlerListarTimelapsesImpressora,
    criarHandlerDownloadFTP: criarHandlerDownloadFicheiroImpressora,
    criarHandlerDownloadFicheiroFTP: criarHandlerDownloadFicheiroImpressora
};