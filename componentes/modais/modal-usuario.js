/**
 * modal-usuario.js — Hortifrut System
 *
 * Modal de cadastro e edição de usuários.
 * Modos: Criar (Firebase Auth + Firestore) | Editar (só Firestore)
 */

// ─────────────────────────────────────────────
// IMPORTAÇÕES FIREBASE
// ─────────────────────────────────────────────
import { getApp }
    from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-app.js';
import { getAuth, createUserWithEmailAndPassword, updateProfile }
    from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js';
import { getFirestore, collection, addDoc, updateDoc, doc, serverTimestamp, getDocs, orderBy, query }
    from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js';

const authModal = getAuth(getApp());
const dbModal = getFirestore(getApp());

// ─────────────────────────────────────────────
// INICIALIZAÇÃO
// ─────────────────────────────────────────────
export function inicializarModalUsuario() {
    /* ─── Referências ao DOM ─── */
    const backdrop = document.getElementById('modalUsuarioBackdrop');
    const btnFechar = document.getElementById('btnFecharModalUsuario');
    const btnCancelar = document.getElementById('btnCancelarModalUsuario');
    const btnSalvar = document.getElementById('btnSalvarUsuario');
    const form = document.getElementById('formNovoUsuario');
    const senhaInput = document.getElementById('usuarioSenha');
    const toggleSenha = document.getElementById('toggleSenhaUsuario');
    const olhoIcone = document.getElementById('olhoIconeUsuario');
    const telInput = document.getElementById('usuarioTelefone');
    const lojaSelect = document.getElementById('usuarioLoja');
    const feedbackEl = document.getElementById('modalUsuarioFeedback');

    /* Refs específicas para trocar entre modo criar/editar */
    const tituloEl = document.getElementById('modalUsuarioTitulo');
    const subtituloEl = document.querySelector('#modalUsuarioBackdrop .modal-subtitulo');
    const senhaFieldEl = document.getElementById('usuarioSenha')?.closest('.modal-campo');
    const emailInputEl = document.getElementById('usuarioEmail');

    if (!backdrop) return;

    /* Estado de edição */
    let modoEdicao = false;
    let docIdEdicao = null;

    // ─────────────────────────────────────────────
    // CARREGAR LOJAS NO SELECT
    // ─────────────────────────────────────────────
    async function carregarLojasNoSelect(lojaIdSelecionado = '') {
        try {
            const snap = await getDocs(query(collection(dbModal, 'lojas'), orderBy('criadoEm', 'asc')));
            lojaSelect.innerHTML = '<option value="">— Nenhuma —</option>';
            snap.forEach(d => {
                const opt = document.createElement('option');
                opt.value = d.id;
                opt.textContent = d.data().nome || d.id;
                if (d.id === lojaIdSelecionado) opt.selected = true;
                lojaSelect.appendChild(opt);
            });
            if (snap.empty) lojaSelect.innerHTML = '<option value="">Nenhuma loja cadastrada</option>';
        } catch (e) {
            lojaSelect.innerHTML = '<option value="">Erro ao carregar</option>';
        }
    }

    // ─────────────────────────────────────────────
    // ABRIR / FECHAR
    // ─────────────────────────────────────────────
    function abrirModal() {
        modoEdicao = false;
        docIdEdicao = null;
        tituloEl.textContent = 'Novo Usuário';
        subtituloEl.textContent = 'Preencha os dados de acesso do usuário';
        btnSalvar.querySelector('.btn-salvar-texto').textContent = 'Criar Usuário';
        /* Mostra campos de e-mail e senha normalmente */
        emailInputEl.disabled = false;
        if (senhaFieldEl) senhaFieldEl.style.display = '';
        carregarLojasNoSelect();
        backdrop.classList.add('modal-ativo');
        document.body.style.overflow = 'hidden';
        requestAnimationFrame(() => document.getElementById('usuarioNome')?.focus());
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

        tituloEl.textContent = 'Editar Usuário';
        subtituloEl.textContent = 'Atualize os dados do usuário';
        btnSalvar.querySelector('.btn-salvar-texto').textContent = 'Salvar Alterações';

        /* E-mail: desabilitado (exige re-auth para trocar no Auth) */
        emailInputEl.value = dados.email || '';
        emailInputEl.disabled = true;

        /* Oculta o campo de senha no modo edição */
        if (senhaFieldEl) senhaFieldEl.style.display = 'none';

        /* Preenche campos editáveis */
        document.getElementById('usuarioNome').value = dados.nome || '';
        document.getElementById('usuarioTelefone').value = dados.telefone || '';
        document.getElementById('usuarioPerfil').value = ({
            'Operador': 'operador', 'Gerente': 'gerente', 'Administrador': 'admin'
        }[dados.perfil] || 'operador');
        document.getElementById('usuarioStatus').value = ({
            'Ativo': 'ativo', 'Inativo': 'inativo'
        }[dados.status] || 'ativo');

        /* Carrega lojas com a atual pré-selecionada */
        carregarLojasNoSelect(dados.lojaId || '');

        backdrop.classList.add('modal-ativo');
        document.body.style.overflow = 'hidden';
        requestAnimationFrame(() => document.getElementById('usuarioNome')?.focus());
    }

    btnFechar.addEventListener('click', fecharModal);
    btnCancelar.addEventListener('click', fecharModal);
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) fecharModal(); });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && backdrop.classList.contains('modal-ativo')) fecharModal();
    });

    /* Expõe globalmente */
    window.abrirModalUsuario = abrirModal;
    window.preencherModalUsuario = abrirModoEdicao;

    // ─────────────────────────────────────────────
    // TOGGLE SENHA
    // ─────────────────────────────────────────────
    toggleSenha.addEventListener('click', () => {
        const visivel = senhaInput.type === 'text';
        senhaInput.type = visivel ? 'password' : 'text';
        olhoIcone.textContent = visivel ? 'visibility' : 'visibility_off';
    });

    // ─────────────────────────────────────────────
    // MÁSCARA DE TELEFONE
    // ─────────────────────────────────────────────
    telInput.addEventListener('input', () => {
        let n = telInput.value.replace(/\D/g, '').substring(0, 11);
        if (n.length === 0) telInput.value = '';
        else if (n.length <= 2) telInput.value = `(${n}`;
        else if (n.length <= 6) telInput.value = `(${n.slice(0, 2)}) ${n.slice(2)}`;
        else if (n.length <= 10) telInput.value = `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}`;
        else telInput.value = `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}`;
    });
    telInput.addEventListener('keydown', (e) => {
        const ok = ['Backspace', 'Delete', 'Tab', 'Escape', 'Enter', 'ArrowLeft', 'ArrowRight', 'Home', 'End'];
        if (!ok.includes(e.key) && !/^\d$/.test(e.key)) e.preventDefault();
    });

    // ─────────────────────────────────────────────
    // SUBMIT — CRIAR OU EDITAR
    // ─────────────────────────────────────────────
    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        const nome = document.getElementById('usuarioNome').value.trim();
        const email = emailInputEl.value.trim();
        const senha = senhaInput.value;
        const telefone = telInput.value.trim();
        const lojaId = lojaSelect.value;
        const perfilVal = document.getElementById('usuarioPerfil').value;
        const statusVal = document.getElementById('usuarioStatus').value;

        if (!nome || !email) {
            exibirFeedback('error', 'Preencha todos os campos obrigatórios.');
            return;
        }
        if (!modoEdicao && senha.length < 6) {
            exibirFeedback('error', 'A senha deve ter no mínimo 6 caracteres.');
            return;
        }

        btnSalvar.classList.add('salvando');
        btnSalvar.disabled = true;

        const perfilLabel = { operador: 'Operador', gerente: 'Gerente', admin: 'Administrador' }[perfilVal] || perfilVal;
        const statusLabel = { ativo: 'Ativo', inativo: 'Inativo' }[statusVal] || statusVal;

        try {
            if (modoEdicao) {
                /* ── Modo edição: atualiza só o documento Firestore ── */
                await updateDoc(doc(dbModal, 'usuarios', docIdEdicao), {
                    nome,
                    telefone: telefone || null,
                    lojaId: lojaId || null,
                    perfil: perfilLabel,
                    status: statusLabel,
                    atualizadoEm: serverTimestamp(),
                });
                exibirFeedback('success', `Usuário "${nome}" atualizado com sucesso!`);
            } else {
                /* ── Modo criação: cria Auth + Firestore ── */
                const credencial = await createUserWithEmailAndPassword(authModal, email, senha);
                await updateProfile(credencial.user, { displayName: nome });
                await addDoc(collection(dbModal, 'usuarios'), {
                    uid: credencial.user.uid,
                    nome, email,
                    telefone: telefone || null,
                    lojaId: lojaId || null,
                    perfil: perfilLabel,
                    status: statusLabel,
                    criadoEm: serverTimestamp(),
                });
                exibirFeedback('success', `Usuário "${nome}" criado com sucesso!`);
            }

            btnSalvar.classList.remove('salvando');
            btnSalvar.disabled = false;
            setTimeout(fecharModal, 1500);

        } catch (erro) {
            btnSalvar.classList.remove('salvando');
            btnSalvar.disabled = false;
            console.error('[Hortifrut] Erro ao salvar usuário:', erro);
            exibirFeedback('error', traduzirErro(erro.code));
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
        emailInputEl.disabled = false;
        if (senhaFieldEl) senhaFieldEl.style.display = '';
        if (senhaInput) senhaInput.type = 'password';
        if (olhoIcone) olhoIcone.textContent = 'visibility';
        form.querySelectorAll('.modal-input').forEach(el => el.classList.remove('input-erro'));
    }

    function traduzirErro(codigo) {
        return ({
            'auth/email-already-in-use': 'Este e-mail já está cadastrado.',
            'auth/invalid-email': 'E-mail inválido.',
            'auth/weak-password': 'Senha fraca. Use pelo menos 6 caracteres.',
            'auth/operation-not-allowed': 'Cadastro por e-mail não habilitado no Firebase.',
            'auth/network-request-failed': 'Erro de conexão.',
        }[codigo]) || `Erro (${codigo}). Tente novamente.`;
    }
}
