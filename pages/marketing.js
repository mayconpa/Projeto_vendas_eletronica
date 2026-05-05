/**
 * marketing.js — Hortifrut System
 *
 * Módulo responsável pela tela de Marketing:
 *  - Gerencia os produtos em destaque/promoção
 *  - Gerencia o upload do banner da tela inicial do app
 *  - Dispara notificações push via Firebase Cloud Messaging
 */

import { getApp } from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-app.js';
import {
    getFirestore,
    collection,
    getDocs,
    doc,
    setDoc,
    addDoc,
    getDoc,
    query,
    where,
    orderBy,
    limit,
    onSnapshot,
    serverTimestamp
} from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js';
import {
    getStorage,
    ref,
    uploadBytesResumable,
    getDownloadURL,
    deleteObject
} from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-storage.js';

const db = getFirestore(getApp());
const storage = getStorage(getApp());

export async function inicializarMarketing() {
    console.log('[Hortifrut] Inicializando módulo de Marketing...');

    /* ── Referências ao DOM: Banner ── */
    const bannerInput = document.getElementById('bannerInput');
    const bannerPreview = document.getElementById('bannerPreview');
    const bannerPlaceholder = document.getElementById('bannerPlaceholder');
    const statusBanner = document.getElementById('statusBanner');
    const tituloBanner = document.getElementById('tituloBanner');
    const linkBanner = document.getElementById('linkBanner');
    const btnSalvarBanner = document.getElementById('btnSalvarBanner');

    /* ── Referências ao DOM: Promoções ── */
    const buscaProdutoPromocao = document.getElementById('buscaProdutoPromocao');
    const dropdownBuscaProdutos = document.getElementById('dropdownBuscaProdutos');
    const listaProdutosPromocao = document.getElementById('listaProdutosPromocao');
    const btnSalvarPromocoes = document.getElementById('btnSalvarPromocoes');

    /* ── Referências ao DOM: Notificações ── */
    const tituloNotificacao = document.getElementById('tituloNotificacao');
    const mensagemNotificacao = document.getElementById('mensagemNotificacao');
    const publicoAlvoNotificacao = document.getElementById('publicoAlvoNotificacao');
    const btnEnviarNotificacao = document.getElementById('btnEnviarNotificacao');
    
    // Novos campos de Rota e Cliente Específico
    const acaoNotificacao = document.getElementById('acaoNotificacao');
    const divCaminhoCustomizado = document.getElementById('divCaminhoCustomizado');
    const caminhoCustomizado = document.getElementById('caminhoCustomizado');
    const divClienteEspecificoNotificacao = document.getElementById('divClienteEspecificoNotificacao');
    const buscaClienteNotificacao = document.getElementById('buscaClienteNotificacao');
    const clienteNotificacaoToken = document.getElementById('clienteNotificacaoToken');
    const listaClientesNotificacao = document.getElementById('listaClientesNotificacao');
    const listaHistoricoNotificacoes = document.getElementById('listaHistoricoNotificacoes');

    let novoArquivoBanner = null;
    let bannerUrlAtual = null;

    let produtosCadastrados = []; // Todos os produtos do banco
    let produtosPromocao = [];    // Produtos selecionados para promoção
    let produtosRemovidos = [];   // Produtos que foram retirados da lista

    // ─────────────────────────────────────────────
    // 1. CARREGAR DADOS ATUAIS DE MARKETING E PRODUTOS
    // ─────────────────────────────────────────────
    async function carregarDadosMarketing() {
        try {
            // Carrega as configurações gerais (apenas o banner agora)
            const docRef = doc(db, 'marketing', 'config_app');
            const docSnap = await getDoc(docRef);

            if (docSnap.exists()) {
                const dados = docSnap.data();
                
                // Preenche Banner
                if (dados.banner) {
                    if (statusBanner) statusBanner.value = dados.banner.status || 'ativo';
                    if (tituloBanner) tituloBanner.value = dados.banner.titulo || '';
                    if (linkBanner) linkBanner.value = dados.banner.link || '';
                    bannerUrlAtual = dados.banner.url || null;
                    
                    if (bannerUrlAtual && bannerPreview && bannerPlaceholder) {
                        bannerPreview.src = bannerUrlAtual;
                        bannerPreview.hidden = false;
                        bannerPlaceholder.hidden = true;
                    }
                }
            }

            // Busca TODOS os produtos para o autocomplete e para encontrar as promoções ativas
            const produtosSnap = await getDocs(collection(db, 'produtos'));
            produtosCadastrados = [];
            produtosPromocao = []; // Limpa antes de carregar
            produtosRemovidos = [];

            produtosSnap.forEach(docSnap => {
                const p = docSnap.data();
                const produtoId = docSnap.id;
                
                const produtoFormatado = {
                    id: produtoId,
                    nome: p.nome || '',
                    precoVenda: p.precoVenda || 0,
                    fotoUrl: p.fotoUrl || null
                };

                produtosCadastrados.push(produtoFormatado);

                // Se o produto tiver promoção configurada (mesmo que inativa, para poder reativar na tela)
                if (p.promocao) {
                    produtosPromocao.push({
                        ...produtoFormatado,
                        precoOriginal: produtoFormatado.precoVenda,
                        precoPromocional: p.promocao.preco || produtoFormatado.precoVenda,
                        dataInicio: p.promocao.dataInicio ? p.promocao.dataInicio.substring(0, 16) : '',
                        dataFim: p.promocao.dataFim ? p.promocao.dataFim.substring(0, 16) : '',
                        status: p.promocao.ativa ? 'ativo' : 'inativo'
                    });
                }
            });

            renderizarTabelaPromocoes();

        } catch (erro) {
            console.error('[Hortifrut] Erro ao carregar dados de marketing:', erro);
        }
    }

    carregarDadosMarketing();

    // ─────────────────────────────────────────────
    // 2. BANNER DA TELA INICIAL
    // ─────────────────────────────────────────────
    
    // Preview do Banner selecionado
    if (bannerInput) {
        bannerInput.addEventListener('change', () => {
            if (bannerInput.files[0]) {
                const file = bannerInput.files[0];
                const tiposPermitidos = ['image/png', 'image/jpeg', 'image/webp'];
                
                if (!tiposPermitidos.includes(file.type)) {
                    alert('Formato inválido. Use PNG, JPG ou WEBP.');
                    return;
                }

                novoArquivoBanner = file;

                const leitor = new FileReader();
                leitor.onload = (e) => {
                    bannerPreview.src = e.target.result;
                    bannerPreview.hidden = false;
                    bannerPlaceholder.hidden = true;
                };
                leitor.readAsDataURL(file);
            }
        });
    }

    // Salvar Banner
    if (btnSalvarBanner) {
        btnSalvarBanner.onclick = async () => {
            if (btnSalvarBanner.disabled) return;
            
            btnSalvarBanner.disabled = true;
            btnSalvarBanner.innerHTML = 'Salvando...';

            try {
                let urlFinalBanner = bannerUrlAtual;

                // Se houver nova imagem, faz upload
                if (novoArquivoBanner) {
                    const nomeArquivo = `marketing/banner_app_${Date.now()}.webp`;
                    const storageRef = ref(storage, nomeArquivo);
                    
                    // Upload
                    const snapshot = await uploadBytesResumable(storageRef, novoArquivoBanner);
                    urlFinalBanner = await getDownloadURL(snapshot.ref);
                    
                    novoArquivoBanner = null; // reseta
                }

                const payload = {
                    banner: {
                        status: statusBanner ? statusBanner.value : 'ativo',
                        url: urlFinalBanner,
                        titulo: tituloBanner ? tituloBanner.value.trim() : '',
                        link: linkBanner ? linkBanner.value.trim() : ''
                    },
                    atualizadoEm: serverTimestamp()
                };

                await setDoc(doc(db, 'marketing', 'config_app'), payload, { merge: true });
                bannerUrlAtual = urlFinalBanner;
                
                alert('Banner salvo com sucesso!');
            } catch (erro) {
                console.error('[Hortifrut] Erro ao salvar banner:', erro);
                alert('Erro ao salvar o banner.');
            } finally {
                btnSalvarBanner.disabled = false;
                btnSalvarBanner.innerHTML = `
                    <span class="btn-salvar-icone"><span class="material-symbols-rounded">publish</span></span>
                    <span class="btn-salvar-texto">Publicar Banner</span>
                `;
            }
        });
    }

    // ─────────────────────────────────────────────
    // 3. PROMOÇÕES (Autocomplete e Tabela)
    // ─────────────────────────────────────────────
    
    if (buscaProdutoPromocao && dropdownBuscaProdutos) {
        buscaProdutoPromocao.addEventListener('input', () => {
            const termo = buscaProdutoPromocao.value.trim().toLowerCase();
            dropdownBuscaProdutos.innerHTML = '';
            
            // Só pesquisa a partir de 3 caracteres (igual no estoque)
            if (termo.length > 0 && termo.length < 3) {
                dropdownBuscaProdutos.style.display = 'none';
                return;
            }

            // Se apagou tudo, esconde
            if (termo.length === 0) {
                dropdownBuscaProdutos.style.display = 'none';
                return;
            }

            const filtrados = produtosCadastrados.filter(p => p.nome.toLowerCase().includes(termo));

            if (filtrados.length === 0) {
                dropdownBuscaProdutos.innerHTML = '<li style="padding: 12px; color: var(--text-muted); text-align: center;">Nenhum produto encontrado.</li>';
                dropdownBuscaProdutos.style.display = 'block';
                return;
            }

            filtrados.forEach(produto => {
                const li = document.createElement('li');
                li.style.cssText = 'padding: 10px 16px; cursor: pointer; border-bottom: 1px solid var(--border); display: flex; justify-content: space-between; align-items: center; transition: background 0.2s;';
                
                const imgTag = produto.fotoUrl 
                    ? `<img src="${produto.fotoUrl}" style="width:32px; height:32px; border-radius:4px; object-fit:cover; margin-right: 12px; flex-shrink: 0;" alt="produto" />`
                    : `<div style="width:32px; height:32px; border-radius:4px; background:var(--green-pale); display:flex; align-items:center; justify-content:center; margin-right: 12px; flex-shrink: 0;"><span class="material-symbols-rounded" style="color:var(--green-main); font-size:18px;">inventory_2</span></div>`;

                li.innerHTML = `
                    <div style="display: flex; align-items: center;">
                        ${imgTag}
                        <span style="font-weight: 500; color: var(--text-primary);">${produto.nome}</span>
                    </div>
                    <span style="color: var(--text-muted); font-size: 13px;">R$ ${Number(produto.precoVenda).toFixed(2).replace('.', ',')}</span>
                `;
                
                li.addEventListener('mouseenter', () => li.style.background = 'var(--bg-color)');
                li.addEventListener('mouseleave', () => li.style.background = 'transparent');
                
                li.addEventListener('click', () => {
                    adicionarProdutoPromocao(produto);
                    buscaProdutoPromocao.value = '';
                    dropdownBuscaProdutos.style.display = 'none';
                });
                
                dropdownBuscaProdutos.appendChild(li);
            });
            
            dropdownBuscaProdutos.style.display = 'block';
        });

        // Fechar dropdown ao clicar fora
        document.addEventListener('click', (e) => {
            if (!buscaProdutoPromocao.contains(e.target) && !dropdownBuscaProdutos.contains(e.target)) {
                dropdownBuscaProdutos.style.display = 'none';
            }
        });
    }

    function adicionarProdutoPromocao(produto) {
        // Verifica se já está na lista
        if (produtosPromocao.some(p => p.id === produto.id)) {
            alert('Este produto já está na lista de promoções.');
            return;
        }

        // Se estava na lista de removidos, remove de lá
        produtosRemovidos = produtosRemovidos.filter(id => id !== produto.id);

        const hoje = new Date();
        const dataFim = new Date();
        dataFim.setDate(hoje.getDate() + 7); // Padrão: 7 dias

        produtosPromocao.push({
            id: produto.id,
            nome: produto.nome,
            precoOriginal: produto.precoVenda,
            precoPromocional: produto.precoVenda, // Inicializa com o preço normal
            dataInicio: hoje.toISOString().slice(0, 16),
            dataFim: dataFim.toISOString().slice(0, 16),
            fotoUrl: produto.fotoUrl || null,
            status: 'ativo'
        });

        renderizarTabelaPromocoes();
    }

    function removerProdutoPromocao(id) {
        produtosPromocao = produtosPromocao.filter(p => p.id !== id);
        // Marca o ID para ser atualizado no Firebase como inativo/removido na hora de salvar
        if (!produtosRemovidos.includes(id)) {
            produtosRemovidos.push(id);
        }
        renderizarTabelaPromocoes();
    }

    // Exporta globalmente para os botões "onchange" e "onclick" inline da tabela
    window.removerProdutoPromocao = removerProdutoPromocao;
    window.atualizarPrecoPromocional = (id, valor) => {
        const p = produtosPromocao.find(x => x.id === id);
        if (p) p.precoPromocional = parseFloat(valor) || 0;
    };
    window.atualizarStatusPromocao = (id, status) => {
        const p = produtosPromocao.find(x => x.id === id);
        if (p) p.status = status;
    };
    window.atualizarDataPromocao = (id, campo, valor) => {
        const p = produtosPromocao.find(x => x.id === id);
        if (p) p[campo] = valor;
    };

    function renderizarTabelaPromocoes() {
        if (!listaProdutosPromocao) return;
        listaProdutosPromocao.innerHTML = '';

        if (produtosPromocao.length === 0) {
            listaProdutosPromocao.innerHTML = `
                <tr>
                    <td colspan="7" style="text-align: center; color: var(--text-muted); padding: 20px;">
                        <span class="material-symbols-rounded" style="font-size: 32px; display: block; margin-bottom: 8px;">inventory_2</span>
                        Nenhum produto em promoção no momento.
                    </td>
                </tr>
            `;
            return;
        }

        produtosPromocao.forEach(p => {
            const tr = document.createElement('tr');
            
            const imgTag = p.fotoUrl 
                ? `<img src="${p.fotoUrl}" style="width:36px; height:36px; border-radius:6px; object-fit:cover; margin-right: 12px; flex-shrink: 0;" alt="produto" />`
                : `<div style="width:36px; height:36px; border-radius:6px; background:var(--green-pale); display:flex; align-items:center; justify-content:center; margin-right: 12px; flex-shrink: 0;"><span class="material-symbols-rounded" style="color:var(--green-main); font-size:20px;">inventory_2</span></div>`;

            tr.innerHTML = `
                <td>
                    <div style="display: flex; align-items: center;">
                        ${imgTag}
                        <span style="font-weight: 500;">${p.nome}</span>
                    </div>
                </td>
                <td style="color: var(--text-muted);">R$ ${Number(p.precoOriginal).toFixed(2).replace('.', ',')}</td>
                <td>
                    <div style="display: flex; align-items: center; gap: 4px;">
                        <span style="color: var(--green-main); font-weight: 600;">R$</span>
                        <input type="number" min="0" step="0.01" class="modal-input" style="width: 80px; padding: 6px; font-weight: 600;" value="${Number(p.precoPromocional).toFixed(2)}" onchange="window.atualizarPrecoPromocional('${p.id}', this.value)" />
                    </div>
                </td>
                <td>
                    <input type="datetime-local" class="modal-input" style="padding: 6px; font-size: 13px;" value="${p.dataInicio}" onchange="window.atualizarDataPromocao('${p.id}', 'dataInicio', this.value)" />
                </td>
                <td>
                    <input type="datetime-local" class="modal-input" style="padding: 6px; font-size: 13px;" value="${p.dataFim}" onchange="window.atualizarDataPromocao('${p.id}', 'dataFim', this.value)" />
                </td>
                <td>
                    <select class="modal-input modal-select" style="padding: 6px; font-size: 13px;" onchange="window.atualizarStatusPromocao('${p.id}', this.value)">
                        <option value="ativo" ${p.status === 'ativo' ? 'selected' : ''}>Ativo</option>
                        <option value="inativo" ${p.status === 'inativo' ? 'selected' : ''}>Inativo</option>
                    </select>
                </td>
                <td>
                    <button type="button" class="btn-acao btn-acao--excluir" title="Remover" onclick="window.removerProdutoPromocao('${p.id}')">
                        <span class="material-symbols-rounded">delete</span>
                    </button>
                </td>
            `;
            listaProdutosPromocao.appendChild(tr);
        });
    }

    if (btnSalvarPromocoes) {
        btnSalvarPromocoes.onclick = async () => {
            if (btnSalvarPromocoes.disabled) return;
            
            btnSalvarPromocoes.disabled = true;
            btnSalvarPromocoes.innerHTML = 'Salvando...';

            try {
                // Prepara as promessas de atualização de produtos
                const promises = [];

                // Atualiza os produtos que estão na lista
                produtosPromocao.forEach(p => {
                    const docRef = doc(db, 'produtos', p.id);
                    promises.push(setDoc(docRef, {
                        promocao: {
                            ativa: p.status === 'ativo',
                            preco: parseFloat(p.precoPromocional) || 0,
                            dataInicio: p.dataInicio ? p.dataInicio + ':00' : null,
                            dataFim: p.dataFim ? p.dataFim + ':59' : null
                        }
                    }, { merge: true }));
                });

                // Remove a promoção dos produtos que foram retirados
                produtosRemovidos.forEach(id => {
                    const docRef = doc(db, 'produtos', id);
                    promises.push(setDoc(docRef, {
                        promocao: {
                            ativa: false,
                            preco: null,
                            dataInicio: null,
                            dataFim: null
                        }
                    }, { merge: true }));
                });

                await Promise.all(promises);
                
                // Limpa a lista de removidos após sucesso
                produtosRemovidos = [];
                
                alert('Promoções salvas com sucesso!');
            } catch (erro) {
                console.error('[Hortifrut] Erro ao salvar promoções:', erro);
                alert('Erro ao salvar promoções.');
            } finally {
                btnSalvarPromocoes.disabled = false;
                btnSalvarPromocoes.innerHTML = `
                    <span class="btn-salvar-icone"><span class="material-symbols-rounded">save</span></span>
                    <span class="btn-salvar-texto">Salvar Promoções</span>
                `;
            }
        });
    }

    // ─────────────────────────────────────────────
    // 4. LÓGICA DE UI: NOTIFICAÇÕES E SELETORES
    // ─────────────────────────────────────────────
    if (publicoAlvoNotificacao) {
        publicoAlvoNotificacao.addEventListener('change', () => {
            if (publicoAlvoNotificacao.value === 'especifico') {
                divClienteEspecificoNotificacao.style.display = 'block';
            } else {
                divClienteEspecificoNotificacao.style.display = 'none';
            }
        });
    }

    if (acaoNotificacao) {
        acaoNotificacao.addEventListener('change', () => {
            if (acaoNotificacao.value === 'custom') {
                divCaminhoCustomizado.style.display = 'block';
            } else {
                divCaminhoCustomizado.style.display = 'none';
            }
        });
    }

    // Autocomplete para Clientes
    if (buscaClienteNotificacao) {
        buscaClienteNotificacao.addEventListener('input', async (e) => {
            const termo = e.target.value.trim().toLowerCase();
            if (termo.length < 2) {
                listaClientesNotificacao.style.display = 'none';
                return;
            }
            
            try {
                const clientesSnap = await getDocs(collection(db, 'clientes'));
                const resultados = [];
                
                clientesSnap.forEach(docSnap => {
                    const cli = docSnap.data();
                    const cliId = docSnap.id;
                    const nomeStr = (cli.nome || cli.displayName || '').toLowerCase();
                    const celStr = (cli.celular || cli.telefone || '').toLowerCase();
                    
                    if (nomeStr.includes(termo) || celStr.includes(termo)) {
                        resultados.push({ id: cliId, data: cli });
                    }
                });

                listaClientesNotificacao.innerHTML = '';
                if (resultados.length === 0) {
                    listaClientesNotificacao.innerHTML = '<div class="autocomplete-item" style="padding: 10px;">Nenhum cliente encontrado</div>';
                } else {
                    resultados.forEach(cliObj => {
                        const div = document.createElement('div');
                        div.className = 'autocomplete-item';
                        div.style.padding = '10px';
                        div.style.cursor = 'pointer';
                        
                        const n = cliObj.data.nome || cliObj.data.displayName || 'Sem nome';
                        const c = cliObj.data.celular || cliObj.data.telefone || '';
                        const hasToken = cliObj.data.fcmToken 
                            ? '<span style="color: var(--success-main); font-size: 11px;">✅ Push Ativo</span>' 
                            : '<span style="color: var(--danger-main); font-size: 11px;">❌ Sem Token</span>';
                        
                        div.innerHTML = `<strong>${n}</strong> <br><small>${c} | ${hasToken}</small>`;
                        
                        div.onclick = () => {
                            buscaClienteNotificacao.value = n;
                            clienteNotificacaoToken.value = cliObj.data.fcmToken || '';
                            listaClientesNotificacao.style.display = 'none';
                        };
                        listaClientesNotificacao.appendChild(div);
                    });
                }
                listaClientesNotificacao.style.display = 'block';
                
            } catch(erro) {
                console.error('[Hortifrut] Erro na busca de clientes:', erro);
            }
        });
        
        // Esconder dropdown ao clicar fora
        document.addEventListener('click', (e) => {
            if (e.target !== buscaClienteNotificacao && e.target !== listaClientesNotificacao) {
                listaClientesNotificacao.style.display = 'none';
            }
        });
    }

    // ─────────────────────────────────────────────
    // 5. ENVIO DE NOTIFICAÇÕES PUSH
    // ─────────────────────────────────────────────
    if (btnEnviarNotificacao) {
        btnEnviarNotificacao.onclick = async () => {
            if (btnEnviarNotificacao.disabled) return;

            const titulo = tituloNotificacao.value.trim();
            const msg = mensagemNotificacao.value.trim();
            const publico = publicoAlvoNotificacao.value;
            let acaoLink = acaoNotificacao ? acaoNotificacao.value : '/';

            if (acaoLink === 'custom' && caminhoCustomizado) {
                acaoLink = caminhoCustomizado.value.trim();
            }

            if (!titulo || !msg) {
                alert('Por favor, preencha o título e a mensagem da notificação.');
                return;
            }

            if (publico === 'especifico' && !clienteNotificacaoToken.value) {
                alert('O cliente selecionado não possui Token do Firebase habilitado ou você não selecionou nenhum da lista.');
                return;
            }

            btnEnviarNotificacao.disabled = true;
            const spanIcone = btnEnviarNotificacao.querySelector('.btn-salvar-icone');
            const spanTexto = btnEnviarNotificacao.querySelector('.btn-salvar-texto');
            if (spanIcone) spanIcone.style.display = 'none';
            if (spanTexto) spanTexto.textContent = 'Coletando...';

            try {
                let tokens = [];

                if (publico === 'especifico') {
                    // Puxa unicamente o token selecionado
                    tokens.push(clienteNotificacaoToken.value);
                } else {
                    // ── Buscar tokens FCM de múltiplos clientes ──
                    const clientesSnap = await getDocs(collection(db, 'clientes'));
                    const agora = new Date();
                    const trintaDiasAtras = new Date(agora.getTime() - 30 * 24 * 60 * 60 * 1000);

                    clientesSnap.forEach(docSnap => {
                        const cliente = docSnap.data();
                        if (!cliente.fcmToken) return;

                        if (publico === 'todos') {
                            tokens.push(cliente.fcmToken);
                        } else if (publico === 'ativos') {
                            const ultimoPedido = cliente.ultimoPedidoEm?.toDate?.() || null;
                            if (ultimoPedido && ultimoPedido >= trintaDiasAtras) {
                                tokens.push(cliente.fcmToken);
                            }
                        } else if (publico === 'inativos') {
                            const ultimoPedido = cliente.ultimoPedidoEm?.toDate?.() || null;
                            if (!ultimoPedido || ultimoPedido < trintaDiasAtras) {
                                tokens.push(cliente.fcmToken);
                            }
                        }
                    });
                }

                const tokensUnicos = [...new Set(tokens)];

                if (tokensUnicos.length === 0) {
                    console.warn(`Nenhum cliente do público "${publico}" possui notificações FCM habilitadas.`);
                }

                if (spanTexto) spanTexto.textContent = `Registrando ${tokensUnicos.length}...`;

                // ── Salvar pedido de notificação no Firestore ──
                await addDoc(collection(db, 'notificacoes_push'), {
                    titulo,
                    mensagem: msg,
                    publicoAlvo: publico,
                    rotaClick: acaoLink, // NOVO: Rota do Aplicativo
                    tokens: tokensUnicos,                     
                    totalDestinatarios: tokensUnicos.length,
                    status: 'pendente',
                    criadoEm: serverTimestamp()
                });

                // ── Feedback e limpeza ──
                tituloNotificacao.value = '';
                mensagemNotificacao.value = '';
                if (buscaClienteNotificacao) buscaClienteNotificacao.value = '';
                if (clienteNotificacaoToken) clienteNotificacaoToken.value = '';
                if (caminhoCustomizado) caminhoCustomizado.value = '';

                alert(`✅ Notificação "${titulo}" enfileirada com sucesso!\n📱 Será enviada para ${tokensUnicos.length} dispositivo(s).`);

            } catch (error) {
                console.error('[Hortifrut] Erro ao registrar notificação:', error);
                alert('Ocorreu um erro ao registrar a notificação. Verifique o console.');
            } finally {
                btnEnviarNotificacao.disabled = false;
                if (spanIcone) spanIcone.style.display = '';
                if (spanTexto) spanTexto.textContent = 'Enviar Notificação';
            }
        });
    }

    // ─────────────────────────────────────────────
    // 6. HISTÓRICO DE NOTIFICAÇÕES (Em tempo real)
    // ─────────────────────────────────────────────
    function monitorarHistoricoNotificacoes() {
        if (!listaHistoricoNotificacoes) return;

        const agora = new Date();
        const seteDiasAtras = new Date(agora.getTime() - 7 * 24 * 60 * 60 * 1000);

        // Limitamos para manter leve
        const q = query(
            collection(db, 'notificacoes_push'),
            where('criadoEm', '>=', seteDiasAtras),
            orderBy('criadoEm', 'desc'),
            limit(30)
        );

        onSnapshot(q, (querySnapshot) => {
            listaHistoricoNotificacoes.innerHTML = '';
            
            if (querySnapshot.empty) {
                listaHistoricoNotificacoes.innerHTML = `
                    <tr><td colspan="6" style="text-align: center; padding: 20px; color: var(--text-light);">Nenhum histórico nos últimos 7 dias.</td></tr>
                `;
                return;
            }

            querySnapshot.forEach((docSnap) => {
                const data = docSnap.data();
                const tr = document.createElement('tr');
                
                // Formatar Data
                let dataFormatada = '-';
                if (data.criadoEm) {
                    const d = data.criadoEm.toDate();
                    dataFormatada = d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', {hour: '2-digit', minute:'2-digit'});
                }

                // Badge de status
                let statusHtml = `<span class="badge" style="background-color: var(--warning-main); color: #fff;">${data.status || 'pendente'}</span>`;
                if (data.status === 'enviado') {
                    statusHtml = `<span class="badge" style="background-color: var(--success-main); color: #fff;">Enviado</span>`;
                } else if (String(data.status).includes('erro') || String(data.status).includes('falhou')) {
                    statusHtml = `<span class="badge" style="background-color: var(--danger-main); color: #fff;">Falhou</span>`;
                }

                tr.innerHTML = `
                    <td style="padding-left: 20px; font-size: 13px;">${dataFormatada}</td>
                    <td><strong>${data.titulo || '-'}</strong></td>
                    <td style="text-transform: capitalize; font-size: 13px;">${data.publicoAlvo || '-'}</td>
                    <td>${statusHtml}</td>
                    <td style="text-align: center; color: var(--success-main); font-weight: bold;">${data.sucessos !== undefined ? data.sucessos : '-'}</td>
                    <td style="text-align: center; color: var(--danger-main); padding-right: 20px;">${data.falhas !== undefined ? data.falhas : '-'}</td>
                `;
                listaHistoricoNotificacoes.appendChild(tr);
            });
        }, (error) => {
            console.error("[Hortifrut] Erro no histórico de notificações:", error);
            // Ignora se for erro de índice para não estragar UX
        });
    }

    monitorarHistoricoNotificacoes();

}
