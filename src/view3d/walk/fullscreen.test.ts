import { afterEach, describe, expect, it } from 'vitest';
import { mountWalkFullscreen } from './fullscreen';

type Listener = (event: unknown) => void;

class FakeMedia {
  matches: boolean;
  private listeners = new Set<Listener>();
  constructor(matches: boolean) {
    this.matches = matches;
  }
  addEventListener(_type: string, fn: Listener) {
    this.listeners.add(fn);
  }
  removeEventListener(_type: string, fn: Listener) {
    this.listeners.delete(fn);
  }
  set(next: boolean) {
    this.matches = next;
    for (const fn of this.listeners) fn({});
  }
}

class FakeNode {
  tagName: string;
  type = '';
  className = '';
  title = '';
  innerHTML = '';
  textContent = '';
  isContentEditable = false;
  removed = false;
  attrs = new Map<string, string>();
  listeners = new Map<string, Array<{ fn: Listener; signal?: AbortSignal }>>();
  children: FakeNode[] = [];
  parentElement: FakeNode | null = null;
  liveAncestor: FakeNode | null = null;
  iconPath: FakeNode | null = null;
  labelSpan: FakeNode | null = null;
  perspective: FakeNode | null = null;
  canvas: FakeNode | null = null;
  requestFullscreen?: (opts?: unknown) => Promise<void>;

  constructor(tag: string) {
    this.tagName = tag.toUpperCase();
  }
  setAttribute(k: string, v: string) {
    this.attrs.set(k, v);
  }
  getAttribute(k: string) {
    return this.attrs.get(k) ?? null;
  }
  hasAttribute(k: string) {
    return this.attrs.has(k);
  }
  toggleAttribute(k: string, force?: boolean) {
    const on = force ?? !this.attrs.has(k);
    if (on) this.attrs.set(k, '');
    else this.attrs.delete(k);
    return on;
  }
  append(child: FakeNode) {
    child.parentElement = this;
    this.children.push(child);
  }
  remove() {
    this.removed = true;
  }
  contains(other: unknown): boolean {
    return other === this || this.children.some((c) => c.contains(other));
  }
  closest(selector: string) {
    return selector === '#editor-live' ? this.liveAncestor : null;
  }
  focus() {}
  querySelector(selector: string) {
    if (selector === 'path') {
      this.iconPath ??= new FakeNode('path');
      return this.iconPath;
    }
    if (selector === 'span') {
      this.labelSpan ??= new FakeNode('span');
      return this.labelSpan;
    }
    if (selector === '.walk-perspective') return this.perspective;
    if (selector === 'canvas') return this.canvas;
    if (selector === 'dialog[open]') return null;
    return null;
  }
  addEventListener(
    type: string,
    fn: Listener,
    opts?: { signal?: AbortSignal },
  ) {
    const list = this.listeners.get(type) ?? [];
    list.push({ fn, signal: opts?.signal });
    this.listeners.set(type, list);
  }
  dispatch(type: string, event: unknown = {}) {
    for (const entry of this.listeners.get(type) ?? []) {
      if (entry.signal?.aborted) continue;
      entry.fn(event);
    }
  }
}

const origDocument = globalThis.document;
const origWindow = globalThis.window;
const origScreen = globalThis.screen;
const origHTMLElement = globalThis.HTMLElement;

function setup() {
  const portrait = new FakeMedia(false);
  const mobile = new FakeMedia(false);
  const docNode = new FakeNode('document');
  const winNode = new FakeNode('window');
  const preview = new FakeNode('div');
  const viewport = new FakeNode('div');
  viewport.parentElement = preview;
  viewport.canvas = new FakeNode('canvas');
  const hud = new FakeNode('div');
  hud.perspective = new FakeNode('div');

  const doc = {
    fullscreenElement: null as FakeNode | null,
    activeElement: null as FakeNode | null,
    pointerLockElement: null as FakeNode | null,
    exitFullscreen: async () => {
      doc.fullscreenElement = null;
    },
    createElement: (tag: string) => new FakeNode(tag),
    querySelector: () => null,
    addEventListener: docNode.addEventListener.bind(docNode),
  };

  globalThis.HTMLElement = FakeNode as unknown as typeof HTMLElement;
  globalThis.document = doc as unknown as Document;
  globalThis.screen = { orientation: undefined } as unknown as Screen;
  globalThis.window = {
    matchMedia: (q: string) => (q.includes('portrait') ? portrait : mobile),
    addEventListener: winNode.addEventListener.bind(winNode),
  } as unknown as Window & typeof globalThis;

  return { portrait, mobile, docNode, doc, preview, viewport, hud };
}

function keyEvent(code: string, key = code) {
  return {
    code,
    key,
    repeat: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    defaultPrevented: false,
    target: null,
    preventDefault() {
      this.defaultPrevented = true;
    },
  };
}

afterEach(() => {
  globalThis.document = origDocument;
  globalThis.window = origWindow;
  globalThis.screen = origScreen;
  globalThis.HTMLElement = origHTMLElement;
});

describe('mountWalkFullscreen', () => {
  it('toggles via KeyF, syncs bound trigger, respects empty guard, and controls data-turned', () => {
    const env = setup();
    let allow = false;
    let walking = true;
    const fs = mountWalkFullscreen(
      env.viewport as unknown as HTMLElement,
      env.hud as unknown as HTMLElement,
      () => allow,
      undefined,
      () => walking,
    );
    const extra = new FakeNode('button');
    fs.bindTrigger(extra as unknown as HTMLButtonElement);

    // Guard blocks entering fullscreen when canToggle() is false.
    env.docNode.dispatch('keydown', keyEvent('KeyF', 'f'));
    expect(fs.isImmersive()).toBe(false);
    expect(env.preview.hasAttribute('data-immersive')).toBe(false);

    // Allow entering fullscreen and verify portrait rotation only in mobile walking mode.
    allow = true;
    env.portrait.set(true);
    env.mobile.set(true);
    env.docNode.dispatch('keydown', keyEvent('KeyF', 'f'));
    expect(fs.isImmersive()).toBe(true);
    expect(env.preview.hasAttribute('data-immersive')).toBe(true);
    expect(env.viewport.hasAttribute('data-turned')).toBe(true);
    expect(extra.getAttribute('aria-pressed')).toBe('true');

    // Switching to orbit (isWalking=false) + sync clears data-turned.
    walking = false;
    fs.sync();
    expect(env.viewport.hasAttribute('data-turned')).toBe(false);

    // Desktop portrait (mobile=false) keeps data-turned off even when walking.
    walking = true;
    env.mobile.set(false);
    expect(env.viewport.hasAttribute('data-turned')).toBe(false);

    // Split view: KeyF can still exit fullscreen even when focus moves outside #editor-live.
    env.preview.liveAncestor = new FakeNode('div');
    env.doc.activeElement = new FakeNode('body');
    env.docNode.dispatch('keydown', keyEvent('KeyF', 'f'));
    expect(fs.isImmersive()).toBe(false);
    expect(extra.getAttribute('aria-pressed')).toBe('false');

    // Dispose aborts listeners cleanly.
    fs.dispose();
    env.docNode.dispatch('keydown', keyEvent('KeyF', 'f'));
    expect(fs.isImmersive()).toBe(false);
  });
});
