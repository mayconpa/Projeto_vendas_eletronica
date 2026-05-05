/**
 * pdv.js — Ponto de Venda (PDV) — Lógica Completa
 * =============================================================
 * Responsabilidades:
 *   1. Relógio do header (atualizado a cada segundo).
 *   2. Autenticação Firebase — redireciona para login se não autenticado.
 *   3. Carregar e exibir categorias em tempo real (filtro da vitrine).
 *   4. Carregar e exibir produtos em tempo real (vitrine de produtos).
 *   5. Busca de produto por nome (filtro do cache local).
 *   6. Carrinho interativo: adicionar, remover, alterar quantidade, totais.
 *   7. Modal de cobrança: formas de pagamento, troco, validação.
 *   8. Finalizar venda: gravar no Firestore com a estrutura da coleção "vendas".
 *
 * Padrões adotados (consistentes com script.js principal):
 *   - Firebase SDK modular v10 via CDN.
 *   - onSnapshot para escuta em tempo real.
 *   - Variáveis unsubscribe* para cancelar listeners duplicados.
 *   - escaparHtml() para segurança ao injetar dados em innerHTML.
 *   - Comentários em português.
 */

// ─────────────────────────────────────────────
// IMPORTAÇÕES FIREBASE (SDK modular v10)
// ─────────────────────────────────────────────
import { initializeApp }
  from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-app.js';
import { getAuth, onAuthStateChanged }
  from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js';
import {
  getFirestore,
  collection,
  onSnapshot,
  query,
  where,
  orderBy,
  getDocs,
  getDoc,
  doc,
  addDoc,
  serverTimestamp
} from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js';

// ─────────────────────────────────────────────
// CONFIGURAÇÃO FIREBASE
// ─────────────────────────────────────────────
/**
 * Mesmas credenciais usadas no script.js e no login.js.
 * Necessário para compartilhar a sessão de autenticação entre as páginas.
 */
const firebaseConfig = {
  apiKey:            "AIzaSyAWb0kv_PbwDnWlainkb_jped7mCGC_Rb8",
  authDomain:        "sistema-de-vendas-4d9e2.firebaseapp.com",
  projectId:         "sistema-de-vendas-4d9e2",
  storageBucket:     "sistema-de-vendas-4d9e2.firebasestorage.app",
  messagingSenderId: "893749701737",
  appId:             "1:893749701737:web:f8758d9297f253edf286f8"
};

// Inicializa o Firebase (somente uma instância por página)
const app  = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db   = getFirestore(app);

// ─────────────────────────────────────────────
// ESTADO GLOBAL DO PDV
// ─────────────────────────────────────────────

/**
 * Cache local de todos os produtos do Firestore (apenas ativos).
 * Usado para filtrar por categoria e por busca sem nova consulta ao banco.
 * @type {Array<{id, nome, precoVenda, fotoUrl, fotos, categoriaId, unidade}>}
 */
let todosProdutos = [];

/**
 * Itens atualmente no carrinho.
 * @type {Array<{produtoId, nome, quantidade, precoUnitario, subtotal, unidade}>}
 */
let itensCarrinho = [];

/**
 * ID da categoria selecionada para filtrar a vitrine. null = "Todos".
 * @type {string|null}
 */
let categoriaAtiva = null;

/** Usuário autenticado pelo Firebase Auth (usado para registrar o operador na venda). */
let usuarioAtual = null;

/** Próximo número de venda (calculado ao inicializar). */
let proximoNumeroVenda = 1;

/** Formas de pagamento selecionadas no modal: Array de { tipo, valor } */
let formasPagamentoSelecionadas = [];

/** Porcentagem adicional aplicada a todos os produtos (Global Markup). Definido via F9. */
let markupGlobal = 0;

/** Índice selecionado na vitrine para navegação via teclado */
let produtoSelecionadoIndex = 0;

// Referências para cancelar listeners do Firestore ao recarregar
let unsubscribeProdutos   = null;
let unsubscribeCategorias = null;

/**
 * Configurações da loja carregadas da coleção "configuracoes/{lojaId}".
 * Populadas por carregarConfigLoja() logo após o login do operador.
 * Valores padrão garantem funcionamento mesmo sem configuração salva.
 * @type {{
 *   descontoMaximo: number,
 *   exigirCliente: string,
 *   impressaoAutomatica: string,
 *   cabecalho: object
 * }}
 */
let configLoja = {
  descontoMaximo:      0,
  exigirCliente:       'nao',
  impressaoAutomatica: 'nao',
  cabecalho: {}
};

/** ID da loja do operador logado (descoberto via coleção "usuarios") */
let lojaIdOperador = null;

// ─────────────────────────────────────────────
// RELÓGIO DO HEADER
// ─────────────────────────────────────────────

/**
 * Atualiza o elemento #datetime com a data e hora atuais no formato pt-BR.
 * Chamada a cada segundo via setInterval.
 */
function atualizarRelogio() {
  const agora  = new Date();
  const opcoes = {
    weekday: 'short', day: '2-digit', month: '2-digit',
    year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit'
  };
  const el = document.getElementById('datetime');
  if (el) {
    el.innerText = agora.toLocaleDateString('pt-BR', opcoes).replace('.', '');
  }
}

atualizarRelogio();
setInterval(atualizarRelogio, 1000);

// ─────────────────────────────────────────────
// AUTENTICAÇÃO — PROTEÇÃO DE ROTA
// ─────────────────────────────────────────────

/**
 * Garante que apenas usuários autenticados acessem o PDV.
 * Após confirmar autenticação, inicializa o PDV completo.
 */
onAuthStateChanged(auth, (usuario) => {
  if (!usuario) {
    window.location.href = '../login/login.html';
    return;
  }
  usuarioAtual = usuario;
  preencherInfoOperador(usuario);
  inicializarPDV();
});

/**
 * Preenche o avatar e nome do operador no header do PDV.
 * @param {object} usuario - Objeto User do Firebase Auth
 */
function preencherInfoOperador(usuario) {
  const nome = usuario.displayName || usuario.email.split('@')[0];

  const avatarEl = document.getElementById('pdv-user-avatar');
  const nomeEl   = document.getElementById('pdv-user-nome');

  if (avatarEl) {
    avatarEl.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(nome)}&background=3d8b37&color=fff&rounded=true&size=32`;
    avatarEl.alt = `Operador: ${nome}`;
  }
  if (nomeEl) nomeEl.textContent = nome;
}

// ─────────────────────────────────────────────
// INICIALIZAÇÃO DO PDV
// ─────────────────────────────────────────────

/**
 * Ponto de entrada principal do PDV.
 * Chamado após confirmar que o usuário está autenticado.
 */
async function inicializarPDV() {
  await buscarProximoNumeroVenda();
  atualizarBadgeNumeroVenda();

  /*
   * Carrega as configurações da loja ANTES de montar os modais,
   * para que os limites (ex: descontoMaximo) já estejam disponíveis
   * quando o operador abrir o modal de cobrança pela primeira vez.
   */
  await carregarConfigLoja();

  /* Injeta Modal de Cobrança separadamente */
  try {
    const resp = await fetch('modal-cobranca.html');
    const html = await resp.text();
    const div = document.createElement('div');
    div.innerHTML = html;
    document.body.appendChild(div);
  } catch(e) {
    console.error('[PDV] Erro ao carregar component do modal de cobrança:', e);
  }

  /* Injeta Modal de Impressão separadamente */
  try {
    const resp = await fetch('modal-impressao.html');
    const html = await resp.text();
    const div = document.createElement('div');
    div.innerHTML = html;
    document.body.appendChild(div);
  } catch(e) {
    console.error('[PDV] Erro ao carregar component do modal de impressão:', e);
  }

  configurarBuscaProduto();
  configurarBotoesCarrinho();
  configurarModalCobranca();
  configurarModalImpressao();
  configurarModalConsulta();      // ← modal F1
  configurarModalSelecaoCliente();// ← modal Cliente
  configurarModalMarkup();        // ← modal F9
  configurarModalDesconto();      // ← modal F8 — desconto com limite configurável
  configurarAtalhoDeTeclado();
  configurarResizePainel();

  carregarCategoriasDoFirestore();
  carregarProdutosDoFirestore();
}

// ─────────────────────────────────────────────
// CONFIGURAÇÕES DA LOJA
// ─────────────────────────────────────────────

/**
 * Descobre o lojaId do operador logado (via coleção "usuarios")
 * e carrega as configurações da coleção "configuracoes/{lojaId}".
 *
 * Fluxo:
 *  1. Busca o documento do usuário pelo UID no Firestore.
 *  2. Lê o campo lojaId do documento encontrado.
 *  3. Busca "configuracoes/{lojaId}" e preenche o objeto configLoja.
 *
 * Se qualquer etapa falhar, o PDV continua com os valores padrão
 * (descontoMaximo=0, exigirCliente='nao', impressaoAutomatica='nao').
 */

async function carregarConfigLoja() {
  try {
    /*
     * Estratégia de descoberta do lojaId:
     *  1º Tenta pelo campo "uid" na coleção "usuarios"
     *  2º Fallback pelo campo "email" (caso o uid ainda não esteja salvo)
     *  3º Usa o sessionStorage como cache para acelerar recarregamentos
     */

    /* Cache rápido: se já resolvemos antes nesta sessão, usa o valor salvo */
    const cached = sessionStorage.getItem('pdv_lojaId');
    if (cached) {
      lojaIdOperador = cached;
    } else {
      /* 1º: busca por UID */
      let snapUser = await getDocs(
        query(collection(db, 'usuarios'), where('uid', '==', usuarioAtual.uid))
      );

      /* 2º: fallback por e-mail */
      if (snapUser.empty && usuarioAtual.email) {
        snapUser = await getDocs(
          query(collection(db, 'usuarios'), where('email', '==', usuarioAtual.email))
        );
      }

      if (snapUser.empty) {
        console.warn('[PDV] Usuário não encontrado na coleção "usuarios". Sem config da loja.');
        return;
      }

      const uData = snapUser.docs[0].data();
      lojaIdOperador = uData.lojaId || null;

      if (!lojaIdOperador) {
        console.warn('[PDV] Operador sem lojaId definido. Acesse Usuários e vincule a loja.');
        return;
      }

      /* Persiste no sessionStorage para evitar a query nas próximas visitas */
      sessionStorage.setItem('pdv_lojaId', lojaIdOperador);
    }

    /* Busca as configurações da loja */
    const configSnap = await getDoc(doc(db, 'configuracoes', lojaIdOperador));

    if (!configSnap.exists()) {
      console.info(`[PDV] Ainda sem configurações para loja "${lojaIdOperador}". Usando padrões.`);
      return;
    }

    const dados = configSnap.data();
    configLoja = {
      descontoMaximo:      Number(dados.descontoMaximo)  || 0,
      exigirCliente:       dados.exigirCliente            || 'nao',
      impressaoAutomatica: dados.impressaoAutomatica      || 'nao',
      cabecalho:           dados.cabecalho                || {}
    };

    console.log(`[PDV] Config loja "${lojaIdOperador}" carregada:`, configLoja);

  } catch (erro) {
    console.error('[PDV] Erro ao carregar config da loja:', erro);
  }
}


// ─────────────────────────────────────────────
// RESIZE PAINEL (DRAG TO RESIZE)
// ─────────────────────────────────────────────

/**
 * Permite ao operador arrastar a barra divisória para redimensionar
 * os painéis de vitrine e cupom fiscal.
 * A largura escolhida é salva no localStorage.
 */
function configurarResizePainel() {
  const handle = document.getElementById('pdv-resize-handle');
  const main   = document.querySelector('.pdv-main');
  const cart   = document.querySelector('.pdv-cart');
  if (!handle || !main || !cart) return;

  /* Restaura largura salva anteriormente */
  const salva = localStorage.getItem('pdv-cart-width');
  if (salva) main.style.setProperty('--cart-width', salva);

  let arrastando = false;
  let startX     = 0;
  let startWidth = 0;

  handle.addEventListener('mousedown', e => {
    arrastando = true;
    startX     = e.clientX;
    startWidth = cart.getBoundingClientRect().width;
    handle.classList.add('dragging');
    document.body.style.cursor    = 'col-resize';
    document.body.style.userSelect = 'none';
  });

  document.addEventListener('mousemove', e => {
    if (!arrastando) return;
    /* Arrastar para a esquerda aumenta o cupom fiscal */
    const delta    = startX - e.clientX;
    const novaLarg = Math.min(
      Math.max(startWidth + delta, 380),       // mínimo 380px
      window.innerWidth * 0.75                  // máximo 75vw
    );
    const val = `${novaLarg}px`;
    main.style.setProperty('--cart-width', val);
  });

  document.addEventListener('mouseup', () => {
    if (!arrastando) return;
    arrastando = false;
    handle.classList.remove('dragging');
    document.body.style.cursor    = '';
    document.body.style.userSelect = '';
    /* Persiste a largura */
    localStorage.setItem('pdv-cart-width', main.style.getPropertyValue('--cart-width'));
  });
}

/**
 * Busca o maior numeroVenda na coleção "vendas" e define o próximo.
 * Garante que os números de venda sejam únicos e sequenciais.
 */
async function buscarProximoNumeroVenda() {
  try {
    const snap = await getDocs(collection(db, 'vendas'));
    let maxNumero = 0;
    snap.forEach(doc => {
      const n = doc.data().numeroVenda || 0;
      if (n > maxNumero) maxNumero = n;
    });
    proximoNumeroVenda = maxNumero + 1;
  } catch (e) {
    console.warn('[PDV] Não foi possível buscar o último número de venda:', e);
    proximoNumeroVenda = 1;
  }
}

/** Atualiza o badge de número da venda no cabeçalho do carrinho. */
function atualizarBadgeNumeroVenda() {
  const el = document.getElementById('cart-numero-venda');
  if (el) el.textContent = `Venda #${String(proximoNumeroVenda).padStart(4, '0')}`;
}

// ─────────────────────────────────────────────
// FIRESTORE: CATEGORIAS EM TEMPO REAL
// ─────────────────────────────────────────────

/**
 * Subscreve a coleção "categorias" do Firestore.
 * Renderiza os botões de filtro dinamicamente, mantendo apenas categorias "Ativa".
 */
function carregarCategoriasDoFirestore() {
  const container = document.querySelector('.pdv-categories');
  if (!container) return;

  if (unsubscribeCategorias) { unsubscribeCategorias(); unsubscribeCategorias = null; }

  const q = query(collection(db, 'categorias'), orderBy('nome', 'asc'));

  unsubscribeCategorias = onSnapshot(q, (snapshot) => {
    /* Recria sempre a partir do botão "Todos" */
    container.innerHTML = '';

    const btnTodos = document.createElement('button');
    btnTodos.className = 'category-btn active';
    btnTodos.dataset.categoria = 'todos';
    btnTodos.textContent = 'Todos';
    btnTodos.addEventListener('click', () => selecionarCategoria(null, btnTodos));
    container.appendChild(btnTodos);

    snapshot.forEach(doc => {
      const cat = doc.data();
      if (cat.status !== 'Ativa') return; // ignora categorias inativas

      const btn = document.createElement('button');
      btn.className = 'category-btn';
      btn.dataset.categoria = doc.id;
      btn.textContent = cat.nome;
      btn.addEventListener('click', () => selecionarCategoria(doc.id, btn));
      container.appendChild(btn);
    });

  }, erro => console.error('[PDV] Erro ao carregar categorias:', erro));
}

/**
 * Define a categoria ativa e re-renderiza a vitrine.
 * @param {string|null} categoriaId - ID da categoria ou null para "Todos"
 * @param {HTMLElement} botaoAtivo  - Botão clicado (recebe classe active)
 */
function selecionarCategoria(categoriaId, botaoAtivo) {
  categoriaAtiva = categoriaId;
  document.querySelectorAll('.category-btn').forEach(b => b.classList.remove('active'));
  botaoAtivo.classList.add('active');
  produtoSelecionadoIndex = 0; // reseta ao mudar categoria
  renderizarVitrine();
}

// ─────────────────────────────────────────────
// FIRESTORE: PRODUTOS EM TEMPO REAL
// ─────────────────────────────────────────────

/**
 * Subscreve a coleção "produtos" do Firestore.
 * Reconstrói o cache local e re-renderiza a vitrine a cada mudança.
 */
function carregarProdutosDoFirestore() {
  if (unsubscribeProdutos) { unsubscribeProdutos(); unsubscribeProdutos = null; }

  const q = query(collection(db, 'produtos'), orderBy('nome', 'asc'));

  unsubscribeProdutos = onSnapshot(q, (snapshot) => {
    todosProdutos = [];

    snapshot.forEach(doc => {
      const p = doc.data();
      if (p.status === 'Inativo') return; // ignora produtos inativos

      todosProdutos.push({
        id:            doc.id,
        nome:          p.nome          || '',
        precoVenda:    Number(p.precoVenda)  || 0,
        fotoUrl:       p.fotoUrl       || '',
        fotos:         p.fotos         || [],
        categoriaId:   p.categoriaId   || '',
        categorias:    Array.isArray(p.categoriasId) ? p.categoriasId : (p.categoriaId ? [p.categoriaId] : []),
        unidade:       p.unidade       || 'un',
        codigo:        p.codigo        || '',
        codigoBarras:  p.codigoBarras  || p.ean || '',
        estoque:       p.estoque       != null ? Number(p.estoque) : null,
        observacao:    p.observacao    || p.descricao || ''
      });
    });

    renderizarVitrine();

  }, erro => {
    console.error('[PDV] Erro ao carregar produtos:', erro);
    const grid = document.getElementById('products-grid');
    if (grid) grid.innerHTML = `
      <div class="pdv-empty" style="grid-column:1/-1;">
        <span class="material-symbols-rounded">error</span>
        <p>Erro ao carregar produtos.</p>
      </div>`;
  });
}

// ─────────────────────────────────────────────
// RENDERIZAÇÃO DA VITRINE
// ─────────────────────────────────────────────

/**
 * Faz o parse do valor do campo de busca, detectando o prefixo de quantidade.
 *
 * Formato aceito: "[N]x[termo]" onde N é um inteiro positivo.
 * Exemplos:
 *   "2xsir"  → { qtd: 2, termo: "sir" }
 *   "10xmot" → { qtd: 10, termo: "mot" }
 *   "sirene" → { qtd: 1, termo: "sirene" }  (sem prefixo)
 *
 * @param {string} raw - Valor bruto do input
 * @returns {{ qtd: number, termo: string }}
 */
function parsearBusca(raw) {
  const match = raw.match(/^(\d+)[xX](.*)$/);
  if (match) {
    return { qtd: Math.max(1, parseInt(match[1], 10)), termo: match[2] };
  }
  return { qtd: 1, termo: raw };
}

/**
 * Renderiza o grid de produtos aplicando filtros de categoria e busca.
 * Suporta prefixo de quantidade no formato "NxTERMO".
 */
function renderizarVitrine() {
  const grid = document.getElementById('products-grid');
  if (!grid) return;

  const rawInput = document.getElementById('searchProduct')?.value || '';
  const { qtd, termo } = parsearBusca(rawInput);
  const termoBusca = normalizar(termo);
  const termoUpper = termo.trim().toUpperCase();

  /* Atualiza badge de quantidade (visível apenas quando prefixo Nx está presente) */
  atualizarBadgeQtd(rawInput, qtd);

  let filtrados = [];

  // Se estiver em "Todos" e não tiver digitado pelo menos 3 letras, não mostra a lista completa
  if (!categoriaAtiva && termo.trim().length < 3) {
    filtrados = [];
  } else {
    filtrados = todosProdutos.filter(p => {
      const passaCategoria = !categoriaAtiva || (p.categorias && p.categorias.includes(categoriaAtiva)) || p.categoriaId === categoriaAtiva;
      if (termo.trim().length < 3) return passaCategoria;

      const codCurto = p.id.slice(-6).toUpperCase();
      const passaCod = (
        p.codigo.toUpperCase().includes(termoUpper)       ||
        p.codigoBarras.toUpperCase().includes(termoUpper) ||
        codCurto.includes(termoUpper)
      );
      const passaNome = normalizar(p.nome).includes(termoBusca);
      return passaCategoria && (passaCod || passaNome);
    });
  }

  grid.innerHTML = '';

  /* Mensagem inicial quando a aba for "Todos" e não houver busca */
  if (!categoriaAtiva && termo.trim().length === 0) {
    grid.innerHTML = `
      <div class="pdv-empty" style="grid-column: 1 / -1; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 40px 20px; text-align: center; color: #6b7280;">
        <span class="material-symbols-rounded" style="font-size: 48px; color: #9ca3af; margin-bottom: 12px;">search</span>
        <p style="font-size: 16px; color: #4b5563; font-weight: 500; margin-bottom: 4px;">Encontre um Produto</p>
        <p style="font-size: 14px; color: #6b7280;">Utilize a barra de pesquisa ou selecione uma categoria acima</p>
      </div>`;
    return;
  }

  /* Aviso sutil: aguardando mais chars no termo */
  if (termo.trim().length > 0 && termo.trim().length < 3) {
    const aviso = document.createElement('div');
    aviso.style.cssText = 'padding: 16px; font-size: 13px; color: #6b7280; grid-column: 1 / -1; text-align: center;';
    aviso.textContent = `Digite mais ${3 - termo.trim().length} letra(s) para buscar...`;
    grid.appendChild(aviso);
    
    if (!categoriaAtiva) return; // Encerra aqui se estiver em "Todos"
  }

  if (filtrados.length === 0 && termo.trim().length >= 3) {
    grid.innerHTML = `
      <div class="pdv-empty" style="grid-column:1/-1;">
        <span class="material-symbols-rounded">search_off</span>
        <p>Nenhum produto encontrado.</p>
        <p style="font-size:12px;">Tente buscar por outro nome ou código.</p>
      </div>`;
    return;
  }

  filtrados.forEach(p => grid.appendChild(criarCardProdutoPDV(p)));

  if (filtrados.length > 0) {
    atualizarSelecaoTeclado();
  }
}

/**
 * Atualiza o badge de quantidade exibido no input de busca.
 * Aparece apenas quando o prefixo "Nx" é detectado.
 */
function atualizarBadgeQtd(rawInput, qtd) {
  let badge = document.getElementById('search-qty-badge');
  const contemPrefixo = /^\d+[xX]/.test(rawInput);

  if (!badge) {
    badge = document.createElement('span');
    badge.id = 'search-qty-badge';
    badge.style.cssText = [
      'position:absolute', 'right:52px', 'top:50%', 'transform:translateY(-50%)',
      'background:var(--primary-color)', 'color:white', 'font-size:11px',
      'font-weight:700', 'padding:2px 8px', 'border-radius:20px',
      'pointer-events:none', 'display:none'
    ].join(';');
    const wrapper = document.querySelector('.pdv-search-bar');
    if (wrapper) { wrapper.style.position = 'relative'; wrapper.appendChild(badge); }
  }

  badge.style.display = contemPrefixo ? 'inline-block' : 'none';
  if (contemPrefixo) badge.textContent = `× ${qtd}`;
}


/**
 * Cria a linha de produto na vitrine (modo lista, sem foto).
 * @param {object} prod - Dados do produto
 * @returns {HTMLElement} .product-card pronto para inserção
 */
function criarCardProdutoPDV(prod) {
  const precoVendaEfec = markupGlobal > 0 ? prod.precoVenda * (1 + markupGlobal / 100) : prod.precoVenda;
  const preco   = `R$ ${precoVendaEfec.toFixed(2).replace('.', ',')}`;
  const codCurto = prod.id.slice(-6).toUpperCase(); // últimos 6 chars do ID como código

  const card = document.createElement('div');
  card.className = 'product-card';
  card.dataset.id = prod.id;
  card.title = `Adicionar ${prod.nome} ao carrinho`;

  card.innerHTML = `
    <div class="product-info">
      <div class="product-name" title="${escaparHtml(prod.nome)}">${escaparHtml(prod.nome)}</div>
      <div class="product-code">Cód. ${codCurto}</div>
    </div>
    <div class="product-price">${preco}</div>
  `;

  card.addEventListener('click', () => adicionarAoCarrinho(prod));
  return card;
}

// ─────────────────────────────────────────────
// BUSCA DE PRODUTO
// ─────────────────────────────────────────────

/**
 * Atualiza o destaque visual do produto selecionado via teclado
 */
function atualizarSelecaoTeclado() {
  const cards = document.querySelectorAll('#products-grid .product-card');
  if (cards.length === 0) return;

  if (produtoSelecionadoIndex < 0) {
    produtoSelecionadoIndex = 0;
  }
  if (produtoSelecionadoIndex >= cards.length) {
    produtoSelecionadoIndex = cards.length - 1;
  }

  cards.forEach(c => c.classList.remove('selected'));
  
  const cardSelecionado = cards[produtoSelecionadoIndex];
  if (cardSelecionado) {
    cardSelecionado.classList.add('selected');
    // Faz o scroll caso o item esteja fora da área visível
    cardSelecionado.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

/**
 * Configura o input de busca.
 * - ESC limpa o campo.
 * - Setas Cima/Baixo navegam na lista.
 * - Enter adiciona ao carrinho o item selecionado.
 */
function configurarBuscaProduto() {
  const input = document.getElementById('searchProduct');
  const btnClear = document.getElementById('clearSearchBtn');
  
  if (!input) return;

  const toggleClearBtn = () => {
    if (btnClear) {
      btnClear.style.display = input.value.length > 0 ? 'flex' : 'none';
    }
  };

  input.addEventListener('input', () => {
    produtoSelecionadoIndex = 0; // reseta ao digitar
    toggleClearBtn();
    renderizarVitrine();
  });

  if (btnClear) {
    btnClear.addEventListener('click', () => {
      input.value = '';
      produtoSelecionadoIndex = 0;
      toggleClearBtn();
      renderizarVitrine();
      input.focus();
    });
  }

  input.addEventListener('keydown', e => {
    const cards = document.querySelectorAll('#products-grid .product-card');

    if (e.key === 'Escape') {
      input.value = '';
      produtoSelecionadoIndex = 0;
      toggleClearBtn();
      renderizarVitrine();
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault(); // Evita rolar a página inteira
      if (cards.length > 0) {
        produtoSelecionadoIndex++;
        atualizarSelecaoTeclado();
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault(); // Evita mover o cursor no input
      if (cards.length > 0) {
        produtoSelecionadoIndex--;
        atualizarSelecaoTeclado();
      }
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      if (cards.length === 0) return;

      const { qtd } = parsearBusca(input.value);

      const cardSelecionado = cards[produtoSelecionadoIndex];
      const prodId  = cardSelecionado ? cardSelecionado.dataset.id : null;
      const produto = prodId ? todosProdutos.find(p => p.id === prodId) : null;

      if (produto) {
        /* Adiciona N vezes ao carrinho */
        for (let i = 0; i < qtd; i++) adicionarAoCarrinho(produto);
        input.value = '';
        produtoSelecionadoIndex = 0;
        toggleClearBtn();
        renderizarVitrine();
        input.focus();
      }
    }
  });
}

// ─────────────────────────────────────────────
// CARRINHO DE COMPRAS
// ─────────────────────────────────────────────

/**
 * Adiciona um produto ao carrinho.
 * Se o produto já existir, incrementa a quantidade em 1.
 * @param {object} prod - Produto da vitrine (id, nome, precoVenda, unidade)
 */
function adicionarAoCarrinho(prod) {
  const precoVendaEfec = markupGlobal > 0 ? prod.precoVenda * (1 + markupGlobal / 100) : prod.precoVenda;
  const existente = itensCarrinho.find(i => i.produtoId === prod.id);

  if (existente) {
    /* Produto já está no carrinho: incrementa a quantidade */
    existente.quantidade   += 1;
    existente.precoUnitario = precoVendaEfec; // Atualiza caso o markup tenha mudado
    existente.subtotal      = existente.quantidade * existente.precoUnitario;
  } else {
    /* Produto novo: insere no início da lista para aparecer no topo */
    itensCarrinho.unshift({
      produtoId:     prod.id,
      nome:          prod.nome,
      quantidade:    1,
      precoUnitario: precoVendaEfec,
      subtotal:      precoVendaEfec,
      unidade:       prod.unidade || 'un'
    });
  }

  renderizarCarrinho();
}

/**
 * Altera a quantidade de um item no carrinho.
 * Se a quantidade atingir 0, o item é removido automaticamente.
 * @param {string} produtoId - ID do produto
 * @param {number} delta     - +1 para incrementar, -1 para decrementar
 */
function alterarQuantidade(produtoId, delta) {
  const item = itensCarrinho.find(i => i.produtoId === produtoId);
  if (!item) return;

  item.quantidade += delta;

  if (item.quantidade <= 0) {
    removerDoCarrinho(produtoId);
    return;
  }

  item.subtotal = item.quantidade * item.precoUnitario;
  renderizarCarrinho();
}

/**
 * Remove um item do carrinho pelo ID do produto.
 * @param {string} produtoId - ID do produto a remover
 */
function removerDoCarrinho(produtoId) {
  itensCarrinho = itensCarrinho.filter(i => i.produtoId !== produtoId);
  renderizarCarrinho();
}

/**
 * Renderiza todos os itens do carrinho na área #cart-items-list.
 * Também atualiza o resumo de totais.
 */
function renderizarCarrinho() {
  const lista = document.getElementById('cart-items-list');
  if (!lista) return;

  lista.innerHTML = '';

  if (itensCarrinho.length === 0) {
    lista.innerHTML = `
      <div class="cart-empty-state" id="cart-empty-state">
        <span class="material-symbols-rounded">shopping_cart</span>
        <p>Carrinho vazio</p>
        <p style="font-size:12px;">Clique em um produto para adicionar</p>
      </div>`;
    atualizarTotaisCarrinho();
    return;
  }

  /* Monta a tabela completa */
  const tabela = document.createElement('table');
  tabela.className = 'cart-table';

  tabela.innerHTML = `
    <thead>
      <tr>
        <th class="col-num">Nº</th>
        <th class="col-code">Código</th>
        <th>Produto</th>
        <th class="col-qty">Qtd</th>
        <th class="col-unit">Vl. Unit.</th>
        <th class="col-tot">Vl. Total</th>
        <th class="col-del"></th>
      </tr>
    </thead>
    <tbody id="cart-tbody"></tbody>
  `;

  lista.appendChild(tabela);
  const tbody = tabela.querySelector('#cart-tbody');

  itensCarrinho.forEach((item, idx) => {
    const unitarioFmt = formatarMoeda(item.precoUnitario);
    const subtotalFmt = formatarMoeda(item.subtotal);
    const codCurto    = item.produtoId.slice(-6).toUpperCase();

    const tr = document.createElement('tr');
    tr.dataset.id = item.produtoId;

    tr.innerHTML = `
      <td class="td-num">${idx + 1}</td>
      <td class="td-code">${codCurto}</td>
      <td class="td-name" title="${escaparHtml(item.nome)}">${escaparHtml(item.nome)}</td>
      <td class="td-qty">
        <div class="item-actions">
          <button class="qty-btn" data-action="dec" data-id="${escaparHtml(item.produtoId)}" title="Diminuir">
            <span class="material-symbols-rounded" style="font-size:14px;">remove</span>
          </button>
          <span style="font-size:13px;font-weight:700;min-width:18px;text-align:center;">${item.quantidade}</span>
          <button class="qty-btn" data-action="inc" data-id="${escaparHtml(item.produtoId)}" title="Aumentar">
            <span class="material-symbols-rounded" style="font-size:14px;">add</span>
          </button>
        </div>
      </td>
      <td class="td-unit">${unitarioFmt}</td>
      <td class="td-tot">${subtotalFmt}</td>
      <td class="td-del">
        <button class="item-remove" data-id="${escaparHtml(item.produtoId)}" title="Remover item">
          <span class="material-symbols-rounded" style="font-size:18px;">delete</span>
        </button>
      </td>
    `;

    tbody.appendChild(tr);
  });

  /* Delegação de eventos na tabela */
  tabela.addEventListener('click', tratarCliquesNoCarrinho, { once: true });

  atualizarTotaisCarrinho();
}

/**
 * Trata os cliques nos botões + / − / excluir de cada item do carrinho.
 * Usa event delegation para não precisar de um listener por botão.
 * @param {MouseEvent} e - Evento de clique
 */
function tratarCliquesNoCarrinho(e) {
  const btnInc = e.target.closest('[data-action="inc"]');
  const btnDec = e.target.closest('[data-action="dec"]');
  const btnRem = e.target.closest('.item-remove');

  if (btnInc) alterarQuantidade(btnInc.dataset.id, +1);
  if (btnDec) alterarQuantidade(btnDec.dataset.id, -1);
  if (btnRem) removerDoCarrinho(btnRem.dataset.id);
}

/**
 * Recalcula e atualiza os valores de subtotal, descontos e total no resumo do carrinho.
 */
function atualizarTotaisCarrinho() {
  const subtotal  = itensCarrinho.reduce((acc, i) => acc + i.subtotal, 0);
  /*
   * descontoGlobal já foi aplicado nos preços unitários dos itens
   * via aplicarDescontoGlobal(). Exibimos o valor descontado no
   * resumo para que o operador veja o impacto em tempo real.
   */
  const subtotalOriginal = itensCarrinho.reduce((acc, i) => {
    const prodRef = todosProdutos.find(p => p.id === i.produtoId);
    if (!prodRef) return acc + i.subtotal;
    const precoBase = markupGlobal > 0
      ? prodRef.precoVenda * (1 + markupGlobal / 100)
      : prodRef.precoVenda;
    return acc + precoBase * i.quantidade;
  }, 0);

  const descontoExibido = descontoGlobal > 0
    ? subtotalOriginal - subtotal
    : 0;
  const total = subtotal;

  document.getElementById('cart-subtotal').textContent = formatarMoeda(subtotalOriginal);
  document.getElementById('cart-desconto').textContent = `- ${formatarMoeda(descontoExibido)}`;
  document.getElementById('cart-total').textContent    = formatarMoeda(total);
}

/**
 * Configura os botões fixos do carrinho: Cancelar, Cliente e Cobrar.
 */
function configurarBotoesCarrinho() {
  /* Cancelar: limpa o carrinho após confirmação */
  document.getElementById('btn-cancelar')?.addEventListener('click', () => {
    if (itensCarrinho.length === 0) return;
    if (confirm('Deseja cancelar a venda e esvaziar o carrinho?')) {
      itensCarrinho = [];
      /* Reseta descontos globais para não afetar a próxima venda */
      if (descontoGlobal > 0) retirarDescontoGlobal();
      renderizarCarrinho();
    }
  });

  /* Cobrar: abre o modal de cobrança */
  document.getElementById('btn-cobrar')?.addEventListener('click', abrirModalCobranca);
}

/**
 * Configura os atalhos de teclado e os botões do rodapé de atalhos.
 * F1  → abrir modal de consulta de produto.
 * F12 → abrir modal de cobrança.
 * ESC → cancelar venda (se nenhum modal aberto e carrinho com itens).
 */
function configurarAtalhoDeTeclado() {
  document.addEventListener('keydown', e => {
    /* F1 — Consulta de produto */
    if (e.key === 'F1') {
      e.preventDefault();
      const modalConsulta = document.getElementById('modal-consulta');
      if (modalConsulta && modalConsulta.style.display !== 'none') {
        /* Modal já aberto: F1 confirma adição ao carrinho */
        adicionarProdutoConsulta();
      } else {
        abrirModalConsulta();
      }
    }

    /* F8 — Desconto Global */
    if (e.key === 'F8') {
      e.preventDefault();
      if (descontoGlobal > 0) {
        retirarDescontoGlobal();
      } else {
        abrirModalDesconto();
      }
    }

    /* F9 — Markup Global */
    if (e.key === 'F9') {
      e.preventDefault();
      if (markupGlobal > 0) {
        // Se já existe markup, retira ao pressionar F9 novamente
        retirarMarkupGlobal();
      } else {
        abrirModalMarkup();
      }
    }

    /* F12 — Cobrança */
    if (e.key === 'F12') {
      e.preventDefault();
      abrirModalCobranca();
    }

    /* ESC — Cancela venda (somente se nenhum modal estiver aberto) */
    if (e.key === 'Escape') {
      const modalCobranca = document.getElementById('modal-cobranca');
      const modalConsulta = document.getElementById('modal-consulta');
      const algumAberto   = (modalCobranca?.style.display !== 'none') ||
                            (modalConsulta?.style.display !== 'none');
      if (!algumAberto && itensCarrinho.length > 0) {
        if (confirm('Deseja cancelar a venda e esvaziar o carrinho?')) {
          itensCarrinho = [];
          renderizarCarrinho();
        }
      }
    }
  });

  /* Botões do rodapé */
  document.getElementById('shortcut-cobrar')?.addEventListener('click', abrirModalCobranca);

  /* Botão F1 do rodapé — consulta de produto */
  document.querySelector('.shortcut-btn[data-key="F1"]')
    ?.addEventListener('click', abrirModalConsulta);

  /* Botão F8 do rodapé — Desconto */
  document.querySelector('.shortcut-btn[data-key="F8"]')
    ?.addEventListener('click', () => {
      if (descontoGlobal > 0) retirarDescontoGlobal();
      else abrirModalDesconto();
    });

  /* Botão F9 do rodapé — Markup */
  document.querySelector('.shortcut-btn[data-key="F9"]')
    ?.addEventListener('click', () => {
      if (markupGlobal > 0) retirarMarkupGlobal();
      else abrirModalMarkup();
    });

  /* Demais botões em breve (ignora cobrar, consulta, desconto e markup) */
  document.querySelectorAll('.shortcut-btn:not(#shortcut-cobrar):not([data-key="F1"]):not([data-key="F8"]):not([data-key="F9"])').forEach(btn => {
    btn.addEventListener('click', () => {
      const label = btn.querySelector('.shortcut-label')?.textContent || btn.textContent.trim() || 'Função';
      alert(`"${label}" será implementado em breve.`);
    });
  });

}

// ─────────────────────────────────────────────
// MODAL DE CONSULTA DE PRODUTO (F1)
// ─────────────────────────────────────────────

/** Produto atualmente selecionado na consulta (para adicionar ao carrinho). */
let produtoConsultaSelecionado = null;

/**
 * Configura todos os eventos do modal de consulta de produto.
 * Abre com F1 / botão do rodapé.
 */
function configurarModalConsulta() {
  const modal        = document.getElementById('modal-consulta');
  const input        = document.getElementById('consulta-input');
  const btnFechar    = document.getElementById('btn-fechar-consulta');
  const btnAdicionar = document.getElementById('btn-consulta-adicionar');
  const btnCancelar  = document.getElementById('btn-consulta-cancelar');

  if (!modal) return;

  /* Fechar */
  btnFechar?.addEventListener('click', fecharModalConsulta);
  btnCancelar?.addEventListener('click', fecharModalConsulta);
  modal.addEventListener('click', e => { if (e.target === modal) fecharModalConsulta(); });

  /* Busca em tempo real */
  input?.addEventListener('input', () => renderizarConsulta(input.value));

  /* ESC dentro do modal: fecha */
  input?.addEventListener('keydown', e => {
    if (e.key === 'Escape') fecharModalConsulta();
  });

  /* Adicionar ao carrinho via botão */
  btnAdicionar?.addEventListener('click', adicionarProdutoConsulta);
}

/** Abre o modal de consulta e foca o input. */
function abrirModalConsulta() {
  produtoConsultaSelecionado = null;
  const modal = document.getElementById('modal-consulta');
  const input = document.getElementById('consulta-input');
  const resultado = document.getElementById('consulta-resultado');
  const btnAdicionar = document.getElementById('btn-consulta-adicionar');

  if (input) input.value = '';
  if (resultado) resultado.innerHTML = `
    <div class="consulta-vazio">
      <span class="material-symbols-rounded">inventory_2</span>
      <p>Digite para buscar um produto</p>
    </div>`;
  if (btnAdicionar) btnAdicionar.disabled = true;
  if (modal) modal.style.display = 'flex';
  setTimeout(() => input?.focus(), 80);
}

/** Fecha o modal de consulta. */
function fecharModalConsulta() {
  const modal = document.getElementById('modal-consulta');
  if (modal) modal.style.display = 'none';
  produtoConsultaSelecionado = null;
  /* Devolve foco ao campo de busca principal */
  document.getElementById('searchProduct')?.focus();
}

/**
 * Renderiza o resultado da consulta com base no termo digitado.
 * Usa os mesmos critérios de busca da vitrine (mín. 3 chars, nome + código).
 * @param {string} raw - Valor digitado no input de consulta
 */
function renderizarConsulta(raw) {
  const resultado    = document.getElementById('consulta-resultado');
  const btnAdicionar = document.getElementById('btn-consulta-adicionar');
  if (!resultado) return;

  const termo      = raw.trim();
  const termoBusca = normalizar(termo);
  const termoUpper = termo.toUpperCase();

  /* Aguarda mínimo 3 caracteres */
  if (termo.length < 3) {
    resultado.innerHTML = `
      <div class="consulta-vazio">
        <span class="material-symbols-rounded">inventory_2</span>
        <p>${termo.length > 0 ? `Digite mais ${3 - termo.length} letra(s)...` : 'Digite para buscar um produto'}</p>
      </div>`;
    produtoConsultaSelecionado = null;
    if (btnAdicionar) btnAdicionar.disabled = true;
    return;
  }

  /* Filtra produtos (mesmos critérios da vitrine) */
  const encontrados = todosProdutos.filter(p => {
    const codCurto = p.id.slice(-6).toUpperCase();
    const passaCod = (
      p.codigo.toUpperCase().includes(termoUpper)       ||
      p.codigoBarras.toUpperCase().includes(termoUpper) ||
      codCurto.includes(termoUpper)
    );
    const passaNome = normalizar(p.nome).includes(termoBusca);
    return passaCod || passaNome;
  });

  if (encontrados.length === 0) {
    resultado.innerHTML = `
      <div class="consulta-vazio">
        <span class="material-symbols-rounded">search_off</span>
        <p>Nenhum produto encontrado.</p>
      </div>`;
    produtoConsultaSelecionado = null;
    if (btnAdicionar) btnAdicionar.disabled = true;
    return;
  }

  /* 1 resultado → exibe card completo */
  if (encontrados.length === 1) {
    selecionarProdutoConsulta(encontrados[0]);
    return;
  }

  /* Múltiplos → lista clicável */
  produtoConsultaSelecionado = null;
  if (btnAdicionar) btnAdicionar.disabled = true;

  const lista = document.createElement('div');
  lista.className = 'consulta-multiplos';

  encontrados.forEach(p => {
    const item = document.createElement('div');
    item.className = 'consulta-multiplos-item';
    item.innerHTML = `
      <span class="nome" title="${escaparHtml(p.nome)}">${escaparHtml(p.nome)}</span>
      <span class="preco">R$ ${p.precoVenda.toFixed(2).replace('.', ',')}</span>
    `;
    item.addEventListener('click', () => {
      document.querySelectorAll('.consulta-multiplos-item').forEach(i => i.classList.remove('selected'));
      item.classList.add('selected');
      selecionarProdutoConsulta(p);
    });
    lista.appendChild(item);
  });

  resultado.innerHTML = '';
  resultado.appendChild(lista);
}

/**
 * Exibe o card completo de um produto no modal de consulta.
 * @param {object} prod - Produto selecionado
 */
function selecionarProdutoConsulta(prod) {
  produtoConsultaSelecionado = prod;
  const resultado    = document.getElementById('consulta-resultado');
  const btnAdicionar = document.getElementById('btn-consulta-adicionar');

  const fotoSrc  = prod.fotoUrl || (prod.fotos && prod.fotos[0])
    || 'https://placehold.co/130x130/e8f5e9/3d8b37?text=📦';
  const preco    = `R$ ${prod.precoVenda.toFixed(2).replace('.', ',')}`;
  const codExib  = prod.codigoBarras || prod.codigo || prod.id.slice(-6).toUpperCase();

  /* Linha de estoque (só exibe se o campo existir) */
  const estoqueHtml = prod.estoque != null
    ? `<div class="consulta-produto-extra">
        <span class="material-symbols-rounded" style="font-size:15px;">inventory</span>
        Estoque: <strong>${prod.estoque} ${prod.unidade}</strong>
       </div>`
    : '';

  /* Observação (só exibe se preenchida) */
  const obsHtml = prod.observacao
    ? `<div class="consulta-produto-obs">${escaparHtml(prod.observacao)}</div>`
    : '';

  resultado.innerHTML = `
    <div class="consulta-produto-card">
      <img
        class="consulta-produto-foto"
        src="${escaparHtml(fotoSrc)}"
        alt="${escaparHtml(prod.nome)}"
        onerror="this.src='https://placehold.co/130x130/e8f5e9/3d8b37?text=📦'"
      >
      <div class="consulta-produto-info">
        <div class="consulta-produto-nome">${escaparHtml(prod.nome)}</div>
        <div class="consulta-produto-cod">
          <span class="material-symbols-rounded" style="font-size:16px;">barcode</span>
          ${escaparHtml(codExib)}
        </div>
        ${estoqueHtml}
        ${obsHtml}
        <div class="consulta-produto-preco">${preco}</div>
      </div>
    </div>
  `;

  if (btnAdicionar) btnAdicionar.disabled = false;
}

/** Adiciona o produto selecionado na consulta ao carrinho e fecha o modal. */
function adicionarProdutoConsulta() {
  if (!produtoConsultaSelecionado) return;
  adicionarAoCarrinho(produtoConsultaSelecionado);
  fecharModalConsulta();
}

// ─────────────────────────────────────────────
// MODAL DE SELEÇÃO DE CLIENTE
// ─────────────────────────────────────────────

/** Cliente atualmente vinculado à venda */
let clienteSelecionado = null;

/** Índice do cliente atualmente destacado via teclado no modal de seleção. */
let clienteIndexSelecionado = 0;

/** Lista de clientes atualmente exibida no modal (para navegação por teclado). */
let clientesListaAtual = [];

function configurarModalSelecaoCliente() {
  const modal       = document.getElementById('modal-selecao-cliente');
  const btnAbrir    = document.getElementById('btn-cliente');
  const btnFechar   = document.getElementById('btn-fechar-selecao-cliente');
  const btnCancelar = document.getElementById('btn-cancelar-selecao-cliente');
  const inputBusca  = document.getElementById('busca-cliente-input');

  if (!modal) return;

  btnAbrir?.addEventListener('click', abrirModalSelecaoCliente);
  btnFechar?.addEventListener('click', fecharModalSelecaoCliente);
  btnCancelar?.addEventListener('click', fecharModalSelecaoCliente);
  
  modal.addEventListener('click', e => { 
    if (e.target === modal) fecharModalSelecaoCliente(); 
  });

  inputBusca?.addEventListener('keydown', e => {
    if (e.key === 'Escape') { fecharModalSelecaoCliente(); return; }

    const itens = document.querySelectorAll('#resultado-cliente .cliente-item');
    if (itens.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      clienteIndexSelecionado = Math.min(clienteIndexSelecionado + 1, itens.length - 1);
      atualizarSelecaoCliente(itens);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      clienteIndexSelecionado = Math.max(clienteIndexSelecionado - 1, 0);
      atualizarSelecaoCliente(itens);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const cliente = clientesListaAtual[clienteIndexSelecionado];
      if (cliente) selecionarClienteVenda(cliente);
      return;
    }
  });

  /* Busca com debounce para não floodar o Firestore */
  let debounceTimer;
  inputBusca?.addEventListener('input', e => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => buscarClientesFirestore(e.target.value), 400);
  });
}

function abrirModalSelecaoCliente() {
  const modal = document.getElementById('modal-selecao-cliente');
  const input = document.getElementById('busca-cliente-input');
  const result = document.getElementById('resultado-cliente');

  if (input) input.value = '';
  if (result) result.innerHTML = `
    <div class="consulta-vazio">
      <span class="material-symbols-rounded">group</span>
      <p>Digite para buscar um cliente</p>
    </div>`;

  if (modal) modal.style.display = 'flex';
  setTimeout(() => input?.focus(), 80);
}

function fecharModalSelecaoCliente() {
  const modal = document.getElementById('modal-selecao-cliente');
  if (modal) modal.style.display = 'none';
  document.getElementById('searchProduct')?.focus();
}

/**
 * Busca clientes no banco pelo nome ou telefone
 */
async function buscarClientesFirestore(termo) {
  const resultArea = document.getElementById('resultado-cliente');
  if (!resultArea) return;

  const busca = termo.trim();
  if (busca.length < 3) {
    resultArea.innerHTML = `
      <div class="consulta-vazio">
        <span class="material-symbols-rounded">group</span>
        <p>${busca.length > 0 ? `Digite mais ${3 - busca.length} letra(s)...` : 'Digite para buscar um cliente'}</p>
      </div>`;
    return;
  }

  resultArea.innerHTML = `
    <div class="consulta-vazio">
      <div class="spinner" style="width:24px;height:24px;border-width:3px;border-color:var(--primary-color) transparent var(--primary-color) transparent;"></div>
      <p>Buscando...</p>
    </div>`;

  try {
    /* Como Firestore não tem 'LIKE', buscamos todos ativos e filtramos no cliente. 
       Para bancos muito grandes, isso deve ser feito via Algolia ou similar. */
    const q = query(collection(db, 'clientes'), where('status', '==', 'Ativo'));
    const snap = await getDocs(q);
    
    const termoUpper = busca.toUpperCase();
    const termoNumMatch = busca.replace(/\D/g, ''); // só números para telefone

    const encontrados = [];
    snap.forEach(doc => {
      const c = doc.data();
      const nomeMatch = (c.nome || '').toUpperCase().includes(termoUpper);
      
      let telMatch = false;
      if (termoNumMatch.length > 0 && c.telefone) {
         telMatch = c.telefone.replace(/\D/g, '').includes(termoNumMatch);
      }

      if (nomeMatch || telMatch) {
        encontrados.push({ id: doc.id, ...c });
      }
    });

    if (encontrados.length === 0) {
      resultArea.innerHTML = `
        <div class="consulta-vazio">
          <span class="material-symbols-rounded">person_off</span>
          <p>Nenhum cliente encontrado.</p>
        </div>`;
      return;
    }

    renderizarListaClientes(encontrados);

  } catch (erro) {
    console.error('[PDV] Erro buscar clientes:', erro);
    resultArea.innerHTML = `
      <div class="consulta-vazio" style="color:var(--danger-color)">
        <span class="material-symbols-rounded">error</span>
        <p>Erro na busca.</p>
      </div>`;
  }
}

function atualizarSelecaoCliente(itens) {
  itens.forEach((el, idx) => {
    const ativo = idx === clienteIndexSelecionado;
    el.classList.toggle('selected', ativo);
    el.style.background = ativo ? 'var(--primary-light, #e8f5e9)' : '';
    el.style.outline    = ativo ? '2px solid var(--primary-color)' : '';
    el.style.borderRadius = '8px';
    if (ativo) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
}

function renderizarListaClientes(lista) {
  const resultArea = document.getElementById('resultado-cliente');
  const container = document.createElement('div');
  container.className = 'consulta-lista-clientes';

  /* Reseta o índice e salva a lista para acesso via teclado */
  clienteIndexSelecionado = 0;
  clientesListaAtual = lista;

  lista.forEach((c, idx) => {
    const item = document.createElement('div');
    item.className = 'cliente-item';
    item.dataset.idx = idx;

    // Mostra tipo se for instalador, senão nada especial
    const badgeTipo = c.tipo === 'Instalador'
      ? `<span class="badge badge-amber" style="font-size:10px;padding:2px 6px;">Instalador</span>`
      : '';

    item.innerHTML = `
      <div class="cliente-info">
        <div style="display:flex;align-items:center;gap:8px;">
           <span class="cliente-nome">${escaparHtml(c.nome)}</span>
           ${badgeTipo}
        </div>
        <div class="cliente-detalhes">
          <span title="Telefone"><span class="material-symbols-rounded" style="font-size:14px;">call</span> ${escaparHtml(c.telefone || '—')}</span>
          <span title="Cidade"><span class="material-symbols-rounded" style="font-size:14px;">location_city</span> ${escaparHtml(c.cidade || '—')}</span>
        </div>
      </div>
      <button class="btn btn-pay" style="padding:6px 14px; font-size:13px; border-radius:6px;">Selecionar</button>
    `;

    /* Hover: destaca o item e atualiza o índice de navegação */
    item.addEventListener('mouseenter', () => {
      clienteIndexSelecionado = idx;
      const todos = document.querySelectorAll('#resultado-cliente .cliente-item');
      atualizarSelecaoCliente(todos);
    });

    item.addEventListener('click', () => selecionarClienteVenda(c));
    container.appendChild(item);
  });

  resultArea.innerHTML = '';
  resultArea.appendChild(container);

  /* Seleciona automaticamente o primeiro item após renderizar */
  const itens = container.querySelectorAll('.cliente-item');
  if (itens.length > 0) atualizarSelecaoCliente(itens);
}

function selecionarClienteVenda(cliente) {
  clienteSelecionado = cliente;
  fecharModalSelecaoCliente();
  
  // Atualiza visual do botão de cliente no carrinho
  const btnCliente = document.getElementById('btn-cliente');
  if (btnCliente) {
    const primeiroNome = cliente.nome.split(' ')[0];
    btnCliente.innerHTML = `
      <span class="material-symbols-rounded">person_check</span>
      <div style="display:flex;flex-direction:column;align-items:flex-start;line-height:1.2;">
         <span style="font-size:11px;font-weight:400;opacity:0.8;">Cliente:</span>
         <span style="font-size:14px;text-overflow:ellipsis;overflow:hidden;max-width:80px;white-space:nowrap;">${escaparHtml(primeiroNome)}</span>
      </div>
    `;
    btnCliente.style.background = 'var(--primary-color)';
    btnCliente.style.color = 'white';
    btnCliente.title = `Clicar para remover: ${cliente.nome}`;
    
    // Troca o evento para remover cliente ao clicar novamente
    btnCliente.onclick = removerClienteVenda;
  }
}

function removerClienteVenda(e) {
  if (e) e.preventDefault();
  if (confirm('Deseja remover o cliente desta venda?')) {
    clienteSelecionado = null;
    const btnCliente = document.getElementById('btn-cliente');
    if (btnCliente) {
      btnCliente.innerHTML = `
        <span class="material-symbols-rounded">person_add</span>
        Cliente
      `;
      btnCliente.style.background = '';
      btnCliente.style.color = '';
      btnCliente.title = 'Vincular cliente à venda';
      btnCliente.onclick = abrirModalSelecaoCliente; // Volta ao evento original
    }
  }
}

// ─────────────────────────────────────────────
// MODAL DE COBRANÇA
// ─────────────────────────────────────────────

/**
 * Configura todos os eventos do modal de cobrança:
 * fechar, chips de pagamento, campos de valor e confirmar venda.
 */
function configurarModalCobranca() {
  /* Fechar modal: botão X e clique fora do card */
  document.getElementById('btn-fechar-cobranca')?.addEventListener('click', fecharModalCobranca);
  document.getElementById('modal-cobranca')?.addEventListener('click', e => {
    if (e.target === e.currentTarget) fecharModalCobranca();
  });

  /* Cancelar dentro do modal */
  document.getElementById('btn-cancelar-cobranca')?.addEventListener('click', fecharModalCobranca);

  /* Chips de forma de pagamento */
  document.querySelectorAll('.payment-option').forEach(btn => {
    btn.addEventListener('click', () => toggleFormaPagamento(btn));
  });

  /* Confirmar venda */
  document.getElementById('btn-confirmar-venda')?.addEventListener('click', finalizarVenda);
}

/**
 * Abre o modal de cobrança.
 * Bloqueia se o carrinho estiver vazio.
 */
function abrirModalCobranca() {
  if (itensCarrinho.length === 0) {
    alert('Adicione produtos ao carrinho antes de cobrar.');
    return;
  }

  /*
   * Valida a regra "exigirCliente" da configuração da loja.
   * Se ativado, bloqueia o avanço para cobrança sem cliente vinculado.
   */
  if (configLoja.exigirCliente === 'sim' && !clienteSelecionado) {
    alert('Esta loja exige que um cliente seja vinculado antes de finalizar a venda.\nClique no botão "Cliente" para vincular.');
    return;
  }

  /* Limpa o estado do modal a cada abertura */
  formasPagamentoSelecionadas = [];

  /*
   * Calcula o preço bruto original (sem nenhum desconto) para usar como base
   * única de cálculo durante toda a sessão do modal.
   * subtotalBaseCobranca é compartilhada com recalcularTroco().
   */
  subtotalBaseCobranca = itensCarrinho.reduce((acc, i) => {
    const prodRef = todosProdutos.find(p => p.id === i.produtoId);
    if (!prodRef) return acc + i.subtotal;
    const precoBase = markupGlobal > 0
      ? prodRef.precoVenda * (1 + markupGlobal / 100)
      : prodRef.precoVenda;
    return acc + precoBase * i.quantidade;
  }, 0);

  /*
   * descontoManual começa já com o valor equivalente ao descontoGlobal (F8),
   * pois o campo do modal representa o desconto TOTAL (não adicional).
   * Assim: total inicial = subtotalBaseCobranca - descontoManual
   *                      = preço bruto - (F8 aplicado)
   *                      = preço com F8 ✓
   * Ao zerar o campo: descontoManual = 0 → total volta ao preço bruto ✓
   */
  descontoManual = subtotalBaseCobranca * (descontoGlobal / 100);

  document.querySelectorAll('.payment-option').forEach(b => b.classList.remove('selected'));
  document.getElementById('campos-pagamento').innerHTML = '';
  document.getElementById('troco-box').style.display = 'none';
  document.getElementById('cobranca-alerta').style.display = 'none';
  document.getElementById('btn-confirmar-venda').disabled = true;

  /* Injeta o campo de desconto pré-preenchido com o percentual do F8. */
  renderizarCampoDesconto(descontoGlobal);

  /*
   * Total inicial = preço bruto - desconto do F8
   * (equivalente ao subtotal do carrinho que já tem o F8 nos preços)
   */
  const totalEl = document.getElementById('cobranca-total-valor');
  if (totalEl) totalEl.textContent = formatarMoeda(Math.max(subtotalBaseCobranca - descontoManual, 0));

  const modal = document.getElementById('modal-cobranca');
  if (modal) modal.style.display = 'flex';
}

/** Fecha o modal de cobrança. */
function fecharModalCobranca() {
  const modal = document.getElementById('modal-cobranca');
  if (modal) modal.style.display = 'none';
}

/**
 * Ativa ou desativa uma forma de pagamento ao clicar no chip.
 * Permite múltiplas formas (ex: Dinheiro + PIX).
 * @param {HTMLElement} btn - Botão do chip clicado
 */
function toggleFormaPagamento(btn) {
  const tipo = btn.dataset.tipo;
  btn.classList.toggle('selected');

  if (btn.classList.contains('selected')) {
    /* Adiciona a forma de pagamento */
    formasPagamentoSelecionadas.push({ tipo, valor: 0 });
  } else {
    /* Remove a forma de pagamento */
    formasPagamentoSelecionadas = formasPagamentoSelecionadas.filter(f => f.tipo !== tipo);
  }

  renderizarCamposPagamento();
}

/**
 * Renderiza os campos de valor para cada forma de pagamento selecionada.
 * Cada campo dispara o recálculo de troco ao ser digitado.
 */
function renderizarCamposPagamento() {
  const container = document.getElementById('campos-pagamento');
  if (!container) return;

  container.innerHTML = '';

  if (formasPagamentoSelecionadas.length === 0) {
    document.getElementById('troco-box').style.display = 'none';
    document.getElementById('btn-confirmar-venda').disabled = true;
    return;
  }

  /* Label da seção */
  const label = document.createElement('p');
  label.className = 'cobranca-section-label';
  label.textContent = 'Valores por forma de pagamento';
  container.appendChild(label);

  /* Ícones por tipo de pagamento */
  const icones = {
    DINHEIRO: 'payments',
    PIX:      'pix',
    DEBITO:   'credit_card',
    CREDITO:  'credit_score'
  };
  const labels = {
    DINHEIRO: 'Dinheiro',
    PIX:      'PIX',
    DEBITO:   'Débito',
    CREDITO:  'Crédito'
  };

  formasPagamentoSelecionadas.forEach(forma => {
    const field = document.createElement('div');
    field.className = 'payment-field';

    /* Para PIX, Débito e Crédito: preenche com o total real a pagar (já com desconto).
     * Para Dinheiro: sempre 0 (o operador digita o valor recebido). */
    const totalAPagar = Math.max(
      (subtotalBaseCobranca > 0 ? subtotalBaseCobranca : itensCarrinho.reduce((acc, i) => acc + i.subtotal, 0))
      - descontoManual,
      0
    );
    const jaInformado   = formasPagamentoSelecionadas
      .filter(f => f.tipo !== forma.tipo)
      .reduce((acc, f) => acc + (f.valor || 0), 0);
    const valorSugerido = forma.tipo !== 'DINHEIRO'
      ? Math.max(0, totalAPagar - jaInformado)
      : 0;

    /* Registra o valor sugerido no array de pagamento */
    if (valorSugerido > 0) {
      const f = formasPagamentoSelecionadas.find(x => x.tipo === forma.tipo);
      if (f) f.valor = valorSugerido;
    }

    const valorFormatado = valorSugerido > 0
      ? valorSugerido.toFixed(2)
      : '';

    field.innerHTML = `
      <span class="payment-field-label">
        <span class="material-symbols-rounded" style="font-size:18px;">${icones[forma.tipo]}</span>
        ${labels[forma.tipo]}
      </span>
      <input
        type="number"
        inputmode="decimal"
        min="0"
        step="0.01"
        placeholder="0,00"
        value="${valorFormatado}"
        data-tipo="${escaparHtml(forma.tipo)}"
        id="campo-${forma.tipo}"
      >
    `;

    /* Atualiza o valor da forma de pagamento e recalcula troco */
    field.querySelector('input').addEventListener('input', e => {
      const f = formasPagamentoSelecionadas.find(x => x.tipo === forma.tipo);
      if (f) f.valor = parseFloat(e.target.value) || 0;
      recalcularTroco();
    });

    container.appendChild(field);
  });

  recalcularTroco();
}

/**
 * Valor do desconto total aplicado no modal de cobrança (em R$).
 * Representa o desconto completo (F8 + extra) calculado a partir do preço bruto.
 * Reinicializado a cada abertura do modal.
 */
let descontoManual = 0;

/**
 * Subtotal bruto (preço de tabela × qtd, sem nenhum desconto).
 * Serve como única base de cálculo para o desconto e o total no modal de cobrança.
 * Garante consistência entre o campo de desconto, o total exibido e o troco.
 */
let subtotalBaseCobranca = 0;

/**
 * Injeta o campo de desconto no topo do modal de cobrança.
 * Respeita o limite configurado em configLoja.descontoMaximo.
 * Se descontoMaximo = 0, o campo NÃO é exibido (desconto proibido).
 */
/**
 * @param {number} [pctInicial=0] - Percentual pré-preenchido (vindo do descontoGlobal F8).
 */
function renderizarCampoDesconto(pctInicial = 0) {
  /* Remove campo anterior para evitar duplicatas */
  document.getElementById('campo-desconto-wrap')?.remove();

  /* Se desconto for proibido pela configuração, não mostra o campo */
  if (configLoja.descontoMaximo <= 0) return;

  /*
   * O subtotal base para cálculo do campo é o subtotal ORIGINAL (sem o descontoGlobal),
   * pois o percentual exibido deve fazer sentido para o operador.
   */
  const subtotalOriginal = itensCarrinho.reduce((acc, i) => {
    const prodRef = todosProdutos.find(p => p.id === i.produtoId);
    if (!prodRef) return acc + i.subtotal;
    const precoBase = markupGlobal > 0
      ? prodRef.precoVenda * (1 + markupGlobal / 100)
      : prodRef.precoVenda;
    return acc + precoBase * i.quantidade;
  }, 0);
  const subtotal = subtotalOriginal;
  const max = configLoja.descontoMaximo;

  /* Garante que o pctInicial não ultrapasse o máximo */
  const pctExibido = Math.min(pctInicial, max);
  const valorDescontoInicial = subtotal * (pctExibido / 100);

  /* Insere o campo acima da seção de formas de pagamento */
  const secaoPagamento = document.querySelector('.cobranca-section');
  if (!secaoPagamento) return;

  const wrap = document.createElement('div');
  wrap.id = 'campo-desconto-wrap';
  wrap.className = 'cobranca-section';
  wrap.style.cssText = 'padding: 14px 20px; margin-bottom: 4px;';
  wrap.innerHTML = `
    <p class="cobranca-section-label" style="margin-bottom: 8px;">
      <span class="material-symbols-rounded" style="font-size:16px; vertical-align:middle;">sell</span>
      Desconto (máx. ${max}%)
      ${pctExibido > 0 ? '<span style="font-size:11px; color:#c62828; font-weight:600; margin-left:6px;">(F8 aplicado)</span>' : ''}
    </p>
    <div style="display:flex; align-items:center; gap:10px;">
      <input
        type="number"
        id="input-desconto-pct"
        min="0" max="${max}" step="0.5"
        placeholder="0"
        value="${pctExibido > 0 ? pctExibido : ''}"
        style="width:90px; padding:8px 12px; border:1.5px solid #e5e7eb;
               border-radius:8px; font-size:16px; font-weight:700; text-align:center; outline:none;"
      />
      <span style="color:#6b7280; font-size:14px;">% sobre o subtotal</span>
      <span id="desconto-valor-display" style="margin-left:auto; font-weight:700; color:#c62828; font-size:15px;">- ${formatarMoeda(valorDescontoInicial)}</span>
    </div>
  `;

  /* Insere antes da primeira .cobranca-section */
  secaoPagamento.parentNode.insertBefore(wrap, secaoPagamento);

  /* Evento: recalcula ao digitar */
  document.getElementById('input-desconto-pct').addEventListener('input', e => {
    let pct = parseFloat(e.target.value) || 0;

    /* Impede o operador de ultrapassar o limite configurado */
    if (pct > max) {
      pct = max;
      e.target.value = max;
    }

    /*
     * descontoManual é calculado sobre o subtotalOriginal (preço bruto)
     * pois o % deve fazer sentido para o operador (ex: 5% de R$100 = R$5).
     */
    descontoManual = subtotalOriginal * (pct / 100);
    const displayEl = document.getElementById('desconto-valor-display');
    if (displayEl) displayEl.textContent = `- ${formatarMoeda(descontoManual)}`;

    /*
     * Total = preço bruto - desconto total digitado pelo operador.
     * subtotalBaseCobranca é o preço bruto, definido ao abrir o modal.
     * Quando o operador zera o campo: total volta ao preço original ✓
     */
    const novoTotal = Math.max(subtotalBaseCobranca - descontoManual, 0);
    const totalEl = document.getElementById('cobranca-total-valor');
    if (totalEl) totalEl.textContent = formatarMoeda(novoTotal);

    recalcularTroco();
  });
}

/**
 * Recalcula o troco com base no total do carrinho (menos desconto)
 * e nos valores digitados nas formas de pagamento.
 * Habilita ou desabilita o botão de confirmar conforme o pagamento seja suficiente.
 */
function recalcularTroco() {
  /*
   * Usa subtotalBaseCobranca (preço bruto original) como base única,
   * garantindo consistência com o campo de desconto e o total exibido.
   * Se o modal ainda não foi aberto (subtotalBaseCobranca = 0), usa o carrinho.
   */
  const baseTotal  = subtotalBaseCobranca > 0
    ? subtotalBaseCobranca
    : itensCarrinho.reduce((acc, i) => acc + i.subtotal, 0);
  const total      = Math.max(baseTotal - descontoManual, 0);
  const totalPago   = formasPagamentoSelecionadas.reduce((acc, f) => acc + (f.valor || 0), 0);
  const troco       = totalPago - total;
  const temDinheiro = formasPagamentoSelecionadas.some(f => f.tipo === 'DINHEIRO');
  const suficiente  = totalPago >= total && totalPago > 0;

  /* Botão de confirmar: habilitado somente se o pagamento for suficiente */
  document.getElementById('btn-confirmar-venda').disabled = !suficiente;

  /* Exibe o troco apenas se houver forma DINHEIRO selecionada */
  const trocoBox   = document.getElementById('troco-box');
  const trocoValor = document.getElementById('troco-valor');

  if (temDinheiro && totalPago > 0) {
    trocoBox.style.display = 'flex';
    trocoValor.textContent = formatarMoeda(Math.max(troco, 0));
    trocoBox.classList.toggle('insuficiente', troco < 0);
  } else {
    trocoBox.style.display = 'none';
  }

  /* Alerta de valor insuficiente (sem ser dinheiro) */
  const alertaEl   = document.getElementById('cobranca-alerta');
  const alertaTxt  = document.getElementById('cobranca-alerta-texto');
  if (!suficiente && totalPago > 0 && !temDinheiro) {
    alertaEl.style.display  = 'flex';
    alertaTxt.textContent   = `Faltam ${formatarMoeda(total - totalPago)} para cobrir o total.`;
  } else if (!suficiente && totalPago > 0 && temDinheiro) {
    alertaEl.style.display  = 'flex';
    alertaTxt.textContent   = `Valor insuficiente. Faltam ${formatarMoeda(Math.abs(troco))}.`;
  } else {
    alertaEl.style.display  = 'none';
  }
}

// ─────────────────────────────────────────────
// FINALIZAR VENDA — GRAVAÇÃO NO FIRESTORE
// ─────────────────────────────────────────────

/**
 * Monta o objeto de venda no formato da coleção "vendas" e o grava no Firestore.
 * Após sucesso, limpa o carrinho e fecha o modal.
 */
async function finalizarVenda() {
  const btnConfirmar = document.getElementById('btn-confirmar-venda');
  btnConfirmar.disabled  = true;
  btnConfirmar.innerHTML = `<span class="material-symbols-rounded" style="animation:spin 1s linear infinite;">sync</span> Salvando...`;

  try {
    const agora = new Date();

    /*
     * Design do desconto:
     *  - F8 define um desconto inicial, mostrando o preço reduzido nos itens do carrinho.
     *  - O campo do modal herda esse valor e permite ajustá-lo (ex: mudar % por forma de pagamento).
     *  - Os dois SÃO o mesmo desconto — o modal substitui o F8, não soma.
     *  - descontoManual = o desconto final confirmado pelo operador no modal.
     *  - subtotalBaseCobranca = preço bruto original (calculado ao abrir o modal).
     *
     * Invariante garantida:
     *   resumo.subtotal - resumo.desconto + resumo.acrescimo = resumo.total
     */
    const subtotalOriginal = subtotalBaseCobranca > 0
      ? subtotalBaseCobranca
      : itensCarrinho.reduce((acc, i) => {
          const prodRef = todosProdutos.find(p => p.id === i.produtoId);
          if (!prodRef) return acc + i.subtotal;
          const precoBase = markupGlobal > 0
            ? prodRef.precoVenda * (1 + markupGlobal / 100)
            : prodRef.precoVenda;
          return acc + precoBase * i.quantidade;
        }, 0);

    // descontoManual já representa o desconto total (F8 substituído pelo campo do modal)
    const desconto  = descontoManual;
    const acrescimo = 0;
    const total     = Math.max(subtotalOriginal - desconto + acrescimo, 0);
    const totalPago = formasPagamentoSelecionadas.reduce((acc, f) => acc + f.valor, 0);
    const troco     = Math.max(totalPago - total, 0);
    const qtdItens  = itensCarrinho.reduce((acc, i) => acc + i.quantidade, 0);

    /**
     * Objeto de venda no formato exato da coleção.
     * Todos os campos correspondem à estrutura fornecida pelo usuário.
     */
    const venda = {
      /* Identificação */
      empresaId:   'EMP_001',
      lojaId:      lojaIdOperador || 'LOJA_001',
      numeroVenda: proximoNumeroVenda,

      /* Datas */
      dataHora: agora.toISOString(),
      data:     agora.toISOString().split('T')[0],

      /* Status e origem */
      status:    'FINALIZADA',
      origem:    'PDV',

      /* Itens vendidos */
      itens: itensCarrinho.map(item => ({
        produtoId:     item.produtoId,
        nome:          item.nome,
        codigoBarras:  '',
        quantidade:    item.quantidade,
        precoUnitario: item.precoUnitario,
        subtotal:      item.subtotal
      })),

      /* Resumo financeiro:
       * subtotal = preço bruto (antes de qualquer desconto) → para exibição correta no print
       * desconto = descontoF8 + descontoManual
       * total    = subtotal - desconto + acrescimo
       * Invariante: subtotal - desconto + acrescimo === total  (sempre verdadeiro)
       */
      resumo: {
        qtdItens,
        subtotal: subtotalOriginal,   // VALOR BRUTO dos produtos (sem desconto)
        desconto,
        acrescimo,
        total
      },

      /* Formas de pagamento utilizadas */
      pagamento: formasPagamentoSelecionadas.map(f => ({
        tipo:  f.tipo,
        valor: f.valor
      })),

      troco,

      /* Cliente vinculado à venda (se houver) */
      cliente: clienteSelecionado ? {
        id: clienteSelecionado.id,
        nome: clienteSelecionado.nome,
        telefone: clienteSelecionado.telefone || null
      } : null,

      /* Operador logado */
      operador: {
        id:   usuarioAtual?.uid   || 'desconhecido',
        nome: usuarioAtual?.displayName
              || usuarioAtual?.email?.split('@')[0]
              || 'Operador'
      },

      /* Caixa fixo (implementação futura: buscar dinamicamente) */
      caixa: {
        id:     'CAIXA_001',
        numero: 1
      },

      /* Cupom fiscal */
      cupom: {
        impresso:       false,
        dataImpressao:  null
      },

      cancelada:  false,
      criadoEm:  serverTimestamp() // Timestamp do servidor Firestore
    };

    /* Grava o documento na coleção "vendas" */
    const docRef = await addDoc(collection(db, 'vendas'), venda);

    console.log(`[PDV] Venda #${proximoNumeroVenda} finalizada com sucesso. ID: ${docRef.id}`);

    /* Feedback visual de sucesso usando o Novo Modal */
    fecharModalCobranca();
    mostrarFeedbackSucesso(proximoNumeroVenda, total);

    /*
     * Impressão automática: se a configuração da loja estiver ativada,
     * abre diretamente o cupom em nova aba sem mostrar o modal de escolha.
     * Caso contrário, exibe o modal para o operador escolher o formato.
     */
    if (configLoja.impressaoAutomatica === 'sim') {
      window.open(`../impressao/cupom/index.html?id=${docRef.id}`, '_blank');
      /* Ainda exibe o modal para opções adicionais (WhatsApp, A4, etc.) */
      abrirModalImpressao(proximoNumeroVenda, total, docRef.id);
    } else {
      abrirModalImpressao(proximoNumeroVenda, total, docRef.id);
    }

    /* Incrementa o número para a próxima venda e limpa o carrinho */
    proximoNumeroVenda++;
    itensCarrinho = [];
    
    /* Reset do cliente selecionado */
    clienteSelecionado = null;
    const btnCliente = document.getElementById('btn-cliente');
    if (btnCliente) {
      btnCliente.innerHTML = `<span class="material-symbols-rounded">person_add</span> Cliente`;
      btnCliente.style.background = '';
      btnCliente.style.color = '';
      btnCliente.title = 'Vincular cliente à venda';
      btnCliente.onclick = abrirModalSelecaoCliente;
    }

    atualizarBadgeNumeroVenda();
    renderizarCarrinho();

  } catch (erro) {
    console.error('[PDV] Erro ao finalizar venda:', erro);
    alert('Erro ao salvar a venda. Verifique sua conexão e tente novamente.');

    /* Reabilita o botão em caso de erro */
    btnConfirmar.disabled  = false;
    btnConfirmar.innerHTML = `<span class="material-symbols-rounded">check_circle</span> Confirmar Venda`;
  }
}

/**
 * Exibe uma notificação temporária de venda finalizada com sucesso.
 * @param {number} numero - Número da venda finalizada
 * @param {number} total  - Total cobrado
 */
function mostrarFeedbackSucesso(numero, total) {
  /* Remove notificação anterior se ainda estiver visível */
  document.querySelector('.toast-sucesso')?.remove();

  const toast = document.createElement('div');
  toast.className = 'toast-sucesso';
  toast.style.cssText = [
    'position:fixed', 'bottom:24px', 'left:50%',
    'transform:translateX(-50%)',
    'background:#1a5e1a', 'color:white',
    'padding:14px 24px', 'border-radius:12px',
    'font-weight:600', 'font-size:15px',
    'box-shadow:0 8px 24px rgba(0,0,0,0.25)',
    'display:flex', 'align-items:center', 'gap:10px',
    'z-index:9999', 'animation:slideUpModal .3s ease'
  ].join(';');

  toast.innerHTML = `
    <span class="material-symbols-rounded" style="font-size:22px;">check_circle</span>
    Venda #${String(numero).padStart(4, '0')} finalizada — ${formatarMoeda(total)}
  `;

  document.body.appendChild(toast);

  /* Remove automaticamente após 4 segundos */
  setTimeout(() => toast.remove(), 4000);
}

// ─────────────────────────────────────────────
// MODAL DE IMPRESSÃO / WHATSAPP
// ─────────────────────────────────────────────

/**
 * Configura os botões do modal de ação final (Imprimir, WhatsApp, Fechar).
 */
function configurarModalImpressao() {
  const modal = document.getElementById('modal-impressao');
  const btnFechar = document.getElementById('btn-fechar-impressao');
  const btnPular = document.getElementById('btn-pular-impressao');
  const btnWhatsapp = document.getElementById('btn-whatsapp-venda');

  if (!modal) return;

  const fechar = () => {
    modal.style.display = 'none';
  };

  btnFechar?.addEventListener('click', fechar);
  btnPular?.addEventListener('click', fechar);

  // O listener de clique da Impressão agora é recriado dinamicamente a cada venda no abrirModalImpressao
  // btnImprimir.addEventListener('click', ...);

  btnWhatsapp?.addEventListener('click', () => {
    alert('Função de envio por WhatsApp em desenvolvimento.');
  });
}

function abrirModalImpressao(numeroVenda, total, docId) {
  const modal = document.getElementById('modal-impressao');
  const numEl = document.getElementById('impressao-numero-venda');
  const totalEl = document.getElementById('impressao-total-venda');
  const btnImprimirCupom = document.getElementById('btn-imprimir-cupom');
  const btnImprimirA5 = document.getElementById('btn-imprimir-a5');
  const btnImprimirA4 = document.getElementById('btn-imprimir-a4');

  if (!modal) return;

  if (numEl) numEl.textContent = `#${String(numeroVenda).padStart(4, '0')}`;
  if (totalEl) totalEl.textContent = formatarMoeda(total);

  // Sobrescreve a ação dos botões especificamente para este documento novo
  if (docId) {
    if (btnImprimirCupom) {
      btnImprimirCupom.onclick = () => window.open(`../impressao/cupom/index.html?id=${docId}`, '_blank');
    }
    if (btnImprimirA5) {
      btnImprimirA5.onclick = () => window.open(`../impressao/A5/index.html?id=${docId}`, '_blank');
    }
    if (btnImprimirA4) {
      btnImprimirA4.onclick = () => window.open(`../impressao/A4/index.html?id=${docId}`, '_blank');
    }
  }

  modal.style.display = 'flex';
}

// ─────────────────────────────────────────────
// UTILITÁRIOS
// ─────────────────────────────────────────────

/**
 * Formata um número como moeda brasileira (ex: 20.50 → "R$ 20,50").
 * @param {number} valor - Valor numérico
 * @returns {string} Moeda formatada
 */
function formatarMoeda(valor) {
  return `R$ ${Number(valor).toFixed(2).replace('.', ',')}`;
}

/**
 * Normaliza uma string para busca: minúsculas e sem acentos.
 * @param {string} texto - Texto a normalizar
 * @returns {string} Texto normalizado
 */
function normalizar(texto) {
  return String(texto)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Escapa caracteres HTML especiais para evitar XSS.
 * @param {string} texto - Texto bruto do Firestore
 * @returns {string} Texto seguro para inserção em innerHTML
 */
function escaparHtml(texto) {
  return String(texto)
    .replace(/&/g,  '&amp;')
    .replace(/</g,  '&lt;')
    .replace(/>/g,  '&gt;')
    .replace(/"/g,  '&quot;')
    .replace(/'/g,  '&#39;');
}

// ─────────────────────────────────────────────
// MODAL DE MARKUP GLOBAL (F9)
// ─────────────────────────────────────────────

function abrirModalMarkup() {
  const modal = document.getElementById('modal-markup');
  const input = document.getElementById('markup-input');
  if (!modal || !input) return;

  modal.style.display = 'flex';
  input.value = '';
  setTimeout(() => input.focus(), 100);
}

function fecharModalMarkup() {
  const modal = document.getElementById('modal-markup');
  if (modal) modal.style.display = 'none';
}

function configurarModalMarkup() {
  const btnConfirmar = document.getElementById('btn-confirmar-markup');
  const btnCancelar  = document.getElementById('btn-cancelar-markup');
  const btnFechar    = document.getElementById('btn-fechar-markup');
  const input        = document.getElementById('markup-input');

  const confirmar = () => {
    const valor = parseFloat(input.value);
    if (!isNaN(valor) && valor >= 0) {
      aplicarMarkupGlobal(valor);
      fecharModalMarkup();
    } else {
      alert('Por favor, insira um valor numérico válido.');
    }
  };

  btnConfirmar?.addEventListener('click', confirmar);
  btnCancelar?.addEventListener('click', fecharModalMarkup);
  btnFechar?.addEventListener('click', fecharModalMarkup);

  input?.addEventListener('keydown', e => {
    if (e.key === 'Enter') confirmar();
    if (e.key === 'Escape') fecharModalMarkup();
  });
}

function aplicarMarkupGlobal(porcentagem) {
  markupGlobal = porcentagem;
  
  // 1. Atualiza o visual da tecla de atalho
  const shortcut = document.getElementById('shortcut-markup');
  if (shortcut) {
    if (markupGlobal > 0) {
      shortcut.classList.add('active-markup');
      shortcut.querySelector('.shortcut-label').textContent = `Markup ${markupGlobal}%`;
    } else {
      shortcut.classList.remove('active-markup');
      shortcut.querySelector('.shortcut-label').textContent = 'Markup';
    }
  }

  // 2. Atualiza todos os itens no carrinho para o novo preço com markup
  itensCarrinho.forEach(item => {
    const prodRef = todosProdutos.find(p => p.id === item.produtoId);
    if (prodRef) {
      item.precoUnitario = prodRef.precoVenda * (1 + markupGlobal / 100);
      item.subtotal = item.quantidade * item.precoUnitario;
    }
  });

  // 3. Re-renderiza tudo
  renderizarVitrine();
  renderizarCarrinho();
}

function retirarMarkupGlobal() {
  aplicarMarkupGlobal(0);
}

// ─────────────────────────────────────────────
// MODAL DE DESCONTO GLOBAL (F8)
// ─────────────────────────────────────────────

/**
 * Porcentagem de desconto aplicada globalmente ao carrinho (via F8).
 * Diferente do descontoManual (digitado no modal de cobrança), este
 * desconto fica visível no resumo do carrinho para o operador acompanhar.
 * Zerado ao cancelar a venda ou ao pressionar F8 novamente.
 */
let descontoGlobal = 0;

/**
 * Configura o modal de desconto (atalho F8).
 * Espelha o padrão do modal de markup (F9):
 *  - Campo numérico para informar o percentual
 *  - Confirmar com Enter / botão
 *  - Cancelar com ESC / botão
 *
 * Respeita o limite configurado em configLoja.descontoMaximo.
 * Se descontoMaximo = 0, exibe aviso de que desconto não está habilitado.
 */
function configurarModalDesconto() {
  /* O modal é criado dinamicamente na primeira abertura */
}

/** Abre o modal de desconto global (F8). */
function abrirModalDesconto() {
  /* Se desconto não está habilitado nas configurações */
  if (configLoja.descontoMaximo <= 0) {
    alert('Desconto não habilitado para esta loja.\nConfigure o limite máximo na tela de Configurações.');
    return;
  }

  /* Cria o modal dinamicamente se ainda não existir */
  let modal = document.getElementById('modal-desconto');
  if (!modal) {
    modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.id = 'modal-desconto';
    modal.style.display = 'none';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.innerHTML = `
      <div class="modal-consulta-card" style="max-width: 400px;">
        <div class="modal-consulta-header" style="background: linear-gradient(135deg, #c62828, #ef5350);">
          <h2>
            <span class="material-symbols-rounded">sell</span>
            Desconto Global (F8)
          </h2>
          <button class="modal-close-btn" id="btn-fechar-desconto">
            <span class="material-symbols-rounded">close</span>
          </button>
        </div>
        <div class="modal-consulta-search" style="padding: 30px 20px;">
          <label class="consulta-search-label" id="label-desconto-max" style="margin-bottom: 12px; font-size: 14px;">
            Porcentagem de Desconto (%):
          </label>
          <div class="consulta-search-row" style="border-color: #c62828; padding: 12px 16px;">
            <span class="material-symbols-rounded consulta-search-icon" style="color: #c62828; font-size: 26px;">sell</span>
            <input
              type="number"
              id="desconto-input"
              min="0" max="${configLoja.descontoMaximo}" step="0.5"
              placeholder="Ex: 5"
              style="font-size: 22px; font-weight: 700; text-align: center; width: 100%;"
            >
          </div>
          <p id="desconto-info-max"
             style="font-size: 13px; color: #6b7280; margin-top: 15px; text-align: center; line-height: 1.4;">
            Limite máximo permitido: <strong>${configLoja.descontoMaximo}%</strong>.<br>
            Pressione F8 novamente para remover o desconto.
          </p>
        </div>
        <div class="modal-consulta-actions">
          <button class="btn btn-pay" id="btn-confirmar-desconto"
                  style="flex: 1; background: #c62828;">
            Aplicar (Enter)
          </button>
          <button class="btn btn-cancel" id="btn-cancelar-desconto">Cancelar</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    /* Configura os eventos do modal recém-criado */
    const input        = modal.querySelector('#desconto-input');
    const btnConfirmar = modal.querySelector('#btn-confirmar-desconto');
    const btnCancelar  = modal.querySelector('#btn-cancelar-desconto');
    const btnFechar    = modal.querySelector('#btn-fechar-desconto');

    const confirmar = () => {
      const valor = parseFloat(input.value);
      const max   = configLoja.descontoMaximo;

      if (isNaN(valor) || valor < 0) {
        alert('Informe um valor numérico válido (ex: 5).');
        return;
      }
      if (valor > max) {
        alert(`Desconto máximo permitido: ${max}%.`);
        input.value = max;
        return;
      }
      aplicarDescontoGlobal(valor);
      fecharModalDesconto();
    };

    btnConfirmar.addEventListener('click', confirmar);
    btnCancelar.addEventListener('click', fecharModalDesconto);
    btnFechar.addEventListener('click', fecharModalDesconto);
    modal.addEventListener('click', e => { if (e.target === modal) fecharModalDesconto(); });

    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') confirmar();
      if (e.key === 'Escape') fecharModalDesconto();
    });
  }

  /* Atualiza o limite exibido (caso a config tenha mudado na sessão) */
  const inputEl     = modal.querySelector('#desconto-input');
  const infoMaxEl   = modal.querySelector('#desconto-info-max');
  const labelMaxEl  = modal.querySelector('#label-desconto-max');
  if (inputEl)    { inputEl.max = configLoja.descontoMaximo; inputEl.value = ''; }
  if (infoMaxEl)  infoMaxEl.innerHTML = `Limite máximo: <strong>${configLoja.descontoMaximo}%</strong>. Pressione F8 novamente para remover.`;

  modal.style.display = 'flex';
  setTimeout(() => inputEl?.focus(), 80);
}

/** Fecha o modal de desconto global. */
function fecharModalDesconto() {
  const modal = document.getElementById('modal-desconto');
  if (modal) modal.style.display = 'none';
  document.getElementById('searchProduct')?.focus();
}

/**
 * Aplica um desconto percentual global ao carrinho.
 * Subtrai o valor do desconto dos subtotais dos itens proporcionalmente.
 * Atualiza o visual do botão de atalho no rodapé.
 * @param {number} porcentagem - Percentual de desconto (0–descontoMaximo)
 */
function aplicarDescontoGlobal(porcentagem) {
  descontoGlobal = porcentagem;

  /* Atualiza o visual do atalho F8 no rodapé */
  const shortcut = document.querySelector('.shortcut-btn[data-key="F8"]');
  if (shortcut) {
    if (descontoGlobal > 0) {
      shortcut.classList.add('active-markup'); // reutiliza o estilo de destaque do markup
      shortcut.querySelector('.shortcut-label').textContent = `Desconto ${descontoGlobal}%`;
    } else {
      shortcut.classList.remove('active-markup');
      shortcut.querySelector('.shortcut-label').textContent = 'Desconto';
    }
  }

  /*
   * Aplica o desconto proporcionalmente a cada item do carrinho.
   * O precoUnitario original (sem desconto) é preservado via prodRef.
   */
  itensCarrinho.forEach(item => {
    const prodRef = todosProdutos.find(p => p.id === item.produtoId);
    if (prodRef) {
      const precoBase = markupGlobal > 0
        ? prodRef.precoVenda * (1 + markupGlobal / 100)
        : prodRef.precoVenda;
      item.precoUnitario = precoBase * (1 - descontoGlobal / 100);
      item.subtotal      = item.quantidade * item.precoUnitario;
    }
  });

  renderizarVitrine();
  renderizarCarrinho();
}

/** Remove o desconto global (restaura preços originais). */
function retirarDescontoGlobal() {
  aplicarDescontoGlobal(0);
}
