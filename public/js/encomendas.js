// =====================================================
// 3D MANAGER - ENCOMENDAS.JS
// Página: Encomendas
// Formulário simplificado, cálculo automático,
// custos adicionais, mão de obra, lucro,
// percentagem de ganho, modal profissional,
// download STL/OBJ e visualizador 3D
// =====================================================

'use strict';

// =====================================================
// ESTADO GLOBAL
// =====================================================

let pecasCache = [];
let encomendasCache = [];
let intervaloAtualizacaoPecas = null;

// =====================================================
// CONFIGURAÇÃO DE ESTADOS
// =====================================================

const ESTADOS_ENCOMENDA = [
    'Pendente',
    'Em análise',
    'A imprimir',
    'Pós-processamento',
    'Pronta',
    'Concluída',
    'Cancelado'
];

const ESTADOS_FINAIS = [
    'Entregue',
    'Concluída',
    'Cancelado',
    'Cancelada'
];

const MAPA_PROGRESSO_ESTADO = {
    'Pendente': 0,
    'Em análise': 20,
    'A imprimir': 40,
    'Pós-processamento': 60,
    'Pronta': 80,
    'Concluída': 100,
    'Cancelado': 0,
    'Cancelada': 0
};

// =====================================================
// CONFIGURAÇÃO DE PREÇOS
// =====================================================
//
// Regra pedida:
// - Nada abaixo de 5 €
// - Valor estimado = gramas x 0.04 €
// - Exemplo: 200 g x 0.04 € = 8 €
// - Preço final = valor estimado
// - Custos servem para calcular o ganho/lucro
//
// =====================================================

const PRECO_MINIMO_ENCOMENDA = 5;
const PRECO_POR_GRAMA = 0.04;
const MAO_OBRA_PADRAO = 2;

const BLOCO_CUSTOS_INICIO = '[CUSTOS_3D_MANAGER]';
const BLOCO_CUSTOS_FIM = '[/CUSTOS_3D_MANAGER]';

// =====================================================
// CORES AMS
// =====================================================

const CORES_AMS = [
    { nome: 'Preto', cor: '#111827' },
    { nome: 'Branco', cor: '#f8fafc' },
    { nome: 'Cinza', cor: '#94a3b8' },
    { nome: 'Vermelho', cor: '#ef4444' },
    { nome: 'Azul', cor: '#3b82f6' },
    { nome: 'Verde', cor: '#22c55e' },
    { nome: 'Amarelo', cor: '#facc15' },
    { nome: 'Laranja', cor: '#fb923c' },
    { nome: 'Roxo', cor: '#a855f7' },
    { nome: 'Rosa', cor: '#fb7185' },
    { nome: 'Castanho', cor: '#92400e' },
    { nome: 'Transparente', cor: '#dbeafe' }
];

// =====================================================
// VIEWER 3D DO MODAL
// =====================================================

let modalViewer = {
    renderer: null,
    scene: null,
    camera: null,
    controls: null,
    object: null,
    frame: null,
    ready: false,
    zoomDistance: 180,
    zoomTargetDistance: 180,
    zoomMin: 45,
    zoomMax: 800
};

let threeCache = null;

// =====================================================
// INICIALIZAÇÃO
// =====================================================

document.addEventListener('DOMContentLoaded', () => {
    iniciarPaginaEncomendas();
});

async function iniciarPaginaEncomendas() {
    injectarCorreccoesVisuaisEncomendas();
    prepararTabelaEncomendas();
    prepararFormularioNovaEncomenda();
    prepararSelectEstadoFormulario();
    prepararDataEntradaPorDefeito();
    prepararCoresAMSFormulario();
    configurarFormularioEncomenda();
    configurarBotoesEncomendas();
    criarModalDetalheEncomenda();
    iniciarAtualizacaoAutomaticaDePecas();

    await carregarPecasParaSelect({
        preservarSelecao: true,
        silencioso: true
    });

    actualizarResumoPrecoFormulario();
    await carregarEncomendas();
}

// =====================================================
// FORMULÁRIO - SIMPLIFICAR CAMPOS VISÍVEIS
// =====================================================

function prepararFormularioNovaEncomenda() {
    const form = document.getElementById('formEncomenda');

    if (!form) return;

    const camposPermitidos = [
        'cliente',
        'contacto',
        'descricao',
        'estado',
        'ficheiros_ids',
        'cores',
        'material',
        'peso_gramas'
    ];

    [...form.querySelectorAll('label')].forEach(label => {
        const campo = label.querySelector('input, select, textarea');

        if (!campo) return;

        const nome = campo.name;

        if (!nome) return;

        const deveFicarVisivel = camposPermitidos.includes(nome);

        if (!deveFicarVisivel) {
            label.classList.add('hidden-field-3d');
        }
    });

    garantirCamposOcultosFormulario(form);
    criarCamposCustosFormulario(form);
    criarResumoPrecoFormulario(form);
}

function garantirCamposOcultosFormulario(form) {
    garantirInputOculto(form, 'preco_estimado');
    garantirInputOculto(form, 'data_entrada');
    garantirTextareaOculta(form, 'notas');
}

function garantirInputOculto(form, name) {
    let input = form.querySelector(`[name="${name}"]`);

    if (!input) {
        input = document.createElement('input');
        input.type = 'hidden';
        input.name = name;
        form.appendChild(input);
        return input;
    }

    const label = input.closest('label');

    if (label) {
        label.classList.add('hidden-field-3d');
    }

    input.type = 'hidden';

    return input;
}

function garantirTextareaOculta(form, name) {
    let textarea = form.querySelector(`[name="${name}"]`);

    if (!textarea) {
        textarea = document.createElement('textarea');
        textarea.name = name;
        textarea.className = 'hidden-field-3d';
        form.appendChild(textarea);
        return textarea;
    }

    const label = textarea.closest('label');

    if (label) {
        label.classList.add('hidden-field-3d');
    }

    textarea.classList.add('hidden-field-3d');

    return textarea;
}

// =====================================================
// FORMULÁRIO - CAMPOS DE CUSTOS
// =====================================================

function criarCamposCustosFormulario(form) {
    if (document.getElementById('custosDirectosEncomenda')) return;

    const bloco = document.createElement('section');

    bloco.id = 'custosDirectosEncomenda';
    bloco.className = 'custos-directos-encomenda';

    bloco.innerHTML = `
        <div class="custos-directos-head">
            <strong>Custos da encomenda</strong>
            <span>Estes valores não são o preço final. Servem para calcular o ganho.</span>
        </div>

        <label>
            Custos adicionais
            <input
                type="number"
                step="0.01"
                min="0"
                name="custos_adicionais"
                id="custosAdicionais"
                placeholder="Ex: 1.50"
                value="0"
            >
        </label>

        <label>
            Descrição do valor agregado
            <input
                type="text"
                name="descricao_valor_agregado"
                id="descricaoValorAgregado"
                placeholder="Ex: embalagem, cola, ímanes, acessórios, montagem..."
            >
        </label>

        <label>
            Mão de obra
            <input
                type="number"
                step="0.01"
                min="0"
                name="mao_obra"
                id="maoObra"
                placeholder="Ex: 2.00"
                value="${MAO_OBRA_PADRAO.toFixed(2)}"
            >
        </label>
    `;

    const labelPeso = form.querySelector('input[name="peso_gramas"]')?.closest('label');

    if (labelPeso) {
        labelPeso.insertAdjacentElement('afterend', bloco);
    } else {
        form.appendChild(bloco);
    }

    bloco.querySelectorAll('input').forEach(input => {
        input.addEventListener('input', actualizarResumoPrecoFormulario);
        input.addEventListener('change', actualizarResumoPrecoFormulario);
    });
}

// =====================================================
// FORMULÁRIO - RESUMO DE PREÇO
// =====================================================

function criarResumoPrecoFormulario(form) {
    if (document.getElementById('resumoPrecoEncomenda')) return;

    const resumo = document.createElement('section');

    resumo.id = 'resumoPrecoEncomenda';
    resumo.className = 'resumo-preco-encomenda';

    resumo.innerHTML = `
        <div class="resumo-preco-head">
            <strong>Resumo automático</strong>
            <span>Preço final calculado em tempo real.</span>
        </div>

        <div class="resumo-preco-grid">
            <div>
                <span>Valor da peça</span>
                <strong id="resumoValorPecas">0.00 €</strong>
            </div>

            <div>
                <span>Valor estimado</span>
                <strong id="resumoValorEstimado">5.00 €</strong>
            </div>

            <div>
                <span>Custos adicionais</span>
                <strong id="resumoCustosAdicionais">0.00 €</strong>
            </div>

            <div>
                <span>Mão de obra</span>
                <strong id="resumoMaoObra">2.00 €</strong>
            </div>

            <div>
                <span>Custo total</span>
                <strong id="resumoCustoTotal">2.00 €</strong>
            </div>

            <div>
                <span>Valor ganho</span>
                <strong id="resumoValorGanho">3.00 €</strong>
            </div>

            <div class="resumo-preco-total">
                <span>Preço final</span>
                <strong id="resumoPrecoFinal">5.00 €</strong>
            </div>

            <div class="resumo-preco-total">
                <span>Ganho em %</span>
                <strong id="resumoPercentagemGanho">60%</strong>
            </div>
        </div>

        <p class="resumo-preco-nota" id="resumoFormulaPreco">
            Fórmula: máximo entre 5.00 € e peso × 0.04 €/g.
        </p>
    `;

    const botaoGuardar = form.querySelector('button[type="submit"]');

    if (botaoGuardar) {
        botaoGuardar.insertAdjacentElement('beforebegin', resumo);
    } else {
        form.appendChild(resumo);
    }
}

// =====================================================
// FORMULÁRIO - ESTADO
// =====================================================

function prepararSelectEstadoFormulario() {
    const select = document.querySelector('#formEncomenda select[name="estado"]');

    if (!select) return;

    const valorActual = select.value || 'Pendente';

    select.innerHTML = ESTADOS_ENCOMENDA.map(estado => {
        const selected = estado === valorActual ? 'selected' : '';

        return `
            <option value="${escapeHtmlSeguro(estado)}" ${selected}>
                ${escapeHtmlSeguro(estado)}
            </option>
        `;
    }).join('');
}

// =====================================================
// FORMULÁRIO - DATA ACTUAL OCULTA
// =====================================================

function prepararDataEntradaPorDefeito() {
    const input = document.querySelector('#formEncomenda input[name="data_entrada"]');

    if (!input) return;

    if (!input.value) {
        input.value = hojeISO();
    }
}

function hojeISO() {
    const hoje = new Date();
    const ano = hoje.getFullYear();
    const mes = String(hoje.getMonth() + 1).padStart(2, '0');
    const dia = String(hoje.getDate()).padStart(2, '0');

    return `${ano}-${mes}-${dia}`;
}

// =====================================================
// CORRECÇÕES VISUAIS DINÂMICAS
// =====================================================

function injectarCorreccoesVisuaisEncomendas() {
    const antigo = document.getElementById('encomendasJsFixStyle');

    if (antigo) {
        antigo.remove();
    }

    const style = document.createElement('style');
    style.id = 'encomendasJsFixStyle';

    style.textContent = `
        .hidden-field-3d {
            display: none !important;
        }

        #page-encomendas .list-panel table.encomendas-table-pro {
            width: 100%;
            min-width: 1220px;
            table-layout: fixed !important;
            border-collapse: separate !important;
            border-spacing: 0 8px !important;
        }

        #page-encomendas .list-panel table.encomendas-table-pro col.colgroup-cliente {
            width: 150px;
        }

        #page-encomendas .list-panel table.encomendas-table-pro col.colgroup-estado {
            width: 170px;
        }

        #page-encomendas .list-panel table.encomendas-table-pro col.colgroup-processo {
            width: 96px;
        }

        #page-encomendas .list-panel table.encomendas-table-pro col.colgroup-ficheiros {
            width: 180px;
        }

        #page-encomendas .list-panel table.encomendas-table-pro col.colgroup-cores {
            width: 150px;
        }

        #page-encomendas .list-panel table.encomendas-table-pro col.colgroup-material {
            width: 100px;
        }

        #page-encomendas .list-panel table.encomendas-table-pro col.colgroup-peso {
            width: 82px;
        }

        #page-encomendas .list-panel table.encomendas-table-pro col.colgroup-preco {
            width: 90px;
        }

        #page-encomendas .list-panel table.encomendas-table-pro col.colgroup-entrada {
            width: 100px;
        }

        #page-encomendas .list-panel table.encomendas-table-pro col.colgroup-atraso {
            width: 96px;
        }

        #page-encomendas .list-panel table.encomendas-table-pro col.colgroup-notas {
            width: 100px;
        }

        #page-encomendas .list-panel table.encomendas-table-pro col.colgroup-accao {
            width: 86px;
        }

        #page-encomendas .encomendas-table-pro thead {
            position: sticky;
            top: 0;
            z-index: 20;
        }

        #page-encomendas .encomendas-table-pro th {
            height: 42px;
            padding: 8px 10px;
            text-align: center !important;
            vertical-align: middle !important;
            color: var(--text-muted);
            font-size: 11px;
            font-weight: 900;
            white-space: nowrap;
            background: linear-gradient(180deg, rgba(15,21,29,0.98), rgba(9,13,18,0.98));
            border-top: 1px solid rgba(255,255,255,0.08);
            border-bottom: 1px solid rgba(255,255,255,0.08);
        }

        #page-encomendas .encomendas-table-pro th:first-child {
            border-left: 1px solid rgba(255,255,255,0.08);
            border-top-left-radius: 14px;
            border-bottom-left-radius: 14px;
        }

        #page-encomendas .encomendas-table-pro th:last-child {
            border-right: 1px solid rgba(255,255,255,0.08);
            border-top-right-radius: 14px;
            border-bottom-right-radius: 14px;
        }

        #listaEncomendas tr.encomenda-row {
            --processo-percent: 0%;
            height: 58px;
            background-color: rgba(10, 14, 20, 0.58) !important;
            background-image:
                linear-gradient(
                    90deg,
                    rgba(139, 38, 48, 0.16) 0%,
                    rgba(167, 122, 46, 0.13) 52%,
                    rgba(45, 150, 94, 0.18) 100%
                ) !important;
            background-repeat: no-repeat !important;
            background-size: var(--processo-percent) 100% !important;
            transition:
                background-size 0.35s ease,
                filter 0.18s ease,
                opacity 0.18s ease;
        }

        #listaEncomendas tr.encomenda-row::before,
        #listaEncomendas tr.encomenda-row::after {
            content: none !important;
            display: none !important;
        }

        #listaEncomendas tr.encomenda-row:hover {
            filter: brightness(1.08);
        }

        #listaEncomendas tr.encomenda-row td {
            padding: 10px 10px;
            text-align: center !important;
            vertical-align: middle !important;
            background: rgba(8, 12, 18, 0.38) !important;
            color: var(--text);
            font-size: 12px;
            font-weight: 800;
            line-height: 1.25;
            border-top: 1px solid rgba(255,255,255,0.045);
            border-bottom: 1px solid rgba(255,255,255,0.045);
            overflow: hidden;
        }

        #listaEncomendas tr.encomenda-row td:first-child {
            border-left: 1px solid rgba(255,255,255,0.045);
            border-top-left-radius: 14px;
            border-bottom-left-radius: 14px;
        }

        #listaEncomendas tr.encomenda-row td:last-child {
            border-right: 1px solid rgba(255,255,255,0.045);
            border-top-right-radius: 14px;
            border-bottom-right-radius: 14px;
        }

        #listaEncomendas tr.encomenda-cancelada {
            background-color: rgba(35, 5, 12, 0.82) !important;
            background-image:
                linear-gradient(
                    90deg,
                    rgba(70, 8, 18, 0.72),
                    rgba(110, 14, 28, 0.62)
                ) !important;
            background-size: 100% 100% !important;
        }

        #listaEncomendas tr.encomenda-finalizada {
            opacity: 0.72;
        }

        #listaEncomendas tr.encomenda-alerta-atraso {
            animation: encomendaAtrasoPulsoCorrigido 3.6s ease-in-out infinite;
        }

        @keyframes encomendaAtrasoPulsoCorrigido {
            0% {
                box-shadow: 0 0 0 rgba(239,68,68,0);
            }

            50% {
                box-shadow: 0 0 18px rgba(239,68,68,0.08);
            }

            100% {
                box-shadow: 0 0 0 rgba(239,68,68,0);
            }
        }

        .custos-directos-encomenda,
        .resumo-preco-encomenda {
            display: grid;
            gap: 12px;
            padding: 13px;
            border-radius: 18px;
            border: 1px solid rgba(255,255,255,0.08);
            background:
                linear-gradient(145deg, rgba(255,255,255,0.045), rgba(255,255,255,0.018));
        }

        .custos-directos-head,
        .resumo-preco-head {
            display: grid;
            gap: 3px;
        }

        .custos-directos-head strong,
        .resumo-preco-head strong {
            color: var(--text);
            font-size: 14px;
            font-weight: 900;
        }

        .custos-directos-head span,
        .resumo-preco-head span {
            color: var(--text-muted);
            font-size: 12px;
            line-height: 1.35;
        }

        .resumo-preco-grid {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 8px;
        }

        .resumo-preco-grid div {
            min-width: 0;
            display: grid;
            gap: 4px;
            padding: 9px 10px;
            border-radius: 13px;
            border: 1px solid rgba(255,255,255,0.065);
            background: rgba(255,255,255,0.025);
        }

        .resumo-preco-grid span {
            color: var(--text-muted);
            font-size: 11px;
            font-weight: 800;
        }

        .resumo-preco-grid strong {
            color: var(--text);
            font-size: 13px;
            font-weight: 900;
        }

        .resumo-preco-grid .resumo-preco-total {
            border-color: rgba(99,255,208,0.18);
            background: rgba(99,255,208,0.06);
        }

        .resumo-preco-grid .resumo-preco-total strong {
            color: #bfffee;
            font-size: 15px;
        }

        .resumo-preco-nota {
            margin: 0;
            color: var(--text-muted);
            font-size: 11px;
            line-height: 1.4;
        }

        #formEncomenda .color-grid {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 8px;
        }

        #formEncomenda .ams-color-option {
            display: flex !important;
            align-items: center;
            gap: 8px;
            padding: 8px 9px;
            border-radius: 12px;
            border: 1px solid rgba(255,255,255,0.08);
            background: rgba(255,255,255,0.025);
            cursor: pointer;
        }

        #formEncomenda .ams-color-option input {
            width: auto;
        }

        .cor-encomenda-dot,
        .ams-color-dot {
            width: 11px;
            height: 11px;
            min-width: 11px;
            border-radius: 999px;
            background: var(--ams-cor);
            border: 1px solid rgba(255,255,255,0.45);
            box-shadow: 0 0 8px rgba(255,255,255,0.14);
        }
    `;

    document.head.appendChild(style);
}
// =====================================================
// TABELA
// =====================================================

function prepararTabelaEncomendas() {
    const tbody = document.getElementById('listaEncomendas');

    if (!tbody) return;

    const tabela = tbody.closest('table');

    if (!tabela) return;

    tabela.classList.add('encomendas-table-pro');

    tabela.innerHTML = `
        <colgroup>
            <col class="colgroup-cliente">
            <col class="colgroup-estado">
            <col class="colgroup-processo">
            <col class="colgroup-ficheiros">
            <col class="colgroup-cores">
            <col class="colgroup-material">
            <col class="colgroup-peso">
            <col class="colgroup-preco">
            <col class="colgroup-entrada">
            <col class="colgroup-atraso">
            <col class="colgroup-notas">
            <col class="colgroup-accao">
        </colgroup>

        <thead>
            <tr>
                <th>Cliente</th>
                <th>Estado</th>
                <th>Processo</th>
                <th>Ficheiros</th>
                <th>Cores</th>
                <th>Material</th>
                <th>Peso</th>
                <th>Preço</th>
                <th>Entrada</th>
                <th>Atraso</th>
                <th>Notas</th>
                <th>Acção</th>
            </tr>
        </thead>

        <tbody id="listaEncomendas">
            <tr>
                <td colspan="12" class="empty">A carregar encomendas...</td>
            </tr>
        </tbody>
    `;
}

// =====================================================
// FORMULÁRIO - CORES AMS COM COR VISUAL
// =====================================================

function prepararCoresAMSFormulario() {
    const grid = document.querySelector('#formEncomenda .color-grid');

    if (!grid) return;

    grid.innerHTML = CORES_AMS.map(item => `
        <label class="ams-color-option">
            <input type="checkbox" name="cores" value="${escapeHtmlSeguro(item.nome)}">
            <span class="ams-color-dot" style="--ams-cor:${escapeHtmlSeguro(item.cor)}"></span>
            <span>${escapeHtmlSeguro(item.nome)}</span>
        </label>
    `).join('');
}

// =====================================================
// BOTÕES
// =====================================================

function configurarBotoesEncomendas() {
    const btnRecarregar = document.getElementById('btnRecarregarEncomendas');

    if (btnRecarregar) {
        btnRecarregar.addEventListener('click', async () => {
            await carregarPecasParaSelect({
                preservarSelecao: true,
                silencioso: false
            });

            await carregarEncomendas();
        });
    }
}

// =====================================================
// ACTUALIZAÇÃO EM TEMPO REAL DAS PEÇAS
// =====================================================

function iniciarAtualizacaoAutomaticaDePecas() {
    if (intervaloAtualizacaoPecas) {
        clearInterval(intervaloAtualizacaoPecas);
    }

    intervaloAtualizacaoPecas = setInterval(async () => {
        const paginaActiva = document
            .getElementById('page-encomendas')
            ?.classList
            .contains('active');

        if (!paginaActiva) return;

        const select = document.getElementById('selectPecasEncomenda');

        if (!select) return;

        if (document.activeElement === select) return;

        await carregarPecasParaSelect({
            preservarSelecao: true,
            silencioso: true
        });
    }, 6000);

    const select = document.getElementById('selectPecasEncomenda');

    if (select) {
        select.addEventListener('focus', () => {
            carregarPecasParaSelect({
                preservarSelecao: true,
                silencioso: true
            });
        });

        select.addEventListener('change', actualizarResumoPrecoFormulario);
    }
}

// =====================================================
// PEÇAS PARA SELECT
// =====================================================

async function carregarPecasParaSelect(opcoes = {}) {
    const select = document.getElementById('selectPecasEncomenda');

    if (!select) return;

    const preservarSelecao = opcoes.preservarSelecao !== false;
    const silencioso = opcoes.silencioso !== false;

    const selecionadas = preservarSelecao
        ? [...select.selectedOptions].map(option => String(option.value))
        : [];

    try {
        const resposta = await api3D('/api/pecas');

        pecasCache = Array.isArray(resposta) ? resposta : [];

        if (!pecasCache.length) {
            select.innerHTML = `
                <option disabled>
                    Ainda não existem ficheiros 3D registados
                </option>
            `;

            actualizarResumoPrecoFormulario();
            return;
        }

        const htmlNovo = pecasCache.map(peca => {
            const selected = selecionadas.includes(String(peca.id)) ? 'selected' : '';

            return `
                <option value="${escapeHtmlSeguro(peca.id)}" ${selected}>
                    ${escapeHtmlSeguro(peca.nome_peca)}
                    — ${formatarEuroSeguro(peca.valor_peca)}
                    — ${escapeHtmlSeguro(peca.extensao || '')}
                </option>
            `;
        }).join('');

        if (select.innerHTML.trim() !== htmlNovo.trim()) {
            select.innerHTML = htmlNovo;
        }

        [...select.options].forEach(option => {
            option.selected = selecionadas.includes(String(option.value));
        });

        actualizarResumoPrecoFormulario();

    } catch (err) {
        if (!silencioso) {
            mostrarToastSeguro(`Erro ao carregar ficheiros 3D: ${err.message}`, 'error');
        }

        if (!select.options.length) {
            select.innerHTML = `
                <option disabled>
                    Erro ao carregar ficheiros 3D
                </option>
            `;
        }
    }
}

// =====================================================
// CÁLCULO DO PREÇO / LUCRO
// =====================================================

function calcularResumoPrecoFormulario() {
    const form = document.getElementById('formEncomenda');

    if (!form) {
        return resumoPrecoVazio();
    }

    const peso = Number(form.querySelector('input[name="peso_gramas"]')?.value || 0);

    const valorEstimadoBruto = peso * PRECO_POR_GRAMA;
    const valorEstimado = Math.max(PRECO_MINIMO_ENCOMENDA, valorEstimadoBruto);

    const idsPecas = obterPecasSelecionadas();

    const valorPecas = idsPecas.reduce((total, id) => {
        const peca = pecasCache.find(p => String(p.id) === String(id));
        return total + Number(peca?.valor_peca || 0);
    }, 0);

    const custosAdicionais = Number(document.getElementById('custosAdicionais')?.value || 0);
    const maoObra = Number(document.getElementById('maoObra')?.value || 0);

    const descricaoValorAgregado = String(
        document.getElementById('descricaoValorAgregado')?.value || ''
    ).trim();

    const custoTotal = valorPecas + custosAdicionais + maoObra;

    const precoFinal = Math.max(PRECO_MINIMO_ENCOMENDA, valorEstimado);

    const valorGanho = precoFinal - custoTotal;

    const percentagemGanho = precoFinal > 0
        ? (valorGanho / precoFinal) * 100
        : 0;

    return {
        peso: arredondar2(peso),
        valorPecas: arredondar2(valorPecas),
        valorEstimado: arredondar2(precoFinal),
        valorEstimadoBruto: arredondar2(valorEstimadoBruto),
        custosAdicionais: arredondar2(custosAdicionais),
        descricaoValorAgregado,
        maoObra: arredondar2(maoObra),
        custoTotal: arredondar2(custoTotal),
        precoFinal: arredondar2(precoFinal),
        valorGanho: arredondar2(valorGanho),
        percentagemGanho: arredondar2(percentagemGanho),
        precoMinimo: PRECO_MINIMO_ENCOMENDA,
        precoPorGrama: PRECO_POR_GRAMA
    };
}

function resumoPrecoVazio() {
    return {
        peso: 0,
        valorPecas: 0,
        valorEstimado: PRECO_MINIMO_ENCOMENDA,
        valorEstimadoBruto: 0,
        custosAdicionais: 0,
        descricaoValorAgregado: '',
        maoObra: MAO_OBRA_PADRAO,
        custoTotal: MAO_OBRA_PADRAO,
        precoFinal: PRECO_MINIMO_ENCOMENDA,
        valorGanho: PRECO_MINIMO_ENCOMENDA - MAO_OBRA_PADRAO,
        percentagemGanho: 60,
        precoMinimo: PRECO_MINIMO_ENCOMENDA,
        precoPorGrama: PRECO_POR_GRAMA
    };
}

function actualizarResumoPrecoFormulario() {
    const form = document.getElementById('formEncomenda');

    if (!form) return;

    const resumo = calcularResumoPrecoFormulario();

    const inputPreco = form.querySelector('input[name="preco_estimado"]');
    const inputData = form.querySelector('input[name="data_entrada"]');

    if (inputPreco) {
        inputPreco.value = resumo.precoFinal.toFixed(2);
    }

    if (inputData && !inputData.value) {
        inputData.value = hojeISO();
    }

    definirTextoSeguro('resumoValorPecas', formatarEuroSeguro(resumo.valorPecas));
    definirTextoSeguro('resumoValorEstimado', formatarEuroSeguro(resumo.valorEstimado));
    definirTextoSeguro('resumoCustosAdicionais', formatarEuroSeguro(resumo.custosAdicionais));
    definirTextoSeguro('resumoMaoObra', formatarEuroSeguro(resumo.maoObra));
    definirTextoSeguro('resumoCustoTotal', formatarEuroSeguro(resumo.custoTotal));
    definirTextoSeguro('resumoValorGanho', formatarEuroSeguro(resumo.valorGanho));
    definirTextoSeguro('resumoPrecoFinal', formatarEuroSeguro(resumo.precoFinal));
    definirTextoSeguro('resumoPercentagemGanho', `${resumo.percentagemGanho.toFixed(1)}%`);

    const formula = document.getElementById('resumoFormulaPreco');

    if (formula) {
        formula.textContent = `Fórmula: máximo entre ${formatarEuroSeguro(PRECO_MINIMO_ENCOMENDA)} e ${resumo.peso} g × ${formatarEuroSeguro(PRECO_POR_GRAMA)}/g.`;
    }
}

function arredondar2(valor) {
    return Math.round(Number(valor || 0) * 100) / 100;
}

// =====================================================
// FORMULÁRIO - GUARDAR ENCOMENDA
// =====================================================

function configurarFormularioEncomenda() {
    const form = document.getElementById('formEncomenda');

    if (!form) return;

    const camposRecalculo = [
        form.querySelector('input[name="peso_gramas"]'),
        document.getElementById('custosAdicionais'),
        document.getElementById('descricaoValorAgregado'),
        document.getElementById('maoObra'),
        form.querySelector('#selectPecasEncomenda')
    ].filter(Boolean);

    camposRecalculo.forEach(campo => {
        campo.addEventListener('input', actualizarResumoPrecoFormulario);
        campo.addEventListener('change', actualizarResumoPrecoFormulario);
    });

    form.addEventListener('submit', async e => {
        e.preventDefault();

        const msg = document.getElementById('msgEncomenda');

        definirMensagem(msg, 'A guardar encomenda...', false);

        actualizarResumoPrecoFormulario();

        const formData = new FormData(form);
        const dados = Object.fromEntries(formData.entries());
        const resumo = calcularResumoPrecoFormulario();

        dados.ficheiros_ids = obterPecasSelecionadas();
        dados.cores = obterCoresSelecionadas();

        dados.cliente = String(dados.cliente || '').trim();
        dados.contacto = String(dados.contacto || '').trim();
        dados.descricao = String(dados.descricao || '').trim();
        dados.estado = String(dados.estado || 'Pendente').trim();
        dados.material = String(dados.material || '').trim();
        dados.peso_gramas = Number(dados.peso_gramas || 0);
        dados.preco_estimado = Number(resumo.precoFinal || PRECO_MINIMO_ENCOMENDA);
        dados.data_entrada = String(dados.data_entrada || hojeISO()).trim();

        const notasVisiveis = removerBlocoCustos(String(dados.notas || '').trim());

        dados.notas = juntarNotasECustos(notasVisiveis, resumo);

        delete dados.custos_adicionais;
        delete dados.descricao_valor_agregado;
        delete dados.mao_obra;

        if (!dados.cliente) {
            definirMensagem(msg, 'O cliente é obrigatório.', true);
            mostrarToastSeguro('O cliente é obrigatório.', 'error');
            return;
        }

        try {
            const resposta = await api3D('/api/encomendas', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(dados)
            });

            definirMensagem(msg, resposta.mensagem || 'Encomenda guardada com sucesso.', false);
            mostrarToastSeguro(resposta.mensagem || 'Encomenda guardada com sucesso.', 'success');

            form.reset();

            prepararSelectEstadoFormulario();
            prepararDataEntradaPorDefeito();

            const custosAdicionais = document.getElementById('custosAdicionais');
            const descricaoValorAgregado = document.getElementById('descricaoValorAgregado');
            const maoObra = document.getElementById('maoObra');

            if (custosAdicionais) custosAdicionais.value = '0';
            if (descricaoValorAgregado) descricaoValorAgregado.value = '';
            if (maoObra) maoObra.value = MAO_OBRA_PADRAO.toFixed(2);

            await carregarPecasParaSelect({
                preservarSelecao: false,
                silencioso: true
            });

            actualizarResumoPrecoFormulario();
            await carregarEncomendas();

        } catch (err) {
            definirMensagem(msg, err.message, true);
            mostrarToastSeguro(err.message, 'error');
        }
    });
}

function obterPecasSelecionadas() {
    const select = document.getElementById('selectPecasEncomenda');

    if (!select) return [];

    return [...select.selectedOptions]
        .map(option => option.value)
        .filter(Boolean);
}

function obterCoresSelecionadas() {
    return [...document.querySelectorAll('#formEncomenda input[name="cores"]:checked')]
        .map(input => input.value)
        .filter(Boolean);
}
// =====================================================
// CARREGAR ENCOMENDAS
// =====================================================

async function carregarEncomendas() {
    const tbody = document.getElementById('listaEncomendas');

    if (!tbody) return;

    tbody.innerHTML = `
        <tr>
            <td colspan="12" class="empty">A carregar encomendas...</td>
        </tr>
    `;

    try {
        const lista = await api3D('/api/encomendas');

        encomendasCache = Array.isArray(lista) ? lista : [];

        const listaOrdenada = ordenarEncomendasMaisAtrasadas(encomendasCache);

        if (!listaOrdenada.length) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="12" class="empty">
                        Ainda não existem encomendas registadas.
                    </td>
                </tr>
            `;
            return;
        }

        tbody.innerHTML = listaOrdenada
            .map(encomenda => renderizarLinhaEncomenda(encomenda))
            .join('');

        configurarEventosTabelaEncomendas(tbody);

    } catch (err) {
        tbody.innerHTML = `
            <tr>
                <td colspan="12" class="empty">
                    Erro ao carregar encomendas: ${escapeHtmlSeguro(err.message)}
                </td>
            </tr>
        `;

        mostrarToastSeguro(`Erro ao carregar encomendas: ${err.message}`, 'error');
    }
}

// =====================================================
// RENDERIZAR LINHA DA ENCOMENDA
// =====================================================

function renderizarLinhaEncomenda(encomenda) {
    const estado = String(encomenda.estado || 'Pendente').trim();
    const diasAbertos = calcularDiasAberta(encomenda);
    const finalizada = encomendaFinalizada(estado);
    const cancelada = encomendaCancelada(estado);
    const atrasada = diasAbertos > 5 && !finalizada;
    const progresso = obterProgressoEstado(estado);

    const notasVisiveis = removerBlocoCustos(encomenda.notas || '');

    const classes = [
        'encomenda-row',
        finalizada ? 'encomenda-finalizada' : '',
        cancelada ? 'encomenda-cancelada' : '',
        atrasada ? 'encomenda-alerta-atraso' : ''
    ].filter(Boolean).join(' ');

    return `
        <tr
            class="${classes}"
            data-encomenda-id="${escapeHtmlSeguro(encomenda.id)}"
            style="--processo-percent: ${progresso}%;"
        >
            <td class="col-cliente">
                <button
                    class="encomenda-cliente-cell"
                    type="button"
                    data-open-encomenda="${escapeHtmlSeguro(encomenda.id)}"
                    title="Abrir detalhes da encomenda"
                >
                    <strong>${escapeHtmlSeguro(encomenda.cliente || '-')}</strong>
                    <span>${escapeHtmlSeguro(encomenda.contacto || '')}</span>
                </button>
            </td>

            <td class="col-estado">
                <select
                    class="estado-encomenda-select ${classeEstadoEncomenda(estado)}"
                    data-estado-encomenda="${escapeHtmlSeguro(encomenda.id)}"
                    data-estado-anterior="${escapeHtmlSeguro(estado)}"
                >
                    ${gerarOpcoesEstadoEncomenda(estado)}
                </select>
            </td>

            <td class="col-processo">
                ${renderizarProcessoTexto(progresso, estado, cancelada)}
            </td>

            <td class="col-ficheiros">
                ${renderizarFicheirosDownload(encomenda.ficheiros_ids)}
            </td>

            <td class="col-cores">
                ${renderizarCoresEncomenda(encomenda.cores)}
            </td>

            <td class="col-material">
                ${escapeHtmlSeguro(encomenda.material || '-')}
            </td>

            <td class="col-peso">
                ${formatarGramasSeguro(encomenda.peso_gramas)}
            </td>

            <td class="col-preco">
                ${formatarEuroSeguro(encomenda.preco_estimado)}
            </td>

            <td class="col-entrada">
                ${formatarDataEntrada(encomenda.data_entrada || encomenda.criado_em)}
            </td>

            <td class="col-atraso">
                ${renderizarAtraso(diasAbertos, finalizada)}
            </td>

            <td class="col-notas">
                <span class="hint">
                    ${escapeHtmlSeguro(resumirTexto(notasVisiveis || '-', 70))}
                </span>
            </td>

            <td class="col-accao">
                <button
                    class="btn-danger"
                    type="button"
                    data-delete-encomenda="${escapeHtmlSeguro(encomenda.id)}"
                >
                    Apagar
                </button>
            </td>
        </tr>
    `;
}

// =====================================================
// EVENTOS DA TABELA
// =====================================================

function configurarEventosTabelaEncomendas(tbody) {
    tbody.querySelectorAll('[data-delete-encomenda]').forEach(btn => {
        btn.addEventListener('click', e => {
            e.preventDefault();
            e.stopPropagation();

            apagarEncomenda(btn.dataset.deleteEncomenda);
        });
    });

    tbody.querySelectorAll('[data-estado-encomenda]').forEach(select => {
        select.addEventListener('click', e => {
            e.stopPropagation();
        });

        select.addEventListener('change', async () => {
            const id = select.dataset.estadoEncomenda;
            const novoEstado = select.value;
            const estadoAnterior = select.dataset.estadoAnterior || 'Pendente';

            await actualizarEstadoEncomenda(id, novoEstado, estadoAnterior, select);
        });
    });

    tbody.querySelectorAll('[data-open-encomenda]').forEach(btn => {
        btn.addEventListener('click', e => {
            e.preventDefault();
            e.stopPropagation();

            abrirModalEncomenda(btn.dataset.openEncomenda);
        });
    });

    tbody.querySelectorAll('.ficheiro-download-link').forEach(link => {
        link.addEventListener('click', e => {
            e.stopPropagation();
        });
    });
}

// =====================================================
// ORDENAR POR ENCOMENDAS MAIS ATRASADAS
// =====================================================

function ordenarEncomendasMaisAtrasadas(lista) {
    return [...lista].sort((a, b) => {
        const aFinal = encomendaFinalizada(a.estado);
        const bFinal = encomendaFinalizada(b.estado);

        if (aFinal !== bFinal) {
            return aFinal ? 1 : -1;
        }

        const diasA = calcularDiasAberta(a);
        const diasB = calcularDiasAberta(b);

        if (diasA !== diasB) {
            return diasB - diasA;
        }

        const progressoA = obterProgressoEstado(a.estado);
        const progressoB = obterProgressoEstado(b.estado);

        if (progressoA !== progressoB) {
            return progressoA - progressoB;
        }

        const dataA = obterTimestampOrdenacao(a);
        const dataB = obterTimestampOrdenacao(b);

        return dataA - dataB;
    });
}

function obterTimestampOrdenacao(encomenda) {
    const data = new Date(encomenda.data_entrada || encomenda.criado_em || 0);

    if (Number.isNaN(data.getTime())) {
        return 0;
    }

    return data.getTime();
}

// =====================================================
// ESTADO / PROGRESSO
// =====================================================

function obterProgressoEstado(estado) {
    const actual = String(estado || 'Pendente').trim();

    if (Object.prototype.hasOwnProperty.call(MAPA_PROGRESSO_ESTADO, actual)) {
        return MAPA_PROGRESSO_ESTADO[actual];
    }

    return 0;
}

function renderizarProcessoTexto(progresso, estado, cancelada) {
    if (cancelada) {
        return `
            <span class="processo-percent-pill cancelado">
                Cancelado
            </span>
        `;
    }

    const finalizada = encomendaFinalizada(estado);
    const classe = finalizada ? 'concluido' : '';

    return `
        <span class="processo-percent-pill ${classe}">
            ${Math.round(Number(progresso || 0))}%
        </span>
    `;
}

function gerarOpcoesEstadoEncomenda(estadoActual) {
    const actual = String(estadoActual || 'Pendente').trim();

    return ESTADOS_ENCOMENDA.map(estado => {
        const selected = estado === actual ? 'selected' : '';

        return `
            <option value="${escapeHtmlSeguro(estado)}" ${selected}>
                ${escapeHtmlSeguro(estado)}
            </option>
        `;
    }).join('');
}

function classeEstadoEncomenda(estado) {
    const valor = normalizarTextoEstado(estado);

    if (valor.includes('cancel')) return 'estado-cancelado';
    if (valor.includes('conclu')) return 'estado-concluido';
    if (valor.includes('entreg')) return 'estado-entregue';
    if (valor.includes('pronta')) return 'estado-pronta';
    if (valor.includes('pos-processamento')) return 'estado-pos-processamento';
    if (valor.includes('imprimir')) return 'estado-imprimir';
    if (valor.includes('producao')) return 'estado-producao';
    if (valor.includes('analise')) return 'estado-analise';

    return 'estado-pendente';
}

// =====================================================
// ACTUALIZAR ESTADO DA ENCOMENDA
// =====================================================

async function actualizarEstadoEncomenda(id, novoEstado, estadoAnterior, select) {
    const encomenda = await obterEncomendaPorId(id);

    if (!encomenda) {
        mostrarToastSeguro('Encomenda não encontrada.', 'error');

        if (select) {
            select.value = estadoAnterior || 'Pendente';
        }

        return;
    }

    const dadosActualizados = {
        ...encomenda,
        estado: novoEstado
    };

    try {
        if (select) {
            select.disabled = true;
        }

        const resposta = await api3D(`/api/encomendas/${id}`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(dadosActualizados)
        });

        mostrarToastSeguro(resposta.mensagem || 'Estado actualizado com sucesso.', 'success');

        await carregarEncomendas();

    } catch (err) {
        mostrarToastSeguro(err.message || 'Erro ao actualizar estado.', 'error');

        if (select) {
            select.value = estadoAnterior || encomenda.estado || 'Pendente';
            select.className = `estado-encomenda-select ${classeEstadoEncomenda(select.value)}`;
        }

    } finally {
        if (select) {
            select.disabled = false;
        }
    }
}

async function obterEncomendaPorId(id) {
    try {
        return await api3D(`/api/encomendas/${id}`);
    } catch {
        return encomendasCache.find(e => String(e.id) === String(id)) || null;
    }
}

// =====================================================
// FICHEIROS ASSOCIADOS / DOWNLOAD
// =====================================================

function renderizarFicheirosDownload(ids) {
    const listaIds = normalizarArray(ids);

    if (!listaIds.length) {
        return '-';
    }

    const html = listaIds.map(id => {
        const peca = pecasCache.find(p => String(p.id) === String(id));

        if (!peca) {
            return `
                <span class="ficheiro-indisponivel">
                    #${escapeHtmlSeguro(id)}
                </span>
            `;
        }

        const caminho = peca.caminho || '';
        const nomeDownload = peca.nome_original || peca.nome_guardado || peca.nome_peca || 'modelo_3d';
        const nomeVisivel = peca.nome_peca || peca.nome_original || `Ficheiro #${peca.id}`;
        const extensao = peca.extensao || '';

        if (!caminho) {
            return `
                <span class="ficheiro-indisponivel">
                    ${escapeHtmlSeguro(nomeVisivel)}
                </span>
            `;
        }

        return `
            <a
                class="ficheiro-download-link"
                href="${escapeHtmlSeguro(caminho)}"
                download="${escapeHtmlSeguro(nomeDownload)}"
                title="Descarregar ${escapeHtmlSeguro(nomeDownload)}"
            >
                ${escapeHtmlSeguro(nomeVisivel)}
                <small>${escapeHtmlSeguro(extensao)}</small>
            </a>
        `;
    }).join('');

    return `
        <div class="ficheiros-encomenda-lista">
            ${html}
        </div>
    `;
}

function obterPecasPorIds(ids) {
    const listaIds = normalizarArray(ids);

    return listaIds
        .map(id => pecasCache.find(p => String(p.id) === String(id)))
        .filter(Boolean);
}

// =====================================================
// CORES
// =====================================================

function renderizarCoresEncomenda(lista) {
    const cores = normalizarArray(lista);

    if (!cores.length) return '-';

    return `
        <div class="cores-encomenda-lista">
            ${cores.map(nome => {
                const cor = corHexPorNome(nome);

                return `
                    <span class="cor-encomenda-chip">
                        <span
                            class="cor-encomenda-dot"
                            style="--ams-cor:${escapeHtmlSeguro(cor)}"
                        ></span>
                        ${escapeHtmlSeguro(nome)}
                    </span>
                `;
            }).join('')}
        </div>
    `;
}

function corHexPorNome(nome) {
    const item = CORES_AMS.find(c => {
        return normalizarTextoEstado(c.nome) === normalizarTextoEstado(nome);
    });

    return item?.cor || '#94a3b8';
}

// =====================================================
// ATRASO
// =====================================================

function calcularDiasAberta(encomenda) {
    const dataBase = encomenda?.data_entrada || encomenda?.criado_em;

    if (!dataBase) return 0;

    const data = new Date(dataBase);

    if (Number.isNaN(data.getTime())) return 0;

    const hoje = new Date();

    const inicio = new Date(
        data.getFullYear(),
        data.getMonth(),
        data.getDate()
    );

    const fim = new Date(
        hoje.getFullYear(),
        hoje.getMonth(),
        hoje.getDate()
    );

    const diff = fim.getTime() - inicio.getTime();

    return Math.max(0, Math.floor(diff / 86400000));
}

function renderizarAtraso(dias, finalizada) {
    const d = Number(dias || 0);

    if (finalizada) {
        return `<span class="atraso-pill atraso-finalizado">Fechada</span>`;
    }

    if (d <= 0) {
        return `<span class="atraso-pill atraso-normal">Hoje</span>`;
    }

    if (d === 1) {
        return `<span class="atraso-pill atraso-normal">1 dia</span>`;
    }

    if (d > 5) {
        return `<span class="atraso-pill atraso-critico">⚠ ${d} dias</span>`;
    }

    if (d >= 3) {
        return `<span class="atraso-pill atraso-aviso">${d} dias</span>`;
    }

    return `<span class="atraso-pill atraso-normal">${d} dias</span>`;
}
// =====================================================
// MODAL DETALHE DA ENCOMENDA
// =====================================================

function criarModalDetalheEncomenda() {
    const modalAntigo = document.getElementById('modalEncomendaDetalhe');

    if (modalAntigo) {
        modalAntigo.remove();
    }

    const modal = document.createElement('div');

    modal.className = 'modal';
    modal.id = 'modalEncomendaDetalhe';

    modal.innerHTML = `
        <div class="modal-box encomenda-detalhe-modal-box">
            <div class="modal-head encomenda-detalhe-head">
                <div>
                    <h2 id="modalEncomendaCliente">Encomenda</h2>
                    <p id="modalEncomendaResumo">Detalhe técnico, comercial e financeiro da encomenda.</p>
                </div>

                <button class="modal-close" id="btnFecharModalEncomenda" type="button">✕</button>
            </div>

            <div class="modal-body encomenda-detalhe-body">
                <section class="encomenda-detalhe-main">
                    <article class="encomenda-viewer-card">
                        <div class="encomenda-viewer-top">
                            <div>
                                <h3 id="modalViewerTitulo">Visualizador 3D</h3>
                                <p id="modalViewerSubtitulo">Selecciona um ficheiro STL/OBJ da encomenda.</p>
                            </div>
                        </div>

                        <div class="encomenda-viewer-frame" id="encomendaViewer3D">
                            <div class="viewer-empty">
                                <strong>Sem modelo carregado</strong>
                                <span>
                                    Quando a encomenda tiver ficheiros STL/OBJ associados,
                                    o primeiro modelo é aberto aqui.
                                </span>
                            </div>
                        </div>
                    </article>

                    <article class="encomenda-detalhe-card">
                        <h3>Ficheiros associados</h3>
                        <div id="modalEncomendaFicheiros" class="modal-encomenda-ficheiros"></div>
                    </article>

                    <article class="encomenda-detalhe-card">
                        <h3>Descrição da encomenda</h3>
                        <p id="modalEncomendaDescricao" class="encomenda-texto-longo">Sem descrição.</p>
                    </article>

                    <article class="encomenda-detalhe-card">
                        <h3>Descrição do valor agregado</h3>
                        <p id="modalDescricaoValorAgregado" class="encomenda-texto-longo">Sem valor agregado descrito.</p>
                    </article>
                </section>

                <aside class="encomenda-detalhe-side">
                    <article class="encomenda-detalhe-card">
                        <h3>Resumo da encomenda</h3>

                        <div class="encomenda-kpi-grid">
                            <div class="encomenda-kpi">
                                <span>Estado</span>
                                <strong id="modalEncomendaEstado">-</strong>
                            </div>

                            <div class="encomenda-kpi">
                                <span>Processo</span>
                                <strong id="modalEncomendaProcesso">-</strong>
                            </div>

                            <div class="encomenda-kpi">
                                <span>Peso</span>
                                <strong id="modalEncomendaPeso">-</strong>
                            </div>

                            <div class="encomenda-kpi">
                                <span>Preço final</span>
                                <strong id="modalEncomendaPreco">-</strong>
                            </div>

                            <div class="encomenda-kpi">
                                <span>Entrada</span>
                                <strong id="modalEncomendaEntrada">-</strong>
                            </div>

                            <div class="encomenda-kpi">
                                <span>Atraso</span>
                                <strong id="modalEncomendaAtraso">-</strong>
                            </div>
                        </div>
                    </article>

                    <article class="encomenda-detalhe-card">
                        <h3>Resumo financeiro</h3>

                        <div class="modal-custos-grid">
                            <div>
                                <span>Valor da peça</span>
                                <strong id="modalValorPeca">0.00 €</strong>
                            </div>

                            <div>
                                <span>Valor por peso</span>
                                <strong id="modalValorPeso">0.00 €</strong>
                            </div>

                            <div>
                                <span>Custos adicionais</span>
                                <strong id="modalCustosAdicionais">0.00 €</strong>
                            </div>

                            <div>
                                <span>Mão de obra</span>
                                <strong id="modalMaoObra">0.00 €</strong>
                            </div>

                            <div class="total">
                                <span>Valor estimado / preço final</span>
                                <strong id="modalValorEstimado">0.00 €</strong>
                            </div>

                            <div class="lucro">
                                <span>Valor ganho</span>
                                <strong id="modalValorGanho">0.00 €</strong>
                            </div>

                            <div class="lucro">
                                <span>Percentagem a mais</span>
                                <strong id="modalPercentagemGanho">0%</strong>
                            </div>
                        </div>
                    </article>

                    <article class="encomenda-detalhe-card">
                        <h3>Material e cores</h3>

                        <div class="modal-info-list">
                            <div>
                                <span>Material</span>
                                <strong id="modalEncomendaMaterial">-</strong>
                            </div>

                            <div>
                                <span>Cores / AMS</span>
                                <div id="modalEncomendaCores" class="cores-encomenda-lista"></div>
                            </div>
                        </div>
                    </article>

                    <article class="encomenda-detalhe-card">
                        <h3>Contacto</h3>

                        <div class="modal-info-list">
                            <div>
                                <span>Cliente</span>
                                <strong id="modalEncomendaClienteInfo">-</strong>
                            </div>

                            <div>
                                <span>Contacto</span>
                                <strong id="modalEncomendaContacto">-</strong>
                            </div>
                        </div>
                    </article>
                </aside>
            </div>
        </div>
    `;

    document.body.appendChild(modal);

    const fechar = document.getElementById('btnFecharModalEncomenda');

    if (fechar) {
        fechar.addEventListener('click', e => {
            e.preventDefault();
            e.stopPropagation();

            fecharModalEncomenda();
        });
    }

    modal.addEventListener('click', e => {
        if (e.target === modal) {
            fecharModalEncomenda();
        }
    });

    const caixa = modal.querySelector('.encomenda-detalhe-modal-box');

    if (caixa) {
        caixa.addEventListener('click', e => {
            e.stopPropagation();
        });
    }

    document.addEventListener('keydown', e => {
        const modalAberto = document
            .getElementById('modalEncomendaDetalhe')
            ?.classList
            .contains('active');

        if (e.key === 'Escape' && modalAberto) {
            fecharModalEncomenda();
        }
    });
}

async function abrirModalEncomenda(id) {
    const encomenda = await obterEncomendaPorId(id);

    if (!encomenda) {
        mostrarToastSeguro('Encomenda não encontrada.', 'error');
        return;
    }

    preencherModalEncomenda(encomenda);

    const modal = document.getElementById('modalEncomendaDetalhe');

    if (modal) {
        modal.classList.add('active');
        document.body.classList.add('modal-open');
    }

    const pecas = obterPecasPorIds(encomenda.ficheiros_ids);

    if (pecas.length) {
        setTimeout(() => {
            carregarPecaNoViewerEncomenda(pecas[0]);
        }, 100);
    } else {
        limparViewerEncomenda();
    }
}

function fecharModalEncomenda() {
    const modal = document.getElementById('modalEncomendaDetalhe');

    if (modal) {
        modal.classList.remove('active');
        document.body.classList.remove('modal-open');
    }

    limparViewerEncomenda();
}

function preencherModalEncomenda(encomenda) {
    const estado = String(encomenda.estado || 'Pendente').trim();
    const progresso = obterProgressoEstado(estado);
    const dias = calcularDiasAberta(encomenda);
    const finalizada = encomendaFinalizada(estado);

    const custosGuardados = extrairCustosDasNotas(encomenda.notas || '');
    const notasVisiveis = removerBlocoCustos(encomenda.notas || '');

    const pecas = obterPecasPorIds(encomenda.ficheiros_ids);
    const custos = custosGuardados || calcularCustosDeEncomendaGuardada(encomenda, pecas);

    definirTextoSeguro('modalEncomendaCliente', encomenda.cliente || 'Encomenda');

    definirTextoSeguro(
        'modalEncomendaResumo',
        `${estado} · ${formatarEuroSeguro(encomenda.preco_estimado)} · ${formatarDataEntrada(encomenda.data_entrada || encomenda.criado_em)}`
    );

    definirTextoSeguro('modalEncomendaEstado', estado);
    definirTextoSeguro('modalEncomendaProcesso', encomendaCancelada(estado) ? 'Cancelado' : `${progresso}%`);
    definirTextoSeguro('modalEncomendaPeso', formatarGramasSeguro(encomenda.peso_gramas));
    definirTextoSeguro('modalEncomendaPreco', formatarEuroSeguro(encomenda.preco_estimado));
    definirTextoSeguro('modalEncomendaEntrada', formatarDataEntrada(encomenda.data_entrada || encomenda.criado_em));
    definirTextoSeguro('modalEncomendaAtraso', finalizada ? 'Fechada' : textoDias(dias));

    definirTextoSeguro('modalEncomendaDescricao', encomenda.descricao || 'Sem descrição.');
    definirTextoSeguro('modalDescricaoValorAgregado', custos.descricaoExtra || notasVisiveis || 'Sem valor agregado descrito.');

    definirTextoSeguro('modalEncomendaMaterial', encomenda.material || '-');
    definirTextoSeguro('modalEncomendaClienteInfo', encomenda.cliente || '-');
    definirTextoSeguro('modalEncomendaContacto', encomenda.contacto || '-');

    definirTextoSeguro('modalValorPeca', formatarEuroSeguro(custos.valorPecas));
    definirTextoSeguro('modalValorPeso', formatarEuroSeguro(custos.valorPeso));
    definirTextoSeguro('modalCustosAdicionais', formatarEuroSeguro(custos.custosAdicionais));
    definirTextoSeguro('modalMaoObra', formatarEuroSeguro(custos.maoObra));
    definirTextoSeguro('modalValorEstimado', formatarEuroSeguro(custos.total));
    definirTextoSeguro('modalValorGanho', formatarEuroSeguro(custos.valorGanho));
    definirTextoSeguro('modalPercentagemGanho', `${custos.percentagemGanho.toFixed(1)}%`);

    const coresBox = document.getElementById('modalEncomendaCores');

    if (coresBox) {
        coresBox.innerHTML = renderizarCoresEncomenda(encomenda.cores);
    }

    preencherFicheirosModalEncomenda(pecas);
}

function preencherFicheirosModalEncomenda(pecas) {
    const ficheirosBox = document.getElementById('modalEncomendaFicheiros');

    if (!ficheirosBox) return;

    if (!pecas.length) {
        ficheirosBox.innerHTML = `
            <div class="empty">
                Esta encomenda não tem ficheiros 3D associados.
            </div>
        `;
        return;
    }

    ficheirosBox.innerHTML = pecas.map((peca, index) => `
        <div class="modal-ficheiro-wrapper">
            <button
                class="modal-ficheiro-card ${index === 0 ? 'active' : ''}"
                type="button"
                data-modal-peca-id="${escapeHtmlSeguro(peca.id)}"
            >
                <strong>${escapeHtmlSeguro(peca.nome_peca || peca.nome_original || 'Ficheiro 3D')}</strong>
                <span>
                    ${escapeHtmlSeguro(peca.extensao || '')}
                    · ${formatarEuroSeguro(peca.valor_peca)}
                    · ${formatarTamanhoSeguro(peca.tamanho)}
                </span>
            </button>

            <a
                class="modal-ficheiro-download"
                href="${escapeHtmlSeguro(peca.caminho || '#')}"
                download="${escapeHtmlSeguro(peca.nome_original || peca.nome_guardado || peca.nome_peca || 'modelo_3d')}"
            >
                Descarregar ${escapeHtmlSeguro(peca.nome_original || peca.nome_peca || 'ficheiro')}
            </a>
        </div>
    `).join('');

    ficheirosBox.querySelectorAll('[data-modal-peca-id]').forEach(btn => {
        btn.addEventListener('click', e => {
            e.preventDefault();
            e.stopPropagation();

            const peca = pecas.find(p => String(p.id) === String(btn.dataset.modalPecaId));

            ficheirosBox.querySelectorAll('.modal-ficheiro-card').forEach(card => {
                card.classList.remove('active');
            });

            btn.classList.add('active');

            if (peca) {
                carregarPecaNoViewerEncomenda(peca);
            }
        });
    });

    ficheirosBox.querySelectorAll('.modal-ficheiro-download').forEach(link => {
        link.addEventListener('click', e => {
            e.stopPropagation();
        });
    });
}

// =====================================================
// CÁLCULO DE CUSTOS PARA ENCOMENDAS JÁ GUARDADAS
// =====================================================

function calcularCustosDeEncomendaGuardada(encomenda, pecas) {
    const peso = Number(encomenda.peso_gramas || 0);

    const valorPeso = Math.max(
        PRECO_MINIMO_ENCOMENDA,
        peso * PRECO_POR_GRAMA
    );

    const valorPecas = pecas.reduce((total, peca) => {
        return total + Number(peca.valor_peca || 0);
    }, 0);

    const total = Math.max(
        PRECO_MINIMO_ENCOMENDA,
        Number(encomenda.preco_estimado || valorPeso)
    );

    const custosAdicionais = 0;
    const maoObra = Math.max(0, total - valorPeso - valorPecas - custosAdicionais);
    const custoBase = valorPecas + custosAdicionais + maoObra;
    const valorGanho = Math.max(0, total - custoBase);

    const percentagemGanho = custoBase > 0
        ? (valorGanho / custoBase) * 100
        : 0;

    return {
        peso,
        valorPecas: arredondar2(valorPecas),
        valorPeso: arredondar2(valorPeso),
        custosAdicionais: arredondar2(custosAdicionais),
        descricaoExtra: '',
        maoObra: arredondar2(maoObra),
        total: arredondar2(total),
        valorGanho: arredondar2(valorGanho),
        percentagemGanho: arredondar2(percentagemGanho),
        precoPorGrama: PRECO_POR_GRAMA,
        precoMinimo: PRECO_MINIMO_ENCOMENDA
    };
}

// =====================================================
// VIEWER 3D DO MODAL
// =====================================================

async function carregarThree() {
    if (threeCache) return threeCache;

    const [THREE, controlsMod, stlMod, objMod] = await Promise.all([
        import('three'),
        import('three/addons/controls/OrbitControls.js'),
        import('three/addons/loaders/STLLoader.js'),
        import('three/addons/loaders/OBJLoader.js')
    ]);

    threeCache = {
        THREE,
        OrbitControls: controlsMod.OrbitControls,
        STLLoader: stlMod.STLLoader,
        OBJLoader: objMod.OBJLoader
    };

    return threeCache;
}

async function carregarPecaNoViewerEncomenda(peca) {
    const container = document.getElementById('encomendaViewer3D');

    if (!container || !peca) return;

    limparViewerEncomenda();

    definirTextoSeguro('modalViewerTitulo', peca.nome_peca || 'Visualizador 3D');
    definirTextoSeguro('modalViewerSubtitulo', peca.nome_original || peca.nome_guardado || '');

    const ext = String(peca.extensao || '').toLowerCase();

    if (!['.stl', '.obj'].includes(ext)) {
        container.innerHTML = `
            <div class="viewer-empty">
                <strong>Formato não suportado</strong>
                <span>Este ficheiro não é STL/OBJ.</span>
            </div>
        `;
        return;
    }

    container.innerHTML = `
        <div class="viewer-empty">
            <strong>A carregar modelo 3D...</strong>
            <span>${escapeHtmlSeguro(peca.nome_original || peca.nome_peca || '')}</span>
        </div>
    `;

    try {
        const { THREE, OrbitControls, STLLoader, OBJLoader } = await carregarThree();

        const width = Math.max(container.clientWidth, 320);
        const height = Math.max(container.clientHeight, 320);

        modalViewer.scene = new THREE.Scene();
        modalViewer.scene.background = new THREE.Color(0x05070b);

        modalViewer.camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100000);
        modalViewer.camera.position.set(180, 120, 180);

        modalViewer.renderer = new THREE.WebGLRenderer({
            antialias: true,
            alpha: false,
            powerPreference: 'high-performance'
        });

        modalViewer.renderer.setSize(width, height);
        modalViewer.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

        container.innerHTML = '';
        container.appendChild(modalViewer.renderer.domElement);

        modalViewer.controls = new OrbitControls(modalViewer.camera, modalViewer.renderer.domElement);
        modalViewer.controls.enableDamping = true;
        modalViewer.controls.dampingFactor = 0.10;
        modalViewer.controls.rotateSpeed = 0.58;
        modalViewer.controls.enablePan = true;
        modalViewer.controls.panSpeed = 0.30;
        modalViewer.controls.screenSpacePanning = true;
        modalViewer.controls.enableZoom = false;
        modalViewer.controls.target.set(0, 0, 0);
        modalViewer.controls.update();

        modalViewer.renderer.domElement.addEventListener('wheel', zoomSuaveViewerEncomenda, {
            passive: false
        });

        adicionarLuzesViewerEncomenda(THREE);

        if (ext === '.stl') {
            const loader = new STLLoader();

            loader.load(
                peca.caminho,
                geometry => {
                    geometry.computeVertexNormals();

                    const material = criarMaterialViewerEncomenda(THREE);
                    const mesh = new THREE.Mesh(geometry, material);

                    prepararObjectoViewerEncomenda(THREE, mesh);
                },
                undefined,
                erro => {
                    console.error(erro);
                    mostrarErroViewerEncomenda('Não foi possível carregar o ficheiro STL.');
                }
            );

            return;
        }

        if (ext === '.obj') {
            const loader = new OBJLoader();

            loader.load(
                peca.caminho,
                object => {
                    object.traverse(child => {
                        if (child.isMesh) {
                            child.material = criarMaterialViewerEncomenda(THREE);
                        }
                    });

                    prepararObjectoViewerEncomenda(THREE, object);
                },
                undefined,
                erro => {
                    console.error(erro);
                    mostrarErroViewerEncomenda('Não foi possível carregar o ficheiro OBJ.');
                }
            );
        }

    } catch (err) {
        console.error(err);

        container.innerHTML = `
            <div class="viewer-empty">
                <strong>Erro no visualizador 3D</strong>
                <span>${escapeHtmlSeguro(err.message || 'Não foi possível carregar o modelo.')}</span>
            </div>
        `;
    }
}
function adicionarLuzesViewerEncomenda(THREE) {
    const ambient = new THREE.AmbientLight(0xffffff, 0.78);
    modalViewer.scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xb9dcff, 1.25);
    keyLight.position.set(150, 190, 130);
    modalViewer.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x9a7dff, 0.48);
    fillLight.position.set(-130, 80, -90);
    modalViewer.scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0x63ffd0, 0.32);
    rimLight.position.set(0, -140, 120);
    modalViewer.scene.add(rimLight);
}

function criarMaterialViewerEncomenda(THREE) {
    return new THREE.MeshStandardMaterial({
        color: 0x6eb6ff,
        metalness: 0.18,
        roughness: 0.42,
        emissive: 0x07111d,
        emissiveIntensity: 0.14
    });
}

function prepararObjectoViewerEncomenda(THREE, object) {
    modalViewer.object = object;

    const box = new THREE.Box3().setFromObject(object);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());

    object.position.x -= center.x;
    object.position.y -= center.y;
    object.position.z -= center.z;

    const maxDimOriginal = Math.max(size.x, size.y, size.z);
    const escala = maxDimOriginal > 0 ? 120 / maxDimOriginal : 1;

    object.scale.setScalar(escala);

    object.traverse(child => {
        if (child.isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
        }
    });

    modalViewer.scene.add(object);

    const boxFinal = new THREE.Box3().setFromObject(object);
    const sizeFinal = boxFinal.getSize(new THREE.Vector3());
    const maxDim = Math.max(sizeFinal.x, sizeFinal.y, sizeFinal.z);

    const distanciaBase = Math.max(140, maxDim * 2.10);

    modalViewer.zoomMin = Math.max(35, maxDim * 0.55);
    modalViewer.zoomMax = Math.max(420, maxDim * 4.40);
    modalViewer.zoomDistance = distanciaBase;
    modalViewer.zoomTargetDistance = distanciaBase;

    modalViewer.camera.position.set(
        modalViewer.zoomDistance,
        modalViewer.zoomDistance * 0.62,
        modalViewer.zoomDistance
    );

    modalViewer.camera.near = 0.1;
    modalViewer.camera.far = 100000;
    modalViewer.camera.updateProjectionMatrix();

    modalViewer.controls.target.set(0, 0, 0);
    modalViewer.controls.update();

    modalViewer.ready = true;

    animarViewerEncomenda();

    window.addEventListener('resize', ajustarViewerEncomenda);
}

function zoomSuaveViewerEncomenda(event) {
    event.preventDefault();

    const direcao = event.deltaY > 0 ? 1 : -1;
    const intensidadeBase = Math.max(1.8, modalViewer.zoomTargetDistance * 0.045);
    const intensidadeSuave = event.shiftKey ? intensidadeBase * 0.35 : intensidadeBase;

    modalViewer.zoomTargetDistance += direcao * intensidadeSuave;

    modalViewer.zoomTargetDistance = Math.max(
        modalViewer.zoomMin,
        Math.min(modalViewer.zoomMax, modalViewer.zoomTargetDistance)
    );
}

function aplicarZoomSuaveViewerEncomenda() {
    if (!modalViewer.camera || !modalViewer.controls) return;

    modalViewer.zoomDistance += (
        modalViewer.zoomTargetDistance - modalViewer.zoomDistance
    ) * 0.085;

    const direcao = modalViewer.camera.position
        .clone()
        .sub(modalViewer.controls.target);

    if (direcao.lengthSq() < 0.0001) {
        modalViewer.camera.position.set(
            modalViewer.zoomDistance,
            modalViewer.zoomDistance * 0.62,
            modalViewer.zoomDistance
        );

        return;
    }

    direcao.normalize();

    modalViewer.camera.position.copy(
        modalViewer.controls.target
            .clone()
            .add(direcao.multiplyScalar(modalViewer.zoomDistance))
    );

    modalViewer.camera.updateProjectionMatrix();
}

function animarViewerEncomenda() {
    if (!modalViewer.ready) return;

    modalViewer.frame = requestAnimationFrame(animarViewerEncomenda);

    aplicarZoomSuaveViewerEncomenda();

    if (modalViewer.controls) {
        modalViewer.controls.update();
    }

    if (modalViewer.renderer && modalViewer.scene && modalViewer.camera) {
        modalViewer.renderer.render(modalViewer.scene, modalViewer.camera);
    }
}

function ajustarViewerEncomenda() {
    const container = document.getElementById('encomendaViewer3D');

    if (!modalViewer.renderer || !modalViewer.camera || !container) return;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);

    modalViewer.camera.aspect = width / height;
    modalViewer.camera.updateProjectionMatrix();

    modalViewer.renderer.setSize(width, height);
}

function mostrarErroViewerEncomenda(texto) {
    const container = document.getElementById('encomendaViewer3D');

    if (!container) return;

    container.innerHTML = `
        <div class="viewer-empty">
            <strong>Erro ao carregar modelo</strong>
            <span>${escapeHtmlSeguro(texto)}</span>
        </div>
    `;
}

function limparViewerEncomenda() {
    window.removeEventListener('resize', ajustarViewerEncomenda);

    modalViewer.ready = false;

    if (modalViewer.frame) {
        cancelAnimationFrame(modalViewer.frame);
        modalViewer.frame = null;
    }

    if (modalViewer.renderer && modalViewer.renderer.domElement) {
        modalViewer.renderer.domElement.removeEventListener('wheel', zoomSuaveViewerEncomenda);
    }

    if (modalViewer.scene) {
        modalViewer.scene.traverse(object => {
            if (object.geometry) {
                object.geometry.dispose();
            }

            if (object.material) {
                if (Array.isArray(object.material)) {
                    object.material.forEach(material => material.dispose());
                } else {
                    object.material.dispose();
                }
            }
        });
    }

    if (modalViewer.renderer) {
        modalViewer.renderer.dispose();
    }

    const container = document.getElementById('encomendaViewer3D');

    if (container) {
        container.innerHTML = `
            <div class="viewer-empty">
                <strong>Sem modelo carregado</strong>
                <span>Selecciona um ficheiro STL/OBJ da encomenda.</span>
            </div>
        `;
    }

    modalViewer = {
        renderer: null,
        scene: null,
        camera: null,
        controls: null,
        object: null,
        frame: null,
        ready: false,
        zoomDistance: 180,
        zoomTargetDistance: 180,
        zoomMin: 45,
        zoomMax: 800
    };
}

// =====================================================
// CUSTOS GUARDADOS NAS NOTAS
// =====================================================

function juntarNotasECustos(notas, custos) {
    const notasLimpas = removerBlocoCustos(notas || '').trim();
    const bloco = `${BLOCO_CUSTOS_INICIO}${JSON.stringify(custos)}${BLOCO_CUSTOS_FIM}`;

    if (!notasLimpas) {
        return bloco;
    }

    return `${notasLimpas}\n\n${bloco}`;
}

function removerBlocoCustos(texto) {
    return String(texto || '')
        .replace(
            new RegExp(
                `${escapeRegExp(BLOCO_CUSTOS_INICIO)}[\\s\\S]*?${escapeRegExp(BLOCO_CUSTOS_FIM)}`,
                'g'
            ),
            ''
        )
        .trim();
}

function extrairCustosDasNotas(texto) {
    const valor = String(texto || '');
    const inicio = valor.indexOf(BLOCO_CUSTOS_INICIO);
    const fim = valor.indexOf(BLOCO_CUSTOS_FIM);

    if (inicio < 0 || fim < 0 || fim <= inicio) return null;

    const json = valor
        .slice(inicio + BLOCO_CUSTOS_INICIO.length, fim)
        .trim();

    try {
        const custos = JSON.parse(json);

        return normalizarCustosGuardados(custos);
    } catch {
        return null;
    }
}

function normalizarCustosGuardados(custos = {}) {
    const valorPecas = Number(
        custos.valorPecas ??
        custos.pecasAssociadas ??
        0
    );

    const valorPeso = Number(
        custos.valorPeso ??
        custos.baseImpressao ??
        PRECO_MINIMO_ENCOMENDA
    );

    const custosAdicionais = Number(
        custos.custosAdicionais ??
        custos.valorExtra ??
        0
    );

    const descricaoExtra = String(
        custos.descricaoExtra ??
        custos.descricaoValorAgregado ??
        ''
    ).trim();

    const maoObra = Number(custos.maoObra ?? 0);

    const total = Math.max(
        PRECO_MINIMO_ENCOMENDA,
        Number(custos.total ?? valorPeso)
    );

    const custoBase = valorPecas + custosAdicionais + maoObra;
    const valorGanho = Math.max(0, total - custoBase);

    const percentagemGanho = custoBase > 0
        ? (valorGanho / custoBase) * 100
        : 0;

    return {
        peso: Number(custos.peso || 0),
        valorPecas: arredondar2(valorPecas),
        valorPeso: arredondar2(valorPeso),
        custosAdicionais: arredondar2(custosAdicionais),
        descricaoExtra,
        maoObra: arredondar2(maoObra),
        total: arredondar2(total),
        valorGanho: arredondar2(valorGanho),
        percentagemGanho: arredondar2(percentagemGanho),
        precoPorGrama: PRECO_POR_GRAMA,
        precoMinimo: PRECO_MINIMO_ENCOMENDA
    };
}

function escapeRegExp(valor) {
    return String(valor).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// =====================================================
// APAGAR ENCOMENDA
// =====================================================

async function apagarEncomenda(id) {
    const podeApagar = typeof confirmarApagar === 'function'
        ? confirmarApagar('Queres mesmo apagar esta encomenda?')
        : confirm('Queres mesmo apagar esta encomenda?');

    if (!podeApagar) return;

    try {
        const resposta = await api3D(`/api/encomendas/${id}`, {
            method: 'DELETE'
        });

        mostrarToastSeguro(
            resposta.mensagem || 'Encomenda eliminada com sucesso.',
            'success'
        );

        await carregarEncomendas();

    } catch (err) {
        mostrarToastSeguro(err.message, 'error');
    }
}

// =====================================================
// HELPERS DE ESTADO
// =====================================================

function encomendaFinalizada(estado) {
    const valor = normalizarTextoEstado(estado);

    return ESTADOS_FINAIS.some(final => {
        return normalizarTextoEstado(final) === valor;
    });
}

function encomendaCancelada(estado) {
    const valor = normalizarTextoEstado(estado);

    return valor.includes('cancel');
}

function normalizarTextoEstado(texto) {
    return String(texto || '')
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
}

// =====================================================
// HELPERS DE TEXTO / DATAS / FORMATOS
// =====================================================

function definirMensagem(el, texto, erro = false) {
    if (!el) return;

    el.textContent = texto || '';
    el.classList.toggle('erro', erro);
}

function resumirTexto(texto, limite = 70) {
    const valor = String(texto || '').trim();

    if (!valor) return '-';

    if (valor.length <= limite) {
        return valor;
    }

    return `${valor.slice(0, limite)}...`;
}

function formatarDataEntrada(data) {
    if (!data) return '-';

    try {
        const d = new Date(data);

        if (Number.isNaN(d.getTime())) {
            return String(data).slice(0, 10);
        }

        return d.toLocaleDateString('pt-PT', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        });

    } catch {
        return String(data).slice(0, 10);
    }
}

function textoDias(dias) {
    const d = Number(dias || 0);

    if (d <= 0) return 'Hoje';
    if (d === 1) return '1 dia';

    return `${d} dias`;
}

function normalizarArray(valor) {
    if (Array.isArray(valor)) return valor;

    try {
        const arr = JSON.parse(valor || '[]');

        return Array.isArray(arr) ? arr : [];
    } catch {
        return [];
    }
}

function formatarEuroSeguro(valor) {
    if (typeof formatarEuro === 'function') {
        return formatarEuro(valor);
    }

    const numero = Number(valor || 0);

    return `${numero.toFixed(2)} €`;
}

function formatarGramasSeguro(valor) {
    if (typeof formatarGramas === 'function') {
        return formatarGramas(valor);
    }

    const numero = Number(valor || 0);

    return `${numero.toFixed(0)} g`;
}

function formatarTamanhoSeguro(bytes) {
    if (typeof formatarTamanho === 'function') {
        return formatarTamanho(bytes);
    }

    const valor = Number(bytes || 0);

    if (valor < 1024) {
        return `${valor} B`;
    }

    if (valor < 1024 * 1024) {
        return `${(valor / 1024).toFixed(2)} KB`;
    }

    return `${(valor / 1024 / 1024).toFixed(2)} MB`;
}

function mostrarToastSeguro(texto, tipo = 'info') {
    if (typeof mostrarToast === 'function') {
        mostrarToast(texto, tipo);
        return;
    }

    console.log(`[${tipo}] ${texto}`);
}

function escapeHtmlSeguro(valor) {
    if (typeof escapeHtml === 'function') {
        return escapeHtml(valor);
    }

    return String(valor ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function definirTextoSeguro(id, valor) {
    const el = document.getElementById(id);

    if (!el) return;

    el.textContent = valor ?? '';
}