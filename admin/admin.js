/**
 * SAI Mobile Repairing - Private Admin Panel Controller
 * Requires Firebase Authentication + admins/{uid} allowlist authorization.
 * No credentials are stored in frontend code.
 */
import { DEFAULT_SITE_SETTINGS } from "../assets/js/firebase-config.js";
import {
  auth,
  db,
  isFirebaseConfigured,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  setPersistence,
  browserLocalPersistence,
  collection,
  doc,
  getDoc,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  serverTimestamp
} from "../assets/js/firebase.js";
import {
  parseSafeImageInput,
  resolveRecordImage,
  createSafeImageElement,
  sanitizeText,
  validateHttpsImageUrl
} from "../assets/js/image-parser.js";

const adminState = {
  user: null,
  activeSection: "dashboard",
  products: [],
  services: [],
  gallery: [],
  categories: [],
  enquiries: [],
  settings: { ...DEFAULT_SITE_SETTINGS },
  settingsDocExists: false,
  search: {
    products: "",
    services: "",
    gallery: ""
  },
  enquiryFilter: "all",
  unsubscribers: [],
  pendingAuthNotice: "",
  modalContext: null,
  confirmAction: null
};

/* --------------------------------------------------------------------------
   UI Helpers: Toast, Theme, Confirm Modal, Safe Table Builders
   -------------------------------------------------------------------------- */
function showToast(message, type = "success") {
  const container = document.getElementById("toast-container");
  if (!container) return;

  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  container.appendChild(toast);

  setTimeout(() => {
    toast.remove();
  }, 4000);
}

function initAdminTheme() {
  const saved = localStorage.getItem("sai-mobile-theme");
  document.documentElement.setAttribute("data-theme", saved === "dark" ? "dark" : "light");

  const btn = document.getElementById("admin-theme-toggle");
  if (btn) {
    btn.addEventListener("click", () => {
      const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
      const next = current === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      localStorage.setItem("sai-mobile-theme", next);
    });
  }
}

function initSidebarNavigation() {
  const sidebar = document.getElementById("admin-sidebar");
  const backdrop = document.getElementById("admin-sidebar-backdrop");
  const toggleBtn = document.getElementById("admin-sidebar-toggle");

  const closeSidebar = () => {
    if (sidebar) sidebar.classList.remove("open");
    if (backdrop) backdrop.classList.remove("open");
  };

  if (toggleBtn) {
    toggleBtn.addEventListener("click", () => {
      if (sidebar) sidebar.classList.toggle("open");
      if (backdrop) backdrop.classList.toggle("open");
    });
  }

  if (backdrop) {
    backdrop.addEventListener("click", closeSidebar);
  }

  document.querySelectorAll(".admin-nav-btn[data-section]").forEach((btn) => {
    btn.addEventListener("click", () => {
      switchSection(btn.dataset.section);
      closeSidebar();
    });
  });

  document.querySelectorAll("[data-quick-nav]").forEach((btn) => {
    btn.addEventListener("click", () => switchSection(btn.dataset.quickNav));
  });

  document.querySelectorAll("[data-quick-add]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const kind = btn.dataset.quickAdd;
      if (kind === "product") openItemModal("product", null);
      if (kind === "service") openItemModal("service", null);
      if (kind === "gallery") openItemModal("gallery", null);
    });
  });
}

function switchSection(sectionName) {
  adminState.activeSection = sectionName;

  document.querySelectorAll(".admin-nav-btn[data-section]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.section === sectionName);
  });

  document.querySelectorAll(".admin-section").forEach((sec) => {
    sec.classList.toggle("hidden", sec.id !== `section-${sectionName}`);
  });

  const titleMap = {
    dashboard: "Dashboard",
    products: "Products Management",
    services: "Services Management",
    gallery: "Gallery Management",
    categories: "Categories Management",
    settings: "Site Settings",
    enquiries: "Messages / Enquiries"
  };

  const titleEl = document.getElementById("admin-page-title");
  if (titleEl) {
    titleEl.textContent = titleMap[sectionName] || "Dashboard";
  }
}

function openConfirmModal({ title, message, confirmLabel = "Confirm", danger = true, onConfirm }) {
  const backdrop = document.getElementById("confirm-modal-backdrop");
  const titleEl = document.getElementById("confirm-modal-title");
  const msgEl = document.getElementById("confirm-modal-message");
  const okBtn = document.getElementById("confirm-modal-ok");
  if (!backdrop || !titleEl || !msgEl || !okBtn) return;

  titleEl.textContent = title;
  msgEl.textContent = message;
  okBtn.textContent = confirmLabel;
  okBtn.className = `btn ${danger ? "btn-danger" : "btn-primary"}`;
  adminState.confirmAction = onConfirm;

  backdrop.classList.add("open");
  backdrop.setAttribute("aria-hidden", "false");
}

function closeConfirmModal() {
  const backdrop = document.getElementById("confirm-modal-backdrop");
  if (!backdrop) return;
  backdrop.classList.remove("open");
  backdrop.setAttribute("aria-hidden", "true");
  adminState.confirmAction = null;
}

function initConfirmModal() {
  const closeBtn = document.getElementById("confirm-modal-close");
  const cancelBtn = document.getElementById("confirm-modal-cancel");
  const okBtn = document.getElementById("confirm-modal-ok");
  const backdrop = document.getElementById("confirm-modal-backdrop");

  if (closeBtn) closeBtn.addEventListener("click", closeConfirmModal);
  if (cancelBtn) cancelBtn.addEventListener("click", closeConfirmModal);
  if (backdrop) {
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeConfirmModal();
    });
  }
  if (okBtn) {
    okBtn.addEventListener("click", async () => {
      const fn = adminState.confirmAction;
      closeConfirmModal();
      if (typeof fn === "function") {
        await fn();
      }
    });
  }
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

function formatDate(timestamp) {
  if (!timestamp || typeof timestamp.toDate !== "function") return "-";
  return timestamp.toDate().toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

function createEmptyNotice(text) {
  const p = document.createElement("p");
  p.style.margin = "0";
  p.style.padding = "1.5rem 0";
  p.style.textAlign = "center";
  p.style.color = "var(--color-text-muted)";
  p.textContent = text;
  return p;
}

/* --------------------------------------------------------------------------
   Authentication & Admin UID Allowlist Verification
   -------------------------------------------------------------------------- */
function showAuthScreen(screenName, alertMessage = "", alertType = "danger") {
  const loadingEl = document.getElementById("admin-auth-loading");
  const loginEl = document.getElementById("admin-login-screen");
  const dashEl = document.getElementById("admin-dashboard-shell");
  const alertEl = document.getElementById("admin-login-alert");

  loadingEl.classList.toggle("hidden", screenName !== "loading");
  loginEl.classList.toggle("hidden", screenName !== "login");
  dashEl.classList.toggle("hidden", screenName !== "dashboard");

  if (alertEl) {
    if (alertMessage) {
      alertEl.className = `alert alert-${alertType}`;
      alertEl.textContent = alertMessage;
      alertEl.classList.remove("hidden");
    } else {
      alertEl.classList.add("hidden");
      alertEl.textContent = "";
    }
  }
}

async function verifyAdminAccess(user) {
  if (!user || !db) return false;
  try {
    const adminSnap = await getDoc(doc(db, "admins", user.uid));
    return adminSnap.exists() && adminSnap.data()?.active !== false;
  } catch (err) {
    console.error("Admin verification error:", err);
    return false;
  }
}

function initAuthFlow() {
  if (!isFirebaseConfigured() || !auth || !db) {
    showAuthScreen(
      "login",
      "Firebase is not configured. Update assets/js/firebase-config.js before signing in.",
      "warning"
    );
    return;
  }

  const loginForm = document.getElementById("admin-login-form");
  const loginBtn = document.getElementById("admin-login-btn");

  if (loginForm) {
    loginForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const email = sanitizeText(document.getElementById("admin-email")?.value || "", 150);
      const password = document.getElementById("admin-password")?.value || "";

      if (!email || !password) {
        showAuthScreen("login", "Please enter both email and password.", "danger");
        return;
      }

      if (loginBtn) {
        loginBtn.disabled = true;
        loginBtn.textContent = "Signing in...";
      }

      try {
        await setPersistence(auth, browserLocalPersistence);
        await signInWithEmailAndPassword(auth, email, password);
        document.getElementById("admin-password").value = "";
      } catch (err) {
        console.error("Admin login error:", err);
        let msg = "Sign in failed. Check your email and password.";
        if (err.code === "auth/too-many-requests") {
          msg = "Too many login attempts. Please wait a few minutes and try again.";
        } else if (err.code === "auth/network-request-failed") {
          msg = "Network error while signing in. Check your connection.";
        }
        showAuthScreen("login", msg, "danger");
      } finally {
        if (loginBtn) {
          loginBtn.disabled = false;
          loginBtn.textContent = "Sign In to Dashboard";
        }
      }
    });
  }

  const logoutNavBtn = document.getElementById("admin-logout-nav-btn");
  if (logoutNavBtn) {
    logoutNavBtn.addEventListener("click", () => {
      openConfirmModal({
        title: "Confirm Logout",
        message: "Are you sure you want to sign out of the Admin Panel?",
        confirmLabel: "Logout",
        danger: true,
        onConfirm: async () => {
          stopRealtimeListeners();
          await signOut(auth);
          showToast("Signed out successfully.");
        }
      });
    });
  }

  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      stopRealtimeListeners();
      adminState.user = null;
      const notice = adminState.pendingAuthNotice;
      adminState.pendingAuthNotice = "";
      showAuthScreen("login", notice, notice ? "danger" : "danger");
      return;
    }

    showAuthScreen("loading");
    const authorized = await verifyAdminAccess(user);
    if (!authorized) {
      adminState.pendingAuthNotice =
        `Access denied. Account (${user.email || user.uid}) is not authorized in Firestore admins/${user.uid}.`;
      await signOut(auth);
      return;
    }

    adminState.user = user;
    const emailPill = document.getElementById("admin-user-email");
    if (emailPill) {
      emailPill.textContent = user.email || "";
    }
    showAuthScreen("dashboard");
    startRealtimeListeners();
  });
}

/* --------------------------------------------------------------------------
   Real-Time Firestore Subscriptions
   -------------------------------------------------------------------------- */
function startRealtimeListeners() {
  stopRealtimeListeners();
  if (!db) return;

  adminState.unsubscribers.push(
    onSnapshot(
      collection(db, "products"),
      (snap) => {
        adminState.products = sortRecords(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        renderDashboardStats();
        renderProductsTable();
      },
      (err) => {
        console.error("Products snapshot error:", err);
        showToast("Unable to load products. Check permissions.", "danger");
      }
    )
  );

  adminState.unsubscribers.push(
    onSnapshot(
      collection(db, "services"),
      (snap) => {
        adminState.services = sortRecords(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        renderDashboardStats();
        renderServicesTable();
      },
      (err) => {
        console.error("Services snapshot error:", err);
        showToast("Unable to load services. Check permissions.", "danger");
      }
    )
  );

  adminState.unsubscribers.push(
    onSnapshot(
      collection(db, "gallery"),
      (snap) => {
        adminState.gallery = sortRecords(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        renderDashboardStats();
        renderGalleryTable();
      },
      (err) => {
        console.error("Gallery snapshot error:", err);
        showToast("Unable to load gallery. Check permissions.", "danger");
      }
    )
  );

  adminState.unsubscribers.push(
    onSnapshot(
      collection(db, "categories"),
      (snap) => {
        adminState.categories = sortRecords(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        renderCategoriesTable();
      },
      (err) => {
        console.error("Categories snapshot error:", err);
        showToast("Unable to load categories.", "danger");
      }
    )
  );

  adminState.unsubscribers.push(
    onSnapshot(
      doc(db, "siteSettings", "public"),
      (snap) => {
        adminState.settingsDocExists = snap.exists();
        adminState.settings = snap.exists()
          ? { ...DEFAULT_SITE_SETTINGS, ...snap.data() }
          : { ...DEFAULT_SITE_SETTINGS };
        populateSettingsForm();
      },
      (err) => {
        console.error("Settings snapshot error:", err);
        showToast("Unable to load site settings.", "danger");
      }
    )
  );

  adminState.unsubscribers.push(
    onSnapshot(
      collection(db, "enquiries"),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        list.sort((a, b) => {
          const ta = a.createdAt && typeof a.createdAt.toMillis === "function" ? a.createdAt.toMillis() : 0;
          const tb = b.createdAt && typeof b.createdAt.toMillis === "function" ? b.createdAt.toMillis() : 0;
          return tb - ta;
        });
        adminState.enquiries = list;
        renderDashboardStats();
        renderEnquiriesTable();
      },
      (err) => {
        console.error("Enquiries snapshot error:", err);
        showToast("Unable to load enquiries.", "danger");
      }
    )
  );
}

function stopRealtimeListeners() {
  adminState.unsubscribers.forEach((u) => {
    try {
      if (typeof u === "function") u();
    } catch (err) {
      console.error("Unsubscribe error:", err);
    }
  });
  adminState.unsubscribers = [];
}

/* --------------------------------------------------------------------------
   Dashboard Stats
   -------------------------------------------------------------------------- */
function renderDashboardStats() {
  const setStat = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = String(val);
  };

  setStat("stat-total-products", adminState.products.length);
  setStat("stat-published-products", adminState.products.filter((p) => p.published === true).length);
  setStat("stat-total-services", adminState.services.length);
  setStat("stat-published-services", adminState.services.filter((s) => s.published === true).length);
  setStat("stat-total-gallery", adminState.gallery.length);
  setStat("stat-total-enquiries", adminState.enquiries.length);
}

/* --------------------------------------------------------------------------
   Table Renderers (Products, Services, Gallery, Categories, Enquiries)
   -------------------------------------------------------------------------- */
function buildThumbCell(record) {
  const td = document.createElement("td");
  const resolved = resolveRecordImage(record, "Preview");
  if (resolved.valid && resolved.url) {
    const img = createSafeImageElement({
      url: resolved.url,
      alt: resolved.alt,
      className: "table-thumb",
      draggableFalse: false
    });
    if (img) {
      td.appendChild(img);
      return td;
    }
  }
  const placeholder = document.createElement("span");
  placeholder.style.fontSize = "0.78rem";
  placeholder.style.color = "var(--color-text-muted)";
  placeholder.textContent = "None";
  td.appendChild(placeholder);
  return td;
}

function buildStatusToggleButton(isPublished, onToggle) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `btn btn-sm ${isPublished ? "btn-secondary" : "btn-primary"}`;
  btn.textContent = isPublished ? "Unpublish" : "Publish";
  btn.addEventListener("click", onToggle);
  return btn;
}

function renderProductsTable() {
  const wrap = document.getElementById("admin-products-table-wrap");
  if (!wrap) return;
  wrap.textContent = "";

  const q = adminState.search.products.trim().toLowerCase();
  const filtered = adminState.products.filter((p) => {
    if (!q) return true;
    return `${p.name || ""} ${p.categoryName || ""} ${p.price || ""}`.toLowerCase().includes(q);
  });

  if (filtered.length === 0) {
    wrap.appendChild(createEmptyNotice("No products found. Click Add Product to create your first entry."));
    return;
  }

  const table = document.createElement("table");
  table.className = "admin-table";
  table.innerHTML = `
    <thead>
      <tr>
        <th>Image</th>
        <th>Name</th>
        <th>Category</th>
        <th>Price</th>
        <th>Availability</th>
        <th>Status</th>
        <th>Order</th>
        <th>Actions</th>
      </tr>
    </thead>
  `;

  const tbody = document.createElement("tbody");
  filtered.forEach((item) => {
    const tr = document.createElement("tr");
    tr.appendChild(buildThumbCell(item));

    const nameTd = document.createElement("td");
    const strong = document.createElement("strong");
    strong.textContent = item.name || "(Untitled Product)";
    nameTd.appendChild(strong);
    if (item.featured) {
      const feat = document.createElement("span");
      feat.className = "status-badge status-badge-primary";
      feat.style.marginLeft = "0.45rem";
      feat.textContent = "Featured";
      nameTd.appendChild(feat);
    }
    tr.appendChild(nameTd);

    const catTd = document.createElement("td");
    catTd.textContent = item.categoryName || "-";
    tr.appendChild(catTd);

    const priceTd = document.createElement("td");
    priceTd.textContent = item.price || "-";
    tr.appendChild(priceTd);

    const availTd = document.createElement("td");
    const availBadge = document.createElement("span");
    availBadge.className = `status-badge ${item.available !== false ? "status-badge-success" : "status-badge-danger"}`;
    availBadge.textContent = item.available !== false ? "Available" : "Unavailable";
    availTd.appendChild(availBadge);
    tr.appendChild(availTd);

    const pubTd = document.createElement("td");
    const pubBadge = document.createElement("span");
    pubBadge.className = `status-badge ${item.published ? "status-badge-success" : "status-badge-muted"}`;
    pubBadge.textContent = item.published ? "Published" : "Draft";
    pubTd.appendChild(pubBadge);
    tr.appendChild(pubTd);

    const orderTd = document.createElement("td");
    orderTd.textContent = String(typeof item.displayOrder === "number" ? item.displayOrder : 0);
    tr.appendChild(orderTd);

    const actTd = document.createElement("td");
    const actWrap = document.createElement("div");
    actWrap.className = "table-actions";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "btn btn-secondary btn-sm";
    editBtn.textContent = "Edit";
    editBtn.addEventListener("click", () => openItemModal("product", item));

    const toggleBtn = buildStatusToggleButton(Boolean(item.published), async () => {
      try {
        await updateDoc(doc(db, "products", item.id), {
          published: !item.published,
          updatedAt: serverTimestamp()
        });
        showToast(item.published ? "Product unpublished." : "Product published.");
      } catch (err) {
        console.error(err);
        showToast("Failed to update product status.", "danger");
      }
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn btn-danger btn-sm";
    delBtn.textContent = "Delete";
    delBtn.addEventListener("click", () => {
      openConfirmModal({
        title: "Delete Product",
        message: `Delete "${item.name || "this product"}" permanently?`,
        confirmLabel: "Delete",
        danger: true,
        onConfirm: async () => {
          try {
            await deleteDoc(doc(db, "products", item.id));
            showToast("Product deleted.");
          } catch (err) {
            console.error(err);
            showToast("Failed to delete product.", "danger");
          }
        }
      });
    });

    actWrap.append(editBtn, toggleBtn, delBtn);
    actTd.appendChild(actWrap);
    tr.appendChild(actTd);
    tbody.appendChild(tr);
  });

  table.appendChild(tbody);
  wrap.appendChild(table);
}

function renderServicesTable() {
  const wrap = document.getElementById("admin-services-table-wrap");
  if (!wrap) return;
  wrap.textContent = "";

  const q = adminState.search.services.trim().toLowerCase();
  const filtered = adminState.services.filter((s) => {
    if (!q) return true;
    return `${s.name || ""} ${s.categoryName || ""} ${s.price || ""}`.toLowerCase().includes(q);
  });

  if (filtered.length === 0) {
    wrap.appendChild(createEmptyNotice("No services found. Click Add Service to create your first entry."));
    return;
  }

  const table = document.createElement("table");
  table.className = "admin-table";
  table.innerHTML = `
    <thead>
      <tr>
        <th>Image</th>
        <th>Service Name</th>
        <th>Category</th>
        <th>Price</th>
        <th>Status</th>
        <th>Order</th>
        <th>Actions</th>
      </tr>
    </thead>
  `;

  const tbody = document.createElement("tbody");
  filtered.forEach((item) => {
    const tr = document.createElement("tr");
    tr.appendChild(buildThumbCell(item));

    const nameTd = document.createElement("td");
    const strong = document.createElement("strong");
    strong.textContent = item.name || "(Untitled Service)";
    nameTd.appendChild(strong);
    if (item.featured) {
      const feat = document.createElement("span");
      feat.className = "status-badge status-badge-primary";
      feat.style.marginLeft = "0.45rem";
      feat.textContent = "Featured";
      nameTd.appendChild(feat);
    }
    tr.appendChild(nameTd);

    const catTd = document.createElement("td");
    catTd.textContent = item.categoryName || "-";
    tr.appendChild(catTd);

    const priceTd = document.createElement("td");
    priceTd.textContent = item.price || "-";
    tr.appendChild(priceTd);

    const pubTd = document.createElement("td");
    const pubBadge = document.createElement("span");
    pubBadge.className = `status-badge ${item.published ? "status-badge-success" : "status-badge-muted"}`;
    pubBadge.textContent = item.published ? "Published" : "Draft";
    pubTd.appendChild(pubBadge);
    tr.appendChild(pubTd);

    const orderTd = document.createElement("td");
    orderTd.textContent = String(typeof item.displayOrder === "number" ? item.displayOrder : 0);
    tr.appendChild(orderTd);

    const actTd = document.createElement("td");
    const actWrap = document.createElement("div");
    actWrap.className = "table-actions";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "btn btn-secondary btn-sm";
    editBtn.textContent = "Edit";
    editBtn.addEventListener("click", () => openItemModal("service", item));

    const toggleBtn = buildStatusToggleButton(Boolean(item.published), async () => {
      try {
        await updateDoc(doc(db, "services", item.id), {
          published: !item.published,
          updatedAt: serverTimestamp()
        });
        showToast(item.published ? "Service unpublished." : "Service published.");
      } catch (err) {
        console.error(err);
        showToast("Failed to update service status.", "danger");
      }
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn btn-danger btn-sm";
    delBtn.textContent = "Delete";
    delBtn.addEventListener("click", () => {
      openConfirmModal({
        title: "Delete Service",
        message: `Delete "${item.name || "this service"}" permanently?`,
        confirmLabel: "Delete",
        danger: true,
        onConfirm: async () => {
          try {
            await deleteDoc(doc(db, "services", item.id));
            showToast("Service deleted.");
          } catch (err) {
            console.error(err);
            showToast("Failed to delete service.", "danger");
          }
        }
      });
    });

    actWrap.append(editBtn, toggleBtn, delBtn);
    actTd.appendChild(actWrap);
    tr.appendChild(actTd);
    tbody.appendChild(tr);
  });

  table.appendChild(tbody);
  wrap.appendChild(table);
}

function renderGalleryTable() {
  const wrap = document.getElementById("admin-gallery-table-wrap");
  if (!wrap) return;
  wrap.textContent = "";

  const q = adminState.search.gallery.trim().toLowerCase();
  const filtered = adminState.gallery.filter((g) => {
    if (!q) return true;
    return `${g.title || ""} ${g.categoryName || ""} ${g.description || ""}`.toLowerCase().includes(q);
  });

  if (filtered.length === 0) {
    wrap.appendChild(createEmptyNotice("No gallery entries found. Click Add Gallery Entry to add one."));
    return;
  }

  const table = document.createElement("table");
  table.className = "admin-table";
  table.innerHTML = `
    <thead>
      <tr>
        <th>Image</th>
        <th>Title</th>
        <th>Category</th>
        <th>Status</th>
        <th>Order</th>
        <th>Actions</th>
      </tr>
    </thead>
  `;

  const tbody = document.createElement("tbody");
  filtered.forEach((item) => {
    const tr = document.createElement("tr");
    tr.appendChild(buildThumbCell(item));

    const titleTd = document.createElement("td");
    const strong = document.createElement("strong");
    strong.textContent = item.title || "(Untitled Gallery Entry)";
    titleTd.appendChild(strong);
    tr.appendChild(titleTd);

    const catTd = document.createElement("td");
    catTd.textContent = item.categoryName || "-";
    tr.appendChild(catTd);

    const pubTd = document.createElement("td");
    const pubBadge = document.createElement("span");
    pubBadge.className = `status-badge ${item.published ? "status-badge-success" : "status-badge-muted"}`;
    pubBadge.textContent = item.published ? "Published" : "Draft";
    pubTd.appendChild(pubBadge);
    tr.appendChild(pubTd);

    const orderTd = document.createElement("td");
    orderTd.textContent = String(typeof item.displayOrder === "number" ? item.displayOrder : 0);
    tr.appendChild(orderTd);

    const actTd = document.createElement("td");
    const actWrap = document.createElement("div");
    actWrap.className = "table-actions";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "btn btn-secondary btn-sm";
    editBtn.textContent = "Edit";
    editBtn.addEventListener("click", () => openItemModal("gallery", item));

    const toggleBtn = buildStatusToggleButton(Boolean(item.published), async () => {
      try {
        await updateDoc(doc(db, "gallery", item.id), {
          published: !item.published,
          updatedAt: serverTimestamp()
        });
        showToast(item.published ? "Gallery entry unpublished." : "Gallery entry published.");
      } catch (err) {
        console.error(err);
        showToast("Failed to update gallery status.", "danger");
      }
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn btn-danger btn-sm";
    delBtn.textContent = "Delete";
    delBtn.addEventListener("click", () => {
      openConfirmModal({
        title: "Delete Gallery Entry",
        message: `Delete "${item.title || "this gallery entry"}" permanently?`,
        confirmLabel: "Delete",
        danger: true,
        onConfirm: async () => {
          try {
            await deleteDoc(doc(db, "gallery", item.id));
            showToast("Gallery entry deleted.");
          } catch (err) {
            console.error(err);
            showToast("Failed to delete gallery entry.", "danger");
          }
        }
      });
    });

    actWrap.append(editBtn, toggleBtn, delBtn);
    actTd.appendChild(actWrap);
    tr.appendChild(actTd);
    tbody.appendChild(tr);
  });

  table.appendChild(tbody);
  wrap.appendChild(table);
}

function renderCategoriesTable() {
  const wrap = document.getElementById("admin-categories-table-wrap");
  if (!wrap) return;
  wrap.textContent = "";

  if (adminState.categories.length === 0) {
    wrap.appendChild(createEmptyNotice("No categories yet. Click Add Category to organize items."));
    return;
  }

  const table = document.createElement("table");
  table.className = "admin-table";
  table.innerHTML = `
    <thead>
      <tr>
        <th>Category Name</th>
        <th>Type</th>
        <th>Items Assigned</th>
        <th>Order</th>
        <th>Actions</th>
      </tr>
    </thead>
  `;

  const tbody = document.createElement("tbody");
  adminState.categories.forEach((cat) => {
    const tr = document.createElement("tr");

    const nameTd = document.createElement("td");
    const strong = document.createElement("strong");
    strong.textContent = cat.name;
    nameTd.appendChild(strong);
    tr.appendChild(nameTd);

    const typeTd = document.createElement("td");
    const typeBadge = document.createElement("span");
    typeBadge.className = "card-category";
    typeBadge.textContent = cat.type;
    typeTd.appendChild(typeBadge);
    tr.appendChild(typeTd);

    const usageCount = countCategoryUsage(cat.id);
    const usageTd = document.createElement("td");
    usageTd.textContent = String(usageCount);
    tr.appendChild(usageTd);

    const orderTd = document.createElement("td");
    orderTd.textContent = String(typeof cat.displayOrder === "number" ? cat.displayOrder : 0);
    tr.appendChild(orderTd);

    const actTd = document.createElement("td");
    const actWrap = document.createElement("div");
    actWrap.className = "table-actions";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "btn btn-secondary btn-sm";
    editBtn.textContent = "Edit";
    editBtn.addEventListener("click", () => openItemModal("category", cat));

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn btn-danger btn-sm";
    delBtn.textContent = "Delete";
    delBtn.addEventListener("click", () => {
      if (usageCount > 0) {
        openConfirmModal({
          title: "Category In Use",
          message: `"${cat.name}" is currently assigned to ${usageCount} item(s). Deleting it will leave those items with their current text label until edited. Continue deleting?`,
          confirmLabel: "Delete Anyway",
          danger: true,
          onConfirm: async () => {
            await deleteCategoryRecord(cat.id);
          }
        });
      } else {
        openConfirmModal({
          title: "Delete Category",
          message: `Delete category "${cat.name}"?`,
          confirmLabel: "Delete",
          danger: true,
          onConfirm: async () => {
            await deleteCategoryRecord(cat.id);
          }
        });
      }
    });

    actWrap.append(editBtn, delBtn);
    actTd.appendChild(actWrap);
    tr.appendChild(actTd);
    tbody.appendChild(tr);
  });

  table.appendChild(tbody);
  wrap.appendChild(table);
}

function countCategoryUsage(categoryId) {
  return (
    adminState.products.filter((p) => p.categoryId === categoryId).length +
    adminState.services.filter((s) => s.categoryId === categoryId).length +
    adminState.gallery.filter((g) => g.categoryId === categoryId).length
  );
}

async function deleteCategoryRecord(catId) {
  try {
    await deleteDoc(doc(db, "categories", catId));
    showToast("Category deleted.");
  } catch (err) {
    console.error(err);
    showToast("Failed to delete category.", "danger");
  }
}

function renderEnquiriesTable() {
  const wrap = document.getElementById("admin-enquiries-table-wrap");
  if (!wrap) return;
  wrap.textContent = "";

  const filtered = adminState.enquiries.filter((e) => {
    return adminState.enquiryFilter === "all" || e.status === adminState.enquiryFilter;
  });

  if (filtered.length === 0) {
    wrap.appendChild(createEmptyNotice("No customer enquiries found in this view."));
    return;
  }

  const table = document.createElement("table");
  table.className = "admin-table";
  table.innerHTML = `
    <thead>
      <tr>
        <th>Date</th>
        <th>Customer</th>
        <th>Enquiry Details</th>
        <th>Message</th>
        <th>Status</th>
        <th>Actions</th>
      </tr>
    </thead>
  `;

  const tbody = document.createElement("tbody");
  filtered.forEach((enq) => {
    const tr = document.createElement("tr");

    const dateTd = document.createElement("td");
    dateTd.textContent = formatDate(enq.createdAt);
    tr.appendChild(dateTd);

    const custTd = document.createElement("td");
    const nameStrong = document.createElement("strong");
    nameStrong.textContent = `${enq.firstName || ""} ${enq.lastName || ""}`.trim() || "-";
    custTd.appendChild(nameStrong);
    const mobileLine = document.createElement("div");
    mobileLine.style.fontSize = "0.84rem";
    mobileLine.textContent = enq.mobile || "";
    custTd.appendChild(mobileLine);
    if (enq.email) {
      const emailLine = document.createElement("div");
      emailLine.style.fontSize = "0.82rem";
      emailLine.style.color = "var(--color-text-muted)";
      emailLine.textContent = enq.email;
      custTd.appendChild(emailLine);
    }
    tr.appendChild(custTd);

    const typeTd = document.createElement("td");
    const typeSpan = document.createElement("div");
    typeSpan.textContent = enq.enquiryType || "General Enquiry";
    typeTd.appendChild(typeSpan);
    if (enq.itemSelection) {
      const itemSpan = document.createElement("div");
      itemSpan.style.fontSize = "0.82rem";
      itemSpan.style.color = "var(--color-text-muted)";
      itemSpan.textContent = enq.itemSelection;
      typeTd.appendChild(itemSpan);
    }
    tr.appendChild(typeTd);

    const msgTd = document.createElement("td");
    msgTd.style.maxWidth = "280px";
    msgTd.style.wordBreak = "break-word";
    msgTd.textContent = enq.message || "";
    tr.appendChild(msgTd);

    const statusTd = document.createElement("td");
    const statusSel = document.createElement("select");
    statusSel.className = "form-control";
    statusSel.style.minWidth = "130px";
    ["new", "contacted", "resolved"].forEach((st) => {
      const opt = document.createElement("option");
      opt.value = st;
      opt.textContent = st.charAt(0).toUpperCase() + st.slice(1);
      statusSel.appendChild(opt);
    });
    statusSel.value = ["new", "contacted", "resolved"].includes(enq.status) ? enq.status : "new";
    statusSel.addEventListener("change", async () => {
      try {
        await updateDoc(doc(db, "enquiries", enq.id), { status: statusSel.value });
        showToast("Enquiry status updated.");
      } catch (err) {
        console.error(err);
        showToast("Failed to update enquiry status.", "danger");
      }
    });
    statusTd.appendChild(statusSel);
    tr.appendChild(statusTd);

    const actTd = document.createElement("td");
    const actWrap = document.createElement("div");
    actWrap.className = "table-actions";

    const phoneDigits = String(enq.mobile || "").replace(/\D/g, "");
    if (phoneDigits.length >= 7) {
      const waDigits = phoneDigits.length === 10 ? `91${phoneDigits}` : phoneDigits;
      const waBtn = document.createElement("a");
      waBtn.className = "btn btn-whatsapp btn-sm";
      waBtn.target = "_blank";
      waBtn.rel = "noopener noreferrer";
      waBtn.textContent = "WhatsApp";
      const replyText = `Hello ${enq.firstName || ""}, thank you for contacting SAI Mobile Repairing regarding your enquiry.`;
      waBtn.href = `https://wa.me/${waDigits}?text=${encodeURIComponent(replyText)}`;
      actWrap.appendChild(waBtn);
    }

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn btn-danger btn-sm";
    delBtn.textContent = "Delete";
    delBtn.addEventListener("click", () => {
      openConfirmModal({
        title: "Delete Enquiry",
        message: "Delete this customer enquiry permanently?",
        confirmLabel: "Delete",
        danger: true,
        onConfirm: async () => {
          try {
            await deleteDoc(doc(db, "enquiries", enq.id));
            showToast("Enquiry deleted.");
          } catch (err) {
            console.error(err);
            showToast("Failed to delete enquiry.", "danger");
          }
        }
      });
    });

    actWrap.appendChild(delBtn);
    actTd.appendChild(actWrap);
    tr.appendChild(actTd);
    tbody.appendChild(tr);
  });

  table.appendChild(tbody);
  wrap.appendChild(table);
}

/* --------------------------------------------------------------------------
   Add / Edit Item Modal (Products, Services, Gallery, Categories)
   -------------------------------------------------------------------------- */
function createFormField(labelText, inputEl, fullWidth = false) {
  const group = document.createElement("div");
  group.className = `form-group ${fullWidth ? "form-group-full" : ""}`;
  const label = document.createElement("label");
  label.className = "form-label";
  label.textContent = labelText;
  if (inputEl.id) label.setAttribute("for", inputEl.id);
  group.appendChild(label);
  group.appendChild(inputEl);
  return group;
}

function buildCategorySelect(type, selectedId) {
  const select = document.createElement("select");
  select.id = "modal-category-id";
  select.className = "form-control";

  const noneOpt = document.createElement("option");
  noneOpt.value = "";
  noneOpt.textContent = "None (Optional)";
  select.appendChild(noneOpt);

  adminState.categories
    .filter((c) => c.type === type)
    .forEach((cat) => {
      const opt = document.createElement("option");
      opt.value = cat.id;
      opt.textContent = cat.name;
      select.appendChild(opt);
    });

  if (selectedId && Array.from(select.options).some((o) => o.value === selectedId)) {
    select.value = selectedId;
  }
  return select;
}

function attachLiveImagePreview(inputEl, previewBoxEl, errorEl) {
  const refresh = () => {
    previewBoxEl.textContent = "";
    errorEl.classList.add("hidden");
    errorEl.textContent = "";

    const raw = inputEl.value.trim();
    if (!raw) {
      const hint = document.createElement("span");
      hint.style.fontSize = "0.85rem";
      hint.style.color = "var(--color-text-muted)";
      hint.textContent = "Live image preview will appear here (optional).";
      previewBoxEl.appendChild(hint);
      return;
    }

    const parsed = parseSafeImageInput(raw, "Preview");
    if (!parsed.valid) {
      errorEl.textContent = parsed.error;
      errorEl.classList.remove("hidden");
      const errNote = document.createElement("span");
      errNote.style.fontSize = "0.85rem";
      errNote.style.color = "var(--color-danger)";
      errNote.textContent = "Invalid or unsafe image embed.";
      previewBoxEl.appendChild(errNote);
      return;
    }

    const img = createSafeImageElement({
      url: parsed.url,
      alt: parsed.alt,
      draggableFalse: false,
      onErrorFallback: () => {
        previewBoxEl.textContent = "";
        const fail = document.createElement("span");
        fail.style.fontSize = "0.85rem";
        fail.style.color = "var(--color-warning)";
        fail.textContent = "Image URL is valid HTTPS, but the remote image failed to load.";
        previewBoxEl.appendChild(fail);
      }
    });
    if (img) {
      previewBoxEl.appendChild(img);
    }
  };

  inputEl.addEventListener("input", refresh);
  refresh();
}

function openItemModal(kind, existingRecord) {
  const backdrop = document.getElementById("item-modal-backdrop");
  const titleEl = document.getElementById("item-modal-title");
  const bodyEl = document.getElementById("item-modal-body");
  if (!backdrop || !titleEl || !bodyEl) return;

  adminState.modalContext = { kind, existingRecord };
  bodyEl.textContent = "";

  const isEdit = Boolean(existingRecord);
  const labels = {
    product: isEdit ? "Edit Product" : "Add Product",
    service: isEdit ? "Edit Service" : "Add Service",
    gallery: isEdit ? "Edit Gallery Entry" : "Add Gallery Entry",
    category: isEdit ? "Edit Category" : "Add Category"
  };
  titleEl.textContent = labels[kind] || "Item";

  if (kind === "category") {
    const grid = document.createElement("div");
    grid.className = "form-grid";

    const nameInput = document.createElement("input");
    nameInput.id = "modal-cat-name";
    nameInput.className = "form-control";
    nameInput.type = "text";
    nameInput.maxLength = 100;
    nameInput.required = true;
    nameInput.value = existingRecord?.name || "";
    grid.appendChild(createFormField("Category Name", nameInput, true));

    const typeSelect = document.createElement("select");
    typeSelect.id = "modal-cat-type";
    typeSelect.className = "form-control";
    [
      { value: "product", text: "Product" },
      { value: "service", text: "Service" },
      { value: "gallery", text: "Gallery" }
    ].forEach((optData) => {
      const opt = document.createElement("option");
      opt.value = optData.value;
      opt.textContent = optData.text;
      typeSelect.appendChild(opt);
    });
    typeSelect.value = existingRecord?.type || "product";
    grid.appendChild(createFormField("Category Type", typeSelect));

    const orderInput = document.createElement("input");
    orderInput.id = "modal-display-order";
    orderInput.className = "form-control";
    orderInput.type = "number";
    orderInput.value = String(typeof existingRecord?.displayOrder === "number" ? existingRecord.displayOrder : 0);
    grid.appendChild(createFormField("Display Order", orderInput));

    bodyEl.appendChild(grid);
  } else {
    const grid = document.createElement("div");
    grid.className = "form-grid";

    const nameLabel = kind === "gallery" ? "Image Title (Optional)" : `${kind === "product" ? "Product" : "Service"} Name (Optional)`;
    const nameInput = document.createElement("input");
    nameInput.id = "modal-title-name";
    nameInput.className = "form-control";
    nameInput.type = "text";
    nameInput.maxLength = 200;
    nameInput.value = kind === "gallery" ? (existingRecord?.title || "") : (existingRecord?.name || "");
    grid.appendChild(createFormField(nameLabel, nameInput));

    const catSelect = buildCategorySelect(kind, existingRecord?.categoryId || "");
    grid.appendChild(createFormField("Category (Optional)", catSelect));

    if (kind === "product" || kind === "service") {
      const priceInput = document.createElement("input");
      priceInput.id = "modal-price";
      priceInput.className = "form-control";
      priceInput.type = "text";
      priceInput.maxLength = 100;
      priceInput.placeholder = "e.g. Rs. 499";
      priceInput.value = existingRecord?.price || "";
      grid.appendChild(createFormField("Price (Optional)", priceInput));
    }

    const orderInput = document.createElement("input");
    orderInput.id = "modal-display-order";
    orderInput.className = "form-control";
    orderInput.type = "number";
    orderInput.value = String(typeof existingRecord?.displayOrder === "number" ? existingRecord.displayOrder : 0);
    grid.appendChild(createFormField("Display Order", orderInput));

    const descInput = document.createElement("textarea");
    descInput.id = "modal-description";
    descInput.className = "form-control";
    descInput.maxLength = 2000;
    descInput.value = existingRecord?.description || "";
    grid.appendChild(createFormField("Description (Optional)", descInput, true));

    // Image input (URL / BBCode / HTML <img>) + Live Preview
    const imgInput = document.createElement("textarea");
    imgInput.id = "modal-image-input";
    imgInput.className = "form-control";
    imgInput.style.minHeight = "76px";
    imgInput.maxLength = 2500;
    imgInput.placeholder = "Paste IMGBB embed code (HTML full linked, BBCode full linked, or Direct link: https://i.ibb.co/...)";
    imgInput.value = existingRecord?.imageEmbed || existingRecord?.imageUrl || "";

    const imgGroup = createFormField("Image URL / BBCode / HTML Embed (Optional, HTTPS only)", imgInput, true);
    const imgError = document.createElement("div");
    imgError.id = "modal-image-error";
    imgError.className = "alert alert-danger hidden";
    imgError.style.marginTop = "0.5rem";
    imgError.style.marginBottom = "0";
    const previewBox = document.createElement("div");
    previewBox.className = "image-preview-box";
    imgGroup.appendChild(imgError);
    imgGroup.appendChild(previewBox);
    grid.appendChild(imgGroup);

    bodyEl.appendChild(grid);

    const checkRow = document.createElement("div");
    checkRow.className = "checkbox-row";
    checkRow.style.marginTop = "1rem";

    const createCheck = (id, text, checked) => {
      const lbl = document.createElement("label");
      lbl.className = "checkbox-label";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.id = id;
      cb.checked = checked;
      const span = document.createElement("span");
      span.textContent = text;
      lbl.append(cb, span);
      return lbl;
    };

    checkRow.appendChild(createCheck("modal-published", "Published on Public Site", existingRecord ? Boolean(existingRecord.published) : true));
    if (kind === "product" || kind === "service") {
      checkRow.appendChild(createCheck("modal-featured", "Mark as Featured", Boolean(existingRecord?.featured)));
    }
    if (kind === "product") {
      checkRow.appendChild(createCheck("modal-available", "Available in Stock", existingRecord ? existingRecord.available !== false : true));
    }
    bodyEl.appendChild(checkRow);

    attachLiveImagePreview(imgInput, previewBox, imgError);
  }

  backdrop.classList.add("open");
  backdrop.setAttribute("aria-hidden", "false");
}

function closeItemModal() {
  const backdrop = document.getElementById("item-modal-backdrop");
  if (!backdrop) return;
  backdrop.classList.remove("open");
  backdrop.setAttribute("aria-hidden", "true");
  adminState.modalContext = null;
}

function initItemModal() {
  const closeBtn = document.getElementById("item-modal-close");
  const cancelBtn = document.getElementById("item-modal-cancel");
  const backdrop = document.getElementById("item-modal-backdrop");
  const form = document.getElementById("item-modal-form");

  if (closeBtn) closeBtn.addEventListener("click", closeItemModal);
  if (cancelBtn) cancelBtn.addEventListener("click", closeItemModal);
  if (backdrop) {
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeItemModal();
    });
  }

  if (form) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!adminState.modalContext || !db) return;
      const { kind, existingRecord } = adminState.modalContext;
      const saveBtn = document.getElementById("item-modal-save");
      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.textContent = "Saving...";
      }

      try {
        if (kind === "category") {
          const name = sanitizeText(document.getElementById("modal-cat-name")?.value || "", 100);
          const type = document.getElementById("modal-cat-type")?.value || "product";
          const displayOrder = Number(document.getElementById("modal-display-order")?.value || 0) || 0;

          if (!name) {
            showToast("Category name is required.", "danger");
            return;
          }

          const duplicate = adminState.categories.find(
            (c) =>
              c.type === type &&
              c.name.trim().toLowerCase() === name.toLowerCase() &&
              c.id !== existingRecord?.id
          );
          if (duplicate) {
            showToast(`A ${type} category named "${name}" already exists.`, "warning");
            return;
          }

          const payload = {
            name,
            type,
            displayOrder,
            updatedAt: serverTimestamp()
          };

          if (existingRecord) {
            await updateDoc(doc(db, "categories", existingRecord.id), payload);
            showToast("Category updated.");
          } else {
            await addDoc(collection(db, "categories"), {
              ...payload,
              createdAt: serverTimestamp()
            });
            showToast("Category added.");
          }
          closeItemModal();
          return;
        }

        // Product / Service / Gallery (all user-facing fields optional!)
        const titleOrName = sanitizeText(document.getElementById("modal-title-name")?.value || "", 200);
        const description = sanitizeText(document.getElementById("modal-description")?.value || "", 2000);
        const categoryId = sanitizeText(document.getElementById("modal-category-id")?.value || "", 128);
        const categoryObj = adminState.categories.find((c) => c.id === categoryId);
        const categoryName = categoryObj ? sanitizeText(categoryObj.name, 120) : "";
        const displayOrder = Number(document.getElementById("modal-display-order")?.value || 0) || 0;
        const published = Boolean(document.getElementById("modal-published")?.checked);

        const rawImageInput = (document.getElementById("modal-image-input")?.value || "").trim();
        const parsedImg = parseSafeImageInput(rawImageInput, titleOrName || "SAI Mobile Repairing");
        if (!parsedImg.valid) {
          showToast(parsedImg.error || "Invalid image embed input.", "danger");
          return;
        }

        const basePayload = {
          description,
          imageUrl: parsedImg.url,
          imageEmbed: parsedImg.format === "bbcode" || parsedImg.format === "html" ? rawImageInput : "",
          categoryId,
          categoryName,
          displayOrder,
          published,
          updatedAt: serverTimestamp()
        };

        let collectionName = "products";
        if (kind === "product") {
          collectionName = "products";
          basePayload.name = titleOrName;
          basePayload.price = sanitizeText(document.getElementById("modal-price")?.value || "", 100);
          basePayload.featured = Boolean(document.getElementById("modal-featured")?.checked);
          basePayload.available = Boolean(document.getElementById("modal-available")?.checked);
        } else if (kind === "service") {
          collectionName = "services";
          basePayload.name = titleOrName;
          basePayload.price = sanitizeText(document.getElementById("modal-price")?.value || "", 100);
          basePayload.featured = Boolean(document.getElementById("modal-featured")?.checked);
        } else if (kind === "gallery") {
          collectionName = "gallery";
          basePayload.title = titleOrName;
        }

        if (existingRecord) {
          await updateDoc(doc(db, collectionName, existingRecord.id), basePayload);
          showToast("Entry updated.");
        } else {
          await addDoc(collection(db, collectionName), {
            ...basePayload,
            createdAt: serverTimestamp()
          });
          showToast("Entry added.");
        }
        closeItemModal();
      } catch (err) {
        console.error("Save modal error:", err);
        showToast("Could not save changes. Check permissions and input format.", "danger");
      } finally {
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.textContent = "Save";
        }
      }
    });
  }
}

/* --------------------------------------------------------------------------
   Site Settings Form
   -------------------------------------------------------------------------- */
function populateSettingsForm() {
  const s = adminState.settings;
  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val ?? "";
  };
  const setChk = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.checked = Boolean(val);
  };

  setVal("set-business-name", s.businessName);
  setVal("set-owner-name", s.ownerName);
  setVal("set-phone", s.phone);
  setVal("set-whatsapp", s.whatsapp);
  setVal("set-email", s.email);
  setVal("set-maps-url", s.mapsUrl);
  setVal("set-address", s.address);
  setVal("set-hours-morning", s.hoursMorning);
  setVal("set-hours-evening", s.hoursEvening);
  setVal("set-hours-days", s.hoursDays);
  setVal("set-logo-url", s.logoUrl);
  setVal("set-hero-title", s.heroTitle);
  setVal("set-hero-description", s.heroDescription);
  setVal("set-footer-text", s.footerText);

  setChk("set-show-services", s.showFeaturedServices !== false);
  setChk("set-show-products", s.showFeaturedProducts !== false);
  setChk("set-show-gallery", s.showGalleryPreview !== false);
  setChk("set-enquiry-enabled", s.enquiryFormEnabled !== false);
}

function initSettingsForm() {
  const form = document.getElementById("admin-settings-form");
  if (!form) return;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!db) return;

    const mapsUrlRaw = sanitizeText(document.getElementById("set-maps-url")?.value || "", 2000);
    const logoUrlRaw = sanitizeText(document.getElementById("set-logo-url")?.value || "", 2000);

    const mapsCheck = validateHttpsImageUrl(mapsUrlRaw);
    if (!mapsCheck.valid) {
      showToast("Google Maps URL must be a valid HTTPS URL.", "danger");
      return;
    }

    const logoCheck = validateHttpsImageUrl(logoUrlRaw);
    if (!logoCheck.valid) {
      showToast("Website Logo URL must be a valid HTTPS URL.", "danger");
      return;
    }

    const saveBtn = document.getElementById("save-settings-btn");
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.textContent = "Saving...";
    }

    const payload = {
      businessName: sanitizeText(document.getElementById("set-business-name")?.value || "", 150),
      ownerName: sanitizeText(document.getElementById("set-owner-name")?.value || "", 120),
      phone: sanitizeText(document.getElementById("set-phone")?.value || "", 40),
      whatsapp: sanitizeText(document.getElementById("set-whatsapp")?.value || "", 40),
      email: sanitizeText(document.getElementById("set-email")?.value || "", 150),
      mapsUrl: mapsCheck.url,
      address: sanitizeText(document.getElementById("set-address")?.value || "", 500),
      hoursMorning: sanitizeText(document.getElementById("set-hours-morning")?.value || "", 100),
      hoursEvening: sanitizeText(document.getElementById("set-hours-evening")?.value || "", 100),
      hoursDays: sanitizeText(document.getElementById("set-hours-days")?.value || "", 150),
      logoUrl: logoCheck.url,
      heroTitle: sanitizeText(document.getElementById("set-hero-title")?.value || "", 200),
      heroDescription: sanitizeText(document.getElementById("set-hero-description")?.value || "", 1000),
      footerText: sanitizeText(document.getElementById("set-footer-text")?.value || "", 500),
      showFeaturedServices: Boolean(document.getElementById("set-show-services")?.checked),
      showFeaturedProducts: Boolean(document.getElementById("set-show-products")?.checked),
      showGalleryPreview: Boolean(document.getElementById("set-show-gallery")?.checked),
      enquiryFormEnabled: Boolean(document.getElementById("set-enquiry-enabled")?.checked),
      updatedAt: serverTimestamp()
    };

    try {
      const ref = doc(db, "siteSettings", "public");
      if (adminState.settingsDocExists) {
        await updateDoc(ref, payload);
      } else {
        await setDoc(ref, {
          ...payload,
          createdAt: serverTimestamp()
        });
      }
      showToast("Site settings saved successfully.");
    } catch (err) {
      console.error("Save site settings error:", err);
      showToast("Failed to save site settings.", "danger");
    } finally {
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.textContent = "Save Site Settings";
      }
    }
  });
}

/* --------------------------------------------------------------------------
   Search, Filter, and Button Listeners
   -------------------------------------------------------------------------- */
function initToolbarActions() {
  document.getElementById("add-product-btn")?.addEventListener("click", () => openItemModal("product", null));
  document.getElementById("add-service-btn")?.addEventListener("click", () => openItemModal("service", null));
  document.getElementById("add-gallery-btn")?.addEventListener("click", () => openItemModal("gallery", null));
  document.getElementById("add-category-btn")?.addEventListener("click", () => openItemModal("category", null));

  document.getElementById("admin-products-search")?.addEventListener("input", (e) => {
    adminState.search.products = e.target.value || "";
    renderProductsTable();
  });
  document.getElementById("admin-services-search")?.addEventListener("input", (e) => {
    adminState.search.services = e.target.value || "";
    renderServicesTable();
  });
  document.getElementById("admin-gallery-search")?.addEventListener("input", (e) => {
    adminState.search.gallery = e.target.value || "";
    renderGalleryTable();
  });

  document.querySelectorAll("[data-enquiry-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      adminState.enquiryFilter = btn.dataset.enquiryFilter;
      document.querySelectorAll("[data-enquiry-filter]").forEach((b) => {
        b.classList.toggle("active", b === btn);
      });
      renderEnquiriesTable();
    });
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initAdminTheme();
  initSidebarNavigation();
  initConfirmModal();
  initItemModal();
  initSettingsForm();
  initToolbarActions();
  initAuthFlow();
});

window.addEventListener("pagehide", stopRealtimeListeners);
