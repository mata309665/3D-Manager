// =====================================================
// 3D MANAGER - COMANDOS_IMPRESSORA.JS
// Comandos MQTT para impressoras Bambu Lab
// Usa a sessão MQTT criada no status_impressao.js
// =====================================================

'use strict';

const {
    obterSessaoMQTT,
    esperarMQTT,
    pedirEstadoCompletoMQTT,
    fecharSessoesMQTT
} = require('./status_impressao');

// =====================================================
// CONFIGURAÇÕES
// =====================================================

const TIMEOUT_COMANDO_MS = 4500;

const COMANDOS_PERMITIDOS = {
    refresh: 'refresh',
    ler_estado: 'refresh',
    actualizar: 'refresh',
    atualizar: 'refresh',

    pause: 'pause',
    pausar: 'pause',

    resume: 'resume',
    retomar: 'resume',
    continuar: 'resume',

    print: 'print_existing',
    imprimir: 'print_existing',
    print_existing: 'print_existing',
    imprimir_existente: 'print_existing'
};

const COMANDOS_BLOQUEADOS = new Set([
    'stop',
    'parar',
    'cancel',
    'cancelar',
    'emergency_stop',
    'emergencia',
    'factory_reset',
    'reset'
]);

// =====================================================
// ENVIAR COMANDO PRINCIPAL
// =====================================================

async function enviarComandoImpressora(impressora, comandoRecebido, dados = {}, opcoes = {}) {
    validarImpressoraParaComando(impressora);

    const comando = normalizarComando(comandoRecebido);

    if (!comando) {
        throw new Error('Comando inválido.');
    }

    if (COMANDOS_BLOQUEADOS.has(comando)) {
        throw new Error('Este comando foi bloqueado por segurança.');
    }

    const comandoFinal = COMANDOS_PERMITIDOS[comando];

    if (!comandoFinal) {
        throw new Error(`Comando não suportado: ${comandoRecebido}`);
    }

    const sessao = await prepararSessaoParaComando(impressora, opcoes);
    const publicado = await publicarComandoMQTT(sessao, comandoFinal, dados);

    return {
        sucesso: true,
        comando: comandoFinal,
        mensagem: criarMensagemSucesso(comandoFinal),
        topic: publicado.topic,
        payload: publicado.payload
    };
}

// =====================================================
// COMANDOS DIRECTOS
// =====================================================

async function pausarImpressao(impressora, opcoes = {}) {
    return enviarComandoImpressora(impressora, 'pause', {}, opcoes);
}

async function retomarImpressao(impressora, opcoes = {}) {
    return enviarComandoImpressora(impressora, 'resume', {}, opcoes);
}

async function actualizarEstadoImpressora(impressora, opcoes = {}) {
    return enviarComandoImpressora(impressora, 'refresh', {}, opcoes);
}

async function imprimirFicheiroExistente(impressora, remotePath, opcoesImpressao = {}, opcoes = {}) {
    const caminho = validarPathRemotoImpressao(remotePath);

    return enviarComandoImpressora(
        impressora,
        'print_existing',
        {
            ...opcoesImpressao,
            remote_path: caminho
        },
        opcoes
    );
}

// =====================================================
// PREPARAR SESSÃO MQTT
// =====================================================

async function prepararSessaoParaComando(impressora, opcoes = {}) {
    const sessao = obterSessaoMQTT(impressora, opcoes);

    if (sessao.conectado && sessao.serial) {
        pedirEstadoCompletoMQTT(sessao);
    }

    await esperarMQTT(sessao, Number(opcoes.timeoutMs || TIMEOUT_COMANDO_MS));

    if (!sessao.client) {
        throw new Error('Cliente MQTT indisponível.');
    }

    if (!sessao.conectado) {
        throw new Error(sessao.erro || 'Ainda não foi possível ligar à impressora por MQTT.');
    }

    if (!sessao.serial) {
        throw new Error(
            'A ligação MQTT abriu, mas ainda não foi detectado o serial number da impressora. ' +
            'Carrega em actualizar novamente dentro de alguns segundos.'
        );
    }

    return sessao;
}

// =====================================================
// PUBLICAR COMANDO MQTT
// =====================================================

function publicarComandoMQTT(sessao, comando, extra = {}) {
    return new Promise((resolve, reject) => {
        if (!sessao?.client) {
            reject(new Error('Cliente MQTT indisponível.'));
            return;
        }

        if (!sessao.conectado) {
            reject(new Error('A ligação MQTT ainda não está activa.'));
            return;
        }

        if (!sessao.serial) {
            reject(new Error('Ainda não foi possível detectar o serial number da impressora.'));
            return;
        }

        const topic = `device/${sessao.serial}/request`;
        const sequenceId = gerarSequenceId();
        const userId = obterUserId(extra);

        const payload = construirPayloadComando(comando, sequenceId, userId, extra);

        if (!payload) {
            reject(new Error('Comando MQTT inválido.'));
            return;
        }

        if (extra.debug === true) {
            console.log('======================================');
            console.log('MQTT COMANDO ENVIADO');
            console.log('Topic:', topic);
            console.log('Payload:', JSON.stringify(payload, null, 2));
            console.log('======================================');
        }

        sessao.client.publish(topic, JSON.stringify(payload), { qos: 0 }, err => {
            if (err) {
                reject(err);
                return;
            }

            resolve({
                topic,
                payload
            });
        });
    });
}

// =====================================================
// CONSTRUIR PAYLOADS BAMBU LAB
// =====================================================

function construirPayloadComando(comando, sequenceId, userId, extra = {}) {
    if (comando === 'refresh') {
        return {
            pushing: {
                sequence_id: sequenceId,
                command: 'pushall'
            },
            user_id: userId
        };
    }

    if (comando === 'pause') {
        return {
            print: {
                sequence_id: sequenceId,
                command: 'pause'
            },
            user_id: userId
        };
    }

    if (comando === 'resume') {
        return {
            print: {
                sequence_id: sequenceId,
                command: 'resume'
            },
            user_id: userId
        };
    }

    if (comando === 'print_existing') {
        const remotePath = validarPathRemotoImpressao(
            extra.remote_path ||
            extra.remotePath ||
            extra.path ||
            extra.param
        );

        return {
            print: {
                sequence_id: sequenceId,
                command: 'project_file',
                param: remotePath,
                url: '',
                bed_type: extra.bed_type || extra.bedType || 'auto',
                timelapse: Boolean(extra.timelapse || false),
                bed_leveling: extra.bed_leveling !== false,
                flow_cali: Boolean(extra.flow_cali || false),
                vibration_cali: Boolean(extra.vibration_cali || false),
                layer_inspect: Boolean(extra.layer_inspect || false),
                use_ams: extra.use_ams !== false
            },
            user_id: userId
        };
    }

    return null;
}

// =====================================================
// HANDLER EXPRESS - /api/impressoras/:id/command
// =====================================================

function criarHandlerComandoImpressora({
    obterImpressoraOu404,
    registarEventoImpressora
}) {
    if (typeof obterImpressoraOu404 !== 'function') {
        throw new Error('criarHandlerComandoImpressora: falta obterImpressoraOu404.');
    }

    if (typeof registarEventoImpressora !== 'function') {
        throw new Error('criarHandlerComandoImpressora: falta registarEventoImpressora.');
    }

    return async function handlerComandoImpressora(req, res) {
        try {
            const impressora = await obterImpressoraOu404(req.params.id, res);
            if (!impressora) return;

            const comandoRecebido = req.body.comando || '';
            const comandoNormalizado = normalizarComando(comandoRecebido);

            if (COMANDOS_BLOQUEADOS.has(comandoNormalizado)) {
                return res.status(403).json({
                    erro: 'Este comando foi bloqueado por segurança.'
                });
            }

            const resultado = await enviarComandoImpressora(
                impressora,
                comandoRecebido,
                req.body || {},
                {
                    timeoutMs: TIMEOUT_COMANDO_MS
                }
            );

            await registarEventoImpressora(
                req.params.id,
                'comando_mqtt',
                `Comando enviado: ${resultado.comando}`,
                {
                    comando: resultado.comando,
                    topic: resultado.topic,
                    payload: resultado.payload
                }
            );

            res.json({
                sucesso: true,
                comando: resultado.comando,
                mensagem: resultado.mensagem,
                topic: resultado.topic
            });

        } catch (err) {
            console.error(err);

            const msg = String(err.message || '');

            if (
                msg.includes('inválido') ||
                msg.includes('não suportado') ||
                msg.includes('bloqueado') ||
                msg.includes('Caminho remoto')
            ) {
                return res.status(400).json({
                    erro: msg
                });
            }

            if (
                msg.includes('não foi possível ligar') ||
                msg.includes('MQTT') ||
                msg.includes('serial number')
            ) {
                return res.status(503).json({
                    erro: msg
                });
            }

            return res.status(500).json({
                erro: msg || 'Erro ao enviar comando para a impressora.'
            });
        }
    };
}

// =====================================================
// VALIDAÇÕES
// =====================================================

function validarImpressoraParaComando(impressora) {
    if (!impressora) {
        throw new Error('Impressora inválida.');
    }

    if (!impressora.id) {
        throw new Error('A impressora não tem ID.');
    }

    if (!String(impressora.ip || '').trim()) {
        throw new Error('A impressora não tem IP configurado.');
    }

    if (!String(impressora.access_code || '').trim()) {
        throw new Error('A impressora não tem código de acesso configurado.');
    }
}

function validarPathRemotoImpressao(remotePath) {
    const caminho = String(remotePath || '').trim();

    if (!caminho) {
        throw new Error('Caminho remoto do ficheiro em falta.');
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

    const extensao = caminho.split('.').pop()?.toLowerCase() || '';

    const extensoesPermitidas = [
        '3mf',
        'gcode',
        'gco'
    ];

    if (!extensoesPermitidas.includes(extensao)) {
        throw new Error('Só é possível mandar imprimir ficheiros .3mf, .gcode ou .gco.');
    }

    return normalizarPathRemoto(caminho);
}

// =====================================================
// HELPERS
// =====================================================

function normalizarComando(comando) {
    return String(comando || '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '_');
}

function normalizarPathRemoto(valor) {
    let caminho = String(valor || '').trim();

    caminho = caminho.replace(/\\/g, '/');
    caminho = caminho.replace(/\/+/g, '/');

    if (!caminho.startsWith('/')) {
        caminho = `/${caminho}`;
    }

    return caminho;
}

function gerarSequenceId() {
    return String(Date.now());
}

function obterUserId(extra = {}) {
    return String(
        process.env.BAMBU_USER_ID ||
        extra.user_id ||
        extra.userId ||
        '123456789'
    );
}

function criarMensagemSucesso(comando) {
    if (comando === 'refresh') {
        return 'Pedido de actualização de estado enviado para a impressora.';
    }

    if (comando === 'pause') {
        return 'Pedido para pausar a impressão enviado.';
    }

    if (comando === 'resume') {
        return 'Pedido para retomar a impressão enviado.';
    }

    if (comando === 'print_existing') {
        return 'Pedido de impressão enviado para a impressora.';
    }

    return 'Comando enviado para a impressora.';
}

// =====================================================
// EXPORTS
// =====================================================

module.exports = {
    criarHandlerComandoImpressora,

    enviarComandoImpressora,
    pausarImpressao,
    retomarImpressao,
    actualizarEstadoImpressora,
    imprimirFicheiroExistente,

    prepararSessaoParaComando,
    publicarComandoMQTT,
    construirPayloadComando,

    validarImpressoraParaComando,
    validarPathRemotoImpressao,

    normalizarComando,
    normalizarPathRemoto,

    obterSessaoMQTT,
    pedirEstadoCompletoMQTT,
    esperarMQTT,
    fecharSessoesMQTT
};