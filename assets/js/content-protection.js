/**
 * Public Website Content Deterrents (Public Pages Only)
 *
 * Important Security Note:
 * These measures are strictly client-side deterrents against casual copying.
 * Browser Developer Tools, page source, HTML, CSS, JavaScript, and network
 * requests cannot be completely hidden from website visitors.
 * Real security is enforced via Firebase Authentication and Firestore Security Rules.
 *
 * This script must NEVER be loaded on the /admin/ Panel.
 */
(function initPublicContentProtection() {
  if (!document.body || !document.body.classList.contains("public-site")) {
    return;
  }

  const isEditableTarget = (target) => {
    if (!(target instanceof Element)) return false;
    const tag = target.tagName;
    return (
      tag === "INPUT" ||
      tag === "TEXTAREA" ||
      tag === "SELECT" ||
      tag === "OPTION" ||
      target.isContentEditable
    );
  };

  // Disable browser default right-click context menu on the public website
  document.addEventListener("contextmenu", (event) => {
    event.preventDefault();
  });

  // Disable dragging of images and links with images on public pages
  document.addEventListener("dragstart", (event) => {
    const target = event.target;
    if (target instanceof HTMLImageElement || (target instanceof Element && target.closest("img"))) {
      event.preventDefault();
    }
  });

  // Prevent casual copy/cut outside interactive form fields
  document.addEventListener("copy", (event) => {
    if (!isEditableTarget(event.target)) {
      event.preventDefault();
    }
  });

  document.addEventListener("cut", (event) => {
    if (!isEditableTarget(event.target)) {
      event.preventDefault();
    }
  });

  // Prevent common DevTools / View Source / Save shortcuts where technically possible
  // without interfering with normal navigation (Tab, Enter, Space, Arrows) or forms.
  document.addEventListener("keydown", (event) => {
    const key = (event.key || "").toLowerCase();
    const ctrlOrCmd = event.ctrlKey || event.metaKey;

    // F12
    if (event.key === "F12") {
      event.preventDefault();
      return;
    }

    // Ctrl+Shift+I / J / C / K and Cmd+Option+I / J / C
    if ((event.ctrlKey && event.shiftKey || event.metaKey && event.altKey) &&
        (key === "i" || key === "j" || key === "c" || key === "k")) {
      event.preventDefault();
      return;
    }

    // View source (Ctrl+U / Cmd+U), Save page (Ctrl+S / Cmd+S), Print (Ctrl+P / Cmd+P)
    if (ctrlOrCmd && (key === "u" || key === "s" || key === "p")) {
      event.preventDefault();
      return;
    }

    // Prevent Ctrl+C / Ctrl+X outside editable fields
    if (ctrlOrCmd && (key === "c" || key === "x") && !isEditableTarget(event.target)) {
      event.preventDefault();
    }
  });
})();
