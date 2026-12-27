const ALLOWED_SVG_TAGS = new Set([
  'svg',
  'g',
  'path',
  'circle',
  'ellipse',
  'rect',
  'line',
  'polyline',
  'polygon',
  'text',
  'tspan',
  'defs',
  'lineargradient',
  'radialgradient',
  'stop',
  'marker',
  'clippath',
  'pattern',
  'title',
  'desc',
]);

const FORBIDDEN_ATTR_PREFIX = /^on/i;
const DANGEROUS_VALUE_RE =
  /(javascript:|vbscript:|data:|expression\s*\(|@import|behavior\s*:|url\s*\(\s*['"]?\s*(?:https?:|\/\/|data:|javascript:))/i;
const SAFE_DATA_URL_RE = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/;
const CONTROL_AND_WHITESPACE_RE = /[\u0000-\u001F\u007F]+/g;
const GEOMETRY_TAGS = new Set(['path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon']);
const ROUND_CAP_TAGS = new Set(['path', 'line', 'polyline', 'polygon']);

export interface SanitizeSvgOptions {
  compact?: boolean;
  padViewBox?: boolean;
  enhanceMobileReadability?: boolean;
}

export function isValidSafeDataUrl(val: unknown, maxLen = 150000): val is string {
  return typeof val === 'string' && val.length > 0 && val.length <= maxLen && SAFE_DATA_URL_RE.test(val);
}

function isDangerousValue(raw: string): boolean {
  const normalized = raw.replace(CONTROL_AND_WHITESPACE_RE, '');
  return DANGEROUS_VALUE_RE.test(raw) || DANGEROUS_VALUE_RE.test(normalized);
}

function parseLengthAttr(raw: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.endsWith('%')) return null;
  const num = parseFloat(trimmed);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function parseViewBox(raw: string | null): [number, number, number, number] | null {
  if (!raw) return null;
  const parts = raw
    .trim()
    .split(/[\s,]+/)
    .map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return null;
  const [x, y, w, h] = parts;
  if (w <= 0 || h <= 0) return null;
  return [x, y, w, h];
}

function parseNumericLengthPx(raw: string): { value: number; unit: string } | null {
  const match = raw.trim().match(/^([0-9]+(?:\.[0-9]+)?)\s*(px|pt)?$/i);
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value) || value <= 0) return null;
  const unit = (match[2] || '').toLowerCase();
  return { value, unit };
}

function roundCoord(n: number): string {
  return String(Number(n.toFixed(2)));
}

function sanitizeInlineStyle(
  styleRaw: string,
  opts: {
    isRoot: boolean;
    minFontSize?: number;
    minStrokeWidth?: number;
  },
): string {
  const kept: string[] = [];
  const declarations = styleRaw.split(';');
  for (const decl of declarations) {
    const colonIdx = decl.indexOf(':');
    if (colonIdx <= 0) continue;
    const prop = decl.slice(0, colonIdx).trim().toLowerCase();
    let val = decl.slice(colonIdx + 1).trim();
    if (!prop || !val) continue;
    if (!/^[a-z-]+$/.test(prop)) continue;
    if (isDangerousValue(val)) continue;
    if (prop === 'url' || prop === 'content') continue;
    if (/url\s*\(/i.test(val) && !/^url\(\s*['"]?#[a-zA-Z0-9_-]+['"]?\s*\)$/i.test(val)) {
      continue;
    }

    // Prevent fixed inline CSS dimensions from breaking mobile responsiveness
    if (opts.isRoot && (prop === 'width' || prop === 'height' || prop === 'min-width' || prop === 'max-width')) {
      continue;
    }

    if (prop === 'font-size' && opts.minFontSize) {
      const parsed = parseNumericLengthPx(val);
      if (parsed && parsed.value < opts.minFontSize) {
        val = `${roundCoord(opts.minFontSize)}${parsed.unit}`;
      }
    }

    if (prop === 'stroke-width' && opts.minStrokeWidth) {
      const parsed = parseNumericLengthPx(val);
      if (parsed && parsed.value > 0 && parsed.value < opts.minStrokeWidth) {
        val = `${roundCoord(opts.minStrokeWidth)}${parsed.unit}`;
      }
    }

    kept.push(`${prop}:${val}`);
  }
  return kept.join(';');
}

/**
 * Strictly sanitizes AI-generated or teacher-edited SVG markup so only safe
 * geometric shapes/text/gradients remain, scales cleanly on any viewport without
 * clipping edges, and keeps labels/lines crisp on small mobile screens.
 */
export function sanitizeSvgMarkup(
  raw: unknown,
  maxLen = 25000,
  options: SanitizeSvgOptions = {},
): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || !trimmed.toLowerCase().includes('<svg')) return '';

  // Extract the first <svg>...</svg> block in case extra prose/markdown fences slipped in.
  const match = trimmed.match(/<svg[\s\S]*?<\/svg>/i);
  if (!match) return '';
  const svgSnippet = match[0];

  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return '';
  }

  const compact = Boolean(options.compact);
  const padViewBox = options.padViewBox !== false;
  const enhanceMobileReadability = options.enhanceMobileReadability !== false;

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgSnippet, 'image/svg+xml');
    if (doc.querySelector('parsererror')) return '';

    const root = doc.documentElement;
    if (!root || root.tagName.toLowerCase() !== 'svg') return '';

    // Resolve and validate viewBox before optimizing child text/stroke sizes
    let viewBox = parseViewBox(root.getAttribute('viewBox'));
    if (!viewBox) {
      const w = parseLengthAttr(root.getAttribute('width')) ?? 320;
      const h = parseLengthAttr(root.getAttribute('height')) ?? 200;
      viewBox = [0, 0, w, h];
    }

    let [vbX, vbY, vbW, vbH] = viewBox;
    if (padViewBox) {
      // Subtle proportional padding prevents edge strokes, arrowheads, and labels from clipping
      const padX = Math.max(0.5, Math.min(14, Number((vbW * 0.035).toFixed(2))));
      const padY = Math.max(0.5, Math.min(14, Number((vbH * 0.035).toFixed(2))));
      vbX -= padX;
      vbY -= padY;
      vbW += padX * 2;
      vbH += padY * 2;
    }

    const vbMax = Math.max(vbW, vbH);
    const minFontSize = enhanceMobileReadability
      ? Number(
          Math.max(1, Math.min(compact ? 22 : 20, (vbW / 320) * (compact ? 12.5 : 11.5))).toFixed(2),
        )
      : undefined;
    const baseMinStroke = enhanceMobileReadability
      ? Number(
          Math.max(0.5, Math.min(3, (vbMax / 320) * (compact ? 1.8 : 1.4))).toFixed(2),
        )
      : undefined;

    const cleanNode = (node: Element, isRoot: boolean, inheritedStroke: string) => {
      const tag = node.tagName.toLowerCase();
      const rawStroke = node.getAttribute('stroke');
      const effectiveStroke = rawStroke !== null ? rawStroke.trim().toLowerCase() : inheritedStroke;
      const isTextNode = tag === 'text' || tag === 'tspan';
      const isGeomNode = GEOMETRY_TAGS.has(tag);

      const strokeOpacityAttr = parseFloat(node.getAttribute('stroke-opacity') || '1');
      const isHelperLine =
        node.hasAttribute('stroke-dasharray') ||
        (Number.isFinite(strokeOpacityAttr) && strokeOpacityAttr < 0.5);
      const localMinStroke =
        isGeomNode &&
        baseMinStroke !== undefined &&
        effectiveStroke !== 'none' &&
        effectiveStroke !== 'transparent'
          ? isHelperLine
            ? Number((baseMinStroke * 0.7).toFixed(2))
            : baseMinStroke
          : undefined;

      const attrs = Array.from(node.attributes);
      for (const attr of attrs) {
        const name = attr.name.toLowerCase();
        const value = attr.value || '';

        if (FORBIDDEN_ATTR_PREFIX.test(name)) {
          node.removeAttribute(attr.name);
          continue;
        }
        if (name === 'href' || name === 'xlink:href') {
          if (!/^#[a-zA-Z0-9_-]+$/.test(value.trim())) {
            node.removeAttribute(attr.name);
          }
          continue;
        }
        if (name === 'style') {
          const safeStyle = sanitizeInlineStyle(value, {
            isRoot,
            minFontSize: isTextNode ? minFontSize : undefined,
            minStrokeWidth: localMinStroke,
          });
          if (safeStyle) {
            node.setAttribute('style', safeStyle);
          } else {
            node.removeAttribute(attr.name);
          }
          continue;
        }
        if (isDangerousValue(value)) {
          node.removeAttribute(attr.name);
        }
      }

      if (enhanceMobileReadability) {
        if (isTextNode && minFontSize !== undefined) {
          const fsAttr = node.getAttribute('font-size');
          if (fsAttr) {
            const parsed = parseNumericLengthPx(fsAttr);
            if (parsed && parsed.value < minFontSize) {
              node.setAttribute('font-size', `${roundCoord(minFontSize)}${parsed.unit}`);
              if (!node.getAttribute('font-weight')) {
                node.setAttribute('font-weight', '600');
              }
            }
          }
        }

        if (localMinStroke !== undefined) {
          const swAttr = node.getAttribute('stroke-width');
          if (swAttr) {
            const parsed = parseNumericLengthPx(swAttr);
            if (parsed && parsed.value > 0 && parsed.value < localMinStroke) {
              node.setAttribute('stroke-width', `${roundCoord(localMinStroke)}${parsed.unit}`);
            }
          }
        }

        if (ROUND_CAP_TAGS.has(tag) && effectiveStroke !== 'none' && effectiveStroke !== 'transparent') {
          if (!node.getAttribute('stroke-linecap')) {
            node.setAttribute('stroke-linecap', 'round');
          }
          if (!node.getAttribute('stroke-linejoin')) {
            node.setAttribute('stroke-linejoin', 'round');
          }
        }
      }

      const children = Array.from(node.children);
      for (const child of children) {
        const childTag = child.tagName.toLowerCase();
        if (!ALLOWED_SVG_TAGS.has(childTag)) {
          child.remove();
          continue;
        }
        cleanNode(child, false, effectiveStroke);
      }
    };

    cleanNode(root, true, 'none');

    if (!root.getAttribute('xmlns')) {
      root.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    }
    root.setAttribute('viewBox', `${roundCoord(vbX)} ${roundCoord(vbY)} ${roundCoord(vbW)} ${roundCoord(vbH)}`);
    root.removeAttribute('width');
    root.removeAttribute('height');
    root.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    root.setAttribute('class', 'max-w-full h-auto block');
    root.setAttribute('text-rendering', 'geometricPrecision');
    root.setAttribute('shape-rendering', 'geometricPrecision');
    if (!root.getAttribute('font-family')) {
      root.setAttribute('font-family', 'Plus Jakarta Sans, ui-sans-serif, system-ui, sans-serif');
    }

    const serialized = new XMLSerializer().serializeToString(root);
    return serialized.length <= maxLen ? serialized : '';
  } catch {
    return '';
  }
}

export async function compressBookImageFile(
  file: File,
  maxDimension = 1600,
  quality = 0.82,
): Promise<{ dataUrl: string; base64: string; mimeType: string; width: number; height: number }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadHtmlImage(objectUrl);
    const scale = Math.min(1, maxDimension / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas konteksti ochilmadi.');

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const mimeType = 'image/jpeg';
    const dataUrl = canvas.toDataURL(mimeType, quality);
    const base64 = dataUrl.split(',')[1] || '';
    return { dataUrl, base64, mimeType, width, height };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Rasmni o‘qib bo‘lmadi.'));
    img.src = src;
  });
}

/**
 * Crops a normalized bounding box [ymin, xmin, ymax, xmax] (0..1000 scale)
 * from a book page image data URL using HTML5 Canvas and returns a compact
 * WebP/JPEG data URL guaranteed to stay under `maxDataUrlLen` bytes.
 */
export async function cropNormalizedRegion(
  pageDataUrl: string,
  box: [number, number, number, number],
  options: { maxWidth?: number; paddingPct?: number; maxDataUrlLen?: number } = {},
): Promise<string> {
  const maxWidth = options.maxWidth ?? 520;
  const paddingPct = options.paddingPct ?? 0.02;
  const maxDataUrlLen = options.maxDataUrlLen ?? 120000;

  const [rawY1, rawX1, rawY2, rawX2] = box;
  const y1 = Math.max(0, Math.min(1000, Math.min(rawY1, rawY2))) / 1000;
  const x1 = Math.max(0, Math.min(1000, Math.min(rawX1, rawX2))) / 1000;
  const y2 = Math.max(0, Math.min(1000, Math.max(rawY1, rawY2))) / 1000;
  const x2 = Math.max(0, Math.min(1000, Math.max(rawX1, rawX2))) / 1000;

  if (x2 - x1 < 0.02 || y2 - y1 < 0.02) return '';

  const img = await loadHtmlImage(pageDataUrl);
  const nw = img.naturalWidth;
  const nh = img.naturalHeight;

  const padX = (x2 - x1) * paddingPct;
  const padY = (y2 - y1) * paddingPct;

  const sx = Math.max(0, Math.floor((x1 - padX) * nw));
  const sy = Math.max(0, Math.floor((y1 - padY) * nh));
  const ex = Math.min(nw, Math.ceil((x2 + padX) * nw));
  const ey = Math.min(nh, Math.ceil((y2 + padY) * nh));
  const sw = Math.max(10, ex - sx);
  const sh = Math.max(10, ey - sy);

  const scale = Math.min(1, maxWidth / sw);
  let targetW = Math.max(10, Math.round(sw * scale));
  let targetH = Math.max(10, Math.round(sh * scale));

  for (let attempt = 0; attempt < 4; attempt++) {
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);

    const quality = Math.max(0.42, 0.78 - attempt * 0.12);
    const webp = canvas.toDataURL('image/webp', quality);
    const candidate = webp.startsWith('data:image/webp;base64,')
      ? webp
      : canvas.toDataURL('image/jpeg', quality);

    if (candidate.length <= maxDataUrlLen) {
      return candidate;
    }
    targetW = Math.max(120, Math.round(targetW * 0.76));
    targetH = Math.max(80, Math.round(targetH * 0.76));
  }

  return '';
}
