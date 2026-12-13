import { createActionButton, createPropertyForm } from './property-form';
import type { Point2D } from '../schema/house-file';
import type { MoveScope, Region } from './plan-move';
import { formatMeters } from './floor-plan';

export function showMovePanel(
  body: HTMLElement,
  scope: MoveScope,
  level: string,
  count: number,
  bounds: Region,
  change: (next?: MoveScope) => void,
  move: (offset: Point2D) => boolean,
) {
  const options = document.createElement('div');
  options.className = 'editor-inline-actions';
  for (const [value, label] of [
    ['house', 'Cả nhà'],
    ['level', 'Tầng này'],
  ] as const) {
    const button = createActionButton(label, 'editor-pill', () =>
      change(value),
    );
    button.setAttribute('aria-pressed', String(scope === value));
    options.append(button);
  }
  const panel = createPropertyForm({
    title:
      scope === 'house'
        ? 'Đã chọn cả nhà · ' + count + ' tầng'
        : 'Đã chọn ' + level,
    detail:
      'Kéo trong khung hoặc dùng phím mũi tên. ' +
      (scope === 'house'
        ? 'Tường, cửa, phòng, thang và đồ vật ở mọi tầng cùng di chuyển.'
        : 'Cầu thang nối tầng cũng dịch theo. Kiểm tra lại vị trí ở tầng kia.'),
    fields: [
      {
        name: 'dx',
        label: 'Dịch ngang (+ sang phải)',
        value: '0',
        unit: 'm',
        rule: 'any',
        section: 'Dịch theo khoảng cách',
      },
      {
        name: 'dy',
        label: 'Dịch dọc (+ xuống dưới)',
        value: '0',
        unit: 'm',
        rule: 'any',
      },
    ],
    submitLabel: 'Di chuyển',
    errorFallback: 'Không thể dịch mặt bằng theo khoảng cách này.',
    onSubmit: (v) => move([Number(v.dx), Number(v.dy)]),
  });
  const position = document.createElement('p');
  position.className = 'editor-property-summary';
  position.textContent =
    'Góc trên trái của tầng · X ' +
    formatMeters(bounds.left) +
    ' · Y ' +
    formatMeters(bounds.top);
  panel.querySelector('p')!.after(position);
  const cancel = createActionButton(
    'Bỏ chọn',
    'editor-button editor-compact',
    () => change(),
  );
  panel.querySelector('.editor-form-actions')!.append(cancel);
  body.replaceChildren(...(count > 1 ? [options] : []), panel);
}
