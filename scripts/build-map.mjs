// 배송 지도의 땅 그림(apps/backoffice/public/map/*.svg)을 만듭니다.
// 쓰는 법: node scripts/build-map.mjs <world-atlas의 land-50m.json>
// 자료는 Natural Earth(공유 저작물)입니다. 지도를 바꿀 때만 돌리고, 결과 파일을 커밋합니다.
// 범위와 너비는 widgets/delivery-map/model/projection.ts의 FRAMES와 같아야 합니다(시험이 확인).
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const FRAMES = {
  world: {
    width: 866,
    west: -26,
    east: 324,
    north: 71,
    south: -45,
    digits: 1,
    step: 0.8,
    smallest: 1.6,
  },
  korea: {
    width: 250,
    west: 124.6,
    east: 130.4,
    north: 38.95,
    south: 32.6,
    digits: 1,
    step: 0.4,
    smallest: 1,
  },
};
const [source] = process.argv.slice(2);
if (!source) throw new Error('land-50m.json 경로를 적어 주세요.');
const topo = JSON.parse(await readFile(source, 'utf8'));
const { scale, translate } = topo.transform;

// TopoJSON의 호(arc)는 앞 점과의 차이로 적혀 있어, 더해 가며 경도·위도로 풉니다.
const arcs = topo.arcs.map((arc) => {
  let x = 0;
  let y = 0;
  return arc.map(([dx, dy]) => {
    x += dx;
    y += dy;
    return [x * scale[0] + translate[0], y * scale[1] + translate[1]];
  });
});
const ring = (indexes) =>
  indexes.flatMap((index, i) => {
    const points = index < 0 ? [...arcs[~index]].reverse() : arcs[index];
    return i ? points.slice(1) : points;
  });
const polygons = topo.objects.land.geometries.flatMap((geometry) =>
  geometry.type === 'Polygon' ? [geometry.arcs] : geometry.arcs,
);
const mercator = (lat) =>
  (Math.log(Math.tan(Math.PI / 4 + (Math.max(-80, Math.min(80, lat)) * Math.PI) / 360)) * 180) /
  Math.PI;

await mkdir('apps/backoffice/public/map', { recursive: true });
for (const [name, frame] of Object.entries(FRAMES)) {
  const k = frame.width / (frame.east - frame.west);
  const top = mercator(frame.north);
  const height = Math.round((top - mercator(frame.south)) * k);
  const parts = [];
  // 경도가 이어지게 풀어 왼쪽·가운데·오른쪽에 세 번 놓고, 틀 밖의 것은 버립니다.
  for (const turn of [-360, 0, 360]) {
    for (const polygon of polygons) {
      for (const indexes of polygon) {
        let before = null;
        let shift = 0;
        const points = ring(indexes).map(([lon, lat]) => {
          if (before !== null && lon - before > 180) shift -= 360;
          if (before !== null && lon - before < -180) shift += 360;
          before = lon;
          return [(lon + shift + turn - frame.west) * k, (top - mercator(lat)) * k];
        });
        const xs = points.map((p) => p[0]);
        const ys = points.map((p) => p[1]);
        const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
        if (box[2] < 0 || box[0] > frame.width || box[3] < 0 || box[1] > height) continue;
        // 점처럼 작은 섬은 용량만 늘려 뺍니다.
        if (box[2] - box[0] < frame.smallest && box[3] - box[1] < frame.smallest) continue;
        const near = (value, max) => Math.max(-20, Math.min(max + 20, value)).toFixed(frame.digits);
        // 화면에서 구별되지 않을 만큼 가까운 점은 건너뜁니다.
        let kept = null;
        const thinned = points.filter((point, i) => {
          const last = i === points.length - 1;
          if (kept && !last && Math.hypot(point[0] - kept[0], point[1] - kept[1]) < frame.step)
            return false;
          kept = point;
          return true;
        });
        const text = thinned
          .map(([x, y]) => `${Number(near(x, frame.width))} ${Number(near(y, height))}`)
          .filter((point, i, all) => point !== all[i - 1]);
        if (text.length > 2) parts.push(`M${text.join('L')}Z`);
      }
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${frame.width} ${height}"><path d="${parts.join('')}" fill="#d5dde0" stroke="#aebbc0" stroke-width=".7" fill-rule="evenodd"/></svg>\n`;
  await writeFile(`apps/backoffice/public/map/${name}.svg`, svg);
  console.log(name, frame.width, height, `${(svg.length / 1024).toFixed(0)}KB`);
}
