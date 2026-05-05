/**
 * login.js — Hortifrut System · Autenticação Firebase
 *
 * Responsabilidades:
 *  1. Inicializar o Firebase com as credenciais do projeto
 *  2. Autenticar o usuário via signInWithEmailAndPassword
 *  3. Redirecionar para ../index.html após login bem-sucedido
 *  4. Exibir mensagem de erro amigável caso a autenticação falhe
 *  5. Verificar se já existe sessão ativa (onAuthStateChanged)
 *     e redirecionar direto sem exigir login novamente
 *
 * IMPORTANTE: Preencha firebaseConfig com as credenciais do seu
 * projeto Firebase antes de usar. Acesse console.firebase.google.com
 * → Configurações do projeto → Seus aplicativos → Config.
 */

// ─────────────────────────────────────────────────────────
// IMPORTAÇÕES DO FIREBASE SDK (via CDN ESM)
// ─────────────────────────────────────────────────────────
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-app.js';
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut }
    from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js';
import { getFirestore, collection, query, where, getDocs }
    from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js';

// ─────────────────────────────────────────────────────────
// CONFIGURAÇÃO DO FIREBASE
// ─────────────────────────────────────────────────────────
/**
 * Substitua os valores abaixo pelas credenciais do seu projeto Firebase.
 * Nunca exponha chaves sensíveis em repositórios públicos.
 */
const firebaseConfig = {
    apiKey: "AIzaSyAWb0kv_PbwDnWlainkb_jped7mCGC_Rb8",
    authDomain: "sistema-de-vendas-4d9e2.firebaseapp.com",
    projectId: "sistema-de-vendas-4d9e2",
    storageBucket: "sistema-de-vendas-4d9e2.firebasestorage.app",
    messagingSenderId: "893749701737",
    appId: "1:893749701737:web:f8758d9297f253edf286f8"
};
// ─────────────────────────────────────────────────────────
// INICIALIZAÇÃO DO APP FIREBASE
// ─────────────────────────────────────────────────────────
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// ─────────────────────────────────────────────────────────
// REFERÊNCIAS AO DOM
// ─────────────────────────────────────────────────────────
const loginForm = document.getElementById('loginForm');
const emailInput = document.getElementById('emailInput');
const senhaInput = document.getElementById('senhaInput');
const erroMsg = document.getElementById('erroMsg');
const btnEntrar = document.getElementById('btnEntrar');
const toggleSenha = document.getElementById('toggleSenha');
const olhoIcone = document.getElementById('olhoIcone');

// ─────────────────────────────────────────────────────────
// VERIFICAR SESSÃO ATIVA (onAuthStateChanged)
// ─────────────────────────────────────────────────────────
/**
 * Se o usuário já estiver autenticado (sessão persistida pelo Firebase),
 * redireciona automaticamente para o sistema principal sem exibir o login.
 * Isso evita que o usuário precise fazer login toda vez que abri a aba.
 */
onAuthStateChanged(auth, async (usuario) => {
    if (usuario) {
        /* Verifica status ANTES de redirecionar */
        const ativo = await verificarStatusUsuario(usuario.uid);
        if (ativo) {
            window.location.href = '../index.html';
        } else {
            /* Conta inativa: encerra sessão e exibe aviso */
            await signOut(auth);
            exibirErro('Sua conta está inativa. Entre em contato com o administrador.');
        }
    }
    // Se não há usuário, permanece na tela de login
});

// ─────────────────────────────────────────────────────────
// TOGGLE: MOSTRAR / OCULTAR SENHA
// ─────────────────────────────────────────────────────────
/**
 * Alterna o type do input de senha entre "password" e "text"
 * e atualiza o ícone do botão de olho.
 */
toggleSenha.addEventListener('click', () => {
    const senhaVisivel = senhaInput.type === 'text';
    senhaInput.type = senhaVisivel ? 'password' : 'text';
    olhoIcone.textContent = senhaVisivel ? 'visibility' : 'visibility_off';
});

// ─────────────────────────────────────────────────────────
// SUBMIT DO FORMULÁRIO — AUTENTICAÇÃO
// ─────────────────────────────────────────────────────────
loginForm.addEventListener('submit', async (evento) => {
    // Previne o comportamento padrão de recarregar a página
    evento.preventDefault();

    // Lê os valores dos campos
    const email = emailInput.value.trim();
    const senha = senhaInput.value;

    // Validação básica no front-end antes de acionar o Firebase
    if (!email || !senha) {
        exibirErro('Preencha o e-mail e a senha para continuar.');
        return;
    }

    // Inicia o estado de carregamento (desabilita o botão e mostra spinner)
    iniciarCarregamento();

    try {
        // ── Autentica o usuário no Firebase Authentication ──
        const credencial = await signInWithEmailAndPassword(auth, email, senha);

        // ── Verifica se o usuário está ativo no Firestore ──
        const ativo = await verificarStatusUsuario(credencial.user.uid);
        if (!ativo) {
            /* Inativo: encerra a sessão recém-criada e bloqueia o acesso */
            await signOut(auth);
            finalizarCarregamento();
            exibirErro('Sua conta está inativa. Entre em contato com o administrador.');
            emailInput.classList.add('input-erro');
            senhaInput.classList.add('input-erro');
            return;
        }

        /* Ativo: redireciona para o sistema */
        window.location.href = '../index.html';

    } catch (erro) {
        // Falha na autenticação: exibe mensagem amigável
        finalizarCarregamento();
        exibirErro(traduzirErroFirebase(erro.code));

        // Marca os campos com borda de erro para feedback visual
        emailInput.classList.add('input-erro');
        senhaInput.classList.add('input-erro');

        // Remove o estado de erro ao usuário começar a redigitar
        [emailInput, senhaInput].forEach(campo => {
            campo.addEventListener('input', () => {
                campo.classList.remove('input-erro');
                ocultarErro();
            }, { once: true }); // {once: true} remove o listener após o primeiro disparo
        });
    }
});

// ─────────────────────────────────────────────────────────
// VERIFICAÇÃO DE STATUS NO FIRESTORE
// ─────────────────────────────────────────────────────────

/**
 * Consulta a coleção "usuarios" do Firestore pelo uid do Auth.
 * Retorna true se o usuário estiver Ativo (ou não encontrado no Firestore,
 * para não bloquear contas criadas fora do sistema).
 * Retorna false se o status for exatamente "Inativo".
 *
 * @param {string} uid - UID do Firebase Authentication
 * @returns {Promise<boolean>}
 */
async function verificarStatusUsuario(uid) {
    try {
        const q = query(collection(db, 'usuarios'), where('uid', '==', uid));
        const snap = await getDocs(q);

        if (snap.empty) {
            /* Usuário não encontrado na coleção: permite acesso
               (ex: conta de admin criada direto no Console Firebase) */
            return true;
        }

        const dados = snap.docs[0].data();
        const status = (dados.status || '').trim();

        /* Bloqueia apenas status explicitamente "Inativo" */
        return status !== 'Inativo';

    } catch (erro) {
        console.error('[Hortifrut] Erro ao verificar status do usuário:', erro);
        /* Em caso de erro de rede/Firestore, permite o acesso para não bloquear */
        return true;
    }
}

// ─────────────────────────────────────────────────────────
// FUNÇÕES AUXILIARES
// ─────────────────────────────────────────────────────────

/**
 * Exibe a mensagem de erro na tela.
 * @param {string} mensagem - Texto do erro a exibir
 */
function exibirErro(mensagem) {
    erroMsg.textContent = '⚠ ' + mensagem;
    erroMsg.classList.add('visivel');
}

/** Oculta a mensagem de erro */
function ocultarErro() {
    erroMsg.classList.remove('visivel');
    erroMsg.textContent = '';
}

/** Entra no estado de carregamento: desabilita botão e mostra spinner */
function iniciarCarregamento() {
    btnEntrar.disabled = true;
    btnEntrar.classList.add('carregando');
    ocultarErro();
}

/** Sai do estado de carregamento: reabilita botão e esconde spinner */
function finalizarCarregamento() {
    btnEntrar.disabled = false;
    btnEntrar.classList.remove('carregando');
}

/**
 * Converte os códigos de erro do Firebase em mensagens amigáveis em português.
 * Documentação dos códigos: https://firebase.google.com/docs/auth/admin/errors
 * @param {string} codigo - Código de erro do Firebase (ex: 'auth/wrong-password')
 * @returns {string} Mensagem legível pelo usuário
 */
function traduzirErroFirebase(codigo) {
    const erros = {
        'auth/invalid-email': 'O e-mail informado é inválido.',
        'auth/user-not-found': 'Nenhuma conta encontrada com este e-mail.',
        'auth/wrong-password': 'Senha incorreta. Tente novamente.',
        'auth/invalid-credential': 'E-mail ou senha inválidos.',
        'auth/user-disabled': 'Esta conta foi desativada. Contate o suporte.',
        'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
        'auth/network-request-failed': 'Erro de conexão. Verifique sua internet.',
        'auth/operation-not-allowed': 'Login por e-mail não está habilitado no Firebase.',
    };

    // Retorna a mensagem mapeada ou uma mensagem genérica
    return erros[codigo] || `Erro ao realizar login (${codigo}). Tente novamente.`;
}
