// =====================================================
// 3D MANAGER - IMPRESSORAS.JS
// Bambu Lab: estado MQTT, câmara, ficheiros remotos e timelapses
// =====================================================

'use strict';

// =====================================================
// ESTADO DA PÁGINA
// =====================================================

let impressorasCache = [];
let impressoraSeleccionada = null;
let statusInterval = null;
let confirmCallback = null;
let ultimoStatusRecebido = null;

// =====================================================
// INICIALIZAÇÃO
// =====================================================

document.addEventListener('DOMContentLoaded', () => {
    iniciarPaginaImpressoras();
});

function iniciarPaginaImpressoras() {
    removerBotaoPararDaInterface();
    removerBlocosNaoUsados();

    prepararResumoAvancado();
    criarBarraProgressoSeNaoExistir();

    configurarBotoesGlobais();
    configurarModalImpressora();
    configurarModalConfirmacao();
    configurarFormularioImpressora();
    configurarFormularioUploadLocal();
    configurarComandos();

    carregarImpressoras();
}

// =====================================================
// RESUMO AVANÇADO
// =====================================================

function prepararResumoAvancado() {
    prepararCartaoProgresso();
    prepararCartaoTemperaturaBico();
    prepararCartaoTemperaturaMesa();
    prepararCartaoTemperaturaCamara();

    criarCartaoCamadasSeNaoExistir();
    criarCartaoAlturaSeNaoExistir();
    criarCartaoVentoinhasSeNaoExistir();
    criarCartaoAMSSeNaoExistir();
    criarCartaoAlertasSeNaoExistir();
}

function prepararCartaoProgresso() {
    const progresso = document.getElementById('liveProgresso');

    if (!progresso) return;

    const card = progresso.closest('.info-item');

    if (!card) return;

    card.classList.add('progress-info-item');

    if (!document.getElementById('liveTempoRestante')) {
        progresso.insertAdjacentHTML('afterend', `
            <small id="liveTempoRestante" class="live-progress-time">
                Falta: --
            </small>
        `);
    }

    if (!document.getElementById('liveProgressBar')) {
        card.insertAdjacentHTML('beforeend', `
            <div class="live-progress-shell">
                <div class="live-progress-glow"></div>

                <div class="live-progress-track">
                    <div id="liveProgressBar" class="live-progress-bar"></div>
                </div>
            </div>
        `);
    }

    if (!document.getElementById('liveHoraFim')) {
        card.insertAdjacentHTML('beforeend', `
            <span class="live-progress-end-label">
                Conclusão estimada
            </span>

            <strong id="liveHoraFim" class="live-progress-end">
                --
            </strong>
        `);
    }
}

function prepararCartaoTemperaturaBico() {
    const bico = document.getElementById('liveBico');

    if (!bico) return;

    const card = bico.closest('.info-item');

    if (!card) return;

    card.classList.add('temperature-info-item');

    if (document.getElementById('liveBicoAtual') && document.getElementById('liveBicoAlvo')) return;

    card.innerHTML = `
        <span>Bico</span>

        <strong id="liveBico" class="live-main-readout">--</strong>

        <div class="live-mini-grid">
            <div class="live-mini">
                <span>Actual</span>
                <strong id="liveBicoAtual">--</strong>
            </div>

            <div class="live-mini">
                <span>Esperado</span>
                <strong id="liveBicoAlvo">--</strong>
            </div>
        </div>
    `;
}

function prepararCartaoTemperaturaMesa() {
    const mesa = document.getElementById('liveMesa');

    if (!mesa) return;

    const card = mesa.closest('.info-item');

    if (!card) return;

    card.classList.add('temperature-info-item');

    if (document.getElementById('liveMesaAtual') && document.getElementById('liveMesaAlvo')) return;

    card.innerHTML = `
        <span>Mesa</span>

        <strong id="liveMesa" class="live-main-readout">--</strong>

        <div class="live-mini-grid">
            <div class="live-mini">
                <span>Actual</span>
                <strong id="liveMesaAtual">--</strong>
            </div>

            <div class="live-mini">
                <span>Esperado</span>
                <strong id="liveMesaAlvo">--</strong>
            </div>
        </div>
    `;
}

function prepararCartaoTemperaturaCamara() {
    const camara = document.getElementById('liveCamara');

    if (!camara) return;

    const card = camara.closest('.info-item');

    if (!card) return;

    card.classList.add('temperature-info-item');

    if (document.getElementById('liveCamaraAtual') && document.getElementById('liveCamaraAlvo')) return;

    card.innerHTML = `
        <span>Câmara</span>

        <strong id="liveCamara" class="live-main-readout">--</strong>

        <div class="live-mini-grid">
            <div class="live-mini">
                <span>Actual</span>
                <strong id="liveCamaraAtual">--</strong>
            </div>

            <div class="live-mini">
                <span>Esperado</span>
                <strong id="liveCamaraAlvo">--</strong>
            </div>
        </div>
    `;
}

function criarCartaoCamadasSeNaoExistir() {
    if (document.getElementById('liveCamadas')) return;

    const liveGrid = document.querySelector('#printerDetailContent .printer-live-grid');
    const ficheiroCard = document.getElementById('liveFicheiro')?.closest('.info-item');

    if (!liveGrid) return;

    const card = document.createElement('article');
    card.className = 'info-item layer-info-item';

    card.innerHTML = `
        <span>Camadas</span>

        <strong id="liveCamadas">-- / --</strong>

        <div class="status-list">
            <div class="status-line">
                <span>Altura camada</span>
                <strong id="liveAlturaCamada">--</strong>
            </div>
        </div>
    `;

    if (ficheiroCard) {
        liveGrid.insertBefore(card, ficheiroCard);
    } else {
        liveGrid.appendChild(card);
    }
}

function criarCartaoAlturaSeNaoExistir() {
    if (document.getElementById('liveAlturaActual') || document.getElementById('liveAlturaAtual')) return;

    const liveGrid = document.querySelector('#printerDetailContent .printer-live-grid');
    const ficheiroCard = document.getElementById('liveFicheiro')?.closest('.info-item');

    if (!liveGrid) return;

    const card = document.createElement('article');
    card.className = 'info-item height-info-item';

    card.innerHTML = `
        <span>Altura da peça</span>

        <strong id="liveAlturaActual">--</strong>

        <div class="status-list">
            <div class="status-line">
                <span>Total</span>
                <strong id="liveAlturaTotal">--</strong>
            </div>
        </div>
    `;

    if (ficheiroCard) {
        liveGrid.insertBefore(card, ficheiroCard);
    } else {
        liveGrid.appendChild(card);
    }
}

function criarCartaoVentoinhasSeNaoExistir() {
    if (document.getElementById('liveVentoinhasResumo')) return;

    const liveGrid = document.querySelector('#printerDetailContent .printer-live-grid');
    const ficheiroCard = document.getElementById('liveFicheiro')?.closest('.info-item');

    if (!liveGrid) return;

    const card = document.createElement('article');
    card.className = 'info-item wide';

    card.innerHTML = `
        <span>Ventoinhas</span>

        <strong id="liveVentoinhasResumo">--</strong>

        <div class="status-list">
            <div class="status-line">
                <span>Peça</span>
                <strong id="liveVentoinhaPeca">--</strong>
            </div>

            <div class="status-line">
                <span>Auxiliar</span>
                <strong id="liveVentoinhaAuxiliar">--</strong>
            </div>

            <div class="status-line">
                <span>Câmara</span>
                <strong id="liveVentoinhaCamara">--</strong>
            </div>

            <div class="status-line">
                <span>Hotend</span>
                <strong id="liveVentoinhaHotend">--</strong>
            </div>
        </div>
    `;

    if (ficheiroCard) {
        liveGrid.insertBefore(card, ficheiroCard);
    } else {
        liveGrid.appendChild(card);
    }
}

function criarCartaoAMSSeNaoExistir() {
    if (document.getElementById('liveAMS')) return;

    const liveGrid = document.querySelector('#printerDetailContent .printer-live-grid');
    const ficheiroCard = document.getElementById('liveFicheiro')?.closest('.info-item');

    if (!liveGrid) return;

    const card = document.createElement('article');
    card.className = 'info-item wide';

    card.innerHTML = `
        <span>AMS</span>

        <strong id="liveAMS">--</strong>

        <div class="status-list">
            <div class="status-line">
                <span>Bobine activa</span>
                <strong id="liveAMSAtivo">--</strong>
            </div>

            <div class="status-line">
                <span>Material</span>
                <strong id="liveAMSMaterial">--</strong>
            </div>

            <div class="status-line">
                <span>Cor</span>
                <strong id="liveAMSCor">--</strong>
            </div>
        </div>

        <div id="listaAMSBandejas" class="ams-slots">
            <div class="ams-slot">
                <span class="color-dot"></span>
                <span>Sem AMS</span>
            </div>
        </div>
    `;

    if (ficheiroCard) {
        liveGrid.insertBefore(card, ficheiroCard);
    } else {
        liveGrid.appendChild(card);
    }
}

function criarCartaoAlertasSeNaoExistir() {
    if (document.getElementById('liveAlertasResumo')) return;

    const liveGrid = document.querySelector('#printerDetailContent .printer-live-grid');
    const ficheiroCard = document.getElementById('liveFicheiro')?.closest('.info-item');

    if (!liveGrid) return;

    const card = document.createElement('article');
    card.className = 'info-item wide';

    card.innerHTML = `
        <span>Alertas / falhas</span>

        <strong id="liveAlertasResumo">Sem alertas</strong>

        <div id="listaAlertasImpressora" class="alerts-box">
            <div class="alert-line">
                Sem alertas activos.
            </div>
        </div>
    `;

    if (ficheiroCard) {
        liveGrid.insertBefore(card, ficheiroCard);
    } else {
        liveGrid.appendChild(card);
    }
}

// =====================================================
// BOTÕES GLOBAIS
// =====================================================

function configurarBotoesGlobais() {
    const btnNova = document.getElementById('btnNovaImpressora');
    const btnNovaEmpty = document.getElementById('btnNovaImpressoraEmpty');
    const btnRecarregar = document.getElementById('btnRecarregarImpressoras');
    const btnEditar = document.getElementById('btnEditarImpressora');
    const btnApagar = document.getElementById('btnApagarImpressora');
    const btnFullscreen = document.getElementById('btnFullscreenImpressora');
    const btnAbrirCamera = document.getElementById('btnAbrirCameraNovaAba');
    const btnRecarregarCamera = document.getElementById('btnRecarregarCamera');

    if (btnNova && !btnNova.dataset.configurado) {
        btnNova.dataset.configurado = '1';
        btnNova.addEventListener('click', abrirModalNovaImpressora);
    }

    if (btnNovaEmpty && !btnNovaEmpty.dataset.configurado) {
        btnNovaEmpty.dataset.configurado = '1';
        btnNovaEmpty.addEventListener('click', abrirModalNovaImpressora);
    }

    if (btnRecarregar && !btnRecarregar.dataset.configurado) {
        btnRecarregar.dataset.configurado = '1';

        btnRecarregar.addEventListener('click', async () => {
            await carregarImpressoras();

            if (impressoraSeleccionada) {
                await seleccionarImpressora(impressoraSeleccionada.id, {
                    manterCamera: true
                });
            }
        });
    }

    if (btnEditar && !btnEditar.dataset.configurado) {
        btnEditar.dataset.configurado = '1';

        btnEditar.addEventListener('click', () => {
            if (!impressoraSeleccionada) {
                mostrarToastLocal('Selecciona uma impressora primeiro.', 'error');
                return;
            }

            abrirModalEditarImpressora(impressoraSeleccionada);
        });
    }

    if (btnApagar && !btnApagar.dataset.configurado) {
        btnApagar.dataset.configurado = '1';

        btnApagar.addEventListener('click', () => {
            if (!impressoraSeleccionada) {
                mostrarToastLocal('Selecciona uma impressora primeiro.', 'error');
                return;
            }

            abrirConfirmacao({
                titulo: 'Apagar impressora',
                texto: `Tens a certeza que queres apagar a impressora "${impressoraSeleccionada.nome}"?`,
                onConfirm: () => apagarImpressora(impressoraSeleccionada.id)
            });
        });
    }

    if (btnFullscreen && !btnFullscreen.dataset.configurado) {
        btnFullscreen.dataset.configurado = '1';
        btnFullscreen.addEventListener('click', alternarFullscreenPainel);
    }

    if (btnAbrirCamera && !btnAbrirCamera.dataset.configurado) {
        btnAbrirCamera.dataset.configurado = '1';
        btnAbrirCamera.addEventListener('click', abrirCameraNovaAba);
    }

    if (btnRecarregarCamera && !btnRecarregarCamera.dataset.configurado) {
        btnRecarregarCamera.dataset.configurado = '1';

        btnRecarregarCamera.addEventListener('click', () => {
            if (impressoraSeleccionada) {
                renderizarCamera(impressoraSeleccionada, true);
            }
        });
    }
}

// =====================================================
// REMOVER ELEMENTOS NÃO USADOS
// =====================================================

function removerBotaoPararDaInterface() {
    document.querySelectorAll('[data-command="stop"]').forEach(btn => {
        btn.remove();
    });
}

function removerBlocosNaoUsados() {
    removerBlocoPorTitulo('Histórico técnico');
    removerBlocoPorTitulo('Controlo');
}

function removerBlocoPorTitulo(tituloProcurado) {
    const titulos = document.querySelectorAll('.panel-head h3, .card h3, section h3');

    titulos.forEach(titulo => {
        const texto = String(titulo.textContent || '').trim().toLowerCase();
        const alvo = String(tituloProcurado || '').trim().toLowerCase();

        if (texto === alvo) {
            const bloco =
                titulo.closest('.printer-events-card') ||
                titulo.closest('.printer-control-card') ||
                titulo.closest('.card') ||
                titulo.closest('.panel') ||
                titulo.closest('section');

            if (bloco) {
                bloco.remove();
            }
        }
    });
}

// =====================================================
// BARRA DE PROGRESSO
// =====================================================

function criarBarraProgressoSeNaoExistir() {
    if (document.getElementById('liveProgressBar')) return;

    const progressoEl = document.getElementById('liveProgresso');

    if (!progressoEl) return;

    const parent =
        progressoEl.closest('.info-item') ||
        progressoEl.parentElement;

    if (!parent) return;

    const barra = document.createElement('div');

    barra.className = 'live-progress-shell';

    barra.innerHTML = `
        <div class="live-progress-glow"></div>

        <div class="live-progress-track">
            <div id="liveProgressBar" class="live-progress-bar"></div>
        </div>
    `;

    parent.appendChild(barra);
}

function actualizarBarraProgresso(valor) {
    const barra = document.getElementById('liveProgressBar');

    if (!barra) return;

    let percentagem = Number(valor);

    if (!Number.isFinite(percentagem)) {
        percentagem = 0;
    }

    if (percentagem > 0 && percentagem <= 1) {
        percentagem = percentagem * 100;
    }

    percentagem = Math.max(0, Math.min(100, percentagem));

    barra.style.width = `${percentagem}%`;
    barra.classList.toggle('complete', percentagem >= 100);
}

// =====================================================
// CARREGAR IMPRESSORAS
// =====================================================

async function carregarImpressoras() {
    const lista = document.getElementById('listaImpressorasCards');

    if (!lista) return;

    lista.innerHTML = `<div class="empty">A carregar impressoras...</div>`;

    try {
        impressorasCache = await api3DLocal('/api/impressoras');

        if (!Array.isArray(impressorasCache)) {
            impressorasCache = [];
        }

        if (!impressorasCache.length) {
            lista.innerHTML = `
                <div class="empty">
                    Ainda não existem impressoras registadas.
                </div>
            `;

            limparPainelImpressora();
            return;
        }

        lista.innerHTML = impressorasCache.map(impressora => `
            <article class="printer-card" data-printer-id="${escapeHtmlLocal(impressora.id)}">
                <div class="printer-card-top">
                    <div class="printer-card-icon">🖨️</div>

                    <div>
                        <h3>${escapeHtmlLocal(impressora.nome)}</h3>
                        <p>${escapeHtmlLocal(impressora.ip || 'Sem IP definido')}</p>
                    </div>
                </div>

                <div class="printer-card-meta">
                    <span class="badge ${estadoBadgeLocal(impressora.estado)}">
                        ${escapeHtmlLocal(impressora.estado || 'Offline')}
                    </span>

                    <span class="badge gray">
                        MQTT ${Number(impressora.porta_mqtt || 8883)}
                    </span>

                    <span class="badge gray">
                        FTPS ${Number(impressora.porta_ftp || 990)}
                    </span>
                </div>

                <div class="printer-card-details">
                    <span>Access Code: ${impressora.access_code_configurado ? 'Configurado' : 'Em falta'}</span>
                    <span>Câmara: ${Number(impressora.porta_camera || 322)}</span>
                </div>
            </article>
        `).join('');

        lista.querySelectorAll('[data-printer-id]').forEach(card => {
            card.addEventListener('click', () => {
                seleccionarImpressora(card.dataset.printerId);
            });
        });

        if (!impressoraSeleccionada && impressorasCache.length) {
            await seleccionarImpressora(impressorasCache[0].id);
            return;
        }

        if (impressoraSeleccionada) {
            marcarCardActivo(impressoraSeleccionada.id);
        }

    } catch (err) {
        lista.innerHTML = `
            <div class="empty">
                Erro ao carregar impressoras: ${escapeHtmlLocal(err.message)}
            </div>
        `;

        mostrarToastLocal(`Erro ao carregar impressoras: ${err.message}`, 'error');
    }
}

// =====================================================
// SELECCIONAR IMPRESSORA
// =====================================================

async function seleccionarImpressora(id, opcoes = {}) {
    try {
        const impressora = await api3DLocal(`/api/impressoras/${id}`);

        impressoraSeleccionada = impressora;

        marcarCardActivo(id);
        mostrarPainelImpressora();

        prepararResumoAvancado();
        prepararZonaFicheirosRemotos();

        preencherPainelImpressora(impressora);
        renderizarEventos(impressora.eventos || []);

        if (!opcoes.manterCamera) {
            renderizarCamera(impressora);
        }

        criarBarraProgressoSeNaoExistir();

        await carregarStatusImpressora();
        await carregarFicheirosRemotos();
        await carregarTimelapses();

        iniciarAutoRefreshStatus();

    } catch (err) {
        mostrarToastLocal(err.message, 'error');
    }
}

function marcarCardActivo(id) {
    document.querySelectorAll('.printer-card').forEach(card => {
        card.classList.toggle(
            'active',
            String(card.dataset.printerId) === String(id)
        );
    });
}

function mostrarPainelImpressora() {
    const empty = document.getElementById('printerEmptyState');
    const content = document.getElementById('printerDetailContent');

    if (empty) empty.classList.add('hidden');
    if (content) content.classList.remove('hidden');
}

function limparPainelImpressora() {
    const empty = document.getElementById('printerEmptyState');
    const content = document.getElementById('printerDetailContent');

    if (empty) empty.classList.remove('hidden');
    if (content) content.classList.add('hidden');

    impressoraSeleccionada = null;
    ultimoStatusRecebido = null;

    pararAutoRefreshStatus();

    actualizarBarraProgresso(0);

    definirTexto('liveEstado', '-');
    definirTexto('liveFaseImpressao', '--');
    definirTexto('liveEstadoBruto', '--');

    definirTexto('liveProgresso', '--');
    definirTexto('liveTempoRestante', 'Falta: --');
    definirTexto('liveHoraFim', '--');

    definirTexto('liveBico', '--');
    definirTexto('liveBicoAtual', '--');
    definirTexto('liveBicoAlvo', '--');

    definirTexto('liveMesa', '--');
    definirTexto('liveMesaAtual', '--');
    definirTexto('liveMesaAlvo', '--');

    definirTexto('liveCamara', '--');
    definirTexto('liveCamaraAtual', '--');
    definirTexto('liveCamaraAlvo', '--');

    definirTexto('liveCamadas', '-- / --');
    definirTexto('liveAlturaCamada', '--');

    definirTexto('liveAlturaActual', '--');
    definirTexto('liveAlturaAtual', '--');
    definirTexto('liveAlturaTotal', '--');

    definirTexto('liveVentoinhasResumo', '--');
    definirTexto('liveVentoinhaPeca', '--');
    definirTexto('liveVentoinhaAuxiliar', '--');
    definirTexto('liveVentoinhaCamara', '--');
    definirTexto('liveVentoinhaHotend', '--');

    definirTexto('liveAMS', '--');
    definirTexto('liveAMSAtivo', '--');
    definirTexto('liveAMSMaterial', '--');
    definirTexto('liveAMSCor', '--');

    definirTexto('liveAlertasResumo', 'Sem alertas');

    definirTexto('liveFicheiro', '--');
    definirTexto('liveUltimaLeitura', '--');
}

function preencherPainelImpressora(impressora) {
    definirTexto('detalheNomeImpressora', impressora.nome || '-');

    definirTexto(
        'detalheModeloImpressora',
        impressora.ip
            ? `IP: ${impressora.ip}`
            : 'Sem IP definido'
    );

    actualizarPillEstado(impressora.estado || 'Offline');

    definirTexto('netIp', impressora.ip || '-');
    definirTexto('netMqtt', `${impressora.porta_mqtt || 8883}`);
    definirTexto('netCamera', `${impressora.porta_camera || 322}`);
    definirTexto('netFtp', `${impressora.porta_ftp || 990}`);

    definirTexto(
        'netSerial',
        impressora.serial_number_configurado
            ? 'Configurado'
            : 'A detectar automaticamente'
    );

    definirTexto(
        'netAccess',
        impressora.access_code_configurado
            ? 'Configurado'
            : 'Em falta'
    );
}
// =====================================================
// STATUS / RESUMO EM DIRECTO
// =====================================================

async function carregarStatusImpressora() {
    if (!impressoraSeleccionada) return;

    try {
        const status = await api3DLocal(`/api/impressoras/${impressoraSeleccionada.id}/status`);

        ultimoStatusRecebido = status;

        preencherStatus(status);

    } catch (err) {
        preencherStatus({
            estado: 'Indisponível',
            mensagem: err.message,
            erro: err.message
        });

        mostrarToastLocal(`Estado indisponível: ${err.message}`, 'error');
    }
}

function preencherStatus(status) {
    if (!status || typeof status !== 'object') {
        status = {};
    }

    const estado = obterPrimeiroTextoValidoDeCampos(status, [
        'estado',
        'print_status',
        'gcode_state',
        'estado_bruto'
    ]) || '-';

    const faseImpressao = obterPrimeiroTextoValidoDeCampos(status, [
        'fase_impressao_texto',
        'fase_impressao',
        'mc_print_stage',
        'stg_cur'
    ]);

    const estadoBruto = obterPrimeiroTextoValidoDeCampos(status, [
        'estado_bruto',
        'gcode_state',
        'print_status'
    ]);

    definirTexto('liveEstado', estado);
    definirTexto('liveFaseImpressao', faseImpressao || '--');
    definirTexto('liveEstadoBruto', estadoBruto || '--');

    mostrarOuEsconderLinhaPorId('liveFaseImpressao', faseImpressao);
    mostrarOuEsconderLinhaPorId('liveEstadoBruto', estadoBruto);

    preencherProgresso(status);
    preencherTemperaturas(status);
    preencherCamadasEAlturas(status);
    preencherVentoinhas(status);
    preencherAMS(status);
    preencherAlertas(status);

    const ficheiroActual = obterPrimeiroTextoValidoDeCampos(status, [
        'ficheiro_actual',
        'subtask_name',
        'gcode_file',
        'print_file',
        'file',
        'current_file',
        'filename',
        'project_name',
        'raw.subtask_name',
        'raw.print.subtask_name',
        'mqtt.print.subtask_name'
    ]);

    definirTexto('liveFicheiro', ficheiroActual || '--');

    mostrarOuEsconderCardPorValores('liveFicheiro', [
        ficheiroActual
    ]);

    const ultimaLeitura = obterPrimeiroValorValidoDeCampos(status, [
        'ultima_leitura_em',
        'updated_at',
        'last_update',
        'timestamp',
        'atualizado_em'
    ]);

    definirTexto(
        'liveUltimaLeitura',
        formatarDataHora(ultimaLeitura) || '--'
    );

    mostrarOuEsconderCardPorValores('liveUltimaLeitura', [
        ultimaLeitura
    ]);

    actualizarPillEstado(estado);

    const serialEl = document.getElementById('netSerial');

    if (serialEl) {
        if (status.serial_number_configurado || status.serial_detectado || status.serial_number) {
            serialEl.textContent = 'Detectado';
        } else {
            serialEl.textContent = 'A detectar automaticamente';
        }
    }

    if (impressoraSeleccionada) {
        impressoraSeleccionada.estado = estado;
    }

    actualizarCardSeleccionadoComStatus(status);
}

function preencherProgresso(status) {
    const progresso = normalizarPercentagem(
        obterPrimeiroNumeroValidoDeCampos(status, [
            'progresso',
            'mc_percent',
            'percent',
            'print_percent',
            'progress',
            'completion',
            'raw.mc_percent',
            'raw.print.mc_percent',
            'mqtt.print.mc_percent'
        ])
    );

    definirTexto(
        'liveProgresso',
        progresso === null
            ? '--'
            : `${Number(progresso).toFixed(0)}%`
    );

    actualizarBarraProgresso(progresso);

    const tempoRestanteMinutos = obterPrimeiroNumeroValidoDeCampos(status, [
        'tempo_restante_minutos',
        'remaining_time',
        'remaining_time_min',
        'mc_remaining_time',
        'print_remaining_time',
        'print_time_remaining',
        'raw.mc_remaining_time',
        'raw.print.mc_remaining_time',
        'mqtt.print.mc_remaining_time'
    ]);

    definirTexto(
        'liveTempoRestante',
        tempoRestanteMinutos === null
            ? 'Falta: --'
            : `Falta: ${formatarDuracaoMinutos(tempoRestanteMinutos)}`
    );

    definirTexto(
        'liveHoraFim',
        obterHoraFimEstimada(status, tempoRestanteMinutos)
    );

    mostrarOuEsconderCardPorValores('liveProgresso', [
        progresso,
        tempoRestanteMinutos
    ]);
}

function preencherTemperaturas(status) {
    const bicoActual = obterPrimeiroNumeroValidoDeCampos(status, [
        'temperatura_bico',
        'bico_actual',
        'bico_atual',
        'nozzle_temper',
        'nozzle_temp',
        'nozzle_temperature',
        'nozzle_current',
        'hotend_temp',
        'hotend_actual',
        'tool_temp',
        'extruder_temp',
        'temp_nozzle_current',
        'raw.nozzle_temper',
        'raw.print.nozzle_temper',
        'mqtt.print.nozzle_temper'
    ]);

    const bicoAlvo = obterPrimeiroNumeroValidoDeCampos(status, [
        'temperatura_bico_alvo',
        'bico_esperado',
        'bico_alvo',
        'nozzle_target_temper',
        'nozzle_target_temp',
        'target_nozzle',
        'hotend_target',
        'tool_target',
        'extruder_target',
        'temp_nozzle_target',
        'raw.nozzle_target_temper',
        'raw.print.nozzle_target_temper',
        'mqtt.print.nozzle_target_temper'
    ]);

    const mesaActual = obterPrimeiroNumeroValidoDeCampos(status, [
        'temperatura_mesa',
        'mesa_actual',
        'mesa_atual',
        'bed_temper',
        'bed_temp',
        'bed_temperature',
        'bed_current',
        'heatbed_temp',
        'temp_bed_current',
        'raw.bed_temper',
        'raw.print.bed_temper',
        'mqtt.print.bed_temper'
    ]);

    const mesaAlvo = obterPrimeiroNumeroValidoDeCampos(status, [
        'temperatura_mesa_alvo',
        'mesa_esperada',
        'mesa_alvo',
        'bed_target_temper',
        'bed_target_temp',
        'target_bed',
        'heatbed_target',
        'temp_bed_target',
        'raw.bed_target_temper',
        'raw.print.bed_target_temper',
        'mqtt.print.bed_target_temper'
    ]);

    const camaraActual = obterPrimeiroNumeroValidoDeCampos(status, [
        'temperatura_camara',
        'camara_actual',
        'camara_atual',
        'chamber_temper',
        'chamber_temp',
        'chamber_temperature',
        'enclosure_temp',
        'enclosure_temper',
        'raw.chamber_temper',
        'raw.print.chamber_temper',
        'mqtt.print.chamber_temper'
    ]);

    const camaraAlvo = obterPrimeiroNumeroValidoDeCampos(status, [
        'temperatura_camara_alvo',
        'camara_esperada',
        'camara_alvo',
        'chamber_target_temper',
        'chamber_target_temp',
        'target_chamber',
        'enclosure_target_temp',
        'raw.chamber_target_temper',
        'raw.print.chamber_target_temper',
        'mqtt.print.chamber_target_temper'
    ]);

    const textoBicoActual = formatarTemperatura(bicoActual);
    const textoBicoAlvo = formatarTemperatura(bicoAlvo);

    const textoMesaActual = formatarTemperatura(mesaActual);
    const textoMesaAlvo = formatarTemperatura(mesaAlvo);

    const textoCamaraActual = formatarTemperatura(camaraActual);
    const textoCamaraAlvo = formatarTemperatura(camaraAlvo);

    definirTexto(
        'liveBico',
        bicoActual === null && bicoAlvo === null
            ? '--'
            : `${textoBicoActual} / ${textoBicoAlvo}`
    );

    definirTexto('liveBicoAtual', textoBicoActual);
    definirTexto('liveBicoAlvo', textoBicoAlvo);

    definirTexto(
        'liveMesa',
        mesaActual === null && mesaAlvo === null
            ? '--'
            : `${textoMesaActual} / ${textoMesaAlvo}`
    );

    definirTexto('liveMesaAtual', textoMesaActual);
    definirTexto('liveMesaAlvo', textoMesaAlvo);

    definirTexto(
        'liveCamara',
        camaraActual === null && camaraAlvo === null
            ? '--'
            : `${textoCamaraActual} / ${textoCamaraAlvo}`
    );

    definirTexto('liveCamaraAtual', textoCamaraActual);
    definirTexto('liveCamaraAlvo', textoCamaraAlvo);

    mostrarOuEsconderCardPorValores('liveBico', [
        bicoActual,
        bicoAlvo
    ]);

    mostrarOuEsconderCardPorValores('liveMesa', [
        mesaActual,
        mesaAlvo
    ]);

    mostrarOuEsconderCardPorValores('liveCamara', [
        camaraActual,
        camaraAlvo
    ]);
}

function preencherCamadasEAlturas(status) {
    const alturaCamada = obterPrimeiroNumeroValidoDeCampos(status, [
        'altura_camada',
        'altura_camada_mm',
        'layer_height',
        'layer_height_mm',
        'camada_altura',
        'slice_layer_height',
        'raw.layer_height',
        'raw.print.layer_height',
        'mqtt.print.layer_height'
    ]);

    const camadaActual = obterPrimeiroNumeroValidoDeCampos(status, [
        'camada_actual',
        'camada_atual',
        'layer_num',
        'current_layer',
        'current_layer_num',
        'curr_layer',
        'layer_current',
        'raw.layer_num',
        'raw.print.layer_num',
        'mqtt.print.layer_num'
    ]);

    const camadasTotais = obterPrimeiroNumeroValidoDeCampos(status, [
        'camadas_totais',
        'total_camadas',
        'total_layer_num',
        'total_layers',
        'layer_total',
        'layers_total',
        'raw.total_layer_num',
        'raw.print.total_layer_num',
        'mqtt.print.total_layer_num'
    ]);

    let alturaActual = obterPrimeiroNumeroValidoDeCampos(status, [
        'altura_actual_mm',
        'altura_atual_mm',
        'altura_actual',
        'altura_atual',
        'current_height',
        'current_height_mm',
        'z_height',
        'current_z',
        'z_pos',
        'raw.z_height',
        'raw.print.z_height',
        'mqtt.print.z_height'
    ]);

    let alturaTotal = obterPrimeiroNumeroValidoDeCampos(status, [
        'altura_total_mm',
        'altura_peca_mm',
        'altura_modelo_mm',
        'model_height',
        'object_height',
        'total_height',
        'print_height',
        'raw.model_height',
        'raw.print.model_height',
        'mqtt.print.model_height'
    ]);

    if (alturaActual === null && camadaActual !== null && alturaCamada !== null) {
        alturaActual = camadaActual * alturaCamada;
    }

    if (alturaTotal === null && camadasTotais !== null && alturaCamada !== null) {
        alturaTotal = camadasTotais * alturaCamada;
    }

    definirTexto(
        'liveCamadas',
        camadaActual === null && camadasTotais === null
            ? '-- / --'
            : `${formatarInteiro(camadaActual)} / ${formatarInteiro(camadasTotais)}`
    );

    definirTexto(
        'liveAlturaCamada',
        alturaCamada === null
            ? '--'
            : formatarMm(alturaCamada)
    );

    definirTexto(
        'liveAlturaActual',
        alturaActual === null
            ? '--'
            : `${formatarMm(alturaActual)} impressos`
    );

    definirTexto(
        'liveAlturaAtual',
        alturaActual === null
            ? '--'
            : `${formatarMm(alturaActual)} impressos`
    );

    definirTexto(
        'liveAlturaTotal',
        alturaTotal === null
            ? '--'
            : formatarMm(alturaTotal)
    );

    mostrarOuEsconderCardPorValores('liveCamadas', [
        camadaActual,
        camadasTotais,
        alturaCamada
    ]);

    mostrarOuEsconderCardPorValores('liveAlturaActual', [
        alturaActual,
        alturaTotal
    ]);

    mostrarOuEsconderCardPorValores('liveAlturaAtual', [
        alturaActual,
        alturaTotal
    ]);
}

function preencherVentoinhas(status) {
    const peca = obterPrimeiroValorValidoDeCampos(status, [
        'ventoinha_peca',
        'ventoinha_peca_percentagem',
        'ventoinhas.peca.texto',
        'ventoinhas.peca.percentagem',
        'part_fan_speed',
        'cooling_fan_speed'
    ]);

    const auxiliar = obterPrimeiroValorValidoDeCampos(status, [
        'ventoinha_auxiliar',
        'ventoinha_auxiliar_percentagem',
        'ventoinhas.auxiliar.texto',
        'ventoinhas.auxiliar.percentagem',
        'aux_fan_speed',
        'big_fan1_speed'
    ]);

    const camara = obterPrimeiroValorValidoDeCampos(status, [
        'ventoinha_camara',
        'ventoinha_camara_percentagem',
        'ventoinhas.camara.texto',
        'ventoinhas.camara.percentagem',
        'chamber_fan_speed',
        'big_fan2_speed'
    ]);

    const hotend = obterPrimeiroValorValidoDeCampos(status, [
        'ventoinha_hotend',
        'ventoinha_hotend_percentagem',
        'ventoinhas.hotend.texto',
        'ventoinhas.hotend.percentagem',
        'hotend_fan_speed',
        'heatbreak_fan_speed'
    ]);

    const textoPeca = formatarPercentagemOuTexto(peca);
    const textoAuxiliar = formatarPercentagemOuTexto(auxiliar);
    const textoCamara = formatarPercentagemOuTexto(camara);
    const textoHotend = formatarPercentagemOuTexto(hotend);

    definirTexto('liveVentoinhaPeca', textoPeca);
    definirTexto('liveVentoinhaAuxiliar', textoAuxiliar);
    definirTexto('liveVentoinhaCamara', textoCamara);
    definirTexto('liveVentoinhaHotend', textoHotend);

    definirTexto(
        'liveVentoinhasResumo',
        [textoPeca, textoAuxiliar, textoCamara, textoHotend]
            .filter(v => v && v !== '--')
            .length
            ? `Peça ${textoPeca} · Aux ${textoAuxiliar} · Câmara ${textoCamara}`
            : '--'
    );

    mostrarOuEsconderCardPorValores('liveVentoinhasResumo', [
        peca,
        auxiliar,
        camara,
        hotend
    ]);
}

function preencherAMS(status) {
    const bandejas = Array.isArray(status.ams_bandejas)
        ? status.ams_bandejas
        : [];

    const temAMS =
        Boolean(status.ams_presente) ||
        bandejas.length > 0 ||
        temInformacao(status.ams_estado) ||
        temInformacao(status.ams_material_ativo) ||
        temInformacao(status.ams_cor_ativa) ||
        Boolean(status.ams_bobine_ativa);

    if (!temAMS) {
        definirTexto('liveAMS', '--');
        definirTexto('liveAMSAtivo', '--');
        definirTexto('liveAMSMaterial', '--');
        definirTexto('liveAMSCor', '--');

        renderizarAMSBandejas([]);

        mostrarOuEsconderCardPorId('liveAMS', false);
        return;
    }

    definirTexto(
        'liveAMS',
        status.ams_estado || 'AMS detectado'
    );

    definirTexto(
        'liveAMSAtivo',
        formatarBobineAtiva(status.ams_bobine_ativa) ||
        status.ams_ativo_id ||
        status.ams_bandeja_ativa_id ||
        '--'
    );

    definirTexto(
        'liveAMSMaterial',
        status.ams_material_ativo || '--'
    );

    definirTexto(
        'liveAMSCor',
        status.ams_cor_ativa
            ? `#${String(status.ams_cor_ativa).replace(/^#/, '')}`
            : '--'
    );

    renderizarAMSBandejas(bandejas);

    mostrarOuEsconderCardPorId('liveAMS', true);
}

function renderizarAMSBandejas(bandejas) {
    const box = document.getElementById('listaAMSBandejas');

    if (!box) return;

    if (!Array.isArray(bandejas) || !bandejas.length) {
        box.innerHTML = `
            <div class="ams-slot">
                <span class="color-dot"></span>
                <span>Sem AMS</span>
            </div>
        `;
        return;
    }

    box.innerHTML = bandejas.map(bandeja => {
        const cor = normalizarCorParaCss(bandeja.cor_css || bandeja.cor_hex || '');

        const nome = [
            bandeja.ams_id !== undefined ? `AMS ${bandeja.ams_id}` : '',
            bandeja.id !== undefined ? `Slot ${bandeja.id}` : ''
        ].filter(Boolean).join(' · ');

        const detalhe = [
            bandeja.material || '',
            bandeja.estado || ''
        ].filter(Boolean).join(' · ') || 'Disponível';

        return `
            <div class="ams-slot ${bandeja.ativa ? 'active' : ''}">
                <span class="color-dot" style="${cor ? `background:${escapeHtmlLocal(cor)};` : ''}"></span>

                <span>
                    <strong>${escapeHtmlLocal(nome || 'Bobine')}</strong>
                    <small>${escapeHtmlLocal(detalhe)}</small>
                </span>
            </div>
        `;
    }).join('');
}

function preencherAlertas(status) {
    const alertas = Array.isArray(status.alertas)
        ? status.alertas
        : [];

    const box = document.getElementById('listaAlertasImpressora');

    if (!box) return;

    if (!alertas.length) {
        definirTexto('liveAlertasResumo', 'Sem alertas');

        box.innerHTML = `
            <div class="alert-line">
                Sem alertas activos.
            </div>
        `;

        mostrarOuEsconderCardPorId('liveAlertasResumo', false);
        return;
    }

    mostrarOuEsconderCardPorId('liveAlertasResumo', true);

    definirTexto(
        'liveAlertasResumo',
        `${alertas.length} alerta(s)`
    );

    box.innerHTML = alertas.map(alerta => {
        const severidade = String(alerta.severidade || '').toLowerCase();

        const classe = severidade.includes('erro') || severidade.includes('error')
            ? 'error'
            : severidade.includes('aviso') || severidade.includes('warning')
                ? 'warning'
                : '';

        return `
            <div class="alert-line ${classe}">
                <strong>${escapeHtmlLocal(alerta.codigo || alerta.origem || 'Alerta')}</strong>
                <br>
                ${escapeHtmlLocal(alerta.mensagem || alerta.detalhe || 'Alerta detectado.')}
            </div>
        `;
    }).join('');
}

function actualizarPillEstado(estado) {
    const textoEstado = estado || 'Offline';
    const pill = document.getElementById('printerStatusPill');
    const estadoEl = document.getElementById('detalheEstadoImpressora');

    if (estadoEl) {
        estadoEl.textContent = textoEstado;
        estadoEl.className = '';
    }

    if (!pill) return;

    pill.classList.remove(
        'is-printing',
        'is-online',
        'is-error',
        'is-offline'
    );

    const estadoLower = String(textoEstado).toLowerCase();

    if (
        estadoLower.includes('imprimir') ||
        estadoLower.includes('printing') ||
        estadoLower.includes('running') ||
        estadoLower.includes('preparar') ||
        estadoLower.includes('aquecer') ||
        estadoLower.includes('calibrar')
    ) {
        pill.classList.add('is-printing');
        return;
    }

    if (
        estadoLower.includes('erro') ||
        estadoLower.includes('error') ||
        estadoLower.includes('falha') ||
        estadoLower.includes('indisponível')
    ) {
        pill.classList.add('is-error');
        return;
    }

    if (
        estadoLower.includes('online') ||
        estadoLower.includes('conclu') ||
        estadoLower.includes('pausa') ||
        estadoLower.includes('idle')
    ) {
        pill.classList.add('is-online');
        return;
    }

    pill.classList.add('is-offline');
}

function actualizarCardSeleccionadoComStatus(status) {
    if (!impressoraSeleccionada) return;

    const card = document.querySelector(
        `.printer-card[data-printer-id="${CSS.escape(String(impressoraSeleccionada.id))}"]`
    );

    if (!card) return;

    const badge = card.querySelector('.printer-card-meta .badge');

    if (badge) {
        const estado = status.estado || 'Offline';

        badge.className = `badge ${estadoBadgeLocal(estado)}`;
        badge.textContent = estado;
    }
}

function iniciarAutoRefreshStatus() {
    pararAutoRefreshStatus();

    statusInterval = setInterval(() => {
        carregarStatusImpressora();
    }, 8000);
}

function pararAutoRefreshStatus() {
    if (statusInterval) {
        clearInterval(statusInterval);
        statusInterval = null;
    }
}

// =====================================================
// CÂMARA MJPEG
// =====================================================

function renderizarCamera(impressora, forcarReload = false) {
    const frame = document.getElementById('cameraFrame');
    const info = document.getElementById('cameraInfo');

    if (!frame) return;

    if (!impressora || !impressora.id) {
        frame.innerHTML = `
            <div class="camera-placeholder">
                <strong>Câmara indisponível</strong>
                <span>Selecciona uma impressora primeiro.</span>
            </div>
        `;

        if (info) info.textContent = 'Sem impressora seleccionada.';
        return;
    }

    if (!impressora.ip) {
        frame.innerHTML = `
            <div class="camera-placeholder">
                <strong>Sem IP configurado</strong>
                <span>Edita a impressora e define o IP.</span>
            </div>
        `;

        if (info) info.textContent = 'Sem IP configurado.';
        return;
    }

    if (!impressora.access_code_configurado) {
        frame.innerHTML = `
            <div class="camera-placeholder">
                <strong>Sem código de acesso</strong>
                <span>Edita a impressora e define o código de acesso LAN da Bambu Lab.</span>
            </div>
        `;

        if (info) info.textContent = 'Código de acesso em falta.';
        return;
    }

    const cameraUrl = `/api/impressoras/${impressora.id}/camera.mjpeg`;
    const src = `${cameraUrl}?t=${Date.now()}`;

    if (info) {
        info.textContent = `Stream interno: ${cameraUrl}`;
    }

    frame.innerHTML = `
        <img
            id="cameraLiveImage"
            class="camera-live-img"
            src="${escapeHtmlLocal(src)}"
            alt="Câmara em directo da impressora ${escapeHtmlLocal(impressora.nome || '')}"
            draggable="false"
        >

        <div class="camera-overlay-info">
            <span>MJPEG via FFmpeg</span>
            <strong>${escapeHtmlLocal(impressora.nome || 'Impressora')}</strong>
        </div>
    `;

    const img = document.getElementById('cameraLiveImage');

    if (img) {
        img.addEventListener('error', () => {
            mostrarErroCamera(impressora);
        }, { once: true });
    }
}

function mostrarErroCamera(impressora) {
    const frame = document.getElementById('cameraFrame');

    if (!frame) return;

    frame.innerHTML = `
        <div class="camera-placeholder">
            <strong>Não foi possível abrir a câmara</strong>

            <span>
                Verifica se a impressora está ligada, se o IP está correcto,
                se o código LAN está certo e se o FFmpeg está instalado/configurado.
            </span>

            <span>
                IP: ${escapeHtmlLocal(impressora.ip || '-')} · Porta: ${escapeHtmlLocal(impressora.porta_camera || '322')}
            </span>

            <button class="btn-secondary" type="button" id="btnTentarCameraOutraVez">
                Tentar novamente
            </button>
        </div>
    `;

    const btn = document.getElementById('btnTentarCameraOutraVez');

    if (btn) {
        btn.addEventListener('click', () => {
            renderizarCamera(impressora, true);
        });
    }
}

function abrirCameraNovaAba() {
    if (!impressoraSeleccionada) {
        mostrarToastLocal('Selecciona uma impressora primeiro.', 'error');
        return;
    }

    const url = `/api/impressoras/${impressoraSeleccionada.id}/camera.mjpeg`;

    window.open(url, '_blank', 'noopener,noreferrer');
}

// =====================================================
// COMANDOS MQTT
// =====================================================

function configurarComandos() {
    document.querySelectorAll('[data-command]').forEach(botao => {
        if (botao.dataset.configuradoComando) return;

        botao.dataset.configuradoComando = '1';

        botao.addEventListener('click', () => {
            const comando = botao.dataset.command;

            if (!impressoraSeleccionada) {
                mostrarToastLocal('Selecciona uma impressora primeiro.', 'error');
                return;
            }

            if (comando === 'stop') {
                mostrarToastLocal('O comando Parar foi removido por segurança.', 'error');
                return;
            }

            enviarComandoImpressora(comando);
        });
    });
}

async function enviarComandoImpressora(comando, payload = {}) {
    if (!impressoraSeleccionada) return;

    try {
        const resposta = await api3DLocal(`/api/impressoras/${impressoraSeleccionada.id}/command`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                comando,
                ...payload
            })
        });

        mostrarToastLocal(resposta.mensagem || 'Comando enviado.', 'success');

        setTimeout(() => {
            carregarStatusImpressora();
        }, 1200);

    } catch (err) {
        mostrarToastLocal(err.message, 'error');
    }
}

// =====================================================
// PREPARAR ZONA DE FICHEIROS REMOTOS
// =====================================================

function prepararZonaFicheirosRemotos() {
    const titulo = document.querySelector('.printer-files-card .panel-head h3');
    const subtitulo = document.querySelector('.printer-files-card .panel-head p');
    const formUpload = document.getElementById('formUploadFicheiroImpressora');
    const tbody = document.getElementById('listaFicheirosImpressora');

    if (titulo) {
        titulo.textContent = 'Ficheiros existentes na impressora';
    }

    if (subtitulo) {
        subtitulo.textContent = 'Lê ficheiros já guardados na impressora e manda imprimir sem carregar ficheiros pelo site.';
    }

    if (formUpload) {
        formUpload.innerHTML = `
            <div class="printer-remote-actions">
                <button class="btn-secondary" type="button" id="btnListarFicheirosRemotos">
                    Actualizar ficheiros da impressora
                </button>

                <button class="btn-secondary" type="button" id="btnListarTimelapses">
                    Actualizar timelapses
                </button>

                <div class="msg-form" id="msgFicheiroImpressora"></div>
            </div>
        `;
    }

    if (tbody && !tbody.dataset.carregado) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" class="empty">
                    Selecciona uma impressora para listar os ficheiros existentes.
                </td>
            </tr>
        `;
    }

    criarBlocoTimelapsesSeNaoExistir();
    configurarBotoesFicheirosRemotos();
}

function criarBlocoTimelapsesSeNaoExistir() {
    if (document.getElementById('listaTimelapsesImpressora')) return;

    const filesCard = document.querySelector('.printer-files-card');

    if (!filesCard) return;

    const bloco = document.createElement('section');

    bloco.className = 'printer-events-card printer-timelapse-card fullscreen-hide';

    bloco.innerHTML = `
        <div class="panel-head compact">
            <div>
                <h3>Timelapses</h3>
                <p>Vídeos guardados na impressora.</p>
            </div>
        </div>

        <div class="table-wrap printer-files-table">
            <table>
                <thead>
                    <tr>
                        <th>Timelapse</th>
                        <th>Tipo</th>
                        <th>Tamanho</th>
                        <th>Modificado</th>
                        <th>Acção</th>
                    </tr>
                </thead>

                <tbody id="listaTimelapsesImpressora">
                    <tr>
                        <td colspan="5" class="empty">Sem timelapses carregados.</td>
                    </tr>
                </tbody>
            </table>
        </div>
    `;

    filesCard.insertAdjacentElement('afterend', bloco);
}

function configurarBotoesFicheirosRemotos() {
    const btnFicheiros = document.getElementById('btnListarFicheirosRemotos');
    const btnTimelapses = document.getElementById('btnListarTimelapses');

    if (btnFicheiros && !btnFicheiros.dataset.configurado) {
        btnFicheiros.dataset.configurado = '1';
        btnFicheiros.addEventListener('click', carregarFicheirosRemotos);
    }

    if (btnTimelapses && !btnTimelapses.dataset.configurado) {
        btnTimelapses.dataset.configurado = '1';
        btnTimelapses.addEventListener('click', carregarTimelapses);
    }
}
// =====================================================
// FICHEIROS REMOTOS NA IMPRESSORA
// =====================================================

async function carregarFicheirosRemotos() {
    if (!impressoraSeleccionada) return;

    const tbody = document.getElementById('listaFicheirosImpressora');
    const msg = document.getElementById('msgFicheiroImpressora');

    if (!tbody) return;

    tbody.dataset.carregado = '1';

    tbody.innerHTML = `
        <tr>
            <td colspan="6" class="empty">
                A ler ficheiros existentes na impressora...
            </td>
        </tr>
    `;

    definirMensagem(msg, 'A consultar FTPS da impressora...', false);

    try {
        const dados = await api3DLocal(`/api/impressoras/${impressoraSeleccionada.id}/printer-files`);

        renderizarFicheirosRemotos(dados.ficheiros || []);

        definirMensagem(
            msg,
            `${dados.total || 0} ficheiro(s) encontrado(s) na impressora.`,
            false
        );

    } catch (err) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" class="empty">
                    Erro ao listar ficheiros da impressora: ${escapeHtmlLocal(err.message)}
                </td>
            </tr>
        `;

        definirMensagem(msg, err.message, true);
        mostrarToastLocal(`Erro ao listar ficheiros: ${err.message}`, 'error');
    }
}

function renderizarFicheirosRemotos(ficheiros) {
    const tbody = document.getElementById('listaFicheirosImpressora');

    if (!tbody) return;

    if (!Array.isArray(ficheiros) || !ficheiros.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" class="empty">
                    Não foram encontrados ficheiros de impressão na impressora.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = ficheiros.map((ficheiro, index) => `
        <tr>
            <td>
                <strong>${escapeHtmlLocal(ficheiro.nome || ficheiro.name || '-')}</strong>
                <br>
                <span class="hint">${escapeHtmlLocal(ficheiro.path || '-')}</span>
            </td>

            <td>
                <span class="badge gray">
                    ${escapeHtmlLocal(ficheiro.extensao || ficheiro.tipo || '-')}
                </span>
            </td>

            <td>${formatarTamanho(ficheiro.tamanho || ficheiro.size || 0)}</td>

            <td>${escapeHtmlLocal(ficheiro.origem || 'impressora')}</td>

            <td>${formatarDataHora(ficheiro.modificado_em || ficheiro.modified_at) || '-'}</td>

            <td>
                <button class="btn-mini" type="button" data-print-remote="${index}">
                    Imprimir
                </button>

                <button class="btn-mini" type="button" data-download-remote="${index}">
                    Descarregar
                </button>
            </td>
        </tr>
    `).join('');

    tbody.querySelectorAll('[data-print-remote]').forEach(btn => {
        btn.addEventListener('click', () => {
            const ficheiro = ficheiros[Number(btn.dataset.printRemote)];

            if (!ficheiro) return;

            abrirConfirmacao({
                titulo: 'Mandar imprimir ficheiro',
                texto: `Queres mandar imprimir este ficheiro?\n\n${ficheiro.nome || ficheiro.path}`,
                onConfirm: () => imprimirFicheiroRemoto(ficheiro.path)
            });
        });
    });

    tbody.querySelectorAll('[data-download-remote]').forEach(btn => {
        btn.addEventListener('click', () => {
            const ficheiro = ficheiros[Number(btn.dataset.downloadRemote)];

            if (!ficheiro) return;

            descarregarFicheiroRemoto(ficheiro.path);
        });
    });
}

async function imprimirFicheiroRemoto(remotePath) {
    if (!impressoraSeleccionada) return;

    try {
        const resposta = await api3DLocal(`/api/impressoras/${impressoraSeleccionada.id}/print-existing`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                remote_path: remotePath,
                bed_type: 'auto',
                timelapse: false,
                bed_leveling: true,
                flow_cali: false,
                vibration_cali: false,
                layer_inspect: false,
                use_ams: true
            })
        });

        mostrarToastLocal(resposta.mensagem || 'Pedido de impressão enviado.', 'success');

        setTimeout(() => {
            carregarStatusImpressora();
        }, 1800);

    } catch (err) {
        mostrarToastLocal(err.message, 'error');
    }
}

function descarregarFicheiroRemoto(remotePath) {
    if (!impressoraSeleccionada) return;

    if (!remotePath) {
        mostrarToastLocal('Caminho remoto em falta.', 'error');
        return;
    }

    const url = `/api/impressoras/${impressoraSeleccionada.id}/ftp/download?path=${encodeURIComponent(remotePath)}`;

    window.open(url, '_blank', 'noopener,noreferrer');
}

// =====================================================
// TIMELAPSES
// =====================================================

async function carregarTimelapses() {
    if (!impressoraSeleccionada) return;

    const tbody = document.getElementById('listaTimelapsesImpressora');

    if (!tbody) return;

    tbody.innerHTML = `
        <tr>
            <td colspan="5" class="empty">
                A ler timelapses da impressora...
            </td>
        </tr>
    `;

    try {
        const dados = await api3DLocal(`/api/impressoras/${impressoraSeleccionada.id}/timelapses`);

        renderizarTimelapses(dados.timelapses || []);

    } catch (err) {
        tbody.innerHTML = `
            <tr>
                <td colspan="5" class="empty">
                    Erro ao listar timelapses: ${escapeHtmlLocal(err.message)}
                </td>
            </tr>
        `;

        mostrarToastLocal(`Erro ao listar timelapses: ${err.message}`, 'error');
    }
}

function renderizarTimelapses(timelapses) {
    const tbody = document.getElementById('listaTimelapsesImpressora');

    if (!tbody) return;

    if (!Array.isArray(timelapses) || !timelapses.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="5" class="empty">
                    Não foram encontrados timelapses na impressora.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = timelapses.map((video, index) => `
        <tr>
            <td>
                <strong>${escapeHtmlLocal(video.nome || video.name || '-')}</strong>
                <br>
                <span class="hint">${escapeHtmlLocal(video.path || '-')}</span>
            </td>

            <td>
                <span class="badge gray">
                    ${escapeHtmlLocal(video.extensao || video.tipo || '-')}
                </span>
            </td>

            <td>${formatarTamanho(video.tamanho || video.size || 0)}</td>

            <td>${formatarDataHora(video.modificado_em || video.modified_at) || '-'}</td>

            <td>
                <button class="btn-mini" type="button" data-download-timelapse="${index}">
                    Descarregar
                </button>
            </td>
        </tr>
    `).join('');

    tbody.querySelectorAll('[data-download-timelapse]').forEach(btn => {
        btn.addEventListener('click', () => {
            const video = timelapses[Number(btn.dataset.downloadTimelapse)];

            if (!video) return;

            descarregarFicheiroRemoto(video.path);
        });
    });
}

// =====================================================
// UPLOAD LOCAL ANTIGO - DESACTIVADO VISUALMENTE
// =====================================================

function configurarFormularioUploadLocal() {
    const form = document.getElementById('formUploadFicheiroImpressora');

    if (!form || form.dataset.uploadConfigurado) return;

    form.dataset.uploadConfigurado = '1';

    form.addEventListener('submit', e => {
        e.preventDefault();

        mostrarToastLocal(
            'O upload local foi substituído pela leitura dos ficheiros existentes na impressora.',
            'error'
        );
    });
}

// =====================================================
// EVENTOS
// =====================================================

function renderizarEventos(eventos) {
    const box = document.getElementById('listaEventosImpressora');

    if (!box) return;

    if (!Array.isArray(eventos) || !eventos.length) {
        box.innerHTML = `<div class="empty">Sem eventos.</div>`;
        return;
    }

    box.innerHTML = eventos.map(evento => `
        <div class="printer-event-item">
            <div>
                <strong>${escapeHtmlLocal(evento.tipo || '-')}</strong>
                <p>${escapeHtmlLocal(evento.mensagem || '')}</p>
            </div>

            <span>${formatarDataHora(evento.criado_em) || '-'}</span>
        </div>
    `).join('');
}

// =====================================================
// MODAL CRIAR / EDITAR
// =====================================================

function configurarModalImpressora() {
    const modal = document.getElementById('modalImpressora');
    const btnFechar = document.getElementById('btnFecharModalImpressora');
    const btnCancelar = document.getElementById('btnCancelarModalImpressora');

    if (btnFechar && !btnFechar.dataset.configurado) {
        btnFechar.dataset.configurado = '1';
        btnFechar.addEventListener('click', fecharModalImpressora);
    }

    if (btnCancelar && !btnCancelar.dataset.configurado) {
        btnCancelar.dataset.configurado = '1';
        btnCancelar.addEventListener('click', fecharModalImpressora);
    }

    if (modal && !modal.dataset.configurado) {
        modal.dataset.configurado = '1';

        modal.addEventListener('click', e => {
            if (e.target === modal) {
                fecharModalImpressora();
            }
        });
    }
}

function abrirModalNovaImpressora() {
    const form = document.getElementById('formImpressora');
    const titulo = document.getElementById('modalTituloImpressora');

    if (!form) return;

    form.reset();

    preencherCampo(form, 'id', '');
    preencherCampo(form, 'fabricante', 'Bambu Lab');
    preencherCampo(form, 'modelo', 'Bambu Lab');
    preencherCampo(form, 'tipo', 'FDM');
    preencherCampo(form, 'estado', 'Offline');
    preencherCampo(form, 'serial_number', '');
    preencherCampo(form, 'porta_mqtt', 8883);
    preencherCampo(form, 'porta_camera', 322);
    preencherCampo(form, 'porta_ftp', 990);
    preencherCampo(form, 'camera_tipo', 'RTSPS');
    preencherCampo(form, 'camera_path', '');
    preencherCampo(form, 'url_camera', '');
    preencherCampo(form, 'url_interface', '');
    preencherCampo(form, 'volume_impressao', '');
    preencherCampo(form, 'notas', '');

    const accessInput = form.elements.access_code;

    if (accessInput) {
        accessInput.placeholder = 'Código LAN da Bambu Lab';
        accessInput.required = true;
        accessInput.value = '';
    }

    if (titulo) {
        titulo.textContent = 'Nova impressora';
    }

    abrirModalImpressora();
}

function abrirModalEditarImpressora(impressora) {
    const form = document.getElementById('formImpressora');
    const titulo = document.getElementById('modalTituloImpressora');

    if (!form || !impressora) return;

    form.reset();

    if (titulo) {
        titulo.textContent = 'Editar impressora';
    }

    preencherCampo(form, 'id', impressora.id);
    preencherCampo(form, 'nome', impressora.nome || '');
    preencherCampo(form, 'ip', impressora.ip || '');
    preencherCampo(form, 'access_code', '');
    preencherCampo(form, 'porta_mqtt', impressora.porta_mqtt || 8883);
    preencherCampo(form, 'porta_camera', impressora.porta_camera || 322);

    preencherCampo(form, 'fabricante', impressora.fabricante || 'Bambu Lab');
    preencherCampo(form, 'modelo', impressora.modelo || 'Bambu Lab');
    preencherCampo(form, 'tipo', impressora.tipo || 'FDM');
    preencherCampo(form, 'estado', impressora.estado || 'Offline');
    preencherCampo(form, 'serial_number', '');
    preencherCampo(form, 'porta_ftp', impressora.porta_ftp || 990);
    preencherCampo(form, 'camera_tipo', impressora.camera_tipo || 'RTSPS');
    preencherCampo(form, 'camera_path', impressora.camera_path || '');
    preencherCampo(form, 'url_camera', '');
    preencherCampo(form, 'url_interface', impressora.url_interface || '');
    preencherCampo(form, 'volume_impressao', impressora.volume_impressao || '');
    preencherCampo(form, 'notas', impressora.notas || '');

    const accessInput = form.elements.access_code;

    if (accessInput && impressora.access_code_configurado) {
        accessInput.placeholder = 'Já configurado — deixa vazio para manter';
        accessInput.required = false;
        accessInput.value = '';
    } else if (accessInput) {
        accessInput.placeholder = 'Código LAN da Bambu Lab';
        accessInput.required = true;
        accessInput.value = '';
    }

    abrirModalImpressora();
}

function abrirModalImpressora() {
    const modal = document.getElementById('modalImpressora');

    if (modal) {
        modal.classList.add('active');
    }
}

function fecharModalImpressora() {
    const modal = document.getElementById('modalImpressora');
    const msg = document.getElementById('msgImpressora');

    if (modal) {
        modal.classList.remove('active');
    }

    definirMensagem(msg, '', false);
}

function configurarFormularioImpressora() {
    const form = document.getElementById('formImpressora');

    if (!form || form.dataset.configurado) return;

    form.dataset.configurado = '1';

    form.addEventListener('submit', async e => {
        e.preventDefault();

        const msg = document.getElementById('msgImpressora');
        const dados = obterDadosFormularioLocal(form);
        const id = String(dados.id || '').trim();

        delete dados.id;

        dados.nome = String(dados.nome || '').trim();
        dados.ip = String(dados.ip || '').trim();
        dados.access_code = String(dados.access_code || '').trim();

        dados.fabricante = dados.fabricante || 'Bambu Lab';
        dados.modelo = dados.modelo || 'Bambu Lab';
        dados.tipo = dados.tipo || 'FDM';
        dados.estado = dados.estado || 'Offline';
        dados.porta_mqtt = Number(dados.porta_mqtt || 8883);
        dados.porta_camera = Number(dados.porta_camera || 322);
        dados.porta_ftp = Number(dados.porta_ftp || 990);
        dados.camera_tipo = dados.camera_tipo || 'RTSPS';
        dados.camera_path = dados.camera_path || '';
        dados.url_camera = dados.url_camera || '';
        dados.url_interface = dados.url_interface || '';
        dados.volume_impressao = dados.volume_impressao || '';
        dados.notas = dados.notas || '';

        if (!dados.nome) {
            definirMensagem(msg, 'O nome da impressora é obrigatório.', true);
            return;
        }

        if (!dados.ip) {
            definirMensagem(msg, 'O IP da impressora é obrigatório.', true);
            return;
        }

        definirMensagem(msg, 'A guardar impressora...', false);

        try {
            const resposta = await api3DLocal(
                id ? `/api/impressoras/${id}` : '/api/impressoras',
                {
                    method: id ? 'PUT' : 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify(dados)
                }
            );

            definirMensagem(msg, resposta.mensagem || 'Impressora guardada.', false);
            mostrarToastLocal(resposta.mensagem || 'Impressora guardada.', 'success');

            fecharModalImpressora();

            await carregarImpressoras();

            if (id) {
                await seleccionarImpressora(id);
            } else if (resposta.id) {
                await seleccionarImpressora(resposta.id);
            }

        } catch (err) {
            definirMensagem(msg, err.message, true);
            mostrarToastLocal(err.message, 'error');
        }
    });
}

// =====================================================
// APAGAR IMPRESSORA
// =====================================================

async function apagarImpressora(id) {
    try {
        const resposta = await api3DLocal(`/api/impressoras/${id}`, {
            method: 'DELETE'
        });

        mostrarToastLocal(resposta.mensagem || 'Impressora eliminada.', 'success');

        impressoraSeleccionada = null;
        ultimoStatusRecebido = null;

        await carregarImpressoras();

    } catch (err) {
        mostrarToastLocal(err.message, 'error');
    }
}

// =====================================================
// CONFIRMAÇÃO
// =====================================================

function configurarModalConfirmacao() {
    const modal = document.getElementById('modalConfirmacao');
    const btnSim = document.getElementById('btnConfirmarSim');
    const btnNao = document.getElementById('btnConfirmarNao');

    if (btnSim && !btnSim.dataset.configurado) {
        btnSim.dataset.configurado = '1';

        btnSim.addEventListener('click', async () => {
            const callback = confirmCallback;

            fecharConfirmacao();

            if (typeof callback === 'function') {
                await callback();
            }
        });
    }

    if (btnNao && !btnNao.dataset.configurado) {
        btnNao.dataset.configurado = '1';
        btnNao.addEventListener('click', fecharConfirmacao);
    }

    if (modal && !modal.dataset.configurado) {
        modal.dataset.configurado = '1';

        modal.addEventListener('click', e => {
            if (e.target === modal) {
                fecharConfirmacao();
            }
        });
    }
}

function abrirConfirmacao({ titulo, texto, onConfirm }) {
    const modal = document.getElementById('modalConfirmacao');

    definirTexto('confirmTitulo', titulo || 'Confirmar acção');
    definirTexto('confirmTexto', texto || 'Tens a certeza?');

    confirmCallback = onConfirm;

    if (modal) {
        modal.classList.add('active');
    }
}

function fecharConfirmacao() {
    const modal = document.getElementById('modalConfirmacao');

    if (modal) {
        modal.classList.remove('active');
    }

    confirmCallback = null;
}

// =====================================================
// FULLSCREEN
// =====================================================

function alternarFullscreenPainel() {
    const painel = document.getElementById('painelImpressora');

    if (!painel) return;

    if (!document.fullscreenElement) {
        painel.classList.add('printer-fullscreen');

        if (typeof painel.requestFullscreen === 'function') {
            painel.requestFullscreen().catch(() => {
                painel.classList.add('printer-fullscreen');
            });
        }

        return;
    }

    if (typeof document.exitFullscreen === 'function') {
        document.exitFullscreen();
    }
}

document.addEventListener('fullscreenchange', () => {
    const painel = document.getElementById('painelImpressora');

    if (!painel) return;

    if (!document.fullscreenElement) {
        painel.classList.remove('printer-fullscreen');
    } else {
        painel.classList.add('printer-fullscreen');
    }
});
// =====================================================
// HELPERS LOCAIS
// =====================================================

if (typeof window.CSS === 'undefined') {
    window.CSS = {};
}

if (typeof window.CSS.escape !== 'function') {
    window.CSS.escape = function (valor) {
        return String(valor || '').replace(/["\\]/g, '\\$&');
    };
}

function definirTexto(id, valor) {
    const el = document.getElementById(id);

    if (!el) return;

    el.textContent = valor ?? '';
}

function definirMensagem(el, texto, erro = false) {
    if (!el) return;

    el.textContent = texto || '';
    el.classList.toggle('erro', Boolean(erro));
    el.classList.toggle('error', Boolean(erro));
}

function preencherCampo(form, nome, valor) {
    if (!form || !form.elements[nome]) return;

    form.elements[nome].value = valor ?? '';
}

function obterDadosFormularioLocal(form) {
    const dados = {};
    const formData = new FormData(form);

    for (const [chave, valor] of formData.entries()) {
        if (dados[chave] !== undefined) {
            if (!Array.isArray(dados[chave])) {
                dados[chave] = [dados[chave]];
            }

            dados[chave].push(valor);
        } else {
            dados[chave] = valor;
        }
    }

    return dados;
}

async function api3DLocal(url, opcoes = {}) {
    if (typeof window.api3D === 'function') {
        return window.api3D(url, opcoes);
    }

    const resposta = await fetch(url, opcoes);

    let dados = null;

    try {
        dados = await resposta.json();
    } catch {
        dados = null;
    }

    if (!resposta.ok) {
        throw new Error(
            dados?.erro ||
            dados?.message ||
            `Erro HTTP ${resposta.status}`
        );
    }

    return dados;
}

function mostrarToastLocal(mensagem, tipo = 'info') {
    if (typeof window.mostrarToast === 'function') {
        window.mostrarToast(mensagem, tipo);
        return;
    }

    const toast = document.createElement('div');

    toast.className = `toast-local toast-${tipo}`;
    toast.textContent = mensagem;

    toast.style.position = 'fixed';
    toast.style.right = '18px';
    toast.style.bottom = '18px';
    toast.style.zIndex = '99999';
    toast.style.maxWidth = '420px';
    toast.style.padding = '12px 14px';
    toast.style.borderRadius = '14px';
    toast.style.fontSize = '13px';
    toast.style.fontWeight = '800';
    toast.style.color = '#fff';

    toast.style.background = tipo === 'error'
        ? 'rgba(239, 68, 68, 0.95)'
        : tipo === 'success'
            ? 'rgba(16, 185, 129, 0.95)'
            : 'rgba(30, 41, 59, 0.95)';

    toast.style.boxShadow = '0 18px 40px rgba(0,0,0,0.35)';

    document.body.appendChild(toast);

    setTimeout(() => {
        toast.remove();
    }, 3600);
}

function escapeHtmlLocal(valor) {
    if (typeof window.escapeHtml === 'function') {
        return window.escapeHtml(valor);
    }

    return String(valor ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');
}

function estadoBadgeLocal(estado) {
    if (typeof window.estadoBadge === 'function') {
        return window.estadoBadge(estado);
    }

    const e = String(estado || '').toLowerCase();

    if (
        e.includes('imprimir') ||
        e.includes('printing') ||
        e.includes('running') ||
        e.includes('preparar') ||
        e.includes('aquecer') ||
        e.includes('calibrar')
    ) {
        return 'warning';
    }

    if (
        e.includes('online') ||
        e.includes('conclu') ||
        e.includes('idle') ||
        e.includes('pausa')
    ) {
        return 'success';
    }

    if (
        e.includes('erro') ||
        e.includes('error') ||
        e.includes('falha') ||
        e.includes('indisponível')
    ) {
        return 'danger';
    }

    return 'gray';
}

function obterValorPorCaminho(obj, caminho) {
    if (!obj || !caminho) return undefined;

    const partes = String(caminho).split('.');
    let actual = obj;

    for (const parte of partes) {
        if (actual === null || actual === undefined) {
            return undefined;
        }

        actual = actual[parte];
    }

    return actual;
}

function obterPrimeiroValorValidoDeCampos(obj, campos) {
    for (const campo of campos) {
        const valor = obterValorPorCaminho(obj, campo);

        if (valor !== null && valor !== undefined && valor !== '') {
            return valor;
        }
    }

    return null;
}

function obterPrimeiroTextoValidoDeCampos(obj, campos) {
    const valor = obterPrimeiroValorValidoDeCampos(obj, campos);

    if (valor === null || valor === undefined || valor === '') {
        return '';
    }

    return String(valor);
}

function obterPrimeiroNumeroValidoDeCampos(obj, campos) {
    for (const campo of campos) {
        const valor = obterValorPorCaminho(obj, campo);

        if (valor === null || valor === undefined || valor === '') continue;

        const numero = Number(valor);

        if (Number.isFinite(numero)) {
            return numero;
        }
    }

    return null;
}

function normalizarPercentagem(valor) {
    if (valor === null || valor === undefined || valor === '') {
        return null;
    }

    let numero = Number(valor);

    if (!Number.isFinite(numero)) {
        return null;
    }

    if (numero > 0 && numero <= 1) {
        numero = numero * 100;
    }

    return Math.max(0, Math.min(100, numero));
}

function formatarPercentagemOuTexto(valor) {
    if (valor === null || valor === undefined || valor === '') {
        return '--';
    }

    if (typeof valor === 'string' && valor.includes('%')) {
        return valor;
    }

    const numero = Number(valor);

    if (!Number.isFinite(numero)) {
        return String(valor);
    }

    let percentagem = numero;

    if (numero > 0 && numero <= 1) {
        percentagem = numero * 100;
    } else if (numero > 100 && numero <= 255) {
        percentagem = (numero / 255) * 100;
    }

    percentagem = Math.max(0, Math.min(100, percentagem));

    return `${Math.round(percentagem)}%`;
}

function formatarTemperatura(valor) {
    if (valor === null || valor === undefined || valor === '') {
        return '--';
    }

    const numero = Number(valor);

    if (!Number.isFinite(numero)) {
        return '--';
    }

    return `${numero.toFixed(0)} ºC`;
}

function formatarInteiro(valor) {
    if (valor === null || valor === undefined || valor === '') {
        return '--';
    }

    const numero = Number(valor);

    if (!Number.isFinite(numero)) {
        return '--';
    }

    return `${Math.round(numero)}`;
}

function formatarMm(valor) {
    if (valor === null || valor === undefined || valor === '') {
        return '--';
    }

    const numero = Number(valor);

    if (!Number.isFinite(numero)) {
        return '--';
    }

    if (numero >= 100) {
        return `${numero.toFixed(0)} mm`;
    }

    return `${numero.toFixed(2)} mm`;
}

function formatarDuracaoMinutos(minutos) {
    const total = Math.max(0, Math.round(Number(minutos || 0)));

    if (total < 60) {
        return `${total} min`;
    }

    const horas = Math.floor(total / 60);
    const mins = total % 60;

    if (mins === 0) {
        return `${horas} h`;
    }

    return `${horas} h ${mins} min`;
}

function obterHoraFimEstimada(status, tempoRestanteMinutos) {
    const valor = obterPrimeiroValorValidoDeCampos(status, [
        'hora_fim_estimada',
        'fim_estimado',
        'estimated_finish_time',
        'finish_time',
        'end_time'
    ]);

    if (valor) {
        const formatado = formatarDataHoraCurta(valor);

        if (formatado) {
            return formatado;
        }
    }

    if (tempoRestanteMinutos !== null && tempoRestanteMinutos !== undefined) {
        const fim = new Date(Date.now() + Number(tempoRestanteMinutos) * 60 * 1000);

        return fim.toLocaleTimeString('pt-PT', {
            hour: '2-digit',
            minute: '2-digit'
        });
    }

    return '--';
}

function formatarDataHora(data) {
    if (!data) return '';

    try {
        const d = new Date(data);

        if (Number.isNaN(d.getTime())) {
            return String(data);
        }

        return d.toLocaleString('pt-PT', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
        });

    } catch {
        return String(data);
    }
}

function formatarDataHoraCurta(data) {
    if (!data) return '';

    try {
        const d = new Date(data);

        if (Number.isNaN(d.getTime())) {
            return String(data);
        }

        return d.toLocaleTimeString('pt-PT', {
            hour: '2-digit',
            minute: '2-digit'
        });

    } catch {
        return String(data);
    }
}

function formatarTamanho(bytes) {
    const valor = Number(bytes || 0);

    if (!Number.isFinite(valor) || valor <= 0) {
        return '0 B';
    }

    const unidades = ['B', 'KB', 'MB', 'GB', 'TB'];

    const indice = Math.min(
        Math.floor(Math.log(valor) / Math.log(1024)),
        unidades.length - 1
    );

    const tamanho = valor / Math.pow(1024, indice);

    if (indice === 0) {
        return `${Math.round(tamanho)} ${unidades[indice]}`;
    }

    return `${tamanho.toFixed(2)} ${unidades[indice]}`;
}

function formatarBobineAtiva(bobine) {
    if (!bobine || typeof bobine !== 'object') {
        return '';
    }

    const partes = [];

    if (bobine.ams_id !== undefined && bobine.ams_id !== null) {
        partes.push(`AMS ${bobine.ams_id}`);
    }

    if (bobine.id !== undefined && bobine.id !== null) {
        partes.push(`Slot ${bobine.id}`);
    }

    if (bobine.material) {
        partes.push(bobine.material);
    }

    return partes.join(' · ');
}

function normalizarCorParaCss(cor) {
    const valor = String(cor || '').trim();

    if (!valor) return '';

    if (/^#[0-9a-fA-F]{6}$/.test(valor)) {
        return valor;
    }

    if (/^[0-9a-fA-F]{6}$/.test(valor)) {
        return `#${valor}`;
    }

    if (/^[0-9a-fA-F]{8}$/.test(valor)) {
        return `#${valor.substring(0, 6)}`;
    }

    return '';
}

// =====================================================
// HELPERS PARA ESCONDER CAMPOS SEM INFORMAÇÃO
// =====================================================

function temInformacao(valor) {
    if (valor === null || valor === undefined) return false;

    if (typeof valor === 'boolean') {
        return valor === true;
    }

    if (typeof valor === 'number') {
        return Number.isFinite(valor);
    }

    if (Array.isArray(valor)) {
        return valor.length > 0;
    }

    if (typeof valor === 'object') {
        return Object.keys(valor).length > 0;
    }

    const texto = String(valor).trim();

    if (!texto) return false;

    const vazios = [
        '-',
        '--',
        '---',
        'null',
        'undefined',
        'nan',
        'sem dados',
        'sem ams',
        'sem alertas',
        'sem alertas activos',
        'sem alertas activos.',
        'não disponível',
        'indisponível',
        'offline'
    ];

    return !vazios.includes(texto.toLowerCase());
}

function mostrarOuEsconderCardPorId(id, deveMostrar) {
    const el = document.getElementById(id);

    if (!el) return;

    const card = el.closest('.info-item');

    if (!card) return;

    card.style.display = deveMostrar ? '' : 'none';
}

function mostrarOuEsconderCardPorValores(id, valores) {
    const lista = Array.isArray(valores)
        ? valores
        : [valores];

    const deveMostrar = lista.some(valor => temInformacao(valor));

    mostrarOuEsconderCardPorId(id, deveMostrar);
}

function mostrarOuEsconderLinhaPorId(id, valor) {
    const el = document.getElementById(id);

    if (!el) return;

    const linha = el.closest('.status-line');

    if (!linha) return;

    linha.style.display = temInformacao(valor) ? '' : 'none';
}

// =====================================================
// ATALHOS DE TECLADO
// =====================================================

document.addEventListener('keydown', e => {
    const tecla = String(e.key || '').toLowerCase();

    if (tecla === 'escape') {
        fecharModalImpressora();
        fecharConfirmacao();

        if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
            document.exitFullscreen();
        }
    }

    if (tecla === 'f' && impressoraSeleccionada) {
        const foco = document.activeElement;
        const tag = String(foco?.tagName || '').toLowerCase();

        if (tag !== 'input' && tag !== 'textarea' && tag !== 'select') {
            alternarFullscreenPainel();
        }
    }

    if (tecla === 'r' && impressoraSeleccionada) {
        const foco = document.activeElement;
        const tag = String(foco?.tagName || '').toLowerCase();

        if (tag !== 'input' && tag !== 'textarea' && tag !== 'select') {
            carregarStatusImpressora();
        }
    }
});

// =====================================================
// LIMPEZA AO SAIR DA PÁGINA
// =====================================================

window.addEventListener('beforeunload', () => {
    pararAutoRefreshStatus();
});

// =====================================================
// EXPORTS PARA DEBUG NO BROWSER
// =====================================================

window.Impressoras3DManager = {
    carregarImpressoras,
    seleccionarImpressora,
    carregarStatusImpressora,
    carregarFicheirosRemotos,
    carregarTimelapses,
    renderizarCamera,
    enviarComandoImpressora,

    get impressoraSeleccionada() {
        return impressoraSeleccionada;
    },

    get impressorasCache() {
        return impressorasCache;
    },

    get ultimoStatusRecebido() {
        return ultimoStatusRecebido;
    }
};