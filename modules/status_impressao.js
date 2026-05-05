// =====================================================
// 3D MANAGER - STATUS_IMPRESSAO.JS
// Estado MQTT, alertas, AMS e ventoinhas das impressoras Bambu Lab
// =====================================================

'use strict';

const mqtt = require('mqtt');

// =====================================================
// SESSÕES MQTT
// =====================================================

const mqttSessoes = new Map();

const TIMEOUT_STATUS_MS = 3000;

// =====================================================
// HANDLER EXPRESS - /api/impressoras/:id/status
// =====================================================

function criarHandlerStatusImpressora({
    obterImpressoraOu404,
    dbGet,
    dbRun,
    safeJson,
    obterSessaoMQTT: obterSessaoExterna,
    esperarMQTT: esperarExterno,
    pedirEstadoCompletoMQTT: pedirEstadoExterno
} = {}) {
    if (typeof obterImpressoraOu404 !== 'function') {
        throw new Error('criarHandlerStatusImpressora: falta obterImpressoraOu404.');
    }

    const obterSessao = typeof obterSessaoExterna === 'function'
        ? obterSessaoExterna
        : obterSessaoMQTT;

    const esperar = typeof esperarExterno === 'function'
        ? esperarExterno
        : esperarMQTT;

    const pedirEstado = typeof pedirEstadoExterno === 'function'
        ? pedirEstadoExterno
        : pedirEstadoCompletoMQTT;

    const parseJson = typeof safeJson === 'function'
        ? safeJson
        : safeJsonLocal;

    return async function handlerStatusImpressora(req, res) {
        try {
            const impressora = await obterImpressoraOu404(req.params.id, res);
            if (!impressora) return;

            const sessao = obterSessao(impressora, {
                dbRun
            });

            if (sessao.conectado && sessao.serial) {
                pedirEstado(sessao);
            }

            await esperar(sessao, TIMEOUT_STATUS_MS);

            let impressoraAtualizada = impressora;

            if (typeof dbGet === 'function') {
                try {
                    impressoraAtualizada = await dbGet(
                        `SELECT * FROM impressoras WHERE id = ?`,
                        [req.params.id]
                    );
                } catch {
                    impressoraAtualizada = impressora;
                }
            }

            const estadoGuardado = parseJson(
                impressoraAtualizada?.ultimo_estado_json,
                null
            );

            const estadoReal = sessao.estado || estadoGuardado || null;

            res.json({
                ligado: Boolean(sessao.conectado),
                modo: sessao.conectado ? 'mqtt' : 'preparado',
                mensagem: sessao.conectado
                    ? 'Ligado por MQTT local.'
                    : 'A tentar ligar por MQTT local.',
                erro: sessao.erro || null,

                estado: estadoReal?.estado || impressora.estado || 'Offline',
                estado_bruto: estadoReal?.estado_bruto || '',

                fase_impressao: estadoReal?.fase_impressao || '',
                fase_impressao_texto: estadoReal?.fase_impressao_texto || '',

                nome: impressora.nome,
                modelo: impressora.modelo || '',
                ip: impressora.ip || '',

                access_code_configurado: Boolean(impressora.access_code),
                serial_number_configurado: Boolean(sessao.serial || impressora.serial_number),
                serial_detectado: Boolean(sessao.serial),

                porta_mqtt: Number(impressora.porta_mqtt || 8883),
                porta_camera: Number(impressora.porta_camera || 322),
                porta_ftp: Number(impressora.porta_ftp || 990),

                camera_mjpeg_url: `/api/impressoras/${impressora.id}/camera.mjpeg`,

                progresso: estadoReal?.progresso ?? null,
                tempo_restante_minutos: estadoReal?.tempo_restante_minutos ?? null,

                temperatura_bico: estadoReal?.temperatura_bico ?? null,
                temperatura_bico_alvo: estadoReal?.temperatura_bico_alvo ?? null,

                temperatura_mesa: estadoReal?.temperatura_mesa ?? null,
                temperatura_mesa_alvo: estadoReal?.temperatura_mesa_alvo ?? null,

                temperatura_camara: estadoReal?.temperatura_camara ?? null,
                temperatura_camara_alvo: estadoReal?.temperatura_camara_alvo ?? null,

                ficheiro_actual: estadoReal?.ficheiro_actual ?? null,

                camada_actual: estadoReal?.camada_actual ?? null,
                total_camadas: estadoReal?.total_camadas ?? null,

                altura_camada: estadoReal?.altura_camada ?? null,
                altura_actual_mm: estadoReal?.altura_actual_mm ?? null,
                altura_total_mm: estadoReal?.altura_total_mm ?? null,

                ventoinha_peca: estadoReal?.ventoinha_peca ?? '--',
                ventoinha_peca_valor: estadoReal?.ventoinha_peca_valor ?? null,
                ventoinha_peca_percentagem: estadoReal?.ventoinha_peca_percentagem ?? null,

                ventoinha_auxiliar: estadoReal?.ventoinha_auxiliar ?? '--',
                ventoinha_auxiliar_valor: estadoReal?.ventoinha_auxiliar_valor ?? null,
                ventoinha_auxiliar_percentagem: estadoReal?.ventoinha_auxiliar_percentagem ?? null,

                ventoinha_camara: estadoReal?.ventoinha_camara ?? '--',
                ventoinha_camara_valor: estadoReal?.ventoinha_camara_valor ?? null,
                ventoinha_camara_percentagem: estadoReal?.ventoinha_camara_percentagem ?? null,

                ventoinha_hotend: estadoReal?.ventoinha_hotend ?? '--',
                ventoinha_hotend_valor: estadoReal?.ventoinha_hotend_valor ?? null,
                ventoinha_hotend_percentagem: estadoReal?.ventoinha_hotend_percentagem ?? null,

                ventoinhas: estadoReal?.ventoinhas || criarVentoinhasVazias(),

                ams_presente: estadoReal?.ams_presente ?? false,
                ams_estado: estadoReal?.ams_estado || 'Sem AMS',
                ams_estado_bruto: estadoReal?.ams_estado_bruto || '',
                ams_ativo_id: estadoReal?.ams_ativo_id ?? null,
                ams_bandeja_ativa_id: estadoReal?.ams_bandeja_ativa_id ?? null,
                ams_cor_ativa: estadoReal?.ams_cor_ativa || '',
                ams_material_ativo: estadoReal?.ams_material_ativo || '',
                ams_bobine_ativa: estadoReal?.ams_bobine_ativa || null,
                ams_unidades: estadoReal?.ams_unidades || [],
                ams_bandejas: estadoReal?.ams_bandejas || [],
                ams_erros: estadoReal?.ams_erros || [],

                alertas: estadoReal?.alertas || [],
                tem_alertas: Boolean(estadoReal?.tem_alertas),
                alerta_principal: estadoReal?.alerta_principal || null,

                ultima_leitura_em:
                    estadoReal?.atualizado_em ||
                    impressoraAtualizada?.ultima_leitura_em ||
                    sessao.ultimaMensagemEm ||
                    null,

                raw_print_keys: estadoReal?.raw_print_keys || [],
                raw_ams_keys: estadoReal?.raw_ams_keys || [],

                ultimo_estado_guardado: estadoReal
            });

        } catch (err) {
            console.error(err);

            return res.status(500).json({
                erro: err.message || 'Erro ao ler estado da impressora.'
            });
        }
    };
}

// =====================================================
// MQTT - CRIAR / OBTER SESSÃO
// =====================================================

function criarChaveMQTT(impressora) {
    return [
        impressora.id,
        impressora.ip,
        impressora.porta_mqtt || 8883,
        impressora.access_code ? 'com_access' : 'sem_access',
        impressora.serial_number || ''
    ].join('|');
}

function obterSessaoMQTT(impressora, opcoes = {}) {
    const id = String(impressora.id);
    const chave = criarChaveMQTT(impressora);
    const existente = mqttSessoes.get(id);

    if (existente && existente.chave === chave) {
        if (opcoes.dbRun) {
            existente.dbRun = opcoes.dbRun;
        }

        return existente;
    }

    if (existente?.client) {
        try {
            existente.client.end(true);
        } catch {
            // Ignorar
        }
    }

    const sessao = {
        id,
        chave,
        client: null,
        conectado: false,
        erro: null,
        estado: null,
        ultimoPayload: null,
        ultimaMensagemEm: null,
        serial: impressora.serial_number || '',
        waiters: [],
        dbRun: opcoes.dbRun || null
    };

    mqttSessoes.set(id, sessao);

    if (!impressora.ip || !impressora.access_code) {
        sessao.erro = 'IP ou código de acesso em falta.';
        return sessao;
    }

    const url = `mqtts://${impressora.ip}:${Number(impressora.porta_mqtt || 8883)}`;

    const client = mqtt.connect(url, {
        username: 'bblp',
        password: impressora.access_code,
        protocol: 'mqtts',
        rejectUnauthorized: false,
        reconnectPeriod: 3500,
        connectTimeout: 8000,
        clean: true,
        clientId: `3d_manager_${impressora.id}_${Date.now()}`
    });

    sessao.client = client;

    client.on('connect', () => {
        sessao.conectado = true;
        sessao.erro = null;

        const topic = sessao.serial
            ? `device/${sessao.serial}/report`
            : `device/+/report`;

        client.subscribe(topic, { qos: 0 }, err => {
            if (err) {
                sessao.erro = err.message;
                resolverWaitersMQTT(sessao);
                return;
            }

            console.log(`MQTT ligado: ${impressora.nome} (${impressora.ip})`);

            if (sessao.serial) {
                pedirEstadoCompletoMQTT(sessao);
            }
        });
    });

    client.on('message', async (topic, buffer) => {
        try {
            const texto = buffer.toString();
            const payload = JSON.parse(texto);

            const partes = topic.split('/');
            const serialDetectado = partes[1] || '';

            if (serialDetectado && !sessao.serial) {
                sessao.serial = serialDetectado;

                if (typeof sessao.dbRun === 'function') {
                    await sessao.dbRun(
                        `
                        UPDATE impressoras
                        SET serial_number = ?,
                            atualizado_em = CURRENT_TIMESTAMP
                        WHERE id = ?
                        `,
                        [serialDetectado, impressora.id]
                    );
                }

                setTimeout(() => {
                    pedirEstadoCompletoMQTT(sessao);
                }, 300);
            }

            sessao.ultimoPayload = payload;
            sessao.ultimaMensagemEm = new Date().toISOString();

            const estado = extrairEstadoBambu(payload);

            if (estado) {
                sessao.estado = estado;

                if (typeof sessao.dbRun === 'function') {
                    await sessao.dbRun(
                        `
                        UPDATE impressoras
                        SET estado = ?,
                            ultimo_estado_json = ?,
                            ultima_leitura_em = CURRENT_TIMESTAMP,
                            atualizado_em = CURRENT_TIMESTAMP
                        WHERE id = ?
                        `,
                        [
                            estado.estado || 'Online',
                            JSON.stringify(estado),
                            impressora.id
                        ]
                    );
                }
            }

            resolverWaitersMQTT(sessao);

        } catch (err) {
            sessao.erro = err.message;
            resolverWaitersMQTT(sessao);
            console.warn('Erro ao processar mensagem MQTT:', err.message);
        }
    });

    client.on('error', err => {
        sessao.erro = err.message;
        sessao.conectado = false;
        resolverWaitersMQTT(sessao);
    });

    client.on('close', () => {
        sessao.conectado = false;
    });

    return sessao;
}

function esperarMQTT(sessao, timeoutMs = TIMEOUT_STATUS_MS) {
    return new Promise(resolve => {
        if (sessao.estado || sessao.erro) {
            resolve(sessao);
            return;
        }

        const timer = setTimeout(() => {
            resolve(sessao);
        }, timeoutMs);

        sessao.waiters.push(s => {
            clearTimeout(timer);
            resolve(s);
        });
    });
}

function resolverWaitersMQTT(sessao) {
    const waiters = sessao.waiters.splice(0);

    waiters.forEach(resolve => {
        resolve(sessao);
    });
}

function pedirEstadoCompletoMQTT(sessao) {
    if (!sessao?.client || !sessao.serial) return;

    const topic = `device/${sessao.serial}/request`;

    const payload = {
        pushing: {
            sequence_id: gerarSequenceId(),
            command: 'pushall'
        }
    };

    sessao.client.publish(topic, JSON.stringify(payload), { qos: 0 });
}

function fecharSessoesMQTT() {
    for (const sessao of mqttSessoes.values()) {
        if (sessao.client) {
            try {
                sessao.client.end(true);
            } catch {
                // Ignorar
            }
        }
    }

    mqttSessoes.clear();
}

function gerarSequenceId() {
    return String(Date.now());
}

// =====================================================
// EXTRAIR ESTADO BAMBU
// =====================================================

function extrairEstadoBambu(payload) {
    const print = payload?.print || payload?.mc_print || null;

    if (!print || typeof print !== 'object') {
        return null;
    }

    const estadoBruto = String(
        print.gcode_state ||
        print.print_status ||
        print.stg_cur ||
        print.mc_print_stage ||
        print.stage ||
        ''
    ).toUpperCase();

    const progresso = primeiroNumeroValido(
        print.mc_percent,
        print.progress,
        print.print_percent,
        print.percent,
        print.gcode_start_time_percent
    );

    const temperaturaBico = primeiroNumeroValido(
        print.nozzle_temper,
        print.nozzle_temp,
        print.hotend_temper,
        print.hotend_temp,
        print.nozzle_temperature,
        print.nozzle_temp_current
    );

    const temperaturaBicoAlvo = primeiroNumeroValido(
        print.nozzle_target_temper,
        print.nozzle_target_temp,
        print.target_nozzle_temper,
        print.target_nozzle_temp,
        print.nozzle_set_temper,
        print.hotend_target_temper,
        print.hotend_target_temp,
        print.nozzle_temperature_target
    );

    const temperaturaMesa = primeiroNumeroValido(
        print.bed_temper,
        print.bed_temp,
        print.bed_temperature,
        print.bed_temp_current
    );

    const temperaturaMesaAlvo = primeiroNumeroValido(
        print.bed_target_temper,
        print.bed_target_temp,
        print.target_bed_temper,
        print.target_bed_temp,
        print.bed_set_temper,
        print.bed_temperature_target
    );

    const temperaturaCamara = primeiroNumeroValido(
        print.chamber_temper,
        print.chamber_temp,
        print.chamber_temperature,
        print.enclosure_temper,
        print.enclosure_temp
    );

    const temperaturaCamaraAlvo = primeiroNumeroValido(
        print.chamber_target_temper,
        print.chamber_target_temp,
        print.target_chamber_temper,
        print.target_chamber_temp,
        print.enclosure_target_temper,
        print.enclosure_target_temp
    );

    const tempoRestanteMinutos = primeiroNumeroValido(
        print.mc_remaining_time,
        print.remaining_time,
        print.remaining_time_min,
        print.print_remaining_time
    );

    const camadaActual = primeiroNumeroValido(
        print.layer_num,
        print.layer_current,
        print.current_layer,
        print.cur_layer
    );

    const totalCamadas = primeiroNumeroValido(
        print.total_layer_num,
        print.layer_total,
        print.total_layers,
        print.layer_count
    );

    let alturaCamada = primeiroNumeroValido(
        print.layer_height,
        print.layer_thickness,
        print.print_layer_height,
        print.slice_height,
        print.gcode_layer_height
    );

    const alturaActualDirecta = primeiroNumeroValido(
        print.layer_z,
        print.current_z,
        print.z_height,
        print.z_pos,
        print.cur_z,
        print.print_z
    );

    const alturaTotalDirecta = primeiroNumeroValido(
        print.model_height,
        print.object_height,
        print.total_height,
        print.print_height,
        print.height
    );

    if (
        alturaCamada === null &&
        alturaTotalDirecta !== null &&
        totalCamadas !== null &&
        totalCamadas > 0
    ) {
        alturaCamada = alturaTotalDirecta / totalCamadas;
    }

    const alturaActualCalculada =
        alturaActualDirecta !== null
            ? alturaActualDirecta
            : calcularAlturaPorCamadas(camadaActual, alturaCamada);

    const alturaTotalCalculada =
        alturaTotalDirecta !== null
            ? alturaTotalDirecta
            : calcularAlturaPorCamadas(totalCamadas, alturaCamada);

    const ventoinhas = extrairVentoinhas(print);
    const ams = extrairAMS(print);
    const alertas = extrairAlertasBambu(print, payload);

    const ficheiroActual =
        print.subtask_name ||
        print.gcode_file ||
        print.project_name ||
        print.file ||
        print.filename ||
        print.gcode_name ||
        '';

    const faseImpressao =
        print.mc_print_stage ||
        print.stg_cur ||
        print.print_stage ||
        print.stage ||
        '';

    return {
        ligado: true,

        estado: mapearEstadoBambu(estadoBruto),
        estado_bruto: estadoBruto || '',

        fase_impressao: faseImpressao,
        fase_impressao_texto: mapearFaseImpressao(faseImpressao),

        progresso,

        temperatura_bico: arredondarNumero(temperaturaBico, 1),
        temperatura_bico_alvo: arredondarNumero(temperaturaBicoAlvo, 1),

        temperatura_mesa: arredondarNumero(temperaturaMesa, 1),
        temperatura_mesa_alvo: arredondarNumero(temperaturaMesaAlvo, 1),

        temperatura_camara: arredondarNumero(temperaturaCamara, 1),
        temperatura_camara_alvo: arredondarNumero(temperaturaCamaraAlvo, 1),

        tempo_restante_minutos: tempoRestanteMinutos,

        ficheiro_actual: ficheiroActual,

        camada_actual: camadaActual,
        total_camadas: totalCamadas,

        altura_camada: arredondarNumero(alturaCamada, 3),
        altura_actual_mm: arredondarNumero(alturaActualCalculada, 2),
        altura_total_mm: arredondarNumero(alturaTotalCalculada, 2),

        ventoinha_peca: ventoinhas.peca.texto,
        ventoinha_peca_valor: ventoinhas.peca.valor,
        ventoinha_peca_percentagem: ventoinhas.peca.percentagem,

        ventoinha_auxiliar: ventoinhas.auxiliar.texto,
        ventoinha_auxiliar_valor: ventoinhas.auxiliar.valor,
        ventoinha_auxiliar_percentagem: ventoinhas.auxiliar.percentagem,

        ventoinha_camara: ventoinhas.camara.texto,
        ventoinha_camara_valor: ventoinhas.camara.valor,
        ventoinha_camara_percentagem: ventoinhas.camara.percentagem,

        ventoinha_hotend: ventoinhas.hotend.texto,
        ventoinha_hotend_valor: ventoinhas.hotend.valor,
        ventoinha_hotend_percentagem: ventoinhas.hotend.percentagem,

        ventoinhas,

        ams_presente: ams.presente,
        ams_estado: ams.estado,
        ams_estado_bruto: ams.estado_bruto,
        ams_ativo_id: ams.ams_ativo_id,
        ams_bandeja_ativa_id: ams.bandeja_ativa_id,
        ams_cor_ativa: ams.cor_ativa,
        ams_material_ativo: ams.material_ativo,
        ams_bobine_ativa: ams.bobine_ativa,
        ams_unidades: ams.unidades,
        ams_bandejas: ams.bandejas,
        ams_erros: ams.erros,

        alertas,
        tem_alertas: alertas.length > 0,
        alerta_principal: alertas[0] || null,

        raw_print_keys: Object.keys(print),
        raw_ams_keys: print.ams && typeof print.ams === 'object'
            ? Object.keys(print.ams)
            : [],

        atualizado_em: new Date().toISOString()
    };
}

// =====================================================
// ALERTAS / FALHAS
// =====================================================

function extrairAlertasBambu(print, payload) {
    const alertas = [];

    adicionarAlertaSeValor(alertas, {
        origem: 'print_error',
        codigo: print.print_error,
        mensagem: 'Erro de impressão detectado.',
        severidade: 'erro'
    });

    adicionarAlertaSeValor(alertas, {
        origem: 'fail_reason',
        codigo: print.fail_reason,
        mensagem: 'Motivo de falha detectado.',
        severidade: 'erro'
    });

    adicionarAlertaSeValor(alertas, {
        origem: 'mc_print_error_code',
        codigo: print.mc_print_error_code,
        mensagem: 'Código de erro da impressora detectado.',
        severidade: 'erro'
    });

    adicionarAlertaSeValor(alertas, {
        origem: 'print_error_code',
        codigo: print.print_error_code,
        mensagem: 'Código de erro de impressão detectado.',
        severidade: 'erro'
    });

    adicionarAlertaSeValor(alertas, {
        origem: 'nozzle_blob_detected',
        codigo: print.nozzle_blob_detected,
        mensagem: 'Possível acumulação de material no bico.',
        severidade: 'aviso'
    });

    adicionarAlertaSeValor(alertas, {
        origem: 'spaghetti_detector',
        codigo: print.spaghetti_detector,
        mensagem: 'Possível falha tipo spaghetti detectada.',
        severidade: 'aviso'
    });

    adicionarAlertaSeValor(alertas, {
        origem: 'print_gcode_action',
        codigo: print.print_gcode_action,
        mensagem: 'Acção especial detectada no G-code.',
        severidade: 'info'
    });

    const hms = normalizarListaHMS(
        print.hms ||
        payload?.hms ||
        payload?.print?.hms
    );

    hms.forEach(item => {
        alertas.push({
            origem: 'hms',
            severidade: determinarSeveridadeHMS(item),
            codigo: item.codigo,
            mensagem: item.mensagem,
            detalhe: item.detalhe,
            raw: item.raw
        });
    });

    const ams = extrairAMS(print);

    ams.erros.forEach(erro => {
        alertas.push({
            origem: 'ams',
            severidade: erro.severidade || 'aviso',
            codigo: erro.codigo || '',
            mensagem: erro.mensagem || 'Alerta do AMS.',
            detalhe: erro.detalhe || '',
            raw: erro.raw || erro
        });
    });

    return removerAlertasDuplicados(alertas);
}

function adicionarAlertaSeValor(alertas, dados) {
    const valor = dados.codigo;

    if (valor === null || valor === undefined || valor === '') return;

    const texto = String(valor).trim();

    if (!texto) return;
    if (texto === '0') return;
    if (texto.toLowerCase() === 'none') return;
    if (texto.toLowerCase() === 'normal') return;
    if (texto.toLowerCase() === 'false') return;

    alertas.push({
        origem: dados.origem,
        severidade: dados.severidade || 'aviso',
        codigo: texto,
        mensagem: dados.mensagem || 'Alerta detectado.',
        detalhe: '',
        raw: valor
    });
}

function normalizarListaHMS(valor) {
    if (!valor) return [];

    let lista = [];

    if (Array.isArray(valor)) {
        lista = valor;
    } else if (typeof valor === 'object') {
        if (Array.isArray(valor.hms)) {
            lista = valor.hms;
        } else if (Array.isArray(valor.errors)) {
            lista = valor.errors;
        } else {
            lista = Object.values(valor);
        }
    } else if (typeof valor === 'string') {
        try {
            const convertido = JSON.parse(valor);
            return normalizarListaHMS(convertido);
        } catch {
            return [{
                codigo: valor,
                mensagem: valor,
                detalhe: '',
                raw: valor
            }];
        }
    }

    return lista
        .map(item => {
            if (!item) return null;

            if (typeof item === 'string' || typeof item === 'number') {
                return {
                    codigo: String(item),
                    mensagem: `Código HMS ${item}`,
                    detalhe: '',
                    raw: item
                };
            }

            const codigo =
                item.code ||
                item.err_code ||
                item.error_code ||
                item.id ||
                item.hms_code ||
                '';

            const mensagem =
                item.msg ||
                item.message ||
                item.text ||
                item.title ||
                item.description ||
                (codigo ? `Código HMS ${codigo}` : 'Alerta HMS detectado');

            const detalhe =
                item.attr ||
                item.detail ||
                item.details ||
                item.extra ||
                '';

            return {
                codigo: String(codigo || ''),
                mensagem: String(mensagem || ''),
                detalhe: typeof detalhe === 'string' ? detalhe : JSON.stringify(detalhe),
                raw: item
            };
        })
        .filter(Boolean)
        .filter(item => {
            if (!item.codigo && !item.mensagem) return false;
            if (item.codigo === '0') return false;
            return true;
        });
}

function determinarSeveridadeHMS(item) {
    const texto = `${item.codigo || ''} ${item.mensagem || ''} ${item.detalhe || ''}`.toLowerCase();

    if (
        texto.includes('error') ||
        texto.includes('erro') ||
        texto.includes('failed') ||
        texto.includes('falha') ||
        texto.includes('critical')
    ) {
        return 'erro';
    }

    if (
        texto.includes('warn') ||
        texto.includes('aviso') ||
        texto.includes('caution') ||
        texto.includes('attention')
    ) {
        return 'aviso';
    }

    return 'info';
}

function removerAlertasDuplicados(alertas) {
    const mapa = new Map();

    alertas.forEach(alerta => {
        const chave = [
            alerta.origem || '',
            alerta.codigo || '',
            alerta.mensagem || ''
        ].join('|');

        if (!mapa.has(chave)) {
            mapa.set(chave, alerta);
        }
    });

    return [...mapa.values()];
}

// =====================================================
// AMS
// =====================================================

function extrairAMS(print) {
    const amsRaw = print.ams || print.ams_status || null;

    const resultado = {
        presente: false,
        estado: 'Sem AMS',
        estado_bruto: '',
        ams_ativo_id: null,
        bandeja_ativa_id: null,
        cor_ativa: '',
        material_ativo: '',
        bobine_ativa: null,
        unidades: [],
        bandejas: [],
        erros: []
    };

    if (!amsRaw || typeof amsRaw !== 'object') {
        const virtualTray = extrairBandejaVirtual(print);

        if (virtualTray) {
            resultado.presente = false;
            resultado.estado = 'Bandeja externa';
            resultado.bandejas = [virtualTray];
            resultado.bobine_ativa = virtualTray;
            resultado.cor_ativa = virtualTray.cor_hex || '';
            resultado.material_ativo = virtualTray.material || '';
        }

        return resultado;
    }

    resultado.presente = true;

    resultado.estado_bruto = String(
        amsRaw.ams_status ||
        amsRaw.status ||
        amsRaw.state ||
        ''
    );

    resultado.estado = mapearEstadoAMS(resultado.estado_bruto);

    resultado.ams_ativo_id = primeiroValorValido(
        amsRaw.ams_id,
        amsRaw.ams_now,
        amsRaw.active_ams,
        amsRaw.active_ams_id,
        print.ams_id,
        print.ams_now
    );

    resultado.bandeja_ativa_id = primeiroValorValido(
        amsRaw.tray_id,
        amsRaw.tray_now,
        amsRaw.active_tray,
        amsRaw.active_tray_id,
        print.tray_id,
        print.tray_now,
        print.ams_tray_now
    );

    const listaAMS = Array.isArray(amsRaw.ams)
        ? amsRaw.ams
        : Array.isArray(amsRaw.units)
            ? amsRaw.units
            : [];

    resultado.unidades = listaAMS.map((unidade, index) => {
        const unidadeId = primeiroValorValido(
            unidade.id,
            unidade.ams_id,
            unidade.unit_id,
            index
        );

        const bandejasRaw = Array.isArray(unidade.tray)
            ? unidade.tray
            : Array.isArray(unidade.trays)
                ? unidade.trays
                : [];

        const bandejas = bandejasRaw.map((tray, trayIndex) => {
            return normalizarBandejaAMS({
                tray,
                trayIndex,
                unidadeId,
                amsAtivoId: resultado.ams_ativo_id,
                bandejaAtivaId: resultado.bandeja_ativa_id
            });
        });

        return {
            id: String(unidadeId),
            nome: unidade.name || `AMS ${unidadeId}`,
            estado: mapearEstadoAMS(unidade.status || unidade.state || ''),
            humidade: primeiroNumeroValido(unidade.humidity, unidade.humidity_raw),
            temperatura: primeiroNumeroValido(unidade.temp, unidade.temperature),
            bandejas
        };
    });

    resultado.bandejas = resultado.unidades.flatMap(unidade => unidade.bandejas);

    const bandejaAtiva = encontrarBandejaAtiva(
        resultado.bandejas,
        resultado.ams_ativo_id,
        resultado.bandeja_ativa_id
    );

    if (bandejaAtiva) {
        resultado.bobine_ativa = bandejaAtiva;
        resultado.cor_ativa = bandejaAtiva.cor_hex || '';
        resultado.material_ativo = bandejaAtiva.material || '';
    }

    resultado.erros = extrairErrosAMS(amsRaw, resultado.bandejas);

    return resultado;
}

function normalizarBandejaAMS({
    tray,
    trayIndex,
    unidadeId,
    amsAtivoId,
    bandejaAtivaId
}) {
    const id = primeiroValorValido(
        tray.id,
        tray.tray_id,
        tray.slot_id,
        trayIndex
    );

    const material = String(
        tray.tray_type ||
        tray.type ||
        tray.material ||
        tray.filament_type ||
        ''
    ).trim();

    const corHex = normalizarCorHex(
        tray.tray_color ||
        tray.color ||
        tray.filament_colour ||
        tray.filament_color ||
        ''
    );

    const nome = String(
        tray.tray_info_idx ||
        tray.name ||
        tray.tag_uid ||
        tray.filament_name ||
        ''
    ).trim();

    const restante = primeiroNumeroValido(
        tray.remaining,
        tray.remain,
        tray.percent,
        tray.filament_remaining,
        tray.tray_remaining
    );

    const estadoBruto = String(
        tray.tray_sub_brands ||
        tray.status ||
        tray.state ||
        ''
    );

    const ativa =
        compararId(unidadeId, amsAtivoId) &&
        compararId(id, bandejaAtivaId);

    return {
        ams_id: String(unidadeId),
        id: String(id),
        slot: String(id),
        nome,
        material,
        marca: String(tray.tray_sub_brands || tray.brand || '').trim(),
        cor_hex: corHex,
        cor_css: corHex ? `#${corHex}` : '',
        restante_percentagem: restante,
        temperatura_minima: primeiroNumeroValido(tray.nozzle_temp_min, tray.temp_min),
        temperatura_maxima: primeiroNumeroValido(tray.nozzle_temp_max, tray.temp_max),
        diametro: primeiroNumeroValido(tray.tray_diameter, tray.diameter),
        estado_bruto: estadoBruto,
        estado: mapearEstadoBandejaAMS(estadoBruto, material, corHex),
        vazia: !material && !corHex,
        ativa,
        raw: tray
    };
}

function extrairBandejaVirtual(print) {
    const vt = print.vt_tray || print.virtual_tray || null;

    if (!vt || typeof vt !== 'object') return null;

    const material = String(
        vt.tray_type ||
        vt.type ||
        vt.material ||
        ''
    ).trim();

    const corHex = normalizarCorHex(
        vt.tray_color ||
        vt.color ||
        ''
    );

    if (!material && !corHex) return null;

    return {
        ams_id: 'externo',
        id: 'externo',
        slot: 'externo',
        nome: vt.tray_info_idx || 'Bobine externa',
        material,
        marca: vt.tray_sub_brands || '',
        cor_hex: corHex,
        cor_css: corHex ? `#${corHex}` : '',
        restante_percentagem: primeiroNumeroValido(vt.remaining, vt.remain),
        temperatura_minima: primeiroNumeroValido(vt.nozzle_temp_min, vt.temp_min),
        temperatura_maxima: primeiroNumeroValido(vt.nozzle_temp_max, vt.temp_max),
        diametro: primeiroNumeroValido(vt.tray_diameter, vt.diameter),
        estado_bruto: '',
        estado: 'Disponível',
        vazia: false,
        ativa: true,
        raw: vt
    };
}

function encontrarBandejaAtiva(bandejas, amsAtivoId, bandejaAtivaId) {
    if (!Array.isArray(bandejas) || !bandejas.length) return null;

    const ativa = bandejas.find(b => b.ativa);
    if (ativa) return ativa;

    if (bandejaAtivaId !== null && bandejaAtivaId !== undefined) {
        const porTray = bandejas.find(b => compararId(b.id, bandejaAtivaId));
        if (porTray) return porTray;
    }

    return bandejas.find(b => !b.vazia) || null;
}

function extrairErrosAMS(amsRaw, bandejas) {
    const erros = [];

    adicionarAlertaSeValor(erros, {
        origem: 'ams_status',
        codigo: amsRaw.ams_status,
        mensagem: 'Estado anormal do AMS.',
        severidade: 'aviso'
    });

    adicionarAlertaSeValor(erros, {
        origem: 'ams_error',
        codigo: amsRaw.error,
        mensagem: 'Erro do AMS detectado.',
        severidade: 'aviso'
    });

    adicionarAlertaSeValor(erros, {
        origem: 'ams_error_code',
        codigo: amsRaw.error_code,
        mensagem: 'Código de erro do AMS detectado.',
        severidade: 'aviso'
    });

    bandejas.forEach(bandeja => {
        const texto = `${bandeja.estado_bruto || ''}`.toLowerCase();

        if (
            texto.includes('error') ||
            texto.includes('jam') ||
            texto.includes('empty') ||
            texto.includes('falt') ||
            texto.includes('erro')
        ) {
            erros.push({
                origem: 'ams_bandeja',
                severidade: 'aviso',
                codigo: bandeja.estado_bruto,
                mensagem: `Alerta na bandeja ${bandeja.id} do AMS ${bandeja.ams_id}.`,
                detalhe: `${bandeja.material || ''} ${bandeja.cor_hex || ''}`.trim(),
                raw: bandeja.raw
            });
        }
    });

    return removerAlertasDuplicados(erros);
}

function mapearEstadoAMS(estado) {
    const e = String(estado || '').toLowerCase();

    if (!e) return 'Disponível';
    if (e === '0') return 'Disponível';
    if (e.includes('idle')) return 'Disponível';
    if (e.includes('busy')) return 'Em uso';
    if (e.includes('load')) return 'A carregar filamento';
    if (e.includes('unload')) return 'A descarregar filamento';
    if (e.includes('error')) return 'Erro';
    if (e.includes('jam')) return 'Filamento preso';

    return String(estado);
}

function mapearEstadoBandejaAMS(estado, material, corHex) {
    const e = String(estado || '').toLowerCase();

    if (!material && !corHex) return 'Vazia';
    if (!e) return 'Disponível';
    if (e.includes('error')) return 'Erro';
    if (e.includes('empty')) return 'Vazia';
    if (e.includes('jam')) return 'Filamento preso';

    return 'Disponível';
}

function normalizarCorHex(cor) {
    if (cor === null || cor === undefined) return '';

    let valor = String(cor).trim();

    if (!valor) return '';

    valor = valor.replace(/^#/, '');

    if (/^[0-9a-fA-F]{6}$/.test(valor)) {
        return valor.toUpperCase();
    }

    if (/^[0-9a-fA-F]{8}$/.test(valor)) {
        return valor.substring(0, 6).toUpperCase();
    }

    return '';
}

// =====================================================
// VENTOINHAS
// =====================================================

function extrairVentoinhas(print) {
    const peca = obterValorPorChaves(print, [
        'cooling_fan_speed',
        'part_fan_speed',
        'part_cooling_fan_speed',
        'fan_speed',
        'fan_gear'
    ]);

    const auxiliar = obterValorPorChaves(print, [
        'big_fan1_speed',
        'aux_fan_speed',
        'auxiliary_fan_speed'
    ]);

    const camara = obterValorPorChaves(print, [
        'big_fan2_speed',
        'chamber_fan_speed',
        'enclosure_fan_speed',
        'filter_fan_speed'
    ]);

    const hotend = obterValorPorChaves(print, [
        'heatbreak_fan_speed',
        'hotend_fan_speed',
        'nozzle_fan_speed'
    ]);

    return {
        peca: criarEstadoVentoinha(peca.valor, peca.chave),
        auxiliar: criarEstadoVentoinha(auxiliar.valor, auxiliar.chave),
        camara: criarEstadoVentoinha(camara.valor, camara.chave),
        hotend: criarEstadoVentoinha(hotend.valor, hotend.chave)
    };
}

function criarVentoinhasVazias() {
    return {
        peca: { texto: '--', valor: null, percentagem: null, chave: '' },
        auxiliar: { texto: '--', valor: null, percentagem: null, chave: '' },
        camara: { texto: '--', valor: null, percentagem: null, chave: '' },
        hotend: { texto: '--', valor: null, percentagem: null, chave: '' }
    };
}

function obterValorPorChaves(obj, chaves) {
    for (const chave of chaves) {
        if (
            obj[chave] !== null &&
            obj[chave] !== undefined &&
            obj[chave] !== ''
        ) {
            return {
                chave,
                valor: obj[chave]
            };
        }
    }

    return {
        chave: '',
        valor: null
    };
}

function criarEstadoVentoinha(valorOriginal, chave = '') {
    if (valorOriginal === null || valorOriginal === undefined || valorOriginal === '') {
        return {
            valor: null,
            percentagem: null,
            texto: '--',
            chave
        };
    }

    const bruto = String(valorOriginal).trim();

    if (!bruto) {
        return {
            valor: null,
            percentagem: null,
            texto: '--',
            chave
        };
    }

    let numero = Number(bruto.replace('%', ''));

    if (!Number.isFinite(numero)) {
        return {
            valor: bruto,
            percentagem: null,
            texto: bruto,
            chave
        };
    }

    let percentagem = numero;

    if (bruto.includes('%')) {
        percentagem = numero;
    } else if (String(chave).toLowerCase().includes('gear') && numero >= 0 && numero <= 15) {
        percentagem = (numero / 15) * 100;
    } else if (numero >= 0 && numero <= 1) {
        percentagem = numero * 100;
    } else if (numero >= 0 && numero <= 100) {
        percentagem = numero;
    } else if (numero > 100 && numero <= 255) {
        percentagem = (numero / 255) * 100;
    } else {
        percentagem = numero;
    }

    percentagem = Math.max(0, Math.min(100, percentagem));

    return {
        valor: numero,
        percentagem: Math.round(percentagem),
        texto: `${Math.round(percentagem)}%`,
        chave
    };
}

// =====================================================
// ESTADOS
// =====================================================

function mapearEstadoBambu(estadoBruto) {
    const e = String(estadoBruto || '').toUpperCase();

    if (!e) return 'Online';

    if (e.includes('RUNNING')) return 'A imprimir';
    if (e.includes('PRINTING')) return 'A imprimir';
    if (e.includes('PAUSE')) return 'Em pausa';
    if (e.includes('FINISH')) return 'Concluída';
    if (e.includes('COMPLETED')) return 'Concluída';
    if (e.includes('FAILED')) return 'Erro';
    if (e.includes('ERROR')) return 'Erro';
    if (e.includes('IDLE')) return 'Online';
    if (e.includes('PREPARE')) return 'A preparar';
    if (e.includes('SLICING')) return 'A preparar';
    if (e.includes('HEATING')) return 'A aquecer';
    if (e.includes('CALIBRATING')) return 'A calibrar';

    return e;
}

function mapearFaseImpressao(fase) {
    const f = String(fase || '').toLowerCase();

    const mapa = {
        '-1': 'Desconhecida',
        '0': 'Inicialização',
        '1': 'Auto-teste',
        '2': 'Aquecimento',
        '3': 'Nivelamento da mesa',
        '4': 'Calibração',
        '5': 'A imprimir',
        '6': 'Troca de filamento',
        '7': 'Pausa',
        '8': 'Finalização',
        '9': 'Concluída'
    };

    if (mapa[f]) return mapa[f];

    if (!f) return '';

    if (f.includes('heat')) return 'A aquecer';
    if (f.includes('level')) return 'Nivelamento da mesa';
    if (f.includes('calib')) return 'Calibração';
    if (f.includes('print')) return 'A imprimir';
    if (f.includes('finish')) return 'Finalização';

    return String(fase);
}

// =====================================================
// HELPERS
// =====================================================

function primeiroNumeroValido(...valores) {
    for (const valor of valores) {
        if (valor === null || valor === undefined || valor === '') continue;

        const n = Number(valor);

        if (Number.isFinite(n)) {
            return n;
        }
    }

    return null;
}

function primeiroValorValido(...valores) {
    for (const valor of valores) {
        if (valor === null || valor === undefined || valor === '') continue;
        return valor;
    }

    return null;
}

function arredondarNumero(valor, casas = 2) {
    if (valor === null || valor === undefined || valor === '') return null;

    const numero = Number(valor);

    if (!Number.isFinite(numero)) return null;

    const factor = Math.pow(10, casas);

    return Math.round(numero * factor) / factor;
}

function calcularAlturaPorCamadas(camada, alturaCamada) {
    const c = Number(camada);
    const h = Number(alturaCamada);

    if (!Number.isFinite(c) || !Number.isFinite(h)) return null;
    if (c <= 0 || h <= 0) return null;

    return c * h;
}

function compararId(a, b) {
    if (a === null || a === undefined || b === null || b === undefined) {
        return false;
    }

    return String(a) === String(b);
}

function safeJsonLocal(valor, fallback) {
    try {
        return JSON.parse(valor || '');
    } catch {
        return fallback;
    }
}

// =====================================================
// EXPORTS
// =====================================================

module.exports = {
    criarHandlerStatusImpressora,

    obterSessaoMQTT,
    esperarMQTT,
    pedirEstadoCompletoMQTT,
    fecharSessoesMQTT,

    extrairEstadoBambu,
    extrairAlertasBambu,
    extrairAMS,
    extrairVentoinhas,

    mapearEstadoBambu,
    mapearFaseImpressao,
    mapearEstadoAMS,

    primeiroNumeroValido,
    primeiroValorValido,
    arredondarNumero,
    calcularAlturaPorCamadas,
    criarEstadoVentoinha
};