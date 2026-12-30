export function setupTabs(
  tabList: HTMLElement,
  onActivate: (tab: HTMLButtonElement) => void,
  beforeActivate?: (tab: HTMLButtonElement) => boolean,
): void {
  const tabs = Array.from(
    tabList.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
  );

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => {
      if (beforeActivate?.(tab) === false) return;
      for (const candidate of tabs) {
        const selected = candidate === tab;
        candidate.setAttribute('aria-selected', String(selected));
        candidate.tabIndex = selected ? 0 : -1;

        const panelId = candidate.getAttribute('aria-controls');
        const panel = panelId && document.getElementById(panelId);
        if (panel) panel.hidden = !selected;
      }

      onActivate(tab);
    });

    tab.addEventListener('keydown', (event) => {
      let nextIndex: number;
      switch (event.key) {
        case 'ArrowRight':
          nextIndex = (index + 1) % tabs.length;
          break;
        case 'ArrowLeft':
          nextIndex = (index - 1 + tabs.length) % tabs.length;
          break;
        case 'Home':
          nextIndex = 0;
          break;
        case 'End':
          nextIndex = tabs.length - 1;
          break;
        default:
          return;
      }

      event.preventDefault();
      tabs[nextIndex]?.focus();
    });
  });
}
