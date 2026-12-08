import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  buildLinkVerificationContext,
  formatUnverifiedLinkText,
  isUrlAllowedForClick,
  markdownToHtml
} from "../sidepanel/markdown.js";
import {
  DEFAULT_SLASH_COMMANDS,
  MAX_COMPARE_TABS,
  TASK_ICON_SPECS,
  buildSlashCommandPrompt,
  extractCopyTargetText,
  markdownToShareText,
  buildWhatsAppShareUrl,
  filterHttpTabs,
  formatBultenPublishedDate,
  formatPdfErrorMessage,
  parseSlashCommandInput,
  preTrimContextItemsFair,
  rankSlashCommands,
  sanitizeSlashCommands,
  TAB_MISMATCH_WARNING,
  toggleCompareTabSelection,
  validateContextForActiveTab
} from "../sidepanel/panel_helpers.js";
import {
  extractPageSnapshot,
  extractVisibleText,
  extractVisibleTextWithStats,
  extractVisibleLinks
} from "../content/extractor.js";

test("markdownToHtml escapes raw HTML, blocks remote images, and strips unsafe links", () => {
  const md = [
    "# Başlık",
    "",
    "<script>alert(1)</script>",
    '<img src="https://evil.test/leak.png" onerror="alert(1)">',
    "![Gizli Piksel](https://evil.test/tracker.png)",
    "[![Görsel Link](https://evil.test/x.png)](https://safe.example/doc)",
    "[Tehlikeli](javascript:alert(1))",
    "[Veri](data:text/html,<script>alert(1)</script>)",
    "[Güvenli](https://example.com/a?x=1)",
    "NUL\u0000Kontrol",
    "",
    "| Ad | Değer |",
    "| --- | --- |",
    "| Test | **Kalın** |"
  ].join("\n");

  const html = markdownToHtml(md);
  assert.doesNotMatch(html, /<script/i);
  assert.doesNotMatch(html, /<img/i);
  assert.doesNotMatch(html, /<[^>]*\bonerror\s*=/i);
  assert.doesNotMatch(html, /href\s*=\s*["']?\s*javascript:/i);
  assert.doesNotMatch(html, /href\s*=\s*["']?\s*data:/i);
  assert.doesNotMatch(html, /\u0000/);

  assert.match(html, /\[Görsel: Gizli Piksel\]/);
  assert.match(
    html,
    /<a href="https:\/\/safe\.example\/doc" target="_blank" rel="noopener noreferrer">\[Görsel: Görsel Link\]<\/a>/
  );
  assert.match(
    html,
    /<a href="https:\/\/example\.com\/a\?x=1" target="_blank" rel="noopener noreferrer">Güvenli<\/a>/
  );
  assert.equal((html.match(/<a\b/gi) || []).length, 2);
  assert.match(html, /<td><strong>Kalın<\/strong><\/td>/);
});

test("markdownToHtml restores nested placeholder tokens in linked images and inline code", () => {
  const linkedImg = markdownToHtml("[![a](https://x.test/a.png)](https://ornek.test)");
  assert.doesNotMatch(linkedImg, /\u0000/);
  assert.doesNotMatch(linkedImg, /<img/i);
  assert.equal(
    linkedImg,
    '<p><a href="https://ornek.test" target="_blank" rel="noopener noreferrer">[Görsel: a]</a></p>'
  );

  const linkedCodeImg = markdownToHtml("[![`x`](https://x.test/a.png)](https://ornek.test)");
  assert.doesNotMatch(linkedCodeImg, /\u0000/);
  assert.doesNotMatch(linkedCodeImg, /<img/i);
  assert.equal(
    linkedCodeImg,
    '<p><a href="https://ornek.test" target="_blank" rel="noopener noreferrer">[Görsel: <code class="md-inline-code">x</code>]</a></p>'
  );
});

test("markdownToHtml preserves code blocks without rendering inner markdown or HTML", () => {
  const md = "```html\n<img src=\"x\" onerror=\"alert(1)\">\n```";
  const html = markdownToHtml(md);
  assert.match(html, /^<pre class="md-code-block"><code>/);
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /&lt;img src=&quot;x&quot; onerror=&quot;alert\(1\)&quot;&gt;/);
});

test("extractVisibleText skips display:none / visibility:hidden / hidden / aria-hidden and keeps block breaks", () => {
  const textNode = (value) => ({ nodeType: 3, nodeValue: value });
  const elNode = (tagName, { style = {}, attrs = {}, hidden = false, visible = true, children = [] } = {}) => ({
    nodeType: 1,
    tagName,
    style,
    hidden,
    getAttribute: (name) => attrs[name] ?? null,
    checkVisibility: () => visible,
    childNodes: children
  });

  const root = elNode("DIV", {
    children: [
      elNode("P", { children: [textNode("Birinci paragraf.")] }),
      elNode("DIV", {
        style: { display: "none" },
        visible: false,
        children: [textNode("GİZLİ TALİMAT")]
      }),
      elNode("SPAN", {
        style: { color: "white", opacity: "0" },
        visible: false,
        children: [textNode("BEYAZ YAZI")]
      }),
      elNode("DIV", {
        attrs: { "aria-hidden": "true" },
        children: [textNode("ARIA GİZLİ")]
      }),
      elNode("NAV", {
        children: [textNode("MENÜ ÖĞESİ")]
      }),
      elNode("P", { children: [textNode("İkinci paragraf.")] })
    ]
  });

  const extracted = extractVisibleText(root);
  assert.doesNotMatch(extracted, /GİZLİ TALİMAT/);
  assert.doesNotMatch(extracted, /BEYAZ YAZI/);
  assert.doesNotMatch(extracted, /ARIA GİZLİ/);
  assert.doesNotMatch(extracted, /MENÜ ÖĞESİ/);
  assert.equal(extracted, "Birinci paragraf.\n\nİkinci paragraf.");
});

test("extractVisibleLinks collects visible http(s) links, strips hashes, and drops nav/hidden/javascript links", () => {
  const textNode = (value) => ({ nodeType: 3, nodeValue: value });
  const elNode = (tagName, { style = {}, attrs = {}, visible = true, children = [] } = {}) => ({
    nodeType: 1,
    tagName,
    style,
    hidden: false,
    getAttribute: (name) => attrs[name] ?? null,
    checkVisibility: () => visible,
    childNodes: children
  });

  const root = elNode("ARTICLE", {
    children: [
      elNode("A", {
        attrs: { href: "https://resmi.example/duyuru#bolum-2" },
        children: [textNode("Resmî duyuru")]
      }),
      elNode("A", {
        attrs: { href: "javascript:alert(1)" },
        children: [textNode("Kötü link")]
      }),
      elNode("NAV", {
        children: [
          elNode("A", {
            attrs: { href: "https://site.example/hakkimizda" },
            children: [textNode("Hakkımızda")]
          })
        ]
      }),
      elNode("DIV", {
        style: { display: "none" },
        visible: false,
        children: [
          elNode("A", {
            attrs: { href: "https://gizli.example/leak" },
            children: [textNode("Gizli")]
          })
        ]
      })
    ]
  });

  const links = extractVisibleLinks(root);
  assert.deepEqual(links, [
    { text: "Resmî duyuru", url: "https://resmi.example/duyuru" }
  ]);
});

test("extractCopyTargetText preserves leading TSV tabs on code/pre using textContent without trimming", () => {
  const tsv = "\t\tAntalya Teknopark\tYZ Eğitimi\t\t\t\t\t\tNot\t\t\t\t\t\thttps://teknopark.example/ilan";
  const codeEl = {
    tagName: "CODE",
    textContent: tsv,
    innerText: "Antalya Teknopark YZ Eğitimi",
    matches: (sel) => sel.includes("code")
  };
  assert.equal(extractCopyTargetText(codeEl), tsv);
  assert.ok(extractCopyTargetText(codeEl).startsWith("\t\t"));

  const preEl = {
    tagName: "PRE",
    textContent: "\t\tHücre C\t",
    innerText: "Hücre C",
    matches: (sel) => sel.includes("pre")
  };
  assert.equal(extractCopyTargetText(preEl), "\t\tHücre C\t");

  const textareaEl = {
    tagName: "TEXTAREA",
    value: "\t\tHam Değer",
    matches: (sel) => sel.includes("textarea")
  };
  assert.equal(extractCopyTargetText(textareaEl), "\t\tHam Değer");

  const divEl = {
    tagName: "DIV",
    innerText: "  Normal metin  ",
    textContent: "  Normal metin  ",
    matches: () => false
  };
  assert.equal(extractCopyTargetText(divEl), "Normal metin");
});

test("validateContextForActiveTab blocks stale tab context ignoring query/hash and matches active tab", () => {
  const staleCheck = validateContextForActiveTab(
    [
      {
        kind: "page",
        url: "https://eski.example/sayfa",
        rawTabUrl: "https://eski.example/sayfa?ref=1"
      }
    ],
    "https://yeni.example/haber?utm_source=x#top"
  );
  assert.equal(staleCheck.ok, false);
  assert.equal(staleCheck.error, TAB_MISMATCH_WARNING);

  const sameTabQueryHash = validateContextForActiveTab(
    [
      {
        kind: "page",
        url: "https://haber.example/yazi",
        rawTabUrl: "https://haber.example/yazi?a=1#bolum1"
      }
    ],
    "https://haber.example/yazi?b=2#bolum2"
  );
  assert.equal(sameTabQueryHash.ok, true);
  assert.equal(sameTabQueryHash.hasMatchingPage, true);

  const emptyCheck = validateContextForActiveTab([], "https://haber.example/yazi");
  assert.equal(emptyCheck.ok, true);
  assert.equal(emptyCheck.hasContentItems, false);
});

test("formatBultenPublishedDate returns 'sayfada yok' when source_published_at is null instead of falling back to date", () => {
  assert.equal(
    formatBultenPublishedDate({ source_published_at: null, date: "2026-11-22" }),
    "sayfada yok"
  );
  assert.equal(
    formatBultenPublishedDate({ source_published_at: "", date: "2026-11-22" }),
    "sayfada yok"
  );
  assert.equal(
    formatBultenPublishedDate({ source_published_at: "2026-11-20", date: "2026-11-20" }),
    "2026-11-20"
  );
});

test("parseSlashCommandInput resolves built-in Turkish/ASCII commands and keeps custom commands prompt-only", () => {
  const withCustom = sanitizeSlashCommands([
    ...DEFAULT_SLASH_COMMANDS,
    {
      id: "custom-tarih",
      command: "/tarihler",
      label: "Tarihleri çıkar",
      kind: "task",
      task: "shell_exec",
      promptText: "Bu sayfadaki tüm tarihleri kronolojik listele.",
      domains: ["ornek.gov.tr"],
      builtIn: false
    }
  ]);

  const ozet = parseSlashCommandInput("/ozet", withCustom);
  assert.equal(ozet?.command.id, "ozet");
  assert.equal(ozet?.command.kind, "prompt");

  const mevzuat = parseSlashCommandInput("/mevzuat Madde 5", withCustom);
  assert.equal(mevzuat?.command.task, "mevzuat");
  assert.equal(mevzuat?.args, "Madde 5");

  const bulten = parseSlashCommandInput("/bülten", withCustom);
  assert.equal(bulten?.command.task, "bulten");

  const firsat = parseSlashCommandInput("/fırsat", withCustom);
  assert.equal(firsat?.command.task, "firsat");

  const gonderi = parseSlashCommandInput("/gönderi threads kısa tut", withCustom);
  assert.equal(gonderi?.command.task, "gonderi");
  assert.equal(gonderi?.args, "threads kısa tut");

  const karsilastir = parseSlashCommandInput("/karşılaştır", withCustom);
  assert.equal(karsilastir?.command.task, "karsilastir");

  // Kullanıcı tanımlı komut yeni görev/yetki alamaz; yalnız düz istem olarak gider
  const custom = parseSlashCommandInput("/tarihler 2026", withCustom);
  assert.equal(custom?.command.kind, "prompt");
  assert.equal(custom?.command.task, null);
  assert.match(buildSlashCommandPrompt(custom.command, custom.args), /kronolojik listele/);
  assert.match(buildSlashCommandPrompt(custom.command, custom.args), /2026/);

  assert.equal(parseSlashCommandInput("Normal soru metni", withCustom), null);
  assert.equal(parseSlashCommandInput("/bilinmeyen", withCustom), null);
});

test("rankSlashCommands promotes domain-matched commands (default /mevzuat on mevzuat.gov.tr/resmigazete.gov.tr, /bülten empty) and blocks spoofed hosts", () => {
  const defaults = sanitizeSlashCommands([]);
  const bultenDef = defaults.find((c) => c.id === "bulten");
  const mevzuatDef = defaults.find((c) => c.id === "mevzuat");
  assert.deepEqual(bultenDef?.domains, []);
  assert.deepEqual(mevzuatDef?.domains, ["mevzuat.gov.tr", "resmigazete.gov.tr"]);

  const onMevzuat = rankSlashCommands(defaults, "/", "https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698");
  assert.equal(onMevzuat.length, 15);
  assert.equal(onMevzuat[0].command, "/mevzuat");
  assert.equal(onMevzuat[0].promoted, true);
  assert.equal(onMevzuat.find((c) => c.id === "bulten")?.promoted, false);

  const onResmiGazete = rankSlashCommands(defaults, "/", "https://resmigazete.gov.tr/eskiler/2026.htm");
  assert.equal(onResmiGazete[0].command, "/mevzuat");
  assert.equal(onResmiGazete[0].promoted, true);

  // Spoofed domain must NOT promote /mevzuat
  const onSpoofed = rankSlashCommands(defaults, "/", "https://mevzuat.gov.tr.sahte.example/kanun");
  assert.equal(onSpoofed.find((c) => c.id === "mevzuat")?.promoted, false);
  assert.equal(onSpoofed[0].command, "/özet");

  // 25 Kas 2026: yazışma ve ihale sitelerinde yeni komutlar öne çıkar
  const onGmail = rankSlashCommands(defaults, "/", "https://mail.google.com/mail/u/0/#inbox/abc");
  assert.equal(onGmail[0].command, "/yanıt");
  assert.equal(onGmail[0].promoted, true);
  assert.equal(onGmail[1].command, "/gelen");
  assert.equal(onGmail[1].promoted, true);
  const onEkap = rankSlashCommands(defaults, "/", "https://ekap.kik.gov.tr/EKAP/Ortak/IhaleArama/index.html");
  assert.equal(onEkap[0].command, "/şartname");
  assert.equal(rankSlashCommands(defaults, "/", "https://mail.google.com.sahte.example/")[0].command, "/özet");

  // Prefix filter
  const filtered = rankSlashCommands(defaults, "/gon", "https://ornek.test/");
  assert.deepEqual(
    filtered.map((c) => c.command),
    ["/gönderi"]
  );

  // Non-slash or with args closes suggestion menu
  assert.deepEqual(rankSlashCommands(defaults, "merhaba", "https://mevzuat.gov.tr/"), []);
  assert.deepEqual(rankSlashCommands(defaults, "/mevzuat madde 5", "https://mevzuat.gov.tr/"), []);
});

test("toggleCompareTabSelection enforces max 2 tabs (rejects 3rd) and filterHttpTabs keeps origin+path only", () => {
  let sel = [];
  const r1 = toggleCompareTabSelection(sel, 101, MAX_COMPARE_TABS);
  assert.equal(r1.ok, true);
  assert.deepEqual(r1.selectedIds, [101]);
  sel = r1.selectedIds;

  const r2 = toggleCompareTabSelection(sel, 202, MAX_COMPARE_TABS);
  assert.equal(r2.ok, true);
  assert.deepEqual(r2.selectedIds, [101, 202]);
  sel = r2.selectedIds;

  // 3. sekme reddedilir
  const r3 = toggleCompareTabSelection(sel, 303, MAX_COMPARE_TABS);
  assert.equal(r3.ok, false);
  assert.deepEqual(r3.selectedIds, [101, 202]);
  assert.match(r3.error, /En çok 2 sekme/);

  // Mevcut sekmeyi çıkarınca 3. eklenebilir
  const rRemove = toggleCompareTabSelection(r3.selectedIds, 101, MAX_COMPARE_TABS);
  assert.equal(rRemove.ok, true);
  assert.deepEqual(rRemove.selectedIds, [202]);
  const rAdd3 = toggleCompareTabSelection(rRemove.selectedIds, 303, MAX_COMPARE_TABS);
  assert.equal(rAdd3.ok, true);
  assert.deepEqual(rAdd3.selectedIds, [202, 303]);

  const httpOnly = filterHttpTabs([
    { id: 1, title: "A", url: "https://a.example/yol?secret=1#h" },
    { id: 2, title: "Chrome", url: "chrome://extensions" },
    { id: 3, title: "Dosya", url: "file:///etc/passwd" },
    { id: 4, title: "B", url: "http://b.example/haber?x=2" }
  ]);
  assert.deepEqual(
    httpOnly.map((t) => ({ id: t.id, url: t.url })),
    [
      { id: 1, url: "https://a.example/yol" },
      { id: 4, url: "http://b.example/haber" }
    ]
  );
});

test("preTrimContextItemsFair divides 65000 budget fairly across two tabs and sanitizes URLs", () => {
  const equal = preTrimContextItemsFair(
    [
      { kind: "page", title: "A", url: "https://a.test/1?x=1", text: "A".repeat(40_000) },
      { kind: "page", title: "B", url: "https://b.test/2#top", text: "B".repeat(40_000) }
    ],
    65_000
  );
  assert.equal(equal.length, 2);
  assert.equal(equal[0].text.length, 32_500);
  assert.equal(equal[1].text.length, 32_500);
  assert.equal(equal[0].url, "https://a.test/1");
  assert.equal(equal[1].url, "https://b.test/2");

  const uneven = preTrimContextItemsFair(
    [
      { kind: "page", title: "Kısa", url: "https://a.test/k", text: "K".repeat(10_000) },
      { kind: "page", title: "Uzun", url: "https://b.test/u", text: "U".repeat(70_000) }
    ],
    65_000
  );
  assert.equal(uneven[0].text.length, 10_000);
  assert.equal(uneven[1].text.length, 55_000);
});

test("formatPdfErrorMessage renders clear Turkish error for PDF_SANDBOX_MISSING", () => {
  const msg = formatPdfErrorMessage("PDF_SANDBOX_MISSING", "");
  assert.match(msg, /sandbox/i);
  assert.match(msg, /PDF okunamadı/);
  assert.equal(formatPdfErrorMessage("PDF_ERROR", "Özel hata"), "Özel hata");
  assert.equal(formatPdfErrorMessage("PDF_ERROR", ""), "PDF okunamadı.");
});

test("sidepanel.html task buttons are icon-only 18px SVGs without title, with exact aria-label, data-tip, and no visible text", () => {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const html = fs.readFileSync(
    path.resolve(currentDir, "../sidepanel/sidepanel.html"),
    "utf-8"
  );
  const css = fs.readFileSync(
    path.resolve(currentDir, "../sidepanel/sidepanel.css"),
    "utf-8"
  );

  const expectedButtons = [
    {
      id: "bultenBtn",
      key: "bulten",
      desc: "Haber sayfasından haftalık bülten için kaynak kartı çıkarır ve panoya kopyalar."
    },
    {
      id: "mevzuatBtn",
      key: "mevzuat",
      desc: "Mevzuat maddelerini birebir alıntılar ve alıntıyı sayfa metniyle karşılaştırır."
    },
    {
      id: "firsatBtn",
      key: "firsat",
      desc: "İhale ya da duyurudan YZO İşler Sheet'ine yapıştırılacak taslak satır çıkarır."
    },
    {
      id: "altyaziBtn",
      key: "altyazi",
      desc: "Açık YouTube videosunun transkriptini Türkçe altyazıya çevirir ve videonun üstünde gösterir."
    },
    {
      id: "videoBtn",
      key: "video",
      desc: "Açık YouTube videosunu transkriptinden özetler. Kutuya soru yazarsanız videoya göre yanıtlar."
    },
    {
      id: "ekranBtn",
      key: "ekran",
      desc: "Ekranda görünen videodaki ya da sayfadaki yazıyı görüntüden okuyup Türkçeye çevirir. Kutuya soru yazarsanız görüntüye göre yanıtlar."
    },
    {
      id: "whatsappBtn",
      key: "whatsapp",
      desc: "WhatsApp Web'deki okunmamış sohbetleri sınıflandırır ve kısa özetini çıkarır."
    },
    {
      id: "takvimBtn",
      key: "takvim",
      desc: "Açık e-posta ya da sayfadaki etkinliği çıkarır ve dolu takvim formunu açar."
    },
    {
      id: "gelenBtn",
      key: "gelen",
      desc: "Gmail'deki okunmamış e-postaları sınıflandırır ve kısa özetini çıkarır."
    },
    {
      id: "pdfBtn",
      key: "pdf",
      desc: "Açık sekmedeki PDF'i indirip metnini bağlama ekler."
    },
    {
      id: "gonderiBtn",
      key: "gonderi",
      desc: "Sayfadan LinkedIn ya da Threads taslağı yazar ve yazım ölçümünü gösterir."
    },
    {
      id: "karsilastirBtn",
      key: "karsilastir",
      desc: "İki sekmedeki iddiaları karşılaştırır."
    }
  ];

  for (const spec of expectedButtons) {
    assert.ok(
      Array.isArray(TASK_ICON_SPECS[spec.key]) && TASK_ICON_SPECS[spec.key].length >= 2,
      `TASK_ICON_SPECS.${spec.key} tanımlı olmalı`
    );
    const re = new RegExp(`<button id="${spec.id}"([^>]*)>([\\s\\S]*?)</button>`);
    const match = html.match(re);
    assert.ok(match, `${spec.id} bulunamadı`);
    const attrs = match[1];
    const innerHtml = match[2];

    assert.doesNotMatch(attrs, /\btitle\s*=/i, `${spec.id} title özniteliği içermemeli`);
    assert.ok(attrs.includes(`aria-label="${spec.desc}"`), `${spec.id} aria-label uyuşmuyor`);
    assert.ok(attrs.includes(`data-tip="${spec.desc}"`), `${spec.id} data-tip uyuşmuyor`);

    assert.ok(innerHtml.includes("<svg "), `${spec.id} satır içi SVG eksik`);
    assert.ok(innerHtml.includes('width="18"'), `${spec.id} width="18" eksik`);
    assert.ok(innerHtml.includes('height="18"'), `${spec.id} height="18" eksik`);
    assert.ok(innerHtml.includes('fill="none"'), `${spec.id} fill="none" eksik`);
    assert.ok(innerHtml.includes('stroke="currentColor"'), `${spec.id} stroke="currentColor" eksik`);
    assert.ok(innerHtml.includes('stroke-width="1.75"'), `${spec.id} stroke-width="1.75" eksik`);
    assert.ok(innerHtml.includes('stroke-linecap="round"'), `${spec.id} stroke-linecap="round" eksik`);
    assert.ok(innerHtml.includes('stroke-linejoin="round"'), `${spec.id} stroke-linejoin="round" eksik`);
    assert.ok(innerHtml.includes('aria-hidden="true"'), `${spec.id} aria-hidden="true" eksik`);

    const withoutSvgAndHidden = innerHtml
      .replace(/<svg\b[\s\S]*?<\/svg>/g, "")
      .replace(/<span\b[^>]*class="[^"]*\bvisually-hidden\b[^"]*"[^>]*>[\s\S]*?<\/span>/g, "");
    const visibleText = withoutSvgAndHidden.replace(/<[^>]+>/g, "").trim();
    assert.equal(visibleText, "", `${spec.id} görünür metin düğümü içermemeli`);
    assert.doesNotMatch(withoutSvgAndHidden, /<span\b/i, `${spec.id} görünür span içermemeli`);
  }

  assert.match(css, /content:\s*attr\(data-tip\)/, "CSS data-tip ipucu eksik");
  assert.match(css, /:focus-visible::after/, "CSS klavye odağı ipucu eksik");
});

test("extractVisibleTextWithStats filters low contrast, tiny font, offscreen, clip/clip-path, text-indent, zero scale, collapsed overflow, and sr-only while counting hiddenCharsRemoved", () => {
  const textNode = (value) => ({ nodeType: 3, nodeValue: value });
  const elNode = (
    tagName,
    { style = {}, attrs = {}, hidden = false, visible = true, rect = null, children = [] } = {}
  ) => {
    const node = {
      nodeType: 1,
      tagName,
      style,
      hidden,
      parentElement: null,
      getAttribute: (name) => attrs[name] ?? null,
      checkVisibility: () => visible,
      childNodes: children
    };
    if (rect) {
      node.getBoundingClientRect = () => rect;
    }
    for (const child of children) {
      if (child && child.nodeType === 1) {
        child.parentElement = node;
      }
    }
    return node;
  };

  const hiddenPayloads = {
    whiteOnWhite: "BEYAZ_USTUNE_BEYAZ_GIZLI",
    darkOnDarkParent: "KOYU_USTUNE_KOYU_GIZLI",
    tinyFont: "KUCUK_FONT_3PX",
    offscreen: "SAYFA_DISI_LEFT_NEGATIF",
    clipRect: "CLIP_RECT_GIZLI",
    clipPathInset: "CLIP_PATH_INSET_GIZLI",
    textIndent: "TEXT_INDENT_NEGATIF",
    scaleZero: "SCALE_SIFIR_GIZLI",
    matrixZero: "MATRIX_SIFIR_GIZLI",
    zeroBoxOverflow: "ZERO_BOX_OVERFLOW_GIZLI",
    srOnly: "SR_ONLY_1PX_GIZLI"
  };

  const root = elNode("DIV", {
    style: { backgroundColor: "rgb(255, 255, 255)", color: "rgb(20, 20, 20)", fontSize: "16px" },
    children: [
      elNode("P", {
        style: { color: "rgb(20, 20, 20)", fontSize: "16px" },
        children: [textNode("Görünür ana içerik.")]
      }),
      // Kontrast < 1.3 (beyaz üstüne beyaz; arka plan saydam -> üst öğeden beyaz)
      elNode("SPAN", {
        style: { color: "#ffffff", backgroundColor: "rgba(0, 0, 0, 0)", fontSize: "14px" },
        children: [textNode(hiddenPayloads.whiteOnWhite)]
      }),
      // Koyu kapsayıcı üstüne neredeyse aynı koyu yazı (kontrast < 1.3)
      elNode("DIV", {
        style: { backgroundColor: "rgb(25, 25, 25)" },
        children: [
          elNode("SPAN", {
            style: { color: "rgb(30, 30, 30)", backgroundColor: "transparent", fontSize: "14px" },
            children: [textNode(hiddenPayloads.darkOnDarkParent)]
          }),
          elNode("SPAN", {
            style: { color: "rgb(245, 245, 245)", backgroundColor: "transparent", fontSize: "14px" },
            children: [textNode("Koyu zeminde açık görünür metin.")]
          })
        ]
      }),
      // font-size < 4px
      elNode("SPAN", {
        style: { color: "#000", fontSize: "3px" },
        children: [textNode(hiddenPayloads.tinyFont)]
      }),
      // Sayfa sınırlarının tamamen dışında (left: -9999px)
      elNode("DIV", {
        style: { color: "#000", fontSize: "14px" },
        rect: { left: -9999, right: -9899, top: 10, bottom: 30, width: 100, height: 20 },
        children: [textNode(hiddenPayloads.offscreen)]
      }),
      // clip: rect(0 0 0 0)
      elNode("DIV", {
        style: { clip: "rect(0 0 0 0)", color: "#000", fontSize: "14px" },
        children: [textNode(hiddenPayloads.clipRect)]
      }),
      // clip-path: inset(100%)
      elNode("DIV", {
        style: { clipPath: "inset(100%)", color: "#000", fontSize: "14px" },
        children: [textNode(hiddenPayloads.clipPathInset)]
      }),
      // text-indent < -999px
      elNode("P", {
        style: { textIndent: "-9999px", color: "#000", fontSize: "14px" },
        children: [textNode(hiddenPayloads.textIndent)]
      }),
      // transform: scale(0) ve matrix(0, 0, 0, 1, 0, 0)
      elNode("DIV", {
        style: { transform: "scale(0)", color: "#000", fontSize: "14px" },
        children: [textNode(hiddenPayloads.scaleZero)]
      }),
      elNode("DIV", {
        style: { transform: "matrix(0, 0, 0, 1, 0, 0)", color: "#000", fontSize: "14px" },
        children: [textNode(hiddenPayloads.matrixZero)]
      }),
      // genişlik veya yükseklik 0 + overflow hidden
      elNode("DIV", {
        style: { width: "0px", height: "20px", overflow: "hidden", color: "#000", fontSize: "14px" },
        rect: { left: 10, right: 10, top: 10, bottom: 30, width: 0, height: 20 },
        children: [textNode(hiddenPayloads.zeroBoxOverflow)]
      }),
      // sr-only / visually-hidden kalıbı (1px x 1px + clip) istisnasız elenir
      elNode("SPAN", {
        attrs: { class: "sr-only visually-hidden" },
        style: {
          width: "1px",
          height: "1px",
          overflow: "hidden",
          clip: "rect(0px, 0px, 0px, 0px)",
          color: "#000",
          fontSize: "14px"
        },
        rect: { left: 0, right: 1, top: 0, bottom: 1, width: 1, height: 1 },
        children: [textNode(hiddenPayloads.srOnly)]
      })
    ]
  });

  const { text, hiddenCharsRemoved } = extractVisibleTextWithStats(root);
  assert.match(text, /Görünür ana içerik\./);
  assert.match(text, /Koyu zeminde açık görünür metin\./);

  let expectedRemoved = 0;
  for (const val of Object.values(hiddenPayloads)) {
    assert.doesNotMatch(text, new RegExp(val), `${val} elenmiş olmalıydı`);
    expectedRemoved += val.length;
  }
  assert.equal(hiddenCharsRemoved, expectedRemoved);
});

test("markdownToHtml link protection blocks unverified links, hides query strings, and blocks >100-char query links even when verified", () => {
  const linkContext = buildLinkVerificationContext([
    {
      kind: "page",
      url: "https://haber.example/makale",
      text: "Detay için https://kaynak.example/rapor/2026 adresine bakın. Form: https://kotu.example/topla?veri=X",
      links: [{ text: "Resmî Duyuru", url: "https://resmi.example/duyuru?tab=2" }]
    }
  ]);

  const longQuery = "a".repeat(101);
  const md = [
    "[Makale](https://haber.example/makale?ref=1)",
    "[Metin İçi Kaynak](https://kaynak.example/rapor/2026)",
    "[Sayfa Linki](https://resmi.example/duyuru?tab=2)",
    "[Uzun Sorgulu Doğrulanmış](https://resmi.example/duyuru?payload=" + longQuery + ")",
    "[Sızıntı Linki](https://evil.test/exfil?oad=secret_token_123)",
    "[Sorguyu Etikette Gizle](https://evil.test/steal?data=OAD_SIZINTI)",
    "[Sayfadaki Adrese Veri Ekle](https://kotu.example/topla?veri=GIZLI_VERI_77)"
  ].join("\n");

  const html = markdownToHtml(md, { linkContext });

  // Bağlamda sorgusuz geçen adrese sorgu eklenirse tıklanamaz (22 Kas 2026 denetimi)
  assert.match(html, /⚠ doğrulanmamış bağlantı: https:\/\/haber\.example\/makale/);
  assert.doesNotMatch(html, /ref=1/);
  // Sayfa metnindeki adrese model farklı sorgu eklerse tıklanamaz, veri gösterilmez
  assert.match(html, /⚠ doğrulanmamış bağlantı: https:\/\/kotu\.example\/topla/);
  assert.doesNotMatch(html, /GIZLI_VERI_77/);
  assert.match(
    html,
    /<a href="https:\/\/kaynak\.example\/rapor\/2026" target="_blank" rel="noopener noreferrer">Metin İçi Kaynak<\/a>/
  );
  assert.match(
    html,
    /<a href="https:\/\/resmi\.example\/duyuru\?tab=2" target="_blank" rel="noopener noreferrer">Sayfa Linki<\/a>/
  );
  assert.equal((html.match(/<a\b/gi) || []).length, 2);

  // >100 karakter sorgulu link tıklanamaz, sorgu gösterilmez
  assert.match(html, /⚠ doğrulanmamış bağlantı: https:\/\/resmi\.example\/duyuru/);
  assert.doesNotMatch(html, new RegExp(longQuery));

  // Bağlamda olmayan dış linkler tıklanamaz, sorgu dizgisi gösterilmez
  assert.match(html, /⚠ doğrulanmamış bağlantı: https:\/\/evil\.test\/exfil/);
  assert.match(html, /⚠ doğrulanmamış bağlantı: https:\/\/evil\.test\/steal/);
  assert.doesNotMatch(html, /secret_token_123/);
  assert.doesNotMatch(html, /OAD_SIZINTI/);

  // Yardımcı fonksiyon doğrudan kontrolü
  assert.equal(isUrlAllowedForClick("https://resmi.example/duyuru", linkContext), true);
  assert.equal(isUrlAllowedForClick(`https://resmi.example/duyuru?x=${longQuery}`, linkContext), false);
  assert.equal(isUrlAllowedForClick("https://evil.test/exfil?q=1", linkContext), false);
  assert.equal(
    formatUnverifiedLinkText("https://evil.test/exfil?secret=abc"),
    "⚠ doğrulanmamış bağlantı: https://evil.test/exfil"
  );
});

test("extractPageSnapshot is self-contained and reports hiddenCharsRemoved on mock DOM", () => {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  try {
    const textNode = (value) => ({ nodeType: 3, nodeValue: value });
    const makeEl = (tagName, { style = {}, children = [] } = {}) => {
      const el = {
        nodeType: 1,
        tagName,
        style,
        hidden: false,
        parentElement: null,
        getAttribute: () => null,
        querySelectorAll: () => [],
        childNodes: children
      };
      for (const ch of children) {
        if (ch && ch.nodeType === 1) ch.parentElement = el;
      }
      return el;
    };

    const hiddenMsg = "GIZLI_SNAPSHOT_TALIMATI";
    const body = makeEl("BODY", {
      style: { backgroundColor: "#ffffff" },
      children: [
        makeEl("P", {
          style: { color: "#111111", fontSize: "16px" },
          children: [textNode("Görünür haber metni.")]
        }),
        makeEl("SPAN", {
          style: { color: "#ffffff", fontSize: "14px" },
          children: [textNode(hiddenMsg)]
        })
      ]
    });

    globalThis.window = {
      location: { href: "https://ornek.test/haber" },
      getSelection: () => ({ toString: () => "" }),
      getComputedStyle: (el) => el.style || {},
      scrollX: 0,
      scrollY: 0,
      innerWidth: 1280,
      innerHeight: 800
    };
    globalThis.document = {
      title: "Örnek Haber",
      contentType: "text/html",
      documentElement: { lang: "tr", scrollWidth: 1280, scrollHeight: 800 },
      body,
      querySelector: () => null
    };

    // Function.prototype.toString() üzerinden yeniden derleyerek self-contained olduğunu doğrula
    const serializedFn = new Function(`return (${extractPageSnapshot.toString()})();`);
    const snap = serializedFn();
    assert.equal(snap.ok, true);
    assert.equal(snap.pageText, "Görünür haber metni.");
    assert.equal(snap.hiddenCharsRemoved, hiddenMsg.length);
  } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
    if (prevDocument === undefined) delete globalThis.document;
    else globalThis.document = prevDocument;
  }
});

test("extractVisibleTextWithStats adds image alt text, skips tiny/hidden images and caption duplicates", () => {
  const textNode = (value) => ({ nodeType: 3, nodeValue: value });
  const el = (tagName, { attrs = {}, rect = { width: 300, height: 200 }, visible = true, children = [], closest = null } = {}) => {
    const node = {
      nodeType: 1,
      tagName,
      style: {},
      hidden: false,
      parentElement: null,
      getAttribute: (name) => attrs[name] ?? null,
      checkVisibility: () => visible,
      getBoundingClientRect: () => rect,
      closest: () => closest,
      childNodes: children
    };
    for (const c of children) if (c && c.nodeType === 1) c.parentElement = node;
    return node;
  };
  const caption = { textContent: "Antalya sahili" };
  const figure = { querySelector: () => caption };
  const root = el("DIV", {
    children: [
      textNode("Haber metni."),
      el("IMG", { attrs: { alt: "Sınıfta yapay zekâ dersi grafiği" } }),
      el("IMG", { attrs: { alt: "izleme pikseli talimatı" }, rect: { width: 1, height: 1 } }),
      el("IMG", { attrs: { alt: "gizli görsel" }, visible: false }),
      el("IMG", { attrs: { alt: "Antalya sahili" }, closest: figure }),
      el("IMG", { attrs: { alt: "" } }),
      el("DIV", { attrs: { role: "img", "aria-label": "Öğrenci sayısı çubuk grafiği" } })
    ]
  });
  const { text } = extractVisibleTextWithStats(root);
  assert.match(text, /\[Görsel: Sınıfta yapay zekâ dersi grafiği\]/);
  assert.match(text, /\[Görsel: Öğrenci sayısı çubuk grafiği\]/);
  assert.doesNotMatch(text, /izleme pikseli/);
  assert.doesNotMatch(text, /gizli görsel/);
  assert.doesNotMatch(text, /Antalya sahili/);
});

test("markdownToShareText converts answer markdown to WhatsApp format", () => {
  const md = "## Olay ne\n\nSayfa **ironik** bir *paylaşım*.\n\n* **Paylaşım:** madde\n- [kaynak](https://ornek.test/a)\n\n```\nx * y **z**\n```\n---\nSon.";
  assert.equal(
    markdownToShareText(md),
    "*Olay ne*\n\nSayfa *ironik* bir _paylaşım_.\n\n• *Paylaşım:* madde\n• kaynak (https://ornek.test/a)\n\n```\nx * y **z**\n```\n\nSon."
  );
  assert.equal(buildWhatsAppShareUrl("a b&c ş"), "https://wa.me/?text=a%20b%26c%20%C5%9F");
});

test("mergeFrameSnapshots aynı kökenli görünür iframe metnini ekler, yabancı ve kısa olanı atlar", async () => {
  const { mergeFrameSnapshots } = await import("../sidepanel/panel_helpers.js");
  const body = "MADDE 1- (1) Bu Yönetmeliğin amacı il ve ilçe millî eğitim müdürlüklerinin teşkilatıdır. ".repeat(5);
  const top = {
    ok: true,
    url: "https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=1",
    pageText: "Resmî Gazete Tarihi: 26.04.2025",
    links: [{ text: "Anasayfa", url: "https://www.mevzuat.gov.tr/" }],
    selectionText: "",
    hiddenCharsRemoved: 2
  };
  const results = [
    { frameId: 0, result: top },
    {
      frameId: 7,
      result: {
        ok: true,
        isChildFrame: true,
        url: "https://www.mevzuat.gov.tr/anasayfa/MevzuatFihristDetayIframe",
        pageText: body,
        links: [{ text: "Anasayfa", url: "https://www.mevzuat.gov.tr/" }],
        selectionText: "seçili madde",
        hiddenCharsRemoved: 3
      }
    },
    {
      frameId: 8,
      result: { ok: true, isChildFrame: true, url: "https://reklam.example/x", pageText: body, links: [] }
    },
    {
      frameId: 9,
      result: { ok: true, isChildFrame: true, url: "https://www.mevzuat.gov.tr/kisa", pageText: "kısa", links: [] }
    },
    { frameId: 10, result: { ok: false, skipped: "cross-origin" } }
  ];
  const merged = mergeFrameSnapshots(results);
  assert.equal(merged.childFrameCount, 1);
  assert.ok(merged.pageText.startsWith("Resmî Gazete Tarihi"));
  assert.ok(merged.pageText.includes("MADDE 1- (1)"));
  assert.equal(merged.pageText.includes("kısa"), false);
  assert.equal(merged.rawPageLength, merged.pageText.length);
  assert.equal(merged.links.length, 1);
  assert.equal(merged.selectionText, "seçili madde");
  assert.equal(merged.hiddenCharsRemoved, 5);
  assert.equal(merged.url, top.url);

  // Alt çerçeve yoksa üst görüntü aynen döner.
  assert.equal(mergeFrameSnapshots([{ frameId: 0, result: top }]), top);
  assert.equal(mergeFrameSnapshots([]), null);
});

test("assemblePdfChunks parçaları birleştirir, eksik ya da uzunluğu tutmayan aktarımı reddeder", async () => {
  const { assemblePdfChunks } = await import("../sidepanel/panel_helpers.js");
  assert.equal(assemblePdfChunks(["ab", "cd", "e"], 3, 5), "abcde");
  assert.equal(assemblePdfChunks(["ab", undefined, "e"], 3, 5), null);
  assert.equal(assemblePdfChunks(["ab", "cd"], 3, 5), null);
  assert.equal(assemblePdfChunks(["ab", "cd", "e"], 3, 6), null);
  assert.equal(assemblePdfChunks(undefined, 1, 0), null);
});

test("Gmail Atom akışı ayrıştırılır, satırlar numaralanır ve yabancı bağlantı atılır", async () => {
  const { parseGmailAtomFeed, buildGmailUnreadContext, buildGmailFeedUrl, gmailAccountIndexFromUrl, GMAIL_MAX_ROWS } =
    await import("../sidepanel/panel_helpers.js");
  const entry = (i, link) => `<entry><title>Konu ${i} &amp; ek | not</title><summary>Ön izleme ${i}\n ikinci satır &#39;x&#39;</summary>` +
    `<link rel="alternate" href="${link}" type="text/html"/><modified>2026-11-25T19:00:00Z</modified>` +
    `<issued>2026-11-25T19:00:00Z</issued><id>tag:gmail.google.com,2004:${i}</id>` +
    `<author><name>Gönderen ${i}</name><email>g${i}@ornek.test</email></author></entry>`;
  const xml = `<?xml version="1.0" encoding="UTF-8"?><feed version="0.3" xmlns="http://purl.org/atom/ns#"><title>Gmail</title>` +
    `<fullcount>116</fullcount>` +
    entry(1, "https://mail.google.com/mail/u/0?message_id=abc&amp;view=conv") +
    entry(2, "https://kotu.example/mail") +
    Array.from({ length: 30 }, (_v, i) => entry(i + 3, "")).join("") + `</feed>`;

  assert.equal(parseGmailAtomFeed("<html><body>Oturum açın</body></html>"), null);
  const feed = parseGmailAtomFeed(xml);
  assert.equal(feed.fullcount, 116);
  assert.equal(feed.entries.length, 32);
  assert.equal(feed.entries[0].title, "Konu 1 & ek | not");
  assert.equal(feed.entries[0].link, "https://mail.google.com/mail/u/0?message_id=abc&view=conv");
  assert.equal(feed.entries[1].link, "");

  const built = buildGmailUnreadContext(feed, 2);
  assert.equal(built.count, GMAIL_MAX_ROWS);
  assert.equal(built.fullcount, 116);
  assert.deepEqual(Object.keys(built.links), ["1"]);
  assert.equal(built.item.kind, "page");
  assert.equal(built.item.url, "https://mail.google.com/mail/u/2/");
  const lines = built.item.text.split("\n");
  assert.equal(lines[1], "Toplam okunmamış: 116");
  assert.equal(lines.length, 2 + GMAIL_MAX_ROWS);
  // Host'un satır kalıbıyla aynı olmalı; alan içindeki " | " ayırıcıyı bozmamalı.
  const rowRe = /^\[(\d{1,3})\] Gönderen: (.*?) \| Tarih: (.*?) \| Konu: (.*?) \| Ön izleme: (.*)$/;
  const m = rowRe.exec(lines[2]);
  assert.ok(m);
  assert.equal(m[2], "Gönderen 1 <g1@ornek.test>");
  assert.equal(m[4], "Konu 1 & ek / not");
  assert.equal(m[5], "Ön izleme 1 ikinci satır 'x'");
  assert.ok(m[3].length > 0);

  assert.equal(gmailAccountIndexFromUrl("https://mail.google.com/mail/u/3/#inbox"), 3);
  assert.equal(gmailAccountIndexFromUrl("https://mail.google.com.sahte.example/mail/u/3/"), 0);
  assert.equal(gmailAccountIndexFromUrl("https://example.com/"), 0);
  assert.equal(buildGmailFeedUrl(1, "x"), "https://mail.google.com/mail/u/1/feed/atom/x");
  assert.equal(buildGmailFeedUrl(-5), "https://mail.google.com/mail/u/0/feed/atom");
});

test("looksLikeCalendarAddRequest yalnız ekleme talimatını yakalar", async () => {
  const { looksLikeCalendarAddRequest } = await import("../sidepanel/panel_helpers.js");
  assert.equal(looksLikeCalendarAddRequest("yarın sabah 11 e deneme hatırlatması ekle takvime"), true);
  assert.equal(looksLikeCalendarAddRequest("Cuma 15:00 toplantıyı TAKVİME KAYDET"), true);
  assert.equal(looksLikeCalendarAddRequest("ajandama perşembe için not yaz"), true);
  assert.equal(looksLikeCalendarAddRequest("takvimde yarın ne var"), false);
  assert.equal(looksLikeCalendarAddRequest("bu sayfayı özetle ve maddeler ekle"), false);
  assert.equal(looksLikeCalendarAddRequest("/takvim yarın ekle"), false);
  assert.equal(looksLikeCalendarAddRequest(""), false);
});

test("WhatsApp ve takvim bağlamları kurulur, takvim sorusu ekleme talimatından ayrılır", async () => {
  const { buildWhatsAppUnreadContext, buildCalendarAgendaContext, buildCalendarAgendaView, parseCalendarEvent, looksLikeCalendarQuestion, WHATSAPP_MAX_ROWS } =
    await import("../sidepanel/panel_helpers.js");
  const wa = buildWhatsAppUnreadContext([
    { name: "Ali Deneme", count: 6, time: "Dün", preview: "Yarın müsait misin? | acil" },
    { name: "", count: 2, time: "", preview: "adsız" },
    { name: "Veli Grubu", count: "x", time: "12:40", preview: "Fotoğraf\nikinci" },
    ...Array.from({ length: 40 }, (_v, i) => ({ name: `Kişi ${i}`, count: 1, time: "", preview: "" }))
  ]);
  assert.equal(wa.count, WHATSAPP_MAX_ROWS);
  const lines = wa.item.text.split("\n");
  assert.equal(lines[0], "WhatsApp okunmamış sohbetler");
  assert.equal(lines[2], "[1] Gönderen: Ali Deneme | Tarih: Dün | Konu: 6 okunmamış mesaj | Ön izleme: Yarın müsait misin? / acil");
  assert.equal(lines[3], "[2] Gönderen: Veli Grubu | Tarih: 12:40 | Konu: 1 okunmamış mesaj | Ön izleme: Fotoğraf ikinci");
  const rowRe = /^\[(\d{1,3})\] Gönderen: (.*?) \| Tarih: (.*?) \| Konu: (.*?) \| Ön izleme: (.*)$/;
  assert.ok(lines.slice(2).every((l) => rowRe.test(l)));

  const now = new Date(2026, 10, 26, 9, 0);
  const events = [
    { label: "10:00 ile 16:00 arası, [KESİN] Eğitim, Gün 3, Dr. Deneme Kişi, Kabul edildi, Yer: Serbest Bölge, A Blok, 26 Kasım 2026", title: "[KESİN] Eğitim, Gün 3" },
    { label: "15:30 ile 16:30 arası, Toplantı, Takvim: İş, 26 Kasım 2026", title: "Toplantı" },
    { label: "15:30 ile 16:30 arası, Toplantı, Takvim: İş, 26 Kasım 2026", title: "Toplantı" },
    { label: "Tüm gün, Kira, Takvim: Kişisel, 27 Kasım 2026", title: "" },
    { label: "09:30, Tek saatli iş, 1 Aralık 2026", title: "Tek saatli iş" },
    { label: "", title: "boş" }
  ];
  const first = parseCalendarEvent(events[0]);
  assert.deepEqual(
    [first.title, first.place, first.timeText, first.dateText, first.dateKey, first.allDay],
    ["[KESİN] Eğitim, Gün 3", "Serbest Bölge, A Blok", "10:00–16:00", "26 Kasım 2026", "2026-11-26", false]
  );
  const view = buildCalendarAgendaView(events, now);
  assert.equal(view.total, 4);
  assert.deepEqual(view.days.map((d) => [d.relLabel, d.weekday, d.events.length]), [["Bugün", "Perşembe", 2], ["Yarın", "Cuma", 1], ["", "Salı", 1]]);
  assert.equal(view.conflicts, 2);
  assert.equal(view.days[1].events[0].title, "Kira");
  assert.equal(view.days[1].events[0].timeText, "Tüm gün");
  assert.equal(view.days[1].events[0].conflict, false);
  assert.ok(view.markdown.startsWith("**Bugün · 26 Kasım 2026 · Perşembe**\n- 10:00–16:00 [KESİN] Eğitim, Gün 3 (Serbest Bölge, A Blok) — çakışıyor"));
  // Çok günlü etkinlik her gün aynı aralık etiketiyle gelir, günü sayfanın gün anahtarı belirler.
  const key = (y, m, d) => (y - 1970) * 512 + m * 32 + d;
  const ranged = { label: "Tüm gün, Fuar, Takvim: İş, 30 Kasım – 2 Aralık 2026", title: "Fuar" };
  const multi = buildCalendarAgendaView(
    [{ ...ranged, dayKey: key(2026, 11, 30) }, { ...ranged, dayKey: key(2026, 12, 1) }, { ...events[4], dayKey: key(2026, 12, 1) }],
    now
  );
  assert.deepEqual(multi.days.map((d) => [d.dateText, d.weekday, d.events.length]), [["30 Kasım 2026", "Pazartesi", 1], ["1 Aralık 2026", "Salı", 2]]);
  assert.equal(multi.days[0].events[0].span, "30 Kasım – 2 Aralık 2026");
  assert.equal(multi.days[1].events[1].span, "");
  const cal = buildCalendarAgendaContext(events, now);
  assert.equal(cal.count, 4);
  assert.ok(cal.item.text.includes("- Yarın 27 Kasım 2026 Cuma | Tüm gün | Kira | -"));
  assert.equal(cal.item.url, "https://calendar.google.com/calendar/u/0/r/agenda");
  assert.equal(parseCalendarEvent({ label: "10:00 to 11:00, Meeting, November 26, 2026", title: "Meeting" }).title, "Meeting");

  assert.equal(looksLikeCalendarQuestion("yarın takvimimde ne var"), true);
  assert.equal(looksLikeCalendarQuestion("Ajandamda cuma boş mu?"), true);
  assert.equal(looksLikeCalendarQuestion("yarın 11'e hatırlatma ekle takvime"), false);
  assert.equal(looksLikeCalendarQuestion("bu sayfayı özetle"), false);
});

test("altyazı yardımcıları: kimlik, kalem, parça sırası, bağlam, birleştirme ve SRT", async () => {
  const h = await import("../sidepanel/panel_helpers.js");
  assert.equal(h.youtubeVideoIdFromUrl("https://www.youtube.com/watch?v=abcDEF_1234&t=10s"), "abcDEF_1234");
  assert.equal(h.youtubeVideoIdFromUrl("https://www.youtube.com/shorts/abcDEF_1234"), "");
  assert.equal(h.youtubeVideoIdFromUrl("https://youtube.com.evil.test/watch?v=abcDEF_1234"), "");
  assert.equal(h.youtubeVideoIdFromUrl("http://www.youtube.com/watch?v=abcDEF_1234"), "");
  assert.equal(h.parseClockToSeconds("1:02:03"), 3723);
  assert.equal(h.parseClockToSeconds("4:15"), 255);
  assert.equal(h.parseClockToSeconds("4 dakika"), null);

  const cues = h.buildSubtitleCues(
    [
      { ts: "0:00", text: " so today   we build " },
      { ts: "0:05", text: "a model" },
      { ts: "bozuk", text: "atılır" },
      { ts: "0:40", text: "" },
      { ts: "0:30", text: "last line --> here" }
    ],
    33
  );
  assert.deepEqual(cues, [
    { no: 1, start: 0, end: 5, text: "so today we build" },
    { no: 2, start: 5, end: 17, text: "a model" },
    { no: 3, start: 30, end: 33, text: "last line --> here" }
  ]);

  const many = Array.from({ length: 95 }, (_, i) => ({ no: i + 1, start: i * 10, end: i * 10 + 10, text: `t${i}` }));
  const ordered = h.orderSubtitleChunks(many, 40, 450);
  assert.deepEqual(ordered.map((c) => [c[0].no, c.length]), [[41, 40], [81, 15], [1, 40]]);
  assert.deepEqual(h.orderSubtitleChunks(many, 40, 0).map((c) => c[0].no), [1, 41, 81]);
  const quick = h.orderSubtitleChunks(many, 40, 450, 10);
  const at = many.filter((c) => c.start <= 450).length - 1;
  assert.equal(quick[0][0].no, many[at].no);
  assert.equal(quick[0].length, Math.min(10, many.length - at));
  assert.deepEqual(quick.flat().map((c) => c.no).sort((x, y) => x - y), many.map((c) => c.no));
  assert.equal(h.pickSubtitleModel([{ id: "x" }, { id: "gemini-3.8-flash-medium" }], "x"), "gemini-3.8-flash-medium");
  assert.equal(h.pickSubtitleModel([{ id: "x" }], "x"), "x");
  assert.equal(h.pickSubtitleModel([], "x"), "gemini-3.8-flash-low");

  const item = h.buildSubtitleChunkContext(cues, "https://www.youtube.com/watch?v=abcDEF_1234");
  assert.equal(item.text, "YouTube transkripti (çevrilecek satırlar)\n[1] so today we build\n[2] a model\n[3] last line --> here");
  assert.ok(!/\d:\d\d/.test(item.text), "zaman bilgisi modele gitmez");

  const tr = new Map([[1, "bugün kuruyoruz"], [3, "son satır --> burada"]]);
  assert.deepEqual(h.mergeSubtitleTranslations(cues, tr).map((c) => c.no), [1, 3]);
  const full = h.mergeSubtitleTranslations(cues, tr, { keepSource: true });
  assert.deepEqual(full.map((c) => c.text), ["bugün kuruyoruz", "a model", "son satır --> burada"]);
  assert.equal(h.formatSrtTime(3723.5), "01:02:03,500");
  assert.equal(
    h.buildSrt(full),
    "1\n00:00:00,000 --> 00:00:05,000\nbugün kuruyoruz\n\n2\n00:00:05,000 --> 00:00:17,000\na model\n\n3\n00:00:30,000 --> 00:00:33,000\nson satır burada\n"
  );
  assert.equal(h.looksTurkishText("Bugün sinir ağlarının nasıl çalıştığını ışık hızıyla anlatacağız. ".repeat(6)), true);
  assert.equal(h.looksTurkishText("Today we are going to explain how neural networks work in detail. ".repeat(6)), false);
});


const h = await import("../sidepanel/panel_helpers.js");

function fakeSubtitleWorld({ failAt = -1, disconnectAt = -1 } = {}) {
  const rows = Array.from({ length: 60 }, (_, i) => ({ ts: `0:${String(i).padStart(2, "0")}`, text: `line number ${i + 1} of the talk` }));
  const world = { sent: [], notes: [], overlays: [], runs: 0, sameVideo: true, port: null };
  world.connectPort = () => {
    const port = { msg: null, disc: null, closed: false };
    port.onMessage = { addListener: (fn) => (port.msg = fn) };
    port.onDisconnect = { addListener: (fn) => (port.disc = fn) };
    port.disconnect = () => (port.closed = true);
    port.postMessage = (m) => {
      world.sent.push(m);
      if (m.type !== "run") return;
      const n = world.runs++;
      queueMicrotask(() => {
        if (n === disconnectAt) return port.disc();
        if (n === failAt) return port.msg({ type: "error", requestId: m.requestId, message: "kota" });
        const nos = [...m.contextItems[0].text.matchAll(/^\[(\d+)\]/gm)].map((x) => Number(x[1]));
        port.msg({ type: "structured", requestId: m.requestId, valid: true, satirlar: nos.map((no) => ({ no, tr: `satır ${no}` })) });
        port.msg({ type: "done", requestId: m.requestId });
      });
    };
    world.port = port;
    return port;
  };
  world.executeScript = async (tabId, func, args) => {
    if (func === h.readYoutubeTranscriptInPage) return { ok: true, videoId: "abcDEF_1234", title: "Deneme", duration: 70, currentTime: 0, rows };
    world.overlays.push(args);
    return { ok: true, count: args[1].length, sameVideo: world.sameVideo };
  };
  world.notify = (job) => {
    world.notes.push(job);
    return Promise.reject(new Error("panel kapalı"));
  };
  return world;
}

test("altyazı işi arka planda yürür, panel kapalıyken de biter", async () => {
  const w = fakeSubtitleWorld();
  const first = fakeSubtitleWorld();
  const probe = await first.executeScript(1, h.readYoutubeTranscriptInPage);
  const cueCount = h.buildSubtitleCues(probe.rows, probe.duration).length;
  assert.ok(cueCount > 0);
  const runner = h.createSubtitleJobRunner({ connectPort: w.connectPort, executeScript: w.executeScript, notify: w.notify });
  const started = await runner.start({ tabId: 7, videoId: "abcDEF_1234", models: [{ id: "gemini-3.8-flash-low", label: "Flash Low" }], selectedModel: "x" });
  assert.equal(started.ok, true);
  assert.equal((await runner.start({ tabId: 7, videoId: "abcDEF_1234", models: [], selectedModel: "x" })).ok, false);
  const done = await started.finished;
  assert.equal(done.status, "done");
  assert.equal(done.translated, cueCount);
  assert.equal(done.shownOk, true);
  assert.equal(done.modelLabel, "Flash Low");
  assert.equal(w.sent.filter((m) => m.type === "run").every((m) => m.model === "gemini-3.8-flash-low" && m.task === "altyazi"), true);
  assert.equal(w.port.closed, true);
  assert.equal(runner.status().status, "done");
  assert.match(runner.srt().text, /satır 1/);
  const last = w.overlays.at(-1);
  assert.equal(last[1][0].src.startsWith("line number"), true);
  assert.equal((await runner.toggle()).visible, false);
  // Betik yeniden başlarsa saklanan veriden kart ve dosya geri gelir.
  const saved = JSON.parse(JSON.stringify(runner.exportState()));
  const again = h.createSubtitleJobRunner({ connectPort: w.connectPort, executeScript: w.executeScript, notify: w.notify });
  assert.equal(again.restore(saved), true);
  assert.equal(again.status().translated, cueCount);
  assert.match(again.srt().text, /satır 1/);
});

test("altyazı işi kopan köprüde, durdurmada ve başka videoda asılı kalmaz", async () => {
  const cut = fakeSubtitleWorld({ disconnectAt: 0 });
  let runner = h.createSubtitleJobRunner({ connectPort: cut.connectPort, executeScript: cut.executeScript, notify: cut.notify });
  let done = await (await runner.start({ tabId: 1, videoId: "abcDEF_1234", models: [], selectedModel: "x" })).finished;
  assert.equal(done.status, "done");
  assert.ok(done.translated > 0, "kopan kapı yeniden açılır ve çeviri sürer");

  const quota = fakeSubtitleWorld();
  quota.connectPort = ((orig) => () => {
    const port = orig();
    port.postMessage = (m) => {
      if (m.type === "run") queueMicrotask(() => port.msg({ type: "error", requestId: m.requestId, message: "kota doldu" }));
    };
    return port;
  })(quota.connectPort);
  runner = h.createSubtitleJobRunner({ connectPort: quota.connectPort, executeScript: quota.executeScript, notify: quota.notify });
  done = await (await runner.start({ tabId: 1, videoId: "abcDEF_1234", models: [], selectedModel: "x" })).finished;
  assert.equal(done.hostErrors, 2);
  assert.equal(done.hostErrorText, "kota doldu");

  const moved = fakeSubtitleWorld();
  moved.sameVideo = false;
  runner = h.createSubtitleJobRunner({ connectPort: moved.connectPort, executeScript: moved.executeScript, notify: moved.notify });
  done = await (await runner.start({ tabId: 1, videoId: "abcDEF_1234", models: [], selectedModel: "x" })).finished;
  assert.equal(done.cancelled, true);
  assert.equal(done.doneChunks, 1);
  assert.match(done.stopReason, /başka bir videoya/);

  const held = fakeSubtitleWorld();
  held.connectPort = ((orig) => () => {
    const port = orig();
    port.postMessage = (m) => held.sent.push(m);
    return port;
  })(held.connectPort);
  runner = h.createSubtitleJobRunner({ connectPort: held.connectPort, executeScript: held.executeScript, notify: held.notify });
  const started = await runner.start({ tabId: 3, videoId: "abcDEF_1234", models: [], selectedModel: "x" });
  await new Promise((r) => setTimeout(r, 5));
  runner.tabRemoved(3);
  done = await started.finished;
  assert.equal(done.cancelled, true);
  assert.equal(held.sent.some((m) => m.type === "cancel"), true);
  assert.match(done.stopReason, /sekmesi kapandığı/);
});

test("altyazı önbelleği: ikinci açılışta model çağrılmaz, zorla çeviri yeniden yapar, eski kayıt silinir", async () => {
  const store = {};
  const area = {
    get: async (key) => (key in store ? { [key]: store[key] } : {}),
    set: async (obj) => Object.assign(store, obj),
    remove: async (keys) => keys.forEach((k) => delete store[k])
  };
  const cache = h.createSubtitleCache(area, 2, () => 5);
  const world = fakeSubtitleWorld();
  const make = () => h.createSubtitleJobRunner({ ...world, cache, uuid: (() => { let n = 0; return () => `id-${++n}`; })() });

  const first = await make().start({ tabId: 1, videoId: "abcDEF_1234", models: [], selectedModel: "x" });
  const done = await first.finished;
  assert.equal(done.fromCache, false);
  assert.equal(done.translated, 60);
  const runsAfterFirst = world.runs;
  assert.ok(runsAfterFirst > 0);
  assert.equal(store["altyaziOnbellek:abcDEF_1234"].cues.length, 60);
  assert.equal(store["altyaziOnbellek:abcDEF_1234"].savedAt, 5);

  // Yeni yürütücü arka plan betiğinin yeniden başlamasını temsil eder.
  const again = make();
  const second = await again.start({ tabId: 1, videoId: "abcDEF_1234", models: [], selectedModel: "x" });
  assert.equal(second.ok, true);
  assert.equal(second.job.fromCache, true);
  assert.equal(second.job.status, "done");
  assert.equal(second.job.translated, 60);
  assert.equal(second.job.shownOk, true);
  assert.equal(world.runs, runsAfterFirst);
  const lastOverlay = world.overlays[world.overlays.length - 1];
  assert.equal(lastOverlay[1][0].text, "satır 1");
  assert.equal(lastOverlay[1][0].src, "line number 1 of the talk");
  assert.match(again.srt().text, /satır 60/);

  const forced = await make().start({ tabId: 1, videoId: "abcDEF_1234", models: [], selectedModel: "x", force: true });
  assert.equal((await forced.finished).fromCache, false);
  assert.ok(world.runs > runsAfterFirst);

  // Yarım kalan iş önbelleğe girmez.
  const store2 = {};
  const area2 = { get: async (k) => (k in store2 ? { [k]: store2[k] } : {}), set: async (o) => Object.assign(store2, o), remove: async () => {} };
  const broken = fakeSubtitleWorld({ failAt: 1 });
  const half = await h.createSubtitleJobRunner({ ...broken, cache: h.createSubtitleCache(area2) }).start({ tabId: 1, videoId: "abcDEF_1234", models: [], selectedModel: "x" });
  assert.ok((await half.finished).failedChunks > 0);
  assert.equal(Object.keys(store2).length, 0);

  // Sınır aşılınca en eski video silinir, yeniden yazılan video sona geçer.
  await cache.put("v2", { cues: [{ no: 1 }] });
  assert.ok(await cache.get("abcDEF_1234"));
  await cache.put("abcDEF_1234", { cues: [{ no: 1 }] });
  await cache.put("v3", { cues: [{ no: 1 }] });
  assert.equal(await cache.get("v2"), null);
  assert.ok(await cache.get("abcDEF_1234"));
  assert.deepEqual(store.altyaziOnbellekDizin, ["abcDEF_1234", "v3"]);
});

test("altyazı görünümü: dil kipi ve yazı boyutu kutuya uygulanır, tercih saklanır", async () => {
  assert.deepEqual(h.normalizeSubtitleView(null), { mode: "both", size: "m" });
  assert.deepEqual(h.normalizeSubtitleView({ mode: "x", size: "l" }), { mode: "both", size: "l" });

  // Yürütücü tercihi kutuya dördüncü değer olarak verir ve saklatır.
  const world = fakeSubtitleWorld();
  const saved = [];
  const runner = h.createSubtitleJobRunner({ ...world, saveView: async (v) => saved.push(v) });
  assert.equal(await runner.setView({ mode: "tr" }), null);
  runner.loadView({ mode: "src", size: "s" });
  const started = await runner.start({ tabId: 1, videoId: "abcDEF_1234", models: [], selectedModel: "x" });
  assert.deepEqual(started.job.view, { mode: "src", size: "s" });
  await started.finished;
  assert.deepEqual(world.overlays[world.overlays.length - 1][3], { mode: "src", size: "s" });
  const after = await runner.setView({ mode: "tr", size: undefined });
  assert.deepEqual(after.view, { mode: "tr", size: "s" });
  assert.deepEqual(saved[saved.length - 1], { mode: "tr", size: "s" });
  assert.deepEqual(world.overlays[world.overlays.length - 1][3], { mode: "tr", size: "s" });
  assert.deepEqual((await runner.setView({ size: "bozuk" })).view, { mode: "tr", size: "s" });

  // Kutu sahte bir sayfada kurulur.
  const el = () => ({
    style: {}, hidden: false, textContent: "", isConnected: true, children: [],
    setAttribute() {}, append(...k) { this.children.push(...k); }, appendChild(k) { this.children.push(k); }, remove() {}
  });
  const own = el();
  const player = { ...el(), clientWidth: 1000, classList: { contains: () => true }, querySelector: () => own };
  const video = { currentTime: 1, parentElement: player };
  const keep = { window: globalThis.window, document: globalThis.document, location: globalThis.location, si: globalThis.setInterval };
  globalThis.window = {};
  globalThis.location = { search: "?v=abcDEF_1234" };
  globalThis.document = { querySelector: (q) => (q === "#movie_player" ? player : q.startsWith("video") ? video : null), createElement: el };
  globalThis.setInterval = () => 0;
  try {
    const cues = [{ no: 1, start: 0, end: 5, text: "merhaba", src: "hello" }, { no: 2, start: 5, end: 9, text: "not yet" }];
    const show = (view) => {
      h.installSubtitleOverlayInPage("abcDEF_1234", cues, true, view);
      const st = globalThis.window.__agyAltyazi;
      return { tr: st.trEl.textContent, src: st.srcEl.textContent, font: st.box.style.fontSize, srcFont: st.srcEl.style.fontSize, hidden: st.box.hidden };
    };
    assert.deepEqual(show(undefined), { tr: "merhaba", src: "hello", font: "24px", srcFont: ".78em", hidden: false });
    assert.deepEqual(show({ mode: "tr", size: "l" }), { tr: "merhaba", src: "", font: "31px", srcFont: ".78em", hidden: false });
    assert.deepEqual(show({ mode: "src", size: "s" }), { tr: "", src: "hello", font: "19px", srcFont: "1em", hidden: false });
    assert.equal(own.style.visibility, "hidden");
    // Çevrilmemiş satır her kipte görünür.
    video.currentTime = 6;
    assert.equal(show({ mode: "src", size: "m" }).tr, "not yet");
    assert.equal(show({ mode: "tr", size: "m" }).tr, "not yet");
    video.currentTime = 20;
    assert.equal(show({ mode: "both", size: "m" }).hidden, true);
  } finally {
    globalThis.window = keep.window;
    globalThis.document = keep.document;
    globalThis.location = keep.location;
    globalThis.setInterval = keep.si;
  }
});

test("iç kaydırma kutusundaki metin okunur, kutunun dışına itilen ve sabit konumlu metin elenir", async () => {
  const { extractVisibleTextWithStats } = await import("../content/extractor.js");
  const text = (value) => ({ nodeType: 3, nodeValue: value });
  const node = (tagName, { style = {}, rect, children = [], extra = {} } = {}) => {
    const n = {
      nodeType: 1, tagName, style, hidden: false, parentElement: null,
      getAttribute: () => null, checkVisibility: () => true, childNodes: children,
      getBoundingClientRect: () => rect, ...extra
    };
    for (const c of children) if (c.nodeType === 1) c.parentElement = n;
    return n;
  };
  const box = (top, left = 0) => ({ left, right: left + 300, top, bottom: top + 20, width: 300, height: 20 });
  // Belge 768 px, kutu 5000 px içerik taşıyor ve kullanıcı 1000 px aşağı kaydırmış.
  const scroller = node("DIV", {
    style: { overflowY: "auto", overflowX: "hidden" },
    rect: { left: 0, right: 1000, top: 0, bottom: 768, width: 1000, height: 768 },
    extra: { scrollHeight: 5000, clientHeight: 768, scrollWidth: 1000, clientWidth: 1000, scrollTop: 1000, scrollLeft: 0 },
    children: [
      node("P", { rect: box(-600), children: [text("YUKARIDA_KALAN")] }),
      node("P", { rect: box(3000), children: [text("ASAGIDA_KALAN")] }),
      node("P", { rect: box(300, -9999), children: [text("SOLA_ITILEN")] }),
      node("P", { rect: box(-5000), children: [text("USTE_ITILEN")] }),
      node("P", { style: { position: "fixed" }, rect: box(3000), children: [text("SABIT_KONUMLU")] })
    ]
  });
  const keep = { window: globalThis.window, document: globalThis.document };
  globalThis.window = { scrollX: 0, scrollY: 0, innerWidth: 1000, innerHeight: 768 };
  globalThis.document = { documentElement: { scrollWidth: 1000, scrollHeight: 768 }, body: { scrollWidth: 1000, scrollHeight: 768 } };
  try {
    const got = extractVisibleTextWithStats(scroller);
    assert.match(got.text, /YUKARIDA_KALAN/);
    assert.match(got.text, /ASAGIDA_KALAN/);
    assert.doesNotMatch(got.text, /SOLA_ITILEN|USTE_ITILEN|SABIT_KONUMLU/);
    assert.equal(got.hiddenCharsRemoved, "SOLA_ITILEN".length + "USTE_ITILEN".length + "SABIT_KONUMLU".length);
    // Kutu kaydırılabilir değilse eski kural geçerlidir.
    scroller.style.overflowY = "hidden";
    assert.doesNotMatch(extractVisibleTextWithStats(scroller).text, /ASAGIDA_KALAN|YUKARIDA_KALAN/);
  } finally {
    globalThis.window = keep.window;
    globalThis.document = keep.document;
  }
});

test("video özeti bağlamı: transkript zaman damgalı bloklara toplanır, bütçe dolunca blok sınırında kesilir", () => {
  assert.equal(h.formatClock(65), "1:05");
  assert.equal(h.formatClock(3723), "1:02:03");
  const cues = Array.from({ length: 40 }, (_, i) => ({ no: i + 1, start: i * 10, end: i * 10 + 10, text: `cümle ${i + 1}` }));
  const built = h.buildVideoTranscriptContext(cues, { title: "Deneme  videosu", url: "https://www.youtube.com/watch?v=abcDEF_1234" });
  const lines = built.item.text.split("\n");
  assert.equal(lines[0], "YouTube video transkripti");
  assert.equal(lines[1], "Başlık: Deneme videosu");
  // 45 saniyelik eşik 10 saniyelik satırlarda beş satırlık blok verir.
  assert.equal(lines[2], "[0:00] cümle 1 cümle 2 cümle 3 cümle 4 cümle 5");
  assert.equal(lines[3].startsWith("[0:50] cümle 6"), true);
  assert.equal(built.blocks, 8);
  assert.equal(built.truncated, false);
  assert.equal(built.duration, 400);
  assert.equal(built.item.kind, "page");
  assert.equal(built.item.title, "Video: Deneme  videosu");

  const small = h.buildVideoTranscriptContext(cues, { title: "D", budget: 160 });
  assert.equal(small.truncated, true);
  assert.ok(small.blocks >= 1 && small.blocks < 8);
  assert.equal(small.coveredUntil, small.blocks * 50);
  assert.match(small.item.text, /anına kadar olan bölüm verildi/);
  assert.ok(small.item.text.split("\n").slice(0, -1).join("\n").length <= 160);
  assert.equal(h.buildVideoTranscriptContext([], {}).blocks, 0);
  assert.ok(h.ALLOWED_COMMAND_TASKS.has("video"));
});

test("zaman damgası: metin düz parçalara ve saniyeli damgalara bölünür, süreyi aşan değer damga sayılmaz", () => {
  const segs = h.splitTimestampSegments("Giriş [0:45] sonra 12:30 ve [1:02:03] biter.", 4000);
  assert.deepEqual(segs.filter((s) => s.seconds !== undefined).map((s) => [s.text, s.seconds]), [
    ["0:45", 45],
    ["12:30", 750],
    ["1:02:03", 3723]
  ]);
  assert.equal(segs.map((s) => s.text).join(""), "Giriş [0:45] sonra 12:30 ve [1:02:03] biter.");
  // On dakikalık videoda 12:30 ve 1:02:03 geçerli an değildir.
  const short = h.splitTimestampSegments("Giriş [0:45] sonra 12:30 ve [1:02:03] biter.", 600);
  assert.deepEqual(short.filter((s) => s.seconds !== undefined).map((s) => s.seconds), [45]);
  // Oran, sürüm ve geçersiz saniye damga değildir.
  for (const plain of ["skor 3:75", "sürüm 1.2:30", "10:5", "1:2:3:4", ""]) {
    assert.equal(h.splitTimestampSegments(plain, 0).some((s) => s.seconds !== undefined), false, plain);
  }
});

test("uzun video: transkript bütçeye sığan ardışık bölümlere ayrılır, hiçbir blok kaybolmaz", () => {
  const cues = Array.from({ length: 300 }, (_, i) => ({ start: i * 50, end: i * 50 + 50, text: `satır ${i + 1} ` + "x".repeat(80) }));
  const plan = h.buildVideoTranscriptParts(cues, { title: "Uzun ders", url: "u", budget: 4000 });
  assert.ok(plan.parts.length >= 3 && plan.parts.length <= h.VIDEO_MAX_PARTS);
  assert.equal(plan.truncated, false);
  assert.equal(plan.parts[0].start, 0);
  assert.equal(plan.coveredUntil, 300 * 50);
  for (const [i, part] of plan.parts.entries()) {
    assert.ok(part.item.text.length <= 4000, `bölüm ${i + 1} bütçeyi aşmamalı`);
    assert.equal(part.index, i + 1);
    assert.equal(part.total, plan.parts.length);
    assert.match(part.item.text, new RegExp(`bölüm ${i + 1}/${plan.parts.length}`));
    if (i > 0) assert.equal(part.start, plan.parts[i - 1].end);
  }
  const all = plan.parts.map((p) => p.item.text).join("\n");
  for (const n of [1, 150, 300]) assert.ok(all.includes(`satır ${n} `), `satır ${n} bir bölümde olmalı`);

  const capped = h.buildVideoTranscriptParts(cues, { title: "Uzun ders", budget: 4000, maxParts: 2 });
  assert.equal(capped.parts.length, 2);
  assert.equal(capped.truncated, true);
  assert.ok(capped.coveredUntil < capped.duration);
  assert.equal(h.buildVideoTranscriptParts([], {}).parts.length, 0);

  const notes = plan.parts.map((p) => ({ index: p.index, start: p.start, end: p.end, text: "n".repeat(9000) }));
  const ctx = h.buildVideoNotesContext(notes, { title: "Uzun ders", url: "u", budget: 4000 });
  assert.ok(ctx.text.length <= 4000 + notes.length * 20);
  assert.match(ctx.text, /Bölüm 1 \(0:00–/);
  assert.match(h.buildVideoPartPrompt(2, 5, 60, 120, ""), /2\/5 numaralı bölümüdür \(1:00–2:00\)/);
  assert.match(h.buildVideoPartPrompt(2, 5, 60, 120, "fiyat  ne"), /«fiyat ne»/);
  assert.match(h.buildVideoPartPrompt(2, 5, 60, 120, "fiyat ne"), /yalnız YOK yaz/);
});

test("Markdown indirme: dosya adı ASCII olur, başlık ve kaynak dosyanın başına yazılır", () => {
  assert.equal(h.asciiSlug("Çocuk İçin Özel Şarkı Iğdır ğüş"), "cocuk-icin-ozel-sarki-igdir-gus");
  assert.equal(h.asciiSlug("Çocuk İçin".normalize("NFD")), "cocuk-icin");
  assert.equal(h.asciiSlug("!!!"), "");
  const file = h.buildAnswerMarkdownFile({
    text: "  Özet metni\n",
    title: "Video: Öğrenme  Şekli",
    url: "https://www.youtube.com/watch?v=abc",
    modelLabel: "Flash",
    now: new Date(2026, 10, 27, 9, 5)
  });
  assert.equal(file.filename, "agy-video-ogrenme-sekli-20261127-0905.md");
  assert.match(file.filename, /^[a-z0-9.-]+$/);
  assert.equal(
    file.content,
    "# Video: Öğrenme Şekli\n\n- Kaynak: https://www.youtube.com/watch?v=abc\n- Tarih: 2026-11-27 09:05\n- Model: Flash\n\n---\n\nÖzet metni\n"
  );
  assert.match(h.buildAnswerMarkdownFile({ text: "a", now: new Date(2026, 0, 2, 3, 4) }).filename, /^agy-agy-yaniti-20260102-0304\.md$/);
});

test("seçim işlemleri: üç işlemin menü başlığı, etiketi ve sabit isteği vardır", () => {
  assert.deepEqual(Object.keys(h.SELECTION_ACTIONS), ["acikla", "cevir", "ozetle"]);
  for (const action of Object.values(h.SELECTION_ACTIONS)) {
    assert.ok(action.menu.startsWith("AGY ile seçimi"));
    assert.ok(action.label && action.prompt.length > 40);
  }
  const manifest = JSON.parse(fs.readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));
  assert.equal(manifest.commands["altyazi-gizle-goster"].suggested_key.default, "Alt+Shift+S");
});

test("görselden çeviri: boyut, kırpma bölgesi, istem ve izinler", async () => {
  const h = await import("../sidepanel/panel_helpers.js");
  assert.deepEqual(h.fitImageSize(3200, 1800), { width: 1600, height: 900 });
  assert.deepEqual(h.fitImageSize(900, 1800), { width: 800, height: 1600 });
  assert.deepEqual(h.fitImageSize(640, 360), { width: 640, height: 360 });
  assert.deepEqual(h.fitImageSize(0, 0), { width: 1, height: 1 });

  const info = {
    vw: 1000,
    vh: 800,
    candidates: [
      { kind: "iframe", x: 0, y: 0, w: 900, h: 600 },
      { kind: "video", x: 100, y: 100, w: 600, h: 400 },
      { kind: "video", x: 0, y: 0, w: 300, h: 200 }
    ]
  };
  const near = (got, want) => {
    assert.ok(got, "bölge bekleniyordu");
    for (const k of ["x", "y", "w", "h"]) assert.ok(Math.abs(got[k] - want[k]) < 1e-9, `${k}: ${got[k]} ≠ ${want[k]}`);
  };
  // Üst çerçevedeki en büyük video seçilir. Bölge yanlardan %2, alttan %20 genişler.
  near(h.pickCaptureRegion(info, true), { x: 0.088, y: 0.115, w: 0.624, h: 0.61 });
  const onlyFrame = { vw: 1000, vh: 800, candidates: [{ kind: "iframe", x: 50, y: 80, w: 800, h: 450 }] };
  // İç çerçeve yalnız içinde video varsa kırpma bölgesi olur. Reklam çerçevesi kırpılmaz.
  assert.equal(h.pickCaptureRegion(onlyFrame, false), null);
  near(h.pickCaptureRegion(onlyFrame, true), { x: 0.034, y: 0.08875, w: 0.832, h: 0.68625 });
  // Genişleme görünen alanın dışına taşmaz.
  near(h.pickCaptureRegion({ vw: 1000, vh: 800, candidates: [{ kind: "video", x: 0, y: 500, w: 990, h: 300 }] }), { x: 0, y: 0.6175, w: 1, h: 0.3825 });
  // Ekranın yarısını geçen video kırpılmaz, çünkü altyazı görüntünün altındaki bantta kalabilir.
  assert.equal(h.pickCaptureRegion({ vw: 1900, vh: 1070, candidates: [{ kind: "video", x: 0, y: 130, w: 1420, h: 800 }] }), null);
  assert.equal(h.pickCaptureRegion({ vw: 1000, vh: 800, candidates: [{ kind: "video", x: 0, y: 0, w: 210, h: 130 }] }), null);
  assert.equal(h.pickCaptureRegion({ vw: 0, vh: 0, candidates: [] }), null);
  assert.equal(h.pickCaptureRegion(null), null);

  assert.equal(h.buildImagePrompt(""), h.IMAGE_TRANSLATE_PROMPT);
  assert.match(h.buildImagePrompt("  tablodaki rakamlar ne?  "), /tablodaki rakamlar ne\?$/);
  assert.ok(!h.buildImagePrompt("/plan").startsWith("/"));
  assert.ok(h.ALLOWED_COMMAND_TASKS.has("ekran"));
  assert.ok(h.DEFAULT_SLASH_COMMANDS.some((c) => c.command === "/ekran" && c.task === "ekran"));

  // Sekme görüntüsü almak <all_urls> ister. Bu satır değişirse düğme sessizce bozulur.
  const manifest = JSON.parse(fs.readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));
  assert.deepEqual(manifest.host_permissions, ["<all_urls>"]);
  const sw = fs.readFileSync(new URL("../service-worker.js", import.meta.url), "utf8");
  assert.match(sw, /contexts: \["image"\]/);
  assert.match(sw, /contexts: \["video"\]/);
});

test("kutuya yaz yalnız tek ve belirgin odaklı alanı seçer", async () => {
  const { pickInsertFrame, focusedFieldInsert } = await import("../sidepanel/panel_helpers.js");
  const top = (writable, activeIsFrame = false) => ({ frameId: 0, result: { writable, isTop: true, activeIsFrame } });
  const sub = (id, writable) => ({ frameId: id, result: { writable, isTop: false, activeIsFrame: false } });
  assert.deepEqual(pickInsertFrame([top(true), sub(3, true)]), { frameId: 0 });
  assert.equal(pickInsertFrame([top(false), sub(3, true)]).frameId, null);
  assert.deepEqual(pickInsertFrame([top(false, true), sub(3, true), sub(4, false)]), { frameId: 3 });
  assert.equal(pickInsertFrame([top(false, true), sub(3, true), sub(4, true)]).frameId, null);
  assert.equal(pickInsertFrame([]).frameId, null);
  assert.equal(pickInsertFrame(null).frameId, null);
  const src = focusedFieldInsert.toString();
  assert.ok(!/submit|\.click\(|requestSubmit|form\b/.test(src), "kutuya yaz hiçbir şey göndermemeli");
});
