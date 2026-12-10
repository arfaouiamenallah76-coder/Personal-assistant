const chatEl = document.getElementById("chat");
const formEl = document.getElementById("form");
const inputEl = document.getElementById("input");
const sendEl = document.getElementById("send");
const statusEl = document.getElementById("status");
const clearEl = document.getElementById("clear");

const SYSTEM_MESSAGE = {
  role: "system",
  content: "You are a helpful assistant. Keep responses clear and concise.",
};

let messages = [SYSTEM_MESSAGE];

function renderMarkdown(text) {
  const source = typeof text === "string" ? text : "";
  if (window.marked && window.DOMPurify) {
    const html = window.marked.parse(source, { breaks: true, gfm: true });
    return window.DOMPurify.sanitize(html);
  }
  return null;
}

function enhanceCodeBlocks(container) {
  const blocks = container.querySelectorAll("pre code");
  blocks.forEach((code) => {
    if (window.hljs && typeof window.hljs.highlightElement === "function") {
      try {
        window.hljs.highlightElement(code);
      } catch {}
    }
    const pre = code.parentElement;
    if (!pre || pre.dataset.enhanced === "true") return;
    pre.dataset.enhanced = "true";

    const match = (code.className || "").match(/language-([\w-]+)/i);
    const label = match ? match[1] : "code";

    const wrapper = document.createElement("div");
    wrapper.className = "code-block";
    const header = document.createElement("div");
    header.className = "code-block-header";
    header.innerHTML = `<span class="code-lang">${label}</span>`;
    pre.parentNode.insertBefore(wrapper, pre);
    wrapper.appendChild(header);
    wrapper.appendChild(pre);
  });
}

function addMessage(role, content) {
  const div = document.createElement("div");
  div.className = `message ${role}`;

  if (role === "assistant") {
    const html = renderMarkdown(content);
    if (html != null) {
      div.innerHTML = html;
      enhanceCodeBlocks(div);
    } else {
      div.textContent = content;
    }
  } else {
    div.textContent = content;
  }

  chatEl.appendChild(div);
  chatEl.scrollTop = chatEl.scrollHeight;
}

function autoResize() {
  inputEl.style.height = "auto";
  inputEl.style.height = `${Math.min(inputEl.scrollHeight, 180)}px`;
}

function setStatus(text) {
  statusEl.textContent = text || "";
}

async function sendMessage(text) {
  messages.push({ role: "user", content: text });
  addMessage("user", text);

  sendEl.disabled = true;
  inputEl.disabled = true;
  setStatus("Thinking...");

  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages }),
    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      const errMsg = data && data.error ? data.error : "Request failed.";
      const details =
        data && (data.model || data.apiUrl)
          ? `\n(Model: ${data.model || "?"}, API: ${data.apiUrl || "?"})`
          : "";
      addMessage("error", `Error: ${errMsg}${details}`);
      setStatus("");
      return;
    }

    const reply = typeof data.reply === "string" ? data.reply : "";
    messages.push({ role: "assistant", content: reply });
    addMessage("assistant", reply || "(Empty response)");
    setStatus("");
  } catch (err) {
    addMessage("error", `Network error: ${err.message || String(err)}`);
    setStatus("");
  } finally {
    sendEl.disabled = false;
    inputEl.disabled = false;
    inputEl.focus();
  }
}

formEl.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = inputEl.value.trim();
  if (!text || sendEl.disabled) return;
  inputEl.value = "";
  sendMessage(text);
});

inputEl.addEventListener("input", autoResize);

inputEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    formEl.requestSubmit();
  }
});

if (clearEl) {
  clearEl.addEventListener("click", () => {
    messages = [SYSTEM_MESSAGE];
    chatEl.innerHTML = "";
    addMessage("assistant", "Conversation cleared. Send a message to start again.");
    setStatus("");
    inputEl.focus();
  });
}

addMessage("assistant", "Hi! Set your API key in .env, start the server, and send a message.");
autoResize();
