// =====================================================
// 3D MANAGER - SETTINGS.JS
// Página: Definições
// =====================================================

'use strict';

document.addEventListener('DOMContentLoaded', () => {
    iniciarPaginaSettings();
});

// =====================================================
// INICIALIZAÇÃO
// =====================================================

async function iniciarPaginaSettings() {
    configurarFormularioSettings();
    configurarBotoesSettings();

    await carregarSettings();
}

// =====================================================
// BOTÕES
// =====================================================

function configurarBotoesSettings() {
    const btnRecarregar = document.getElementById('btnRecarregarSettings');

    if (btnRecarregar) {
        btnRecarregar.addEventListener('click', carregarSettings);
    }
}

// =====================================================
// FORMULÁRIO
// =====================================================

function configurarFormularioSettings() {
    const form = document.getElementById('formSettings');

    if (!form) return;

    form.addEventListener('submit', async e => {
        e.preventDefault();

        const msg = document.getElementById('msgSettings');
        const dados = obterDadosFormulario(form);

        dados.iva_percentagem = numeroOuZero(dados.iva_percentagem);
        dados.margem_percentagem = numeroOuZero(dados.margem_percentagem);
        dados.custo_kwh = numeroOuZero(dados.custo_kwh);
        dados.preco_minimo = numeroOuZero(dados.preco_minimo);

        definirMensagem(msg, 'A guardar definições...', false);

        try {
            const resposta = await api3D('/api/settings', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(dados)
            });

            definirMensagem(msg, resposta.mensagem || 'Definições guardadas com sucesso.', false);
            mostrarToast(resposta.mensagem || 'Definições guardadas com sucesso.', 'success');

        } catch (err) {
            definirMensagem(msg, err.message, true);
            mostrarToast(err.message, 'error');
        }
    });
}

// =====================================================
// CARREGAR DEFINIÇÕES
// =====================================================

async function carregarSettings() {
    const form = document.getElementById('formSettings');
    const msg = document.getElementById('msgSettings');

    if (!form) return;

    definirMensagem(msg, 'A carregar definições...', false);

    try {
        const settings = await api3D('/api/settings');

        preencherFormulario(form, settings);

        definirMensagem(msg, 'Definições carregadas.', false);

    } catch (err) {
        definirMensagem(msg, `Erro ao carregar definições: ${err.message}`, true);
        mostrarToast(err.message, 'error');
    }
}

function preencherFormulario(form, settings) {
    const campos = form.querySelectorAll('input[name], textarea[name], select[name]');

    campos.forEach(campo => {
        const nome = campo.name;

        if (!Object.prototype.hasOwnProperty.call(settings, nome)) {
            return;
        }

        campo.value = settings[nome] ?? '';
    });
}

// =====================================================
// HELPERS LOCAIS
// =====================================================

function definirMensagem(el, texto, erro = false) {
    if (!el) return;

    el.textContent = texto;
    el.classList.toggle('erro', erro);
}

function numeroOuZero(valor) {
    const numero = Number(valor);

    if (Number.isNaN(numero)) {
        return 0;
    }

    return numero;
}