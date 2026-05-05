// =====================================================
// 3D MANAGER - CLIENTES.JS
// Frontend da página #clientes
// Gestão de clientes, listagem, criação, edição,
// eliminação e associação de encomendas antigas
// =====================================================

'use strict';

// =====================================================
// ESTADO LOCAL
// =====================================================

const ClientesState = {
    clientes: [],
    clienteEmEdicaoId: null,
    carregado: false,
    aCarregar: false
};

// =====================================================
// INICIALIZAÇÃO
// =====================================================

document.addEventListener('DOMContentLoaded', () => {
    inicializarClientes();

    if (window.location.hash === '#clientes') {
        carregarClientes();
    }
});

window.addEventListener('hashchange', () => {
    if (window.location.hash === '#clientes') {
        carregarClientes();
    }
});

function inicializarClientes() {
    prepararFormularioCliente();

    const form = document.getElementById('formCliente');
    const btnRecarregar = document.getElementById('btnRecarregarClientes');

    if (form) {
        form.addEventListener('submit', guardarCliente);
    }

    if (btnRecarregar) {
        btnRecarregar.addEventListener('click', () => {
            carregarClientes(true);
        });
    }
}

// =====================================================
// PREPARAR FORMULÁRIO
// =====================================================

function prepararFormularioCliente() {
    const form = document.getElementById('formCliente');

    if (!form) return;

    let inputId = form.querySelector('input[name="id"]');

    if (!inputId) {
        inputId = document.createElement('input');
        inputId.type = 'hidden';
        inputId.name = 'id';
        inputId.id = 'clienteId';
        form.prepend(inputId);
    }

    if (!document.getElementById('btnCancelarEdicaoCliente')) {
        const btn = document.createElement('button');

        btn.type = 'button';
        btn.id = 'btnCancelarEdicaoCliente';
        btn.className = 'btn-secondary hidden';
        btn.textContent = 'Cancelar edição';

        btn.addEventListener('click', () => {
            limparFormularioCliente();
        });

        const msg = document.getElementById('msgCliente');

        if (msg) {
            form.insertBefore(btn, msg);
        } else {
            form.appendChild(btn);
        }
    }
}

// =====================================================
// CARREGAR CLIENTES
// =====================================================

async function carregarClientes(forcar = false) {
    if (ClientesState.aCarregar) return;

    if (ClientesState.carregado && !forcar) {
        return;
    }

    ClientesState.aCarregar = true;
    mostrarLoadingClientes();

    try {
        const clientes = await fetchJson('/api/clientes');

        ClientesState.clientes = Array.isArray(clientes) ? clientes : [];
        ClientesState.carregado = true;

        renderClientes(ClientesState.clientes);

    } catch (err) {
        console.error(err);
        renderErroClientes(err.message || 'Erro ao carregar clientes.');

    } finally {
        ClientesState.aCarregar = false;
    }
}

// =====================================================
// GUARDAR CLIENTE
// =====================================================

async function guardarCliente(event) {
    event.preventDefault();

    const form = event.currentTarget;
    const msg = document.getElementById('msgCliente');

    try {
        mostrarMensagemCliente('A guardar cliente...', 'info');

        const dados = obterDadosFormularioCliente(form);

        if (!dados.nome) {
            throw new Error('O nome do cliente é obrigatório.');
        }

        let resultado;

        if (ClientesState.clienteEmEdicaoId) {
            resultado = await fetchJson(`/api/clientes/${ClientesState.clienteEmEdicaoId}`, {
                method: 'PUT',
                body: JSON.stringify(dados)
            });
        } else {
            resultado = await fetchJson('/api/clientes', {
                method: 'POST',
                body: JSON.stringify(dados)
            });
        }

        mostrarMensagemCliente(
            resultado.mensagem || 'Cliente guardado com sucesso.',
            'sucesso'
        );

        limparFormularioCliente();
        await carregarClientes(true);

    } catch (err) {
        console.error(err);

        if (err.status === 409 && err.data?.cliente_existente) {
            const existente = err.data.cliente_existente;

            const confirmar = confirm(
                `Já existe um cliente semelhante:\n\n${existente.nome}\n${existente.contacto || ''}\n${existente.email || ''}\n\nQueres forçar a gravação?`
            );

            if (confirmar) {
                await guardarClienteForcado(form);
                return;
            }
        }

        mostrarMensagemCliente(err.message || 'Erro ao guardar cliente.', 'erro');
    }
}

async function guardarClienteForcado(form) {
    try {
        const dados = obterDadosFormularioCliente(form);

        let resultado;

        if (ClientesState.clienteEmEdicaoId) {
            dados.forcar_edicao = true;

            resultado = await fetchJson(`/api/clientes/${ClientesState.clienteEmEdicaoId}`, {
                method: 'PUT',
                body: JSON.stringify(dados)
            });
        } else {
            dados.forcar_criacao = true;

            resultado = await fetchJson('/api/clientes', {
                method: 'POST',
                body: JSON.stringify(dados)
            });
        }

        mostrarMensagemCliente(
            resultado.mensagem || 'Cliente guardado com sucesso.',
            'sucesso'
        );

        limparFormularioCliente();
        await carregarClientes(true);

    } catch (err) {
        console.error(err);
        mostrarMensagemCliente(err.message || 'Erro ao guardar cliente.', 'erro');
    }
}

function obterDadosFormularioCliente(form) {
    const fd = new FormData(form);

    return {
        nome: String(fd.get('nome') || '').trim(),
        contacto: String(fd.get('contacto') || '').trim(),
        email: String(fd.get('email') || '').trim(),
        nif: String(fd.get('nif') || '').trim(),
        morada: String(fd.get('morada') || '').trim(),
        notas: String(fd.get('notas') || '').trim()
    };
}

// =====================================================
// RENDER CLIENTES
// =====================================================

function renderClientes(clientes = []) {
    const tbody = document.getElementById('listaClientes');

    if (!tbody) return;

    if (!clientes.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="empty">
                    Ainda não existem clientes registados.
                </td>
            </tr>
        `;

        return;
    }

    tbody.innerHTML = clientes
        .map(cliente => criarLinhaCliente(cliente))
        .join('');

    tbody.querySelectorAll('[data-editar-cliente]').forEach(btn => {
        btn.addEventListener('click', () => {
            const id = Number(btn.dataset.editarCliente);
            editarCliente(id);
        });
    });

    tbody.querySelectorAll('[data-apagar-cliente]').forEach(btn => {
        btn.addEventListener('click', () => {
            const id = Number(btn.dataset.apagarCliente);
            apagarCliente(id);
        });
    });

    tbody.querySelectorAll('[data-associar-cliente]').forEach(btn => {
        btn.addEventListener('click', () => {
            const id = Number(btn.dataset.associarCliente);
            associarEncomendasCliente(id);
        });
    });

    tbody.querySelectorAll('[data-ver-encomendas-cliente]').forEach(btn => {
        btn.addEventListener('click', () => {
            const id = Number(btn.dataset.verEncomendasCliente);
            verEncomendasCliente(id);
        });
    });
}

function criarLinhaCliente(cliente = {}) {
    return `
        <tr>
            <td>
                <strong>${escapeHtml(cliente.nome || '-')}</strong>
                <div class="text-muted">
                    ${cliente.nif ? `NIF: ${escapeHtml(cliente.nif)}` : 'Sem NIF'}
                </div>
            </td>

            <td>${escapeHtml(cliente.contacto || '-')}</td>

            <td>${escapeHtml(cliente.email || '-')}</td>

            <td>
                <strong>${Number(cliente.total_encomendas || 0)}</strong>
            </td>

            <td>
                <strong>${formatarMoeda(cliente.total_gasto || 0)}</strong>
            </td>

            <td>${escapeHtml(formatarData(cliente.ultima_encomenda_em))}</td>

            <td>
                <div style="display:flex; gap:6px; flex-wrap:wrap;">
                    <button
                        class="btn-secondary"
                        type="button"
                        data-editar-cliente="${cliente.id}"
                    >
                        Editar
                    </button>

                    <button
                        class="btn-secondary"
                        type="button"
                        data-ver-encomendas-cliente="${cliente.id}"
                    >
                        Histórico
                    </button>

                    <button
                        class="btn-secondary"
                        type="button"
                        data-associar-cliente="${cliente.id}"
                    >
                        Associar
                    </button>

                    <button
                        class="btn-danger"
                        type="button"
                        data-apagar-cliente="${cliente.id}"
                    >
                        Apagar
                    </button>
                </div>
            </td>
        </tr>
    `;
}

// =====================================================
// EDITAR CLIENTE
// =====================================================

function editarCliente(id) {
    const cliente = ClientesState.clientes.find(item => Number(item.id) === Number(id));

    if (!cliente) {
        mostrarMensagemCliente('Cliente não encontrado na lista actual.', 'erro');
        return;
    }

    const form = document.getElementById('formCliente');

    if (!form) return;

    ClientesState.clienteEmEdicaoId = cliente.id;

    setFormValue(form, 'id', cliente.id);
    setFormValue(form, 'nome', cliente.nome || '');
    setFormValue(form, 'contacto', cliente.contacto || '');
    setFormValue(form, 'email', cliente.email || '');
    setFormValue(form, 'nif', cliente.nif || '');
    setFormValue(form, 'morada', cliente.morada || '');
    setFormValue(form, 'notas', cliente.notas || '');

    const btnCancelar = document.getElementById('btnCancelarEdicaoCliente');

    if (btnCancelar) {
        btnCancelar.classList.remove('hidden');
    }

    mostrarMensagemCliente(`A editar cliente: ${cliente.nome}`, 'info');

    form.scrollIntoView({
        behavior: 'smooth',
        block: 'start'
    });
}

function limparFormularioCliente() {
    const form = document.getElementById('formCliente');

    if (form) {
        form.reset();
        setFormValue(form, 'id', '');
    }

    ClientesState.clienteEmEdicaoId = null;

    const btnCancelar = document.getElementById('btnCancelarEdicaoCliente');

    if (btnCancelar) {
        btnCancelar.classList.add('hidden');
    }

    mostrarMensagemCliente('', '');
}

function setFormValue(form, name, value) {
    const campo = form.querySelector(`[name="${name}"]`);

    if (campo) {
        campo.value = value ?? '';
    }
}

// =====================================================
// APAGAR CLIENTE
// =====================================================

async function apagarCliente(id) {
    const cliente = ClientesState.clientes.find(item => Number(item.id) === Number(id));

    if (!cliente) {
        mostrarMensagemCliente('Cliente não encontrado.', 'erro');
        return;
    }

    const confirmar = confirm(
        `Queres mesmo apagar o cliente "${cliente.nome}"?\n\nSe tiver encomendas associadas, será pedido outro passo de confirmação.`
    );

    if (!confirmar) return;

    try {
        const resultado = await fetchJson(`/api/clientes/${id}`, {
            method: 'DELETE'
        });

        mostrarMensagemCliente(
            resultado.mensagem || 'Cliente eliminado com sucesso.',
            'sucesso'
        );

        await carregarClientes(true);

    } catch (err) {
        console.error(err);

        if (err.status === 409 && err.data?.pode_forcar) {
            const confirmarForcar = confirm(
                `${err.data.erro}\n\nTotal de encomendas associadas: ${err.data.total_encomendas || 0}\n\nQueres remover a ligação às encomendas e apagar o cliente?`
            );

            if (confirmarForcar) {
                await apagarClienteForcado(id);
            }

            return;
        }

        mostrarMensagemCliente(err.message || 'Erro ao apagar cliente.', 'erro');
    }
}

async function apagarClienteForcado(id) {
    try {
        const resultado = await fetchJson(`/api/clientes/${id}?forcar=true`, {
            method: 'DELETE'
        });

        mostrarMensagemCliente(
            resultado.mensagem || 'Cliente eliminado com sucesso.',
            'sucesso'
        );

        await carregarClientes(true);

    } catch (err) {
        console.error(err);
        mostrarMensagemCliente(err.message || 'Erro ao apagar cliente.', 'erro');
    }
}

// =====================================================
// ASSOCIAR ENCOMENDAS ANTIGAS
// =====================================================

async function associarEncomendasCliente(id) {
    const cliente = ClientesState.clientes.find(item => Number(item.id) === Number(id));

    if (!cliente) {
        mostrarMensagemCliente('Cliente não encontrado.', 'erro');
        return;
    }

    const confirmar = confirm(
        `Queres tentar associar encomendas antigas ao cliente "${cliente.nome}"?\n\nO sistema vai procurar encomendas sem cliente_id usando o nome e/ou contacto.`
    );

    if (!confirmar) return;

    try {
        const resultado = await fetchJson(`/api/clientes/${id}/associar-encomendas`, {
            method: 'POST',
            body: JSON.stringify({
                usar_nome: true,
                usar_contacto: true
            })
        });

        mostrarMensagemCliente(
            `${resultado.mensagem || 'Encomendas associadas.'} Alteradas: ${resultado.alteradas || 0}`,
            'sucesso'
        );

        await carregarClientes(true);

    } catch (err) {
        console.error(err);
        mostrarMensagemCliente(err.message || 'Erro ao associar encomendas.', 'erro');
    }
}

// =====================================================
// HISTÓRICO DE ENCOMENDAS DO CLIENTE
// =====================================================

async function verEncomendasCliente(id) {
    const cliente = ClientesState.clientes.find(item => Number(item.id) === Number(id));

    try {
        mostrarMensagemCliente('A carregar histórico do cliente...', 'info');

        const dados = await fetchJson(`/api/clientes/${id}/encomendas`);
        const encomendas = Array.isArray(dados.encomendas) ? dados.encomendas : [];

        if (!encomendas.length) {
            alert(`O cliente "${cliente?.nome || id}" ainda não tem encomendas associadas.`);
            mostrarMensagemCliente('', '');
            return;
        }

        const linhas = encomendas
            .slice(0, 12)
            .map(e => {
                return [
                    `#${e.id}`,
                    e.estado || 'Pendente',
                    e.prioridade || 'Normal',
                    formatarMoeda(e.preco_estimado || e.preco_final || 0),
                    e.data_entrada || '-'
                ].join(' | ');
            })
            .join('\n');

        alert(
            `Histórico de "${dados.cliente?.nome || cliente?.nome || id}"\n\n` +
            linhas +
            (encomendas.length > 12 ? `\n\n+ ${encomendas.length - 12} encomendas adicionais...` : '')
        );

        mostrarMensagemCliente('', '');

    } catch (err) {
        console.error(err);
        mostrarMensagemCliente(err.message || 'Erro ao carregar histórico.', 'erro');
    }
}

// =====================================================
// LOADING / ERRO / MENSAGENS
// =====================================================

function mostrarLoadingClientes() {
    const tbody = document.getElementById('listaClientes');

    if (!tbody) return;

    tbody.innerHTML = `
        <tr>
            <td colspan="7" class="empty">
                A carregar clientes...
            </td>
        </tr>
    `;
}

function renderErroClientes(mensagem) {
    const tbody = document.getElementById('listaClientes');

    if (!tbody) return;

    tbody.innerHTML = `
        <tr>
            <td colspan="7" class="empty">
                ${escapeHtml(mensagem)}
            </td>
        </tr>
    `;
}

function mostrarMensagemCliente(mensagem, tipo = '') {
    const el = document.getElementById('msgCliente');

    if (!el) return;

    el.textContent = mensagem || '';
    el.className = `msg-form ${tipo || ''}`.trim();
}

// =====================================================
// FETCH JSON
// =====================================================

async function fetchJson(url, opcoes = {}) {
    const resposta = await fetch(url, {
        headers: {
            'Content-Type': 'application/json',
            ...(opcoes.headers || {})
        },
        ...opcoes
    });

    const data = await resposta.json().catch(() => ({}));

    if (!resposta.ok) {
        const erro = new Error(data.erro || `Erro HTTP ${resposta.status}`);
        erro.status = resposta.status;
        erro.data = data;
        throw erro;
    }

    return data;
}

// =====================================================
// HELPERS DE FORMATAÇÃO
// =====================================================

function formatarMoeda(valor) {
    const numero = Number(valor || 0);

    return `${numero.toLocaleString('pt-PT', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    })} €`;
}

function formatarData(valor) {
    if (!valor) return '-';

    const data = new Date(valor);

    if (Number.isNaN(data.getTime())) {
        return String(valor);
    }

    return data.toLocaleDateString('pt-PT', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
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

window.ClientesManager = {
    carregar: carregarClientes,
    limparFormulario: limparFormularioCliente,
    state: ClientesState
};