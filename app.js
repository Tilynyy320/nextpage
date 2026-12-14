/* NextPage UI. All imported strings are rendered as text; no network or storage is used. */
(function () {
  "use strict";

  const MAX_FILE_BYTES = 50 * 1024 * 1024;
  const CATEGORY_LABELS = { decision: "当前决定", todo: "待办事项", context: "背景说明" };
  const ROLE_LABELS = { user: "用户", assistant: "助手", system: "系统", tool: "工具", developer: "开发者" };
  const STATUS_LABELS = { matched: "原话匹配", changed: "来源发生变化", missing: "本次档案未找到" };
  const ids = ["demo-button", "import-button", "import-file", "reset-button", "source-name", "status", "search-input", "conversation-list", "conversation-count", "conversation-title", "conversation-summary", "branch-filter", "archive-warnings", "message-list", "selection-count", "clear-selection", "entry-form", "entry-category", "entry-note", "add-entry", "cancel-edit", "editing-label", "entry-list", "entry-count", "handoff-title", "download-markdown", "download-sources", "verify-button", "verify-file", "verification-results"];
  const ui = Object.fromEntries(ids.map(id => [id, document.getElementById(id)]));
  const state = { archive: null, conversationId: null, selected: new Map(), entries: [], nextId: 1, editingId: null, busy: false };

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = String(text);
    return node;
  }

  function showStatus(message, kind) {
    ui.status.textContent = message;
    ui.status.className = "status" + (kind ? " " + kind : "");
    ui.status.hidden = false;
  }

  function errorMessage(error) {
    return error && typeof error.message === "string" ? error.message : "处理没有完成，请检查文件格式后重试。";
  }

  function warningText(warning) {
    if (typeof warning === "string") return warning;
    if (warning && typeof warning === "object") return String(warning.message || warning.detail || warning.code || JSON.stringify(warning));
    return String(warning);
  }

  function refKey(ref) { return JSON.stringify([ref.conversationId, ref.messageId]); }
  function roleLabel(role) { return Object.prototype.hasOwnProperty.call(ROLE_LABELS, role) ? ROLE_LABELS[role] : String(role || "未知说话人"); }
  function activeConversation() { return state.archive && state.archive.conversations.find(c => c.id === state.conversationId); }
  function resolveRef(ref) {
    const conversation = state.archive && state.archive.conversations.find(c => c.id === ref.conversationId);
    const message = conversation && conversation.messages.find(m => m.id === ref.messageId);
    return conversation && message ? { conversation, message } : null;
  }

  function formatDate(value) {
    if (value === null || value === undefined || value === "") return "时间未提供";
    let timestamp = value;
    if (typeof value === "number" || (typeof value === "string" && /^\d+(\.\d+)?$/.test(value))) {
      timestamp = Number(value);
      if (Math.abs(timestamp) < 1e12) timestamp *= 1000;
    }
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return "时间未提供";
    return date.toLocaleString("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
  }

  function emptyState(title, description, mark) {
    const box = el("div", "empty-state");
    box.append(el("div", "empty-mark", mark || "↗"), el("strong", "", title), el("p", "", description));
    return box;
  }

  function selectedRefs() { return Array.from(state.selected.values(), ref => ({ ...ref })); }

  function updateControls() {
    const hasArchive = Boolean(state.archive);
    const hasEntries = state.entries.length > 0;
    ui["demo-button"].disabled = state.busy || !window.NextPageCore;
    ui["import-button"].disabled = state.busy || !window.NextPageCore;
    ui["reset-button"].disabled = !hasArchive || state.busy;
    ui["search-input"].disabled = !hasArchive || state.busy;
    ui["branch-filter"].disabled = !hasArchive || state.busy;
    ui["entry-category"].disabled = !hasArchive || state.busy;
    ui["entry-note"].disabled = !hasArchive || state.busy;
    ui["handoff-title"].disabled = !hasArchive || state.busy;
    ui["add-entry"].disabled = !hasArchive || state.selected.size === 0 || state.busy;
    ui["clear-selection"].disabled = state.selected.size === 0 || state.busy;
    ui["cancel-edit"].disabled = state.busy;
    ui["message-list"].querySelectorAll("input[type=checkbox]").forEach(input => { input.disabled = state.busy; });
    ui["entry-list"].querySelectorAll("button").forEach(button => { button.disabled = state.busy; });
    ui["download-markdown"].disabled = !hasEntries || state.busy;
    ui["download-sources"].disabled = !hasEntries || state.busy;
    ui["verify-button"].disabled = !hasArchive || state.busy;
    ui["selection-count"].textContent = String(state.selected.size);
    ui["entry-count"].textContent = String(state.entries.length);
    ui["cancel-edit"].hidden = !state.editingId;
    ui["editing-label"].hidden = !state.editingId;
    ui["add-entry"].textContent = state.editingId ? "保存修改" : "加入接力卡";
    if (state.editingId) ui["editing-label"].textContent = "正在编辑接力卡 · 可重新勾选引用原话";
  }

  function renderConversations() {
    const list = ui["conversation-list"];
    list.replaceChildren();
    if (!state.archive) {
      ui["conversation-count"].textContent = "0";
      list.append(emptyState("还没有打开档案", "支持 ChatGPT 导出的聊天 JSON。", "□"));
      return;
    }
    const query = ui["search-input"].value.trim().toLocaleLowerCase();
    const conversations = state.archive.conversations.filter(c => !query || c.title.toLocaleLowerCase().includes(query) || c.messages.some(m => m.text.toLocaleLowerCase().includes(query)));
    ui["conversation-count"].textContent = query ? conversations.length + "/" + state.archive.conversations.length : String(conversations.length);
    if (!conversations.length) {
      list.append(emptyState("没有找到匹配的会话", "换个词试试，或清空搜索。", "⌕"));
      return;
    }
    if (!conversations.some(c => c.id === state.conversationId)) state.conversationId = conversations[0].id;
    conversations.forEach(conversation => {
      const button = el("button", "conversation-button" + (conversation.id === state.conversationId ? " active" : ""));
      button.type = "button";
      button.setAttribute("aria-pressed", String(conversation.id === state.conversationId));
      button.append(el("strong", "", conversation.title), el("small", "", conversation.messages.length + " 条消息 · 含可用分支"));
      button.addEventListener("click", () => {
        state.conversationId = conversation.id;
        renderConversations();
        renderMessages();
      });
      list.append(button);
    });
  }

  function renderWarnings(conversation) {
    const warnings = [...(state.archive ? state.archive.warnings || [] : []), ...(conversation ? conversation.warnings || [] : [])];
    const box = ui["archive-warnings"];
    box.replaceChildren();
    box.hidden = !warnings.length;
    if (!warnings.length) return;
    const details = el("details");
    details.append(el("summary", "", warnings.length + " 条导入提示 · 点击查看"));
    const list = el("ul");
    warnings.forEach(warning => list.append(el("li", "", warningText(warning))));
    details.append(list);
    box.append(details);
  }

  function attachmentText(attachment) {
    if (typeof attachment === "string") return attachment;
    if (!attachment || typeof attachment !== "object") return "附件引用";
    const name = attachment.name || attachment.filename || attachment.fileName || attachment.id || attachment.type || "附件引用";
    const status = attachment.availability || attachment.status;
    return String(name) + (status ? " · " + String(status) : "");
  }

  function renderMessages() {
    const list = ui["message-list"];
    list.replaceChildren();
    const conversation = activeConversation();
    renderWarnings(conversation);
    if (!conversation) {
      ui["conversation-title"].textContent = "从一段对话开始";
      ui["conversation-summary"].textContent = "试用虚构演示，或打开你的聊天导出文件。";
      const empty = emptyState("每张接力卡，都有原话作伴", "先选一段对话，再勾选想要引用的消息。所有片段都保留原来的说话人。", "↗");
      const steps = el("div", "empty-steps");
      ["01 打开档案", "02 勾选原话", "03 写接力卡"].forEach(label => steps.append(el("span", "", label)));
      empty.append(steps);
      list.append(empty);
      return;
    }
    ui["conversation-title"].textContent = conversation.title;
    const currentCount = conversation.messages.filter(m => m.onCurrentBranch).length;
    ui["conversation-summary"].textContent = conversation.messages.length + " 条消息 · 当前分支 " + currentCount + " 条 · 原文按文本显示";
    const query = ui["search-input"].value.trim().toLocaleLowerCase();
    const titleMatches = conversation.title.toLocaleLowerCase().includes(query);
    const filter = ui["branch-filter"].value;
    const messages = conversation.messages.filter(message => {
      const branchMatches = filter === "all" || (filter === "current" ? message.onCurrentBranch : !message.onCurrentBranch);
      return branchMatches && (!query || titleMatches || message.text.toLocaleLowerCase().includes(query));
    });
    if (!messages.length) list.append(emptyState("当前范围没有匹配的原话", "可以切换分支或清空搜索。", "⌕"));
    messages.forEach((message, index) => {
      const ref = { conversationId: conversation.id, messageId: message.id };
      const key = refKey(ref);
      const article = el("article", "message" + (state.selected.has(key) ? " selected" : "") + (message.onCurrentBranch ? "" : " other-branch"));
      const meta = el("div", "message-meta");
      const selector = el("label", "message-selector");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.id = "message-select-" + index;
      checkbox.checked = state.selected.has(key);
      checkbox.setAttribute("aria-label", "引用" + roleLabel(message.role) + "的消息：" + (message.text || "附件或非文本消息").slice(0, 100));
      checkbox.addEventListener("change", () => {
        if (checkbox.checked) state.selected.set(key, ref); else state.selected.delete(key);
        article.classList.toggle("selected", checkbox.checked);
        updateControls();
      });
      const roleClass = message.role === "user" || message.role === "assistant" ? " " + message.role : "";
      selector.append(checkbox, el("span", "role" + roleClass, roleLabel(message.role)));
      meta.append(selector, el("span", "message-time", formatDate(message.createdAt)));
      article.append(meta, el("p", "message-text", message.text || "（此条消息没有可显示的文本，请查看附件或导入提示。）"));
      const tags = el("div", "message-tags");
      tags.append(el("span", "tag" + (message.onCurrentBranch ? "" : " other"), message.onCurrentBranch ? "当前分支" : "其他分支 / 需核对"));
      article.append(tags);
      if (message.attachments && message.attachments.length) article.append(el("span", "attachment", "附件引用：" + message.attachments.map(attachmentText).join("；") + "（不读取附件内容）"));
      if (message.warnings && message.warnings.length) article.append(el("p", "message-warning", message.warnings.map(warningText).join("；")));
      list.append(article);
    });
  }

  function cancelEditing() {
    state.editingId = null;
    state.selected.clear();
    ui["entry-note"].value = "";
    ui["entry-category"].value = "decision";
    renderMessages();
    updateControls();
  }

  function editEntry(entry) {
    state.editingId = entry.id;
    state.selected = new Map(entry.refs.map(ref => [refKey(ref), { ...ref }]));
    ui["entry-note"].value = entry.note;
    ui["entry-category"].value = entry.category;
    if (entry.refs.length) state.conversationId = entry.refs[0].conversationId;
    ui["search-input"].value = "";
    ui["branch-filter"].value = "all";
    renderConversations();
    renderMessages();
    updateControls();
    ui["entry-note"].focus({ preventScroll: true });
    ui["entry-form"].scrollIntoView({ block: "nearest" });
  }

  function renderEntries() {
    const list = ui["entry-list"];
    list.replaceChildren();
    if (!state.entries.length) {
      list.append(emptyState("留给下一页的重点", "选好原话，写下说明，接力卡就会出现在这里。", "+"));
      return;
    }
    state.entries.forEach((entry, index) => {
      const article = el("article", "entry");
      const heading = el("div", "entry-heading");
      heading.append(el("span", "entry-category", String(index + 1).padStart(2, "0") + " · " + CATEGORY_LABELS[entry.category]));
      const actions = el("div", "entry-actions");
      const edit = el("button", "text-button", "编辑");
      edit.type = "button";
      edit.setAttribute("aria-label", "编辑第 " + (index + 1) + " 张接力卡");
      edit.addEventListener("click", () => editEntry(entry));
      const remove = el("button", "text-button delete", "移除");
      remove.type = "button";
      remove.setAttribute("aria-label", "移除第 " + (index + 1) + " 张接力卡");
      remove.addEventListener("click", () => {
        state.entries = state.entries.filter(item => item.id !== entry.id);
        if (state.editingId === entry.id) cancelEditing();
        renderEntries();
        updateControls();
      });
      actions.append(edit, remove);
      heading.append(actions);
      article.append(heading, el("p", "entry-note", entry.note));
      const details = el("details");
      details.append(el("summary", "", entry.refs.length + " 条原话依据 · 整理者选定"));
      entry.refs.forEach(ref => {
        const resolved = resolveRef(ref);
        const preview = el("div", "source-preview");
        if (resolved) {
          preview.append(el("strong", "", resolved.conversation.title + " · " + roleLabel(resolved.message.role) + " · " + formatDate(resolved.message.createdAt)), el("p", "", resolved.message.text));
        } else preview.append(el("p", "", "此引用在当前档案中未找到。"));
        details.append(preview);
      });
      article.append(details);
      list.append(article);
    });
  }

  function hasWork() { return state.entries.length > 0 || ui["entry-note"].value.trim().length > 0 || state.selected.size > 0; }

  function replaceArchive(archive) {
    state.archive = archive;
    state.conversationId = archive.conversations.length ? archive.conversations[0].id : null;
    state.entries = [];
    state.nextId = 1;
    state.editingId = null;
    state.selected.clear();
    ui["entry-note"].value = "";
    ui["entry-category"].value = "decision";
    ui["handoff-title"].value = "聊天接力";
    ui["search-input"].value = "";
    ui["branch-filter"].value = "all";
    ui["source-name"].textContent = archive.sourceName;
    ui["source-name"].title = archive.sourceName;
    ui["verification-results"].replaceChildren();
    ui["verification-results"].hidden = true;
    renderConversations();
    renderMessages();
    renderEntries();
    updateControls();
  }

  function acceptReplacement() {
    return !hasWork() || window.confirm("打开新档案会清除本页尚未导出的接力卡和勾选。确定继续吗？");
  }

  async function readJson(file) {
    if (!file) throw new Error("没有选择文件。");
    if (file.size > MAX_FILE_BYTES) throw new Error("文件超过 50 MiB。请先选取较小的聊天 JSON；当前版本不直接打开 ZIP 压缩包。");
    let text;
    try { text = await file.text(); } catch (_) { throw new Error("文件读取失败，请确认文件已完整下载。 "); }
    try { return JSON.parse(text.replace(/^\uFEFF/, "")); } catch (_) { throw new Error("这不是可读取的 JSON 文件。请先解压导出包，再选择其中的聊天 JSON。"); }
  }

  function downloadText(text, name, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = name;
    anchor.hidden = true;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  async function exportHandoff(kind) {
    if (!state.archive || !state.entries.length || state.busy) return;
    state.busy = true;
    updateControls();
    try {
      const archive = state.archive;
      const entries = state.entries.map(entry => ({ ...entry, refs: entry.refs.map(ref => ({ ...ref })) }));
      const hasDraft = Boolean(ui["entry-note"].value.trim() || state.selected.size);
      const result = await window.NextPageCore.createHandoff(archive, entries, ui["handoff-title"].value.trim() || "聊天接力");
      if (state.archive !== archive) throw new Error("档案已切换，请重新导出当前接力卡。");
      if (kind === "markdown") downloadText(result.markdown, "handoff.md", "text/markdown;charset=utf-8");
      else downloadText(JSON.stringify(result.sources, null, 2) + "\n", "sources.json", "application/json;charset=utf-8");
      showStatus("已发起下载 " + (kind === "markdown" ? "handoff.md" : "sources.json") + "。请确认文件已保存；这份文件包含你选中的原话。" + (hasDraft ? " 尚未加入或保存的说明草稿未包含。" : ""));
    } catch (error) {
      showStatus(errorMessage(error), "error");
    } finally {
      state.busy = false;
      updateControls();
    }
  }

  function renderVerification(result, filename) {
    const box = ui["verification-results"];
    box.replaceChildren();
    box.hidden = false;
    const counts = el("div", "verify-counts");
    ["matched", "changed", "missing"].forEach(status => counts.append(el("span", "verify-count " + status, STATUS_LABELS[status] + " " + Number(result.counts && result.counts[status] || 0))));
    box.append(el("p", "quiet", "来源索引：" + filename), counts);
    if (!result.results || !result.results.length) box.append(el("p", "quiet", "来源索引中没有可核对的引用。"));
    (result.results || []).forEach(item => {
      const row = el("div", "verify-row");
      row.append(el("strong", "", STATUS_LABELS[item.status] || "待核对"));
      row.append(el("p", "", "接力卡 " + String(item.entryId || "—") + " · 会话 " + String(item.conversationId || "—") + " · 消息 " + String(item.messageId || "—")));
      if (item.detail) row.append(el("p", "", warningText(item.detail)));
      box.append(row);
    });
  }

  ui["demo-button"].addEventListener("click", () => {
    if (state.busy) return;
    try {
      if (!window.NEXTPAGE_DEMO) throw new Error("演示文件未能加载，请确认 demo.js 与页面放在同一目录。");
      const archive = window.NextPageCore.normalizeExport(window.NEXTPAGE_DEMO, "虚构演示 · demo-conversations.json");
      if (!acceptReplacement()) return;
      replaceArchive(archive);
      showStatus("已载入全虚构演示。勾选原话，写一条说明，就能生成接力卡。演示中包含备选分支与附件引用。");
    } catch (error) { showStatus(errorMessage(error), "error"); }
  });

  ui["import-button"].addEventListener("click", () => ui["import-file"].click());
  ui["import-file"].addEventListener("change", async event => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    if (state.busy) { event.target.value = ""; return; }
    state.busy = true;
    updateControls();
    try {
      const raw = await readJson(file);
      const archive = window.NextPageCore.normalizeExport(raw, file.name);
      if (!acceptReplacement()) return;
      replaceArchive(archive);
      const count = archive.conversations.reduce((sum, conversation) => sum + conversation.messages.length, 0);
      showStatus("已在本页打开 " + archive.conversations.length + " 个会话、" + count + " 条消息。请选择需要带走的原话。");
    } catch (error) { showStatus(errorMessage(error), "error"); }
    finally { state.busy = false; event.target.value = ""; updateControls(); }
  });

  ui["reset-button"].addEventListener("click", () => {
    if (state.busy) return;
    if (hasWork() && !window.confirm("清空后，本页尚未导出的接力卡和勾选将丢失。确定清空吗？")) return;
    state.archive = null;
    state.conversationId = null;
    state.entries = [];
    state.selected.clear();
    state.editingId = null;
    state.nextId = 1;
    ui["entry-note"].value = "";
    ui["entry-category"].value = "decision";
    ui["handoff-title"].value = "聊天接力";
    ui["search-input"].value = "";
    ui["branch-filter"].value = "all";
    ui["source-name"].textContent = "尚未打开档案";
    ui["source-name"].title = "";
    ui["verification-results"].replaceChildren();
    ui["verification-results"].hidden = true;
    renderConversations();
    renderMessages();
    renderEntries();
    updateControls();
    showStatus("已清空本页。原始文件和已下载的接力包不受影响。");
  });

  ui["search-input"].addEventListener("input", () => { renderConversations(); renderMessages(); });
  ui["branch-filter"].addEventListener("change", renderMessages);
  ui["clear-selection"].addEventListener("click", () => { state.selected.clear(); renderMessages(); updateControls(); });
  ui["cancel-edit"].addEventListener("click", cancelEditing);
  ui["entry-form"].addEventListener("submit", event => {
    event.preventDefault();
    const note = ui["entry-note"].value.trim();
    if (!state.archive || !state.selected.size) { showStatus("请先勾选至少一条原话作为依据。", "warning"); return; }
    if (!note) { showStatus("请先写一条接力说明。", "warning"); ui["entry-note"].focus(); return; }
    const category = ui["entry-category"].value;
    if (!Object.prototype.hasOwnProperty.call(CATEGORY_LABELS, category)) return;
    const editing = Boolean(state.editingId);
    const entry = { id: state.editingId || "entry-" + state.nextId++, category, note, refs: selectedRefs() };
    if (editing) state.entries = state.entries.map(item => item.id === state.editingId ? entry : item);
    else state.entries.push(entry);
    cancelEditing();
    renderEntries();
    updateControls();
    showStatus(editing ? "接力卡已更新。导出前可以继续核对原话。" : "接力卡已加入。接力说明是整理者的判断，原话依据会与它一同导出。");
  });
  ui["download-markdown"].addEventListener("click", () => exportHandoff("markdown"));
  ui["download-sources"].addEventListener("click", () => exportHandoff("sources"));
  ui["verify-button"].addEventListener("click", () => ui["verify-file"].click());
  ui["verify-file"].addEventListener("change", async event => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    if (!state.archive || state.busy) { event.target.value = ""; return; }
    const archive = state.archive;
    state.busy = true;
    updateControls();
    try {
      const sources = await readJson(file);
      const result = await window.NextPageCore.verifySources(sources, archive);
      if (state.archive !== archive) throw new Error("核对期间档案已切换，请重新选择来源索引核对。");
      renderVerification(result, file.name);
      showStatus("来源核对已完成，结果见页面下方。核对范围仅限当前导入的档案。");
      ui["verification-results"].scrollIntoView({ block: "nearest" });
    } catch (error) { showStatus(errorMessage(error), "error"); }
    finally { state.busy = false; event.target.value = ""; updateControls(); }
  });

  renderConversations();
  renderMessages();
  renderEntries();
  updateControls();
  if (!window.NextPageCore) {
    ui["demo-button"].disabled = true;
    ui["import-button"].disabled = true;
    showStatus("核心脚本未能加载。请将 index.html、core.js、demo.js、app.js 和 styles.css 放在同一目录，再打开 index.html。", "error");
  }
})();

