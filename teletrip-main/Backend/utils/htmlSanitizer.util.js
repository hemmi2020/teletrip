/**
 * HTML Sanitizer Utility
 *
 * Strips potentially dangerous HTML content from email templates:
 * - <script>, <iframe>, <object>, <embed>, <applet>, <svg>, <math>, <base>, <meta> tags
 * - on* event handler attributes (onclick, onload, onerror, etc.) and srcdoc
 * - javascript:, vbscript:, and non-image data: protocol URLs
 * - Dangerous CSS expressions/protocols in inline style attributes
 *
 * Preserves valid HTML structure, inline styles, and email-safe tags.
 * This function is idempotent: sanitizeHtml(sanitizeHtml(x)) === sanitizeHtml(x).
 */

const VOID_DANGEROUS_TAGS = [
  'embed',
  'base',
  'meta',
];

const DANGEROUS_TAGS = [
  'script',
  'iframe',
  'object',
  'applet',
  'svg',
  'math',
  ...VOID_DANGEROUS_TAGS,
];

const URL_ATTR_PATTERN = /^(?:href|src|action|formaction|xlink:href|poster|background)$/i;

function decodeHtmlEntitiesAndControlChars(value) {
  if (!value || typeof value !== 'string') return '';
  return value
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);?/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&colon;/gi, ':')
    .replace(/&tab;/gi, '\t')
    .replace(/&newline;/gi, '\n')
    .replace(/&amp;/gi, '&')
    .replace(/[\x00-\x20\x7f]/g, '');
}

function isDangerousUrl(rawValue) {
  const normalized = decodeHtmlEntitiesAndControlChars(rawValue).trim();
  if (/^(?:javascript|vbscript):/i.test(normalized)) {
    return true;
  }
  if (/^data:/i.test(normalized)) {
    return !/^data:image\/(?:png|jpe?g|gif|webp);base64,/i.test(normalized);
  }
  return false;
}

function isDangerousStyle(rawValue) {
  const withoutComments = String(rawValue || '').replace(/\/\*[\s\S]*?\*\//g, '');
  const normalized = decodeHtmlEntitiesAndControlChars(withoutComments);
  return /expression\s*\(|javascript:|vbscript:|data:text\/html|-moz-binding|behavior\s*:/i.test(
    normalized
  );
}

function sanitizeTagAttributes(tagString) {
  // Leave closing tags and comments untouched
  if (/^<\/|^<!/i.test(tagString)) {
    return tagString;
  }

  const openMatch = tagString.match(/^<([a-zA-Z0-9:-]+)([\s\S]*?)(\/?)>$/);
  if (!openMatch) {
    return tagString;
  }

  const [, tagName, rawAttrs, selfClosingSlash] = openMatch;
  if (!rawAttrs || !rawAttrs.trim()) {
    return tagString;
  }

  // Fast path: if there is no '=' at all, no event handler, URL, or style attribute exists
  if (!rawAttrs.includes('=')) {
    return tagString;
  }

  // Parse attributes sequentially so quoted values containing '/' or '=' are never misread
  let pos = 0;
  let rebuilt = '';
  let changed = false;

  while (pos < rawAttrs.length) {
    // Capture whitespace / stray slashes before the next attribute
    let sepStart = pos;
    while (pos < rawAttrs.length && /[\s/]/.test(rawAttrs[pos])) {
      pos += 1;
    }
    const separator = rawAttrs.slice(sepStart, pos);

    if (pos >= rawAttrs.length) {
      rebuilt += separator;
      break;
    }

    // Read attribute name
    const nameStart = pos;
    while (pos < rawAttrs.length && !/[\s=/>]/.test(rawAttrs[pos])) {
      pos += 1;
    }
    const attrName = rawAttrs.slice(nameStart, pos);

    if (!attrName) {
      rebuilt += separator + rawAttrs[pos];
      pos += 1;
      continue;
    }

    // Check optional '='
    let wsBeforeEq = '';
    const eqScanStart = pos;
    while (pos < rawAttrs.length && /\s/.test(rawAttrs[pos])) {
      pos += 1;
    }
    if (pos < rawAttrs.length && rawAttrs[pos] === '=') {
      wsBeforeEq = rawAttrs.slice(eqScanStart, pos);
      pos += 1; // consume '='
      let wsAfterEq = '';
      const valWsStart = pos;
      while (pos < rawAttrs.length && /\s/.test(rawAttrs[pos])) {
        pos += 1;
      }
      wsAfterEq = rawAttrs.slice(valWsStart, pos);

      let rawValue = '';
      let quote = '';
      if (pos < rawAttrs.length && (rawAttrs[pos] === '"' || rawAttrs[pos] === "'" || rawAttrs[pos] === '`')) {
        quote = rawAttrs[pos];
        pos += 1;
        const valStart = pos;
        while (pos < rawAttrs.length && rawAttrs[pos] !== quote) {
          pos += 1;
        }
        rawValue = rawAttrs.slice(valStart, pos);
        if (pos < rawAttrs.length && rawAttrs[pos] === quote) {
          pos += 1;
        }
      } else {
        const valStart = pos;
        while (pos < rawAttrs.length && !/[\s>]/.test(rawAttrs[pos])) {
          pos += 1;
        }
        rawValue = rawAttrs.slice(valStart, pos);
      }

      if (/^on\w+$/i.test(attrName) || /^srcdoc$/i.test(attrName)) {
        // Strip attribute completely; keep separator only if it contains '/'
        if (separator.includes('/')) {
          rebuilt += '/';
        }
        changed = true;
        continue;
      }

      if (URL_ATTR_PATTERN.test(attrName) && isDangerousUrl(rawValue)) {
        rebuilt += `${separator}${attrName}${wsBeforeEq}=${wsAfterEq}""`;
        changed = true;
        continue;
      }

      if (/^style$/i.test(attrName) && isDangerousStyle(rawValue)) {
        rebuilt += `${separator}${attrName}${wsBeforeEq}=${wsAfterEq}""`;
        changed = true;
        continue;
      }

      const formattedVal = quote ? `${quote}${rawValue}${quote}` : rawValue;
      rebuilt += `${separator}${attrName}${wsBeforeEq}=${wsAfterEq}${formattedVal}`;
    } else {
      // Boolean attribute (no '=')
      pos = eqScanStart;
      rebuilt += `${separator}${attrName}`;
    }
  }

  if (!changed) {
    return tagString;
  }

  return `<${tagName}${rebuilt}${selfClosingSlash}>`;
}

function scanAndSanitizeTags(input) {
  let out = '';
  let i = 0;
  const len = input.length;

  while (i < len) {
    if (input.startsWith('<!--', i)) {
      const closeIdx = input.indexOf('-->', i + 4);
      if (closeIdx !== -1) {
        out += input.slice(i, closeIdx + 3);
        i = closeIdx + 3;
        continue;
      }
    }

    if (input[i] === '<' && i + 1 < len && /[a-zA-Z!/]/.test(input[i + 1])) {
      let j = i + 1;
      let quote = null;
      let foundEnd = false;

      while (j < len) {
        const ch = input[j];
        if (quote) {
          if (ch === quote) {
            quote = null;
          }
        } else if (ch === '"' || ch === "'" || ch === '`') {
          quote = ch;
        } else if (ch === '>') {
          out += sanitizeTagAttributes(input.slice(i, j + 1));
          i = j + 1;
          foundEnd = true;
          break;
        }
        j += 1;
      }

      if (foundEnd) {
        continue;
      }
    }

    out += input[i];
    i += 1;
  }

  return out;
}

/**
 * Sanitize HTML content by removing dangerous tags, event handlers,
 * dangerous URLs, and dangerous inline styles.
 *
 * @param {string} htmlContent - Raw HTML string to sanitize
 * @returns {string} Sanitized HTML string safe for email templates
 */
function sanitizeHtml(htmlContent) {
  if (typeof htmlContent !== 'string' || !htmlContent) return '';

  let sanitized = htmlContent;
  const pairedTagPattern = DANGEROUS_TAGS.filter(t => !VOID_DANGEROUS_TAGS.includes(t)).join('|');
  const tagPattern = DANGEROUS_TAGS.join('|');
  const pairedTagRegex = new RegExp(
    `<(${pairedTagPattern})\\b[^>]*>[\\s\\S]*?<\\/\\1\\s*>`,
    'gi'
  );
  const unclosedTagRegex = new RegExp(
    `<(?:${pairedTagPattern})\\b[^>]*>[\\s\\S]*$`,
    'gi'
  );
  const orphanTagRegex = new RegExp(
    `<\\/?(?:${tagPattern})\\b[^>]*>`,
    'gi'
  );

  for (let i = 0; i < 10; i += 1) {
    const prev = sanitized;

    // Step 1: Remove dangerous tags (paired, unclosed, and orphan closing/self-closing)
    sanitized = sanitized.replace(pairedTagRegex, '');
    sanitized = sanitized.replace(unclosedTagRegex, '');
    sanitized = sanitized.replace(orphanTagRegex, '');

    // Step 2: Quote-aware tag scanner & attribute sanitization (handles '>' in quoted attrs, no-space, slash, backticks, entities, styles)
    sanitized = scanAndSanitizeTags(sanitized);

    // Step 3: Global safety fallback for malformed/unclosed tag fragments or plain-text patterns
    sanitized = sanitized.replace(
      /\son\w+\s*=\s*(?:"[^"]*"|'[^']*'|`[^`]*`|[^\s>]*)/gi,
      ''
    );
    sanitized = sanitized.replace(
      /(href|src|action|formaction|xlink:href|poster|background)\s*=\s*(?:"\s*(?:javascript|vbscript):[^"]*"|'\s*(?:javascript|vbscript):[^']*'|`\s*(?:javascript|vbscript):[^`]*`|["']?\s*(?:javascript|vbscript):[^"'>\s]*)/gi,
      (_, attr) => `${attr.toLowerCase()}=""`
    );
    sanitized = sanitized.replace(
      /(href|src|action|formaction|xlink:href|poster|background)\s*=\s*(?:"\s*data:(?!image\/(?:png|jpe?g|gif|webp);base64,)[^"]*"|'\s*data:(?!image\/(?:png|jpe?g|gif|webp);base64,)[^']*'|`\s*data:(?!image\/(?:png|jpe?g|gif|webp);base64,)[^`]*`|["']?\s*data:(?!image\/(?:png|jpe?g|gif|webp);base64,)[^"'>\s]*)/gi,
      (_, attr) => `${attr.toLowerCase()}=""`
    );

    if (sanitized === prev) {
      break;
    }
  }

  return sanitized;
}

module.exports = sanitizeHtml;
