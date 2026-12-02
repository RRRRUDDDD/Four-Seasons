export function createShortcutsModal() {
  const modalEl = document.getElementById("help-modal");
  const closeBtn = document.getElementById("help-close");
  const triggerBtn = document.getElementById("btn-help");

  if (!modalEl) {
    return { toggle() {}, isOpen: () => false };
  }

  function isOpen() {
    return modalEl.classList.contains("open");
  }

  function toggle(force) {
    const next = typeof force === "boolean" ? force : !isOpen();
    modalEl.classList.toggle("open", next);
    modalEl.setAttribute("aria-hidden", String(!next));
    triggerBtn?.classList.toggle("active", next);
  }

  closeBtn?.addEventListener("click", () => toggle(false));
  modalEl.addEventListener("click", (e) => {
    if (e.target === modalEl) toggle(false);
  });

  return { toggle, isOpen };
}
