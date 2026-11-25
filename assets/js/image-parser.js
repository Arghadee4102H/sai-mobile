/**
 * Safe Image URL & Embed Parser for SAI Mobile Repairing.
 *
 * Accepts:
 *  1. Direct HTTPS URL: https://example.com/image.jpg
 *  2. BBCode Image Embed: [img]https://example.com/image.jpg[/img]
 *  3. Simple HTML Image Embed: <img src="https://example.com/image.jpg" alt="...">
 *
 * Security Guarantees:
 *  - Never inserts user-provided markup using innerHTML.
 *  - Rejects javascript:, data:, vbscript:, http:, script tags, event handlers, and iframes.
 *  - Uses DOMParser strictly in memory to inspect an <img> tag's src and alt attributes.
 *  - Enforces HTTPS URLs only.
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
 * Parses direct URL, BBCode [img]...[/img], or simple <img src="..." alt="...">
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

  // 1. Check BBCode: [img]https://...[/img]
  const bbMatch = trimmed.match(/^\[img\]([\s\S]*?)\[\/img\]$/i);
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

  // 2. Check simple HTML <img> tag using inert DOMParser
  if (trimmed.startsWith("<")) {
    if (!/^<img\b/i.test(trimmed)) {
      return {
        valid: false,
        url: "",
        alt: safeFallbackAlt,
        format: "html",
        error: "Only simple <img> HTML elements are supported."
      };
    }

    const parser = new DOMParser();
    const doc = parser.parseFromString(trimmed, "text/html");
    const imgs = doc.body ? doc.body.querySelectorAll("img") : [];

    // Ensure there are no unexpected elements besides the single <img>
    if (!doc.body || doc.body.children.length !== 1 || imgs.length !== 1) {
      return {
        valid: false,
        url: "",
        alt: safeFallbackAlt,
        format: "html",
        error: "HTML embed must contain only a single <img> tag."
      };
    }

    const imgNode = imgs[0];
    const srcAttr = imgNode.getAttribute("src") || "";
    const altAttr = sanitizeText(imgNode.getAttribute("alt") || "", 150);

    const check = validateHttpsImageUrl(srcAttr);
    if (!check.valid || !check.url) {
      return {
        valid: false,
        url: "",
        alt: safeFallbackAlt,
        format: "html",
        error: check.error || "The <img> src attribute must be a valid HTTPS URL."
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

  // 3. Direct HTTPS URL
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
