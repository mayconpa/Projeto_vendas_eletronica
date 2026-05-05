/**
 * script.js — Hortifrut System
 * SPA (Single Page Application) com navegação via fetch()
 * Carrega páginas HTML externas dinamicamente sem recarregar o browser.
 *
 * AUTENTICAÇÃO: usa Firebase Authentication para proteger o acesso.
 * Se não houver usuário autenticado, redireciona para login/login.html.
 */

// ─────────────────────────────────────────────
// IMPORTAÇÕES FIREBASE (SDK modular via CDN)
// ─────────────────────────────────────────────
import { initializeApp }
  from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-app.js';
import { getAuth, onAuthStateChanged, signOut }
  from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js';
/* Firestore: usado para carregar a lista de lojas e usuários em tempo real */
import { getFirestore, collection, onSnapshot, query, orderBy, getDocs, getDoc, doc, where, addDoc, updateDoc, serverTimestamp }
  from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js';

// ─────────────────────────────────────────────
// CONFIGURAÇÃO FIREBASE
// ─────────────────────────────────────────────
/**
 * Mesmas credenciais usadas em login/login.js.
 * Ambos os arquivos devem ter a MESMA configuração para compartilhar a sessão.
 */
const firebaseConfig = {
  apiKey: "AIzaSyAWb0kv_PbwDnWlainkb_jped7mCGC_Rb8",
  authDomain: "sistema-de-vendas-4d9e2.firebaseapp.com",
  projectId: "sistema-de-vendas-4d9e2",
  storageBucket: "sistema-de-vendas-4d9e2.firebasestorage.app",
  messagingSenderId: "893749701737",
  appId: "1:893749701737:web:f8758d9297f253edf286f8"
};

// Inicializa o Firebase (somente uma instância por página)
const firebaseApp = initializeApp(firebaseConfig);
const auth = getAuth(firebaseApp);
const db = getFirestore(firebaseApp); // instância Firestore compartilhada

// ─────────────────────────────────────────────
// PROTEÇÃO DE ROTA (onAuthStateChanged)
// ─────────────────────────────────────────────
/**
 * onAuthStateChanged é chamado automaticamente:
 *  - na carga inicial da página (verifica sessão existente)
 *  - sempre que o estado de autenticação mudar (login / logout)
 *
 * Se não houver usuário autenticado → redireciona para login.
 * Se houver → inicializa a aplicação SPA.
 */
onAuthStateChanged(auth, (usuario) => {
  if (!usuario) {
    // Sem autenticação: redireciona para a tela de login
    window.location.href = 'login/login.html';
    return;
  }

  /*
   * Usuário autenticado:
   * Preenche os dados do perfil na sidebar e inicializa a SPA.
   * Usamos o email do Firebase como identificação do usuário.
   */
  preencherPerfilUsuario(usuario);
  inicializar();
});


// ─────────────────────────────────────────────
// MAPEAMENTO DE PÁGINAS
// ─────────────────────────────────────────────
/** Mapeia o identificador da página para o arquivo HTML e o título exibido */
const PAGINAS = {
  dashboard: { arquivo: 'pages/dashboard.html', titulo: 'Dashboard' },
  produtos: { arquivo: 'pages/produtos.html', titulo: 'Produtos' },
  estoque: { arquivo: 'pages/estoque.html', titulo: 'Estoque' },
  categorias: { arquivo: 'pages/categorias.html', titulo: 'Categorias' },
  romaneio: { arquivo: 'pages/romaneio.html', titulo: 'Romaneio' },
  vendas: { arquivo: 'pages/vendas.html', titulo: 'Vendas' },
  orcamento: { arquivo: 'pages/orcamento.html', titulo: 'Orçamento' },
  pedidos: { arquivo: 'pages/pedidos.html', titulo: 'Pedidos' },
  lojas: { arquivo: 'pages/lojas.html', titulo: 'Lojas' },
  usuarios: { arquivo: 'pages/usuarios.html', titulo: 'Usuários' },
  clientes: { arquivo: 'pages/clientes.html', titulo: 'Clientes' },
  configuracoes: { arquivo: 'pages/configuracoes.html', titulo: 'Configurações' },
  marketing: { arquivo: 'pages/marketing.html', titulo: 'Marketing' },
};

// ─────────────────────────────────────────────
// REFERÊNCIAS AO DOM
// ─────────────────────────────────────────────
const contentArea = document.getElementById('contentArea');
const pageTitle = document.getElementById('pageTitle');
const loadingSpinner = document.getElementById('loadingSpinner');
const currentDateEl = document.getElementById('currentDate');
const sidebar = document.getElementById('sidebar');
const hamburgerBtn = document.getElementById('hamburgerBtn');
const sidebarOverlay = document.getElementById('sidebarOverlay');

/* Elementos do campo de busca na topbar */
const topbarSearch = document.getElementById('topbarSearch');
const searchInput = document.getElementById('searchInput');
const btnClearSearch = document.getElementById('btnClearSearch');

if (btnClearSearch && searchInput) {
  btnClearSearch.addEventListener('click', () => {
    searchInput.value = '';
    btnClearSearch.style.display = 'none';
    searchInput.focus();
    filtrarProdutos();
  });
}

// ─────────────────────────────────────────────
// DATA ATUAL NO TOPBAR
// ─────────────────────────────────────────────
/** Exibe a data atual formatada no cabeçalho */
function exibirDataAtual() {
  const agora = new Date();
  const opcoes = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
  currentDateEl.textContent = agora.toLocaleDateString('pt-BR', opcoes);
}

// ─────────────────────────────────────────────
// FUNÇÃO PRINCIPAL: carregarPagina(pagina)
// ─────────────────────────────────────────────
/**
 * Carrega o conteúdo de uma página HTML externa via fetch()
 * e injeta dentro do #contentArea, sem recarregar o documento.
 *
 * @param {string} pagina - Identificador da página (ex: 'dashboard')
 */
let paginaAtual = null;

async function carregarPagina(pagina) {
  // Evita carregar a mesma página novamente (previne loop clique + hashchange)
  if (pagina === paginaAtual) return;
  paginaAtual = pagina;

  // Valida se a página existe no mapeamento
  const config = PAGINAS[pagina];
  if (!config) {
    exibirErro(`Página "${pagina}" não encontrada.`);
    return;
  }

  // Mostra o spinner de carregamento
  mostrarSpinner();

  try {
    // Faz a requisição ao arquivo HTML externo
    const resposta = await fetch(config.arquivo);

    // Verifica se a resposta foi bem-sucedida
    if (!resposta.ok) {
      throw new Error(`Erro HTTP ${resposta.status} ao carregar "${config.arquivo}"`);
    }

    // Lê o texto HTML da resposta
    const html = await resposta.text();

    // Injeta o conteúdo na área principal com animação
    contentArea.innerHTML = html;

    // Ativa animação de entrada
    contentArea.style.animation = 'none';
    requestAnimationFrame(() => {
      contentArea.style.animation = '';
    });

    // Atualiza o título da página no topbar
    pageTitle.textContent = config.titulo;

    // Atualiza o link ativo no menu lateral
    atualizarMenuAtivo(pagina);

    // Exibe o campo de busca somente nas páginas de Produtos, Estoque, Orçamentos, Vendas e Pedidos;
    if (pagina === 'produtos' || pagina === 'estoque' || pagina === 'orcamento' || pagina === 'vendas' || pagina === 'pedidos') {
      mostrarBusca();
    } else {
      ocultarBusca();
    }

    if (pagina === 'produtos') {
      carregarModalProduto();
      carregarModalExcluir(); // Reutiliza o modal de excluir
      carregarProdutosDoFirestore();
    }

    /*
     * Hook de componentes por página:
     * Após carregar a página de Lojas, inicializa o modal de cadastro
     * e carrega a lista de lojas do Firestore em tempo real.
     * Necessário pois scripts inline em innerHTML não executam no browser.
     */
    if (pagina === 'lojas') {
      carregarModalLoja();
      carregarLojasDoFirestore();
    }

    /* Hook da página Usuários */
    if (pagina === 'usuarios') {
      carregarModalUsuario();
      carregarModalExcluir();
      carregarUsuariosDoFirestore();
    }

    /* Hook da página Clientes */
    if (pagina === 'clientes') {
      carregarModalCliente();
      carregarModalExcluir(); // Reutiliza modal genérico para excluir
      carregarClientesDoFirestore();
    }

    /* Hook da página Categorias */
    if (pagina === 'categorias') {
      carregarModalCategoria();
      carregarModalExcluir();
      recalcularContagemCategorias(); // Sincroniza contadores ao entrar
      carregarCategoriasDoFirestore();
    }

    /* Hook da página Vendas */
    if (pagina === 'vendas') {
      carregarModalVisualizarVenda();
      carregarModalOpcoesImpressao();
      carregarVendasDoFirestore();
    }

    /* Hook da página Pedidos */
    if (pagina === 'pedidos') {
      carregarPedidosDoFirestore();
    }

    /* Hook do Dashboard */
    if (pagina === 'dashboard') {
      carregarDashboardDoFirestore();
    }

    /* Hook de Orçamentos */
    if (pagina === 'orcamento') {
      carregarModalVisualizarOrcamento();
      carregarModalOpcoesImpressao();
      carregarOrcamentosDoFirestore();
    }

    /* Hook de Estoque */
    if (pagina === 'estoque') {
      carregarEstoqueDoFirestore();
      carregarModalMovimentacao();
      carregarModalHistoricoEstoque();
      carregarModalEstoqueMinimo();
    }

    /*
     * Hook da página Configurações:
     * Importa dinamicamente o módulo pages/configuracoes.js e
     * chama inicializarConfiguracoes(), que popula o select de lojas
     * e gerencia a leitura/escrita na coleção "configuracoes" do Firestore.
     * Padrão idêntico ao usado pelos outros modais do sistema.
     */
    if (pagina === 'configuracoes') {
      carregarConfiguracoes();
    }

    /* Hook da página Marketing */
    if (pagina === 'marketing') {
      carregarMarketing();
    }

    // Atualiza o hash da URL (permite uso do botão Voltar do browser)
    window.location.hash = pagina;

  } catch (erro) {
    // Tratamento de erro: arquivo não encontrado ou falha de rede
    console.error('[Hortifrut] Falha ao carregar página:', erro);
    exibirErro(`Não foi possível carregar a página "<strong>${config.titulo}</strong>".<br>Verifique se o servidor local está rodando.`);
  }
}

// ─────────────────────────────────────────────
// FUNÇÕES AUXILIARES
// ─────────────────────────────────────────────

/** Mostra o spinner de carregamento dentro do contentArea */
function mostrarSpinner() {
  contentArea.innerHTML = `
    <div class="loading-spinner">
      <div class="spinner"></div>
      <p>Carregando...</p>
    </div>
  `;
}

/**
 * Exibe uma mensagem de erro estilizada dentro do contentArea
 * @param {string} mensagem - Mensagem HTML de erro
 */
function exibirErro(mensagem) {
  contentArea.innerHTML = `
    <div class="error-message">
      <span class="material-symbols-rounded">error</span>
      <h2>Ops! Algo deu errado</h2>
      <p>${mensagem}</p>
    </div>
  `;
}

/**
 * Atualiza a classe "active" nos links do menu lateral
 * @param {string} paginaAtiva - Identificador da página ativa
 */
function atualizarMenuAtivo(paginaAtiva) {
  // Remove "active" de todos os links
  document.querySelectorAll('.nav-link').forEach(link => {
    link.classList.remove('active');
  });

  // Adiciona "active" ao link correspondente
  const linkAtivo = document.getElementById(`link-${paginaAtiva}`);
  if (linkAtivo) {
    linkAtivo.classList.add('active');
  }
}

// ─────────────────────────────────────────────
// FIRESTORE: LISTA DE LOJAS EM TEMPO REAL
// ─────────────────────────────────────────────

/**
 * Subscreve a coleção "lojas" do Firestore com onSnapshot.
 * Cada vez que um documento for adicionado, editado ou removido,
 * a grade de cards é re-renderizada automaticamente.
 *
 * Mantém o mesmo layout visual dos cards originais (store-card).
 */
let unsubscribeLojas = null; // referência para cancelar o listener ao sair da página

function carregarLojasDoFirestore() {
  const grid = document.getElementById('storesGrid');
  if (!grid) return;

  /*
   * Cancela o listener anterior se o usuário navegar para outra página
   * e voltar para Lojas, evitando listeners duplicados.
   */
  if (unsubscribeLojas) {
    unsubscribeLojas();
    unsubscribeLojas = null;
  }

  /* Ordena pelo campo criadoEm para exibir as mais recentes por último */
  const q = query(collection(db, 'lojas'), orderBy('criadoEm', 'asc'));

  /*
   * onSnapshot: listener em tempo real.
   * Atualiza o grid sempre que o Firestore emitir uma mudança.
   */
  unsubscribeLojas = onSnapshot(q, (snapshot) => {
    /* Remove o spinner de carregamento */
    grid.innerHTML = '';

    if (snapshot.empty) {
      /* Estado vazio: nenhuma loja cadastrada ainda */
      grid.innerHTML = `
        <div class="stores-empty">
          <span class="material-symbols-rounded">storefront</span>
          <p>Nenhuma loja cadastrada ainda.</p>
          <p>Clique em <strong>Nova Loja</strong> para começar.</p>
        </div>`;
      return;
    }

    /* Renderiza um card para cada documento da coleção */
    snapshot.forEach(doc => {
      const loja = doc.data();
      grid.appendChild(criarCardLoja(doc.id, loja));
    });

  }, (erro) => {
    /* Erro de permissão ou conexão */
    console.error('[Hortifrut] Erro ao carregar lojas:', erro);
    grid.innerHTML = `
      <div class="stores-empty">
        <span class="material-symbols-rounded">error</span>
        <p>Erro ao carregar lojas. Verifique sua conexão.</p>
      </div>`;
  });
}

/**
 * Cria e retorna um elemento DOM com o card de uma loja,
 * mantendo exatamente o mesmo layout visual original.
 * @param {string} id - ID do documento Firestore
 * @param {object} loja - Dados do documento: nome, endereco, telefone, horarioDeFuncionamento, status
 * @returns {HTMLElement} Elemento .store-card pronto para inserir no grid
 */
function criarCardLoja(id, loja) {
  /* Mapeia o status para a classe de badge correta */
  const badgeMap = {
    'Ativa': 'badge-green',
    'Inativa': 'badge-red',
    'Em reforma': 'badge-amber',
  };
  const badgeClass = badgeMap[loja.status] || 'badge-green';

  /* Cria o elemento card */
  const card = document.createElement('div');
  card.className = 'store-card';
  card.dataset.id = id; // armazena o ID do Firestore para uso futuro (editar/excluir)

  card.innerHTML = `
    <!-- Cabeçalho do card: ícone + nome + cidade -->
    <div class="store-header">
      <div class="store-icon">🏪</div>
      <div>
        <div class="store-name">${escaparHtml(loja.nome || '—')}</div>
        <div class="store-city">${escaparHtml(loja.endereco || '—')}</div>
      </div>
    </div>

    <!-- Detalhes: endereço, telefone, horário -->
    <div style="display:flex;flex-direction:column;gap:8px;">
      <div class="store-detail">
        <span class="material-symbols-rounded">location_on</span>
        ${escaparHtml(loja.endereco || '—')}
      </div>
      <div class="store-detail">
        <span class="material-symbols-rounded">phone</span>
        ${escaparHtml(loja.telefone || '—')}
      </div>
      <div class="store-detail">
        <span class="material-symbols-rounded">schedule</span>
        ${escaparHtml(loja.horarioDeFuncionamento || '—')}
      </div>
    </div>

    <!-- Stats: status -->
    <div class="store-stats">
      <div class="store-stat">
        <span class="store-stat-label">Status</span>
        <span class="badge ${badgeClass}" style="margin-top:4px">
          ${escaparHtml(loja.status || '—')}
        </span>
      </div>
    </div>`;

  return card;
}

/**
 * Escapa caracteres HTML especiais para evitar XSS ao inserir
 * dados do Firestore diretamente no innerHTML.
 * @param {string} texto - Texto bruto
 * @returns {string} Texto com caracteres perigosos escapados
 */
function escaparHtml(texto) {
  return String(texto)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}



/**
 * Subscreve a coleção "usuarios" do Firestore com onSnapshot.
 * Atualiza a tabela automaticamente a cada mudança (add/edit/remove).
 */
let unsubscribeUsuarios = null;

async function carregarUsuariosDoFirestore() {
  const tbody = document.getElementById('usersTableBody');
  if (!tbody) return;

  /* Cancela listener anterior */
  if (unsubscribeUsuarios) {
    unsubscribeUsuarios();
    unsubscribeUsuarios = null;
  }

  /*
   * Pré-busca todas as lojas para montar um mapa {id → nome}.
   * Evita fazer um getDoc por usuário ao renderizar a tabela.
   */
  let lojasMap = new Map();
  try {
    const lojasSnap = await getDocs(collection(db, 'lojas'));
    lojasSnap.forEach(d => lojasMap.set(d.id, d.data().nome || d.id));
  } catch (e) {
    console.warn('[Hortifrut] Não foi possível buscar lojas:', e);
  }

  const q = query(collection(db, 'usuarios'), orderBy('criadoEm', 'asc'));

  unsubscribeUsuarios = onSnapshot(q, (snapshot) => {
    tbody.innerHTML = '';

    if (snapshot.empty) {
      tbody.innerHTML = `
        <tr><td colspan="7" class="users-empty-row">
          <span class="material-symbols-rounded">group_off</span>
          Nenhum usuário cadastrado.
          Clique em <strong>Novo Usuário</strong> para começar.
        </td></tr>`;
      return;
    }

    snapshot.forEach(doc => {
      tbody.appendChild(criarLinhaUsuario(doc.id, doc.data(), lojasMap));
    });

  }, (erro) => {
    console.error('[Hortifrut] Erro ao carregar usuários:', erro);
    tbody.innerHTML = `<tr><td colspan="7" class="users-empty-row">
      <span class="material-symbols-rounded">error</span>
      Erro ao carregar usuários. Verifique sua conexão.
    </td></tr>`;
  });
}

/**
 * Cria e retorna um <tr> com os dados de um usuário.
 * @param {string} id       - ID do documento Firestore
 * @param {object} usuario  - Campos: nome, email, perfil, status, criadoEm, lojaId
 * @param {Map}    lojasMap - Mapa {lojaId → nomeLoja} para lookup sem join
 */
function criarLinhaUsuario(id, usuario, lojasMap = new Map()) {
  /* Badge de status */
  const badgeStatus = { 'Ativo': 'badge-green', 'Inativo': 'badge-red' }[usuario.status] || 'badge-green';

  /* Badge de perfil */
  const badgePerfil = {
    'Administrador': 'badge-blue',
    'Gerente': 'badge-amber',
    'Operador': 'badge-gray',
  }[usuario.perfil] || 'badge-gray';

  /* Data formatada */
  const dataCriacao = usuario.criadoEm?.toDate
    ? usuario.criadoEm.toDate().toLocaleDateString('pt-BR') : '—';

  /* Nome da loja via mapa (sem requisição extra) */
  const lojaNome = usuario.lojaId ? (lojasMap.get(usuario.lojaId) || usuario.lojaId) : '—';

  /* Avatar */
  const nomeEsc = escaparHtml(usuario.nome || '?');
  const avatarUrl = `https://ui-avatars.com/api/?name=${encodeURIComponent(usuario.nome || '?')}&background=3d8b37&color=fff&size=32&rounded=true`;

  /* Dados serializáveis para o botão editar (sem funções/Timestamp) */
  const dadosSerial = JSON.stringify({
    nome: usuario.nome || '',
    email: usuario.email || '',
    telefone: usuario.telefone || '',
    lojaId: usuario.lojaId || '',
    perfil: usuario.perfil || '',
    status: usuario.status || '',
  }).replace(/'/g, "&#39;");

  const tr = document.createElement('tr');
  tr.dataset.id = id;
  tr.innerHTML = `
    <td>
      <div class="user-cell">
        <img src="${avatarUrl}" alt="Avatar de ${nomeEsc}" class="user-avatar-sm" />
        <span>${nomeEsc}</span>
      </div>
    </td>
    <td>${escaparHtml(usuario.email || '—')}</td>
    <td><span class="badge ${badgePerfil}">${escaparHtml(usuario.perfil || '—')}</span></td>
    <td>${escaparHtml(lojaNome)}</td>
    <td><span class="badge ${badgeStatus}">${escaparHtml(usuario.status || '—')}</span></td>
    <td>${dataCriacao}</td>
    <td>
      <div class="table-acoes">
        <!-- Botão Editar: abre o modal de usuário em modo edição -->
        <button class="btn-acao btn-acao--editar"
                title="Editar usuário"
                onclick="window.editarUsuario('${id}', JSON.parse(decodeURIComponent('${encodeURIComponent(dadosSerial)}')))">
          <span class="material-symbols-rounded">edit</span>
        </button>
        <!-- Botão Excluir: abre o modal de confirmação -->
        <button class="btn-acao btn-acao--excluir"
                title="Excluir usuário"
                onclick="window.abrirModalExcluir('${nomeEsc}', 'usuarios', '${id}')">
          <span class="material-symbols-rounded">delete</span>
        </button>
      </div>
    </td>`;

  return tr;
}


// ─────────────────────────────────────────────
// FIRESTORE: LISTA DE CLIENTES EM TEMPO REAL
// ─────────────────────────────────────────────
let unsubscribeClientes = null;

async function carregarClientesDoFirestore() {
  const tbody = document.getElementById('clientsTableBody');
  if (!tbody) return;

  if (unsubscribeClientes) {
    unsubscribeClientes();
    unsubscribeClientes = null;
  }

  const q = query(collection(db, 'clientes'), orderBy('criadoEm', 'asc'));

  unsubscribeClientes = onSnapshot(q, (snapshot) => {
    tbody.innerHTML = '';

    if (snapshot.empty) {
      tbody.innerHTML = `
        <tr><td colspan="7" class="users-empty-row">
          <span class="material-symbols-rounded">person_off</span>
          Nenhum cliente cadastrado.
          Clique em <strong>Novo Cliente</strong> para adicionar.
        </td></tr>`;
      return;
    }

    snapshot.forEach(doc => {
      tbody.appendChild(criarLinhaCliente(doc.id, doc.data()));
    });

  }, (erro) => {
    console.error('[Hortifrut] Erro ao carregar clientes:', erro);
    tbody.innerHTML = `<tr><td colspan="7" class="users-empty-row">
      <span class="material-symbols-rounded">error</span>
      Erro ao carregar clientes. Verifique sua conexão.
    </td></tr>`;
  });
}

/**
 * Cria e retorna um <tr> com os dados de um cliente.
 */
function criarLinhaCliente(id, cliente) {
  const badgeStatus = { 'Ativo': 'badge-green', 'Inativo': 'badge-red' }[cliente.status] || 'badge-green';

  const dataCriacao = cliente.criadoEm?.toDate
    ? cliente.criadoEm.toDate().toLocaleDateString('pt-BR') : '—';

  const nomeEsc = escaparHtml(cliente.nome || '—');
  const avatarUrl = `https://ui-avatars.com/api/?name=${encodeURIComponent(cliente.nome || '?')}&background=ff9800&color=fff&size=32&rounded=true`;

  // Monta endereço curto
  let enderecoStr = '—';
  if (cliente.cidade || cliente.bairro || cliente.logradouro) {
    enderecoStr = [cliente.logradouro, cliente.bairro, cliente.cidade].filter(Boolean).join(', ');
  }

  const dadosSerial = JSON.stringify({
    nome: cliente.nome || '',
    email: cliente.email || '',
    telefone: cliente.telefone || '',
    status: cliente.status || 'Ativo',
    tipo: cliente.tipo || 'Final',
    cep: cliente.cep || '',
    logradouro: cliente.logradouro || '',
    numero: cliente.numero || '',
    complemento: cliente.complemento || '',
    bairro: cliente.bairro || '',
    cidade: cliente.cidade || '',
    uf: cliente.uf || '',
    documento: cliente.documento || ''
  }).replace(/'/g, "&#39;");

  const tr = document.createElement('tr');
  tr.dataset.id = id;
  tr.innerHTML = `
    <td>
      <div class="user-cell">
        <img src="${avatarUrl}" alt="Avatar de ${nomeEsc}" class="user-avatar-sm" />
        <span>${nomeEsc}</span>
      </div>
    </td>
    <td>${escaparHtml(cliente.email || '—')}</td>
    <td>${escaparHtml(cliente.telefone || '—')}</td>
    <td>${escaparHtml(cliente.documento || '—')}</td>
    <td><span title="${escaparHtml(enderecoStr)}" style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 200px; display: inline-block;">${escaparHtml(enderecoStr)}</span></td>
    <td><span class="badge ${badgeStatus}">${escaparHtml(cliente.status || '—')}</span></td>
    <td>${dataCriacao}</td>
    <td>
      <div class="table-acoes">
        <!-- Edit -->
        <button class="btn-acao btn-acao--editar"
                title="Editar cliente"
                onclick="window.preencherModalCliente('${id}', JSON.parse(decodeURIComponent('${encodeURIComponent(dadosSerial)}')))">
          <span class="material-symbols-rounded">edit</span>
        </button>
        <!-- Delete -->
        <button class="btn-acao btn-acao--excluir"
                title="Excluir cliente"
                onclick="window.abrirModalExcluir('${nomeEsc}', 'clientes', '${id}')">
          <span class="material-symbols-rounded">delete</span>
        </button>
      </div>
    </td>`;

  return tr;
}


// ─────────────────────────────────────────────
// CARREGAMENTO DO MODAL DE LOJA
// ─────────────────────────────────────────────

/**
 * Carrega o componente modal de cadastro de loja:
 *  1. Faz fetch do HTML do modal (componentes/modais/modal-loja.html)
 *  2. Injeta no #modalLojaContainer da página de lojas
 *  3. Importa dinamicamente modal-loja.js e chama inicializarModalLoja()
 *
 * Esta função existe aqui porque scripts injetados via innerHTML
 * não são executados pelo browser — a inicialização precisa vir
 * do script.js principal, que já está carregado na página.
 */
async function carregarModalLoja() {
  try {
    /* ── 1. Baixa o HTML do modal ── */
    const resposta = await fetch('componentes/modais/modal-loja.html');
    if (!resposta.ok) throw new Error(`Erro ${resposta.status} ao buscar modal-loja.html`);

    /* ── 2. Injeta no contêiner reservado pela lojas.html ── */
    const container = document.getElementById('modalLojaContainer');
    if (!container) throw new Error('#modalLojaContainer não encontrado no DOM');
    container.innerHTML = await resposta.text();

    /* ── 3. Importa o módulo JS do modal e inicializa ── */
    const modulo = await import('./componentes/modais/modal-loja.js');
    modulo.inicializarModalLoja();

    console.log('[Hortifrut] Modal de loja carregado com sucesso.');
  } catch (erro) {
    console.error('[Hortifrut] Falha ao carregar modal de loja:', erro);
  }
}


// ─────────────────────────────────────────────
// CARREGAMENTO DO MODAL DE USUÁRIO
// ─────────────────────────────────────────────
async function carregarModalUsuario() {
  try {
    const resposta = await fetch('componentes/modais/modal-usuario.html');
    if (!resposta.ok) throw new Error(`Erro ${resposta.status}`);
    const container = document.getElementById('modalUsuarioContainer');
    if (!container) throw new Error('#modalUsuarioContainer não encontrado');
    container.innerHTML = await resposta.text();
    const modulo = await import('./componentes/modais/modal-usuario.js');
    modulo.inicializarModalUsuario();
    console.log('[Hortifrut] Modal de usuário carregado.');
  } catch (erro) {
    console.error('[Hortifrut] Falha ao carregar modal de usuário:', erro);
  }
}

// ─────────────────────────────────────────────
// CARREGAMENTO DO MODAL DE CLIENTE
// ─────────────────────────────────────────────
async function carregarModalCliente() {
  try {
    const resposta = await fetch('componentes/modais/modal-cliente.html');
    if (!resposta.ok) throw new Error(`Erro ${resposta.status}`);
    const container = document.getElementById('modalClienteContainer');
    if (!container) throw new Error('#modalClienteContainer não encontrado');
    container.innerHTML = await resposta.text();
    const modulo = await import('./componentes/modais/modal-cliente.js');
    modulo.inicializarModalCliente();
    console.log('[Hortifrut] Modal de cliente carregado.');
  } catch (erro) {
    console.error('[Hortifrut] Falha ao carregar modal de cliente:', erro);
  }
}

// ─────────────────────────────────────────────
// CARREGAMENTO DO MODAL DE EXCLUSÃO
// ─────────────────────────────────────────────
async function carregarModalExcluir() {
  try {
    const resposta = await fetch('componentes/modais/modal-excluir.html');
    if (!resposta.ok) throw new Error(`Erro ${resposta.status}`);

    /* Verifica se o container já existe para não duplicar */
    let div = document.getElementById('modalExcluirContainer');
    if (!div) {
      div = document.createElement('div');
      div.id = 'modalExcluirContainer';
      document.body.appendChild(div);
    }

    div.innerHTML = await resposta.text();
    const modulo = await import('./componentes/modais/modal-excluir.js');
    modulo.inicializarModalExcluir();

    /* Expõe editarUsuario globalmente para os botões da tabela */
    window.editarUsuario = (docId, dados) => {
      if (window.preencherModalUsuario) {
        window.preencherModalUsuario(docId, dados);
      }
    };
    console.log('[Hortifrut] Modal de exclusão carregado.');
  } catch (erro) {
    console.error('[Hortifrut] Falha ao carregar modal de exclusão:', erro);
  }
}

// ─────────────────────────────────────────────
// CARREGAMENTO DO MODAL DE CATEGORIA
// ─────────────────────────────────────────────
async function carregarModalCategoria() {
  try {
    const resposta = await fetch('componentes/modais/modal-categoria.html');
    if (!resposta.ok) throw new Error(`Erro ${resposta.status}`);
    const container = document.getElementById('modalCategoriaContainer');
    if (!container) throw new Error('#modalCategoriaContainer nao encontrado');
    container.innerHTML = await resposta.text();
    const modulo = await import('./componentes/modais/modal-categoria.js');
    modulo.inicializarModalCategoria();
    console.log('[Hortifrut] Modal de categoria carregado.');
  } catch (erro) {
    console.error('[Hortifrut] Falha ao carregar modal de categoria:', erro);
  }
}

// ─────────────────────────────────────────────
// CARREGAMENTO DO MODAL DE PRODUTO
// ─────────────────────────────────────────────
async function carregarModalProduto() {
  try {
    const resposta = await fetch('componentes/modais/modal-produto.html');
    if (!resposta.ok) throw new Error(`Erro ${resposta.status}`);
    const container = document.getElementById('modalProdutoContainer');
    if (!container) return;
    container.innerHTML = await resposta.text();
    const modulo = await import('./componentes/modais/modal-produto.js');
    modulo.inicializarModalProduto();
    console.log('[Hortifrut] Modal de produto carregado.');
  } catch (erro) {
    console.error('[Hortifrut] Falha ao carregar modal de produto:', erro);
  }
}

// ─────────────────────────────────────────────
// CARREGAMENTO DO MODAL DE VISUALIZAR VENDA
// ─────────────────────────────────────────────
async function carregarModalVisualizarVenda() {
  try {
    const resposta = await fetch('componentes/modais/modal-visualizar-venda.html');
    if (!resposta.ok) throw new Error(`Erro ${resposta.status}`);

    let container = document.getElementById('modalVisualizarVendaContainer');
    if (!container) {
      container = document.createElement('div');
      container.id = 'modalVisualizarVendaContainer';
      document.body.appendChild(container);
    }

    container.innerHTML = await resposta.text();
    const modulo = await import('./componentes/modais/modal-visualizar-venda.js');
    modulo.inicializarModalVisualizarVenda();
    console.log('[Hortifrut] Modal de visualizar venda carregado.');
  } catch (erro) {
    console.error('[Hortifrut] Falha ao carregar modal de visualizar venda:', erro);
  }
}

// ─────────────────────────────────────────────
// CARREGAMENTO DO MODAL DE VISUALIZAR ORÇAMENTO
// ─────────────────────────────────────────────
async function carregarModalVisualizarOrcamento() {
  try {
    const resposta = await fetch('componentes/modais/modal-visualizar-orcamento.html');
    if (!resposta.ok) throw new Error(`Erro ${resposta.status}`);

    let container = document.getElementById('modalVisualizarOrcamentoContainer');
    if (!container) {
      container = document.createElement('div');
      container.id = 'modalVisualizarOrcamentoContainer';
      document.body.appendChild(container);
    }

    container.innerHTML = await resposta.text();
    const modulo = await import('./componentes/modais/modal-visualizar-orcamento.js');
    modulo.inicializarModalVisualizarOrcamento();
    console.log('[Hortifrut] Modal de visualizar orçamento carregado.');
  } catch (erro) {
    console.error('[Hortifrut] Falha ao carregar modal de visualizar orçamento:', erro);
  }
}

// ─────────────────────────────────────────────
// CARREGAMENTO DO MODAL DE OPÇÕES DE IMPRESSÃO
// ─────────────────────────────────────────────
async function carregarModalOpcoesImpressao() {
  try {
    const resposta = await fetch('componentes/modais/modal-opcoes-impressao.html');
    if (!resposta.ok) throw new Error(`Erro ${resposta.status}`);

    let container = document.getElementById('modalOpcoesImpressaoContainer');
    if (!container) {
      container = document.createElement('div');
      container.id = 'modalOpcoesImpressaoContainer';
      document.body.appendChild(container);
    }

    container.innerHTML = await resposta.text();
    const modulo = await import('./componentes/modais/modal-opcoes-impressao.js');
    modulo.inicializarModalOpcoesImpressao();
    console.log('[Hortifrut] Modal de opções de impressão carregado.');
  } catch (erro) {
    console.error('[Hortifrut] Falha ao carregar modal de opções de impressão:', erro);
  }
}

// ─────────────────────────────────────────────
// CARREGAMENTO DA PÁGINA DE CONFIGURAÇÕES
// ─────────────────────────────────────────────

/**
 * Inicializa a tela de Configurações após o HTML ser injetado no DOM.
 *
 * Segue o mesmo padrão dos outros módulos do sistema:
 *  1. Importa dinamicamente o módulo pages/configuracoes.js
 *  2. Chama inicializarConfiguracoes() que popula o select de lojas e
 *     gerencia toda a lógica de leitura/escrita na coleção "configuracoes"
 *
 * A função é chamada pelo hook da carregarPagina() sempre que
 * o usuário navega para a página 'configuracoes'.
 */
async function carregarConfiguracoes() {
  try {
    /* Importação dinâmica: o browser só baixa o módulo na primeira visita */
    const modulo = await import('./pages/configuracoes.js');
    modulo.inicializarConfiguracoes();
    console.log('[Hortifrut] Módulo de configurações carregado.');
  } catch (erro) {
    console.error('[Hortifrut] Falha ao carregar módulo de configurações:', erro);
  }
}

// ─────────────────────────────────────────────
// CARREGAMENTO DA PÁGINA DE MARKETING
// ─────────────────────────────────────────────
async function carregarMarketing() {
  try {
    const modulo = await import('./pages/marketing.js');
    modulo.inicializarMarketing();
    console.log('[Hortifrut] Módulo de marketing carregado.');
  } catch (erro) {
    console.error('[Hortifrut] Falha ao carregar módulo de marketing:', erro);
  }
}


// ─────────────────────────────────────────────
// FIRESTORE: LISTA DE CATEGORIAS EM TEMPO REAL
// ─────────────────────────────────────────────
let unsubscribeCategorias = null;

function carregarCategoriasDoFirestore() {
  const grid = document.getElementById('catGrid');
  const tbody = document.getElementById('catTableBody');
  if (!grid || !tbody) return;

  if (unsubscribeCategorias) { unsubscribeCategorias(); unsubscribeCategorias = null; }

  const q = query(collection(db, 'categorias'), orderBy('criadoEm', 'asc'));

  unsubscribeCategorias = onSnapshot(q, (snapshot) => {
    grid.innerHTML = '';
    tbody.innerHTML = '';

    if (snapshot.empty) {
      grid.innerHTML = `<div class="cat-loading">
        <span class="material-symbols-rounded" style="font-size:36px;color:var(--border)">category</span>
        <p>Nenhuma categoria.<br>Clique em <strong>Nova Categoria</strong>.</p></div>`;
      tbody.innerHTML = '<tr><td colspan="3" class="users-empty-row">Nenhuma categoria cadastrada.</td></tr>';
      return;
    }

    snapshot.forEach(doc => {
      const cat = doc.data();
      const badgeClass = cat.status === 'Ativa' ? 'badge-green' : 'badge-red';
      const iconHtml = cat.fotoUrl
        ? `<img src="${escaparHtml(cat.fotoUrl)}" alt="${escaparHtml(cat.nome)}" class="cat-img" />`
        : `<span style="font-size:28px;">${gerarEmojiCategoria(cat.nome)}</span>`;
      const qtd = cat.quantidadeProdutos ?? 0;

      /* Card */
      const card = document.createElement('div');
      card.className = 'cat-card';
      card.dataset.id = doc.id;
      /* Dados serializados para o botão editar */
      const dadosSerial = JSON.stringify({
        nome: cat.nome || '',
        fotoUrl: cat.fotoUrl || '',
        status: cat.status || 'Ativa'
      }).replace(/'/g, "&#39;");

      card.innerHTML = `
        <div class="cat-icon">${iconHtml}</div>
        <div class="cat-info">
          <span class="cat-name">${escaparHtml(cat.nome)}</span>
          <span class="cat-count">${qtd} produto${qtd !== 1 ? 's' : ''}</span>
        </div>
        <div class="cat-actions">
          <span class="badge ${badgeClass}">${escaparHtml(cat.status || 'Ativa')}</span>
          <div class="cat-card-btns">
            <button class="btn-acao btn-acao--editar" title="Editar categoria"
                    onclick="window.preencherModalCategoria('${doc.id}', JSON.parse(decodeURIComponent('${encodeURIComponent(dadosSerial)}')))">
              <span class="material-symbols-rounded">edit</span>
            </button>
            <button class="btn-acao btn-acao--excluir" title="Excluir categoria"
                    onclick="window.abrirModalExcluir('${escaparHtml(cat.nome)}', 'categorias', '${doc.id}')">
              <span class="material-symbols-rounded">delete</span>
            </button>
          </div>
        </div>`;
      grid.appendChild(card);

      /* Linha da tabela */
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>
          <div style="display:flex; align-items:center; gap:10px;">
            ${iconHtml}
            <span>${escaparHtml(cat.nome)}</span>
          </div>
        </td>
        <td>${qtd}</td>
        <td><span class="badge ${badgeClass}">${escaparHtml(cat.status || 'Ativa')}</span></td>`;
      tbody.appendChild(tr);
    });

  }, (erro) => {
    grid.innerHTML = `<div class="cat-loading"><span class="material-symbols-rounded">error</span><p>Erro ao carregar.</p></div>`;
  });
}

// ─────────────────────────────────────────────
// FIRESTORE: LISTA DE PRODUTOS EM TEMPO REAL
// ─────────────────────────────────────────────
let unsubscribeProdutos = null;
let produtosMemoria = [];
let paginaAtualProduto = 1;
const LIMITE_ITENS_PRODUTO = 10;
let observerInfinito = null;

function carregarProdutosDoFirestore() {
  const grid = document.querySelector('.products-grid');
  if (!grid) return;

  if (unsubscribeProdutos) { unsubscribeProdutos(); unsubscribeProdutos = null; }

  const q = query(collection(db, 'produtos'), orderBy('criadoEm', 'desc'));

  unsubscribeProdutos = onSnapshot(q, (snapshot) => {
    // A cada snapshot, apenas atualiza o array em memória
    produtosMemoria = [];
    snapshot.forEach(doc => {
      produtosMemoria.push({ id: doc.id, dados: doc.data() });
    });

    // Reinicia a paginação para a tela desenhar o primeiro lote
    paginaAtualProduto = 1;
    renderizarGradePaginada(true);

  }, (erro) => {
    console.error('[Hortifrut] Erro ao carregar produtos:', erro);
    grid.innerHTML = '<p style="grid-column: 1/-1; text-align: center;">Erro ao carregar produtos.</p>';
  });
}

/**
 * Função responsável por renderizar a grade desenhando pacotes limitados de produtos
 * e inserindo a "sentinela" no final para capturar a rolagem (Inifinite Scroll virtual)
 */
function renderizarGradePaginada(reset = false) {
  const grid = document.querySelector('.products-grid');
  if (!grid) return;

  // Busca o termo de pesquisa atual
  const termoCru = searchInput.value.trim();
  const termo = termoCru.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  let produtosFiltrados = produtosMemoria;

  // Aplica a filtragem na memória inteira caso haja termo
  if (termo.length >= 3) {
    produtosFiltrados = produtosMemoria.filter(p => {
      const nomeNormalizado = (p.dados.nome || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      return nomeNormalizado.includes(termo);
    });
  }

  // Prepara o DOM
  if (reset) {
    grid.innerHTML = '';
    paginaAtualProduto = 1;
    // Desconecta observador antigo
    if (observerInfinito) observerInfinito.disconnect();
  } else {
    // Paginação contínua: remove o spinner sentinela anterior para evitar duplicatas
    const velhaSentinela = grid.querySelector('.sentinela-produtos');
    if (velhaSentinela) velhaSentinela.remove();

    const velhaEmpty = grid.querySelector('.stores-empty');
    if (velhaEmpty) velhaEmpty.remove();
  }

  // Tratamentos de vazio
  if (produtosMemoria.length === 0 && termoCru === '') {
    grid.innerHTML = `
        <div class="stores-empty" style="grid-column: 1/-1;">
          <span class="material-symbols-rounded">inventory_2</span>
          <p>Nenhum produto cadastrado ainda.</p>
          <p>Clique em <strong>Novo Produto</strong> para começar.</p>
        </div>`;
    return;
  }

  if (produtosFiltrados.length === 0 && termoCru !== '') {
    grid.innerHTML = `
        <div class="stores-empty" style="grid-column: 1/-1; text-align:center;">
          <p style="color:var(--text-muted);">Nenhum produto encontrado para "${termoCru}". 😐</p>
        </div>`;
    return;
  }

  // Corta só o pacote da página atual
  const startIndex = reset ? 0 : (paginaAtualProduto - 1) * LIMITE_ITENS_PRODUTO;
  const endIndex = paginaAtualProduto * LIMITE_ITENS_PRODUTO;
  const chunk = produtosFiltrados.slice(startIndex, endIndex);

  // Insere o chunk no Grid
  chunk.forEach(p => {
    grid.appendChild(criarCardProduto(p.id, p.dados));
  });

  // Cria sentinela de rolagem se ainda sobrarem produtos no array filtrado
  if (endIndex < produtosFiltrados.length) {
    const sentinela = document.createElement('div');
    sentinela.className = 'sentinela-produtos';
    sentinela.style.cssText = 'height: 50px; grid-column: 1/-1; display:flex; justify-content:center; align-items:center;';
    sentinela.innerHTML = '<svg style="width:24px;height:24px;color:var(--primary);animation:spin 1s linear infinite;" viewBox="0 0 24 24"><path fill="currentColor" d="M12 4V1L8 5l4 4V6c3.31 0 6 2.69 6 6c0 1.01-.25 1.97-.7 2.8l1.46 1.46A7.93 7.93 0 0020 12c0-4.42-3.58-8-8-8zm0 14c-3.31 0-6-2.69-6-6c0-1.01.25-1.97.7-2.8L5.24 7.74A7.93 7.93 0 004 12c0 4.42 3.58 8 8 8v3l4-4l-4-4v3z"/></svg>';
    grid.appendChild(sentinela);

    // Instancia um observador para quando a sentinela ficar visível na tela
    observerInfinito = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) {
        // Simula um mínimo frame de delay pra ficar bonito visualmente
        setTimeout(() => {
          paginaAtualProduto++;
          renderizarGradePaginada(false); // false pra adicionar mais, e não resetar
        }, 200);
      }
    }, { rootMargin: '100px' });

    observerInfinito.observe(sentinela);
  }
}

/**
 * Cria o card de produto exatamente como no HTML estático
 */
function criarCardProduto(id, prod) {
  const card = document.createElement('div');
  card.className = 'product-card';

  const dadosSerial = JSON.stringify({
    nome: prod.nome || '',
    marca: prod.marca || '',
    categoriaId: prod.categoriaId || '',
    categoriasId: Array.isArray(prod.categoriasId) ? prod.categoriasId : [],
    unidade: prod.unidade || '',
    precoCompra: prod.precoCompra || 0,
    lucroPorcentagem: prod.lucroPorcentagem || 0,
    precoVenda: prod.precoVenda || 0,
    quantidade: prod.quantidade || 0,
    quantidadeMinima: prod.quantidadeMinima || 0,
    observacao: prod.observacao || '',
    status: prod.status || 'Ativo',
    fotoUrl: prod.fotoUrl || null,
    fotos: prod.fotos || []
  }).replace(/'/g, "&#39;");

  card.innerHTML = `
    <img class="product-img" 
         src="${prod.fotoUrl || 'https://placehold.co/400x140/e8f5e9/3d8b37?text=🛒'}" 
         alt="${escaparHtml(prod.nome)}" 
         onerror="this.src='https://placehold.co/400x140/e8f5e9/3d8b37?text=🛒'" />
    <div class="product-info">
        <span class="product-name">${escaparHtml(prod.nome)}</span> 
        <div class="product-price-row">
            <span class="product-price">R$ ${Number(prod.precoVenda).toFixed(2).replace('.', ',')}</span>
            
            <div class="product-card-actions">
               <button class="btn-acao btn-acao--editar" title="Editar produto" onclick="window.preencherModalProduto('${id}', JSON.parse(decodeURIComponent('${encodeURIComponent(dadosSerial)}')))">
                  <span class="material-symbols-rounded">edit</span>
               </button>
               <button class="btn-acao btn-acao--whatsapp" title="Compartilhar no WhatsApp" onclick="window.compartilharProdutoWhatsApp('${escaparHtml(prod.nome)}', '${Number(prod.precoVenda).toFixed(2).replace('.', ',')}', '${prod.fotoUrl || ''}')">
                  <span class="material-symbols-rounded">share</span>
               </button>
               <button class="btn-acao btn-acao--excluir" title="Excluir produto" onclick="window.abrirModalExcluir('${escaparHtml(prod.nome)}', 'produtos', '${id}')">
                  <span class="material-symbols-rounded">delete</span>
               </button>
            </div>
        </div>
    </div>
  `;
  return card;
}

/**
 * Abre o WhatsApp para compartilhar as informações do produto.
 * @param {string} nome 
 * @param {string} preco 
 * @param {string} fotoUrl 
 */
function compartilharProdutoWhatsApp(nome, preco, fotoUrl) {
  const saudacao = 'Olá! Confira este produto:';
  const linkImg = fotoUrl ? `\n\nVeja a foto: ${fotoUrl}` : '';
  const texto = encodeURIComponent(`*${saudacao}*\n\n📦 *${nome}*\n💰 *Preço: R$ ${preco}*${linkImg}`);
  const url = `https://wa.me/?text=${texto}`;
  window.open(url, '_blank');
}

/* Expõe para o global */
window.compartilharProdutoWhatsApp = compartilharProdutoWhatsApp;

function gerarEmojiCategoria(nome) {
  const mapa = {
    frutas: '🍎', verdura: '🥬', legume: '🥕', organico: '🌿', tempero: '🌱',
    erva: '🌿', raiz: '🥔', tuberculo: '🥔', cogumelo: '🍄', suco: '🧃',
    polpa: '🧃', grao: '🌾', cereal: '🌾', condimento: '🧄',
  };
  const n = (nome || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  for (const [k, v] of Object.entries(mapa)) { if (n.includes(k)) return v; }
  return '🏷️';
}

/**
 * Recalcula a quantidade de produtos para cada categoria e atualiza no Firestore.
 * Garante que o contador 'quantidadeProdutos' esteja sincronizado com a realidade.
 */
async function recalcularContagemCategorias() {
  try {
    const produtosSnap = await getDocs(collection(db, 'produtos'));
    const categoriasSnap = await getDocs(collection(db, 'categorias'));

    // Mapa para contar produtos por categoriaId
    const contagem = {};
    produtosSnap.forEach(doc => {
      const p = doc.data();
      if (p.categoriaId) {
        contagem[p.categoriaId] = (contagem[p.categoriaId] || 0) + 1;
      }
    });

    // Atualiza cada categoria no Firestore
    const promises = [];
    categoriasSnap.forEach(catDoc => {
      const novaQtd = contagem[catDoc.id] || 0;
      // Só atualiza se o valor for diferente para economizar escritas
      if (catDoc.data().quantidadeProdutos !== novaQtd) {
        promises.push(updateDoc(doc(db, 'categorias', catDoc.id), {
          quantidadeProdutos: novaQtd
        }));
      }
    });

    await Promise.all(promises);
    console.log('[Hortifrut] Contagem de categorias sincronizada.');
  } catch (e) {
    console.error('[Hortifrut] Erro ao recalcular contagem:', e);
  }
}

/* Expõe para o console/global */
window.recalcularContagemCategorias = recalcularContagemCategorias;

// ─────────────────────────────────────────────

/**
 * Exibe o campo de busca na topbar (usado na página de Produtos).
 * - Remove a classe de ocultamento
 * - Configura o evento de filtragem no input
 */
function mostrarBusca() {
  // Remove a classe que oculta o campo
  topbarSearch.classList.remove('topbar-search--hidden');
  topbarSearch.setAttribute('aria-hidden', 'false');

  // Limpa qualquer busca anterior ao trocar de página
  searchInput.value = '';
  if (btnClearSearch) btnClearSearch.style.display = 'none';

  /*
   * Registra o listener de digitação.
   * Usamos uma função nomeada para poder removê-la corretamente
   * ao ocultar a busca, evitando múltiplos listeners acumulados.
   */
  searchInput.removeEventListener('input', filtrarProdutos); // garante que não duplica
  searchInput.addEventListener('input', filtrarProdutos);

  // Foca o input automaticamente para o usuário já poder digitar
  requestAnimationFrame(() => searchInput.focus());
}

/**
 * Oculta o campo de busca na topbar (todas as páginas exceto Produtos).
 * - Adiciona a classe de ocultamento
 * - Remove o listener de filtragem
 * - Limpa o valor digitado
 */
function ocultarBusca() {
  // Adiciona a classe que esconde o campo com animação
  topbarSearch.classList.add('topbar-search--hidden');
  topbarSearch.setAttribute('aria-hidden', 'true');

  // Remove o listener para não vazar para outras páginas
  searchInput.removeEventListener('input', filtrarProdutos);

  // Limpa o valor
  searchInput.value = '';
}

/**
 * Filtra os cards de produto em tempo real conforme o texto digitado.
 * Compara o texto do input com o atributo data-name de cada .product-card.
 * Cards que não correspondem são ocultados via display:none.
 */
function filtrarProdutos() {
  const termoCru = searchInput.value.trim();

  if (btnClearSearch) {
    btnClearSearch.style.display = termoCru.length > 0 ? 'flex' : 'none';
  }

  // Evita buscas frenéticas em termos mt curtos além de 0 (só reseta se esvaziar a barra inteira)
  if (termoCru.length > 0 && termoCru.length < 3) {
    return;
  }

  const hash = window.location.hash.replace('#', '');
  if (hash === 'estoque') {
    renderizarTabelaEstoque();
  } else if (hash === 'orcamento') {
    filtrarTabelaOrcamentos(termoCru);
  } else if (hash === 'vendas') {
    filtrarTabelaVendas(termoCru);
  } else if (hash === 'pedidos') {
    filtrarTabelaPedidos(termoCru);
  } else {
    // Como centralizamos o mecanismo de pesquisa na memória virtual com paginação, 
    // basta forçar um reset da renderização principal:
    paginaAtualProduto = 1;
    renderizarGradePaginada(true);
  }
}

function filtrarTabelaPedidos(termoVal) {
  const tbody = document.getElementById('pedidosTableBody');
  if (!tbody) return;
  const termo = termoVal.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const linhas = tbody.querySelectorAll('tr');

  linhas.forEach(linha => {
    // Se a linha for colspan (mensagem de "Nenhum..."), ignora
    if (linha.querySelector('td') && linha.querySelector('td').getAttribute('colspan')) {
      return;
    }

    const cols = linha.querySelectorAll('td');
    if (cols.length < 3) return;

    const codigo = cols[0].textContent.toLowerCase();
    const nomeCliente = cols[1].textContent.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

    if (termo.length < 3) {
      linha.style.display = '';
    } else {
      if (codigo.includes(termo) || nomeCliente.includes(termo)) {
        linha.style.display = '';
      } else {
        linha.style.display = 'none';
      }
    }
  });
}

function filtrarTabelaVendas(termoVal) {
  const tbody = document.getElementById('vendasTableBody');
  if (!tbody) return;
  const termo = termoVal.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const linhas = tbody.querySelectorAll('tr');

  linhas.forEach(linha => {
    // Se a linha for colspan (mensagem de "Nenhum..."), ignora
    if (linha.querySelector('td') && linha.querySelector('td').getAttribute('colspan')) {
      return;
    }

    const cols = linha.querySelectorAll('td');
    if (cols.length < 3) return;

    const codigo = cols[0].textContent.toLowerCase();
    const nomeCliente = cols[1].textContent.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

    if (termo.length < 3) {
      linha.style.display = '';
    } else {
      if (codigo.includes(termo) || nomeCliente.includes(termo)) {
        linha.style.display = '';
      } else {
        linha.style.display = 'none';
      }
    }
  });
}

function filtrarTabelaOrcamentos(termoVal) {
  const tbody = document.getElementById('lista-orcamentos-tabela');
  if (!tbody) return;
  const termo = termoVal.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const linhas = tbody.querySelectorAll('tr');

  linhas.forEach(linha => {
    // Se a linha for colspan (mensagem de "Nenhum..."), ignora
    if (linha.querySelector('td') && linha.querySelector('td').getAttribute('colspan')) {
      return;
    }

    const cols = linha.querySelectorAll('td');
    if (cols.length < 3) return;

    const codigo = cols[0].textContent.toLowerCase();
    const nomeCliente = cols[1].textContent.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

    if (termo.length < 3) {
      linha.style.display = '';
    } else {
      if (codigo.includes(termo) || nomeCliente.includes(termo)) {
        linha.style.display = '';
      } else {
        linha.style.display = 'none';
      }
    }
  });
}

// ─────────────────────────────────────────────
// CONFIGURAÇÃO DOS EVENTOS DE CLIQUE DO MENU
// ─────────────────────────────────────────────
/**
 * Adiciona o evento de clique a cada link de navegação.
 * Usa event delegation para eficiência.
 */
function configurarNavegacao() {
  const navLinks = document.querySelectorAll('.nav-link');

  navLinks.forEach(link => {
    link.addEventListener('click', (evento) => {
      // Obtém o identificador da página a partir do atributo data-page
      const pagina = link.getAttribute('data-page');

      // Se o link for externo (não tem data-page), permite o redirecionamento normal
      if (!pagina) {
        return; // não previne o default nem tenta carregar pagina SPA
      }

      // Previne o comportamento padrão do link (#)
      evento.preventDefault();

      // Fecha o menu lateral se estiver aberto no mobile
      fecharSidebar();

      // Carrega a página dinamicamente
      carregarPagina(pagina);
    });
  });
}

// ─────────────────────────────────────────────
// MENU HAMBÚRGUER (MOBILE)
// ─────────────────────────────────────────────

/**
 * Abre ou fecha a sidebar no modo mobile.
 * Alterna as classes .sidebar-open (sidebar) e .active (overlay).
 */
function toggleSidebar() {
  const estaAberta = sidebar.classList.contains('sidebar-open');
  if (estaAberta) {
    fecharSidebar();
  } else {
    abrirSidebar();
  }
}

/** Abre a sidebar deslizando da esquerda */
function abrirSidebar() {
  sidebar.classList.add('sidebar-open');
  sidebarOverlay.classList.add('active');
  // Impede scroll do body enquanto menu está aberto
  document.body.style.overflow = 'hidden';
}

/** Fecha a sidebar */
function fecharSidebar() {
  sidebar.classList.remove('sidebar-open');
  sidebarOverlay.classList.remove('active');
  document.body.style.overflow = '';
}

/** Configura os eventos do hambúrguer e overlay */
function configurarMenuMobile() {
  // Clique no botão hambúrguer
  hamburgerBtn.addEventListener('click', toggleSidebar);

  // Clique no overlay (área escura) fecha o menu
  sidebarOverlay.addEventListener('click', fecharSidebar);

  // Fecha ao pressionar ESC
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') fecharSidebar();
  });
}

// ─────────────────────────────────────────────
// INICIALIZAÇÃO DA APLICAÇÃO
// ─────────────────────────────────────────────
/**
 * Inicializa a aplicação ao carregar o DOM:
 * 1. Exibe a data atual
 * 2. Configura eventos de navegação
 * 3. Carrega a página inicial (dashboard ou hash da URL)
 */
function inicializar() {
  exibirDataAtual();
  configurarNavegacao();
  configurarMenuMobile(); // inicializa hambúrguer

  // Verifica se há um hash na URL (navegação por histórico do browser)
  const hash = window.location.hash.replace('#', '');
  const paginaInicial = PAGINAS[hash] ? hash : 'dashboard';

  // Carrega a página inicial automaticamente
  carregarPagina(paginaInicial);
}

// ─────────────────────────────────────────────
// PERFIL DO USUÁRIO NA SIDEBAR
// ─────────────────────────────────────────────

/**
 * Preenche o e-mail e nome do usuário autenticado na sidebar.
 * Também adiciona o botão de logout ao clicar no avatar.
 * @param {object} usuario - Objeto User do Firebase Auth
 */
function preencherPerfilUsuario(usuario) {
  const userEmailEl = document.querySelector('.user-email');
  const userNameEl = document.querySelector('.user-name');

  if (userEmailEl) {
    /* Exibe o email do Firebase (ex: admin@hortifrut.com) */
    userEmailEl.textContent = usuario.email;
  }

  if (userNameEl) {
    /* Usa o displayName se definido no Firebase, ou extrai a parte antes do @ */
    userNameEl.textContent = usuario.displayName
      || usuario.email.split('@')[0];
  }

  /* Adiciona botão de logout na área do usuário */
  const sidebarUserEl = document.querySelector('.sidebar-user');
  if (sidebarUserEl && !document.getElementById('btnLogout')) {
    const btnLogout = document.createElement('button');
    btnLogout.id = 'btnLogout';
    btnLogout.title = 'Sair do sistema';
    btnLogout.innerHTML = '<span class="material-symbols-rounded">logout</span>';
    btnLogout.style.cssText = [
      'background:transparent',
      'border:none',
      'cursor:pointer',
      'color:var(--text-muted)',
      'padding:6px',
      'border-radius:8px',
      'display:flex',
      'align-items:center',
      'margin-left:auto',
      'transition:color .2s,background .2s',
    ].join(';');

    /* Hover: destaca o botão */
    btnLogout.addEventListener('mouseover', () => {
      btnLogout.style.color = '#ef5350';
      btnLogout.style.background = 'rgba(239,83,80,.12)';
    });
    btnLogout.addEventListener('mouseleave', () => {
      btnLogout.style.color = '';
      btnLogout.style.background = '';
    });

    /* Clique: desloga e redireciona para login */
    btnLogout.addEventListener('click', async () => {
      try {
        await signOut(auth);
        // onAuthStateChanged detectará o logout e irá redirecionar
      } catch (e) {
        console.error('[Hortifrut] Erro ao sair:', e);
      }
    });

    sidebarUserEl.appendChild(btnLogout);
  }
}

// ─────────────────────────────────────────────
// SUPORTE AO BOTÃO VOLTAR / AVANÇAR DO BROWSER
// ─────────────────────────────────────────────
window.addEventListener('hashchange', () => {
  const hash = window.location.hash.replace('#', '');
  if (PAGINAS[hash]) {
    carregarPagina(hash);
  }
});

// ─────────────────────────────────────────────
// FIRESTORE: LISTA DE VENDAS EM TEMPO REAL
// ─────────────────────────────────────────────
function formatYYYYMMDD(d) {
  return d.getFullYear() + '-' +
    String(d.getMonth() + 1).padStart(2, '0') + '-' +
    String(d.getDate()).padStart(2, '0');
}

let unsubscribeVendas = null;

function carregarVendasDoFirestore(filtroInicio = null, filtroFim = null) {
  const tbody = document.getElementById('vendasTableBody');
  const statsTotalHoje = document.getElementById('statsTotalHoje');
  const statsVendasHoje = document.getElementById('statsVendasHoje');
  const statsTicketMedio = document.getElementById('statsTicketMedio');
  const statsCanceladas = document.getElementById('statsCanceladas');

  if (!tbody) return;

  if (!filtroInicio || !filtroFim) {
    const hojeStr = formatYYYYMMDD(new Date());
    filtroInicio = new Date(hojeStr + 'T00:00:00');
    filtroFim = new Date(hojeStr + 'T23:59:59');
  }

  const inputIni = document.getElementById('filtroDataInicio');
  const inputFim = document.getElementById('filtroDataFim');
  if (inputIni && !inputIni.value) inputIni.value = formatYYYYMMDD(filtroInicio);
  if (inputFim && !inputFim.value) inputFim.value = formatYYYYMMDD(filtroFim);

  configurarBotoesFiltroVendas();

  if (unsubscribeVendas) {
    unsubscribeVendas();
    unsubscribeVendas = null;
  }

  // Consulta por data com Firestore
  const q = query(
    collection(db, 'vendas'),
    where('criadoEm', '>=', filtroInicio),
    where('criadoEm', '<=', filtroFim),
    orderBy('criadoEm', 'desc')
  );

  unsubscribeVendas = onSnapshot(q, (snapshot) => {
    tbody.innerHTML = '';

    let totalPeriodo = 0;
    let qtdVendasPeriodo = 0;
    let canceladasPeriodo = 0;

    if (snapshot.empty) {
      tbody.innerHTML = `
        <tr><td colspan="7" class="users-empty-row">
          <span class="material-symbols-rounded" style="padding: 16px; display:block">receipt_long</span>
          Nenhuma venda encontrada neste período.
        </td></tr>`;
    } else {
      snapshot.forEach(doc => {
        const venda = doc.data();
        let timestamp = venda.criadoEm && typeof venda.criadoEm.toDate === 'function' ? venda.criadoEm.toDate() : new Date();

        const status = (venda.status || 'FINALIZADA').toLowerCase();
        if (status.includes('cancelad')) {
          canceladasPeriodo++;
        } else {
          const valorVenda = venda.resumo ? venda.resumo.total : (venda.total || parseFloat(venda.valorTotal) || 0);
          totalPeriodo += parseFloat(valorVenda) || 0;
          qtdVendasPeriodo++;
        }

        tbody.appendChild(criarLinhaVenda(doc.id, venda, timestamp));
      });
    }

    // Calcula e atualiza interface
    if (statsTotalHoje) {
      statsTotalHoje.textContent = totalPeriodo.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
      statsTotalHoje.previousElementSibling.textContent = 'Total do Período';
    }
    if (statsVendasHoje) {
      statsVendasHoje.textContent = qtdVendasPeriodo;
      statsVendasHoje.previousElementSibling.textContent = 'Vendas do Período';
    }
    if (statsTicketMedio) {
      const ticket = qtdVendasPeriodo > 0 ? (totalPeriodo / qtdVendasPeriodo) : 0;
      statsTicketMedio.textContent = ticket.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
      statsTicketMedio.previousElementSibling.textContent = 'Ticket Médio';
    }
    if (statsCanceladas) {
      statsCanceladas.textContent = canceladasPeriodo;
      statsCanceladas.previousElementSibling.textContent = 'Canceladas no Período';
    }

  }, (erro) => {
    console.error('[Hortifrut] Erro ao carregar vendas:', erro);
    if (erro.message && erro.message.includes('index')) {
      tbody.innerHTML = `<tr><td colspan="7" class="users-empty-row" style="color:#d32f2f">
            <span class="material-symbols-rounded">build</span>
            Múltiplos filtros identificados! Abra o console (F12) e clique no link de erro fornecido pelo Firebase para gerar o Índice desse filtro automaticamente no Banco de Dados. E então atualize a página.
        </td></tr>`;
    } else {
      tbody.innerHTML = `<tr><td colspan="7" class="users-empty-row">
          <span class="material-symbols-rounded">error</span>
          Erro ao carregar vendas. Verifique sua conexão.
        </td></tr>`;
    }
  });
}

function configurarBotoesFiltroVendas() {
  const btnHoje = document.getElementById('btnFiltroHoje');
  const btnSemana = document.getElementById('btnFiltroSemana');
  const btnMes = document.getElementById('btnFiltroMes');
  const inputIni = document.getElementById('filtroDataInicio');
  const inputFim = document.getElementById('filtroDataFim');
  const btnBuscaCustom = document.getElementById('btnFiltrarDatasCustom');

  if (!btnHoje || btnHoje.dataset.configurado) return;
  btnHoje.dataset.configurado = "true";

  const setActive = (btnAtivo) => {
    [btnHoje, btnSemana, btnMes].forEach(b => {
      b.classList.remove('active');
      if (b.style) { b.style.background = 'transparent'; b.style.color = 'var(--text-primary)'; }
    });
    if (btnAtivo) {
      btnAtivo.classList.add('active');
      btnAtivo.style.background = 'var(--green-main)';
      btnAtivo.style.color = '#fff';
    }
  };

  btnHoje.addEventListener('click', () => {
    setActive(btnHoje);
    const hojeStr = formatYYYYMMDD(new Date());
    const ini = new Date(hojeStr + 'T00:00:00');
    const fim = new Date(hojeStr + 'T23:59:59');
    carregarVendasDoFirestore(ini, fim);
  });

  btnSemana.addEventListener('click', () => {
    setActive(btnSemana);
    const data = new Date();
    data.setDate(data.getDate() - data.getDay()); // Domingo
    const strSemana = formatYYYYMMDD(data);
    const ini = new Date(strSemana + 'T00:00:00');

    const hjStr = formatYYYYMMDD(new Date());
    const fim = new Date(hjStr + 'T23:59:59');
    carregarVendasDoFirestore(ini, fim);
  });

  btnMes.addEventListener('click', () => {
    setActive(btnMes);
    const data = new Date();
    data.setDate(1);
    const strMes = formatYYYYMMDD(data);
    const ini = new Date(strMes + 'T00:00:00');

    // Ate o final do mesmo mes
    const fimMesData = new Date(data.getFullYear(), data.getMonth() + 1, 0);
    const fimStr = formatYYYYMMDD(fimMesData);
    const fim = new Date(fimStr + 'T23:59:59');
    carregarVendasDoFirestore(ini, fim);
  });

  btnBuscaCustom.addEventListener('click', () => {
    setActive(null);
    if (!inputIni.value || !inputFim.value) return alert('Selecione Data Inicial e Data Final.');
    const ini = new Date(inputIni.value + 'T00:00:00');
    const fim = new Date(inputFim.value + 'T23:59:59');
    carregarVendasDoFirestore(ini, fim);
  });
}

function criarLinhaVenda(id, venda, timestamp) {
  const statusStr = venda.status || 'FINALIZADA';
  const isCancelada = statusStr.toLowerCase().includes('cancelad');
  const badgeStatus = isCancelada ? 'badge-red' : 'badge-green';

  const dataApresentacao = timestamp.toLocaleDateString('pt-BR') + ' - ' + timestamp.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const val = venda.resumo ? venda.resumo.total : (venda.total || parseFloat(venda.valorTotal) || 0);
  const valorTotalStr = (parseFloat(val) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  const codigo = venda.numeroVenda ? `#V-${String(venda.numeroVenda).padStart(4, '0')}` : `#V-${id.substring(0, 5).toUpperCase()}`;

  let cliente = 'Consumidor';
  if (venda.cliente) {
    if (typeof venda.cliente === 'string') cliente = venda.cliente;
    else if (venda.cliente.nome) cliente = venda.cliente.nome;
  }

  let vendedor = 'Caixa Local';
  if (venda.operador && venda.operador.nome) vendedor = venda.operador.nome;
  else if (venda.vendedor) vendedor = typeof venda.vendedor === 'string' ? venda.vendedor : (venda.vendedor.nome || 'Caixa Local');

  const tr = document.createElement('tr');
  tr.dataset.id = id;
  tr.innerHTML = `
    <td><strong>${escaparHtml(codigo)}</strong></td>
    <td>${escaparHtml(cliente)}</td>
    <td>${escaparHtml(vendedor)}</td>
    <td>${dataApresentacao}</td>
    <td>${valorTotalStr}</td>
    <td><span class="badge ${badgeStatus}">${escaparHtml(statusStr)}</span></td>
    <td>
      <div class="table-acoes">
        <button class="btn-acao btn-acao--editar" title="Ver Detalhes" onclick="window.abrirModalVisualizarVenda('${id}')"><span class="material-symbols-rounded">visibility</span></button>
      </div>
    </td>`;

  return tr;
}

// ─────────────────────────────────────────────
// FIRESTORE: LISTA DE PEDIDOS EM TEMPO REAL
// ─────────────────────────────────────────────

/**
 * Carrega os pedidos da coleção "vendas" do Firestore em tempo real.
 * Filtra por vendas realizadas HOJE para os KPIs e lista completa.
 */
let unsubscribePedidos = null;

function carregarPedidosDoFirestore(filtroInicio = null, filtroFim = null) {
  const tbody = document.getElementById('pedidosTableBody');
  if (!tbody) return;

  // Define "Hoje" como padrão se nenhum filtro for passado
  if (!filtroInicio || !filtroFim) {
    const hojeStr = formatYYYYMMDD(new Date());
    filtroInicio = new Date(hojeStr + 'T00:00:00');
    filtroFim = new Date(hojeStr + 'T23:59:59');
  }

  // Preenche os inputs de data na primeira carga
  const inputIni = document.getElementById('filtroDataInicioPed');
  const inputFim = document.getElementById('filtroDataFimPed');
  if (inputIni && !inputIni.value) inputIni.value = formatYYYYMMDD(filtroInicio);
  if (inputFim && !inputFim.value) inputFim.value = formatYYYYMMDD(filtroFim);

  configurarFiltroDatasPedidos();

  if (unsubscribePedidos) {
    unsubscribePedidos();
    unsubscribePedidos = null;
  }

  // Consulta da coleção "pedidos" (pedidos feitos pelo app)
  const q = query(
    collection(db, 'pedidos'),
    where('criadoEm', '>=', filtroInicio),
    where('criadoEm', '<=', filtroFim),
    orderBy('criadoEm', 'desc')
  );

  unsubscribePedidos = onSnapshot(q, (snapshot) => {
    tbody.innerHTML = '';

    // Contadores para KPIs e filtros
    const counts = {
      todos: 0,
      preparo: 0,
      caminho: 0,
      entregue: 0,
      cancelado: 0
    };

    if (snapshot.empty) {
      tbody.innerHTML = `
        <tr><td colspan="7" class="users-empty-row">
          <span class="material-symbols-rounded" style="padding: 16px; display:block">assignment_late</span>
          Nenhum pedido realizado hoje.
        </td></tr>`;
    } else {
      snapshot.forEach(doc => {
        const v = doc.data();
        const status = (v.status || 'FINALIZADA').toLowerCase();

        counts.todos++;
        if (status.includes('preparo')) counts.preparo++;
        else if (status.includes('caminho')) counts.caminho++;
        else if (status.includes('entregue') || status.includes('finalizada')) counts.entregue++;
        else if (status.includes('cancelad')) counts.cancelado++;

        const linha = criarLinhaPedido(doc.id, v);
        tbody.appendChild(linha);
      });
    }

    // Atualiza KPIs na interface
    atualizarKPIsPedidos(counts);

    // Configura filtros novamente (necessário se o HTML foi limpo)
    configurarFiltrosPedidos();

  }, (erro) => {
    console.error('[Hortifrut] Erro ao carregar pedidos:', erro);
    tbody.innerHTML = `<tr><td colspan="7" class="users-empty-row">Erro ao carregar pedidos. Verifique o console.</td></tr>`;
  });
}

function configurarFiltroDatasPedidos() {
  const btnHoje = document.getElementById('btnFiltroHojePed');
  const btnSemana = document.getElementById('btnFiltroSemanaPed');
  const btnMes = document.getElementById('btnFiltroMesPed');
  const inputIni = document.getElementById('filtroDataInicioPed');
  const inputFim = document.getElementById('filtroDataFimPed');
  const btnBuscaCustom = document.getElementById('btnFiltrarDatasCustomPed');

  if (!btnHoje || btnHoje.dataset.configurado) return;
  btnHoje.dataset.configurado = "true";

  const setActive = (btnAtivo) => {
    [btnHoje, btnSemana, btnMes].forEach(b => {
      b.classList.remove('active');
      if (b.style) { b.style.background = 'transparent'; b.style.color = 'var(--text-primary)'; }
    });
    if (btnAtivo) {
      btnAtivo.classList.add('active');
      btnAtivo.style.background = 'var(--green-main)';
      btnAtivo.style.color = '#fff';
    }
  };

  btnHoje.addEventListener('click', () => {
    setActive(btnHoje);
    const hojeStr = formatYYYYMMDD(new Date());
    const ini = new Date(hojeStr + 'T00:00:00');
    const fim = new Date(hojeStr + 'T23:59:59');
    carregarPedidosDoFirestore(ini, fim);
  });

  btnSemana.addEventListener('click', () => {
    setActive(btnSemana);
    const data = new Date();
    data.setDate(data.getDate() - data.getDay()); // Domingo
    const strSemana = formatYYYYMMDD(data);
    const ini = new Date(strSemana + 'T00:00:00');

    const hjStr = formatYYYYMMDD(new Date());
    const fim = new Date(hjStr + 'T23:59:59');
    carregarPedidosDoFirestore(ini, fim);
  });

  btnMes.addEventListener('click', () => {
    setActive(btnMes);
    const data = new Date();
    data.setDate(1);
    const strMes = formatYYYYMMDD(data);
    const ini = new Date(strMes + 'T00:00:00');

    const fimMesData = new Date(data.getFullYear(), data.getMonth() + 1, 0);
    const fimStr = formatYYYYMMDD(fimMesData);
    const fim = new Date(fimStr + 'T23:59:59');
    carregarPedidosDoFirestore(ini, fim);
  });

  btnBuscaCustom.addEventListener('click', () => {
    setActive(null);
    if (!inputIni.value || !inputFim.value) return alert('Selecione Data Inicial e Data Final.');
    const ini = new Date(inputIni.value + 'T00:00:00');
    const fim = new Date(inputFim.value + 'T23:59:59');
    carregarPedidosDoFirestore(ini, fim);
  });
}

/**
 * Atualiza os valores dos cards de KPI e contadores dos botões de filtro.
 * @param {object} c - Objeto com as contagens por status
 */
function atualizarKPIsPedidos(c) {
  const el = (id) => document.getElementById(id);

  if (el('kpi-total-hoje')) el('kpi-total-hoje').textContent = c.todos;
  if (el('kpi-preparo')) el('kpi-preparo').textContent = c.preparo;
  if (el('kpi-entregues')) el('kpi-entregues').textContent = c.entregue;
  if (el('kpi-cancelados')) el('kpi-cancelados').textContent = c.cancelado;

  if (el('count-todos')) el('count-todos').textContent = c.todos;
  if (el('count-preparo')) el('count-preparo').textContent = c.preparo;
  if (el('count-caminho')) el('count-caminho').textContent = c.caminho;
  if (el('count-entregue')) el('count-entregue').textContent = c.entregue;
  if (el('count-cancelado')) el('count-cancelado').textContent = c.cancelado;
}

/**
 * Cria uma linha de tabela para a página de Pedidos.
 * Colunas: Pedido, Cliente, Loja, Itens, Valor, Horário, Status.
 */
function criarLinhaPedido(id, v) {
  const timestamp = v.criadoEm?.toDate ? v.criadoEm.toDate() : new Date();
  const horario = timestamp.toLocaleDateString('pt-BR') + ' ' + timestamp.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

  const status = (v.status || 'FINALIZADA').toUpperCase();
  let badgeClass = 'badge-gray';
  if (status.includes('ENTREGUE') || status.includes('FINALIZADA')) badgeClass = 'badge-green';
  if (status.includes('PREPARO')) badgeClass = 'badge-amber';
  if (status.includes('CAMINHO')) badgeClass = 'badge-blue';
  if (status.includes('CANCELAD')) badgeClass = 'badge-red';

  // Número do pedido
  const numero = v.numeroPedido ? `#P-${String(v.numeroPedido).padStart(4, '0')}` : `#P-${id.substring(0, 5).toUpperCase()}`;

  // Cliente
  let cliente = 'Consumidor';
  if (v.cliente && typeof v.cliente === 'string') cliente = v.cliente;
  else if (v.cliente?.nome) cliente = v.cliente.nome;
  else if (v.nome) cliente = v.nome;
  else if (v.nomeCliente) cliente = v.nomeCliente;
  else if (v.clienteNome) cliente = v.clienteNome;
  else if (v.usuario?.nome) cliente = v.usuario.nome;
  else if (v.user?.name) cliente = v.user.name;
  else if (v.endereco?.nome) cliente = v.endereco.nome;

  // Operador/Vendedor
  let operador = 'Caixa Local';
  if (v.operador?.nome) operador = v.operador.nome;
  else if (v.vendedor?.nome) operador = v.vendedor.nome;
  else if (typeof v.vendedor === 'string') operador = v.vendedor;

  // Itens
  const qtdItens = v.itens ? v.itens.reduce((acc, i) => acc + (i.quantidade || 1), 0) : 0;

  // Valor total (usa resumo.total conforme estrutura do PDV)
  const valorTotal = (v.resumo?.total || v.total || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  const tr = document.createElement('tr');
  tr.dataset.id = id;
  tr.innerHTML = `
    <td><strong>${escaparHtml(numero)}</strong></td>
    <td>${escaparHtml(cliente)}</td>
    <td>${escaparHtml(operador)}</td>
    <td>${qtdItens} item${qtdItens !== 1 ? 's' : ''}</td>
    <td>${valorTotal}</td>
    <td>${horario}</td>
    <td><span class="badge ${badgeClass}">${escaparHtml(status)}</span></td>
    <td>
      <div class="table-acoes">
        <button class="btn-acao btn-acao--editar" title="Ver / Editar Pedido" onclick="window.abrirModalPedido('${id}')">
          <span class="material-symbols-rounded">visibility</span>
        </button>
      </div>
    </td>
  `;
  return tr;
}

// Modal Visualizar/Editar Pedido
window.abrirModalPedido = async function (id) {
  const modal = document.getElementById('modal-pedido-detalhe');
  if (!modal) return;
  const body = document.getElementById('modal-pedido-body');
  const title = document.getElementById('modal-pedido-titulo');
  if (body) body.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:center;padding:40px;">
      <div class="spinner" style="width:32px;height:32px;border-width:3px;border-color:var(--primary-color) transparent var(--primary-color) transparent;"></div>
    </div>`;
  modal.classList.add('modal-ativo');

  try {
    const snap = await getDoc(doc(db, 'pedidos', id));
    if (!snap.exists()) {
      body.innerHTML = `<p style="text-align:center;color:var(--danger-color);padding:20px;">Pedido não encontrado.</p>`;
      return;
    }
    const v = snap.data();
    const timestamp = v.criadoEm?.toDate ? v.criadoEm.toDate() : new Date();
    const numero = v.numeroPedido ? `#P-${String(v.numeroPedido).padStart(4, '0')}` : `#P-${id.substring(0, 5).toUpperCase()}`;
    if (title) title.textContent = `Pedido ${numero}`;

    let cliente = 'Consumidor';
    if (v.cliente && typeof v.cliente === 'string') cliente = v.cliente;
    else if (v.cliente?.nome) cliente = v.cliente.nome;
    else if (v.nome) cliente = v.nome;
    else if (v.nomeCliente) cliente = v.nomeCliente;
    else if (v.clienteNome) cliente = v.clienteNome;
    else if (v.usuario?.nome) cliente = v.usuario.nome;
    else if (v.user?.name) cliente = v.user.name;
    else if (v.endereco?.nome) cliente = v.endereco.nome;
    const operador = v.operador?.nome || 'Caixa Local';
    const statusAtual = (v.status || 'FINALIZADA').toUpperCase();

    const statusOpcoes = ['FINALIZADA', 'EM PREPARO', 'A CAMINHO', 'ENTREGUE', 'CANCELADA'];

    // Formata itens
    const itensHtml = v.itens && v.itens.length > 0
      ? v.itens.map(item => `
        <tr>
          <td style="padding:8px 12px;">${escaparHtml(item.nome || '')}</td>
          <td style="padding:8px 12px;text-align:center;">${item.quantidade || 1}</td>
          <td style="padding:8px 12px;text-align:right;">${(item.precoUnitario || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</td>
          <td style="padding:8px 12px;text-align:right;font-weight:600;">${(item.subtotal || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</td>
        </tr>`).join('')
      : `<tr><td colspan="4" style="padding:12px;text-align:center;color:var(--text-muted);">Nenhum item</td></tr>`;

    // Formas de pagamento
    const pagIcons = { DINHEIRO: 'payments', PIX: 'pix', DEBITO: 'credit_card', CREDITO: 'credit_score' };
    const pagHtml = v.pagamento && v.pagamento.length > 0
      ? v.pagamento.map(p => `
        <div style="display:flex;align-items:center;gap:6px;font-size:13px;">
          <span class="material-symbols-rounded" style="font-size:16px;color:var(--primary-color);">${pagIcons[p.tipo] || 'payment'}</span>
          <span>${escaparHtml(p.tipo)}</span>
          <strong style="margin-left:auto;">${(p.valor || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</strong>
        </div>`).join('')
      : '<span style="color:var(--text-muted);font-size:13px;">Não informado</span>';

    const resumo = v.resumo || {};
    const desconto = resumo.desconto || 0;
    const total = resumo.total || v.total || 0;
    const subtotal = resumo.subtotal || total;

    body.innerHTML = `
      <!-- Info geral -->
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:20px;">
        <div class="stat-card" style="padding:14px;">
          <div class="stat-info">
            <span class="stat-label">Cliente</span>
            <span style="font-weight:600;font-size:14px;">${escaparHtml(cliente)}</span>
          </div>
        </div>
        <div class="stat-card" style="padding:14px;">
          <div class="stat-info">
            <span class="stat-label">Operador</span>
            <span style="font-weight:600;font-size:14px;">${escaparHtml(operador)}</span>
          </div>
        </div>
        <div class="stat-card" style="padding:14px;">
          <div class="stat-info">
            <span class="stat-label">Data / Hora</span>
            <span style="font-weight:600;font-size:14px;">${timestamp.toLocaleDateString('pt-BR')} às ${timestamp.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
          </div>
        </div>
        <div class="stat-card" style="padding:14px;">
          <div class="stat-info">
            <span class="stat-label">Origem</span>
            <span style="font-weight:600;font-size:14px;">${escaparHtml(v.origem || 'PDV')}</span>
          </div>
        </div>
      </div>

      <!-- Itens -->
      <h4 style="font-size:14px;font-weight:600;margin-bottom:8px;color:var(--text-muted);text-transform:uppercase;letter-spacing:.05em;">Itens do Pedido</h4>
      <div class="table-wrapper" style="margin-bottom:20px;border-radius:10px;overflow:hidden;">
        <table style="width:100%;">
          <thead><tr>
            <th style="padding:8px 12px;text-align:left;">Produto</th>
            <th style="padding:8px 12px;text-align:center;">Qtd</th>
            <th style="padding:8px 12px;text-align:right;">Preço Unit.</th>
            <th style="padding:8px 12px;text-align:right;">Subtotal</th>
          </tr></thead>
          <tbody>${itensHtml}</tbody>
        </table>
      </div>

      <!-- Resumo financeiro -->
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:20px;">
        <div>
          <h4 style="font-size:14px;font-weight:600;margin-bottom:10px;color:var(--text-muted);text-transform:uppercase;letter-spacing:.05em;">Resumo Financeiro</h4>
          <div style="display:flex;flex-direction:column;gap:6px;font-size:13px;">
            <div style="display:flex;justify-content:space-between;">
              <span style="color:var(--text-muted);">Subtotal bruto</span>
              <span>${subtotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</span>
            </div>
            ${desconto > 0 ? `<div style="display:flex;justify-content:space-between;">
              <span style="color:var(--text-muted);">Desconto</span>
              <span style="color:#c62828;">- ${desconto.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</span>
            </div>` : ''}
            ${v.troco > 0 ? `<div style="display:flex;justify-content:space-between;">
              <span style="color:var(--text-muted);">Troco</span>
              <span>${(v.troco || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</span>
            </div>` : ''}
            <div style="display:flex;justify-content:space-between;font-weight:700;font-size:15px;border-top:1px solid var(--border);padding-top:6px;margin-top:4px;">
              <span>Total</span>
              <span style="color:var(--primary-color);">${total.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</span>
            </div>
          </div>
        </div>
        <div>
          <h4 style="font-size:14px;font-weight:600;margin-bottom:10px;color:var(--text-muted);text-transform:uppercase;letter-spacing:.05em;">Pagamento</h4>
          <div style="display:flex;flex-direction:column;gap:8px;">${pagHtml}</div>
        </div>
      </div>

      <!-- Alterar Status -->
      <h4 style="font-size:14px;font-weight:600;margin-bottom:10px;color:var(--text-muted);text-transform:uppercase;letter-spacing:.05em;">Alterar Status</h4>
      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:4px;">
        ${statusOpcoes.map(s => {
      let cor = '#6b7280';
      if (s.includes('PREPARO')) cor = '#f59e0b';
      else if (s.includes('CAMINHO')) cor = '#3b82f6';
      else if (s.includes('ENTREGUE') || s.includes('FINALIZADA')) cor = '#16a34a';
      else if (s.includes('CANCELAD')) cor = '#dc2626';
      const isAtivo = s === statusAtual;
      return `<button onclick="window.atualizarStatusPedido('${id}','${s}',this)" 
            style="padding:8px 16px;border-radius:20px;font-size:13px;font-weight:600;cursor:pointer;border:2px solid ${cor};
            background:${isAtivo ? cor : 'transparent'};color:${isAtivo ? '#fff' : cor};transition:all .2s;">${s}</button>`;
    }).join('')}
      </div>
    `;
  } catch (e) {
    console.error('[Pedidos] Erro ao abrir modal:', e);
    body.innerHTML = `<p style="text-align:center;color:var(--danger-color);padding:20px;">Erro ao carregar pedido.</p>`;
  }
};

window.atualizarStatusPedido = async function (id, novoStatus, btn) {
  const btns = btn.closest('div').querySelectorAll('button');
  btns.forEach(b => b.disabled = true);
  try {
    await updateDoc(doc(db, 'pedidos', id), { status: novoStatus });
    // Atualiza visuais dos botões
    btns.forEach(b => {
      const s = b.textContent.trim();
      let cor = '#6b7280';
      if (s.includes('PREPARO')) cor = '#f59e0b';
      else if (s.includes('CAMINHO')) cor = '#3b82f6';
      else if (s.includes('ENTREGUE') || s.includes('FINALIZADA')) cor = '#16a34a';
      else if (s.includes('CANCELAD')) cor = '#dc2626';
      const isAtivo = s === novoStatus;
      b.style.background = isAtivo ? cor : 'transparent';
      b.style.color = isAtivo ? '#fff' : cor;
      b.disabled = false;
    });
    // Mostra feedback rápido
    const fb = document.createElement('div');
    fb.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);background:#16a34a;color:#fff;padding:10px 24px;border-radius:30px;font-size:13px;font-weight:600;z-index:9999;box-shadow:0 4px 16px rgba(0,0,0,.2);';
    fb.textContent = `Status atualizado para: ${novoStatus}`;
    document.body.appendChild(fb);
    setTimeout(() => fb.remove(), 2800);
  } catch (e) {
    console.error('[Pedidos] Erro ao atualizar status:', e);
    btns.forEach(b => b.disabled = false);
    alert('Erro ao atualizar status. Verifique o console.');
  }
};

window.fecharModalPedido = function () {
  const modal = document.getElementById('modal-pedido-detalhe');
  if (modal) modal.classList.remove('modal-ativo');
};

/**
 * Re-configura a lógica de filtros de status na tela de Pedidos.
 * (Substitui a lógica do inline script para funcionar com dados dinâmicos)
 */
function configurarFiltrosPedidos() {
  const botoes = document.querySelectorAll('.filtro-btn');
  const tbody = document.getElementById('pedidosTableBody');
  if (!tbody) return;

  const mapaFiltro = {
    todos: null,
    preparo: 'preparo',
    caminho: 'caminho',
    entregue: 'entregue',
    cancelado: 'cancelado',
  };

  botoes.forEach(btn => {
    // Remove listeners antigos para evitar duplicação
    const novoBtn = btn.cloneNode(true);
    btn.parentNode.replaceChild(novoBtn, btn);

    novoBtn.addEventListener('click', () => {
      botoes.forEach(b => b.classList.remove('ativo')); // Isso não vai funcionar com cloneNodes sem re-selecionar
      document.querySelectorAll('.filtro-btn').forEach(b => b.classList.remove('ativo'));
      novoBtn.classList.add('ativo');

      const filtro = novoBtn.getAttribute('data-filtro');
      const termo = mapaFiltro[filtro];

      const linhas = tbody.querySelectorAll('tr');
      linhas.forEach(linha => {
        if (!termo) {
          linha.style.display = '';
        } else {
          const badge = linha.querySelector('.badge');
          const statusTexto = badge ? badge.textContent.trim().toLowerCase() : '';

          // Lógica especial para 'entregue' que pode ser 'FINALIZADA'
          let match = statusTexto.includes(termo);
          if (termo === 'entregue' && statusTexto.includes('finalizada')) match = true;

          linha.style.display = match ? '' : 'none';
        }
      });
    });
  });
}

// ─────────────────────────────────────────────
// FIRESTORE: DASHBOARD (VISÃO GERAL)
// ─────────────────────────────────────────────

let unsubscribeDashboard = null;

function carregarDashboardDoFirestore() {
  if (unsubscribeDashboard) {
    unsubscribeDashboard();
    unsubscribeDashboard = null;
  }

  // Define as datas alvo
  const hoje = new Date();
  const hojeStr = formatYYYYMMDD(hoje);
  const inicioHoje = new Date(hojeStr + 'T00:00:00');
  const fimHoje = new Date(hojeStr + 'T23:59:59');

  // Últimos 7 dias para o gráfico
  const data7DiasAtras = new Date(hoje);
  data7DiasAtras.setDate(data7DiasAtras.getDate() - 6);
  const inicioSemana = new Date(formatYYYYMMDD(data7DiasAtras) + 'T00:00:00');

  // Consulta por todas as vendas dos últimos 7 dias (para KPIs e gráficos)
  const q = query(
    collection(db, 'vendas'), // Usando a coleção "vendas" oficial
    where('criadoEm', '>=', inicioSemana),
    orderBy('criadoEm', 'desc')
  );

  unsubscribeDashboard = onSnapshot(q, (snapshot) => {
    let vendasHojeValor = 0;
    let vendasOntemValor = 0;
    let pedidosHojeQtd = 0;
    let pedidosOntemQtd = 0;
    let canceladosHojeQtd = 0;
    let canceladosOntemQtd = 0;
    let totalSemanaValor = 0;
    let totalSemanaQtd = 0;

    const vendasPorDia = {};
    const produtosContagem = {}; // Para ranking
    const arrUltimosPedidos = []; // Apenas os 6 de hoje

    // Inicializa o dicionário dos 7 dias para o gráfico
    for (let i = 6; i >= 0; i--) {
      const d = new Date(hoje);
      d.setDate(d.getDate() - i);
      const strDia = formatYYYYMMDD(d);
      vendasPorDia[strDia] = 0;
    }

    const ontemStr = formatYYYYMMDD(new Date(hoje.getTime() - 86400000));

    snapshot.forEach(doc => {
      const v = doc.data();
      const status = (v.status || 'FINALIZADA').toUpperCase();
      const timestamp = v.criadoEm?.toDate ? v.criadoEm.toDate() : null;
      if (!timestamp) return;

      const vStr = formatYYYYMMDD(timestamp);
      const valorBase = (v.resumo?.total || v.total || 0);

      // Agrega gráfico
      if (vendasPorDia[vStr] !== undefined && status !== 'CANCELADO' && status !== 'CANCELADA') {
        vendasPorDia[vStr] += valorBase;
      }

      // Agrega produtos vendidos na semana
      if (status !== 'CANCELADO' && status !== 'CANCELADA' && v.itens && v.itens.length > 0) {
        v.itens.forEach(item => {
          if (!produtosContagem[item.nome]) produtosContagem[item.nome] = 0;
          produtosContagem[item.nome] += parseFloat(item.quantidade || 0);
        });
      }

      // Agrega KPIs
      if (vStr === hojeStr) {
        if (status === 'CANCELADO' || status === 'CANCELADA') {
          canceladosHojeQtd++;
        } else {
          vendasHojeValor += valorBase;
          pedidosHojeQtd++;
          totalSemanaValor += valorBase;
          totalSemanaQtd++;
        }
        if (arrUltimosPedidos.length < 6) {
          arrUltimosPedidos.push({ id: doc.id, ...v, timestamp });
        }
      } else if (vStr === ontemStr) {
        if (status === 'CANCELADO' || status === 'CANCELADA') {
          canceladosOntemQtd++;
        } else {
          vendasOntemValor += valorBase;
          pedidosOntemQtd++;
          totalSemanaValor += valorBase;
          totalSemanaQtd++;
        }
      } else {
        if (status !== 'CANCELADO' && status !== 'CANCELADA') {
          totalSemanaValor += valorBase;
          totalSemanaQtd++;
        }
      }
    });

    // 1. Atualizar KPIs
    atualizarKPIsDashboard(vendasHojeValor, vendasOntemValor, pedidosHojeQtd, pedidosOntemQtd, canceladosHojeQtd, canceladosOntemQtd, totalSemanaValor, totalSemanaQtd);

    // 2. Atualizar Tabela Últimos Pedidos
    atualizarTabelaUltimosPedidos(arrUltimosPedidos);

    // 3. Atualizar Gráfico de Barras (7 dias)
    atualizarGraficoDashboard(vendasPorDia, hoje);

    // 4. Atualizar Produtos mais vendidos
    atualizarTopProdutos(produtosContagem);

  }, (erro) => {
    console.error('[Hortifrut] Erro ao carregar dashboard:', erro);
  });
}

function atualizarKPIsDashboard(vHoje, vOntem, pHoje, pOntem, cHoje, cOntem, totalSemValor, totalSemQtd) {
  // Helpers
  const el = (id) => document.getElementById(id);
  const percentChange = (hoje, ontem) => {
    if (ontem === 0) return hoje > 0 ? '+100%' : '0%';
    const diff = ((hoje - ontem) / ontem) * 100;
    return diff > 0 ? `▲ ${Math.abs(diff).toFixed(0)}%` : diff < 0 ? `▼ ${Math.abs(diff).toFixed(0)}%` : '0%';
  };

  // Vendas Hoje
  if (el('dash-kpi-vendas-hoje')) {
    el('dash-kpi-vendas-hoje').textContent = vHoje.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    el('dash-kpi-vendas-hoje-sub').innerHTML = percentChange(vHoje, vOntem) + ' vs ontem';
  }

  // Pedidos
  if (el('dash-kpi-pedidos')) {
    el('dash-kpi-pedidos').textContent = pHoje;
    const pDiff = pHoje - pOntem;
    el('dash-kpi-pedidos-sub').innerHTML = (pDiff >= 0 ? `▲ ${pDiff} novos` : (pDiff < 0 ? `▼ ${Math.abs(pDiff)} vs ontem` : '0 vs ontem'));
  }

  // Ticket Médio
  const tmHoje = pHoje > 0 ? vHoje / pHoje : 0;
  const tmSemana = totalSemQtd > 0 ? totalSemValor / totalSemQtd : 0;

  if (el('dash-kpi-ticket')) {
    el('dash-kpi-ticket').textContent = tmHoje.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    el('dash-kpi-ticket-sub').innerHTML = percentChange(tmHoje, tmSemana) + ' vs média semanal';
  }

  // Cancelados
  if (el('dash-kpi-cancelados')) {
    el('dash-kpi-cancelados').textContent = cHoje;
    const cDiff = cHoje - cOntem;
    el('dash-kpi-cancelados-sub').innerHTML = (cDiff >= 0 ? `▲ ${cDiff}` : `▼ ${Math.abs(cDiff)}`) + ' vs ontem';
  }
}

function atualizarTabelaUltimosPedidos(pedidos) {
  const tbody = document.getElementById('dash-ultimos-pedidos');
  if (!tbody) return;
  tbody.innerHTML = '';

  if (pedidos.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;padding:12px;color:var(--text-muted);">Nenhum pedido hoje</td></tr>`;
    return;
  }

  pedidos.forEach(v => {
    const numero = v.numeroVenda ? `#${String(v.numeroVenda).padStart(4, '0')}` : `#${v.id.substring(0, 5).toUpperCase()}`;
    const cliente = v.cliente?.nome || (typeof v.cliente === 'string' && v.cliente ? v.cliente : 'Balcão');
    const valor = (v.resumo?.total || v.total || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    const status = (v.status || 'FINALIZADA').toUpperCase();

    let badgeClass = 'badge-gray';
    if (status.includes('ENTREGUE') || status.includes('FINALIZADA')) badgeClass = 'badge-green';
    if (status.includes('PREPARO')) badgeClass = 'badge-amber';
    if (status.includes('CAMINHO')) badgeClass = 'badge-blue';
    if (status.includes('CANCELAD')) badgeClass = 'badge-red';

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><strong>${escaparHtml(numero)}</strong></td>
      <td>${escaparHtml(cliente)}</td>
      <td>${valor}</td>
      <td><span class="badge ${badgeClass}">${escaparHtml(status)}</span></td>
    `;
    tbody.appendChild(tr);
  });
}

function atualizarGraficoDashboard(vendasPorDia, hoje) {
  const barChart = document.getElementById('dash-bar-chart');
  const barLabels = document.getElementById('dash-bar-labels');
  if (!barChart || !barLabels) return;

  const dias = Object.keys(vendasPorDia).sort(); // YYYY-MM-DD
  const maxValue = Math.max(...Object.values(vendasPorDia), 1); // Evitar divisao por zero

  const diasDaSemanaCortos = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

  let barrasHtml = '';
  let labelsHtml = '';

  dias.forEach((dia, index) => {
    const isToday = index === dias.length - 1;
    const pct = Math.max((vendasPorDia[dia] / maxValue) * 100, 2); // min 2% p visibilidade

    const [y, m, d] = dia.split('-');
    const objDate = new Date(dia + 'T12:00:00'); // Evita bug de fuso
    const nameDia = diasDaSemanaCortos[objDate.getDay()];

    const vFormat = vendasPorDia[dia].toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

    barrasHtml += `<div class="mini-bar ${isToday ? 'highlight' : ''}" style="height:${pct}%" title="${nameDia}: ${vFormat}"></div>`;
    labelsHtml += `<span>${nameDia}</span>`;
  });

  barChart.innerHTML = barrasHtml;
  barLabels.innerHTML = labelsHtml;
}

function atualizarTopProdutos(produtosContagem) {
  const container = document.getElementById('dash-top-produtos');
  if (!container) return;

  // Ordena por qtd vendida
  const arr = Object.keys(produtosContagem).map(nome => ({
    nome,
    qtd: produtosContagem[nome]
  })).sort((a, b) => b.qtd - a.qtd);

  const top4 = arr.slice(0, 4);
  const totalVendidosTop = top4.reduce((acc, curr) => acc + curr.qtd, 0);

  if (top4.length === 0) {
    container.innerHTML = `<p style="color:var(--text-muted);font-size:13px;text-align:center;">Sem produtos vendidos na semana</p>`;
    return;
  }

  let html = '';
  top4.forEach(p => {
    // Calcula o percentual em relação ao total do Top 4 (apenas para exibição das barras)
    const pct = totalVendidosTop > 0 ? (p.qtd / totalVendidosTop) * 100 : 0;

    html += `
      <div>
          <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:6px;">
              <span>${escaparHtml(p.nome)} <small style="color:var(--text-muted)">(${p.qtd} un)</small></span><strong>${Math.round(pct)}%</strong>
          </div>
          <div class="progress-bar-wrap">
              <div class="progress-bar-fill" style="width:${pct.toFixed(1)}%"></div>
          </div>
      </div>
    `;
  });

  container.innerHTML = html;
}

// ─────────────────────────────────────────────
// FIRESTORE: ORÇAMENTOS (NOVO ORÇAMENTO)
// ─────────────────────────────────────────────

let itensOrcamento = [];
let clienteOrcamentoSelecionado = null;
let ultimosProdutosBuscaOrcamento = [];

// Inicializa eventos ao abrir a tela de orçamentos ou o modal
function configurarModalNovoOrcamento() {
  const inputBusca = document.getElementById('busca-produto-orcamento');
  if (inputBusca) {
    let debounceTimer;
    inputBusca.addEventListener('input', (e) => {
      clearTimeout(debounceTimer);
      const termo = e.target.value.trim();
      if (termo.length === 0) {
        ultimosProdutosBuscaOrcamento = [];
        const wrapperBusca = document.getElementById('wrapper-resultado-busca');
        if (wrapperBusca) wrapperBusca.style.display = 'none';
        return;
      }
      debounceTimer = setTimeout(() => {
        buscarProdutoOrcamento(termo);
      }, 300);
    });

    inputBusca.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (ultimosProdutosBuscaOrcamento.length === 1) {
          const itemDivs = document.querySelectorAll('#resultado-busca-orcamento > div > div');
          if (itemDivs.length === 1) {
            itemDivs[0].click();
          }
        }
      }
    });

    // Ocultar wrapper ao clicar fora
    document.addEventListener('click', (e) => {
      const wrapperBusca = document.getElementById('wrapper-resultado-busca');
      if (wrapperBusca && !inputBusca.contains(e.target) && !wrapperBusca.contains(e.target)) {
        wrapperBusca.style.display = 'none';
      }
    });

    // Mostrar wrapper novamente se clicar no input já com texto
    inputBusca.addEventListener('focus', () => {
      if (inputBusca.value.trim().length > 0) {
        const wrapperBusca = document.getElementById('wrapper-resultado-busca');
        if (wrapperBusca) wrapperBusca.style.display = 'block';
      }
    });
  }

  const inputDesconto = document.getElementById('orc-desconto');
  if (inputDesconto) {
    inputDesconto.addEventListener('input', renderizarTotaisOrcamento);
  }
}

function abrirModalNovoOrcamento() {
  // Reseta estado
  itensOrcamento = [];
  clienteOrcamentoSelecionado = null;
  atualizarHeaderClienteOrcamento();
  renderizarItensOrcamento();

  const inputBusca = document.getElementById('busca-produto-orcamento');
  if (inputBusca) inputBusca.value = '';
  const wrapperBusca = document.getElementById('wrapper-resultado-busca');
  if (wrapperBusca) wrapperBusca.style.display = 'none';

  document.getElementById('resultado-busca-orcamento').innerHTML = `
    <div class="consulta-vazio" style="padding: 30px; text-align: center; color: var(--text-muted);">
        <span class="material-symbols-rounded" style="font-size:32px; opacity:0.5;">inventory_2</span>
        <p style="margin-top:8px; font-size:13px;">Digite para buscar um produto</p>
    </div>
  `;

  const inputDesconto = document.getElementById('orc-desconto');
  if (inputDesconto) inputDesconto.value = '0.00';

  const modal = document.getElementById('modal-novo-orcamento');
  if (modal) {
    modal.classList.add('modal-ativo');
    configurarModalNovoOrcamento();
    setTimeout(() => { if (inputBusca) inputBusca.focus(); }, 100);
  }
}

function fecharModalNovoOrcamento() {
  const modal = document.getElementById('modal-novo-orcamento');
  if (modal) modal.classList.remove('modal-ativo');
}

function buscarProdutoOrcamento(termo) {
  const resultadoDiv = document.getElementById('resultado-busca-orcamento');
  const wrapperBusca = document.getElementById('wrapper-resultado-busca');
  if (!resultadoDiv) return;

  if (wrapperBusca) wrapperBusca.style.display = 'block';

  const busca = termo.trim().toLowerCase();
  if (busca.length < 3) {
    resultadoDiv.innerHTML = `
      <div class="consulta-vazio" style="padding: 30px; text-align: center; color: var(--text-muted);">
          <span class="material-symbols-rounded" style="font-size:32px; opacity:0.5;">inventory_2</span>
          <p style="margin-top:8px; font-size:13px;">${busca.length > 0 ? `Digite mais ${3 - busca.length} letra(s)...` : 'Digite para buscar um produto'}</p>
      </div>`;
    return;
  }

  // Utilizar a lista global "todosProdutos" carregada no script.js se existir.
  // Caso não exista ou esteja vazia, precisamos buscar do firestore.
  // Pela arquitetura, as categorias são carregadas, mas os produtos talvez não.
  // Vamos buscar diretamente do Firestore para garantir precisão no orçamento.
  resultadoDiv.innerHTML = `
    <div style="padding: 20px; text-align: center;">
      <div class="spinner" style="width:24px;height:24px;border-width:3px;border-color:var(--primary-color) transparent var(--primary-color) transparent;"></div>
    </div>`;

  const q = query(collection(db, 'produtos'), where('status', '==', 'Ativo'));
  getDocs(q).then(snap => {
    const encontrados = [];
    const termoUpper = busca.toUpperCase();

    // Normalização para ignorar acentos
    const normalizar = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const termoNorm = normalizar(busca);

    snap.forEach(doc => {
      const p = { id: doc.id, ...doc.data() };

      const codCurto = p.id.slice(-6).toUpperCase();
      const passaCod = (
        (p.codigo && p.codigo.toUpperCase().includes(termoUpper)) ||
        (p.codigoBarras && p.codigoBarras.toUpperCase().includes(termoUpper)) ||
        codCurto.includes(termoUpper)
      );
      const passaNome = p.nome && normalizar(p.nome).includes(termoNorm);

      if (passaCod || passaNome) encontrados.push(p);
    });

    ultimosProdutosBuscaOrcamento = encontrados;
    renderizarBuscaProdutoOrcamento(encontrados);
  }).catch(erro => {
    console.error('Erro ao buscar produtos:', erro);
    resultadoDiv.innerHTML = `<p style="padding:15px; color:var(--danger-color); text-align:center;">Erro ao buscar produtos.</p>`;
  });
}

function renderizarBuscaProdutoOrcamento(lista) {
  const resultadoDiv = document.getElementById('resultado-busca-orcamento');
  if (!resultadoDiv) return;
  resultadoDiv.innerHTML = '';

  if (lista.length === 0) {
    resultadoDiv.innerHTML = `
      <div class="consulta-vazio" style="padding: 30px; text-align: center; color: var(--text-muted);">
          <span class="material-symbols-rounded" style="font-size:32px; opacity:0.5;">search_off</span>
          <p style="margin-top:8px; font-size:13px;">Nenhum produto encontrado</p>
      </div>`;
    return;
  }

  const container = document.createElement('div');
  container.style.display = 'flex';
  container.style.flexDirection = 'column';

  lista.forEach(p => {
    const item = document.createElement('div');
    item.style.padding = '10px 15px';
    item.style.borderBottom = '1px solid var(--border-color)';
    item.style.display = 'flex';
    item.style.justifyContent = 'space-between';
    item.style.alignItems = 'center';
    item.style.cursor = 'pointer';
    item.style.transition = 'background 0.2s';

    item.addEventListener('mouseover', () => item.style.background = 'var(--bg-color)');
    item.addEventListener('mouseout', () => item.style.background = 'transparent');

    const precoFormatado = (p.precoVenda || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    const codExib = p.codigoBarras || p.codigo || p.id.slice(-6).toUpperCase();

    item.innerHTML = `
      <div>
        <div style="font-weight: 500; font-size: 13px; color: var(--text-color);">${escaparHtml(p.nome)}</div>
        <div style="font-size: 11px; color: var(--text-muted); display:flex; gap: 8px;">
          <span>Cód: ${escaparHtml(codExib)}</span>
          ${p.estoque != null ? `<span>Estq: ${p.estoque}</span>` : ''}
        </div>
      </div>
      <div style="font-weight: 600; color: var(--primary-color); font-size: 13px;">
        ${precoFormatado}
      </div>
    `;

    item.addEventListener('click', () => {
      adicionarItemOrcamento(p);
      const inputBusca = document.getElementById('busca-produto-orcamento');
      if (inputBusca) {
        inputBusca.value = '';
        inputBusca.focus();
      }
      const wrapperBusca = document.getElementById('wrapper-resultado-busca');
      if (wrapperBusca) wrapperBusca.style.display = 'none';

      resultadoDiv.innerHTML = `
        <div class="consulta-vazio" style="padding: 30px; text-align: center; color: var(--text-muted);">
            <span class="material-symbols-rounded" style="font-size:32px; opacity:0.5;">inventory_2</span>
            <p style="margin-top:8px; font-size:13px;">Digite para buscar outro produto</p>
        </div>
      `;
    });

    container.appendChild(item);
  });

  resultadoDiv.appendChild(container);
}

function adicionarItemOrcamento(produto) {
  const preco = produto.precoVenda || 0;

  // Verifica se já existe no carrinho para somar a qtd
  const existente = itensOrcamento.find(i => i.produtoId === produto.id);
  if (existente) {
    existente.quantidade += 1;
    existente.subtotal = existente.quantidade * preco;
  } else {
    itensOrcamento.push({
      produtoId: produto.id,
      nome: produto.nome,
      codigo: produto.codigoBarras || produto.codigo || produto.id.slice(-6).toUpperCase(),
      precoUnitario: preco,
      quantidade: 1,
      subtotal: preco,
      fotoUrl: produto.fotoUrl || (produto.fotos && produto.fotos[0]) || ''
    });
  }

  renderizarItensOrcamento();
}

function removerItemOrcamento(index) {
  itensOrcamento.splice(index, 1);
  renderizarItensOrcamento();
}

function atualizarQuantidadeOrcamento(index, novaQtd) {
  const qtd = parseFloat(novaQtd);
  if (isNaN(qtd) || qtd <= 0) return;

  itensOrcamento[index].quantidade = qtd;
  itensOrcamento[index].subtotal = qtd * itensOrcamento[index].precoUnitario;
  renderizarItensOrcamento();
}

function renderizarItensOrcamento() {
  const tbody = document.getElementById('lista-itens-orcamento');
  if (!tbody) return;
  tbody.innerHTML = '';

  if (itensOrcamento.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align: center; padding: 20px; color: var(--text-muted);">Nenhum item adicionado.</td></tr>`;
    renderizarTotaisOrcamento();
    return;
  }

  itensOrcamento.forEach((item, index) => {
    const tr = document.createElement('tr');
    tr.style.borderBottom = '1px solid var(--border-color)';
    tr.innerHTML = `
      <td style="padding-left: 20px;">
        <div style="line-height:1.3;">
          <div style="font-size:13px; font-weight:500; color:var(--text-color);">${escaparHtml(item.nome)}</div>
          <div style="font-size:11px; color:var(--text-muted);">Cód: ${escaparHtml(item.codigo)} &nbsp;|&nbsp; ${item.precoUnitario.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} / un</div>
        </div>
      </td>
      <td style="text-align: center;">
        <input type="number" step="1" min="1" value="${item.quantidade}" onchange="atualizarQuantidadeOrcamento(${index}, this.value)" style="width: 55px; text-align: center; padding: 5px 4px; border: 1px solid var(--border-color); border-radius: 4px; font-size:13px;">
      </td>
      <td style="text-align: right; font-weight:600; color:var(--primary-color); padding-right:16px;">
        ${item.subtotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
      </td>
      <td style="text-align: center;">
        <button class="btn-icon" onclick="removerItemOrcamento(${index})" style="color:var(--danger-color); background-color:#ffebee; border-radius:8px; width:32px; height:32px; display:inline-flex; align-items:center; justify-content:center; transition:background 0.2s; border:none; cursor:pointer;" onmouseover="this.style.backgroundColor='#ffcdd2'" onmouseout="this.style.backgroundColor='#ffebee'"><span class="material-symbols-rounded" style="font-size:18px;">delete</span></button>
      </td>
    `;
    tbody.appendChild(tr);
  });

  renderizarTotaisOrcamento();
}

function renderizarTotaisOrcamento() {
  const subtotal = itensOrcamento.reduce((acc, i) => acc + i.subtotal, 0);

  let desconto = 0;
  const inputDesconto = document.getElementById('orc-desconto');
  if (inputDesconto) {
    desconto = parseFloat(inputDesconto.value) || 0;
  }

  const total = Math.max(0, subtotal - desconto);

  const subEl = document.getElementById('orc-subtotal');
  const totEl = document.getElementById('orc-total');

  if (subEl) subEl.textContent = subtotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  if (totEl) totEl.textContent = total.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

// ─────────────────────────────────────────────
// CLIENTE NO ORÇAMENTO
// ─────────────────────────────────────────────

function abrirModalBuscaClienteOrcamento() {
  // Como o modal de seleção de cliente não foi completamente abstraído do PDV para uso global no HTML da SPA,
  // Podemos criar um prompt simples, ou uma mini busca no próprio painel esquerdo.
  // Para manter fidelidade, faremos uma troca temporária do painel esquerdo.

  const painelEsq = document.querySelector('.orcamento-painel-esq');
  if (!painelEsq) return;

  // Salva o HTML original para restaurar depois
  if (!painelEsq.dataset.originalHTML) {
    painelEsq.dataset.originalHTML = painelEsq.innerHTML;
  }

  painelEsq.innerHTML = `
    <!-- Cabeçalho -->
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
      <div style="display:flex; align-items:center; gap:8px;">
        <span class="material-symbols-rounded" style="font-size:18px; color:var(--green-main);">person_search</span>
        <span style="font-size:14px; font-weight:600; color:var(--text-color);">Buscar Cliente</span>
      </div>
      <button onclick="fecharBuscaClienteOrcamento()" style="display:flex;align-items:center;gap:4px;padding:5px 10px;border-radius:20px;border:1px solid var(--border-color);background:transparent;color:var(--text-muted);font-size:12px;cursor:pointer;">
        <span class="material-symbols-rounded" style="font-size:14px;">arrow_back</span> Voltar
      </button>
    </div>

    <!-- Campo de busca -->
    <div style="position:relative; width:100%;">
      <span class="material-symbols-rounded" style="position:absolute;left:12px;top:50%;transform:translateY(-50%);font-size:18px;color:var(--text-muted);pointer-events:none;">search</span>
      <input type="text" id="busca-cli-orc" placeholder="Digite o nome ou telefone..."
        autocomplete="off"
        style="width:100%;padding:10px 12px 10px 38px;border:1.5px solid var(--border-color);border-radius:8px;font-size:13px;outline:none;box-sizing:border-box;background:var(--bg-color);color:var(--text-color);transition:border-color .15s;"
        onfocus="this.style.borderColor='var(--green-main)'"
        onblur="this.style.borderColor='var(--border-color)'"
      >
    </div>

    <!-- Resultados -->
    <div id="resultado-cli-orc" style="margin-top:10px; border:1px solid var(--border-color); border-radius:8px; overflow-y:auto; max-height:320px; background:var(--card-bg);">
      <div style="padding:30px; text-align:center; color:var(--text-muted);">
        <span class="material-symbols-rounded" style="font-size:32px;display:block;opacity:.4;margin-bottom:6px;">group</span>
        <span style="font-size:13px;">Digite para buscar um cliente</span>
      </div>
    </div>
  `;


  // Listener para busca de cliente
  const inputBuscaCli = document.getElementById('busca-cli-orc');
  let debounceCli;
  inputBuscaCli.addEventListener('input', (e) => {
    clearTimeout(debounceCli);
    const termo = e.target.value.trim();
    debounceCli = setTimeout(() => {
      if (termo.length < 3) {
        document.getElementById('resultado-cli-orc').innerHTML = `<p style="padding:20px; text-align:center; color:var(--text-muted); font-size:13px;">Digite mais letras...</p>`;
        return;
      }

      document.getElementById('resultado-cli-orc').innerHTML = `<div style="padding:20px;text-align:center;"><div class="spinner" style="width:20px;height:20px;"></div></div>`;

      // Busca no Firebase
      const q = query(collection(db, 'clientes'), where('status', '==', 'Ativo'));
      getDocs(q).then(snap => {
        const enc = [];
        const termoUp = termo.toUpperCase();
        snap.forEach(doc => {
          const c = { id: doc.id, ...doc.data() };
          if ((c.nome && c.nome.toUpperCase().includes(termoUp)) || (c.telefone && c.telefone.includes(termo))) {
            enc.push(c);
          }
        });

        let htmlCli = '';
        if (enc.length === 0) {
          htmlCli = `<div style="padding:30px; text-align:center; color:var(--text-muted);">
            <span class="material-symbols-rounded" style="font-size:32px;display:block;opacity:.4;margin-bottom:6px;">person_off</span>
            <span style="font-size:13px;">Nenhum cliente encontrado.</span>
          </div>`;
        } else {
          enc.forEach(c => {
            const inicial = (c.nome || '?').charAt(0).toUpperCase();
            const corAvatar = '#3d8b37';
            htmlCli += `
              <div
                onclick='selecionarClienteOrcamento(${JSON.stringify(c).replace(/'/g, "\\'")})'
                style="display:flex;align-items:center;gap:12px;padding:10px 14px;border-bottom:1px solid var(--border-color);cursor:pointer;transition:background .12s;"
                onmouseover="this.style.background='rgba(61,139,55,.07)'"
                onmouseout="this.style.background='transparent'"
              >
                <div style="width:34px;height:34px;border-radius:50%;background:${corAvatar};display:flex;align-items:center;justify-content:center;color:#fff;font-weight:700;font-size:14px;flex-shrink:0;">${inicial}</div>
                <div style="min-width:0;">
                  <div style="font-weight:600;font-size:13px;color:var(--text-color);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escaparHtml(c.nome)}</div>
                  <div style="font-size:11px;color:var(--text-muted);">${escaparHtml(c.telefone || 'Sem telefone')}</div>
                </div>
                <span class="material-symbols-rounded" style="font-size:16px;color:var(--text-muted);margin-left:auto;flex-shrink:0;">chevron_right</span>
              </div>
            `;
          });
        }

        document.getElementById('resultado-cli-orc').innerHTML = htmlCli;
      });
    }, 400);
  });

  inputBuscaCli.focus();
}

function fecharBuscaClienteOrcamento() {
  const painelEsq = document.querySelector('.orcamento-painel-esq');
  if (painelEsq && painelEsq.dataset.originalHTML) {
    painelEsq.innerHTML = painelEsq.dataset.originalHTML;
    configurarModalNovoOrcamento(); // Reconecta o listener de busca de produtos
  }
}

// Função invocada globalmente ao clicar via HTML
window.selecionarClienteOrcamento = function (cliente) {
  clienteOrcamentoSelecionado = cliente;
  atualizarHeaderClienteOrcamento();
  fecharBuscaClienteOrcamento();
};

function atualizarHeaderClienteOrcamento() {
  const label = document.getElementById('lbl-cliente-orcamento');
  const btn = document.getElementById('btn-buscar-cliente-orc');
  const card = document.getElementById('card-cliente-orc');
  const avatar = document.getElementById('avatar-cliente-orc');

  if (!label || !btn) return;

  if (clienteOrcamentoSelecionado) {
    const nome = clienteOrcamentoSelecionado.nome || '?';
    const inicial = nome.charAt(0).toUpperCase();

    // Avatar: inicial colorida
    if (avatar) {
      avatar.style.background = 'var(--green-main)';
      avatar.style.color = '#fff';
      avatar.innerHTML = `<span style="font-size:16px; font-weight:700;">${inicial}</span>`;
    }

    // Card: borda sólida verde + fundo levemente esverdeado
    if (card) {
      card.style.border = '1.5px solid var(--green-main)';
      card.style.background = 'rgba(61,139,55,.06)';
    }

    // Label: nome do cliente em destaque
    label.textContent = nome;
    label.style.color = 'var(--primary-color)';

    // Sub-info: telefone se disponível
    const sub = label.parentElement?.querySelector('.cli-sub');
    if (!sub && clienteOrcamentoSelecionado.telefone) {
      const span = document.createElement('div');
      span.className = 'cli-sub';
      span.style.cssText = 'font-size:10px; color:var(--text-muted); margin-top:1px;';
      span.textContent = clienteOrcamentoSelecionado.telefone;
      label.parentElement.appendChild(span);
    }

    // Botão: modo "Trocar"
    btn.innerHTML = `<span style="display:flex;align-items:center;gap:4px;"><span class="material-symbols-rounded" style="font-size:14px;">swap_horiz</span> Trocar</span>`;

  } else {
    // Reset ao estado vazio
    if (avatar) {
      avatar.style.background = 'var(--border-color)';
      avatar.style.color = 'var(--text-muted)';
      avatar.innerHTML = `<span class="material-symbols-rounded" style="font-size:18px;">person</span>`;
    }
    if (card) {
      card.style.border = '1.5px dashed var(--border-color)';
      card.style.background = 'var(--bg-color)';
    }

    label.textContent = 'Nenhum selecionado';
    label.style.color = 'var(--text-muted)';

    const sub = label.parentElement?.querySelector('.cli-sub');
    if (sub) sub.remove();

    btn.innerHTML = `<span style="display:flex;align-items:center;gap:4px;"><span class="material-symbols-rounded" style="font-size:14px;">person_search</span> Selecionar</span>`;
  }
}

// ─────────────────────────────────────────────
// PAGAMENTO E SALVAR ORÇAMENTO
// ─────────────────────────────────────────────

let formaPagamentoOrcamentoSelecionada = 'DINHEIRO'; // Padrão

function abrirModalPagamentoOrcamento() {
  if (itensOrcamento.length === 0) {
    alert('Adicione pelo menos um produto ao orçamento.');
    return;
  }
  if (!clienteOrcamentoSelecionado) {
    alert('Selecione um cliente para vincular ao orçamento.');
    return;
  }

  // Calcula subtotal atual
  const subtotal = itensOrcamento.reduce((acc, i) => acc + i.subtotal, 0);
  document.getElementById('pagamento-orc-subtotal').textContent = subtotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  // Reseta seleção visual
  const btnPadrao = document.querySelector('.payment-option-orc[data-tipo="DINHEIRO"]');
  if (btnPadrao) selecionarFormaPagamentoOrc(btnPadrao, 'DINHEIRO');

  document.getElementById('modal-pagamento-orcamento').style.display = 'flex';
}

function fecharModalPagamentoOrcamento() {
  document.getElementById('modal-pagamento-orcamento').style.display = 'none';
}

function selecionarFormaPagamentoOrc(btn, tipo) {
  formaPagamentoOrcamentoSelecionada = tipo;

  // Atualiza visual
  document.querySelectorAll('.payment-option-orc').forEach(b => {
    b.style.borderColor = 'var(--border-color)';
    b.style.background = 'transparent';
  });
  if (btn) {
    btn.style.borderColor = 'var(--primary-color)';
    btn.style.background = 'rgba(61, 139, 55, 0.05)';
  }

  // Regra de desconto automático: 5% para Dinheiro e PIX
  let descontoSugerido = 0;
  if (tipo === 'DINHEIRO' || tipo === 'PIX') {
    descontoSugerido = 5;
  }

  const inputDesconto = document.getElementById('pagamento-orc-desconto');
  if (inputDesconto) {
    inputDesconto.value = descontoSugerido;
  }

  atualizarTotalFinalOrcamento();
}

function atualizarTotalFinalOrcamento() {
  const subtotal = itensOrcamento.reduce((acc, i) => acc + i.subtotal, 0);
  const inputDesconto = document.getElementById('pagamento-orc-desconto');
  let descontoPct = 0;
  if (inputDesconto) {
    descontoPct = parseFloat(inputDesconto.value) || 0;
  }
  const valorDesconto = (subtotal * descontoPct) / 100;
  const total = Math.max(0, subtotal - valorDesconto);

  document.getElementById('pagamento-orc-total').textContent = total.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

async function salvarOrcamento() {
  const btnSalvar = document.getElementById('btn-finalizar-orcamento');
  btnSalvar.disabled = true;
  btnSalvar.innerHTML = `<span class="material-symbols-rounded spinner" style="font-size:16px;">sync</span> Salvando...`;

  try {
    const subtotal = itensOrcamento.reduce((acc, i) => acc + i.subtotal, 0);
    const descontoPct = parseFloat(document.getElementById('pagamento-orc-desconto')?.value) || 0;
    const desconto = (subtotal * descontoPct) / 100;
    const total = Math.max(0, subtotal - desconto);

    // Calcula validade (5 dias padrão)
    const criacao = new Date();
    const validade = new Date();
    validade.setDate(validade.getDate() + 5);

    // Gera um número identificador
    const numeroStr = Math.floor(Math.random() * 10000).toString().padStart(4, '0');

    const orcamentoDoc = {
      numero: `ORQ-${numeroStr}`,
      cliente: {
        id: clienteOrcamentoSelecionado.id,
        nome: clienteOrcamentoSelecionado.nome,
        telefone: clienteOrcamentoSelecionado.telefone || null
      },
      itens: itensOrcamento,
      resumo: { subtotal, desconto, total },
      pagamentoPrevisto: formaPagamentoOrcamentoSelecionada,
      status: 'Pendente',
      dataCriacao: criacao.toISOString(),
      dataValidade: validade.toISOString(),
      vendedor: (auth && auth.currentUser) ? (auth.currentUser.displayName || auth.currentUser.email || 'Sistema') : 'Sistema',
      criadoEm: serverTimestamp()
    };

    await addDoc(collection(db, 'orcamentos'), orcamentoDoc);

    fecharModalPagamentoOrcamento();
    fecharModalNovoOrcamento();

    // O modal-novo-orcamento já lida com o onSnapshot para atualizar a tabela

  } catch (error) {
    console.error('Erro ao salvar orçamento:', error);
    alert('Ocorreu um erro ao salvar o orçamento.');
  } finally {
    btnSalvar.disabled = false;
    btnSalvar.innerHTML = `<span class="material-symbols-rounded">check_circle</span> Salvar Orçamento`;
  }
}

// ─────────────────────────────────────────────
// LISTAR ORÇAMENTOS (Página principal)
// ─────────────────────────────────────────────

let unsubscribeOrcamentos = null;

function carregarOrcamentosDoFirestore(filtroInicio = null, filtroFim = null) {
  const tbody = document.getElementById('lista-orcamentos-tabela');
  if (!tbody) return;

  // Define "Hoje" como padrão se nenhum filtro for passado
  if (!filtroInicio || !filtroFim) {
    const hojeStr = formatYYYYMMDD(new Date());
    filtroInicio = new Date(hojeStr + 'T00:00:00');
    filtroFim = new Date(hojeStr + 'T23:59:59');
  }

  // Preenche os inputs de data na primeira carga
  const inputIni = document.getElementById('filtroDataInicioOrc');
  const inputFim = document.getElementById('filtroDataFimOrc');
  if (inputIni && !inputIni.value) inputIni.value = formatYYYYMMDD(filtroInicio);
  if (inputFim && !inputFim.value) inputFim.value = formatYYYYMMDD(filtroFim);

  // Configura os botões de filtro
  configurarBotoesFiltroOrcamentos();

  // Cancela listener anterior
  if (unsubscribeOrcamentos) {
    unsubscribeOrcamentos();
    unsubscribeOrcamentos = null;
  }

  tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding: 20px;"><div class="spinner" style="width:24px;height:24px;border-width:2px;border-color:var(--primary-color) transparent var(--primary-color) transparent;display:inline-block;vertical-align:middle;margin-right:10px;"></div>Carregando...</td></tr>';

  const q = query(
    collection(db, 'orcamentos'),
    where('criadoEm', '>=', filtroInicio),
    where('criadoEm', '<=', filtroFim),
    orderBy('criadoEm', 'desc')
  );

  unsubscribeOrcamentos = onSnapshot(q, (snapshot) => {
    const tabelaLocal = document.getElementById('lista-orcamentos-tabela');
    if (!tabelaLocal) return;

    // Atualiza KPIs com dados do período
    let aprovados = 0, pendentes = 0, rejeitados = 0, totalValor = 0;

    tabelaLocal.innerHTML = '';

    if (snapshot.empty) {
      tabelaLocal.innerHTML = '<tr><td colspan="8" style="text-align:center; padding: 40px; color: var(--text-muted);">Nenhum orçamento encontrado neste período.</td></tr>';
    } else {
      snapshot.forEach((doc) => {
        const orq = { id: doc.id, ...doc.data() };

        // Contagem para KPIs
        if (orq.status === 'Aprovado') { aprovados++; totalValor += orq.resumo?.total || 0; }
        else if (orq.status === 'Rejeitado' || orq.status === 'Cancelado') rejeitados++;
        else pendentes++;

        const tr = document.createElement('tr');

        let badgeClass = 'badge-amber';
        if (orq.status === 'Aprovado') badgeClass = 'badge-green';
        if (orq.status === 'Rejeitado' || orq.status === 'Cancelado') badgeClass = 'badge-red';

        const dataCriacaoObj = orq.dataCriacao ? new Date(orq.dataCriacao) : new Date();
        const dataCriacaoStr = dataCriacaoObj.toLocaleDateString('pt-BR');

        const dataValidadeObj = orq.dataValidade ? new Date(orq.dataValidade) : new Date();
        const dataValidadeStr = dataValidadeObj.toLocaleDateString('pt-BR');

        const totalFormatado = (orq.resumo?.total || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
        const clienteNome = orq.cliente?.nome || 'Cliente não identificado';
        const vendedorNome = orq.vendedor || 'Sistema';

        tr.innerHTML = `
          <td><strong>${orq.numero || ('#' + orq.id.slice(0, 6))}</strong></td>
          <td>${clienteNome}</td>
          <td>${vendedorNome}</td>
          <td>${dataCriacaoStr}</td>
          <td>${dataValidadeStr}</td>
          <td style="font-weight: 500;">${totalFormatado}</td>
          <td><span class="badge ${badgeClass}">${orq.status || 'Pendente'}</span></td>
          <td>
            <div class="table-acoes">
                <button class="btn-acao btn-acao--editar" title="Ver Detalhes" onclick="window.abrirModalVisualizarOrcamento('${orq.id}')"><span class="material-symbols-rounded">visibility</span></button>
            </div>
          </td>
        `;
        tabelaLocal.appendChild(tr);
      });
    }

    // Atualiza KPI cards com dados reais do período
    const elAprov = document.querySelector('[data-kpi="aprovados"]');
    const elPend = document.querySelector('[data-kpi="pendentes"]');
    const elRej = document.querySelector('[data-kpi="rejeitados"]');
    if (elAprov) elAprov.textContent = aprovados;
    if (elPend) elPend.textContent = pendentes;
    if (elRej) elRej.textContent = rejeitados;

  }, (error) => {
    console.error('Erro ao carregar orçamentos:', error);
    if (error.message && error.message.includes('index')) {
      const tabelaLocal = document.getElementById('lista-orcamentos-tabela');
      if (tabelaLocal) tabelaLocal.innerHTML = '<tr><td colspan="8" style="text-align:center; padding: 20px; color: var(--danger-color);"><span class="material-symbols-rounded">build</span> Índice necessário! Abra o console (F12) e clique no link de erro do Firebase para criar o índice automaticamente.</td></tr>';
    } else {
      const tabelaLocal = document.getElementById('lista-orcamentos-tabela');
      if (tabelaLocal) tabelaLocal.innerHTML = '<tr><td colspan="8" style="text-align:center; padding: 20px; color: var(--danger-color);">Erro ao carregar orçamentos.</td></tr>';
    }
  });
}

function configurarBotoesFiltroOrcamentos() {
  const btnHoje = document.getElementById('btnFiltroHojeOrc');
  const btnSemana = document.getElementById('btnFiltroSemanaOrc');
  const btnMes = document.getElementById('btnFiltroMesOrc');
  const inputIni = document.getElementById('filtroDataInicioOrc');
  const inputFim = document.getElementById('filtroDataFimOrc');
  const btnBusca = document.getElementById('btnFiltrarDatasOrc');

  if (!btnHoje || btnHoje.dataset.configurado) return;
  btnHoje.dataset.configurado = 'true';

  const setActive = (btnAtivo) => {
    [btnHoje, btnSemana, btnMes].forEach(b => {
      b.classList.remove('active');
      b.style.background = 'transparent';
      b.style.color = 'var(--text-primary)';
    });
    if (btnAtivo) {
      btnAtivo.classList.add('active');
      btnAtivo.style.background = 'var(--green-main)';
      btnAtivo.style.color = '#fff';
    }
  };

  btnHoje.addEventListener('click', () => {
    setActive(btnHoje);
    const hojeStr = formatYYYYMMDD(new Date());
    carregarOrcamentosDoFirestore(new Date(hojeStr + 'T00:00:00'), new Date(hojeStr + 'T23:59:59'));
  });

  btnSemana.addEventListener('click', () => {
    setActive(btnSemana);
    const d = new Date();
    d.setDate(d.getDate() - d.getDay());
    const ini = new Date(formatYYYYMMDD(d) + 'T00:00:00');
    const fim = new Date(formatYYYYMMDD(new Date()) + 'T23:59:59');
    carregarOrcamentosDoFirestore(ini, fim);
  });

  btnMes.addEventListener('click', () => {
    setActive(btnMes);
    const d = new Date();
    d.setDate(1);
    const ini = new Date(formatYYYYMMDD(d) + 'T00:00:00');
    const fimMes = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    const fim = new Date(formatYYYYMMDD(fimMes) + 'T23:59:59');
    carregarOrcamentosDoFirestore(ini, fim);
  });

  btnBusca.addEventListener('click', () => {
    setActive(null);
    if (!inputIni.value || !inputFim.value) return alert('Selecione Data Inicial e Data Final.');
    const ini = new Date(inputIni.value + 'T00:00:00');
    const fim = new Date(inputFim.value + 'T23:59:59');
    carregarOrcamentosDoFirestore(ini, fim);
  });
}

// Expõe Funções do Modal de Orçamento para o escopo Global HTML
window.abrirModalNovoOrcamento = abrirModalNovoOrcamento;
window.fecharModalNovoOrcamento = fecharModalNovoOrcamento;
window.removerItemOrcamento = removerItemOrcamento;
window.atualizarQuantidadeOrcamento = atualizarQuantidadeOrcamento;
window.abrirModalBuscaClienteOrcamento = abrirModalBuscaClienteOrcamento;
window.fecharBuscaClienteOrcamento = fecharBuscaClienteOrcamento;
window.salvarOrcamento = salvarOrcamento;
window.buscarProdutoOrcamento = buscarProdutoOrcamento;

// ─────────────────────────────────────────────
// ESTOQUE - LISTAGEM E MODAIS
// ─────────────────────────────────────────────

async function carregarModalMovimentacao() {
  try {
    const resposta = await fetch('componentes/modais/modal-movimentacao.html');
    if (!resposta.ok) throw new Error(`Erro ${resposta.status}`);
    const container = document.getElementById('modalMovimentacaoContainer');
    if (!container) throw new Error('#modalMovimentacaoContainer não encontrado');
    container.innerHTML = await resposta.text();
    const modulo = await import('./componentes/modais/modal-movimentacao.js');
    modulo.inicializarModalMovimentacao();
    console.log('[Hortifrut] Modal de Movimentação carregado.');
  } catch (erro) {
    console.error('[Hortifrut] Falha ao carregar modal de movimentação:', erro);
  }
}

async function carregarModalHistoricoEstoque() {
  try {
    const resposta = await fetch('componentes/modais/modal-historico-estoque.html');
    if (!resposta.ok) throw new Error(`Erro ${resposta.status}`);
    const container = document.getElementById('modalHistoricoEstoqueContainer');
    if (!container) throw new Error('#modalHistoricoEstoqueContainer não encontrado');
    container.innerHTML = await resposta.text();
    const modulo = await import('./componentes/modais/modal-historico-estoque.js');
    modulo.inicializarModalHistoricoEstoque();
    console.log('[Hortifrut] Modal de Histórico de Estoque carregado.');
  } catch (erro) {
    console.error('[Hortifrut] Falha ao carregar modal de histórico:', erro);
  }
}

async function carregarModalEstoqueMinimo() {
  try {
    const resposta = await fetch('componentes/modais/modal-estoque-minimo.html');
    if (!resposta.ok) throw new Error(`Erro ${resposta.status}`);
    const container = document.getElementById('modalEstoqueMinimoContainer');
    if (!container) throw new Error('#modalEstoqueMinimoContainer não encontrado');
    container.innerHTML = await resposta.text();
    const modulo = await import('./componentes/modais/modal-estoque-minimo.js');
    modulo.inicializarModalEstoqueMinimo();
    console.log('[Hortifrut] Modal de Estoque Mínimo carregado.');
  } catch (erro) {
    console.error('[Hortifrut] Falha ao carregar modal de estoque minimo:', erro);
  }
}

let estoqueMemoria = [];
let unsubscribeEstoque = null;
async function carregarEstoqueDoFirestore() {
  const tbody = document.getElementById('estoqueTableBody');
  const selectLoja = document.getElementById('filtroLojaEstoque');
  if (!tbody || !selectLoja) return;

  // Carrega opções de Loja no filtro se ainda não carregou
  if (selectLoja.options.length <= 1) {
    try {
      const lojasSnap = await getDocs(query(collection(db, 'lojas'), orderBy('nome', 'asc')));
      lojasSnap.forEach(d => {
        const option = document.createElement('option');
        option.value = d.id;
        option.textContent = d.data().nome;
        selectLoja.appendChild(option);
      });
    } catch (e) {
      console.warn('Erro ao carregar lojas para select de estoque', e);
    }
  }

  const carregarDados = () => {
    if (unsubscribeEstoque) {
      unsubscribeEstoque();
      unsubscribeEstoque = null;
    }

    const q = query(collection(db, 'produtos'), orderBy('nome', 'asc'));

    unsubscribeEstoque = onSnapshot(q, (snapshot) => {
      estoqueMemoria = [];
      snapshot.forEach(doc => {
        estoqueMemoria.push({ id: doc.id, dados: doc.data() });
      });
      renderizarTabelaEstoque();
    }, (error) => {
      console.error("Erro ao carregar estoque: ", error);
    });
  };

  carregarDados();
  selectLoja.removeEventListener('change', renderizarTabelaEstoque);
  selectLoja.addEventListener('change', renderizarTabelaEstoque);
}

function renderizarTabelaEstoque() {
  const tbody = document.getElementById('estoqueTableBody');
  const selectLoja = document.getElementById('filtroLojaEstoque');
  if (!tbody) return;

  const lojaFiltroId = selectLoja ? selectLoja.value : '';
  const searchInputRef = document.getElementById('searchInput');
  const termoCru = searchInputRef ? searchInputRef.value.trim() : '';
  const termo = termoCru.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  let produtosFiltrados = estoqueMemoria;

  if (termo.length >= 3) {
    produtosFiltrados = estoqueMemoria.filter(p => {
      const nomeNormalizado = (p.dados.nome || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      return nomeNormalizado.includes(termo);
    });
  }

  tbody.innerHTML = '';

  if (produtosFiltrados.length === 0) {
    if (termoCru !== '') {
      tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;">Nenhum produto encontrado para "${termoCru}".</td></tr>`;
    } else {
      tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;">Nenhum produto cadastrado.</td></tr>';
    }
    return;
  }

  produtosFiltrados.forEach(p => {
    const docId = p.id;
    const produto = p.dados;
    let qtdExibir = 0;
    let statusQtd = 'Normal';

    // Se filtrou por loja, mostra só da loja. Senão, mostra o total global que já existia ou soma dos estoques.
    if (lojaFiltroId) {
      qtdExibir = (produto.estoques && produto.estoques[lojaFiltroId]) ? produto.estoques[lojaFiltroId] : 0;
    } else {
      // Caso sem filtro ou global (retrocompatibilidade)
      let totalEstoqueDetalhado = 0;
      if (produto.estoques) {
        for (let k in produto.estoques) totalEstoqueDetalhado += produto.estoques[k];
      }
      // Usa a global ou a detalhada (prioriza detalhada se existir e for > 0, ou apenas soma tudo)
      qtdExibir = totalEstoqueDetalhado > 0 ? totalEstoqueDetalhado : (produto.quantidade || 0);
    }

    let minima = 0;
    if (lojaFiltroId) {
      minima = (produto.estoquesMinimos && produto.estoquesMinimos[lojaFiltroId]) ? produto.estoquesMinimos[lojaFiltroId] : 0;
    } else {
      // Caso global, soma todos os mínimos se existirem
      if (produto.estoquesMinimos && Object.keys(produto.estoquesMinimos).length > 0) {
        for (let k in produto.estoquesMinimos) minima += produto.estoquesMinimos[k];
      } else {
        minima = produto.quantidadeMinima || 0; // Legacy
      }
    }

    if (qtdExibir <= minima) statusQtd = 'Baixo';
    if (qtdExibir === 0) statusQtd = 'Zerado';
    if (qtdExibir < 0) statusQtd = 'Negativo';

    const badgeClass = statusQtd === 'Normal' ? 'badge-green' : (statusQtd === 'Baixo' ? 'badge-amber' : 'badge-red');

    const fotoHtml = produto.fotoUrl
      ? `<img src="${produto.fotoUrl}" class="user-avatar-sm" style="width:32px;height:32px;border-radius:4px;object-fit:cover;" alt="produto" />`
      : `<div class="user-avatar-sm" style="width:32px;height:32px;border-radius:4px;background:#eee;display:flex;align-items:center;justify-content:center;"><span class="material-symbols-rounded" style="color:#999;font-size:18px;">inventory_2</span></div>`;

    const tr = document.createElement('tr');
    tr.innerHTML = `
       <td>
          <div class="user-cell">
             ${fotoHtml}
             <span>${produto.nome}</span>
          </div>
       </td>
       <td style="font-weight:bold;">${qtdExibir} ${produto.unidade || 'un'}</td>
       <td><span class="badge ${badgeClass}">${statusQtd} (Mín: ${minima})</span></td>
       <td>
         <div class="table-acoes">
           <button class="btn-acao btn-acao--editar" title="Realizar Movimentação" onclick="window.abrirModalMovimentacao('${docId}', '${produto.nome.replace(/'/g, "\\'")}', '${lojaFiltroId || ''}')">
             <span class="material-symbols-rounded">swap_vert</span>
           </button>
           <button class="btn-acao" style="background:#fff3e0; color:#ff9800;" title="Definir Estoque Mínimo" onclick="window.abrirModalEstoqueMinimo('${docId}', '${produto.nome.replace(/'/g, "\\'")}', '${lojaFiltroId || ''}')">
             <span class="material-symbols-rounded">warning</span>
           </button>
           <button class="btn-acao btn-acao--visualizar" title="Ver Histórico" onclick="window.abrirModalHistoricoEstoque('${docId}', '${produto.nome.replace(/'/g, "\\'")}', '${lojaFiltroId || ''}')">
             <span class="material-symbols-rounded">history</span>
           </button>
         </div>
       </td>
     `;
    tbody.appendChild(tr);
  });
}
window.carregarEstoqueDoFirestore = carregarEstoqueDoFirestore;
window.carregarOrcamentosDoFirestore = carregarOrcamentosDoFirestore;

// Funções do Pagamento do Orçamento
window.abrirModalPagamentoOrcamento = abrirModalPagamentoOrcamento;
window.fecharModalPagamentoOrcamento = fecharModalPagamentoOrcamento;
window.selecionarFormaPagamentoOrc = selecionarFormaPagamentoOrc;
window.atualizarTotalFinalOrcamento = atualizarTotalFinalOrcamento;
