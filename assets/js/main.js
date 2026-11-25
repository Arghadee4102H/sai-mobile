/**
 * SAI Mobile Repairing - Public Website Runtime
 * Real-time Cloud Firestore integration, UI state management, theme toggle,
 * safe DOM rendering, and Google Analytics bootstrap.
 */
import { firebaseConfig, DEFAULT_SITE_SETTINGS } from "./firebase-config.js";
import {
  db,
  isFirebaseConfigured,
  collection,
  doc,
  addDoc,
  query,
  where,
  onSnapshot,
  serverTimestamp
} from "./firebase.js";
import {
  resolveRecordImage,
  createSafeImageElement,
  sanitizeText,
  validateHttpsImageUrl
} from "./image-parser.js";

const state = {
  settings: { ...DEFAULT_SITE_SETTINGS },
  categories: [],
  services: [],
  products: [],
  gallery: [],
  loaded: {
    settings: false,
    categories: false,
    services: false,
    products: false,
    gallery: false
  },
  errors: {
    services: "",
    products: "",
    gallery: ""
  },
  filters: {
    serviceCategory: "all",
    serviceSearch: "",
    productCategory: "all",
    productSearch: "",
    galleryCategory: "all"
  },
  unsubscribers: []
};

/* --------------------------------------------------------------------------
   Google Analytics (Public Pages Only)
   -------------------------------------------------------------------------- */
function initGoogleAnalytics() {
  const id = firebaseConfig && firebaseConfig.measurementId;
  if (!id || !/^G-[A-Z0-9]+$/i.test(id)) return;
  if (document.querySelector('script[data-ga-loader="true"]')) return;

  window.dataLayer = window.dataLayer || [];
  function gtag() {
    window.dataLayer.push(arguments);
  }
  window.gtag = window.gtag || gtag;
  gtag("js", new Date());
  gtag("config", id, { anonymize_ip: true });

  const script = document.createElement("script");
  script.async = true;
  script.dataset.gaLoader = "true";
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
  document.head.appendChild(script);
}

/* --------------------------------------------------------------------------
   Theme & Mobile Navigation
   -------------------------------------------------------------------------- */
function initThemeToggle() {
  const saved = localStorage.getItem("sai-mobile-theme");
  const initialTheme = saved === "dark" ? "dark" : "light";
  applyTheme(initialTheme);

  const toggleBtn = document.getElementById("theme-toggle-btn");
  if (toggleBtn) {
    toggleBtn.addEventListener("click", () => {
      const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
      const next = current === "dark" ? "light" : "dark";
      applyTheme(next);
      localStorage.setItem("sai-mobile-theme", next);
    });
  }
}

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  const sunIcon = document.getElementById("theme-icon-sun");
  const moonIcon = document.getElementById("theme-icon-moon");
  const toggleBtn = document.getElementById("theme-toggle-btn");
  if (sunIcon && moonIcon) {
    if (theme === "dark") {
      sunIcon.classList.remove("hidden");
      moonIcon.classList.add("hidden");
    } else {
      sunIcon.classList.add("hidden");
      moonIcon.classList.remove("hidden");
    }
  }
  if (toggleBtn) {
    toggleBtn.setAttribute(
      "aria-label",
      theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"
    );
  }
}

function initMobileNav() {
  const menuBtn = document.getElementById("mobile-menu-btn");
  const mobileNav = document.getElementById("mobile-nav");
  if (!menuBtn || !mobileNav) return;

  const setOpen = (isOpen) => {
    mobileNav.classList.toggle("open", isOpen);
    menuBtn.setAttribute("aria-expanded", String(isOpen));
  };

  menuBtn.addEventListener("click", () => {
    const isOpen = mobileNav.classList.contains("open");
    setOpen(!isOpen);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && mobileNav.classList.contains("open")) {
      setOpen(false);
      menuBtn.focus();
    }
  });
}

/* --------------------------------------------------------------------------
   Helpers: Formatting, Sorting, WhatsApp URLs, DOM Elements
   -------------------------------------------------------------------------- */
function normalizeWhatsAppDigits(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "918240819128";
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

function sortRecords(list) {
  return [...list].sort((a, b) => {
    const orderA = typeof a.displayOrder === "number" ? a.displayOrder : 9999;
    const orderB = typeof b.displayOrder === "number" ? b.displayOrder : 9999;
    if (orderA !== orderB) return orderA - orderB;

    const timeA = a.createdAt && typeof a.createdAt.toMillis === "function" ? a.createdAt.toMillis() : 0;
    const timeB = b.createdAt && typeof b.createdAt.toMillis === "function" ? b.createdAt.toMillis() : 0;
    return timeB - timeA;
  });
}

function createSvgElement(pathD, viewBox = "0 0 24 24", size = 18) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("viewBox", viewBox);
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");

  const paths = Array.isArray(pathD) ? pathD : [pathD];
  for (const d of paths) {
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", d);
    svg.appendChild(path);
  }
  return svg;
}

function createDotGridLoader(labelText = "Loading content...") {
  const wrap = document.createElement("div");
  wrap.className = "loader-wrap";
  wrap.setAttribute("role", "status");
  wrap.setAttribute("aria-live", "polite");

  const grid = document.createElement("div");
  grid.className = "dot-grid-wave";
  for (let i = 0; i < 9; i += 1) {
    grid.appendChild(document.createElement("span"));
  }

  const label = document.createElement("p");
  label.className = "loader-label";
  label.textContent = labelText;

  wrap.appendChild(grid);
  wrap.appendChild(label);
  return wrap;
}

function createEmptyState(title, message) {
  const box = document.createElement("div");
  box.className = "empty-state";

  const iconWrap = document.createElement("div");
  iconWrap.className = "empty-state-icon";
  iconWrap.appendChild(
    createSvgElement([
      "M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z",
      "M3.27 6.96L12 12.01l8.73-5.05",
      "M12 22.08V12"
    ], "0 0 24 24", 22)
  );

  const heading = document.createElement("h3");
  heading.className = "empty-state-title";
  heading.textContent = title;

  const text = document.createElement("p");
  text.className = "empty-state-text";
  text.textContent = message;

  box.appendChild(iconWrap);
  box.appendChild(heading);
  box.appendChild(text);
  return box;
}

function buildProductWhatsAppUrl(product) {
  const waNumber = normalizeWhatsAppDigits(state.settings.whatsapp);
  const businessName = state.settings.businessName || DEFAULT_SITE_SETTINGS.businessName;
  const lines = [`Hello, I am interested in this product from ${businessName}.`];

  const name = sanitizeText(product.name || "", 200);
  const price = sanitizeText(product.price || "", 100);
  const category = sanitizeText(product.categoryName || "", 120);

  const details = [];
  if (name) details.push(`Product: ${name}`);
  if (price) details.push(`Price: ${price}`);
  if (category) details.push(`Category: ${category}`);

  if (details.length > 0) {
    lines.push(details.join(" | "));
  }
  lines.push("Please provide more details.");

  return `https://wa.me/${waNumber}?text=${encodeURIComponent(lines.join("\n"))}`;
}

function buildServiceWhatsAppUrl(service) {
  const waNumber = normalizeWhatsAppDigits(state.settings.whatsapp);
  const businessName = state.settings.businessName || DEFAULT_SITE_SETTINGS.businessName;
  const lines = [`Hello, I would like to enquire about a repair service from ${businessName}.`];

  const name = sanitizeText(service.name || "", 200);
  const price = sanitizeText(service.price || "", 100);
  const category = sanitizeText(service.categoryName || "", 120);

  const details = [];
  if (name) details.push(`Service: ${name}`);
  if (price) details.push(`Estimated Price: ${price}`);
  if (category) details.push(`Category: ${category}`);

  if (details.length > 0) {
    lines.push(details.join(" | "));
  }
  lines.push("Please share availability and repair details.");

  return `https://wa.me/${waNumber}?text=${encodeURIComponent(lines.join("\n"))}`;
}

/* --------------------------------------------------------------------------
   Logo & Site Settings Binding
   -------------------------------------------------------------------------- */
function renderBrandLogos() {
  const logoWrappers = document.querySelectorAll("[data-brand-logo]");
  const customLogoCheck = validateHttpsImageUrl(state.settings.logoUrl || "");
  const primaryLogoSrc = customLogoCheck.valid && customLogoCheck.url
    ? customLogoCheck.url
    : "assets/images/logo/logo.png";

  logoWrappers.forEach((wrapper) => {
    const imgEl = wrapper.querySelector("img.brand-logo-img");
    const markEl = wrapper.querySelector(".brand-mark");
    const nameEl = wrapper.querySelector("[data-bind='businessName']");

    if (nameEl) {
      nameEl.textContent = state.settings.businessName || DEFAULT_SITE_SETTINGS.businessName;
    }

    if (imgEl && markEl) {
      if (imgEl.dataset.loadedSrc === primaryLogoSrc) return;
      imgEl.dataset.loadedSrc = primaryLogoSrc;

      imgEl.onload = () => {
        imgEl.classList.remove("hidden");
        markEl.classList.add("hidden");
      };
      imgEl.onerror = () => {
        imgEl.classList.add("hidden");
        markEl.classList.remove("hidden");
      };
      imgEl.src = primaryLogoSrc;
    }
  });
}

function applySiteSettingsToDOM() {
  const s = state.settings;
  renderBrandLogos();

  const bindings = {
    businessName: s.businessName || DEFAULT_SITE_SETTINGS.businessName,
    ownerName: s.ownerName || DEFAULT_SITE_SETTINGS.ownerName,
    developerCredit: s.developerCredit || DEFAULT_SITE_SETTINGS.developerCredit,
    phone: s.phone || DEFAULT_SITE_SETTINGS.phone,
    email: s.email || DEFAULT_SITE_SETTINGS.email,
    address: s.address || DEFAULT_SITE_SETTINGS.address,
    hoursMorning: s.hoursMorning || DEFAULT_SITE_SETTINGS.hoursMorning,
    hoursEvening: s.hoursEvening || DEFAULT_SITE_SETTINGS.hoursEvening,
    hoursDays: s.hoursDays || DEFAULT_SITE_SETTINGS.hoursDays,
    heroTitle: s.heroTitle || DEFAULT_SITE_SETTINGS.heroTitle,
    heroDescription: s.heroDescription || DEFAULT_SITE_SETTINGS.heroDescription,
    footerText: s.footerText || DEFAULT_SITE_SETTINGS.footerText
  };

  Object.entries(bindings).forEach(([key, value]) => {
    document.querySelectorAll(`[data-bind="${key}"]`).forEach((el) => {
      el.textContent = value;
    });
  });

  const phoneDigits = String(s.phone || DEFAULT_SITE_SETTINGS.phone).replace(/\D/g, "");
  document.querySelectorAll("[data-bind-tel]").forEach((el) => {
    el.setAttribute("href", `tel:+91${phoneDigits.slice(-10)}`);
  });

  const waDigits = normalizeWhatsAppDigits(s.whatsapp);
  document.querySelectorAll("[data-bind-whatsapp]").forEach((el) => {
    const msg = `Hello ${bindings.businessName}, I would like to enquire about a mobile repair or product.`;
    el.setAttribute("href", `https://wa.me/${waDigits}?text=${encodeURIComponent(msg)}`);
  });

  document.querySelectorAll("[data-bind-email]").forEach((el) => {
    el.setAttribute("href", `mailto:${bindings.email}`);
  });

  const mapsCheck = validateHttpsImageUrl(s.mapsUrl || DEFAULT_SITE_SETTINGS.mapsUrl);
  const safeMapsUrl = mapsCheck.valid && mapsCheck.url ? mapsCheck.url : DEFAULT_SITE_SETTINGS.mapsUrl;
  document.querySelectorAll("[data-bind-maps]").forEach((el) => {
    el.setAttribute("href", safeMapsUrl);
  });

  // Homepage section visibility toggles
  const secServices = document.getElementById("home-featured-services-section");
  if (secServices) {
    secServices.classList.toggle("hidden", s.showFeaturedServices === false);
  }
  const secProducts = document.getElementById("home-featured-products-section");
  if (secProducts) {
    secProducts.classList.toggle("hidden", s.showFeaturedProducts === false);
  }
  const secGallery = document.getElementById("home-gallery-preview-section");
  if (secGallery) {
    secGallery.classList.toggle("hidden", s.showGalleryPreview === false);
  }

  // Contact form toggle
  const enquiryDisabledNotice = document.getElementById("enquiry-disabled-notice");
  const enquiryForm = document.getElementById("contact-enquiry-form");
  if (enquiryDisabledNotice && enquiryForm) {
    const enabled = s.enquiryFormEnabled !== false;
    enquiryForm.classList.toggle("hidden", !enabled);
    enquiryDisabledNotice.classList.toggle("hidden", enabled);
  }
}

/* --------------------------------------------------------------------------
   Card Builders (Safe DOM Construction, No innerHTML for Firestore Data)
   -------------------------------------------------------------------------- */
function attachCardMedia(cardEl, record, fallbackAlt) {
  const resolved = resolveRecordImage(record, fallbackAlt);
  if (!resolved.valid || !resolved.url) return;

  const mediaWrap = document.createElement("div");
  mediaWrap.className = "card-media";

  const img = createSafeImageElement({
    url: resolved.url,
    alt: resolved.alt,
    draggableFalse: true,
    onErrorFallback: () => {
      mediaWrap.textContent = "";
      const fallback = document.createElement("div");
      fallback.className = "card-media-fallback";
      fallback.appendChild(
        createSvgElement([
          "M21 15V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4",
          "M8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z",
          "M21 15l-5-5L5 21"
        ], "0 0 24 24", 24)
      );
      const label = document.createElement("span");
      label.textContent = "Image unavailable";
      fallback.appendChild(label);
      mediaWrap.appendChild(fallback);
    }
  });

  if (img) {
    mediaWrap.appendChild(img);
    cardEl.appendChild(mediaWrap);
  }
}

function buildProductCard(product) {
  const card = document.createElement("article");
  card.className = "card";

  const name = sanitizeText(product.name || "", 200);
  const description = sanitizeText(product.description || "", 2000);
  const price = sanitizeText(product.price || "", 100);
  const categoryName = sanitizeText(product.categoryName || "", 120);
  const isAvailable = product.available !== false;
  const isFeatured = product.featured === true;

  attachCardMedia(card, product, name || "Mobile accessory product");

  const body = document.createElement("div");
  body.className = "card-body";

  // Meta badges row
  const metaRow = document.createElement("div");
  metaRow.className = "card-meta-row";

  if (categoryName) {
    const cat = document.createElement("span");
    cat.className = "card-category";
    cat.textContent = categoryName;
    metaRow.appendChild(cat);
  } else if (isFeatured) {
    const feat = document.createElement("span");
    feat.className = "status-badge status-badge-primary";
    feat.textContent = "Featured";
    metaRow.appendChild(feat);
  }

  const availBadge = document.createElement("span");
  availBadge.className = `status-badge ${isAvailable ? "status-badge-success" : "status-badge-danger"}`;
  availBadge.textContent = isAvailable ? "Available" : "Unavailable";
  metaRow.appendChild(availBadge);

  body.appendChild(metaRow);

  if (name) {
    const title = document.createElement("h3");
    title.className = "card-title";
    title.textContent = name;
    body.appendChild(title);
  }

  if (description) {
    const desc = document.createElement("p");
    desc.className = "card-description";
    desc.textContent = description;
    body.appendChild(desc);
  } else if (!name && !price) {
    const fallbackDesc = document.createElement("p");
    fallbackDesc.className = "card-description";
    fallbackDesc.textContent = "Contact the shop via WhatsApp for full product specifications and availability.";
    body.appendChild(fallbackDesc);
  }

  const footer = document.createElement("div");
  footer.className = "card-footer";

  if (price) {
    const priceEl = document.createElement("span");
    priceEl.className = "card-price";
    priceEl.textContent = price;
    footer.appendChild(priceEl);
  } else {
    const priceFallback = document.createElement("span");
    priceFallback.className = "card-category";
    priceFallback.textContent = "Price on enquiry";
    footer.appendChild(priceFallback);
  }

  if (isAvailable) {
    const waLink = document.createElement("a");
    waLink.className = "btn btn-whatsapp btn-sm";
    waLink.href = buildProductWhatsAppUrl(product);
    waLink.target = "_blank";
    waLink.rel = "noopener noreferrer";
    waLink.textContent = "Enquire on WhatsApp";
    footer.appendChild(waLink);
  } else {
    const disabledBtn = document.createElement("button");
    disabledBtn.type = "button";
    disabledBtn.className = "btn btn-secondary btn-sm";
    disabledBtn.disabled = true;
    disabledBtn.setAttribute("aria-disabled", "true");
    disabledBtn.textContent = "Currently Unavailable";
    footer.appendChild(disabledBtn);
  }

  body.appendChild(footer);
  card.appendChild(body);
  return card;
}

function buildServiceCard(service) {
  const card = document.createElement("article");
  card.className = "card";

  const name = sanitizeText(service.name || "", 200);
  const description = sanitizeText(service.description || "", 2000);
  const price = sanitizeText(service.price || "", 100);
  const categoryName = sanitizeText(service.categoryName || "", 120);
  const isFeatured = service.featured === true;

  attachCardMedia(card, service, name || "Mobile repair service");

  const body = document.createElement("div");
  body.className = "card-body";

  if (categoryName || isFeatured) {
    const metaRow = document.createElement("div");
    metaRow.className = "card-meta-row";

    if (categoryName) {
      const cat = document.createElement("span");
      cat.className = "card-category";
      cat.textContent = categoryName;
      metaRow.appendChild(cat);
    }

    if (isFeatured) {
      const feat = document.createElement("span");
      feat.className = "status-badge status-badge-primary";
      feat.textContent = "Featured";
      metaRow.appendChild(feat);
    }

    body.appendChild(metaRow);
  }

  if (name) {
    const title = document.createElement("h3");
    title.className = "card-title";
    title.textContent = name;
    body.appendChild(title);
  }

  if (description) {
    const desc = document.createElement("p");
    desc.className = "card-description";
    desc.textContent = description;
    body.appendChild(desc);
  } else if (!name && !price) {
    const fallbackDesc = document.createElement("p");
    fallbackDesc.className = "card-description";
    fallbackDesc.textContent = "Contact our technician via WhatsApp for diagnostic and repair details.";
    body.appendChild(fallbackDesc);
  }

  const footer = document.createElement("div");
  footer.className = "card-footer";

  if (price) {
    const priceEl = document.createElement("span");
    priceEl.className = "card-price";
    priceEl.textContent = price;
    footer.appendChild(priceEl);
  } else {
    const priceFallback = document.createElement("span");
    priceFallback.className = "card-category";
    priceFallback.textContent = "Estimate on inspection";
    footer.appendChild(priceFallback);
  }

  const waLink = document.createElement("a");
  waLink.className = "btn btn-primary btn-sm";
  waLink.href = buildServiceWhatsAppUrl(service);
  waLink.target = "_blank";
  waLink.rel = "noopener noreferrer";
  waLink.textContent = "Book / Enquire";
  footer.appendChild(waLink);

  body.appendChild(footer);
  card.appendChild(body);
  return card;
}

function buildGalleryCard(item) {
  const card = document.createElement("article");
  card.className = "gallery-card";

  const title = sanitizeText(item.title || "", 200);
  const description = sanitizeText(item.description || "", 2000);
  const categoryName = sanitizeText(item.categoryName || "", 120);
  const resolved = resolveRecordImage(item, title || "SAI Mobile Repairing gallery image");

  if (resolved.valid && resolved.url) {
    const thumbBtn = document.createElement("button");
    thumbBtn.type = "button";
    thumbBtn.className = "gallery-thumb-btn";
    thumbBtn.setAttribute("aria-label", title ? `Preview ${title}` : "Preview gallery image");

    const img = createSafeImageElement({
      url: resolved.url,
      alt: resolved.alt,
      draggableFalse: true,
      onErrorFallback: () => {
        thumbBtn.textContent = "";
        const fallback = document.createElement("div");
        fallback.className = "card-media-fallback";
        fallback.textContent = "Image could not be loaded";
        thumbBtn.appendChild(fallback);
      }
    });

    if (img) {
      thumbBtn.appendChild(img);
    }

    thumbBtn.addEventListener("click", () => {
      openLightbox({
        url: resolved.url,
        alt: resolved.alt,
        title: title || "Gallery Preview",
        description
      });
    });

    card.appendChild(thumbBtn);
  }

  if (title || description || categoryName) {
    const body = document.createElement("div");
    body.className = "gallery-card-body";

    if (categoryName) {
      const cat = document.createElement("span");
      cat.className = "card-category";
      cat.textContent = categoryName;
      body.appendChild(cat);
    }

    if (title) {
      const h3 = document.createElement("h3");
      h3.className = "card-title";
      h3.style.marginTop = categoryName ? "0.5rem" : "0";
      h3.textContent = title;
      body.appendChild(h3);
    }

    if (description) {
      const p = document.createElement("p");
      p.className = "card-description";
      p.style.marginBottom = "0";
      p.textContent = description;
      body.appendChild(p);
    }

    card.appendChild(body);
  }

  return card;
}

/* --------------------------------------------------------------------------
   Lightbox (Gallery & Home Gallery Preview)
   -------------------------------------------------------------------------- */
let lastFocusedBeforeLightbox = null;

function openLightbox({ url, alt, title, description }) {
  const backdrop = document.getElementById("gallery-lightbox");
  const titleEl = document.getElementById("lightbox-title");
  const wrapEl = document.getElementById("lightbox-image-wrap");
  const captionEl = document.getElementById("lightbox-caption");
  const closeBtn = document.getElementById("lightbox-close-btn");

  if (!backdrop || !wrapEl) return;

  lastFocusedBeforeLightbox = document.activeElement;
  if (titleEl) titleEl.textContent = title || "Gallery Preview";
  if (captionEl) {
    captionEl.textContent = description || "";
    captionEl.classList.toggle("hidden", !description);
  }

  wrapEl.textContent = "";
  const img = createSafeImageElement({
    url,
    alt,
    draggableFalse: true
  });
  if (img) {
    wrapEl.appendChild(img);
  }

  backdrop.classList.add("open");
  backdrop.setAttribute("aria-hidden", "false");
  if (closeBtn) closeBtn.focus();
}

function closeLightbox() {
  const backdrop = document.getElementById("gallery-lightbox");
  const wrapEl = document.getElementById("lightbox-image-wrap");
  if (!backdrop) return;

  backdrop.classList.remove("open");
  backdrop.setAttribute("aria-hidden", "true");
  if (wrapEl) wrapEl.textContent = "";
  if (lastFocusedBeforeLightbox instanceof HTMLElement) {
    lastFocusedBeforeLightbox.focus();
  }
}

function initLightbox() {
  const backdrop = document.getElementById("gallery-lightbox");
  const closeBtn = document.getElementById("lightbox-close-btn");
  if (!backdrop) return;

  if (closeBtn) {
    closeBtn.addEventListener("click", closeLightbox);
  }

  backdrop.addEventListener("click", (event) => {
    if (event.target === backdrop) {
      closeLightbox();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && backdrop.classList.contains("open")) {
      closeLightbox();
    }
  });
}

/* --------------------------------------------------------------------------
   Page Renderers
   -------------------------------------------------------------------------- */
function renderCategoryFilters(containerId, type, activeValue, onChange) {
  const container = document.getElementById(containerId);
  if (!container) return;

  const relevant = state.categories.filter((c) => c.type === type);
  container.textContent = "";

  const allBtn = document.createElement("button");
  allBtn.type = "button";
  allBtn.className = `filter-tab ${activeValue === "all" ? "active" : ""}`;
  allBtn.textContent = "All";
  allBtn.addEventListener("click", () => onChange("all"));
  container.appendChild(allBtn);

  relevant.forEach((cat) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `filter-tab ${activeValue === cat.id ? "active" : ""}`;
    btn.textContent = sanitizeText(cat.name, 100);
    btn.addEventListener("click", () => onChange(cat.id));
    container.appendChild(btn);
  });
}

function renderHomePage() {
  const servicesTarget = document.getElementById("home-featured-services");
  if (servicesTarget) {
    servicesTarget.textContent = "";
    if (!state.loaded.services && !state.errors.services) {
      servicesTarget.appendChild(createDotGridLoader("Loading featured services..."));
    } else if (state.errors.services) {
      servicesTarget.appendChild(createEmptyState("Services temporarily unavailable", state.errors.services));
    } else {
      const featured = state.services.filter((s) => s.featured === true).slice(0, 6);
      if (featured.length === 0) {
        servicesTarget.appendChild(
          createEmptyState("No services available yet.", "Published repair services will appear here automatically.")
        );
      } else {
        const grid = document.createElement("div");
        grid.className = "cards-grid";
        featured.forEach((item) => grid.appendChild(buildServiceCard(item)));
        servicesTarget.appendChild(grid);
      }
    }
  }

  const productsTarget = document.getElementById("home-featured-products");
  if (productsTarget) {
    productsTarget.textContent = "";
    if (!state.loaded.products && !state.errors.products) {
      productsTarget.appendChild(createDotGridLoader("Loading featured products..."));
    } else if (state.errors.products) {
      productsTarget.appendChild(createEmptyState("Products temporarily unavailable", state.errors.products));
    } else {
      const featured = state.products.filter((p) => p.featured === true).slice(0, 6);
      if (featured.length === 0) {
        productsTarget.appendChild(
          createEmptyState("No products available yet.", "Published mobile accessories and products will appear here automatically.")
        );
      } else {
        const grid = document.createElement("div");
        grid.className = "cards-grid";
        featured.forEach((item) => grid.appendChild(buildProductCard(item)));
        productsTarget.appendChild(grid);
      }
    }
  }

  const galleryTarget = document.getElementById("home-gallery-preview");
  if (galleryTarget) {
    galleryTarget.textContent = "";
    if (!state.loaded.gallery && !state.errors.gallery) {
      galleryTarget.appendChild(createDotGridLoader("Loading gallery preview..."));
    } else if (state.errors.gallery) {
      galleryTarget.appendChild(createEmptyState("Gallery temporarily unavailable", state.errors.gallery));
    } else {
      const previewItems = state.gallery.slice(0, 6);
      if (previewItems.length === 0) {
        galleryTarget.appendChild(
          createEmptyState("No gallery images available yet.", "Shop photos and repair highlights will appear here automatically.")
        );
      } else {
        const grid = document.createElement("div");
        grid.className = "gallery-grid";
        previewItems.forEach((item) => grid.appendChild(buildGalleryCard(item)));
        galleryTarget.appendChild(grid);
      }
    }
  }
}

function renderServicesPage() {
  const listTarget = document.getElementById("services-list");
  if (!listTarget) return;

  renderCategoryFilters("services-category-filters", "service", state.filters.serviceCategory, (catId) => {
    state.filters.serviceCategory = catId;
    renderServicesPage();
  });

  listTarget.textContent = "";
  if (!state.loaded.services && !state.errors.services) {
    listTarget.appendChild(createDotGridLoader("Loading services..."));
    return;
  }

  if (state.errors.services) {
    listTarget.appendChild(createEmptyState("Unable to load services", state.errors.services));
    return;
  }

  const q = state.filters.serviceSearch.trim().toLowerCase();
  const filtered = state.services.filter((item) => {
    const matchesCat = state.filters.serviceCategory === "all" || item.categoryId === state.filters.serviceCategory;
    if (!matchesCat) return false;
    if (!q) return true;
    const haystack = `${item.name || ""} ${item.description || ""} ${item.categoryName || ""}`.toLowerCase();
    return haystack.includes(q);
  });

  if (state.services.length === 0) {
    listTarget.appendChild(
      createEmptyState("No services available yet.", "Repair services added from the dashboard will appear here in real time.")
    );
    return;
  }

  if (filtered.length === 0) {
    listTarget.appendChild(
      createEmptyState("No matching services found.", "Try clearing your search term or selecting another category.")
    );
    return;
  }

  const grid = document.createElement("div");
  grid.className = "cards-grid";
  filtered.forEach((item) => grid.appendChild(buildServiceCard(item)));
  listTarget.appendChild(grid);
}

function renderProductsPage() {
  const listTarget = document.getElementById("products-list");
  if (!listTarget) return;

  renderCategoryFilters("products-category-filters", "product", state.filters.productCategory, (catId) => {
    state.filters.productCategory = catId;
    renderProductsPage();
  });

  listTarget.textContent = "";
  if (!state.loaded.products && !state.errors.products) {
    listTarget.appendChild(createDotGridLoader("Loading products..."));
    return;
  }

  if (state.errors.products) {
    listTarget.appendChild(createEmptyState("Unable to load products", state.errors.products));
    return;
  }

  const q = state.filters.productSearch.trim().toLowerCase();
  const filtered = state.products.filter((item) => {
    const matchesCat = state.filters.productCategory === "all" || item.categoryId === state.filters.productCategory;
    if (!matchesCat) return false;
    if (!q) return true;
    const haystack = `${item.name || ""} ${item.description || ""} ${item.categoryName || ""}`.toLowerCase();
    return haystack.includes(q);
  });

  if (state.products.length === 0) {
    listTarget.appendChild(
      createEmptyState("No products available yet.", "Products and accessories added from the dashboard will appear here in real time.")
    );
    return;
  }

  if (filtered.length === 0) {
    listTarget.appendChild(
      createEmptyState("No matching products found.", "Try clearing your search term or selecting another category.")
    );
    return;
  }

  const grid = document.createElement("div");
  grid.className = "cards-grid";
  filtered.forEach((item) => grid.appendChild(buildProductCard(item)));
  listTarget.appendChild(grid);
}

function renderGalleryPage() {
  const listTarget = document.getElementById("gallery-list");
  if (!listTarget) return;

  renderCategoryFilters("gallery-category-filters", "gallery", state.filters.galleryCategory, (catId) => {
    state.filters.galleryCategory = catId;
    renderGalleryPage();
  });

  listTarget.textContent = "";
  if (!state.loaded.gallery && !state.errors.gallery) {
    listTarget.appendChild(createDotGridLoader("Loading gallery..."));
    return;
  }

  if (state.errors.gallery) {
    listTarget.appendChild(createEmptyState("Unable to load gallery", state.errors.gallery));
    return;
  }

  const filtered = state.gallery.filter((item) => {
    return state.filters.galleryCategory === "all" || item.categoryId === state.filters.galleryCategory;
  });

  if (state.gallery.length === 0) {
    listTarget.appendChild(
      createEmptyState("No gallery images available yet.", "Gallery entries published from the dashboard will appear here automatically.")
    );
    return;
  }

  if (filtered.length === 0) {
    listTarget.appendChild(
      createEmptyState("No images in this category.", "Select All to view all published gallery photos.")
    );
    return;
  }

  const grid = document.createElement("div");
  grid.className = "gallery-grid";
  filtered.forEach((item) => grid.appendChild(buildGalleryCard(item)));
  listTarget.appendChild(grid);
}

/* --------------------------------------------------------------------------
   Contact Page: Dynamic Select Options + Form Sanitization + Rate Limiting
   -------------------------------------------------------------------------- */
function populateContactOptions() {
  const select = document.getElementById("enquiry-item-selection");
  const typeSelect = document.getElementById("enquiry-type");
  if (!select || !typeSelect) return;

  const currentVal = select.value;
  const enquiryType = typeSelect.value;

  select.textContent = "";

  const defaultOpt = document.createElement("option");
  defaultOpt.value = "";
  defaultOpt.textContent = "Select an option (Optional)";
  select.appendChild(defaultOpt);

  if (enquiryType === "Service Enquiry" || enquiryType === "General Enquiry") {
    state.services.forEach((srv) => {
      const label = sanitizeText(srv.name || "", 150);
      if (!label) return;
      const opt = document.createElement("option");
      opt.value = `Service: ${label}`;
      opt.textContent = `Service: ${label}`;
      select.appendChild(opt);
    });
  }

  if (enquiryType === "Product Enquiry" || enquiryType === "General Enquiry") {
    state.products.forEach((prd) => {
      const label = sanitizeText(prd.name || "", 150);
      if (!label) return;
      const opt = document.createElement("option");
      opt.value = `Product: ${label}`;
      opt.textContent = `Product: ${label}`;
      select.appendChild(opt);
    });
  }

  const otherOpt = document.createElement("option");
  otherOpt.value = "Other";
  otherOpt.textContent = "Other";
  select.appendChild(otherOpt);

  if (Array.from(select.options).some((o) => o.value === currentVal)) {
    select.value = currentVal;
  }
}

function initContactPage() {
  const form = document.getElementById("contact-enquiry-form");
  const typeSelect = document.getElementById("enquiry-type");
  const whatsappDirectBtn = document.getElementById("contact-whatsapp-submit");
  const feedbackEl = document.getElementById("contact-form-feedback");
  if (!form) return;

  if (typeSelect) {
    typeSelect.addEventListener("change", populateContactOptions);
  }

  const showFeedback = (type, message) => {
    if (!feedbackEl) return;
    feedbackEl.className = `alert alert-${type}`;
    feedbackEl.textContent = message;
    feedbackEl.classList.remove("hidden");
  };

  const getValidatedPayload = () => {
    const honeypot = document.getElementById("enquiry-website");
    if (honeypot && honeypot.value.trim() !== "") {
      return { error: "Submission could not be processed." };
    }

    const firstName = sanitizeText(document.getElementById("enquiry-first-name")?.value || "", 80);
    const lastName = sanitizeText(document.getElementById("enquiry-last-name")?.value || "", 80);
    const mobileRaw = sanitizeText(document.getElementById("enquiry-mobile")?.value || "", 20);
    const email = sanitizeText(document.getElementById("enquiry-email")?.value || "", 150);
    const enquiryType = sanitizeText(document.getElementById("enquiry-type")?.value || "General Enquiry", 80);
    const itemSelection = sanitizeText(document.getElementById("enquiry-item-selection")?.value || "", 200);
    const message = sanitizeText(document.getElementById("enquiry-message")?.value || "", 2000);

    if (!firstName || !lastName) {
      return { error: "Please enter both your first name and last name." };
    }

    const mobileDigits = mobileRaw.replace(/\D/g, "");
    if (mobileDigits.length < 7 || mobileDigits.length > 15) {
      return { error: "Please enter a valid mobile number (7 to 15 digits)." };
    }

    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { error: "Please enter a valid email address or leave it blank." };
    }

    if (!message) {
      return { error: "Please enter your enquiry message." };
    }

    return {
      data: {
        firstName,
        lastName,
        mobile: mobileRaw,
        email,
        enquiryType,
        itemSelection,
        message
      }
    };
  };

  if (whatsappDirectBtn) {
    whatsappDirectBtn.addEventListener("click", () => {
      const result = getValidatedPayload();
      if (result.error) {
        showFeedback("danger", result.error);
        return;
      }

      const d = result.data;
      const waNumber = normalizeWhatsAppDigits(state.settings.whatsapp);
      const businessName = state.settings.businessName || DEFAULT_SITE_SETTINGS.businessName;
      const lines = [
        `Hello ${businessName},`,
        `Name: ${d.firstName} ${d.lastName}`,
        `Mobile: ${d.mobile}`
      ];
      if (d.email) lines.push(`Email: ${d.email}`);
      lines.push(`Enquiry Type: ${d.enquiryType}`);
      if (d.itemSelection) lines.push(`Selected Item: ${d.itemSelection}`);
      lines.push(`Message: ${d.message}`);

      window.open(`https://wa.me/${waNumber}?text=${encodeURIComponent(lines.join("\n"))}`, "_blank", "noopener,noreferrer");
    });
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (feedbackEl) feedbackEl.classList.add("hidden");

    // Client-side rate limiting (30 second cooldown between submissions)
    const lastSent = Number(sessionStorage.getItem("sai-enquiry-last-ts") || "0");
    const elapsedSec = Math.floor((Date.now() - lastSent) / 1000);
    if (lastSent > 0 && elapsedSec < 30) {
      showFeedback("warning", `Please wait ${30 - elapsedSec} seconds before submitting another enquiry.`);
      return;
    }

    const result = getValidatedPayload();
    if (result.error) {
      showFeedback("danger", result.error);
      return;
    }

    if (!isFirebaseConfigured() || !db) {
      showFeedback("danger", "Enquiry service is currently unavailable. Please contact us directly by phone or WhatsApp.");
      return;
    }

    const submitBtn = document.getElementById("enquiry-submit-btn");
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Submitting...";
    }

    try {
      await addDoc(collection(db, "enquiries"), {
        ...result.data,
        status: "new",
        createdAt: serverTimestamp()
      });

      sessionStorage.setItem("sai-enquiry-last-ts", String(Date.now()));
      form.reset();
      populateContactOptions();
      showFeedback("success", "Your enquiry has been saved. Our team will reach out to you shortly.");
    } catch (err) {
      console.error("Enquiry submission error:", err);
      showFeedback("danger", "Could not save your enquiry right now. Please try WhatsApp or call us directly.");
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = "Submit Enquiry";
      }
    }
  });
}

/* --------------------------------------------------------------------------
   Search Input Listeners
   -------------------------------------------------------------------------- */
function initSearchListeners() {
  const serviceSearch = document.getElementById("services-search-input");
  if (serviceSearch) {
    serviceSearch.addEventListener("input", (e) => {
      state.filters.serviceSearch = e.target.value || "";
      renderServicesPage();
    });
  }

  const productSearch = document.getElementById("products-search-input");
  if (productSearch) {
    productSearch.addEventListener("input", (e) => {
      state.filters.productSearch = e.target.value || "";
      renderProductsPage();
    });
  }
}

/* --------------------------------------------------------------------------
   Real-Time Firestore Subscriptions
   -------------------------------------------------------------------------- */
function renderActivePage() {
  const page = document.body.dataset.page || "";
  if (page === "home") renderHomePage();
  if (page === "services") renderServicesPage();
  if (page === "products") renderProductsPage();
  if (page === "gallery") renderGalleryPage();
  if (page === "contact") populateContactOptions();
}

function startRealtimeListeners() {
  if (!isFirebaseConfigured() || !db) {
    state.loaded = { settings: true, categories: true, services: true, products: true, gallery: true };
    const msg = "Database connection is not configured yet.";
    state.errors = { services: msg, products: msg, gallery: msg };
    applySiteSettingsToDOM();
    renderActivePage();
    return;
  }

  // 1. Public Site Settings
  const unsubSettings = onSnapshot(
    doc(db, "siteSettings", "public"),
    (snap) => {
      if (snap.exists()) {
        state.settings = { ...DEFAULT_SITE_SETTINGS, ...snap.data() };
      } else {
        state.settings = { ...DEFAULT_SITE_SETTINGS };
      }
      state.loaded.settings = true;
      applySiteSettingsToDOM();
    },
    (err) => {
      console.error("Site settings listener error:", err);
      state.loaded.settings = true;
      applySiteSettingsToDOM();
    }
  );
  state.unsubscribers.push(unsubSettings);

  // 2. Categories
  const unsubCategories = onSnapshot(
    collection(db, "categories"),
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      state.categories = sortRecords(items);
      state.loaded.categories = true;
      renderActivePage();
    },
    (err) => {
      console.error("Categories listener error:", err);
      state.loaded.categories = true;
      renderActivePage();
    }
  );
  state.unsubscribers.push(unsubCategories);

  // 3. Published Services
  const unsubServices = onSnapshot(
    query(collection(db, "services"), where("published", "==", true)),
    (snapshot) => {
      state.services = sortRecords(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
      state.errors.services = "";
      state.loaded.services = true;
      renderActivePage();
    },
    (err) => {
      console.error("Services listener error:", err);
      state.errors.services = "Unable to connect to services right now. Please try again later.";
      state.loaded.services = true;
      renderActivePage();
    }
  );
  state.unsubscribers.push(unsubServices);

  // 4. Published Products
  const unsubProducts = onSnapshot(
    query(collection(db, "products"), where("published", "==", true)),
    (snapshot) => {
      state.products = sortRecords(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
      state.errors.products = "";
      state.loaded.products = true;
      renderActivePage();
    },
    (err) => {
      console.error("Products listener error:", err);
      state.errors.products = "Unable to connect to products right now. Please try again later.";
      state.loaded.products = true;
      renderActivePage();
    }
  );
  state.unsubscribers.push(unsubProducts);

  // 5. Published Gallery
  const unsubGallery = onSnapshot(
    query(collection(db, "gallery"), where("published", "==", true)),
    (snapshot) => {
      state.gallery = sortRecords(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
      state.errors.gallery = "";
      state.loaded.gallery = true;
      renderActivePage();
    },
    (err) => {
      console.error("Gallery listener error:", err);
      state.errors.gallery = "Unable to connect to the gallery right now. Please try again later.";
      state.loaded.gallery = true;
      renderActivePage();
    }
  );
  state.unsubscribers.push(unsubGallery);
}

function cleanupListeners() {
  state.unsubscribers.forEach((unsub) => {
    try {
      if (typeof unsub === "function") unsub();
    } catch (err) {
      console.error("Error unsubscribing listener:", err);
    }
  });
  state.unsubscribers = [];
}

/* --------------------------------------------------------------------------
   Bootstrap
   -------------------------------------------------------------------------- */
document.addEventListener("DOMContentLoaded", () => {
  initGoogleAnalytics();
  initThemeToggle();
  initMobileNav();
  initLightbox();
  initSearchListeners();
  initContactPage();
  applySiteSettingsToDOM();
  renderActivePage();
  startRealtimeListeners();
});

window.addEventListener("pagehide", cleanupListeners);
