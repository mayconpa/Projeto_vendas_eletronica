/**
 * modal-loja.js — Hortifrut System
 *
 * Gerencia o ciclo de vida do modal de cadastro de nova loja:
 *  - Abrir / fechar o modal
 *  - Máscara de telefone em tempo real (sem bibliotecas externas)
 *  - Validação dos campos obrigatórios
 *  - Salvar nova loja na coleção "lojas" do Firebase Firestore
 *  - Exibição de feedback de sucesso / erro
 */

// ─────────────────────────────────────────────
// IMPORTAÇÕES — Firebase Firestore (mesma versão do SDK usado no projeto)
// ─────────────────────────────────────────────
import { getApp }
    from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-app.js';
import { getFirestore, collection, addDoc, serverTimestamp }
    from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js';

/*
 * Reutiliza o app Firebase já inicializado pelo script.js.
 * getApp() retorna a instância padrão sem criar uma nova,
 * evitando o erro "Firebase App named '[DEFAULT]' already exists".
 */
const db = getFirestore(getApp());

// ─────────────────────────────────────────────
// INICIALIZAÇÃO DO MODAL
// ─────────────────────────────────────────────

/**
 * Inicializa todos os comportamentos do modal de loja.
 * Chamada automaticamente após o HTML do modal ser injetado no DOM
 * (ver integração em lojas.html).
 */
export function inicializarModalLoja() {
    /* ─── Referências ao DOM ─── */
    const backdrop = document.getElementById('modalLojaBackdrop');
    const btnFechar = document.getElementById('btnFecharModalLoja');
    const btnCancelar = document.getElementById('btnCancelarModalLoja');
    const btnSalvar = document.getElementById('btnSalvarLoja'); /* botão Salvar (controla spinner) */
    const form = document.getElementById('formNovaLoja');
    const telInput = document.getElementById('lojaTelefone');
    const feedbackEl = document.getElementById('modalLojaFeedback');

    // Segurança: se o modal ainda não foi injetado no DOM, sai silenciosamente
    if (!backdrop) return;

    // ─────────────────────────────────────────────
    // ABRIR / FECHAR MODAL
    // ─────────────────────────────────────────────

    /** Abre o modal: exibe o backdrop e bloqueia scroll da página */
    function abrirModal() {
        backdrop.classList.add('modal-ativo');
        document.body.style.overflow = 'hidden';
        // Foca no primeiro campo para acessibilidade
        requestAnimationFrame(() => {
            document.getElementById('lojaNome')?.focus();
        });
    }

    /** Fecha o modal: oculta o backdrop, limpa o formulário e restaura o scroll */
    function fecharModal() {
        backdrop.classList.remove('modal-ativo');
        document.body.style.overflow = '';
        limparFormulario();
    }

    /* Fecha ao clicar no botão × */
    btnFechar.addEventListener('click', fecharModal);

    /* Fecha ao clicar no botão Cancelar */
    btnCancelar.addEventListener('click', fecharModal);

    /* Fecha ao clicar no backdrop (fora da caixa do modal) */
    backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) fecharModal();
    });

    /* Fecha ao pressionar ESC */
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && backdrop.classList.contains('modal-ativo')) {
            fecharModal();
        }
    });

    /* Expõe a função abrirModal globalmente para que o botão
     * "Nova Loja" em lojas.html possa chamá-la */
    window.abrirModalLoja = abrirModal;

    // ─────────────────────────────────────────────
    // MÁSCARA DE TELEFONE
    // ─────────────────────────────────────────────

    /**
     * Aplica máscara de telefone brasileiro em tempo real:
     *  - Fixo:   (00) 0000-0000   → 14 chars
     *  - Celular: (00) 00000-0000  → 15 chars
     * A máscara detecta automaticamente se é fixo ou celular
     * com base no 5º dígito.
     */
    telInput.addEventListener('input', () => {
        /* Remove tudo que não for dígito */
        let numeros = telInput.value.replace(/\D/g, '');

        /* Limita a 11 dígitos (DDD + 9 dígitos) */
        numeros = numeros.substring(0, 11);

        let mascara = '';
        if (numeros.length === 0) {
            mascara = '';
        } else if (numeros.length <= 2) {
            /* Apenas DDD: (XX */
            mascara = `(${numeros}`;
        } else if (numeros.length <= 6) {
            /* (XX) XXXXX */
            mascara = `(${numeros.substring(0, 2)}) ${numeros.substring(2)}`;
        } else if (numeros.length <= 10) {
            /* Telefone fixo: (XX) XXXX-XXXX */
            mascara = `(${numeros.substring(0, 2)}) ${numeros.substring(2, 6)}-${numeros.substring(6)}`;
        } else {
            /* Celular: (XX) XXXXX-XXXX */
            mascara = `(${numeros.substring(0, 2)}) ${numeros.substring(2, 7)}-${numeros.substring(7)}`;
        }

        telInput.value = mascara;
    });

    /* Garante que apenas dígitos sejam digitados via teclado */
    telInput.addEventListener('keydown', (e) => {
        const teclaPermitida = [
            'Backspace', 'Delete', 'Tab', 'Escape', 'Enter',
            'ArrowLeft', 'ArrowRight', 'Home', 'End',
        ];
        if (teclaPermitida.includes(e.key)) return;
        if (!/^\d$/.test(e.key)) e.preventDefault();
    });

    // ─────────────────────────────────────────────
    // VALIDAÇÃO E ENVIO DO FORMULÁRIO
    // ─────────────────────────────────────────────

    form.addEventListener('submit', async (e) => {
        e.preventDefault(); // impede reload da página

        /* Coleta os valores dos campos */
        const nome = document.getElementById('lojaNome').value.trim();
        const endereco = document.getElementById('lojaEndereco').value.trim();
        const telefone = telInput.value.trim();
        const dias = document.getElementById('lojaDias').value;
        const abertura = document.getElementById('lojaAbertura').value;
        const fechamento = document.getElementById('lojaFechamento').value;
        /* Coleta o status selecionado no select */
        const status = document.getElementById('lojaStatus').value;

        /* ── Validação básica ── */
        if (!nome || !endereco || !telefone || !abertura || !fechamento) {
            exibirFeedback('error', 'Preencha todos os campos obrigatórios.');
            return;
        }

        /* Valida se o telefone tem ao menos 14 caracteres (formato mínimo) */
        const digitosTel = telefone.replace(/\D/g, '');
        if (digitosTel.length < 10) {
            exibirFeedback('error', 'Telefone inválido. Informe DDD + número.');
            return;
        }

        /* Valida se o horário de fechamento é posterior ao de abertura */
        if (abertura >= fechamento) {
            exibirFeedback('error', 'O horário de fechamento deve ser após a abertura.');
            return;
        }

        /* Monta o objeto com os dados da nova loja */
        const dadosLoja = {
            nome,
            endereco,
            telefone,
            horario: `${dias}: ${formatarHora(abertura)} às ${formatarHora(fechamento)}`,
            /* Mapeia o value do select para um label legível */
            status: { ativa: 'Ativa', inativa: 'Inativa', reforma: 'Em reforma' }[status] || status,
            criadoEm: new Date().toLocaleDateString('pt-BR'),
        };

        /* ─────────────────────────
         * SALVAR NO FIRESTORE
         * Coleção: "lojas"
         * Campos: nome, endereco, telefone, horarioDeFuncionamento, status
         * ───────────────────────── */

        /* Ativa o spinner circular no botão e bloqueia novo envio */
        btnSalvar.classList.add('salvando');
        btnSalvar.disabled = true;

        try {
            await addDoc(collection(db, 'lojas'), {
                nome,
                endereco,
                telefone,
                horarioDeFuncionamento: `${dias}: ${formatarHora(abertura)} às ${formatarHora(fechamento)}`,
                status: { ativa: 'Ativa', inativa: 'Inativa', reforma: 'Em reforma' }[status] || status,
                criadoEm: serverTimestamp(),
            });

            /* Remove o spinner e exibe feedback de sucesso */
            btnSalvar.classList.remove('salvando');
            btnSalvar.disabled = false;
            exibirFeedback('success', `Loja "${nome}" cadastrada com sucesso!`);

            /* Fecha o modal após 1.5s */
            setTimeout(fecharModal, 1500);

        } catch (erroFirestore) {
            /* Remove o spinner e exibe feedback de erro */
            btnSalvar.classList.remove('salvando');
            btnSalvar.disabled = false;
            console.error('[Hortifrut] Erro ao salvar loja no Firestore:', erroFirestore);
            exibirFeedback('error', 'Erro ao salvar. Verifique sua conexão e tente novamente.');
        }
    });

    // ─────────────────────────────────────────────
    // FUNÇÕES AUXILIARES
    // ─────────────────────────────────────────────

    /**
     * Exibe feedback visual de erro ou sucesso no rodapé do formulário.
     * @param {'error'|'success'} tipo - Tipo de feedback
     * @param {string} mensagem - Texto a exibir
     */
    function exibirFeedback(tipo, mensagem) {
        feedbackEl.className = `modal-feedback modal-feedback--${tipo}`;
        feedbackEl.textContent = tipo === 'error' ? `⚠ ${mensagem}` : `✓ ${mensagem}`;

        /* Limpa após 4 segundos (exceto sucesso, que fecha o modal) */
        if (tipo === 'error') {
            setTimeout(() => {
                feedbackEl.className = 'modal-feedback';
                feedbackEl.textContent = '';
            }, 4000);
        }
    }

    /**
     * Converte "HH:MM" (value do <input type="time">) para "HHh".
     * Ex: "07:00" → "07h" | "19:30" → "19h30"
     * @param {string} hora - Valor no formato 24h (HH:MM)
     * @returns {string} Hora formatada em estilo brasileiro
     */
    function formatarHora(hora) {
        const [h, m] = hora.split(':');
        return m === '00' ? `${h}h` : `${h}h${m}`;
    }

    /** Limpa todos os campos e feedbacks do formulário */
    function limparFormulario() {
        form.reset();
        feedbackEl.className = 'modal-feedback';
        feedbackEl.textContent = '';
        /* Remove classes de erro dos inputs */
        form.querySelectorAll('.modal-input').forEach(el => {
            el.classList.remove('input-erro');
        });
    }
}
