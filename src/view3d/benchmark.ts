import {
  CatmullRomCurve3,
  PerspectiveCamera,
  Vector3,
  type WebGLRenderer,
} from 'three';
import { streetEntry } from '../schema/street-entry';
import type { HouseFile, Point2D } from '../schema/house-file';

export function gardenRoute(house: HouseFile) {
  const entry = streetEntry(house);
  if (!entry) return;
  const base = house.levels.find((l) => l.id === entry.stair.levelId)!;
  const high = house.levels.find((l) => l.id === entry.stair.toLevelId)!;
  const h = base.elevation + entry.road.startHeight + 1.55,
    upper = high.elevation + 1.55;
  const at = ([x, z]: Point2D, y: number) => new Vector3(x, y, z);
  const foot = at(entry.foot, h),
    top = at(entry.top, upper);
  const dir = top.clone().sub(foot).setY(0).normalize();
  const path = new CatmullRomCurve3([
    at(entry.point, h),
    foot.clone().addScaledVector(dir, -0.45),
    foot,
    top,
    top.clone().addScaledVector(dir, 0.65),
    top.clone().addScaledVector(dir, 2.75),
  ]);
  return (view: PerspectiveCamera, t: number) => {
    path.getPointAt(Math.min(t / 0.74, 1), view.position);
    const turn = Math.min(1, Math.max(0, (t - 0.69) / 0.31));
    const easing = turn * turn * (3 - 2 * turn);
    view.rotation.set(
      -0.06 + 0.21 * Math.sin(Math.PI * Math.min(t / 0.56, 1)) - 0.21 * easing,
      Math.atan2(-dir.x, -dir.z) - Math.PI * easing,
      0,
      'YXZ',
    );
  };
}

export function frameStats(times: number[]) {
  const total = times.reduce((a, b) => a + b, 0);
  const sorted = [...times].sort((a, b) => a - b);
  return {
    frames: times.length,
    fps: total ? (1000 * times.length) / total : 0,
    worst: sorted.at(-1) ?? 0,
    p99: sorted[Math.ceil(0.99 * sorted.length) - 1] ?? 0,
    late: times.filter((t) => t > 1000 / 30).length,
  };
}

// This module is only imported by vite dev or an explicit benchmark build.
// GPU elapsed queries are asynchronous. Never wait for a readback.
export function diagnostics(
  host: HTMLElement,
  renderer: WebGLRenderer,
  house: () => HouseFile,
  ready: () => boolean,
  wake: () => void,
) {
  const output = document.createElement('output');
  output.className = 'walk-benchmark';
  output.style.cssText =
    'position:absolute;z-index:20;top:4rem;left:50%;transform:translateX(-50%);color:#dcfbea;background:#142621e8;padding:8px 12px;white-space:pre-line;pointer-events:none;font:12px/1.5 monospace;border-radius:6px;max-width:95%';
  host.append(output);
  output.hidden = true;
  const events = new AbortController();
  const view = new PerspectiveCamera(65, 1, 0.055, 1000);
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as {
    TIME_ELAPSED_EXT: number;
    GPU_DISJOINT_EXT: number;
  } | null;
  const queue: WebGLQuery[] = [];
  let query: WebGLQuery | null = null;
  const times: number[] = [],
    gpu: number[] = [];
  let route: ReturnType<typeof gardenRoute>,
    start = 0,
    prev = 0,
    step = 0,
    live = false,
    lastHUD = 0;
  let calls = 0,
    triangles = 0;
  const count = Number(new URLSearchParams(location.search).get('benchFrames'));
  const frames =
    Number.isInteger(count) && count >= 12 && count <= 3600 ? count : 0;
  const size = () => [gl.drawingBufferWidth, gl.drawingBufferHeight].join('×');
  const clearQueries = () => {
    for (const q of queue) gl.deleteQuery(q);
    queue.length = 0;
  };
  function stop() {
    route = undefined;
    clearQueries();
    output.hidden = !live;
  }
  function drain() {
    if (!ext || !queue.length) return;
    if (gl.getParameter(ext.GPU_DISJOINT_EXT)) {
      clearQueries();
      gpu.length = 0;
      return;
    }
    while (
      queue[0] &&
      gl.getQueryParameter(queue[0], gl.QUERY_RESULT_AVAILABLE)
    ) {
      const q = queue.shift()!;
      gpu.push(Number(gl.getQueryParameter(q, gl.QUERY_RESULT)) / 1e6);
      gl.deleteQuery(q);
    }
  }
  function key(e: KeyboardEvent) {
    if (
      !ready() ||
      e.repeat ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      document.querySelector('dialog[open]') ||
      (e.target instanceof Element &&
        e.target.matches('input,textarea,select,[contenteditable]'))
    )
      return;
    if (e.code === 'KeyH') {
      if (route) return;
      if (!output.hidden && !live) {
        output.hidden = true;
        return;
      }
      live = !live;
      output.hidden = !live && !route;
      prev = 0;
      lastHUD = 0;
      wake();
      return;
    }
    if (e.code !== 'F8') return;
    e.preventDefault();
    if (route) {
      stop();
      wake();
      return;
    }
    route = gardenRoute(house());
    output.hidden = false;
    delete output.dataset.result;
    output.textContent = route
      ? 'Đang đo tuyến tham quan…'
      : 'Chọn nhà có cầu thang từ đường vào tầng trên.';
    if (!route) return;
    step = -3;
    start = prev = calls = triangles = 0;
    times.length = gpu.length = 0;
    wake();
  }
  window.addEventListener('keydown', key, { signal: events.signal });
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) stop();
      else wake();
    },
    { signal: events.signal },
  );
  return {
    stop,
    begin(now: number, aspect: number) {
      if (route && !ready()) stop();
      if (!route) {
        if (live && now - lastHUD > 240) {
          const delta = now - prev;
          output.textContent =
            (prev && delta > 0 && delta < 500
              ? (1000 / delta).toFixed(1) + ' FPS · ' + delta.toFixed(1) + ' ms'
              : 'Đang nghỉ') +
            ' · ' +
            size() +
            ' · ' +
            renderer.info.render.calls +
            ' lượt vẽ · F8 đo';
          lastHUD = now;
        }
        prev = now;
        return;
      }
      if (step > 0) times.push(now - prev);
      if (step === 0) start = now;
      const progress =
        step < 0 ? 0 : frames ? step / frames : (now - start) / 12000;
      prev = now;
      if (step > 0) drain();
      if (progress >= 1) {
        const result = {
          ...frameStats(times),
          resolution: size(),
          gpuFrames: gpu.length,
          gpuMs: gpu.length
            ? gpu.reduce((s, t) => s + t, 0) / gpu.length
            : null,
          calls: Math.round(calls / times.length),
          triangles: Math.round(triangles / times.length),
        };
        stop();
        live = false;
        output.hidden = false;
        output.dataset.result = JSON.stringify(result);
        output.textContent = [
          result.resolution +
            ' · ' +
            result.fps.toFixed(1) +
            ' FPS · ' +
            result.frames +
            ' khung',
          'Chậm nhất ' +
            result.worst.toFixed(1) +
            ' ms · p99 ' +
            result.p99.toFixed(1) +
            ' ms',
          result.late +
            ' khung > 33,3 ms · GPU ' +
            (result.gpuMs === null
              ? 'không hỗ trợ'
              : result.gpuMs.toFixed(1) + ' ms'),
          result.calls + ' lượt vẽ · ' + result.triangles + ' tam giác',
        ].join('\n');
        return;
      }
      view.aspect = aspect;
      view.updateProjectionMatrix();
      route(view, progress);
      if (step >= 0 && ext && queue.length < 12) {
        query = gl.createQuery();
        if (query) gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
      }
      return view;
    },
    end() {
      if (query && ext) {
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        queue.push(query);
        query = null;
      }
      if (step >= 0) {
        calls += renderer.info.render.calls;
        triangles += renderer.info.render.triangles;
      }
      step++;
    },
    dispose() {
      events.abort();
      stop();
      output.remove();
    },
  };
}
