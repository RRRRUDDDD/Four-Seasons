import { WISH_PRESETS } from "../config/appConfig.js";

export function createWishDialog({ onSubmit }) {
  const popEl = document.getElementById("wish-pop");
  const inputEl = document.getElementById("wish-input");
  const sendBtn = document.getElementById("wish-send");
  const presetsEl = popEl.querySelector(".wish-presets");
  const triggerBtn = document.getElementById("btn-lantern");

  if (presetsEl && presetsEl.children.length === 0) {
    for (const label of WISH_PRESETS) {
      const chip = document.createElement("button");
      chip.className = "wish-chip";
      chip.type = "button";
      chip.textContent = label;
      presetsEl.appendChild(chip);
    }
  }

  let openedAt = 0;

  function isOpen() {
    return popEl.classList.contains("open");
  }

  function toggle(force) {
    const next = typeof force === "boolean" ? force : !isOpen();
    popEl.classList.toggle("open", next);
    popEl.setAttribute("aria-hidden", String(!next));
    triggerBtn?.classList.toggle("active", next);
    if (next) {
      openedAt = performance.now();
      setTimeout(() => inputEl.focus(), 40);
    }
  }

  function submit(customText) {
    const text = (typeof customText === "string" ? customText : inputEl.value).trim();
    onSubmit(text);
    inputEl.value = "";
    toggle(false);
  }

  sendBtn.addEventListener("click", () => submit());
  inputEl.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Enter") submit();
    else if (e.key === "Escape") toggle(false);
  });

  popEl.querySelectorAll(".wish-chip").forEach((chip) => {
    chip.addEventListener("click", () => submit(chip.textContent));
  });

  document.addEventListener("click", (e) => {
    if (isOpen() && performance.now() - openedAt > 350 && !popEl.contains(e.target) && e.target !== triggerBtn) {
      toggle(false);
    }
  });

  return {
    toggle,
    isOpen,
    isInputFocused: () => document.activeElement === inputEl
  };
}
