/**
 * modal-produto.js — Hortifrut System
 *
 * Gerencia o modal de cadastro de produtos:
 *  - Carregamento dinâmico de categorias do Firestore
 *  - Preview e redimensionamento de imagem (128x128)
 *  - Cálculo automático de preço de venda (Compra + Lucro %)
 *  - Integração com Firestore (coleção "produtos") e Storage (pasta produtos/)
 */

import { getApp } from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-app.js';
import {
    getFirestore, collection, addDoc, setDoc, updateDoc, doc, serverTimestamp, getDocs, orderBy, query, increment
} from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js';
import {
    getStorage, ref, uploadBytesResumable, getDownloadURL, deleteObject
} from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-storage.js';

const db = getFirestore(getApp());
const storage = getStorage(getApp());

export function inicializarModalProduto() {
    /* ── Referências ao DOM ── */
    const backdrop = document.getElementById('modalProdutoBackdrop');
    const btnFechar = document.getElementById('btnFecharModalProduto');
    const btnCancelar = document.getElementById('btnCancelarProduto');
    const btnSalvar = document.getElementById('btnSalvarProduto');
    const form = document.getElementById('formNovoProduto');
    const feedbackEl = document.getElementById('modalProdutoFeedback');

    /* Campos de Preço */
    const inputCompra = document.getElementById('produtoPrecoCompra');
    const inputLucro = document.getElementById('produtoLucro');
    const inputVenda = document.getElementById('produtoPrecoVenda');

    /* Upload Arrays (3 imagens) */
    const uploadInputs = [
        document.getElementById('produtoFoto1'),
        document.getElementById('produtoFoto2'),
        document.getElementById('produtoFoto3')
    ];
    const fotoPreviews = [
        document.getElementById('fotoPreviewProduto1'),
        document.getElementById('fotoPreviewProduto2'),
        document.getElementById('fotoPreviewProduto3')
    ];
    const uploadPlaceholders = [
        document.getElementById('uploadPlaceholderProduto1'),
        document.getElementById('uploadPlaceholderProduto2'),
        document.getElementById('uploadPlaceholderProduto3')
    ];
    const progressBars = [
        document.getElementById('uploadProgressBarProduto1'),
        document.getElementById('uploadProgressBarProduto2'),
        document.getElementById('uploadProgressBarProduto3')
    ];
    const progressFills = [
        document.getElementById('uploadProgressFillProduto1'),
        document.getElementById('uploadProgressFillProduto2'),
        document.getElementById('uploadProgressFillProduto3')
    ];
    const uploadStatuses = [
        document.getElementById('uploadStatusProduto1'),
        document.getElementById('uploadStatusProduto2'),
        document.getElementById('uploadStatusProduto3')
    ];

    /* Categorias Customizadas */
    const btnAbrirCategorias = document.getElementById('btnAbrirCategorias');
    const textoCategoriasSelecionadas = document.getElementById('textoCategoriasSelecionadas');
    const modalCategoriasBackdrop = document.getElementById('modalCategoriasBackdrop');
    const listaCategoriasCheck = document.getElementById('listaCategoriasCheck');
    const btnFecharModalCategorias = document.getElementById('btnFecharModalCategorias');
    const btnSalvarModalCategorias = document.getElementById('btnSalvarModalCategorias');
    
    const inputQuantidade = document.getElementById('produtoQuantidade');
    const inputCodigo = document.getElementById('produtoCodigo');

    if (!backdrop) return;

    /* Estado */
    let modoEdicao = false;
    let docIdEdicao = null;
    let fotosAtuais = [null, null, null]; // Guarda as URLs atuais das 3 fotos
    let categoriasAtuais = []; // Guarda a lista de IDs de categorias da edição
    let categoriasSelecionadas = []; // Guarda as opções que o usuário marcou no form
    let categoriasDisponiveis = []; // Lista cacheada do banco {id, nome}
    let arquivosSelecionados = [null, null, null]; // Guarda os novos arquivos para upload

    // ─────────────────────────────────────────────
    // ABRIR / FECHAR
    // ─────────────────────────────────────────────
    async function abrirModal() {
        modoEdicao = false;
        docIdEdicao = null;
        fotosAtuais = [null, null, null];
        categoriasAtuais = [];
        categoriasSelecionadas = [];
        document.getElementById('modalProdutoTitulo').textContent = 'Novo Produto';
        btnSalvar.querySelector('.btn-salvar-texto').textContent = 'Salvar Produto';

        if (inputCodigo) {
            // Gera um código numérico de 8 dígitos
            inputCodigo.value = Math.floor(10000000 + Math.random() * 90000000).toString();
        }

        limparFormulario(true);
        await carregarCategoriasNoSelect();
        atualizarTextoCategorias();

        backdrop.classList.add('modal-ativo');
        document.body.style.overflow = 'hidden';
    }

    function fecharModal() {
        backdrop.classList.remove('modal-ativo');
        document.body.style.overflow = '';
        limparFormulario(false);
    }

    async function abrirModoEdicao(docId, dados) {
        modoEdicao = true;
        docIdEdicao = docId;
        fotosAtuais = dados.fotos || [dados.fotoUrl || null, null, null];
        categoriasAtuais = Array.isArray(dados.categoriasId) ? [...dados.categoriasId] : 
                           (dados.categoriaId ? [dados.categoriaId] : []);

        document.getElementById('modalProdutoTitulo').textContent = 'Editar Produto';
        btnSalvar.querySelector('.btn-salvar-texto').textContent = 'Salvar Alterações';

        await carregarCategoriasNoSelect();

        /* Preenche os campos */
        if (inputCodigo) {
            inputCodigo.value = dados.codigo || Math.floor(10000000 + Math.random() * 90000000).toString();
        }
        document.getElementById('produtoNome').value = dados.nome || '';
        // Preenche o campo marca, persistindo as informações para edição
        document.getElementById('produtoMarca').value = dados.marca || '';
        // Seleciona as múltiplas categorias
        categoriasSelecionadas = [...categoriasAtuais];
        atualizarTextoCategorias();
        
        document.getElementById('produtoUnidade').value = dados.unidade || 'kg';
        function formataMoedaJS(valorNumerico) {
            if (!valorNumerico && valorNumerico !== 0) return '';
            return parseFloat(valorNumerico).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
        }

        document.getElementById('produtoPrecoCompra').value = formataMoedaJS(dados.precoCompra || 0);
        document.getElementById('produtoLucro').value = dados.lucroPorcentagem || 0;
        document.getElementById('produtoPrecoVenda').value = formataMoedaJS(dados.precoVenda || 0);
        document.getElementById('produtoQuantidade').value = dados.quantidade || 0;
        document.getElementById('produtoStatus').value = dados.status || 'Ativo';
        document.getElementById('produtoObservacao').value = dados.observacao || '';

        for (let i = 0; i < 3; i++) {
            if (fotosAtuais[i]) {
                fotoPreviews[i].src = fotosAtuais[i];
                fotoPreviews[i].hidden = false;
                uploadPlaceholders[i].hidden = true;
            }
        }

        backdrop.classList.add('modal-ativo');
        document.body.style.overflow = 'hidden';
    }

    /* Listeners para abertura/fechamento */
    btnFechar.addEventListener('click', fecharModal);
    btnCancelar.addEventListener('click', fecharModal);
    // backdrop.addEventListener('click', (e) => { if (e.target === backdrop) fecharModal(); }); // Desativado a pedido do usuário

    /* Expõe globalmente */
    window.abrirModalProduto = abrirModal;
    window.preencherModalProduto = abrirModoEdicao;

    // ─────────────────────────────────────────────
    // CÁLCULO DE PREÇO
    // ─────────────────────────────────────────────
    function desformatarValorMoeda(str) {
        if (!str) return 0;
        if (typeof str === 'number') return str;
        let nums = str.replace(/\D/g, '');
        return nums ? (parseInt(nums, 10) / 100) : 0;
    }

    function calcularPrecoVenda() {
        const compra = desformatarValorMoeda(inputCompra.value);
        const lucro = parseFloat(inputLucro.value) || 0;
        const venda = compra * (1 + lucro / 100);
        
        // Use the formatter function we added above, though we'll redefine it locally for safety if needed,
        // or just let it use the exact same calculation logic
        inputVenda.value = parseFloat(venda).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    }

    function calcularLucroPorcentagem() {
        const compra = desformatarValorMoeda(inputCompra.value);
        const venda = desformatarValorMoeda(inputVenda.value);
        
        if (compra > 0) {
            const lucro = ((venda / compra) - 1) * 100;
            inputLucro.value = lucro.toFixed(1);
        } else {
            inputLucro.value = 0;
        }
    }

    function formatarMoedaInput(e) {
        let val = e.target.value.replace(/\D/g, '');
        if (!val) {
            e.target.value = '';
            return;
        }
        e.target.value = (parseInt(val, 10) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    }

    inputCompra.addEventListener('input', (e) => {
        formatarMoedaInput(e);
        calcularPrecoVenda();
    });
    inputLucro.addEventListener('input', calcularPrecoVenda);
    inputVenda.addEventListener('input', (e) => {
        formatarMoedaInput(e);
        calcularLucroPorcentagem();
    });

    // ─────────────────────────────────────────────
    // CATEGORIAS: Carregar, Texto e Modal Interno
    // ─────────────────────────────────────────────
    async function carregarCategoriasNoSelect() {
        try {
            const q = query(collection(db, 'categorias'), orderBy('nome', 'asc'));
            const snap = await getDocs(q);

            categoriasDisponiveis = [];
            snap.forEach(doc => {
                const cat = doc.data();
                if (cat.status === 'Ativa') {
                    categoriasDisponiveis.push({ id: doc.id, nome: cat.nome, fotoUrl: cat.fotoUrl || null });
                }
            });
        } catch (erro) {
            console.error('[Hortifrut] Erro ao buscar categorias:', erro);
        }
    }

    function atualizarTextoCategorias() {
        if (categoriasSelecionadas.length === 0) {
            textoCategoriasSelecionadas.textContent = 'Selecionar Categorias';
            textoCategoriasSelecionadas.style.color = '#666';
        } else {
            const nomes = categoriasSelecionadas.map(id => {
                const c = categoriasDisponiveis.find(cat => cat.id === id);
                return c ? c.nome : 'Desconhecida';
            });
            textoCategoriasSelecionadas.textContent = nomes.join(', ');
            textoCategoriasSelecionadas.style.color = '#333';
        }
    }

    /* Abrir modal interno de categorias e construir a lista */
    btnAbrirCategorias.addEventListener('click', () => {
        listaCategoriasCheck.innerHTML = '';
        if (categoriasDisponiveis.length === 0) {
            listaCategoriasCheck.innerHTML = '<p style="text-align:center; padding: 20px; color:#666; font-size: 14px;">Nenhuma categoria disponível.</p>';
        } else {
            categoriasDisponiveis.forEach(cat => {
                const isChecked = categoriasSelecionadas.includes(cat.id);
                const div = document.createElement('div');
                div.className = 'modal-categorias-check-item';
                
                const iconeHtml = cat.fotoUrl 
                    ? `<img src="${cat.fotoUrl}" alt="${cat.nome}" style="width: 100%; height: 100%; object-fit: contain; border-radius: 4px;">`
                    : `<span class="material-symbols-rounded" style="color:#666;">category</span>`;

                div.innerHTML = `
                    <div class="modal-categorias-check-icon" style="padding: ${cat.fotoUrl ? '4px' : '0'};">
                        ${iconeHtml}
                    </div>
                    <div class="modal-categorias-check-name">${cat.nome}</div>
                    <input type="checkbox" class="modal-categorias-check-input" value="${cat.id}" ${isChecked ? 'checked' : ''}>
                `;
                // Ao clicar na linha (fora do checkbox), alterna o status do checkbox
                div.addEventListener('click', (e) => {
                    if (e.target.tagName !== 'INPUT') {
                        const cb = div.querySelector('input[type="checkbox"]');
                        cb.checked = !cb.checked;
                    }
                });
                listaCategoriasCheck.appendChild(div);
            });
        }
        modalCategoriasBackdrop.classList.add('modal-ativo');
    });

    btnFecharModalCategorias.addEventListener('click', () => {
        modalCategoriasBackdrop.classList.remove('modal-ativo');
    });

    btnSalvarModalCategorias.addEventListener('click', () => {
        const checkboxes = listaCategoriasCheck.querySelectorAll('input[type="checkbox"]:checked');
        categoriasSelecionadas = Array.from(checkboxes).map(cb => cb.value);
        atualizarTextoCategorias();
        modalCategoriasBackdrop.classList.remove('modal-ativo');
    });

    // ─────────────────────────────────────────────
    // PROCESSAMENTO DE IMAGEM
    // ─────────────────────────────────────────────
    /* Listeners para os 3 inputs de upload */
    uploadInputs.forEach((input, index) => {
        input.addEventListener('change', () => {
            if (input.files[0]) processarArquivo(input.files[0], index);
        });
    });

    async function processarArquivo(file, index) {
        const tiposPermitidos = ['image/png', 'image/jpeg', 'image/webp'];
        if (!tiposPermitidos.includes(file.type)) {
            exibirFeedback('error', `Formato inválido na Foto ${index + 1}. Use PNG, JPG ou WEBP.`);
            return;
        }

        try {
            uploadStatuses[index].textContent = 'Processando...';
            const blobRedimensionado = await redimensionarImagem(file, 512, 512);

            arquivosSelecionados[index] = new File([blobRedimensionado], file.name, {
                type: 'image/webp',
                lastModified: Date.now()
            });

            const leitor = new FileReader();
            leitor.onload = (e) => {
                fotoPreviews[index].src = e.target.result;
                fotoPreviews[index].hidden = false;
                uploadPlaceholders[index].hidden = true;
                uploadStatuses[index].textContent = 'Pronta ✓';
            };
            leitor.readAsDataURL(arquivosSelecionados[index]);
        } catch (erro) {
            console.error('[Hortifrut] Erro ao processar imagem:', erro);
            exibirFeedback('error', 'Erro ao processar imagem.');
        }
    }

    function redimensionarImagem(file, largura, altura) {
        return new Promise((resolve, reject) => {
            const leitor = new FileReader();
            leitor.onload = (e) => {
                const img = new Image();
                img.onload = () => {
                    const canvas = document.createElement('canvas');
                    canvas.width = largura;
                    canvas.height = altura;
                    const ctx = canvas.getContext('2d');

                    // Preenche o fundo com branco para evitar áreas transparentes/pretas
                    ctx.fillStyle = '#FFFFFF';
                    ctx.fillRect(0, 0, canvas.width, canvas.height);

                    let dx, dy, dw, dh;
                    const proporcaoOriginal = img.width / img.height;
                    const proporcaoAlvo = largura / altura;

                    if (proporcaoOriginal > proporcaoAlvo) {
                        // Original é mais larga
                        dw = largura;
                        dh = largura / proporcaoOriginal;
                        dx = 0;
                        dy = (altura - dh) / 2;
                    } else {
                        // Original é mais alta ou quadrada
                        dh = altura;
                        dw = altura * proporcaoOriginal;
                        dx = (largura - dw) / 2;
                        dy = 0;
                    }

                    // Desenha a imagem inteira na área calculada
                    ctx.drawImage(img, 0, 0, img.width, img.height, dx, dy, dw, dh);
                    canvas.toBlob((blob) => resolve(blob), 'image/webp', 0.7);
                };
                img.src = e.target.result;
            };
            leitor.readAsDataURL(file);
        });
    }

    // ─────────────────────────────────────────────
    // SUBMIT
    // ─────────────────────────────────────────────
    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        const selecaoCategorias = categoriasSelecionadas;

        const dados = {
            codigo: document.getElementById('produtoCodigo') ? document.getElementById('produtoCodigo').value : '',
            nome: document.getElementById('produtoNome').value.trim(),
            // Captura o valor do campo marca e salva na coleção do Firestore
            marca: document.getElementById('produtoMarca').value.trim(),
            categoriasId: selecaoCategorias,
            unidade: document.getElementById('produtoUnidade').value,
            precoCompra: desformatarValorMoeda(document.getElementById('produtoPrecoCompra').value),
            lucroPorcentagem: parseFloat(document.getElementById('produtoLucro').value) || 0,
            precoVenda: desformatarValorMoeda(document.getElementById('produtoPrecoVenda').value),
            quantidade: parseFloat(document.getElementById('produtoQuantidade').value) || 0,
            status: document.getElementById('produtoStatus').value,
            observacao: document.getElementById('produtoObservacao').value.trim(),
        };

        if (!dados.nome || dados.categoriasId.length === 0) {
            exibirFeedback('error', 'Preencha todos os campos obrigatórios.');
            return;
        }

        btnSalvar.classList.add('salvando');
        btnSalvar.disabled = true;

        try {
            let novasFotosUrls = [...fotosAtuais];

            // Realiza os uploads ou deleções necessários para as 3 posições
            for (let i = 0; i < 3; i++) {
                if (arquivosSelecionados[i]) {
                    // Se existia uma foto antiga nessa posição, deletamos do Storage
                    if (modoEdicao && fotosAtuais[i]) {
                        await deletarFotoDoStorage(fotosAtuais[i]);
                    }
                    // Faz o upload da nova foto passando o index para atualizar a barra de progresso correta
                    novasFotosUrls[i] = await uploadFoto(arquivosSelecionados[i], `${dados.nome}_${i}`, i);
                }
            }

            // A primeira foto válida será a capa (fotoUrl) para manter compatibilidade com o card atual
            const fotoCapa = novasFotosUrls.find(url => url !== null) || null;

            const payload = { 
                ...dados, 
                fotoUrl: fotoCapa,
                fotos: novasFotosUrls // Array completo com as [Foto 1, Foto 2, Foto 3]
            };

            if (modoEdicao) {
                await updateDoc(doc(db, 'produtos', docIdEdicao), {
                    ...payload,
                    atualizadoEm: serverTimestamp()
                });

                // Se mudou as categorias, atualiza os contadores
                const catRemovidas = categoriasAtuais.filter(id => !dados.categoriasId.includes(id));
                const catAdicionadas = dados.categoriasId.filter(id => !categoriasAtuais.includes(id));
                
                for (const catId of catRemovidas) {
                    await updateDoc(doc(db, 'categorias', catId), {
                        quantidadeProdutos: increment(-1)
                    });
                }
                for (const catId of catAdicionadas) {
                    await updateDoc(doc(db, 'categorias', catId), {
                        quantidadeProdutos: increment(1)
                    });
                }
                exibirFeedback('success', 'Produto atualizado!');
            } else {
                await setDoc(doc(db, 'produtos', payload.codigo), {
                    ...payload,
                    criadoEm: serverTimestamp()
                });

                // Incrementa contador das categorias do novo produto
                for (const catId of dados.categoriasId) {
                    await updateDoc(doc(db, 'categorias', catId), {
                        quantidadeProdutos: increment(1)
                    });
                }
                exibirFeedback('success', 'Produto salvo!');
            }

            setTimeout(fecharModal, 1500);
        } catch (erro) {
            console.error('[Hortifrut] Erro ao salvar:', erro);
            exibirFeedback('error', 'Erro ao salvar. Tente novamente.');
        } finally {
            btnSalvar.classList.remove('salvando');
            btnSalvar.disabled = false;
        }
    });

    async function uploadFoto(arquivo, nome, index) {
        return new Promise((resolve, reject) => {
            const nomeArquivo = `${Date.now()}_${nome.toLowerCase().replace(/\s+/g, '_')}.webp`;
            const storageRef = ref(storage, `produtos/${nomeArquivo}`);
            const tarefa = uploadBytesResumable(storageRef, arquivo);

            progressBars[index].hidden = false;
            tarefa.on('state_changed',
                (snap) => {
                    const pct = Math.round((snap.bytesTransferred / snap.totalBytes) * 100);
                    progressFills[index].style.width = `${pct}%`;
                    uploadStatuses[index].textContent = `${pct}%`;
                },
                reject,
                async () => {
                    const url = await getDownloadURL(tarefa.snapshot.ref);
                    resolve(url);
                }
            );
        });
    }

    async function deletarFotoDoStorage(url) {
        if (!url || !url.includes('firebasestorage')) return;
        try {
            const caminho = decodeURIComponent(url.split('/o/')[1].split('?')[0]);
            await deleteObject(ref(storage, caminho));
        } catch (e) { console.warn('Erro ao deletar foto antiga:', e); }
    }

    function exibirFeedback(tipo, msg) {
        feedbackEl.className = `modal-feedback modal-feedback--${tipo}`;
        feedbackEl.textContent = (tipo === 'error' ? '⚠ ' : '✓ ') + msg;
    }

    function limparFormulario(isNovo = false) {
        form.reset();
        arquivosSelecionados = [null, null, null];
        categoriasSelecionadas = [];
        
        if (!isNovo && inputCodigo) {
            inputCodigo.value = '';
        }
        if (textoCategoriasSelecionadas) { // Check if DOM already available
            atualizarTextoCategorias();
        }
        
        for (let i = 0; i < 3; i++) {
            fotoPreviews[i].src = '';
            fotoPreviews[i].hidden = true;
            uploadPlaceholders[i].hidden = false;
            progressBars[i].hidden = true;
            progressFills[i].style.width = '0%';
            uploadStatuses[i].textContent = '';
        }
        
        feedbackEl.className = 'modal-feedback';
        feedbackEl.textContent = '';
    }
}
