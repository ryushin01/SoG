/** 지도의 범위와 좌표 바꾸기(메르카토르). 땅 그림(public/map/*.svg, scripts/build-map.mjs)과 같은 값입니다. */
export interface Frame {
  src: string;
  width: number;
  height: number;
  west: number;
  east: number;
  north: number;
  south: number;
}

/** 세계 지도는 태평양을 가운데 둬 서울에서 미주로 가는 길이 끊기지 않습니다. */
export const FRAMES = {
  world: {
    src: 'map/world.svg',
    width: 866,
    height: 378,
    west: -26,
    east: 324,
    north: 71,
    south: -45,
  },
  korea: {
    src: 'map/korea.svg',
    width: 250,
    height: 338,
    west: 124.6,
    east: 130.4,
    north: 38.95,
    south: 32.6,
  },
} as const satisfies Record<string, Frame>;

const mercator = (lat: number) =>
  (Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * 180) / Math.PI;

export type Point = readonly [x: number, y: number];

export function project(frame: Frame, place: { lat: number; lon: number }): Point {
  const scale = frame.width / (frame.east - frame.west);
  const lon = place.lon < frame.west ? place.lon + 360 : place.lon;
  return [(lon - frame.west) * scale, (mercator(frame.north) - mercator(place.lat)) * scale];
}
