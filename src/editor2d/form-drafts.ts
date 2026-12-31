type Control = HTMLInputElement | HTMLSelectElement;
export type FormDraft = {
  form: number;
  name: string;
  baseline: string;
  value: string;
};

function controls(container: ParentNode) {
  return [...container.querySelectorAll('form')].flatMap((form, index) =>
    [...form.querySelectorAll<Control>('[data-baseline]')].map((element) => ({
      form,
      index,
      element,
      baseline: element.getAttribute('data-baseline') ?? '',
    })),
  );
}

// Values typed into the property forms but not applied yet.
export function captureDrafts(container: ParentNode): FormDraft[] {
  return controls(container)
    .filter(
      ({ form, element, baseline }) =>
        !form.hasAttribute('data-applied') && element.value !== baseline,
    )
    .map(({ index, element, baseline }) => ({
      form: index,
      name: element.name,
      baseline,
      value: element.value,
    }));
}

// Put drafts back after the forms were rebuilt for the same object. A field
// whose stored value changed meanwhile shows the new value.
export function restoreDrafts(
  container: ParentNode,
  drafts: readonly FormDraft[],
): void {
  if (!drafts.length) return;
  for (const { index, element, baseline } of controls(container)) {
    const draft = drafts.find(
      (d) =>
        d.form === index && d.name === element.name && d.baseline === baseline,
    );
    if (!draft) continue;
    element.value = draft.value;
    // Selects can show or hide the fields that depend on them.
    if (element.tagName === 'SELECT')
      element.dispatchEvent(new Event('change', { bubbles: true }));
  }
}
