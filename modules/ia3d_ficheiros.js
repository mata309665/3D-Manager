// =====================================================
// 3D MANAGER - IA3D_FICHEIROS.JS
// Leitura segura de ficheiros do projecto para a IA3D
// Apenas leitura. Não altera ficheiros.
// Uso interno do app.js / modules/ia3d_leitura.js
// =====================================================

'use strict';

const path = require('path');
const fs = require('fs');

// =====================================================
// CONFIGURAÇÕES
// =====================================================

const EXTENSOES_TEXTO_PERMITIDAS = [
    '.js',
    '.json',
    '.html',
    '.css',
    '.txt',
    '.md',
    '.env.example'
];

const PASTAS_PERMITIDAS = [
    'public',
    'public/css',
    'public/js',
    'modules'
];

const FICHEIROS_RAIZ_PERMITIDOS = [
    'app.js',
    'package.json'
];

const NOMES_BLOQUEADOS = [
    '.env',
    '.git',
    'node_modules',
    'database',
    'uploads',
    '3d_manager.db',
    'package-lock.json'
];

const LIMITES_PADRAO = {
    max_ficheiros: 80,
    max_caracteres_por_ficheiro: 18000,
    max_tamanho_ficheiro_bytes: 1200 * 1024,
    max_profundidade: 3
};

// =====================================================
// API PRINCIPAL
// =====================================================

function obterEstruturaFicheirosIA3D(deps = {}, opcoes = {}) {
    const config = normalizarOpcoes(opcoes);
    const ROOT_DIR = obterRootDir(deps);

    const estrutura = [];

    for (const pastaRelativa of PASTAS_PERMITIDAS) {
        const pastaAbsoluta = path.join(ROOT_DIR, pastaRelativa);

        if (!fs.existsSync(pastaAbsoluta)) {
            continue;
        }

        const arvore = lerArvoreSegura({
            rootDir: ROOT_DIR,
            pastaAbsoluta,
            pastaRelativa,
            profundidadeAtual: 0,
            maxProfundidade: config.max_profundidade
        });

        estrutura.push(arvore);
    }

    const ficheirosRaiz = FICHEIROS_RAIZ_PERMITIDOS
        .filter(nome => fs.existsSync(path.join(ROOT_DIR, nome)))
        .map(nome => ({
            nome,
            tipo: 'ficheiro',
            caminho: nome
        }));

    if (ficheirosRaiz.length) {
        estrutura.unshift({
            pasta: '.',
            caminho: '.',
            tipo: 'pasta',
            itens: ficheirosRaiz
        });
    }

    return estrutura;
}

function obterConteudoFicheirosIA3D(deps = {}, opcoes = {}) {
    const config = normalizarOpcoes(opcoes);
    const ROOT_DIR = obterRootDir(deps);

    const lista = Array.isArray(opcoes.ficheiros)
        ? opcoes.ficheiros
        : listarFicheirosPermitidos(ROOT_DIR, config);

    const ficheiros = [];

    for (const item of lista) {
        if (ficheiros.length >= config.max_ficheiros) {
            break;
        }

        const rel = normalizarCaminhoRelativo(item);

        if (!validarCaminhoRelativoPermitido(rel)) {
            continue;
        }

        const absoluto = path.join(ROOT_DIR, rel);

        if (!fs.existsSync(absoluto)) {
            continue;
        }

        const leitura = lerFicheiroTextoSeguro(absoluto, rel, config);

        if (leitura) {
            ficheiros.push(leitura);
        }
    }

    return ficheiros;
}

function lerFicheiroIA3D(caminhoRelativo, deps = {}, opcoes = {}) {
    const config = normalizarOpcoes(opcoes);
    const ROOT_DIR = obterRootDir(deps);

    const rel = normalizarCaminhoRelativo(caminhoRelativo);

    if (!validarCaminhoRelativoPermitido(rel)) {
        return {
            sucesso: false,
            erro: 'Caminho não permitido para leitura pela IA3D.',
            caminho: rel
        };
    }

    const absoluto = path.join(ROOT_DIR, rel);

    if (!fs.existsSync(absoluto)) {
        return {
            sucesso: false,
            erro: 'Ficheiro não encontrado.',
            caminho: rel
        };
    }

    const leitura = lerFicheiroTextoSeguro(absoluto, rel, config);

    if (!leitura) {
        return {
            sucesso: false,
            erro: 'Ficheiro não pôde ser lido.',
            caminho: rel
        };
    }

    return {
        sucesso: true,
        ...leitura
    };
}

function procurarFicheirosIA3D(termo, deps = {}, opcoes = {}) {
    const config = normalizarOpcoes(opcoes);
    const ROOT_DIR = obterRootDir(deps);
    const pesquisa = String(termo || '').trim().toLowerCase();

    if (!pesquisa) {
        return [];
    }

    const ficheiros = listarFicheirosPermitidos(ROOT_DIR, config);

    return ficheiros
        .filter(rel => {
            return rel.toLowerCase().includes(pesquisa);
        })
        .slice(0, config.max_ficheiros)
        .map(rel => ({
            nome: path.basename(rel),
            caminho: rel,
            extensao: path.extname(rel).toLowerCase()
        }));
}

function procurarConteudoIA3D(termo, deps = {}, opcoes = {}) {
    const config = normalizarOpcoes(opcoes);
    const ROOT_DIR = obterRootDir(deps);
    const pesquisa = String(termo || '').trim().toLowerCase();

    if (!pesquisa) {
        return [];
    }

    const ficheiros = listarFicheirosPermitidos(ROOT_DIR, config);
    const resultados = [];

    for (const rel of ficheiros) {
        if (resultados.length >= config.max_ficheiros) {
            break;
        }

        const absoluto = path.join(ROOT_DIR, rel);
        const leitura = lerFicheiroTextoSeguro(absoluto, rel, {
            ...config,
            max_caracteres_por_ficheiro: config.max_caracteres_por_ficheiro
        });

        if (!leitura || !leitura.conteudo) {
            continue;
        }

        const linhas = leitura.conteudo.split(/\r?\n/);
        const matches = [];

        linhas.forEach((linha, index) => {
            if (linha.toLowerCase().includes(pesquisa)) {
                matches.push({
                    linha: index + 1,
                    conteudo: linha.trim().slice(0, 300)
                });
            }
        });

        if (matches.length) {
            resultados.push({
                caminho: rel,
                total_resultados: matches.length,
                resultados: matches.slice(0, 12)
            });
        }
    }

    return resultados;
}

// =====================================================
// LISTAGEM SEGURA
// =====================================================

function listarFicheirosPermitidos(ROOT_DIR, config = LIMITES_PADRAO) {
    const encontrados = [];

    for (const ficheiro of FICHEIROS_RAIZ_PERMITIDOS) {
        const absoluto = path.join(ROOT_DIR, ficheiro);

        if (fs.existsSync(absoluto)) {
            encontrados.push(ficheiro);
        }
    }

    for (const pastaRelativa of PASTAS_PERMITIDAS) {
        const pastaAbsoluta = path.join(ROOT_DIR, pastaRelativa);

        if (!fs.existsSync(pastaAbsoluta)) continue;

        listarFicheirosRecursivo({
            rootDir: ROOT_DIR,
            pastaAbsoluta,
            pastaRelativa,
            resultados: encontrados,
            profundidadeAtual: 0,
            maxProfundidade: config.max_profundidade
        });
    }

    return encontrados
        .filter((valor, index, arr) => arr.indexOf(valor) === index)
        .filter(validarCaminhoRelativoPermitido)
        .slice(0, config.max_ficheiros);
}

function listarFicheirosRecursivo({
    rootDir,
    pastaAbsoluta,
    pastaRelativa,
    resultados,
    profundidadeAtual,
    maxProfundidade
}) {
    if (profundidadeAtual > maxProfundidade) {
        return;
    }

    let itens = [];

    try {
        itens = fs.readdirSync(pastaAbsoluta, { withFileTypes: true });
    } catch {
        return;
    }

    for (const item of itens) {
        if (deveBloquearNome(item.name)) {
            continue;
        }

        const rel = path
            .join(pastaRelativa, item.name)
            .replace(/\\/g, '/');

        const absoluto = path.join(rootDir, rel);

        if (item.isDirectory()) {
            listarFicheirosRecursivo({
                rootDir,
                pastaAbsoluta: absoluto,
                pastaRelativa: rel,
                resultados,
                profundidadeAtual: profundidadeAtual + 1,
                maxProfundidade
            });

            continue;
        }

        if (!item.isFile()) {
            continue;
        }

        if (!extensaoPermitida(rel)) {
            continue;
        }

        if (!validarCaminhoRelativoPermitido(rel)) {
            continue;
        }

        resultados.push(rel);
    }
}

function lerArvoreSegura({
    rootDir,
    pastaAbsoluta,
    pastaRelativa,
    profundidadeAtual,
    maxProfundidade
}) {
    const node = {
        pasta: pastaRelativa,
        caminho: pastaRelativa,
        tipo: 'pasta',
        itens: []
    };

    if (profundidadeAtual > maxProfundidade) {
        node.truncado = true;
        return node;
    }

    let itens = [];

    try {
        itens = fs.readdirSync(pastaAbsoluta, { withFileTypes: true });
    } catch (err) {
        node.erro = err.message;
        return node;
    }

    node.itens = itens
        .filter(item => !deveBloquearNome(item.name))
        .map(item => {
            const rel = path
                .join(pastaRelativa, item.name)
                .replace(/\\/g, '/');

            const absoluto = path.join(rootDir, rel);

            if (item.isDirectory()) {
                if (profundidadeAtual + 1 > maxProfundidade) {
                    return {
                        nome: item.name,
                        tipo: 'pasta',
                        caminho: rel,
                        truncado: true
                    };
                }

                return lerArvoreSegura({
                    rootDir,
                    pastaAbsoluta: absoluto,
                    pastaRelativa: rel,
                    profundidadeAtual: profundidadeAtual + 1,
                    maxProfundidade
                });
            }

            return {
                nome: item.name,
                tipo: 'ficheiro',
                caminho: rel,
                extensao: path.extname(item.name).toLowerCase()
            };
        });

    return node;
}

// =====================================================
// LEITURA SEGURA
// =====================================================

function lerFicheiroTextoSeguro(caminhoAbsoluto, caminhoRelativo, config = LIMITES_PADRAO) {
    try {
        const rel = normalizarCaminhoRelativo(caminhoRelativo);

        if (!validarCaminhoRelativoPermitido(rel)) {
            return null;
        }

        if (!extensaoPermitida(rel)) {
            return null;
        }

        const stat = fs.statSync(caminhoAbsoluto);

        if (!stat.isFile()) {
            return null;
        }

        if (stat.size > config.max_tamanho_ficheiro_bytes) {
            return {
                caminho: rel,
                nome: path.basename(rel),
                extensao: path.extname(rel).toLowerCase(),
                tamanho: stat.size,
                conteudo: '[Ficheiro demasiado grande para leitura directa.]',
                truncado: true,
                motivo: 'tamanho_excedido'
            };
        }

        const conteudo = fs.readFileSync(caminhoAbsoluto, 'utf8');
        const max = config.max_caracteres_por_ficheiro;

        return {
            caminho: rel,
            nome: path.basename(rel),
            extensao: path.extname(rel).toLowerCase(),
            tamanho: stat.size,
            linhas: contarLinhas(conteudo),
            conteudo: conteudo.slice(0, max),
            truncado: conteudo.length > max
        };

    } catch (err) {
        return {
            caminho: caminhoRelativo,
            erro: err.message
        };
    }
}

// =====================================================
// VALIDAÇÕES
// =====================================================

function validarCaminhoRelativoPermitido(caminho) {
    const rel = normalizarCaminhoRelativo(caminho);

    if (!rel) return false;
    if (rel.includes('..')) return false;
    if (path.isAbsolute(rel)) return false;
    if (deveBloquearNome(rel)) return false;

    if (FICHEIROS_RAIZ_PERMITIDOS.includes(rel)) {
        return true;
    }

    const dentroDePastaPermitida = PASTAS_PERMITIDAS.some(pasta => {
        return rel === pasta || rel.startsWith(`${pasta}/`);
    });

    if (!dentroDePastaPermitida) {
        return false;
    }

    return extensaoPermitida(rel);
}

function extensaoPermitida(caminho) {
    const rel = normalizarCaminhoRelativo(caminho);

    if (rel.endsWith('.env.example')) {
        return true;
    }

    const ext = path.extname(rel).toLowerCase();

    return EXTENSOES_TEXTO_PERMITIDAS.includes(ext);
}

function deveBloquearNome(nome) {
    const lower = String(nome || '').toLowerCase();

    return NOMES_BLOQUEADOS.some(bloqueado => {
        return lower === bloqueado || lower.includes(`/${bloqueado}`) || lower.includes(bloqueado);
    });
}

// =====================================================
// NORMALIZAÇÃO / HELPERS
// =====================================================

function normalizarOpcoes(opcoes = {}) {
    return {
        max_ficheiros: limitarNumero(
            opcoes.max_ficheiros ?? opcoes.maxFicheiros ?? LIMITES_PADRAO.max_ficheiros,
            1,
            200
        ),

        max_caracteres_por_ficheiro: limitarNumero(
            opcoes.max_caracteres_por_ficheiro ??
            opcoes.maxCaracteresPorFicheiro ??
            LIMITES_PADRAO.max_caracteres_por_ficheiro,
            1000,
            60000
        ),

        max_tamanho_ficheiro_bytes: limitarNumero(
            opcoes.max_tamanho_ficheiro_bytes ??
            opcoes.maxTamanhoFicheiroBytes ??
            LIMITES_PADRAO.max_tamanho_ficheiro_bytes,
            1024,
            5 * 1024 * 1024
        ),

        max_profundidade: limitarNumero(
            opcoes.max_profundidade ??
            opcoes.maxProfundidade ??
            LIMITES_PADRAO.max_profundidade,
            0,
            8
        )
    };
}

function obterRootDir(deps = {}) {
    return deps.ROOT_DIR || path.resolve(__dirname, '..');
}

function normalizarCaminhoRelativo(caminho) {
    return String(caminho || '')
        .trim()
        .replace(/\\/g, '/')
        .replace(/^\/+/, '');
}

function contarLinhas(texto) {
    if (!texto) return 0;

    return String(texto).split(/\r?\n/).length;
}

function limitarNumero(valor, minimo, maximo) {
    const n = Number(valor);

    if (!Number.isFinite(n)) {
        return minimo;
    }

    if (n < minimo) return minimo;
    if (n > maximo) return maximo;

    return Math.round(n);
}

// =====================================================
// EXPORTS
// =====================================================

module.exports = {
    EXTENSOES_TEXTO_PERMITIDAS,
    PASTAS_PERMITIDAS,
    FICHEIROS_RAIZ_PERMITIDOS,
    NOMES_BLOQUEADOS,
    LIMITES_PADRAO,

    obterEstruturaFicheirosIA3D,
    obterConteudoFicheirosIA3D,
    lerFicheiroIA3D,
    procurarFicheirosIA3D,
    procurarConteudoIA3D,

    listarFicheirosPermitidos,
    lerFicheiroTextoSeguro,

    validarCaminhoRelativoPermitido,
    extensaoPermitida,
    deveBloquearNome,

    normalizarOpcoes,
    normalizarCaminhoRelativo
};