import { openingFrameRail } from '../schema/wall-panels';
import { stairTravel } from '../schema/stair-layout';
import {
  GEOMETRY_TOLERANCE as EPS,
  pointOnWall,
  stairStart,
  wallLength,
} from '../schema/geometry';
import { furnitureFootprint } from '../schema/furniture';
import {
  boundsIntersect,
  polygonBounds,
  regionOverlap,
  type Region,
} from '../schema/polygons';
import type { HouseFile, Point2D } from '../schema/house-file';
import { detectFaces, roomContains } from './geometry';
import type { Selection } from './edits';

export type Finding = { message: string; level?: string; target?: Selection };

function closed(points: Point2D[]) {
  return [...points, points[0]!];
}
function region({ polygon, holes }: Region) {
  return { polygon, holes, bounds: polygonBounds(polygon) };
}
function intersects(
  a: ReturnType<typeof region>,
  b: ReturnType<typeof region>,
) {
  return boundsIntersect(a.bounds, b.bounds) && regionOverlap(a, b) > EPS ** 2;
}

// These checks describe likely design issues without changing file validity.
export function checkDesign(house: HouseFile): Finding[] {
  const findings: Finding[] = [];
  if (!house.levels.length)
    return [{ message: 'Chưa có tầng. Thêm tầng để bắt đầu vẽ.' }];
  const layers = house.levels.map((level) => {
    const walls = house.walls.filter((w) => w.levelId === level.id);
    const rooms = house.rooms.filter((r) => r.levelId === level.id);
    const outlines = detectFaces(walls);
    if (!rooms.length)
      findings.push({
        message:
          level.name +
          (walls.length
            ? ' chưa khai báo phòng. Chỉ có thể ước tính vùng kín từ tường.'
            : ' chưa có phòng hoặc tường để kiểm tra.'),
        level: level.id,
      });
    const surfaces = rooms.length
      ? rooms.map((r) => ({ ...region(r), id: r.id }))
      : outlines.map((p) => ({ ...region(p), id: undefined }));
    const objects = house.furniture
      .filter(
        (f) =>
          f.levelId === level.id &&
          f.kind !== 'person' &&
          (f.elevation ?? 0) < 1.65 &&
          !(f.kind === 'paver' && f.size[2] <= 0.08),
      )
      .map((item) => ({
        ...region({ polygon: closed(furnitureFootprint(item)) }),
        item,
      }));
    const levelMap = new Map(house.levels.map((l) => [l.id, l]));
    const access: Point2D[] = house.stairs.flatMap((s) => {
      if (s.levelId !== level.id && s.toLevelId !== level.id) return [];
      const from = levelMap.get(s.levelId);
      const to = levelMap.get(s.toLevelId);
      if (!from || !to) return [s.position];
      const rise = to.elevation - stairStart(s, from).elevation;
      const travel = stairTravel(s, rise);
      if (travel.heights.length === 0) return [s.position];
      return [
        s.position,
        ...(s.levelId === level.id ? [travel.landing(true, 0.25)] : []),
        ...(s.toLevelId === level.id ? [travel.landing(false, 0.25)] : []),
      ];
    });
    const wallMap = new Map(walls.map((w) => [w.id, w]));
    for (const door of house.openings) {
      const wall = wallMap.get(door.wallId);
      if (!wall || door.type !== 'door') continue;
      const length = wallLength(wall);
      const point = (side: number, along = 0): Point2D => {
        const [x, y] = pointOnWall(wall, door.offset + along);
        return [
          x - (side * (wall.end[1] - wall.start[1])) / length,
          y + (side * (wall.end[0] - wall.start[0])) / length,
        ];
      };
      const half = door.width / 2 - openingFrameRail(door.width, door.height),
        reach = wall.thickness / 2 + 0.4;
      const zone = region({
        polygon: closed([
          point(-reach, -half),
          point(reach, -half),
          point(reach, half),
          point(-reach, half),
        ]),
      });
      for (const obstruction of objects.filter((o) => intersects(o, zone)))
        findings.push({
          message:
            level.name +
            ' · ' +
            (obstruction.item.name ?? obstruction.item.id) +
            ' lấn vùng 40 cm trước hoặc sau cửa ' +
            door.id +
            '. Kiểm tra lối đi.',
          level: level.id,
          target: { kind: 'furniture', id: obstruction.item.id },
        });
      access.push(
        point(wall.thickness / 2 + 0.05),
        point(-wall.thickness / 2 - 0.05),
      );
    }
    // Test a direct doorway or stair into a closed cell. Open plans are allowed.
    for (const outline of outlines) {
      if (access.some((p) => roomContains(outline, p))) continue;
      const cell = region(outline);
      const room = surfaces.find((r) => r.id && intersects(cell, r));
      if (!room?.id) continue;
      findings.push({
        level: level.id,
        target: { kind: 'rooms', id: room.id },
        message:
          level.name +
          ' · ' +
          rooms.find((r) => r.id === room.id)!.name +
          ' nằm trong vùng tường kín chưa thấy cửa đi hoặc thang.',
      });
    }
    return { level, surfaces };
  });
  for (const [i, a] of layers.entries())
    for (const b of layers.slice(0, i)) {
      const top = Math.min(
        a.level.elevation + a.level.height,
        b.level.elevation + b.level.height,
      );
      const base = Math.max(
        a.level.elevation - a.level.floorThickness,
        b.level.elevation - b.level.floorThickness,
      );
      if (top - base <= EPS) continue;
      const crossing = a.surfaces.find((s) =>
        b.surfaces.some((t) => intersects(s, t)),
      );
      if (!crossing) continue;
      findings.push({
        level: a.level.id,
        target: crossing.id ? { kind: 'rooms', id: crossing.id } : undefined,
        message:
          a.level.name +
          ' và ' +
          b.level.name +
          ' có vùng sàn chồng nhau theo hình chiếu, khoảng cao độ giao nhau ' +
          Number((top - base).toFixed(3)).toLocaleString('vi-VN') +
          ' m. Kiểm tra cao độ và chiều cao tầng.',
      });
    }
  return findings;
}
