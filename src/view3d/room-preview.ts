import {
  BoxGeometry,
  EdgesGeometry,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  WebGLRenderer,
} from 'three';
import type { House } from '../schema/house';

export function mountRoomPreview(container: HTMLElement, house: House): void {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true });
  if (!context) throw new Error('WebGL 2 unavailable');

  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Mô hình khung 3D của phòng mẫu');
  const renderer = new WebGLRenderer({ canvas, context });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  const scene = new Scene();
  const extent = Math.max(house.width, house.depth, house.height);
  const camera = new PerspectiveCamera(36, 1, extent / 100, extent * 100);

  const volume = new BoxGeometry(house.width, house.height, house.depth);
  const outline = new LineSegments(
    new EdgesGeometry(volume),
    new LineBasicMaterial({ color: 0x28578e }),
  );
  outline.position.y = house.height / 2;
  volume.dispose();

  const floor = new Mesh(
    new PlaneGeometry(house.width, house.depth),
    new MeshBasicMaterial({ color: 0xcddff3 }),
  );
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor, outline);

  container.replaceChildren(canvas);
  new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = container;
    if (!width || !height) return;

    camera.aspect = width / height;
    const distance = extent * Math.max(1, 1 / camera.aspect);
    camera.position.set(distance * 1.35, distance, distance * 1.55);
    camera.lookAt(0, house.height / 2, 0);
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    renderer.render(scene, camera);
  }).observe(container);
}
