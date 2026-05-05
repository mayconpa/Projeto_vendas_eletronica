/**
 * configuracoes.js — Hortifrut System
 *
 * Módulo responsável por toda a lógica da tela de Configurações por Loja:
 *  - Popula o <select> de lojas com as lojas cadastradas no Firestore
 *  - Ao selecionar uma loja, carrega as configurações da coleção "configuracoes"
 *  - Gerencia upload do logo para o Firebase Storage
 *  - Salva as configurações de volta ao Firestore (setDoc com merge)
 *
 * Estrutura da coleção no Firestore:
 *   configuracoes/{lojaId}
 *     descontoMaximo     : number   — ex: 10 (%)
 *     exigirCliente      : string   — "sim" | "nao"
 *     impressaoAutomatica: string   — "sim" | "nao"
 *     cabecalho: {
 *       logoUrl         : string | null
 *       nome            : string
 *       cnpj            : string
 *       endereco        : string
 *       telefone        : string
 *       mensagemRodape  : string
 *     }
 *     atualizadoEm      : Timestamp
 */

// ─────────────────────────────────────────────
// IMPORTAÇÕES — Firebase (reutiliza o app já inicializado)
// ─────────────────────────────────────────────
import { getApp }
    from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-app.js';
import {
    getFirestore,
    collection,
    getDocs,
    doc,
    setDoc,
    getDoc,
    orderBy,
    query,
    serverTimestamp
} from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js';
import {
    getStorage,
    ref,
    uploadBytesResumable,
    getDownloadURL,
    deleteObject
} from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-storage.js';

/*
 * Obtém o app Firebase padrão (já inicializado pelo script.js)
 * sem criar uma segunda instância — evita o erro "already exists".
 */
const db      = getFirestore(getApp());
const storage = getStorage(getApp());

// ─────────────────────────────────────────────
// FUNÇÃO PRINCIPAL — inicializa a página
// ─────────────────────────────────────────────

/**
 * Ponto de entrada do módulo.
 * Chamada pelo script.js logo após injetar configuracoes.html no DOM.
 */
export async function inicializarConfiguracoes() {

    /* ── Referências ao DOM ── */
    const selectLoja          = document.getElementById('selectLojaConfig');
    const configContent       = document.getElementById('configContent');
    const configEmptyState    = document.getElementById('configEmptyState');
    const btnSalvar           = document.getElementById('btnSalvarConfig');
    const feedbackEl          = document.getElementById('configFeedback');

    // Campos de desconto
    const inputDesconto       = document.getElementById('configDescontoMaximo');

    // Campos do cabeçalho de impressão
    const logoInput           = document.getElementById('configLogoInput');
    const logoPreview         = document.getElementById('configLogoPreview');
    const logoPlaceholder     = document.getElementById('configLogoPlaceholder');
    const logoProgressBar     = document.getElementById('configLogoProgressBar');
    const logoProgressFill    = document.getElementById('configLogoProgressFill');
    const logoStatus          = document.getElementById('configLogoStatus');
    const btnRemoverLogo      = document.getElementById('btnRemoverLogo');
    const inputNome           = document.getElementById('configNomeImpressao');
    const inputCnpj           = document.getElementById('configCnpjImpressao');
    const inputEndereco       = document.getElementById('configEnderecoImpressao');
    const inputTelefone       = document.getElementById('configTelefoneImpressao');
    const inputRodape         = document.getElementById('configMensagemRodape');

    // Campos de PDV
    const selectExigirCliente     = document.getElementById('configExigirCliente');
    const selectImpressaoAuto     = document.getElementById('configImpressaoAutomatica');

    // Guarda o ID e a coleção da loja selecionada
    let lojaIdAtual    = null;
    let logoUrlAtual   = null;   // URL existente no Firestore (pode ser null)
    let novoArquivoLogo = null;  // Arquivo novo selecionado pelo usuário (File)

    // Sai silenciosamente se os elementos não foram encontrados no DOM
    if (!selectLoja) return;

    // ─────────────────────────────────────────────
    // 1. POPULA O SELECT COM AS LOJAS DO FIRESTORE
    // ─────────────────────────────────────────────

    try {
        /*
         * Busca todas as lojas ordenadas por nome.
         * Usamos getDocs (leitura única) pois o select não precisa
         * atualizar em tempo real — é recarregado toda vez que o
         * usuário entra na tela de Configurações.
         */
        const q = query(collection(db, 'lojas'), orderBy('criadoEm', 'asc'));
        const snap = await getDocs(q);

        if (snap.empty) {
            // Nenhuma loja cadastrada: avisa no select
            selectLoja.innerHTML = '<option value="">Nenhuma loja cadastrada</option>';
        } else {
            // Limpa opções anteriores (exceto o placeholder) para evitar duplicação
            // ao navegar para a tela mais de uma vez sem recarregar a página
            selectLoja.innerHTML = '<option value="">— Selecione uma loja —</option>';

            // Adiciona uma <option> por loja
            snap.forEach(docSnap => {
                const loja = docSnap.data();
                const option = document.createElement('option');
                option.value = docSnap.id;
                option.textContent = loja.nome || docSnap.id;
                selectLoja.appendChild(option);
            });
        }
    } catch (erro) {
        console.error('[Hortifrut] Erro ao carregar lojas para configurações:', erro);
    }

    // ─────────────────────────────────────────────
    // 2. EVENTO DE TROCA DE LOJA
    // ─────────────────────────────────────────────

    selectLoja.addEventListener('change', async () => {
        const lojaId = selectLoja.value;

        if (!lojaId) {
            // Nenhuma loja selecionada: esconde o conteúdo e mostra o estado vazio
            configContent.style.display    = 'none';
            configEmptyState.style.display = 'flex';
            lojaIdAtual = null;
            return;
        }

        lojaIdAtual = lojaId;

        // Mostra o conteúdo e esconde o empty state
        configContent.style.display    = 'grid';
        configEmptyState.style.display = 'none';

        // Carrega as configurações desta loja
        await carregarConfiguracoes(lojaId);
    });

    // ─────────────────────────────────────────────
    // 3. CARREGA AS CONFIGURAÇÕES DA LOJA SELECIONADA
    // ─────────────────────────────────────────────

    /**
     * Busca o documento em "configuracoes/{lojaId}" e preenche os campos.
     * Se não existir ainda, os campos ficam com valores padrão.
     * @param {string} lojaId - ID do documento da loja no Firestore
     */
    async function carregarConfiguracoes(lojaId) {
        // Reseta o arquivo novo selecionado ao trocar de loja
        novoArquivoLogo = null;

        try {
            const docRef  = doc(db, 'configuracoes', lojaId);
            const docSnap = await getDoc(docRef);

            if (docSnap.exists()) {
                const dados = docSnap.data();

                /* Preenche o campo de desconto */
                inputDesconto.value = dados.descontoMaximo ?? 0;

                /* Preenche os campos do cabeçalho */
                const cabecalho = dados.cabecalho || {};
                logoUrlAtual          = cabecalho.logoUrl || null;
                inputNome.value       = cabecalho.nome     || '';
                inputCnpj.value       = cabecalho.cnpj     || '';
                inputEndereco.value   = cabecalho.endereco  || '';
                inputTelefone.value   = cabecalho.telefone  || '';
                inputRodape.value     = cabecalho.mensagemRodape || '';

                /* Preenche os seletores de PDV */
                selectExigirCliente.value  = dados.exigirCliente       || 'nao';
                selectImpressaoAuto.value  = dados.impressaoAutomatica  || 'nao';

                /* Atualiza a área de preview do logo */
                atualizarPreviewLogo(logoUrlAtual);

            } else {
                /* Documento ainda não existe: aplica defaults */
                inputDesconto.value        = 0;
                logoUrlAtual               = null;
                inputNome.value            = '';
                inputCnpj.value            = '';
                inputEndereco.value        = '';
                inputTelefone.value        = '';
                inputRodape.value          = '';
                selectExigirCliente.value  = 'nao';
                selectImpressaoAuto.value  = 'nao';
                atualizarPreviewLogo(null);
            }

            // Limpa qualquer feedback de uma ação anterior
            limparFeedback();

        } catch (erro) {
            console.error('[Hortifrut] Erro ao carregar configurações da loja:', erro);
            exibirFeedback('error', 'Erro ao carregar as configurações. Tente novamente.');
        }
    }

    // ─────────────────────────────────────────────
    // 4. UPLOAD E REMOÇÃO DO LOGO
    // ─────────────────────────────────────────────

    /*
     * Clique na área de logo aciona o <input type="file"> oculto.
     * Usa a área inteira (preview ou placeholder) como zona clicável.
     */
    document.querySelector('.config-logo-upload-wrap')?.addEventListener('click', () => {
        logoInput.click();
    });

    /* Quando o usuário seleciona um arquivo, valida e processa */
    logoInput.addEventListener('change', () => {
        if (logoInput.files[0]) {
            processarLogoSelecionado(logoInput.files[0]);
        }
    });

    /**
     * Valida o arquivo de logo, redimensiona para 256x256 e gera o preview.
     * O arquivo real fica em memória (`novoArquivoLogo`) e é enviado ao Storage
     * apenas quando o usuário clicar em "Salvar Configurações".
     * @param {File} file - Arquivo selecionado pelo usuário
     */
    async function processarLogoSelecionado(file) {
        const tiposPermitidos = ['image/png', 'image/jpeg', 'image/webp'];
        if (!tiposPermitidos.includes(file.type)) {
            exibirFeedback('error', 'Formato inválido. Use PNG, JPG ou WEBP.');
            return;
        }

        try {
            logoStatus.textContent = 'Processando imagem...';

            /* Redimensiona para 256x256 (tamanho adequado para logos de cupom) */
            const blob = await redimensionarImagem(file, 256, 256);

            novoArquivoLogo = new File([blob], file.name, {
                type: 'image/webp',
                lastModified: Date.now()
            });

            /* Mostra o preview local antes do upload */
            const leitor = new FileReader();
            leitor.onload = (e) => {
                atualizarPreviewLogo(e.target.result);
                logoStatus.textContent = 'Imagem pronta ✓ — salve para confirmar';
            };
            leitor.readAsDataURL(novoArquivoLogo);

        } catch (erro) {
            console.error('[Hortifrut] Erro ao processar logo:', erro);
            exibirFeedback('error', 'Erro ao processar a imagem. Tente novamente.');
        }
    }

    /* Botão "Remover logo": limpa o preview e marca para deleção no Storage ao salvar */
    btnRemoverLogo.addEventListener('click', () => {
        novoArquivoLogo = null;   // descarta arquivo novo se havia
        logoUrlAtual    = null;   // marca que a URL deve ser removida
        atualizarPreviewLogo(null);
        logoStatus.textContent = 'Logo removido — salve para confirmar';
    });

    /**
     * Atualiza a área de preview do logo: exibe a imagem ou o placeholder.
     * @param {string|null} urlOuDataUrl - URL do Firestore, DataURL local ou null
     */
    function atualizarPreviewLogo(urlOuDataUrl) {
        if (urlOuDataUrl) {
            logoPreview.src        = urlOuDataUrl;
            logoPreview.hidden     = false;
            logoPlaceholder.hidden = true;
            btnRemoverLogo.style.display = 'inline-flex';
        } else {
            logoPreview.src        = '';
            logoPreview.hidden     = true;
            logoPlaceholder.hidden = false;
            btnRemoverLogo.style.display = 'none';
        }
    }

    // ─────────────────────────────────────────────
    // 5. SALVAR CONFIGURAÇÕES
    // ─────────────────────────────────────────────

    btnSalvar.addEventListener('click', async () => {
        if (!lojaIdAtual) {
            exibirFeedback('error', 'Selecione uma loja antes de salvar.');
            return;
        }

        /* Ativa o spinner e bloqueia clique duplo */
        btnSalvar.classList.add('salvando');
        btnSalvar.disabled = true;

        try {
            let urlFinalLogo = logoUrlAtual; // preserva a URL existente por padrão

            /* ─── Upload do novo logo (se houver) ─── */
            if (novoArquivoLogo) {
                // Se havia um logo antigo, remove do Storage antes do novo upload
                if (logoUrlAtual) {
                    await deletarLogoDoStorage(logoUrlAtual);
                }
                urlFinalLogo = await uploadLogo(novoArquivoLogo, lojaIdAtual);
                novoArquivoLogo = null; // limpa após upload bem-sucedido
            }

            /*
             * Monta o objeto de dados das configurações.
             * Usamos setDoc com { merge: true } para não apagar campos
             * que possam existir no documento mas não estejam no formulário.
             */
            const payload = {
                descontoMaximo      : parseFloat(inputDesconto.value) || 0,
                exigirCliente       : selectExigirCliente.value,
                impressaoAutomatica : selectImpressaoAuto.value,
                cabecalho: {
                    logoUrl         : urlFinalLogo,
                    nome            : inputNome.value.trim(),
                    cnpj            : inputCnpj.value.trim(),
                    endereco        : inputEndereco.value.trim(),
                    telefone        : inputTelefone.value.trim(),
                    mensagemRodape  : inputRodape.value.trim()
                },
                /* Atualiza o timestamp para rastrear quando foi alterado por último */
                atualizadoEm: serverTimestamp()
            };

            /*
             * Grava na coleção "configuracoes" usando o ID da loja como ID do documento.
             * Isso garante um documento por loja e facilita a leitura direta por ID.
             * merge: true → não apaga campos extras que possam existir.
             */
            await setDoc(doc(db, 'configuracoes', lojaIdAtual), payload, { merge: true });

            // Atualiza a URL local após salvar
            logoUrlAtual = urlFinalLogo;
            atualizarPreviewLogo(urlFinalLogo);
            logoStatus.textContent = '';

            exibirFeedback('success', 'Configurações salvas com sucesso!');
            console.log(`[Hortifrut] Configurações da loja ${lojaIdAtual} salvas.`);

        } catch (erro) {
            console.error('[Hortifrut] Erro ao salvar configurações:', erro);
            exibirFeedback('error', 'Erro ao salvar. Verifique sua conexão e tente novamente.');
        } finally {
            /* Sempre remove o spinner, mesmo em caso de erro */
            btnSalvar.classList.remove('salvando');
            btnSalvar.disabled = false;
        }
    });

    // ─────────────────────────────────────────────
    // 6. FUNÇÕES AUXILIARES
    // ─────────────────────────────────────────────

    /**
     * Faz upload do arquivo de logo para o Firebase Storage.
     * O arquivo é salvo em: logos/{lojaId}_{timestamp}.webp
     * @param {File} arquivo - Arquivo webp processado
     * @param {string} lojaId - ID da loja (usado como prefixo do nome do arquivo)
     * @returns {Promise<string>} URL pública do arquivo após o upload
     */
    function uploadLogo(arquivo, lojaId) {
        return new Promise((resolve, reject) => {
            const nomeArquivo = `logos/${lojaId}_${Date.now()}.webp`;
            const storageRef  = ref(storage, nomeArquivo);
            const tarefa      = uploadBytesResumable(storageRef, arquivo);

            /* Exibe a barra de progresso do upload */
            logoProgressBar.hidden = false;
            logoStatus.textContent = '0%';

            tarefa.on(
                'state_changed',
                (snap) => {
                    /* Atualiza a barra de progresso conforme o upload avança */
                    const pct = Math.round((snap.bytesTransferred / snap.totalBytes) * 100);
                    logoProgressFill.style.width = `${pct}%`;
                    logoStatus.textContent = `Enviando... ${pct}%`;
                },
                (erro) => {
                    /* Falha no upload */
                    logoProgressBar.hidden = true;
                    logoStatus.textContent = '';
                    reject(erro);
                },
                async () => {
                    /* Upload concluído: obtém a URL pública */
                    const url = await getDownloadURL(tarefa.snapshot.ref);
                    logoProgressBar.hidden = true;
                    logoStatus.textContent = 'Upload concluído ✓';
                    resolve(url);
                }
            );
        });
    }

    /**
     * Remove o logo antigo do Firebase Storage (quando substituído ou apagado).
     * Extrai o caminho do arquivo a partir da URL pública do Storage.
     * @param {string} url - URL pública do arquivo no Firebase Storage
     */
    async function deletarLogoDoStorage(url) {
        if (!url || !url.includes('firebasestorage')) return;
        try {
            /* Extrai o caminho do arquivo a partir da URL pública */
            const caminho = decodeURIComponent(url.split('/o/')[1].split('?')[0]);
            await deleteObject(ref(storage, caminho));
            console.log('[Hortifrut] Logo antigo removido do Storage.');
        } catch (e) {
            /* Apenas avisa no console — não bloqueia o fluxo de salvamento */
            console.warn('[Hortifrut] Aviso: não foi possível remover o logo antigo do Storage.', e);
        }
    }

    /**
     * Redimensiona a imagem para um canvas (largura × altura) e retorna um Blob webp.
     * Mantém a proporção original dentro do quadrado, com fundo branco.
     * @param {File} file - Arquivo de imagem original
     * @param {number} largura - Largura máxima do canvas
     * @param {number} altura - Altura máxima do canvas
     * @returns {Promise<Blob>} Blob da imagem redimensionada em formato webp
     */
    function redimensionarImagem(file, largura, altura) {
        return new Promise((resolve, reject) => {
            const leitor = new FileReader();
            leitor.onload = (e) => {
                const img = new Image();
                img.onload = () => {
                    const canvas = document.createElement('canvas');
                    canvas.width  = largura;
                    canvas.height = altura;
                    const ctx = canvas.getContext('2d');

                    /* Fundo branco para imagens com transparência */
                    ctx.fillStyle = '#ffffff';
                    ctx.fillRect(0, 0, largura, altura);

                    /* Fit-contain: mantém proporção centralizada */
                    const propOriginal = img.width / img.height;
                    const propAlvo     = largura / altura;
                    let dw, dh, dx, dy;

                    if (propOriginal > propAlvo) {
                        /* Imagem mais larga que o canvas: limita pela largura */
                        dw = largura;
                        dh = largura / propOriginal;
                        dx = 0;
                        dy = (altura - dh) / 2;
                    } else {
                        /* Imagem mais alta ou quadrada: limita pela altura */
                        dh = altura;
                        dw = altura * propOriginal;
                        dx = (largura - dw) / 2;
                        dy = 0;
                    }

                    ctx.drawImage(img, 0, 0, img.width, img.height, dx, dy, dw, dh);
                    /* Converte para webp com qualidade 85% */
                    canvas.toBlob(resolve, 'image/webp', 0.85);
                };
                img.onerror = reject;
                img.src = e.target.result;
            };
            leitor.onerror = reject;
            leitor.readAsDataURL(file);
        });
    }

    /**
     * Exibe uma mensagem de feedback de sucesso ou erro na tela.
     * @param {'success'|'error'} tipo - Tipo do feedback
     * @param {string} mensagem - Texto a exibir
     */
    function exibirFeedback(tipo, mensagem) {
        feedbackEl.className = `modal-feedback modal-feedback--${tipo}`;
        feedbackEl.textContent = tipo === 'error' ? `⚠ ${mensagem}` : `✓ ${mensagem}`;

        /* Remove o feedback de erro automaticamente após 5 segundos */
        if (tipo === 'error') {
            setTimeout(limparFeedback, 5000);
        }
    }

    /** Remove a mensagem de feedback */
    function limparFeedback() {
        feedbackEl.className  = 'modal-feedback';
        feedbackEl.textContent = '';
    }
}
