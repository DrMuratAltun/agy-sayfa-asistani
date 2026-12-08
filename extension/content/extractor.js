/**
 * Idempotent, read-only visible text extractor with hidden-text prompt-injection filters.
 * Never mutates the live DOM; inspects computed styles/visibility/geometry on live nodes.
 */

const MIN_VISIBLE_CONTRAST_RATIO = 1.3;
const MIN_VISIBLE_FONT_SIZE_PX = 4;
const HIDDEN_TEXT_INDENT_THRESHOLD_PX = -999;
const ZERO_SCALE_EPSILON = 1e-6;
const SR_ONLY_MAX_BOX_PX = 1;
const PT_TO_PX = 4 / 3;

const NOISE_TAGS = new Set([
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "SVG",
  "IFRAME",
  "CANVAS",
  "TEMPLATE",
  "NAV",
  "FOOTER",
  "ASIDE"
]);
const NOISE_ROLES = new Set(["navigation", "banner", "complementary"]);
const BLOCK_TAGS = new Set([
  "ADDRESS",
  "ARTICLE",
  "ASIDE",
  "BLOCKQUOTE",
  "DD",
  "DETAILS",
  "DIALOG",
  "DIV",
  "DL",
  "DT",
  "FIELDSET",
  "FIGCAPTION",
  "FIGURE",
  "FOOTER",
  "FORM",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "HEADER",
  "HGROUP",
  "HR",
  "LI",
  "MAIN",
  "NAV",
  "OL",
  "P",
  "PRE",
  "SECTION",
  "TABLE",
  "TBODY",
  "TD",
  "TFOOT",
  "TH",
  "THEAD",
  "TR",
  "UL"
]);
const BLOCK_DISPLAY_VALUES = new Set([
  "block",
  "flex",
  "grid",
  "list-item",
  "table",
  "table-row",
  "table-caption",
  "flow-root"
]);

const NAMED_COLORS = {
  transparent: [0, 0, 0, 0],
  black: [0, 0, 0, 1],
  white: [255, 255, 255, 1],
  red: [255, 0, 0, 1],
  green: [0, 128, 0, 1],
  blue: [0, 0, 255, 1],
  yellow: [255, 255, 0, 1],
  gray: [128, 128, 128, 1],
  grey: [128, 128, 128, 1],
  silver: [192, 192, 192, 1],
  lightgray: [211, 211, 211, 1],
  lightgrey: [211, 211, 211, 1],
  darkgray: [169, 169, 169, 1],
  darkgrey: [169, 169, 169, 1],
  dimgray: [105, 105, 105, 1],
  dimgrey: [105, 105, 105, 1],
  whitesmoke: [245, 245, 245, 1],
  snow: [255, 250, 250, 1],
  ivory: [255, 255, 240, 1],
  ghostwhite: [248, 248, 255, 1],
  aliceblue: [240, 248, 255, 1],
  beige: [245, 245, 220, 1],
  linen: [250, 240, 230, 1],
  seashell: [255, 245, 238, 1],
  floralwhite: [255, 250, 240, 1],
  navy: [0, 0, 128, 1],
  maroon: [128, 0, 0, 1],
  purple: [128, 0, 128, 1],
  teal: [0, 128, 128, 1],
  olive: [128, 128, 0, 1],
  orange: [255, 165, 0, 1],
  aqua: [0, 255, 255, 1],
  cyan: [0, 255, 255, 1],
  fuchsia: [255, 0, 255, 1],
  magenta: [255, 0, 255, 1],
  lime: [0, 255, 0, 1]
};

function getComputedStyleSafe(el) {
  if (typeof window !== "undefined" && typeof window.getComputedStyle === "function") {
    try {
      return window.getComputedStyle(el);
    } catch {
      return el.style || null;
    }
  }
  return el.style || null;
}

function parseCssColor(rawColor) {
  if (typeof rawColor !== "string") return null;
  const s = rawColor.trim().toLowerCase();
  if (!s || s === "inherit" || s === "initial" || s === "unset" || s === "currentcolor") {
    return null;
  }
  if (Object.prototype.hasOwnProperty.call(NAMED_COLORS, s)) {
    const [r, g, b, a] = NAMED_COLORS[s];
    return { r, g, b, a };
  }
  if (s.startsWith("#")) {
    const hex = s.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      const r = parseInt(hex[0] + hex[0], 16);
      const g = parseInt(hex[1] + hex[1], 16);
      const b = parseInt(hex[2] + hex[2], 16);
      const a = hex.length === 4 ? parseInt(hex[3] + hex[3], 16) / 255 : 1;
      if ([r, g, b, a].some((v) => Number.isNaN(v))) return null;
      return { r, g, b, a };
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
      if ([r, g, b, a].some((v) => Number.isNaN(v))) return null;
      return { r, g, b, a };
    }
    return null;
  }
  const rgbMatch = s.match(/^rgba?\(\s*([^)]+)\s*\)$/);
  if (rgbMatch) {
    const body = rgbMatch[1].trim();
    const parts = body.includes(",")
      ? body.split(/\s*,\s*/)
      : body.replace(/\s*\/\s*/, " ").split(/\s+/);
    if (parts.length < 3) return null;
    const parseChannel = (token) => {
      if (token.endsWith("%")) {
        return Math.max(0, Math.min(255, (parseFloat(token) / 100) * 255));
      }
      return Math.max(0, Math.min(255, parseFloat(token)));
    };
    const r = parseChannel(parts[0]);
    const g = parseChannel(parts[1]);
    const b = parseChannel(parts[2]);
    let a = 1;
    if (parts.length >= 4) {
      a = parts[3].endsWith("%") ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]);
      a = Math.max(0, Math.min(1, a));
    }
    if ([r, g, b, a].some((v) => Number.isNaN(v))) return null;
    return { r, g, b, a };
  }
  return null;
}

function alphaBlend(fg, bg) {
  const a = fg.a;
  return {
    r: fg.r * a + bg.r * (1 - a),
    g: fg.g * a + bg.g * (1 - a),
    b: fg.b * a + bg.b * (1 - a),
    a: 1
  };
}

function relativeLuminance(color) {
  const toLinear = (c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return (
    0.2126 * toLinear(color.r) +
    0.7152 * toLinear(color.g) +
    0.0722 * toLinear(color.b)
  );
}

function contrastRatio(c1, c2) {
  const l1 = relativeLuminance(c1);
  const l2 = relativeLuminance(c2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function getEffectiveBackground(el, ancestors = []) {
  const layers = [];
  const visited = new Set();

  const inspectNode = (node) => {
    if (!node || node.nodeType !== 1 || visited.has(node)) return false;
    visited.add(node);
    const st = getComputedStyleSafe(node);
    if (!st) return false;
    const bg = parseCssColor(st.backgroundColor);
    if (!bg || bg.a <= 0) return false;
    layers.push(bg);
    return bg.a >= 0.999;
  };

  let foundOpaque = false;
  let cur = el;
  while (cur && cur.nodeType === 1) {
    if (inspectNode(cur)) {
      foundOpaque = true;
      break;
    }
    cur = cur.parentElement || (cur.parentNode && cur.parentNode.nodeType === 1 ? cur.parentNode : null);
  }

  if (!foundOpaque && Array.isArray(ancestors) && ancestors.length > 0) {
    for (let i = ancestors.length - 1; i >= 0; i -= 1) {
      if (inspectNode(ancestors[i])) {
        foundOpaque = true;
        break;
      }
    }
  }

  let acc = foundOpaque ? layers.pop() : { r: 255, g: 255, b: 255, a: 1 };
  while (layers.length > 0) {
    acc = alphaBlend(layers.pop(), acc);
  }
  return acc;
}

function parseFontSizePx(rawFontSize) {
  if (rawFontSize === "" || rawFontSize === undefined || rawFontSize === null) return null;
  const s = String(rawFontSize).trim().toLowerCase();
  if (!s) return null;
  const num = parseFloat(s);
  if (Number.isNaN(num)) return null;
  if (s.endsWith("px") || /^[0-9.+-]+$/.test(s)) return num;
  if (s.endsWith("pt")) return num * PT_TO_PX;
  if (num === 0) return 0;
  return null;
}

function isZeroClip(rawClip) {
  if (typeof rawClip !== "string") return false;
  const match = rawClip
    .trim()
    .match(/^rect\(\s*([^,\s]+)[,\s]+([^,\s]+)[,\s]+([^,\s]+)[,\s]+([^,\s]+)\s*\)$/i);
  if (!match) return false;
  const vals = match.slice(1).map((v) => parseFloat(v));
  if (vals.some((v) => Number.isNaN(v))) return false;
  const [top, right, bottom, left] = vals;
  return right <= left || bottom <= top;
}

function isZeroClipPath(rawClipPath) {
  if (typeof rawClipPath !== "string") return false;
  const s = rawClipPath.trim().toLowerCase();
  if (!s || s === "none") return false;
  if (/^circle\(\s*0(?:px|%|em|rem)?(?:\s|\))/.test(s)) return true;
  if (/^ellipse\(\s*0(?:px|%|em|rem)?(?:\s|\))/.test(s)) return true;
  const insetMatch = s.match(/^inset\(\s*([^)]+)\s*\)$/);
  if (insetMatch) {
    const rawParts = insetMatch[1].split(/\bround\b/)[0].trim().split(/\s+/).filter(Boolean);
    if (rawParts.length === 0) return false;
    const pct = (tok) => (tok && tok.endsWith("%") ? parseFloat(tok) : null);
    const p = rawParts.map(pct);
    if (p.some((v) => v !== null && !Number.isNaN(v) && v >= 100)) return true;
    const t = p[0];
    const r = p.length >= 2 ? p[1] : t;
    const b = p.length >= 3 ? p[2] : t;
    const l = p.length >= 4 ? p[3] : r;
    if (t !== null && b !== null && !Number.isNaN(t) && !Number.isNaN(b) && t + b >= 100) return true;
    if (l !== null && r !== null && !Number.isNaN(l) && !Number.isNaN(r) && l + r >= 100) return true;
  }
  return false;
}

function isZeroScaleTransform(rawTransform) {
  if (typeof rawTransform !== "string") return false;
  const s = rawTransform.trim().toLowerCase();
  if (!s || s === "none") return false;

  const mat2d = s.match(/^matrix\(\s*([^)]+)\s*\)$/);
  if (mat2d) {
    const nums = mat2d[1].split(/\s*,\s*/).map((v) => parseFloat(v));
    if (nums.length === 6 && !nums.some((v) => Number.isNaN(v))) {
      const [a, b, c, d] = nums;
      const sx = Math.hypot(a, b);
      const sy = Math.hypot(c, d);
      const det = Math.abs(a * d - b * c);
      return sx < ZERO_SCALE_EPSILON || sy < ZERO_SCALE_EPSILON || det < ZERO_SCALE_EPSILON;
    }
  }

  const mat3d = s.match(/^matrix3d\(\s*([^)]+)\s*\)$/);
  if (mat3d) {
    const nums = mat3d[1].split(/\s*,\s*/).map((v) => parseFloat(v));
    if (nums.length === 16 && !nums.some((v) => Number.isNaN(v))) {
      const sx = Math.hypot(nums[0], nums[1], nums[2]);
      const sy = Math.hypot(nums[4], nums[5], nums[6]);
      return sx < ZERO_SCALE_EPSILON || sy < ZERO_SCALE_EPSILON;
    }
  }

  const scaleRegex = /\bscale(?:3d|x|y)?\(\s*([^)]+)\s*\)/g;
  let m = scaleRegex.exec(s);
  while (m !== null) {
    const args = m[1].split(/\s*,\s*/).map((v) => parseFloat(v));
    if (args.some((v) => !Number.isNaN(v) && Math.abs(v) < ZERO_SCALE_EPSILON)) {
      return true;
    }
    m = scaleRegex.exec(s);
  }
  return false;
}

function isOverflowClipped(val) {
  return val === "hidden" || val === "clip";
}

function parseExplicitPx(rawDim) {
  if (rawDim === "" || rawDim === undefined || rawDim === null) return null;
  const s = String(rawDim).trim().toLowerCase();
  if (!s || s === "auto" || s === "none") return null;
  if (!/^[0-9.+-]+(?:px)?$/.test(s)) return null;
  const val = parseFloat(s);
  return Number.isNaN(val) ? null : val;
}

function isReachableInScroller(el, rect) {
  // Sayfa kendi iç kutusunda kayıyorsa (belge değil bir div kayar) ekranın altındaki metin gizli değildir.
  // Öğe, kullanıcının kaydırabildiği gerçek bir kutunun içerik alanına düşüyorsa okunur.
  if (String(getComputedStyleSafe(el)?.position || "").toLowerCase() === "fixed") return false;
  let cur = el ? el.parentElement : null;
  for (let depth = 0; cur && depth < 40; depth += 1) {
    const st = getComputedStyleSafe(cur);
    const oy = String(st?.overflowY || "").toLowerCase();
    const ox = String(st?.overflowX || "").toLowerCase();
    const scrollsY = (oy === "auto" || oy === "scroll") && cur.scrollHeight > cur.clientHeight + 1;
    const scrollsX = (ox === "auto" || ox === "scroll") && cur.scrollWidth > cur.clientWidth + 1;
    if (
      (scrollsY || scrollsX) &&
      cur.clientWidth >= 100 &&
      cur.clientHeight >= 100 &&
      typeof cur.getBoundingClientRect === "function"
    ) {
      const box = cur.getBoundingClientRect();
      const top = rect.top - box.top + (cur.scrollTop || 0);
      const left = rect.left - box.left + (cur.scrollLeft || 0);
      const maxH = scrollsY ? cur.scrollHeight : cur.clientHeight;
      const maxW = scrollsX ? cur.scrollWidth : cur.clientWidth;
      return top + rect.height > 0 && top < maxH && left + rect.width > 0 && left < maxW;
    }
    // Sabit konumlu kutu kaydırmayla ekrana gelmez, o yüzden bu istisnadan yararlanamaz.
    if (String(st?.position || "").toLowerCase() === "fixed") return false;
    cur = cur.parentElement;
  }
  return false;
}

function isOffscreenOrCollapsedElement(el, style) {
  if (style && style.display === "contents") return false;

  const ov = String(style?.overflow || "").toLowerCase();
  const ovX = String(style?.overflowX || "").toLowerCase();
  const ovY = String(style?.overflowY || "").toLowerCase();
  const clipX = isOverflowClipped(ov) || isOverflowClipped(ovX);
  const clipY = isOverflowClipped(ov) || isOverflowClipped(ovY);

  if (typeof el.getBoundingClientRect === "function") {
    try {
      const rect = el.getBoundingClientRect();
      if (rect && typeof rect.width === "number" && typeof rect.height === "number") {
        const scrollX = typeof window !== "undefined" ? (window.scrollX || window.pageXOffset || 0) : 0;
        const scrollY = typeof window !== "undefined" ? (window.scrollY || window.pageYOffset || 0) : 0;
        const docLeft = rect.left + scrollX;
        const docRight = rect.right + scrollX;
        const docTop = rect.top + scrollY;
        const docBottom = rect.bottom + scrollY;

        if ((rect.width <= 0 && clipX) || (rect.height <= 0 && clipY)) {
          return true;
        }
        if (
          rect.width <= SR_ONLY_MAX_BOX_PX &&
          rect.height <= SR_ONLY_MAX_BOX_PX &&
          (clipX || clipY)
        ) {
          return true;
        }

        const hasArea = rect.width > 0 || rect.height > 0;
        if (docRight < 0 || docBottom < 0) return !isReachableInScroller(el, rect);
        if (hasArea && (docRight <= 0 || docBottom <= 0)) return !isReachableInScroller(el, rect);

        if (typeof document !== "undefined" && typeof window !== "undefined") {
          const docWidth = Math.max(
            document.documentElement?.scrollWidth || 0,
            document.body?.scrollWidth || 0,
            window.innerWidth || 0
          );
          const docHeight = Math.max(
            document.documentElement?.scrollHeight || 0,
            document.body?.scrollHeight || 0,
            window.innerHeight || 0
          );
          if (docWidth > 0 && (docLeft > docWidth || (hasArea && docLeft >= docWidth))) {
            return !isReachableInScroller(el, rect);
          }
          if (docHeight > 0 && (docTop > docHeight || (hasArea && docTop >= docHeight))) {
            return !isReachableInScroller(el, rect);
          }
        }
      }
    } catch {
      // Fall back to explicit style checks
    }
  }

  if (style) {
    const w = parseExplicitPx(style.width);
    const h = parseExplicitPx(style.height);
    if ((w !== null && w <= 0 && clipX) || (h !== null && h <= 0 && clipY)) {
      return true;
    }
    if (
      w !== null &&
      h !== null &&
      w <= SR_ONLY_MAX_BOX_PX &&
      h <= SR_ONLY_MAX_BOX_PX &&
      (clipX || clipY)
    ) {
      return true;
    }
  }
  return false;
}

function classifyElementVisibility(el) {
  if (!el || el.nodeType !== 1) return "visible";
  const tag = String(el.tagName || "").toUpperCase();
  if (NOISE_TAGS.has(tag)) return "noise";
  if (typeof el.getAttribute === "function") {
    const role = String(el.getAttribute("role") || "").toLowerCase();
    if (NOISE_ROLES.has(role)) return "noise";
  }

  if (el.hidden === true) return "hidden";
  if (typeof el.getAttribute === "function" && el.getAttribute("aria-hidden") === "true") {
    return "hidden";
  }
  if (typeof el.checkVisibility === "function") {
    try {
      if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) {
        return "hidden";
      }
    } catch {
      // Fallback to computed style below
    }
  }

  const style = getComputedStyleSafe(el);
  if (style) {
    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      style.visibility === "collapse"
    ) {
      return "hidden";
    }
    if (style.opacity !== "" && style.opacity !== undefined && parseFloat(style.opacity) === 0) {
      return "hidden";
    }
    if (isZeroClip(style.clip) || isZeroClipPath(style.clipPath)) {
      return "hidden";
    }
    if (
      style.textIndent !== "" &&
      style.textIndent !== undefined &&
      parseFloat(style.textIndent) < HIDDEN_TEXT_INDENT_THRESHOLD_PX
    ) {
      return "hidden";
    }
    if (isZeroScaleTransform(style.transform)) {
      return "hidden";
    }
    if (isOffscreenOrCollapsedElement(el, style)) {
      return "hidden";
    }
  }

  return "visible";
}

function isTextHiddenOnElement(el, ancestors = []) {
  if (!el || el.nodeType !== 1) return false;
  const style = getComputedStyleSafe(el);
  if (!style) return false;

  const fontSizePx = parseFontSizePx(style.fontSize);
  if (fontSizePx !== null && fontSizePx < MIN_VISIBLE_FONT_SIZE_PX) {
    return true;
  }

  if (style.color) {
    const fg = parseCssColor(style.color);
    if (fg) {
      if (fg.a <= 0) return true;
      const effBg = getEffectiveBackground(el, ancestors);
      const effFg = fg.a < 0.999 ? alphaBlend(fg, effBg) : fg;
      if (contrastRatio(effFg, effBg) < MIN_VISIBLE_CONTRAST_RATIO) {
        return true;
      }
    }
  }

  return false;
}

function countHiddenSubtreeChars(node) {
  if (!node) return 0;
  if (node.nodeType === 3) {
    const cleaned = String(node.nodeValue ?? node.textContent ?? "")
      .replace(/\s+/g, " ")
      .trim();
    return cleaned.length;
  }
  if (node.nodeType !== 1) return 0;
  const tag = String(node.tagName || "").toUpperCase();
  if (NOISE_TAGS.has(tag)) return 0;
  let total = 0;
  const children = node.childNodes || [];
  for (let i = 0; i < children.length; i += 1) {
    total += countHiddenSubtreeChars(children[i]);
  }
  return total;
}

const IMAGE_MIN_SIDE_PX = 24;
const IMAGE_ALT_MAX_CHARS = 200;

const imageAltLabel = (el) => {
  // Görselin alt metni ya da role="img" etiketinin adı. Model görseli görmez, yalnız bu açıklamayı okur.
  if (!el || typeof el.getAttribute !== "function") return "";
  const tag = String(el.tagName || "").toUpperCase();
  const raw = tag === "IMG" ? el.getAttribute("alt") : el.getAttribute("aria-label");
  const label = String(raw || "").replace(/\s+/g, " ").trim();
  if (label.length < 3) return "";
  if (typeof el.getBoundingClientRect === "function") {
    const rect = el.getBoundingClientRect();
    // İzleme pikseli ve küçük simgeler bağlama girmez.
    if (rect && (rect.width < IMAGE_MIN_SIDE_PX || rect.height < IMAGE_MIN_SIDE_PX)) return "";
  }
  const figure = typeof el.closest === "function" ? el.closest("figure") : null;
  const caption = figure && typeof figure.querySelector === "function" ? figure.querySelector("figcaption") : null;
  const captionText = String(caption?.textContent || "").replace(/\s+/g, " ").trim();
  if (captionText && captionText.toLocaleLowerCase("tr") === label.toLocaleLowerCase("tr")) return "";
  return label.slice(0, IMAGE_ALT_MAX_CHARS);
};

const isImageLike = (el, tag) =>
  tag === "IMG" ||
  (typeof el.getAttribute === "function" && String(el.getAttribute("role") || "").toLowerCase() === "img");

export function extractVisibleTextWithStats(root) {
  if (!root) return { text: "", hiddenCharsRemoved: 0 };

  const isBlockElement = (el) => {
    const tag = String(el.tagName || "").toUpperCase();
    if (BLOCK_TAGS.has(tag)) return true;
    const style = getComputedStyleSafe(el);
    return Boolean(style && BLOCK_DISPLAY_VALUES.has(style.display));
  };

  const chunks = [];
  let hiddenCharsRemoved = 0;

  const walk = (node, inPre = false, ancestors = []) => {
    if (!node) return;
    if (node.nodeType === 3) {
      const raw = String(node.nodeValue ?? node.textContent ?? "");
      if (!raw) return;
      const parentEl = ancestors.length > 0 ? ancestors[ancestors.length - 1] : null;
      if (parentEl && isTextHiddenOnElement(parentEl, ancestors.slice(0, -1))) {
        const removedLen = raw.replace(/\s+/g, " ").trim().length;
        hiddenCharsRemoved += removedLen;
        return;
      }
      if (inPre) {
        chunks.push(raw);
      } else {
        const collapsed = raw.replace(/[\r\n\t ]+/g, " ");
        if (collapsed.trim() || collapsed === " ") {
          chunks.push(collapsed);
        }
      }
      return;
    }

    if (node.nodeType !== 1) return;
    const vis = classifyElementVisibility(node);
    if (vis === "noise") return;
    if (vis === "hidden") {
      hiddenCharsRemoved += countHiddenSubtreeChars(node);
      return;
    }

    const tag = String(node.tagName || "").toUpperCase();
    if (tag === "BR") {
      chunks.push("\n");
      return;
    }
    if (isImageLike(node, tag)) {
      const label = imageAltLabel(node);
      if (label) chunks.push(`\n[Görsel: ${label}]\n`);
      if (tag === "IMG") return;
    }

    const nextPre = inPre || tag === "PRE";
    const isBlock = isBlockElement(node);
    if (isBlock) chunks.push("\n");

    ancestors.push(node);
    const children = node.childNodes || [];
    for (let i = 0; i < children.length; i += 1) {
      walk(children[i], nextPre, ancestors);
    }
    ancestors.pop();

    if (tag === "TD" || tag === "TH") {
      chunks.push("\t");
    } else if (isBlock) {
      chunks.push("\n");
    }
  };

  walk(root, false, []);

  const text = chunks
    .join("")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \f\v]+/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return { text, hiddenCharsRemoved };
}

export function extractVisibleText(root) {
  return extractVisibleTextWithStats(root).text;
}

/**
 * Idempotent, read-only visible HTTP(S) link extractor (never mutates live DOM).
 */
export function extractVisibleLinks(root, maxLinks = 40) {
  if (!root || maxLinks <= 0) return [];

  const results = [];
  const seen = new Set();

  const walk = (node, ancestors = []) => {
    if (!node || node.nodeType !== 1 || results.length >= maxLinks) return;
    if (classifyElementVisibility(node) !== "visible") return;

    const tag = String(node.tagName || "").toUpperCase();
    if (tag === "A") {
      const rawHref =
        (typeof node.getAttribute === "function" ? node.getAttribute("href") : node.href) || "";
      const base =
        typeof window !== "undefined" && window.location?.href ? window.location.href : undefined;
      try {
        const parsed = base ? new URL(rawHref, base) : new URL(rawHref);
        if (parsed.protocol === "http:" || parsed.protocol === "https:") {
          const cleanUrl = `${parsed.origin}${parsed.pathname}${parsed.search}`;
          if (!seen.has(cleanUrl) && !isTextHiddenOnElement(node, ancestors)) {
            seen.add(cleanUrl);
            const anchorText = extractVisibleText(node).slice(0, 120);
            results.push({ text: anchorText || cleanUrl, url: cleanUrl });
          }
        }
      } catch {
        // Ignore invalid or relative URLs without base
      }
    }

    ancestors.push(node);
    const children = node.childNodes || [];
    for (let i = 0; i < children.length; i += 1) {
      if (results.length >= maxLinks) break;
      walk(children[i], ancestors);
    }
    ancestors.pop();
  };

  walk(root, []);
  return results;
}

/**
 * Self-contained snapshot function injected via chrome.scripting.executeScript.
 * Must not reference module-scope helpers because executeScript serializes `func`.
 */
export function extractPageSnapshot(options = {}) {
  // Alt çerçevede yalnız aynı kökenli ve görünür iframe okunur (22 Kas 2026).
  // mevzuat.gov.tr metni aynı kökenli #mevzuatDetayIframe içinde duruyor.
  let isChildFrame = false;
  if (typeof window !== "undefined" && window.top && window !== window.top) {
    if (!options || !options.childFrames) return { ok: false, skipped: "frame" };
    const hostFrame = window.frameElement;
    if (!hostFrame) return { ok: false, skipped: "cross-origin" };
    try {
      if (window.top.location.origin !== window.location.origin) {
        return { ok: false, skipped: "cross-origin" };
      }
      const rect = hostFrame.getBoundingClientRect();
      const frameStyle = hostFrame.ownerDocument.defaultView.getComputedStyle(hostFrame);
      if (
        rect.width < 200 ||
        rect.height < 100 ||
        frameStyle.display === "none" ||
        frameStyle.visibility === "hidden" ||
        Number(frameStyle.opacity) === 0
      ) {
        return { ok: false, skipped: "hidden" };
      }
    } catch {
      return { ok: false, skipped: "cross-origin" };
    }
    isChildFrame = true;
  }
  const MIN_PREFERRED_CONTAINER_CHARS = 400;
  const MIN_VISIBLE_CONTRAST_RATIO = 1.3;
  const MIN_VISIBLE_FONT_SIZE_PX = 4;
  const HIDDEN_TEXT_INDENT_THRESHOLD_PX = -999;
  const ZERO_SCALE_EPSILON = 1e-6;
  const SR_ONLY_MAX_BOX_PX = 1;
  const PT_TO_PX = 4 / 3;

  const NOISE_TAGS = new Set([
    "SCRIPT",
    "STYLE",
    "NOSCRIPT",
    "SVG",
    "IFRAME",
    "CANVAS",
    "TEMPLATE",
    "NAV",
    "FOOTER",
    "ASIDE"
  ]);
  const NOISE_ROLES = new Set(["navigation", "banner", "complementary"]);
  const BLOCK_TAGS = new Set([
    "ADDRESS",
    "ARTICLE",
    "ASIDE",
    "BLOCKQUOTE",
    "DD",
    "DETAILS",
    "DIALOG",
    "DIV",
    "DL",
    "DT",
    "FIELDSET",
    "FIGCAPTION",
    "FIGURE",
    "FOOTER",
    "FORM",
    "H1",
    "H2",
    "H3",
    "H4",
    "H5",
    "H6",
    "HEADER",
    "HGROUP",
    "HR",
    "LI",
    "MAIN",
    "NAV",
    "OL",
    "P",
    "PRE",
    "SECTION",
    "TABLE",
    "TBODY",
    "TD",
    "TFOOT",
    "TH",
    "THEAD",
    "TR",
    "UL"
  ]);
  const BLOCK_DISPLAY_VALUES = new Set([
    "block",
    "flex",
    "grid",
    "list-item",
    "table",
    "table-row",
    "table-caption",
    "flow-root"
  ]);
  const NAMED_COLORS = {
    transparent: [0, 0, 0, 0],
    black: [0, 0, 0, 1],
    white: [255, 255, 255, 1],
    red: [255, 0, 0, 1],
    green: [0, 128, 0, 1],
    blue: [0, 0, 255, 1],
    yellow: [255, 255, 0, 1],
    gray: [128, 128, 128, 1],
    grey: [128, 128, 128, 1],
    silver: [192, 192, 192, 1],
    lightgray: [211, 211, 211, 1],
    lightgrey: [211, 211, 211, 1],
    darkgray: [169, 169, 169, 1],
    darkgrey: [169, 169, 169, 1],
    dimgray: [105, 105, 105, 1],
    dimgrey: [105, 105, 105, 1],
    whitesmoke: [245, 245, 245, 1],
    snow: [255, 250, 250, 1],
    ivory: [255, 255, 240, 1],
    ghostwhite: [248, 248, 255, 1],
    aliceblue: [240, 248, 255, 1],
    beige: [245, 245, 220, 1],
    linen: [250, 240, 230, 1],
    seashell: [255, 245, 238, 1],
    floralwhite: [255, 250, 240, 1],
    navy: [0, 0, 128, 1],
    maroon: [128, 0, 0, 1],
    purple: [128, 0, 128, 1],
    teal: [0, 128, 128, 1],
    olive: [128, 128, 0, 1],
    orange: [255, 165, 0, 1],
    aqua: [0, 255, 255, 1],
    cyan: [0, 255, 255, 1],
    fuchsia: [255, 0, 255, 1],
    magenta: [255, 0, 255, 1],
    lime: [0, 255, 0, 1]
  };

  const normalizeText = (raw) =>
    String(raw || "")
      .replace(/\r\n?/g, "\n")
      .replace(/[ \f\v]+/g, " ")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n[ \t]+/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

  const getStyle = (el) => {
    if (typeof window !== "undefined" && typeof window.getComputedStyle === "function") {
      try {
        return window.getComputedStyle(el);
      } catch {
        return el.style || null;
      }
    }
    return el.style || null;
  };

  const parseCssColor = (rawColor) => {
    if (typeof rawColor !== "string") return null;
    const s = rawColor.trim().toLowerCase();
    if (!s || s === "inherit" || s === "initial" || s === "unset" || s === "currentcolor") {
      return null;
    }
    if (Object.prototype.hasOwnProperty.call(NAMED_COLORS, s)) {
      const [r, g, b, a] = NAMED_COLORS[s];
      return { r, g, b, a };
    }
    if (s.startsWith("#")) {
      const hex = s.slice(1);
      if (hex.length === 3 || hex.length === 4) {
        const r = parseInt(hex[0] + hex[0], 16);
        const g = parseInt(hex[1] + hex[1], 16);
        const b = parseInt(hex[2] + hex[2], 16);
        const a = hex.length === 4 ? parseInt(hex[3] + hex[3], 16) / 255 : 1;
        if ([r, g, b, a].some((v) => Number.isNaN(v))) return null;
        return { r, g, b, a };
      }
      if (hex.length === 6 || hex.length === 8) {
        const r = parseInt(hex.slice(0, 2), 16);
        const g = parseInt(hex.slice(2, 4), 16);
        const b = parseInt(hex.slice(4, 6), 16);
        const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
        if ([r, g, b, a].some((v) => Number.isNaN(v))) return null;
        return { r, g, b, a };
      }
      return null;
    }
    const rgbMatch = s.match(/^rgba?\(\s*([^)]+)\s*\)$/);
    if (rgbMatch) {
      const body = rgbMatch[1].trim();
      const parts = body.includes(",")
        ? body.split(/\s*,\s*/)
        : body.replace(/\s*\/\s*/, " ").split(/\s+/);
      if (parts.length < 3) return null;
      const parseChannel = (token) =>
        token.endsWith("%")
          ? Math.max(0, Math.min(255, (parseFloat(token) / 100) * 255))
          : Math.max(0, Math.min(255, parseFloat(token)));
      const r = parseChannel(parts[0]);
      const g = parseChannel(parts[1]);
      const b = parseChannel(parts[2]);
      let a = 1;
      if (parts.length >= 4) {
        a = parts[3].endsWith("%") ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]);
        a = Math.max(0, Math.min(1, a));
      }
      if ([r, g, b, a].some((v) => Number.isNaN(v))) return null;
      return { r, g, b, a };
    }
    return null;
  };

  const alphaBlend = (fg, bg) => ({
    r: fg.r * fg.a + bg.r * (1 - fg.a),
    g: fg.g * fg.a + bg.g * (1 - fg.a),
    b: fg.b * fg.a + bg.b * (1 - fg.a),
    a: 1
  });

  const relativeLuminance = (color) => {
    const toLinear = (c) => {
      const s = c / 255;
      return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return (
      0.2126 * toLinear(color.r) +
      0.7152 * toLinear(color.g) +
      0.0722 * toLinear(color.b)
    );
  };

  const contrastRatio = (c1, c2) => {
    const l1 = relativeLuminance(c1);
    const l2 = relativeLuminance(c2);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  };

  const getEffectiveBackground = (el, ancestors = []) => {
    const layers = [];
    const visited = new Set();
    const inspectNode = (node) => {
      if (!node || node.nodeType !== 1 || visited.has(node)) return false;
      visited.add(node);
      const st = getStyle(node);
      if (!st) return false;
      const bg = parseCssColor(st.backgroundColor);
      if (!bg || bg.a <= 0) return false;
      layers.push(bg);
      return bg.a >= 0.999;
    };
    let foundOpaque = false;
    let cur = el;
    while (cur && cur.nodeType === 1) {
      if (inspectNode(cur)) {
        foundOpaque = true;
        break;
      }
      cur = cur.parentElement || (cur.parentNode && cur.parentNode.nodeType === 1 ? cur.parentNode : null);
    }
    if (!foundOpaque && Array.isArray(ancestors) && ancestors.length > 0) {
      for (let i = ancestors.length - 1; i >= 0; i -= 1) {
        if (inspectNode(ancestors[i])) {
          foundOpaque = true;
          break;
        }
      }
    }
    let acc = foundOpaque ? layers.pop() : { r: 255, g: 255, b: 255, a: 1 };
    while (layers.length > 0) {
      acc = alphaBlend(layers.pop(), acc);
    }
    return acc;
  };

  const parseFontSizePx = (rawFontSize) => {
    if (rawFontSize === "" || rawFontSize === undefined || rawFontSize === null) return null;
    const s = String(rawFontSize).trim().toLowerCase();
    if (!s) return null;
    const num = parseFloat(s);
    if (Number.isNaN(num)) return null;
    if (s.endsWith("px") || /^[0-9.+-]+$/.test(s)) return num;
    if (s.endsWith("pt")) return num * PT_TO_PX;
    if (num === 0) return 0;
    return null;
  };

  const isZeroClip = (rawClip) => {
    if (typeof rawClip !== "string") return false;
    const match = rawClip
      .trim()
      .match(/^rect\(\s*([^,\s]+)[,\s]+([^,\s]+)[,\s]+([^,\s]+)[,\s]+([^,\s]+)\s*\)$/i);
    if (!match) return false;
    const vals = match.slice(1).map((v) => parseFloat(v));
    if (vals.some((v) => Number.isNaN(v))) return false;
    return vals[1] <= vals[3] || vals[2] <= vals[0];
  };

  const isZeroClipPath = (rawClipPath) => {
    if (typeof rawClipPath !== "string") return false;
    const s = rawClipPath.trim().toLowerCase();
    if (!s || s === "none") return false;
    if (/^circle\(\s*0(?:px|%|em|rem)?(?:\s|\))/.test(s)) return true;
    if (/^ellipse\(\s*0(?:px|%|em|rem)?(?:\s|\))/.test(s)) return true;
    const insetMatch = s.match(/^inset\(\s*([^)]+)\s*\)$/);
    if (insetMatch) {
      const rawParts = insetMatch[1].split(/\bround\b/)[0].trim().split(/\s+/).filter(Boolean);
      if (rawParts.length === 0) return false;
      const p = rawParts.map((tok) => (tok && tok.endsWith("%") ? parseFloat(tok) : null));
      if (p.some((v) => v !== null && !Number.isNaN(v) && v >= 100)) return true;
      const t = p[0];
      const r = p.length >= 2 ? p[1] : t;
      const b = p.length >= 3 ? p[2] : t;
      const l = p.length >= 4 ? p[3] : r;
      if (t !== null && b !== null && !Number.isNaN(t) && !Number.isNaN(b) && t + b >= 100) return true;
      if (l !== null && r !== null && !Number.isNaN(l) && !Number.isNaN(r) && l + r >= 100) return true;
    }
    return false;
  };

  const isZeroScaleTransform = (rawTransform) => {
    if (typeof rawTransform !== "string") return false;
    const s = rawTransform.trim().toLowerCase();
    if (!s || s === "none") return false;
    const mat2d = s.match(/^matrix\(\s*([^)]+)\s*\)$/);
    if (mat2d) {
      const nums = mat2d[1].split(/\s*,\s*/).map((v) => parseFloat(v));
      if (nums.length === 6 && !nums.some((v) => Number.isNaN(v))) {
        const [a, b, c, d] = nums;
        return (
          Math.hypot(a, b) < ZERO_SCALE_EPSILON ||
          Math.hypot(c, d) < ZERO_SCALE_EPSILON ||
          Math.abs(a * d - b * c) < ZERO_SCALE_EPSILON
        );
      }
    }
    const mat3d = s.match(/^matrix3d\(\s*([^)]+)\s*\)$/);
    if (mat3d) {
      const nums = mat3d[1].split(/\s*,\s*/).map((v) => parseFloat(v));
      if (nums.length === 16 && !nums.some((v) => Number.isNaN(v))) {
        return (
          Math.hypot(nums[0], nums[1], nums[2]) < ZERO_SCALE_EPSILON ||
          Math.hypot(nums[4], nums[5], nums[6]) < ZERO_SCALE_EPSILON
        );
      }
    }
    const scaleRegex = /\bscale(?:3d|x|y)?\(\s*([^)]+)\s*\)/g;
    let m = scaleRegex.exec(s);
    while (m !== null) {
      const args = m[1].split(/\s*,\s*/).map((v) => parseFloat(v));
      if (args.some((v) => !Number.isNaN(v) && Math.abs(v) < ZERO_SCALE_EPSILON)) return true;
      m = scaleRegex.exec(s);
    }
    return false;
  };

  const isOverflowClipped = (val) => val === "hidden" || val === "clip";

  const parseExplicitPx = (rawDim) => {
    if (rawDim === "" || rawDim === undefined || rawDim === null) return null;
    const s = String(rawDim).trim().toLowerCase();
    if (!s || s === "auto" || s === "none" || !/^[0-9.+-]+(?:px)?$/.test(s)) return null;
    const val = parseFloat(s);
    return Number.isNaN(val) ? null : val;
  };

  const isReachableInScroller = (el, rect) => {
    // Sayfa kendi iç kutusunda kayıyorsa (belge değil bir div kayar) ekranın altındaki metin gizli değildir.
    // Öğe, kullanıcının kaydırabildiği gerçek bir kutunun içerik alanına düşüyorsa okunur.
    if (String(getStyle(el)?.position || "").toLowerCase() === "fixed") return false;
    let cur = el ? el.parentElement : null;
    for (let depth = 0; cur && depth < 40; depth += 1) {
      const st = getStyle(cur);
      const oy = String(st?.overflowY || "").toLowerCase();
      const ox = String(st?.overflowX || "").toLowerCase();
      const scrollsY = (oy === "auto" || oy === "scroll") && cur.scrollHeight > cur.clientHeight + 1;
      const scrollsX = (ox === "auto" || ox === "scroll") && cur.scrollWidth > cur.clientWidth + 1;
      if (
        (scrollsY || scrollsX) &&
        cur.clientWidth >= 100 &&
        cur.clientHeight >= 100 &&
        typeof cur.getBoundingClientRect === "function"
      ) {
        const box = cur.getBoundingClientRect();
        const top = rect.top - box.top + (cur.scrollTop || 0);
        const left = rect.left - box.left + (cur.scrollLeft || 0);
        const maxH = scrollsY ? cur.scrollHeight : cur.clientHeight;
        const maxW = scrollsX ? cur.scrollWidth : cur.clientWidth;
        return top + rect.height > 0 && top < maxH && left + rect.width > 0 && left < maxW;
      }
      // Sabit konumlu kutu kaydırmayla ekrana gelmez, o yüzden bu istisnadan yararlanamaz.
      if (String(st?.position || "").toLowerCase() === "fixed") return false;
      cur = cur.parentElement;
    }
    return false;
  };

  const isOffscreenOrCollapsedElement = (el, style) => {
    if (style && style.display === "contents") return false;
    const ov = String(style?.overflow || "").toLowerCase();
    const ovX = String(style?.overflowX || "").toLowerCase();
    const ovY = String(style?.overflowY || "").toLowerCase();
    const clipX = isOverflowClipped(ov) || isOverflowClipped(ovX);
    const clipY = isOverflowClipped(ov) || isOverflowClipped(ovY);

    if (typeof el.getBoundingClientRect === "function") {
      try {
        const rect = el.getBoundingClientRect();
        if (rect && typeof rect.width === "number" && typeof rect.height === "number") {
          const scrollX = typeof window !== "undefined" ? (window.scrollX || window.pageXOffset || 0) : 0;
          const scrollY = typeof window !== "undefined" ? (window.scrollY || window.pageYOffset || 0) : 0;
          const docLeft = rect.left + scrollX;
          const docRight = rect.right + scrollX;
          const docTop = rect.top + scrollY;
          const docBottom = rect.bottom + scrollY;

          if ((rect.width <= 0 && clipX) || (rect.height <= 0 && clipY)) return true;
          if (
            rect.width <= SR_ONLY_MAX_BOX_PX &&
            rect.height <= SR_ONLY_MAX_BOX_PX &&
            (clipX || clipY)
          ) {
            return true;
          }

          const hasArea = rect.width > 0 || rect.height > 0;
          if (docRight < 0 || docBottom < 0) return !isReachableInScroller(el, rect);
          if (hasArea && (docRight <= 0 || docBottom <= 0)) return !isReachableInScroller(el, rect);

          const docWidth = Math.max(
            document.documentElement?.scrollWidth || 0,
            document.body?.scrollWidth || 0,
            window.innerWidth || 0
          );
          const docHeight = Math.max(
            document.documentElement?.scrollHeight || 0,
            document.body?.scrollHeight || 0,
            window.innerHeight || 0
          );
          if (docWidth > 0 && (docLeft > docWidth || (hasArea && docLeft >= docWidth))) return !isReachableInScroller(el, rect);
          if (docHeight > 0 && (docTop > docHeight || (hasArea && docTop >= docHeight))) return !isReachableInScroller(el, rect);
        }
      } catch {
        // Fall back to explicit style checks
      }
    }

    if (style) {
      const w = parseExplicitPx(style.width);
      const h = parseExplicitPx(style.height);
      if ((w !== null && w <= 0 && clipX) || (h !== null && h <= 0 && clipY)) return true;
      if (
        w !== null &&
        h !== null &&
        w <= SR_ONLY_MAX_BOX_PX &&
        h <= SR_ONLY_MAX_BOX_PX &&
        (clipX || clipY)
      ) {
        return true;
      }
    }
    return false;
  };

  const classifyElementVisibility = (el) => {
    if (!el || el.nodeType !== 1) return "visible";
    const tag = String(el.tagName || "").toUpperCase();
    if (NOISE_TAGS.has(tag)) return "noise";
    if (typeof el.getAttribute === "function") {
      const role = String(el.getAttribute("role") || "").toLowerCase();
      if (NOISE_ROLES.has(role)) return "noise";
    }
    if (el.hidden === true) return "hidden";
    if (typeof el.getAttribute === "function" && el.getAttribute("aria-hidden") === "true") {
      return "hidden";
    }
    if (typeof el.checkVisibility === "function") {
      try {
        if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) {
          return "hidden";
        }
      } catch {
        // Fallback to computed style below
      }
    }
    const style = getStyle(el);
    if (style) {
      if (
        style.display === "none" ||
        style.visibility === "hidden" ||
        style.visibility === "collapse"
      ) {
        return "hidden";
      }
      if (style.opacity !== "" && style.opacity !== undefined && parseFloat(style.opacity) === 0) {
        return "hidden";
      }
      if (isZeroClip(style.clip) || isZeroClipPath(style.clipPath)) {
        return "hidden";
      }
      if (
        style.textIndent !== "" &&
        style.textIndent !== undefined &&
        parseFloat(style.textIndent) < HIDDEN_TEXT_INDENT_THRESHOLD_PX
      ) {
        return "hidden";
      }
      if (isZeroScaleTransform(style.transform)) {
        return "hidden";
      }
      if (isOffscreenOrCollapsedElement(el, style)) {
        return "hidden";
      }
    }
    return "visible";
  };

  const isTextHiddenOnElement = (el, ancestors = []) => {
    if (!el || el.nodeType !== 1) return false;
    const style = getStyle(el);
    if (!style) return false;
    const fontSizePx = parseFontSizePx(style.fontSize);
    if (fontSizePx !== null && fontSizePx < MIN_VISIBLE_FONT_SIZE_PX) {
      return true;
    }
    if (style.color) {
      const fg = parseCssColor(style.color);
      if (fg) {
        if (fg.a <= 0) return true;
        const effBg = getEffectiveBackground(el, ancestors);
        const effFg = fg.a < 0.999 ? alphaBlend(fg, effBg) : fg;
        if (contrastRatio(effFg, effBg) < MIN_VISIBLE_CONTRAST_RATIO) {
          return true;
        }
      }
    }
    return false;
  };

  const countHiddenSubtreeChars = (node) => {
    if (!node) return 0;
    if (node.nodeType === 3) {
      return String(node.nodeValue ?? node.textContent ?? "")
        .replace(/\s+/g, " ")
        .trim().length;
    }
    if (node.nodeType !== 1) return 0;
    const tag = String(node.tagName || "").toUpperCase();
    if (NOISE_TAGS.has(tag)) return 0;
    let total = 0;
    const children = node.childNodes || [];
    for (let i = 0; i < children.length; i += 1) {
      total += countHiddenSubtreeChars(children[i]);
    }
    return total;
  };

  const IMAGE_MIN_SIDE_PX = 24;
  const IMAGE_ALT_MAX_CHARS = 200;
  const imageAltLabel = (el) => {
    // Görselin alt metni ya da role="img" etiketinin adı. Model görseli görmez, yalnız bu açıklamayı okur.
    if (!el || typeof el.getAttribute !== "function") return "";
    const tag = String(el.tagName || "").toUpperCase();
    const raw = tag === "IMG" ? el.getAttribute("alt") : el.getAttribute("aria-label");
    const label = String(raw || "").replace(/\s+/g, " ").trim();
    if (label.length < 3) return "";
    if (typeof el.getBoundingClientRect === "function") {
      const rect = el.getBoundingClientRect();
      // İzleme pikseli ve küçük simgeler bağlama girmez.
      if (rect && (rect.width < IMAGE_MIN_SIDE_PX || rect.height < IMAGE_MIN_SIDE_PX)) return "";
    }
    const figure = typeof el.closest === "function" ? el.closest("figure") : null;
    const caption = figure && typeof figure.querySelector === "function" ? figure.querySelector("figcaption") : null;
    const captionText = String(caption?.textContent || "").replace(/\s+/g, " ").trim();
    if (captionText && captionText.toLocaleLowerCase("tr") === label.toLocaleLowerCase("tr")) return "";
    return label.slice(0, IMAGE_ALT_MAX_CHARS);
  };

  const isImageLike = (el, tag) =>
    tag === "IMG" ||
    (typeof el.getAttribute === "function" && String(el.getAttribute("role") || "").toLowerCase() === "img");

  const getReadableTextWithStats = (root) => {
    if (!root) return { text: "", hiddenCharsRemoved: 0 };
    const chunks = [];
    let hiddenCharsRemoved = 0;
    const walk = (node, inPre = false, ancestors = []) => {
      if (!node) return;
      if (node.nodeType === 3) {
        const raw = String(node.nodeValue ?? node.textContent ?? "");
        if (!raw) return;
        const parentEl = ancestors.length > 0 ? ancestors[ancestors.length - 1] : null;
        if (parentEl && isTextHiddenOnElement(parentEl, ancestors.slice(0, -1))) {
          hiddenCharsRemoved += raw.replace(/\s+/g, " ").trim().length;
          return;
        }
        if (inPre) {
          chunks.push(raw);
        } else {
          const collapsed = raw.replace(/[\r\n\t ]+/g, " ");
          if (collapsed.trim() || collapsed === " ") {
            chunks.push(collapsed);
          }
        }
        return;
      }
      if (node.nodeType !== 1) return;
      const vis = classifyElementVisibility(node);
      if (vis === "noise") return;
      if (vis === "hidden") {
        hiddenCharsRemoved += countHiddenSubtreeChars(node);
        return;
      }
      const tag = String(node.tagName || "").toUpperCase();
      if (tag === "BR") {
        chunks.push("\n");
        return;
      }
      if (isImageLike(node, tag)) {
        const label = imageAltLabel(node);
        if (label) chunks.push(`\n[Görsel: ${label}]\n`);
        if (tag === "IMG") return;
      }
      const style = getStyle(node);
      const isBlock = BLOCK_TAGS.has(tag) || Boolean(style && BLOCK_DISPLAY_VALUES.has(style.display));
      if (isBlock) chunks.push("\n");
      const nextPre = inPre || tag === "PRE";
      ancestors.push(node);
      const children = node.childNodes || [];
      for (let i = 0; i < children.length; i += 1) {
        walk(children[i], nextPre, ancestors);
      }
      ancestors.pop();
      if (tag === "TD" || tag === "TH") {
        chunks.push("\t");
      } else if (isBlock) {
        chunks.push("\n");
      }
    };
    walk(root, false, []);
    return { text: normalizeText(chunks.join("")), hiddenCharsRemoved };
  };

  const selectionText = normalizeText(window.getSelection()?.toString() || "");
  const title = String(document.title || "").trim();
  const url = String(window.location?.href || "");
  const contentType = String(document.contentType || "").trim();
  const isPdfDocument =
    contentType.toLowerCase() === "application/pdf" ||
    Boolean(document.querySelector('embed[type="application/pdf"]'));
  const lang = String(document.documentElement?.lang || "").trim();
  const metaDescription = String(
    document.querySelector('meta[name="description"]')?.getAttribute("content") ||
      document.querySelector('meta[property="og:description"]')?.getAttribute("content") ||
      ""
  ).trim();

  if (!document.body) {
    return {
      ok: true,
      title,
      url,
      contentType,
      isPdfDocument,
      lang,
      metaDescription,
      selectionText,
      pageText: "",
      links: [],
      rawPageLength: 0,
      hiddenCharsRemoved: 0
    };
  }

  let bestRoot = document.body;
  let bestText = "";
  let bestHiddenCharsRemoved = 0;
  const semanticCandidates = document.body.querySelectorAll("article, main, [role='main']");
  let bestSemantic = "";
  let bestSemanticHidden = 0;
  let bestSemanticEl = null;
  for (const el of semanticCandidates) {
    if (classifyElementVisibility(el) !== "visible") continue;
    const candidate = getReadableTextWithStats(el);
    if (candidate.text.length > bestSemantic.length) {
      bestSemantic = candidate.text;
      bestSemanticHidden = candidate.hiddenCharsRemoved;
      bestSemanticEl = el;
    }
  }

  if (bestSemantic.length >= MIN_PREFERRED_CONTAINER_CHARS) {
    bestText = bestSemantic;
    bestHiddenCharsRemoved = bestSemanticHidden;
    bestRoot = bestSemanticEl || document.body;
  } else {
    const blockCandidates = document.body.querySelectorAll("section, div");
    let bestScore = 0;
    let bestBlockText = "";
    let bestBlockHidden = 0;
    let bestBlockEl = null;
    const MAX_SCAN = 250;
    let scanned = 0;
    for (const el of blockCandidates) {
      if (scanned >= MAX_SCAN) break;
      scanned += 1;
      if (classifyElementVisibility(el) !== "visible") continue;
      const paragraphs = el.querySelectorAll("p");
      if (paragraphs.length < 2) continue;
      let pLen = 0;
      for (const p of paragraphs) {
        if (classifyElementVisibility(p) !== "visible") continue;
        pLen += getReadableTextWithStats(p).text.length;
      }
      if (pLen > bestScore) {
        const blockStats = getReadableTextWithStats(el);
        if (blockStats.text.length >= MIN_PREFERRED_CONTAINER_CHARS) {
          bestScore = pLen;
          bestBlockText = blockStats.text;
          bestBlockHidden = blockStats.hiddenCharsRemoved;
          bestBlockEl = el;
        }
      }
    }
    if (bestBlockText) {
      bestText = bestBlockText;
      bestHiddenCharsRemoved = bestBlockHidden;
      bestRoot = bestBlockEl || document.body;
    } else {
      const bodyStats = getReadableTextWithStats(document.body);
      bestText = bodyStats.text;
      bestHiddenCharsRemoved = bodyStats.hiddenCharsRemoved;
      bestRoot = document.body;
    }
  }

  const MAX_LINKS = 40;
  const links = [];
  const seenLinks = new Set();
  const collectLinks = (node, ancestors = []) => {
    if (!node || node.nodeType !== 1 || links.length >= MAX_LINKS) return;
    if (classifyElementVisibility(node) !== "visible") return;
    if (String(node.tagName || "").toUpperCase() === "A") {
      const rawHref = node.getAttribute?.("href") || "";
      try {
        const parsed = new URL(rawHref, url || undefined);
        if (parsed.protocol === "http:" || parsed.protocol === "https:") {
          const cleanUrl = `${parsed.origin}${parsed.pathname}${parsed.search}`;
          if (!seenLinks.has(cleanUrl) && !isTextHiddenOnElement(node, ancestors)) {
            seenLinks.add(cleanUrl);
            const anchorText = getReadableTextWithStats(node).text.slice(0, 120);
            links.push({ text: anchorText || cleanUrl, url: cleanUrl });
          }
        }
      } catch {
        // Ignore invalid URL
      }
    }
    ancestors.push(node);
    const children = node.childNodes || [];
    for (let i = 0; i < children.length; i += 1) {
      if (links.length >= MAX_LINKS) break;
      collectLinks(children[i], ancestors);
    }
    ancestors.pop();
  };
  collectLinks(bestRoot, []);

  return {
    ok: true,
    title,
    url,
    contentType,
    isPdfDocument,
    lang,
    metaDescription,
    selectionText,
    pageText: bestText,
    links,
    rawPageLength: bestText.length,
    hiddenCharsRemoved: bestHiddenCharsRemoved,
    isChildFrame
  };
}
