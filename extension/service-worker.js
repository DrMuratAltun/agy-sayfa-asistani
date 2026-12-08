import { createSubtitleCache, createSubtitleJobRunner, SELECTION_ACTIONS } from "./sidepanel/panel_helpers.js";

const MENU_SUMMARIZE_PAGE = "agy-summarize-page";
const MENU_ASK_SELECTION = "agy-ask-selection";
const MENU_ADD_PAGE_CONTEXT = "agy-add-page-context";
const MENU_SELECTION_PREFIX = "agy-selection-";
const COMMAND_SUBTITLE_TOGGLE = "altyazi-gizle-goster";
const ALARM_CLEAR_BADGE = "agy-clear-badge";
const BADGE_CLEAR_DELAY_MIN = 0.5;

/* Menüler her betik başlangıcında denetlenir. Yalnız kurulum olayına bağlı kalınca yeni menüler eklenti yenilemesinde gelmeyebiliyordu. */
const MENU_VERSION = "3";
const MENU_IMAGE_TRANSLATE = "agy-image-translate";
const MENU_VIDEO_TRANSLATE = "agy-video-translate";
const MENU_VERSION_KEY = "menuSurumu";
let menuQueue = Promise.resolve();

function ensureMenus() {
  // Aynı anda iki kurulum çakışmasın diye çağrılar sıraya girer.
  menuQueue = menuQueue.then(buildMenus, buildMenus);
  return menuQueue;
}

async function buildMenus() {
  try {
    await chrome.contextMenus.removeAll();
    chrome.contextMenus.create({
      id: MENU_SUMMARIZE_PAGE,
      title: "AGY ile bu sayfayı özetle",
      contexts: ["page", "frame"]
    });
    chrome.contextMenus.create({
      id: MENU_ASK_SELECTION,
      title: "AGY ile seçili metni analiz et",
      contexts: ["selection"]
    });
    for (const [id, action] of Object.entries(SELECTION_ACTIONS)) {
      chrome.contextMenus.create({
        id: `${MENU_SELECTION_PREFIX}${id}`,
        title: action.menu,
        contexts: ["selection"]
      });
    }
    chrome.contextMenus.create({
      id: MENU_IMAGE_TRANSLATE,
      title: "AGY ile görseldeki yazıyı Türkçeye çevir",
      contexts: ["image"]
    });
    chrome.contextMenus.create({
      id: MENU_VIDEO_TRANSLATE,
      title: "AGY ile videodaki yazıyı Türkçeye çevir",
      contexts: ["video"]
    });
    chrome.contextMenus.create({
      id: MENU_ADD_PAGE_CONTEXT,
      title: "Bu sayfayı AGY bağlamına ekle",
      contexts: ["page", "frame"]
    });
    await chrome.storage.session.set({ [MENU_VERSION_KEY]: MENU_VERSION });
  } catch (err) {
    console.error("Bağlam menüsü oluşturulamadı:", err);
  }
}

chrome.storage.session
  .get(MENU_VERSION_KEY)
  .then((saved) => {
    if (saved?.[MENU_VERSION_KEY] !== MENU_VERSION) return ensureMenus();
    return null;
  })
  .catch(() => {});

async function flashBadge(text = "AGY") {
  try {
    await chrome.action.setBadgeBackgroundColor({ color: "#4f46e5" });
    await chrome.action.setBadgeText({ text });
    await chrome.alarms.clear(ALARM_CLEAR_BADGE);
    chrome.alarms.create(ALARM_CLEAR_BADGE, { delayInMinutes: BADGE_CLEAR_DELAY_MIN });
  } catch {
    // Ignore badge errors
  }
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== ALARM_CLEAR_BADGE) return;
  try {
    await chrome.action.setBadgeText({ text: "" });
  } catch {
    // Ignore transient errors
  }
});

chrome.runtime.onInstalled.addListener(async () => {
  try {
    await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  } catch (err) {
    console.error("setPanelBehavior hatası:", err);
  }
  await ensureMenus();
});

chrome.runtime.onStartup.addListener(async () => {
  try {
    await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  } catch (err) {
    console.error("onStartup setPanelBehavior hatası:", err);
  }
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  let kind = null;
  let action = "";
  const menuId = String(info.menuItemId || "");
  if (menuId.startsWith(MENU_SELECTION_PREFIX) && SELECTION_ACTIONS[menuId.slice(MENU_SELECTION_PREFIX.length)]) {
    kind = "selection_run";
    action = menuId.slice(MENU_SELECTION_PREFIX.length);
  } else if (info.menuItemId === MENU_SUMMARIZE_PAGE) kind = "summarize_page";
  else if (info.menuItemId === MENU_ASK_SELECTION) kind = "ask_selection";
  else if (info.menuItemId === MENU_ADD_PAGE_CONTEXT) kind = "add_page_context";
  else if (info.menuItemId === MENU_IMAGE_TRANSLATE || info.menuItemId === MENU_VIDEO_TRANSLATE) kind = "image_translate";
  else return;

  try {
    if (tab?.windowId !== undefined) {
      await chrome.sidePanel.open({ windowId: tab.windowId });
    }

    const pendingAction = {
      id: crypto.randomUUID(),
      kind,
      action,
      selectionText: kind === "ask_selection" || kind === "selection_run" ? info.selectionText || "" : "",
      // Görselin adresi panelde indirilir. Videoda adres verilmez, panel sekmenin görüntüsünü alır.
      srcUrl: info.menuItemId === MENU_IMAGE_TRANSLATE ? String(info.srcUrl || "") : "",
      tabId: tab?.id ?? null,
      createdAt: Date.now()
    };

    await chrome.storage.session.set({ pendingAction });
    await flashBadge("AGY");

    try {
      await chrome.runtime.sendMessage({ type: "PENDING_ACTION", pendingAction });
    } catch {
      // Side panel henüz açılıyor olabilir; açılınca session storage'dan okuyacak
    }
  } catch (err) {
    console.error("Bağlam menüsü işlemi başarısız:", err);
  }
});

/* Altyazı işi burada yürür, böylece yan panel kapansa da çeviri sürer. Açık köprü kapısı betiği canlı tutar. */
const NATIVE_HOST_NAME = "com.yzo.agy_bridge";
const SUBTITLE_STATE_KEY = "altyaziSonIs";
const SUBTITLE_VIEW_KEY = "altyaziGorunum";
let subtitleViewLoaded = false;

const subtitleJobs = createSubtitleJobRunner({
  connectPort: () => chrome.runtime.connectNative(NATIVE_HOST_NAME),
  // Biten çeviriler bu profilde kalıcı durur, aynı video yeniden açılınca model çağrılmaz.
  cache: createSubtitleCache(chrome.storage.local),
  saveView: (view) => chrome.storage.local.set({ [SUBTITLE_VIEW_KEY]: view }),
  executeScript: async (tabId, func, args = []) => {
    const [result] = await chrome.scripting.executeScript({ target: { tabId }, func, args });
    return result?.result ?? null;
  },
  notify: (job) => {
    // İş bitince sonuç saklanır, betik uykuya dalsa da kart ve SRT dosyası geri gelir.
    if (job?.status === "done") {
      chrome.storage.session.set({ [SUBTITLE_STATE_KEY]: subtitleJobs.exportState() }).catch(() => {});
    }
    return chrome.runtime.sendMessage({ type: "ALTYAZI_DURUM", job });
  }
});

async function ensureSubtitleState() {
  if (!subtitleViewLoaded) {
    subtitleViewLoaded = true;
    try {
      const saved = await chrome.storage.local.get(SUBTITLE_VIEW_KEY);
      subtitleJobs.loadView(saved?.[SUBTITLE_VIEW_KEY]);
    } catch {
      // Tercih okunamazsa varsayılan görünüm kalır.
    }
  }
  if (subtitleJobs.status()) return;
  try {
    const saved = await chrome.storage.session.get(SUBTITLE_STATE_KEY);
    subtitleJobs.restore(saved?.[SUBTITLE_STATE_KEY]);
  } catch {
    // Saklanan iş yoksa yapılacak bir şey yoktur.
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const type = message?.type;
  if (typeof type !== "string" || !type.startsWith("ALTYAZI_") || type === "ALTYAZI_DURUM") return false;
  if (sender?.id !== chrome.runtime.id) return false;
  (async () => {
    await ensureSubtitleState();
    if (type === "ALTYAZI_BASLAT") {
      const started = await subtitleJobs.start({
        tabId: Number(message.tabId),
        videoId: String(message.videoId || ""),
        models: Array.isArray(message.models) ? message.models : [],
        selectedModel: String(message.selectedModel || ""),
        force: message.force === true
      });
      return { ok: started.ok, error: started.error || "", job: started.job || null };
    }
    if (type === "ALTYAZI_DURDUR") return { job: subtitleJobs.stop() };
    if (type === "ALTYAZI_GORUNUM") return { job: await subtitleJobs.setView({ mode: message.mode, size: message.size }) };
    if (type === "ALTYAZI_GIZLE_GOSTER") return { job: await subtitleJobs.toggle() };
    if (type === "ALTYAZI_SRT") return subtitleJobs.srt();
    return { job: subtitleJobs.status() };
  })()
    .then(sendResponse)
    .catch(() => sendResponse(null));
  return true;
});

/* Klavye kısayolu tam ekranda da çalışır. Betik uykudan kalkmış olabilir, önce son iş geri yüklenir. */
chrome.commands.onCommand.addListener(async (command) => {
  if (command !== COMMAND_SUBTITLE_TOGGLE) return;
  try {
    await ensureSubtitleState();
    await subtitleJobs.toggle();
  } catch (err) {
    console.error("Altyazı kısayolu çalışmadı:", err);
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  subtitleJobs.tabRemoved(tabId);
});
