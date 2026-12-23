import {
  MathUtils,
  Raycaster,
  Vector3,
  type Object3D,
  type PerspectiveCamera,
} from 'three';
import { cameraIndex } from './camera-index';
import type { WalkPosition } from './navigation';
import { bodyHeight, eyes, interpolatePose, type Player } from './player';

// Trace only the building, never the avatar, lighting or landscape.
// A second, steeper sightline keeps the view above the shoulders when
// the player backs into a wall. Retract immediately, ease back out.
export function createChaseCamera(
  camera: PerspectiveCamera,
  building: Object3D,
) {
  const ray = new Raycaster();
  let rootCount = 0;
  let index: ReturnType<typeof cameraIndex> | undefined;
  const origin = new Vector3(),
    direction = new Vector3(),
    back = new Vector3(),
    right = new Vector3(),
    alternative = new Vector3(),
    sample = new Vector3();
  let reach = Infinity;
  let shoulder = 1;
  let distance = 2.65;
  let settling = false;
  function clearance(delta: Vector3) {
    const length = delta.length();
    ray.set(origin, direction.copy(delta).normalize());
    ray.far = length + 0.12;
    const hit = index!.nearest(ray);
    return hit !== undefined ? Math.max(0.015, hit - 0.12) : length;
  }

  function applyFov(fov: number) {
    if (camera.fov === fov) return;
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }

  return {
    invalidate() {
      index = undefined;
    },
    zoom(delta: number) {
      distance = MathUtils.clamp(distance * Math.exp(delta * 0.001), 1.85, 4.8);
    },
    get distance() {
      return distance;
    },
    reset(previousDistance = distance) {
      distance = previousDistance;
      reach = Infinity;
      shoulder = 1;
      settling = false;
    },
    get settling() {
      return settling;
    },
    update(
      position: WalkPosition,
      player: Player,
      yaw: number,
      pitch: number,
      third: boolean,
      dt: number,
    ) {
      const [x, z] = position.point;
      const sin = Math.sin(yaw),
        cos = Math.cos(yaw);
      const prone = Math.max(0, player.pose - 1);
      const offset = player.offset * prone;
      const cx = x + Math.sin(player.proneYaw) * offset,
        cz = z + Math.cos(player.proneYaw) * offset;
      const floor = position.feet;
      if (!third) {
        applyFov(65);
        camera.position.set(x, floor + player.lift + eyes(player.pose), z);
        camera.rotation.set(pitch, yaw, 0, 'YXZ');
        settling = false;
        return;
      }
      if (!index || building.children.length !== rootCount) {
        index = cameraIndex(building);
        rootCount = building.children.length;
      }
      index.updateDoors();
      const pivot =
        interpolatePose(player.pose, 1.16, 0.76, 0.32) + player.lift * 0.58;
      origin.set(cx, floor + pivot, cz);
      right.set(cos, 0, -sin);
      const angle = MathUtils.clamp(0.23 - pitch + 0.23 * prone, -0.44, 1.32);
      const desired = distance * interpolatePose(player.pose, 1, 0.87, 0.96);
      const side = Math.min(0.28, camera.aspect * 0.21) * (1 - prone);
      const horizontal = Math.cos(angle) * desired;
      const vertical = Math.max(0.17 - pivot, Math.sin(angle) * desired);
      back
        .set(sin * horizontal, vertical, cos * horizontal)
        .addScaledVector(right, side);
      let length = clearance(back);
      const tight =
        1 - MathUtils.smoothstep(length, 0.12, Math.min(1.85, desired));
      let pan = 0;
      if (tight > 0) {
        // Slide to the freer shoulder in a corner. Aim past the head so the
        // next stair remains visible even with a wall immediately behind.
        const run = Math.max(0.05, length * Math.cos(angle));
        const rise = Math.max(
          0.17 - pivot,
          MathUtils.lerp(length * Math.sin(angle), 1.18, tight),
        );
        const lateral = Math.min(0.88, camera.aspect * 0.74) * tight;
        const offset = side * (1 - tight);
        back
          .set(sin * run, rise, cos * run)
          .addScaledVector(right, offset + shoulder * lateral);
        length = clearance(back);
        if (tight > 0.1 && length < back.length() - 0.05) {
          alternative
            .copy(back)
            .addScaledVector(right, -2 * shoulder * lateral);
          const other = clearance(alternative);
          if (other > length + 0.12) {
            shoulder *= -1;
            back.copy(alternative);
            length = other;
          }
        }
        // A central, higher position also fits between two close walls.
        if (length < 1.05) {
          alternative.set(sin * run, 1.45, cos * run);
          const above = clearance(alternative);
          if (above > length) {
            back.copy(alternative);
            length = above;
          }
        }
        pan =
          Math.atan2(back.dot(right), Math.hypot(run, back.y)) * tight * 0.83;
      }
      reach = Math.min(length, reach + dt * 4);
      settling = reach < length - 0.001;
      const scale = reach / back.length();
      camera.position.copy(origin).addScaledVector(back, scale);
      const tilt = Math.atan2(back.y, back.x * sin + back.z * cos);
      const close = MathUtils.clamp((1.95 - reach) / 1.25, 0, 1);
      camera.rotation.set(-tilt + tight * 0.24, yaw, 0, 'YXZ');
      if (pan) {
        camera.rotateY(pan);
        // Keep vertical walls upright as the camera moves over a shoulder.
        camera.rotation.z = 0;
      }
      // Check both ends of the body in camera space. At maximum zoom or on
      // a narrow screen, widen the lens just enough to leave a small margin.
      camera.updateMatrixWorld();
      const azimuth = prone > 0 ? player.proneYaw : yaw;
      const fit = (height: number, along: number) => {
        sample
          .set(
            cx + Math.sin(azimuth) * along,
            floor + player.lift + height,
            cz + Math.cos(azimuth) * along,
          )
          .applyMatrix4(camera.matrixWorldInverse);
        const extent = Math.max(
          Math.abs(sample.y),
          (Math.abs(sample.x) + 0.17) / camera.aspect,
        );
        return 2 * MathUtils.radToDeg(Math.atan2(extent, -sample.z * 0.9));
      };
      applyFov(
        Math.min(
          96,
          Math.max(
            65 + Math.max(close, tight) * 21,
            fit(0, interpolatePose(player.pose, 0.1, 0.12, 0.98)),
            fit(
              bodyHeight(player.pose),
              interpolatePose(player.pose, -0.04, -0.3, -0.88),
            ),
          ),
        ),
      );
    },
  };
}
