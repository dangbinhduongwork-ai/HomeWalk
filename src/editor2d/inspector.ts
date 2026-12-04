import { roomArea, wallLength } from '../schema/geometry';
import type { HouseFile, Opening, Room, Wall } from '../schema/house-file';
import type { Selection } from './edits';
import { formatArea, formatMeters } from './floor-plan';

type Field<T> = {
  name: keyof T;
  label: string;
  unit?: 'm';
};

function propertyForm<T extends Wall | Opening | Room>(
  entity: T,
  title: string,
  detail: string,
  fields: Field<T>[],
  save: (updated: T) => boolean,
): HTMLFormElement {
  const form = document.createElement('form');
  form.className = 'editor-properties';
  form.noValidate = true;
  const heading = document.createElement('h4');
  heading.textContent = title;
  const summary = document.createElement('p');
  summary.className = 'editor-property-summary';
  summary.textContent = detail;
  form.append(heading, summary);
  const inputs = fields.map(({ name, label, unit }) => {
    const row = document.createElement('label');
    row.textContent = label;
    const control = document.createElement('span');
    control.className = 'editor-field';
    const input = document.createElement('input');
    input.name = String(name);
    input.required = true;
    input.value = String(entity[name]);
    if (unit) {
      input.type = 'number';
      input.step = 'any';
      input.min = '0';
      const suffix = document.createElement('span');
      suffix.textContent = unit;
      suffix.setAttribute('aria-hidden', 'true');
      control.append(input, suffix);
    } else {
      control.append(input);
    }
    input.addEventListener('input', () => input.setCustomValidity(''));
    row.append(control);
    form.append(row);
    return { input, name, unit };
  });

  const submit = document.createElement('button');
  submit.type = 'submit';
  submit.className = 'editor-button editor-primary';
  submit.textContent = 'Áp dụng';
  const error = document.createElement('p');
  error.className = 'editor-form-error';
  error.setAttribute('role', 'alert');
  form.append(submit, error);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const updated = { ...entity };
    for (const { input, name, unit } of inputs) {
      const value = unit ? input.valueAsNumber : input.value.trim();
      const invalidNumber =
        typeof value === 'number' &&
        (!Number.isFinite(value) ||
          (name === 'sillHeight' ? value < 0 : value <= 0));
      if (value === '' || invalidNumber) {
        input.setCustomValidity(
          unit
            ? name === 'sillHeight'
              ? 'Nhập một số lớn hơn hoặc bằng 0.'
              : 'Nhập một số lớn hơn 0.'
            : 'Hãy nhập giá trị.',
        );
        input.reportValidity();
        return;
      }
      Object.assign(updated, { [name]: value });
    }
    error.textContent = save(updated)
      ? ''
      : 'Kích thước không hợp lệ. Ô cửa phải nằm trong giới hạn tường.';
  });
  return form;
}

export function renderInspector(
  body: HTMLElement,
  house: HouseFile,
  selection: Selection | undefined,
  commit: (house: HouseFile) => boolean,
): void {
  if (selection?.kind === 'walls') {
    const wall = house.walls.find(({ id }) => id === selection.id);
    if (wall) {
      body.replaceChildren(
        propertyForm(
          wall,
          'Tường',
          `Dài ${formatMeters(wallLength(wall))}`,
          [
            { name: 'thickness', label: 'Độ dày', unit: 'm' },
            { name: 'material', label: 'Vật liệu tường' },
          ],
          (updated) =>
            commit({
              ...house,
              walls: house.walls.map((item) =>
                item.id === wall.id ? updated : item,
              ),
            }),
        ),
      );
      return;
    }
  }
  if (selection?.kind === 'openings') {
    const opening = house.openings.find(({ id }) => id === selection.id);
    if (opening) {
      body.replaceChildren(
        propertyForm(
          opening,
          opening.type === 'door' ? 'Cửa đi' : 'Cửa sổ',
          `Cách đầu tường ${formatMeters(opening.offset)}`,
          [
            { name: 'width', label: 'Chiều rộng', unit: 'm' },
            { name: 'height', label: 'Chiều cao', unit: 'm' },
            { name: 'sillHeight', label: 'Cao độ mép dưới', unit: 'm' },
          ],
          (updated) =>
            commit({
              ...house,
              openings: house.openings.map((item) =>
                item.id === opening.id ? updated : item,
              ),
            }),
        ),
      );
      return;
    }
  }
  if (selection?.kind === 'rooms') {
    const room = house.rooms.find(({ id }) => id === selection.id);
    if (room) {
      body.replaceChildren(
        propertyForm(
          room,
          'Phòng',
          formatArea(roomArea(room)),
          [
            { name: 'name', label: 'Tên phòng' },
            { name: 'floorMaterial', label: 'Vật liệu sàn' },
          ],
          (updated) =>
            commit({
              ...house,
              rooms: house.rooms.map((item) =>
                item.id === room.id ? updated : item,
              ),
            }),
        ),
      );
      return;
    }
  }
  const help = document.createElement('p');
  help.className = 'editor-inspector-empty';
  help.textContent = 'Chọn tường, ô cửa hoặc phòng trên mặt bằng để chỉnh sửa.';
  body.replaceChildren(help);
}
