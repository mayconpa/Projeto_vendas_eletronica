// componentes/modais/modal-visualizar-orcamento.js
import { getFirestore, doc, updateDoc, getDoc, collection, addDoc, serverTimestamp, query, orderBy, limit, getDocs } from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js';
import { getApp } from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-app.js';

let db;
let orcamentoIdAtual = null;
let orcamentoDocData = null; // Para poder transformar em venda

export function inicializarModalVisualizarOrcamento() {
    db = getFirestore(getApp());
    const backdrop = document.getElementById('modalVisualizarOrcamentoBackdrop');
    const btnFecharX = document.getElementById('btnFecharModalVisualizarOrcamento');
    const btnFechar = document.getElementById('btnCancelarVisualizarOrcamento');
    const btnSalvarStatus = document.getElementById('btnSalvarStatusOrcamento');
    const btnTransformarVenda = document.getElementById('btnTransformarVenda');
    const btnImprimir = document.getElementById('btnImprimirOrcamento');

    [btnFechar, btnFecharX].forEach(btn => {
        if (btn) btn.addEventListener('click', fecharModal);
    });

    if (backdrop) {
        backdrop.addEventListener('click', (e) => {
            if (e.target === backdrop) fecharModal();
        });
    }

    if (btnSalvarStatus) {
        btnSalvarStatus.addEventListener('click', atualizarStatusOrcamento);
    }

    if (btnImprimir) {
        btnImprimir.addEventListener('click', () => {
            if (orcamentoIdAtual && window.abrirModalOpcoesImpressao) {
                window.abrirModalOpcoesImpressao(orcamentoIdAtual, 'orcamentos');
            }
        });
    }

    if (btnTransformarVenda) {
        btnTransformarVenda.addEventListener('click', transformarEmVenda);
    }

    window.abrirModalVisualizarOrcamento = abrirModalVisualizarOrcamento;
}

async function abrirModalVisualizarOrcamento(id) {
    orcamentoIdAtual = id;
    orcamentoDocData = null;
    const backdrop = document.getElementById('modalVisualizarOrcamentoBackdrop');
    const feedback = document.getElementById('modalVisualizarOrcamentoFeedback');
    feedback.style.display = 'none';

    document.getElementById('modalVisualizarOrcamentoTitulo').textContent = `Detalhes do Orçamento...`;
    const tbody = document.getElementById('orcamentoDetalheItensBody');
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding: 24px;">
        <svg class="btn-circular-spinner" viewBox="22 22 44 44" style="width: 24px; height: 24px; animation: modalSpinnerAnim 1s linear infinite; display: inline-block;">
            <circle class="spinner-trilha" cx="44" cy="44" r="20" fill="none" stroke-width="4" stroke="#e0e0e0" />
            <circle class="spinner-arco" cx="44" cy="44" r="20" fill="none" stroke-width="4" stroke="var(--blue-main)" stroke-dasharray="80 200" stroke-dashoffset="0" />
        </svg>
    </td></tr>`;

    document.body.style.overflow = 'hidden';
    if (backdrop) backdrop.classList.add('modal-ativo');

    try {
        const prodDoc = await getDoc(doc(db, 'orcamentos', id));
        if (prodDoc.exists()) {
            orcamentoDocData = prodDoc.data();
            await preencherDadosModal(id, orcamentoDocData);
        } else {
            console.error('Orçamento não encontrado.');
            fecharModal();
            alert('Orçamento não encontrado.');
        }
    } catch (e) {
        console.error('Erro ao buscar orçamento:', e);
        fecharModal();
        alert('Erro ao carregar detalhes do orçamento.');
    }
}

function fecharModal() {
    orcamentoIdAtual = null;
    orcamentoDocData = null;
    const backdrop = document.getElementById('modalVisualizarOrcamentoBackdrop');
    document.body.style.overflow = '';
    if (backdrop) backdrop.classList.remove('modal-ativo');
}

async function preencherDadosModal(id, orcamento) {
    const titulo = document.getElementById('modalVisualizarOrcamentoTitulo');
    const subtitulo = document.getElementById('modalVisualizarOrcamentoSubtitulo');

    const codigo = orcamento.numero || `#ORQ-${id.substring(0, 5).toUpperCase()}`;
    titulo.textContent = `Detalhes do Orçamento ${codigo}`;

    let dataObj = new Date();
    if (orcamento.criadoEm && typeof orcamento.criadoEm.toDate === 'function') dataObj = orcamento.criadoEm.toDate();
    else if (orcamento.dataCriacao) dataObj = new Date(orcamento.dataCriacao);

    const dataVis = dataObj.toLocaleDateString('pt-BR') + ' às ' + dataObj.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    document.getElementById('orcamentoDetalheData').textContent = dataVis;
    subtitulo.textContent = dataVis;

    let cliente = 'Não informado';
    if (orcamento.cliente && typeof orcamento.cliente === 'string') cliente = orcamento.cliente;
    else if (orcamento.cliente && orcamento.cliente.nome) cliente = orcamento.cliente.nome;
    document.getElementById('orcamentoDetalheCliente').textContent = cliente;

    let vendedor = 'Sistema';
    if (orcamento.vendedor && typeof orcamento.vendedor === 'string') vendedor = orcamento.vendedor;
    else if (orcamento.vendedor && orcamento.vendedor.nome) vendedor = orcamento.vendedor.nome;
    document.getElementById('orcamentoDetalheVendedor').textContent = vendedor;

    const statusStr = orcamento.status || 'Pendente';
    let badgeClass = 'badge-amber';
    if (statusStr.includes('Cancelad') || statusStr.includes('Rejeitado')) badgeClass = 'badge-red';
    else if (statusStr.includes('Aprovado')) badgeClass = 'badge-green';

    document.getElementById('orcamentoDetalheStatus').innerHTML = `<span class="badge ${badgeClass}" style="display:inline-block; padding:4px 8px; border-radius:12px;">${statusStr}</span>`;

    const selectStatus = document.getElementById('orcamentoNovoStatus');
    if (selectStatus) {
        // Find existing option matching the value
        let found = Array.from(selectStatus.options).find(opt => opt.value.toLowerCase() === statusStr.toLowerCase());
        if (found) {
            selectStatus.value = found.value;
        } else {
            selectStatus.value = 'Pendente';
        }
    }

    const tbody = document.getElementById('orcamentoDetalheItensBody');
    tbody.innerHTML = '';

    const produtos = orcamento.itens || [];

    if (produtos.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding: 24px; color: var(--text-muted);">Nenhum item encontrado neste orçamento.</td></tr>`;
    } else {
        const linhasTr = await Promise.all(produtos.map(async p => {
            let codExib = p.codigo || p.codigoBarras || p.cod;

            if (!codExib && p.produtoId) {
                try {
                    const prodDoc = await getDoc(doc(db, 'produtos', p.produtoId));
                    if (prodDoc.exists()) {
                        const dados = prodDoc.data();
                        codExib = dados.cod || dados.codigoBarras || dados.codigo;
                    }
                } catch (e) {
                    console.error('Erro ao buscar produto do firebase:', e);
                }
            }

            if (!codExib) {
                codExib = p.produtoId ? p.produtoId.slice(-6).toUpperCase() : '---';
            }

            const nome = p.nome || 'Produto Indefinido';
            const qtd = p.quantidade || 1;
            const preco = p.precoUnitario || p.precoVenda || p.preco || 0;
            const subtotal = p.subtotal || p.total || (qtd * preco);

            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td style="padding: 12px; border-bottom: 1px solid var(--border); color: var(--text-muted); font-family: monospace; font-size: 13px;">${codExib}</td>
                <td style="padding: 12px; border-bottom: 1px solid var(--border);">${nome}</td>
                <td style="padding: 12px; border-bottom: 1px solid var(--border); font-weight:500; text-align: center;">${Number(qtd)}</td>
                <td style="padding: 12px; border-bottom: 1px solid var(--border); text-align: right;">${Number(preco).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</td>
                <td style="padding: 12px; border-bottom: 1px solid var(--border); font-weight:600; text-align: right;">${Number(subtotal).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</td>
            `;
            return tr;
        }));

        linhasTr.forEach(tr => tbody.appendChild(tr));
    }

    const subtotal = orcamento.resumo?.subtotal || orcamento.subtotal || 0;
    const desconto = orcamento.resumo?.desconto || orcamento.resumo?.descontoValor || orcamento.desconto || 0;
    const total = orcamento.resumo?.total || orcamento.total || orcamento.valorTotal || 0;

    document.getElementById('orcamentoDetalheSubtotalValor').textContent = Number(subtotal).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    document.getElementById('orcamentoDetalheDescontoValor').textContent = Number(desconto).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    document.getElementById('orcamentoDetalheTotalValor').textContent = Number(total).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

    const btnTransformar = document.getElementById('btnTransformarVenda');
    if (statusStr.includes('Aprovado') && (!orcamento.vendaId)) {
        btnTransformar.style.display = 'inline-flex';
    } else {
        // Se já tiver virado venda ou se não estiver aprovado
        // opcionalmente podemos deixar sempre visível caso o usuário queira forçar
        // mas ideal é deixar sempre para caso a pessoa queria transformar e já aprovar
        btnTransformar.style.display = 'inline-flex';
    }
}

async function atualizarStatusOrcamento() {
    if (!orcamentoIdAtual) return;

    const btn = document.getElementById('btnSalvarStatusOrcamento');
    const novoStatus = document.getElementById('orcamentoNovoStatus').value;
    const feedback = document.getElementById('modalVisualizarOrcamentoFeedback');

    btn.disabled = true;
    const htmlOriginal = btn.innerHTML;
    btn.innerHTML = 'Salvando...';
    feedback.className = 'modal-feedback';
    feedback.style.display = 'none';

    try {
        await updateDoc(doc(db, 'orcamentos', orcamentoIdAtual), {
            status: novoStatus
        });

        // Update local object
        if (orcamentoDocData) orcamentoDocData.status = novoStatus;

        feedback.textContent = 'Status atualizado com sucesso!';
        feedback.className = 'modal-feedback sucesso';
        feedback.style.display = 'block';

        // Atualiza a visualização local do status
        let badgeClass = 'badge-green';
        if (novoStatus === 'Cancelado' || novoStatus === 'Rejeitado') badgeClass = 'badge-red';
        else if (novoStatus === 'Pendente') badgeClass = 'badge-amber';
        document.getElementById('orcamentoDetalheStatus').innerHTML = `<span class="badge ${badgeClass}" style="display:inline-block; padding:4px 8px; border-radius:12px;">${novoStatus}</span>`;

    } catch (e) {
        console.error('Erro ao atualizar status', e);
        feedback.textContent = 'Erro ao atualizar. Tente novamente.';
        feedback.className = 'modal-feedback erro';
        feedback.style.display = 'block';
    } finally {
        btn.disabled = false;
        btn.innerHTML = htmlOriginal;
    }
}

async function transformarEmVenda() {
    if (!orcamentoIdAtual || !orcamentoDocData) return;

    if (orcamentoDocData.vendaId) {
        alert("Este orçamento já foi convertido em uma venda!");
        return;
    }

    if (!confirm("Tem certeza que deseja transformar este orçamento em venda?")) {
        return;
    }

    const btn = document.getElementById('btnTransformarVenda');
    const htmlOriginal = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span class="material-symbols-rounded" style="animation:spin 1s linear infinite;">sync</span> Processando...';

    const feedback = document.getElementById('modalVisualizarOrcamentoFeedback');
    feedback.style.display = 'none';

    try {
        // Encontrar o maior numero_venda atual para sequenciar
        let maxNum = 0;
        try {
            const qVenda = query(collection(db, 'vendas'), orderBy('numeroVenda', 'desc'), limit(1));
            const snap = await getDocs(qVenda);
            if (!snap.empty) {
                maxNum = snap.docs[0].data().numeroVenda || 0;
            }
        } catch (err) {
            console.error("Erro ao buscar ultimo numero de venda. Usando fallback.", err);
            maxNum = Math.floor(Math.random() * 10000);
        }

        const proximoNumeroVenda = maxNum + 1;
        const agora = new Date();

        // Mapear itens do orçamento para itens de venda
        const itensVenda = (orcamentoDocData.itens || []).map(item => ({
            produtoId: item.produtoId,
            nome: item.nome,
            codigoBarras: item.codigo || item.codigoBarras || item.cod || "",
            quantidade: item.quantidade,
            precoUnitario: item.precoUnitario || item.precoVenda || item.preco || 0,
            subtotal: item.subtotal || item.total || 0
        }));

        let subtotal = orcamentoDocData.resumo?.subtotal || 0;
        let desconto = orcamentoDocData.resumo?.desconto || 0;
        let total = orcamentoDocData.resumo?.total || 0;
        let qtdItens = itensVenda.reduce((acc, i) => acc + i.quantidade, 0);

        const novaVenda = {
            empresaId: 'EMP_001',
            lojaId: 'LOJA_001',
            numeroVenda: proximoNumeroVenda,
            dataHora: agora.toISOString(),
            data: agora.toISOString().split('T')[0],
            status: 'FINALIZADA',
            origem: 'ORCAMENTO',
            orcamentoIdBase: orcamentoIdAtual,
            itens: itensVenda,
            resumo: {
                qtdItens,
                subtotal,
                desconto,
                acrescimo: 0,
                total
            },
            pagamento: [
                { tipo: 'PENDENTE', valor: total } // Informação de caixa genérica para ser ajustada no PDV se quiser, ou marcada como pendente
            ],
            troco: 0,
            cliente: orcamentoDocData.cliente || null,
            operador: {
                id: 'sistema_orcamento',
                nome: orcamentoDocData.vendedor || 'Sistema'
            },
            caixa: {
                id: 'CAIXA_ORC',
                numero: 1
            },
            cupom: {
                impresso: false,
                dataImpressao: null
            },
            cancelada: false,
            criadoEm: serverTimestamp()
        };

        const docRef = await addDoc(collection(db, 'vendas'), novaVenda);

        // Atualiza orçamento
        await updateDoc(doc(db, 'orcamentos', orcamentoIdAtual), {
            status: 'Aprovado',
            vendaId: docRef.id
        });

        if (orcamentoDocData) {
            orcamentoDocData.status = 'Aprovado';
            orcamentoDocData.vendaId = docRef.id;
        }

        feedback.textContent = 'Orçamento transformado em Venda com sucesso!';
        feedback.className = 'modal-feedback sucesso';
        feedback.style.display = 'block';

        const selectStatus = document.getElementById('orcamentoNovoStatus');
        if (selectStatus) selectStatus.value = 'Aprovado';

        document.getElementById('orcamentoDetalheStatus').innerHTML = `<span class="badge badge-green" style="display:inline-block; padding:4px 8px; border-radius:12px;">Aprovado</span>`;

        setTimeout(() => {
            alert(`✅ Venda gerada com sucesso! Venda #${String(proximoNumeroVenda).padStart(4, '0')}`);
            fecharModal();
        }, 1500);

    } catch (e) {
        console.error('Erro ao transformar em venda', e);
        feedback.textContent = 'Erro ao transformar orçamento em venda.';
        feedback.className = 'modal-feedback erro';
        feedback.style.display = 'block';
    } finally {
        btn.disabled = false;
        btn.innerHTML = htmlOriginal;
    }
}
