/**
 * games/lode-runner-cube-3d/levels3d.js
 * ============================================================================
 * Mancity Classic Game Runner (v4.0) — 3D 피라미드 가변 크기 · 다층 벽돌 · 100스테이지 생성기
 * ----------------------------------------------------------------------------
 * [좌표계 안내 (Three.js 표준 오른손 좌표계)]
 * - x : 0 ~ width - 1   (왼쪽 -> 오른쪽)
 * - y : 0 ~ height - 1  (기반암 y=0 -> 최상층 옥상 y=height-1)
 * - z : 0 ~ depth - 1   (안쪽/북쪽 z=0 -> 앞쪽/남쪽 z=depth-1)
 *
 * [v4.0 챕터별 성장 규칙 (5개 챕터 × 20스테이지 = 총 100스테이지)]
 * - Ch 1 (01~20): 11×11 → 19×19 | 2층 → 3층 → 4층 | 벽돌 1겹 | 가드 1~3명 | 울펜 충전 1회
 * - Ch 2 (21~40): 15×15 → 25×25 | 2층 → 3층 → 4층 | 벽돌 2겹 | 가드 2~4명 | 울펜 충전 2회
 * - Ch 3 (41~60): 17×17 → 27×27 | 3층 → 4층(+로프)| 벽돌 2겹 | 가드 3~5명 | 울펜 충전 3회
 * - Ch 4 (61~80): 19×19 → 29×29 | 3층 → 4층(+로프)| 벽돌 2~3겹| 가드 4~6명 | 울펜 충전 4회
 * - Ch 5 (81~100):21×21 → 31×31 | 4층 풀 피라미드  | 벽돌 3겹 | 가드 5~7명 | 울펜 충전 5회
 *
 * [3D 타일 기호 표]
 * - '.' : 빈 공간 (공기)
 * - '#' : 파괴 가능한 3D 벽돌 (1~3겹 다층 굴착 대상)
 * - '@' : 파괴 불가능한 티타늄 기반암 / 외곽 장갑벽
 * - 'H' : 360도 3D 중앙 기둥 사다리 (다층 벽돌 슬래브 관통)
 * - '-' : X축 방향 에너지 로프 (좌우 이동)
 * - '|' : Z축 방향 에너지 로프 (앞뒤 이동)
 * - '+' : X/Z 교차 3D 에너지 로프 노드 (4방향 이동)
 * - 'S' : 탈출 광선 사다리 (모든 금괴 수집 후 활성화 -> 테트리스 관문)
 * - 'G' : 3D 금괴 스폰 위치 (해당 칸은 빈 공간으로 파싱)
 * - 'W' : 울펜슈타인 3D 특수 모드 충전 아이템 박스 (+1회, 선택형 전략 아이템)
 * - 'P' : 플레이어 시작 위치 (해당 칸은 빈 공간으로 파싱)
 * - 'E' : 3D 추격 가드 시작 위치 (해당 칸은 빈 공간으로 파싱)
 * ============================================================================
 */

export const TOTAL_PLANNED_STAGES_3D = 100;
export const TOTAL_IMPLEMENTED_STAGES_3D = 100;

export const TILE3D = Object.freeze({
  EMPTY: '.',
  BRICK: '#',
  SOLID: '@',
  LADDER: 'H',
  ROPE_X: '-',
  ROPE_Z: '|',
  ROPE_CROSS: '+',
  ESCAPE_LADDER: 'S',
  GOLD: 'G',
  WOLF_ITEM: 'W',
  PLAYER: 'P',
  GUARD: 'E'
});

/**
 * 5개 3D 피라미드 챕터 컬러 팔레트 및 성장 규격
 * - 각 챕터마다 최소/최대 홀수 맵 크기, 기본 울펜 3D 충전 횟수, 파워 모드 지속 시간을 정의합니다.
 */
export const CHAPTER_THEMES_3D = [
  {
    id: 'neon-core',
    index: 0,
    chapterNumber: 1,
    name: '네온 코어 타워',
    shortName: '사이버 시안',
    rangeLabel: 'STAGE 01 - 20',
    minWidth: 11,
    maxWidth: 19,
    wolfStartCharges: 1,
    powerDuration: 8.0,
    primaryCss: '#00f0ff',
    primaryHex: 0x00f0ff,
    secondaryHex: 0x38bdf8,
    accentHex: 0xf472b6,
    bgHex: 0x0b1730,
    fogHex: 0x0d1b38,
    brickHex: 0x4f9cf9,
    brickEdgeHex: 0x93c5fd,
    brickMortarHex: 0x1e3a6e,
    solidHex: 0x64748b,
    solidEdgeHex: 0xcbd5e1,
    pedestalHex: 0x142447,
    gridLineCss: 'rgba(56, 189, 248, 0.24)',
    lightHex: 0xcffafe
  },
  {
    id: 'solar-pyramid',
    index: 1,
    chapterNumber: 2,
    name: '솔라 피라미드 볼트',
    shortName: '솔라 앰버',
    rangeLabel: 'STAGE 21 - 40',
    minWidth: 15,
    maxWidth: 25,
    wolfStartCharges: 2,
    powerDuration: 7.2,
    primaryCss: '#fbbf24',
    primaryHex: 0xfbbf24,
    secondaryHex: 0xfb923c,
    accentHex: 0x38bdf8,
    bgHex: 0x1f140c,
    fogHex: 0x26180f,
    brickHex: 0xe6953e,
    brickEdgeHex: 0xfde68a,
    brickMortarHex: 0x5c3412,
    solidHex: 0x78716c,
    solidEdgeHex: 0xe7e5e4,
    pedestalHex: 0x301e12,
    gridLineCss: 'rgba(251, 191, 36, 0.24)',
    lightHex: 0xfef3c7
  },
  {
    id: 'emerald-garden',
    index: 2,
    chapterNumber: 3,
    name: '에메랄드 행잉 가든',
    shortName: '에메랄드 매트릭스',
    rangeLabel: 'STAGE 41 - 60',
    minWidth: 17,
    maxWidth: 27,
    wolfStartCharges: 3,
    powerDuration: 6.5,
    primaryCss: '#34d399',
    primaryHex: 0x34d399,
    secondaryHex: 0x2dd4bf,
    accentHex: 0xfbbf24,
    bgHex: 0x081e1a,
    fogHex: 0x0b2621,
    brickHex: 0x2eb886,
    brickEdgeHex: 0xa7f3d0,
    brickMortarHex: 0x114738,
    solidHex: 0x5b706b,
    solidEdgeHex: 0xcadbd7,
    pedestalHex: 0x102f28,
    gridLineCss: 'rgba(52, 211, 153, 0.24)',
    lightHex: 0xd1fae5
  },
  {
    id: 'amethyst-labyrinth',
    index: 3,
    chapterNumber: 4,
    name: '아메시스트 라비린스',
    shortName: '아메시스트 스파이어',
    rangeLabel: 'STAGE 61 - 80',
    minWidth: 19,
    maxWidth: 29,
    wolfStartCharges: 4,
    powerDuration: 6.0,
    primaryCss: '#c084fc',
    primaryHex: 0xc084fc,
    secondaryHex: 0xf472b6,
    accentHex: 0x38bdf8,
    bgHex: 0x180f2b,
    fogHex: 0x201438,
    brickHex: 0x9b6df2,
    brickEdgeHex: 0xe9d5ff,
    brickMortarHex: 0x3e226e,
    solidHex: 0x6f6885,
    solidEdgeHex: 0xd8d3e8,
    pedestalHex: 0x281847,
    gridLineCss: 'rgba(192, 132, 252, 0.24)',
    lightHex: 0xf3e8ff
  },
  {
    id: 'crimson-citadel',
    index: 4,
    chapterNumber: 5,
    name: '크림슨 시타델 코어',
    shortName: '크림슨 시타델',
    rangeLabel: 'STAGE 81 - 100',
    minWidth: 21,
    maxWidth: 31,
    wolfStartCharges: 5,
    powerDuration: 5.5,
    primaryCss: '#fb7185',
    primaryHex: 0xfb7185,
    secondaryHex: 0xf97316,
    accentHex: 0x38bdf8,
    bgHex: 0x230d16,
    fogHex: 0x2b101b,
    brickHex: 0xe55b78,
    brickEdgeHex: 0xfecdd3,
    brickMortarHex: 0x5e1c2b,
    solidHex: 0x73636c,
    solidEdgeHex: 0xe2d6dd,
    pedestalHex: 0x381523,
    gridLineCss: 'rgba(251, 113, 133, 0.24)',
    lightHex: 0xffe4e6
  }
];

const CHAPTER_STAGE_PREFIXES = [
  ['네온', '사이버', '펄스', '벡터', '아크', '볼트', '프리즘', '글로우', '코어', '스파크'],
  ['솔라', '앰버', '선버스트', '황금', '피라미드', '오벨리스크', '지구라트', '스핑크스', '래디언스', '선셋'],
  ['에메랄드', '버던트', '제이드', '가든', '스카이', '캐노피', '매트릭스', '오아시스', '바이탈', '클러스터'],
  ['아메시스트', '크리스탈', '라비린스', '스파이어', '보이드', '미스틱', '오라', '네뷸라', '스펙트럼', '아스트랄'],
  ['크림슨', '시타델', '인페르노', '오버로드', '타이탄', '도미니온', '에이펙스', '파이널', '제니스', '코어']
];

const CHAPTER_STAGE_SUFFIXES = [
  ['미로', '회랑', '타워', '성소', '게이트', '요새', '테라스', '볼트', '아트리움', '챔버'],
  ['지구라트', '신전', '회랑', '성채', '제단', '피라미드', '테라스', '금고', '아치', '광장'],
  ['정원', '브릿지', '로프웨이', '회랑', '타워', '스파이어', '공중정원', '테라스', '아트리움', '성소'],
  ['미궁', '첨탑', '성소', '회랑', '요새', '라비린스', '아치', '챔버', '전망대', '코어'],
  ['성채', '왕좌', '심장부', '요새', '결계', '시타델', '관문', '첨탑', '아레나', '최종탑']
];

/** 기존 import 하위 호환용 심볼 (v4.0에서는 1~100 전 스테이지가 통합 생성기로 일관 빌드됨) */
export const PROTOTYPE_STAGES_3D = [];

export function getChapterTheme3DByIndex(idx) {
  const safe = ((idx % CHAPTER_THEMES_3D.length) + CHAPTER_THEMES_3D.length) % CHAPTER_THEMES_3D.length;
  return CHAPTER_THEMES_3D[safe];
}

export function getChapterTheme3DForStage(stageNumber) {
  const chapterIdx = Math.min(
    CHAPTER_THEMES_3D.length - 1,
    Math.floor((Math.max(1, stageNumber) - 1) / 20)
  );
  return CHAPTER_THEMES_3D[chapterIdx];
}

/** 결정론적 시드 난수 생성기 (Mulberry32) */
function createSeededRng(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

function createBlankPlane(size, fill = '.') {
  return Array.from({ length: size }, () => Array.from({ length: size }, () => fill));
}

/** 1층(f1) 2D 격자에서 시작점과 목표점 사이 벽돌을 뚫어 100% 연결 보장 */
function carveCorridor2D(plane, x0, z0, x1, z1) {
  let cx = x0;
  let cz = z0;
  while (cx !== x1) {
    if (plane[cz][cx] === '#') plane[cz][cx] = '.';
    cx += cx < x1 ? 1 : -1;
  }
  while (cz !== z1) {
    if (plane[cz][cx] === '#') plane[cz][cx] = '.';
    cz += cz < z1 ? 1 : -1;
  }
  if (plane[z1][x1] === '#') plane[z1][x1] = '.';
}

/** 2D 도달성 BFS 계산 (true/false boolean 행렬 반환) */
function computeReachable2D(plane, startX, startZ, isPassableFn) {
  const H = plane.length;
  const W = plane[0].length;
  const visited = Array.from({ length: H }, () => Array(W).fill(false));
  if (startX < 0 || startX >= W || startZ < 0 || startZ >= H) return visited;
  if (!isPassableFn(startX, startZ)) return visited;
  const q = [[startX, startZ]];
  visited[startZ][startX] = true;
  let head = 0;
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ];
  while (head < q.length) {
    const [cx, cz] = q[head++];
    for (const [dx, dz] of dirs) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx < 0 || nx >= W || nz < 0 || nz >= H || visited[nz][nx]) continue;
      if (!isPassableFn(nx, nz)) continue;
      visited[nz][nx] = true;
      q.push([nx, nz]);
    }
  }
  return visited;
}

/** 에너지 로프 배치 헬퍼: 가로('-')와 세로('|')가 교차하면 자동으로 '+'(ROPE_CROSS)로 병합 */
function setRopeTile(plane, x, z, dirChar) {
  const cur = plane[z][x];
  if (cur === 'H' || cur === 'S' || cur === '#' || cur === '@') return;
  if (cur === '.') {
    plane[z][x] = dirChar;
  } else if ((cur === '-' && dirChar === '|') || (cur === '|' && dirChar === '-')) {
    plane[z][x] = '+';
  }
}

/** 홀수 강제 보정 유틸리티 */
function toOdd(n, minVal = 5, maxVal = 31) {
  let v = Math.max(minVal, Math.min(maxVal, Math.round(n)));
  if (v % 2 === 0) {
    v = v + 1 <= maxVal ? v + 1 : v - 1;
  }
  return Math.max(minVal, v);
}

/**
 * 피라미드 층별 가로×세로 폭 배열(모두 홀수, 위층일수록 자연스럽게 수축) 계산
 * - 예) W=11, 2층, 1겹 -> [11, 7]
 * - 예) W=15, 3층, 2겹 -> [15, 11, 7]
 * - 예) W=25, 4층, 2겹 -> [25, 19, 13, 7]
 * - 예) W=31, 4층, 3겹 -> [31, 23, 15, 9]
 */
function computePyramidFloorSizes(baseWidth, floors, slabThickness) {
  const sizes = [baseWidth];
  // 2겹/3겹 다단 굴착을 위해 상층도 여유 폭 확보 (최소 5, 2겹 이상은 가급적 7~9)
  const idealTop =
    slabThickness >= 3
      ? Math.min(9, baseWidth - 2 * (floors - 1))
      : slabThickness === 2
        ? Math.min(7, baseWidth - 2 * (floors - 1))
        : baseWidth >= 19
          ? 7
          : 5;
  const topSize = toOdd(Math.max(5, idealTop), 5, baseWidth - 2 * (floors - 1));

  for (let f = 1; f < floors; f += 1) {
    if (f === floors - 1) {
      sizes.push(topSize);
    } else {
      const ratio = f / (floors - 1);
      // 1층 외벽(2칸)을 감안해 2층은 최소 baseWidth - 4부터 시작
      const raw = (baseWidth - 2) + (topSize - (baseWidth - 2)) * ratio;
      const prevSize = sizes[f - 1];
      const minAllowed = topSize + 2 * (floors - 1 - f);
      const maxAllowed = prevSize - 2;
      const clamped = Math.max(minAllowed, Math.min(maxAllowed, raw));
      sizes.push(toOdd(clamped, minAllowed, maxAllowed));
    }
  }
  return sizes;
}

/**
 * 층별 카메라 프로필 목록 생성 (가변 층간 벽돌 두께 slabThickness & 맵 크기 W 대응)
 * - activeY: 플레이어가 해당 층 바닥에 서 있을 때의 정확한 y 좌표
 * - slabBottomY ~ slabTopY: 해당 층 발밑 벽돌 슬래브 구간 (1층은 기반암 y=0)
 * - distance: 맵 크기(W)와 층 폭에 비례해 카메라가 한눈에 피라미드를 담도록 자동 보정
 */
export function buildFloorProfiles3D(
  floorAngles,
  slabThickness = 1,
  mapWidth = 17,
  floorSizes = null
) {
  const angles = Array.isArray(floorAngles) && floorAngles.length > 0 ? floorAngles : [0, 15, 60];
  const thick = Math.max(1, Math.min(3, slabThickness | 0));
  const sizeScale = Math.max(0.76, Math.min(1.65, mapWidth / 17));

  return angles.map((pitchDeg, idx) => {
    const floorNum = idx + 1;
    const isFps = idx === 0;
    const isTop = idx === angles.length - 1;
    const activeY = 1 + idx * (thick + 1);
    const slabBottomY = idx === 0 ? 0 : activeY - thick;
    const slabTopY = activeY - 1;
    const floorSize = Array.isArray(floorSizes) && floorSizes[idx] ? floorSizes[idx] : mapWidth;
    const baseDist = isFps ? 0 : isTop ? 16.5 : pitchDeg <= 20 ? 11.8 : 14.5;
    const distance = isFps ? 0 : Number((baseDist * sizeScale).toFixed(2));
    const modeLabel = isFps
      ? `${floorNum}F · 0° 1인칭 미로`
      : isTop
        ? `${floorNum}F · ${pitchDeg}° 옥상 성소`
        : `${floorNum}F · ${pitchDeg}° 회랑`;

    return {
      index: idx,
      floorNumber: floorNum,
      activeY,
      slabBottomY,
      slabTopY,
      slabThickness: idx === 0 ? 1 : thick,
      floorSize,
      pitchDeg,
      isFps,
      distance,
      label: modeLabel
    };
  });
}

/**
 * 스테이지 번호(1~100)에 대한 경량 메타데이터 계산
 * - 스테이지 선택 모달(100개 카드)에서 맵 크기·층수·벽돌 두께·테트리스 목표를 즉시 표시하는 데 사용합니다.
 */
export function getStageMeta3D(stageNumber) {
  const safeNum = Math.max(1, Math.min(TOTAL_IMPLEMENTED_STAGES_3D, parseInt(stageNumber, 10) || 1));
  const chapterIndex = Math.min(CHAPTER_THEMES_3D.length - 1, Math.floor((safeNum - 1) / 20));
  const chapterNumber = chapterIndex + 1;
  const localIdx = (safeNum - 1) % 20; // 0 ~ 19
  const theme = getChapterTheme3DByIndex(chapterIndex);
  const rng = createSeededRng(safeNum * 2654435761 + chapterNumber * 97);

  // 1) 챕터별 · 스테이지별 점진적 홀수 맵 크기 (Ch1: 11→19, Ch2: 15→25, Ch3: 17→27, Ch4: 19→29, Ch5: 21→31)
  const stepPairs = Math.max(1, (theme.maxWidth - theme.minWidth) / 2);
  const growthSteps = Math.round((localIdx / 19) * stepPairs);
  const width = toOdd(theme.minWidth + growthSteps * 2, theme.minWidth, theme.maxWidth);

  // 2) 스테이지 진행에 따른 층수 증가 (2층 입문 → 3층 중급 → 4층 최종 피라미드)
  let floors = 4;
  if (chapterNumber === 1) {
    floors = localIdx < 6 ? 2 : localIdx < 14 ? 3 : 4;
  } else if (chapterNumber === 2) {
    floors = localIdx < 4 ? 2 : localIdx < 12 ? 3 : 4;
  } else if (chapterNumber === 3) {
    floors = localIdx < 8 ? 3 : 4;
  } else if (chapterNumber === 4) {
    floors = localIdx < 5 ? 3 : 4;
  } else {
    floors = 4;
  }

  // 안전장치: 맵이 작을 때 4층이 과도하게 좁아지지 않도록 최소 폭 확보
  const floorAngles =
    floors === 2 ? [0, 30] : floors === 3 ? [0, 15, 60] : [0, 15, 45, 60];

  // 3) 층간 벽돌 슬래브 두께 (Ch1: 1겹 / Ch2~Ch3: 2겹 / Ch4 전반: 2겹 → 후반: 3겹 / Ch5: 3겹)
  let slabThickness = 1;
  if (chapterNumber === 1) slabThickness = 1;
  else if (chapterNumber === 2 || chapterNumber === 3) slabThickness = 2;
  else if (chapterNumber === 4) slabThickness = localIdx < 10 ? 2 : 3;
  else slabThickness = 3;

  const floorSizes = computePyramidFloorSizes(width, floors, slabThickness);
  const topWalkY = 1 + (floors - 1) * (slabThickness + 1);
  const height = topWalkY + 1;

  // 4) 공중 로프 도입 여부 (Ch3~Ch5의 4층 맵 또는 Ch2 후반 4층 맵)
  const hasRopes =
    floors >= 4 && (chapterNumber >= 3 || (chapterNumber === 2 && localIdx >= 14));

  // 5) 테트리스 최종 관문 목표 줄 수 (Stage 1~6 입문은 1줄로 부담 대폭 완화!)
  let tetrisTargetLines = 2;
  if (chapterNumber === 1) tetrisTargetLines = localIdx < 6 ? 1 : 2;
  else if (chapterNumber === 2) tetrisTargetLines = localIdx < 10 ? 2 : 3;
  else if (chapterNumber === 3) tetrisTargetLines = localIdx < 12 ? 3 : 4;
  else if (chapterNumber === 4) tetrisTargetLines = localIdx < 14 ? 3 : 4;
  else tetrisTargetLines = localIdx < 12 ? 4 : 5;

  // 6) 밸런스 파라미터 (1단계는 여유롭게, 5단계로 갈수록 팽팽하게)
  const progressRatio = (safeNum - 1) / 99;
  const guardSpeedRatio = Number((0.62 + progressRatio * 0.26).toFixed(3));
  const holeDuration = slabThickness === 1 ? 5.8 : slabThickness === 2 ? 9.2 : 13.0;
  const wolfStartCharges = theme.wolfStartCharges;
  const powerDuration = theme.powerDuration;

  // 7) 스테이지 이름 생성 (입문 1~3탄은 상징적인 타이틀 유지)
  const prefixes = CHAPTER_STAGE_PREFIXES[chapterIndex];
  const suffixes = CHAPTER_STAGE_SUFFIXES[chapterIndex];
  const pWord = prefixes[(localIdx + randInt(rng, 0, prefixes.length - 1)) % prefixes.length];
  const sWord = suffixes[(localIdx * 3 + randInt(rng, 0, suffixes.length - 1)) % suffixes.length];
  let name;
  if (safeNum === 1) name = '네온 입문 미로 타워';
  else if (safeNum === 2) name = '사이버 2층 볼트';
  else if (safeNum === 3) name = '프리즘 팩맨 회랑';
  else if (safeNum === 21) name = '솔라 이중벽돌 입문';
  else if (safeNum === 71) name = '아메시스트 심층 3단탑';
  else if (safeNum === 100) name = '크림슨 파이널 코어 100';
  else if (safeNum % 20 === 0) name = `${theme.shortName} 최종 관문`;
  else name = `${pWord} ${sWord}`;

  return {
    stageNumber: safeNum,
    chapterNumber,
    chapterIndex,
    name,
    theme,
    floors,
    floorAngles,
    floorSizes,
    slabThickness,
    width,
    height,
    depth: width,
    tetrisTargetLines,
    hasRopes,
    wolfStartCharges,
    guardSpeedRatio,
    holeDuration,
    powerDuration,
    isHandcrafted: safeNum <= 3
  };
}

/** 특정 챕터(0~4)의 20개 스테이지 메타 목록 반환 */
export function getChapterStagesMeta3D(chapterIndex) {
  const safeCh = Math.max(0, Math.min(CHAPTER_THEMES_3D.length - 1, chapterIndex | 0));
  const start = safeCh * 20 + 1;
  const list = [];
  for (let i = 0; i < 20; i += 1) {
    list.push(getStageMeta3D(start + i));
  }
  return list;
}

/** 생성된 스테이지 원시 데이터 캐시 */
const GENERATED_STAGE_CACHE = new Map();

/**
 * 스테이지 1~100 통합 결정론적 3D 피라미드 생성기 (v4.0)
 * - 가변 크기(11×11 ~ 31×31), 가변 층수(2~4층), 가변 벽돌 두께(1~3겹)를 모두 일반화하여
 *   모든 금괴·울펜 충전 박스·탈출구·가드 추격 경로·다단 굴착 히든 박스의 100% 유효성을 보장합니다.
 */
function generateProceduralStage3D(stageNumber) {
  if (GENERATED_STAGE_CACHE.has(stageNumber)) {
    return GENERATED_STAGE_CACHE.get(stageNumber);
  }

  const meta = getStageMeta3D(stageNumber);
  const {
    chapterNumber,
    chapterIndex,
    floors,
    floorAngles,
    floorSizes,
    slabThickness,
    width: W,
    height,
    tetrisTargetLines,
    hasRopes,
    wolfStartCharges,
    guardSpeedRatio,
    holeDuration,
    powerDuration,
    name
  } = meta;

  const localIdx = (stageNumber - 1) % 20;
  const rng = createSeededRng(stageNumber * 1103515245 + 12345 + slabThickness * 7919);
  const center = (W - 1) >> 1;

  // 각 층의 정확한 활동 높이(walkY), 슬래브 상·하단, 가로·세로 경계(minC..maxC) 계산
  const floorInfos = floorSizes.map((size, idx) => {
    const half = (size - 1) >> 1;
    const walkY = 1 + idx * (slabThickness + 1);
    const slabBottomY = idx === 0 ? 0 : walkY - slabThickness;
    const slabTopY = walkY - 1;
    return {
      index: idx,
      floorNumber: idx + 1,
      size,
      half,
      minC: center - half,
      maxC: center + half,
      walkY,
      slabBottomY,
      slabTopY
    };
  });

  // 3D 레이어 배열 초기화
  const planes = Array.from({ length: height }, () => createBlankPlane(W, '.'));

  // y = 0: W×W 티타늄 기반암 ('@')
  for (let z = 0; z < W; z += 1) {
    for (let x = 0; x < W; x += 1) {
      planes[0][z][x] = '@';
    }
  }

  // 헬퍼: 특정 층(fIdx >= 1)의 바닥 슬래브 전체 두께(slabBottomY..slabTopY)에 같은 타일 채우기
  const setSlabColumn = (fIdx, x, z, ch) => {
    const info = floorInfos[fIdx];
    for (let y = info.slabBottomY; y <= info.slabTopY; y += 1) {
      planes[y][z][x] = ch;
    }
  };

  // 헬퍼: lowerFloor -> upperFloor 로 올라가는 다층 관통 사다리 배치
  const placeVerticalLadder = (lowerIdx, upperIdx, lx, lz) => {
    const lowY = floorInfos[lowerIdx].walkY;
    const highY = floorInfos[upperIdx].walkY;
    // lower층 발밑이 허공이면 벽돌로 받침 (1층은 기반암 '@'이므로 제외)
    if (lowerIdx >= 1) {
      const lowDeckY = floorInfos[lowerIdx].slabTopY;
      if (planes[lowDeckY][lz][lx] === '.') {
        setSlabColumn(lowerIdx, lx, lz, '#');
      }
    }
    // lowY부터 highY-1까지(하층 통로 + 상층 슬래브 1~3겹 전체) 사다리 'H' 관통!
    for (let y = lowY; y < highY; y += 1) {
      planes[y][lz][lx] = 'H';
    }
    // 상층 착지 칸(highY)이 벽돌로 막혀 있으면 개방
    if (planes[highY][lz][lx] === '#') {
      planes[highY][lz][lx] = '.';
    }
  };

  // ==========================================================================
  // 1. 1층 (y = 1): W×W 울펜슈타인 × Pac-Man 대칭 미로 (초반 단순 → 후반 복잡)
  // ==========================================================================
  const f1 = planes[1];
  for (let i = 0; i < W; i += 1) {
    f1[0][i] = '@';
    f1[W - 1][i] = '@';
    f1[i][0] = '@';
    f1[i][W - 1] = '@';
  }

  // 1단계 초반은 벽 밀도를 낮춰 시원하고 쉽게, 후반/고챕터로 갈수록 복잡한 미로 형성
  const complexityProgress = Math.min(1, (chapterIndex * 0.22) + (localIdx / 19) * 0.28);
  const mazeDensity = stageNumber <= 3
    ? 0.14 + (stageNumber - 1) * 0.03
    : Math.min(0.45, 0.22 + complexityProgress * 0.45);
  const gridNodeProb = stageNumber <= 4 ? 0.55 : Math.min(0.95, 0.68 + complexityProgress * 0.4);

  for (let z = 2; z <= W - 3; z += 1) {
    for (let x = 2; x <= center; x += 1) {
      const mx = W - 1 - x;
      const isGridNode = x % 2 === 0 && z % 2 === 0;
      const placeWall = (isGridNode && rng() < gridNodeProb) || rng() < mazeDensity;
      if (placeWall) {
        f1[z][x] = '#';
        f1[z][mx] = '#';
      }
    }
  }

  // 외곽 순환 회랑 (x=1, W-2 / z=1, W-2) 완전 개방 — 팩맨식 시원한 도주 루프!
  for (let i = 1; i <= W - 2; i += 1) {
    f1[1][i] = '.';
    f1[W - 2][i] = '.';
    f1[i][1] = '.';
    f1[i][W - 2] = '.';
  }

  // 내부 순환 링 (맵 크기에 비례해 1~2개 링 개방)
  const ringOffset = Math.max(3, Math.floor((W - 2) * 0.28));
  const ringA = ringOffset;
  const ringB = W - 1 - ringOffset;
  if (ringA < center) {
    const openProb = stageNumber <= 6 ? 0.92 : 0.78;
    for (let i = 2; i <= W - 3; i += 1) {
      if (rng() < openProb) f1[ringA][i] = '.';
      if (rng() < openProb) f1[ringB][i] = '.';
      if (rng() < openProb) f1[i][ringA] = '.';
      if (rng() < openProb) f1[i][ringB] = '.';
    }
  }

  // 1단계 초반(01~06)은 중앙 십자 통로도 넓게 열어 길 찾기를 아주 직관적으로!
  if (chapterNumber === 1 && localIdx < 6) {
    for (let i = 1; i <= W - 2; i += 1) {
      f1[center][i] = '.';
      f1[i][center] = '.';
    }
  }

  // 플레이어 시작 지점: 남쪽 중앙 (center, 1, W - 2 또는 W - 3) & 정면 북쪽 진입 통로 확실히 개방!
  const playerX = center;
  const playerZ = W >= 13 ? W - 3 : W - 2;
  for (let dz = 0; dz <= 3; dz += 1) {
    const nz = playerZ - dz;
    if (nz >= 1) f1[nz][playerX] = '.';
  }
  if (playerX - 1 >= 1) {
    f1[playerZ][playerX - 1] = '.';
    if (playerZ - 1 >= 1) f1[playerZ - 1][playerX - 1] = '.';
  }
  if (playerX + 1 <= W - 2) {
    f1[playerZ][playerX + 1] = '.';
    if (playerZ - 1 >= 1) f1[playerZ - 1][playerX + 1] = '.';
  }

  // 1층→2층 사다리 배치 후보 (2층 영역 내부 코너/중앙 변에 2~4개 배치)
  const f2Info = floorInfos[1];
  const f1ToF2Presets = [
    [
      [f2Info.minC, f2Info.minC],
      [f2Info.maxC, f2Info.minC],
      [f2Info.minC, f2Info.maxC],
      [f2Info.maxC, f2Info.maxC]
    ],
    [
      [center, f2Info.minC],
      [f2Info.minC, center],
      [f2Info.maxC, center],
      [center, f2Info.maxC]
    ],
    [
      [f2Info.minC, f2Info.minC],
      [f2Info.maxC, f2Info.maxC],
      [f2Info.maxC, f2Info.minC],
      [f2Info.minC, f2Info.maxC]
    ]
  ];
  const rawF1Ladders = f1ToF2Presets[(stageNumber + chapterIndex) % f1ToF2Presets.length];
  // 2층 입문 스테이지는 2개~3개, 3~4층은 4개 배치 (플레이어 스폰과 겹치지 않게 필터링)
  const f1LadderLimit = floors === 2 ? 2 : W >= 17 ? 4 : 3;
  const f1Ladders = [];
  for (const [lx, lz] of rawF1Ladders) {
    if (f1Ladders.length >= f1LadderLimit) break;
    if (lx === playerX && lz === playerZ) continue;
    if (lx === playerX && lz === playerZ - 1) continue;
    f1Ladders.push([lx, lz]);
  }
  if (f1Ladders.length === 0) {
    f1Ladders.push([f2Info.minC, f2Info.minC], [f2Info.maxC, f2Info.minC]);
  }

  // 1층 사다리 인접 4방향 통로 개방
  for (const [lx, lz] of f1Ladders) {
    f1[lz][lx] = 'H';
    if (lx > 1 && f1[lz][lx - 1] === '#') f1[lz][lx - 1] = '.';
    if (lx < W - 2 && f1[lz][lx + 1] === '#') f1[lz][lx + 1] = '.';
    if (lz > 1 && f1[lz - 1][lx] === '#') f1[lz - 1][lx] = '.';
    if (lz < W - 2 && f1[lz + 1][lx] === '#') f1[lz + 1][lx] = '.';
  }

  // 1층 2D BFS 연결성 100% 보장
  const isF1Passable = (x, z) => f1[z][x] !== '@' && f1[z][x] !== '#';
  const f1MustReach = [
    ...f1Ladders,
    [1, 1],
    [W - 2, 1],
    [1, W - 2],
    [W - 2, W - 2],
    [center, center]
  ];
  let f1Reach = computeReachable2D(f1, playerX, playerZ, isF1Passable);
  for (const [tx, tz] of f1MustReach) {
    if (!f1Reach[tz][tx]) {
      carveCorridor2D(f1, playerX, playerZ, tx, tz);
      f1Reach = computeReachable2D(f1, playerX, playerZ, isF1Passable);
    }
  }

  // ==========================================================================
  // 2. 2층 ~ 최상층 피라미드 데크 (1~3겹 다층 벽돌 슬래브), 사다리, 로프 구축
  // ==========================================================================
  const floorLaddersUp = Array.from({ length: floors }, () => []);
  floorLaddersUp[0] = f1Ladders;
  const floorReachMaps = [f1Reach];

  for (let fIdx = 1; fIdx < floors; fIdx += 1) {
    const info = floorInfos[fIdx];
    const isTop = fIdx === floors - 1;
    const deckPlane = planes[info.slabTopY];
    const spacePlane = planes[info.walkY];

    // 2-1. 기본 바닥 슬래브 (slabBottomY..slabTopY 전체 1~3겹 벽돌 채우기)
    for (let z = info.minC; z <= info.maxC; z += 1) {
      for (let x = info.minC; x <= info.maxC; x += 1) {
        setSlabColumn(fIdx, x, z, '#');
      }
    }

    // 2-2. 중간층 입체 아트리움 / 공중 로프 변형 (최상층은 탄탄한 정상 성소로 유지)
    if (!isTop) {
      const useRopeLayer = hasRopes && fIdx === floors - 2 && info.size >= 7;
      if (useRopeLayer && stageNumber % 2 === 1) {
        // [교차 로프 스파이어 변형]: 4코너 섬 + 중앙 3×3 발판 유지, 사이 공간은 중공 + 교차 로프('+')!
        const cornerW = Math.max(2, Math.floor(info.size / 4));
        const cHalf = info.size >= 11 ? 2 : 1;
        for (let z = info.minC; z <= info.maxC; z += 1) {
          for (let x = info.minC; x <= info.maxC; x += 1) {
            const inCorner =
              (x < info.minC + cornerW && z < info.minC + cornerW) ||
              (x > info.maxC - cornerW && z < info.minC + cornerW) ||
              (x < info.minC + cornerW && z > info.maxC - cornerW) ||
              (x > info.maxC - cornerW && z > info.maxC - cornerW);
            const inCenter = Math.abs(x - center) <= cHalf && Math.abs(z - center) <= cHalf;
            if (!inCorner && !inCenter) {
              setSlabColumn(fIdx, x, z, '.');
            }
          }
        }
        // 외곽 둘레 및 중앙 십자 로프 배치 ('+' 자동 병합)
        for (let x = info.minC; x <= info.maxC; x += 1) {
          setRopeTile(spacePlane, x, info.minC, '-');
          setRopeTile(spacePlane, x, info.maxC, '-');
          setRopeTile(spacePlane, x, center, '-');
        }
        for (let z = info.minC; z <= info.maxC; z += 1) {
          setRopeTile(spacePlane, info.minC, z, '|');
          setRopeTile(spacePlane, info.maxC, z, '|');
          setRopeTile(spacePlane, center, z, '|');
        }
      } else if (info.size >= 9) {
        // 일반 중간층 채광 중공(Hollow Atrium) — 2~3겹 맵에서는 다단 굴착 영역을 넉넉히 남기기 위해 소형 채광창만 개방
        const hollowOff = Math.max(2, Math.floor(info.half * 0.55));
        const hollowStyle = (stageNumber + chapterNumber + fIdx) % 3;
        if (hollowStyle === 0) {
          const pts = [
            [center - hollowOff, center - hollowOff],
            [center + hollowOff, center - hollowOff],
            [center - hollowOff, center + hollowOff],
            [center + hollowOff, center + hollowOff]
          ];
          for (const [hx, hz] of pts) {
            setSlabColumn(fIdx, hx, hz, '.');
          }
        } else if (hollowStyle === 1) {
          for (let d = -1; d <= 1; d += 2) {
            setSlabColumn(fIdx, center + d * hollowOff, center - 1, '.');
            setSlabColumn(fIdx, center + d * hollowOff, center + 1, '.');
          }
          if (useRopeLayer) {
            for (let x = center - hollowOff; x <= center + hollowOff; x += 1) {
              setRopeTile(spacePlane, x, center - 1, '-');
              setRopeTile(spacePlane, x, center + 1, '-');
            }
          }
        } else {
          for (let d = -1; d <= 1; d += 2) {
            setSlabColumn(fIdx, center - 1, center + d * hollowOff, '.');
            setSlabColumn(fIdx, center + 1, center + d * hollowOff, '.');
          }
          if (useRopeLayer) {
            for (let z = center - hollowOff; z <= center + hollowOff; z += 1) {
              setRopeTile(spacePlane, center - 1, z, '|');
              setRopeTile(spacePlane, center + 1, z, '|');
            }
          }
        }
      }
    }

    // 2-3. 아래층(fIdx-1)에서 이 층(fIdx)으로 올라오는 사다리 관통 배치
    const incomingLadders = floorLaddersUp[fIdx - 1];
    for (const [lx, lz] of incomingLadders) {
      placeVerticalLadder(fIdx - 1, fIdx, lx, lz);
    }

    // 2-4. 다음 위층(fIdx+1)으로 올라가는 사다리 좌표 선정
    let outgoingLadders = [];
    if (!isTop) {
      const nextInfo = floorInfos[fIdx + 1];
      const isNextTop = fIdx + 1 === floors - 1;
      const nextPresets = isNextTop
        ? [
            [
              [center - 1, center],
              [center + 1, center]
            ],
            [
              [center, center - 1],
              [center, center + 1]
            ],
            [
              [nextInfo.minC, nextInfo.minC],
              [nextInfo.maxC, nextInfo.maxC]
            ],
            [
              [nextInfo.maxC, nextInfo.minC],
              [nextInfo.minC, nextInfo.maxC]
            ]
          ]
        : [
            [
              [nextInfo.minC, nextInfo.minC],
              [nextInfo.maxC, nextInfo.maxC]
            ],
            [
              [nextInfo.maxC, nextInfo.minC],
              [nextInfo.minC, nextInfo.maxC]
            ],
            [
              [nextInfo.minC, nextInfo.minC],
              [nextInfo.maxC, nextInfo.minC],
              [center, nextInfo.maxC]
            ],
            [
              [nextInfo.minC, nextInfo.maxC],
              [nextInfo.maxC, nextInfo.maxC],
              [center, nextInfo.minC]
            ]
          ];
      const chosen = nextPresets[(stageNumber + chapterIndex + fIdx) % nextPresets.length];
      outgoingLadders = chosen.filter(([lx, lz]) => !(lx === center && lz === center));
      for (const [lx, lz] of outgoingLadders) {
        // 사다리 발밑이 슬래브 벽돌인지 보장
        if (deckPlane[lz][lx] === '.') {
          setSlabColumn(fIdx, lx, lz, '#');
        }
      }
      floorLaddersUp[fIdx] = outgoingLadders;
    } else {
      // 최상층 중앙에 탈출 광선 사다리 'S' 배치 (발밑 벽돌 보장)
      if (deckPlane[center][center] === '.') {
        setSlabColumn(fIdx, center, center, '#');
      }
      spacePlane[center][center] = 'S';
    }

    // 2-5. 현재 층 2D 이동 가능성 보정 (바닥 '#' / 'H' / 공중 로프 포함)
    const isFloorWalkable = (x, z) => {
      if (x < info.minC || x > info.maxC || z < info.minC || z > info.maxC) return false;
      if (spacePlane[z][x] === '#' || spacePlane[z][x] === '@') return false;
      const below = deckPlane[z][x];
      const here = spacePlane[z][x];
      return (
        below === '#' ||
        below === 'H' ||
        here === '-' ||
        here === '|' ||
        here === '+'
      );
    };

    const anchor = incomingLadders[0];
    let fReach = computeReachable2D(deckPlane, anchor[0], anchor[1], isFloorWalkable);
    const mustConnect = isTop
      ? [...incomingLadders, [center, center]]
      : [...incomingLadders, ...outgoingLadders];

    for (const [tx, tz] of mustConnect) {
      if (!fReach[tz][tx]) {
        let cx = anchor[0];
        let cz = anchor[1];
        while (cx !== tx) {
          if (deckPlane[cz][cx] === '.') setSlabColumn(fIdx, cx, cz, '#');
          cx += cx < tx ? 1 : -1;
        }
        while (cz !== tz) {
          if (deckPlane[cz][cx] === '.') setSlabColumn(fIdx, cx, cz, '#');
          cz += cz < tz ? 1 : -1;
        }
        if (deckPlane[tz][tx] === '.') setSlabColumn(fIdx, tx, tz, '#');
        fReach = computeReachable2D(deckPlane, anchor[0], anchor[1], isFloorWalkable);
      }
    }

    // 2-6. 중간층 장식·전략 벽돌 기둥 추가 (스테이지가 올라갈수록 살짝 증가, 동선 비간섭 검증!)
    if (!isTop && info.size >= 9) {
      const maxPillars = chapterNumber === 1 && localIdx < 8 ? 1 : Math.min(5, 1 + chapterNumber);
      let placed = 0;
      const pillarOffset = Math.max(2, info.half - 1);
      const pillarCandidates = [
        [center - pillarOffset, center],
        [center + pillarOffset, center],
        [center, center - pillarOffset],
        [center, center + pillarOffset],
        [center - 2, center],
        [center + 2, center],
        [center, center - 2],
        [center, center + 2]
      ].sort(() => rng() - 0.5);

      for (const [px, pz] of pillarCandidates) {
        if (placed >= maxPillars) break;
        if (rng() > 0.55) continue;
        if (px < info.minC + 1 || px > info.maxC - 1 || pz < info.minC + 1 || pz > info.maxC - 1) continue;
        if (deckPlane[pz][px] !== '#' || spacePlane[pz][px] !== '.') continue;
        const nearAnyLadder = mustConnect.some(
          ([lx, lz]) => Math.abs(lx - px) + Math.abs(lz - pz) <= 1
        );
        if (nearAnyLadder) continue;
        spacePlane[pz][px] = '#';
        const checkReach = computeReachable2D(deckPlane, anchor[0], anchor[1], isFloorWalkable);
        if (mustConnect.every(([lx, lz]) => checkReach[lz][lx])) {
          placed += 1;
          fReach = checkReach;
        } else {
          spacePlane[pz][px] = '.';
        }
      }
    }

    floorReachMaps.push(fReach);
  }

  // ==========================================================================
  // 3. 점유 좌표 관리 및 아이템/금괴/가드 배치 헬퍼
  // ==========================================================================
  const occupied = new Set();
  const keyOf = (x, y, z) => `${x},${y},${z}`;
  occupied.add(keyOf(playerX, 1, playerZ));

  const placeItemTile = (x, y, z, tileChar) => {
    const k = keyOf(x, y, z);
    if (occupied.has(k)) return false;
    if (planes[y][z][x] !== '.') return false;
    const below = planes[y - 1][z][x];
    if (below !== '#' && below !== '@' && below !== 'H') return false;
    planes[y][z][x] = tileChar;
    occupied.add(k);
    return true;
  };

  // ==========================================================================
  // 4. 금괴(G) 배치 — 1층 첫 금괴(정면) + 층별 균형 배분
  // ==========================================================================
  // 1층 플레이어 정면 (playerX, 1, playerZ - 1): 시작 직후 전진으로 팩맨 빨간 파워 모드!
  placeItemTile(playerX, 1, playerZ - 1, 'G');

  // 1층 추가 금괴 (입문은 3~4개, 후반/대형맵은 5~7개)
  const f1GoldTarget =
    chapterNumber === 1 && localIdx < 6
      ? 3
      : Math.min(7, 4 + chapterIndex + (W >= 23 ? 1 : 0));
  const f1GoldCandidates = [
    [1, 1],
    [W - 2, 1],
    [1, W - 2],
    [W - 2, W - 2],
    [center, center],
    [center, 1],
    [1, center],
    [W - 2, center],
    [ringA, ringA],
    [ringB, ringA],
    [ringA, ringB],
    [ringB, ringB]
  ].sort(() => rng() - 0.5);

  let f1GoldCount = 1;
  for (const [gx, gz] of f1GoldCandidates) {
    if (f1GoldCount >= f1GoldTarget) break;
    if (gx < 1 || gx > W - 2 || gz < 1 || gz > W - 2) continue;
    if (!f1Reach[gz][gx]) continue;
    if (Math.abs(gx - playerX) + Math.abs(gz - playerZ) <= 2) continue;
    if (placeItemTile(gx, 1, gz, 'G')) f1GoldCount += 1;
  }

  // 2층 ~ 최상층 금괴 배치 (층마다 2~4개)
  for (let fIdx = 1; fIdx < floors; fIdx += 1) {
    const info = floorInfos[fIdx];
    const isTop = fIdx === floors - 1;
    const reach = floorReachMaps[fIdx];
    const targetCount = isTop
      ? chapterNumber >= 4
        ? 3
        : 2
      : fIdx === 1
        ? chapterNumber >= 3
          ? 4
          : 3
        : chapterNumber >= 4
          ? 3
          : 2;

    const candidates = [
      [info.minC, info.minC],
      [info.maxC, info.maxC],
      [info.maxC, info.minC],
      [info.minC, info.maxC],
      [center, info.minC],
      [center, info.maxC],
      [info.minC, center],
      [info.maxC, center],
      [info.minC + 1, info.minC + 1],
      [info.maxC - 1, info.maxC - 1],
      [info.maxC - 1, info.minC + 1],
      [info.minC + 1, info.maxC - 1]
    ].sort(() => rng() - 0.5);

    let count = 0;
    for (const [gx, gz] of candidates) {
      if (count >= targetCount) break;
      if (gx < info.minC || gx > info.maxC || gz < info.minC || gz > info.maxC) continue;
      if (planes[info.slabTopY][gz][gx] !== '#') continue;
      if (!reach[gz][gx]) continue;
      if (placeItemTile(gx, info.walkY, gz, 'G')) count += 1;
    }
    // 혹시 모자라면 해당 층 전체 스캔으로 최소 2개 보장
    if (count < 2) {
      for (let z = info.minC; z <= info.maxC && count < 2; z += 1) {
        for (let x = info.minC; x <= info.maxC && count < 2; x += 1) {
          if (planes[info.slabTopY][z][x] !== '#') continue;
          if (!reach[z][x]) continue;
          if (placeItemTile(x, info.walkY, z, 'G')) count += 1;
        }
      }
    }
  }

  // ==========================================================================
  // 5. 신규 특수 아이템: 울펜슈타인 3D 충전 박스 ('W') 배치
  // - 스테이지/챕터가 올라갈수록 생성 수 증가 (Ch1: 1개 -> Ch2: 2개 -> Ch3~4: 2~3개 -> Ch5: 3~4개)
  // ==========================================================================
  const wolfItemTarget =
    chapterNumber === 1
      ? localIdx < 10
        ? 1
        : 2
      : chapterNumber === 2
        ? 2
        : chapterNumber === 3
          ? localIdx < 10
            ? 2
            : 3
          : chapterNumber === 4
            ? 3
            : localIdx < 10
              ? 3
              : 4;

  let wolfItemsPlaced = 0;
  // 2층 이상(그리고 대형 맵은 1층 심부에도) 전략 위치에 분산 배치
  for (let pass = 0; pass < 3 && wolfItemsPlaced < wolfItemTarget; pass += 1) {
    // 2층 -> 3층 -> 1층 -> 최상층 순으로 고르게 배분
    const floorOrder = [];
    for (let f = 1; f < floors; f += 1) floorOrder.push(f);
    floorOrder.push(0);

    for (const fIdx of floorOrder) {
      if (wolfItemsPlaced >= wolfItemTarget) break;
      const info = floorInfos[fIdx];
      const reach = floorReachMaps[fIdx];
      const spots = [];
      const minBound = fIdx === 0 ? 1 : info.minC;
      const maxBound = fIdx === 0 ? W - 2 : info.maxC;

      for (let z = minBound; z <= maxBound; z += 1) {
        for (let x = minBound; x <= maxBound; x += 1) {
          if (!reach[z][x]) continue;
          if (planes[info.walkY][z][x] !== '.') continue;
          if (occupied.has(keyOf(x, info.walkY, z))) continue;
          const below = planes[info.walkY - 1][z][x];
          if (below !== '#' && below !== '@') continue;
          // 1층은 스폰 바로 옆 회피
          if (fIdx === 0 && Math.abs(x - playerX) + Math.abs(z - playerZ) < 4) continue;
          spots.push([x, z]);
        }
      }
      if (spots.length > 0) {
        const [wx, wz] = spots[Math.floor(rng() * spots.length)];
        if (placeItemTile(wx, info.walkY, wz, 'W')) {
          wolfItemsPlaced += 1;
        }
      }
    }
  }

  // ==========================================================================
  // 6. 플레이어(P) & 3D 추격 가드(E) 배치 (챕터·스테이지별 완만한 증가!)
  // ==========================================================================
  f1[playerZ][playerX] = 'P';

  const placeGuard = (x, y, z) => {
    const k = keyOf(x, y, z);
    if (occupied.has(k)) return false;
    if (planes[y][z][x] !== '.') return false;
    const below = planes[y - 1][z][x];
    if (below !== '#' && below !== '@') return false;
    planes[y][z][x] = 'E';
    occupied.add(k);
    return true;
  };

  // 챕터별 · 스테이지별 가드 목표 수
  // Ch1: 초반 1명(1층 1명!) → 중반 2명 → 후반 3명
  // Ch2: 2명 → 4명 | Ch3: 3명 → 5명 | Ch4: 4명 → 6명 | Ch5: 5명 → 7명
  const minGuardsByCh = [1, 2, 3, 4, 5];
  const maxGuardsByCh = [3, 4, 5, 6, 7];
  const totalGuardTarget = Math.round(
    minGuardsByCh[chapterIndex] +
      (localIdx / 19) * (maxGuardsByCh[chapterIndex] - minGuardsByCh[chapterIndex])
  );

  // 층별 가드 분배 (1층 최소 1명, 나머지는 2층·3층·1층에 순환 배분)
  const guardsPerFloor = Array(floors).fill(0);
  guardsPerFloor[0] = 1;
  let remainingGuards = Math.max(0, totalGuardTarget - 1);
  const distOrder = floors >= 4 ? [1, 0, 2, 1, 0, 2] : floors === 3 ? [1, 0, 1, 2, 0] : [1, 0, 1];
  let dPtr = 0;
  while (remainingGuards > 0) {
    const targetF = distOrder[dPtr % distOrder.length];
    guardsPerFloor[targetF] += 1;
    remainingGuards -= 1;
    dPtr += 1;
  }

  // 1층 가드 배치 (스폰에서 맨해튼 거리 최소 5 이상 확보해 시작 즉사 원천 차단)
  const minSpawnDist = W <= 11 ? 5 : 6;
  const f1GuardSpots = [];
  for (let z = 1; z <= W - 2; z += 1) {
    for (let x = 1; x <= W - 2; x += 1) {
      if (!f1Reach[z][x]) continue;
      if (f1[z][x] !== '.') continue;
      if (Math.abs(x - playerX) + Math.abs(z - playerZ) < minSpawnDist) continue;
      f1GuardSpots.push([x, z]);
    }
  }
  f1GuardSpots.sort(() => rng() - 0.5);
  let f1Placed = 0;
  for (const [gx, gz] of f1GuardSpots) {
    if (f1Placed >= guardsPerFloor[0]) break;
    if (placeGuard(gx, 1, gz)) f1Placed += 1;
  }

  // 2층 이상 가드 배치
  for (let fIdx = 1; fIdx < floors; fIdx += 1) {
    const need = guardsPerFloor[fIdx];
    if (need <= 0) continue;
    const info = floorInfos[fIdx];
    const reach = floorReachMaps[fIdx];
    const spots = [];
    for (let z = info.minC; z <= info.maxC; z += 1) {
      for (let x = info.minC; x <= info.maxC; x += 1) {
        if (!reach[z][x]) continue;
        if (planes[info.walkY][z][x] !== '.') continue;
        if (planes[info.slabTopY][z][x] !== '#') continue;
        spots.push([x, z]);
      }
    }
    spots.sort(() => rng() - 0.5);
    let placed = 0;
    for (const [gx, gz] of spots) {
      if (placed >= need) break;
      if (placeGuard(gx, info.walkY, gz)) placed += 1;
    }
  }

  // ==========================================================================
  // 7. 히든 박스(Hidden Box) 선정 — 표층(1단) + 심층 다단 굴착(2단/3단) 지원!
  // ==========================================================================
  const hiddenBoxes = [];

  // 안전한 워프 착지점 탐색 (대상 층의 '.' 빈 공간 + 발밑 '#' 또는 '@')
  const findSafeWarpTarget = (targetFloorIdx) => {
    const tInfo = floorInfos[targetFloorIdx];
    const tY = tInfo.walkY;
    const preferred = [
      [center, center - 1],
      [center - 1, center],
      [center + 1, center],
      [center, center + 1],
      [center - 1, center - 1],
      [center + 1, center + 1],
      [tInfo.minC, tInfo.minC],
      [tInfo.maxC, tInfo.maxC]
    ];
    for (const [wx, wz] of preferred) {
      if (wx < tInfo.minC || wx > tInfo.maxC || wz < tInfo.minC || wz > tInfo.maxC) continue;
      if (
        planes[tY][wz][wx] === '.' &&
        (planes[tY - 1][wz][wx] === '#' || planes[tY - 1][wz][wx] === '@')
      ) {
        return { x: wx, y: tY, z: wz };
      }
    }
    for (let z = tInfo.minC; z <= tInfo.maxC; z += 1) {
      for (let x = tInfo.minC; x <= tInfo.maxC; x += 1) {
        if (
          planes[tY][z][x] === '.' &&
          (planes[tY - 1][z][x] === '#' || planes[tY - 1][z][x] === '@')
        ) {
          return { x, y: tY, z };
        }
      }
    }
    return { x: center, y: tY, z: Math.max(tInfo.minC, center - 1) };
  };

  /**
   * 깊이 D(1, 2, 3)에 묻힌 벽돌 (hx, slabTopY - (D-1), hz)이 실제로 계단식 굴착 가능한지 검증
   * - depth=1: (hx, slabTopY, hz)가 '#'이고 위가 '.'이며 인접 1칸에서 서서 파기 가능
   * - depth=2: 표층~2단째가 모두 '#'이고, 인접 1방향으로 2칸 연속 '#' + 위 비어있어야
   *            (2칸 파고 내려가 2단째 옆칸을 파는 계단식 굴착 100% 가능!)
   * - depth=3: 인접 1방향으로 3칸 연속 '#' + 위 비어있어야 3단 계단식 굴착 가능!
   */
  const isMultiLayerDiggable = (fIdx, hx, hz, depth) => {
    const info = floorInfos[fIdx];
    const reach = floorReachMaps[fIdx];
    if (hx < info.minC || hx > info.maxC || hz < info.minC || hz > info.maxC) return false;
    if (!reach[hz][hx]) return false;

    const topY = info.slabTopY;
    const walkY = info.walkY;
    if (topY - (depth - 1) < info.slabBottomY) return false;

    // 목표 기둥 자체: 표층부터 depth 깊이까지 모두 '#'이고 위 통로(walkY)는 비어있어야 함
    if (planes[walkY][hz][hx] !== '.') return false;
    for (let d = 0; d < depth; d += 1) {
      if (planes[topY - d][hz][hx] !== '#') return false;
    }

    // 4방향 중 최소 1방향으로 계단식 진입로(depth칸 연속 벽돌 + 위 통로 비어있음) 확인
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ];
    return dirs.some(([dx, dz]) => {
      for (let step = 1; step <= depth; step += 1) {
        const nx = hx + dx * step;
        const nz = hz + dz * step;
        if (nx < info.minC || nx > info.maxC || nz < info.minC || nz > info.maxC) return false;
        const above = planes[walkY][nz][nx];
        const standOk = above === '.' || above === 'G' || above === 'W';
        if (!standOk) return false;
        // step < depth 칸은 내려갈 구멍이 되므로 depth - step 깊이까지 벽돌이어야 함
        // 마지막 step === depth 칸은 처음 서서 파는 발판이므로 표층 벽돌('#') 또는 사다리('H')이면 충분
        if (step < depth) {
          for (let d = 0; d < depth - step + 1; d += 1) {
            if (planes[topY - d][nz][nx] !== '#') return false;
          }
        } else {
          if (planes[topY][nz][nx] !== '#' && planes[topY][nz][nx] !== 'H') return false;
          if (!reach[nz][nx]) return false;
        }
      }
      return true;
    });
  };

  /** 특정 층(fIdx)에 원하는 깊이 목록(desiredDepths)대로 히든 박스 선정 */
  const pickHiddenBoxesForFloor = (fIdx, gameType, desiredDepths, warpFloorIdx, warpLabel) => {
    const info = floorInfos[fIdx];
    const warpTarget = findSafeWarpTarget(warpFloorIdx);
    const candidates = [];
    for (let z = info.minC; z <= info.maxC; z += 1) {
      for (let x = info.minC; x <= info.maxC; x += 1) {
        candidates.push([x, z]);
      }
    }
    candidates.sort(() => rng() - 0.5);

    const picked = [];
    for (let i = 0; i < desiredDepths.length; i += 1) {
      let chosenDepth = Math.min(slabThickness, desiredDepths[i]);
      let foundPos = null;

      // 목표 깊이로 우선 탐색, 불가 시 한 단계 얕은 깊이로 안전 폴백
      while (chosenDepth >= 1 && !foundPos) {
        for (const [hx, hz] of candidates) {
          if (picked.some((p) => Math.abs(p.x - hx) + Math.abs(p.z - hz) < 3)) continue;
          if (isMultiLayerDiggable(fIdx, hx, hz, chosenDepth)) {
            foundPos = [hx, hz];
            break;
          }
        }
        if (!foundPos) chosenDepth -= 1;
      }

      if (foundPos) {
        const [hx, hz] = foundPos;
        const targetY = info.slabTopY - (chosenDepth - 1);
        picked.push({ x: hx, z: hz });
        hiddenBoxes.push({
          id: `s${stageNumber}-f${info.floorNumber}-${i === 0 ? 'a' : 'b'}`,
          x: hx,
          y: targetY,
          z: hz,
          surfaceY: info.slabTopY,
          digDepth: chosenDepth,
          floorNumber: info.floorNumber,
          gameType,
          warpTarget: {
            ...warpTarget,
            floorNumber: floorInfos[warpFloorIdx].floorNumber,
            label: warpLabel
          }
        });
      }
    }
  };

  // 2층 히든 박스 (INVADERS):
  // - 2층 맵: 2층 -> 2층 탈출구 앞 보너스 워프
  // - 3~4층 맵: 2층 -> 3층 공간이동 워프
  // - 2겹 이상 맵은 1개는 표층(1단), 1개는 심층(2단 또는 3단)으로 다단 굴착 재미 제공!
  const f2WarpIdx = floors >= 3 ? 2 : 1;
  const f2WarpLabel =
    floors === 2 ? '2층 탈출구 앞' : floors === 3 ? '3층 정상 성소' : '3층 공중 회랑';
  const f2Depths =
    slabThickness === 1 ? [1, 1] : slabThickness === 2 ? [1, 2] : [2, 3];
  pickHiddenBoxesForFloor(1, 'INVADERS', f2Depths, f2WarpIdx, f2WarpLabel);

  // 3층 히든 박스 (GALAGA, 3층 이상 맵에서 생성):
  // - 3층 맵: 3층 -> 3층 탈출구 앞 보너스 워프
  // - 4층 맵: 3층 -> 4층 옥상 성소 공간이동 워프
  if (floors >= 3) {
    const f3WarpIdx = floors >= 4 ? 3 : 2;
    const f3WarpLabel = floors >= 4 ? '4층 옥상 성소' : '3층 탈출구 앞';
    const f3Depths =
      floors >= 4
        ? slabThickness === 1
          ? [1, 1]
          : slabThickness === 2
            ? [2, 1]
            : [3, 2]
        : [Math.min(2, slabThickness)];
    pickHiddenBoxesForFloor(2, 'GALAGA', f3Depths, f3WarpIdx, f3WarpLabel);
  }

  // 스테이지별 친절한 한국어 힌트
  const deepHint =
    slabThickness >= 3
      ? '벽돌이 3겹입니다! 2~3칸을 파고 내려가 심층 히든 박스를 발굴해 보세요.'
      : slabThickness === 2
        ? '벽돌이 2겹입니다! 2블록을 파고 구멍으로 내려가 아래층 히든 박스를 찾아보세요.'
        : '2층부터 방향키 1회=1칸 이동, 홀드=연속 이동, 빠른 2연타=땅 파기!';

  const hint =
    stageNumber === 1
      ? `입문 1단계 (${W}×${W} · 2층)! 1층 팩맨 파워 모드로 돌파하고 2층 방향키 2연타 굴착 & 테트리스 1줄에 도전하세요!`
      : `${W}×${W} · ${floors}층 · 벽돌 ${slabThickness}겹! ${deepHint}`;

  const rawStage = {
    stageNumber,
    name,
    themeIndex: chapterIndex,
    floorAngles,
    floorSizes,
    slabThickness,
    playerStartFacing: 'north',
    hint,
    tetrisTargetLines,
    wolfStartCharges,
    guardSpeedRatio,
    holeDuration,
    powerDuration,
    hiddenBoxes,
    width: W,
    height,
    depth: W,
    layers: planes.map((plane) => plane.map((row) => row.join('')))
  };

  GENERATED_STAGE_CACHE.set(stageNumber, rawStage);
  return rawStage;
}

/** 스테이지 번호(1~100)에 해당하는 원시 스테이지 정의 반환 */
export function getRawStage3D(stageNumber) {
  const safeNum = Math.max(
    1,
    Math.min(TOTAL_IMPLEMENTED_STAGES_3D, parseInt(stageNumber, 10) || 1)
  );
  return generateProceduralStage3D(safeNum);
}

/**
 * 3D 문자열 레이어 정의를 게임 엔진이 바로 사용할 수 있는 3차원 격자 배열(grid[y][z][x])과
 * 스폰 좌표 목록(금괴·울펜 충전 박스·가드), 층별 프로필(floorProfiles)로 파싱합니다.
 */
export function parseStage3D(stageNumber) {
  const raw = getRawStage3D(stageNumber);
  const { width, height, depth, layers } = raw;
  const slabThickness = raw.slabThickness || 1;

  const grid = [];
  let playerSpawn = null;
  const guardSpawns = [];
  const goldSpawns = [];
  const wolfItemSpawns = [];
  const escapeTiles = [];

  for (let y = 0; y < height; y += 1) {
    const plane = [];
    const rawLayer = layers[y] || [];
    for (let z = 0; z < depth; z += 1) {
      const rowStr = (rawLayer[z] || '').padEnd(width, '.');
      const rowArr = [];
      for (let x = 0; x < width; x += 1) {
        const ch = rowStr[x] || '.';
        if (ch === TILE3D.PLAYER) {
          playerSpawn = { x, y, z };
          rowArr.push(TILE3D.EMPTY);
        } else if (ch === TILE3D.GUARD) {
          guardSpawns.push({ x, y, z });
          rowArr.push(TILE3D.EMPTY);
        } else if (ch === TILE3D.GOLD) {
          goldSpawns.push({ x, y, z });
          rowArr.push(TILE3D.EMPTY);
        } else if (ch === TILE3D.WOLF_ITEM) {
          wolfItemSpawns.push({ x, y, z });
          rowArr.push(TILE3D.EMPTY);
        } else if (ch === TILE3D.ESCAPE_LADDER) {
          escapeTiles.push({ x, y, z });
          rowArr.push(TILE3D.ESCAPE_LADDER);
        } else {
          rowArr.push(ch);
        }
      }
      plane.push(rowArr);
    }
    grid.push(plane);
  }

  if (!playerSpawn) {
    playerSpawn = { x: (width - 1) >> 1, y: 1, z: depth - 2 };
  }

  const theme =
    typeof raw.themeIndex === 'number'
      ? getChapterTheme3DByIndex(raw.themeIndex)
      : getChapterTheme3DForStage(raw.stageNumber);

  const floorProfiles = buildFloorProfiles3D(
    raw.floorAngles,
    slabThickness,
    width,
    raw.floorSizes
  );

  return {
    stageNumber: raw.stageNumber,
    chapterNumber: Math.floor((raw.stageNumber - 1) / 20) + 1,
    name: raw.name,
    hint: raw.hint,
    width,
    height,
    depth,
    slabThickness,
    floorSizes: raw.floorSizes || [width],
    theme,
    floorAngles: raw.floorAngles || [0, 15, 60],
    floorProfiles,
    playerStartFacing: raw.playerStartFacing || 'north',
    grid,
    playerSpawn,
    guardSpawns,
    goldSpawns,
    wolfItemSpawns,
    escapeTiles,
    tetrisTargetLines: raw.tetrisTargetLines || 2,
    wolfStartCharges: raw.wolfStartCharges ?? 1,
    guardSpeedRatio: raw.guardSpeedRatio ?? 0.72,
    holeDuration: raw.holeDuration ?? 5.8,
    powerDuration: raw.powerDuration ?? 7.0,
    hiddenBoxes: (raw.hiddenBoxes || []).map((hb) => ({
      ...hb,
      warpTarget: { ...hb.warpTarget }
    }))
  };
}
