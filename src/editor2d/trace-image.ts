import type { TraceImage } from './floor-plan';
import type { planBounds } from './geometry';

export function mountTraceImage(
  traceButton: HTMLButtonElement,
  traceFile: HTMLInputElement,
  traceBar: HTMLElement,
  getBounds: () => ReturnType<typeof planBounds>,
  drawScene: () => void,
  notify: (message: string) => void,
) {
  let traceImage: (TraceImage & { aspect: number }) | undefined;
  let generation = 0;
  function clear() {
    generation++;
    if (traceImage) URL.revokeObjectURL(traceImage.url);
    traceImage = undefined;
    renderTraceBar();
  }

  function renderTraceBar(): void {
    if (!traceImage) {
      traceBar.hidden = true;
      traceBar.replaceChildren();
      return;
    }
    const img = traceImage;
    traceBar.hidden = false;

    const title = document.createElement('span');
    title.className = 'editor-subbar-label';
    title.textContent = 'Ảnh nền';

    const opacityLabel = document.createElement('label');
    opacityLabel.className = 'editor-trace-control';
    opacityLabel.textContent = 'Độ mờ ';
    const opacityInput = document.createElement('input');
    opacityInput.type = 'range';
    opacityInput.min = '0.1';
    opacityInput.max = '1';
    opacityInput.step = '0.05';
    opacityInput.value = String(img.opacity);
    opacityInput.addEventListener('input', () => {
      img.opacity = opacityInput.valueAsNumber;
      drawScene();
    });
    opacityLabel.append(opacityInput);

    const widthLabel = document.createElement('label');
    widthLabel.className = 'editor-trace-control';
    widthLabel.textContent = 'Rộng (m) ';
    const widthInput = document.createElement('input');
    widthInput.type = 'number';
    widthInput.step = '0.1';
    widthInput.min = '0.5';
    widthInput.value = String(Math.round(img.width * 100) / 100);
    widthInput.addEventListener('change', () => {
      const w = widthInput.valueAsNumber;
      if (Number.isFinite(w) && w > 0.1) {
        img.width = w;
        img.height = w / img.aspect;
        drawScene();
      }
    });
    widthLabel.append(widthInput);

    const xLabel = document.createElement('label');
    xLabel.className = 'editor-trace-control';
    xLabel.textContent = 'X ';
    const xInput = document.createElement('input');
    xInput.type = 'number';
    xInput.step = '0.5';
    xInput.value = String(img.x);
    xInput.addEventListener('change', () => {
      if (Number.isFinite(xInput.valueAsNumber)) {
        img.x = xInput.valueAsNumber;
        drawScene();
      }
    });
    xLabel.append(xInput);

    const yLabel = document.createElement('label');
    yLabel.className = 'editor-trace-control';
    yLabel.textContent = 'Y ';
    const yInput = document.createElement('input');
    yInput.type = 'number';
    yInput.step = '0.5';
    yInput.value = String(img.y);
    yInput.addEventListener('change', () => {
      if (Number.isFinite(yInput.valueAsNumber)) {
        img.y = yInput.valueAsNumber;
        drawScene();
      }
    });
    yLabel.append(yInput);

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'editor-button editor-compact';
    toggleBtn.textContent = img.visible ? 'Ẩn ảnh' : 'Hiện ảnh';
    toggleBtn.addEventListener('click', () => {
      img.visible = !img.visible;
      renderTraceBar();
      drawScene();
    });

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'editor-button editor-compact editor-danger';
    removeBtn.textContent = 'Xóa ảnh';
    removeBtn.addEventListener('click', () => {
      clear();
      drawScene();
    });

    traceBar.replaceChildren(
      title,
      opacityLabel,
      widthLabel,
      xLabel,
      yLabel,
      toggleBtn,
      removeBtn,
    );
  }

  traceButton.addEventListener('click', () => traceFile.click());
  traceFile.addEventListener('change', () => {
    const selected = traceFile.files?.[0];
    traceFile.value = '';
    if (!selected) return;
    const version = ++generation;
    const url = URL.createObjectURL(selected);
    const img = new Image();
    img.onload = () => {
      if (generation !== version) {
        URL.revokeObjectURL(url);
        return;
      }
      if (traceImage) URL.revokeObjectURL(traceImage.url);
      const aspect =
        img.naturalWidth > 0 && img.naturalHeight > 0
          ? img.naturalWidth / img.naturalHeight
          : 1;
      const bounds = getBounds();
      const width = bounds ? Math.max(bounds.width, 5) : 10;
      traceImage = {
        url,
        x: bounds?.left ?? 0,
        y: bounds?.top ?? 0,
        width,
        height: width / aspect,
        opacity: 0.45,
        visible: true,
        aspect,
      };
      renderTraceBar();
      drawScene();
      notify('Đã tải ảnh nền. Chỉnh kích thước (m) để khớp tỷ lệ.');
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      if (generation === version) notify('Không thể đọc tệp ảnh.');
    };
    img.src = url;
  });

  renderTraceBar();
  return {
    get image() {
      return traceImage;
    },
    clear,
  };
}
