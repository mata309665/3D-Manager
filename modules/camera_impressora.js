// =====================================================
// 3D MANAGER - CAMERA_IMPRESSORA.JS
// Câmara Bambu Lab via FFmpeg
// Converte RTSPS/RTSP para MJPEG para mostrar no browser
// =====================================================

'use strict';

const { spawn } = require('child_process');

// =====================================================
// CONFIGURAÇÕES PADRÃO
// =====================================================

const DEFAULT_FFMPEG_PATH = process.env.FFMPEG_PATH || 'ffmpeg';

const DEFAULT_CAMERA_FPS = Number(process.env.CAMERA_FPS || 10);
const DEFAULT_CAMERA_WIDTH = Number(process.env.CAMERA_WIDTH || 960);
const DEFAULT_CAMERA_QUALITY = Number(process.env.CAMERA_QUALITY || 6);

const DEFAULT_BOUNDARY = 'ffmpeg';

// =====================================================
// HANDLER EXPRESS PARA A ROTA DA CÂMARA
// =====================================================

function criarHandlerCameraMJPEG(opcoes = {}) {
    const obterImpressoraOu404 = opcoes.obterImpressoraOu404;
    const ffmpegPath = opcoes.ffmpegPath || DEFAULT_FFMPEG_PATH;

    if (typeof obterImpressoraOu404 !== 'function') {
        throw new Error('Falta passar a função obterImpressoraOu404 para camera_impressora.js.');
    }

    return async function handlerCameraMJPEG(req, res) {
        let ffmpeg = null;
        let respostaFechada = false;

        try {
            const impressora = await obterImpressoraOu404(req.params.id, res);

            if (!impressora) return;

            validarImpressoraParaCamera(impressora);

            const urlOriginal = gerarUrlCameraComCredenciais(impressora);

            escreverHeadersMJPEG(res);

            const args = construirArgsFFmpegCamera(urlOriginal, {
                fps: opcoes.fps || DEFAULT_CAMERA_FPS,
                width: opcoes.width || DEFAULT_CAMERA_WIDTH,
                quality: opcoes.quality || DEFAULT_CAMERA_QUALITY,
                boundary: opcoes.boundary || DEFAULT_BOUNDARY,
                loglevel: opcoes.loglevel || 'error'
            });

            ffmpeg = spawn(ffmpegPath, args, {
                windowsHide: true
            });

            ffmpeg.stdout.on('data', chunk => {
                if (respostaFechada) return;

                try {
                    res.write(chunk);
                } catch {
                    respostaFechada = true;
                    matarProcessoFFmpeg(ffmpeg);
                }
            });

            ffmpeg.stderr.on('data', data => {
                const texto = String(data || '').trim();

                if (texto) {
                    console.warn(`[CÂMARA ${impressora.nome || impressora.id}] FFmpeg: ${texto}`);
                }
            });

            ffmpeg.on('error', err => {
                console.error('Erro ao iniciar FFmpeg:', err.message);

                if (!res.headersSent) {
                    res.status(500).send('Erro ao iniciar FFmpeg. Verifica o caminho FFMPEG_PATH.');
                    return;
                }

                fecharResposta(res);
            });

            ffmpeg.on('close', code => {
                if (code !== 0 && code !== null) {
                    console.warn(`FFmpeg da câmara terminou com código ${code}.`);
                }

                fecharResposta(res);
            });

            req.on('close', () => {
                respostaFechada = true;
                matarProcessoFFmpeg(ffmpeg);
            });

            req.on('aborted', () => {
                respostaFechada = true;
                matarProcessoFFmpeg(ffmpeg);
            });

        } catch (err) {
            matarProcessoFFmpeg(ffmpeg);

            console.error('Erro no proxy da câmara:', err);

            if (!res.headersSent) {
                res.status(500).send(err.message || 'Erro ao abrir câmara.');
            } else {
                fecharResposta(res);
            }
        }
    };
}

// =====================================================
// GERAR URLS DA CÂMARA
// =====================================================

function gerarUrlCamera(impressora) {
    if (!impressora?.ip) return '';

    if (impressora.url_camera) {
        return String(impressora.url_camera).trim();
    }

    const ip = String(impressora.ip || '').trim();
    const porta = Number(impressora.porta_camera || portaCameraPorModelo(impressora.modelo));
    const tipo = normalizarTipoCamera(impressora.camera_tipo);
    const cameraPath = normalizarCameraPath(impressora.camera_path);

    if (tipo === 'MJPEG' || tipo === 'HTTP') {
        return `http://${ip}:${porta}${cameraPath || '/video'}`;
    }

    if (tipo === 'RTSP') {
        return `rtsp://${ip}:${porta}${cameraPath || '/streaming/live/1'}`;
    }

    return `rtsps://${ip}:${porta}${cameraPath || '/streaming/live/1'}`;
}

function gerarUrlCameraComCredenciais(impressora) {
    if (!impressora?.ip) {
        throw new Error('A impressora não tem IP configurado.');
    }

    if (!impressora?.access_code) {
        throw new Error('A impressora não tem código de acesso configurado.');
    }

    if (impressora.url_camera && urlJaTemCredenciais(impressora.url_camera)) {
        return String(impressora.url_camera).trim();
    }

    const ip = String(impressora.ip || '').trim();
    const accessCode = encodeURIComponent(String(impressora.access_code || '').trim());
    const porta = Number(impressora.porta_camera || portaCameraPorModelo(impressora.modelo));
    const tipo = normalizarTipoCamera(impressora.camera_tipo);
    const cameraPath = normalizarCameraPath(impressora.camera_path);

    if (tipo === 'MJPEG' || tipo === 'HTTP') {
        return `http://bblp:${accessCode}@${ip}:${porta}${cameraPath || '/video'}`;
    }

    if (tipo === 'RTSP') {
        return `rtsp://bblp:${accessCode}@${ip}:${porta}${cameraPath || '/streaming/live/1'}`;
    }

    return `rtsps://bblp:${accessCode}@${ip}:${porta}${cameraPath || '/streaming/live/1'}`;
}

// =====================================================
// ARGUMENTOS DO FFMPEG
// =====================================================

function construirArgsFFmpegCamera(urlOriginal, opcoes = {}) {
    const fps = Number(opcoes.fps || DEFAULT_CAMERA_FPS);
    const width = Number(opcoes.width || DEFAULT_CAMERA_WIDTH);
    const quality = Number(opcoes.quality || DEFAULT_CAMERA_QUALITY);
    const boundary = String(opcoes.boundary || DEFAULT_BOUNDARY);
    const loglevel = String(opcoes.loglevel || 'error');

    const filtroVideo = `fps=${fps},scale=${width}:-1`;

    return [
        '-hide_banner',
        '-loglevel', loglevel,

        // Menor latência possível
        '-fflags', 'nobuffer',
        '-flags', 'low_delay',

        // Para RTSP/RTSPS da Bambu Lab
        '-rtsp_transport', 'tcp',

        // Entrada
        '-i', urlOriginal,

        // Sem áudio
        '-an',

        // Conversão para MJPEG
        '-vf', filtroVideo,
        '-q:v', String(quality),
        '-f', 'mpjpeg',
        '-boundary_tag', boundary,

        // Saída para o browser
        'pipe:1'
    ];
}

// =====================================================
// HEADERS MJPEG
// =====================================================

function escreverHeadersMJPEG(res) {
    res.writeHead(200, {
        'Content-Type': `multipart/x-mixed-replace; boundary=${DEFAULT_BOUNDARY}`,
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Pragma': 'no-cache',
        'Expires': '0',
        'Connection': 'close',
        'X-Accel-Buffering': 'no'
    });
}

// =====================================================
// VALIDAÇÕES
// =====================================================

function validarImpressoraParaCamera(impressora) {
    if (!impressora) {
        throw new Error('Impressora inválida.');
    }

    if (!String(impressora.ip || '').trim()) {
        throw new Error('Impressora sem IP configurado.');
    }

    if (!String(impressora.access_code || '').trim()) {
        throw new Error('Impressora sem código de acesso configurado.');
    }
}

function urlJaTemCredenciais(url) {
    const valor = String(url || '');

    return valor.includes('://') && valor.includes('@');
}

// =====================================================
// HELPERS
// =====================================================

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

function normalizarTipoCamera(tipo) {
    const t = String(tipo || 'RTSPS').trim().toUpperCase();

    if (t === 'HTTP') return 'HTTP';
    if (t === 'MJPEG') return 'MJPEG';
    if (t === 'RTSP') return 'RTSP';
    if (t === 'RTSPS') return 'RTSPS';

    return 'RTSPS';
}

function normalizarCameraPath(cameraPath) {
    const valor = String(cameraPath || '').trim();

    if (!valor) return '';

    if (valor.startsWith('/')) {
        return valor;
    }

    return `/${valor}`;
}

function matarProcessoFFmpeg(ffmpeg) {
    if (!ffmpeg) return;

    try {
        if (!ffmpeg.killed) {
            ffmpeg.kill('SIGKILL');
        }
    } catch {
        // Ignorar
    }
}

function fecharResposta(res) {
    try {
        if (!res.destroyed) {
            res.end();
        }
    } catch {
        // Ignorar
    }
}

// =====================================================
// EXPORTS
// =====================================================

module.exports = {
    criarHandlerCameraMJPEG,

    gerarUrlCamera,
    gerarUrlCameraComCredenciais,
    construirArgsFFmpegCamera,

    validarImpressoraParaCamera,
    portaCameraPorModelo
};