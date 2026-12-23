"use strict";

const API_URL = window.FAKE_AI_API_URL || "http://127.0.0.1:8000";
const TOKEN_KEY = "fake_ai_access_token";
const MODE_KEY = "fake_ai_mode";

const state = {
    mode: null,            // "guest" | "user"
    token: null,
    profile: null,
    conversations: [],
    activeConversation: null,
    sending: false,
    filter: "",
};

const $ = (id) => document.getElementById(id);
const elements = {
    authScreen: $("auth-screen"), appShell: $("app-shell"),
    choicePanel: $("choice-panel"), loginForm: $("login-form"), registerForm: $("register-form"), authError: $("auth-error"),
    chatArea: $("chat-area"), welcome: $("welcome-screen"), messages: $("messages"),
    conversationList: $("conversation-list"), conversationTitle: $("conversation-title"), search: $("search-input"),
    input: $("message-input"), send: $("send-btn"), chatError: $("chat-error"),
    modeBadge: $("mode-badge"), accountLabel: $("account-label"), avatar: $("user-profile"),
    sidebar: $("sidebar"), sidebarBackdrop: $("sidebar-backdrop"),
};

const ICONS = {
    edit: '<svg viewBox="0 0 24 24"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>',
    copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg>',
};

/* ---------------------------------------------------------------- API */

function endpoint(path = "") {
    const prefix = state.mode === "guest" ? "/guest/conversations" : "/conversations";
    return `${prefix}${path}`;
}

async function request(path, options = {}) {
    const headers = new Headers(options.headers || {});
    if (state.token) headers.set("Authorization", `Bearer ${state.token}`);
    if (options.body) headers.set("Content-Type", "application/json");

    let response;
    try {
        response = await fetch(`${API_URL}${path}`, { ...options, headers });
    } catch {
        const error = new Error("Cannot reach the server. Make sure the backend is running.");
        error.status = 0;
        throw error;
    }

    const isJson = response.headers.get("content-type")?.includes("application/json");
    const body = isJson ? await response.json() : null;
    if (!response.ok) {
        const error = new Error(formatDetail(body?.detail) || "Request failed. Please try again.");
        error.status = response.status;
        throw error;
    }
    return body;
}

/** FastAPI validation errors are a list of objects: turn them into one readable line. */
function formatDetail(detail) {
    if (!detail) return "";
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail)) {
        return detail.map((item) => {
            const field = item.loc?.[item.loc.length - 1];
            const message = (item.msg || "").replace(/^Value error, /, "");
            return field && field !== "body" ? `${capitalize(field)}: ${message}` : message;
        }).join(" · ");
    }
    return String(detail);
}

const capitalize = (text) => String(text).charAt(0).toUpperCase() + String(text).slice(1);

/* ---------------------------------------------------------------- Session */

function saveSession() {
    localStorage.setItem(TOKEN_KEY, state.token);
    localStorage.setItem(MODE_KEY, state.mode);
}

function clearSession() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(MODE_KEY);
    Object.assign(state, { mode: null, token: null, profile: null, conversations: [], activeConversation: null, filter: "" });
    elements.search.value = "";
    elements.messages.replaceChildren();
}

async function beginGuestSession(button) {
    setAuthError("");
    await withBusy(button, async () => {
        try {
            const data = await request("/guest/start", { method: "POST" });
            Object.assign(state, { mode: "guest", token: data.access_token, profile: { username: "Guest" } });
            saveSession();
            await showApp();
        } catch (error) {
            setAuthError(error.status === 0 ? error.message : "Could not start a guest session. Please try again.");
        }
    });
}

async function login(email, password) {
    const data = await request("/users/login", { method: "POST", body: JSON.stringify({ email, password }) });
    Object.assign(state, { mode: "user", token: data.access_token, profile: { username: data.username, email: data.email } });
    saveSession();
    await showApp();
}

/* ---------------------------------------------------------------- Screens */

function showAuth(view = "choices") {
    elements.appShell.classList.add("hidden");
    elements.authScreen.classList.remove("hidden");
    showAuthView(view);
}

function showAuthView(view) {
    setAuthError("");
    elements.choicePanel.classList.toggle("hidden", view !== "choices");
    elements.loginForm.classList.toggle("hidden", view !== "login");
    elements.registerForm.classList.toggle("hidden", view !== "register");
    const firstInput = { login: "login-email", register: "register-username" }[view];
    if (firstInput) $(firstInput).focus();
}

function setAuthError(message) { elements.authError.textContent = message; }

async function showApp() {
    elements.authScreen.classList.add("hidden");
    elements.appShell.classList.remove("hidden");
    const isGuest = state.mode === "guest";
    const username = isGuest ? "Guest" : state.profile?.username || "Account";
    elements.modeBadge.textContent = isGuest ? "Guest" : "Account";
    elements.accountLabel.textContent = username;
    elements.avatar.textContent = username.slice(0, 1).toUpperCase();
    startNewChat();
    await loadConversations();
    checkModelStatus();
}

/* ---------------------------------------------------------------- Conversations */

async function loadConversations() {
    try {
        state.conversations = await request(`${endpoint()}/`);
        renderConversationList();
    } catch (error) {
        handleRequestError(error);
    }
}

function renderConversationList() {
    const list = elements.conversationList;
    list.replaceChildren();
    const query = state.filter.trim().toLowerCase();
    const conversations = query
        ? state.conversations.filter((c) => c.title.toLowerCase().includes(query))
        : state.conversations;

    if (!conversations.length) {
        const empty = document.createElement("li");
        empty.className = "empty-history";
        empty.textContent = query ? "> no matches" : "> no transmissions yet";
        list.appendChild(empty);
        return;
    }

    for (const conversation of conversations) {
        const item = document.createElement("li");
        item.className = "conversation-item";
        item.classList.toggle("active", state.activeConversation?.id === conversation.id);

        const open = document.createElement("button");
        open.type = "button";
        open.className = "conversation-open";
        open.textContent = conversation.title;
        open.title = conversation.title;
        open.addEventListener("click", () => selectConversation(conversation));
        open.addEventListener("dblclick", () => startRename(item, conversation));

        const actions = document.createElement("div");
        actions.className = "item-actions";
        actions.append(
            iconButton("edit", `Rename ${conversation.title}`, () => startRename(item, conversation)),
            iconButton("trash", `Delete ${conversation.title}`, () => deleteConversation(conversation), "danger"),
        );

        item.append(open, actions);
        list.appendChild(item);
    }
}

function iconButton(icon, label, onClick, extraClass = "") {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `item-action ${extraClass}`.trim();
    button.setAttribute("aria-label", label);
    button.title = label.split(" ")[0];
    button.innerHTML = ICONS[icon];
    button.addEventListener("click", (event) => { event.stopPropagation(); onClick(); });
    return button;
}

function startRename(item, conversation) {
    const input = document.createElement("input");
    input.className = "conversation-rename";
    input.value = conversation.title;
    input.maxLength = 200;
    input.setAttribute("aria-label", "New chat title");
    item.replaceChildren(input);
    input.focus();
    input.select();

    let done = false;
    const finish = async (save) => {
        if (done) return;
        done = true;
        const title = input.value.trim();
        if (save && title && title !== conversation.title) {
            try {
                const updated = await request(endpoint(`/${conversation.id}`), { method: "PATCH", body: JSON.stringify({ title }) });
                Object.assign(conversation, updated);
                if (state.activeConversation?.id === conversation.id) elements.conversationTitle.textContent = updated.title;
            } catch (error) {
                handleRequestError(error);
            }
        }
        renderConversationList();
    };
    input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") finish(true);
        if (event.key === "Escape") finish(false);
    });
    input.addEventListener("blur", () => finish(true));
}

/** Show an empty chat; the conversation is only created when the first message is sent. */
function startNewChat() {
    clearChatError();
    state.activeConversation = null;
    elements.messages.replaceChildren();
    elements.welcome.classList.remove("hidden");
    elements.conversationTitle.textContent = "New chat";
    renderConversationList();
    closeSidebar();
    elements.input.focus();
}

async function selectConversation(conversation) {
    clearChatError();
    state.activeConversation = conversation;
    renderConversationList();
    elements.conversationTitle.textContent = conversation.title;
    closeSidebar();
    try {
        const messages = await request(endpoint(`/${conversation.id}/messages`));
        // Ignore the result if the user switched chats while it was loading.
        if (state.activeConversation?.id !== conversation.id) return;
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
        if (state.activeConversation?.id === conversation.id) startNewChat();
        else renderConversationList();
        toast("Chat deleted");
    } catch (error) {
        handleRequestError(error);
    }
}

/* ---------------------------------------------------------------- Messages */

function renderMessages(messages) {
    elements.messages.replaceChildren(...messages.map((m) => createMessageElement(m.role, m.content, m.created_at)));
    elements.welcome.classList.toggle("hidden", messages.length > 0);
    scrollToBottom(false);
}

function createMessageElement(role, content, createdAt = new Date().toISOString()) {
    const isUser = role === "user";
    const message = document.createElement("article");
    message.className = `message ${isUser ? "user" : "assistant"}`;

    const avatar = document.createElement("div");
    avatar.className = "message-avatar";
    if (isUser) avatar.textContent = (state.profile?.username || "G").slice(0, 1).toUpperCase();
    else avatar.innerHTML = '<span class="orb"><span class="orb-core"></span></span>';

    const body = document.createElement("div");
    body.className = "message-body";

    const meta = document.createElement("div");
    meta.className = "message-meta";
    const who = document.createElement("span");
    who.className = "who";
    who.textContent = isUser ? (state.profile?.username || "You") : "Fake AI";
    const time = document.createElement("time");
    time.textContent = formatTime(createdAt);
    meta.append(who, time);

    const contentEl = document.createElement("div");
    contentEl.className = "message-content";
    if (isUser) contentEl.textContent = content;
    else renderMarkdown(contentEl, content);

    body.append(meta, contentEl);

    if (!isUser) {
        const actions = document.createElement("div");
        actions.className = "message-actions";
        actions.appendChild(copyButton(() => content, "Copy"));
        body.appendChild(actions);
    }

    message.append(avatar, body);
    return message;
}

function createTypingElement() {
    const message = document.createElement("article");
    message.className = "message assistant";
    message.innerHTML = `
        <div class="message-avatar"><span class="orb"><span class="orb-core"></span></span></div>
        <div class="message-body">
            <div class="message-meta"><span class="who">Fake AI</span></div>
            <div class="message-content typing" role="status">
                <span class="typing-dots"><span></span><span></span><span></span></span>
                <span>Processing</span>
            </div>
        </div>`;
    return message;
}

async function sendMessage(text) {
    const content = (text ?? elements.input.value).trim();
    if (!content || state.sending) return;
    clearChatError();

    state.sending = true;
    updateSendButton();

    try {
        if (!state.activeConversation) {
            const conversation = await request(`${endpoint()}/`, { method: "POST", body: JSON.stringify({ title: "New Chat" }) });
            state.conversations.unshift(conversation);
            state.activeConversation = conversation;
            renderConversationList();
        }
        const conversationId = state.activeConversation.id;

        elements.input.value = "";
        resizeInput();
        elements.welcome.classList.add("hidden");
        elements.messages.appendChild(createMessageElement("user", content));
        const typing = createTypingElement();
        elements.messages.appendChild(typing);
        scrollToBottom();

        try {
            const reply = await request(endpoint(`/${conversationId}/messages`), { method: "POST", body: JSON.stringify({ content }) });
            if (state.activeConversation?.id === conversationId) {
                typing.replaceWith(createMessageElement("assistant", reply.content, reply.created_at));
                scrollToBottom();
            }
        } finally {
            typing.remove();
            await loadConversations();
            const refreshed = state.conversations.find((c) => c.id === state.activeConversation?.id);
            if (refreshed) {
                state.activeConversation = refreshed;
                elements.conversationTitle.textContent = refreshed.title;
                renderConversationList();
            }
        }
    } catch (error) {
        handleRequestError(error);
        if (error.status === 503) checkModelStatus();
    } finally {
        state.sending = false;
        updateSendButton();
        elements.input.focus();
    }
}

/* ---------------------------------------------------------------- Markdown */

/**
 * A small Markdown renderer for model output. All text is HTML-escaped before
 * any markup is added, and code blocks are built with textContent, so model
 * output can never inject HTML or scripts.
 */
function renderMarkdown(container, source) {
    const parts = source.split(/^```/m);
    parts.forEach((part, index) => {
        if (index % 2 === 1) {
            const newline = part.indexOf("\n");
            const firstLine = newline === -1 ? part : part.slice(0, newline);
            const hasLang = /^[\w#+.-]*\s*$/.test(firstLine);
            const lang = hasLang ? firstLine.trim() : "";
            const code = hasLang ? (newline === -1 ? "" : part.slice(newline + 1)) : part;
            container.appendChild(createCodeBlock(lang, code.replace(/\n+$/, "")));
        } else if (part.trim()) {
            // Text right after a closing fence starts with the rest of that line.
            const text = index > 0 ? part.replace(/^[^\n]*\n?/, "") : part;
            container.insertAdjacentHTML("beforeend", renderBlocks(text));
        }
    });
}

function createCodeBlock(lang, code) {
    const block = document.createElement("div");
    block.className = "code-block";
    const head = document.createElement("div");
    head.className = "code-head";
    const label = document.createElement("span");
    label.textContent = lang || "code";
    head.append(label, copyButton(() => code, "Copy"));
    const pre = document.createElement("pre");
    const codeEl = document.createElement("code");
    codeEl.textContent = code;
    pre.appendChild(codeEl);
    block.append(head, pre);
    return block;
}

const escapeHtml = (text) => text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function renderInline(text) {
    const codes = [];
    let html = escapeHtml(text).replace(/`([^`\n]+)`/g, (_, code) => {
        codes.push(code);
        return `\u0000${codes.length - 1}\u0000`;
    });
    html = html
        .replace(/\*\*([^*]+?)\*\*/g, "<strong>$1</strong>")
        .replace(/__([^_]+?)__/g, "<strong>$1</strong>")
        .replace(/(^|[^*\w])\*(?!\s)([^*\n]+?)\*(?!\w)/g, "$1<em>$2</em>")
        .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    return html.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[Number(i)]}</code>`);
}

function renderBlocks(text) {
    const lines = text.split("\n");
    const out = [];
    const isBlockStart = (line) => /^(#{1,6}\s|>\s?|\s*[-*+]\s+|\s*\d+[.)]\s+)/.test(line) || /^\s*([-*_])(\s*\1){2,}\s*$/.test(line);
    let i = 0;

    while (i < lines.length) {
        const line = lines[i];
        if (!line.trim()) { i++; continue; }

        const heading = line.match(/^(#{1,6})\s+(.*)$/);
        if (heading) {
            const level = Math.min(heading[1].length + 2, 6);
            out.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
            i++;
            continue;
        }

        if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { out.push("<hr>"); i++; continue; }

        if (/^>\s?/.test(line)) {
            const quote = [];
            while (i < lines.length && /^>\s?/.test(lines[i])) quote.push(lines[i++].replace(/^>\s?/, ""));
            out.push(`<blockquote>${renderInline(quote.join(" "))}</blockquote>`);
            continue;
        }

        const listType = /^\s*[-*+]\s+/.test(line) ? "ul" : /^\s*\d+[.)]\s+/.test(line) ? "ol" : null;
        if (listType) {
            const marker = listType === "ul" ? /^\s*[-*+]\s+/ : /^\s*\d+[.)]\s+/;
            const items = [];
            while (i < lines.length && (marker.test(lines[i]) || (/^\s{2,}\S/.test(lines[i]) && items.length))) {
                if (marker.test(lines[i])) items.push(lines[i].replace(marker, ""));
                else items[items.length - 1] += ` ${lines[i].trim()}`;
                i++;
            }
            out.push(`<${listType}>${items.map((item) => `<li>${renderInline(item)}</li>`).join("")}</${listType}>`);
            continue;
        }

        const paragraph = [];
        while (i < lines.length && lines[i].trim() && !(paragraph.length && isBlockStart(lines[i]))) paragraph.push(lines[i++]);
        out.push(`<p>${paragraph.map(renderInline).join("<br>")}</p>`);
    }
    return out.join("");
}

/* ---------------------------------------------------------------- Helpers */

function copyButton(getText, label) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "message-action";
    button.innerHTML = `${ICONS.copy}<span>${label}</span>`;
    button.addEventListener("click", async () => {
        try {
            await navigator.clipboard.writeText(getText());
            button.innerHTML = `${ICONS.check}<span>Copied</span>`;
            setTimeout(() => { button.innerHTML = `${ICONS.copy}<span>${label}</span>`; }, 1500);
        } catch {
            toast("Copy failed");
        }
    });
    return button;
}

function formatTime(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const sameDay = date.toDateString() === new Date().toDateString();
    return sameDay
        ? date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        : date.toLocaleDateString([], { month: "short", day: "numeric" }) + " · " + date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

async function checkModelStatus() {
    const meta = document.querySelector(".topbar-meta");
    try {
        const status = await request("/health/ai");
        meta.classList.toggle("offline", !status.available);
        meta.lastElementChild.textContent = status.available ? status.model : "Model offline";
        meta.title = status.available ? "Ollama is running" : `Start Ollama and pull ${status.model}`;
    } catch {
        meta.classList.add("offline");
        meta.lastElementChild.textContent = "Backend offline";
    }
}

let toastTimer;
function toast(message) {
    let el = document.querySelector(".toast");
    if (!el) {
        el = document.createElement("div");
        el.className = "toast";
        el.setAttribute("role", "status");
        document.body.appendChild(el);
    }
    el.textContent = message;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2000);
}

async function withBusy(button, task) {
    if (button) button.disabled = true;
    try { await task(); } finally { if (button) button.disabled = false; }
}

function clearChatError() { elements.chatError.textContent = ""; }

function handleRequestError(error) {
    if (error.status === 401) {
        clearSession();
        showAuth();
        setAuthError("Your session has ended. Please log in or continue as a guest again.");
        return;
    }
    elements.chatError.textContent = error.message || "Something went wrong. Please try again.";
}

function scrollToBottom(smooth = true) {
    elements.chatArea.scrollTo({ top: elements.chatArea.scrollHeight, behavior: smooth ? "smooth" : "auto" });
}

function resizeInput() {
    elements.input.style.height = "auto";
    elements.input.style.height = `${Math.min(elements.input.scrollHeight, 200)}px`;
    updateSendButton();
}

function updateSendButton() {
    elements.send.disabled = state.sending || !elements.input.value.trim();
    elements.send.classList.toggle("busy", state.sending);
}

function openSidebar() { elements.sidebar.classList.add("open"); elements.sidebarBackdrop.classList.add("open"); }
function closeSidebar() { elements.sidebar.classList.remove("open"); elements.sidebarBackdrop.classList.remove("open"); }

/* ---------------------------------------------------------------- Events */

$("continue-guest-btn").addEventListener("click", (event) => beginGuestSession(event.currentTarget));
document.querySelectorAll("[data-auth-view]").forEach((button) =>
    button.addEventListener("click", () => showAuthView(button.dataset.authView)));

elements.loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    setAuthError("");
    const email = $("login-email").value.trim();
    const password = $("login-password").value;
    if (!email || !password) return setAuthError("Enter your email and password.");
    await withBusy(event.submitter, async () => {
        try { await login(email, password); } catch (error) { setAuthError(error.message); }
    });
});

elements.registerForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    setAuthError("");
    const username = $("register-username").value.trim();
    const email = $("register-email").value.trim();
    const password = $("register-password").value;
    if (username.length < 3) return setAuthError("Username must be at least 3 characters.");
    if (!email) return setAuthError("Enter your email.");
    if (password.length < 8) return setAuthError("Password must be at least 8 characters.");
    await withBusy(event.submitter, async () => {
        try {
            await request("/users/register", { method: "POST", body: JSON.stringify({ username, email, password }) });
            await login(email, password);
        } catch (error) {
            setAuthError(error.message);
        }
    });
});

$("new-chat-btn").addEventListener("click", startNewChat);
$("logout-btn").addEventListener("click", () => { clearSession(); showAuth(); });
$("menu-btn").addEventListener("click", openSidebar);
elements.sidebarBackdrop.addEventListener("click", closeSidebar);

elements.search.addEventListener("input", () => { state.filter = elements.search.value; renderConversationList(); });

elements.send.addEventListener("click", () => sendMessage());
elements.input.addEventListener("input", resizeInput);
elements.input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        sendMessage();
    }
});

document.querySelectorAll(".suggestion").forEach((button) =>
    button.addEventListener("click", () => sendMessage(button.dataset.prompt)));

document.addEventListener("keydown", (event) => {
    if (elements.appShell.classList.contains("hidden")) return;
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        startNewChat();
    }
    if (event.key === "Escape") closeSidebar();
});

/* ---------------------------------------------------------------- Boot */

(async function restoreSession() {
    const token = localStorage.getItem(TOKEN_KEY);
    const mode = localStorage.getItem(MODE_KEY);
    if (!token || !["guest", "user"].includes(mode)) return;
    Object.assign(state, { token, mode });
    try {
        state.profile = mode === "user" ? await request("/users/me") : { username: "Guest" };
        await showApp();
    } catch {
        clearSession();
        showAuth();
    }
})();
