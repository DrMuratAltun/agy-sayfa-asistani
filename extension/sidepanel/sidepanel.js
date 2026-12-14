import { extractPageSnapshot } from "../content/extractor.js";
import {
  buildLinkVerificationContext,
  formatUnverifiedLinkText,
  isUrlAllowedForClick,
  renderMarkdown
} from "./markdown.js";
import {
  assemblePdfChunks,
  buildGmailFeedUrl,
  buildGmailUnreadContext,
  gmailAccountIndexFromUrl,
  looksLikeCalendarAddRequest,
  looksLikeCalendarQuestion,
  buildWhatsAppUnreadContext,
  buildCalendarAgendaContext,
  CALENDAR_AGENDA_URL,
  CALENDAR_ORIGIN,
  CALENDAR_ANSWER_STYLE,
  youtubeVideoIdFromUrl,
  readYoutubeTranscriptInPage,
  buildSubtitleCues,
  buildVideoTranscriptContext,
  formatClock,
  buildVideoTranscriptParts,
  buildVideoNotesContext,
  buildVideoPartPrompt,
  splitTimestampSegments,
  seekVideoInPage,
  buildAnswerMarkdownFile,
  SELECTION_ACTIONS,
  VIDEO_LONG_SUMMARY_PROMPT,
  VIDEO_MAX_CUES,
  VIDEO_LONG_QUESTION_SUFFIX,
  VIDEO_SUMMARY_PROMPT,
  VIDEO_QUESTION_SUFFIX,
  WHATSAPP_ORIGIN,
  parseGmailAtomFeed,
  GMAIL_FEED_PRIMARY_LABEL,
  GMAIL_ORIGIN,
  BULTEN_VERIFICATION_REMINDER,
  MAX_COMPARE_TABS,
  TASK_ICON_SPECS,
  IMAGE_MAX_SIDE,
  IMAGE_MAX_BYTES,
  buildImagePrompt,
  fitImageSize,
  findCaptureRegionInPage,
  pickCaptureRegion,
  buildSlashCommandPrompt,
  cloneDefaultSlashCommands,
  contextItemMatchesTabUrl,
  extractCopyTargetText,
  markdownToShareText,
  buildWhatsAppShareUrl,
  filterHttpTabs,
  formatBultenPublishedDate,
  formatPdfErrorMessage,
  normalizeSlashCommandName,
  parseDomainListInput,
  parseSlashCommandInput,
  preTrimContextItemsFair,
  rankSlashCommands,
  sanitizeSlashCommands,
  sanitizeUrlForContext,
  mergeFrameSnapshots,
  toggleCompareTabSelection,
  validateContextForActiveTab,
  focusedFieldInsert,
  pickInsertFrame
} from "./panel_helpers.js";

const NATIVE_HOST_NAME = "com.yzo.agy_bridge";
const PREFERRED_DEFAULT_MODEL = "gemini-4-hydrogen-medium";
const PAGE_CONTEXT_BUDGET = 60_000;
const MAX_CLIENT_CONTEXT_CHARS = 65_000;
// Odaklı görevlerde host uzun belgeden ilgili bölümleri seçer, bu yüzden belge kırpılmadan gider (25 Kas 2026).
const MAX_FOCUS_SOURCE_CHARS = 600_000;
const FOCUS_WINDOW_TASKS = new Set(["mevzuat", "sartname"]);
const MAX_CLIENT_PROMPT_CHARS = 12_500;
const COPY_FEEDBACK_TIMEOUT_MS = 1_800;
const PDF_FETCH_TIMEOUT_MS = 35_000;
const SVG_NS = "http://www.w3.org/2000/svg";
const INJECTION_WARNING_TEXT =
  "Bu sayfada modele yönelik talimat gibi görünen metin var. Yanıtı dikkatle değerlendirin.";

const QUICK_PROMPTS = {
  summarize:
    "Bu sayfa içeriğini net, yapılandırılmış biçimde Türkçe özetle. Önce 1-2 cümlelik ana fikir, ardından en önemli noktaları kısa maddeler hâlinde ver.",
  bullets:
    "Bu sayfadaki somut bilgileri, rakamları ve kararları kısa maddeler hâlinde Türkçe çıkar.",
  critique:
    "Bu sayfadaki iddiaları eleştirel gözle incele: güçlü yanları, zayıf kanıtları ve doğrulanması gereken noktaları Türkçe listele."
};

const TASK_DISPLAY_LABELS = {
  bulten: "Bülten kaynak kartı çıkar",
  mevzuat: "Mevzuat birincil metin kontrolü",
  firsat: "Fırsat taslağı çıkar (YZO İşler Sheet TSV)",
  gonderi: "Gönderi taslağı oluştur",
  sartname: "Şartname kontrol listesi",
  yanit: "Yanıt taslağı",
  gelen: "Okunmamış e-postalar",
  whatsapp: "Okunmamış WhatsApp sohbetleri",
  ajanda: "Takvim programı",
  altyazi: "Türkçe altyazı",
  video: "Video özeti",
  ekran: "Ekrandaki yazıyı çevir",
  takvim: "Takvime ekle",
  karsilastir: "İki sekmeyi karşılaştır"
};

const GONDERI_PLATFORM_LABELS = {
  linkedin: "LinkedIn",
  threads: "Threads"
};

const KIND_LABELS = {
  page: "Sayfa",
  pdf: "PDF",
  selection: "Seçim",
  link: "Bağlantı",
  links: "Bağlantılar",
  tabs: "Sekmeler"
};

const els = {
  statusDot: document.getElementById("statusDot"),
  newChatBtn: document.getElementById("newChatBtn"),
  themeToggleBtn: document.getElementById("themeToggleBtn"),
  moreMenuBtn: document.getElementById("moreMenuBtn"),
  morePopover: document.getElementById("morePopover"),
  refreshCatalogBtn: document.getElementById("refreshCatalogBtn"),
  openCommandsSettingsBtn: document.getElementById("openCommandsSettingsBtn"),
  commandSettingsPanel: document.getElementById("commandSettingsPanel"),
  closeCommandsSettingsBtn: document.getElementById("closeCommandsSettingsBtn"),
  commandSettingsList: document.getElementById("commandSettingsList"),
  newCmdNameInput: document.getElementById("newCmdNameInput"),
  newCmdDomainsInput: document.getElementById("newCmdDomainsInput"),
  newCmdPromptInput: document.getElementById("newCmdPromptInput"),
  addCustomCommandBtn: document.getElementById("addCustomCommandBtn"),
  resetCommandsBtn: document.getElementById("resetCommandsBtn"),
  chatStream: document.getElementById("chatStream"),
  emptyState: document.getElementById("emptyState"),
  activeTabHint: document.getElementById("activeTabHint"),
  runtimeNotice: document.getElementById("runtimeNotice"),
  compareDrawer: document.getElementById("compareDrawer"),
  closeCompareDrawerBtn: document.getElementById("closeCompareDrawerBtn"),
  compareTabList: document.getElementById("compareTabList"),
  compareSelectionCount: document.getElementById("compareSelectionCount"),
  refreshCompareTabsBtn: document.getElementById("refreshCompareTabsBtn"),
  runCompareBtn: document.getElementById("runCompareBtn"),
  faz1Toolbar: document.getElementById("faz1Toolbar"),
  bultenBtn: document.getElementById("bultenBtn"),
  mevzuatBtn: document.getElementById("mevzuatBtn"),
  firsatBtn: document.getElementById("firsatBtn"),
  gonderiBtn: document.getElementById("gonderiBtn"),
  gonderiPlatformSelect: document.getElementById("gonderiPlatformSelect"),
  karsilastirBtn: document.getElementById("karsilastirBtn"),
  gelenBtn: document.getElementById("gelenBtn"),
  whatsappBtn: document.getElementById("whatsappBtn"),
  altyaziBtn: document.getElementById("altyaziBtn"),
  videoBtn: document.getElementById("videoBtn"),
  ekranBtn: document.getElementById("ekranBtn"),
  imageTray: document.getElementById("imageTray"),
  imageTrayThumb: document.getElementById("imageTrayThumb"),
  imageTrayRemove: document.getElementById("imageTrayRemove"),
  imageFileInput: document.getElementById("imageFileInput"),
  addImageBtn: document.getElementById("addImageBtn"),
  takvimBtn: document.getElementById("takvimBtn"),
  pdfBtn: document.getElementById("pdfBtn"),
  slashMenu: document.getElementById("slashMenu"),
  contextTray: document.getElementById("contextTray"),
  contextChips: document.getElementById("contextChips"),
  contextCharStats: document.getElementById("contextCharStats"),
  clearContextBtn: document.getElementById("clearContextBtn"),
  promptInput: document.getElementById("promptInput"),
  addMenuBtn: document.getElementById("addMenuBtn"),
  addPopover: document.getElementById("addPopover"),
  addPageBtn: document.getElementById("addPageBtn"),
  addPdfBtn: document.getElementById("addPdfBtn"),
  addSelectionBtn: document.getElementById("addSelectionBtn"),
  addLinkBtn: document.getElementById("addLinkBtn"),
  addTabsBtn: document.getElementById("addTabsBtn"),
  togglePageBtn: document.getElementById("togglePageBtn"),
  modelSelect: document.getElementById("modelSelect"),
  stopBtn: document.getElementById("stopBtn"),
  sendBtn: document.getElementById("sendBtn")
};

const state = {
  port: null,
  connected: false,
  theme: "light",
  models: [],
  selectedModel: PREFERRED_DEFAULT_MODEL,
  activeTab: null,
  contextItems: [],
  forceNewSession: true,
  conversationId: null,
  lastRunPageModel: null,
  running: null,
  pendingPdf: null,
  pendingImage: null,
  // Son görsel ve o görsel üzerine sorulan turlar. Takip sorusu aynı görselle sorulur (14 Ara 2026).
  imageThread: null,
  subtitleJob: null,
  subtitleUi: null,
  rafPending: false,
  gonderiPlatform: "linkedin",
  slashCommands: cloneDefaultSlashCommands(),
  slashSuggestions: [],
  slashActiveIndex: 0,
  compareTabs: [],
  compareSelectedIds: []
};

const cardCopyTimers = new WeakMap();
let lastCopyAnnouncement = "";
let cardCopySeq = 0;

function applyTheme(theme) {
  state.theme = theme === "dark" ? "dark" : "light";
  if (state.theme === "dark") {
    document.documentElement.setAttribute("data-theme", "dark");
    els.themeToggleBtn.textContent = "☀";
  } else {
    document.documentElement.removeAttribute("data-theme");
    els.themeToggleBtn.textContent = "☾";
  }
}

function setBridgeStatus(kind, title) {
  els.statusDot.className = `status-dot status-${kind}`;
  els.statusDot.title = title;
}

function showNotice(text, { isError = false } = {}) {
  if (!text) {
    els.runtimeNotice.hidden = true;
    els.runtimeNotice.classList.remove("is-error");
    els.runtimeNotice.textContent = "";
    return;
  }
  els.runtimeNotice.classList.toggle("is-error", Boolean(isError));
  els.runtimeNotice.textContent = text;
  els.runtimeNotice.hidden = false;
}

function isSupportedWebUrl(url) {
  return typeof url === "string" && (url.startsWith("http://") || url.startsWith("https://"));
}

function isPdfTabUrl(url) {
  try {
    const parsed = new URL(String(url || ""));
    return parsed.pathname.toLowerCase().endsWith(".pdf");
  } catch {
    return String(url || "").toLowerCase().split(/[?#]/)[0].endsWith(".pdf");
  }
}

function formatNumber(n) {
  return Number(n || 0).toLocaleString("tr-TR");
}

function closePopovers() {
  els.addPopover.hidden = true;
  els.morePopover.hidden = true;
  els.addMenuBtn.setAttribute("aria-expanded", "false");
  els.moreMenuBtn.setAttribute("aria-expanded", "false");
}

function updateContextUi() {
  const items = state.contextItems;
  const hasItems = items.length > 0;
  els.contextTray.hidden = !hasItems;

  const activeCleanUrl = sanitizeUrlForContext(state.activeTab?.url);
  const hasActivePage = Boolean(
    activeCleanUrl &&
      items.some(
        (item) =>
          item.kind === "page" &&
          (item.rawTabUrl === state.activeTab?.url || item.url === activeCleanUrl)
      )
  );
  els.togglePageBtn.classList.toggle("is-active", hasActivePage);
  els.togglePageBtn.setAttribute("aria-pressed", String(hasActivePage));
  els.togglePageBtn.title = hasActivePage
    ? "Aktif sayfa bağlamda (çıkarmak için tıkla)"
    : "Aktif sayfayı bağlama ekle";

  const totalChars = items.reduce((acc, item) => acc + (item.text?.length || 0), 0);
  const willTruncate = totalChars > PAGE_CONTEXT_BUDGET;
  els.contextCharStats.textContent = willTruncate
    ? `${formatNumber(totalChars)} / ${formatNumber(PAGE_CONTEXT_BUDGET)} kr (kırpılacak)`
    : `${formatNumber(totalChars)} / ${formatNumber(PAGE_CONTEXT_BUDGET)} kr`;
  els.contextCharStats.classList.toggle("is-warn", willTruncate);

  els.contextChips.replaceChildren();
  for (const item of items) {
    const chip = document.createElement("span");
    chip.className = "context-chip";
    chip.title = `${KIND_LABELS[item.kind] || item.kind}: ${item.title}${item.url ? `\n${item.url}` : ""}`;

    const labelSpan = document.createElement("span");
    labelSpan.className = "context-chip-label";
    labelSpan.textContent = `${KIND_LABELS[item.kind] || item.kind}: ${item.title || item.url || "Bağlam"}`;

    const lenSpan = document.createElement("span");
    lenSpan.className = "context-chip-len";
    lenSpan.textContent = `${formatNumber(item.text.length)} kr`;

    const removeBtn = document.createElement("button");
    removeBtn.className = "context-chip-remove";
    removeBtn.type = "button";
    removeBtn.textContent = "×";
    removeBtn.setAttribute("aria-label", `${item.title || "Bağlam"} öğesini çıkar`);
    removeBtn.addEventListener("click", () => {
      state.contextItems = state.contextItems.filter((x) => x.id !== item.id);
      updateContextUi();
    });

    chip.append(labelSpan, lenSpan, removeBtn);
    els.contextChips.appendChild(chip);
  }
}

function isToolbarBusy() {
  return Boolean(state.running || state.pendingPdf || state.subtitleJob);
}

function syncToolbarBusyState() {
  const busy = isToolbarBusy();
  const activeTask = state.pendingPdf ? "pdf" : state.running?.task || null;
  const compareOpen = Boolean(els.compareDrawer && !els.compareDrawer.hidden);
  for (const btn of els.faz1Toolbar?.querySelectorAll(".faz1-btn") || []) {
    btn.setAttribute("aria-disabled", String(busy));
    const btnTask = btn.dataset.task || (btn === els.pdfBtn ? "pdf" : null);
    const isActive =
      (activeTask !== null && btnTask === activeTask) ||
      (btn === els.karsilastirBtn && compareOpen);
    btn.classList.toggle("is-active", isActive);
  }
  if (els.gonderiPlatformSelect) {
    els.gonderiPlatformSelect.disabled = busy;
  }
  if (els.runCompareBtn) {
    els.runCompareBtn.disabled = busy || state.compareSelectedIds.length !== MAX_COMPARE_TABS;
  }
}

function setRunningUi(isRunning) {
  els.sendBtn.hidden = isRunning;
  els.stopBtn.hidden = !isRunning;
  for (const btn of els.emptyState?.querySelectorAll(".suggestion-btn") || []) {
    btn.disabled = isRunning;
  }
  syncToolbarBusyState();
}

function requestWarmup(reset = false) {
  if (!state.port || !state.selectedModel) return;
  try {
    state.port.postMessage({ type: "warmup", model: state.selectedModel, reset });
  } catch {
    // Ignore transient port state
  }
}

function connectNativeHost() {
  if (state.port) {
    try {
      state.port.disconnect();
    } catch {
      // Ignore
    }
    state.port = null;
  }

  setBridgeStatus("connecting", "Yerel köprüye bağlanıyor…");
  try {
    const port = chrome.runtime.connectNative(NATIVE_HOST_NAME);
    state.port = port;

    port.onMessage.addListener((msg) => {
      handleHostMessage(msg);
    });

    port.onDisconnect.addListener(() => {
      const errMsg = chrome.runtime.lastError?.message || "Yerel köprü bağlantısı kapandı.";
      state.connected = false;
      state.port = null;
      setBridgeStatus("err", errMsg);
      if (state.pendingPdf) {
        clearTimeout(state.pendingPdf.timerId);
        const pending = state.pendingPdf;
        state.pendingPdf = null;
        syncToolbarBusyState();
        pending.reject(new Error(errMsg));
      }
      if (state.running) {
        finishRunningWithError(errMsg);
      } else {
        showNotice(`Native host bağlantısı koptu: ${errMsg}`, { isError: true });
      }
    });

    port.postMessage({ type: "ping", requestId: crypto.randomUUID() });
    port.postMessage({ type: "catalog", requestId: crypto.randomUUID() });
  } catch (err) {
    state.connected = false;
    setBridgeStatus("err", err?.message || String(err));
    showNotice(`Native host başlatılamadı: ${err?.message || String(err)}`);
  }
}

function populateCatalog(models) {
  state.models = Array.isArray(models) ? models : [];

  const groups = new Map();
  for (const m of state.models) {
    const groupName = m.group || "Diğer Modeller";
    if (!groups.has(groupName)) groups.set(groupName, []);
    groups.get(groupName).push(m);
  }

  els.modelSelect.replaceChildren();
  for (const [groupName, items] of groups.entries()) {
    const optgroup = document.createElement("optgroup");
    optgroup.label = groupName;
    for (const item of items) {
      const opt = document.createElement("option");
      opt.value = item.id;
      opt.textContent = item.label || item.id;
      optgroup.appendChild(opt);
    }
    els.modelSelect.appendChild(optgroup);
  }

  if (state.models.some((m) => m.id === state.selectedModel)) {
    els.modelSelect.value = state.selectedModel;
  } else if (state.models.some((m) => m.id === PREFERRED_DEFAULT_MODEL)) {
    state.selectedModel = PREFERRED_DEFAULT_MODEL;
    els.modelSelect.value = PREFERRED_DEFAULT_MODEL;
  } else if (state.models.length > 0) {
    state.selectedModel = state.models[0].id;
    els.modelSelect.value = state.selectedModel;
  }

  requestWarmup(false);
}

async function refreshActiveTabMeta() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    state.activeTab = tab || null;
    if (!tab) {
      els.activeTabHint.textContent = "Aktif sekme bulunamadı.";
      updateContextUi();
      return null;
    }

    const title = tab.title || tab.url || "İsimsiz sekme";
    const pdfLike = isPdfTabUrl(tab.url);
    const summarizeBtn = els.emptyState?.querySelector('button[data-action="summarize"]');
    if (summarizeBtn) {
      summarizeBtn.textContent = youtubeVideoIdFromUrl(tab.url) ? "Bu videoyu özetle" : "Bu sayfayı özetle";
    }
    els.pdfBtn?.classList.toggle("is-pdf-tab", pdfLike);
    if (isSupportedWebUrl(tab.url)) {
      els.activeTabHint.textContent = pdfLike ? `PDF: ${title}` : title;
      els.activeTabHint.title = sanitizeUrlForContext(tab.url);
    } else if (pdfLike) {
      els.activeTabHint.textContent = `Yerel/özel PDF: ${title}`;
      els.activeTabHint.title = "";
    } else {
      els.activeTabHint.textContent = "Bu sayfa türü (chrome:// veya dosya) okunamaz.";
      els.activeTabHint.title = "";
    }
    updateContextUi();
    if (!els.slashMenu?.hidden) {
      updateSlashMenu();
    }
    return tab;
  } catch {
    return null;
  }
}

async function extractFromTab(tabId) {
  let results;
  try {
    results = await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      func: extractPageSnapshot,
      args: [{ childFrames: true }]
    });
  } catch {
    results = await chrome.scripting.executeScript({
      target: { tabId },
      func: extractPageSnapshot
    });
  }
  const payload = mergeFrameSnapshots(results);
  if (!payload || !payload.ok) {
    throw new Error("Sayfa içeriği çıkarılamadı.");
  }
  return payload;
}

function upsertContextItem(newItem, replaceMatcher = null) {
  const idx = replaceMatcher ? state.contextItems.findIndex(replaceMatcher) : -1;
  if (idx >= 0) {
    const prev = state.contextItems[idx];
    if (prev.text === newItem.text && prev.url === newItem.url && prev.title === newItem.title) {
      return prev;
    }
    state.contextItems[idx] = newItem;
  } else {
    state.contextItems.push(newItem);
  }
  updateContextUi();
  return newItem;
}

function attachLinksFromSnapshot(snap, rawTabUrl) {
  const cleanPageUrl = sanitizeUrlForContext(snap?.url || rawTabUrl);
  const rawLinks = Array.isArray(snap?.links) ? snap.links : [];
  const lines = [];
  const seen = new Set();
  for (const link of rawLinks) {
    const cleanHref = sanitizeUrlForContext(link?.url || "");
    if (!cleanHref || cleanHref === cleanPageUrl || seen.has(cleanHref)) continue;
    seen.add(cleanHref);
    const anchorText = String(link?.text || cleanHref).replace(/\s+/g, " ").trim().slice(0, 100);
    lines.push(`- ${anchorText}: ${cleanHref}`);
  }
  if (lines.length === 0) return null;
  return upsertContextItem(
    {
      id: crypto.randomUUID(),
      kind: "links",
      title: `${lines.length} sayfa bağlantısı`,
      url: cleanPageUrl,
      rawTabUrl: rawTabUrl || cleanPageUrl,
      text: lines.join("\n")
    },
    (item) => item.kind === "links" && item.url === cleanPageUrl
  );
}

async function addCurrentPageContext({ includeLinks = false } = {}) {
  showNotice("");
  const tab = await refreshActiveTabMeta();
  if (!tab || !isSupportedWebUrl(tab.url)) {
    throw new Error("Yalnızca http/https web sayfaları bağlama eklenebilir.");
  }
  const snap = await extractFromTab(tab.id);
  if (snap.isPdfDocument && !snap.pageText) {
    throw new Error("Bu sekme PDF belgesi görünüyor; 'PDF Oku' düğmesini kullanın.");
  }
  if (!snap.pageText) {
    throw new Error("Sayfadan okunabilir metin çıkarılamadı (PDF görüntüleyici veya boş sayfa olabilir).");
  }
  const cleanUrl = sanitizeUrlForContext(snap.url || tab.url);
  const bodyParts = [];
  if (snap.metaDescription) {
    bodyParts.push(`Özet Açıklama: ${snap.metaDescription}`);
  }
  bodyParts.push(snap.pageText);

  const pageItem = upsertContextItem(
    {
      id: crypto.randomUUID(),
      kind: "page",
      title: snap.title || new URL(tab.url).hostname,
      url: cleanUrl,
      rawTabUrl: tab.url,
      links: Array.isArray(snap.links) ? snap.links : [],
      text: bodyParts.join("\n\n")
    },
    (item) => item.kind === "page" && (item.rawTabUrl === tab.url || item.url === cleanUrl)
  );

  if (includeLinks) {
    attachLinksFromSnapshot(snap, tab.url);
  }
  return pageItem;
}

async function addSelectionContext(explicitSelection = "") {
  showNotice("");
  const tab = await refreshActiveTabMeta();
  if (!tab || !isSupportedWebUrl(tab.url)) {
    throw new Error("Seçili metin için aktif bir http/https sekmesi gerekir.");
  }
  let selectionText = String(explicitSelection || "").trim();
  let title = tab.title || new URL(tab.url).hostname;
  let cleanUrl = sanitizeUrlForContext(tab.url);

  if (!selectionText) {
    const snap = await extractFromTab(tab.id);
    selectionText = snap.selectionText || "";
    title = snap.title || title;
    cleanUrl = sanitizeUrlForContext(snap.url || tab.url);
  }
  if (!selectionText) {
    throw new Error("Aktif sayfada seçili metin bulunamadı.");
  }

  const existingSame = state.contextItems.find(
    (item) => item.kind === "selection" && item.url === cleanUrl && item.text === selectionText
  );
  if (existingSame) return existingSame;

  return upsertContextItem({
    id: crypto.randomUUID(),
    kind: "selection",
    title,
    url: cleanUrl,
    rawTabUrl: tab.url,
    text: selectionText
  });
}

async function addLinkMetaContext() {
  showNotice("");
  const tab = await refreshActiveTabMeta();
  if (!tab || !isSupportedWebUrl(tab.url)) {
    throw new Error("Yalnızca http/https sekmeleri için bağlantı eklenebilir.");
  }
  const cleanUrl = sanitizeUrlForContext(tab.url);
  let metaDescription = "";
  let title = tab.title || cleanUrl;
  try {
    const snap = await extractFromTab(tab.id);
    metaDescription = snap.metaDescription || "";
    title = snap.title || title;
  } catch {
    // Sayfa script'e izin vermese bile title + URL kullanılabilir
  }
  const lines = [`Başlık: ${title}`, `URL: ${cleanUrl}`];
  if (metaDescription) lines.push(`Meta Açıklama: ${metaDescription}`);

  return upsertContextItem(
    {
      id: crypto.randomUUID(),
      kind: "link",
      title,
      url: cleanUrl,
      text: lines.join("\n")
    },
    (item) => item.kind === "link" && item.url === cleanUrl
  );
}

async function addOpenTabsContext() {
  showNotice("");
  const tabs = await chrome.tabs.query({ currentWindow: true });
  const webTabs = tabs.filter((t) => isSupportedWebUrl(t.url));
  if (webTabs.length === 0) {
    throw new Error("Bu pencerede eklenebilecek http/https sekmesi bulunamadı.");
  }
  const lines = webTabs.map(
    (t, idx) => `${idx + 1}. ${t.title || "İsimsiz"} — ${sanitizeUrlForContext(t.url)}`
  );
  return upsertContextItem(
    {
      id: crypto.randomUUID(),
      kind: "tabs",
      title: `${webTabs.length} açık sekme`,
      url: "",
      text: lines.join("\n")
    },
    (item) => item.kind === "tabs"
  );
}

function preTrimContextItems(items, cap = MAX_CLIENT_CONTEXT_CHARS) {
  let remaining = cap;
  const trimmed = [];
  for (const item of items) {
    if (remaining <= 0) break;
    const text = String(item.text || "");
    if (!text.trim()) continue;
    const slice = text.length <= remaining ? text : text.slice(0, remaining);
    remaining -= slice.length;
    trimmed.push({
      kind: item.kind,
      title: String(item.title || "").slice(0, 200),
      url: sanitizeUrlForContext(item.url || ""),
      text: slice
    });
  }
  return trimmed;
}

function appendUserMessage(text, ctxNote = "", thumbUrl = "") {
  if (els.emptyState) els.emptyState.hidden = true;
  const bubble = document.createElement("div");
  bubble.className = "msg-user";

  const body = document.createElement("div");
  body.textContent = text;
  bubble.appendChild(body);

  if (thumbUrl) {
    const thumb = document.createElement("img");
    thumb.className = "msg-user-thumb";
    thumb.alt = "Modele gönderilen görüntü";
    thumb.src = thumbUrl;
    bubble.appendChild(thumb);
  }

  if (ctxNote) {
    const note = document.createElement("div");
    note.className = "msg-user-ctx";
    note.textContent = ctxNote;
    bubble.appendChild(note);
  }

  els.chatStream.appendChild(bubble);
  els.chatStream.scrollTop = els.chatStream.scrollHeight;
}

function createSvgIcon(buildFn) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("width", "14");
  svg.setAttribute("height", "14");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  buildFn(svg);
  return svg;
}

function createCopyIcon() {
  return createSvgIcon((svg) => {
    const rect = document.createElementNS(SVG_NS, "rect");
    rect.setAttribute("x", "9");
    rect.setAttribute("y", "9");
    rect.setAttribute("width", "13");
    rect.setAttribute("height", "13");
    rect.setAttribute("rx", "2");
    rect.setAttribute("ry", "2");

    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1");

    svg.append(rect, path);
  });
}

function createShareIcon() {
  return createSvgIcon((svg) => {
    for (const [cx, cy] of [["18", "5"], ["6", "12"], ["18", "19"]]) {
      const c = document.createElementNS(SVG_NS, "circle");
      c.setAttribute("cx", cx);
      c.setAttribute("cy", cy);
      c.setAttribute("r", "3");
      svg.appendChild(c);
    }
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", "M8.6 13.5l6.8 4M15.4 6.5l-6.8 4");
    svg.appendChild(path);
  });
}

function createChatIcon() {
  return createSvgIcon((svg) => {
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute(
      "d",
      "M21 11.5a8.4 8.4 0 0 1-12.4 7.4L3 21l2.1-5.4A8.4 8.4 0 1 1 21 11.5z"
    );
    svg.appendChild(path);
  });
}

function createInsertIcon() {
  return createSvgIcon((svg) => {
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", "M4 5h16v10H4zM8 19h8M12 9v4M10 11l2 2 2-2");
    svg.appendChild(path);
  });
}

/** Yanıtı kullanıcının sayfada odakladığı kutuya yazar. Göndermez, başka alana düşmez. */
async function insertAnswerIntoPage(markdownText) {
  const text = markdownToShareText(markdownText);
  if (!text) return;
  let tab;
  try {
    [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  } catch {
    tab = null;
  }
  if (!tab?.id || !/^https?:/i.test(tab.url || "")) {
    showNotice("Bu sekmeye yazılamaz. Yalnız http ve https sayfalarında çalışır.", { isError: true });
    return;
  }
  try {
    const probes = await chrome.scripting.executeScript({
      target: { tabId: tab.id, allFrames: true },
      func: focusedFieldInsert,
      args: ["", false]
    });
    const pick = pickInsertFrame(probes);
    if (pick.frameId === null) {
      showNotice(pick.reason, { isError: true });
      return;
    }
    const [res] = await chrome.scripting.executeScript({
      target: { tabId: tab.id, frameIds: [pick.frameId] },
      func: focusedFieldInsert,
      args: [text, true]
    });
    showNotice(res?.result?.ok ? "Yanıt sayfadaki kutuya yazıldı. Göndermeden önce kontrol edin." : "Kutuya yazılamadı.", {
      isError: !res?.result?.ok
    });
  } catch {
    showNotice("Kutuya yazılamadı. Sayfa bu eklentiye kapalı olabilir.", { isError: true });
  }
}

async function openWhatsAppShare(markdownText) {
  const text = markdownToShareText(markdownText);
  if (!text) return;
  try {
    await chrome.tabs.create({ url: buildWhatsAppShareUrl(text) });
  } catch {
    showNotice("WhatsApp açılamadı.", { isError: true });
  }
}

async function shareAnswerText(markdownText) {
  const text = markdownToShareText(markdownText);
  if (!text) return;
  // Önce sistemin paylaş penceresi (WhatsApp, Mesajlar, Mail). Yoksa WhatsApp'a düş.
  if (typeof navigator.share === "function") {
    const payload = { text };
    const allowed = typeof navigator.canShare !== "function" || navigator.canShare(payload);
    if (allowed) {
      try {
        await navigator.share(payload);
        return;
      } catch (err) {
        if (err?.name === "AbortError") return;
      }
    }
  }
  try {
    await chrome.tabs.create({ url: buildWhatsAppShareUrl(text) });
  } catch {
    showNotice("Paylaşım açılamadı.", { isError: true });
  }
}

function createCheckIcon() {
  return createSvgIcon((svg) => {
    const polyline = document.createElementNS(SVG_NS, "polyline");
    polyline.setAttribute("points", "20 6 9 17 4 12");
    svg.appendChild(polyline);
  });
}

function createTaskIcon(taskKey, extraClass = "") {
  const shapes = TASK_ICON_SPECS[taskKey];
  if (!shapes) return null;
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", extraClass ? `task-icon ${extraClass}` : "task-icon");
  svg.setAttribute("width", "16");
  svg.setAttribute("height", "16");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.75");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  for (const shape of shapes) {
    const node = document.createElementNS(SVG_NS, shape.tag);
    for (const [attr, val] of Object.entries(shape.attrs)) {
      node.setAttribute(attr, val);
    }
    svg.appendChild(node);
  }
  return svg;
}

function createAssistantMessage() {
  if (els.emptyState) els.emptyState.hidden = true;
  const card = document.createElement("article");
  card.className = "msg-assistant";

  const statusSpan = document.createElement("div");
  statusSpan.className = "msg-status";
  statusSpan.textContent = "Yanıt hazırlanıyor…";

  const warningsBox = document.createElement("div");
  warningsBox.className = "msg-warnings";
  warningsBox.hidden = true;

  const body = document.createElement("div");
  body.className = "msg-body";

  const footer = document.createElement("div");
  footer.className = "msg-footer";
  footer.hidden = true;
  const metaSpan = document.createElement("span");
  const copyBtn = document.createElement("button");
  copyBtn.className = "copy-icon-btn";
  copyBtn.type = "button";
  copyBtn.title = "Kopyala";
  copyBtn.setAttribute("aria-label", "Yanıtı kopyala");
  copyBtn.appendChild(createCopyIcon());
  const shareBtn = document.createElement("button");
  shareBtn.className = "copy-icon-btn";
  shareBtn.type = "button";
  shareBtn.title = "Diğer uygulamalarla paylaş";
  shareBtn.setAttribute("aria-label", "Yanıtı paylaş");
  shareBtn.appendChild(createShareIcon());
  const waBtn = document.createElement("button");
  waBtn.className = "copy-icon-btn";
  waBtn.type = "button";
  waBtn.title = "WhatsApp ile gönder";
  waBtn.setAttribute("aria-label", "Yanıtı WhatsApp ile gönder");
  waBtn.appendChild(createChatIcon());
  const dlBtn = document.createElement("button");
  dlBtn.className = "copy-icon-btn";
  dlBtn.type = "button";
  dlBtn.title = "Markdown olarak indir";
  dlBtn.setAttribute("aria-label", "Yanıtı Markdown dosyası olarak indir");
  dlBtn.appendChild(
    createSvgIcon((svg) => {
      const path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", "M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14");
      svg.appendChild(path);
    })
  );
  const insertBtn = document.createElement("button");
  insertBtn.className = "copy-icon-btn";
  insertBtn.type = "button";
  insertBtn.title = "Sayfadaki seçili kutuya yaz";
  insertBtn.setAttribute("aria-label", "Yanıtı sayfadaki seçili kutuya yaz");
  insertBtn.appendChild(createInsertIcon());
  insertBtn.hidden = true;
  const actions = document.createElement("span");
  actions.className = "msg-actions";
  actions.append(waBtn, shareBtn, dlBtn, insertBtn, copyBtn);
  footer.append(metaSpan, actions);

  card.append(statusSpan, warningsBox, body, footer);
  els.chatStream.appendChild(card);
  els.chatStream.scrollTop = els.chatStream.scrollHeight;

  return { card, statusSpan, warningsBox, body, footer, metaSpan, copyBtn, shareBtn, waBtn, dlBtn, insertBtn };
}

function appendRunWarnings(run, warnings) {
  if (!run?.ui?.warningsBox || !Array.isArray(warnings) || warnings.length === 0) return;
  if (!run.shownWarnings) run.shownWarnings = new Set();
  let added = false;
  for (const raw of warnings) {
    const text = String(raw || "").trim();
    if (!text || run.shownWarnings.has(text)) continue;
    run.shownWarnings.add(text);
    const item = document.createElement("div");
    item.className = "msg-warning-item";
    item.textContent = text;
    run.ui.warningsBox.appendChild(item);
    added = true;
  }
  if (added) {
    run.ui.warningsBox.hidden = false;
  }
}

function scheduleStreamRender() {
  if (state.rafPending || !state.running) return;
  state.rafPending = true;
  requestAnimationFrame(() => {
    state.rafPending = false;
    if (!state.running) return;
    renderMarkdown(state.running.ui.body, state.running.text, {
      linkContext: state.running.linkContext
    });
    els.chatStream.scrollTop = els.chatStream.scrollHeight;
  });
}

/** Video yanıtındaki zaman damgalarını düğmeye çevirir. Düğme videoyu o saniyeye götürür. */
function linkifyTimestamps(container, video) {
  if (!container || !video?.videoId) return;
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  const targets = [];
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node.parentElement?.closest("a, code, pre, button")) continue;
    if (/\d:\d\d/.test(node.nodeValue || "")) targets.push(node);
  }
  for (const node of targets) {
    const segments = splitTimestampSegments(node.nodeValue, video.duration);
    if (!segments.some((seg) => seg.seconds !== undefined)) continue;
    const frag = document.createDocumentFragment();
    for (const seg of segments) {
      if (seg.seconds === undefined) {
        frag.appendChild(document.createTextNode(seg.text));
        continue;
      }
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ts-link";
      btn.textContent = seg.text;
      btn.title = "Videoda bu ana git";
      btn.setAttribute("aria-label", `Videoda ${seg.text} anına git`);
      btn.addEventListener("click", () => seekVideoTo(video, seg.seconds));
      frag.appendChild(btn);
    }
    node.replaceWith(frag);
  }
}

/** Damganın ait olduğu sekmede hâlâ aynı video açıksa oraya geçer ve videoyu o saniyeye alır. */
async function seekVideoTo(video, seconds) {
  let tab = null;
  try {
    tab = await chrome.tabs.get(video.tabId);
  } catch {
    tab = null;
  }
  if (!tab || youtubeVideoIdFromUrl(tab.url) !== video.videoId) {
    showNotice("Bu damganın videosu artık açık değil. Videoyu yeniden açıp özeti tekrar isteyin.", { isError: true });
    return;
  }
  try {
    if (!tab.active) await chrome.tabs.update(tab.id, { active: true });
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: seekVideoInPage,
      args: [Math.max(0, Math.floor(Number(seconds) || 0))]
    });
    if (!result?.result) showNotice("Sayfada video bulunamadı.", { isError: true });
  } catch {
    showNotice("Videoya ulaşılamadı. Sayfayı yenileyip yeniden deneyin.", { isError: true });
  }
}

/** Yanıtı kaynak bilgisiyle Markdown dosyası olarak indirir. */
function downloadAnswerMarkdown(run, text) {
  const file = buildAnswerMarkdownFile({
    text,
    title: run.source?.title || run.shownPrompt || "",
    url: run.source?.url || "",
    modelLabel: run.modelLabel || ""
  });
  const href = URL.createObjectURL(new Blob([file.content], { type: "text/markdown;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = href;
  link.download = file.filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

/** Sessiz (karta kendi yazan) çalışmayı iptal eder. Böyle bir çalışma yoksa false döner. */
function cancelQuietRun() {
  const quiet = state.running?.quiet;
  if (!quiet) return false;
  state.running = null;
  if (state.subtitleJob) state.subtitleJob.cancelled = true;
  quiet.settle({ ok: false, cancelled: true });
  return true;
}

function finishRunningWithError(message) {
  if (!state.running) return;
  if (cancelQuietRun()) return;
  const run = state.running;
  state.running = null;
  setRunningUi(false);
  run.ui.card.classList.add("is-error");
  run.ui.statusSpan.textContent = "Hata";
  if (!run.text) {
    run.ui.body.textContent = message;
  } else {
    renderMarkdown(run.ui.body, run.text, { linkContext: run.linkContext });
    showNotice(message);
  }
}

function reportCopyOutcome(button, ok) {
  const tip = button.nextElementSibling;
  clearTimeout(cardCopyTimers.get(button));
  button.removeAttribute("data-copied");
  button.removeAttribute("data-failed");

  let message = ok ? "Kopyalandı" : "Kopyalanamadı";
  if (message === lastCopyAnnouncement) {
    message += "\u00A0";
  }
  lastCopyAnnouncement = message;

  const iconEl = button.querySelector(".copy-btn-icon");
  if (iconEl) {
    iconEl.replaceChildren(ok ? createCheckIcon() : createCopyIcon());
  }
  if (tip) {
    tip.textContent = "";
  }
  void button.offsetWidth;
  button.setAttribute(ok ? "data-copied" : "data-failed", "");
  if (tip) {
    requestAnimationFrame(() => {
      tip.textContent = message;
    });
  }
  cardCopyTimers.set(
    button,
    setTimeout(() => {
      button.removeAttribute("data-copied");
      button.removeAttribute("data-failed");
      if (iconEl) iconEl.replaceChildren(createCopyIcon());
      if (tip) tip.textContent = "";
    }, COPY_FEEDBACK_TIMEOUT_MS)
  );
}

async function performCardCopy(button, targetEl) {
  if (!button || !targetEl) return;
  const text = extractCopyTargetText(targetEl);
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    reportCopyOutcome(button, true);
  } catch {
    reportCopyOutcome(button, false);
  }
}

function createCopyControlRow(labelText, targetId, buttonText = "Kopyala") {
  const wrap = document.createElement("div");
  wrap.className = "copy-wrap";

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "copy-card-btn";
  btn.setAttribute("command", "--copy");
  btn.setAttribute("commandfor", targetId);
  btn.setAttribute("aria-label", labelText);

  const iconSpan = document.createElement("span");
  iconSpan.className = "copy-btn-icon";
  iconSpan.setAttribute("aria-hidden", "true");
  iconSpan.appendChild(createCopyIcon());

  const textSpan = document.createElement("span");
  textSpan.textContent = buttonText;

  btn.append(iconSpan, textSpan);

  const tip = document.createElement("span");
  tip.className = "copy-tip";
  tip.setAttribute("role", "status");

  wrap.append(btn, tip);
  return wrap;
}

function appendWarningsBox(parent, warnings, danger = false) {
  if (!Array.isArray(warnings) || warnings.length === 0) return;
  const box = document.createElement("div");
  box.className = "struct-warnings";
  for (const text of warnings) {
    const row = document.createElement("div");
    row.className = danger ? "struct-warning-item is-danger" : "struct-warning-item";
    row.textContent = String(text);
    box.appendChild(row);
  }
  parent.appendChild(box);
}

function appendKvRow(listEl, keyLabel, valueText, hrefUrl = "") {
  const row = document.createElement("div");
  row.className = "struct-kv-row";

  const keyEl = document.createElement("span");
  keyEl.className = "struct-kv-key";
  keyEl.textContent = keyLabel;

  const valEl = document.createElement("span");
  valEl.className = "struct-kv-val";
  if (hrefUrl && isSupportedWebUrl(hrefUrl)) {
    const a = document.createElement("a");
    a.className = "struct-link";
    a.href = hrefUrl;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = valueText || hrefUrl;
    valEl.appendChild(a);
  } else {
    valEl.textContent = valueText;
  }

  row.append(keyEl, valEl);
  listEl.appendChild(row);
}

function appendCopyableBlock(cardEl, captionText, copyAriaLabel, contentText) {
  cardCopySeq += 1;
  const codeId = `struct-copy-target-${cardCopySeq}`;

  const head = document.createElement("div");
  head.className = "struct-code-head";
  const cap = document.createElement("span");
  cap.textContent = captionText;
  head.append(cap, createCopyControlRow(copyAriaLabel, codeId));

  const pre = document.createElement("pre");
  pre.className = "struct-code-block";
  const code = document.createElement("code");
  code.id = codeId;
  code.textContent = contentText;
  pre.appendChild(code);

  cardEl.append(head, pre);
}

/** Açılır özet kutusu: içerik biçimli okunur, kopyalar Markdown ve WhatsApp biçiminde alınır. */
// Model çıktısı olduğu için bağlantılar yalnız kaynak sayfadaki adreslere açılır. Bağlam yoksa hiçbiri açılmaz (8 Ara 2026).
function appendSummaryDisclosure(cardEl, captionText, markdownText, linkContext = null) {
  const md = String(markdownText || "");
  if (!md.trim()) return;

  const details = document.createElement("details");
  details.className = "struct-summary";
  const summary = document.createElement("summary");
  summary.className = "struct-summary-head";
  summary.textContent = captionText;
  const body = document.createElement("div");
  body.className = "msg-body struct-summary-body";
  renderMarkdown(body, md, { linkContext: linkContext || { allowedOriginPaths: [], allowedFullUrls: [] } });
  details.append(summary, body);

  cardEl.appendChild(details);
  appendSummaryCopyActions(cardEl, captionText, md);
}

/** Markdown ve WhatsApp biçiminde iki kopyalama düğmesi ekler. */
function appendSummaryCopyActions(cardEl, captionText, markdownText) {
  const md = String(markdownText || "");
  if (!md.trim()) return;
  cardCopySeq += 1;
  const mdId = `struct-copy-target-${cardCopySeq}`;
  cardCopySeq += 1;
  const waId = `struct-copy-target-${cardCopySeq}`;
  const mdSource = document.createElement("textarea");
  mdSource.id = mdId;
  mdSource.hidden = true;
  mdSource.readOnly = true;
  mdSource.value = md;
  const waSource = document.createElement("textarea");
  waSource.id = waId;
  waSource.hidden = true;
  waSource.readOnly = true;
  waSource.value = markdownToShareText(md);

  const actions = document.createElement("div");
  actions.className = "struct-summary-actions";
  actions.append(
    createCopyControlRow(`${captionText}: Markdown olarak kopyala`, mdId, "Markdown"),
    createCopyControlRow(`${captionText}: WhatsApp biçiminde kopyala`, waId, "WhatsApp"),
    mdSource,
    waSource
  );
  cardEl.appendChild(actions);
}

function appendWritingCheckBox(cardEl, writingCheck) {
  const wc = writingCheck || {};
  const wcBox = document.createElement("div");
  wcBox.className = wc.hasViolations ? "writing-check-box is-violation" : "writing-check-box";

  const wcHead = document.createElement("div");
  wcHead.className = "writing-check-head";
  const wcTitle = document.createElement("span");
  wcTitle.className = "writing-check-title";
  wcTitle.textContent = "Yazım ölçümü";

  const wcBadge = document.createElement("span");
  if (wc.available && !wc.hasViolations) {
    wcBadge.className = "struct-badge badge-ok";
    wcBadge.textContent = "Temiz";
  } else if (wc.available && wc.hasViolations) {
    wcBadge.className = "struct-badge badge-warn";
    wcBadge.textContent = "Kural İhlali";
  } else {
    wcBadge.className = "struct-badge badge-warn";
    wcBadge.textContent = "Ölçülemedi";
  }
  wcHead.append(wcTitle, wcBadge);
  wcBox.appendChild(wcHead);

  if (wc.available && wc.output) {
    const wcPre = document.createElement("pre");
    wcPre.className = "struct-code-block";
    wcPre.textContent = String(wc.output);
    wcBox.appendChild(wcPre);
  } else if (wc.warning) {
    const wcWarn = document.createElement("div");
    wcWarn.className = "struct-warning-item";
    wcWarn.textContent = String(wc.warning);
    wcBox.appendChild(wcWarn);
  }

  cardEl.appendChild(wcBox);
}

function renderStructuredCard(container, msg, { linkContext = null } = {}) {
  const cardEl = document.createElement("div");
  cardEl.className = "struct-card";

  const taskTitles = {
    bulten: "Bülten Kaynak Kartı",
    mevzuat: "Mevzuat Kontrolü",
    firsat: "Fırsat Taslağı (TSV)",
    gonderi: `Gönderi Taslağı — ${msg.platformLabel || GONDERI_PLATFORM_LABELS[msg.platform] || "LinkedIn"}`,
    sartname: "Şartname Kontrol Listesi",
    yanit: "Yanıt Taslağı",
    gelen: "Okunmamış E-postalar",
    takvim: "Takvime Ekle"
  };
  const header = document.createElement("div");
  header.className = "struct-header";
  const titleEl = document.createElement("h3");
  titleEl.className = "struct-title";
  titleEl.textContent =
    msg.task === "gelen" && msg.kaynak === "whatsapp"
      ? "Okunmamış WhatsApp Sohbetleri"
      : taskTitles[msg.task] || "Yapılandırılmış Çıktı";

  const badge = document.createElement("span");
  if (!msg.valid) {
    badge.className = "struct-badge badge-danger";
    badge.textContent = "Şema Geçmedi (Ham Çıktı)";
  } else if (msg.task === "bulten") {
    badge.className = msg.isSecondarySource ? "struct-badge badge-warn" : "struct-badge badge-ok";
    badge.textContent = msg.isSecondarySource ? "İkincil Kaynak" : "Birincil Kaynak";
  } else if (msg.task === "mevzuat") {
    if (msg.sourceThin) {
      badge.className = "struct-badge badge-warn";
      badge.textContent = "Mevzuat Metni Okunamadı";
    } else if (!msg.isPrimarySource) {
      badge.className = "struct-badge badge-danger";
      badge.textContent = "İkincil Kaynak — Hüküm Kurma";
    } else if (msg.hasQuoteMismatch) {
      badge.className = "struct-badge badge-danger";
      badge.textContent = "Alıntı Uyumsuzluğu";
    } else {
      badge.className = "struct-badge badge-ok";
      badge.textContent = "Birincil Metin Doğrulandı";
    }
  } else if (msg.task === "sartname") {
    const total = (msg.kalemler || []).length;
    if (msg.sourceThin) {
      badge.className = "struct-badge badge-warn";
      badge.textContent = "Belge Metni Kısa";
    } else if (msg.hasQuoteMismatch) {
      badge.className = "struct-badge badge-danger";
      badge.textContent = `${msg.mismatchCount || 0} / ${total} Alıntı Eşleşmedi`;
    } else {
      badge.className = "struct-badge badge-ok";
      badge.textContent = `${total} Kalem Doğrulandı`;
    }
  } else if (msg.task === "takvim") {
    const count = (msg.etkinlikler || []).length;
    const pending = Number(msg.kontrolBekleyen || 0);
    badge.className = count === 0 || pending > 0 ? "struct-badge badge-warn" : "struct-badge badge-ok";
    badge.textContent =
      count === 0 ? "Etkinlik Bulunamadı" : pending > 0 ? `${pending} / ${count} Kontrol Et` : `${count} Etkinlik Hazır`;
  } else if (msg.task === "gelen") {
    const waiting = Number(msg.yanitBekleyen || 0);
    badge.className = waiting > 0 ? "struct-badge badge-warn" : "struct-badge badge-ok";
    badge.textContent =
      waiting > 0
        ? `${waiting} Yanıt Bekliyor${msg.acil > 0 ? ` · ${msg.acil} Acil` : ""}`
        : `${formatNumber(msg.listelenen || 0)} ${msg.kaynak === "whatsapp" ? "Sohbet" : "E-posta"}`;
  } else if (msg.task === "yanit") {
    const pending = (msg.teyitGerekenler || []).length + (msg.ungroundedNumbers || []).length;
    badge.className = pending > 0 ? "struct-badge badge-warn" : "struct-badge badge-ok";
    badge.textContent = pending > 0 ? "Göndermeden Önce Kontrol Et" : "Taslak Hazır";
  } else if (msg.task === "gonderi") {
    const countLabel = `${formatNumber(msg.charCount || 0)} / ${formatNumber(msg.maxChars || 0)} kr`;
    if (msg.exceedsLimit) {
      badge.className = "struct-badge badge-warn";
      badge.textContent = `${countLabel} · Sınır Aşıldı`;
    } else {
      badge.className = "struct-badge badge-ok";
      badge.textContent = countLabel;
    }
  } else {
    badge.className = "struct-badge badge-ok";
    badge.textContent = "Onay Boş · Tek Satır TSV";
  }
  header.append(titleEl, badge);
  cardEl.appendChild(header);

  if (!msg.valid) {
    appendWarningsBox(cardEl, msg.warnings || [], false);
    appendWarningsBox(cardEl, msg.validationErrors || ["Model çıktısı şemayı karşılamadı."], true);
    if (msg.rawText) {
      appendCopyableBlock(cardEl, "Ham model yanıtı", "Ham yanıtı kopyala", String(msg.rawText));
    }
    container.replaceChildren(cardEl);
    return;
  }

  if (msg.task === "bulten") {
    const c = msg.card || {};
    const primaryUrl = String(msg.primarySourceUrl || "").trim();
    const primaryUrlVerified =
      !primaryUrl ||
      (msg.primarySourceUrlVerified !== false && isUrlAllowedForClick(primaryUrl, linkContext));
    const bultenWarnings = [
      BULTEN_VERIFICATION_REMINDER,
      ...(Array.isArray(msg.warnings) ? msg.warnings : [])
    ];
    if (
      primaryUrl &&
      !primaryUrlVerified &&
      !bultenWarnings.some((w) => String(w).includes("primary_source_url"))
    ) {
      bultenWarnings.push(
        "Doğrulanmamış birincil bağlantı: primary_source_url sayfa metninde veya bağlantılar listesinde bulunamadı."
      );
    }
    appendWarningsBox(cardEl, bultenWarnings, false);

    const kv = document.createElement("div");
    kv.className = "struct-kv-list";
    appendKvRow(kv, "Başlık", String(c.title || ""));
    appendKvRow(kv, "Yayın Tarihi", formatBultenPublishedDate(c));
    appendKvRow(kv, "Yayıncı", String(c.publisher || ""));
    appendKvRow(kv, "Kaynak Türü", String(c.source_type || ""));
    if (msg.isSecondarySource) {
      if (primaryUrl && primaryUrlVerified) {
        appendKvRow(kv, "Birincil Bağlantı", primaryUrl, primaryUrl);
      } else if (primaryUrl) {
        appendKvRow(kv, "Birincil Bağlantı", formatUnverifiedLinkText(primaryUrl), "");
      } else {
        appendKvRow(kv, "Birincil Bağlantı", "Sayfada bulunamadı", "");
      }
    }
    appendKvRow(kv, "Ana İddia", String(c.main_claim || ""));
    cardEl.appendChild(kv);

    appendCopyableBlock(
      cardEl,
      "issue.json stories[] JSON",
      "Bülten kartı JSON kopyala",
      String(msg.clipboardText || "")
    );
  } else if (msg.task === "mevzuat") {
    const dangerBanner =
      !msg.isPrimarySource || Boolean(msg.hasQuoteMismatch) || Boolean(msg.sourceThin);
    appendWarningsBox(cardEl, msg.warnings || [], dangerBanner);

    if (msg.mevzuatAdi) {
      const kv = document.createElement("div");
      kv.className = "struct-kv-list";
      appendKvRow(kv, "Mevzuat", String(msg.mevzuatAdi));
      appendKvRow(kv, "Alan Adı", String(msg.domain || "bilinmiyor"));
      cardEl.appendChild(kv);
    }

    const qList = document.createElement("div");
    qList.className = "struct-quote-list";
    for (const item of msg.maddeler || []) {
      const matchScope =
        item.matchScope ||
        (item.verbatimMatch ? (msg.isPrimarySource ? "primary" : "secondary") : "none");
      const statusLabel =
        item.statusLabel ||
        (matchScope === "primary"
          ? "DOĞRULANDI"
          : matchScope === "secondary"
            ? "SAYFAYLA EŞLEŞTİ (ikincil)"
            : "BİREBİR EŞLEŞMEDİ");

      const box = document.createElement("div");
      box.className =
        msg.sourceThin && matchScope === "primary"
          ? "struct-quote-item is-secondary"
          : matchScope === "primary"
          ? "struct-quote-item"
          : matchScope === "secondary"
            ? "struct-quote-item is-secondary"
            : "struct-quote-item is-mismatch";

      const qHead = document.createElement("div");
      qHead.className = "struct-quote-head";
      const label = document.createElement("span");
      label.textContent = item.baslik ? `${item.madde_no} — ${item.baslik}` : item.madde_no;

      const status = document.createElement("span");
      status.className =
        msg.sourceThin && matchScope === "primary"
          ? "struct-badge badge-warn"
          : matchScope === "primary"
          ? "struct-badge badge-ok"
          : matchScope === "secondary"
            ? "struct-badge badge-warn"
            : "struct-badge badge-danger";
      status.textContent = statusLabel;
      qHead.append(label, status);

      const quoteEl = document.createElement("blockquote");
      quoteEl.className = "struct-quote-body";
      quoteEl.textContent = String(item.birebir_alinti || "");

      box.append(qHead, quoteEl);
      if (item.not) {
        const noteEl = document.createElement("div");
        noteEl.className = "struct-quote-note";
        noteEl.textContent = String(item.not);
        box.appendChild(noteEl);
      }
      qList.appendChild(box);
    }
    cardEl.appendChild(qList);
    appendCopyableBlock(
      cardEl,
      "Doğrulanmış alıntı özeti",
      "Mevzuat kontrolü özetini kopyala",
      String(msg.clipboardText || "")
    );
  } else if (msg.task === "firsat") {
    appendWarningsBox(cardEl, msg.warnings || [], false);
    const ext = msg.extracted || {};
    const kv = document.createElement("div");
    kv.className = "struct-kv-list";
    appendKvRow(kv, "Kurum", String(ext.kurum || ""));
    appendKvRow(
      kv,
      "Son Başvuru",
      ext.son_basvuru_tarihi_ham || ext.son_basvuru_tarihi || "Belirtilmemiş (boş bırakıldı)"
    );
    appendKvRow(kv, "Kapsam", String(ext.kapsam || ""));
    appendKvRow(
      kv,
      "Belgeler",
      Array.isArray(ext.istenen_belgeler) && ext.istenen_belgeler.length > 0
        ? ext.istenen_belgeler.join(", ")
        : "Belirtilmemiş"
    );
    appendKvRow(
      kv,
      "Sütunlar",
      `${(msg.columns || []).length} sütun (YZO İşler Sheet sırası A–AD; Onay, Kimlik ve İmza boş)`
    );
    cardEl.appendChild(kv);

    appendCopyableBlock(
      cardEl,
      "Tek satır TSV (panoya hazır)",
      "Fırsat TSV satırını kopyala",
      String(msg.clipboardText || "")
    );
  } else if (msg.task === "sartname") {
    appendWarningsBox(cardEl, msg.warnings || [], Boolean(msg.hasQuoteMismatch || msg.sourceThin));
    if (msg.belgeAdi) {
      const kv = document.createElement("div");
      kv.className = "struct-kv-list";
      appendKvRow(kv, "Belge", String(msg.belgeAdi));
      cardEl.appendChild(kv);
    }
    const qList = document.createElement("div");
    qList.className = "struct-quote-list";
    for (const item of msg.kalemler || []) {
      const box = document.createElement("div");
      box.className = item.verbatimMatch ? "struct-quote-item" : "struct-quote-item is-mismatch";
      const qHead = document.createElement("div");
      qHead.className = "struct-quote-head";
      const label = document.createElement("span");
      label.textContent = `${item.kategoriLabel || "Diğer"} — ${item.baslik || ""}`;
      const status = document.createElement("span");
      status.className = item.verbatimMatch ? "struct-badge badge-ok" : "struct-badge badge-danger";
      status.textContent = String(item.statusLabel || "");
      qHead.append(label, status);
      box.appendChild(qHead);
      if (item.aciklama) {
        const noteEl = document.createElement("div");
        noteEl.className = "struct-quote-note";
        noteEl.textContent = String(item.aciklama);
        box.appendChild(noteEl);
      }
      const quoteEl = document.createElement("blockquote");
      quoteEl.className = "struct-quote-body";
      quoteEl.textContent = String(item.birebir_alinti || "");
      box.appendChild(quoteEl);
      qList.appendChild(box);
    }
    cardEl.appendChild(qList);
    appendSummaryDisclosure(cardEl, "Kontrol listesi", String(msg.clipboardText || ""), linkContext);
  } else if (msg.task === "takvim") {
    appendWarningsBox(cardEl, msg.warnings || [], false);
    const list = document.createElement("div");
    list.className = "struct-quote-list";
    for (const ev of msg.etkinlikler || []) {
      const box = document.createElement("div");
      box.className = "struct-quote-item";
      const head = document.createElement("div");
      head.className = "struct-quote-head";
      const title = document.createElement("span");
      title.textContent = String(ev.baslik || "");
      const tools = document.createElement("span");
      tools.className = "event-tools";
      const status = document.createElement("span");
      status.className = ev.verified ? "event-status is-ok" : "event-status is-warn";
      status.setAttribute("role", "img");
      const statusText =
        String(ev.statusLabel || "").toLocaleLowerCase("tr-TR").replace(/^./u, (c) => c.toLocaleUpperCase("tr-TR"));
      status.setAttribute("aria-label", statusText);
      status.title = statusText;
      status.textContent = ev.verified ? "✓" : "!";
      tools.appendChild(status);
      const formUrl = String(ev.takvimUrl || "");
      if (formUrl.startsWith(`${CALENDAR_FORM_PREFIX}?`)) {
        const open = document.createElement("a");
        open.className = "event-add-btn";
        open.href = formUrl;
        open.target = "_blank";
        open.rel = "noopener noreferrer";
        open.title = "Takvimde aç";
        open.setAttribute("aria-label", `${ev.baslik || "Etkinlik"}: takvimde aç`);
        open.appendChild(createTaskIcon("takvim", "event-add-icon"));
        tools.appendChild(open);
      }
      head.append(title, tools);
      box.appendChild(head);
      const kv = document.createElement("div");
      kv.className = "struct-kv-list";
      appendKvRow(kv, "Zaman", String(ev.zamanMetni || ""));
      if (ev.yer) appendKvRow(kv, "Yer", String(ev.yer));
      if (ev.aciklama) appendKvRow(kv, "Not", String(ev.aciklama));
      box.appendChild(kv);
      if (ev.tarih_alinti) {
        const quoteEl = document.createElement("blockquote");
        quoteEl.className = "struct-quote-body";
        quoteEl.textContent = String(ev.tarih_alinti);
        box.appendChild(quoteEl);
      }
      for (const check of ev.kontroller || []) {
        const note = document.createElement("div");
        note.className = "struct-quote-note";
        note.textContent = `Kontrol et: ${check}`;
        box.appendChild(note);
      }
      list.appendChild(box);
    }
    cardEl.appendChild(list);
  } else if (msg.task === "gelen") {
    appendWarningsBox(cardEl, msg.warnings || [], false);
    const kv = document.createElement("div");
    kv.className = "struct-kv-list";
    appendKvRow(
      kv,
      "Okunmamış",
      msg.kaynak === "whatsapp"
        ? `${formatNumber(msg.listelenen || 0)} sohbet`
        : `En yeni ${formatNumber(msg.listelenen || 0)} e-posta (toplam ${formatNumber(msg.toplamOkunmamis || 0)})`
    );
    if (msg.genel) appendKvRow(kv, "Öncelik", String(msg.genel));
    cardEl.appendChild(kv);
    for (const grup of msg.gruplar || []) {
      const groupHead = document.createElement("div");
      groupHead.className = "struct-group-head";
      groupHead.textContent = `${grup.etiket || ""} (${(grup.kalemler || []).length})`;
      cardEl.appendChild(groupHead);
      const list = document.createElement("div");
      list.className = "struct-quote-list";
      for (const item of grup.kalemler || []) {
        const flagged = (item.ungroundedNumbers || []).length > 0;
        const box = document.createElement("div");
        box.className = flagged ? "struct-quote-item is-mismatch" : "struct-quote-item";
        const head = document.createElement("div");
        head.className = "struct-quote-head";
        const sender = document.createElement("span");
        sender.textContent = String(item.gonderen || "").replace(/\s*<[^>]*>\s*$/, "") || "Bilinmeyen gönderen";
        sender.title = String(item.gonderen || "");
        const when = document.createElement("span");
        when.className = "struct-mail-date";
        when.textContent = String(item.tarih || "");
        // Yazısız etiket: yeşilden kırmızıya önem ve yanıt gereği.
        const waitsReply = grup.kategori === "yanit_bekliyor";
        const level =
          waitsReply && item.oncelik === "yuksek"
            ? 4
            : waitsReply || item.oncelik === "yuksek"
              ? 3
              : item.oncelik === "dusuk" || grup.kategori === "tanitim"
                ? 1
                : 2;
        const tag = document.createElement("span");
        tag.className = `mail-tag level-${level}`;
        tag.setAttribute("role", "img");
        const tagText = `${grup.etiket || ""}, öncelik ${String(item.oncelikEtiket || "Normal").toLocaleLowerCase("tr-TR")}`;
        tag.setAttribute("aria-label", tagText);
        tag.title = tagText;
        const who = document.createElement("span");
        who.className = "mail-who";
        who.append(tag, sender);
        head.replaceChildren(who, when);
        const subject = document.createElement("div");
        subject.className = "struct-mail-subject";
        const href = msg.kaynak === "whatsapp" ? "" : lastGmailLinks[item.no];
        if (typeof href === "string" && href.startsWith(`${GMAIL_ORIGIN}/`)) {
          const a = document.createElement("a");
          a.className = "struct-link";
          a.href = href;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          a.textContent = String(item.konu || "");
          subject.appendChild(a);
        } else {
          subject.textContent = String(item.konu || "");
        }
        box.append(head, subject);
        if (item.ozet) {
          const note = document.createElement("div");
          note.className = "struct-quote-note";
          note.textContent = flagged
            ? `${item.ozet} (İletide geçmeyen sayı: ${item.ungroundedNumbers.join(", ")})`
            : String(item.ozet);
          box.appendChild(note);
        }
        list.appendChild(box);
      }
      cardEl.appendChild(list);
    }
    appendSummaryDisclosure(cardEl, "Özet", String(msg.clipboardText || ""), linkContext);
  } else if (msg.task === "yanit") {
    appendWarningsBox(cardEl, msg.warnings || [], (msg.ungroundedNumbers || []).length > 0);
    if (msg.konuOzeti) {
      const kv = document.createElement("div");
      kv.className = "struct-kv-list";
      appendKvRow(kv, "Konu", String(msg.konuOzeti));
      cardEl.appendChild(kv);
    }
    appendCopyableBlock(
      cardEl,
      `Yanıt taslağı (${formatNumber(msg.charCount || 0)} kr)`,
      "Yanıt taslağını panoya kopyala",
      String(msg.draft || msg.clipboardText || "")
    );
    if ((msg.teyitGerekenler || []).length > 0) {
      appendWarningsBox(
        cardEl,
        msg.teyitGerekenler.map((t) => `Teyit et: ${t}`),
        false
      );
    }
    appendWritingCheckBox(cardEl, msg.writingCheck);
  } else if (msg.task === "gonderi") {
    appendWarningsBox(cardEl, msg.warnings || [], false);

    const platformLabel =
      msg.platformLabel || GONDERI_PLATFORM_LABELS[msg.platform] || "Gönderi";
    appendCopyableBlock(
      cardEl,
      `${platformLabel} taslağı (${formatNumber(msg.charCount || 0)} / ${formatNumber(msg.maxChars || 0)} kr)`,
      "Gönderi taslağını panoya kopyala",
      String(msg.draft || msg.clipboardText || "")
    );

    appendWritingCheckBox(cardEl, msg.writingCheck);
  }

  container.replaceChildren(cardEl);
}

function handleHostMessage(msg) {
  if (!msg || typeof msg !== "object") return;

  if (msg.type === "pong") {
    state.connected = true;
    setBridgeStatus("ok", "Bağlı");
    showNotice("");
    return;
  }

  if (msg.type === "catalog") {
    if (msg.error) {
      showNotice(`Katalog uyarısı: ${msg.error}`);
    }
    populateCatalog(msg.models || []);
    return;
  }

  if (msg.type === "pdf_chunk") {
    const pending = state.pendingPdf;
    if (!pending || msg.requestId !== pending.requestId) return;
    if (!pending.chunks) pending.chunks = [];
    pending.chunks[Number(msg.index) || 0] = String(msg.text || "");
    return;
  }

  if (msg.type === "pdf_result") {
    const pending = state.pendingPdf;
    if (!pending || msg.requestId !== pending.requestId) {
      return;
    }
    clearTimeout(pending.timerId);
    state.pendingPdf = null;
    syncToolbarBusyState();

    if (msg.ok && msg.chunked) {
      // Uzun PDF metni parçalı gelir (25 Kas 2026). Eksik parça varsa metin kullanılmaz.
      const joined = assemblePdfChunks(pending.chunks, msg.chunkCount, msg.textChars);
      if (joined === null) {
        const errMsg = "PDF metni eksik aktarıldı, yeniden deneyin.";
        showNotice(errMsg, { isError: true });
        pending.reject(new Error(errMsg));
        return;
      }
      msg.text = joined;
    }

    if (!msg.ok) {
      const errMsg = formatPdfErrorMessage(msg.code, msg.message);
      showNotice(errMsg, { isError: true });
      pending.reject(new Error(errMsg));
      return;
    }

    const pdfItem = upsertContextItem(
      {
        id: crypto.randomUUID(),
        kind: "pdf",
        title: msg.title || "PDF Belgesi",
        url: msg.url || "",
        rawTabUrl: pending.rawTabUrl || msg.url || "",
        text: msg.text || ""
      },
      (item) => item.kind === "pdf" && (item.url === msg.url || item.rawTabUrl === pending.rawTabUrl)
    );
    if (msg.truncated) {
      showNotice(
        `PDF metni sınırı aştığı için kırpıldı (${formatNumber(msg.text.length)} / ${formatNumber(msg.originalChars)} kr).`
      );
    } else {
      showNotice("");
    }
    pending.resolve({ item: pdfItem, result: msg });
    return;
  }

  if (msg.type === "error" && !msg.requestId) {
    showNotice(msg.message || "Köprü hatası.", { isError: true });
    return;
  }

  const run = state.running;
  if (!run || msg.requestId !== run.requestId) {
    return;
  }

  // Sessiz çalışma (altyazı parçası) sohbet akışına yazmaz, sonucu bekleyen işe teslim eder.
  if (run.quiet) {
    if (msg.type === "structured") {
      run.quiet.result = msg;
    } else if (msg.type === "delta") {
      run.text += msg.text || "";
    } else if (msg.type === "final") {
      run.text = String(msg.text || "");
    } else if (msg.type === "error") {
      state.running = null;
      run.quiet.settle({ ok: false, error: String(msg.message || "Köprü hatası.") });
    } else if (msg.type === "done") {
      state.running = null;
      run.quiet.settle({
        ok: true,
        result: run.quiet.result,
        text: run.text || "",
        durationSeconds: Number(msg.durationSeconds) || 0
      });
    }
    return;
  }

  if (msg.type === "warning") {
    appendRunWarnings(run, [msg.message]);
    return;
  }

  if (msg.type === "meta") {
    const notices = [];
    if (msg.injectionSuspected) {
      appendRunWarnings(run, [INJECTION_WARNING_TEXT]);
      notices.push(INJECTION_WARNING_TEXT);
    }
    if (Number(msg.redactedSecrets) > 0) {
      notices.push(`Sayfadaki ${formatNumber(msg.redactedSecrets)} gizli değer (anahtar ya da kart numarası) modele gönderilmeden maskelendi.`);
    }
    if (msg.truncated) {
      notices.push(
        `Bağlam sınırı aşıldığı için kırpıldı (${formatNumber(msg.sentChars)} / ${formatNumber(msg.originalChars)} kr).`
      );
    }
    if (notices.length > 0) {
      showNotice(notices.join(" "));
    }
    return;
  }

  if (msg.type === "status") {
    if (msg.status === "thinking") {
      run.ui.statusSpan.textContent = "Düşünüyor…";
    } else if (msg.status) {
      run.ui.statusSpan.textContent = msg.status;
    }
    return;
  }

  if (msg.type === "delta") {
    run.ui.statusSpan.hidden = true;
    run.text += msg.text || "";
    scheduleStreamRender();
    return;
  }

  if (msg.type === "final") {
    run.ui.statusSpan.hidden = true;
    run.text = String(msg.text || "");
    renderMarkdown(run.ui.body, run.text || "_Yanıt boş döndü._", {
      linkContext: run.linkContext
    });
    if (Array.isArray(msg.warnings) && msg.warnings.length > 0) {
      appendRunWarnings(run, msg.warnings);
      showNotice(msg.warnings.join(" "));
    }
    els.chatStream.scrollTop = els.chatStream.scrollHeight;
    return;
  }

  if (msg.type === "structured") {
    run.ui.statusSpan.hidden = true;
    run.structuredRendered = true;
    run.structuredValid = Boolean(msg.valid);
    run.clipboardText = String(msg.clipboardText || msg.rawText || "");
    renderStructuredCard(run.ui.body, msg, { linkContext: run.linkContext });
    els.chatStream.scrollTop = els.chatStream.scrollHeight;
    return;
  }

  if (msg.type === "error") {
    finishRunningWithError(msg.message || "Bilinmeyen köprü hatası.");
    return;
  }

  if (msg.type === "done") {
    run.ui.statusSpan.hidden = true;
    if (!run.structuredRendered) {
      renderMarkdown(run.ui.body, run.text || "_Yanıt boş döndü._", {
        linkContext: run.linkContext
      });
    }

    if (run.video && !run.structuredRendered) linkifyTimestamps(run.ui.body, run.video);

    state.forceNewSession = false;
    state.lastRunPageModel = run.model;
    if (typeof msg.conversationId === "string" && msg.conversationId) {
      state.conversationId = msg.conversationId;
    }
    if (run.image) {
      // Görsel yanıtı sayfa konuşmasında yoktur. Takip sorusu aynı görselle ve önceki turlarla sorulur.
      state.forceNewSession = true;
      state.conversationId = null;
      const answer = String(run.text || "").trim();
      if (answer && run.imagePayload) {
        const turn = { q: run.imageQuestion || "", a: answer };
        if (run.imageFollowUp && state.imageThread && state.imageThread.image === run.imagePayload) {
          state.imageThread.turns = [...state.imageThread.turns, turn].slice(-IMAGE_THREAD_MAX_TURNS);
        } else {
          state.imageThread = { image: run.imagePayload, model: run.model, turns: [turn] };
        }
      }
    }

    const metaParts = [];
    if (run.modelLabel) metaParts.push(run.modelLabel);
    if (typeof msg.durationSeconds === "number") metaParts.push(`${msg.durationSeconds.toFixed(1)} sn`);
    if (msg.usage?.output_tokens !== undefined) {
      metaParts.push(`${formatNumber(msg.usage.output_tokens)} token`);
    }
    run.ui.metaSpan.textContent = metaParts.join(" · ");
    run.ui.footer.hidden = false;

    const finalText = run.structuredRendered ? run.clipboardText || "" : run.text;
    let copyResetTimer = null;
    if (run.ui.waBtn) {
      run.ui.waBtn.hidden = !finalText;
      run.ui.waBtn.addEventListener("click", async () => {
        if (!finalText) return;
        await openWhatsAppShare(finalText);
      });
    }
    if (run.ui.shareBtn) {
      run.ui.shareBtn.hidden = !finalText;
      run.ui.shareBtn.addEventListener("click", async () => {
        if (!finalText) return;
        await shareAnswerText(finalText);
      });
    }
    if (run.ui.dlBtn) {
      run.ui.dlBtn.hidden = !finalText;
      run.ui.dlBtn.addEventListener("click", () => {
        if (!finalText) return;
        try {
          downloadAnswerMarkdown(run, finalText);
        } catch {
          showNotice("Dosya indirilemedi.", { isError: true });
        }
      });
    }
    if (run.ui.insertBtn) {
      run.ui.insertBtn.hidden = !finalText;
      run.ui.insertBtn.addEventListener("click", () => {
        if (finalText) insertAnswerIntoPage(finalText);
      });
    }
    run.ui.copyBtn.addEventListener("click", async () => {
      if (!finalText) return;
      try {
        await navigator.clipboard.writeText(finalText);
        if (copyResetTimer) clearTimeout(copyResetTimer);
        run.ui.copyBtn.classList.add("is-copied");
        run.ui.copyBtn.title = "Kopyalandı";
        run.ui.copyBtn.replaceChildren(createCheckIcon());
        copyResetTimer = setTimeout(() => {
          run.ui.copyBtn.classList.remove("is-copied");
          run.ui.copyBtn.title = "Kopyala";
          run.ui.copyBtn.replaceChildren(createCopyIcon());
        }, 1200);
      } catch {
        showNotice("Panoya kopyalanamadı.", { isError: true });
      }
    });

    if (
      run.structuredRendered &&
      run.structuredValid &&
      (run.task === "bulten" || run.task === "firsat") &&
      finalText
    ) {
      navigator.clipboard?.writeText(finalText).catch(() => {});
    }

    if (Array.isArray(msg.securityNotices) && msg.securityNotices.length > 0) {
      showNotice(`Güvenlik kapısı bazı araç denemelerini engelledi: ${msg.securityNotices.join(", ")}`);
    }

    state.running = null;
    setRunningUi(false);
    els.chatStream.scrollTop = els.chatStream.scrollHeight;
  }
}

async function fetchActiveTabPdf() {
  if (isToolbarBusy()) return null;
  if (!state.port) {
    connectNativeHost();
    throw new Error("Yerel köprü henüz hazır değil, tekrar deneyin.");
  }
  const tab = await refreshActiveTabMeta();
  if (!tab || !tab.url) {
    throw new Error("PDF adresi için etkin sekme bulunamadı.");
  }
  showNotice("");
  const requestId = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const timerId = setTimeout(() => {
      if (state.pendingPdf?.requestId === requestId) {
        state.pendingPdf = null;
        syncToolbarBusyState();
        const errMsg = "PDF okuma zaman aşımına uğradı.";
        showNotice(errMsg, { isError: true });
        reject(new Error(errMsg));
      }
    }, PDF_FETCH_TIMEOUT_MS);

    state.pendingPdf = {
      requestId,
      rawTabUrl: tab.url,
      resolve,
      reject,
      timerId
    };
    syncToolbarBusyState();
    state.port.postMessage({
      type: "fetch_pdf",
      requestId,
      url: tab.url
    });
  });
}

async function sendRunRequest(
  promptText,
  {
    autoAttachPageIfEmpty = false,
    task = null,
    platform = null,
    userDisplayText = "",
    overrideContextItems = null,
    video = null,
    image = null,
    imageHistory = null
  } = {}
) {
  const prompt = String(promptText || "").trim().slice(0, MAX_CLIENT_PROMPT_CHARS);
  if (!task && !prompt) return false;
  if (state.running || state.pendingPdf || state.subtitleJob) return false;
  if (!state.port) {
    connectNativeHost();
    showNotice("Yerel köprü henüz hazır değil, tekrar deneyin.");
    return false;
  }

  showNotice("");

  if (!overrideContextItems && autoAttachPageIfEmpty && state.contextItems.length === 0) {
    try {
      const tab = await refreshActiveTabMeta();
      if (tab && isPdfTabUrl(tab.url)) {
        await fetchActiveTabPdf();
      } else if (tab && isSupportedWebUrl(tab.url)) {
        const snap = await extractFromTab(tab.id);
        if (snap.isPdfDocument && !snap.pageText) {
          await fetchActiveTabPdf();
        } else if (snap.selectionText && !task) {
          await addSelectionContext(snap.selectionText);
        } else {
          await addCurrentPageContext({ includeLinks: task === "bulten" });
        }
      }
    } catch (err) {
      showNotice(err?.message || "Sayfa okunamadı.", { isError: true });
      return false;
    }
  }

  const modelChanged = state.lastRunPageModel && state.lastRunPageModel !== state.selectedModel;
  if (modelChanged) {
    state.forceNewSession = true;
  }
  // Görsel isteği ayrı bir yoldan gider ve konuşma sürdürmez. Sayfa metni de eklenmez.
  const newSession = task || image ? true : state.forceNewSession;
  const sourceItems = image
    ? []
    : Array.isArray(overrideContextItems)
      ? overrideContextItems
      : state.contextItems;
  const trimmedContext =
    task === "karsilastir"
      ? preTrimContextItemsFair(sourceItems, MAX_CLIENT_CONTEXT_CHARS)
      : preTrimContextItems(
          sourceItems,
          FOCUS_WINDOW_TASKS.has(task) && prompt && sourceItems.length === 1
            ? MAX_FOCUS_SOURCE_CHARS
            : MAX_CLIENT_CONTEXT_CHARS
        );

  if (task && trimmedContext.length === 0) {
    showNotice("Bu işlem için önce sayfa veya PDF bağlamı eklenmelidir.", { isError: true });
    return false;
  }

  const requestId = crypto.randomUUID();
  const modelObj = state.models.find((m) => m.id === state.selectedModel);
  const modelLabel = modelObj?.label || state.selectedModel;

  const ctxNote = imageHistory
    ? "aynı görsel"
    : image
      ? "+1 görsel"
      : trimmedContext.length > 0
        ? `+${trimmedContext.length} bağlam`
        : "";
  const shownPrompt = userDisplayText || (task ? TASK_DISPLAY_LABELS[task] : prompt);
  appendUserMessage(shownPrompt, ctxNote, imageHistory ? "" : image?.thumbUrl || "");
  const ui = createAssistantMessage();

  state.running = {
    requestId,
    task: task || null,
    model: state.selectedModel,
    modelLabel,
    text: "",
    structuredRendered: false,
    structuredValid: false,
    clipboardText: "",
    linkContext: buildLinkVerificationContext(sourceItems),
    shownWarnings: new Set(),
    // Video yanıtında damgalar tıklanır. Kaynak bilgisi indirilen dosyanın başlığına gider.
    video: video && video.videoId ? video : null,
    image: Boolean(image),
    imagePayload: image || null,
    imageQuestion: image ? shownPrompt : "",
    imageFollowUp: Boolean(image && imageHistory),
    source: sourceItems.length === 1 ? { title: sourceItems[0].title || "", url: sourceItems[0].url || "" } : null,
    shownPrompt,
    ui
  };
  setRunningUi(true);

  const payload = {
    type: "run",
    requestId,
    mode: "page",
    model: state.selectedModel || "",
    prompt,
    newSession,
    contextItems: trimmedContext
  };
  if (task) {
    payload.task = task;
  }
  if (image) {
    payload.image = { mimeType: image.mimeType, data: image.data };
    if (Array.isArray(imageHistory) && imageHistory.length > 0) {
      payload.imageHistory = imageHistory;
    }
  } else {
    // Görselsiz her istek görsel sohbetini bitirir.
    state.imageThread = null;
  }
  // Süren sohbet kimliği, host'un süresi dolmuş konuşmayı sürdürmesini sağlar (25 Kas 2026).
  if (!newSession && state.conversationId) {
    payload.conversationId = state.conversationId;
  }
  if (task === "gonderi" && platform) {
    payload.platform = platform;
  }
  state.port.postMessage(payload);
  return true;
}

const IMAGE_THREAD_MAX_TURNS = 6;

const CALENDAR_FORM_PREFIX = "https://calendar.google.com/calendar/render";
let lastGmailLinks = {};

async function fetchGmailFeedText(url) {
  // Önce panelden doğrudan okunur. Olmazsa açık bir Gmail sekmesinin içinden okunur.
  try {
    const res = await fetch(url, { credentials: "include", cache: "no-store" });
    const text = await res.text();
    if (res.ok && parseGmailAtomFeed(text)) return text;
  } catch {
    // Sekme yoluna düşülür
  }
  const tabs = await chrome.tabs.query({ url: `${GMAIL_ORIGIN}/*` });
  for (const gmailTab of tabs) {
    try {
      const [result] = await chrome.scripting.executeScript({
        target: { tabId: gmailTab.id },
        func: async (feedUrl) => {
          const res = await fetch(feedUrl, { credentials: "include", cache: "no-store" });
          return res.ok ? await res.text() : "";
        },
        args: [url]
      });
      if (parseGmailAtomFeed(result?.result)) return result.result;
    } catch {
      // Sıradaki Gmail sekmesi denenir
    }
  }
  throw new Error(
    "Gmail okunamadı. Chrome'da Gmail oturumunuz açık olmalı. Bir Gmail sekmesi açıp yeniden deneyin."
  );
}

async function runGmailUnreadTask(userFocus = "") {
  if (isToolbarBusy()) return false;
  showNotice("Gmail okunuyor…");
  let built = null;
  try {
    const tab = await refreshActiveTabMeta();
    const accountIndex = gmailAccountIndexFromUrl(tab?.url || "");
    // Birincil sekmenin okunmamışları yoksa (kategori kapalı gelen kutusu) genel akışa bakılır.
    for (const label of [GMAIL_FEED_PRIMARY_LABEL, ""]) {
      const feed = parseGmailAtomFeed(await fetchGmailFeedText(buildGmailFeedUrl(accountIndex, label)));
      built = buildGmailUnreadContext(feed, accountIndex);
      if (built.count > 0) break;
    }
  } catch (err) {
    showNotice(err?.message || "Gmail okunamadı.", { isError: true });
    return false;
  }
  if (!built || built.count === 0) {
    showNotice("Gelen kutusunda okunmamış e-posta yok.");
    return false;
  }
  lastGmailLinks = built.links;
  const focus = String(userFocus || "").trim();
  const label = `Okunmamış e-postalar (${built.count} / ${formatNumber(built.fullcount)})`;
  return sendRunRequest(focus, {
    task: "gelen",
    overrideContextItems: [built.item],
    userDisplayText: focus ? `${label} — ${focus}` : label
  });
}

/* WhatsApp Web sekmesinde çalışır. Sohbet listesi sanal olduğu için kaydırarak tarar, sonra eski yerine döner. */
async function readWhatsAppUnreadRowsInPage() {
  const pane = document.querySelector("#pane-side");
  if (!pane) return { ok: false, rows: [], scanned: 0 };
  const found = new Map();
  const seen = new Set();
  const collect = () => {
    for (const row of pane.querySelectorAll('[role="row"], [role="listitem"]')) {
      const titled = [...row.querySelectorAll("span[title]")].map((s) => s.getAttribute("title") || "");
      const name = titled[0] || "";
      if (!name) continue;
      seen.add(name);
      const badge = [...row.querySelectorAll("[aria-label]")].find((el) =>
        /okunmamış|unread/i.test(el.getAttribute("aria-label") || "")
      );
      if (!badge || found.has(name)) continue;
      const lines = (row.innerText || "").split("\n").map((t) => t.trim()).filter(Boolean);
      const nameAt = lines.indexOf(name);
      found.set(name, {
        name,
        count: Number((/\d+/.exec(badge.getAttribute("aria-label") || "") || ["0"])[0]),
        time: nameAt >= 0 ? lines[nameAt + 1] || "" : "",
        preview: titled.length > 1 ? titled[titled.length - 1] : ""
      });
    }
  };
  const start = pane.scrollTop;
  try {
    for (let step = 0; step < 25 && found.size < 30; step += 1) {
      collect();
      if (pane.scrollTop + pane.clientHeight >= pane.scrollHeight - 4) break;
      pane.scrollTop += Math.max(200, Math.floor(pane.clientHeight * 0.85));
      await new Promise((resolve) => setTimeout(resolve, 140));
    }
    collect();
  } finally {
    pane.scrollTop = start;
  }
  return { ok: true, rows: [...found.values()], scanned: seen.size };
}

async function runWhatsAppUnreadTask(userFocus = "") {
  if (isToolbarBusy()) return false;
  const tabs = await chrome.tabs.query({ url: `${WHATSAPP_ORIGIN}/*` });
  if (tabs.length === 0) {
    showNotice("WhatsApp Web sekmesi açık değil. web.whatsapp.com adresini açıp yeniden deneyin.", { isError: true });
    return false;
  }
  showNotice("WhatsApp okunuyor…");
  let read = null;
  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tabs[0].id },
      func: readWhatsAppUnreadRowsInPage
    });
    read = result?.result || null;
  } catch {
    read = null;
  }
  if (!read?.ok) {
    showNotice("WhatsApp sohbet listesi okunamadı. Sekmede oturumun açık olduğunu kontrol edin.", { isError: true });
    return false;
  }
  const built = buildWhatsAppUnreadContext(read.rows);
  if (built.count === 0) {
    showNotice(`Taranan ${formatNumber(read.scanned)} sohbette okunmamış mesaj yok.`);
    return false;
  }
  const focus = String(userFocus || "").trim();
  const label = `Okunmamış WhatsApp sohbetleri (${built.count})`;
  return sendRunRequest(focus, {
    task: "gelen",
    overrideContextItems: [built.item],
    userDisplayText: focus ? `${label} — ${focus}` : label
  });
}

function renderSubtitleCard(ui, view) {
  const cardEl = document.createElement("div");
  cardEl.className = "struct-card subtitle-card";
  const header = document.createElement("div");
  header.className = "struct-header";
  const titleEl = document.createElement("h3");
  titleEl.className = "struct-title";
  titleEl.textContent = "Türkçe Altyazı";
  const count = document.createElement("span");
  count.className = "agenda-count";
  count.textContent = view.progressText;
  header.append(titleEl, count);
  const video = document.createElement("div");
  video.className = "subtitle-video";
  video.textContent = view.title;
  cardEl.append(header, video);
  for (const line of view.notes) {
    const note = document.createElement("p");
    note.className = "subtitle-note";
    note.textContent = line;
    cardEl.appendChild(note);
  }
  if (view.actions.length > 0) {
    const row = document.createElement("div");
    row.className = "subtitle-actions";
    for (const action of view.actions) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ghost-btn subtitle-btn";
      btn.textContent = action.label;
      btn.addEventListener("click", action.run);
      row.appendChild(btn);
    }
    cardEl.appendChild(row);
  }
  ui.body.replaceChildren(cardEl);
  els.chatStream.scrollTop = els.chatStream.scrollHeight;
}

function downloadTextFile(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/x-subrip;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Arka plan betiğine altyazı komutu gönderir. Betik yanıt vermezse null döner. */
async function sendSubtitleCommand(type, payload = {}) {
  try {
    return await chrome.runtime.sendMessage({ type, ...payload });
  } catch {
    return null;
  }
}

/** Arka plandaki altyazı işinin durumunu karta çizer. Panel yeni açıldıysa kartı baştan kurar. */
/** İşin sekmesinde hâlâ o video açık mı? Sekme kapandıysa ya da başka videoya geçildiyse false döner. */
async function subtitleJobStillOnVideo(job) {
  if (!job) return false;
  try {
    const jobTab = await chrome.tabs.get(job.tabId);
    return youtubeVideoIdFromUrl(jobTab?.url) === job.videoId;
  } catch {
    return false;
  }
}

/** Biten işin kartını, videosu artık o sekmede açık değilse sohbetten kaldırır. Süren işin kartına dokunmaz. */
async function dropStaleSubtitleCard() {
  const shown = state.subtitleUi;
  if (!shown?.job || shown.job.status === "running") return;
  if (await subtitleJobStillOnVideo(shown.job)) return;
  if (state.subtitleUi !== shown) return;
  shown.userBubble?.remove();
  shown.ui.card.remove();
  state.subtitleUi = null;
  if (els.emptyState && !els.chatStream.querySelector(".msg-user, .msg-assistant")) {
    els.emptyState.hidden = false;
    if (!els.emptyState.isConnected) els.chatStream.appendChild(els.emptyState);
  }
}

/** Arka plandan gelen durum bildirimi. Kartı olmayan bitmiş iş, yalnız videosu hâlâ açıksa kart açar. */
async function onSubtitleJobBroadcast(job) {
  if (job.status === "running" || state.subtitleUi?.jobId === job.id || (await subtitleJobStillOnVideo(job))) {
    renderSubtitleJob(job);
  }
}

function renderSubtitleJob(job) {
  if (!job) return;
  const running = job.status === "running";
  const wasRunning = Boolean(state.subtitleJob);
  state.subtitleJob = running ? { cancelled: false } : null;
  if (!state.subtitleUi || state.subtitleUi.jobId !== job.id) {
    appendUserMessage(`Türkçe altyazı: ${job.title}`);
    const userBubble = els.chatStream.lastElementChild;
    const ui = createAssistantMessage();
    ui.statusSpan.hidden = true;
    state.subtitleUi = { jobId: job.id, ui, userBubble };
  }
  state.subtitleUi.job = job;
  const ui = state.subtitleUi.ui;
  const notes = [];
  const actions = [];
  const toggle = { label: "Gizle / göster", run: () => sendSubtitleCommand("ALTYAZI_GIZLE_GOSTER") };
  // Dil ve yazı düğmeleri her basışta sıradaki seçeneğe geçer, kutu anında değişir.
  const view = job.view || { mode: "both", size: "m" };
  const modeLabels = { both: "iki dil", tr: "Türkçe", src: "özgün" };
  const sizeLabels = { s: "küçük", m: "orta", l: "büyük" };
  const nextOf = (list, value) => list[(list.indexOf(value) + 1) % list.length];
  const viewActions = job.alreadyTurkish
    ? []
    : [
        {
          label: `Dil: ${modeLabels[view.mode] || modeLabels.both}`,
          run: () => sendSubtitleCommand("ALTYAZI_GORUNUM", { mode: nextOf(["both", "tr", "src"], view.mode), size: view.size })
        }
      ];
  viewActions.push({
    label: `Yazı: ${sizeLabels[view.size] || sizeLabels.m}`,
    run: () => sendSubtitleCommand("ALTYAZI_GORUNUM", { mode: view.mode, size: nextOf(["s", "m", "l"], view.size) })
  });
  if (running) {
    notes.push("Çeviri arka planda sürer. Bu paneli kapatabilirsiniz, yeniden açtığınızda bu kart geri gelir.");
    actions.push({ label: "Durdur", run: () => sendSubtitleCommand("ALTYAZI_DURDUR") }, toggle, ...viewActions);
  } else {
    const missing = job.alreadyTurkish ? 0 : job.total - job.translated;
    if (job.fromCache) {
      notes.push("Bu çeviri önbellekten geldi, model çağrılmadı.");
    } else if (job.alreadyTurkish) {
      notes.push("Videonun transkripti zaten Türkçe, bu yüzden model çağrılmadı.");
    } else if (job.cancelled) {
      notes.push(job.stopReason || `Çeviri durduruldu. ${formatNumber(job.translated)} satır çevrildi.`);
    } else if (missing > 0) {
      notes.push(`${formatNumber(missing)} satır çevrilemedi ve özgün diliyle bırakıldı.`);
    }
    if (job.hostErrors >= 2) {
      notes.push(`Çeviri köprü hatası yüzünden yarıda kesildi. ${job.hostErrorText}`.trim());
    } else if (job.failedChunks > 0) {
      notes.push(`${formatNumber(job.failedChunks)} parçada model geçerli yanıt vermedi.`);
    }
    notes.push(
      job.shownOk
        ? "Altyazı videonun üstünde gösteriliyor. Sayfa yenilenirse CC ikonuna yeniden basmanız yeterlidir."
        : "Altyazı videoya yerleştirilemedi, dosya olarak indirilebilir."
    );
    if (job.translated > 0 || job.alreadyTurkish) {
      actions.push({
        label: "SRT indir",
        run: async () => {
          const file = await sendSubtitleCommand("ALTYAZI_SRT");
          if (file?.text) downloadTextFile(file.name, file.text);
          else showNotice("Altyazı dosyası hazırlanamadı.", { isError: true });
        }
      });
      if (job.shownOk) actions.push(toggle, ...viewActions);
      if (job.fromCache) actions.push({ label: "Yeniden çevir", run: () => runSubtitleTask({ force: true }) });
    }
  }
  renderSubtitleCard(ui, {
    title: job.title,
    progressText:
      running
        ? `${job.doneChunks}/${job.totalChunks} parça · ${job.translated}/${job.total} satır`
        : job.alreadyTurkish
          ? `${formatNumber(job.total)} satır`
          : `${formatNumber(job.translated)}/${formatNumber(job.total)} satır`,
    notes,
    actions
  });
  if (!running) {
    ui.metaSpan.textContent = job.fromCache
      ? "Önbellekten · model kullanılmadı"
      : job.alreadyTurkish
        ? "Transkriptten okundu · model kullanılmadı"
        : `${job.modelLabel} · ${job.doneChunks} istek · ${job.seconds} sn`;
    ui.copyBtn.hidden = true;
    ui.shareBtn.hidden = true;
    ui.waBtn.hidden = true;
    if (ui.insertBtn) ui.insertBtn.hidden = true;
    ui.footer.hidden = false;
  }
  if (running !== wasRunning) setRunningUi(running);
}

/** Açık YouTube videosunun altyazı çevirisini arka plan betiğinde başlatır. Kart gelen durum bildirimleriyle çizilir. */
/**
 * "Sayfayı özetle" isteği bir YouTube videosunda geldiyse sayfa yerine video özetlenir.
 * Yorumlar ve öneri listesi özete karışmasın diye böyledir. İşlendiyse true döner.
 * Bağlama elle bir şey eklendiyse ya da videonun transkripti yoksa sayfa özeti sürer.
 */
async function summarizeVideoInsteadOfPage() {
  if (state.contextItems.length > 0) return false;
  let tab = null;
  try {
    [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  } catch {
    tab = null;
  }
  if (!youtubeVideoIdFromUrl(tab?.url)) return false;
  const sent = await runVideoSummaryTask("", { quietIfNoTranscript: true });
  return sent !== null;
}

/** Açık YouTube videosunun transkriptini okur. Soru yazıldıysa onu, yazılmadıysa özeti ister. */
async function runVideoSummaryTask(userFocus = "", { quietIfNoTranscript = false } = {}) {
  if (isToolbarBusy()) return false;
  let tab = null;
  try {
    [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  } catch {
    tab = null;
  }
  const videoId = youtubeVideoIdFromUrl(tab?.url);
  if (!tab || !videoId) {
    showNotice("Video özeti için etkin sekmede bir YouTube videosu açık olmalıdır.", { isError: true });
    return false;
  }
  showNotice("Videonun transkripti okunuyor…");
  let read = null;
  try {
    const [result] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readYoutubeTranscriptInPage });
    read = result?.result || null;
  } catch {
    read = null;
  }
  const cues = read?.ok && read.videoId === videoId ? buildSubtitleCues(read.rows, read.duration, VIDEO_MAX_CUES) : [];
  if (cues.length === 0) {
    if (quietIfNoTranscript) {
      showNotice("");
      return null;
    }
    showNotice(
      read?.reason === "no_transcript"
        ? "Bu videonun transkripti yok. Özet yalnız transkripti olan videolarda çıkarılabilir."
        : "Videonun transkripti okunamadı. Sayfayı yenileyip yeniden deneyin.",
      { isError: true }
    );
    return false;
  }
  const title = String(read.title || "YouTube videosu");
  const url = `https://www.youtube.com/watch?v=${videoId}`;
  const built = buildVideoTranscriptContext(cues, { title, url });
  const focus = String(userFocus || "").trim();
  const label = focus ? `Videoya soru: ${focus}` : `Video özeti: ${title}`;
  const video = { tabId: tab.id, videoId, duration: Math.ceil(Math.max(Number(read.duration) || 0, built.duration)) };
  if (built.truncated) return runLongVideoSummary({ cues, title, url, focus, label, video });
  const prompt = focus ? `${focus}\n\n${VIDEO_QUESTION_SUFFIX}` : VIDEO_SUMMARY_PROMPT;
  return sendRunRequest(prompt, { overrideContextItems: [built.item], userDisplayText: label, video });
}

/** Tek bir isteği sohbete yazmadan çalıştırır ve yanıt metnini döndürür. Durdur düğmesi bunu da keser. */
function runQuietRequest(prompt, contextItems) {
  return new Promise((resolve) => {
    if (state.running || !state.port) {
      resolve({ ok: false, error: "Yerel köprü hazır değil." });
      return;
    }
    const requestId = crypto.randomUUID();
    state.running = {
      requestId,
      task: null,
      model: state.selectedModel,
      text: "",
      quiet: { result: null, settle: resolve }
    };
    setRunningUi(true);
    try {
      state.port.postMessage({
        type: "run",
        requestId,
        mode: "page",
        model: state.selectedModel || "",
        prompt,
        newSession: true,
        contextItems
      });
    } catch (err) {
      state.running = null;
      resolve({ ok: false, error: err?.message || "İstek gönderilemedi." });
    }
  });
}

/**
 * Tek isteğe sığmayan videoyu bölüm bölüm okur. Her bölümden not çıkarır, son yanıtı notlardan kurar.
 * Bölüm istekleri sohbete yazılmaz, yalnız son yanıt kart olarak görünür.
 */
async function runLongVideoSummary({ cues, title, url, focus, label, video }) {
  if (!state.port) {
    connectNativeHost();
    showNotice("Yerel köprü henüz hazır değil, tekrar deneyin.");
    return false;
  }
  const plan = buildVideoTranscriptParts(cues, { title, url });
  const notes = [];
  for (const part of plan.parts) {
    showNotice(
      `Video uzun olduğu için ${plan.parts.length} bölümde okunuyor. Bölüm ${part.index}/${plan.parts.length} işleniyor…`
    );
    const prompt = buildVideoPartPrompt(part.index, part.total, part.start, part.end, focus);
    const result = await runQuietRequest(prompt, [part.item]);
    if (!result.ok) {
      setRunningUi(false);
      showNotice(
        result.cancelled
          ? "Video özeti durduruldu."
          : `Videonun ${part.index}. bölümü işlenemedi. ${result.error || ""}`.trim(),
        { isError: !result.cancelled }
      );
      return false;
    }
    notes.push({ index: part.index, start: part.start, end: part.end, text: result.text });
  }
  setRunningUi(false);
  if (!notes.some((note) => String(note.text || "").trim())) {
    showNotice("Bölümlerden not çıkarılamadı. Yeniden deneyin.", { isError: true });
    return false;
  }
  const item = buildVideoNotesContext(notes, { title, url });
  const prompt = focus ? `${focus}\n\n${VIDEO_LONG_QUESTION_SUFFIX}` : VIDEO_LONG_SUMMARY_PROMPT;
  // Son istek bölüm isteklerinin oturumunu sürdürmesin diye yeni oturumda gider.
  state.forceNewSession = true;
  const sent = await sendRunRequest(prompt, { overrideContextItems: [item], userDisplayText: label, video });
  if (sent) {
    showNotice(
      plan.truncated
        ? `Video ${plan.parts.length} bölümde okundu, ancak ${formatClock(plan.coveredUntil)} anından sonrası sınırı aştı. Toplam süre ${formatClock(plan.duration)}.`
        : `Video ${plan.parts.length} bölümde okundu ve tamamı özete girdi.`
    );
  }
  return sent;
}

async function runSubtitleTask(options) {
  if (isToolbarBusy()) return false;
  const force = options?.force === true;
  // Sekme doğrudan sorulur. Panelin öteki arayüz güncellemelerindeki bir hata bu işi düşürmesin.
  let tab = null;
  try {
    [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab) [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  } catch (err) {
    console.warn("Altyazı: etkin sekme okunamadı", err);
  }
  refreshActiveTabMeta().catch(() => {});
  const videoId = youtubeVideoIdFromUrl(tab?.url);
  if (!tab || !videoId) {
    let seen = "sekme okunamadı";
    try {
      const u = new URL(tab?.url || tab?.pendingUrl || "");
      seen = `${u.hostname}${u.pathname}`;
    } catch {}
    showNotice(`Altyazı için etkin sekmede bir YouTube videosu açık olmalıdır. Görülen sekme ${seen}.`, { isError: true });
    return false;
  }
  state.subtitleJob = { cancelled: false };
  syncToolbarBusyState();
  showNotice("Videonun transkripti okunuyor…");
  const started = await sendSubtitleCommand("ALTYAZI_BASLAT", {
    tabId: tab.id,
    videoId,
    models: state.models.map((m) => ({ id: m.id, label: m.label })),
    selectedModel: state.selectedModel || "",
    force
  });
  if (!started) {
    // Yanıt hiç gelmediyse arka plan betiği eski sürümde kalmıştır. Eklenti kendini yeniler, panel kapanır.
    state.subtitleJob = null;
    syncToolbarBusyState();
    showNotice("Eklenti güncellenmiş, kendini yeniliyor. Panel kapanacak, yeniden açıp CC ikonuna basın.", { isError: true });
    setTimeout(() => chrome.runtime.reload(), 2500);
    return false;
  }
  if (!started.ok) {
    state.subtitleJob = null;
    syncToolbarBusyState();
    showNotice(started.error || "Altyazı işi başlatılamadı.", { isError: true });
    return false;
  }
  showNotice("");
  renderSubtitleJob(started.job);
  return true;
}

/* Takvimin program görünümünde çalışır: etkinlik düğmelerinin erişilebilirlik etiketlerini bekleyip toplar. */
async function readCalendarAgendaLabelsInPage() {
  const pick = () =>
    [...document.querySelectorAll('[data-eventid][role="button"]')]
      .map((el) => ({
        label: el.getAttribute("aria-label") || "",
        title: (el.innerText || "").trim(),
        dayKey: Number(el.closest("[data-datekey]")?.getAttribute("data-datekey")) || 0
      }))
      .filter((ev) => ev.label);
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const labels = pick();
    if (labels.length > 0) return labels;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return [];
}

async function readCalendarAgenda() {
  // Program görünümü arka planda geçici bir sekmede açılır, okunur ve kapatılır.
  const tab = await chrome.tabs.create({ url: CALENDAR_AGENDA_URL, active: false });
  try {
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const current = await chrome.tabs.get(tab.id);
      if (current.status === "complete") break;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    const current = await chrome.tabs.get(tab.id);
    if (!String(current.url || "").startsWith(`${CALENDAR_ORIGIN}/`)) {
      throw new Error("Google Takvim açılamadı. Chrome'da Google oturumunuz açık olmalı.");
    }
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: readCalendarAgendaLabelsInPage
    });
    return Array.isArray(result?.result) ? result.result : [];
  } finally {
    chrome.tabs.remove(tab.id).catch(() => {});
  }
}

async function runCalendarQuestion(question = "") {
  if (isToolbarBusy()) return false;
  showNotice("Takvim okunuyor…");
  let built = null;
  try {
    built = buildCalendarAgendaContext(await readCalendarAgenda());
  } catch (err) {
    showNotice(err?.message || "Takvim okunamadı.", { isError: true });
    return false;
  }
  if (built.count === 0) {
    showNotice("Takvimde yaklaşan etkinlik bulunamadı ya da takvim okunamadı.", { isError: true });
    return false;
  }
  const asked = String(question || "").trim();
  // Yalnız "ne var" türü genel soruda model çağrılmaz, program kodla çizilir.
  if (!asked || isPlainAgendaRequest(asked)) {
    showNotice("");
    appendUserMessage(asked || "Takvim programı");
    renderAgendaCard(createAssistantMessage(), built.view);
    return true;
  }
  state.forceNewSession = true;
  return sendRunRequest(`${asked}\n\n${CALENDAR_ANSWER_STYLE}`, {
    overrideContextItems: [built.item],
    userDisplayText: asked
  });
}

function isPlainAgendaRequest(text) {
  const folded = String(text || "")
    .toLocaleLowerCase("tr-TR")
    .replace(/[?.!,]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return /^(takvim\S*|ajanda\S*)( (ne|neler) var)?$/.test(folded) || /^(takvim\S*|ajanda\S*) (goster|göster|listele|ac|aç)$/.test(folded);
}

function renderAgendaCard(ui, view) {
  ui.statusSpan.hidden = true;
  const cardEl = document.createElement("div");
  cardEl.className = "struct-card agenda-card";
  const header = document.createElement("div");
  header.className = "struct-header";
  const titleEl = document.createElement("h3");
  titleEl.className = "struct-title";
  titleEl.textContent = "Takvim";
  const count = document.createElement("span");
  count.className = "agenda-count";
  count.textContent =
    view.conflicts > 0 ? `${view.total} etkinlik · ${view.conflicts} çakışan` : `${view.total} etkinlik`;
  header.append(titleEl, count);
  cardEl.appendChild(header);
  for (const day of view.days) {
    const dayHead = document.createElement("div");
    dayHead.className = day.relLabel === "Bugün" ? "agenda-day is-today" : "agenda-day";
    const main = document.createElement("span");
    main.textContent = day.relLabel || day.dateText;
    const sub = document.createElement("span");
    sub.className = "agenda-day-sub";
    sub.textContent = [day.relLabel ? day.dateText : "", day.weekday].filter(Boolean).join(" · ");
    dayHead.append(main, sub);
    cardEl.appendChild(dayHead);
    for (const ev of day.events) {
      const row = document.createElement("div");
      row.className = ev.conflict ? "agenda-row is-conflict" : "agenda-row";
      const time = document.createElement("span");
      time.className = "agenda-time";
      time.textContent = ev.timeText;
      const text = document.createElement("span");
      text.className = "agenda-text";
      const name = document.createElement("span");
      name.className = "agenda-title";
      name.textContent = ev.title;
      text.appendChild(name);
      const sub = [ev.span, ev.place].filter(Boolean).join(" · ");
      if (sub) {
        const place = document.createElement("span");
        place.className = "agenda-place";
        place.textContent = sub;
        text.appendChild(place);
      }
      row.append(time, text);
      if (ev.conflict) {
        const mark = document.createElement("span");
        mark.className = "event-status is-warn";
        mark.setAttribute("role", "img");
        mark.setAttribute("aria-label", "Aynı gün başka bir etkinlikle çakışıyor");
        mark.title = "Aynı gün başka bir etkinlikle çakışıyor";
        mark.textContent = "!";
        row.appendChild(mark);
      }
      cardEl.appendChild(row);
    }
  }
  appendSummaryCopyActions(cardEl, "Takvim programı", view.markdown);
  ui.body.replaceChildren(cardEl);
  ui.metaSpan.textContent = "Takvimden okundu · model kullanılmadı";
  ui.copyBtn.hidden = true;
  ui.shareBtn.hidden = true;
  ui.waBtn.hidden = true;
  ui.footer.hidden = false;
  els.chatStream.scrollTop = els.chatStream.scrollHeight;
}

async function runStructuredTask(
  task,
  { overrideFocus = null, platformOverride = null } = {}
) {
  if (isToolbarBusy()) return false;
  if (task === "whatsapp" || task === "ajanda") {
    const typed = overrideFocus !== null ? String(overrideFocus) : els.promptInput.value;
    const sent =
      task === "whatsapp" ? await runWhatsAppUnreadTask(typed) : await runCalendarQuestion(typed);
    if (sent && overrideFocus === null && typed.trim()) {
      els.promptInput.value = "";
      autoResizePrompt();
    }
    return sent;
  }
  if (task === "altyazi") {
    return runSubtitleTask();
  }
  if (task === "video") {
    const typed = overrideFocus !== null ? String(overrideFocus) : els.promptInput.value;
    const sent = await runVideoSummaryTask(typed);
    if (sent && overrideFocus === null && typed.trim()) {
      els.promptInput.value = "";
      autoResizePrompt();
    }
    return sent;
  }
  if (task === "ekran") {
    const typed = overrideFocus !== null ? String(overrideFocus) : els.promptInput.value;
    const sent = await runImageTranslate({ focus: typed });
    if (sent && overrideFocus === null && typed.trim()) {
      els.promptInput.value = "";
      autoResizePrompt();
    }
    return sent;
  }
  if (task === "gelen") {
    const typed = overrideFocus !== null ? String(overrideFocus) : els.promptInput.value;
    const sent = await runGmailUnreadTask(typed);
    if (sent && overrideFocus === null && typed.trim()) {
      els.promptInput.value = "";
      autoResizePrompt();
    }
    return sent;
  }
  if (task === "karsilastir") {
    await openCompareDrawer();
    return true;
  }

  const tab = await refreshActiveTabMeta();
  const activeTabUrl = tab?.url || "";
  const tabCheck = validateContextForActiveTab(state.contextItems, activeTabUrl);
  if (!tabCheck.ok) {
    showNotice(tabCheck.error, { isError: true });
    return false;
  }

  const userFocus =
    overrideFocus !== null ? String(overrideFocus).trim() : els.promptInput.value.trim();
  const activePlatform =
    task === "gonderi" ? platformOverride || state.gonderiPlatform || "linkedin" : null;
  const baseLabel =
    task === "gonderi"
      ? `Gönderi taslağı (${GONDERI_PLATFORM_LABELS[activePlatform] || activePlatform})`
      : TASK_DISPLAY_LABELS[task] || task;
  const userDisplayText = userFocus ? `${baseLabel} — ${userFocus}` : baseLabel;

  const activeCleanUrl = sanitizeUrlForContext(activeTabUrl);
  const hasSameTabLinks = Boolean(
    activeCleanUrl &&
      state.contextItems.some(
        (it) => it.kind === "links" && contextItemMatchesTabUrl(it, activeTabUrl)
      )
  );
  if (
    task === "bulten" &&
    tabCheck.hasMatchingPage &&
    !hasSameTabLinks &&
    tab &&
    isSupportedWebUrl(tab.url)
  ) {
    try {
      const snap = await extractFromTab(tab.id);
      if (sanitizeUrlForContext(snap?.url || tab.url) === activeCleanUrl) {
        attachLinksFromSnapshot(snap, tab.url);
      }
    } catch {
      // Sayfa bağlantıları eklenemese de mevcut bağlamla devam edilebilir
    }
  }

  const sent = await sendRunRequest(userFocus, {
    autoAttachPageIfEmpty: true,
    task,
    platform: activePlatform,
    userDisplayText
  });
  if (sent && overrideFocus === null && userFocus) {
    els.promptInput.value = "";
    autoResizePrompt();
  }
  return sent;
}

function closeCompareDrawer() {
  if (els.compareDrawer) {
    els.compareDrawer.hidden = true;
  }
  els.karsilastirBtn?.setAttribute("aria-expanded", "false");
  syncToolbarBusyState();
}

function renderCompareTabList() {
  if (!els.compareTabList) return;
  els.compareTabList.replaceChildren();
  const selectedSet = new Set(state.compareSelectedIds);

  if (state.compareTabs.length === 0) {
    const emptyMsg = document.createElement("div");
    emptyMsg.className = "drawer-hint";
    emptyMsg.textContent = "Bu pencerede karşılaştırılabilecek açık http/https sekmesi yok.";
    els.compareTabList.appendChild(emptyMsg);
  } else {
    for (const tab of state.compareTabs) {
      const row = document.createElement("label");
      const isChecked = selectedSet.has(tab.id);
      row.className = isChecked ? "compare-tab-row is-selected" : "compare-tab-row";

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = isChecked;
      checkbox.addEventListener("change", () => {
        const res = toggleCompareTabSelection(
          state.compareSelectedIds,
          tab.id,
          MAX_COMPARE_TABS
        );
        state.compareSelectedIds = res.selectedIds;
        if (!res.ok) {
          checkbox.checked = false;
          showNotice(res.error);
        } else {
          showNotice("");
        }
        renderCompareTabList();
      });

      const meta = document.createElement("div");
      meta.className = "compare-tab-meta";
      const titleEl = document.createElement("span");
      titleEl.className = "compare-tab-title";
      titleEl.textContent = tab.title || tab.url;
      const urlEl = document.createElement("span");
      urlEl.className = "compare-tab-url";
      urlEl.textContent = tab.url;
      meta.append(titleEl, urlEl);

      row.append(checkbox, meta);
      els.compareTabList.appendChild(row);
    }
  }

  if (els.compareSelectionCount) {
    els.compareSelectionCount.textContent = `${state.compareSelectedIds.length} / ${MAX_COMPARE_TABS} sekme seçili`;
  }
  syncToolbarBusyState();
}

async function refreshCompareTabs() {
  const tabs = await chrome.tabs.query({ currentWindow: true });
  state.compareTabs = filterHttpTabs(tabs);
  const validIds = new Set(state.compareTabs.map((t) => t.id));
  state.compareSelectedIds = state.compareSelectedIds.filter((id) => validIds.has(id));
  renderCompareTabList();
}

async function openCompareDrawer() {
  if (isToolbarBusy()) return;
  closePopovers();
  closeSlashMenu();
  await refreshCompareTabs();
  if (els.compareDrawer) {
    els.compareDrawer.hidden = false;
  }
  els.karsilastirBtn?.setAttribute("aria-expanded", "true");
  syncToolbarBusyState();
}

async function executeCompareTabs() {
  if (isToolbarBusy()) return;
  if (state.compareSelectedIds.length !== MAX_COMPARE_TABS) {
    showNotice("Karşılaştırma için tam olarak 2 sekme seçin.", { isError: true });
    return;
  }

  showNotice("");
  const chosenTabs = state.compareSelectedIds
    .map((id) => state.compareTabs.find((t) => t.id === id))
    .filter(Boolean);
  if (chosenTabs.length !== MAX_COMPARE_TABS) {
    showNotice("Seçilen sekmelerden biri artık açık değil; listeyi yenileyin.", { isError: true });
    await refreshCompareTabs();
    return;
  }

  const compareItems = [];
  for (const tab of chosenTabs) {
    try {
      const snap = await extractFromTab(tab.id);
      if (snap.isPdfDocument && !snap.pageText) {
        showNotice(`PDF sekmesi doğrudan karşılaştırılamaz: ${tab.title}`, { isError: true });
        return;
      }
      if (!snap.pageText) {
        showNotice(`Sekmeden okunabilir metin çıkarılamadı: ${tab.title}`, { isError: true });
        return;
      }
      const bodyParts = [];
      if (snap.metaDescription) {
        bodyParts.push(`Özet Açıklama: ${snap.metaDescription}`);
      }
      bodyParts.push(snap.pageText);
      compareItems.push({
        kind: "page",
        title: snap.title || tab.title,
        url: sanitizeUrlForContext(snap.url || tab.rawUrl || tab.url),
        links: Array.isArray(snap.links) ? snap.links : [],
        text: bodyParts.join("\n\n")
      });
    } catch (err) {
      showNotice(
        `Sekme okunamadı (${tab.title}): ${err?.message || "erişim hatası"}`,
        { isError: true }
      );
      return;
    }
  }

  const userFocus = els.promptInput.value.trim();
  const displayLabel = `Karşılaştır: ${compareItems[0].title} ↔ ${compareItems[1].title}`;
  const userDisplayText = userFocus ? `${displayLabel} — ${userFocus}` : displayLabel;

  closeCompareDrawer();
  const sent = await sendRunRequest(userFocus, {
    autoAttachPageIfEmpty: false,
    task: "karsilastir",
    overrideContextItems: compareItems,
    userDisplayText
  });
  if (sent && userFocus) {
    els.promptInput.value = "";
    autoResizePrompt();
  }
}

function closeSlashMenu() {
  state.slashSuggestions = [];
  state.slashActiveIndex = 0;
  if (els.slashMenu) {
    els.slashMenu.hidden = true;
    els.slashMenu.replaceChildren();
  }
}

function renderSlashMenu() {
  if (!els.slashMenu) return;
  const list = state.slashSuggestions;
  if (!list || list.length === 0) {
    els.slashMenu.hidden = true;
    els.slashMenu.replaceChildren();
    return;
  }

  if (state.slashActiveIndex >= list.length) {
    state.slashActiveIndex = 0;
  }

  els.slashMenu.replaceChildren();
  list.forEach((cmd, idx) => {
    const itemBtn = document.createElement("button");
    itemBtn.type = "button";
    itemBtn.className = idx === state.slashActiveIndex ? "slash-item is-active" : "slash-item";
    itemBtn.setAttribute("role", "option");
    itemBtn.setAttribute("aria-selected", String(idx === state.slashActiveIndex));

    const mainSpan = document.createElement("span");
    mainSpan.className = "slash-item-main";
    const iconKey = cmd.task || cmd.id;
    const iconSvg = createTaskIcon(iconKey, "slash-item-icon");
    if (iconSvg) {
      mainSpan.appendChild(iconSvg);
    }
    const cmdSpan = document.createElement("span");
    cmdSpan.className = "slash-item-cmd";
    cmdSpan.textContent = cmd.command;
    const labelSpan = document.createElement("span");
    labelSpan.className = "slash-item-label";
    labelSpan.textContent = cmd.label || "";
    mainSpan.append(cmdSpan, labelSpan);
    itemBtn.appendChild(mainSpan);

    if (cmd.promoted) {
      const badge = document.createElement("span");
      badge.className = "slash-item-badge";
      badge.textContent = "Bu site";
      itemBtn.appendChild(badge);
    }

    itemBtn.addEventListener("mousedown", (ev) => {
      ev.preventDefault();
    });
    itemBtn.addEventListener("click", async () => {
      await executeSlashCommand(cmd, "");
    });
    els.slashMenu.appendChild(itemBtn);
  });

  els.slashMenu.hidden = false;
}

function updateSlashMenu() {
  const value = els.promptInput?.value || "";
  const ranked = rankSlashCommands(state.slashCommands, value, state.activeTab?.url || "");
  state.slashSuggestions = ranked;
  state.slashActiveIndex = 0;
  renderSlashMenu();
}

async function executeSlashCommand(cmd, args = "") {
  closeSlashMenu();
  if (!cmd) return false;
  els.promptInput.value = "";
  autoResizePrompt();

  if (cmd.kind === "task") {
    if (cmd.task === "karsilastir") {
      await openCompareDrawer();
      return true;
    }
    if (cmd.task === "gonderi") {
      let platformOverride = null;
      let focus = String(args || "").trim();
      const firstMatch = focus.match(/^(linkedin|threads)(?:\s+([\s\S]*))?$/i);
      if (firstMatch) {
        platformOverride = firstMatch[1].toLowerCase();
        focus = String(firstMatch[2] || "").trim();
      }
      return runStructuredTask("gonderi", { overrideFocus: focus, platformOverride });
    }
    return runStructuredTask(cmd.task, { overrideFocus: args });
  }

  if (cmd.id === "ozet" && cmd.builtIn && !String(args || "").trim() && (await summarizeVideoInsteadOfPage())) {
    return true;
  }
  const promptText = buildSlashCommandPrompt(cmd, args);
  if (!promptText) {
    showNotice("Komut istem metni boş.", { isError: true });
    return false;
  }
  const display = args ? `${cmd.command} ${args}` : cmd.command;
  return sendRunRequest(promptText, {
    autoAttachPageIfEmpty: true,
    userDisplayText: display
  });
}

async function persistSlashCommands(nextList) {
  state.slashCommands = sanitizeSlashCommands(nextList);
  await chrome.storage.local.set({ slashCommands: state.slashCommands });
  if (!els.slashMenu?.hidden) {
    updateSlashMenu();
  }
}

function renderCommandSettings() {
  if (!els.commandSettingsList) return;
  els.commandSettingsList.replaceChildren();

  for (const cmd of state.slashCommands) {
    const row = document.createElement("div");
    row.className = "command-setting-row";

    const head = document.createElement("div");
    head.className = "command-setting-head";

    const left = document.createElement("span");
    left.className = "command-setting-name";
    left.textContent = cmd.command;

    const right = document.createElement("div");
    right.className = "drawer-actions-right";
    const kindTag = document.createElement("span");
    kindTag.className = "command-setting-kind";
    kindTag.textContent = cmd.builtIn
      ? cmd.kind === "task"
        ? `Görev: ${cmd.task}`
        : "Yerleşik istem"
      : "Özel istem";
    right.appendChild(kindTag);

    if (!cmd.builtIn) {
      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "text-link-btn";
      delBtn.textContent = "Sil";
      delBtn.addEventListener("click", async () => {
        const next = state.slashCommands.filter((c) => c.id !== cmd.id);
        await persistSlashCommands(next);
        renderCommandSettings();
      });
      right.appendChild(delBtn);
    }

    head.append(left, right);
    row.appendChild(head);

    const domInput = document.createElement("input");
    domInput.type = "text";
    domInput.className = "drawer-input";
    domInput.value = (cmd.domains || []).join(", ");
    domInput.placeholder = "Öne çıkarılacak alan adları (ör. mevzuat.gov.tr)";
    domInput.setAttribute("aria-label", `${cmd.command} alan adları`);
    domInput.addEventListener("change", async () => {
      const next = state.slashCommands.map((c) =>
        c.id === cmd.id ? { ...c, domains: parseDomainListInput(domInput.value) } : c
      );
      await persistSlashCommands(next);
      domInput.value = (
        state.slashCommands.find((c) => c.id === cmd.id)?.domains || []
      ).join(", ");
    });
    row.appendChild(domInput);

    if (cmd.kind === "prompt") {
      const promptArea = document.createElement("textarea");
      promptArea.className = "drawer-textarea";
      promptArea.rows = 2;
      promptArea.value = cmd.promptText || "";
      promptArea.setAttribute("aria-label", `${cmd.command} istem metni`);
      promptArea.addEventListener("change", async () => {
        const trimmed = promptArea.value.trim();
        if (!trimmed) {
          promptArea.value = cmd.promptText || "";
          return;
        }
        const next = state.slashCommands.map((c) =>
          c.id === cmd.id ? { ...c, promptText: trimmed } : c
        );
        await persistSlashCommands(next);
      });
      row.appendChild(promptArea);
    }

    els.commandSettingsList.appendChild(row);
  }
}

function openCommandSettings() {
  closePopovers();
  closeCompareDrawer();
  renderCommandSettings();
  if (els.commandSettingsPanel) {
    els.commandSettingsPanel.hidden = false;
  }
}

function closeCommandSettings() {
  if (els.commandSettingsPanel) {
    els.commandSettingsPanel.hidden = true;
  }
}

function initToolbarKeyboardFallback(toolbarEl) {
  if (!toolbarEl || "focusGroup" in HTMLElement.prototype) return;
  const items = Array.from(toolbarEl.querySelectorAll("button"));
  if (items.length === 0) return;

  items.forEach((btn, idx) => {
    btn.tabIndex = idx === 0 ? 0 : -1;
  });

  toolbarEl.addEventListener("focusin", ({ target }) => {
    if (!items.includes(target)) return;
    items.forEach((btn) => {
      btn.tabIndex = btn === target ? 0 : -1;
    });
  });

  toolbarEl.addEventListener("keydown", (ev) => {
    const currentIdx = items.indexOf(document.activeElement);
    if (currentIdx === -1) return;
    const isRtl = getComputedStyle(toolbarEl).direction === "rtl";
    let nextIdx = -1;
    if (ev.key === "ArrowRight") {
      nextIdx = (currentIdx + (isRtl ? -1 : 1) + items.length) % items.length;
    } else if (ev.key === "ArrowLeft") {
      nextIdx = (currentIdx + (isRtl ? 1 : -1) + items.length) % items.length;
    } else if (ev.key === "Home") {
      nextIdx = 0;
    } else if (ev.key === "End") {
      nextIdx = items.length - 1;
    }
    if (nextIdx >= 0) {
      ev.preventDefault();
      items[nextIdx].focus();
    }
  });
}

function startNewChat() {
  if (state.pendingPdf) {
    clearTimeout(state.pendingPdf.timerId);
    const pending = state.pendingPdf;
    state.pendingPdf = null;
    syncToolbarBusyState();
    pending.reject(new Error("Yeni sohbet başlatıldı."));
  }
  state.subtitleUi = null;
  if (state.running && state.port) {
    state.port.postMessage({ type: "cancel", requestId: state.running.requestId });
    if (!cancelQuietRun()) {
      state.running = null;
      setRunningUi(false);
    }
  }
  state.forceNewSession = true;
  state.conversationId = null;
  state.imageThread = null;
  // Yeni sohbet eklenmiş sayfa, seçim, PDF ve sekme bağlamını da bırakır (22 Kas 2026).
  state.contextItems = [];
  closeCompareDrawer();
  closeSlashMenu();
  els.chatStream.replaceChildren();
  if (els.emptyState) {
    els.emptyState.hidden = false;
    els.chatStream.appendChild(els.emptyState);
  }
  updateContextUi();
  showNotice("");
  requestWarmup(true);
}

const handledPendingActions = new Set();

/** Sağ tık menüsünden gelen seçili metni sabit bir istekle çalıştırır. Seçim kalıcı bağlama eklenmez. */
/* ---- Görselden çeviri ---- */

async function blobToBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/** Bitmap'i isteğe göre kırpar, küçültür ve JPEG olarak kodlar. Bölge 0–1 arası oranlarla verilir. */
async function encodeBitmap(bitmap, region = null) {
  const sx = region ? Math.round(region.x * bitmap.width) : 0;
  const sy = region ? Math.round(region.y * bitmap.height) : 0;
  const sw = region ? Math.max(1, Math.round(region.w * bitmap.width)) : bitmap.width;
  const sh = region ? Math.max(1, Math.round(region.h * bitmap.height)) : bitmap.height;
  const size = fitImageSize(sw, sh, IMAGE_MAX_SIDE);
  const canvas = new OffscreenCanvas(size.width, size.height);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, size.width, size.height);
  let blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.88 });
  if (blob.size > IMAGE_MAX_BYTES) {
    blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.6 });
  }
  if (blob.size > IMAGE_MAX_BYTES) throw new Error("Görüntü gönderilemeyecek kadar büyük.");
  return {
    mimeType: "image/jpeg",
    data: await blobToBase64(blob),
    thumbUrl: URL.createObjectURL(blob),
    width: size.width,
    height: size.height
  };
}

/** Sekmenin görünen alanının görüntüsünü alır. Sayfada video varsa görüntü videoya kırpılır. */
async function captureTabImage(tab) {
  let region = null;
  try {
    const [top] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: findCaptureRegionInPage
    });
    let frameHasVideo = false;
    if (top?.result?.candidates?.some((c) => c.kind === "iframe")) {
      const frames = await chrome.scripting.executeScript({
        target: { tabId: tab.id, allFrames: true },
        func: () => Boolean(document.querySelector("video"))
      });
      frameHasVideo = frames.some((f) => f.frameId !== 0 && f.result === true);
    }
    region = pickCaptureRegion(top?.result, frameHasVideo);
  } catch {
    // Sayfa okunamazsa görünen alanın tamamı gönderilir
    region = null;
  }
  const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "jpeg", quality: 92 });
  const bitmap = await createImageBitmap(await (await fetch(dataUrl)).blob());
  try {
    return { ...(await encodeBitmap(bitmap, region)), cropped: Boolean(region) };
  } finally {
    bitmap.close();
  }
}

async function imageFromUrl(srcUrl) {
  const res = await fetch(srcUrl, { credentials: "omit", cache: "force-cache" });
  if (!res.ok) throw new Error("Görsel indirilemedi.");
  const bitmap = await createImageBitmap(await res.blob());
  try {
    return await encodeBitmap(bitmap, null);
  } finally {
    bitmap.close();
  }
}

/**
 * Görseli modele gönderir ve yazısını Türkçeye çevirtir. Adres verilirse o görsel indirilir.
 * Adres yoksa ya da indirilemezse etkin sekmenin görünen alanının görüntüsü alınır.
 */
async function runImageTranslate({ focus = "", srcUrl = "", tabId = null } = {}) {
  if (isToolbarBusy()) {
    showNotice("Panel şu an başka bir işle meşgul. İş bitince yeniden deneyin.");
    return false;
  }
  if (!state.port) {
    connectNativeHost();
    showNotice("Yerel köprü henüz hazır değil, tekrar deneyin.");
    return false;
  }
  showNotice("Görüntü alınıyor…");
  let image = null;
  let label = "Görseldeki yazıyı çevir";
  try {
    if (srcUrl) {
      try {
        image = await imageFromUrl(srcUrl);
      } catch {
        image = null;
      }
    }
    if (!image) {
      const active = await refreshActiveTabMeta();
      let tab = active;
      if (tabId !== null && active?.id !== tabId) {
        tab = null;
      }
      if (!tab || !isSupportedWebUrl(tab.url)) {
        showNotice("Görüntüsü alınacak sekme öne açık olmalıdır. Sekmeye geçip yeniden deneyin.", { isError: true });
        return false;
      }
      image = await captureTabImage(tab);
      label = image.cropped ? "Videodaki yazıyı çevir" : "Ekrandaki yazıyı çevir";
    }
  } catch (err) {
    showNotice(err?.message || "Görüntü alınamadı.", { isError: true });
    return false;
  }
  const typed = String(focus || "").trim();
  const sent = await sendRunRequest(buildImagePrompt(typed), {
    userDisplayText: typed ? `${label}: ${typed.slice(0, 120)}` : label,
    image
  });
  if (!sent) URL.revokeObjectURL(image.thumbUrl);
  return sent;
}

/** Yazma kutusuna eklenen görseli tutar. Gönderilince balon aynı küçük görseli kullanır. */
function setPendingImage(image, { keepUrl = false } = {}) {
  if (state.pendingImage && !keepUrl && state.pendingImage !== image) {
    URL.revokeObjectURL(state.pendingImage.thumbUrl);
  }
  state.pendingImage = image || null;
  if (!els.imageTray) return;
  els.imageTray.hidden = !image;
  if (image) els.imageTrayThumb.src = image.thumbUrl;
  else els.imageTrayThumb.removeAttribute("src");
}

/** Yapıştırılan, sürüklenen ya da seçilen görseli küçültüp yazma kutusuna ekler. */
async function attachImageSource({ blob = null, url = "" } = {}) {
  try {
    let image = null;
    if (blob) {
      const bitmap = await createImageBitmap(blob);
      try {
        image = await encodeBitmap(bitmap, null);
      } finally {
        bitmap.close();
      }
    } else if (url) {
      image = await imageFromUrl(url);
    }
    if (!image) throw new Error("Görsel okunamadı.");
    setPendingImage(image);
    showNotice("");
    els.promptInput.focus();
    return true;
  } catch {
    showNotice("Görsel eklenemedi. PNG, JPEG ya da WebP bir görsel deneyin.", { isError: true });
    return false;
  }
}

/** Yapıştırma ya da bırakma verisinden görseli bulur. Dosya yoksa web sayfasından sürüklenen görselin adresine bakar. */
function imageSourceFromTransfer(transfer) {
  if (!transfer) return null;
  for (const file of transfer.files || []) {
    if (file.type.startsWith("image/")) return { blob: file };
  }
  for (const item of transfer.items || []) {
    if (item.kind === "file" && item.type.startsWith("image/")) {
      const file = item.getAsFile();
      if (file) return { blob: file };
    }
  }
  const html = transfer.getData?.("text/html") || "";
  const match = html.match(/<img[^>]+src=["']([^"']+)["']/i);
  const candidate = match ? match[1].replaceAll("&amp;", "&") : (transfer.getData?.("text/uri-list") || "").split("\n")[0].trim();
  if (/^(https?:|data:image\/)/i.test(candidate)) return { url: candidate };
  return null;
}

function wireImageInputs() {
  els.imageTrayRemove?.addEventListener("click", () => setPendingImage(null));
  els.addImageBtn?.addEventListener("click", () => {
    closePopovers();
    els.imageFileInput?.click();
  });
  els.imageFileInput?.addEventListener("change", async () => {
    const file = els.imageFileInput.files?.[0];
    els.imageFileInput.value = "";
    if (file) await attachImageSource({ blob: file });
  });
  document.addEventListener("paste", async (ev) => {
    const source = imageSourceFromTransfer(ev.clipboardData);
    // Düz metin yapıştırması olağan akışında kalır. Yalnız görsel dosyası yakalanır.
    if (!source?.blob) return;
    ev.preventDefault();
    await attachImageSource(source);
  });
  const card = document.querySelector(".composer-card");
  document.addEventListener("dragover", (ev) => {
    if (![...(ev.dataTransfer?.types || [])].some((t) => t === "Files" || t === "text/html" || t === "text/uri-list")) return;
    ev.preventDefault();
    card?.classList.add("is-drop-target");
  });
  document.addEventListener("dragleave", (ev) => {
    if (!ev.relatedTarget) card?.classList.remove("is-drop-target");
  });
  document.addEventListener("drop", async (ev) => {
    card?.classList.remove("is-drop-target");
    const source = imageSourceFromTransfer(ev.dataTransfer);
    if (!source) return;
    ev.preventDefault();
    await attachImageSource(source);
  });
}

async function runSelectionAction(pendingAction) {
  const action = SELECTION_ACTIONS[pendingAction.action];
  const text = String(pendingAction.selectionText || "").trim();
  if (!action || !text) {
    showNotice("Seçili metin alınamadı. Metni yeniden seçip deneyin.", { isError: true });
    return;
  }
  if (isToolbarBusy()) {
    showNotice("Panel şu an başka bir işle meşgul. İş bitince yeniden deneyin.");
    return;
  }
  let tab = null;
  try {
    tab = pendingAction.tabId !== null ? await chrome.tabs.get(pendingAction.tabId) : null;
  } catch {
    tab = null;
  }
  const item = {
    id: crypto.randomUUID(),
    kind: "selection",
    title: tab?.title || "Seçili metin",
    url: tab?.url && isSupportedWebUrl(tab.url) ? sanitizeUrlForContext(tab.url) : "",
    text
  };
  const preview = text.replace(/\s+/g, " ").slice(0, 90);
  await sendRunRequest(action.prompt, {
    overrideContextItems: [item],
    userDisplayText: `${action.label}: ${preview}${text.length > 90 ? "…" : ""}`
  });
}

async function handlePendingAction(pendingAction) {
  if (!pendingAction || !pendingAction.kind) return;
  // Aynı eylem hem iletiyle hem saklanan kayıtla gelebilir. İkincisi modeli yeniden çağırmasın.
  if (pendingAction.id) {
    if (handledPendingActions.has(pendingAction.id)) return;
    handledPendingActions.add(pendingAction.id);
  }
  await chrome.storage.session.remove("pendingAction");

  if (pendingAction.kind === "selection_run") {
    try {
      await runSelectionAction(pendingAction);
    } catch (err) {
      showNotice(err?.message || "Seçili metin işlenemedi.", { isError: true });
    }
    return;
  }

  if (pendingAction.kind === "image_translate") {
    try {
      await runImageTranslate({ srcUrl: String(pendingAction.srcUrl || ""), tabId: pendingAction.tabId ?? null });
    } catch (err) {
      showNotice(err?.message || "Görsel işlenemedi.", { isError: true });
    }
    return;
  }

  if (pendingAction.kind === "add_page_context") {
    try {
      await addCurrentPageContext();
    } catch (err) {
      showNotice(err?.message || "Sayfa bağlama eklenemedi.");
    }
    return;
  }

  if (pendingAction.kind === "ask_selection") {
    try {
      await addSelectionContext(pendingAction.selectionText || "");
      await sendRunRequest("Bu seçili metni analiz et, ana fikri ve kritik noktaları Türkçe özetle.");
    } catch (err) {
      showNotice(err?.message || "Seçili metin analiz edilemedi.");
    }
    return;
  }

  if (pendingAction.kind === "summarize_page") {
    try {
      if (await summarizeVideoInsteadOfPage()) return;
      await addCurrentPageContext();
      await sendRunRequest(QUICK_PROMPTS.summarize);
    } catch (err) {
      showNotice(err?.message || "Sayfa özetlenemedi.");
    }
  }
}

async function loadPreferences() {
  const saved = await chrome.storage.local.get([
    "selectedModel",
    "selectedPageModel",
    "theme",
    "gonderiPlatform",
    "slashCommands"
  ]);
  const model = saved.selectedModel || saved.selectedPageModel;
  if (typeof model === "string" && model) {
    state.selectedModel = model;
  }
  applyTheme(saved.theme === "dark" ? "dark" : "light");

  const platform = saved.gonderiPlatform === "threads" ? "threads" : "linkedin";
  state.gonderiPlatform = platform;
  if (els.gonderiPlatformSelect) {
    els.gonderiPlatformSelect.value = platform;
  }

  state.slashCommands = sanitizeSlashCommands(saved.slashCommands);
  if (!Array.isArray(saved.slashCommands)) {
    await chrome.storage.local.set({ slashCommands: state.slashCommands });
  }
}

function autoResizePrompt() {
  els.promptInput.style.height = "auto";
  const nextHeight = Math.min(130, Math.max(40, els.promptInput.scrollHeight));
  els.promptInput.style.height = `${nextHeight}px`;
}

async function submitComposerPrompt() {
  if (isToolbarBusy()) return;
  const text = els.promptInput.value;
  if (!text.trim() && !state.pendingImage) return;

  const parsedCmd = parseSlashCommandInput(text, state.slashCommands);
  if (parsedCmd) {
    await executeSlashCommand(parsedCmd.command, parsedCmd.args);
    return;
  }

  if (state.pendingImage) {
    // Eklenen görsel yazılan soruyla birlikte gider. Soru yoksa görseldeki yazı çevrilir.
    closeSlashMenu();
    const image = state.pendingImage;
    const typed = text.trim();
    const sentImage = await sendRunRequest(buildImagePrompt(typed), {
      userDisplayText: typed || "Görseldeki yazıyı çevir",
      image
    });
    if (sentImage) {
      setPendingImage(null, { keepUrl: true });
      els.promptInput.value = "";
      autoResizePrompt();
    }
    return;
  }

  closeSlashMenu();
  // "yarın 11'e hatırlatma ekle takvime" gibi talimat doğrudan takvim kartına gider (25 Kas 2026).
  if (looksLikeCalendarAddRequest(text)) {
    const focus = text.trim();
    const sentCal = await sendRunRequest(focus, {
      task: "takvim",
      userDisplayText: focus,
      overrideContextItems:
        state.contextItems.length > 0
          ? null
          : [{ kind: "selection", title: "Kullanıcı talimatı", url: "", text: focus }]
    });
    if (sentCal) {
      els.promptInput.value = "";
      autoResizePrompt();
    }
    return;
  }
  // Takvim hakkında soru: bağlam eklenmemişse program okunup soruyla birlikte gönderilir.
  // Süren sohbet engel değildir; "ajandada ne var" her zaman takvimi okur (26 Kas 2026).
  if (state.contextItems.length === 0 && looksLikeCalendarQuestion(text)) {
    const sentAgenda = await runCalendarQuestion(text);
    if (sentAgenda) {
      els.promptInput.value = "";
      autoResizePrompt();
    }
    return;
  }
  // Görselden sonra gelen soru, sayfa bağlamı eklenmediyse aynı görsel üzerine sorulur (14 Ara 2026).
  const thread = state.imageThread;
  if (thread && state.contextItems.length === 0 && thread.model === state.selectedModel) {
    const typed = text.trim();
    const sentFollow = await sendRunRequest(buildImagePrompt(typed), {
      userDisplayText: typed,
      image: thread.image,
      imageHistory: thread.turns.slice()
    });
    if (sentFollow) {
      els.promptInput.value = "";
      autoResizePrompt();
    }
    return;
  }
  const sent = await sendRunRequest(text, { autoAttachPageIfEmpty: false });
  if (sent) {
    els.promptInput.value = "";
    autoResizePrompt();
  }
}

function bindEvents() {
  els.newChatBtn.addEventListener("click", startNewChat);

  els.themeToggleBtn.addEventListener("click", async () => {
    const next = state.theme === "dark" ? "light" : "dark";
    applyTheme(next);
    await chrome.storage.local.set({ theme: next });
  });

  els.moreMenuBtn.addEventListener("click", (ev) => {
    ev.stopPropagation();
    const nextHidden = !els.morePopover.hidden;
    closePopovers();
    els.morePopover.hidden = nextHidden;
    els.moreMenuBtn.setAttribute("aria-expanded", String(!nextHidden));
  });

  els.addMenuBtn.addEventListener("click", (ev) => {
    ev.stopPropagation();
    const nextHidden = !els.addPopover.hidden;
    closePopovers();
    els.addPopover.hidden = nextHidden;
    els.addMenuBtn.setAttribute("aria-expanded", String(!nextHidden));
  });

  document.addEventListener("click", (ev) => {
    if (!ev.target.closest(".popover-anchor")) {
      closePopovers();
    }
  });

  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") {
      closePopovers();
      closeSlashMenu();
      closeCompareDrawer();
      closeCommandSettings();
      if (els.faz1Toolbar?.contains(document.activeElement)) {
        document.activeElement.blur();
      }
    }
  });

  els.refreshCatalogBtn.addEventListener("click", () => {
    closePopovers();
    if (!state.port) {
      connectNativeHost();
      return;
    }
    state.port.postMessage({ type: "catalog", requestId: crypto.randomUUID(), forceRefresh: true });
  });

  els.openCommandsSettingsBtn?.addEventListener("click", () => {
    openCommandSettings();
  });

  els.closeCommandsSettingsBtn?.addEventListener("click", () => {
    closeCommandSettings();
  });

  els.addCustomCommandBtn?.addEventListener("click", async () => {
    const cmdName = normalizeSlashCommandName(els.newCmdNameInput?.value || "");
    const promptText = String(els.newCmdPromptInput?.value || "").trim();
    const domains = parseDomainListInput(els.newCmdDomainsInput?.value || "");
    if (!cmdName) {
      showNotice("Geçerli bir komut adı girin (ör. /notlar).", { isError: true });
      return;
    }
    if (!promptText) {
      showNotice("Özel komut için istem metni boş olamaz.", { isError: true });
      return;
    }
    const beforeCount = state.slashCommands.length;
    const next = [
      ...state.slashCommands,
      {
        id: `custom-${crypto.randomUUID().slice(0, 8)}`,
        command: cmdName,
        label: promptText.slice(0, 50),
        kind: "prompt",
        task: null,
        promptText,
        domains,
        builtIn: false
      }
    ];
    await persistSlashCommands(next);
    if (state.slashCommands.length === beforeCount) {
      showNotice(`"${cmdName}" komutu zaten tanımlı.`, { isError: true });
      return;
    }
    if (els.newCmdNameInput) els.newCmdNameInput.value = "";
    if (els.newCmdDomainsInput) els.newCmdDomainsInput.value = "";
    if (els.newCmdPromptInput) els.newCmdPromptInput.value = "";
    showNotice("");
    renderCommandSettings();
  });

  els.resetCommandsBtn?.addEventListener("click", async () => {
    await persistSlashCommands(cloneDefaultSlashCommands());
    renderCommandSettings();
  });

  els.closeCompareDrawerBtn?.addEventListener("click", () => {
    closeCompareDrawer();
  });

  els.refreshCompareTabsBtn?.addEventListener("click", async () => {
    await refreshCompareTabs();
  });

  els.runCompareBtn?.addEventListener("click", async () => {
    await executeCompareTabs();
  });

  els.modelSelect.addEventListener("change", async () => {
    state.selectedModel = els.modelSelect.value;
    state.forceNewSession = true;
    updateContextUi();
    await chrome.storage.local.set({ selectedModel: state.selectedModel });
    requestWarmup(true);
  });

  els.togglePageBtn.addEventListener("click", async () => {
    try {
      const tab = await refreshActiveTabMeta();
      const cleanUrl = sanitizeUrlForContext(tab?.url);
      const existing = cleanUrl
        ? state.contextItems.find(
            (item) =>
              item.kind === "page" && (item.rawTabUrl === tab.url || item.url === cleanUrl)
          )
        : null;
      if (existing) {
        state.contextItems = state.contextItems.filter((item) => item.id !== existing.id);
        updateContextUi();
      } else {
        await addCurrentPageContext();
      }
    } catch (err) {
      showNotice(err?.message || "Sayfa eklenemedi.");
    }
  });

  document.addEventListener(
    "command",
    (ev) => {
      if (ev.command === "--copy" && ev.source && ev.target) {
        performCardCopy(ev.source, ev.target);
      }
    },
    true
  );

  if (!("CommandEvent" in window)) {
    document.addEventListener("click", (ev) => {
      const button = ev.target?.closest?.('button[command="--copy"]');
      if (!button) return;
      const targetId = button.getAttribute("commandfor");
      const targetEl = targetId ? document.getElementById(targetId) : null;
      if (targetEl) {
        performCardCopy(button, targetEl);
      }
    });
  }

  initToolbarKeyboardFallback(els.faz1Toolbar);

  els.bultenBtn.addEventListener("click", () => {
    runStructuredTask("bulten");
  });

  els.mevzuatBtn.addEventListener("click", () => {
    runStructuredTask("mevzuat");
  });

  els.firsatBtn.addEventListener("click", () => {
    runStructuredTask("firsat");
  });

  els.gonderiBtn?.addEventListener("click", () => {
    runStructuredTask("gonderi");
  });

  els.gonderiPlatformSelect?.addEventListener("change", async () => {
    const val = els.gonderiPlatformSelect.value === "threads" ? "threads" : "linkedin";
    state.gonderiPlatform = val;
    await chrome.storage.local.set({ gonderiPlatform: val });
  });

  els.karsilastirBtn?.addEventListener("click", async () => {
    await openCompareDrawer();
  });

  els.takvimBtn?.addEventListener("click", () => {
    runStructuredTask("takvim");
  });

  els.whatsappBtn?.addEventListener("click", () => {
    runStructuredTask("whatsapp");
  });

  els.altyaziBtn?.addEventListener("click", () => {
    runStructuredTask("altyazi");
  });

  els.videoBtn?.addEventListener("click", () => {
    runStructuredTask("video");
  });

  els.ekranBtn?.addEventListener("click", () => {
    runStructuredTask("ekran");
  });

  els.gelenBtn?.addEventListener("click", () => {
    runStructuredTask("gelen");
  });

  els.pdfBtn.addEventListener("click", async () => {
    if (isToolbarBusy()) return;
    try {
      await fetchActiveTabPdf();
    } catch (err) {
      showNotice(err?.message || "PDF okunamadı.", { isError: true });
    }
  });

  els.addPageBtn.addEventListener("click", async () => {
    closePopovers();
    try {
      await addCurrentPageContext();
    } catch (err) {
      showNotice(err?.message || "Sayfa eklenemedi.");
    }
  });

  els.addPdfBtn.addEventListener("click", async () => {
    closePopovers();
    if (isToolbarBusy()) return;
    try {
      await fetchActiveTabPdf();
    } catch (err) {
      showNotice(err?.message || "PDF okunamadı.", { isError: true });
    }
  });

  els.addSelectionBtn.addEventListener("click", async () => {
    closePopovers();
    try {
      await addSelectionContext();
    } catch (err) {
      showNotice(err?.message || "Seçim eklenemedi.");
    }
  });

  els.addLinkBtn.addEventListener("click", async () => {
    closePopovers();
    try {
      await addLinkMetaContext();
    } catch (err) {
      showNotice(err?.message || "Bağlantı eklenemedi.");
    }
  });

  els.addTabsBtn.addEventListener("click", async () => {
    closePopovers();
    try {
      await addOpenTabsContext();
    } catch (err) {
      showNotice(err?.message || "Sekmeler eklenemedi.");
    }
  });

  els.clearContextBtn.addEventListener("click", () => {
    state.contextItems = [];
    updateContextUi();
  });

  for (const btn of els.emptyState?.querySelectorAll("button[data-action]") || []) {
    btn.addEventListener("click", async () => {
      const prompt = QUICK_PROMPTS[btn.dataset.action];
      if (!prompt) return;
      if (btn.dataset.action === "summarize" && (await summarizeVideoInsteadOfPage())) return;
      await sendRunRequest(prompt, { autoAttachPageIfEmpty: true });
    });
  }

  els.promptInput.addEventListener("input", () => {
    autoResizePrompt();
    updateSlashMenu();
  });
  els.sendBtn.addEventListener("click", submitComposerPrompt);
  wireImageInputs();

  els.promptInput.addEventListener("keydown", async (ev) => {
    const menuOpen = Boolean(els.slashMenu && !els.slashMenu.hidden && state.slashSuggestions.length > 0);
    if (menuOpen) {
      if (ev.key === "ArrowDown") {
        ev.preventDefault();
        state.slashActiveIndex = (state.slashActiveIndex + 1) % state.slashSuggestions.length;
        renderSlashMenu();
        return;
      }
      if (ev.key === "ArrowUp") {
        ev.preventDefault();
        state.slashActiveIndex =
          (state.slashActiveIndex - 1 + state.slashSuggestions.length) %
          state.slashSuggestions.length;
        renderSlashMenu();
        return;
      }
      if (ev.key === "Tab") {
        ev.preventDefault();
        const chosen = state.slashSuggestions[state.slashActiveIndex];
        if (chosen) {
          els.promptInput.value = `${chosen.command} `;
          autoResizePrompt();
        }
        closeSlashMenu();
        return;
      }
      if (ev.key === "Escape") {
        ev.preventDefault();
        closeSlashMenu();
        return;
      }
      if (ev.key === "Enter" && !ev.shiftKey) {
        ev.preventDefault();
        const chosen = state.slashSuggestions[state.slashActiveIndex];
        if (chosen) {
          await executeSlashCommand(chosen, "");
        }
        return;
      }
    }

    if (ev.key === "Enter" && !ev.shiftKey) {
      ev.preventDefault();
      await submitComposerPrompt();
    }
  });

  els.stopBtn.addEventListener("click", () => {
    if (state.subtitleJob) sendSubtitleCommand("ALTYAZI_DURDUR");
    if (!state.running || !state.port) return;
    state.port.postMessage({ type: "cancel", requestId: state.running.requestId });
    finishRunningWithError("İşlem kullanıcı tarafından durduruldu.");
  });

  chrome.tabs.onActivated.addListener(async () => {
    await refreshActiveTabMeta();
  });
  chrome.tabs.onRemoved.addListener(() => {
    dropStaleSubtitleCard();
  });

  chrome.tabs.onUpdated.addListener(async (_tabId, changeInfo, tab) => {
    // Aynı sekmede başka videoya geçilince önceki videonun bitmiş altyazı kartı kaldırılır.
    if (changeInfo.url) dropStaleSubtitleCard();
    if (tab.active && (changeInfo.status === "complete" || changeInfo.title || changeInfo.url)) {
      await refreshActiveTabMeta();
    }
  });

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === "PENDING_ACTION" && message.pendingAction) {
      handlePendingAction(message.pendingAction);
    } else if (message?.type === "ALTYAZI_DURUM" && message.job) {
      onSubtitleJobBroadcast(message.job);
    }
  });
}

async function init() {
  await loadPreferences();
  bindEvents();
  connectNativeHost();
  await refreshActiveTabMeta();
  // Panel kapalıyken süren ya da biten altyazı işi varsa kartı geri getirilir.
  // Biten işin kartı yalnız video hâlâ o sekmede açıksa gelir, başka videoya geçildiyse eski kart gösterilmez.
  const lastSubtitleJob = (await sendSubtitleCommand("ALTYAZI_DURUM_SOR"))?.job || null;
  if (lastSubtitleJob) {
    if (lastSubtitleJob.status === "running" || (await subtitleJobStillOnVideo(lastSubtitleJob))) {
      renderSubtitleJob(lastSubtitleJob);
    }
  }

  const { pendingAction } = await chrome.storage.session.get("pendingAction");
  if (pendingAction) {
    await handlePendingAction(pendingAction);
  }
}

init();
