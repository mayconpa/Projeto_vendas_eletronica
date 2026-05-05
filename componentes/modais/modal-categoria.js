/**
 * modal-categoria.js — Hortifrut System
 *
 * Gerencia o modal de cadastro de categorias:
 *  - Preview da imagem antes do upload
 *  - Upload para Firebase Storage (pasta categorias/)
 *  - Barra de progresso do upload via uploadBytesResumable
 *  - Salva documento na coleção "categorias" do Firestore
 *  - Campos: nome, fotoUrl (URL pública do Storage), status, criadoEm
 */

// ─────────────────────────────────────────────
// IMPORTAÇÕES FIREBASE
// ─────────────────────────────────────────────
import { getApp }
    from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-app.js';
import { getFirestore, collection, addDoc, updateDoc, doc, serverTimestamp }
    from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js';
import { getStorage, ref, uploadBytesResumable, getDownloadURL, deleteObject }
    from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-storage.js';

const db = getFirestore(getApp());
const storage = getStorage(getApp());

// ─────────────────────────────────────────────
// INICIALIZAÇÃO
// ─────────────────────────────────────────────
export function inicializarModalCategoria() {
    /* ── Referências ao DOM ── */
    const backdrop = document.getElementById('modalCategoriaBackdrop');
    const btnFechar = document.getElementById('btnFecharModalCategoria');
    const btnCancelar = document.getElementById('btnCancelarCategoria');
    const btnSalvar = document.getElementById('btnSalvarCategoria');
    const form = document.getElementById('formNovaCategoria');
    const feedbackEl = document.getElementById('modalCategoriaFeedback');

    /* Upload */
    const uploadArea = document.getElementById('uploadArea');
    const uploadInput = document.getElementById('categoriaFoto');
    const fotoPreview = document.getElementById('fotoPreview');
    const uploadPlaceholder = document.getElementById('uploadPlaceholder');
    const progressBar = document.getElementById('uploadProgressBar');
    const progressFill = document.getElementById('uploadProgressFill');
    const uploadStatus = document.getElementById('uploadStatus');

    if (!backdrop) return;

    /* Estado de edição */
    let modoEdicao = false;
    let docIdEdicao = null;
    let fotoUrlAtual = null; /* URL da foto já salva (modo edição) */

    /* Arquivo selecionado (mantido em memória até o submit) */
    let arquivoSelecionado = null;

    // ─────────────────────────────────────────────
    // ABRIR / FECHAR
    // ─────────────────────────────────────────────
    function abrirModal() {
        modoEdicao = false;
        docIdEdicao = null;
        fotoUrlAtual = null;
        document.getElementById('modalCategoriaTitulo').textContent = 'Nova Categoria';
        document.querySelector('#modalCategoriaBackdrop .modal-subtitulo').textContent = 'Preencha os dados da categoria';
        btnSalvar.querySelector('.btn-salvar-texto').textContent = 'Salvar Categoria';
        backdrop.classList.add('modal-ativo');
        document.body.style.overflow = 'hidden';
        requestAnimationFrame(() => document.getElementById('categoriaNome')?.focus());
    }

    function fecharModal() {
        backdrop.classList.remove('modal-ativo');
        document.body.style.overflow = '';
        limparFormulario();
    }

    /* Abre o modal pré-preenchido para editar uma categoria existente */
    function abrirModoEdicao(docId, dados) {
        modoEdicao = true;
        docIdEdicao = docId;
        fotoUrlAtual = dados.fotoUrl || null;

        document.getElementById('modalCategoriaTitulo').textContent = 'Editar Categoria';
        document.querySelector('#modalCategoriaBackdrop .modal-subtitulo').textContent = 'Atualize os dados da categoria';
        btnSalvar.querySelector('.btn-salvar-texto').textContent = 'Salvar Alterações';

        /* Preenche os campos */
        document.getElementById('categoriaNome').value = dados.nome || '';
        document.getElementById('categoriaStatus').value = dados.status || 'Ativa';

        /* Mostra a foto atual como preview (se houver) */
        if (dados.fotoUrl) {
            fotoPreview.src = dados.fotoUrl;
            fotoPreview.hidden = false;
            uploadPlaceholder.hidden = true;
        }

        backdrop.classList.add('modal-ativo');
        document.body.style.overflow = 'hidden';
        requestAnimationFrame(() => document.getElementById('categoriaNome')?.focus());
    }

    btnFechar.addEventListener('click', fecharModal);
    btnCancelar.addEventListener('click', fecharModal);
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) fecharModal(); });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && backdrop.classList.contains('modal-ativo')) fecharModal();
    });

    window.abrirModalCategoria = abrirModal;
    window.preencherModalCategoria = abrirModoEdicao;

    // ─────────────────────────────────────────────
    // PREVIEW DE IMAGEM
    // ─────────────────────────────────────────────

    /* Redundante: o uploadInput já cobre a área toda via CSS */

    /* Drag & Drop */
    uploadArea.addEventListener('dragover', (e) => {
        e.preventDefault();
        uploadArea.classList.add('upload-drag');
    });
    uploadArea.addEventListener('dragleave', () => uploadArea.classList.remove('upload-drag'));
    uploadArea.addEventListener('drop', (e) => {
        e.preventDefault();
        uploadArea.classList.remove('upload-drag');
        const file = e.dataTransfer.files[0];
        if (file) processarArquivo(file);
    });

    uploadInput.addEventListener('change', () => {
        if (uploadInput.files[0]) processarArquivo(uploadInput.files[0]);
    });

    async function processarArquivo(file) {
        /* Validação de tipo e tamanho (pré-processamento) */
        const tiposPermitidos = ['image/png', 'image/jpeg', 'image/webp'];
        if (!tiposPermitidos.includes(file.type)) {
            exibirFeedback('error', 'Formato inválido. Use PNG, JPG ou WEBP.');
            return;
        }

        try {
            /* 
             * REDIMENSIONAMENTO:
             * Reduz a imagem para 128x128 com qualidade otimizada antes do upload.
             * Isso economiza banda e mantém o padrão visual das miniaturas.
             */
            uploadStatus.textContent = 'Processando imagem...';
            const blobRedimensionado = await redimensionarImagem(file, 128, 128);

            /* Converte o Blob resultante em um objeto File para manter a compatibilidade com o uploadFoto */
            arquivoSelecionado = new File([blobRedimensionado], file.name, {
                type: 'image/webp',
                lastModified: Date.now()
            });

            /* Exibe o preview usando a imagem já redimensionada */
            const leitor = new FileReader();
            leitor.onload = (e) => {
                fotoPreview.src = e.target.result;
                fotoPreview.hidden = false;
                uploadPlaceholder.hidden = true;
                uploadStatus.textContent = 'Imagem pronta ✓';
            };
            leitor.readAsDataURL(arquivoSelecionado);

        } catch (erro) {
            console.error('[Hortifrut] Erro ao processar imagem:', erro);
            exibirFeedback('error', 'Erro ao processar imagem. Tente outro arquivo.');
        }
    }

    /**
     * Redimensiona uma imagem para dimensões específicas usando Canvas.
     * Realiza um corte central (center crop) para preencher o quadrado perfeitamente.
     * 
     * @param {File} file - Arquivo original selecionado
     * @param {number} largura - Largura alvo (128)
     * @param {number} altura - Altura alvo (128)
     * @returns {Promise<Blob>} - Blob da imagem redimensionada (WebP/JPEG)
     */
    function redimensionarImagem(file, largura, altura) {
        return new Promise((resolve, reject) => {
            const leitor = new FileReader();
            leitor.onload = (event) => {
                const img = new Image();
                img.onload = () => {
                    const canvas = document.createElement('canvas');
                    canvas.width = largura;
                    canvas.height = altura;
                    const ctx = canvas.getContext('2d');

                    /* Cálculo para Center Crop (Corte Centralizado) */
                    let sx, sy, sw, sh;
                    const proporcaoOriginal = img.width / img.height;
                    const proporcaoAlvo = largura / altura;

                    if (proporcaoOriginal > proporcaoAlvo) {
                        /* Imagem mais larga que o alvo */
                        sh = img.height;
                        sw = img.height * proporcaoAlvo;
                        sx = (img.width - sw) / 2;
                        sy = 0;
                    } else {
                        /* Imagem mais alta que o alvo */
                        sw = img.width;
                        sh = img.width / proporcaoAlvo;
                        sx = 0;
                        sy = (img.height - sh) / 2;
                    }

                    /* Desenha a imagem no canvas redimensionando e cortando */
                    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, largura, altura);

                    /* 
                     * Exporta para WebP (mais leve) ou Fallback para JPEG.
                     * Qualidade 0.7 (70%) para bom equilíbrio tamanho/qualidade.
                     */
                    canvas.toBlob((blob) => {
                        if (blob) resolve(blob);
                        else reject(new Error('Falha ao gerar Blob do Canvas'));
                    }, 'image/webp', 0.7);
                };
                img.onerror = reject;
                img.src = event.target.result;
            };
            leitor.onerror = reject;
            leitor.readAsDataURL(file);
        });
    }

    // ─────────────────────────────────────────────
    // SUBMIT — UPLOAD + SALVAR FIRESTORE
    // ─────────────────────────────────────────────
    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        const nome = document.getElementById('categoriaNome').value.trim();
        const status = document.getElementById('categoriaStatus').value;

        if (!nome) {
            exibirFeedback('error', 'O nome da categoria é obrigatório.');
            return;
        }

        btnSalvar.classList.add('salvando');
        btnSalvar.disabled = true;

        try {
            /* Upload de nova foto (se o usuário selecionou alguma) */
            let fotoUrl = fotoUrlAtual; /* mantém a foto anterior por padrão */
            if (arquivoSelecionado) {
                /* Se houver uma foto antiga e estamos editando, deleta do storage para não deixar lixo */
                if (modoEdicao && fotoUrlAtual) {
                    await deletarFotoDoStorage(fotoUrlAtual);
                }
                fotoUrl = await uploadFoto(arquivoSelecionado, nome);
            }

            if (modoEdicao) {
                /* Atualiza o documento existente */
                await updateDoc(doc(db, 'categorias', docIdEdicao), {
                    nome,
                    fotoUrl: fotoUrl || null,
                    status,
                    atualizadoEm: serverTimestamp(),
                });
                exibirFeedback('success', `Categoria "${nome}" atualizada!`);
            } else {
                /* Cria novo documento */
                await addDoc(collection(db, 'categorias'), {
                    nome,
                    fotoUrl: fotoUrl || null,
                    status,
                    quantidadeProdutos: 0,
                    criadoEm: serverTimestamp(),
                });
                exibirFeedback('success', `Categoria "${nome}" salva com sucesso!`);
            }

            btnSalvar.classList.remove('salvando');
            btnSalvar.disabled = false;
            setTimeout(fecharModal, 1500);

        } catch (erro) {
            btnSalvar.classList.remove('salvando');
            btnSalvar.disabled = false;
            console.error('[Hortifrut] Erro ao salvar categoria:', erro);
            exibirFeedback('error', 'Erro ao salvar. Tente novamente.');
        }
    });

    /**
     * Faz upload do arquivo para Firebase Storage em "categorias/{timestamp}_{nome}"
     * e retorna a URL pública de download.
     * @param {File}   arquivo - Arquivo de imagem selecionado pelo usuário
     * @param {string} nome    - Nome da categoria (usado no nome do arquivo)
     * @returns {Promise<string>} URL pública do arquivo no Storage
     */
    function uploadFoto(arquivo, nome) {
        return new Promise((resolve, reject) => {
            /* Gera nome único para evitar colisão no storage */
            const extensao = arquivo.name.split('.').pop();
            const nomeArquivo = `${Date.now()}_${nome.toLowerCase().replace(/\s+/g, '_')}.${extensao}`;
            const storageRef = ref(storage, `categorias/${nomeArquivo}`);
            const tarefa = uploadBytesResumable(storageRef, arquivo);

            /* Mostra a barra de progresso */
            progressBar.hidden = false;
            uploadStatus.textContent = 'Fazendo upload...';

            tarefa.on(
                'state_changed',
                /* Progresso */
                (snapshot) => {
                    const pct = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
                    progressFill.style.width = `${pct}%`;
                    uploadStatus.textContent = `Enviando... ${pct}%`;
                },
                /* Erro */
                (erro) => {
                    uploadStatus.textContent = 'Erro no upload.';
                    reject(erro);
                },
                /* Concluído */
                async () => {
                    const url = await getDownloadURL(tarefa.snapshot.ref);
                    uploadStatus.textContent = 'Upload concluído ✓';
                    resolve(url);
                }
            );
        });
    }

    /**
     * Remove um arquivo do Firebase Storage a partir de sua URL de download.
     * @param {string} url - URL pública do arquivo
     */
    async function deletarFotoDoStorage(url) {
        if (!url || typeof url !== 'string') return;

        /* Evita tentar deletar se não for um link do Storage (ex: emoji/avatar externo) */
        if (!url.includes('firebasestorage.googleapis.com')) return;

        try {
            const trecho = url.split('/o/')[1].split('?')[0];
            const caminhoDecodificado = decodeURIComponent(trecho);
            const fotoRef = ref(storage, caminhoDecodificado);
            await deleteObject(fotoRef);
            console.log(`[Hortifrut] Foto antiga removida do Storage: ${caminhoDecodificado}`);
        } catch (erro) {
            /* 
             * Erro 404 (object-not-found) ignorado: o arquivo pode já ter sido deletado manualmente.
             * Outros erros apenas logamos para não travar o fluxo de salvamento.
             */
            if (erro.code !== 'storage/object-not-found') {
                console.warn('[Hortifrut] Erro ao deletar foto antiga:', erro);
            }
        }
    }

    // ─────────────────────────────────────────────
    // AUXILIARES
    // ─────────────────────────────────────────────
    function exibirFeedback(tipo, mensagem) {
        feedbackEl.className = `modal-feedback modal-feedback--${tipo}`;
        feedbackEl.textContent = tipo === 'error' ? `⚠ ${mensagem}` : `✓ ${mensagem}`;
        if (tipo === 'error') {
            setTimeout(() => { feedbackEl.className = 'modal-feedback'; feedbackEl.textContent = ''; }, 4000);
        }
    }

    function limparFormulario() {
        form.reset();
        arquivoSelecionado = null;
        fotoPreview.src = '';
        fotoPreview.hidden = true;
        uploadPlaceholder.hidden = false;
        progressBar.hidden = true;
        progressFill.style.width = '0%';
        uploadStatus.textContent = '';
        feedbackEl.className = 'modal-feedback';
        feedbackEl.textContent = '';
    }
}
