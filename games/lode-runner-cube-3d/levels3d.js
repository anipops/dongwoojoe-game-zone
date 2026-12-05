/**
 * games/lode-runner-cube-3d/levels3d.js
 * ============================================================================
 * Lode Runner: Cube 3D — 3D 복셀 좌표계, 5개 챕터 컬러 테마, 입체 큐브 레벨 파서
 * ----------------------------------------------------------------------------
 * [좌표계 안내 (Three.js 표준 오른손 좌표계와 일치)]
 * - x : 0 ~ width - 1  (왼쪽 -> 오른쪽)
 * - y : 0 ~ height - 1 (가장 아래 기반암 y=0 -> 가장 위 옥상 y=height-1)
 * - z : 0 ~ depth - 1  (안쪽/북쪽 z=0 -> 앞쪽/남쪽 z=depth-1)
 *
 * [3D 타일 기호 표]
 * - '.' : 빈 공간 (공기)
 * - '#' : 파괴 가능한 3D 벽돌 (앞·뒤·좌·우 4방향 굴착 대상)
 * - '@' : 파괴 불가능한 티타늄 기반암 / 장갑 블록
 * - 'H' : 360도 3D 중앙 기둥 사다리 (4면 어디서든 등반 가능)
 * - '-' : X축 방향 에너지 로프 (좌우 매달려 이동)
 * - '|' : Z축 방향 에너지 로프 (앞뒤 매달려 이동)
 * - '+' : X/Z 교차 3D 에너지 로프 노드 (4방향 매달려 이동)
 * - 'S' : 탈출 광선 사다리 (모든 금괴 수집 후 활성화)
 * - 'G' : 3D 금괴 스폰 위치 (해당 칸은 빈 공간으로 처리)
 * - 'P' : 플레이어 시작 위치 (해당 칸은 빈 공간으로 처리)
 * - 'E' : 3D 가드 시작 위치 (해당 칸은 빈 공간으로 처리)
 * ============================================================================
 */

export const TOTAL_PLANNED_STAGES_3D = 100;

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
  PLAYER: 'P',
  GUARD: 'E'
});

/**
 * 5개 3D 입체 타워 챕터 컬러 팔레트
 * - 1호 게임에서 검증된 고시인성 PBR 팔레트 원칙을 그대로 적용합니다.
 * - 층별(y) 명도 그라데이션을 더해 위층과 아래층의 높이 차이를 한눈에 구분할 수 있습니다.
 */
export const CHAPTER_THEMES_3D = [
  {
    id: 'neon-core',
    index: 0,
    chapterNumber: 1,
    name: '네온 코어 타워',
    shortName: '사이버 시안',
    rangeLabel: 'STAGE 01 - 20',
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

/**
 * 스테이지의 층별 각도 배열(예: [0, 15, 60] 또는 [0, 15, 45, 60])을
 * 게임 엔진이 사용하는 층별 카메라 프로필 목록으로 변환합니다.
 * - 1층(인덱스 0, y=1): 0° 완전 1인칭(FPS) 울펜슈타인 미로 모드
 * - 2층 이상(y=3, 5, 7...): 층이 높아질수록 각도(15° -> 45° -> 60°)와 거리가 자동 상승
 */
export function buildFloorProfiles3D(floorAngles) {
  const angles = Array.isArray(floorAngles) && floorAngles.length > 0 ? floorAngles : [0, 15, 60];
  return angles.map((pitchDeg, idx) => {
    const floorNum = idx + 1;
    const isFps = idx === 0;
    const isTop = idx === angles.length - 1;
    const activeY = 1 + idx * 2;
    const distance = isFps ? 0 : isTop ? 18.5 : pitchDeg <= 20 ? 12.2 : 15.2;
    const modeLabel = isFps
      ? `${floorNum}F · 0° 1인칭 미로`
      : isTop
        ? `${floorNum}F · ${pitchDeg}° 옥상 탑뷰`
        : `${floorNum}F · ${pitchDeg}° 회랑`;
    return {
      index: idx,
      floorNumber: floorNum,
      activeY,
      pitchDeg,
      isFps,
      distance,
      label: modeLabel
    };
  });
}

/**
 * 2단계(v3) 17×17 대형 팩맨×울펜슈타인 1층 미로 + 피라미드 수제 스테이지 3종
 * - 1층(y=1): 17×17 광활한 팩맨 3D 미로 (완전 1인칭 0° + 상시 레이더 + 금괴 파워 모드!)
 * - 2층(y=3): 11×11 중간 요새 테라스 (15° 로우 백뷰 + 바닥 W/A/S/D 3D 키 표시)
 * - 3층(y=5): 7×7 공중 브릿지/로프 (4층 맵: 45°, 3층 맵 옥상: 60°)
 * - 4층(y=7): 5×5 정상 성소 & 황금 탈출 광선 사다리 (60° 전략 탑뷰)
 */
export const PROTOTYPE_STAGES_3D = [
  {
    stageNumber: 1,
    name: '네온 팩맨 미로 타워',
    themeIndex: 0,
    floorAngles: [0, 15, 60], // 3층 구조: 1층 0°(1인칭) -> 2층 15° -> 3층 60°
    playerStartFacing: 'north', // 정면 바로 앞에 첫 금괴(파워 모드!)와 긴 네온 미로 복도
    hint: '1층 팩맨 파워 모드로 돌파하고, 2·3층 반짝이는 히든 벽돌을 파 인베이더·갤럭시 워프에 도전하세요!',
    tetrisTargetLines: 2, // 최상층 탈출 사다리 도달 시 테트리스 2줄 클리어 관문
    // 2층(y=2) -> 인베이더 클리어 시 3층 공간이동 / 3층(y=4) -> 갤럭시 클리어 시 3층 탈출구 앞 보너스 워프
    hiddenBoxes: [
      {
        id: 's1-f2-a',
        x: 5,
        y: 2,
        z: 3,
        floorNumber: 2,
        gameType: 'INVADERS',
        warpTarget: { x: 7, y: 5, z: 8, floorNumber: 3, label: '3층 정상 성소' }
      },
      {
        id: 's1-f2-b',
        x: 11,
        y: 2,
        z: 13,
        floorNumber: 2,
        gameType: 'INVADERS',
        warpTarget: { x: 9, y: 5, z: 8, floorNumber: 3, label: '3층 정상 성소' }
      },
      {
        id: 's1-f3-a',
        x: 8,
        y: 4,
        z: 6,
        floorNumber: 3,
        gameType: 'GALAGA',
        warpTarget: { x: 8, y: 5, z: 7, floorNumber: 3, label: '3층 탈출구 앞' }
      }
    ],
    width: 17,
    height: 6,
    depth: 17,
    layers: [
      // y = 0: 17×17 최하층 티타늄 기반암
      Array.from({ length: 17 }, () => '@@@@@@@@@@@@@@@@@'),
      // y = 1: 1층 — 17×17 대형 팩맨 아케이드 미로 (4코너 사다리 H + 금괴 6개 + 가드 3명)
      [
        '@@@@@@@@@@@@@@@@@',
        '@G.....#.#.....G@',
        '@.###.##.##.###.@',
        '@.#H..#...#..H#.@',
        '@.#.#.#.#.#.#.#.@',
        '@...#...E...#...@',
        '@.###.##.##.###.@',
        '@.#.....#.....#.@',
        '@.#.##.#.#.##.#.@',
        '@...E...G...E...@',
        '@.###.##.##.###.@',
        '@.#.....#.....#.@',
        '@.#.#.#.#.#.#.#.@',
        '@.#H..#.G.#..H#.@',
        '@.###.#.P.#.###.@',
        '@G......#......G@',
        '@@@@@@@@@@@@@@@@@'
      ],
      // y = 2: 2층 바닥 데크 (11×11, x=3..13, z=3..13)
      [
        '.................',
        '.................',
        '.................',
        '...H#########H...',
        '...###########...',
        '...###.....###...',
        '...###.###.###...',
        '...###.###.###...',
        '...###########...',
        '...###.###.###...',
        '...###.....###...',
        '...###########...',
        '...###########...',
        '...H#########H...',
        '.................',
        '.................',
        '.................'
      ],
      // y = 3: 2층 활동 공간 — 11×11 중간 회랑 (15° 로우 백뷰 + 바닥 WASD 3D 키 표시)
      [
        '.................',
        '.................',
        '.................',
        '........G........',
        '.................',
        '.................',
        '......H...#......',
        '........E........',
        '...G.........G...',
        '.................',
        '......#...H......',
        '.................',
        '.................',
        '.................',
        '.................',
        '.................',
        '.................'
      ],
      // y = 4: 3층 옥상 바닥 데크 (5×5, x=6..10, z=6..10)
      [
        '.................',
        '.................',
        '.................',
        '.................',
        '.................',
        '.................',
        '......H####......',
        '......#####......',
        '......#####......',
        '......#####......',
        '......####H......',
        '.................',
        '.................',
        '.................',
        '.................',
        '.................',
        '.................'
      ],
      // y = 5: 3층 옥상 성소 — 5×5 정상 (60° 전략 탑뷰 + 황금 탈출 사다리 S)
      [
        '.................',
        '.................',
        '.................',
        '.................',
        '.................',
        '.................',
        '......G..........',
        '.................',
        '........S........',
        '.................',
        '..........G......',
        '.................',
        '.................',
        '.................',
        '.................',
        '.................',
        '.................'
      ]
    ]
  },
  {
    stageNumber: 2,
    name: '솔라 지구라트 4층',
    themeIndex: 1,
    floorAngles: [0, 15, 45, 60], // 4층 구조: 1층 0° -> 2층 15° -> 3층 45° -> 4층 60°
    playerStartFacing: 'north',
    hint: '2층(인베이더)과 3층(갤럭시) 히든 박스로 위층 공간이동 후, 4층 탈출 테트리스를 돌파하세요!',
    tetrisTargetLines: 3, // 최상층 탈출 사다리 도달 시 테트리스 3줄 클리어 관문
    hiddenBoxes: [
      {
        id: 's2-f2-a',
        x: 5,
        y: 2,
        z: 3,
        floorNumber: 2,
        gameType: 'INVADERS',
        warpTarget: { x: 8, y: 5, z: 8, floorNumber: 3, label: '3층 쿼터뷰 회랑' }
      },
      {
        id: 's2-f2-b',
        x: 11,
        y: 2,
        z: 13,
        floorNumber: 2,
        gameType: 'INVADERS',
        warpTarget: { x: 8, y: 5, z: 8, floorNumber: 3, label: '3층 쿼터뷰 회랑' }
      },
      {
        id: 's2-f3-a',
        x: 7,
        y: 4,
        z: 5,
        floorNumber: 3,
        gameType: 'GALAGA',
        warpTarget: { x: 8, y: 7, z: 7, floorNumber: 4, label: '4층 옥상 성소' }
      },
      {
        id: 's2-f3-b',
        x: 9,
        y: 4,
        z: 11,
        floorNumber: 3,
        gameType: 'GALAGA',
        warpTarget: { x: 8, y: 7, z: 9, floorNumber: 4, label: '4층 옥상 성소' }
      }
    ],
    width: 17,
    height: 8,
    depth: 17,
    layers: [
      // y = 0: 17×17 기반암
      Array.from({ length: 17 }, () => '@@@@@@@@@@@@@@@@@'),
      // y = 1: 1층 — 17×17 사막 신전 팩맨 미로
      [
        '@@@@@@@@@@@@@@@@@',
        '@G......#......G@',
        '@.##.###.###.##.@',
        '@.#H....#....H#.@',
        '@.#.##.#.#.##.#.@',
        '@...#...E...#...@',
        '@.##.#.###.#.##.@',
        '@.#..#..G..#..#.@',
        '@.#.##.#.#.##.#.@',
        '@...E.......E...@',
        '@.##.#.###.#.##.@',
        '@.#.....#.....#.@',
        '@.#.##..G..##.#.@',
        '@.#H.........H#.@',
        '@.##.##.P.##.##.@',
        '@G......#......G@',
        '@@@@@@@@@@@@@@@@@'
      ],
      // y = 2: 2층 바닥 데크 (11×11, x=3..13, z=3..13)
      [
        '.................',
        '.................',
        '.................',
        '...H#########H...',
        '...###########...',
        '...##.#####.##...',
        '...###########...',
        '...###.###.###...',
        '...###########...',
        '...###.###.###...',
        '...###########...',
        '...##.#####.##...',
        '...###########...',
        '...H#########H...',
        '.................',
        '.................',
        '.................'
      ],
      // y = 3: 2층 — 11×11 중간 회랑 (15°)
      [
        '.................',
        '.................',
        '.................',
        '........G........',
        '.................',
        '.....H.....#.....',
        '.................',
        '.................',
        '...G.........E...',
        '.................',
        '.................',
        '.....#.....H.....',
        '.................',
        '.................',
        '.................',
        '.................',
        '.................'
      ],
      // y = 4: 3층 바닥 데크 (7×7, x=5..11, z=5..11)
      [
        '.................',
        '.................',
        '.................',
        '.................',
        '.................',
        '.....H######.....',
        '.....#######.....',
        '.....##...##.....',
        '.....#######.....',
        '.....##...##.....',
        '.....#######.....',
        '.....######H.....',
        '.................',
        '.................',
        '.................',
        '.................',
        '.................'
      ],
      // y = 5: 3층 — 7×7 입체 쿼터뷰 회랑 (45°)
      [
        '.................',
        '.................',
        '.................',
        '.................',
        '.................',
        '........G........',
        '.................',
        '.................',
        '......H...H......',
        '.................',
        '.................',
        '........G........',
        '.................',
        '.................',
        '.................',
        '.................',
        '.................'
      ],
      // y = 6: 4층 옥상 데크 (5×5, x=6..10, z=6..10)
      [
        '.................',
        '.................',
        '.................',
        '.................',
        '.................',
        '.................',
        '......#####......',
        '......#####......',
        '......H###H......',
        '......#####......',
        '......#####......',
        '.................',
        '.................',
        '.................',
        '.................',
        '.................',
        '.................'
      ],
      // y = 7: 4층 옥상 성소 (60° 전략 탑뷰)
      [
        '.................',
        '.................',
        '.................',
        '.................',
        '.................',
        '.................',
        '........G........',
        '.................',
        '........S........',
        '.................',
        '........G........',
        '.................',
        '.................',
        '.................',
        '.................',
        '.................',
        '.................'
      ]
    ]
  },
  {
    stageNumber: 3,
    name: '에메랄드 스카이 타워',
    themeIndex: 2,
    floorAngles: [0, 15, 45, 60], // 4층 구조: 1층 0° -> 2층 15° -> 3층 45° 로프 -> 4층 60°
    playerStartFacing: 'east',
    hint: '2층(인베이더)과 3층 공중 섬(갤럭시) 히든 박스를 열어 4층 공중 정원과 테트리스 관문에 도전하세요!',
    tetrisTargetLines: 4, // 최상층 탈출 사다리 도달 시 테트리스 4줄 클리어 관문
    hiddenBoxes: [
      {
        id: 's3-f2-a',
        x: 5,
        y: 2,
        z: 3,
        floorNumber: 2,
        gameType: 'INVADERS',
        warpTarget: { x: 6, y: 5, z: 6, floorNumber: 3, label: '3층 북서 공중 섬' }
      },
      {
        id: 's3-f2-b',
        x: 11,
        y: 2,
        z: 13,
        floorNumber: 2,
        gameType: 'INVADERS',
        warpTarget: { x: 10, y: 5, z: 10, floorNumber: 3, label: '3층 남동 공중 섬' }
      },
      {
        id: 's3-f3-a',
        x: 6,
        y: 4,
        z: 6,
        floorNumber: 3,
        gameType: 'GALAGA',
        warpTarget: { x: 8, y: 7, z: 7, floorNumber: 4, label: '4층 공중 정원' }
      },
      {
        id: 's3-f3-b',
        x: 10,
        y: 4,
        z: 10,
        floorNumber: 3,
        gameType: 'GALAGA',
        warpTarget: { x: 8, y: 7, z: 9, floorNumber: 4, label: '4층 공중 정원' }
      }
    ],
    width: 17,
    height: 8,
    depth: 17,
    layers: [
      // y = 0: 17×17 기반암
      Array.from({ length: 17 }, () => '@@@@@@@@@@@@@@@@@'),
      // y = 1: 1층 — 17×17 정글 팩맨 미로
      [
        '@@@@@@@@@@@@@@@@@',
        '@G.....#.#.....G@',
        '@.##.#.#.#.#.##.@',
        '@.#H.#.....#.H#.@',
        '@.#..###.###..#.@',
        '@...#...E...#...@',
        '@.###.#.#.#.###.@',
        '@.#...#...#...#.@',
        '@.#.###.G.###.#.@',
        '@...E.......E...@',
        '@.###.#.#.#.###.@',
        '@.#...#...#...#.@',
        '@.#..###.###..#.@',
        '@.#H.........H#.@',
        '@.##.###.###.##.@',
        '@P..G...#...G...@',
        '@@@@@@@@@@@@@@@@@'
      ],
      // y = 2: 2층 바닥 데크 (11×11, x=3..13, z=3..13)
      [
        '.................',
        '.................',
        '.................',
        '...H#########H...',
        '...###########...',
        '...###.....###...',
        '...###.###.###...',
        '...###.###.###...',
        '...###.###.###...',
        '...###.###.###...',
        '...###.....###...',
        '...###########...',
        '...###########...',
        '...H#########H...',
        '.................',
        '.................',
        '.................'
      ],
      // y = 3: 2층 — 11×11 정원 회랑 (15°)
      [
        '.................',
        '.................',
        '.................',
        '........G........',
        '.................',
        '.....H.....H.....',
        '.................',
        '.................',
        '...G.........G...',
        '.................',
        '.................',
        '.....H.....H.....',
        '.................',
        '........E........',
        '.................',
        '.................',
        '.................'
      ],
      // y = 4: 3층 바닥 — 7×7 네 귀퉁이 공중 섬 (x=5..11, z=5..11)
      [
        '.................',
        '.................',
        '.................',
        '.................',
        '.................',
        '.....H#...#H.....',
        '.....##...##.....',
        '.................',
        '.................',
        '.................',
        '.....##...##.....',
        '.....H#...#H.....',
        '.................',
        '.................',
        '.................',
        '.................',
        '.................'
      ],
      // y = 5: 3층 — 7×7 X/Z 십자 교차 3D 에너지 로프 (45°) + 중앙 사다리 H
      [
        '.................',
        '.................',
        '.................',
        '.................',
        '.................',
        '.....+-----+.....',
        '.....|.G...|.....',
        '.....|..|..|.....',
        '.....+--H--+.....',
        '.....|..|..|.....',
        '.....|...G.|.....',
        '.....+-----+.....',
        '.................',
        '.................',
        '.................',
        '.................',
        '.................'
      ],
      // y = 6: 4층 옥상 데크 — 5×5 중앙 스카이 정원 (x=6..10, z=6..10)
      [
        '.................',
        '.................',
        '.................',
        '.................',
        '.................',
        '.................',
        '......#####......',
        '......#####......',
        '......##H##......',
        '......#####......',
        '......#####......',
        '.................',
        '.................',
        '.................',
        '.................',
        '.................',
        '.................'
      ],
      // y = 7: 4층 옥상 성소 (60° 탑뷰 + 탈출 사다리 S)
      [
        '.................',
        '.................',
        '.................',
        '.................',
        '.................',
        '.................',
        '........G........',
        '.................',
        '......G.S.G......',
        '.................',
        '.................',
        '.................',
        '.................',
        '.................',
        '.................',
        '.................',
        '.................'
      ]
    ]
  }
];

export const TOTAL_IMPLEMENTED_STAGES_3D = TOTAL_PLANNED_STAGES_3D;

/* ============================================================================
 * 4단계: 100단계 3D 피라미드 절차적 생성기 (결정론적 시드 + 3D 연결성 보장)
 * ----------------------------------------------------------------------------
 * - Stage 1~3은 검증된 수제 시그니처 스테이지(PROTOTYPE_STAGES_3D)를 그대로 유지합니다.
 * - Stage 4~100은 5개 챕터(각 20스테이지)별 테마·층수·로프·난이도 곡선에 맞춰
 *   결정론적 PRNG(Mulberry32)로 매번 동일한 고품질 3D 피라미드를 생성합니다.
 * - 생성 직후 1층/2층/3층 연결성 보정과 히든 박스·워프 착지점 검증을 수행하여
 *   모든 금괴·탈출 사다리·가드 층간 추격 경로가 100% 열려 있도록 보장합니다.
 * ============================================================================ */

/** 챕터별 스테이지 작명 접두사 / 접미사 사전 (초보자도 챕터 분위기를 직관적으로 파악) */
const CHAPTER_STAGE_PREFIXES = [
  ['네온', '사이버', '펄스', '홀로', '플라즈마', '매트릭스', '볼트', '아크', '신스', '벡터'],
  ['솔라', '지구라트', '사막', '황금', '스핑크스', '태양', '앰버', '오벨리스크', '피라미드', '듄'],
  ['에메랄드', '행잉', '공중', '로프', '정원', '바인', '캐노피', '비취', '제이드', '가든'],
  ['아메시스트', '크리스탈', '자수정', '미궁', '스파이어', '보이드', '프리즘', '아스트랄', '팬텀', '오라클'],
  ['크림슨', '시타델', '요새', '블레이즈', '코어', '임페리얼', '마그마', '타이탄', '오버로드', '파이널']
];

const CHAPTER_STAGE_SUFFIXES = [
  ['미로 타워', '회랑', '코어 덱', '아케이드', '래더 존', '센트리', '그리드', '게이트', '챔버', '타워'],
  ['신전', '피라미드', '볼트', '테라스', '회랑', '성소', '단층', '요새', '아치', '정점'],
  ['가든', '브릿지', '스파이어', '로프 덱', '테라스', '공중회랑', '정원', '트리플렉스', '아트리움', '성소'],
  ['라비린스', '스파이어', '볼트', '미궁', '아케이드', '회랑', '성채', '오벨리스크', '타워', '성소'],
  ['시타델', '요새', '성채', '코어', '아레나', '타워', '단층', '게이트', '왕좌', '성소']
];

/** 결정론적 32비트 의사난수 생성기 (Mulberry32) — 같은 스테이지 번호면 항상 같은 맵 */
function createSeededRng(seed) {
  let state = (seed >>> 0) || 1;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** [min, max] 정수 난수 */
function randInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

/** 배열에서 결정론적 1개 선택 */
function pickOne(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

/** 17×17 문자 격자(2D 배열) 생성 헬퍼 */
function createBlankPlane(size = 17, fill = '.') {
  return Array.from({ length: size }, () => Array.from({ length: size }, () => fill));
}

/** 두 좌표 (x1,z1) -> (x2,z2) 사이를 L자형으로 뚫어 1층 미로 연결을 보장 */
function carveCorridor2D(plane, x1, z1, x2, z2, protectChar = 'H') {
  let cx = x1;
  let cz = z1;
  while (cx !== x2) {
    if (plane[cz][cx] === '#') plane[cz][cx] = '.';
    cx += cx < x2 ? 1 : -1;
  }
  while (cz !== z2) {
    if (plane[cz][cx] === '#') plane[cz][cx] = '.';
    cz += cz < z2 ? 1 : -1;
  }
  if (plane[z2][x2] === '#' && plane[z2][x2] !== protectChar) {
    plane[z2][x2] = '.';
  }
}

/** 2D 평면에서 start에서 도달 가능한 칸 집합 계산 (통행 가능 판정 함수 주입) */
function computeReachable2D(plane, startX, startZ, canPass) {
  const size = plane.length;
  const visited = Array.from({ length: size }, () => Array(size).fill(false));
  if (!canPass(startX, startZ)) return visited;
  const queue = [[startX, startZ]];
  visited[startZ][startX] = true;
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ];
  let head = 0;
  while (head < queue.length) {
    const [cx, cz] = queue[head++];
    for (const [dx, dz] of dirs) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx < 0 || nx >= size || nz < 0 || nz >= size) continue;
      if (visited[nz][nx]) continue;
      if (!canPass(nx, nz)) continue;
      visited[nz][nx] = true;
      queue.push([nx, nz]);
    }
  }
  return visited;
}

/** X로프('-')와 Z로프('|')를 겹쳐 놓을 때 교차점('+')으로 자동 병합 */
function setRopeTile(plane, x, z, ropeType) {
  const cur = plane[z][x];
  if (cur === 'H' || cur === 'S' || cur === '@' || cur === '#') return;
  if (cur === '.') {
    plane[z][x] = ropeType;
  } else if (cur !== ropeType) {
    plane[z][x] = '+';
  }
}

/** 스테이지 번호(1~100)에 대한 경량 메타데이터 계산 (100개 버튼 UI 빠른 렌더링용) */
export function getStageMeta3D(stageNumber) {
  const safeNum = Math.max(1, Math.min(TOTAL_IMPLEMENTED_STAGES_3D, parseInt(stageNumber, 10) || 1));

  // 수제 Stage 1~3 메타데이터 그대로 반환
  if (safeNum <= PROTOTYPE_STAGES_3D.length) {
    const raw = PROTOTYPE_STAGES_3D[safeNum - 1];
    const theme =
      typeof raw.themeIndex === 'number'
        ? getChapterTheme3DByIndex(raw.themeIndex)
        : getChapterTheme3DForStage(raw.stageNumber);
    return {
      stageNumber: raw.stageNumber,
      chapterNumber: Math.floor((raw.stageNumber - 1) / 20) + 1,
      chapterIndex: Math.floor((raw.stageNumber - 1) / 20),
      name: raw.name,
      theme,
      floors: (raw.floorAngles || [0, 15, 60]).length,
      floorAngles: raw.floorAngles || [0, 15, 60],
      width: raw.width,
      height: raw.height,
      depth: raw.depth,
      tetrisTargetLines: raw.tetrisTargetLines || 2,
      hasRopes: safeNum === 3,
      isHandcrafted: true
    };
  }

  const chapterIndex = Math.min(CHAPTER_THEMES_3D.length - 1, Math.floor((safeNum - 1) / 20));
  const chapterNumber = chapterIndex + 1;
  const localIdx = (safeNum - 1) % 20; // 0 ~ 19
  const theme = getChapterTheme3DByIndex(chapterIndex);
  const rng = createSeededRng(safeNum * 2654435761 + chapterNumber * 97);

  // Ch1 초반(04~12)은 3층 피라미드로 쾌적하게 입문, 13~20은 3층/4층 혼합, Ch2~Ch5는 4층 피라미드
  const isFourFloors =
    chapterNumber >= 2 || (safeNum >= 13 && (safeNum % 2 === 0 || safeNum === 20));
  const floorAngles = isFourFloors ? [0, 15, 45, 60] : [0, 15, 60];
  const hasRopes = isFourFloors && (chapterNumber >= 3 || (chapterNumber === 2 && localIdx >= 12));

  // 테트리스 관문 목표 줄 수 (챕터별 점진적 상승: 2 -> 3 -> 3~4 -> 4 -> 4~5줄)
  let tetrisTargetLines = 2;
  if (chapterNumber === 1) tetrisTargetLines = localIdx >= 15 ? 3 : 2;
  else if (chapterNumber === 2) tetrisTargetLines = 3;
  else if (chapterNumber === 3) tetrisTargetLines = localIdx >= 10 ? 4 : 3;
  else if (chapterNumber === 4) tetrisTargetLines = 4;
  else tetrisTargetLines = localIdx >= 14 ? 5 : 4;

  const prefixes = CHAPTER_STAGE_PREFIXES[chapterIndex];
  const suffixes = CHAPTER_STAGE_SUFFIXES[chapterIndex];
  const pWord = prefixes[(localIdx + randInt(rng, 0, prefixes.length - 1)) % prefixes.length];
  const sWord = suffixes[(localIdx * 3 + randInt(rng, 0, suffixes.length - 1)) % suffixes.length];
  const name =
    safeNum === 100
      ? '크림슨 파이널 코어 100'
      : safeNum % 20 === 0
        ? `${theme.shortName} 최종 관문`
        : `${pWord} ${sWord}`;

  return {
    stageNumber: safeNum,
    chapterNumber,
    chapterIndex,
    name,
    theme,
    floors: floorAngles.length,
    floorAngles,
    width: 17,
    height: isFourFloors ? 8 : 6,
    depth: 17,
    tetrisTargetLines,
    hasRopes,
    isHandcrafted: false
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

/** 생성된 스테이지 원시 데이터 캐시 (반복 로드 시 즉시 반환) */
const GENERATED_STAGE_CACHE = new Map();

/**
 * Stage 4~100 결정론적 3D 피라미드 원시 정의 생성기
 * - 모든 층의 연결성(1층 미로 2D BFS, 2~4층 바닥 연결성, 로프 교차점 '+')과
 *   히든 박스·워프 착지점 안전성, 플레이어 정면 개방을 구조적으로 100% 보장합니다.
 */
function generateProceduralStage3D(stageNumber) {
  if (GENERATED_STAGE_CACHE.has(stageNumber)) {
    return GENERATED_STAGE_CACHE.get(stageNumber);
  }

  const meta = getStageMeta3D(stageNumber);
  const { chapterNumber, chapterIndex, floorAngles, height, tetrisTargetLines, hasRopes, name } = meta;
  const isFourFloors = floorAngles.length === 4;
  const localIdx = (stageNumber - 1) % 20;
  const rng = createSeededRng(stageNumber * 1103515245 + 12345);
  const W = 17;

  // 레이어 배열 (0 ~ height-1) 초기화
  const planes = Array.from({ length: height }, () => createBlankPlane(W, '.'));

  // y = 0: 17×17 티타늄 기반암
  for (let z = 0; z < W; z += 1) {
    for (let x = 0; x < W; x += 1) {
      planes[0][z][x] = '@';
    }
  }

  // ==========================================================================
  // 1. 1층 (y = 1): 17×17 울펜슈타인 × Pac-Man 대칭 미로
  // ==========================================================================
  const f1 = planes[1];
  for (let i = 0; i < W; i += 1) {
    f1[0][i] = '@';
    f1[W - 1][i] = '@';
    f1[i][0] = '@';
    f1[i][W - 1] = '@';
  }

  // 1층→2층 사다리 4곳 레이아웃 패턴 (시드별 다양화: 4코너 / 4방 중앙 / 대각 비대칭)
  const f1LadderPresets = [
    [
      [3, 3],
      [13, 3],
      [3, 13],
      [13, 13]
    ],
    [
      [3, 5],
      [13, 5],
      [3, 11],
      [13, 11]
    ],
    [
      [5, 3],
      [11, 3],
      [5, 13],
      [11, 13]
    ],
    [
      [3, 8],
      [13, 8],
      [8, 3],
      [3, 13],
      [13, 13]
    ]
  ];
  const f1Ladders = f1LadderPresets[(stageNumber + chapterIndex) % f1LadderPresets.length];

  // 대칭 팩맨 벽돌 블록 생성 (밀도: 챕터 1~5에 따라 0.30 -> 0.44로 점진 상승)
  const mazeDensity = Math.min(0.46, 0.31 + chapterIndex * 0.03 + (localIdx % 5) * 0.012);
  for (let z = 2; z <= 14; z += 1) {
    for (let x = 2; x <= 8; x += 1) {
      const mx = W - 1 - x;
      // 짝수 행/열 격자 기반 팩맨 기둥 + 시드 변형
      const isGridNode = x % 2 === 0 && z % 2 === 0;
      const isWallRoll = rng() < mazeDensity;
      if (isGridNode || isWallRoll) {
        f1[z][x] = '#';
        f1[z][mx] = '#';
      }
    }
  }

  // 외곽 순환 회랑(x=1,15 / z=1,15) 및 중앙 십자 보조 통로 확보 (팩맨식 시원한 루프 주행!)
  for (let i = 1; i <= 15; i += 1) {
    f1[1][i] = '.';
    f1[15][i] = '.';
    f1[i][1] = '.';
    f1[i][15] = '.';
  }
  // 내부 순환 링 (x=4,12 또는 z=5,11) 일부 개방
  const innerRingZ1 = 5 + (stageNumber % 2);
  const innerRingZ2 = 16 - innerRingZ1;
  for (let x = 2; x <= 14; x += 1) {
    if (rng() < 0.78) f1[innerRingZ1][x] = '.';
    if (rng() < 0.78) f1[innerRingZ2][x] = '.';
  }
  for (let z = 2; z <= 14; z += 1) {
    if (rng() < 0.72) {
      f1[z][4] = '.';
      f1[z][12] = '.';
    }
  }

  // 플레이어 시작 지점 (8, 1, 14) 및 정면 북쪽 진입 통로(z=13, 12, 11) + 좌우 회피 통로 확실히 개방!
  const playerX = 8;
  const playerZ = 14;
  f1[14][8] = '.';
  f1[13][8] = '.';
  f1[12][8] = '.';
  f1[11][8] = '.';
  f1[14][7] = '.';
  f1[14][9] = '.';
  f1[13][7] = '.';
  f1[13][9] = '.';

  // 1층→2층 사다리 배치 및 사다리 인접 4방향 중 최소 2곳 개방
  for (const [lx, lz] of f1Ladders) {
    f1[lz][lx] = 'H';
    if (lx > 1 && f1[lz][lx - 1] === '#') f1[lz][lx - 1] = '.';
    if (lx < 15 && f1[lz][lx + 1] === '#') f1[lz][lx + 1] = '.';
    if (lz > 1 && f1[lz - 1][lx] === '#') f1[lz - 1][lx] = '.';
  }

  // 1층 2D BFS로 플레이어 스폰에서 모든 사다리 및 4코너까지 100% 연결 보장
  const isF1Passable = (x, z) => f1[z][x] !== '@' && f1[z][x] !== '#';
  const f1MustReach = [...f1Ladders, [1, 1], [15, 1], [1, 15], [15, 15], [8, 8]];
  let f1Reach = computeReachable2D(f1, playerX, playerZ, isF1Passable);
  for (const [tx, tz] of f1MustReach) {
    if (!f1Reach[tz][tx]) {
      carveCorridor2D(f1, playerX, playerZ, tx, tz);
      f1Reach = computeReachable2D(f1, playerX, playerZ, isF1Passable);
    }
  }

  // ==========================================================================
  // 2. 2층 바닥 데크 (y = 2, 11×11: x=3..13, z=3..13) & 2층 활동 공간 (y = 3)
  // ==========================================================================
  const f2Deck = planes[2];
  const f2Space = planes[3];
  for (let z = 3; z <= 13; z += 1) {
    for (let x = 3; x <= 13; x += 1) {
      f2Deck[z][x] = '#';
    }
  }

  // 2층 바닥 장식용 전략 중공(Hollow Atrium) — 4방 테라스와 중앙 다리는 보존해 100% 연결 유지
  const f2HollowStyle = (stageNumber + chapterNumber) % 4;
  if (f2HollowStyle === 0) {
    // 4개 소형 채광창 (x=5..6, z=5..6 등 대칭)
    for (const [hx, hz] of [
      [5, 5],
      [11, 5],
      [5, 11],
      [11, 11]
    ]) {
      f2Deck[hz][hx] = '.';
    }
  } else if (f2HollowStyle === 1) {
    // 남·북 채광 슬릿
    for (let x = 6; x <= 10; x += 1) {
      if (x !== 8) {
        f2Deck[5][x] = '.';
        f2Deck[11][x] = '.';
      }
    }
  } else if (f2HollowStyle === 2) {
    // 동·서 채광 슬릿
    for (let z = 6; z <= 10; z += 1) {
      if (z !== 8) {
        f2Deck[z][5] = '.';
        f2Deck[z][11] = '.';
      }
    }
  } else {
    // 중앙 4코너 아트리움 개방 (Ch3~Ch5 입체감 극대화)
    for (const [hx, hz] of [
      [5, 6],
      [11, 6],
      [5, 10],
      [11, 10],
      [6, 5],
      [10, 5],
      [6, 11],
      [10, 11]
    ]) {
      f2Deck[hz][hx] = '.';
    }
  }

  // 1층→2층 사다리를 y=2 데크에 관통 배치
  for (const [lx, lz] of f1Ladders) {
    f2Deck[lz][lx] = 'H';
  }

  // 2층→3층 사다리 좌표 선정
  // 3층 피라미드(3층이 5×5: x=6..10, z=6..10) vs 4층 피라미드(3층이 7×7: x=5..11, z=5..11)
  let f2ToF3Ladders;
  if (!isFourFloors) {
    const p3Presets = [
      [
        [6, 6],
        [10, 10]
      ],
      [
        [10, 6],
        [6, 10]
      ],
      [
        [8, 6],
        [8, 10]
      ],
      [
        [6, 8],
        [10, 8]
      ]
    ];
    f2ToF3Ladders = p3Presets[stageNumber % p3Presets.length];
  } else {
    const p4Presets = [
      [
        [5, 5],
        [11, 11]
      ],
      [
        [11, 5],
        [5, 11]
      ],
      [
        [5, 5],
        [11, 5],
        [8, 11]
      ],
      [
        [5, 11],
        [11, 11],
        [8, 5]
      ]
    ];
    f2ToF3Ladders = p4Presets[(stageNumber + chapterIndex) % p4Presets.length];
  }

  // 2층→3층 사다리 발밑(y=2)이 벽돌인지 보장하고 y=3에 'H' 배치
  for (const [lx, lz] of f2ToF3Ladders) {
    if (f2Deck[lz][lx] !== 'H') f2Deck[lz][lx] = '#';
    f2Space[lz][lx] = 'H';
  }

  // 2층 데크(y=2) 연결성 보정: 첫 번째 1층 사다리에서 모든 2층 사다리·외곽 테라스 연결 보장
  const isF2Walkable = (x, z) => (f2Deck[z][x] === '#' || f2Deck[z][x] === 'H') && f2Space[z][x] !== '#';
  let f2Reach = computeReachable2D(f2Deck, f1Ladders[0][0], f1Ladders[0][1], isF2Walkable);
  for (const [tx, tz] of [...f1Ladders, ...f2ToF3Ladders]) {
    if (!f2Reach[tz][tx]) {
      let cx = f1Ladders[0][0];
      let cz = f1Ladders[0][1];
      while (cx !== tx) {
        if (f2Deck[cz][cx] === '.') f2Deck[cz][cx] = '#';
        cx += cx < tx ? 1 : -1;
      }
      while (cz !== tz) {
        if (f2Deck[cz][cx] === '.') f2Deck[cz][cx] = '#';
        cz += cz < tz ? 1 : -1;
      }
      f2Reach = computeReachable2D(f2Deck, f1Ladders[0][0], f1Ladders[0][1], isF2Walkable);
    }
  }

  // 2층 활동 공간(y=3)에 전략 장식 벽돌 기둥 2~4개 추가 (동선·사다리 비간섭 위치만!)
  const f2PillarCandidates = [
    [4, 8],
    [12, 8],
    [8, 4],
    [8, 12],
    [6, 8],
    [10, 8],
    [8, 6],
    [8, 10]
  ];
  let pillarsPlaced = 0;
  for (const [px, pz] of f2PillarCandidates) {
    if (pillarsPlaced >= (chapterNumber >= 4 ? 4 : 2)) break;
    if (rng() > 0.45) continue;
    if (f2Deck[pz][px] !== '#' || f2Space[pz][px] !== '.') continue;
    // 사다리 인접 칸은 피함
    const nearLadder = [...f1Ladders, ...f2ToF3Ladders].some(
      ([lx, lz]) => Math.abs(lx - px) + Math.abs(lz - pz) <= 1
    );
    if (nearLadder) continue;
    f2Space[pz][px] = '#';
    // 기둥 배치 후에도 2층 전체 사다리 연결성이 유지되는지 즉시 검증
    const checkReach = computeReachable2D(f2Deck, f1Ladders[0][0], f1Ladders[0][1], isF2Walkable);
    const allOk = [...f1Ladders, ...f2ToF3Ladders].every(([lx, lz]) => checkReach[lz][lx]);
    if (!allOk) {
      f2Space[pz][px] = '.';
    } else {
      pillarsPlaced += 1;
    }
  }

  // ==========================================================================
  // 3. 3층 (y = 4 바닥, y = 5 공간) & (4층 맵인 경우) 4층 (y = 6 바닥, y = 7 옥상)
  // ==========================================================================
  const f3Deck = planes[4];
  const f3Space = planes[5];
  let topFloorY = 5;
  let topDeck = f3Deck;
  let topSpace = f3Space;
  let f3ToF4Ladders = [];

  if (!isFourFloors) {
    // [3층 피라미드]: y=4는 5×5 정상 바닥 (x=6..10, z=6..10), y=5는 정상 성소
    for (let z = 6; z <= 10; z += 1) {
      for (let x = 6; x <= 10; x += 1) {
        f3Deck[z][x] = '#';
      }
    }
    for (const [lx, lz] of f2ToF3Ladders) {
      f3Deck[lz][lx] = 'H';
    }
    f3Space[8][8] = 'S';
  } else {
    // [4층 피라미드]: y=4는 7×7 중간 회랑 (x=5..11, z=5..11)
    topFloorY = 7;
    topDeck = planes[6];
    topSpace = planes[7];

    if (hasRopes && stageNumber % 2 === 1) {
      // [에메랄드/아메시스트/크림슨 로프 스파이어 변형]:
      // 4코너 섬(3×3 또는 2×2) + 중앙 발판(3×3)을 배치하고 사이를 X/Z 교차 에너지 로프로 연결!
      for (let z = 5; z <= 11; z += 1) {
        for (let x = 5; x <= 11; x += 1) {
          const inCorner =
            (x <= 6 && z <= 6) ||
            (x >= 10 && z <= 6) ||
            (x <= 6 && z >= 10) ||
            (x >= 10 && z >= 10);
          const inCenter = x >= 7 && x <= 9 && z >= 7 && z <= 9;
          if (inCorner || inCenter) {
            f3Deck[z][x] = '#';
          }
        }
      }
      // 3층 외곽 둘레 X/Z 로프 연결 + 중앙 축 로프 교차 ('+' 자동 병합!)
      for (let x = 5; x <= 11; x += 1) {
        setRopeTile(f3Space, x, 5, '-');
        setRopeTile(f3Space, x, 11, '-');
        setRopeTile(f3Space, x, 8, '-');
      }
      for (let z = 5; z <= 11; z += 1) {
        setRopeTile(f3Space, 5, z, '|');
        setRopeTile(f3Space, 11, z, '|');
        setRopeTile(f3Space, 8, z, '|');
      }
    } else {
      // [지구라트/시타델 중공 7×7 테라스 변형]
      for (let z = 5; z <= 11; z += 1) {
        for (let x = 5; x <= 11; x += 1) {
          f3Deck[z][x] = '#';
        }
      }
      // 내부 중공 포인트 (로프가 있는 챕터는 중공 위를 로프로 가로지름!)
      const holes3 = [
        [6, 7],
        [10, 7],
        [6, 9],
        [10, 9]
      ];
      for (const [hx, hz] of holes3) {
        f3Deck[hz][hx] = '.';
      }
      if (hasRopes) {
        for (let x = 6; x <= 10; x += 1) {
          setRopeTile(f3Space, x, 7, '-');
          setRopeTile(f3Space, x, 9, '-');
        }
      }
    }

    // 2층→3층 사다리를 y=4에 관통
    for (const [lx, lz] of f2ToF3Ladders) {
      f3Deck[lz][lx] = 'H';
      // 사다리 바로 위(y=5)에 로프가 있으면 그대로 두어도 되지만 깔끔하게 개방
      if (f3Space[lz][lx] === '#') f3Space[lz][lx] = '.';
    }

    // 3층→4층 사다리 2곳 선정 (중앙 3×3 영역 경계로 4층 5×5 바닥 x=6..10, z=6..10과 정확히 연결!)
    const f3ToF4Presets = [
      [
        [7, 8],
        [9, 8]
      ],
      [
        [8, 7],
        [8, 9]
      ],
      [
        [7, 7],
        [9, 9]
      ],
      [
        [9, 7],
        [7, 9]
      ]
    ];
    f3ToF4Ladders = f3ToF4Presets[(stageNumber + chapterNumber) % f3ToF4Presets.length];

    // 4층 바닥 데크 (y=6, 5×5: x=6..10, z=6..10)
    for (let z = 6; z <= 10; z += 1) {
      for (let x = 6; x <= 10; x += 1) {
        topDeck[z][x] = '#';
      }
    }
    for (const [lx, lz] of f3ToF4Ladders) {
      f3Deck[lz][lx] = '#';
      f3Space[lz][lx] = 'H';
      topDeck[lz][lx] = 'H';
    }

    // 4층 정상 탈출 광선 사다리 'S'
    topSpace[8][8] = 'S';
  }

  // ==========================================================================
  // 4. 금괴(G) 배치 — 1층 / 2층 / (3층) / 최상층 균형 배분
  // ==========================================================================
  const occupied = new Set();
  const keyOf = (x, y, z) => `${x},${y},${z}`;
  occupied.add(keyOf(playerX, 1, playerZ));

  const placeGold = (x, y, z) => {
    const k = keyOf(x, y, z);
    if (occupied.has(k)) return false;
    if (planes[y][z][x] !== '.') return false;
    const below = planes[y - 1][z][x];
    if (below !== '#' && below !== '@' && below !== 'H') return false;
    planes[y][z][x] = 'G';
    occupied.add(k);
    return true;
  };

  // 1층 첫 금괴: 플레이어 정면 (8, 1, 13)에 항상 배치 → 시작 직후 전진으로 팩맨 빨간 파워 모드!
  placeGold(8, 1, 13);

  // 1층 추가 금괴 4~6개 (사방 코너 + 미로 중심부)
  const f1GoldTarget = 5 + (chapterNumber >= 4 ? 2 : chapterNumber >= 2 ? 1 : 0);
  const f1GoldPool = [
    [1, 1],
    [15, 1],
    [1, 15],
    [15, 15],
    [8, 8],
    [8, 1],
    [1, 8],
    [15, 8],
    [4, 4],
    [12, 4],
    [4, 12],
    [12, 12]
  ];
  // 셔플 후 도달 가능한 빈 칸에 배치
  const shuffledF1Gold = f1GoldPool.slice().sort(() => rng() - 0.5);
  let f1GoldCount = 1;
  for (const [gx, gz] of shuffledF1Gold) {
    if (f1GoldCount >= f1GoldTarget) break;
    if (!f1Reach[gz][gx]) continue;
    if (Math.abs(gx - playerX) + Math.abs(gz - playerZ) <= 2) continue;
    if (placeGold(gx, 1, gz)) f1GoldCount += 1;
  }

  // 2층 금괴 3~4개 (y=3, 데크 위 도달 가능한 위치)
  const f2GoldTarget = chapterNumber >= 3 ? 4 : 3;
  const f2GoldCandidates = [
    [8, 3],
    [3, 8],
    [13, 8],
    [8, 13],
    [4, 4],
    [12, 4],
    [4, 12],
    [12, 12],
    [6, 3],
    [10, 13]
  ].sort(() => rng() - 0.5);
  let f2GoldCount = 0;
  for (const [gx, gz] of f2GoldCandidates) {
    if (f2GoldCount >= f2GoldTarget) break;
    if (f2Deck[gz][gx] !== '#' || f2Space[gz][gx] !== '.') continue;
    if (!f2Reach[gz][gx]) continue;
    if (placeGold(gx, 3, gz)) f2GoldCount += 1;
  }

  // 3층 금괴 (4층 피라미드일 때만 2~3개)
  if (isFourFloors) {
    const f3GoldTarget = chapterNumber >= 4 ? 3 : 2;
    const f3GoldCandidates = [
      [5, 6],
      [11, 6],
      [5, 10],
      [11, 10],
      [6, 5],
      [10, 11],
      [6, 11],
      [10, 5]
    ].sort(() => rng() - 0.5);
    let f3GoldCount = 0;
    for (const [gx, gz] of f3GoldCandidates) {
      if (f3GoldCount >= f3GoldTarget) break;
      if (f3Deck[gz][gx] !== '#' || f3Space[gz][gx] !== '.') continue;
      if (placeGold(gx, 5, gz)) f3GoldCount += 1;
    }
  }

  // 최상층 옥상 금괴 2~3개 (5×5 옥상 대칭 배치)
  const topGoldSlots =
    stageNumber % 2 === 0
      ? [
          [6, 6],
          [10, 10],
          [8, 6]
        ]
      : [
          [10, 6],
          [6, 10],
          [8, 10]
        ];
  const topGoldTarget = chapterNumber >= 5 ? 3 : 2;
  let topGoldCount = 0;
  for (const [gx, gz] of topGoldSlots) {
    if (topGoldCount >= topGoldTarget) break;
    if (placeGold(gx, topFloorY, gz)) topGoldCount += 1;
  }

  // ==========================================================================
  // 5. 플레이어(P) & 3D 추격 가드(E) 배치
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

  // 챕터별 가드 수 (Ch1: 3~4, Ch2: 4~5, Ch3: 4~5, Ch4: 5~6, Ch5: 6)
  const f1GuardTarget = chapterNumber >= 4 ? 3 : chapterNumber === 1 && localIdx < 8 ? 2 : 3;
  const f1GuardPool = [
    [8, 5],
    [3, 9],
    [13, 9],
    [8, 2],
    [2, 7],
    [14, 7],
    [5, 5],
    [11, 5],
    [4, 8],
    [12, 8]
  ].sort(() => rng() - 0.5);
  let f1Guards = 0;
  for (const [gx, gz] of f1GuardPool) {
    if (f1Guards >= f1GuardTarget) break;
    if (!f1Reach[gz][gx]) continue;
    // 시작 지점에서 맨해튼 거리 5 이상 확보해 시작 즉사 방지
    if (Math.abs(gx - playerX) + Math.abs(gz - playerZ) < 6) continue;
    if (placeGuard(gx, 1, gz)) f1Guards += 1;
  }

  // 2층 가드 (1~2명)
  const f2GuardTarget = chapterNumber >= 5 ? 2 : 1;
  const f2GuardPool = [
    [8, 8],
    [4, 8],
    [12, 8],
    [8, 4],
    [8, 12],
    [7, 8],
    [9, 8]
  ].sort(() => rng() - 0.5);
  let f2Guards = 0;
  for (const [gx, gz] of f2GuardPool) {
    if (f2Guards >= f2GuardTarget) break;
    if (!f2Reach[gz][gx]) continue;
    if (placeGuard(gx, 3, gz)) f2Guards += 1;
  }

  // 3층 가드 (4층 피라미드일 때 1명)
  if (isFourFloors && chapterNumber >= 2) {
    const f3GuardPool = [
      [8, 8],
      [6, 6],
      [10, 10],
      [10, 6],
      [6, 10]
    ].sort(() => rng() - 0.5);
    for (const [gx, gz] of f3GuardPool) {
      if (placeGuard(gx, 5, gz)) break;
    }
  }

  // ==========================================================================
  // 6. 히든 박스(Hidden Box) 자동 선정 — 2층 인베이더 / 3층 갤럭시 워프
  // ==========================================================================
  const hiddenBoxes = [];

  // 안전한 워프 착지점 탐색 헬퍼 (해당 층에서 빈 공간 '.'이고 발밑이 '#' 또는 '@')
  const findSafeWarpTarget = (targetY, preferredList) => {
    for (const [wx, wz] of preferredList) {
      if (
        planes[targetY][wz][wx] === '.' &&
        (planes[targetY - 1][wz][wx] === '#' || planes[targetY - 1][wz][wx] === '@')
      ) {
        return { x: wx, y: targetY, z: wz };
      }
    }
    // 예비 탐색
    for (let z = 5; z <= 11; z += 1) {
      for (let x = 5; x <= 11; x += 1) {
        if (
          planes[targetY][z][x] === '.' &&
          (planes[targetY - 1][z][x] === '#' || planes[targetY - 1][z][x] === '@')
        ) {
          return { x, y: targetY, z };
        }
      }
    }
    return { x: 8, y: targetY, z: 7 };
  };

  // 해당 바닥 벽돌(x, deckY, z)을 플레이어가 인접 칸에서 실제로 굴착할 수 있는지 확인
  const isDiggableHiddenBrick = (x, deckY, z, reachMap = null) => {
    const aboveY = deckY + 1;
    if (planes[deckY][z][x] !== '#') return false;
    if (planes[aboveY][z][x] !== '.') return false;
    if (reachMap && !reachMap[z][x]) return false;
    // 인접 4방향 중 최소 1칸이 플레이어가 서서 파기 가능한 바닥(#/H) + 빈 공간(.)이어야 함
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ];
    return dirs.some(([dx, dz]) => {
      const nx = x + dx;
      const nz = z + dz;
      if (nx < 1 || nx >= W - 1 || nz < 1 || nz >= W - 1) return false;
      const standFloor = planes[deckY][nz][nx];
      const standSpace = planes[aboveY][nz][nx];
      return (standFloor === '#' || standFloor === 'H') && (standSpace === '.' || standSpace === 'G');
    });
  };

  // 2층 히든 박스 (y=2, INVADERS -> 3층 y=5 워프) 2개 선정
  const f3WarpA = findSafeWarpTarget(5, [
    [7, 8],
    [9, 8],
    [8, 7],
    [8, 9],
    [6, 6],
    [10, 6],
    [8, 8]
  ]);
  const f3WarpB = findSafeWarpTarget(5, [
    [9, 8],
    [7, 8],
    [8, 9],
    [8, 7],
    [10, 10],
    [6, 10],
    [8, 8]
  ]);
  const f2HiddenPool = [
    [5, 3],
    [11, 13],
    [11, 3],
    [5, 13],
    [3, 6],
    [13, 10],
    [6, 4],
    [10, 12],
    [4, 7],
    [12, 9]
  ];
  const f2Picked = [];
  for (const [hx, hz] of f2HiddenPool) {
    if (f2Picked.length >= 2) break;
    if (!isDiggableHiddenBrick(hx, 2, hz, f2Reach)) continue;
    if (f2Picked.some(([px, pz]) => Math.abs(px - hx) + Math.abs(pz - hz) < 4)) continue;
    f2Picked.push([hx, hz]);
  }
  f2Picked.forEach(([hx, hz], idx) => {
    const wt = idx === 0 ? f3WarpA : f3WarpB;
    hiddenBoxes.push({
      id: `s${stageNumber}-f2-${idx === 0 ? 'a' : 'b'}`,
      x: hx,
      y: 2,
      z: hz,
      floorNumber: 2,
      gameType: 'INVADERS',
      warpTarget: {
        ...wt,
        floorNumber: 3,
        label: isFourFloors ? '3층 공중 회랑' : '3층 정상 성소'
      }
    });
  });

  // 3층 히든 박스 (y=4, GALAGA -> 4층 y=7 또는 3층 탈출구 앞 워프) 1~2개 선정
  const galagaTargetY = isFourFloors ? 7 : 5;
  const galagaTargetFloor = isFourFloors ? 4 : 3;
  const galagaWarpA = findSafeWarpTarget(galagaTargetY, [
    [8, 7],
    [7, 8],
    [8, 9],
    [9, 8],
    [7, 7],
    [9, 9]
  ]);
  const galagaWarpB = findSafeWarpTarget(galagaTargetY, [
    [8, 9],
    [9, 8],
    [8, 7],
    [7, 8],
    [9, 7],
    [7, 9]
  ]);
  const f3HiddenPool = isFourFloors
    ? [
        [6, 5],
        [10, 11],
        [10, 5],
        [6, 11],
        [5, 6],
        [11, 10],
        [7, 5],
        [9, 11],
        [6, 6],
        [10, 10]
      ]
    : [
        [8, 6],
        [8, 10],
        [6, 8],
        [10, 8],
        [7, 6],
        [9, 10]
      ];
  const f3HiddenLimit = isFourFloors ? 2 : 1;
  const f3Picked = [];
  for (const [hx, hz] of f3HiddenPool) {
    if (f3Picked.length >= f3HiddenLimit) break;
    if (!isDiggableHiddenBrick(hx, 4, hz)) continue;
    if (f3Picked.some(([px, pz]) => Math.abs(px - hx) + Math.abs(pz - hz) < 3)) continue;
    f3Picked.push([hx, hz]);
  }
  f3Picked.forEach(([hx, hz], idx) => {
    const wt = idx === 0 ? galagaWarpA : galagaWarpB;
    hiddenBoxes.push({
      id: `s${stageNumber}-f3-${idx === 0 ? 'a' : 'b'}`,
      x: hx,
      y: 4,
      z: hz,
      floorNumber: 3,
      gameType: 'GALAGA',
      warpTarget: {
        ...wt,
        floorNumber: galagaTargetFloor,
        label: isFourFloors ? '4층 옥상 성소' : '3층 탈출구 앞'
      }
    });
  });

  // 챕터별 안내 힌트 생성
  const hintByChapter = [
    `1층 팩맨 파워 모드로 돌파하고 2·3층 히든 박스(인베이더·갤럭시)와 테트리스 ${tetrisTargetLines}줄 관문을 공략하세요!`,
    `4층 솔라 지구라트! 2층 인베이더·3층 갤럭시 워프를 활용하고 가드를 구멍 함정에 유인해 보세요.`,
    `에메랄드 행잉 가든! 3층 교차 에너지 로프(+)로 층간 추격 가드를 따돌리며 정상으로 오르세요.`,
    `아메시스트 라비린스! 갇힌 가드의 머리 위를 밟고 건너며 테트리스 ${tetrisTargetLines}줄 관문에 도전하세요.`,
    `크림슨 시타델 최종 구역! 다층 추격 가드를 압사·함정으로 제압하고 테트리스 ${tetrisTargetLines}줄을 돌파하세요!`
  ];

  const rawStage = {
    stageNumber,
    name,
    themeIndex: chapterIndex,
    floorAngles,
    playerStartFacing: 'north',
    hint: hintByChapter[chapterIndex],
    tetrisTargetLines,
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
  if (safeNum <= PROTOTYPE_STAGES_3D.length) {
    return PROTOTYPE_STAGES_3D[safeNum - 1];
  }
  return generateProceduralStage3D(safeNum);
}

/**
 * 3D 문자열 레이어 정의를 게임 엔진이 바로 사용할 수 있는 3차원 격자 배열(grid[y][z][x])과
 * 스폰 좌표 목록, 층별 자동 카메라 프로필(floorProfiles)로 파싱합니다.
 */
export function parseStage3D(stageNumber) {
  const raw = getRawStage3D(stageNumber);
  const { width, height, depth, layers } = raw;

  const grid = [];
  let playerSpawn = null;
  const guardSpawns = [];
  const goldSpawns = [];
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
    playerSpawn = { x: 1, y: 1, z: depth - 2 };
  }

  const theme =
    typeof raw.themeIndex === 'number'
      ? getChapterTheme3DByIndex(raw.themeIndex)
      : getChapterTheme3DForStage(raw.stageNumber);

  const floorProfiles = buildFloorProfiles3D(raw.floorAngles);

  return {
    stageNumber: raw.stageNumber,
    chapterNumber: Math.floor((raw.stageNumber - 1) / 20) + 1,
    name: raw.name,
    hint: raw.hint,
    width,
    height,
    depth,
    theme,
    floorAngles: raw.floorAngles || [0, 15, 60],
    floorProfiles,
    playerStartFacing: raw.playerStartFacing || 'north',
    grid,
    playerSpawn,
    guardSpawns,
    goldSpawns,
    escapeTiles,
    tetrisTargetLines: raw.tetrisTargetLines || 2,
    hiddenBoxes: (raw.hiddenBoxes || []).map((hb) => ({
      ...hb,
      warpTarget: { ...hb.warpTarget }
    }))
  };
}
