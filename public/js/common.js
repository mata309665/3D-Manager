// =====================================================
// 3D MANAGER - COMMON.JS
// Fundo animado, helpers globais, toast e IA3D tipo assistente fixo
// =====================================================

'use strict';

// =====================================================
// ESTADO GLOBAL
// =====================================================
const Common3DManager = {
    estrelasCanvas: null,
    estrelasCtx: null,
    estrelas: [],
    estrelasAnimacao: null,

    mouse: {
        x: 0,
        y: 0
    },

    ia: {
        dragging: false,
        resizing: false,
        offsetX: 0,
        offsetY: 0,
        startWidth: 0,
        startHeight: 0,
        startMouseX: 0,
        startMouseY: 0,
        historico: []
    }
};

// =====================================================
// INICIALIZAÇÃO
// =====================================================
document.addEventListener('DOMContentLoaded', () => {
    criarCamadasDeFundo();
    iniciarFundoEstrelas();

    activarMenuActual();
    iniciarToastGlobal();

    criarIA3DAutomatica();
    iniciarIA3D();

    configurarAtalhosGlobais();
});

// =====================================================
// FUNDO DINÂMICO COM ESTRELAS / PARTÍCULAS
// =====================================================
function criarCamadasDeFundo() {
    if (!document.querySelector('.background-glow')) {
        const glow = document.createElement('div');
        glow.className = 'background-glow';
        document.body.prepend(glow);
    }

    if (!document.querySelector('.background-texture')) {
        const texture = document.createElement('div');
        texture.className = 'background-texture';
        document.body.prepend(texture);
    }

    if (!document.querySelector('.background-noise')) {
        const noise = document.createElement('div');
        noise.className = 'background-noise';
        document.body.prepend(noise);
    }

    if (!document.getElementById('stars-bg')) {
        const canvas = document.createElement('canvas');
        canvas.id = 'stars-bg';
        canvas.className = 'stars-bg';
        document.body.prepend(canvas);
    }
}

function iniciarFundoEstrelas() {
    const canvas = document.getElementById('stars-bg');

    if (!canvas) return;

    Common3DManager.estrelasCanvas = canvas;
    Common3DManager.estrelasCtx = canvas.getContext('2d');

    ajustarCanvasEstrelas();
    criarEstrelas();

    window.addEventListener('resize', () => {
        ajustarCanvasEstrelas();
        criarEstrelas();
    });

    window.addEventListener('mousemove', e => {
        Common3DManager.mouse.x = e.clientX;
        Common3DManager.mouse.y = e.clientY;
    });

    animarEstrelas();
}

function ajustarCanvasEstrelas() {
    const canvas = Common3DManager.estrelasCanvas;

    if (!canvas) return;

    const ratio = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.floor(window.innerWidth * ratio);
    canvas.height = Math.floor(window.innerHeight * ratio);

    canvas.style.width = `${window.innerWidth}px`;
    canvas.style.height = `${window.innerHeight}px`;

    const ctx = Common3DManager.estrelasCtx;

    if (ctx) {
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    }
}

function criarEstrelas() {
    const largura = window.innerWidth;
    const altura = window.innerHeight;

    const area = largura * altura;
    const quantidade = Math.max(75, Math.min(210, Math.floor(area / 10500)));

    Common3DManager.estrelas = [];

    for (let i = 0; i < quantidade; i++) {
        Common3DManager.estrelas.push({
            x: Math.random() * largura,
            y: Math.random() * altura,
            raio: Math.random() * 1.8 + 0.35,
            brilho: Math.random() * 0.55 + 0.20,
            velocidadeX: (Math.random() - 0.5) * 0.055,
            velocidadeY: (Math.random() - 0.5) * 0.055,
            pulso: Math.random() * Math.PI * 2,
            pulsoVel: Math.random() * 0.012 + 0.004,
            cor: escolherCorEstrela()
        });
    }
}

function escolherCorEstrela() {
    const cores = [
        '110, 182, 255',
        '154, 125, 255',
        '99, 255, 208',
        '255, 255, 255'
    ];

    return cores[Math.floor(Math.random() * cores.length)];
}

function animarEstrelas() {
    const canvas = Common3DManager.estrelasCanvas;
    const ctx = Common3DManager.estrelasCtx;

    if (!canvas || !ctx) return;

    const largura = window.innerWidth;
    const altura = window.innerHeight;

    ctx.clearRect(0, 0, largura, altura);

    desenharNuvensLuminosas(ctx, largura, altura);
    actualizarEDesenharEstrelas(ctx, largura, altura);
    desenharLigacoesSuaves(ctx);

    Common3DManager.estrelasAnimacao = requestAnimationFrame(animarEstrelas);
}

function desenharNuvensLuminosas(ctx, largura, altura) {
    const tempo = Date.now() * 0.00008;

    const pontos = [
        {
            x: largura * (0.18 + Math.sin(tempo) * 0.018),
            y: altura * (0.24 + Math.cos(tempo * 1.2) * 0.018),
            r: Math.min(largura, altura) * 0.42,
            cor: '110, 182, 255',
            opacidade: 0.055
        },
        {
            x: largura * (0.82 + Math.cos(tempo * 1.1) * 0.018),
            y: altura * (0.18 + Math.sin(tempo * 0.9) * 0.018),
            r: Math.min(largura, altura) * 0.38,
            cor: '154, 125, 255',
            opacidade: 0.045
        },
        {
            x: largura * (0.56 + Math.sin(tempo * 0.7) * 0.014),
            y: altura * (0.86 + Math.cos(tempo * 1.4) * 0.014),
            r: Math.min(largura, altura) * 0.34,
            cor: '99, 255, 208',
            opacidade: 0.030
        }
    ];

    pontos.forEach(ponto => {
        const grad = ctx.createRadialGradient(
            ponto.x,
            ponto.y,
            0,
            ponto.x,
            ponto.y,
            ponto.r
        );

        grad.addColorStop(0, `rgba(${ponto.cor}, ${ponto.opacidade})`);
        grad.addColorStop(0.45, `rgba(${ponto.cor}, ${ponto.opacidade * 0.35})`);
        grad.addColorStop(1, `rgba(${ponto.cor}, 0)`);

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(ponto.x, ponto.y, ponto.r, 0, Math.PI * 2);
        ctx.fill();
    });
}

function actualizarEDesenharEstrelas(ctx, largura, altura) {
    const mouse = Common3DManager.mouse;

    Common3DManager.estrelas.forEach(estrela => {
        estrela.x += estrela.velocidadeX;
        estrela.y += estrela.velocidadeY;
        estrela.pulso += estrela.pulsoVel;

        if (estrela.x < -20) estrela.x = largura + 20;
        if (estrela.x > largura + 20) estrela.x = -20;
        if (estrela.y < -20) estrela.y = altura + 20;
        if (estrela.y > altura + 20) estrela.y = -20;

        const dx = estrela.x - mouse.x;
        const dy = estrela.y - mouse.y;
        const distanciaMouse = Math.sqrt(dx * dx + dy * dy);

        let boost = 0;

        if (distanciaMouse < 160) {
            boost = (160 - distanciaMouse) / 160;
        }

        const pulso = (Math.sin(estrela.pulso) + 1) / 2;
        const opacidade = Math.min(1, estrela.brilho + pulso * 0.22 + boost * 0.28);
        const raio = estrela.raio + boost * 1.1;

        ctx.beginPath();
        ctx.arc(estrela.x, estrela.y, raio, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${estrela.cor}, ${opacidade})`;
        ctx.fill();

        if (opacidade > 0.58) {
            const glow = ctx.createRadialGradient(
                estrela.x,
                estrela.y,
                0,
                estrela.x,
                estrela.y,
                raio * 8
            );

            glow.addColorStop(0, `rgba(${estrela.cor}, ${opacidade * 0.22})`);
            glow.addColorStop(1, `rgba(${estrela.cor}, 0)`);

            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(estrela.x, estrela.y, raio * 8, 0, Math.PI * 2);
            ctx.fill();
        }
    });
}

function desenharLigacoesSuaves(ctx) {
    const estrelas = Common3DManager.estrelas;
    const maxDistancia = 125;

    for (let i = 0; i < estrelas.length; i++) {
        for (let j = i + 1; j < estrelas.length; j++) {
            const a = estrelas[i];
            const b = estrelas[j];

            const dx = a.x - b.x;
            const dy = a.y - b.y;
            const distancia = Math.sqrt(dx * dx + dy * dy);

            if (distancia < maxDistancia) {
                const opacidade = (1 - distancia / maxDistancia) * 0.065;

                ctx.beginPath();
                ctx.moveTo(a.x, a.y);
                ctx.lineTo(b.x, b.y);
                ctx.strokeStyle = `rgba(110, 182, 255, ${opacidade})`;
                ctx.lineWidth = 1;
                ctx.stroke();
            }
        }
    }
}

// =====================================================
// IA3D AUTOMÁTICA - TIPO CLIPPY MODERNO
// =====================================================
function criarIA3DAutomatica() {
    if (document.getElementById('ia3dAssistant')) {
        return;
    }

    const wrapper = document.createElement('div');
    wrapper.id = 'ia3dAssistant';
    wrapper.className = 'ia3d-assistant';

    wrapper.innerHTML = `
        <div id="ia3dBubble" class="ia3d-bubble" title="Abrir IA3D">
            <div class="ia3d-bubble-glow"></div>

            <div class="ia3d-character">
                <div class="ia3d-character-eye left"></div>
                <div class="ia3d-character-eye right"></div>
                <div class="ia3d-character-mouth"></div>
                <div class="ia3d-character-clip"></div>
            </div>

            <div class="ia3d-bubble-label">
                IA3D
            </div>
        </div>

        <div id="ia3dChat" class="ia3d-chat">
            <div class="ia3d-header">
                <div class="ia3d-title">
                    <div class="ia3d-icon">
                        <svg width="21" height="21" viewBox="0 0 24 24" fill="none">
                            <path d="M12 2L14.2 8.2L21 10.5L14.2 12.8L12 19L9.8 12.8L3 10.5L9.8 8.2L12 2Z" fill="white"/>
                            <path d="M18.5 15L19.4 17.4L22 18.3L19.4 19.2L18.5 21.5L17.6 19.2L15 18.3L17.6 17.4L18.5 15Z" fill="white" opacity="0.72"/>
                        </svg>
                    </div>

                    <div>
                        <strong>IA3D</strong>
                        <span>Assistente técnica ligada à base de dados</span>
                    </div>
                </div>

                <div class="ia3d-window-actions">
                    <button id="ia3dRefreshContext" class="ia3d-action-btn" type="button" title="Actualizar contexto">⟳</button>
                    <button id="ia3dMinimize" class="ia3d-action-btn" type="button" title="Minimizar">—</button>
                    <button id="ia3dClose" class="ia3d-action-btn danger" type="button" title="Fechar">×</button>
                </div>
            </div>

            <div class="ia3d-context-strip">
                <span id="ia3dContextStatus">Ligado ao 3D Manager</span>
                <span id="ia3dPageStatus"></span>
            </div>

            <div id="ia3dMessages" class="ia3d-body"></div>

            <div class="ia3d-suggestions">
                <button type="button" data-ia-sugestao="Mostra-me o resumo da base de dados.">Resumo</button>
                <button type="button" data-ia-sugestao="Quais são as encomendas mais atrasadas?">Atrasos</button>
                <button type="button" data-ia-sugestao="Que filamentos tenho registados?">Filamentos</button>
                <button type="button" data-ia-sugestao="Que impressoras estão registadas?">Impressoras</button>
            </div>

            <div class="ia3d-input-area">
                <input id="ia3dInput" type="text" placeholder="Pergunta à IA3D sobre a tua oficina...">
                <button id="ia3dSend" class="ia3d-send" type="button">Enviar</button>
            </div>

            <div id="ia3dResizeHandle" class="ia3d-resize-handle" title="Redimensionar"></div>
        </div>
    `;

    document.body.appendChild(wrapper);
}

// =====================================================
// IA3D - INICIAR
// =====================================================
function iniciarIA3D() {
    const assistant = document.getElementById('ia3dAssistant');
    const chat = document.getElementById('ia3dChat');
    const bubble = document.getElementById('ia3dBubble');
    const header = chat?.querySelector('.ia3d-header');
    const btnMinimize = document.getElementById('ia3dMinimize');
    const btnClose = document.getElementById('ia3dClose');
    const btnRefresh = document.getElementById('ia3dRefreshContext');
    const input = document.getElementById('ia3dInput');
    const send = document.getElementById('ia3dSend');
    const messages = document.getElementById('ia3dMessages');
    const resizeHandle = document.getElementById('ia3dResizeHandle');

    if (
        !assistant ||
        !chat ||
        !bubble ||
        !header ||
        !btnMinimize ||
        !btnClose ||
        !input ||
        !send ||
        !messages ||
        !resizeHandle
    ) {
        return;
    }

    carregarHistoricoIA3D();
    restaurarEstadoIA3D(chat, bubble);
    actualizarEstadoPaginaIA3D();

    if (!messages.dataset.iniciado) {
        messages.dataset.iniciado = '1';

        if (!Common3DManager.ia.historico.length) {
            adicionarMensagemIA3D(
                'bot',
                'Olá, eu sou a IA3D. Estou ligada à base de dados do 3D Manager e posso ajudar-te com peças, encomendas, filamentos, materiais, impressoras e definições.'
            );
        } else {
            renderizarHistoricoIA3D();
        }
    }

    bubble.addEventListener('click', () => {
        abrirJanelaIA3D(chat, bubble);
    });

    btnMinimize.addEventListener('click', () => {
        minimizarJanelaIA3D(chat, bubble);
    });

    btnClose.addEventListener('click', () => {
        minimizarJanelaIA3D(chat, bubble);
    });

    if (btnRefresh) {
        btnRefresh.addEventListener('click', async () => {
            await actualizarResumoContextoIA3D();
        });
    }

    header.addEventListener('mousedown', e => {
        if (e.target.closest('button')) return;

        Common3DManager.ia.dragging = true;
        Common3DManager.ia.offsetX = e.clientX - chat.offsetLeft;
        Common3DManager.ia.offsetY = e.clientY - chat.offsetTop;

        chat.style.right = 'auto';
        chat.style.bottom = 'auto';
        chat.style.left = `${chat.offsetLeft}px`;
        chat.style.top = `${chat.offsetTop}px`;

        document.body.classList.add('ia3d-moving');
    });

    resizeHandle.addEventListener('mousedown', e => {
        e.preventDefault();
        e.stopPropagation();

        Common3DManager.ia.resizing = true;
        Common3DManager.ia.startWidth = chat.offsetWidth;
        Common3DManager.ia.startHeight = chat.offsetHeight;
        Common3DManager.ia.startMouseX = e.clientX;
        Common3DManager.ia.startMouseY = e.clientY;

        document.body.classList.add('ia3d-resizing');
    });

    document.addEventListener('mousemove', e => {
        if (Common3DManager.ia.dragging) {
            moverIA3D(e, chat);
        }

        if (Common3DManager.ia.resizing) {
            redimensionarIA3D(e, chat);
        }
    });

    document.addEventListener('mouseup', () => {
        if (Common3DManager.ia.dragging) {
            Common3DManager.ia.dragging = false;
            guardarPosicaoIA3D(chat);
            document.body.classList.remove('ia3d-moving');
        }

        if (Common3DManager.ia.resizing) {
            Common3DManager.ia.resizing = false;
            guardarTamanhoIA3D(chat);
            document.body.classList.remove('ia3d-resizing');
        }
    });

    send.addEventListener('click', enviarMensagemIA3D);

    input.addEventListener('keydown', e => {
        if (e.key === 'Enter') {
            e.preventDefault();
            enviarMensagemIA3D();
        }
    });

    document.querySelectorAll('[data-ia-sugestao]').forEach(botao => {
        botao.addEventListener('click', () => {
            const texto = botao.dataset.iaSugestao || '';

            input.value = texto;
            input.focus();
            enviarMensagemIA3D();
        });
    });

    actualizarResumoContextoIA3D();
}

function restaurarEstadoIA3D(chat, bubble) {
    const estado = localStorage.getItem('ia3d_estado') || 'minimizado';
    const left = localStorage.getItem('ia3d_left');
    const top = localStorage.getItem('ia3d_top');
    const width = localStorage.getItem('ia3d_width');
    const height = localStorage.getItem('ia3d_height');

    if (width) {
        chat.style.width = width;
    }

    if (height) {
        chat.style.height = height;
    }

    if (left && top) {
        chat.style.left = left;
        chat.style.top = top;
        chat.style.right = 'auto';
        chat.style.bottom = 'auto';
    }

    if (estado === 'aberto') {
        chat.classList.add('active');
        bubble.classList.add('hidden');
    } else {
        chat.classList.remove('active');
        bubble.classList.remove('hidden');
    }

    garantirIA3DDentroDoEcra(chat);
}

function abrirJanelaIA3D(chat, bubble) {
    if (!chat || !bubble) return;

    chat.classList.add('active');
    bubble.classList.add('hidden');

    localStorage.setItem('ia3d_estado', 'aberto');

    garantirIA3DDentroDoEcra(chat);

    setTimeout(() => {
        const input = document.getElementById('ia3dInput');
        if (input) input.focus();
    }, 100);
}

function minimizarJanelaIA3D(chat, bubble) {
    if (!chat || !bubble) return;

    chat.classList.remove('active');
    bubble.classList.remove('hidden');

    localStorage.setItem('ia3d_estado', 'minimizado');
}

function moverIA3D(e, chat) {
    const margem = 10;
    const maxX = window.innerWidth - chat.offsetWidth - margem;
    const maxY = window.innerHeight - chat.offsetHeight - margem;

    let x = e.clientX - Common3DManager.ia.offsetX;
    let y = e.clientY - Common3DManager.ia.offsetY;

    x = Math.max(margem, Math.min(maxX, x));
    y = Math.max(margem, Math.min(maxY, y));

    chat.style.left = `${x}px`;
    chat.style.top = `${y}px`;
    chat.style.right = 'auto';
    chat.style.bottom = 'auto';
}

function redimensionarIA3D(e, chat) {
    const minWidth = 340;
    const minHeight = 380;
    const maxWidth = Math.min(820, window.innerWidth - 24);
    const maxHeight = Math.min(760, window.innerHeight - 24);

    const deltaX = e.clientX - Common3DManager.ia.startMouseX;
    const deltaY = e.clientY - Common3DManager.ia.startMouseY;

    let width = Common3DManager.ia.startWidth + deltaX;
    let height = Common3DManager.ia.startHeight + deltaY;

    width = Math.max(minWidth, Math.min(maxWidth, width));
    height = Math.max(minHeight, Math.min(maxHeight, height));

    chat.style.width = `${width}px`;
    chat.style.height = `${height}px`;

    garantirIA3DDentroDoEcra(chat);
}

function guardarPosicaoIA3D(chat) {
    localStorage.setItem('ia3d_left', chat.style.left || '');
    localStorage.setItem('ia3d_top', chat.style.top || '');
}

function guardarTamanhoIA3D(chat) {
    localStorage.setItem('ia3d_width', chat.style.width || '');
    localStorage.setItem('ia3d_height', chat.style.height || '');
}

function garantirIA3DDentroDoEcra(chat) {
    if (!chat || !chat.classList.contains('active')) return;

    const margem = 10;
    const rect = chat.getBoundingClientRect();

    let left = rect.left;
    let top = rect.top;

    if (rect.right > window.innerWidth - margem) {
        left = window.innerWidth - rect.width - margem;
    }

    if (rect.bottom > window.innerHeight - margem) {
        top = window.innerHeight - rect.height - margem;
    }

    if (left < margem) left = margem;
    if (top < margem) top = margem;

    chat.style.left = `${left}px`;
    chat.style.top = `${top}px`;
    chat.style.right = 'auto';
    chat.style.bottom = 'auto';

    guardarPosicaoIA3D(chat);
}

// =====================================================
// IA3D - CONTEXTO / HISTÓRICO
// =====================================================
function carregarHistoricoIA3D() {
    try {
        const bruto = localStorage.getItem('ia3d_historico');
        const historico = JSON.parse(bruto || '[]');

        Common3DManager.ia.historico = Array.isArray(historico)
            ? historico.slice(-20)
            : [];

    } catch {
        Common3DManager.ia.historico = [];
    }
}

function guardarHistoricoIA3D() {
    try {
        localStorage.setItem(
            'ia3d_historico',
            JSON.stringify(Common3DManager.ia.historico.slice(-20))
        );
    } catch {
        // Ignorar erro de localStorage
    }
}

function renderizarHistoricoIA3D() {
    const messages = document.getElementById('ia3dMessages');

    if (!messages) return;

    messages.innerHTML = '';

    Common3DManager.ia.historico.forEach(item => {
        adicionarMensagemIA3DVisual(item.tipo, item.texto);
    });

    messages.scrollTop = messages.scrollHeight;
}

function adicionarAoHistoricoIA3D(tipo, texto) {
    Common3DManager.ia.historico.push({
        tipo,
        texto,
        data: new Date().toISOString()
    });

    Common3DManager.ia.historico = Common3DManager.ia.historico.slice(-20);

    guardarHistoricoIA3D();
}

function obterHistoricoParaAPI() {
    return Common3DManager.ia.historico.slice(-12).map(item => ({
        role: item.tipo === 'user' ? 'user' : 'assistant',
        content: item.texto
    }));
}

function obterPaginaActualIA3D() {
    const path = normalizarPath(window.location.pathname);

    const mapa = {
        '/': 'Dashboard',
        '/pecas': 'Ficheiros 3D',
        '/materiais': 'Materiais',
        '/filamentos': 'Filamentos',
        '/encomendas': 'Encomendas',
        '/impressoras': 'Impressoras',
        '/settings': 'Definições'
    };

    return mapa[path] || path;
}

function actualizarEstadoPaginaIA3D() {
    const el = document.getElementById('ia3dPageStatus');

    if (!el) return;

    el.textContent = obterPaginaActualIA3D();
}

async function actualizarResumoContextoIA3D() {
    const status = document.getElementById('ia3dContextStatus');

    if (!status) return;

    status.textContent = 'A actualizar dados...';

    try {
        const contexto = await api3D('/api/ia3d/contexto');
        const resumo = contexto.resumo || {};

        status.textContent = `BD: ${resumo.total_pecas || 0} peças · ${resumo.encomendas_abertas || 0} abertas · ${resumo.total_filamentos || 0} filamentos`;

    } catch (err) {
        status.textContent = 'Contexto indisponível';
        console.error(err);
    }
}

// =====================================================
// IA3D - ENVIAR MENSAGEM
// =====================================================
async function enviarMensagemIA3D() {
    const input = document.getElementById('ia3dInput');
    const send = document.getElementById('ia3dSend');

    if (!input || !send) return;

    const mensagem = input.value.trim();

    if (!mensagem) return;

    input.value = '';
    input.focus();

    adicionarMensagemIA3D('user', mensagem);

    const loadingId = adicionarMensagemIA3DVisual('bot loading', 'A IA3D está a consultar a base de dados...');

    send.disabled = true;
    send.textContent = '...';

    try {
        const dados = await api3D('/api/ia3d', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                mensagem,
                pagina: obterPaginaActualIA3D(),
                historico: obterHistoricoParaAPI()
            })
        });

        removerMensagemIA3D(loadingId);

        adicionarMensagemIA3D(
            'bot',
            dados.resposta || 'Não consegui gerar uma resposta neste momento.'
        );

        await actualizarResumoContextoIA3D();

    } catch (err) {
        removerMensagemIA3D(loadingId);

        adicionarMensagemIA3D(
            'bot',
            `Erro: ${err.message}`
        );

    } finally {
        send.disabled = false;
        send.textContent = 'Enviar';
    }
}

function adicionarMensagemIA3D(tipo, texto) {
    adicionarAoHistoricoIA3D(tipo, texto);
    return adicionarMensagemIA3DVisual(tipo, texto);
}

function adicionarMensagemIA3DVisual(tipo, texto) {
    const messages = document.getElementById('ia3dMessages');

    if (!messages) return null;

    const id = `msg_${Date.now()}_${Math.random().toString(16).slice(2)}`;

    const div = document.createElement('div');
    div.id = id;
    div.className = `ia3d-message ${tipo}`;
    div.textContent = texto;

    messages.appendChild(div);
    messages.scrollTop = messages.scrollHeight;

    return id;
}

function removerMensagemIA3D(id) {
    if (!id) return;

    const el = document.getElementById(id);

    if (el) {
        el.remove();
    }
}

// =====================================================
// NAVEGAÇÃO / MENU ACTIVO
// =====================================================
function activarMenuActual() {
    const caminho = normalizarPath(window.location.pathname);
    const links = document.querySelectorAll('.menu-link, .menu a, .menu button[data-href]');

    links.forEach(link => {
        link.classList.remove('active');

        const href = link.getAttribute('href') || link.dataset.href || '';
        const hrefNormalizado = normalizarPath(href);

        if (hrefNormalizado === caminho) {
            link.classList.add('active');
        }

        if (caminho === '/' && (hrefNormalizado === '/' || hrefNormalizado === '/index.html')) {
            link.classList.add('active');
        }
    });
}

function normalizarPath(path) {
    let p = String(path || '/').trim();

    if (!p.startsWith('/')) {
        p = `/${p}`;
    }

    if (p.endsWith('/') && p.length > 1) {
        p = p.slice(0, -1);
    }

    if (p === '/index.html') {
        return '/';
    }

    return p;
}

// =====================================================
// API GLOBAL
// =====================================================
async function api3D(url, options = {}) {
    const resposta = await fetch(url, options);

    let dados = null;

    try {
        dados = await resposta.json();
    } catch {
        dados = {};
    }

    if (!resposta.ok) {
        throw new Error(dados.erro || 'Erro desconhecido no servidor.');
    }

    return dados;
}

// =====================================================
// HELPERS GLOBAIS
// =====================================================
function formatarEuro(valor) {
    return `${Number(valor || 0).toFixed(2)} €`;
}

function formatarGramas(valor) {
    return `${Number(valor || 0).toFixed(0)} g`;
}

function formatarTamanho(bytes) {
    const valor = Number(bytes || 0);

    if (!valor) return '0 B';

    const gb = valor / 1024 / 1024 / 1024;
    const mb = valor / 1024 / 1024;
    const kb = valor / 1024;

    if (gb >= 1) return `${gb.toFixed(2)} GB`;
    if (mb >= 1) return `${mb.toFixed(2)} MB`;
    if (kb >= 1) return `${kb.toFixed(1)} KB`;

    return `${valor} B`;
}

function estadoBadge(estado) {
    const e = String(estado || '').toLowerCase();

    if (
        e.includes('conclu') ||
        e.includes('entregue') ||
        e.includes('pronta') ||
        e.includes('online') ||
        e.includes('activo') ||
        e.includes('ativa')
    ) {
        return 'green';
    }

    if (
        e.includes('cancel') ||
        e.includes('erro') ||
        e.includes('falha') ||
        e.includes('offline')
    ) {
        return 'red';
    }

    if (
        e.includes('produção') ||
        e.includes('producao') ||
        e.includes('imprimir') ||
        e.includes('pausa') ||
        e.includes('pendente') ||
        e.includes('manutenção') ||
        e.includes('manutencao')
    ) {
        return 'orange';
    }

    return 'gray';
}

function linkOuTraco(url, texto = 'Abrir') {
    const u = String(url || '').trim();

    if (!u) return '-';

    return `<a class="link" href="${escapeHtml(u)}" target="_blank" rel="noopener noreferrer">${escapeHtml(texto)}</a>`;
}

function textoLista(arr) {
    if (!arr || !arr.length) return '-';

    return arr.map(item => escapeHtml(item)).join(', ');
}

function escapeHtml(valor) {
    return String(valor ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');
}

function obterDadosFormulario(form) {
    return Object.fromEntries(new FormData(form).entries());
}

function preencherSelect(select, lista, options = {}) {
    if (!select) return;

    const {
        valueKey = 'id',
        labelKey = 'nome',
        placeholder = '',
        limpar = true
    } = options;

    if (limpar) {
        select.innerHTML = '';
    }

    if (placeholder) {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = placeholder;
        select.appendChild(opt);
    }

    lista.forEach(item => {
        const opt = document.createElement('option');
        opt.value = item[valueKey];
        opt.textContent = item[labelKey];
        select.appendChild(opt);
    });
}

function confirmarApagar(texto = 'Queres mesmo apagar este registo?') {
    return confirm(texto);
}

// =====================================================
// TOAST GLOBAL
// =====================================================
function iniciarToastGlobal() {
    if (!document.getElementById('toastGlobal')) {
        const toast = document.createElement('div');
        toast.id = 'toastGlobal';
        toast.className = 'toast';
        document.body.appendChild(toast);
    }
}

function mostrarToast(mensagem, tipo = 'success', tempo = 3200) {
    const toast = document.getElementById('toastGlobal');

    if (!toast) return;

    toast.className = `toast active ${tipo}`;
    toast.textContent = mensagem;

    clearTimeout(toast._timeout);

    toast._timeout = setTimeout(() => {
        toast.classList.remove('active');
    }, tempo);
}

// =====================================================
// ATALHOS GLOBAIS
// =====================================================
function configurarAtalhosGlobais() {
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
            fecharModaisAbertos();

            const chat = document.getElementById('ia3dChat');
            const bubble = document.getElementById('ia3dBubble');

            if (chat && bubble && chat.classList.contains('active')) {
                minimizarJanelaIA3D(chat, bubble);
            }
        }

        if (e.ctrlKey && e.key.toLowerCase() === 'i') {
            e.preventDefault();

            const chat = document.getElementById('ia3dChat');
            const bubble = document.getElementById('ia3dBubble');

            if (!chat || !bubble) return;

            if (chat.classList.contains('active')) {
                minimizarJanelaIA3D(chat, bubble);
            } else {
                abrirJanelaIA3D(chat, bubble);
            }
        }
    });

    window.addEventListener('resize', () => {
        const chat = document.getElementById('ia3dChat');

        if (chat) {
            garantirIA3DDentroDoEcra(chat);
        }
    });
}

function fecharModaisAbertos() {
    document.querySelectorAll('.modal.active').forEach(modal => {
        modal.classList.remove('active');
    });
}

// =====================================================
// EXPORTAR PARA OUTROS SCRIPTS
// =====================================================
window.api3D = api3D;

window.formatarEuro = formatarEuro;
window.formatarGramas = formatarGramas;
window.formatarTamanho = formatarTamanho;
window.estadoBadge = estadoBadge;
window.linkOuTraco = linkOuTraco;
window.textoLista = textoLista;
window.escapeHtml = escapeHtml;
window.obterDadosFormulario = obterDadosFormulario;
window.preencherSelect = preencherSelect;
window.confirmarApagar = confirmarApagar;
window.mostrarToast = mostrarToast;

window.enviarMensagemIA3D = enviarMensagemIA3D;

window.abrirIA3D = () => {
    const chat = document.getElementById('ia3dChat');
    const bubble = document.getElementById('ia3dBubble');

    if (chat && bubble) {
        abrirJanelaIA3D(chat, bubble);
    }
};

window.minimizarIA3D = () => {
    const chat = document.getElementById('ia3dChat');
    const bubble = document.getElementById('ia3dBubble');

    if (chat && bubble) {
        minimizarJanelaIA3D(chat, bubble);
    }
};