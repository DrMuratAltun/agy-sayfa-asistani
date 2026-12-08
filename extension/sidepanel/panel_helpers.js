const CONTENT_CONTEXT_KINDS = new Set(["page", "pdf", "selection"]);

export const TAB_MISMATCH_WARNING =
  "Bağlam başka sekmeye ait. Temizleyip yeniden ekleyin.";

export const BULTEN_VERIFICATION_REMINDER =
  "Birincil kaynak açılıp doğrulanmadı. issue.json'a koymadan önce kaynağı aç.";

export const MAX_COMPARE_TABS = 2;

export const ALLOWED_COMMAND_TASKS = new Set([
  "bulten",
  "mevzuat",
  "firsat",
  "gonderi",
  "sartname",
  "yanit",
  "gelen",
  "whatsapp",
  "ajanda",
  "takvim",
  "altyazi",
  "video",
  "ekran",
  "karsilastir"
]);

export const DEFAULT_SUMMARIZE_PROMPT =
  "Bu sayfa içeriğini net, yapılandırılmış biçimde Türkçe özetle. Önce 1-2 cümlelik ana fikir, ardından en önemli noktaları kısa maddeler hâlinde ver.";

export const DEFAULT_SLASH_COMMANDS = Object.freeze([
  Object.freeze({
    id: "ozet",
    command: "/özet",
    label: "Sayfayı özetle",
    kind: "prompt",
    task: null,
    promptText: DEFAULT_SUMMARIZE_PROMPT,
    domains: Object.freeze([]),
    builtIn: true
  }),
  Object.freeze({
    id: "bulten",
    command: "/bülten",
    label: "Bülten kaynak kartı çıkar",
    kind: "task",
    task: "bulten",
    promptText: "",
    domains: Object.freeze([]),
    builtIn: true
  }),
  Object.freeze({
    id: "mevzuat",
    command: "/mevzuat",
    label: "Mevzuat birincil metin kontrolü",
    kind: "task",
    task: "mevzuat",
    promptText: "",
    domains: Object.freeze(["mevzuat.gov.tr", "resmigazete.gov.tr"]),
    builtIn: true
  }),
  Object.freeze({
    id: "firsat",
    command: "/fırsat",
    label: "Fırsat taslağı (YZO İşler Sheet TSV)",
    kind: "task",
    task: "firsat",
    promptText: "",
    domains: Object.freeze([]),
    builtIn: true
  }),
  Object.freeze({
    id: "gonderi",
    command: "/gönderi",
    label: "LinkedIn / Threads gönderi taslağı",
    kind: "task",
    task: "gonderi",
    promptText: "",
    domains: Object.freeze([]),
    builtIn: true
  }),
  Object.freeze({
    id: "sartname",
    command: "/şartname",
    label: "Şartname ve ihale kontrol listesi",
    kind: "task",
    task: "sartname",
    promptText: "",
    domains: Object.freeze(["ekap.kik.gov.tr", "ilan.gov.tr"]),
    builtIn: true
  }),
  Object.freeze({
    id: "yanit",
    command: "/yanıt",
    label: "Yazışmaya yanıt taslağı",
    kind: "task",
    task: "yanit",
    promptText: "",
    domains: Object.freeze(["mail.google.com", "web.whatsapp.com"]),
    builtIn: true
  }),
  Object.freeze({
    id: "gelen",
    command: "/gelen",
    label: "Okunmamış e-postaları özetle",
    kind: "task",
    task: "gelen",
    promptText: "",
    domains: Object.freeze(["mail.google.com"]),
    builtIn: true
  }),
  Object.freeze({
    id: "whatsapp",
    command: "/whatsapp",
    label: "Okunmamış WhatsApp sohbetlerini özetle",
    kind: "task",
    task: "whatsapp",
    promptText: "",
    domains: Object.freeze(["web.whatsapp.com"]),
    builtIn: true
  }),
  Object.freeze({
    id: "altyazi",
    command: "/altyazi",
    label: "Videoya Türkçe altyazı çıkar",
    kind: "task",
    task: "altyazi",
    promptText: "",
    domains: Object.freeze(["youtube.com"]),
    builtIn: true
  }),
  Object.freeze({
    id: "video",
    command: "/video",
    label: "Videoyu özetle ya da videoya soru sor",
    kind: "task",
    task: "video",
    promptText: "",
    domains: Object.freeze(["youtube.com"]),
    builtIn: true
  }),
  Object.freeze({
    id: "ekran",
    command: "/ekran",
    label: "Ekrandaki ya da videodaki yazıyı Türkçeye çevir",
    kind: "task",
    task: "ekran",
    promptText: "",
    domains: Object.freeze([]),
    builtIn: true
  }),
  Object.freeze({
    id: "ajanda",
    command: "/ajanda",
    label: "Takvimdeki etkinlikleri sor",
    kind: "task",
    task: "ajanda",
    promptText: "",
    domains: Object.freeze(["calendar.google.com"]),
    builtIn: true
  }),
  Object.freeze({
    id: "takvim",
    command: "/takvim",
    label: "Sayfadaki etkinliği takvime ekle",
    kind: "task",
    task: "takvim",
    promptText: "",
    domains: Object.freeze(["mail.google.com", "web.whatsapp.com"]),
    builtIn: true
  }),
  Object.freeze({
    id: "karsilastir",
    command: "/karşılaştır",
    label: "İki açık sekmeyi karşılaştır",
    kind: "task",
    task: "karsilastir",
    promptText: "",
    domains: Object.freeze([]),
    builtIn: true
  })
]);

/** Serbest istem takvim hakkında bir soru mu? Ekleme talimatı buraya girmez. */
export function looksLikeCalendarQuestion(text) {
  const folded = foldTurkish(String(text || "")).replace(/\s+/g, " ").trim();
  if (!folded || folded.length > 400 || folded.startsWith("/")) return false;
  if (looksLikeCalendarAddRequest(text)) return false;
  return /(^|[^a-z])(takvim|ajanda)/.test(folded);
}

/** Serbest istem "takvime ekle" niyeti taşıyor mu? Soru cümleleri ("takvimde ne var") eşleşmez. */
export function looksLikeCalendarAddRequest(text) {
  const folded = foldTurkish(String(text || "")).replace(/\s+/g, " ").trim();
  if (!folded || folded.length > 400 || folded.startsWith("/")) return false;
  return /(^|[^a-z])(takvim|ajanda)/.test(folded) && /(^|[^a-z])(ekle|kaydet|olustur|koy|yaz)/.test(folded);
}

export function trLower(text) {
  return String(text || "")
    .replace(/I/g, "ı")
    .replace(/İ/g, "i")
    .toLowerCase();
}

export function foldTurkish(text) {
  return trLower(text)
    .replace(/ç/g, "c")
    .replace(/ğ/g, "g")
    .replace(/ı/g, "i")
    .replace(/ö/g, "o")
    .replace(/ş/g, "s")
    .replace(/ü/g, "u");
}

export function sanitizeUrlForContext(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || ""));
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return "";
    }
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return "";
  }
}

export function extractHostnameFromUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || ""));
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return "";
    }
    return String(parsed.hostname || "").toLowerCase().replace(/\.+$/, "");
  } catch {
    return "";
  }
}

export function normalizeDomainPattern(rawDomain) {
  let candidate = String(rawDomain || "").trim();
  if (!candidate) return "";
  if (/^https?:\/\//i.test(candidate)) {
    candidate = extractHostnameFromUrl(candidate);
  } else {
    candidate = candidate.split("/")[0].split(":")[0];
  }
  candidate = candidate.toLowerCase().replace(/^\*+\./, "").replace(/^\.+|\.+$/g, "");
  if (!candidate || /\s/.test(candidate) || !/^[a-z0-9.-]+$/.test(candidate)) {
    return "";
  }
  return candidate;
}

export function parseDomainListInput(rawInput) {
  const parts = Array.isArray(rawInput)
    ? rawInput
    : String(rawInput || "").split(/[,\n;]+/);
  const result = [];
  const seen = new Set();
  for (const part of parts) {
    const clean = normalizeDomainPattern(part);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      result.push(clean);
    }
  }
  return result;
}

export function domainMatchesHost(hostname, domainPattern) {
  const host = String(hostname || "").trim().toLowerCase().replace(/\.+$/, "");
  const pat = normalizeDomainPattern(domainPattern);
  if (!host || !pat) return false;
  return host === pat || host.endsWith(`.${pat}`);
}

export function normalizeSlashCommandName(rawName) {
  const cleaned = String(rawName || "").trim().replace(/\s+/g, "");
  if (!cleaned) return "";
  const withSlash = cleaned.startsWith("/") ? cleaned : `/${cleaned}`;
  if (withSlash.length < 2) return "";
  return withSlash;
}

export function cloneDefaultSlashCommands() {
  return DEFAULT_SLASH_COMMANDS.map((cmd) => ({
    ...cmd,
    domains: [...cmd.domains]
  }));
}

export function sanitizeSlashCommands(rawList) {
  const defaults = cloneDefaultSlashCommands();
  if (!Array.isArray(rawList) || rawList.length === 0) {
    return defaults;
  }

  const byId = new Map();
  const byFoldedName = new Map();
  for (const raw of rawList) {
    if (!raw || typeof raw !== "object") continue;
    const id = typeof raw.id === "string" ? raw.id.trim() : "";
    const normalizedName = normalizeSlashCommandName(raw.command);
    if (id && !byId.has(id)) {
      byId.set(id, raw);
    }
    if (normalizedName) {
      const key = foldTurkish(normalizedName);
      if (!byFoldedName.has(key)) {
        byFoldedName.set(key, raw);
      }
    }
  }

  const sanitized = [];
  const usedFoldedNames = new Set();

  for (const def of defaults) {
    const saved = byId.get(def.id) || byFoldedName.get(foldTurkish(def.command));
    const domains =
      saved && Array.isArray(saved.domains)
        ? parseDomainListInput(saved.domains)
        : [...def.domains];
    const promptText =
      def.kind === "prompt" && saved && typeof saved.promptText === "string" && saved.promptText.trim()
        ? saved.promptText.trim()
        : def.promptText;
    sanitized.push({
      id: def.id,
      command: def.command,
      label: def.label,
      kind: def.kind,
      task: def.task,
      promptText,
      domains,
      builtIn: true
    });
    usedFoldedNames.add(foldTurkish(def.command));
  }

  for (const raw of rawList) {
    if (!raw || typeof raw !== "object" || raw.builtIn) continue;
    const cmdName = normalizeSlashCommandName(raw.command);
    if (!cmdName) continue;
    const folded = foldTurkish(cmdName);
    if (usedFoldedNames.has(folded)) continue;
    const promptText = typeof raw.promptText === "string" ? raw.promptText.trim() : "";
    if (!promptText) continue;
    const label =
      typeof raw.label === "string" && raw.label.trim()
        ? raw.label.trim().slice(0, 80)
        : cmdName.slice(1);
    const id =
      typeof raw.id === "string" && raw.id.trim()
        ? raw.id.trim()
        : `custom-${folded.slice(1)}`;
    usedFoldedNames.add(folded);
    sanitized.push({
      id,
      command: cmdName,
      label,
      kind: "prompt",
      task: null,
      promptText,
      domains: parseDomainListInput(raw.domains || []),
      builtIn: false
    });
  }

  return sanitized;
}

export function rankSlashCommands(commands, inputText, activeUrl = "") {
  const raw = String(inputText || "");
  if (!raw.startsWith("/")) return [];
  // Once user types whitespace after command name, close autocomplete suggestions
  if (/\s/.test(raw)) return [];

  const list = Array.isArray(commands) ? commands : DEFAULT_SLASH_COMMANDS;
  const prefixRaw = raw.slice(1);
  const prefixLower = trLower(prefixRaw);
  const prefixFolded = foldTurkish(prefixRaw);
  const host = extractHostnameFromUrl(activeUrl);

  const promoted = [];
  const regular = [];

  for (const cmd of list) {
    if (!cmd || typeof cmd.command !== "string" || !cmd.command.startsWith("/")) continue;
    const nameBody = cmd.command.slice(1);
    const matches =
      prefixRaw === "" ||
      trLower(nameBody).startsWith(prefixLower) ||
      foldTurkish(nameBody).startsWith(prefixFolded);
    if (!matches) continue;

    const isPromoted = Boolean(
      host && Array.isArray(cmd.domains) && cmd.domains.some((d) => domainMatchesHost(host, d))
    );
    const entry = { ...cmd, promoted: isPromoted };
    if (isPromoted) {
      promoted.push(entry);
    } else {
      regular.push(entry);
    }
  }

  return [...promoted, ...regular];
}

export function parseSlashCommandInput(inputText, commands = DEFAULT_SLASH_COMMANDS) {
  const trimmed = String(inputText || "").trim();
  if (!trimmed.startsWith("/")) return null;
  const match = trimmed.match(/^(\/\S+)(?:\s+([\s\S]*))?$/);
  if (!match) return null;

  const token = match[1];
  const args = String(match[2] || "").trim();
  const list = Array.isArray(commands) ? commands : DEFAULT_SLASH_COMMANDS;

  const tokenLower = trLower(token);
  let matched = list.find((cmd) => cmd && trLower(cmd.command) === tokenLower);
  if (!matched) {
    const tokenFolded = foldTurkish(token);
    matched = list.find((cmd) => cmd && foldTurkish(cmd.command) === tokenFolded);
  }
  if (!matched) return null;

  const isTask = matched.kind === "task" && ALLOWED_COMMAND_TASKS.has(matched.task);
  return {
    command: {
      ...matched,
      kind: isTask ? "task" : "prompt",
      task: isTask ? matched.task : null
    },
    args
  };
}

export function buildSlashCommandPrompt(cmd, args = "") {
  const base = String(cmd?.promptText || "").trim();
  const extra = String(args || "").trim();
  if (base && extra) {
    return `${base}\n\nEk odak: ${extra}`;
  }
  return base || extra;
}

export function filterHttpTabs(tabs) {
  const list = Array.isArray(tabs) ? tabs : [];
  const filtered = [];
  for (const tab of list) {
    if (!tab || tab.id === undefined || tab.id === null) continue;
    const cleanUrl = sanitizeUrlForContext(tab.url || "");
    if (!cleanUrl) continue;
    filtered.push({
      id: tab.id,
      title: String(tab.title || cleanUrl).trim(),
      url: cleanUrl,
      rawUrl: String(tab.url || ""),
      active: Boolean(tab.active)
    });
  }
  return filtered;
}

export function toggleCompareTabSelection(selectedIds, tabId, maxTabs = MAX_COMPARE_TABS) {
  const current = Array.isArray(selectedIds) ? [...selectedIds] : [];
  const idx = current.indexOf(tabId);
  if (idx >= 0) {
    current.splice(idx, 1);
    return { ok: true, selectedIds: current, error: "" };
  }
  if (current.length >= maxTabs) {
    return {
      ok: false,
      selectedIds: current,
      error: `En çok ${maxTabs} sekme seçilebilir.`
    };
  }
  current.push(tabId);
  return { ok: true, selectedIds: current, error: "" };
}

export function preTrimContextItemsFair(items, budget) {
  const validItems = (Array.isArray(items) ? items : [])
    .map((item) => ({
      kind: item.kind,
      title: String(item.title || "").slice(0, 200),
      url: sanitizeUrlForContext(item.url || ""),
      text: String(item.text || "")
    }))
    .filter((item) => item.text.trim().length > 0);

  const cap = Math.max(0, Number(budget) || 0);
  if (validItems.length === 0 || cap <= 0) return [];

  const allocations = new Map();
  let remaining = cap;
  let pending = validItems.map((_, idx) => idx);

  while (pending.length > 0 && remaining > 0) {
    const share = Math.floor(remaining / pending.length);
    const fitted = pending.filter((idx) => validItems[idx].text.length <= share);
    if (fitted.length === 0) {
      const extra = remaining % pending.length;
      pending.forEach((idx, pos) => {
        allocations.set(idx, share + (pos < extra ? 1 : 0));
      });
      remaining = 0;
      break;
    }
    for (const idx of fitted) {
      const len = validItems[idx].text.length;
      allocations.set(idx, len);
      remaining -= len;
    }
    const fittedSet = new Set(fitted);
    pending = pending.filter((idx) => !fittedSet.has(idx));
  }

  const trimmed = [];
  validItems.forEach((item, idx) => {
    const alloc = allocations.get(idx) || 0;
    if (alloc <= 0) return;
    trimmed.push({
      kind: item.kind,
      title: item.title,
      url: item.url,
      text: item.text.length <= alloc ? item.text : item.text.slice(0, alloc)
    });
  });
  return trimmed;
}

export function contextItemMatchesTabUrl(item, activeTabUrl) {
  const activeClean = sanitizeUrlForContext(activeTabUrl);
  if (!activeClean || !item) return false;
  const rawClean = item.rawTabUrl ? sanitizeUrlForContext(item.rawTabUrl) : "";
  const urlClean = item.url ? sanitizeUrlForContext(item.url) : "";
  return (
    (Boolean(rawClean) && rawClean === activeClean) ||
    (Boolean(urlClean) && urlClean === activeClean)
  );
}

export function validateContextForActiveTab(contextItems, activeTabUrl) {
  const items = Array.isArray(contextItems) ? contextItems : [];
  const contentItems = items.filter((it) => it && CONTENT_CONTEXT_KINDS.has(it.kind));
  if (contentItems.length === 0) {
    return {
      ok: true,
      hasContentItems: false,
      hasMatchingPage: false,
      error: ""
    };
  }

  const matching = contentItems.filter((it) => contextItemMatchesTabUrl(it, activeTabUrl));
  if (matching.length === 0) {
    return {
      ok: false,
      hasContentItems: true,
      hasMatchingPage: false,
      error: TAB_MISMATCH_WARNING
    };
  }

  return {
    ok: true,
    hasContentItems: true,
    hasMatchingPage: matching.some((it) => it.kind === "page"),
    error: ""
  };
}

export function extractCopyTargetText(targetEl) {
  if (!targetEl) return "";
  const tag = String(targetEl.tagName || "").toUpperCase();
  const matches =
    typeof targetEl.matches === "function"
      ? (selector) => targetEl.matches(selector)
      : null;

  if (tag === "INPUT" || tag === "TEXTAREA" || (matches && matches("input, textarea"))) {
    return String(targetEl.value ?? "");
  }
  if (tag === "CODE" || tag === "PRE" || (matches && matches("code, pre"))) {
    return String(targetEl.textContent ?? "");
  }
  return String(targetEl.innerText ?? targetEl.textContent ?? "").trim();
}

export function formatBultenPublishedDate(card) {
  const raw = card?.source_published_at;
  if (typeof raw === "string" && raw.trim()) {
    return raw.trim();
  }
  return "sayfada yok";
}

export function formatPdfErrorMessage(code, fallbackMessage = "") {
  if (code === "PDF_SANDBOX_MISSING") {
    return "PDF güvenlik kutusu (sandbox) bulunamadığı için PDF okunamadı. /usr/bin/sandbox-exec ve host/pdftotext.sb dosyalarını kontrol edin.";
  }
  const msg = String(fallbackMessage || "").trim();
  return msg || "PDF okunamadı.";
}

export const TASK_ICON_SPECS = Object.freeze({
  bulten: Object.freeze([
    Object.freeze({
      tag: "path",
      attrs: Object.freeze({
        d: "M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2"
      })
    }),
    Object.freeze({ tag: "path", attrs: Object.freeze({ d: "M18 14h-8" }) }),
    Object.freeze({ tag: "path", attrs: Object.freeze({ d: "M15 18h-5" }) }),
    Object.freeze({
      tag: "rect",
      attrs: Object.freeze({ x: "10", y: "6", width: "8", height: "4", rx: "1" })
    })
  ]),
  mevzuat: Object.freeze([
    Object.freeze({ tag: "path", attrs: Object.freeze({ d: "M12 3v18" }) }),
    Object.freeze({ tag: "path", attrs: Object.freeze({ d: "M8 21h8" }) }),
    Object.freeze({ tag: "path", attrs: Object.freeze({ d: "M5 7h14" }) }),
    Object.freeze({ tag: "path", attrs: Object.freeze({ d: "M5 7l-2.5 6a3 3 0 0 0 5 0L5 7Z" }) }),
    Object.freeze({ tag: "path", attrs: Object.freeze({ d: "M19 7l-2.5 6a3 3 0 0 0 5 0L19 7Z" }) })
  ]),
  firsat: Object.freeze([
    Object.freeze({ tag: "circle", attrs: Object.freeze({ cx: "12", cy: "12", r: "9" }) }),
    Object.freeze({ tag: "circle", attrs: Object.freeze({ cx: "12", cy: "12", r: "5" }) }),
    Object.freeze({ tag: "circle", attrs: Object.freeze({ cx: "12", cy: "12", r: "1.5" }) })
  ]),
  pdf: Object.freeze([
    Object.freeze({
      tag: "path",
      attrs: Object.freeze({ d: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" })
    }),
    Object.freeze({ tag: "polyline", attrs: Object.freeze({ points: "14 2 14 8 20 8" }) }),
    Object.freeze({ tag: "line", attrs: Object.freeze({ x1: "8", y1: "13", x2: "16", y2: "13" }) }),
    Object.freeze({ tag: "line", attrs: Object.freeze({ x1: "8", y1: "17", x2: "13", y2: "17" }) })
  ]),
  gonderi: Object.freeze([
    Object.freeze({ tag: "path", attrs: Object.freeze({ d: "M22 2L11 13" }) }),
    Object.freeze({ tag: "path", attrs: Object.freeze({ d: "M22 2L15 22L11 13L2 9L22 2Z" }) })
  ]),
  takvim: Object.freeze([
    Object.freeze({
      tag: "rect",
      attrs: Object.freeze({ x: "3", y: "4.5", width: "18", height: "16.5", rx: "2" })
    }),
    Object.freeze({ tag: "path", attrs: Object.freeze({ d: "M3 9.5h18" }) }),
    Object.freeze({ tag: "path", attrs: Object.freeze({ d: "M8 2.5v4" }) }),
    Object.freeze({ tag: "path", attrs: Object.freeze({ d: "M16 2.5v4" }) }),
    Object.freeze({ tag: "path", attrs: Object.freeze({ d: "M12 13v5" }) }),
    Object.freeze({ tag: "path", attrs: Object.freeze({ d: "M9.5 15.5h5" }) })
  ]),
  altyazi: Object.freeze([
    Object.freeze({
      tag: "rect",
      attrs: Object.freeze({ x: "2.5", y: "5", width: "19", height: "14", rx: "2" })
    }),
    Object.freeze({ tag: "path", attrs: Object.freeze({ d: "M10.5 10.5a2.2 2.2 0 1 0 0 3" }) }),
    Object.freeze({ tag: "path", attrs: Object.freeze({ d: "M16.5 10.5a2.2 2.2 0 1 0 0 3" }) })
  ]),
  video: Object.freeze([
    Object.freeze({
      tag: "rect",
      attrs: Object.freeze({ x: "2.5", y: "5", width: "19", height: "14", rx: "2" })
    }),
    Object.freeze({ tag: "path", attrs: Object.freeze({ d: "M10 9.5v5l4.5-2.5z" }) })
  ]),
  ekran: Object.freeze([
    Object.freeze({ tag: "path", attrs: Object.freeze({ d: "M4 8V6a2 2 0 0 1 2-2h2" }) }),
    Object.freeze({ tag: "path", attrs: Object.freeze({ d: "M16 4h2a2 2 0 0 1 2 2v2" }) }),
    Object.freeze({ tag: "path", attrs: Object.freeze({ d: "M20 16v2a2 2 0 0 1-2 2h-2" }) }),
    Object.freeze({ tag: "path", attrs: Object.freeze({ d: "M8 20H6a2 2 0 0 1-2-2v-2" }) }),
    Object.freeze({ tag: "path", attrs: Object.freeze({ d: "M8 11.5h8" }) }),
    Object.freeze({ tag: "path", attrs: Object.freeze({ d: "M10 15h4" }) })
  ]),
  whatsapp: Object.freeze([
    Object.freeze({
      tag: "path",
      attrs: Object.freeze({ d: "M21 11.5a8.5 8.5 0 0 1-12.6 7.4L3 20.5l1.7-5A8.5 8.5 0 1 1 21 11.5Z" })
    }),
    Object.freeze({ tag: "path", attrs: Object.freeze({ d: "M9 10.5h6" }) }),
    Object.freeze({ tag: "path", attrs: Object.freeze({ d: "M9 13.5h4" }) })
  ]),
  gelen: Object.freeze([
    Object.freeze({
      tag: "rect",
      attrs: Object.freeze({ x: "2.5", y: "5", width: "19", height: "14", rx: "2" })
    }),
    Object.freeze({ tag: "path", attrs: Object.freeze({ d: "M3 7.5l9 6 9-6" }) })
  ]),
  karsilastir: Object.freeze([
    Object.freeze({ tag: "path", attrs: Object.freeze({ d: "M16 3l4 4-4 4" }) }),
    Object.freeze({ tag: "path", attrs: Object.freeze({ d: "M20 7H4" }) }),
    Object.freeze({ tag: "path", attrs: Object.freeze({ d: "M8 21l-4-4 4-4" }) }),
    Object.freeze({ tag: "path", attrs: Object.freeze({ d: "M4 17h16" }) })
  ])
});

/**
 * Markdown yanıtı WhatsApp ve benzeri mesajlaşma uygulamalarının biçimine çevirir.
 * Kalın *x*, italik _x_, madde "• ", bağlantı "metin (adres)" olur. Kod blokları korunur.
 */
export function markdownToShareText(markdown) {
  const src = String(markdown || "").replace(/\r\n?/g, "\n");
  const parts = src.split(/(```[\s\S]*?```)/);
  const BOLD = "\u0001";
  const out = parts.map((part, idx) => {
    if (idx % 2 === 1) return part;
    let t = part;
    t = t.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_m, alt) => (alt ? `[Görsel: ${alt}]` : ""));
    t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, label, url) =>
      label.trim() === url.trim() ? url : `${label} (${url})`
    );
    t = t.replace(/^[ \t]{0,3}#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*$/gm, `${BOLD}$1${BOLD}`);
    t = t.replace(/^([ \t]*)[*+-][ \t]+/gm, "$1• ");
    t = t.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, `${BOLD}$1${BOLD}`);
    t = t.replace(/__(?=\S)([\s\S]*?\S)__/g, `${BOLD}$1${BOLD}`);
    t = t.replace(/(^|[^\w*])\*(?=\S)([^*\n]*?\S)\*(?!\w)/g, "$1_$2_");
    t = t.replace(new RegExp(`${BOLD}${BOLD}`, "g"), "");
    t = t.replace(new RegExp(BOLD, "g"), "*");
    t = t.replace(/^[ \t]*(?:-{3,}|\*{3,}|_{3,})[ \t]*$/gm, "");
    return t;
  });
  return out.join("").replace(/\n{3,}/g, "\n\n").trim();
}

export function buildWhatsAppShareUrl(text) {
  return `https://wa.me/?text=${encodeURIComponent(String(text || ""))}`;
}

export const MAX_CHILD_FRAMES = 3;
export const MIN_CHILD_FRAME_CHARS = 200;
const MAX_MERGED_LINKS = 40;

const originOf = (rawUrl) => {
  try {
    return new URL(String(rawUrl || "")).origin;
  } catch {
    return "";
  }
};

/**
 * chrome.scripting.executeScript({allFrames:true}) sonuçlarını tek sayfa görüntüsüne birleştirir.
 * Yalnız üst çerçeveyle aynı kökenli, görünür ve dolu alt çerçeveler eklenir.
 */
export function mergeFrameSnapshots(results) {
  const list = Array.isArray(results) ? results : [];
  const top = list.find((r) => r && r.frameId === 0)?.result;
  if (!top || !top.ok) return top || null;
  const topOrigin = originOf(top.url);
  if (!topOrigin || topOrigin === "null") return top;

  const children = list
    .filter((r) => r && r.frameId !== 0 && r.result && r.result.ok && r.result.isChildFrame)
    .map((r) => r.result)
    .filter((snap) => originOf(snap.url) === topOrigin)
    .filter((snap) => String(snap.pageText || "").trim().length >= MIN_CHILD_FRAME_CHARS)
    .sort((a, b) => String(b.pageText).length - String(a.pageText).length)
    .slice(0, MAX_CHILD_FRAMES);
  if (children.length === 0) return top;

  const texts = [top.pageText, ...children.map((c) => c.pageText)]
    .map((t) => String(t || "").trim())
    .filter(Boolean);
  const links = [];
  const seen = new Set();
  for (const snap of [top, ...children]) {
    for (const link of Array.isArray(snap.links) ? snap.links : []) {
      if (links.length >= MAX_MERGED_LINKS) break;
      if (!link || !link.url || seen.has(link.url)) continue;
      seen.add(link.url);
      links.push(link);
    }
  }
  const pageText = texts.join("\n\n");
  return {
    ...top,
    selectionText: top.selectionText || children.find((c) => c.selectionText)?.selectionText || "",
    pageText,
    links,
    rawPageLength: pageText.length,
    hiddenCharsRemoved: [top, ...children].reduce((n, c) => n + (Number(c.hiddenCharsRemoved) || 0), 0),
    childFrameCount: children.length
  };
}

/** Parçalı gelen PDF metnini birleştirir. Parça sayısı ya da uzunluk tutmazsa null döner. */
export function assemblePdfChunks(chunks, chunkCount, textChars) {
  const count = Number(chunkCount) || 0;
  if (!Array.isArray(chunks) || count <= 0 || chunks.length !== count) return null;
  for (let i = 0; i < count; i += 1) {
    if (typeof chunks[i] !== "string") return null;
  }
  const joined = chunks.join("");
  return joined.length === Number(textChars) ? joined : null;
}

/* Gmail okunmamışlar: Gmail'in kendi Atom akışı okunur, sayfa sınıf adlarına bağlı değildir (25 Kas 2026). */
export const GMAIL_ORIGIN = "https://mail.google.com";
export const GMAIL_FEED_PRIMARY_LABEL = "%5Esq_ig_i_personal";
export const GMAIL_MAX_ROWS = 20;
const GMAIL_FIELD_CAPS = Object.freeze({ sender: 90, subject: 160, snippet: 240 });

export function gmailAccountIndexFromUrl(url) {
  const m = /^https:\/\/mail\.google\.com\/mail\/u\/(\d{1,2})(?:[/?#]|$)/.exec(String(url || ""));
  return m ? Number(m[1]) : 0;
}

export function buildGmailFeedUrl(accountIndex = 0, label = "") {
  const idx = Number.isInteger(accountIndex) && accountIndex >= 0 && accountIndex < 100 ? accountIndex : 0;
  return `${GMAIL_ORIGIN}/mail/u/${idx}/feed/atom${label ? `/${label}` : ""}`;
}

function decodeXmlEntities(text) {
  return String(text || "")
    .replace(/&#x([0-9a-f]{1,6});/gi, (_m, hex) => String.fromCodePoint(parseInt(hex, 16) || 0xfffd))
    .replace(/&#(\d{1,7});/g, (_m, dec) => String.fromCodePoint(Number(dec) || 0xfffd))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function xmlTagText(block, tag) {
  const m = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`).exec(block);
  return m ? decodeXmlEntities(m[1]).trim() : "";
}

/** Gmail Atom akışını ayrıştırır. Akış değilse (ör. giriş sayfası) null döner. */
export function parseGmailAtomFeed(xml) {
  const src = String(xml || "");
  if (!/<feed[\s>]/.test(src)) return null;
  const blocks = src.split(/<entry>/).slice(1).map((b) => b.split("</entry>")[0]);
  const entries = blocks.map((block) => {
    const href = decodeXmlEntities((/<link[^>]*\shref="([^"]*)"/.exec(block) || ["", ""])[1]);
    return {
      title: xmlTagText(block, "title"),
      summary: xmlTagText(block, "summary"),
      authorName: xmlTagText(block, "name"),
      authorEmail: xmlTagText(block, "email"),
      issued: xmlTagText(block, "issued"),
      link: href.startsWith(`${GMAIL_ORIGIN}/`) ? href : ""
    };
  });
  const full = Number((/<fullcount>(\d+)<\/fullcount>/.exec(src) || ["", ""])[1]);
  return { fullcount: Number.isFinite(full) ? full : entries.length, entries };
}

function cleanGmailField(value, cap) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .replace(/ \| /g, " / ")
    .trim()
    .slice(0, cap);
}

function formatGmailDate(issued) {
  const d = new Date(issued);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** Ayrıştırılmış akıştan host'un numarayla eşlediği bağlam metnini ve bağlantı tablosunu kurar. */
export function buildGmailUnreadContext(feed, accountIndex = 0) {
  const entries = (feed?.entries || []).slice(0, GMAIL_MAX_ROWS);
  const links = {};
  const lines = ["Gmail okunmamış e-postalar", `Toplam okunmamış: ${Math.max(feed?.fullcount || 0, entries.length)}`];
  entries.forEach((entry, idx) => {
    const no = idx + 1;
    const name = cleanGmailField(entry.authorName, GMAIL_FIELD_CAPS.sender);
    const email = cleanGmailField(entry.authorEmail, GMAIL_FIELD_CAPS.sender);
    const sender = name && email ? `${name} <${email}>` : name || email || "Bilinmeyen gönderen";
    const subject = cleanGmailField(entry.title, GMAIL_FIELD_CAPS.subject) || "(konu yok)";
    const snippet = cleanGmailField(entry.summary, GMAIL_FIELD_CAPS.snippet);
    lines.push(
      `[${no}] Gönderen: ${sender} | Tarih: ${formatGmailDate(entry.issued)} | Konu: ${subject} | Ön izleme: ${snippet}`
    );
    if (entry.link) links[no] = entry.link;
  });
  return {
    count: entries.length,
    fullcount: Math.max(feed?.fullcount || 0, entries.length),
    links,
    item: {
      kind: "page",
      title: "Gmail okunmamış e-postalar",
      url: `${GMAIL_ORIGIN}/mail/u/${accountIndex}/`,
      text: lines.join("\n")
    }
  };
}

/* WhatsApp okunmamışlar ve takvim programı: satırlar sayfadan okunur, bağlam metni burada kurulur. */
export const WHATSAPP_ORIGIN = "https://web.whatsapp.com";
export const CALENDAR_ORIGIN = "https://calendar.google.com";
export const CALENDAR_AGENDA_URL = `${CALENDAR_ORIGIN}/calendar/u/0/r/agenda`;
export const WHATSAPP_MAX_ROWS = 30;
export const CALENDAR_MAX_EVENTS = 80;
export const CALENDAR_ANSWER_STYLE =
  "Yanıtı kısa tut. Liste gerekiyorsa her etkinlik tek satır olsun, iç içe madde kullanma. Bağlamda olmayan etkinlik ekleme.";

/** WhatsApp sohbet satırlarından host'un Gmail ile aynı kalıpta eşlediği bağlamı kurar. */
export function buildWhatsAppUnreadContext(rawRows) {
  const rows = (Array.isArray(rawRows) ? rawRows : [])
    .filter((row) => row && String(row.name || "").trim())
    .slice(0, WHATSAPP_MAX_ROWS);
  const lines = ["WhatsApp okunmamış sohbetler", `Toplam okunmamış: ${rows.length}`];
  rows.forEach((row, idx) => {
    const count = Number.isFinite(Number(row.count)) && Number(row.count) > 0 ? Math.floor(Number(row.count)) : 1;
    lines.push(
      `[${idx + 1}] Gönderen: ${cleanGmailField(row.name, GMAIL_FIELD_CAPS.sender)} | Tarih: ${cleanGmailField(row.time, 30)} | ` +
        `Konu: ${count} okunmamış mesaj | Ön izleme: ${cleanGmailField(row.preview, GMAIL_FIELD_CAPS.snippet)}`
    );
  });
  return {
    count: rows.length,
    item: { kind: "page", title: "WhatsApp okunmamış sohbetler", url: `${WHATSAPP_ORIGIN}/`, text: lines.join("\n") }
  };
}

const TR_MONTHS = Object.freeze([
  "ocak", "şubat", "mart", "nisan", "mayıs", "haziran",
  "temmuz", "ağustos", "eylül", "ekim", "kasım", "aralık"
]);
const TR_WEEKDAYS = Object.freeze(["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"]);

function toMinutes(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ""));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/**
 * Takvim etkinlik düğmesinin erişilebilirlik etiketini ayrıştırır.
 * Etiketin ilk parçası saat, son parçası tarihtir. Başlık düğmenin görünen metninden gelir.
 */
export function parseCalendarEvent(raw) {
  const label = String(raw?.label ?? raw ?? "").replace(/\s+/g, " ").trim();
  if (!label) return null;
  const first = label.indexOf(", ");
  const last = label.lastIndexOf(", ");
  const timePart = first > 0 ? label.slice(0, first) : "";
  const dateText = last > first ? label.slice(last + 2) : "";
  const middle = last > first ? label.slice(first + 2, last) : label;
  const times = timePart.match(/\d{1,2}:\d{2}/g) || [];
  const start = times[0] || "";
  const end = times[1] || "";
  const placeAt = middle.lastIndexOf(", Yer: ");
  const place = placeAt >= 0 ? middle.slice(placeAt + 7).trim() : "";
  const title =
    String(raw?.title || "").replace(/\s+/g, " ").trim() ||
    (placeAt >= 0 ? middle.slice(0, placeAt) : middle).split(", ")[0].trim();
  const dm = /^(\d{1,2})\s+(\S+)\s+(\d{4})$/.exec(dateText);
  const month = dm ? TR_MONTHS.indexOf(trLower(dm[2])) : -1;
  let dateKey =
    dm && month >= 0 ? `${dm[3]}-${String(month + 1).padStart(2, "0")}-${String(dm[1]).padStart(2, "0")}` : "";
  let shownDate = dateText || "Tarihi okunamadı";
  let span = "";
  // Takvim her günün satır grubuna sayısal bir gün anahtarı koyar: (yıl-1970)*512 + ay*32 + gün.
  // Çok günlü etkinliğin etiketi aralık taşıdığı için gün bu anahtardan okunur.
  const dayKey = Number(raw?.dayKey);
  if (Number.isInteger(dayKey) && dayKey > 0) {
    const y = 1970 + (dayKey >> 9);
    const m = (dayKey >> 5) & 15;
    const d = dayKey & 31;
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const fromKey = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      if (fromKey !== dateKey) span = dateText;
      dateKey = fromKey;
      const name = TR_MONTHS[m - 1];
      shownDate = `${d} ${name.charAt(0).toLocaleUpperCase("tr-TR")}${name.slice(1)} ${y}`;
    }
  }
  return {
    title: title.slice(0, 200),
    place: place.slice(0, 160),
    start,
    end,
    allDay: !start,
    timeText: start ? (end ? `${start}–${end}` : start) : "Tüm gün",
    dateText: shownDate,
    dateKey,
    span: span.slice(0, 60)
  };
}

/** Etkinlikleri güne göre gruplar, bugün ve yarını adlandırır, aynı gün çakışan saatleri işaretler. */
export function buildCalendarAgendaView(rawEvents, now = new Date()) {
  const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const todayKey = key(now);
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const days = [];
  const byDay = new Map();
  const seen = new Set();
  let total = 0;
  for (const raw of Array.isArray(rawEvents) ? rawEvents : []) {
    const ev = parseCalendarEvent(raw);
    if (!ev || !ev.title) continue;
    const sig = `${ev.dateText}|${ev.timeText}|${ev.title}`;
    if (seen.has(sig) || total >= CALENDAR_MAX_EVENTS) continue;
    seen.add(sig);
    total += 1;
    const dayId = ev.dateKey || ev.dateText;
    if (!byDay.has(dayId)) {
      let relLabel = "";
      let weekday = "";
      if (ev.dateKey) {
        const [y, m, d] = ev.dateKey.split("-").map(Number);
        weekday = TR_WEEKDAYS[new Date(y, m - 1, d).getDay()];
        relLabel = ev.dateKey === todayKey ? "Bugün" : ev.dateKey === key(tomorrow) ? "Yarın" : "";
      }
      const day = { dateText: ev.dateText, weekday, relLabel, events: [] };
      byDay.set(dayId, day);
      days.push(day);
    }
    byDay.get(dayId).events.push({ ...ev, conflict: false });
  }
  let conflicts = 0;
  for (const day of days) {
    const timed = day.events.filter((e) => toMinutes(e.start) !== null);
    for (let i = 0; i < timed.length; i += 1) {
      for (let j = i + 1; j < timed.length; j += 1) {
        const a0 = toMinutes(timed[i].start);
        const a1 = toMinutes(timed[i].end) ?? a0 + 1;
        const b0 = toMinutes(timed[j].start);
        const b1 = toMinutes(timed[j].end) ?? b0 + 1;
        if (a0 < b1 && b0 < a1) {
          timed[i].conflict = true;
          timed[j].conflict = true;
        }
      }
    }
    conflicts += day.events.filter((e) => e.conflict).length;
  }
  const lines = [];
  for (const day of days) {
    const head = [day.relLabel, day.dateText, day.weekday].filter(Boolean).join(" · ");
    lines.push("", `**${head}**`);
    for (const e of day.events) {
      const extra = [e.span, e.place].filter(Boolean).join(", ");
      lines.push(`- ${e.timeText} ${e.title}${extra ? ` (${extra})` : ""}${e.conflict ? " — çakışıyor" : ""}`);
    }
  }
  return { days, total, conflicts, markdown: lines.join("\n").trim() };
}

/** Takvim sorusu için modele giden bağlam: her satır tarih, saat, başlık ve yer taşır. */
export function buildCalendarAgendaContext(rawEvents, now = new Date()) {
  const view = buildCalendarAgendaView(rawEvents, now);
  const lines = ["Google Takvim yaklaşan etkinlikler (her satır bir etkinlik: tarih | saat | başlık | yer)"];
  for (const day of view.days) {
    for (const e of day.events) {
      lines.push(`- ${[day.relLabel, day.dateText, day.weekday].filter(Boolean).join(" ")} | ${e.timeText} | ${e.title} | ${e.place || "-"}`);
    }
  }
  return {
    count: view.total,
    view,
    item: { kind: "page", title: "Google Takvim programı", url: CALENDAR_AGENDA_URL, text: lines.join("\n") }
  };
}

/* ---- Video altyazısı: YouTube transkriptinden Türkçe altyazı ---- */

export const SUBTITLE_CHUNK_SIZE = 40;
export const SUBTITLE_MAX_CUES = 3000;
const SUBTITLE_MAX_CUE_SECONDS = 12;

/** Yalnız youtube.com izleme sayfasının video kimliğini döndürür. */
export function youtubeVideoIdFromUrl(url) {
  try {
    const u = new URL(String(url || ""));
    if (u.protocol !== "https:") return "";
    if (!/^(www\.|m\.|music\.)?youtube\.com$/.test(u.hostname)) return "";
    if (u.pathname !== "/watch") return "";
    const id = u.searchParams.get("v") || "";
    return /^[\w-]{6,20}$/.test(id) ? id : "";
  } catch {
    return "";
  }
}

/** "1:02:03" ya da "4:15" biçimindeki süreyi saniyeye çevirir, bozuksa null döner. */
export function parseClockToSeconds(text) {
  const m = /^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/.exec(String(text || "").trim());
  if (!m) return null;
  return Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

/**
 * Transkript satırlarından altyazı kalemleri kurar. Başlangıç satırın kendi zamanıdır,
 * bitiş bir sonraki satırın başlangıcıdır. Zaman bilgisi modele hiç gönderilmez.
 */
export function buildSubtitleCues(rawRows, durationSec = 0, maxCues = SUBTITLE_MAX_CUES) {
  const rows = [];
  for (const raw of Array.isArray(rawRows) ? rawRows : []) {
    const start = parseClockToSeconds(raw?.ts);
    const text = String(raw?.text || "").replace(/\s+/g, " ").trim().slice(0, 400);
    if (start === null || !text) continue;
    rows.push({ start, text });
    if (rows.length >= maxCues) break;
  }
  rows.sort((a, b) => a.start - b.start);
  const total = Number(durationSec) > 0 ? Number(durationSec) : 0;
  return rows.map((row, i) => {
    const next = rows[i + 1]?.start;
    let end = next !== undefined && next > row.start ? next : row.start + 4;
    end = Math.min(end, row.start + SUBTITLE_MAX_CUE_SECONDS);
    if (next === undefined && total > row.start) end = Math.min(end, total);
    return { no: i + 1, start: row.start, end, text: row.text };
  });
}

/** Kalemleri parçalara böler ve videonun o anki yerini içeren parçayı başa alır. */
export const SUBTITLE_FIRST_CHUNK_SIZE = 10;
export const SUBTITLE_FAST_MODELS = ["gemini-3.8-flash-low", "gemini-3.8-flash-medium", "gemini-3.8-flash-high"];

/** Altyazı çevirisi için listedeki en hızlı modeli seçer. Hiçbiri yoksa kullanıcının seçimi kalır. */
export function pickSubtitleModel(models, selected) {
  const ids = new Set((Array.isArray(models) ? models : []).map((m) => m?.id));
  // Model listesi henüz gelmediyse seçim yavaş modele düşmesin, hızlı model denensin.
  if (ids.size === 0) return SUBTITLE_FAST_MODELS[0];
  return SUBTITLE_FAST_MODELS.find((id) => ids.has(id)) || String(selected || "");
}

/**
 * firstSize verilirse ilk parça tam oynatma konumundaki satırdan başlar ve küçük tutulur,
 * böylece ilk Türkçe satır birkaç saniyede gelir. Sonra videonun devamı, en son baştaki bölüm çevrilir.
 */
export function orderSubtitleChunks(cues, size = SUBTITLE_CHUNK_SIZE, currentTime = 0, firstSize = 0) {
  if (firstSize > 0 && cues.length > 0) {
    const now = Number(currentTime) || 0;
    let at = 0;
    for (let i = 0; i < cues.length; i += 1) {
      if (cues[i].start <= now) at = i;
    }
    const out = [cues.slice(at, at + firstSize)];
    for (let i = at + firstSize; i < cues.length; i += size) out.push(cues.slice(i, i + size));
    for (let i = 0; i < at; i += size) out.push(cues.slice(i, Math.min(i + size, at)));
    return out;
  }
  const chunks = [];
  for (let i = 0; i < cues.length; i += size) chunks.push(cues.slice(i, i + size));
  const t = Number(currentTime) || 0;
  let first = 0;
  for (let i = 0; i < chunks.length; i += 1) {
    if (chunks[i][0].start <= t) first = i;
  }
  return [...chunks.slice(first), ...chunks.slice(0, first)];
}

/** Bir parçanın modele giden bağlamı: her satır yalnız sıra numarası ve metin taşır. */
export function buildSubtitleChunkContext(chunk, url) {
  const lines = ["YouTube transkripti (çevrilecek satırlar)"];
  for (const cue of chunk) lines.push(`[${cue.no}] ${cue.text}`);
  return { kind: "page", title: "YouTube transkripti", url: String(url || ""), text: lines.join("\n") };
}

export const VIDEO_BLOCK_SECONDS = 45;
export const VIDEO_CONTEXT_BUDGET = 56_000;
export const VIDEO_SUMMARY_PROMPT =
  "Bu videoyu transkriptine dayanarak Türkçe özetle. Önce üç dört cümlelik genel özet ver. " +
  "Sonra ana bölümleri baştaki zaman damgasıyla sırala. En sonda öne çıkan beş noktayı yaz. " +
  "Transkriptte geçmeyen bilgi ekleme.";
export const VIDEO_QUESTION_SUFFIX =
  "Yanıtı yalnız bu videonun transkriptine dayandır ve ilgili yerin zaman damgasını köşeli parantezle ver. " +
  "Transkriptte yanıt yoksa bunu açıkça söyle.";

/** Saniyeyi "4:05" ya da "1:02:03" biçiminde yazar. */
export function formatClock(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/**
 * Transkripti yaklaşık 45 saniyelik bloklara toplar ve her bloğun başına zaman damgası koyar.
 * Bütçe dolarsa blok sınırında keser ve videonun hangi saniyesine kadar okunduğunu bildirir.
 */
export function buildVideoTranscriptContext(cues, { title = "", url = "", budget = VIDEO_CONTEXT_BUDGET } = {}) {
  const list = Array.isArray(cues) ? cues : [];
  const blocks = [];
  let current = null;
  for (const cue of list) {
    const text = String(cue?.text || "").replace(/\s+/g, " ").trim();
    if (!text) continue;
    if (!current || cue.start - current.start >= VIDEO_BLOCK_SECONDS) {
      current = { start: cue.start, end: cue.end, parts: [] };
      blocks.push(current);
    }
    current.parts.push(text);
    current.end = cue.end;
  }
  const header = `YouTube video transkripti\nBaşlık: ${String(title || "YouTube videosu").replace(/\s+/g, " ").trim()}`;
  const lines = [header];
  let used = header.length;
  let kept = 0;
  for (const block of blocks) {
    const line = `[${formatClock(block.start)}] ${block.parts.join(" ")}`;
    if (used + line.length + 1 > budget) break;
    lines.push(line);
    used += line.length + 1;
    kept += 1;
  }
  const truncated = kept < blocks.length;
  const duration = blocks.length > 0 ? blocks[blocks.length - 1].end : 0;
  const coveredUntil = kept > 0 ? blocks[kept - 1].end : 0;
  if (truncated) lines.push(`(Transkript uzun olduğu için ${formatClock(coveredUntil)} anına kadar olan bölüm verildi.)`);
  return {
    blocks: kept,
    truncated,
    duration,
    coveredUntil,
    item: { kind: "page", title: `Video: ${String(title || "YouTube videosu")}`, url: String(url || ""), text: lines.join("\n") }
  };
}

export const VIDEO_MAX_PARTS = 8;
/* Özet için satır sınırı altyazıdan geniştir, yoksa üç saate yakın videonun sonu sessizce düşer. */
export const VIDEO_MAX_CUES = 20_000;
export const VIDEO_PART_NOTE_LIMIT = 6000;
export const VIDEO_LONG_SUMMARY_PROMPT =
  "Bu notlar uzun bir videonun transkriptinden bölüm bölüm çıkarıldı. Videoyu bu notlara dayanarak Türkçe özetle. " +
  "Önce üç dört cümlelik genel özet ver. Sonra ana bölümleri baştaki zaman damgasıyla sırala. " +
  "En sonda öne çıkan beş noktayı yaz. Zaman damgalarını notlardaki gibi köşeli parantezle koru. " +
  "Notlarda geçmeyen bilgi ekleme.";
export const VIDEO_LONG_QUESTION_SUFFIX =
  "Yanıtı yalnız bu bölüm notlarına dayandır ve ilgili yerin zaman damgasını köşeli parantezle ver. " +
  "Notlarda yanıt yoksa bunu açıkça söyle.";

/** Uzun videonun tek bölümü için modele giden istek metni. Soru varsa yalnız soruyla ilgili yerler istenir. */
export function buildVideoPartPrompt(index, total, start, end, focus = "") {
  const where = `Bu metin uzun bir videonun transkriptinin ${index}/${total} numaralı bölümüdür (${formatClock(start)}–${formatClock(end)}).`;
  const q = String(focus || "").replace(/\s+/g, " ").trim();
  if (q) {
    return (
      `${where} Şu soruyla ilgili geçen her şeyi Türkçe olarak madde madde çıkar. Soru şudur. «${q}» ` +
      "Her maddenin başına ilgili yerin zaman damgasını köşeli parantezle yaz. " +
      "Bu bölümde soruyla ilgili bir şey yoksa yalnız YOK yaz. Transkriptte geçmeyen bilgi ekleme."
    );
  }
  return (
    `${where} Bu bölümde anlatılanları Türkçe olarak en çok on iki maddede özetle. ` +
    "Her maddenin başına ilgili yerin zaman damgasını köşeli parantezle yaz. Transkriptte geçmeyen bilgi ekleme."
  );
}

/**
 * Uzun transkripti bütçeye sığan ardışık bölümlere ayırır. Her bölüm kendi bağlam öğesini taşır.
 * Bölüm sayısı sınırı aşılırsa kalan kısım alınmaz ve nereye kadar okunduğu bildirilir.
 */
export function buildVideoTranscriptParts(
  cues,
  { title = "", url = "", budget = VIDEO_CONTEXT_BUDGET, maxParts = VIDEO_MAX_PARTS } = {}
) {
  const list = Array.isArray(cues) ? cues : [];
  const blocks = [];
  let current = null;
  for (const cue of list) {
    const text = String(cue?.text || "").replace(/\s+/g, " ").trim();
    if (!text) continue;
    if (!current || cue.start - current.start >= VIDEO_BLOCK_SECONDS) {
      current = { start: cue.start, end: cue.end, parts: [] };
      blocks.push(current);
    }
    current.parts.push(text);
    current.end = cue.end;
  }
  const cleanTitle = String(title || "YouTube videosu").replace(/\s+/g, " ").trim();
  const headerRoom = cleanTitle.length + 80;
  const groups = [];
  let group = null;
  let used = 0;
  let taken = 0;
  for (const block of blocks) {
    // Tek blok bütçeyi aşarsa kırpılır, yoksa o bölüm hiç kurulamaz.
    const line = `[${formatClock(block.start)}] ${block.parts.join(" ")}`.slice(0, Math.max(1, budget - headerRoom - 1));
    if (!group || used + line.length + 1 > budget) {
      if (groups.length >= maxParts) break;
      group = { start: block.start, end: block.end, lines: [] };
      groups.push(group);
      used = headerRoom;
    }
    group.lines.push(line);
    group.end = block.end;
    used += line.length + 1;
    taken += 1;
  }
  const total = groups.length;
  const parts = groups.map((g, i) => ({
    index: i + 1,
    total,
    start: g.start,
    end: g.end,
    item: {
      kind: "page",
      title: `Video: ${cleanTitle} (bölüm ${i + 1}/${total})`,
      url: String(url || ""),
      text: [`YouTube video transkripti, bölüm ${i + 1}/${total}\nBaşlık: ${cleanTitle}`, ...g.lines].join("\n")
    }
  }));
  return {
    parts,
    truncated: taken < blocks.length,
    duration: blocks.length > 0 ? blocks[blocks.length - 1].end : 0,
    coveredUntil: total > 0 ? groups[total - 1].end : 0
  };
}

/** Bölüm notlarını son özet isteğinin bağlamına toplar. Notlar bütçeye sığacak biçimde eşit kırpılır. */
export function buildVideoNotesContext(notes, { title = "", url = "", budget = VIDEO_CONTEXT_BUDGET } = {}) {
  const list = (Array.isArray(notes) ? notes : []).filter((n) => String(n?.text || "").trim());
  const cleanTitle = String(title || "YouTube videosu").replace(/\s+/g, " ").trim();
  const header = `YouTube videosunun bölüm bölüm notları (transkriptten çıkarıldı)\nBaşlık: ${cleanTitle}`;
  const per = Math.max(200, Math.min(VIDEO_PART_NOTE_LIMIT, Math.floor((budget - header.length) / Math.max(1, list.length)) - 60));
  const lines = [header];
  for (const note of list) {
    lines.push("", `Bölüm ${note.index} (${formatClock(note.start)}–${formatClock(note.end)})`, String(note.text).trim().slice(0, per));
  }
  return { kind: "page", title: `Video: ${cleanTitle}`, url: String(url || ""), text: lines.join("\n") };
}

/**
 * Metni düz parçalara ve zaman damgalarına böler. Damga "4:05" ya da "1:02:03" biçimindedir.
 * Videonun süresini aşan değerler damga sayılmaz, böylece düz yazıdaki saatler düğmeye dönmez.
 */
export function splitTimestampSegments(text, maxSeconds = 0) {
  const s = String(text ?? "");
  const limit = Number(maxSeconds) || 0;
  const re = /(?<![\d:.,])(\d{1,2}):([0-5]\d)(?::([0-5]\d))?(?![\d:])/g;
  const out = [];
  let last = 0;
  for (const m of s.matchAll(re)) {
    const seconds =
      m[3] !== undefined ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : Number(m[1]) * 60 + Number(m[2]);
    if (limit > 0 && seconds > limit) continue;
    if (m.index > last) out.push({ text: s.slice(last, m.index) });
    out.push({ text: m[0], seconds });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ text: s.slice(last) });
  return out;
}

/** Sayfada bu saniyeye atlar. Yalnız sayı alır, video yoksa false döner. */
export function seekVideoInPage(seconds) {
  const video = document.querySelector("video.html5-main-video") || document.querySelector("video");
  const sec = Number(seconds);
  if (!video || !Number.isFinite(sec) || sec < 0) return false;
  const limit = Number.isFinite(video.duration) && video.duration > 0 ? video.duration - 0.5 : sec;
  video.currentTime = Math.max(0, Math.min(sec, limit));
  try {
    const playing = video.play();
    if (playing && typeof playing.catch === "function") playing.catch(() => {});
  } catch {
    // Oynatma engellenirse konum yine de değişmiş olur.
  }
  return true;
}

/** Sağ tık menüsündeki seçili metin işlemleri. Menü başlığı, sohbet etiketi ve sabit istek metni burada durur. */
export const SELECTION_ACTIONS = Object.freeze({
  acikla: {
    menu: "AGY ile seçimi açıkla",
    label: "Seçimi açıkla",
    prompt:
      "Bu seçili metni Türkçe ve sade bir dille açıkla. Zor terimleri kısaca tanımla. Metinde olmayan bilgiyi metindeymiş gibi sunma."
  },
  cevir: {
    menu: "AGY ile seçimi Türkçeye çevir",
    label: "Seçimi Türkçeye çevir",
    prompt:
      "Bu seçili metni Türkçeye çevir. Anlamı koru, doğal Türkçe kullan ve yalnız çeviriyi yaz. Metin zaten Türkçeyse bunu tek cümleyle söyle."
  },
  ozetle: {
    menu: "AGY ile seçimi özetle",
    label: "Seçimi özetle",
    prompt: "Bu seçili metni Türkçe olarak kısaca özetle. Ana fikri ve en önemli noktaları ver. Metinde olmayan bilgi ekleme."
  }
});

/** Türkçe harfleri de çevirerek dosya adında kullanılabilecek ASCII bir parça üretir. */
export function asciiSlug(text, maxLength = 60) {
  return String(text || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ı/g, "i")
    .replace(/[ßẞ]/g, "ss")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLength)
    .replace(/-+$/g, "");
}

/** Yanıtı kaynak bilgisiyle birlikte indirilecek Markdown dosyasına çevirir. */
export function buildAnswerMarkdownFile({ text = "", title = "", url = "", modelLabel = "", now = new Date() } = {}) {
  const pad = (n) => String(n).padStart(2, "0");
  const day = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const clock = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const cleanTitle = String(title || "").replace(/\s+/g, " ").trim() || "AGY yanıtı";
  const head = [`# ${cleanTitle}`, ""];
  if (url) head.push(`- Kaynak: ${String(url).trim()}`);
  head.push(`- Tarih: ${day} ${clock}`);
  if (modelLabel) head.push(`- Model: ${String(modelLabel).trim()}`);
  head.push("", "---", "");
  const slug = asciiSlug(cleanTitle) || "yanit";
  return {
    filename: `agy-${slug}-${day.replace(/-/g, "")}-${clock.replace(":", "")}.md`,
    content: `${head.join("\n")}\n${String(text || "").trim()}\n`
  };
}

/** Metnin zaten Türkçe olup olmadığını Türkçeye özgü harflerin oranından kestirir. */
/* Görselden çeviri (28 Kas 2026). Görsel modele tek başına gider, sayfa metni eklenmez. */
export const IMAGE_MAX_SIDE = 1600;
export const IMAGE_MAX_BYTES = 2_400_000;
export const IMAGE_TRANSLATE_PROMPT =
  "Görseldeki yazıları Türkçeye çevir. Altyazıya, slayt metnine ve içerik yazısına odaklan. Tarayıcı ve oynatıcı düğmelerinin yazılarını atla. Önce asıl metni alıntı olarak ver, sonra Türkçesini yaz. Görselde okunur yazı yoksa bunu tek cümleyle söyle.";

export function buildImagePrompt(focus = "") {
  const typed = String(focus || "").trim();
  if (!typed) return IMAGE_TRANSLATE_PROMPT;
  return `Görsele bakarak şu isteği Türkçe yanıtla. ${typed}`;
}

/** Görseli en uzun kenarı sınırı aşmayacak biçimde küçültür. Küçük görsel büyütülmez. */
export function fitImageSize(width, height, maxSide = IMAGE_MAX_SIDE) {
  const w = Math.max(1, Math.round(Number(width) || 0));
  const h = Math.max(1, Math.round(Number(height) || 0));
  const scale = Math.min(1, maxSide / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

/** Sayfanın üst çerçevesinde çalışır. Görünen video ve iç çerçevelerin görünür alandaki yerini verir. */
export function findCaptureRegionInPage() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const candidates = [];
  for (const el of document.querySelectorAll("video, iframe")) {
    const r = el.getBoundingClientRect();
    const x = Math.max(0, r.left);
    const y = Math.max(0, r.top);
    const w = Math.min(vw, r.right) - x;
    const h = Math.min(vh, r.bottom) - y;
    if (w < 200 || h < 120) continue;
    candidates.push({ kind: el.tagName.toLowerCase(), x, y, w, h });
  }
  return { vw, vh, candidates };
}

/**
 * Kırpılacak alanı seçer. Üst çerçevede video varsa en büyüğü alınır.
 * Video bir iç çerçevedeyse en büyük iç çerçeve alınır. Aday yoksa ya da aday ekranın yarısını geçiyorsa null döner.
 */
export function pickCaptureRegion(info, frameHasVideo = false) {
  const vw = Number(info?.vw) || 0;
  const vh = Number(info?.vh) || 0;
  const list = Array.isArray(info?.candidates) ? info.candidates : [];
  if (!vw || !vh) return null;
  const largest = (kind) =>
    list.filter((c) => c.kind === kind).sort((a, b) => b.w * b.h - a.w * a.h)[0] || null;
  const picked = largest("video") || (frameHasVideo ? largest("iframe") : null);
  if (!picked) return null;
  const share = (picked.w * picked.h) / (vw * vh);
  // Ekranın yarısını geçen video kırpılmaz. Altyazı çoğu oynatıcıda görüntünün altındaki siyah bantta durur.
  if (share < 0.08 || share > 0.5) return null;
  // Küçük videoda da altyazı taşabilir. Bölge yanlardan biraz, alttan daha çok genişletilir.
  const left = Math.max(0, picked.x - picked.w * 0.02);
  const top = Math.max(0, picked.y - picked.h * 0.02);
  const right = Math.min(vw, picked.x + picked.w * 1.02);
  const bottom = Math.min(vh, picked.y + picked.h * 1.2);
  return { x: left / vw, y: top / vh, w: (right - left) / vw, h: (bottom - top) / vh };
}

export function looksTurkishText(text) {
  const s = String(text || "");
  const letters = (s.match(/\p{L}/gu) || []).length;
  if (letters < 200) return false;
  return (s.match(/[ğşıİĞŞ]/g) || []).length / letters > 0.012;
}

/** Çevirileri kalemlere bağlar. Çevirisi olmayan kalem ya atlanır ya da özgün metniyle kalır. */
export function mergeSubtitleTranslations(cues, translations, { keepSource = false } = {}) {
  const out = [];
  for (const cue of cues) {
    const tr = translations instanceof Map ? translations.get(cue.no) : undefined;
    if (tr) out.push({ no: cue.no, start: cue.start, end: cue.end, text: tr, src: cue.text });
    else if (keepSource) out.push({ no: cue.no, start: cue.start, end: cue.end, text: cue.text });
  }
  return out;
}

export function formatSrtTime(seconds) {
  const ms = Math.max(0, Math.round(Number(seconds || 0) * 1000));
  const pad = (n, w = 2) => String(n).padStart(w, "0");
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
}

/** SRT dosyası üretir. Metindeki ok işareti ve boş satır dosya yapısını bozmasın diye temizlenir. */
export function buildSrt(cues) {
  const blocks = [];
  let n = 0;
  for (const cue of Array.isArray(cues) ? cues : []) {
    const text = String(cue?.text || "").replace(/-->/g, " ").replace(/\s+/g, " ").trim();
    if (!text) continue;
    n += 1;
    blocks.push(`${n}\n${formatSrtTime(cue.start)} --> ${formatSrtTime(cue.end)}\n${text}\n`);
  }
  return blocks.join("\n");
}

/* YouTube izleme sayfasında çalışır: transkript panelini gerekirse açar ve satırları okur. */
export async function readYoutubeTranscriptInPage() {
  const SEL = "transcript-segment-view-model, ytd-transcript-segment-renderer";
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  if (!document.querySelector(SEL)) {
    const btn = document.querySelector("ytd-video-description-transcript-section-renderer button");
    if (!btn) return { ok: false, reason: "no_transcript" };
    btn.click();
    for (let i = 0; i < 60 && !document.querySelector(SEL); i += 1) await wait(250);
  }
  let prev = -1;
  for (let i = 0; i < 10; i += 1) {
    const n = document.querySelectorAll(SEL).length;
    if (n > 0 && n === prev) break;
    prev = n;
    await wait(300);
  }
  const rows = [...document.querySelectorAll(SEL)]
    .map((el) => ({
      ts: (el.querySelector(".ytwTranscriptSegmentViewModelTimestamp, .segment-timestamp")?.textContent || "").trim(),
      text: (el.querySelector("span.ytAttributedStringHost, .segment-text")?.textContent || "").replace(/\s+/g, " ").trim()
    }))
    .filter((row) => row.ts && row.text);
  const video = document.querySelector("video.html5-main-video") || document.querySelector("video");
  return {
    ok: rows.length > 0,
    reason: rows.length > 0 ? "" : "empty",
    rows,
    videoId: new URLSearchParams(location.search).get("v") || "",
    title: document.title.replace(/ - YouTube$/, "").trim(),
    currentTime: Number(video?.currentTime) || 0,
    duration: Number(video?.duration) || 0
  };
}

/* Video sayfasında çalışır: altyazı kalemlerini saklar ve oynatma zamanına göre videonun üstünde gösterir. */
/** Altyazı görünümü: hangi dil satırı gösterilir ve yazı ne kadar büyük olur. */
export const SUBTITLE_VIEW_MODES = ["both", "tr", "src"];
export const SUBTITLE_VIEW_SIZES = ["s", "m", "l"];
export function normalizeSubtitleView(view) {
  return {
    mode: SUBTITLE_VIEW_MODES.includes(view?.mode) ? view.mode : "both",
    size: SUBTITLE_VIEW_SIZES.includes(view?.size) ? view.size : "m"
  };
}

export function installSubtitleOverlayInPage(videoId, cues, visible, view) {
  const KEY = "__agyAltyazi";
  const VER = 7;
  let st = window[KEY];
  if (st && st.ver !== VER) {
    clearInterval(st.timer);
    if (st.box) st.box.remove();
    st = null;
  }
  if (!st) {
    st = window[KEY] = { ver: VER, cues: [], videoId: "", visible: true, box: null, mode: "both", size: "m" };
    // Türkçe satır gösterilirken YouTube'un kendi altyazısı gizlenir, iki yazı üst üste binmesin.
    st.hideNative = (player, hide) => {
      const own = player.querySelector(".ytp-caption-window-container");
      if (own) own.style.visibility = hide ? "hidden" : "";
    };
    st.tick = () => {
      const video = document.querySelector("video.html5-main-video") || document.querySelector("video");
      const player = document.querySelector("#movie_player") || video?.parentElement;
      if (!video || !player) return;
      const sameVideo = (new URLSearchParams(location.search).get("v") || "") === st.videoId;
      if (!sameVideo || !st.visible) {
        if (st.box) st.box.hidden = true;
        st.hideNative(player, false);
        return;
      }
      if (!st.box || !st.box.isConnected) {
        st.box = document.createElement("div");
        st.box.setAttribute("data-agy-altyazi", "");
        st.box.style.cssText =
          "position:absolute;left:3%;right:3%;margin:0 auto;width:fit-content;max-width:94%;bottom:5%;transition:bottom .15s;" +
          "padding:.2em .6em;border-radius:4px;background:rgba(8,8,8,.8);color:#fff;" +
          "font-family:Roboto,Arial,sans-serif;line-height:1.35;text-align:center;" +
          "z-index:60;pointer-events:none;white-space:normal;";
        // Üstte özgün satır, altta Türkçesi durur.
        st.srcEl = document.createElement("div");
        st.srcEl.style.cssText = "color:#ffd84d;";
        st.trEl = document.createElement("div");
        st.box.append(st.srcEl, st.trEl);
        player.appendChild(st.box);
      }
      const t = video.currentTime;
      let lo = 0;
      let hi = st.cues.length - 1;
      let idx = -1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (st.cues[mid].start <= t) {
          idx = mid;
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
      const cue = idx >= 0 && t < st.cues[idx].end ? st.cues[idx] : null;
      const tr = cue ? String(cue.text || "") : "";
      const original = cue ? String(cue.src || "") : "";
      // Henüz çevrilmemiş satırın özgün karşılığı yoktur, o satır her kipte olduğu gibi gösterilir.
      const src = original && st.mode !== "tr" ? original : "";
      const text = original && st.mode === "src" ? "" : tr;
      if (st.trEl.textContent !== text) st.trEl.textContent = text;
      if (st.srcEl.textContent !== src) st.srcEl.textContent = src;
      st.srcEl.hidden = !src;
      st.trEl.hidden = !text;
      st.srcEl.style.fontSize = text ? ".78em" : "1em";
      const scale = st.size === "s" ? 0.019 : st.size === "l" ? 0.031 : 0.024;
      st.box.style.fontSize = `${Math.max(st.size === "s" ? 12 : 14, Math.round(player.clientWidth * scale))}px`;
      // Oynatıcı düğmeleri görünürken kutu onların üstüne çıkar, gizlenince alta iner.
      const controlsShown = !player.classList.contains("ytp-autohide");
      st.box.style.bottom = controlsShown ? "72px" : "5%";
      st.box.hidden = !text && !src;
      st.hideNative(player, Boolean(text || src));
    };
    st.timer = setInterval(st.tick, 250);
  }
  st.videoId = String(videoId || "");
  st.cues = Array.isArray(cues) ? cues : [];
  st.visible = visible !== false;
  st.mode = view && (view.mode === "tr" || view.mode === "src") ? view.mode : "both";
  st.size = view && (view.size === "s" || view.size === "l") ? view.size : "m";
  st.tick();
  const sameVideo = (new URLSearchParams(location.search).get("v") || "") === st.videoId;
  return { ok: Boolean(document.querySelector("video")), count: st.cues.length, sameVideo };
}

/**
 * Altyazı işini yürütür. Eklentinin arka plan betiğinde çalışır, böylece yan panel kapansa da çeviri sürer.
 * Bağımlılıklar dışarıdan verilir: connectPort yerel köprü kapısını açar, executeScript sekmede işlev koşturur,
 * notify durumu açık panele bildirir.
 */
/**
 * Biten çevirileri video kimliğiyle kalıcı saklar. En eski kayıt sınır aşılınca silinir.
 * area, chrome.storage.local ile aynı get/set/remove arayüzünü taşır.
 */
export const SUBTITLE_CACHE_LIMIT = 30;
export function createSubtitleCache(area, limit = SUBTITLE_CACHE_LIMIT, now = () => Date.now()) {
  const INDEX = "altyaziOnbellekDizin";
  const keyOf = (videoId) => `altyaziOnbellek:${videoId}`;
  return {
    async get(videoId) {
      const key = keyOf(videoId);
      const got = await area.get(key);
      const entry = got?.[key];
      return entry && Array.isArray(entry.cues) && entry.cues.length > 0 ? entry : null;
    },
    async put(videoId, entry) {
      const got = await area.get(INDEX);
      const index = (Array.isArray(got?.[INDEX]) ? got[INDEX] : []).filter((id) => id !== videoId);
      index.push(videoId);
      const dropped = index.splice(0, Math.max(0, index.length - limit));
      await area.set({ [keyOf(videoId)]: { ...entry, savedAt: now() }, [INDEX]: index });
      if (dropped.length > 0) await area.remove(dropped.map(keyOf));
    }
  };
}

export function createSubtitleJobRunner({
  connectPort,
  executeScript,
  notify,
  cache = null,
  saveView = null,
  uuid = () => globalThis.crypto.randomUUID(),
  now = () => Date.now()
}) {
  let job = null;
  let port = null;
  let pending = null;
  let starting = false;
  let view = normalizeSubtitleView(null);

  const shownCues = () => {
    if (!job) return [];
    if (job.alreadyTurkish || job.restored) return job.cues;
    return mergeSubtitleTranslations(job.cues, job.translations, {
      keepSource: job.status !== "running" && !job.cancelled
    });
  };
  const snapshot = () =>
    job
      ? {
          id: job.id,
          status: job.status,
          tabId: job.tabId,
          videoId: job.videoId,
          title: job.title,
          doneChunks: job.doneChunks,
          totalChunks: job.totalChunks,
          translated: job.restored ? job.translatedCount : job.translations.size,
          total: job.total,
          failedChunks: job.failedChunks,
          hostErrors: job.hostErrors,
          hostErrorText: job.hostErrorText,
          cancelled: job.cancelled,
          stopReason: job.stopReason,
          alreadyTurkish: job.alreadyTurkish,
          visible: job.visible,
          shownOk: job.shownOk,
          modelLabel: job.modelLabel,
          fromCache: Boolean(job.fromCache),
          view: { ...view },
          seconds: Math.round(((job.endedAt || now()) - job.startedAt) / 1000)
        }
      : null;
  const emit = () => {
    try {
      const sent = notify(snapshot());
      if (sent && typeof sent.catch === "function") sent.catch(() => {});
    } catch {
      // Panel kapalıyken bildirim alıcısı yoktur, bu olağandır.
    }
  };
  const settle = (value) => {
    const waiting = pending;
    pending = null;
    if (waiting) waiting.settle(value);
  };
  const closePort = () => {
    const open = port;
    port = null;
    if (open) {
      try {
        open.disconnect();
      } catch {
        // Kapı zaten kapanmış olabilir.
      }
    }
  };
  const openPort = () => {
    if (port) return true;
    let opened = null;
    try {
      opened = connectPort();
    } catch {
      return false;
    }
    port = opened;
    opened.onMessage.addListener((msg) => {
      if (!pending || msg?.requestId !== pending.requestId) return;
      if (msg.type === "structured") pending.result = msg;
      else if (msg.type === "error") settle({ ok: false, error: String(msg.message || "Köprü hatası.") });
      else if (msg.type === "done") settle({ ok: true, result: pending.result });
    });
    opened.onDisconnect.addListener(() => {
      if (port === opened) port = null;
      settle({ ok: false, error: "Yerel köprü bağlantısı kapandı." });
    });
    return true;
  };
  const runChunk = (item, model) =>
    new Promise((resolve) => {
      if (!openPort()) {
        resolve({ ok: false, error: "Yerel köprüye bağlanılamadı." });
        return;
      }
      const requestId = uuid();
      pending = { requestId, result: null, settle: resolve };
      try {
        port.postMessage({
          type: "run",
          requestId,
          mode: "page",
          model: model || "",
          prompt: "",
          newSession: true,
          contextItems: [item],
          task: "altyazi"
        });
      } catch {
        pending = null;
        resolve({ ok: false, error: "İstek yerel köprüye gönderilemedi." });
      }
    });
  const pushOverlay = async () => {
    if (!job) return null;
    try {
      return await executeScript(job.tabId, installSubtitleOverlayInPage, [job.videoId, shownCues(), job.visible, view]);
    } catch {
      return null;
    }
  };

  async function runLoop(current, chunks) {
    const url = `https://www.youtube.com/watch?v=${current.videoId}`;
    for (const chunk of chunks) {
      if (current.cancelled) break;
      const outcome = await runChunk(buildSubtitleChunkContext(chunk, url), current.model);
      if (outcome.cancelled || current.cancelled) break;
      // Köprü hatası (model, kota, bağlantı) iki kez üst üste gelirse kalan parçalar denenmez.
      if (outcome.ok) {
        current.hostErrors = 0;
      } else {
        current.hostErrors += 1;
        current.hostErrorText = outcome.error || "";
        if (current.hostErrors >= 2) {
          current.failedChunks += 1;
          break;
        }
      }
      const lines = outcome.ok && outcome.result?.valid ? outcome.result.satirlar : null;
      if (Array.isArray(lines)) {
        const allowed = new Set(chunk.map((cue) => cue.no));
        for (const line of lines) {
          if (allowed.has(line?.no) && typeof line.tr === "string" && line.tr) current.translations.set(line.no, line.tr);
        }
      } else {
        current.failedChunks += 1;
      }
      current.doneChunks += 1;
      emit();
      const shown = await pushOverlay();
      // Sekme kapandıysa ya da başka videoya geçildiyse kota boşa harcanmasın diye iş durur.
      if (!shown || shown.sameVideo === false) {
        current.cancelled = true;
        current.stopReason = "Video sekmesi kapandığı ya da başka bir videoya geçildiği için çeviri durdu.";
        break;
      }
    }
  }

  async function finish(current, chunks) {
    try {
      await runLoop(current, chunks);
    } catch (err) {
      current.hostErrorText = String(err?.message || err || "");
      current.failedChunks += 1;
    }
    current.status = "done";
    current.endedAt = now();
    closePort();
    // Yalnız eksiksiz biten çeviri saklanır, yarım iş önbelleğe girip sonraki açılışı bozmasın.
    const complete =
      !current.cancelled && !current.alreadyTurkish && current.failedChunks === 0 && current.translations.size > 0;
    if (cache && complete && job === current) {
      try {
        await cache.put(current.videoId, {
          title: current.title,
          modelLabel: current.modelLabel,
          total: current.total,
          translated: current.translations.size,
          cues: shownCues()
        });
      } catch {
        // Saklama başarısız olursa çeviri yine gösterilir, yalnız sonraki açılışta yeniden yapılır.
      }
    }
    const shown = job === current ? await pushOverlay() : null;
    current.shownOk = Boolean(shown?.ok);
    emit();
    return snapshot();
  }

  return {
    status: snapshot,
    /** İş bittiğinde saklanacak veri: durum özeti ve videoda gösterilen satırlar. */
    exportState: () => (job ? { snapshot: snapshot(), cues: shownCues() } : null),
    /** Arka plan betiği yeniden başladıysa bitmiş işi saklanan veriden geri kurar. */
    restore(saved) {
      if (job || !saved?.snapshot || !Array.isArray(saved.cues)) return false;
      const snap = saved.snapshot;
      job = {
        ...snap,
        status: "done",
        restored: true,
        cues: saved.cues,
        translations: new Map(),
        translatedCount: Number(snap.translated) || 0,
        startedAt: 0,
        endedAt: (Number(snap.seconds) || 0) * 1000
      };
      return true;
    },
    async start({ tabId, videoId, models, selectedModel, force = false }) {
      if (starting || job?.status === "running") return { ok: false, error: "Bir altyazı çevirisi zaten sürüyor." };
      starting = true;
      try {
        let saved = null;
        if (cache && !force) {
          try {
            saved = await cache.get(videoId);
          } catch {
            saved = null;
          }
        }
        if (saved) {
          const cached = {
            id: uuid(),
            status: "done",
            restored: true,
            fromCache: true,
            tabId,
            videoId,
            title: String(saved.title || "YouTube videosu"),
            cues: saved.cues,
            total: Number(saved.total) || saved.cues.length,
            translations: new Map(),
            translatedCount: Number(saved.translated) || saved.cues.length,
            doneChunks: 0,
            totalChunks: 0,
            failedChunks: 0,
            hostErrors: 0,
            hostErrorText: "",
            cancelled: false,
            stopReason: "",
            alreadyTurkish: false,
            visible: true,
            shownOk: false,
            modelLabel: String(saved.modelLabel || ""),
            startedAt: 0,
            endedAt: 0
          };
          job = cached;
          const shown = await pushOverlay();
          cached.shownOk = Boolean(shown?.ok);
          emit();
          return { ok: true, job: snapshot(), finished: Promise.resolve(snapshot()) };
        }
        let read = null;
        try {
          read = await executeScript(tabId, readYoutubeTranscriptInPage, []);
        } catch {
          read = null;
        }
        let cues = read?.ok && read.videoId === videoId ? buildSubtitleCues(read.rows, read.duration) : [];
        // Son satır videonun süresini aşıyorsa transkript başka bir videodan kalmıştır.
        if (cues.length > 0 && read.duration > 0 && cues[cues.length - 1].start > read.duration + 5) cues = [];
        if (cues.length === 0) {
          return {
            ok: false,
            error:
              read?.reason === "no_transcript"
                ? "Bu videonun transkripti yok. Altyazı yalnız transkripti olan videolarda çıkarılabilir."
                : "Videonun transkripti okunamadı. Sayfayı yenileyip yeniden deneyin."
          };
        }
        const alreadyTurkish = looksTurkishText(cues.map((cue) => cue.text).join(" "));
        const chunks = alreadyTurkish
          ? []
          : orderSubtitleChunks(cues, SUBTITLE_CHUNK_SIZE, read.currentTime, SUBTITLE_FIRST_CHUNK_SIZE);
        // Altyazıda hız önemlidir, listede hızlı model varsa kullanıcının seçimine bakılmadan o kullanılır.
        const model = pickSubtitleModel(models, selectedModel);
        const modelLabel = (Array.isArray(models) ? models : []).find((m) => m?.id === model)?.label || model;
        const current = {
          id: uuid(),
          status: "running",
          tabId,
          videoId,
          title: String(read.title || "YouTube videosu"),
          cues,
          total: cues.length,
          translations: new Map(),
          doneChunks: 0,
          totalChunks: chunks.length,
          failedChunks: 0,
          hostErrors: 0,
          hostErrorText: "",
          cancelled: false,
          stopReason: "",
          alreadyTurkish,
          visible: true,
          shownOk: false,
          model,
          modelLabel,
          startedAt: now(),
          endedAt: 0
        };
        job = current;
        emit();
        const finished = finish(current, chunks);
        return { ok: true, job: snapshot(), finished };
      } finally {
        starting = false;
      }
    },
    stop(reason = "") {
      if (!job || job.status !== "running") return snapshot();
      job.cancelled = true;
      if (reason) job.stopReason = reason;
      if (pending && port) {
        try {
          port.postMessage({ type: "cancel", requestId: pending.requestId });
        } catch {
          // Kapı kapanmış olabilir.
        }
      }
      settle({ ok: false, cancelled: true });
      return snapshot();
    },
    async toggle() {
      if (!job) return null;
      job.visible = !job.visible;
      await pushOverlay();
      emit();
      return snapshot();
    },
    /** Saklanan görünüm tercihini yükler. */
    loadView(saved) {
      view = normalizeSubtitleView(saved);
    },
    /** Dil kipini ya da yazı boyutunu değiştirir, kutuya hemen uygular ve tercihi saklatır. */
    async setView(patch) {
      // Geçersiz ya da boş gelen alan eldeki tercihi bozmaz.
      view = {
        mode: SUBTITLE_VIEW_MODES.includes(patch?.mode) ? patch.mode : view.mode,
        size: SUBTITLE_VIEW_SIZES.includes(patch?.size) ? patch.size : view.size
      };
      if (saveView) {
        try {
          await saveView({ ...view });
        } catch {
          // Tercih saklanamazsa bu oturumda yine geçerlidir.
        }
      }
      if (job) {
        await pushOverlay();
        emit();
      }
      return snapshot();
    },
    srt() {
      return job ? { name: `${job.videoId}.tr.srt`, text: buildSrt(shownCues()) } : null;
    },
    tabRemoved(tabId) {
      if (job?.status === "running" && job.tabId === tabId) this.stop("Video sekmesi kapandığı için çeviri durdu.");
    }
  };
}

/**
 * "Kutuya yaz" için sayfada çalışır. Kendi içinde kapalıdır, çünkü executeScript işlevi seri hâle getirir.
 * Yalnız kullanıcının odakladığı düzenlenebilir alana, imlecin olduğu yere yazar. Hiçbir şey göndermez,
 * başka alana geri düşmez (8 Ara 2026, fikir ceygon/ceo-asistan'dan).
 */
export function focusedFieldInsert(text, doWrite) {
  let el = document.activeElement;
  while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
  const tag = String(el?.tagName || "").toUpperCase();
  const inputTypes = ["text", "search", "email", "url", "tel", ""];
  const isInput = tag === "INPUT" && inputTypes.includes(String(el.getAttribute("type") || "text").toLowerCase());
  const writable = Boolean(
    el && !el.disabled && !el.readOnly && (tag === "TEXTAREA" || isInput || el.isContentEditable)
  );
  const info = { writable, isTop: window === window.top, activeIsFrame: tag === "IFRAME" || tag === "FRAME" };
  if (!doWrite) return info;
  if (!writable) return { ...info, ok: false };
  const value = String(text || "");
  el.focus({ preventScroll: true });
  if (tag === "TEXTAREA" || isInput) {
    const proto = tag === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    let start = null;
    let end = null;
    try {
      start = el.selectionStart;
      end = el.selectionEnd;
    } catch {
      // email gibi türler seçim konumu vermez, metin sona eklenir.
    }
    const current = String(el.value || "");
    const next = start === null || start === undefined
      ? current + value
      : current.slice(0, start) + value + current.slice(end ?? start);
    if (setter) setter.call(el, next);
    else el.value = next;
    if (start !== null && start !== undefined) {
      try {
        el.setSelectionRange(start + value.length, start + value.length);
      } catch {
        // Seçim desteklenmiyorsa imleç olduğu yerde kalır.
      }
    }
    el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: value }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return { ...info, ok: true };
  }
  let inserted = false;
  try {
    inserted = document.execCommand("insertText", false, value);
  } catch {
    inserted = false;
  }
  if (!inserted) {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !el.contains(sel.anchorNode)) {
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      sel?.removeAllRanges();
      sel?.addRange(range);
    }
    const range = sel.getRangeAt(0);
    range.deleteContents();
    const node = document.createTextNode(value);
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
    el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: value }));
  }
  return { ...info, ok: true };
}

/** Yoklama sonuçlarından yazılacak tek çerçeveyi seçer. Belirsizse yazmaz. */
export function pickInsertFrame(results) {
  const rows = (Array.isArray(results) ? results : []).filter((r) => r && r.result && Number.isInteger(r.frameId));
  const top = rows.find((r) => r.result.isTop);
  if (top?.result.writable) return { frameId: top.frameId };
  const subs = rows.filter((r) => !r.result.isTop && r.result.writable);
  if (top && !top.result.activeIsFrame) {
    return { frameId: null, reason: "Önce sayfada yazmak istediğiniz kutuya tıklayın." };
  }
  if (subs.length === 1) return { frameId: subs[0].frameId };
  if (subs.length > 1) return { frameId: null, reason: "Hangi kutuya yazılacağı belirsiz. Kutuya yeniden tıklayın." };
  return { frameId: null, reason: "Önce sayfada yazmak istediğiniz kutuya tıklayın." };
}
