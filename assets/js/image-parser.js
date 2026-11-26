/**
 * Safe Image URL & Embed Parser for SAI Mobile Repairing.
 *
 * Accepts:
 *  1. Direct HTTPS Image URLs: https://i.ibb.co/.../photo.jpg
 *  2. Standard BBCode: [img]https://...[/img]
 *  3. Linked BBCode (Full / Thumbnail): [url=...][img]https://...[/img][/url]
 *  4. Standard HTML <img> tag: <img src="https://..." alt="...">
 *  5. Linked HTML Embed (Full / Thumbnail): <a href="..."><img src="https://..." ...></a>
 *  6. IMGBB Page / Viewer Links: https://ibb.co/xyz
 *
 * Security Guarantees:
 *  - Never inserts user-provided markup using innerHTML.
 *  - Strips dangerous attributes, scripts, object, embed, iframe, javascript: URLs.
 *  - Enforces HTTPS on extracted image URLs.
 */

const FORBIDDEN_PATTERNS = [
  /<\s*script/i,
  /<\s*iframe/i,
  /<\s*object/i,
  /<\s*embed/i,
  /<\s*svg/i,
  /javascript\s*:/i,
  /vbscript\s*:/i,
  /data\s*:/i,
  /\bon[a-z]+\s*=/i
];

export function validateHttpsImageUrl(rawUrl) {
  if (typeof rawUrl !== "string") {
    return { valid: false, url: "", error: "Image URL must be text." };
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: true, url: "", error: "" };
  }

  if (trimmed.length > 2000) {
    return { valid: false, url: "", error: "Image URL is too long (max 2000 characters)." };
  }

  if (/[\s<>'"]/.test(trimmed)) {
    return { valid: false, url: "", error: "Image URL contains invalid characters or spaces." };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, url: "", error: "Invalid image URL format." };
  }

  if (parsed.protocol !== "https:") {
    return { valid: false, url: "", error: "Only secure HTTPS image URLs are allowed." };
  }

  if (!parsed.hostname || !parsed.hostname.includes(".")) {
    return { valid: false, url: "", error: "Image URL must include a valid domain." };
  }

  return { valid: true, url: parsed.toString(), error: "" };
}

export function sanitizeText(value, maxLength = 200) {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, maxLength);
}

/**
 * Parses direct URL, BBCode, linked BBCode, HTML <img>, or linked HTML <a><img></a>.
 * @param {string} rawInput
 * @param {string} fallbackAlt
 * @returns {{ valid: boolean, url: string, alt: string, format: string, error: string }}
 */
export function parseSafeImageInput(rawInput, fallbackAlt = "SAI Mobile Repairing image") {
  const safeFallbackAlt = sanitizeText(fallbackAlt, 150) || "SAI Mobile Repairing image";

  if (typeof rawInput !== "string" || !rawInput.trim()) {
    return { valid: true, url: "", alt: safeFallbackAlt, format: "empty", error: "" };
  }

  const trimmed = rawInput.trim();
  if (trimmed.length > 2500) {
    return {
      valid: false,
      url: "",
      alt: safeFallbackAlt,
      format: "invalid",
      error: "Image embed input exceeds maximum length of 2500 characters."
    };
  }

  for (const pattern of FORBIDDEN_PATTERNS) {
    if (pattern.test(trimmed)) {
      return {
        valid: false,
        url: "",
        alt: safeFallbackAlt,
        format: "rejected",
        error: "Unsafe embed content detected. Only plain HTTPS image URLs, [img] BBCode, or basic <img> tags are permitted."
      };
    }
  }

  // 1. Check BBCode: [img]https://...[/img] OR [url=...][img]https://...[/img][/url]
  const bbMatch = trimmed.match(/\[img\]([\s\S]*?)\[\/img\]/i);
  if (bbMatch) {
    const innerUrl = bbMatch[1].trim();
    const check = validateHttpsImageUrl(innerUrl);
    if (!check.valid || !check.url) {
      return {
        valid: false,
        url: "",
        alt: safeFallbackAlt,
        format: "bbcode",
        error: check.error || "BBCode [img] tag must contain a valid HTTPS image URL."
      };
    }
    return {
      valid: true,
      url: check.url,
      alt: safeFallbackAlt,
      format: "bbcode",
      error: ""
    };
  }

  // 2. Check HTML embed (e.g. <img ...> or <a ...><img ...></a>)
  if (trimmed.includes("<") && trimmed.includes(">")) {
    let doc;
    try {
      const parser = new DOMParser();
      doc = parser.parseFromString(trimmed, "text/html");
    } catch {
      return {
        valid: false,
        url: "",
        alt: safeFallbackAlt,
        format: "html",
        error: "Failed to parse HTML embed code."
      };
    }

    const imgs = doc.body ? Array.from(doc.body.querySelectorAll("img")) : [];
    if (imgs.length === 0) {
      return {
        valid: false,
        url: "",
        alt: safeFallbackAlt,
        format: "html",
        error: "No <img> element found in HTML embed code."
      };
    }

    const imgNode = imgs[0];
    const srcAttr = (imgNode.getAttribute("src") || "").trim();
    const altAttr = sanitizeText(imgNode.getAttribute("alt") || "", 150);

    const check = validateHttpsImageUrl(srcAttr);
    if (!check.valid || !check.url) {
      return {
        valid: false,
        url: "",
        alt: safeFallbackAlt,
        format: "html",
        error: check.error || "The <img> src attribute must be a valid HTTPS image URL."
      };
    }

    return {
      valid: true,
      url: check.url,
      alt: altAttr || safeFallbackAlt,
      format: "html",
      error: ""
    };
  }

  // 3. Direct URL / Link
  // Check for IMGBB viewer page link: e.g. https://ibb.co/xyz or https://imgbb.com/xyz
  // A viewer page is an HTML page, not a direct image URL.
  if (/^https?:\/\/(www\.)?(ibb\.co|imgbb\.com)\/[a-zA-Z0-9_-]+$/i.test(trimmed)) {
    return {
      valid: false,
      url: "",
      alt: safeFallbackAlt,
      format: "url",
      error: "This is an IMGBB page link (ibb.co/...), not an image file. On IMGBB, select 'HTML full linked' or 'BBCode full linked', or use the 'Direct link' (i.ibb.co/...)."
    };
  }

  const directCheck = validateHttpsImageUrl(trimmed);
  if (!directCheck.valid) {
    return {
      valid: false,
      url: "",
      alt: safeFallbackAlt,
      format: "url",
      error: directCheck.error
    };
  }

  return {
    valid: true,
    url: directCheck.url,
    alt: safeFallbackAlt,
    format: "url",
    error: ""
  };
}

/**
 * Resolves the best safe image URL from a Firestore record that may store
 * `imageUrl` and/or `imageEmbed`.
 */
export function resolveRecordImage(record, fallbackAlt = "SAI Mobile Repairing") {
  if (!record || typeof record !== "object") {
    return { valid: false, url: "", alt: fallbackAlt };
  }

  if (record.imageUrl) {
    const direct = parseSafeImageInput(record.imageUrl, fallbackAlt);
    if (direct.valid && direct.url) {
      return direct;
    }
  }

  if (record.imageEmbed) {
    const embed = parseSafeImageInput(record.imageEmbed, fallbackAlt);
    if (embed.valid && embed.url) {
      return embed;
    }
  }

  return { valid: false, url: "", alt: fallbackAlt };
}

/**
 * Creates a safe DOM <img> element and attaches a graceful error fallback.
 */
export function createSafeImageElement({
  url,
  alt = "SAI Mobile Repairing",
  className = "",
  draggableFalse = true,
  onErrorFallback = null
}) {
  const check = validateHttpsImageUrl(url);
  if (!check.valid || !check.url) {
    return null;
  }

  const img = document.createElement("img");
  img.src = check.url;
  img.alt = sanitizeText(alt, 150) || "SAI Mobile Repairing";
  img.loading = "lazy";
  img.decoding = "async";
  img.referrerPolicy = "no-referrer";
  if (className) {
    img.className = className;
  }
  if (draggableFalse) {
    img.draggable = false;
  }

  img.addEventListener("error", () => {
    if (typeof onErrorFallback === "function") {
      onErrorFallback(img);
    } else {
      img.remove();
    }
  }, { once: true });

  return img;
}
