// =====================================================
// 3D MANAGER - PECAS.JS
// Página: Ficheiros 3D
// =====================================================

'use strict';

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';

// =====================================================
// ESTADO DO VISUALIZADOR
// =====================================================

let renderer = null;
let scene = null;
let camera = null;
let controls = null;
let currentObject = null;
let animationFrame = null;

let zoomDistance = 180;
let zoomTargetDistance = 180;
let zoomMin = 45;
let zoomMax = 800;

let isViewerReady = false;

// =====================================================
// INICIALIZAÇÃO
// =====================================================

document.addEventListener('DOMContentLoaded', () => {
    iniciarPaginaPecas();
});

function iniciarPaginaPecas() {
    configurarFormularioPeca();
    configurarBotoes();
    configurarModal();
    carregarPecas();
}

// =====================================================
// BOTÕES
// =====================================================

function configurarBotoes() {
    const btnRecarregar = document.getElementById('btnRecarregarPecas');

    if (btnRecarregar) {
        btnRecarregar.addEventListener('click', carregarPecas);
    }
}

// =====================================================
// FORMULÁRIO
// =====================================================

function configurarFormularioPeca() {
    const form = document.getElementById('formPeca');

    if (!form) return;

    criarCaixaPreview3MF(form);

    const inputModelo = form.querySelector('input[name="modelo"]');

    if (inputModelo) {
        inputModelo.addEventListener('change', () => {
            previsualizar3MFEPreencher(form).catch(err => {
                mostrarToast(err.message, 'error');
            });
        });
    }

    form.addEventListener('submit', async e => {
        e.preventDefault();

        const msg = document.getElementById('msgPeca');
        const formData = new FormData(form);

        definirMensagem(msg, 'A guardar peça...', false);

        try {
            const resposta = await api3D('/api/pecas', {
                method: 'POST',
                body: formData
            });

            definirMensagem(msg, resposta.mensagem || 'Peça guardada com sucesso.', false);
            mostrarToast(resposta.mensagem || 'Peça guardada com sucesso.', 'success');

            form.reset();

            await carregarPecas();

        } catch (err) {
            definirMensagem(msg, err.message, true);
            mostrarToast(err.message, 'error');
        }
    });
}

async function previsualizar3MFEPreencher(form) {
    const inputModelo = form.querySelector('input[name="modelo"]');
    const ficheiro = inputModelo?.files?.[0];
    const msg = document.getElementById('msgPeca');

    atualizarPreview3MF({
        ativo: false
    });

    if (!ficheiro) return;

    const ext = `.${String(ficheiro.name || '').split('.').pop()?.toLowerCase() || ''}`;

    if (ext !== '.3mf') {
        definirMensagem(msg, 'Ficheiro selecionado. Preenchimento automático disponível para 3MF.', false);
        return;
    }

    definirMensagem(msg, 'A analisar ficheiro 3MF...', false);

    const dados = new FormData();
    dados.append('modelo', ficheiro);

    const resposta = await api3D('/api/pecas/previsualizar-3mf', {
        method: 'POST',
        body: dados
    });

    const info = resposta?.info_3mf || {};
    const totalMesas = Number(info.total_mesas || 0);
    const totalObjectos = Number(info.total_objectos || 0);

    const pesoEstimado = form.querySelector('input[name="peso_estimado_gramas"]');
    const tempoEstimado = form.querySelector('input[name="tempo_estimado_minutos"]');
    const material = form.querySelector('input[name="material_recomendado"]');
    const cor = form.querySelector('input[name="cor_recomendada"]');

    if (pesoEstimado && !pesoEstimado.value) {
        pesoEstimado.value = totalObjectos > 0 ? (totalObjectos * 12).toFixed(2) : '';
    }

    if (tempoEstimado && !tempoEstimado.value) {
        tempoEstimado.value = totalObjectos > 0 ? Math.max(20, Math.round(totalObjectos * 18)) : '';
    }

    if (material && !material.value) {
        material.value = 'PLA';
    }

    if (cor && !cor.value) {
        cor.value = 'A definir';
    }

    atualizarPreview3MF({
        ativo: true,
        totalMesas,
        totalObjectos,
        mesas: info.mesas || [],
        analisadoComZip: Boolean(info.analisado_com_zip),
        aviso: info.aviso || ''
    });

    definirMensagem(
        msg,
        `3MF analisado: ${totalMesas} mesa(s), ${totalObjectos} objeto(s). Campos técnicos pré-preenchidos.`,
        false
    );
}

function criarCaixaPreview3MF(form) {
    if (document.getElementById('preview3mf')) return;

    const bloco = document.createElement('div');
    bloco.id = 'preview3mf';
    bloco.className = 'empty';
    bloco.style.marginTop = '10px';
    bloco.style.border = '1px solid rgba(148, 163, 184, 0.20)';
    bloco.style.borderRadius = '12px';
    bloco.style.padding = '10px 12px';
    bloco.style.fontSize = '13px';
    bloco.textContent = 'Ao escolher um ficheiro 3MF, vamos analisar automaticamente mesas e objetos.';

    const inputModelo = form.querySelector('input[name="modelo"]');
    const labelModelo = inputModelo?.closest('label');

    if (labelModelo) {
        labelModelo.appendChild(bloco);
    }
}

function atualizarPreview3MF({
    ativo = false,
    totalMesas = 0,
    totalObjectos = 0,
    mesas = [],
    analisadoComZip = false,
    aviso = ''
} = {}) {
    const box = document.getElementById('preview3mf');
    if (!box) return;

    if (!ativo) {
        box.textContent = 'Ao escolher um ficheiro 3MF, vamos analisar automaticamente mesas e objetos.';
        return;
    }

    const linhasMesas = (mesas || []).slice(0, 6).map(mesa => {
        const indice = Number(mesa.indice || 0) || 0;
        const total = Number(mesa.total_objectos || 0) || 0;
        return `<li>Mesa ${indice}: ${total} objeto(s)</li>`;
    }).join('');

    box.innerHTML = `
        <strong>Pré-visualização 3MF</strong><br>
        Mesas: <strong>${totalMesas}</strong> · Objetos: <strong>${totalObjectos}</strong><br>
        Origem da análise: <strong>${analisadoComZip ? 'Detalhada (ZIP/XML)' : 'Básica'}</strong>
        ${linhasMesas ? `<ul style="margin:8px 0 0 18px;padding:0;">${linhasMesas}</ul>` : ''}
        ${aviso ? `<div style="margin-top:6px;color:#fca5a5;">Aviso: ${escapeHtml(aviso)}</div>` : ''}
    `;
}

// =====================================================
// LISTA DE PEÇAS
// =====================================================

async function carregarPecas() {
    const tbody = document.getElementById('listaPecas');

    if (!tbody) return;

    tbody.innerHTML = `
        <tr>
            <td colspan="7" class="empty">A carregar peças...</td>
        </tr>
    `;

    try {
        const pecas = await api3D('/api/pecas');

        if (!pecas.length) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="7" class="empty">
                        Ainda não existem peças 3D guardadas.
                    </td>
                </tr>
            `;
            return;
        }

        tbody.innerHTML = pecas.map(peca => `
            <tr class="clickable-row" data-id="${peca.id}">
                <td>
                    <strong>${escapeHtml(peca.nome_peca)}</strong>
                    <br>
                    <span class="hint">${escapeHtml(peca.nome_original)}</span>
                </td>

                <td>
                    <span class="badge">${escapeHtml(peca.extensao)}</span>
                </td>

                <td>${formatarEuro(peca.valor_peca)}</td>

                <td>
                    <span class="badge gray">${Number(peca.total_fotos || 0)}</span>
                </td>

                <td>${formatarTamanho(peca.tamanho)}</td>

                <td>${formatarData(peca.criado_em)}</td>

                <td>
                    <button class="btn-mini" type="button" data-open="${peca.id}">
                        Abrir
                    </button>

                    <button class="btn-danger" type="button" data-delete="${peca.id}">
                        Apagar
                    </button>
                </td>
            </tr>
        `).join('');

        tbody.querySelectorAll('[data-open]').forEach(btn => {
            btn.addEventListener('click', e => {
                e.stopPropagation();
                abrirModalPeca(btn.dataset.open);
            });
        });

        tbody.querySelectorAll('[data-delete]').forEach(btn => {
            btn.addEventListener('click', e => {
                e.stopPropagation();
                apagarPeca(btn.dataset.delete);
            });
        });

        tbody.querySelectorAll('.clickable-row').forEach(row => {
            row.addEventListener('click', () => {
                abrirModalPeca(row.dataset.id);
            });
        });

    } catch (err) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="empty">
                    Erro ao carregar peças: ${escapeHtml(err.message)}
                </td>
            </tr>
        `;

        mostrarToast(`Erro ao carregar peças: ${err.message}`, 'error');
    }
}

// =====================================================
// APAGAR PEÇA
// =====================================================

async function apagarPeca(id) {
    if (!confirmarApagar('Queres mesmo apagar esta peça e todas as fotos associadas?')) {
        return;
    }

    try {
        const resposta = await api3D(`/api/pecas/${id}`, {
            method: 'DELETE'
        });

        mostrarToast(resposta.mensagem || 'Peça eliminada com sucesso.', 'success');
        await carregarPecas();

    } catch (err) {
        mostrarToast(err.message, 'error');
    }
}

// =====================================================
// MODAL
// =====================================================

function configurarModal() {
    const modal = document.getElementById('modalPeca');
    const btnFechar = document.getElementById('btnFecharModal');

    if (!modal || !btnFechar) return;

    btnFechar.addEventListener('click', fecharModalPeca);

    modal.addEventListener('click', e => {
        if (e.target === modal) {
            fecharModalPeca();
        }
    });

    document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && modal.classList.contains('active')) {
            fecharModalPeca();
        }
    });
}

async function abrirModalPeca(id) {
    try {
        const peca = await api3D(`/api/pecas/${id}`);

        preencherModalPeca(peca);

        const modal = document.getElementById('modalPeca');
        modal.classList.add('active');

        setTimeout(() => {
            iniciarViewer3D(peca);
        }, 80);

    } catch (err) {
        mostrarToast(err.message, 'error');
    }
}

function fecharModalPeca() {
    const modal = document.getElementById('modalPeca');

    if (modal) {
        modal.classList.remove('active');
    }

    limparViewer3D();
}

function preencherModalPeca(peca) {
    definirTexto('modalNomePeca', peca.nome_peca || 'Peça 3D');
    definirTexto('modalInfoPeca', peca.nome_original || '');
    definirTexto('modalValorPeca', formatarEuro(peca.valor_peca));
    definirTexto('modalTipoPeca', peca.extensao || '-');
    definirTexto('modalTamanhoPeca', formatarTamanho(peca.tamanho));
    definirTexto('modalFicheiroPeca', peca.nome_guardado || '-');
    definirTexto('modalNotasPeca', peca.notas || 'Sem notas.');

    const fotosBox = document.getElementById('modalFotosPeca');

    if (!fotosBox) return;

    if (peca.fotos && peca.fotos.length) {
        fotosBox.innerHTML = peca.fotos.map(foto => `
            <a href="${escapeHtml(foto.caminho)}" target="_blank" rel="noopener noreferrer">
                <img src="${escapeHtml(foto.caminho)}" alt="${escapeHtml(foto.nome_original)}">
            </a>
        `).join('');
    } else {
        fotosBox.innerHTML = `
            <div class="empty">Esta peça ainda não tem fotos associadas.</div>
        `;
    }
}

// =====================================================
// VISUALIZADOR 3D
// =====================================================

function iniciarViewer3D(peca) {
    limparViewer3D();

    const container = document.getElementById('viewer3d');

    if (!container) return;

    const width = Math.max(container.clientWidth, 300);
    const height = Math.max(container.clientHeight, 300);

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x05070b);

    camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100000);
    camera.position.set(180, 120, 180);

    renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance'
    });

    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    controls = new OrbitControls(camera, renderer.domElement);

    controls.enableDamping = true;
    controls.dampingFactor = 0.10;

    controls.enableRotate = true;
    controls.rotateSpeed = 0.58;

    controls.enablePan = true;
    controls.panSpeed = 0.30;
    controls.screenSpacePanning = true;

    controls.enableZoom = false;

    controls.target.set(0, 0, 0);
    controls.update();

    renderer.domElement.addEventListener('wheel', zoomSuaveViewer, { passive: false });

    adicionarLuzes();

    carregarModelo3D(peca);

    isViewerReady = true;
    animarViewer();

    window.addEventListener('resize', ajustarViewer);
}

function adicionarLuzes() {
    const ambient = new THREE.AmbientLight(0xffffff, 0.74);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xb9dcff, 1.25);
    keyLight.position.set(150, 190, 130);
    keyLight.castShadow = true;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x9a7dff, 0.58);
    fillLight.position.set(-130, 80, -90);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0x63ffd0, 0.38);
    rimLight.position.set(0, -140, 120);
    scene.add(rimLight);
}


function carregarModelo3D(peca) {
    const ext = String(peca.extensao || '').toLowerCase();

    mostrarEstadoViewer('A carregar modelo 3D...');

    if (ext === '.stl') {
        const loader = new STLLoader();

        loader.load(
            peca.caminho,
            geometry => {
                removerEstadoViewer();

                geometry.computeVertexNormals();

                const material = criarMaterialModelo();
                const mesh = new THREE.Mesh(geometry, material);

                prepararObjecto(mesh);
            },
            undefined,
            err => {
                console.error(err);
                mostrarEstadoViewer('Não foi possível carregar o ficheiro STL.');
            }
        );

        return;
    }

    if (ext === '.obj') {
        const loader = new OBJLoader();

        loader.load(
            peca.caminho,
            object => {
                removerEstadoViewer();

                object.traverse(child => {
                    if (child.isMesh) {
                        child.material = criarMaterialModelo();
                        child.castShadow = true;
                        child.receiveShadow = true;
                    }
                });

                prepararObjecto(object);
            },
            undefined,
            err => {
                console.error(err);
                mostrarEstadoViewer('Não foi possível carregar o ficheiro OBJ.');
            }
        );

        return;
    }

    mostrarEstadoViewer('Este formato ainda não tem visualização 3D.');
}

function criarMaterialModelo() {
    return new THREE.MeshStandardMaterial({
        color: 0x6eb6ff,
        metalness: 0.24,
        roughness: 0.38,
        emissive: 0x07111d,
        emissiveIntensity: 0.16
    });
}

function prepararObjecto(object) {
    currentObject = object;

    normalizarObjectoParaCentro(object);

    scene.add(object);

    ajustarCameraAoObjecto(object);
}

function normalizarObjectoParaCentro(object) {
    const box = new THREE.Box3().setFromObject(object);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());

    object.position.x -= center.x;
    object.position.y -= center.y;
    object.position.z -= center.z;

    const maxDim = Math.max(size.x, size.y, size.z);
    const escala = maxDim > 0 ? 120 / maxDim : 1;

    object.scale.setScalar(escala);

    object.traverse(child => {
        if (child.isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
        }
    });
}

function ajustarCameraAoObjecto(object) {
    const box = new THREE.Box3().setFromObject(object);
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z);

    const distanciaBase = Math.max(140, maxDim * 2.10);

    zoomMin = Math.max(35, maxDim * 0.55);
    zoomMax = Math.max(420, maxDim * 4.40);

    zoomDistance = distanciaBase;
    zoomTargetDistance = distanciaBase;

    camera.position.set(
        zoomDistance,
        zoomDistance * 0.62,
        zoomDistance
    );

    camera.near = 0.1;
    camera.far = 100000;
    camera.updateProjectionMatrix();

    controls.target.set(0, 0, 0);
    controls.update();
}

function zoomSuaveViewer(event) {
    event.preventDefault();

    const direcao = event.deltaY > 0 ? 1 : -1;

    const intensidadeBase = Math.max(1.8, zoomTargetDistance * 0.045);
    const intensidadeSuave = event.shiftKey ? intensidadeBase * 0.35 : intensidadeBase;

    zoomTargetDistance += direcao * intensidadeSuave;
    zoomTargetDistance = Math.max(zoomMin, Math.min(zoomMax, zoomTargetDistance));
}

function aplicarZoomSuave() {
    if (!camera || !controls) return;

    zoomDistance += (zoomTargetDistance - zoomDistance) * 0.085;

    const direcao = camera.position.clone().sub(controls.target);

    if (direcao.lengthSq() < 0.0001) {
        camera.position.set(zoomDistance, zoomDistance * 0.62, zoomDistance);
        return;
    }

    direcao.normalize();

    camera.position.copy(
        controls.target.clone().add(direcao.multiplyScalar(zoomDistance))
    );

    camera.updateProjectionMatrix();
}

function animarViewer() {
    if (!isViewerReady) return;

    animationFrame = requestAnimationFrame(animarViewer);

    aplicarZoomSuave();

    if (controls) {
        controls.update();
    }

    if (renderer && scene && camera) {
        renderer.render(scene, camera);
    }
}

function ajustarViewer() {
    const container = document.getElementById('viewer3d');

    if (!renderer || !camera || !container) return;

    const width = Math.max(container.clientWidth, 300);
    const height = Math.max(container.clientHeight, 300);

    camera.aspect = width / height;
    camera.updateProjectionMatrix();

    renderer.setSize(width, height);
}

function limparViewer3D() {
    window.removeEventListener('resize', ajustarViewer);

    isViewerReady = false;

    if (animationFrame) {
        cancelAnimationFrame(animationFrame);
        animationFrame = null;
    }

    if (renderer && renderer.domElement) {
        renderer.domElement.removeEventListener('wheel', zoomSuaveViewer);
    }

    if (scene) {
        scene.traverse(object => {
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

    if (renderer) {
        renderer.dispose();

        const container = document.getElementById('viewer3d');

        if (container) {
            container.innerHTML = '';
        }
    }

    renderer = null;
    scene = null;
    camera = null;
    controls = null;
    currentObject = null;

    zoomDistance = 180;
    zoomTargetDistance = 180;
    zoomMin = 45;
    zoomMax = 800;
}

// =====================================================
// ESTADO DO VIEWER
// =====================================================

function mostrarEstadoViewer(texto) {
    const container = document.getElementById('viewer3d');

    if (!container) return;

    const estado = document.createElement('div');
    estado.id = 'viewerEstado';
    estado.className = 'empty';
    estado.style.position = 'absolute';
    estado.style.left = '16px';
    estado.style.top = '16px';
    estado.style.zIndex = '4';
    estado.style.background = 'rgba(0,0,0,0.45)';
    estado.style.border = '1px solid rgba(255,255,255,0.10)';
    estado.style.borderRadius = '14px';
    estado.style.padding = '10px 12px';
    estado.textContent = texto;

    removerEstadoViewer();
    container.appendChild(estado);
}

function removerEstadoViewer() {
    const estado = document.getElementById('viewerEstado');

    if (estado) {
        estado.remove();
    }
}

// =====================================================
// HELPERS LOCAIS
// =====================================================

function definirTexto(id, valor) {
    const el = document.getElementById(id);

    if (!el) return;

    el.textContent = valor;
}

function definirMensagem(el, texto, erro = false) {
    if (!el) return;

    el.textContent = texto;
    el.classList.toggle('erro', erro);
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
