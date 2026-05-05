// componentes/modais/modal-visualizar-venda.js
import { getFirestore, doc, updateDoc, getDoc } from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js';
import { getApp } from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-app.js';

let db;
let vendaIdAtual = null;

export function inicializarModalVisualizarVenda() {
    db = getFirestore(getApp());
    const backdrop = document.getElementById('modalVisualizarVendaBackdrop');
    const btnFecharX = document.getElementById('btnFecharModalVisualizarVenda');
    const btnFechar = document.getElementById('btnCancelarVisualizarVenda');
    const btnSalvarStatus = document.getElementById('btnSalvarStatusVenda');
    const btnImprimir = document.getElementById('btnImprimirVenda');

    [btnFechar, btnFecharX].forEach(btn => {
        if (btn) btn.addEventListener('click', fecharModal);
    });

    if (backdrop) {
        backdrop.addEventListener('click', (e) => {
            if (e.target === backdrop) fecharModal();
        });
    }

    if (btnSalvarStatus) {
        btnSalvarStatus.addEventListener('click', atualizarStatusVenda);
    }

    if (btnImprimir) {
        btnImprimir.addEventListener('click', () => {
            if (vendaIdAtual && window.abrirModalOpcoesImpressao) {
                // Ao abrir as opções de impressão, não fechamos imediatamente o modalVisualizarVenda para manter o contexto, 
                // mas podemos fechar se o comportamento desejado for outro. Neste caso, mantemos ambos ou deixamos sobrepostos.
                window.abrirModalOpcoesImpressao(vendaIdAtual);
            }
        });
    }

    window.abrirModalVisualizarVenda = abrirModalVisualizarVenda;
}

async function abrirModalVisualizarVenda(id) {
    vendaIdAtual = id;
    const backdrop = document.getElementById('modalVisualizarVendaBackdrop');
    const feedback = document.getElementById('modalVisualizarVendaFeedback');
    feedback.style.display = 'none';

    // Placeholder text while loading
    document.getElementById('modalVisualizarVendaTitulo').textContent = `Detalhes da Venda...`;
    const tbody = document.getElementById('vendaDetalheItensBody');
    tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; padding: 24px;">
        <svg class="btn-circular-spinner" viewBox="22 22 44 44" style="width: 24px; height: 24px; animation: modalSpinnerAnim 1s linear infinite; display: inline-block;">
            <circle class="spinner-trilha" cx="44" cy="44" r="20" fill="none" stroke-width="4" stroke="#e0e0e0" />
            <circle class="spinner-arco" cx="44" cy="44" r="20" fill="none" stroke-width="4" stroke="var(--green-main)" stroke-dasharray="80 200" stroke-dashoffset="0" />
        </svg>
    </td></tr>`;

    document.body.style.overflow = 'hidden';
    if (backdrop) backdrop.classList.add('modal-ativo');

    try {
        const vendaDoc = await getDoc(doc(db, 'vendas', id));
        if (vendaDoc.exists()) {
            await preencherDadosModal(id, vendaDoc.data());
        } else {
            console.error('Venda não encontrada.');
            fecharModal();
            alert('Venda não encontrada.');
        }
    } catch (e) {
        console.error('Erro ao buscar venda:', e);
        fecharModal();
        alert('Erro ao carregar detalhes da venda.');
    }
}

function fecharModal() {
    vendaIdAtual = null;
    const backdrop = document.getElementById('modalVisualizarVendaBackdrop');
    document.body.style.overflow = '';
    if (backdrop) backdrop.classList.remove('modal-ativo');
}

async function preencherDadosModal(id, venda) {
    const titulo = document.getElementById('modalVisualizarVendaTitulo');
    const subtitulo = document.getElementById('modalVisualizarVendaSubtitulo');

    const codigo = venda.numeroVenda ? `#V-${String(venda.numeroVenda).padStart(4, '0')}` : `#V-${id.substring(0, 5).toUpperCase()}`;
    titulo.textContent = `Detalhes da Venda ${codigo}`;

    let dataObj = new Date();
    if (venda.criadoEm && typeof venda.criadoEm.toDate === 'function') dataObj = venda.criadoEm.toDate();
    else if (venda.dataCriacaoStr) dataObj = new Date(venda.dataCriacaoStr);

    const dataVis = dataObj.toLocaleDateString('pt-BR') + ' às ' + dataObj.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    document.getElementById('vendaDetalheData').textContent = dataVis;
    subtitulo.textContent = dataVis;

    let cliente = 'Consumidor';
    if (venda.cliente && typeof venda.cliente === 'string') cliente = venda.cliente;
    else if (venda.cliente && venda.cliente.nome) cliente = venda.cliente.nome;
    document.getElementById('vendaDetalheCliente').textContent = cliente;

    let vendedor = 'Caixa Local';
    if (venda.operador && venda.operador.nome) vendedor = venda.operador.nome;
    else if (venda.vendedor && typeof venda.vendedor === 'string') vendedor = venda.vendedor;
    else if (venda.vendedor && venda.vendedor.nome) vendedor = venda.vendedor.nome;
    document.getElementById('vendaDetalheVendedor').textContent = vendedor;

    const statusStr = venda.status || 'FINALIZADA';
    let badgeClass = 'badge-green';
    if (statusStr.includes('CANCELAD')) badgeClass = 'badge-red';
    else if (statusStr.includes('PENDENT')) badgeClass = 'badge-amber';

    document.getElementById('vendaDetalheStatus').innerHTML = `<span class="badge ${badgeClass}" style="display:inline-block; padding:4px 8px; border-radius:12px;">${statusStr}</span>`;

    const selectStatus = document.getElementById('vendaNovoStatus');
    if (selectStatus) selectStatus.value = statusStr.toUpperCase();

    const tbody = document.getElementById('vendaDetalheItensBody');
    tbody.innerHTML = '';

    // A coleção salva no Firestore os produtos dentro do array 'itens'
    const produtos = venda.itens || [];

    if (produtos.length === 0) {
        tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; padding: 24px; color: var(--text-muted);">Nenhum item encontrado nesta venda.</td></tr>`;
    } else {
        const linhasTr = await Promise.all(produtos.map(async p => {
            let codExib = p.cod || p.codigoBarras || p.codigo;

            // Busca o código real no Firebase caso não tenha sido salvo no array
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

            // Fallback caso não encontre nem no banco de dados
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

    const subtotal = venda.resumo?.subtotal || venda.subtotal || 0;
    const desconto = venda.resumo?.descontoValor || venda.desconto || 0;
    const total = venda.resumo?.total || venda.total || venda.valorTotal || 0;

    document.getElementById('vendaDetalheSubtotalValor').textContent = Number(subtotal).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    document.getElementById('vendaDetalheDescontoValor').textContent = Number(desconto).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    document.getElementById('vendaDetalheTotalValor').textContent = Number(total).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

async function atualizarStatusVenda() {
    if (!vendaIdAtual) return;

    const btn = document.getElementById('btnSalvarStatusVenda');
    const novoStatus = document.getElementById('vendaNovoStatus').value;
    const feedback = document.getElementById('modalVisualizarVendaFeedback');

    btn.disabled = true;
    const htmlOriginal = btn.innerHTML;
    btn.innerHTML = 'Salvando...';
    feedback.className = 'modal-feedback';
    feedback.style.display = 'none';

    try {
        await updateDoc(doc(db, 'vendas', vendaIdAtual), {
            status: novoStatus
        });

        feedback.textContent = 'Status atualizado com sucesso!';
        feedback.className = 'modal-feedback sucesso';
        feedback.style.display = 'block';

        // Atualiza a visualização local do status
        let badgeClass = 'badge-green';
        if (novoStatus === 'CANCELADA') badgeClass = 'badge-red';
        else if (novoStatus === 'PENDENTE') badgeClass = 'badge-amber';
        document.getElementById('vendaDetalheStatus').innerHTML = `<span class="badge ${badgeClass}" style="display:inline-block; padding:4px 8px; border-radius:12px;">${novoStatus}</span>`;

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
