// =====================================================
// 3D MANAGER - MATERIAIS.JS
// Página: Materiais
// =====================================================

'use strict';

document.addEventListener('DOMContentLoaded', () => {
    iniciarPaginaMateriais();
});

// =====================================================
// INICIALIZAÇÃO
// =====================================================

function iniciarPaginaMateriais() {
    configurarFormularioMaterial();
    configurarBotoesMateriais();
    carregarMateriais();
}

// =====================================================
// BOTÕES
// =====================================================

function configurarBotoesMateriais() {
    const btnRecarregar = document.getElementById('btnRecarregarMateriais');

    if (btnRecarregar) {
        btnRecarregar.addEventListener('click', carregarMateriais);
    }
}

// =====================================================
// FORMULÁRIO
// =====================================================

function configurarFormularioMaterial() {
    const form = document.getElementById('formMaterialBase');

    if (!form) return;

    form.addEventListener('submit', async e => {
        e.preventDefault();

        const msg = document.getElementById('msgMaterialBase');
        const dados = obterDadosFormulario(form);

        definirMensagem(msg, 'A guardar material...', false);

        try {
            const resposta = await api3D('/api/materiais-base', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(dados)
            });

            definirMensagem(msg, resposta.mensagem || 'Material guardado com sucesso.', false);
            mostrarToast(resposta.mensagem || 'Material guardado com sucesso.', 'success');

            form.reset();

            await carregarMateriais();

        } catch (err) {
            definirMensagem(msg, err.message, true);
            mostrarToast(err.message, 'error');
        }
    });
}

// =====================================================
// LISTA DE MATERIAIS
// =====================================================

async function carregarMateriais() {
    const tbody = document.getElementById('listaMateriaisBase');

    if (!tbody) return;

    tbody.innerHTML = `
        <tr>
            <td colspan="8" class="empty">A carregar materiais...</td>
        </tr>
    `;

    try {
        const lista = await api3D('/api/materiais-base');

        if (!lista.length) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="8" class="empty">
                        Ainda não existem materiais registados.
                    </td>
                </tr>
            `;
            return;
        }

        tbody.innerHTML = lista.map(material => `
            <tr>
                <td>
                    <strong>${escapeHtml(material.nome_material)}</strong>
                </td>

                <td>${escapeHtml(material.marca || '-')}</td>

                <td>${escapeHtml(material.referencia || '-')}</td>

                <td>${formatarEuro(material.preco)}</td>

                <td>${linkOuTraco(material.url)}</td>

                <td>
                    <span class="hint">
                        ${escapeHtml(resumirTexto(material.notas || '-', 70))}
                    </span>
                </td>

                <td>${formatarData(material.criado_em)}</td>

                <td>
                    <button class="btn-danger" type="button" data-delete-material="${material.id}">
                        Apagar
                    </button>
                </td>
            </tr>
        `).join('');

        tbody.querySelectorAll('[data-delete-material]').forEach(btn => {
            btn.addEventListener('click', () => {
                apagarMaterial(btn.dataset.deleteMaterial);
            });
        });

    } catch (err) {
        tbody.innerHTML = `
            <tr>
                <td colspan="8" class="empty">
                    Erro ao carregar materiais: ${escapeHtml(err.message)}
                </td>
            </tr>
        `;

        mostrarToast(`Erro ao carregar materiais: ${err.message}`, 'error');
    }
}

// =====================================================
// APAGAR MATERIAL
// =====================================================

async function apagarMaterial(id) {
    if (!confirmarApagar('Queres mesmo apagar este material?')) {
        return;
    }

    try {
        const resposta = await api3D(`/api/materiais-base/${id}`, {
            method: 'DELETE'
        });

        mostrarToast(resposta.mensagem || 'Material eliminado com sucesso.', 'success');

        await carregarMateriais();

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