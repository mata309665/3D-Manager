// =====================================================
// 3D MANAGER - IA3D_LEITURA.JS
// Rotas e lógica da IA3D em modo apenas leitura
// A IA3D pode consultar dados e ficheiros permitidos,
// mas NÃO pode alterar a base de dados.
// Uso interno do app.js
// =====================================================

'use strict';

const express = require('express');
const { GoogleGenAI } = require('@google/genai');

const {
    obterContextoIA3D,
    obterResumoSistemaIA3D,
    obterDadosBaseDadosIA3D,
    obterPecasIA3D,
    obterMateriaisIA3D,
    obterFilamentosIA3D,
    obterEncomendasIA3D,
    obterClientesIA3D,
    obterImpressorasIA3D,
    obterMovimentosStockIA3D,
    obterSettingsIA3D,
    registarLogIA3DLeitura,
    criarInstrucaoSistemaIA3D,
    normalizarConfigIA3D
} = require('./ia3d_contexto');

const {
    obterEstruturaFicheirosIA3D,
    obterConteudoFicheirosIA3D,
    lerFicheiroIA3D,
    procurarFicheirosIA3D,
    procurarConteudoIA3D
} = require('./ia3d_ficheiros');

// =====================================================
// CONFIGURAÇÃO
// =====================================================

const MODELO_GEMINI_PADRAO = 'gemini-2.5-flash';

const IA3D_PERMISSOES = {
    modo: 'leitura',
    pode_ler_db: true,
    pode_ler_ficheiros: true,
    pode_modificar_db: false,
    pode_executar_sql: false,
    pode_apagar_dados: false,
    pode_criar_dados: false,
    pode_editar_dados: false
};

const COMANDOS_BLOQUEADOS = [
    'delete',
    'drop',
    'truncate',
    'update',
    'insert',
    'alter',
    'create',
    'replace',
    'exec',
    'execute',
    'sqlite',
    'sql',
    'apaga',
    'apagar',
    'elimina',
    'eliminar',
    'remove',
    'remover',
    'cria',
    'criar',
    'edita',
    'editar',
    'altera',
    'alterar',
    'modifica',
    'modificar',
    'grava',
    'gravar',
    'guardar'
];

// =====================================================
// ROTAS
// =====================================================

function criarRotasIA3DLeitura(deps = {}) {
    validarDependencias(deps);

    const router = express.Router();

    const ai = criarClienteIA(deps);

    // -------------------------------------------------
    // ESTADO DA IA3D
    // -------------------------------------------------

    router.get('/estado', async (req, res) => {
        try {
            res.json({
                sucesso: true,
                nome: 'IA3D',
                modo: 'leitura',
                modelo: deps.MODELO_GEMINI || MODELO_GEMINI_PADRAO,
                gemini_configurado: Boolean(deps.GEMINI_API_KEY || process.env.GEMINI_API_KEY),
                permissoes: IA3D_PERMISSOES,
                aviso: 'A IA3D está em modo apenas leitura. Pode analisar dados e ficheiros permitidos, mas não pode modificar a base de dados.'
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // CONTEXTO COMPLETO
    // -------------------------------------------------

    router.get('/contexto', async (req, res) => {
        try {
            const config = normalizarConfigPedido(req.query || {});
            const contexto = await obterContextoIA3D(deps, config);

            res.json(contexto);

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // RESUMO DO SISTEMA
    // -------------------------------------------------

    router.get('/resumo', async (req, res) => {
        try {
            const resumo = await obterResumoSistemaIA3D(deps);

            res.json({
                sucesso: true,
                resumo
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // DADOS POR ÁREA
    // -------------------------------------------------

    router.get('/dados', async (req, res) => {
        try {
            const config = normalizarConfigPedido(req.query || {});
            const dados = await obterDadosBaseDadosIA3D(deps, config);

            res.json({
                sucesso: true,
                dados
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    router.get('/dados/pecas', async (req, res) => {
        try {
            const config = normalizarConfigPedido(req.query || {});
            const dados = await obterPecasIA3D(deps, config);

            res.json({
                sucesso: true,
                total: dados.length,
                pecas: dados
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    router.get('/dados/materiais', async (req, res) => {
        try {
            const config = normalizarConfigPedido(req.query || {});
            const dados = await obterMateriaisIA3D(deps, config);

            res.json({
                sucesso: true,
                total: dados.length,
                materiais: dados
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    router.get('/dados/filamentos', async (req, res) => {
        try {
            const config = normalizarConfigPedido(req.query || {});
            const dados = await obterFilamentosIA3D(deps, config);

            res.json({
                sucesso: true,
                total: dados.length,
                filamentos: dados
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    router.get('/dados/encomendas', async (req, res) => {
        try {
            const config = normalizarConfigPedido(req.query || {});
            const dados = await obterEncomendasIA3D(deps, config);

            res.json({
                sucesso: true,
                total: dados.length,
                encomendas: dados
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    router.get('/dados/clientes', async (req, res) => {
        try {
            const config = normalizarConfigPedido(req.query || {});
            const dados = await obterClientesIA3D(deps, config);

            res.json({
                sucesso: true,
                total: dados.length,
                clientes: dados
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    router.get('/dados/impressoras', async (req, res) => {
        try {
            const config = normalizarConfigPedido(req.query || {});
            const dados = await obterImpressorasIA3D(deps, config);

            res.json({
                sucesso: true,
                total: dados.length,
                impressoras: dados
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    router.get('/dados/stock-movimentos', async (req, res) => {
        try {
            const config = normalizarConfigPedido(req.query || {});
            const dados = await obterMovimentosStockIA3D(deps, config);

            res.json({
                sucesso: true,
                total: dados.length,
                movimentos: dados
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    router.get('/dados/settings', async (req, res) => {
        try {
            const dados = await obterSettingsIA3D(deps);

            res.json({
                sucesso: true,
                settings: dados
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // FICHEIROS DO PROJECTO
    // -------------------------------------------------

    router.get('/ficheiros/estrutura', async (req, res) => {
        try {
            const estrutura = obterEstruturaFicheirosIA3D(deps, req.query || {});

            res.json({
                sucesso: true,
                estrutura
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    router.get('/ficheiros/conteudo', async (req, res) => {
        try {
            const ficheiros = obterConteudoFicheirosIA3D(deps, req.query || {});

            res.json({
                sucesso: true,
                total: ficheiros.length,
                ficheiros
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    router.get('/ficheiros/ler', async (req, res) => {
        try {
            const caminho = String(req.query.caminho || '').trim();

            if (!caminho) {
                return res.status(400).json({
                    erro: 'Tens de indicar o caminho do ficheiro.'
                });
            }

            const ficheiro = lerFicheiroIA3D(caminho, deps, req.query || {});

            if (!ficheiro.sucesso) {
                return res.status(400).json(ficheiro);
            }

            res.json(ficheiro);

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    router.get('/ficheiros/procurar', async (req, res) => {
        try {
            const termo = String(req.query.q || req.query.termo || '').trim();

            if (!termo) {
                return res.status(400).json({
                    erro: 'Tens de indicar um termo de pesquisa.'
                });
            }

            const resultados = procurarFicheirosIA3D(termo, deps, req.query || {});

            res.json({
                sucesso: true,
                termo,
                total: resultados.length,
                resultados
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    router.get('/ficheiros/procurar-conteudo', async (req, res) => {
        try {
            const termo = String(req.query.q || req.query.termo || '').trim();

            if (!termo) {
                return res.status(400).json({
                    erro: 'Tens de indicar um termo de pesquisa.'
                });
            }

            const resultados = procurarConteudoIA3D(termo, deps, req.query || {});

            res.json({
                sucesso: true,
                termo,
                total_ficheiros: resultados.length,
                resultados
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // PERGUNTAR À IA3D
    // -------------------------------------------------

    router.post('/', async (req, res) => {
        try {
            if (!ai) {
                return res.status(500).json({
                    erro: 'A IA3D ainda não está configurada. Falta a GEMINI_API_KEY no ficheiro .env.'
                });
            }

            const mensagem = String(req.body.mensagem || req.body.pergunta || '').trim();

            if (!mensagem) {
                return res.status(400).json({
                    erro: 'Escreve uma pergunta para a IA3D.'
                });
            }

            const verificacao = verificarMensagemSegura(mensagem);

            if (!verificacao.segura) {
                return res.status(403).json({
                    erro: 'A IA3D está em modo apenas leitura e não pode executar esse pedido.',
                    motivo: verificacao.motivo,
                    permissoes: IA3D_PERMISSOES
                });
            }

            const pagina = String(req.body.pagina || '').trim() || 'desconhecida';

            const historico = Array.isArray(req.body.historico)
                ? req.body.historico.slice(-14)
                : [];

            const config = normalizarConfigPedido({
                ...(req.body.config || {}),
                incluir_ficheiros_projecto: req.body.incluir_ficheiros_projecto !== false,
                incluir_estrutura_projecto: req.body.incluir_estrutura_projecto !== false,
                incluir_dados_db: req.body.incluir_dados_db !== false
            });

            const contexto = await obterContextoIA3D(deps, config);

            const instrucaoSistema = criarInstrucaoSistemaIA3D(contexto, {
                pagina
            });

            const promptFinal = `
${instrucaoSistema}

Histórico recente da conversa:
${JSON.stringify(historico, null, 2)}

Pergunta actual do utilizador:
${mensagem}

Responde apenas com base no contexto fornecido.
Se a pergunta pedir para alterar dados, apagar dados, criar registos, executar SQL ou modificar ficheiros, recusa de forma breve e explica que estás em modo apenas leitura.
`;

            const resposta = await ai.models.generateContent({
                model: deps.MODELO_GEMINI || MODELO_GEMINI_PADRAO,
                contents: [
                    {
                        role: 'user',
                        parts: [
                            {
                                text: promptFinal
                            }
                        ]
                    }
                ]
            });

            const textoResposta = resposta.text || 'Não consegui gerar uma resposta neste momento.';

            await registarLogIA3DLeitura(deps, {
                pagina,
                pergunta: mensagem,
                resposta: textoResposta,
                contexto_resumo: contexto.resumo || {}
            });

            res.json({
                sucesso: true,
                modo: 'leitura',
                resposta: textoResposta,
                contexto_resumo: contexto.resumo || {},
                permissoes: IA3D_PERMISSOES
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    // -------------------------------------------------
    // PERGUNTA RÁPIDA SEM FICHEIROS DO PROJECTO
    // -------------------------------------------------

    router.post('/rapido', async (req, res) => {
        try {
            if (!ai) {
                return res.status(500).json({
                    erro: 'A IA3D ainda não está configurada. Falta a GEMINI_API_KEY no ficheiro .env.'
                });
            }

            const mensagem = String(req.body.mensagem || req.body.pergunta || '').trim();

            if (!mensagem) {
                return res.status(400).json({
                    erro: 'Escreve uma pergunta para a IA3D.'
                });
            }

            const verificacao = verificarMensagemSegura(mensagem);

            if (!verificacao.segura) {
                return res.status(403).json({
                    erro: 'A IA3D está em modo apenas leitura e não pode executar esse pedido.',
                    motivo: verificacao.motivo,
                    permissoes: IA3D_PERMISSOES
                });
            }

            const pagina = String(req.body.pagina || '').trim() || 'desconhecida';

            const contexto = await obterContextoIA3D(deps, {
                incluir_ficheiros_projecto: false,
                incluir_estrutura_projecto: false,
                incluir_dados_db: true,
                max_pecas: 40,
                max_materiais: 50,
                max_filamentos: 60,
                max_encomendas: 80,
                max_clientes: 50,
                max_impressoras: 30,
                max_movimentos_stock: 30
            });

            const instrucaoSistema = criarInstrucaoSistemaIA3D(contexto, {
                pagina
            });

            const promptFinal = `
${instrucaoSistema}

Pergunta actual do utilizador:
${mensagem}

Responde apenas com base nos dados fornecidos.
`;

            const resposta = await ai.models.generateContent({
                model: deps.MODELO_GEMINI || MODELO_GEMINI_PADRAO,
                contents: [
                    {
                        role: 'user',
                        parts: [
                            {
                                text: promptFinal
                            }
                        ]
                    }
                ]
            });

            const textoResposta = resposta.text || 'Não consegui gerar uma resposta neste momento.';

            await registarLogIA3DLeitura(deps, {
                pagina,
                pergunta: mensagem,
                resposta: textoResposta,
                contexto_resumo: contexto.resumo || {}
            });

            res.json({
                sucesso: true,
                modo: 'leitura',
                resposta: textoResposta,
                contexto_resumo: contexto.resumo || {},
                permissoes: IA3D_PERMISSOES
            });

        } catch (err) {
            return erroServidor(res, err);
        }
    });

    return router;
}

function registarRotasIA3DLeitura(app, deps = {}) {
    app.use('/api/ia3d', criarRotasIA3DLeitura(deps));
}

// =====================================================
// IA / GEMINI
// =====================================================

function criarClienteIA(deps = {}) {
    const apiKey = deps.GEMINI_API_KEY || process.env.GEMINI_API_KEY || '';

    if (!apiKey) {
        console.warn('AVISO: GEMINI_API_KEY não definida. IA3D ficará indisponível.');
        return null;
    }

    return new GoogleGenAI({
        apiKey
    });
}

// =====================================================
// SEGURANÇA DE LEITURA
// =====================================================

function verificarMensagemSegura(mensagem) {
    const texto = String(mensagem || '').trim();
    const lower = texto.toLowerCase();

    if (!texto) {
        return {
            segura: false,
            motivo: 'Mensagem vazia.'
        };
    }

    if (pareceComandoDeEscrita(lower)) {
        return {
            segura: false,
            motivo: 'O pedido parece tentar modificar dados ou executar comandos. A IA3D está em modo apenas leitura.'
        };
    }

    if (pareceSQLLivre(lower)) {
        return {
            segura: false,
            motivo: 'O pedido parece conter SQL livre. A IA3D não pode executar SQL.'
        };
    }

    return {
        segura: true,
        motivo: ''
    };
}

function pareceComandoDeEscrita(textoLower) {
    const inicio = textoLower.trim();

    if (inicio.startsWith('.')) {
        return true;
    }

    const padroes = [
        'apaga ',
        'apagar ',
        'elimina ',
        'eliminar ',
        'remove ',
        'remover ',
        'cria ',
        'criar ',
        'adiciona ',
        'adicionar ',
        'edita ',
        'editar ',
        'altera ',
        'alterar ',
        'modifica ',
        'modificar ',
        'grava ',
        'gravar ',
        'guarda ',
        'guardar ',
        'actualiza ',
        'atualiza ',
        'actualizar ',
        'atualizar ',
        'marca como ',
        'muda ',
        'mudar ',
        'define ',
        'definir ',
        'insere ',
        'inserir '
    ];

    return padroes.some(padrao => inicio.includes(padrao));
}

function pareceSQLLivre(textoLower) {
    const normalizado = textoLower
        .replace(/\s+/g, ' ')
        .trim();

    const sqlPadroes = [
        'select ',
        'insert ',
        'update ',
        'delete ',
        'drop ',
        'alter ',
        'create table',
        'truncate ',
        'replace into',
        'pragma ',
        'sqlite_master',
        'from encomendas',
        'from clientes',
        'from filamentos',
        'from materiais',
        'from pecas',
        'from settings'
    ];

    return sqlPadroes.some(padrao => normalizado.includes(padrao));
}

// =====================================================
// CONFIGURAÇÃO DO PEDIDO
// =====================================================

function normalizarConfigPedido(body = {}) {
    const config = {
        incluir_ficheiros_projecto: normalizarBoolean(
            body.incluir_ficheiros_projecto ??
            body.incluirFicheirosProjecto ??
            true
        ),

        incluir_estrutura_projecto: normalizarBoolean(
            body.incluir_estrutura_projecto ??
            body.incluirEstruturaProjecto ??
            true
        ),

        incluir_dados_db: normalizarBoolean(
            body.incluir_dados_db ??
            body.incluirDadosDb ??
            true
        ),

        max_pecas: normalizarNumero(body.max_pecas ?? body.maxPecas ?? 60),
        max_materiais: normalizarNumero(body.max_materiais ?? body.maxMateriais ?? 80),
        max_filamentos: normalizarNumero(body.max_filamentos ?? body.maxFilamentos ?? 100),
        max_encomendas: normalizarNumero(body.max_encomendas ?? body.maxEncomendas ?? 120),
        max_clientes: normalizarNumero(body.max_clientes ?? body.maxClientes ?? 80),
        max_impressoras: normalizarNumero(body.max_impressoras ?? body.maxImpressoras ?? 50),
        max_movimentos_stock: normalizarNumero(body.max_movimentos_stock ?? body.maxMovimentosStock ?? 80),

        max_ficheiros_contexto: normalizarNumero(
            body.max_ficheiros_contexto ??
            body.maxFicheirosContexto ??
            50
        ),

        max_caracteres_por_ficheiro: normalizarNumero(
            body.max_caracteres_por_ficheiro ??
            body.maxCaracteresPorFicheiro ??
            18000
        )
    };

    return normalizarConfigIA3D(config);
}

// =====================================================
// VALIDAÇÕES
// =====================================================

function validarDependencias(deps = {}) {
    const obrigatorias = [
        'dbGet',
        'dbAll',
        'dbRun'
    ];

    obrigatorias.forEach(nome => {
        if (typeof deps[nome] !== 'function') {
            throw new Error(`modules/ia3d_leitura.js: falta dependência ${nome}.`);
        }
    });
}

// =====================================================
// HELPERS
// =====================================================

function normalizarBoolean(valor) {
    if (valor === true) return true;
    if (valor === false) return false;

    const texto = String(valor || '').trim().toLowerCase();

    if (['true', '1', 'sim', 'yes', 'on'].includes(texto)) {
        return true;
    }

    if (['false', '0', 'nao', 'não', 'no', 'off'].includes(texto)) {
        return false;
    }

    return Boolean(valor);
}

function normalizarNumero(valor) {
    if (valor === null || valor === undefined || valor === '') {
        return 0;
    }

    if (typeof valor === 'string') {
        valor = valor
            .replace(/\s+/g, '')
            .replace(',', '.');
    }

    const numero = Number(valor);

    if (!Number.isFinite(numero)) {
        return 0;
    }

    return numero;
}

function erroServidor(res, err) {
    console.error(err);

    return res.status(500).json({
        erro: err.message || 'Erro interno do servidor.'
    });
}

// =====================================================
// EXPORTS
// =====================================================

module.exports = {
    criarRotasIA3DLeitura,
    registarRotasIA3DLeitura,

    criarClienteIA,

    verificarMensagemSegura,
    pareceComandoDeEscrita,
    pareceSQLLivre,

    normalizarConfigPedido,

    IA3D_PERMISSOES,
    COMANDOS_BLOQUEADOS,
    MODELO_GEMINI_PADRAO
};