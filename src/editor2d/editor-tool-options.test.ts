import { describe, expect, it } from 'vitest';
import { computeEditorHint, placementKind } from './editor-tool-options';
import { tools } from './editor-ui';

describe('placementKind', () => {
  it('selects the active preset kind for each placement tool', () => {
    expect(placementKind('kitchen', 'set-l', 'tree', 'sofa')).toBe('set-l');
    expect(placementKind('garden', 'set-l', 'bush', 'sofa')).toBe('bush');
    expect(placementKind('person', 'set-l', 'bush', 'sofa')).toBe('person');
    expect(placementKind('furniture', 'set-l', 'bush', 'bed')).toBe('bed');
    expect(placementKind('select', 'set-l', 'bush', 'bed')).toBe('bed');
  });
});

describe('computeEditorHint', () => {
  const base = {
    mobile: false,
    levelId: 't1',
    message: '',
    hasSelectedStair: false,
    hasSelection: false,
    tool: 'select' as const,
    siteMode: 'front' as const,
  };

  it('prefers explicit messages on both desktop and mobile', () => {
    expect(computeEditorHint({ ...base, message: 'Lỗi nhập' })).toBe(
      'Lỗi nhập',
    );
    expect(
      computeEditorHint({ ...base, mobile: true, message: 'Đã lưu' }),
    ).toBe('Đã lưu');
  });

  it('reports missing level on desktop', () => {
    expect(computeEditorHint({ ...base, levelId: '' })).toContain(
      'không có tầng',
    );
  });

  it('handles moveScope and selectedStair states', () => {
    expect(computeEditorHint({ ...base, moveScope: 'house' })).toContain(
      'Kéo trong khung để di chuyển',
    );
    expect(
      computeEditorHint({ ...base, mobile: true, moveScope: 'level' }),
    ).toBe('Kéo trong khung để di chuyển mặt bằng.');
    expect(computeEditorHint({ ...base, hasSelectedStair: true })).toContain(
      '↻',
    );
    expect(
      computeEditorHint({ ...base, mobile: true, hasSelectedStair: true }),
    ).toBe('Kéo nút ↻ để xoay cầu thang.');
  });

  it('describes active wall, box, and measure steps', () => {
    expect(
      computeEditorHint({ ...base, tool: 'wall', start: [0, 0] }),
    ).toContain('điểm cuối');
    expect(
      computeEditorHint({ ...base, mobile: true, tool: 'wall', start: [0, 0] }),
    ).toBe('Chạm điểm cuối của tường.');
    expect(computeEditorHint({ ...base, mobile: true, tool: 'wall' })).toBe(
      'Chạm điểm đầu của tường · Tùy chọn để gióng góc',
    );
    expect(
      computeEditorHint({ ...base, tool: 'box', start: [0, 0] }),
    ).toContain('góc đối diện');
    expect(
      computeEditorHint({ ...base, tool: 'measure', start: [0, 0] }),
    ).toContain('điểm thứ hai');
    expect(
      computeEditorHint({
        ...base,
        tool: 'measure',
        start: [0, 0],
        measureEnd: [2, 0],
      }),
    ).toBe(tools.measure.hint);
  });

  it('returns tailored mobile hints for select, kitchen, and site tools', () => {
    expect(computeEditorHint({ ...base, mobile: true })).toBe(
      'Kéo vùng trống để dịch · Chụm để thu phóng',
    );
    expect(
      computeEditorHint({ ...base, mobile: true, hasSelection: true }),
    ).toBe('Chọn Thuộc tính để chỉnh chi tiết.');
    expect(computeEditorHint({ ...base, mobile: true, tool: 'kitchen' })).toBe(
      'Chọn mẫu, chỉnh Thuộc tính rồi chạm để đặt bếp.',
    );
    expect(computeEditorHint({ ...base, mobile: true, tool: 'site' })).toBe(
      'Mở Thuộc tính để thiết kế đường và sân.',
    );
    expect(
      computeEditorHint({
        ...base,
        mobile: true,
        tool: 'site',
        siteMode: 'road',
      }),
    ).toBe('Chạm hai điểm để vẽ đường tim.');
  });
});
