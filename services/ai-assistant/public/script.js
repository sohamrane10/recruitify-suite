/* Recruitify Assistant — floating policy chat, local history, sanitized Markdown. */
(() => {
  "use strict";

  const THREADS_KEY = "recruitify_assistant_threads_v1";
  const ACTIVE_KEY = "recruitify_assistant_active_v1";
  const SIDEBAR_KEY = "recruitify_assistant_sidebar_collapsed_v1";
  const MAX_THREADS = 30;
  const MAX_MESSAGE_LENGTH = 2000;

  const STARTER_MESSAGES = {
    candidate: "I'm a candidate. I'd like to know how to apply for a role and who I should contact for updates.",
    client: "I'm a hiring client. I'd like to understand Recruitify's recruitment services, fee band, replacement clause and who I should contact.",
  };

  const body = document.body;
  const panel = document.getElementById("chat-panel");
  const launcher = document.getElementById("chat-launcher");
  const messagesEl = document.getElementById("messages");
  const starterRow = document.getElementById("starter-row");
  const threadList = document.getElementById("thread-list");
  const composer = document.getElementById("composer");
  const input = document.getElementById("message-input");
  const sendBtn = document.getElementById("send-btn");
  const charCount = document.getElementById("char-count");
  const sidebarToggle = document.getElementById("sidebar-toggle");
  const sidebarClose = document.getElementById("sidebar-close");
  const sidebarOverlay = document.getElementById("sidebar-overlay");
  const newChatBtn = document.getElementById("new-chat-btn");
  const newChatTop = document.getElementById("new-chat-top");
  const standaloneToggle = document.getElementById("standalone-toggle");
  const chatClose = document.getElementById("chat-close");

  if (!panel || !messagesEl || !composer || !input || !sendBtn) return;

  /** @type {{id:string,title:string,createdAt:string,updatedAt:string,messages:{role:"user"|"assistant",content:string,timestamp:string}[]}[]} */
  let threads = [];
  let activeId = "";
  const pendingThreads = new Set();
  const threadErrors = new Map();

  // ------------------------------------------------------------------
  // Helpers
  // ------------------------------------------------------------------
  function uid() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") return window.crypto.randomUUID();
    return `thread-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function makeThread() {
    const stamp = nowIso();
    return { id: uid(), title: "New conversation", createdAt: stamp, updatedAt: stamp, messages: [] };
  }

  function sortThreads(items) {
    return items.slice().sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
  }

  function formatThreadTime(iso) {
    const date = new Date(iso || "");
    if (Number.isNaN(date.getTime())) return "";
    const now = new Date();
    const sameDay = date.toDateString() === now.toDateString();
    if (sameDay) return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    if (date.getFullYear() === now.getFullYear()) return date.toLocaleDateString([], { month: "short", day: "numeric" });
    return date.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
  }

  function formatMessageTime(iso) {
    const date = new Date(iso || "");
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }

  function deriveTitle(text) {
    const clean = String(text || "").replace(/\s+/g, " ").trim();
    if (!clean) return "New conversation";
    return clean.length > 42 ? `${clean.slice(0, 39).trimEnd()}…` : clean;
  }

  function persistThreads() {
    try {
      window.localStorage.setItem(THREADS_KEY, JSON.stringify(threads));
    } catch (_) {
      /* storage can be full or disabled; chat still works in memory */
    }
  }

  function persistActive() {
    try {
      window.localStorage.setItem(ACTIVE_KEY, activeId);
    } catch (_) {
      /* ignore */
    }
  }

  function loadThreads() {
    try {
      const raw = window.localStorage.getItem(THREADS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter((thread) => thread && typeof thread === "object" && typeof thread.id === "string")
        .map((thread) => ({
          id: thread.id,
          title: typeof thread.title === "string" && thread.title.trim() ? thread.title.slice(0, 120) : "New conversation",
          createdAt: typeof thread.createdAt === "string" ? thread.createdAt : nowIso(),
          updatedAt: typeof thread.updatedAt === "string" ? thread.updatedAt : thread.createdAt || nowIso(),
          messages: Array.isArray(thread.messages)
            ? thread.messages
                .filter(
                  (message) =>
                    message &&
                    (message.role === "user" || message.role === "assistant") &&
                    typeof message.content === "string" &&
                    message.content.trim()
                )
                .map((message) => ({
                  role: message.role,
                  content: message.content,
                  timestamp: typeof message.timestamp === "string" ? message.timestamp : nowIso(),
                }))
            : [],
        }))
        .slice(0, MAX_THREADS);
    } catch (_) {
      return [];
    }
  }

  function isMobile() {
    return window.innerWidth <= 760;
  }

  function getActiveThread() {
    let thread = threads.find((item) => item.id === activeId);
    if (!thread) {
      thread = threads[0];
      if (!thread) {
        thread = makeThread();
        threads = [thread];
      }
      activeId = thread.id;
      persistActive();
      persistThreads();
    }
    return thread;
  }

  // ------------------------------------------------------------------
  // Markdown rendering with strict DOMPurify sanitization
  // ------------------------------------------------------------------
  const MARKDOWN_TAGS = [
    "p", "br", "strong", "em", "del", "ul", "ol", "li", "a", "code", "pre", "blockquote",
    "h1", "h2", "h3", "h4", "h5", "h6", "hr", "table", "thead", "tbody", "tr", "th", "td",
  ];

  function renderAssistantMarkdown(element, text) {
    if (window.marked && window.DOMPurify) {
      try {
        const rawHtml = window.marked.parse(String(text || ""), { gfm: true, breaks: true });
        const cleanHtml = window.DOMPurify.sanitize(rawHtml, {
          ALLOWED_TAGS: MARKDOWN_TAGS,
          ALLOWED_ATTR: ["href", "title"],
        });
        const wrapper = document.createElement("div");
        wrapper.innerHTML = cleanHtml;

        wrapper.querySelectorAll("a").forEach((anchor) => {
          const href = (anchor.getAttribute("href") || "").trim();
          if (/^https?:\/\//i.test(href) || /^mailto:/i.test(href) || /^tel:/i.test(href)) {
            anchor.setAttribute("target", "_blank");
            anchor.setAttribute("rel", "noopener noreferrer");
          } else {
            anchor.removeAttribute("href");
          }
        });

        wrapper.querySelectorAll("table").forEach((table) => {
          if (table.parentElement && table.parentElement.classList.contains("table-scroll")) return;
          const scroller = document.createElement("div");
          scroller.className = "table-scroll";
          table.parentNode.insertBefore(scroller, table);
          scroller.appendChild(table);
        });

        element.appendChild(wrapper);
        return;
      } catch (_) {
        /* fall back to plain text below */
      }
    }
    element.textContent = String(text || "");
  }

  // ------------------------------------------------------------------
  // Clipboard
  // ------------------------------------------------------------------
  async function copyToClipboard(text, button) {
    let copied = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch (_) {
      copied = false;
    }
    if (!copied) {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.top = "-1000px";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      try {
        copied = document.execCommand("copy");
      } catch (_) {
        copied = false;
      }
      area.remove();
    }
    if (!button) return;
    const original = button.innerHTML;
    if (copied) {
      button.classList.add("is-copied");
      button.innerHTML = '<i class="fa-solid fa-check" aria-hidden="true"></i><span>Copied</span>';
    } else {
      button.innerHTML = '<i class="fa-solid fa-xmark" aria-hidden="true"></i><span>Copy failed</span>';
    }
    window.setTimeout(() => {
      button.classList.remove("is-copied");
      button.innerHTML = original;
    }, 1600);
  }

  // ------------------------------------------------------------------
  // Message rendering
  // ------------------------------------------------------------------
  function buildAvatar() {
    const avatar = document.createElement("span");
    avatar.className = "bot-avatar";
    avatar.setAttribute("aria-hidden", "true");
    avatar.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i>';
    return avatar;
  }

  function buildCopyButton(content) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "copy-btn";
    button.setAttribute("aria-label", "Copy message");
    button.innerHTML = '<i class="fa-regular fa-copy" aria-hidden="true"></i><span>Copy</span>';
    button.addEventListener("click", () => copyToClipboard(content, button));
    return button;
  }

  function buildMessageRow(message) {
    const isAssistant = message.role === "assistant";
    const row = document.createElement("div");
    row.className = `message-row ${isAssistant ? "assistant" : "user"}`;
    if (isAssistant) row.appendChild(buildAvatar());

    const bubble = document.createElement("div");
    bubble.className = "message-bubble";

    const content = document.createElement("div");
    content.className = `message-content${isAssistant ? " markdown-body" : ""}`;
    if (isAssistant) renderAssistantMarkdown(content, message.content);
    else content.textContent = message.content;

    const meta = document.createElement("div");
    meta.className = "message-meta";
    const time = document.createElement("time");
    time.dateTime = message.timestamp || "";
    time.textContent = formatMessageTime(message.timestamp);
    meta.append(time, buildCopyButton(message.content));

    bubble.append(content, meta);
    row.appendChild(bubble);
    return row;
  }

  function buildErrorRow(message) {
    const row = document.createElement("div");
    row.className = "message-row assistant error";
    row.appendChild(buildAvatar());
    const bubble = document.createElement("div");
    bubble.className = "message-bubble";
    const content = document.createElement("div");
    content.className = "message-content";
    content.textContent = message;
    const meta = document.createElement("div");
    meta.className = "message-meta";
    const time = document.createElement("time");
    time.textContent = formatMessageTime(nowIso());
    meta.appendChild(time);
    bubble.append(content, meta);
    row.appendChild(bubble);
    return row;
  }

  function buildTypingRow() {
    const row = document.createElement("div");
    row.className = "typing-row";
    row.setAttribute("aria-label", "Recruitify Assistant is typing");
    row.appendChild(buildAvatar());
    const bubble = document.createElement("div");
    bubble.className = "typing-bubble";
    for (let index = 0; index < 3; index += 1) bubble.appendChild(document.createElement("span"));
    row.appendChild(bubble);
    return row;
  }

  function buildWelcome() {
    const wrap = document.createElement("div");
    wrap.className = "welcome";

    const avatar = document.createElement("span");
    avatar.className = "bot-avatar";
    avatar.setAttribute("aria-hidden", "true");
    avatar.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i>';
    wrap.appendChild(avatar);

    const heading = document.createElement("h2");
    heading.textContent = "Hi, I'm the Recruitify Assistant.";
    const paragraph = document.createElement("p");
    paragraph.textContent =
      "Ask me about hiring steps, application follow-ups, fee bands, payment terms, replacement clauses, SLAs or who to contact next. I answer only from Recruitify's approved policy knowledge base.";
    wrap.append(heading, paragraph);

    const note = document.createElement("div");
    note.className = "welcome-note";
    note.innerHTML = '<i class="fa-solid fa-shield-halved" aria-hidden="true"></i>';
    const noteText = document.createElement("span");
    noteText.textContent = "If something is not documented, I will say so and point you to the right channel instead of guessing.";
    note.appendChild(noteText);
    wrap.appendChild(note);

    const examples = document.createElement("div");
    examples.className = "welcome-examples";
    const label = document.createElement("span");
    label.textContent = "Try asking";
    examples.appendChild(label);

    const suggestions = [
      "How do I apply for a role and who can I contact for updates?",
      "We're a hiring client. What are your fees, payment terms and replacement clause?",
      "How quickly will I hear back after an application?",
    ];
    suggestions.forEach((question) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = question;
      button.addEventListener("click", () => sendMessage(question));
      examples.appendChild(button);
    });
    wrap.appendChild(examples);
    return wrap;
  }

  function scrollToBottom(behavior = "smooth") {
    window.requestAnimationFrame(() => {
      try {
        messagesEl.scrollTo({ top: messagesEl.scrollHeight, behavior });
      } catch (_) {
        messagesEl.scrollTop = messagesEl.scrollHeight;
      }
    });
  }

  function updateComposer() {
    const pending = pendingThreads.has(activeId);
    const length = input.value.length;
    if (charCount) charCount.textContent = String(length);
    sendBtn.disabled = pending || !input.value.trim();
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight || 24, 118)}px`;
  }

  function renderMessages(options = {}) {
    const thread = getActiveThread();
    const pending = pendingThreads.has(activeId);
    messagesEl.innerHTML = "";
    messagesEl.setAttribute("aria-busy", pending ? "true" : "false");

    if (!thread.messages.length) {
      messagesEl.appendChild(buildWelcome());
    } else {
      thread.messages.forEach((message) => messagesEl.appendChild(buildMessageRow(message)));
    }
    if (pending) messagesEl.appendChild(buildTypingRow());

    const errorMessage = threadErrors.get(activeId);
    if (errorMessage) messagesEl.appendChild(buildErrorRow(errorMessage));

    if (starterRow) starterRow.hidden = thread.messages.length > 0 || pending;
    updateComposer();

    if (options.scroll !== false) {
      const shouldAnimate = thread.messages.length > 0 || pending || Boolean(errorMessage);
      scrollToBottom(shouldAnimate ? "smooth" : "auto");
    }
  }

  // ------------------------------------------------------------------
  // History sidebar
  // ------------------------------------------------------------------
  function renderThreads() {
    if (!threadList) return;
    threadList.innerHTML = "";
    const sorted = sortThreads(threads);
    if (!sorted.length) {
      const empty = document.createElement("p");
      empty.className = "thread-empty";
      empty.textContent = "No conversations yet. Start a new chat.";
      threadList.appendChild(empty);
      return;
    }

    sorted.forEach((thread) => {
      const item = document.createElement("div");
      item.className = `thread-item${thread.id === activeId ? " is-active" : ""}`;
      item.setAttribute("role", "listitem");

      const select = document.createElement("button");
      select.type = "button";
      select.className = "thread-select";
      select.setAttribute("aria-current", thread.id === activeId ? "true" : "false");
      const title = document.createElement("span");
      title.className = "thread-title";
      title.textContent = thread.title;
      const time = document.createElement("span");
      time.className = "thread-time";
      time.textContent = formatThreadTime(thread.updatedAt);
      select.append(title, time);
      select.addEventListener("click", () => selectThread(thread.id));

      const del = document.createElement("button");
      del.type = "button";
      del.className = "thread-delete";
      del.setAttribute("aria-label", `Delete conversation: ${thread.title}`);
      del.title = "Delete conversation";
      del.innerHTML = '<i class="fa-regular fa-trash-can" aria-hidden="true"></i>';
      del.addEventListener("click", (event) => {
        event.stopPropagation();
        deleteThread(thread.id);
      });

      item.append(select, del);
      threadList.appendChild(item);
    });
  }

  function closeMobileHistory() {
    if (panel.classList.contains("history-open")) {
      panel.classList.remove("history-open");
      updateSidebarButton();
    }
  }

  function updateSidebarButton() {
    if (!sidebarToggle) return;
    const visible = isMobile()
      ? panel.classList.contains("history-open")
      : !panel.classList.contains("sidebar-collapsed");
    sidebarToggle.setAttribute("aria-expanded", String(visible));
    sidebarToggle.setAttribute("aria-label", visible ? "Hide conversation history" : "Show conversation history");
  }

  function syncSidebarForViewport() {
    if (isMobile()) {
      panel.classList.remove("sidebar-collapsed");
      panel.classList.remove("history-open");
    } else {
      panel.classList.remove("history-open");
      let collapsed = false;
      try {
        collapsed = window.localStorage.getItem(SIDEBAR_KEY) === "1";
      } catch (_) {
        collapsed = false;
      }
      panel.classList.toggle("sidebar-collapsed", collapsed);
    }
    updateSidebarButton();
  }

  function toggleHistory() {
    if (isMobile()) {
      panel.classList.toggle("history-open");
    } else {
      const collapsed = !panel.classList.contains("sidebar-collapsed");
      panel.classList.toggle("sidebar-collapsed", collapsed);
      try {
        window.localStorage.setItem(SIDEBAR_KEY, collapsed ? "1" : "0");
      } catch (_) {
        /* ignore */
      }
    }
    updateSidebarButton();
  }

  function selectThread(id) {
    if (id === activeId) {
      closeMobileHistory();
      return;
    }
    activeId = id;
    persistActive();
    renderThreads();
    renderMessages();
    closeMobileHistory();
    if (!isMobile()) input.focus();
  }

  function deleteThread(id) {
    const target = threads.find((thread) => thread.id === id);
    if (!target) return;
    if (target.messages.length && !window.confirm("Delete this conversation? This cannot be undone.")) return;

    threads = threads.filter((thread) => thread.id !== id);
    pendingThreads.delete(id);
    threadErrors.delete(id);

    if (!threads.length) {
      const fresh = makeThread();
      threads.push(fresh);
      activeId = fresh.id;
    } else if (activeId === id) {
      activeId = sortThreads(threads)[0].id;
    }
    persistActive();
    persistThreads();
    renderThreads();
    renderMessages();
  }

  function newChat() {
    const current = getActiveThread();
    if (current.messages.length === 0 && !pendingThreads.has(activeId)) {
      closeMobileHistory();
      if (!isMobile()) input.focus();
      return;
    }
    const fresh = makeThread();
    threads.push(fresh);
    activeId = fresh.id;
    while (threads.length > MAX_THREADS) {
      const removable = sortThreads(threads.filter((thread) => thread.id !== activeId))[0];
      if (!removable) break;
      threads = threads.filter((thread) => thread.id !== removable.id);
      threadErrors.delete(removable.id);
    }
    persistActive();
    persistThreads();
    renderThreads();
    renderMessages();
    closeMobileHistory();
    if (!isMobile()) input.focus();
  }

  // ------------------------------------------------------------------
  // Sending messages
  // ------------------------------------------------------------------
  function addLocalError(message) {
    threadErrors.set(activeId, message);
    renderMessages();
  }

  async function sendMessage(prefill) {
    const thread = getActiveThread();
    const threadId = thread.id;
    if (pendingThreads.has(threadId)) return;

    const text = String(prefill !== undefined ? prefill : input.value).trim();
    if (!text) {
      updateComposer();
      return;
    }
    if (text.length > MAX_MESSAGE_LENGTH) {
      addLocalError(`That message is too long. Keep it under ${MAX_MESSAGE_LENGTH} characters.`);
      return;
    }

    threadErrors.delete(threadId);
    const stamp = nowIso();
    thread.messages.push({ role: "user", content: text, timestamp: stamp });
    if (thread.title === "New conversation" || thread.messages.filter((message) => message.role === "user").length === 1) {
      thread.title = deriveTitle(text);
    }
    thread.updatedAt = stamp;
    pendingThreads.add(threadId);

    if (prefill === undefined) input.value = "";
    closeMobileHistory();
    persistThreads();
    renderThreads();
    renderMessages();
    if (!isMobile()) input.focus();

    // Send strictly the latest 20 previous messages (not the new message).
    const history = thread.messages
      .slice(0, -1)
      .slice(-20)
      .map((message) => ({ role: message.role, content: message.content }));

    try {
      const response = await fetch("/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ message: text, history }),
      });

      let data = null;
      try {
        data = await response.json();
      } catch (_) {
        data = null;
      }

      if (!response.ok) {
        const serverMessage = data && typeof data.error === "string" ? data.error : "";
        throw new Error(serverMessage || `The assistant could not answer right now (HTTP ${response.status}).`);
      }

      const reply = data && typeof data.reply === "string" ? data.reply.trim() : "";
      if (!reply) throw new Error("The assistant returned an empty reply. Please try again.");

      const target = threads.find((item) => item.id === threadId);
      if (target) {
        const timestamp = data && typeof data.timestamp === "string" && data.timestamp ? data.timestamp : nowIso();
        target.messages.push({ role: "assistant", content: reply, timestamp });
        target.updatedAt = timestamp;
        persistThreads();
      }
    } catch (error) {
      threadErrors.set(threadId, error && error.message ? error.message : "Something went wrong. Please try again.");
    } finally {
      pendingThreads.delete(threadId);
      renderThreads();
      if (threads.some((item) => item.id === activeId)) renderMessages();
      if (activeId === threadId && !isMobile()) input.focus();
    }
  }

  // ------------------------------------------------------------------
  // Panel open/close, standalone mode
  // ------------------------------------------------------------------
  function updateStandaloneButton() {
    if (!standaloneToggle) return;
    const standalone = body.classList.contains("standalone");
    standaloneToggle.setAttribute("aria-pressed", String(standalone));
    standaloneToggle.setAttribute("aria-label", standalone ? "Exit full page" : "Open full page");
    standaloneToggle.title = standalone ? "Exit full page" : "Full page";
    standaloneToggle.innerHTML = `<i class="fa-solid ${standalone ? "fa-compress" : "fa-expand"}" aria-hidden="true"></i>`;
  }

  function setPanelOpen(open, options = {}) {
    body.classList.toggle("chat-open", open);
    panel.setAttribute("aria-hidden", String(!open));
    if (launcher) launcher.setAttribute("aria-expanded", String(open));

    if (open) {
      closeMobileHistory();
      renderThreads();
      renderMessages();
      window.setTimeout(() => {
        if (options.focus !== false && !isMobile()) input.focus();
        scrollToBottom("auto");
      }, 60);
    } else {
      closeMobileHistory();
      if (body.classList.contains("standalone")) {
        body.classList.remove("standalone");
        updateStandaloneButton();
      }
    }
  }

  function toggleStandalone() {
    if (!body.classList.contains("chat-open")) {
      setPanelOpen(true, { focus: false });
    }
    body.classList.toggle("standalone");
    updateStandaloneButton();
    syncSidebarForViewport();
    renderMessages();
  }

  // ------------------------------------------------------------------
  // Events
  // ------------------------------------------------------------------
  if (launcher) launcher.addEventListener("click", () => setPanelOpen(true));
  document.querySelectorAll("[data-widget-open]").forEach((button) => {
    button.addEventListener("click", () => setPanelOpen(true));
  });
  if (chatClose) chatClose.addEventListener("click", () => setPanelOpen(false));
  if (standaloneToggle) standaloneToggle.addEventListener("click", toggleStandalone);
  if (sidebarToggle) sidebarToggle.addEventListener("click", toggleHistory);
  if (sidebarClose) sidebarClose.addEventListener("click", closeMobileHistory);
  if (sidebarOverlay) sidebarOverlay.addEventListener("click", closeMobileHistory);
  if (newChatBtn) newChatBtn.addEventListener("click", newChat);
  if (newChatTop) newChatTop.addEventListener("click", newChat);

  document.querySelectorAll("[data-starter]").forEach((button) => {
    button.addEventListener("click", () => {
      const key = button.getAttribute("data-starter");
      const message = STARTER_MESSAGES[key];
      if (message) sendMessage(message);
      if (!isMobile()) input.focus();
    });
  });

  composer.addEventListener("submit", (event) => {
    event.preventDefault();
    sendMessage();
  });

  input.addEventListener("input", updateComposer);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      sendMessage();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !body.classList.contains("chat-open")) return;
    if (panel.classList.contains("history-open")) {
      closeMobileHistory();
      return;
    }
    setPanelOpen(false);
    if (launcher && !isMobile()) launcher.focus();
  });

  window.addEventListener("resize", () => {
    syncSidebarForViewport();
    if (body.classList.contains("chat-open")) scrollToBottom("auto");
  });

  // Close history when clicking a suggestion? handled inside sendMessage.

  // ------------------------------------------------------------------
  // Initial state
  // ------------------------------------------------------------------
  threads = loadThreads();
  try {
    activeId = window.localStorage.getItem(ACTIVE_KEY) || "";
  } catch (_) {
    activeId = "";
  }

  if (!threads.length) {
    const initial = makeThread();
    threads = [initial];
    activeId = initial.id;
  } else if (!threads.some((thread) => thread.id === activeId)) {
    activeId = sortThreads(threads)[0].id;
  }
  persistActive();
  persistThreads();

  const params = new URLSearchParams(window.location.search);
  const embedMode = params.get("embed") === "1";
  const requestedMode = (params.get("mode") || "").toLowerCase();
  const fullPageMode = embedMode || requestedMode === "full" || requestedMode === "standalone";

  if (embedMode) body.classList.add("embed");
  body.classList.remove("chat-collapsed");
  syncSidebarForViewport();
  updateStandaloneButton();
  renderThreads();
  renderMessages({ scroll: false });

  if (fullPageMode) {
    if (!embedMode) body.classList.add("standalone");
    updateStandaloneButton();
    setPanelOpen(true, { focus: false });
  } else {
    setPanelOpen(false, { focus: false });
  }
})();
