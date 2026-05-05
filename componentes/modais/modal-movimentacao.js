import { getApp } from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-app.js';
import {
    getFirestore, collection, addDoc, updateDoc, doc, serverTimestamp, getDocs, query, orderBy, getDoc
} from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js';

const db = getFirestore(getApp());
const auth = getAuth(getApp());

export function inicializarModalMovimentacao() {
    const backdrop = document.getElementById('modalMovimentacaoBackdrop');
    const btnFechar = document.getElementById('btnFecharModalMovimentacao');
    const btnCancelar = document.getElementById('btnCancelarMovimentacao');
    const btnSalvar = document.getElementById('btnSalvarMovimentacao');
    const form = document.getElementById('formMovimentacao');
    const feedbackEl = document.getElementById('modalMovimentacaoFeedback');
    const selectLoja = document.getElementById('movimentacaoLojaId');

    if (!backdrop) return;

    let produtoAtualId = null;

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
            console.error('Erro ao carregar lojas no modal movimentacao', e);
        }
    }

    async function abrirModal(produtoId, produtoNome, lojaFiltroId = '') {
        produtoAtualId = produtoId;
        document.getElementById('movimentacaoProdutoId').value = produtoId;
        document.getElementById('movimentacaoProdutoNome').textContent = `Produto: ${produtoNome}`;
        
        limparFormulario();
        await carregarLojas();
        
        if (lojaFiltroId) {
            selectLoja.value = lojaFiltroId;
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
    }

    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        const lojaId = selectLoja.value;
        const tipo = document.getElementById('movimentacaoTipo').value;
        const quantidade = parseFloat(document.getElementById('movimentacaoQtd').value);
        const motivo = document.getElementById('movimentacaoMotivo').value.trim();

        if (!lojaId || !quantidade || !motivo) {
            exibirFeedback('error', 'Preencha todos os campos obrigatórios.');
            return;
        }

        btnSalvar.classList.add('salvando');
        btnSalvar.disabled = true;

        try {
            // 1. Salvar histórico na coleção "movimentacoes_estoque"
            const usuarioLogado = auth.currentUser ? auth.currentUser.email : 'Sistema';
            
            await addDoc(collection(db, 'movimentacoes_estoque'), {
                produtoId: produtoAtualId,
                lojaId: lojaId,
                tipo: tipo,
                quantidade: quantidade,
                motivo: motivo,
                usuario: usuarioLogado,
                data: serverTimestamp()
            });

            // 2. Atualizar o saldo do produto
            const produtoRef = doc(db, 'produtos', produtoAtualId);
            const produtoSnap = await getDoc(produtoRef);
            
            if (produtoSnap.exists()) {
                const prodData = produtoSnap.data();
                
                let estoques = prodData.estoques || {};

                // Se for a primeira movimentação de estoque (migração do legado)
                const qtdLegada = prodData.quantidade || 0;
                if (Object.keys(estoques).length === 0 && qtdLegada !== 0 && tipo !== 'ajuste') {
                     estoques[lojaId] = qtdLegada;
                }

                let saldoAtualLoja = estoques[lojaId] || 0;
                let novoSaldoLoja = saldoAtualLoja;

                if (tipo === 'entrada') {
                    novoSaldoLoja = saldoAtualLoja + quantidade;
                } else if (tipo === 'saida') {
                    // Permitindo estoque negativo
                    novoSaldoLoja = saldoAtualLoja - quantidade;
                } else if (tipo === 'ajuste') {
                    // Sobrepõe o saldo
                    novoSaldoLoja = quantidade; 
                }

                estoques[lojaId] = novoSaldoLoja;
                
                // Recalcula a quantidade global somando todos os estoques detalhados corretamente
                let novaQtdGlobal = 0;
                for (let k in estoques) {
                    novaQtdGlobal += estoques[k];
                }

                await updateDoc(produtoRef, {
                    estoques: estoques,
                    quantidade: novaQtdGlobal,
                    atualizadoEm: serverTimestamp()
                });
            }

            exibirFeedback('success', 'Movimentação registrada com sucesso!');
            setTimeout(fecharModal, 1500);

        } catch (erro) {
            console.error('[Hortifrut] Erro ao registrar movimentação:', erro);
            exibirFeedback('error', erro.message.includes('Estoque insuficiente') ? erro.message : 'Erro ao salvar.');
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

    window.abrirModalMovimentacao = abrirModal;
}
