// =====================================================
// 3D MANAGER - STOCK.JS
// Frontend da página #stock
// Lê /api/stock/resumo e mostra resumo + movimentos
// =====================================================

'use strict';

// =====================================================
// ESTADO LOCAL
// =====================================================

const StockState = {
    resumo: null,
    movimentos: [],
    carregado: false,
    aCarregar: false
};

// =====================================================
// INICIALIZAÇÃO
// =====================================================

document.addEventListener('DOMContentLoaded', () => {
    inicializarStock();

    if (window.location.hash === '#stock') {
        carregarStock();
    }
});

window.addEventListener('hashchange', () => {
    if (window.location.hash === '#stock') {
        carregarStock();
    }
});

function inicializarStock() {
    const btnRecarregar = document.getElementById('btnRecarregarStock');

    if (btnRecarregar) {
        btnRecarregar.addEventListener('click', () => {
            carregarStock(true);
        });
    }
}

// =====================================================
// CARREGAR STOCK
// =====================================================

async function carregarStock(forcar = false) {
    if (StockState.aCarregar) return;

    if (StockState.carregado && !forcar) {
        return;
    }

    StockState.aCarregar = true;

    mostrarLoadingStock();

    try {
        const resposta = await fetch('/api/stock/resumo');

        if (!resposta.ok) {
            const erro = await resposta.json().catch(() => ({}));
            throw new Error(erro.erro || 'Erro ao carregar resumo de stock.');
        }

        const dados = await resposta.json();

        StockState.resumo = dados;
        StockState.movimentos = Array.isArray(dados.movimentos_recentes)
            ? dados.movimentos_recentes
            : [];

        renderResumoStock(dados);
        renderMovimentosStock(StockState.movimentos);

        StockState.carregado = true;

    } catch (err) {
        console.error(err);
        renderErroStock(err.message || 'Erro ao carregar stock.');

    } finally {
        StockState.aCarregar = false;
    }
}

// =====================================================
// RENDER - RESUMO
// =====================================================

function renderResumoStock(dados = {}) {
    const materiais = dados.materiais || {};
    const filamentos = dados.filamentos || {};
    const geral = dados.geral || {};

    setTexto('stockValorTotal', formatarMoeda(geral.valor_estimado_total || 0));

    setTexto(
        'stockMateriaisBaixo',
        String(Number(materiais.stock_baixo || 0))
    );

    setTexto(
        'stockFilamentosBaixo',
        String(Number(filamentos.quase_vazias || 0))
    );

    const totalEsgotados =
        Number(materiais.esgotados || 0) +
        Number(filamentos.esgotadas || 0);

    setTexto('stockEsgotados', String(totalEsgotados));

    // Também actualiza alguns elementos do dashboard, se existirem
    setTexto(
        'stockBaixoDashboard',
        String(
            Number(materiais.stock_baixo || 0) +
            Number(filamentos.quase_vazias || 0)
        )
    );

    setTexto(
        'valorStockDashboard',
        formatarMoeda(geral.valor_estimado_total || 0)
    );
}

// =====================================================
// RENDER - MOVIMENTOS
// =====================================================

function renderMovimentosStock(movimentos = []) {
    const tbody = document.getElementById('listaMovimentosStock');

    if (!tbody) return;

    if (!movimentos.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="8" class="empty">
                    Ainda não existem movimentos de stock.
                </td>
            </tr>
        `;

        return;
    }

    tbody.innerHTML = movimentos
        .map(movimento => criarLinhaMovimentoStock(movimento))
        .join('');
}

function criarLinhaMovimentoStock(movimento = {}) {
    const item = obterNomeItemMovimento(movimento);
    const origem = formatarOrigem(movimento.origem_tipo);
    const tipo = formatarTipoMovimento(movimento.tipo_movimento);

    return `
        <tr>
            <td>${escapeHtml(formatarDataHora(movimento.criado_em))}</td>

            <td>
                <span class="badge-soft ${classeOrigem(movimento.origem_tipo)}">
                    ${escapeHtml(origem)}
                </span>
            </td>

            <td>
                <strong>${escapeHtml(item.nome)}</strong>
                <div class="text-muted">${escapeHtml(item.detalhe)}</div>
            </td>

            <td>
                <span class="badge-soft ${classeMovimento(movimento.tipo_movimento)}">
                    ${escapeHtml(tipo)}
                </span>
            </td>

            <td>${escapeHtml(formatarQuantidade(movimento.quantidade, movimento.unidade))}</td>
            <td>${escapeHtml(formatarQuantidade(movimento.quantidade_antes, movimento.unidade))}</td>
            <td>${escapeHtml(formatarQuantidade(movimento.quantidade_depois, movimento.unidade))}</td>
            <td>${escapeHtml(movimento.motivo || movimento.notas || '-')}</td>
        </tr>
    `;
}

// =====================================================
// LOADING / ERRO
// =====================================================

function mostrarLoadingStock() {
    const tbody = document.getElementById('listaMovimentosStock');

    if (tbody) {
        tbody.innerHTML = `
            <tr>
                <td colspan="8" class="empty">
                    A carregar movimentos de stock...
                </td>
            </tr>
        `;
    }
}

function renderErroStock(mensagem) {
    const tbody = document.getElementById('listaMovimentosStock');

    if (tbody) {
        tbody.innerHTML = `
            <tr>
                <td colspan="8" class="empty">
                    ${escapeHtml(mensagem)}
                </td>
            </tr>
        `;
    }

    setTexto('stockValorTotal', '0.00 €');
    setTexto('stockMateriaisBaixo', '0');
    setTexto('stockFilamentosBaixo', '0');
    setTexto('stockEsgotados', '0');
}

// =====================================================
// HELPERS - MOVIMENTOS
// =====================================================

function obterNomeItemMovimento(movimento = {}) {
    if (movimento.origem_tipo === 'material') {
        return {
            nome: movimento.material_nome || `Material #${movimento.material_id || movimento.origem_id || '-'}`,
            detalhe: movimento.material_marca || 'Material'
        };
    }

    if (movimento.origem_tipo === 'filamento') {
        const nome = movimento.filamento_nome ||
            movimento.filamento_tipo ||
            `Filamento #${movimento.filamento_id || movimento.origem_id || '-'}`;

        const detalhe = [
            movimento.filamento_tipo,
            movimento.filamento_marca,
            movimento.filamento_cor
        ]
            .filter(Boolean)
            .join(' · ');

        return {
            nome,
            detalhe: detalhe || 'Filamento'
        };
    }

    return {
        nome: 'Item desconhecido',
        detalhe: '-'
    };
}

function formatarOrigem(origem) {
    const valor = String(origem || '').toLowerCase();

    const mapa = {
        material: 'Material',
        filamento: 'Filamento'
    };

    return mapa[valor] || 'Stock';
}

function formatarTipoMovimento(tipo) {
    const valor = String(tipo || '').toLowerCase();

    const mapa = {
        entrada: 'Entrada',
        saida: 'Saída',
        ajuste: 'Ajuste',
        perda: 'Perda',
        consumo: 'Consumo',
        correcao: 'Correcção'
    };

    return mapa[valor] || valor || '-';
}

function classeOrigem(origem) {
    const valor = String(origem || '').toLowerCase();

    if (valor === 'material') return 'badge-material';
    if (valor === 'filamento') return 'badge-filamento';

    return 'badge-neutral';
}

function classeMovimento(tipo) {
    const valor = String(tipo || '').toLowerCase();

    if (valor === 'entrada') return 'badge-success';
    if (valor === 'saida') return 'badge-warning';
    if (valor === 'consumo') return 'badge-warning';
    if (valor === 'perda') return 'badge-danger';
    if (valor === 'ajuste') return 'badge-info';
    if (valor === 'correcao') return 'badge-info';

    return 'badge-neutral';
}

// =====================================================
// HELPERS - FORMATAÇÃO
// =====================================================

function setTexto(id, valor) {
    const el = document.getElementById(id);

    if (el) {
        el.textContent = valor;
    }
}

function formatarMoeda(valor) {
    const numero = Number(valor || 0);

    return `${numero.toLocaleString('pt-PT', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    })} €`;
}

function formatarQuantidade(valor, unidade = 'g') {
    const numero = Number(valor || 0);
    const unidadeFinal = unidade || 'g';

    const casas = Math.abs(numero) % 1 === 0 ? 0 : 2;

    return `${numero.toLocaleString('pt-PT', {
        minimumFractionDigits: casas,
        maximumFractionDigits: 3
    })} ${unidadeFinal}`;
}

function formatarDataHora(valor) {
    if (!valor) return '-';

    const data = new Date(valor);

    if (Number.isNaN(data.getTime())) {
        return String(valor);
    }

    return data.toLocaleString('pt-PT', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
    });
}

function escapeHtml(valor) {
    return String(valor ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');
}

// =====================================================
// API GLOBAL OPCIONAL
// =====================================================

window.StockManager = {
    carregar: carregarStock,
    state: StockState
};