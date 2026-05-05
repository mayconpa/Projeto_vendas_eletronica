/**
 * modal-excluir.js — Hortifrut System
 *
 * Modal de confirmação de exclusão genérico.
 * Recebe o nome do item e um callback assíncrono a executar ao confirmar.
 * Remove o documento da coleção "usuarios" no Firestore.
 */

// ─────────────────────────────────────────────
// IMPORTAÇÕES FIREBASE
// ─────────────────────────────────────────────
import { getApp }
    from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-app.js';
import { getFirestore, doc, deleteDoc, getDoc, updateDoc, increment }
    from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js';
import { getStorage, ref, deleteObject }
    from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-storage.js';

/* Reutiliza instância já inicializada pelo script.js */
const dbExcluir = getFirestore(getApp());
const storageExcluir = getStorage(getApp());

// ─────────────────────────────────────────────
// INICIALIZAÇÃO
// ─────────────────────────────────────────────

/**
 * Inicializa o modal de confirmação de exclusão.
 * Expõe `window.abrirModalExcluir(nome, colecao, docId)` globalmente.
 *
 * @param {string} nome     - Nome do item exibido na mensagem de confirmação
 * @param {string} colecao  - Nome da coleção Firestore (ex: 'usuarios')
 * @param {string} docId    - ID do documento a excluir
 */
export function inicializarModalExcluir() {
    const backdrop = document.getElementById('modalExcluirBackdrop');
    const nomeAlvoEl = document.getElementById('excluirNomeAlvo');
    const btnCancelar = document.getElementById('btnCancelarExcluir');
    const btnConfirmar = document.getElementById('btnConfirmarExcluir');

    if (!backdrop) return;

    // ─────────────────────────────────────────────
    // ESTADO INTERNO
    // ─────────────────────────────────────────────
    let colecaoAtual = null;
    let docIdAtual = null;

    // ─────────────────────────────────────────────
    // ABRIR / FECHAR
    // ─────────────────────────────────────────────
    function abrirModal(nome, colecao, docId) {
        colecaoAtual = colecao;
        docIdAtual = docId;
        nomeAlvoEl.textContent = nome || 'este item';
        backdrop.classList.add('modal-ativo');
        document.body.style.overflow = 'hidden';
    }

    function fecharModal() {
        backdrop.classList.remove('modal-ativo');
        document.body.style.overflow = '';
        /* Garante que o spinner seja removido ao cancelar */
        btnConfirmar.classList.remove('salvando');
        btnConfirmar.disabled = false;
        colecaoAtual = null;
        docIdAtual = null;
    }

    btnCancelar.addEventListener('click', fecharModal);
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) fecharModal(); });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && backdrop.classList.contains('modal-ativo')) fecharModal();
    });

    /* Expõe globalmente para botões da tabela */
    window.abrirModalExcluir = abrirModal;

    // ─────────────────────────────────────────────
    // CONFIRMAR EXCLUSÃO
    // ─────────────────────────────────────────────
    btnConfirmar.addEventListener('click', async () => {
        if (!colecaoAtual || !docIdAtual) return;

        /* Spinner durante a operação */
        btnConfirmar.classList.add('salvando');
        btnConfirmar.disabled = true;

        try {
            const docRef = doc(dbExcluir, colecaoAtual, docIdAtual);

            /* 
             * LIMPEZA DO STORAGE:
             * Busca os dados do documento antes de deletar para ver se há uma foto vinculada.
             */
            const snap = await getDoc(docRef);
            if (snap.exists()) {
                const dados = snap.data();
                
                // Consolida todas as urls que esse documento possa ter
                // (Retrocompatibilidade com 'fotoUrl' único + novo array 'fotos')
                let urlsParaDeletar = [];
                if (dados.fotos && Array.isArray(dados.fotos)) {
                    urlsParaDeletar = dados.fotos.filter(url => url !== null);
                } else if (dados.fotoUrl) {
                    urlsParaDeletar.push(dados.fotoUrl);
                }

                // Deleta cada imagem vinculada se for do Firebase Storage
                for (const url of urlsParaDeletar) {
                    if (url.includes('firebasestorage.googleapis.com')) {
                        try {
                            const trecho = url.split('/o/')[1].split('?')[0];
                            const caminhoDecodificado = decodeURIComponent(trecho);
                            const fotoRef = ref(storageExcluir, caminhoDecodificado);
                            await deleteObject(fotoRef);
                            console.log(`[Hortifrut] Foto removida do Storage antes da exclusão: ${caminhoDecodificado}`);
                        } catch (e) {
                            if (e.code !== 'storage/object-not-found') {
                                console.warn('[Hortifrut] Erro ao deletar foto do storage:', e);
                            }
                        }
                    }
                }
            }

            /* Exclui o documento do Firestore */
            await deleteDoc(docRef);

            // Se for produto, decrementa o contador da categoria
            if (colecaoAtual === 'produtos' && snap.exists()) {
                const p = snap.data();
                if (p.categoriaId) {
                    await updateDoc(doc(dbExcluir, 'categorias', p.categoriaId), {
                        quantidadeProdutos: increment(-1)
                    });
                }
            }

            console.log(`[Hortifrut] Documento "${docIdAtual}" excluído de "${colecaoAtual}".`);
            fecharModal();

        } catch (erro) {
            console.error('[Hortifrut] Erro ao excluir:', erro);
            btnConfirmar.classList.remove('salvando');
            btnConfirmar.disabled = false;
            btnConfirmar.querySelector('.btn-salvar-texto').textContent = 'Erro. Tentar de novo';
        }
    });
}
