import { getApp } from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-app.js';
import {
    getFirestore, collection, updateDoc, doc, getDocs, query, orderBy, getDoc, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js';

const db = getFirestore(getApp());

export function inicializarModalEstoqueMinimo() {
    const backdrop = document.getElementById('modalEstoqueMinimoBackdrop');
    const btnFechar = document.getElementById('btnFecharModalEstoqueMinimo');
    const btnCancelar = document.getElementById('btnCancelarEstoqueMinimo');
    const btnSalvar = document.getElementById('btnSalvarEstoqueMinimo');
    const form = document.getElementById('formEstoqueMinimo');
    const feedbackEl = document.getElementById('modalEstoqueMinimoFeedback');
    const selectLoja = document.getElementById('estoqueMinimoLojaId');
    const inputQtd = document.getElementById('estoqueMinimoQtd');

    if (!backdrop) return;

    let produtoAtualId = null;
    let produtoDataCache = null;

    async function carregarLojas() {
        try {
            selectLoja.innerHTML = '<option value="" disabled selected>Selecione uma loja...</option>';
            const q = query(collection(db, 'lojas'), orderBy('nome', 'asc'));
            const snap = await getDocs(q);
            snap.forEach(d => {
                const opt = document.createElement('option');
                opt.value = d.id;
                opt.textContent = d.data().nome;
                selectLoja.appendChild(opt);
            });
        } catch (e) {
            console.error('Erro ao carregar lojas modal min', e);
        }
    }

    selectLoja.addEventListener('change', () => {
        if (!produtoDataCache || !selectLoja.value) return;
        const estoquesMinimos = produtoDataCache.estoquesMinimos || {};
        inputQtd.value = estoquesMinimos[selectLoja.value] || 0;
    });

    async function abrirModal(produtoId, produtoNome, lojaFiltroId = '') {
        produtoAtualId = produtoId;
        document.getElementById('estoqueMinimoProdutoId').value = produtoId;
        document.getElementById('estoqueMinimoProdutoNome').textContent = `Produto: ${produtoNome}`;
        
        limparFormulario();
        await carregarLojas();

        try {
            const snap = await getDoc(doc(db, 'produtos', produtoId));
            if (snap.exists()) {
                produtoDataCache = snap.data();
            } else {
                produtoDataCache = {};
            }
        } catch (error) {
            console.error("Erro ao puxar dados do produto", error);
            produtoDataCache = {};
        }
        
        if (lojaFiltroId) {
            selectLoja.value = lojaFiltroId;
            const estoquesMinimos = produtoDataCache.estoquesMinimos || {};
            inputQtd.value = estoquesMinimos[lojaFiltroId] || 0;
        }

        backdrop.classList.add('modal-ativo');
    }

    function fecharModal() {
        backdrop.classList.remove('modal-ativo');
        limparFormulario();
    }

    function limparFormulario() {
        form.reset();
        feedbackEl.className = 'modal-feedback';
        feedbackEl.textContent = '';
        produtoDataCache = null;
    }

    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        const lojaId = selectLoja.value;
        const quantidade = parseFloat(inputQtd.value);

        if (!lojaId || isNaN(quantidade)) {
            exibirFeedback('error', 'Preencha todos os campos corretamente.');
            return;
        }

        btnSalvar.classList.add('salvando');
        btnSalvar.disabled = true;

        try {
            const produtoRef = doc(db, 'produtos', produtoAtualId);
            
            const pSnap = await getDoc(produtoRef);
            if (!pSnap.exists()) throw new Error('Produto não existe no banco.');
            
            let estoquesMinimos = pSnap.data().estoquesMinimos || {};
            estoquesMinimos[lojaId] = quantidade;

            await updateDoc(produtoRef, {
                estoquesMinimos: estoquesMinimos,
                atualizadoEm: serverTimestamp()
            });

            exibirFeedback('success', 'Estoque mínimo atualizado!');
            if (produtoDataCache) produtoDataCache.estoquesMinimos = estoquesMinimos;

            setTimeout(fecharModal, 1500);

        } catch (erro) {
            console.error('[Hortifrut] Erro ao registrar mínimo:', erro);
            exibirFeedback('error', 'Erro ao salvar estoque mínimo.');
        } finally {
            btnSalvar.classList.remove('salvando');
            btnSalvar.disabled = false;
        }
    });

    function exibirFeedback(tipo, msg) {
        feedbackEl.className = `modal-feedback modal-feedback--${tipo}`;
        feedbackEl.textContent = (tipo === 'error' ? '⚠ ' : '✓ ') + msg;
    }

    btnFechar.addEventListener('click', fecharModal);
    btnCancelar.addEventListener('click', fecharModal);
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) fecharModal(); });

    window.abrirModalEstoqueMinimo = abrirModal;
}
