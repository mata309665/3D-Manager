// =====================================================
// 3D MANAGER - FILAMENTOS.JS
// Página: Filamentos
// =====================================================

'use strict';

document.addEventListener('DOMContentLoaded', () => {
    iniciarPaginaFilamentos();
});

// =====================================================
// INICIALIZAÇÃO
// =====================================================

function iniciarPaginaFilamentos() {
    configurarFormularioFilamento();
    configurarBotoesFilamentos();
    carregarFilamentos();
}

// =====================================================
// BOTÕES
// =====================================================

function configurarBotoesFilamentos() {
    const btnRecarregar = document.getElementById('btnRecarregarFilamentos');

    if (btnRecarregar) {
        btnRecarregar.addEventListener('click', carregarFilamentos);
    }
}

// =====================================================
// FORMULÁRIO
// =====================================================

function configurarFormularioFilamento() {
    const form = document.getElementById('formFilamento');

    if (!form) return;

    form.addEventListener('submit', async e => {
        e.preventDefault();

        const msg = document.getElementById('msgFilamento');
        const dados = obterDadosFormulario(form);

        definirMensagem(msg, 'A guardar filamento...', false);

        try {
            const resposta = await api3D('/api/filamentos', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(dados)
            });

            definirMensagem(msg, resposta.mensagem || 'Filamento guardado com sucesso.', false);
            mostrarToast(resposta.mensagem || 'Filamento guardado com sucesso.', 'success');

            form.reset();

            await carregarFilamentos();

        } catch (err) {
            definirMensagem(msg, err.message, true);
            mostrarToast(err.message, 'error');
        }
    });
}

// =====================================================
// LISTA DE FILAMENTOS
// =====================================================

async function carregarFilamentos() {
    const tbody = document.getElementById('listaFilamentos');

    if (!tbody) return;

    tbody.innerHTML = `
        <tr>
            <td colspan="10" class="empty">A carregar filamentos...</td>
        </tr>
    `;

    try {
        const lista = await api3D('/api/filamentos');

        if (!lista.length) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="10" class="empty">
                        Ainda não existem filamentos registados.
                    </td>
                </tr>
            `;
            return;
        }

        tbody.innerHTML = lista.map(filamento => `
            <tr>
                <td>
                    <strong>${escapeHtml(filamento.nome_material)}</strong>
                </td>

                <td>
                    <span class="badge">
                        ${escapeHtml(filamento.tipo_filamento || '-')}
                    </span>
                </td>

                <td>${escapeHtml(filamento.marca || '-')}</td>

                <td>${escapeHtml(filamento.cor || '-')}</td>

                <td>${formatarEuro(filamento.preco_kg)}</td>

                <td>${formatarGramas(filamento.qtd_minima_stock)}</td>

                <td>${linkOuTraco(filamento.url)}</td>

                <td>
                    <span class="hint">
                        ${escapeHtml(resumirTexto(filamento.notas || '-', 70))}
                    </span>
                </td>

                <td>${formatarData(filamento.criado_em)}</td>

                <td>
                    <button class="btn-danger" type="button" data-delete-filamento="${filamento.id}">
                        Apagar
                    </button>
                </td>
            </tr>
        `).join('');

        tbody.querySelectorAll('[data-delete-filamento]').forEach(btn => {
            btn.addEventListener('click', () => {
                apagarFilamento(btn.dataset.deleteFilamento);
            });
        });

    } catch (err) {
        tbody.innerHTML = `
            <tr>
                <td colspan="10" class="empty">
                    Erro ao carregar filamentos: ${escapeHtml(err.message)}
                </td>
            </tr>
        `;

        mostrarToast(`Erro ao carregar filamentos: ${err.message}`, 'error');
    }
}

// =====================================================
// APAGAR FILAMENTO
// =====================================================

async function apagarFilamento(id) {
    if (!confirmarApagar('Queres mesmo apagar este filamento?')) {
        return;
    }

    try {
        const resposta = await api3D(`/api/filamentos/${id}`, {
            method: 'DELETE'
        });

        mostrarToast(resposta.mensagem || 'Filamento eliminado com sucesso.', 'success');

        await carregarFilamentos();

    } catch (err) {
        mostrarToast(err.message, 'error');
    }
}

// =====================================================
// HELPERS LOCAIS
// =====================================================

function definirMensagem(el, texto, erro = false) {
    if (!el) return;

    el.textContent = texto;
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

function formatarData(data) {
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