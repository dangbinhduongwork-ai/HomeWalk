import { afterEach, describe, expect, it } from 'vitest';
import { captureDrafts, restoreDrafts } from './form-drafts';
import { createActionButton, createPropertyForm } from './property-form';

type Listener = (event: unknown) => void;

class FakeEl {
  tagName: string;
  type = '';
  name = '';
  value = '';
  className = '';
  textContent = '';
  title = '';
  step = '';
  inputMode = '';
  disabled = false;
  hidden = false;
  validity = { badInput: false };
  customValidity = '';
  reported = false;
  attrs = new Map<string, string>();
  children: Array<FakeEl | string> = [];
  listeners = new Map<string, Listener[]>();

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
  removeAttribute(k: string) {
    this.attrs.delete(k);
  }
  querySelectorAll(selector: string) {
    return this.findAll((el) =>
      selector === 'form'
        ? el.tagName === 'FORM'
        : el.attrs.has(selector.slice(1, -1)),
    );
  }
  append(...items: Array<FakeEl | string>) {
    this.children.push(...items);
  }
  addEventListener(type: string, fn: Listener) {
    const list = this.listeners.get(type) ?? [];
    list.push(fn);
    this.listeners.set(type, list);
  }
  setCustomValidity(message: string) {
    this.customValidity = message;
  }
  reportValidity() {
    this.reported = true;
  }
  dispatch(type: string, event: unknown = { preventDefault() {} }) {
    for (const fn of this.listeners.get(type) ?? []) fn(event);
  }
  findAll(predicate: (el: FakeEl) => boolean): FakeEl[] {
    const out: FakeEl[] = [];
    const walk = (node: FakeEl) => {
      if (predicate(node)) out.push(node);
      for (const child of node.children) {
        if (child instanceof FakeEl) walk(child);
      }
    };
    walk(this);
    return out;
  }
}

class FakeSelect extends FakeEl {}

const origDocument = globalThis.document;
const origHTMLSelectElement = globalThis.HTMLSelectElement;

function installFakeDom() {
  globalThis.HTMLSelectElement =
    FakeSelect as unknown as typeof HTMLSelectElement;
  globalThis.document = {
    createElement: (tag: string) =>
      tag.toLowerCase() === 'select' ? new FakeSelect(tag) : new FakeEl(tag),
  } as unknown as Document;
}

afterEach(() => {
  globalThis.document = origDocument;
  globalThis.HTMLSelectElement = origHTMLSelectElement;
});

describe('createPropertyForm & createActionButton', () => {
  it('wires createActionButton attributes and click handler', () => {
    installFakeDom();
    let clicked = 0;
    const btn = createActionButton('Nhân bản', 'editor-button', () => {
      clicked++;
    }) as unknown as FakeEl;
    expect(btn.type).toBe('button');
    expect(btn.textContent).toBe('Nhân bản');
    expect(btn.className).toBe('editor-button');
    btn.dispatch('click');
    expect(clicked).toBe(1);
  });

  it('skips disabled invalid inputs on submit and validates enabled ones', () => {
    installFakeDom();
    const submitted: Array<Record<string, string | number | undefined>> = [];
    let allowSubmit = false;
    const form = createPropertyForm({
      title: 'Cầu thang',
      detail: 'Kiểm thử form',
      fields: [
        { name: 'width', label: 'Rộng', value: '1', rule: 'positive' },
        {
          name: 'railHeight',
          label: 'Cao tay vịn',
          value: '-1',
          rule: 'positive',
        },
        {
          name: 'steps',
          label: 'Số bậc',
          value: '16',
          rule: 'positive',
          integer: true,
          min: 5,
          max: 64,
        },
      ],
      errorFallback: 'Không hợp lệ.',
      onSubmit: (values) => {
        submitted.push(values);
        return allowSubmit;
      },
    }) as unknown as FakeEl;

    const inputs = form.findAll((el) => el.tagName === 'INPUT');
    const width = inputs.find((i) => i.name === 'width')!;
    const railHeight = inputs.find((i) => i.name === 'railHeight')!;
    const steps = inputs.find((i) => i.name === 'steps')!;
    const error = form.findAll(
      (el) => el.className === 'editor-form-error',
    )[0]!;

    // When railHeight is enabled with -1, validation blocks submit.
    form.dispatch('submit');
    expect(submitted).toHaveLength(0);
    expect(railHeight.reported).toBe(true);
    expect(railHeight.customValidity).not.toBe('');

    // When disabled (hidden by railing toggle), invalid value must be skipped.
    railHeight.disabled = true;
    railHeight.reported = false;
    railHeight.customValidity = '';
    form.dispatch('submit');
    expect(submitted).toHaveLength(1);
    expect(submitted[0]).toEqual({ width: 1, steps: 16 });
    expect(error.textContent).toBe('Không hợp lệ.');

    // Returning true clears the fallback error.
    allowSubmit = true;
    form.dispatch('submit');
    expect(error.textContent).toBe('');

    // Non-integer check on enabled field.
    steps.value = '16.5';
    steps.reported = false;
    form.dispatch('submit');
    expect(steps.reported).toBe(true);
    expect(submitted).toHaveLength(2);

    // badInput check.
    steps.value = '16';
    width.validity.badInput = true;
    width.reported = false;
    form.dispatch('submit');
    expect(width.reported).toBe(true);
    expect(submitted).toHaveLength(2);
  });

  it('keeps typed values when the form of the same object is rebuilt', () => {
    installFakeDom();
    const panel = (length: string, height: string, onSubmit = () => true) => {
      const container = new FakeEl('div');
      const form = createPropertyForm({
        title: 'Tường',
        detail: '',
        fields: [
          { name: 'length', label: 'Dài', value: length, rule: 'positive' },
          { name: 'height', label: 'Cao', value: height, rule: 'positive' },
        ],
        errorFallback: '',
        onSubmit,
      }) as unknown as FakeEl;
      container.append(form);
      const field = (name: string) =>
        container.findAll((el) => el.name === name)[0]!;
      return { form, field, node: container as unknown as ParentNode };
    };
    const before = panel('4', '3');
    expect(captureDrafts(before.node)).toEqual([]);
    before.field('length').value = '5.5';
    before.field('height').value = '2.7';

    // The stored height changed meanwhile, for example through undo.
    const after = panel('4', '3.2');
    restoreDrafts(after.node, captureDrafts(before.node));
    expect(after.field('length').value).toBe('5.5');
    expect(after.field('height').value).toBe('3.2');

    let during: unknown;
    const applied = panel('4', '3', () => {
      during = captureDrafts(applied.node);
      return false;
    });
    applied.field('length').value = '6';
    applied.form.dispatch('submit');
    expect(during).toEqual([]);
    // A rejected value stays a draft that the user can correct.
    expect(captureDrafts(applied.node)).toHaveLength(1);
  });
});
