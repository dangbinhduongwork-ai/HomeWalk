import {
  BoxGeometry,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Scene,
  Shape,
  ShapeGeometry,
  WebGLRenderer,
} from 'three';
import { planBounds } from '../editor2d/geometry';
import { pointOnWall, wallLength } from '../schema/geometry';
import type { HouseFile } from '../schema/house-file';
import { wallPanels } from './wall-panels';

export function mountRoomPreview(
  container: HTMLElement,
  house: HouseFile,
): () => void {
  const bounds = planBounds(house);
  if (!bounds) {
    container.textContent = 'Chưa có mặt bằng để hiển thị mô hình 3D.';
    return () => {};
  }
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true });
  if (!context) throw new Error('WebGL 2 unavailable');

  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Mô hình 3D của ngôi nhà');
  const renderer = new WebGLRenderer({ canvas, context });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  const scene = new Scene();
  const levels = new Map(house.levels.map((level) => [level.id, level]));
  const base = Math.min(...house.levels.map((level) => level.elevation));
  const top = Math.max(
    ...house.levels.map((level) => level.elevation + level.height),
  );
  const centerX = bounds.left + bounds.width / 2;
  const centerZ = bounds.top + bounds.height / 2;
  const extent = Math.max(bounds.width, bounds.height, top - base, 0.1);
  const camera = new PerspectiveCamera(36, 1, extent / 100, extent * 100);
  const floorMaterial = new MeshBasicMaterial({
    color: 0xcbe1d6,
    side: DoubleSide,
  });
  const wallMaterial = new MeshBasicMaterial({ color: 0x557e72 });

  for (const room of house.rooms) {
    const level = levels.get(room.levelId);
    if (!level) continue;
    const shape = new Shape();
    room.polygon.forEach(([x, y], index) => {
      if (index === 0) shape.moveTo(x - centerX, centerZ - y);
      else shape.lineTo(x - centerX, centerZ - y);
    });
    const floor = new Mesh(new ShapeGeometry(shape), floorMaterial);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = level.elevation - base;
    scene.add(floor);
  }
  for (const wall of house.walls) {
    const level = levels.get(wall.levelId);
    if (!level) continue;
    const openings = house.openings.filter(({ wallId }) => wallId === wall.id);
    for (const panel of wallPanels(
      wallLength(wall),
      wall.height ?? level.height,
      openings,
    )) {
      const [x, z] = pointOnWall(wall, (panel.left + panel.right) / 2);
      const block = new Mesh(
        new BoxGeometry(
          panel.right - panel.left,
          panel.high - panel.low,
          wall.thickness,
        ),
        wallMaterial,
      );
      block.rotation.y = -Math.atan2(
        wall.end[1] - wall.start[1],
        wall.end[0] - wall.start[0],
      );
      block.position.set(
        x - centerX,
        level.elevation - base + (panel.low + panel.high) / 2,
        z - centerZ,
      );
      scene.add(block);
    }
  }

  container.replaceChildren(canvas);
  const resize = new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = container;
    if (!width || !height) return;

    camera.aspect = width / height;
    const distance = extent * Math.max(1, 1 / camera.aspect);
    camera.position.set(distance * 1.35, distance, distance * 1.55);
    camera.lookAt(0, (top - base) / 2, 0);
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    renderer.render(scene, camera);
  });
  resize.observe(container);
  return () => {
    resize.disconnect();
    for (const object of scene.children) {
      if (object instanceof Mesh) object.geometry.dispose();
    }
    floorMaterial.dispose();
    wallMaterial.dispose();
    renderer.dispose();
    canvas.remove();
  };
}
