import { describe, expect, it } from 'vitest';
import { setupTabs } from './tabs';

type FakeElement = {
  id: string;
  hidden: boolean;
  tabIndex: number;
  attrs: Map<string, string>;
  listeners: Map<string, Array<(event: unknown) => void>>;
  focused: boolean;
  setAttribute(name: string, value: string): void;
  getAttribute(name: string): string | null;
  addEventListener(type: string, fn: (event: unknown) => void): void;
  focus(): void;
  click(): void;
  keydown(key: string): { defaultPrevented: boolean };
};

function makeEl(id: string): FakeElement {
  const attrs = new Map<string, string>();
  const listeners = new Map<string, Array<(event: unknown) => void>>();
  return {
    id,
    hidden: false,
    tabIndex: 0,
    attrs,
    listeners,
    focused: false,
    setAttribute(name, value) {
      attrs.set(name, value);
    },
    getAttribute(name) {
      return attrs.get(name) ?? null;
    },
    addEventListener(type, fn) {
      const list = listeners.get(type) ?? [];
      list.push(fn);
      listeners.set(type, list);
    },
    focus() {
      this.focused = true;
    },
    click() {
      for (const fn of listeners.get('click') ?? []) fn({});
    },
    keydown(key) {
      const event = {
        key,
        defaultPrevented: false,
        preventDefault() {
          this.defaultPrevented = true;
        },
      };
      for (const fn of listeners.get('keydown') ?? []) fn(event);
      return event;
    },
  };
}

describe('setupTabs', () => {
  it('supports beforeActivate cancellation, panel toggling, and roving keyboard navigation', () => {
    const panels = new Map<string, FakeElement>([
      ['p1', makeEl('p1')],
      ['p2', makeEl('p2')],
    ]);
    panels.get('p2')!.hidden = true;
    const t1 = makeEl('t1');
    t1.setAttribute('aria-controls', 'p1');
    t1.setAttribute('aria-selected', 'true');
    const t2 = makeEl('t2');
    t2.setAttribute('aria-controls', 'p2');
    t2.setAttribute('aria-selected', 'false');
    t2.tabIndex = -1;

    const prevDocument = globalThis.document;
    globalThis.document = {
      getElementById: (id: string) => panels.get(id) ?? null,
    } as unknown as Document;
    try {
      const activated: string[] = [];
      let allowSecond = false;
      const tabList = {
        querySelectorAll: () => [t1, t2],
      } as unknown as HTMLElement;
      setupTabs(
        tabList,
        (tab) => activated.push(tab.id),
        (tab) => (tab.id === 't2' ? allowSecond : true),
      );

      t2.click();
      expect(activated).toEqual([]);
      expect(panels.get('p1')!.hidden).toBe(false);
      expect(panels.get('p2')!.hidden).toBe(true);
      expect(t1.getAttribute('aria-selected')).toBe('true');

      allowSecond = true;
      t2.click();
      expect(activated).toEqual(['t2']);
      expect(panels.get('p1')!.hidden).toBe(true);
      expect(panels.get('p2')!.hidden).toBe(false);
      expect(t2.tabIndex).toBe(0);
      expect(t1.tabIndex).toBe(-1);

      expect(t2.keydown('ArrowRight').defaultPrevented).toBe(true);
      expect(t1.focused).toBe(true);
      t1.focused = false;
      t1.keydown('End');
      expect(t2.focused).toBe(true);
    } finally {
      globalThis.document = prevDocument;
    }
  });
});
