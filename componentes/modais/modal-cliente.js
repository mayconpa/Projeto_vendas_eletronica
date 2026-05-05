/**
 * modal-cliente.js — Hortifrut System
 *
 * Modal de cadastro e edição de clientes.
 */

// ─────────────────────────────────────────────
// IMPORTAÇÕES FIREBASE
// ─────────────────────────────────────────────
import { getApp, initializeApp, getApps }
    from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-app.js';
import { getAuth, createUserWithEmailAndPassword, updateProfile }
    from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js';
import { getFirestore, collection, addDoc, updateDoc, doc, serverTimestamp, setDoc }
    from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js';

const firebaseConfig = {
    apiKey: "AIzaSyAWb0kv_PbwDnWlainkb_jped7mCGC_Rb8",
    authDomain: "sistema-de-vendas-4d9e2.firebaseapp.com",
    projectId: "sistema-de-vendas-4d9e2",
    storageBucket: "sistema-de-vendas-4d9e2.firebasestorage.app",
    messagingSenderId: "893749701737",
    appId: "1:893749701737:web:f8758d9297f253edf286f8"
};

// Inicializa uma instância secundária para não deslogar o admin ao criar clientes
const secondaryApp = getApps().find(app => app.name === 'SecondaryApp') || initializeApp(firebaseConfig, 'SecondaryApp');
const authSecondary = getAuth(secondaryApp);
const dbModal = getFirestore(getApp());

// ─────────────────────────────────────────────
// INICIALIZAÇÃO
// ─────────────────────────────────────────────
export function inicializarModalCliente() {
    /* ─── Referências ao DOM ─── */
    const backdrop = document.getElementById('modalClienteBackdrop');
    const btnFechar = document.getElementById('btnFecharModalCliente');
    const btnCancelar = document.getElementById('btnCancelarModalCliente');
    const btnSalvar = document.getElementById('btnSalvarCliente');
    const form = document.getElementById('formNovoCliente');
    const feedbackEl = document.getElementById('modalClienteFeedback');

    /* Refs dos Campos */
    const inputs = {
        nome: document.getElementById('clienteNome'),
        email: document.getElementById('clienteEmail'),
        telefone: document.getElementById('clienteTelefone'),
        status: document.getElementById('clienteStatus'),
        tipo: document.getElementById('clienteTipo'),
        cep: document.getElementById('clienteCep'),
        logradouro: document.getElementById('clienteLogradouro'),
        numero: document.getElementById('clienteNumero'),
        complemento: document.getElementById('clienteComplemento'),
        bairro: document.getElementById('clienteBairro'),
        cidade: document.getElementById('clienteCidade'),
        uf: document.getElementById('clienteUf'),
        documento: document.getElementById('clienteDocumento'),
        senha: document.getElementById('clienteSenha')
    };

    const campoSenhaCont = document.getElementById('campoSenhaCliente');
    const toggleSenhaBtn = document.getElementById('toggleSenhaCliente');
    const olhoIcone = document.getElementById('olhoIconeCliente');

    /* Refs específicas para trocar entre modo criar/editar */
    const tituloEl = document.getElementById('modalClienteTitulo');
    const subtituloEl = document.querySelector('#modalClienteBackdrop .modal-subtitulo');

    if (!backdrop) return;

    /* Estado de edição */
    let modoEdicao = false;
    let docIdEdicao = null;

    // ─────────────────────────────────────────────
    // ABRIR / FECHAR
    // ─────────────────────────────────────────────
    function abrirModal() {
        modoEdicao = false;
        docIdEdicao = null;
        tituloEl.textContent = 'Novo Cliente';
        subtituloEl.textContent = 'Preencha os dados do cliente';
        btnSalvar.querySelector('.btn-salvar-texto').textContent = 'Salvar Cliente';
        
        limparFormulario();
        
        /* Prepara UI para criação */
        inputs.email.disabled = false;
        if (campoSenhaCont) campoSenhaCont.style.display = '';
        if (inputs.senha) inputs.senha.required = true;

        backdrop.classList.add('modal-ativo');
        document.body.style.overflow = 'hidden';
        requestAnimationFrame(() => inputs.nome?.focus());
    }

    function fecharModal() {
        backdrop.classList.remove('modal-ativo');
        document.body.style.overflow = '';
        limparFormulario();
    }

    /* Pré-preenche o formulário para modo edição */
    function abrirModoEdicao(docId, dados) {
        modoEdicao = true;
        docIdEdicao = docId;

        tituloEl.textContent = 'Editar Cliente';
        subtituloEl.textContent = 'Atualize os dados do cliente';
        btnSalvar.querySelector('.btn-salvar-texto').textContent = 'Salvar Alterações';

        /* Preenche campos de texto */
        inputs.nome.value        = dados.nome        || '';
        inputs.email.value       = dados.email       || '';
        inputs.telefone.value    = dados.telefone    || '';
        inputs.cep.value         = dados.cep         || '';
        inputs.logradouro.value  = dados.logradouro  || '';
        inputs.numero.value      = dados.numero      || '';
        inputs.complemento.value = dados.complemento || '';
        inputs.bairro.value      = dados.bairro      || '';
        inputs.cidade.value      = dados.cidade      || '';
        inputs.uf.value          = dados.uf          || '';
        inputs.documento.value   = dados.documento   || '';

        backdrop.classList.add('modal-ativo');
        document.body.style.overflow = 'hidden';

        /* Selects precisam ser atribuídos após o modal estar visível no DOM */
        requestAnimationFrame(() => {
            inputs.status.value = dados.status || 'Ativo';
            /* Normaliza o tipo para garantir compatibilidade com registros antigos */
            const tipoNormalizado = dados.tipo
                ? dados.tipo.charAt(0).toUpperCase() + dados.tipo.slice(1).toLowerCase()
                : 'Final';
            inputs.tipo.value = tipoNormalizado;
            inputs.nome?.focus();
        });

        /* Prepara UI para edição */
        inputs.email.disabled = true;
        if (campoSenhaCont) campoSenhaCont.style.display = 'none';
        if (inputs.senha) inputs.senha.required = false;
    }

    btnFechar.addEventListener('click', fecharModal);
    btnCancelar.addEventListener('click', fecharModal);
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) fecharModal(); });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && backdrop.classList.contains('modal-ativo')) fecharModal();
    });

    /* Expõe globalmente */
    window.abrirModalCliente = abrirModal;
    window.preencherModalCliente = abrirModoEdicao;

    // ─────────────────────────────────────────────
    // TOGGLE SENHA
    // ─────────────────────────────────────────────
    if (toggleSenhaBtn && inputs.senha) {
        toggleSenhaBtn.addEventListener('click', () => {
            const visivel = inputs.senha.type === 'text';
            inputs.senha.type = visivel ? 'password' : 'text';
            olhoIcone.textContent = visivel ? 'visibility' : 'visibility_off';
        });
    }

    // ─────────────────────────────────────────────
    // MÁSCARAS
    // ─────────────────────────────────────────────
    inputs.nome.addEventListener('input', () => {
        // Converte as primeiras letras de cada palavra para maiúsculas dinamicamente
        const cursorStart = inputs.nome.selectionStart;
        const cursorEnd = inputs.nome.selectionEnd;
        
        // Expressão segura para acentos (capitaliza start of string ou start of space)
        inputs.nome.value = inputs.nome.value.replace(/(?:^|\s)\S/g, char => char.toUpperCase());
        
        // Restaura a posição do cursor 
        inputs.nome.setSelectionRange(cursorStart, cursorEnd);
    });

    inputs.telefone.addEventListener('input', () => {
        let n = inputs.telefone.value.replace(/\D/g, '').substring(0, 11);
        if (n.length === 0) inputs.telefone.value = '';
        else if (n.length <= 2) inputs.telefone.value = `(${n}`;
        else if (n.length <= 6) inputs.telefone.value = `(${n.slice(0, 2)}) ${n.slice(2)}`;
        else if (n.length <= 10) inputs.telefone.value = `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}`;
        else inputs.telefone.value = `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}`;
    });

    inputs.cep.addEventListener('input', () => {
        let n = inputs.cep.value.replace(/\D/g, '').substring(0, 8);
        if (n.length === 0) inputs.cep.value = '';
        else if (n.length <= 5) inputs.cep.value = n;
        else inputs.cep.value = `${n.slice(0, 5)}-${n.slice(5)}`;
    });

    // ─────────────────────────────────────────────
    // BUSCA DE CEP (Opcional - via viacep)
    // ─────────────────────────────────────────────
    inputs.cep.addEventListener('blur', async () => {
        const cep = inputs.cep.value.replace(/\D/g, '');
        if (cep.length === 8) {
            try {
                const response = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
                const data = await response.json();
                if (!data.erro) {
                    inputs.logradouro.value = data.logradouro || inputs.logradouro.value;
                    inputs.bairro.value = data.bairro || inputs.bairro.value;
                    inputs.cidade.value = data.localidade || inputs.cidade.value;
                    inputs.uf.value = data.uf || inputs.uf.value;
                    inputs.numero.focus();
                }
            } catch (error) {
                console.warn('Erro ao buscar CEP:', error);
            }
        }
    });

    // ─────────────────────────────────────────────
    // SUBMIT — CRIAR OU EDITAR
    // ─────────────────────────────────────────────
    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        const dadosCliente = {
            nome: inputs.nome.value.trim(),
            email: inputs.email.value.trim(),
            telefone: inputs.telefone.value.trim(),
            status: inputs.status.value,
            tipo: inputs.tipo.value,
            cep: inputs.cep.value.trim() || null,
            logradouro: inputs.logradouro.value.trim() || null,
            numero: inputs.numero.value.trim() || null,
            complemento: inputs.complemento.value.trim() || null,
            bairro: inputs.bairro.value.trim() || null,
            cidade: inputs.cidade.value.trim() || null,
            uf: inputs.uf.value || null,
            documento: inputs.documento.value.trim() || null
        };

        if (!dadosCliente.nome || !dadosCliente.email || !dadosCliente.telefone) {
            exibirFeedback('error', 'Preencha os campos obrigatórios (Nome, E-mail e Telefone).');
            return;
        }

        btnSalvar.classList.add('salvando');
        btnSalvar.disabled = true;

        try {
            if (modoEdicao) {
                /* ── Modo edição ── */
                dadosCliente.atualizadoEm = serverTimestamp();
                await updateDoc(doc(dbModal, 'clientes', docIdEdicao), dadosCliente);
                exibirFeedback('success', `Cliente "${dadosCliente.nome}" atualizado com sucesso!`);
            } else {
                /* ── Modo criação ── */
                const senha = inputs.senha.value;
                if (!senha || senha.length < 6) {
                    exibirFeedback('error', 'A senha deve ter no mínimo 6 caracteres.');
                    btnSalvar.classList.remove('salvando');
                    btnSalvar.disabled = false;
                    return;
                }

                // 1. Cria no Firebase Auth (instância secundária)
                const credencial = await createUserWithEmailAndPassword(authSecondary, dadosCliente.email, senha);
                const uid = credencial.user.uid;

                // 2. Atualiza perfil no Auth
                await updateProfile(credencial.user, { displayName: dadosCliente.nome });

                // 3. Salva no Firestore usando o UID como ID do documento
                dadosCliente.uid = uid;
                dadosCliente.criadoEm = serverTimestamp();
                
                await setDoc(doc(dbModal, 'clientes', uid), dadosCliente);
                
                exibirFeedback('success', `Cliente "${dadosCliente.nome}" salvo com sucesso!`);
            }

            btnSalvar.classList.remove('salvando');
            btnSalvar.disabled = false;
            setTimeout(fecharModal, 1500);

        } catch (erro) {
            btnSalvar.classList.remove('salvando');
            btnSalvar.disabled = false;
            console.error('[Hortifrut] Erro ao salvar cliente:', erro);
            
            let msgErro = 'Ocorreu um erro ao salvar o cliente. Tente novamente.';
            if (erro.code === 'auth/email-already-in-use') msgErro = 'Este e-mail já está em uso.';
            if (erro.code === 'auth/weak-password') msgErro = 'A senha é muito fraca.';
            if (erro.code === 'auth/invalid-email') msgErro = 'E-mail inválido.';

            exibirFeedback('error', msgErro);
        }
    });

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
        feedbackEl.className = 'modal-feedback';
        feedbackEl.textContent = '';
        if (inputs.senha) inputs.senha.type = 'password';
        if (olhoIcone) olhoIcone.textContent = 'visibility';
        form.querySelectorAll('.modal-input').forEach(el => el.classList.remove('input-erro'));
    }
}
