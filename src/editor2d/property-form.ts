type NumberRule = 'positive' | 'nonNegative' | 'any' | 'optionalPositive';

export type FieldOption = { value: string; label: string };

export type FormField = {
  optionalText?: boolean;
  integer?: boolean;
  min?: number;
  max?: number;
  section?: string;
  name: string;
  label: string;
  value: string;
  unit?: 'm' | '°';
  rule?: NumberRule;
  options?: readonly FieldOption[];
  placeholder?: string;
};

export function createActionButton(
  text: string,
  className: string,
  onClick: () => void,
): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = text;
  button.addEventListener('click', onClick);
  return button;
}

function buildSelect(
  name: string,
  options: readonly FieldOption[],
  value: string,
): HTMLSelectElement {
  const select = document.createElement('select');
  select.name = name;
  const known = options.some((option) => option.value === value);
  const all = known ? options : [{ value, label: value }, ...options];
  for (const option of all) {
    const element = new Option(option.label, option.value);
    select.append(element);
  }
  select.value = value;
  return select;
}

export function colorControl(options: {
  label: string;
  value?: string;
  fallback: string;
  swatches: readonly string[];
  onCommit: (next?: string) => void;
  extraAction?: { label: string; onClick: () => void };
}): HTMLElement {
  const wrapper = document.createElement('div');
  wrapper.className = 'editor-color-block';

  const title = document.createElement('span');
  title.className = 'editor-color-label';
  title.textContent = options.label;
  wrapper.append(title);

  const row = document.createElement('div');
  row.className = 'editor-color-row';
  const picker = document.createElement('input');
  picker.type = 'color';
  picker.value = options.value ?? options.fallback;
  picker.setAttribute('aria-label', options.label);

  const code = document.createElement('code');
  code.className = 'editor-color-code';
  code.textContent = options.value ? options.value.toUpperCase() : 'Mặc định';

  picker.addEventListener('input', () => {
    code.textContent = picker.value.toUpperCase();
  });
  picker.addEventListener('change', () => {
    options.onCommit(picker.value.toLowerCase());
  });

  const reset = createActionButton(
    'Mặc định',
    'editor-button editor-compact',
    () => {
      options.onCommit(undefined);
    },
  );
  reset.disabled = !options.value;
  row.append(picker, code, reset);
  wrapper.append(row);

  const swatches = document.createElement('div');
  swatches.className = 'editor-swatches';
  for (const hex of options.swatches) {
    const swatch = document.createElement('button');
    swatch.type = 'button';
    swatch.className = 'editor-swatch';
    swatch.style.background = hex;
    swatch.title = hex.toUpperCase();
    swatch.setAttribute('aria-label', `Chọn màu ${hex}`);
    if (options.value?.toLowerCase() === hex.toLowerCase()) {
      swatch.dataset.active = 'true';
    }
    swatch.addEventListener('click', () => options.onCommit(hex));
    swatches.append(swatch);
  }
  wrapper.append(swatches);

  if (options.extraAction) {
    const actionRow = document.createElement('div');
    actionRow.className = 'editor-inline-actions';
    actionRow.append(
      createActionButton(
        options.extraAction.label,
        'editor-button editor-compact',
        options.extraAction.onClick,
      ),
    );
    wrapper.append(actionRow);
  }

  return wrapper;
}

function validateNumber(raw: string, rule: NumberRule): number | undefined {
  const trimmed = raw.trim();
  if (rule === 'optionalPositive' && trimmed === '') return undefined;
  if (!trimmed) throw new Error('Hãy nhập giá trị.');
  const value = Number(trimmed);
  if (!Number.isFinite(value)) throw new Error('Nhập một số hợp lệ.');
  if ((rule === 'positive' || rule === 'optionalPositive') && value <= 0) {
    throw new Error('Nhập một số lớn hơn 0.');
  }
  if (rule === 'nonNegative' && value < 0) {
    throw new Error('Nhập một số lớn hơn hoặc bằng 0.');
  }
  return value;
}

export function createPropertyForm(options: {
  title: string;
  detail: string;
  fields: readonly FormField[];
  extraControls?: readonly HTMLElement[];
  submitLabel?: string;
  onDelete?: { label: string; disabled?: boolean; onClick: () => void };
  errorFallback: string;
  onSubmit: (values: Record<string, string | number | undefined>) => boolean;
}): HTMLFormElement {
  const form = document.createElement('form');
  form.className = 'editor-properties';
  form.noValidate = true;

  const heading = document.createElement('h4');
  heading.textContent = options.title;
  const summary = document.createElement('p');
  summary.className = 'editor-property-summary';
  summary.textContent = options.detail;
  form.append(heading, summary);

  const controls = options.fields.map((field) => {
    if (field.section) {
      const heading = document.createElement('strong');
      heading.className = 'editor-group-title';
      heading.textContent = field.section;
      form.append(heading);
    }
    const row = document.createElement('label');
    row.textContent = field.label;
    const holder = document.createElement('span');
    holder.className = 'editor-field';

    let element: HTMLInputElement | HTMLSelectElement;
    if (field.options) {
      element = buildSelect(field.name, field.options, field.value);
      holder.append(element);
    } else {
      const input = document.createElement('input');
      input.name = field.name;
      input.value = field.value;
      if (field.placeholder) input.placeholder = field.placeholder;
      if (field.rule) {
        input.type = 'number';
        if (field.rule === 'positive' || field.rule === 'nonNegative') {
          input.inputMode = field.integer ? 'numeric' : 'decimal';
        }
        input.step = field.integer ? '1' : 'any';
        if (field.rule === 'positive' || field.rule === 'nonNegative') {
          input.min = '0';
        }
        if (field.min !== undefined) input.min = String(field.min);
        if (field.max !== undefined) input.max = String(field.max);
        input.required = field.rule !== 'optionalPositive';
      } else {
        input.required = !field.optionalText;
        if (field.optionalText) input.maxLength = 80;
      }
      input.addEventListener('input', () => input.setCustomValidity(''));
      holder.append(input);
      element = input;
    }
    element.setAttribute('data-baseline', field.value);

    if (field.unit) {
      const suffix = document.createElement('span');
      suffix.textContent = field.unit;
      suffix.setAttribute('aria-hidden', 'true');
      holder.append(suffix);
    }
    row.append(holder);
    form.append(row);
    return { field, element };
  });

  if (options.extraControls) {
    form.append(...options.extraControls);
  }

  const actions = document.createElement('div');
  actions.className = 'editor-form-actions';
  const submit = document.createElement('button');
  submit.type = 'submit';
  submit.className = 'editor-button editor-primary';
  submit.textContent = options.submitLabel ?? 'Áp dụng';
  actions.append(submit);

  if (options.onDelete) {
    const del = createActionButton(
      options.onDelete.label,
      'editor-button editor-danger',
      options.onDelete.onClick,
    );
    del.disabled = Boolean(options.onDelete.disabled);
    actions.append(del);
  }

  const error = document.createElement('p');
  error.className = 'editor-form-error';
  error.setAttribute('role', 'alert');
  form.append(actions, error);

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const values: Record<string, string | number | undefined> = {};
    for (const { field, element } of controls) {
      if (element.disabled) continue;
      if (element instanceof HTMLSelectElement) {
        values[field.name] = element.value;
        continue;
      }
      if (field.rule) {
        try {
          if (element.validity.badInput) throw new Error('Nhập một số hợp lệ.');
          const value = validateNumber(element.value, field.rule);
          if (value !== undefined) {
            if (field.integer && !Number.isInteger(value))
              throw new Error('Hãy nhập số nguyên.');
            if (field.min !== undefined && value < field.min)
              throw new Error('Giá trị nhỏ nhất là ' + field.min + '.');
            if (field.max !== undefined && value > field.max)
              throw new Error('Giá trị lớn nhất là ' + field.max + '.');
          }
          values[field.name] = value;
        } catch (err) {
          element.setCustomValidity(
            err instanceof Error ? err.message : 'Giá trị không hợp lệ.',
          );
          element.reportValidity();
          return;
        }
      } else {
        const trimmed = element.value.trim();
        if (!trimmed && !field.optionalText) {
          element.setCustomValidity('Hãy nhập giá trị.');
          element.reportValidity();
          return;
        }
        values[field.name] = trimmed;
      }
    }
    // Submitting can rebuild this form at once. Its values are applied then,
    // so they must not come back as an unsaved draft.
    form.setAttribute('data-applied', '');
    const accepted = options.onSubmit(values);
    if (!accepted) form.removeAttribute('data-applied');
    error.textContent = accepted ? '' : options.errorFallback;
  });

  return form;
}
