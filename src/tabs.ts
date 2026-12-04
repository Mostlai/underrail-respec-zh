export const TABS = [
  ["stats", "属性与技能"],
  ["character", "角色"],
  ["feats", "专长与专精"],
  ["inventory", "背包"],
  ["faction", "阵营"],
  ["collections", "奇物与蓝图"],
  ["variables", "世界记录"],
  ["puzzles", "谜题"],
  ["advisor", "装备与构筑"],
  ["world", "地图与查找"],
  ["resources", "游戏数据"],
] as const;
export const tabsMarkup = `<nav class="editor-tabs" role="tablist" aria-label="存档内容" aria-orientation="vertical">${TABS.map(([id, name], i) => `<button type="button" role="tab" id="tab-${id}" aria-controls="${id}-panel" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}" data-tab="${id}">${name}</button>`).join("")}</nav>`;
export function initTabs() {
  const buttons = [
    ...document.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
  ];
  const select = (id: string, focus = false) => {
    for (const button of buttons) {
      const active = button.dataset.tab === id;
      button.setAttribute("aria-selected", String(active));
      button.tabIndex = active ? 0 : -1;
      if (active && focus) {
        button.focus();
        button.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
    }
    for (const panel of document.querySelectorAll<HTMLElement>(
      '[role="tabpanel"]',
    ))
      panel.hidden = panel.id !== `${id}-panel`;
  };
  buttons.forEach((b, i) => {
    b.addEventListener("click", () => select(b.dataset.tab!));
    b.addEventListener("keydown", (e) => {
      const target =
        e.key === "ArrowRight" || e.key === "ArrowDown"
          ? (i + 1) % buttons.length
          : e.key === "ArrowLeft" || e.key === "ArrowUp"
            ? (i + buttons.length - 1) % buttons.length
            : e.key === "Home"
              ? 0
              : e.key === "End"
                ? buttons.length - 1
                : -1;
      if (target >= 0) {
        e.preventDefault();
        select(buttons[target].dataset.tab!, true);
      }
    });
  });
  const orientation = window.matchMedia("(max-width: 760px)");
  const syncOrientation = () =>
    document
      .querySelector("[role=tablist]")!
      .setAttribute(
        "aria-orientation",
        orientation.matches ? "horizontal" : "vertical",
      );
  orientation.addEventListener("change", syncOrientation);
  syncOrientation();
  select("stats");
  return select;
}
