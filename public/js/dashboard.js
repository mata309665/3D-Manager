// =====================================================
// 3D MANAGER - DASHBOARD.JS
// Página: Dashboard
// Dashboard interactivo + navegação SPA + auto-refresh
// =====================================================

'use strict';

(function () {
    // =====================================================
    // ESTADO LOCAL
    // =====================================================

    const DashboardState = {
        dados: null,
        carregado: false,
        aCarregar: false,
        ultimoCarregamento: null,
        intervaloRefresh: null,
        refreshMs: 60000
    };

    // =====================================================
    // INICIALIZAÇÃO
    // =====================================================

    document.addEventListener('DOMContentLoaded', () => {
        iniciarDashboard();
        configurarBotaoIA3D();
        configurarCliquesDashboard();
        configurarAutoRefreshDashboard();
    });

    window.addEventListener('hashchange', () => {
        if (paginaActual() === 'dashboard') {
            carregarDashboard(true);
        }
    });

    window.addEventListener('focus', () => {
        if (paginaActual() === 'dashboard') {
            carregarDashboard(true);
        }
    });

    document.addEventListener('visibilitychange', () => {
        if (!document.hidden && paginaActual() === 'dashboard') {
            carregarDashboard(true);
        }
    });

    async function iniciarDashboard() {
        try {
            await carregarDashboard(true);
        } catch (err) {
            console.error(err);
            toastDashboard(`Erro ao carregar dashboard: ${err.message}`, 'error');
        }
    }

    // =====================================================
    // DASHBOARD
    // =====================================================

    async function carregarDashboard(forcar = false) {
        if (DashboardState.aCarregar) return;

        if (DashboardState.carregado && !forcar) {
            return;
        }

        DashboardState.aCarregar = true;

        try {
            const dados = await fetchJsonDashboard('/api/dashboard');

            DashboardState.dados = dados;
            DashboardState.carregado = true;
            DashboardState.ultimoCarregamento = new Date();

            preencherKPIs(dados);
            preencherResumoOperacional(dados);
            preencherEncomendasDemoradas(dados.mais_demoradas || []);
            preencherImpressorasDashboard(dados.impressoras || []);
            actualizarTituloOperacional(dados);

        } catch (err) {
            console.error(err);
            mostrarErroDashboard(err.message || 'Erro ao carregar dashboard.');

        } finally {
            DashboardState.aCarregar = false;
        }
    }

    function recarregarDashboard() {
        return carregarDashboard(true);
    }

    // =====================================================
    // KPI
    // =====================================================

    function preencherKPIs(dados) {
        definirTexto('kpiPecas', dados.total_pecas || 0);
        definirTexto('kpiMateriais', dados.total_materiais || 0);
        definirTexto('kpiFilamentos', dados.total_filamentos || 0);
        definirTexto('kpiAbertas', dados.encomendas_abertas || 0);
        definirTexto('kpiImpressoras', dados.total_impressoras || 0);
    }

    function configurarCliquesDashboard() {
        const mapaKpis = [
            {
                id: 'kpiPecas',
                pagina: 'pecas',
                titulo: 'Abrir biblioteca de ficheiros 3D'
            },
            {
                id: 'kpiMateriais',
                pagina: 'materiais',
                titulo: 'Abrir materiais'
            },
            {
                id: 'kpiFilamentos',
                pagina: 'filamentos',
                titulo: 'Abrir filamentos'
            },
            {
                id: 'kpiAbertas',
                pagina: 'encomendas',
                titulo: 'Abrir encomendas'
            },
            {
                id: 'kpiImpressoras',
                pagina: 'impressoras',
                titulo: 'Abrir impressoras'
            }
        ];

        mapaKpis.forEach(item => {
            const numero = document.getElementById(item.id);
            const card = numero?.closest('.kpi-card');

            if (!card) return;

            card.dataset.gotoPage = item.pagina;
            card.title = item.titulo;
            card.style.cursor = 'pointer';
            card.setAttribute('role', 'button');
            card.setAttribute('tabindex', '0');

            card.addEventListener('click', () => {
                navegarParaPagina(item.pagina, {
                    refresh: true
                });
            });

            card.addEventListener('keydown', event => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();

                    navegarParaPagina(item.pagina, {
                        refresh: true
                    });
                }
            });
        });

        document.addEventListener('click', event => {
            const alvoPagina = event.target.closest('[data-dashboard-page]');

            if (alvoPagina) {
                event.preventDefault();

                navegarParaPagina(alvoPagina.dataset.dashboardPage, {
                    refresh: true
                });

                return;
            }

            const encomenda = event.target.closest('[data-dashboard-encomenda-id]');

            if (encomenda) {
                event.preventDefault();

                navegarParaPagina('encomendas', {
                    refresh: true,
                    encomendaId: encomenda.dataset.dashboardEncomendaId
                });

                return;
            }

            const impressora = event.target.closest('[data-dashboard-impressora-id]');

            if (impressora) {
                event.preventDefault();

                navegarParaPagina('impressoras', {
                    refresh: true,
                    impressoraId: impressora.dataset.dashboardImpressoraId
                });
            }
        });
    }

    // =====================================================
    // RESUMO OPERACIONAL
    // =====================================================

    function preencherResumoOperacional(dados) {
        const abertas = Number(dados.encomendas_abertas || 0);
        const atrasadas = Number(dados.encomendas_atrasadas || 0);
        const urgentes = Number(dados.encomendas_urgentes || 0);
        const impressoras = Number(dados.total_impressoras || 0);
        const pecas = Number(dados.total_pecas || 0);
        const filamentos = Number(dados.total_filamentos || 0);

        definirTexto('pedidosActivos', abertas);
        definirTexto('materiaisRegistados', dados.total_materiais || 0);
        definirTexto('filamentosRegistados', dados.total_filamentos || 0);

        definirTexto('stockBaixoDashboard', obterStockBaixoTotal(dados));
        definirTexto('valorStockDashboard', formatarEuro(obterValorStockTotal(dados)));

        let estado = 'Operacional';

        if (impressoras === 0) {
            estado = 'Sem impressoras registadas';
        }

        if (pecas === 0) {
            estado = 'Sem peças 3D registadas';
        }

        if (filamentos === 0) {
            estado = 'Sem filamentos registados';
        }

        if (abertas >= 10) {
            estado = 'Carga elevada';
        }

        if (urgentes > 0) {
            estado = 'Pedidos urgentes activos';
        }

        if (atrasadas > 0) {
            estado = 'Existem entregas atrasadas';
        }

        definirTexto('estadoGeral', estado);
    }

    function actualizarTituloOperacional(dados) {
        const pill = document.querySelector('#page-dashboard .server-pill');

        if (!pill) return;

        const abertas = Number(dados.encomendas_abertas || 0);
        const atrasadas = Number(dados.encomendas_atrasadas || 0);

        if (atrasadas > 0) {
            pill.textContent = `● ${atrasadas} entrega(s) atrasada(s)`;
            return;
        }

        if (abertas > 0) {
            pill.textContent = `● ${abertas} encomenda(s) activa(s)`;
            return;
        }

        pill.textContent = '● Servidor local activo';
    }

    function obterStockBaixoTotal(dados) {
        return Number(dados.materiais_stock_baixo || 0) +
            Number(dados.filamentos_quase_vazios || 0);
    }

    function obterValorStockTotal(dados) {
        return Number(
            dados.valor_stock_total ||
            (
                Number(dados.valor_stock_materiais || 0) +
                Number(dados.valor_stock_filamentos || 0)
            ) ||
            0
        );
    }

    // =====================================================
    // ENCOMENDAS MAIS DEMORADAS
    // =====================================================

    function preencherEncomendasDemoradas(lista) {
        const tbody = document.getElementById('listaDashboard');

        if (!tbody) return;

        if (!lista.length) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="8" class="empty">
                        Ainda não existem encomendas em aberto.
                        <br>
                        <button
                            class="btn-secondary"
                            type="button"
                            data-dashboard-page="encomendas"
                            style="margin-top: 12px;"
                        >
                            Criar nova encomenda
                        </button>
                    </td>
                </tr>
            `;

            return;
        }

        tbody.innerHTML = lista.map(encomenda => {
            const prioridade = encomenda.prioridade || 'Normal';
            const entrega = encomenda.data_entrega_prevista || encomenda.data_entrega || '-';
            const preco = encomenda.preco_final ?? encomenda.preco_estimado ?? 0;

            return `
                <tr
                    class="dashboard-click-row"
                    data-dashboard-encomenda-id="${escapeHtml(encomenda.id || '')}"
                    title="Abrir encomendas"
                    style="cursor:pointer;"
                >
                    <td>
                        <strong>${escapeHtml(encomenda.cliente || '-')}</strong>
                        <br>
                        <span class="hint">${escapeHtml(encomenda.contacto || '')}</span>
                    </td>

                    <td>
                        <span class="badge ${estadoBadge(encomenda.estado)}">
                            ${escapeHtml(encomenda.estado || 'Pendente')}
                        </span>
                    </td>

                    <td>
                        <span class="badge-prioridade ${classePrioridade(prioridade)}">
                            ${escapeHtml(prioridade)}
                        </span>
                    </td>

                    <td>${escapeHtml(encomenda.material || '-')}</td>

                    <td>${formatarGramas(encomenda.peso_gramas)}</td>

                    <td><strong>${formatarEuro(preco)}</strong></td>

                    <td>${escapeHtml(entrega)}</td>

                    <td>
                        <span class="badge orange">
                            ${Number(encomenda.dias_aberta || 0)} dias
                        </span>
                    </td>
                </tr>
            `;
        }).join('');
    }

    // =====================================================
    // IMPRESSORAS DASHBOARD
    // =====================================================

function preencherImpressorasDashboard(lista) {
    const box = document.getElementById('listaImpressorasDashboard');

    if (!box) return;

    if (!lista.length) {
        box.innerHTML = `
            <p class="text-muted">
                Ainda não existem impressoras registadas.
            </p>

            <button
                class="btn-secondary"
                type="button"
                data-dashboard-page="impressoras"
                style="display:inline-flex; margin-top:10px;"
            >
                Adicionar impressora
            </button>
        `;

        return;
    }

    box.innerHTML = lista.map(impressora => {
        const estado = impressora.estado || 'Offline';
        const ultimoEstado = impressora.ultimo_estado || {};

        const progressoRaw = ultimoEstado.progresso ?? impressora.progresso ?? null;

        const progresso = progressoRaw !== null && progressoRaw !== undefined
            ? Math.max(0, Math.min(100, Number(progressoRaw || 0)))
            : 0;

        const temProgresso = progressoRaw !== null && progressoRaw !== undefined;

        const classeProgresso = obterClasseProgressoDashboard(progresso, estado);
        const textoProgresso = temProgresso
            ? `${progresso.toFixed(0)}%`
            : '--';

        const ficheiroActual =
            ultimoEstado.ficheiro_actual ||
            impressora.ficheiro_actual ||
            '';

        const tempoRestante =
            ultimoEstado.tempo_restante_minutos ??
            impressora.tempo_restante_minutos ??
            null;

        return `
            <div
                class="printer-dashboard-item printer-progress-card ${classeProgresso}"
                data-dashboard-impressora-id="${escapeHtml(impressora.id || '')}"
                title="Abrir painel da impressora"
                style="--printer-progress:${progresso}%; --printer-progress-alpha:${progresso / 100}; cursor:pointer;"
            >
                <div class="printer-progress-bg"></div>
                <div class="printer-progress-shine"></div>

                <div class="printer-dashboard-main">
                    <span class="printer-dashboard-modelo">
                        ${escapeHtml(impressora.modelo || impressora.tipo || 'Impressora 3D')}
                    </span>

                    <strong class="printer-dashboard-nome">
                        ${escapeHtml(impressora.nome || '-')}
                    </strong>

                    <div class="printer-dashboard-meta">
                        ${
                            impressora.ip
                                ? `<span>IP: ${escapeHtml(impressora.ip)}</span>`
                                : `<span>Sem IP configurado</span>`
                        }

                        ${
                            ficheiroActual
                                ? `<span>Ficheiro: ${escapeHtml(ficheiroActual)}</span>`
                                : ''
                        }

                        ${
                            tempoRestante !== null
                                ? `<span>Falta: ${Number(tempoRestante).toFixed(0)} min</span>`
                                : ''
                        }
                    </div>
                </div>

                <div class="printer-dashboard-side">
                    <span class="badge ${estadoBadge(estado)}">
                        ${escapeHtml(estado)}
                    </span>

                    <div class="printer-progress-percent">
                        ${escapeHtml(textoProgresso)}
                    </div>
                </div>

                <div class="printer-progress-line">
                    <span></span>
                </div>
            </div>
        `;
    }).join('');
}

function obterClasseProgressoDashboard(progresso, estado) {
    const estadoTexto = String(estado || '').toLowerCase();

    if (
        estadoTexto.includes('offline') ||
        estadoTexto.includes('erro') ||
        estadoTexto.includes('cancel')
    ) {
        return 'printer-progress-offline';
    }

    if (progresso >= 100) {
        return 'printer-progress-complete';
    }

    if (progresso >= 75) {
        return 'printer-progress-high';
    }

    if (progresso >= 35) {
        return 'printer-progress-mid';
    }

    if (progresso > 0) {
        return 'printer-progress-low';
    }

    if (
        estadoTexto.includes('imprimir') ||
        estadoTexto.includes('printing') ||
        estadoTexto.includes('produção') ||
        estadoTexto.includes('producao')
    ) {
        return 'printer-progress-active';
    }

    return 'printer-progress-idle';
}

    // =====================================================
    // NAVEGAÇÃO SPA
    // =====================================================

    function navegarParaPagina(pagina, opcoes = {}) {
        const paginaFinal = String(pagina || 'dashboard')
            .replace('#', '')
            .trim();

        if (!paginaFinal) return;

        if (window.location.hash !== `#${paginaFinal}`) {
            window.location.hash = paginaFinal;
        } else {
            activarPaginaManual(paginaFinal);
        }

        setTimeout(() => {
            actualizarModuloPagina(paginaFinal, opcoes);
        }, 120);
    }

    function activarPaginaManual(pagina) {
        document.querySelectorAll('.app-page').forEach(section => {
            section.classList.remove('active');
        });

        const page = document.getElementById(`page-${pagina}`);

        if (page) {
            page.classList.add('active');
        }

        document.querySelectorAll('[data-page-link]').forEach(link => {
            link.classList.toggle('active', link.dataset.pageLink === pagina);
        });
    }

    function actualizarModuloPagina(pagina, opcoes = {}) {
        const refresh = opcoes.refresh !== false;

        if (!refresh) return;

        const chamadas = {
            dashboard: () => window.DashboardManager?.carregar?.(true),
            pecas: () => window.PecasManager?.carregar?.(true),
            materiais: () => window.MateriaisManager?.carregar?.(true),
            filamentos: () => window.FilamentosManager?.carregar?.(true),
            stock: () => window.StockManager?.carregar?.(true),
            clientes: () => window.ClientesManager?.carregar?.(true),
            encomendas: () => window.EncomendasManager?.carregar?.(true),
            impressoras: () => window.ImpressorasManager?.carregar?.(true),
            settings: () => window.SettingsManager?.carregar?.(true)
        };

        try {
            if (typeof chamadas[pagina] === 'function') {
                chamadas[pagina]();
            }
        } catch (err) {
            console.warn(`Não foi possível actualizar a página ${pagina}:`, err.message);
        }

        // Tentativas específicas para seleccionar item depois de navegar
        if (pagina === 'impressoras' && opcoes.impressoraId) {
            setTimeout(() => {
                seleccionarImpressoraDepoisDeNavegar(opcoes.impressoraId);
            }, 450);
        }

        if (pagina === 'encomendas' && opcoes.encomendaId) {
            setTimeout(() => {
                destacarEncomendaDepoisDeNavegar(opcoes.encomendaId);
            }, 450);
        }
    }

    function seleccionarImpressoraDepoisDeNavegar(id) {
        if (!id) return;

        const possiveisSelectores = [
            `[data-impressora-id="${CSS.escape(String(id))}"]`,
            `[data-printer-id="${CSS.escape(String(id))}"]`,
            `[data-id="${CSS.escape(String(id))}"]`
        ];

        for (const selector of possiveisSelectores) {
            const el = document.querySelector(selector);

            if (el) {
                el.click();
                el.scrollIntoView({
                    behavior: 'smooth',
                    block: 'center'
                });
                return;
            }
        }

        if (window.ImpressorasManager?.seleccionar) {
            window.ImpressorasManager.seleccionar(id);
        }
    }

    function destacarEncomendaDepoisDeNavegar(id) {
        if (!id) return;

        const possiveisSelectores = [
            `[data-encomenda-id="${CSS.escape(String(id))}"]`,
            `[data-order-id="${CSS.escape(String(id))}"]`,
            `[data-id="${CSS.escape(String(id))}"]`
        ];

        for (const selector of possiveisSelectores) {
            const el = document.querySelector(selector);

            if (el) {
                el.scrollIntoView({
                    behavior: 'smooth',
                    block: 'center'
                });

                el.classList.add('dashboard-highlight-temp');

                setTimeout(() => {
                    el.classList.remove('dashboard-highlight-temp');
                }, 2200);

                return;
            }
        }

        if (window.EncomendasManager?.abrirDetalhe) {
            window.EncomendasManager.abrirDetalhe(id);
        }
    }

    function paginaActual() {
        return String(window.location.hash || '#dashboard')
            .replace('#', '')
            .trim() || 'dashboard';
    }

    // =====================================================
    // AUTO REFRESH
    // =====================================================

    function configurarAutoRefreshDashboard() {
        if (DashboardState.intervaloRefresh) {
            clearInterval(DashboardState.intervaloRefresh);
        }

        DashboardState.intervaloRefresh = setInterval(() => {
            if (paginaActual() === 'dashboard' && !document.hidden) {
                carregarDashboard(true);
            }
        }, DashboardState.refreshMs);
    }

    // =====================================================
    // IA3D
    // =====================================================

    function configurarBotaoIA3D() {
        const botao = document.getElementById('abrirIA3D');

        if (!botao) return;

        botao.addEventListener('click', () => {
            if (typeof window.abrirIA3D === 'function') {
                window.abrirIA3D();
                return;
            }

            toastDashboard('A IA3D ainda não está pronta nesta página.', 'error');
        });
    }

    // =====================================================
    // ERROS / LOADING
    // =====================================================

    function mostrarErroDashboard(mensagem) {
        const tbody = document.getElementById('listaDashboard');

        if (tbody) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="8" class="empty">
                        ${escapeHtml(mensagem)}
                    </td>
                </tr>
            `;
        }
    }

    // =====================================================
    // FETCH
    // =====================================================

    async function fetchJsonDashboard(url, opcoes = {}) {
        if (typeof window.api3D === 'function') {
            return window.api3D(url, opcoes);
        }

        const resposta = await fetch(url, {
            headers: {
                'Content-Type': 'application/json',
                ...(opcoes.headers || {})
            },
            ...opcoes
        });

        const data = await resposta.json().catch(() => ({}));

        if (!resposta.ok) {
            throw new Error(data.erro || `Erro HTTP ${resposta.status}`);
        }

        return data;
    }

    // =====================================================
    // HELPERS LOCAIS
    // =====================================================

    function definirTexto(id, valor) {
        const el = document.getElementById(id);

        if (!el) return;

        el.textContent = valor;
    }

    function estadoBadge(estado) {
        const e = String(estado || '').toLowerCase();

        if (e.includes('offline')) return 'red';
        if (e.includes('erro')) return 'red';
        if (e.includes('cancel')) return 'red';

        if (e.includes('imprimir')) return 'blue';
        if (e.includes('produção')) return 'blue';
        if (e.includes('producao')) return 'blue';
        if (e.includes('análise')) return 'blue';
        if (e.includes('analise')) return 'blue';

        if (e.includes('pausa')) return 'orange';
        if (e.includes('pendente')) return 'orange';
        if (e.includes('aguard')) return 'orange';

        if (e.includes('pronta')) return 'green';
        if (e.includes('entregue')) return 'green';
        if (e.includes('conclu')) return 'green';
        if (e.includes('online')) return 'green';

        return 'gray';
    }

    function classePrioridade(prioridade) {
        const p = String(prioridade || '').toLowerCase();

        if (p.includes('urgente')) return 'urgente';
        if (p.includes('alta')) return 'alta';
        if (p.includes('baixa')) return 'baixa';

        return 'normal';
    }

    function formatarEuro(valor) {
        const numero = Number(valor || 0);

        return `${numero.toLocaleString('pt-PT', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        })} €`;
    }

    function formatarGramas(valor) {
        const numero = Number(valor || 0);

        if (!numero) return '-';

        return `${numero.toLocaleString('pt-PT', {
            minimumFractionDigits: 0,
            maximumFractionDigits: 2
        })} g`;
    }

    function escapeHtml(valor) {
        return String(valor ?? '')
            .replaceAll('&', '&amp;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;')
            .replaceAll('"', '&quot;')
            .replaceAll("'", '&#039;');
    }

    function toastDashboard(mensagem, tipo = 'info') {
        if (typeof window.mostrarToast === 'function') {
            window.mostrarToast(mensagem, tipo);
            return;
        }

        console.log(`[${tipo}] ${mensagem}`);
    }

    // =====================================================
    // API GLOBAL
    // =====================================================

    window.DashboardManager = {
        carregar: carregarDashboard,
        recarregar: recarregarDashboard,
        navegarParaPagina,
        state: DashboardState
    };
})();