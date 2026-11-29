const API_URL = "http://127.0.0.1:8000";
const TOKEN_KEY = "fake_ai_access_token";
const MODE_KEY = "fake_ai_mode";

const state = { mode: null, token: null, conversations: [], activeConversation: null, profile: null };
const elements = {
    authScreen: document.getElementById("auth-screen"), appShell: document.getElementById("app-shell"),
    choicePanel: document.getElementById("choice-panel"), loginForm: document.getElementById("login-form"),
    registerForm: document.getElementById("register-form"), authError: document.getElementById("auth-error"),
    chatArea: document.getElementById("chat-area"), welcome: document.getElementById("welcome-screen"),
    conversationList: document.getElementById("conversation-list"), conversationTitle: document.getElementById("conversation-title"),
    input: document.getElementById("message-input"), send: document.getElementById("send-btn"), chatError: document.getElementById("chat-error"),
    modeBadge: document.getElementById("mode-badge"), accountLabel: document.getElementById("account-label"), profile: document.getElementById("user-profile"),
    sidebar: document.getElementById("sidebar"), sidebarBackdrop: document.getElementById("sidebar-backdrop")
};

function endpoint(path = "") {
    const prefix = state.mode === "guest" ? "/guest/conversations" : "/conversations";
    return `${prefix}${path}`;
}

function saveSession() {
    localStorage.setItem(TOKEN_KEY, state.token);
    localStorage.setItem(MODE_KEY, state.mode);
}

function clearSession() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(MODE_KEY);
    state.mode = null;
    state.token = null;
    state.profile = null;
    state.conversations = [];
    state.activeConversation = null;
}

async function request(path, options = {}) {
    const headers = new Headers(options.headers || {});
    if (state.token) headers.set("Authorization", `Bearer ${state.token}`);
    if (options.body) headers.set("Content-Type", "application/json");

    const response = await fetch(`${API_URL}${path}`, { ...options, headers });
    const isJson = response.headers.get("content-type")?.includes("application/json");
    const body = isJson ? await response.json() : null;
    if (!response.ok) {
        const error = new Error(body?.detail || "Request failed. Please try again.");
        error.status = response.status;
        throw error;
    }
    return body;
}

function showAuth(view = "choices") {
    elements.appShell.classList.add("hidden");
    elements.authScreen.classList.remove("hidden");
    showAuthView(view);
}

function showAuthView(view) {
    elements.authError.textContent = "";
    elements.choicePanel.classList.toggle("hidden", view !== "choices");
    elements.loginForm.classList.toggle("hidden", view !== "login");
    elements.registerForm.classList.toggle("hidden", view !== "register");
}

async function showApp() {
    elements.authScreen.classList.add("hidden");
    elements.appShell.classList.remove("hidden");
    const isGuest = state.mode === "guest";
    const username = isGuest ? "Guest" : state.profile?.username || "Account";
    elements.modeBadge.textContent = isGuest ? "Guest" : "Account";
    elements.accountLabel.textContent = username;
    elements.profile.textContent = username.slice(0, 1).toUpperCase();
    await loadConversations();
    elements.input.focus();
}

async function beginGuestSession() {
    elements.authError.textContent = "";
    try {
        const data = await request("/guest/start", { method: "POST" });
        state.mode = "guest";
        state.token = data.access_token;
        state.profile = { username: "Guest" };
        saveSession();
        await showApp();
    } catch (error) {
        elements.authError.textContent = "Could not start a guest session. Make sure the backend is running.";
    }
}

async function login(email, password) {
    const data = await request("/users/login", { method: "POST", body: JSON.stringify({ email, password }) });
    state.mode = "user";
    state.token = data.access_token;
    state.profile = { username: data.username };
    saveSession();
    await showApp();
}

async function loadConversations() {
    try {
        state.conversations = await request(`${endpoint()}/`);
        renderConversationList();
    } catch (error) {
        handleRequestError(error);
    }
}

function renderConversationList() {
    elements.conversationList.replaceChildren();
    if (!state.conversations.length) {
        const empty = document.createElement("p");
        empty.className = "empty-history";
        empty.textContent = "No chats yet";
        elements.conversationList.appendChild(empty);
        return;
    }
    for (const conversation of state.conversations) {
        const item = document.createElement("button");
        item.className = `conversation-item${state.activeConversation?.id === conversation.id ? " active" : ""}`;
        item.type = "button";
        const name = document.createElement("span");
        name.className = "conversation-name";
        name.textContent = conversation.title;
        const remove = document.createElement("button");
        remove.className = "delete-chat";
        remove.type = "button";
        remove.setAttribute("aria-label", `Delete ${conversation.title}`);
        remove.textContent = "×";
        remove.addEventListener("click", async (event) => {
            event.stopPropagation();
            await deleteConversation(conversation);
        });
        item.append(name, remove);
        item.addEventListener("click", () => selectConversation(conversation));
        elements.conversationList.appendChild(item);
    }
}

async function createConversation() {
    clearChatError();
    try {
        const conversation = await request(`${endpoint()}/`, { method: "POST", body: JSON.stringify({ title: "New Chat" }) });
        state.conversations.unshift(conversation);
        state.activeConversation = conversation;
        renderConversationList();
        renderMessages([]);
        closeSidebar();
        return conversation;
    } catch (error) {
        handleRequestError(error);
        return null;
    }
}

async function selectConversation(conversation) {
    clearChatError();
    state.activeConversation = conversation;
    renderConversationList();
    elements.conversationTitle.textContent = conversation.title;
    closeSidebar();
    try {
        const messages = await request(`${endpoint(`/${conversation.id}/messages`)}`);
        renderMessages(messages);
    } catch (error) {
        handleRequestError(error);
    }
}

async function deleteConversation(conversation) {
    if (!window.confirm(`Delete “${conversation.title}” and all of its messages?`)) return;
    try {
        await request(endpoint(`/${conversation.id}`), { method: "DELETE" });
        state.conversations = state.conversations.filter((item) => item.id !== conversation.id);
        if (state.activeConversation?.id === conversation.id) {
            state.activeConversation = null;
            renderMessages([]);
        }
        renderConversationList();
    } catch (error) {
        handleRequestError(error);
    }
}

function renderMessages(messages) {
    for (const message of elements.chatArea.querySelectorAll(".message")) message.remove();
    elements.welcome.classList.toggle("hidden", messages.length > 0);
    for (const message of messages) addMessage(message.role, message.content);
    elements.conversationTitle.textContent = state.activeConversation?.title || "New chat";
    scrollToBottom();
}

function addMessage(role, content, pending = false) {
    const message = document.createElement("article");
    message.className = `message ${role}${pending ? " pending" : ""}`;
    const heading = document.createElement("strong");
    heading.textContent = role === "user" ? "You" : "Fake AI";
    const paragraph = document.createElement("p");
    paragraph.textContent = content;
    message.append(heading, paragraph);
    elements.chatArea.appendChild(message);
    scrollToBottom();
    return message;
}

async function sendMessage() {
    const content = elements.input.value.trim();
    if (!content || elements.send.disabled) return;
    clearChatError();
    if (!state.activeConversation && !(await createConversation())) return;

    elements.input.value = "";
    resizeInput();
    elements.welcome.classList.add("hidden");
    addMessage("user", content);
    const pending = addMessage("assistant", "Thinking…", true);
    elements.send.disabled = true;
    try {
        const response = await request(endpoint(`/${state.activeConversation.id}/messages`), { method: "POST", body: JSON.stringify({ content }) });
        pending.replaceWith(createMessageElement("assistant", response.content));
        await loadConversations();
        const refreshed = state.conversations.find((item) => item.id === state.activeConversation.id);
        if (refreshed) state.activeConversation = refreshed;
        elements.conversationTitle.textContent = state.activeConversation.title;
        renderConversationList();
        scrollToBottom();
    } catch (error) {
        pending.remove();
        handleRequestError(error);
    } finally {
        elements.send.disabled = false;
        elements.input.focus();
    }
}

function createMessageElement(role, content) {
    const message = document.createElement("article");
    message.className = `message ${role}`;
    const heading = document.createElement("strong");
    heading.textContent = role === "user" ? "You" : "Fake AI";
    const paragraph = document.createElement("p");
    paragraph.textContent = content;
    message.append(heading, paragraph);
    return message;
}

function clearChatError() { elements.chatError.textContent = ""; }
function handleRequestError(error) {
    if (error.status === 401) {
        clearSession();
        showAuth();
        elements.authError.textContent = "Your session has ended. Please choose a mode again.";
        return;
    }
    elements.chatError.textContent = error.message || "Something went wrong. Please try again.";
}
function scrollToBottom() { elements.chatArea.scrollTop = elements.chatArea.scrollHeight; }
function resizeInput() { elements.input.style.height = "auto"; elements.input.style.height = `${Math.min(elements.input.scrollHeight, 160)}px`; }
function closeSidebar() { elements.sidebar.classList.remove("open"); elements.sidebarBackdrop.classList.remove("open"); }

document.getElementById("continue-guest-btn").addEventListener("click", beginGuestSession);
document.querySelectorAll("[data-auth-view]").forEach((button) => button.addEventListener("click", () => showAuthView(button.dataset.authView)));
document.getElementById("login-form").addEventListener("submit", async (event) => {
    event.preventDefault(); elements.authError.textContent = "";
    try { await login(document.getElementById("login-email").value, document.getElementById("login-password").value); }
    catch (error) { elements.authError.textContent = error.message; }
});
document.getElementById("register-form").addEventListener("submit", async (event) => {
    event.preventDefault(); elements.authError.textContent = "";
    const username = document.getElementById("register-username").value;
    const email = document.getElementById("register-email").value;
    const password = document.getElementById("register-password").value;
    try { await request("/users/register", { method: "POST", body: JSON.stringify({ username, email, password }) }); await login(email, password); }
    catch (error) { elements.authError.textContent = error.message; }
});
document.getElementById("new-chat-btn").addEventListener("click", createConversation);
document.getElementById("logout-btn").addEventListener("click", () => { clearSession(); showAuth(); });
elements.send.addEventListener("click", sendMessage);
elements.input.addEventListener("input", resizeInput);
elements.input.addEventListener("keydown", (event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); sendMessage(); } });
document.getElementById("menu-btn").addEventListener("click", () => { elements.sidebar.classList.add("open"); elements.sidebarBackdrop.classList.add("open"); });
elements.sidebarBackdrop.addEventListener("click", closeSidebar);

(async function restoreSession() {
    const token = localStorage.getItem(TOKEN_KEY);
    const mode = localStorage.getItem(MODE_KEY);
    if (!token || !["guest", "user"].includes(mode)) return;
    state.token = token;
    state.mode = mode;
    try {
        if (mode === "user") state.profile = await request("/users/me");
        else state.profile = { username: "Guest" };
        await showApp();
    } catch (error) {
        clearSession();
        showAuth();
    }
})();
