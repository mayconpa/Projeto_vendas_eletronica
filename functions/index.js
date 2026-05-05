/**
 * Arquivo Principal do Firebase Cloud Functions
 * Módulo: Envio de Notificações Push via FCM
 */

const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const admin = require("firebase-admin");

// Inicializa a aplicação com os privilégios de administrador do projeto
admin.initializeApp();

/**
 * Trigger: disparado automaticamente sempre que um novo documento é criado
 * na coleção 'notificacoes_push' do Firestore.
 */
exports.enviarNotificacaoPush = onDocumentCreated("notificacoes_push/{docId}", async (event) => {
    // Extrai os dados do novo documento recém-criado
    const docData = event.data.data();
    const docId = event.params.docId;

    if (!docData) {
        console.warn(`[FCM] Sem dados no documento ${docId}`);
        return;
    }

    const { titulo, mensagem, publicoAlvo, tokens } = docData;

    console.log(`[FCM] Nova notificação detectada: "${titulo}". Público: ${publicoAlvo}`);

    // Validação básica: verificar se existem tokens para o envio
    if (!tokens || !Array.isArray(tokens) || tokens.length === 0) {
        console.warn(`[FCM] Nenhum token FCM registrado para envio. Abortando envio da notificação ${docId}.`);
        
        // Atualiza o documento avisando que falhou devido à ausência de destinatários válidos
        await event.data.ref.update({
            status: "falhou (sem destinatarios)",
            atualizadoEm: admin.firestore.FieldValue.serverTimestamp()
        });
        return;
    }

    // Estrutura padrão de Notificação Multicast do Firebase Messaging
    const payload = {
        notification: {
            title: titulo || "Nova Notificação do Hortifrut",
            body: mensagem || ""
        },
        tokens: tokens, 
    };

    try {
        console.log(`[FCM] Iniciando envio para ${tokens.length} dispositivos cadastrados...`);
        
        // Efetua o envio usando a API Firebase Admin
        const response = await admin.messaging().sendEachForMulticast(payload);
        
        console.log(`[FCM] Disparo concluído. Sucesso: ${response.successCount} | Falhas: ${response.failureCount}`);

        // Atualiza o status do banco para exibir sucesso no painel
        await event.data.ref.update({
            status: "enviado",
            enviadoEm: admin.firestore.FieldValue.serverTimestamp(),
            sucessos: response.successCount,
            falhas: response.failureCount
        });

    } catch (error) {
        console.error("[FCM] Erro crítico ao enviar notificação via Admin SDK:", error);
        
        // Marca o erro no banco de dados para facilitar debug
        await event.data.ref.update({
            status: "erro no envio",
            erro: error.message,
            atualizadoEm: admin.firestore.FieldValue.serverTimestamp()
        });
    }
});
