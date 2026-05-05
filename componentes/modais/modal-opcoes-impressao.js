// componentes/modais/modal-opcoes-impressao.js
import { getFirestore, doc, getDoc } from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js';
import { getApp } from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-app.js';

let vendaIdImpressao = null;
let tipoDocImpressao = 'vendas';

export function inicializarModalOpcoesImpressao() {
    const backdrop = document.getElementById('modalOpcoesImpressaoBackdrop');
    const btnFecharX = document.getElementById('btnFecharModalOpcoesImpressao');
    const btnCancelar = document.getElementById('btnCancelarOpcoesImpressao');
    
    const btnA4 = document.getElementById('btnImprimirOpcaoA4');
    const btnA5 = document.getElementById('btnImprimirOpcaoA5');
    const btnCupom = document.getElementById('btnImprimirOpcaoCupom');
    const btnWhatsApp = document.getElementById('btnEnviarOpcaoWhatsApp');

    [btnFecharX, btnCancelar].forEach(btn => {
        if (btn) btn.addEventListener('click', fecharModalOpcoesImpressao);
    });

    if (backdrop) {
        backdrop.addEventListener('click', (e) => {
            if (e.target === backdrop) fecharModalOpcoesImpressao();
        });
    }

    if (btnA4) {
        btnA4.addEventListener('click', () => {
            if (vendaIdImpressao) {
                window.open(`impressao/A4/index.html?id=${vendaIdImpressao}&tipo=${tipoDocImpressao}`, '_blank');
                fecharModalOpcoesImpressao();
            }
        });
    }
    
    if (btnA5) {
        btnA5.addEventListener('click', () => {
            if (vendaIdImpressao) {
                window.open(`impressao/A5/index.html?id=${vendaIdImpressao}&tipo=${tipoDocImpressao}`, '_blank');
                fecharModalOpcoesImpressao();
            }
        });
    }

    if (btnCupom) {
        btnCupom.addEventListener('click', () => {
            if (vendaIdImpressao) {
                window.open(`impressao/cupom/index.html?id=${vendaIdImpressao}&tipo=${tipoDocImpressao}`, '_blank');
                fecharModalOpcoesImpressao();
            }
        });
    }

    if (btnWhatsApp) {
        btnWhatsApp.addEventListener('click', async () => {
            if (vendaIdImpressao) {
                const htmlOriginal = btnWhatsApp.innerHTML;
                btnWhatsApp.innerHTML = 'Carregando...';
                btnWhatsApp.style.opacity = '0.7';
                btnWhatsApp.style.cursor = 'wait';
                
                try {
                    const db = getFirestore(getApp());
                    const vendaDoc = await getDoc(doc(db, tipoDocImpressao, vendaIdImpressao));
                    let telefone = '';
                    
                    if (vendaDoc.exists()) {
                        const venda = vendaDoc.data();
                        
                        // Tenta pegar o telefone salvo na venda ou busca no doc do cliente
                        let telefoneClienteBruto = venda?.cliente?.telefone;
                        
                        if (!telefoneClienteBruto && venda?.cliente?.id) {
                            try {
                                const clienteDoc = await getDoc(doc(db, 'clientes', venda.cliente.id));
                                if (clienteDoc.exists()) {
                                    telefoneClienteBruto = clienteDoc.data().telefone;
                                }
                            } catch (e) {
                                console.warn('Erro ao buscar telefone do cliente na coleção', e);
                            }
                        }

                        if (telefoneClienteBruto) {
                            // Extrai apenas os números
                            telefone = telefoneClienteBruto.replace(/\D/g, '');
                            // Se tiver 10 ou 11 dígitos, provavelmente não tem o código do país (+55)
                            if (telefone.length === 10 || telefone.length === 11) {
                                telefone = '55' + telefone;
                            }
                        }
                    }

                    // Montar link do recibo - neste caso usando a página de cupom
                    const urlPath = window.location.pathname.replace(/\/$/, '') || '/index.html';
                    const baseUrl = window.location.origin + urlPath.replace(/\/[^\/]+$/, '');
                    const urlRecibo = encodeURIComponent(`${baseUrl}/impressao/cupom/index.html?id=${vendaIdImpressao}&tipo=${tipoDocImpressao}`);
                    
                    const texto = encodeURIComponent(`Olá! Aqui está o comprovante da operação. Acesse o link: `);
                    
                    // Se houver telefone, tenta preencher pra mandar direto, se não deixa apenas o wa.me normal
                    const linkWa = telefone 
                        ? `https://wa.me/${telefone}?text=${texto}${urlRecibo}` 
                        : `https://wa.me/?text=${texto}${urlRecibo}`;
                        
                    window.open(linkWa, '_blank');
                    fecharModalOpcoesImpressao();

                } catch (error) {
                    console.error('Erro ao buscar telefone no WhatsApp', error);
                    alert('Ocorreu um erro ao preparar o envio para WhatsApp.');
                } finally {
                    btnWhatsApp.innerHTML = htmlOriginal;
                    btnWhatsApp.style.opacity = '1';
                    btnWhatsApp.style.cursor = 'pointer';
                }
            }
        });
    }

    // Expõe a função para ser chamada de fora
    window.abrirModalOpcoesImpressao = abrirModalOpcoesImpressao;
}

function abrirModalOpcoesImpressao(id, tipo = 'vendas') {
    if (!id) return;
    vendaIdImpressao = id;
    tipoDocImpressao = tipo;
    
    const backdrop = document.getElementById('modalOpcoesImpressaoBackdrop');
    if (backdrop) {
        backdrop.classList.add('modal-ativo');
    }
}

function fecharModalOpcoesImpressao() {
    vendaIdImpressao = null;
    const backdrop = document.getElementById('modalOpcoesImpressaoBackdrop');
    if (backdrop) {
        backdrop.classList.remove('modal-ativo');
    }
}
