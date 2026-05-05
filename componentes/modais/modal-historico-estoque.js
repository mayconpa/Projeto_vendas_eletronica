import { getApp } from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-app.js';
import {
    getFirestore, collection, query, orderBy, where, onSnapshot, getDocs
} from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js';

const db = getFirestore(getApp());

export function inicializarModalHistoricoEstoque() {
    const backdrop = document.getElementById('modalHistoricoEstoqueBackdrop');
    const btnFechar = document.getElementById('btnFecharModalHistoricoEstoque');
    const tbody = document.getElementById('historicoEstoqueTableBody');
    const selectLoja = document.getElementById('historicoLojaFiltro');

    if (!backdrop) return;

    let unsubscribe = null;
    let produtoAtualId = null;
    let lojasMap = new Map();

    async function carregarLojas() {
        if (lojasMap.size === 0) {
            try {
                selectLoja.innerHTML = '<option value="">Todas as Lojas</option>';
                const q = query(collection(db, 'lojas'), orderBy('nome', 'asc'));
                const snap = await getDocs(q);
                snap.forEach(d => {
                    const nome = d.data().nome;
                    lojasMap.set(d.id, nome);
                    const opt = document.createElement('option');
                    opt.value = d.id;
                    opt.textContent = nome;
                    selectLoja.appendChild(opt);
                });
            } catch (e) {
                console.error('Erro ao carregar lojas historico', e);
            }
        }
    }

    async function abrirModal(produtoId, produtoNome, lojaIdInicial = '') {
        produtoAtualId = produtoId;
        document.getElementById('historicoProdutoNome').textContent = `Produto: ${produtoNome}`;
        
        await carregarLojas();
        
        if (lojaIdInicial) {
            selectLoja.value = lojaIdInicial;
        } else {
            selectLoja.value = '';
        }

        carregarHistorico();
        backdrop.classList.add('modal-ativo');
    }

    function fecharModal() {
        backdrop.classList.remove('modal-ativo');
        if (unsubscribe) {
            unsubscribe();
            unsubscribe = null;
        }
    }

    function carregarHistorico() {
        if (unsubscribe) {
            unsubscribe();
            unsubscribe = null;
        }

        const lojaId = selectLoja.value;
        let condicoes = [where("produtoId", "==", produtoAtualId)];
        
        if (lojaId) {
            condicoes.push(where("lojaId", "==", lojaId));
        }

        const q = query(collection(db, 'movimentacoes_estoque'), ...condicoes);

        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;">Carregando histórico...</td></tr>';

        unsubscribe = onSnapshot(q, (snapshot) => {
            const tempDados = [];
            snapshot.forEach(doc => {
                tempDados.push({ id: doc.id, ...doc.data() });
            });

            // Ordena localmente por data decrescente
            tempDados.sort((a, b) => {
                const tA = a.data ? a.data.toMillis() : 0;
                const tB = b.data ? b.data.toMillis() : 0;
                return tB - tA;
            });

            tbody.innerHTML = '';
            if (tempDados.length === 0) {
                tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;">Nenhuma movimentação registrada.</td></tr>';
                return;
            }

            tempDados.forEach(mov => {
                const dataFormatada = mov.data && mov.data.toDate ? mov.data.toDate().toLocaleString('pt-BR') : '—';
                const nomeLoja = lojasMap.get(mov.lojaId) || mov.lojaId;
                
                let tipoClass = 'badge-gray';
                let icone = '';
                let sinal = '';
                
                if (mov.tipo === 'entrada') {
                    tipoClass = 'badge-green';
                    icone = '📥 Entrada';
                    sinal = '+';
                } else if (mov.tipo === 'saida') {
                    tipoClass = 'badge-red';
                    icone = '📤 Saída';
                    sinal = '-';
                } else if (mov.tipo === 'ajuste') {
                    tipoClass = 'badge-amber';
                    icone = '⚙️ Ajuste';
                }

                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${dataFormatada}</td>
                    <td><span class="badge ${tipoClass}">${icone}</span></td>
                    <td>${nomeLoja}</td>
                    <td style="font-weight:bold;">${sinal}${mov.quantidade}</td>
                    <td style="font-size: 0.85em; color: #555;">${mov.usuario || 'Sistema'}</td>
                    <td style="max-width: 200px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${mov.motivo}">${mov.motivo}</td>
                `;
                tbody.appendChild(tr);
            });

        }, (error) => {
            console.error("Erro ao ler movimentos", error);
            if (error.code === 'failed-precondition') {
                tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:red;">É necessário criar um índice no Firestore. Verifique o console.</td></tr>`;
            } else {
                tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;">Erro ao carregar histórico.</td></tr>';
            }
        });
    }

    selectLoja.addEventListener('change', carregarHistorico);
    btnFechar.addEventListener('click', fecharModal);
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) fecharModal(); });

    window.abrirModalHistoricoEstoque = abrirModal;
}
