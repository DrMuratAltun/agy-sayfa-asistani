const ALLOWED_ELEMENTS = [
  "p",
  "br",
  "h1",
  "h2",
  "h3",
  "h4",
  "ul",
  "ol",
  "li",
  "blockquote",
  "pre",
  "code",
  "strong",
  "em",
  "del",
  "hr",
  "a",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td"
];

const ALLOWED_ELEMENT_SET = new Set(ALLOWED_ELEMENTS);
const ALLOWED_ATTRIBUTES = ["href", "target", "rel", "class"];
const ALLOWED_ATTR_SET = new Set(ALLOWED_ATTRIBUTES);
const SAFE_CLASS_SET = new Set(["md-code-block", "md-inline-code", "md-table-wrap"]);
const SAFE_HTTP_URL_RE = /^https?:\/\/[^\s<>"]+$/i;
const TEXT_URL_EXTRACT_RE = /https?:\/\/[^\s<>"'`)\]}]+/gi;
const TRAILING_URL_PUNCT_RE = /[.,;:!?]+$/;
const MAX_TOKEN_RESTORE_PASSES = 5;
export const MAX_ALLOWED_QUERY_CHARS = 100;

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isSafeHttpUrl(rawUrl) {
  const candidate = String(rawUrl || "").trim();
  if (!SAFE_HTTP_URL_RE.test(candidate)) return false;
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function extractOriginAndPath(rawUrl) {
  const candidate = String(rawUrl || "").trim();
  if (!candidate) return "";
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return "";
  }
}

function canonicalOriginPathKey(rawUrl) {
  const originPath = extractOriginAndPath(rawUrl);
  if (!originPath) return "";
  try {
    const parsed = new URL(originPath);
    const normPath = parsed.pathname.replace(/\/+$/, "") || "/";
    return `${parsed.origin.toLowerCase()}${normPath}`;
  } catch {
    return originPath.toLowerCase();
  }
}

// Sorgulu adres yalnız bağlamda BİREBİR geçiyorsa doğrulanır. Köken+yol eşleşmesi
// yetmez, yoksa sayfaya adresini yazan saldırgan sorguya veri ekletip tıklatabilir.
function canonicalFullUrlKey(rawUrl) {
  const base = canonicalOriginPathKey(rawUrl);
  if (!base) return "";
  try {
    const parsed = new URL(String(rawUrl || "").trim());
    return `${base}${parsed.search}`;
  } catch {
    return "";
  }
}

export function getUrlQueryLength(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || "").trim());
    if (!parsed.search) return 0;
    return parsed.search.startsWith("?") ? parsed.search.length - 1 : parsed.search.length;
  } catch {
    return 0;
  }
}

export function formatUnverifiedLinkText(rawUrl) {
  const originPath = extractOriginAndPath(rawUrl);
  if (originPath) {
    return `⚠ doğrulanmamış bağlantı: ${originPath}`;
  }
  const stripped = String(rawUrl || "").trim().split(/[?#]/)[0];
  return `⚠ doğrulanmamış bağlantı: ${stripped}`;
}

export function buildLinkVerificationContext(contextItems = [], extraLinks = []) {
  const allowedOriginPaths = new Set();
  const allowedFullUrls = new Set();

  const registerUrl = (rawUrl) => {
    const key = canonicalOriginPathKey(rawUrl);
    if (key) allowedOriginPaths.add(key);
    const full = canonicalFullUrlKey(rawUrl);
    if (full) allowedFullUrls.add(full);
  };

  const registerUrlsFromText = (rawText) => {
    const text = String(rawText || "");
    if (!text) return;
    TEXT_URL_EXTRACT_RE.lastIndex = 0;
    let match = TEXT_URL_EXTRACT_RE.exec(text);
    while (match !== null) {
      const cleaned = match[0].replace(TRAILING_URL_PUNCT_RE, "");
      registerUrl(cleaned);
      match = TEXT_URL_EXTRACT_RE.exec(text);
    }
  };

  for (const item of Array.isArray(contextItems) ? contextItems : []) {
    if (!item || typeof item !== "object") continue;
    if (item.url) registerUrl(item.url);
    if (item.rawTabUrl) registerUrl(item.rawTabUrl);
    if (item.text) registerUrlsFromText(item.text);
    if (Array.isArray(item.links)) {
      for (const link of item.links) {
        if (typeof link === "string") {
          registerUrl(link);
        } else if (link && typeof link.url === "string") {
          registerUrl(link.url);
        }
      }
    }
  }

  for (const link of Array.isArray(extraLinks) ? extraLinks : []) {
    if (typeof link === "string") {
      registerUrl(link);
    } else if (link && typeof link.url === "string") {
      registerUrl(link.url);
    }
  }

  return {
    allowedOriginPaths,
    allowedFullUrls
  };
}

export function isUrlAllowedForClick(rawUrl, linkContext = null) {
  if (!isSafeHttpUrl(rawUrl)) return false;
  if (getUrlQueryLength(rawUrl) > MAX_ALLOWED_QUERY_CHARS) return false;
  if (!linkContext) return true;
  const key = canonicalOriginPathKey(rawUrl);
  if (!key) return false;
  if (getUrlQueryLength(rawUrl) > 0) {
    const full = canonicalFullUrlKey(rawUrl);
    const fullSet =
      linkContext.allowedFullUrls instanceof Set
        ? linkContext.allowedFullUrls
        : new Set(Array.isArray(linkContext.allowedFullUrls) ? linkContext.allowedFullUrls : []);
    return Boolean(full) && fullSet.has(full);
  }
  const allowedSet =
    linkContext.allowedOriginPaths instanceof Set
      ? linkContext.allowedOriginPaths
      : new Set(Array.isArray(linkContext.allowedOriginPaths) ? linkContext.allowedOriginPaths : []);
  return allowedSet.has(key);
}

function formatInlineMarkdown(rawText, linkContext = null) {
  const tokens = [];
  const stash = (html) => {
    const token = `\u0000T${tokens.length}\u0000`;
    tokens.push(html);
    return token;
  };

  let text = String(rawText || "").replace(/\u0000/g, "");

  // 1) Inline code first so markers inside backticks are preserved verbatim
  text = text.replace(/`([^`\n]+)`/g, (_m, code) =>
    stash(`<code class="md-inline-code">${escapeHtml(code)}</code>`)
  );

  // 2) Block remote images: ![alt](url) -> plain text placeholder (never <img>)
  text = text.replace(/!\[([^\]]*)\]\(([^)\s]+(?:\s+"[^"]*")?)\)/g, (_m, alt) => {
    const label = String(alt || "").trim() || "Görsel";
    return stash(escapeHtml(`[Görsel: ${label}]`));
  });

  // 3) Markdown links: allow only verified http:// or https:// with <= 100 char query string
  text = text.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, label, url) => {
    const safeLabel = escapeHtml(label);
    if (!isSafeHttpUrl(url)) {
      return stash(`${safeLabel} (${escapeHtml(url)})`);
    }
    if (!isUrlAllowedForClick(url, linkContext)) {
      return stash(escapeHtml(formatUnverifiedLinkText(url)));
    }
    const safeHref = escapeHtml(url.trim());
    return stash(
      `<a href="${safeHref}" target="_blank" rel="noopener noreferrer">${safeLabel}</a>`
    );
  });

  // 4) Escape remaining text before inline emphasis formatting
  text = escapeHtml(text);

  // 5) Bold, italic, strikethrough
  text = text.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/__([^_]+)__/g, "<strong>$1</strong>");
  text = text.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");
  text = text.replace(/~~([^~]+)~~/g, "<del>$1</del>");

  // 6) Restore stashed safe HTML tokens (repeat up to 5 passes for nested tokens)
  for (let pass = 0; pass < MAX_TOKEN_RESTORE_PASSES; pass += 1) {
    if (!text.includes("\u0000T")) break;
    const next = text.replace(/\u0000T(\d+)\u0000/g, (_m, idx) => tokens[Number(idx)] ?? "");
    if (next === text) break;
    text = next;
  }
  return text;
}

function isTableSeparatorLine(line) {
  return /^\s*\|?(\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?\s*$/.test(line);
}

function splitTableRow(line) {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

export function markdownToHtml(markdownText, options = {}) {
  const linkContext = options && options.linkContext ? options.linkContext : null;
  const formatInline = (value) => formatInlineMarkdown(value, linkContext);
  const lines = String(markdownText || "").replace(/\r\n?/g, "\n").split("\n");
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    const fenceMatch = line.match(/^```([A-Za-z0-9_+-]*)\s*$/);
    if (fenceMatch) {
      const codeLines = [];
      i += 1;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      out.push(`<pre class="md-code-block"><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
      continue;
    }

    // Blank line
    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      out.push("<hr>");
      i += 1;
      continue;
    }

    // Heading (# .. ####)
    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      out.push(`<h${level}>${formatInline(headingMatch[2])}</h${level}>`);
      i += 1;
      continue;
    }

    // Blockquote
    if (/^\s*>\s?/.test(line)) {
      const quoteLines = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ""));
        i += 1;
      }
      out.push(`<blockquote><p>${quoteLines.map(formatInline).join("<br>")}</p></blockquote>`);
      continue;
    }

    // Table (header | next line separator)
    if (
      line.includes("|") &&
      i + 1 < lines.length &&
      isTableSeparatorLine(lines[i + 1])
    ) {
      const headers = splitTableRow(line);
      i += 2;
      const bodyRows = [];
      while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") {
        bodyRows.push(splitTableRow(lines[i]));
        i += 1;
      }
      const thead = `<thead><tr>${headers.map((h) => `<th>${formatInline(h)}</th>`).join("")}</tr></thead>`;
      const tbody = `<tbody>${bodyRows
        .map(
          (row) =>
            `<tr>${headers
              .map((_, idx) => `<td>${formatInline(row[idx] ?? "")}</td>`)
              .join("")}</tr>`
        )
        .join("")}</tbody>`;
      out.push(`<table>${thead}${tbody}</table>`);
      continue;
    }

    // Unordered list
    if (/^\s*[-*+]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*+]\s+/, ""));
        i += 1;
      }
      out.push(`<ul>${items.map((item) => `<li>${formatInline(item)}</li>`).join("")}</ul>`);
      continue;
    }

    // Ordered list
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+[.)]\s+/, ""));
        i += 1;
      }
      out.push(`<ol>${items.map((item) => `<li>${formatInline(item)}</li>`).join("")}</ol>`);
      continue;
    }

    // Paragraph (coalesce consecutive plain lines)
    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^```/.test(lines[i]) &&
      !/^#{1,4}\s+/.test(lines[i]) &&
      !/^\s*>\s?/.test(lines[i]) &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i]) &&
      !/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(lines[i])
    ) {
      if (
        lines[i].includes("|") &&
        i + 1 < lines.length &&
        isTableSeparatorLine(lines[i + 1])
      ) {
        break;
      }
      paraLines.push(lines[i]);
      i += 1;
    }
    if (paraLines.length > 0) {
      out.push(`<p>${paraLines.map(formatInline).join("<br>")}</p>`);
    } else {
      i += 1;
    }
  }

  return out.join("");
}

function buildSanitizedFragment(rawHtml, linkContext = null) {
  const parser = new DOMParser();
  const parsed = parser.parseFromString(rawHtml, "text/html");
  const fragment = document.createDocumentFragment();

  const cloneSafeNode = (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      return document.createTextNode(node.textContent || "");
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return null;
    }
    const tag = node.tagName.toLowerCase();
    if (!ALLOWED_ELEMENT_SET.has(tag)) {
      return null;
    }
    if (tag === "a") {
      const hrefVal = node.getAttribute("href") || "";
      if (!isUrlAllowedForClick(hrefVal, linkContext)) {
        return document.createTextNode(formatUnverifiedLinkText(hrefVal));
      }
    }
    const cleanEl = document.createElement(tag);
    for (const attr of node.attributes) {
      const attrName = attr.name.toLowerCase();
      if (!ALLOWED_ATTR_SET.has(attrName)) continue;
      if (attrName === "href") {
        if (tag === "a" && isUrlAllowedForClick(attr.value, linkContext)) {
          cleanEl.setAttribute("href", attr.value.trim());
        }
      } else if (attrName === "target") {
        if (tag === "a") cleanEl.setAttribute("target", "_blank");
      } else if (attrName === "rel") {
        if (tag === "a") cleanEl.setAttribute("rel", "noopener noreferrer");
      } else if (attrName === "class") {
        const classes = attr.value
          .split(/\s+/)
          .filter((cls) => SAFE_CLASS_SET.has(cls));
        if (classes.length > 0) {
          cleanEl.setAttribute("class", classes.join(" "));
        }
      }
    }
    for (const child of node.childNodes) {
      const clonedChild = cloneSafeNode(child);
      if (clonedChild) cleanEl.appendChild(clonedChild);
    }
    return cleanEl;
  };

  for (const child of parsed.body.childNodes) {
    const safeChild = cloneSafeNode(child);
    if (safeChild) fragment.appendChild(safeChild);
  }
  return fragment;
}

export function renderMarkdown(container, markdownText, options = {}) {
  const linkContext = options && options.linkContext ? options.linkContext : null;
  const html = markdownToHtml(markdownText, options);
  if ("setHTML" in Element.prototype) {
    container.setHTML(html, {
      sanitizer: {
        elements: ALLOWED_ELEMENTS,
        attributes: ALLOWED_ATTRIBUTES
      }
    });
    return;
  }
  if (typeof Document !== "undefined" && typeof Document.parseHTML === "function") {
    const doc = Document.parseHTML(html, {
      sanitizer: {
        elements: ALLOWED_ELEMENTS,
        attributes: ALLOWED_ATTRIBUTES
      }
    });
    container.replaceChildren(...doc.body.childNodes);
    return;
  }
  container.replaceChildren(buildSanitizedFragment(html, linkContext));
}
