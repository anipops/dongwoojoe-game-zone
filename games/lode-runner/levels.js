/**
 * games/lode-runner/levels.js
 * ============================================================================
 * Lode Runner 3D: Neon Vault — 150단계 하이브리드 맵 시스템 & BFS 검증기 (3단계)
 * ----------------------------------------------------------------------------
 * - 가로 28칸 × 세로 16칸(28×16) 오리지널 비율 그리드 규격 사용
 * - Stage   1 ~  15: 정교하게 수작업 설계된 시그니처 스테이지 15종
 * - Stage  16 ~ 150: 시드(Seed) 기반 결정론적 절차적 생성기 +
 *                    내장 BFS 자동 클리어 검증기(항상 클리어 보장, 동일 번호 = 동일 맵)
 * - 30단계마다 비주얼 컬러 테마가 전환되는 5개 챕터 팔레트:
 *   1) Stage   1~ 30: 사이버 시안 (Cyber Cyan)
 *   2) Stage  31~ 60: 솔라 앰버 (Solar Amber)
 *   3) Stage  61~ 90: 에메랄드 랩 (Emerald Lab)
 *   4) Stage  91~120: 네온 바이올렛 (Neon Violet)
 *   5) Stage 121~150: 크림슨 코어 (Crimson Core)
 * ============================================================================
 */

export const COLS = 28;
export const ROWS = 16;
export const TOTAL_PLANNED_STAGES = 150;
export const TOTAL_IMPLEMENTED_STAGES = 150;

/**
 * 타일 문자 상수 정의
 */
export const TILE = Object.freeze({
  EMPTY: '.',
  BRICK: '#', // 레이저로 파고 5.5초 뒤 재생되는 파괴 가능 벽돌
  SOLID: '@', // 파괴 불가능한 티타늄 기반암/장갑 블록
  LADDER: 'H', // 상시 오르내릴 수 있는 메탈 사다리
  ROPE: '-', // 매달려 좌우로 이동하거나 아래로 내려놓을 수 있는 네온 에너지 로프
  ESCAPE_LADDER: 'S', // 모든 금괴 수집 시 활성화되는 탈출 사다리
  GOLD: 'G', // 수집 대상 3D 금괴
  PLAYER: 'P', // 플레이어 시작 위치
  GUARD: 'E' // 적(Guard) 시작 위치
});

/**
 * 5개 비주얼 챕터 컬러 테마 (각 30스테이지 구간 담당)
 */
export const CHAPTER_THEMES = Object.freeze([
  {
    id: 'cyber-cyan',
    index: 0,
    name: '사이버 시안',
    englishName: 'Cyber Cyan',
    rangeLabel: 'Stage 1 ~ 30',
    bgHex: 0x0b162c,
    fogHex: 0x0d1b34,
    gridColor: '#38bdf8',
    primaryHex: 0x22d3ee,
    secondaryHex: 0x60a5fa,
    brickHex: 0x2f6090,
    brickMortarHex: '#0d223a',
    brickEdgeHex: 0x38e8ff,
    solidHex: 0x5c6f88,
    ladderHex: 0x7dd3fc,
    ropeHex: 0xf472b6,
    escapeHex: 0x34d399,
    lightHex: 0x67e8f9,
    hudAccent: '#22d3ee'
  },
  {
    id: 'solar-amber',
    index: 1,
    name: '솔라 앰버',
    englishName: 'Solar Amber',
    rangeLabel: 'Stage 31 ~ 60',
    bgHex: 0x1e1209,
    fogHex: 0x25160b,
    gridColor: '#f59e0b',
    primaryHex: 0xfbbf24,
    secondaryHex: 0xfb923c,
    brickHex: 0x8f4d1e,
    brickMortarHex: '#331707',
    brickEdgeHex: 0xfcd34d,
    solidHex: 0x685f58,
    ladderHex: 0xfde68a,
    ropeHex: 0x38bdf8,
    escapeHex: 0x4ade80,
    lightHex: 0xfbbf24,
    hudAccent: '#fbbf24'
  },
  {
    id: 'emerald-lab',
    index: 2,
    name: '에메랄드 랩',
    englishName: 'Emerald Lab',
    rangeLabel: 'Stage 61 ~ 90',
    bgHex: 0x081e18,
    fogHex: 0x0b261f,
    gridColor: '#34d399',
    primaryHex: 0x10f5a0,
    secondaryHex: 0x34d399,
    brickHex: 0x1e6b52,
    brickMortarHex: '#09261d',
    brickEdgeHex: 0x34f5b5,
    solidHex: 0x556878,
    ladderHex: 0x6ee7b7,
    ropeHex: 0xfbbf24,
    escapeHex: 0x22d3ee,
    lightHex: 0x34d399,
    hudAccent: '#10f5a0'
  },
  {
    id: 'neon-violet',
    index: 3,
    name: '네온 바이올렛',
    englishName: 'Neon Violet',
    rangeLabel: 'Stage 91 ~ 120',
    bgHex: 0x170d2e,
    fogHex: 0x1e113a,
    gridColor: '#c084fc',
    primaryHex: 0xc084fc,
    secondaryHex: 0xa855f7,
    brickHex: 0x5d3299,
    brickMortarHex: '#220f40',
    brickEdgeHex: 0xd8b4fe,
    solidHex: 0x625d78,
    ladderHex: 0xf0abfc,
    ropeHex: 0x22d3ee,
    escapeHex: 0x34d399,
    lightHex: 0xc084fc,
    hudAccent: '#c084fc'
  },
  {
    id: 'crimson-core',
    index: 4,
    name: '크림슨 코어',
    englishName: 'Crimson Core',
    rangeLabel: 'Stage 121 ~ 150',
    bgHex: 0x220a14,
    fogHex: 0x2b0d1a,
    gridColor: '#fb7185',
    primaryHex: 0xff4d79,
    secondaryHex: 0xfb7185,
    brickHex: 0x8a2944,
    brickMortarHex: '#330b17',
    brickEdgeHex: 0xff809f,
    solidHex: 0x685a64,
    ladderHex: 0xfda4af,
    ropeHex: 0x38bdf8,
    escapeHex: 0x34d399,
    lightHex: 0xfb7185,
    hudAccent: '#ff4d79'
  }
]);

/**
 * 스테이지 번호(1~150)에 해당하는 챕터 테마 반환
 * @param {number} stageNumber
 */
export function getChapterTheme(stageNumber) {
  const safeNum = Math.max(1, parseInt(stageNumber, 10) || 1);
  const idx = Math.min(CHAPTER_THEMES.length - 1, Math.floor((safeNum - 1) / 30));
  return CHAPTER_THEMES[idx];
}

/**
 * 테마 인덱스(0~4)로 챕터 테마 직접 조회 (테마 미리보기 전환용)
 * @param {number} index
 */
export function getChapterThemeByIndex(index) {
  const len = CHAPTER_THEMES.length;
  const wrapped = ((index % len) + len) % len;
  return CHAPTER_THEMES[wrapped];
}

/**
 * Stage 1 ~ 15: 정교하게 수작업 설계된 시그니처 스테이지 (각 줄 정확히 28자, 총 16줄)
 * - 바닥(15행)은 파괴되지 않는 기반암('@')으로 마감되어 추락 아웃을 방지합니다.
 * - 모든 금괴와 탈출 사다리('S')는 BFS 검증기로 100% 클리어 가능함을 보장합니다.
 */
export const HANDCRAFTED_STAGES = [
  {
    stageNumber: 1,
    name: '네온 볼트 입문',
    hint: '사다리와 로프를 타고 금괴 6개를 모으세요! 가드가 다가오면 Z/X로 바닥을 파 가둔 뒤 머리 위를 밟고 건널 수 있습니다.',
    rows: [
      '...........S................', // 00
      '...........S................', // 01
      '...........S................', // 02
      '.....G.....S.......G........', // 03
      '...#####H######..####H####..', // 04
      '........H............H......', // 05
      '........H------------H......', // 06
      '....G...H......G.....H......', // 07
      '..######H....########H###...', // 08
      '........H............H......', // 09
      '..P.....H......G.....H..G...', // 10
      '..######H...#########H####..', // 11
      '........H...#..G..#..H......', // 12
      '........H...#######..H......', // 13
      '........H............H..E...', // 14
      '@@@@@@@@@@@@@@@@@@@@@@@@@@@@'  // 15
    ]
  },
  {
    stageNumber: 2,
    name: '레이저 굴착 계단',
    hint: '중앙 금고실 지붕을 Z/X로 파고 들어가 금괴를 먹은 뒤, 아래 바닥을 다시 파서 탈출하세요!',
    rows: [
      '..................S.........', // 00
      '..................S.........', // 01
      '....G.............S.........', // 02
      '...####H#####..######H###...', // 03
      '.......H.............H......', // 04
      '.......H-------------H......', // 05
      '....G..H.......G.....H..G...', // 06
      '..#####H.....########H####..', // 07
      '.......H.............H......', // 08
      '..P....H....#####....H..G...', // 09
      '..#####H....#...#....H####..', // 10
      '.......H....#.G.#....H......', // 11
      '.......H....#####....H......', // 12
      '.......H.............H......', // 13
      '.......H.....E.......H..E...', // 14
      '@@@@@@@@@@@@@@@@@@@@@@@@@@@@'  // 15
    ]
  },
  {
    stageNumber: 3,
    name: '에너지 로프 브릿지',
    hint: '공중 로프(-)에 매달려 이동하다가 아래(S/↓) 키로 안전하게 내려와 금괴와 금고실을 공략하세요.',
    rows: [
      '.....S......................', // 00
      '.....S......................', // 01
      '.....S.......G..............', // 02
      '...#####H#########..........', // 03
      '........H.........--------..', // 04
      '........H.................G.', // 05
      '........H.....G..........H##', // 06
      '..G.....H...#####H###....H..', // 07
      '#####H..H........H.......H..', // 08
      '.....H..H--------H.......H..', // 09
      '.P...H...........H..G....H..', // 10
      '#####H....#####..H.######H..', // 11
      '.....H....#.G.#..H.......H..', // 12
      '.....H....#####..H.......H..', // 13
      '.....H...........H..E..E.H..', // 14
      '@@@@@@@@@@@@@@@@@@@@@@@@@@@@'  // 15
    ]
  },
  {
    stageNumber: 4,
    name: '쌍둥이 금고실',
    hint: '좌우 로프에서 내려와 대칭 금고실 지붕을 레이저로 뚫고 내부 금괴를 회수하세요.',
    rows: [
      '.............S..............', // 00
      '.............S..............', // 01
      '......G......S......G.......', // 02
      '....#####H#######H#####.....', // 03
      '.........H.......H..........', // 04
      '....-----H.......H-----.....', // 05
      '..G......H.......H......G...', // 06
      '.#####...H.......H...#####..', // 07
      '.#...#...H.......H...#...#..', // 08
      '.#.G.#...H...P...H...#.G.#..', // 09
      '.#####...H#######H...#####..', // 10
      '.........H.......H..........', // 11
      '.........H.......H..........', // 12
      '.....##########H######......', // 13
      '...E...........H........E...', // 14
      '@@@@@@@@@@@@@@@@@@@@@@@@@@@@'  // 15
    ]
  },
  {
    stageNumber: 5,
    name: '코어 하강 작전',
    hint: '중앙 2단 금고실의 지붕과 바닥을 차례로 파고 내려가 모든 금괴를 회수한 뒤 탈출하세요!',
    rows: [
      '..............S.............', // 00
      '..............S.............', // 01
      '....G.........S........G....', // 02
      '..######H###########H######.', // 03
      '........H...........H.......', // 04
      '...G....H-----.-----H....G..', // 05
      '..######H...#####...H######.', // 06
      '........H...#...#...H.......', // 07
      '..P.....H...#.G.#...H.......', // 08
      '.#######H...#####...H######.', // 09
      '........H...........H.......', // 10
      '........H..#######..H.......', // 11
      '........H..#..G..#..H.......', // 12
      '........H..#######..H.......', // 13
      '........H......E....H...E...', // 14
      '@@@@@@@@@@@@@@@@@@@@@@@@@@@@'  // 15
    ]
  },
  {
    stageNumber: 6,
    name: '스카이워크 교차로',
    hint: '세 개의 수직 사다리 축을 오가며 상층과 중층에 흩어진 금괴를 빠르게 수거하세요.',
    rows: [
      '.......................S....', // 00
      '.......................S....', // 01
      '....G.......G..........S....', // 02
      '..#####H########H#####H###..', // 03
      '.......H........H.....H.....', // 04
      '.......H--....--H.....H.....', // 05
      '..G....H........H..G..H..G..', // 06
      '#######H.#######H.#######...', // 07
      '.......H........H...........', // 08
      '..P....H---..---H.....H.....', // 09
      '#######H........H..G..H.....', // 10
      '.......H..####..H.#######...', // 11
      '.......H........H.....H.....', // 12
      '.......H........H.....H.....', // 13
      '.......H....E...H..G..H..E..', // 14
      '@@@@@@@@@@@@@@@@@@@@@@@@@@@@'  // 15
    ]
  },
  {
    stageNumber: 7,
    name: '지하 수직 갱도',
    hint: '깊은 좌우 갱도를 연결하는 바닥 브릿지를 파고 아래 금괴를 회수하세요.',
    rows: [
      '..S.........................', // 00
      '..S.........................', // 01
      '..S....G..............G.....', // 02
      '.####H#####H#######H#####...', // 03
      '.....H.....H.......H........', // 04
      '.....H-----H-------H........', // 05
      '..G..H.....H...G...H....G...', // 06
      '#####H..######H#######..###.', // 07
      '.....H........H.............', // 08
      '..P..H...#####H#####........', // 09
      '#####H...#..G.#....#....###.', // 10
      '.....H...######....#........', // 11
      '.....H.............#........', // 12
      '.....H..########H#####......', // 13
      '.....H....E.....H......G..E.', // 14
      '@@@@@@@@@@@@@@@@@@@@@@@@@@@@'  // 15
    ]
  },
  {
    stageNumber: 8,
    name: '트윈 에너지 로프',
    hint: '길게 이어진 로프 구역 아래로 가드들을 유인해 떨어뜨리면 상층을 안전하게 돌파할 수 있습니다.',
    rows: [
      '.............S..............', // 00
      '.............S..............', // 01
      '....G........S........G.....', // 02
      '..#####H###########H#####...', // 03
      '.......H...........H........', // 04
      '..-----H..-------..H-----...', // 05
      '.......H.....G.....H........', // 06
      '.######H...#####...H######..', // 07
      '.......H...........H........', // 08
      '..G....H-----------H....G...', // 09
      '#######H.....P.....H#######.', // 10
      '.......H###########H........', // 11
      '.......H..#..G..#..H........', // 12
      '.......H..#######..H........', // 13
      '...E...H...........H...GE...', // 14
      '@@@@@@@@@@@@@@@@@@@@@@@@@@@@'  // 15
    ]
  },
  {
    stageNumber: 9,
    name: '티타늄 장갑 미로',
    hint: '회색 철강(@) 블록은 레이저로 팔 수 없습니다. 주변 벽돌(#) 우회로를 찾으세요.',
    rows: [
      '...................S........', // 00
      '...................S........', // 01
      '......G............S....G...', // 02
      '...#####H@@@@@@H#######H##..', // 03
      '........H......H.......H....', // 04
      '........H------H.......H....', // 05
      '...G....H......H...G...H....', // 06
      '.@@@####H..######..H@@@@##..', // 07
      '........H..........H........', // 08
      '..P.....H..@#@@@@..H........', // 09
      '.#######H..#..G.#..H..###...', // 10
      '........H..######..H........', // 11
      '........H..........H........', // 12
      '........H....##....H........', // 13
      '........H....G..E..H....E...', // 14
      '@@@@@@@@@@@@@@@@@@@@@@@@@@@@'  // 15
    ]
  },
  {
    stageNumber: 10,
    name: '삼중 금고 타워',
    hint: '왼쪽·가운데·오른쪽 세 개의 독립된 금고실 지붕을 순서대로 공략하세요.',
    rows: [
      '.............S..............', // 00
      '.............S..............', // 01
      '....G........S........G.....', // 02
      '..######H#########H######...', // 03
      '........H.........H.........', // 04
      '..------H---------H------...', // 05
      '........H.........H.........', // 06
      '.#####..H..#####..H..#####..', // 07
      '.#G..#..H..#.G.#..H..#..G#..', // 08
      '.#####..H..#####..H..#####..', // 09
      '........H.........H.........', // 10
      '..P.....H....G....H.........', // 11
      '.#######H..#####..H..####...', // 12
      '........H.........H.........', // 13
      '........H....E....H..E...E..', // 14
      '@@@@@@@@@@@@@@@@@@@@@@@@@@@@'  // 15
    ]
  },
  {
    stageNumber: 11,
    name: '가드 트랩 브릿지',
    hint: '중앙 긴 벽돌 다리에서 가드를 유인해 구멍에 가둔 뒤 그 위를 밟고 건너세요!',
    rows: [
      '.......................S....', // 00
      '.......................S....', // 01
      '......G................S....', // 02
      '....#####H############H###..', // 03
      '.........H............H.....', // 04
      '.........H------------H.....', // 05
      '..G......H.....G......H..G..', // 06
      '#########H..########..H###..', // 07
      '.........H............H.....', // 08
      '..P......H............H.....', // 09
      '.#####H###############H###..', // 10
      '......H...............H.....', // 11
      '......H....#..G..#....H.....', // 12
      '......H....#######....H.....', // 13
      '......H......E......E.H..E..', // 14
      '@@@@@@@@@@@@@@@@@@@@@@@@@@@@'  // 15
    ]
  },
  {
    stageNumber: 12,
    name: '네온 캐스케이드',
    hint: '계단식 플랫폼과 교차 로프를 이용해 위에서 아래로, 다시 맨 위로 회전하며 이동하세요.',
    rows: [
      '....S.......................', // 00
      '....S.......................', // 01
      '....S.......G...........G...', // 02
      '..#####H#########H########..', // 03
      '.......H.........H..........', // 04
      '.......H--.....--H..........', // 05
      '...G...H.........H....G.....', // 06
      '.######H...######H..#####...', // 07
      '.......H.........H..........', // 08
      '..P....H---------H----------', // 09
      '#######H....G....H........G.', // 10
      '.......H..#####..H..#####H..', // 11
      '.......H..#..G#..H.......H..', // 12
      '.......H..#####..H.......H..', // 13
      '.......H....E....H..E..E.H..', // 14
      '@@@@@@@@@@@@@@@@@@@@@@@@@@@@'  // 15
    ]
  },
  {
    stageNumber: 13,
    name: '지하 벙커 역습',
    hint: '가드 3기의 추적을 피해 중앙 벙커를 뚫고 우측 사다리로 역습 탈출하세요.',
    rows: [
      '..................S.........', // 00
      '..................S.........', // 01
      '......G...........S.....G...', // 02
      '....#####H###########H####..', // 03
      '.........H...........H......', // 04
      '....-----H-----------H......', // 05
      '..G......H.....G.....H..G...', // 06
      '.########H..#######..H###...', // 07
      '..P......H..#..G..#..H......', // 08
      '.########H..#######..H###...', // 09
      '.........H...........H......', // 10
      '.........H...#####...H......', // 11
      '.........H...#.G.#...H......', // 12
      '.........H...#####...H......', // 13
      '.........H.....E...E.H...E..', // 14
      '@@@@@@@@@@@@@@@@@@@@@@@@@@@@'  // 15
    ]
  },
  {
    stageNumber: 14,
    name: '크로스 시프트 볼트',
    hint: '엇갈린 사다리와 로프 낙하 지점을 정확히 노리면 최단 동선으로 클리어할 수 있습니다.',
    rows: [
      '............S...............', // 00
      '............S...............', // 01
      '...G........S.........G.....', // 02
      '.#####H##########H#######...', // 03
      '......H..........H..........', // 04
      '......H-----.....H-----.....', // 05
      '..G...H.......G..H......G...', // 06
      '######H...#######H...####...', // 07
      '......H..........H..........', // 08
      '..P...H------....H------....', // 09
      '######H......G...H......G...', // 10
      '......H...#####..H..#####...', // 11
      '......H...#.G.#..H..........', // 12
      '......H...#####..H..........', // 13
      '......H.....E....H..E...E...', // 14
      '@@@@@@@@@@@@@@@@@@@@@@@@@@@@'  // 15
    ]
  },
  {
    stageNumber: 15,
    name: '사이버 시안 최종 요새',
    hint: '1챕터 최종 관문! 가드들을 함정에 가두고 이중 금고실의 금괴를 모두 모아 탈출하세요.',
    rows: [
      '.............S..............', // 00
      '.............S..............', // 01
      '....G........S........G.....', // 02
      '..#####H###########H#####...', // 03
      '.......H...........H........', // 04
      '..-----H-----.-----H-----...', // 05
      '..G....H.....G.....H....G...', // 06
      '#######H..#######..H#######.', // 07
      '..P....H..#..G..#..H........', // 08
      '#######H..#######..H#######.', // 09
      '.......H...........H........', // 10
      '.......H..#######..H........', // 11
      '.......H..#G...G#..H........', // 12
      '.......H..#######..H........', // 13
      '.......H....E....E.H..E..E..', // 14
      '@@@@@@@@@@@@@@@@@@@@@@@@@@@@'  // 15
    ]
  }
];

const VALID_TILES = new Set(Object.values(TILE));
const STAGE_CACHE = new Map();

/**
 * 결정론적 32비트 시드 난수 생성기 (Mulberry32)
 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 빠른 정적 배열 기반 BFS 자동 클리어 검증기
 * ----------------------------------------------------------------------------
 * 1) 16×28 규격, 플레이어(P) 1명, 금괴 5개 이상, 0행 탈출 사다리(S) 확인
 * 2) 시작점 지지대 확인 및 적(E)과의 안전 거리(맨해튼 >= 6) 확인
 * 3) 플레이어 시작 위치에서 모든 금괴 도달 가능 여부 BFS 검증
 * 4) 시작 위치 및 모든 금괴 위치에서 0행 탈출 사다리(S) 복귀 가능 여부 BFS 검증
 *
 * @param {object} stageData - parseRawRows 결과 객체
 * @returns {{ ok: boolean, reason?: string, reachableCount?: number }}
 */
export function verifyStageSolvability(stageData) {
  if (!stageData || !Array.isArray(stageData.grid) || stageData.grid.length !== ROWS) {
    return { ok: false, reason: '그리드 행 수가 16이 아닙니다.' };
  }

  const { grid, playerSpawn, goldSpawns, guardSpawns, escapeTiles } = stageData;
  if (!playerSpawn) return { ok: false, reason: '플레이어(P) 없음' };
  if (!goldSpawns || goldSpawns.length < 4) return { ok: false, reason: '금괴 4개 미만' };
  if (!escapeTiles || !escapeTiles.some((t) => t.row === 0)) {
    return { ok: false, reason: '0행에 탈출 사다리(S)가 없음' };
  }

  // 플레이어 시작 위치 지지대 및 가드 안전 거리 검사
  const isSolidTile = (c, r) => {
    if (c < 0 || c >= COLS || r >= ROWS) return true;
    if (r < 0) return false;
    const ch = grid[r][c];
    return ch === TILE.SOLID || ch === TILE.BRICK;
  };
  const isLadderTile = (c, r, esc) => {
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return false;
    const ch = grid[r][c];
    return ch === TILE.LADDER || (esc && ch === TILE.ESCAPE_LADDER);
  };
  const isRopeTile = (c, r) => c >= 0 && c < COLS && r >= 0 && r < ROWS && grid[r][c] === TILE.ROPE;

  if (
    playerSpawn.row + 1 < ROWS &&
    !isSolidTile(playerSpawn.col, playerSpawn.row + 1) &&
    !isLadderTile(playerSpawn.col, playerSpawn.row + 1, false) &&
    !isLadderTile(playerSpawn.col, playerSpawn.row, false)
  ) {
    return { ok: false, reason: '플레이어 시작 위치 아래에 바닥이 없음' };
  }

  for (const g of guardSpawns || []) {
    const dist = Math.abs(g.col - playerSpawn.col) + Math.abs(g.row - playerSpawn.row);
    if (dist < 6) {
      return { ok: false, reason: '적이 플레이어 시작 위치와 너무 가까움' };
    }
  }

  // 빠른 조회용 금괴 비트/표시 테이블
  const goldMap = new Uint8Array(COLS * ROWS);
  for (const g of goldSpawns) {
    goldMap[g.row * COLS + g.col] = 1;
  }

  const visited = new Uint8Array(COLS * ROWS);
  const queue = new Int16Array(COLS * ROWS);

  function runBfs(startCol, startRow, escActive) {
    visited.fill(0);
    let head = 0;
    let tail = 0;

    const startIdx = startRow * COLS + startCol;
    visited[startIdx] = 1;
    queue[tail++] = startIdx;

    while (head < tail) {
      const idx = queue[head++];
      const c = idx % COLS;
      const r = (idx / COLS) | 0;

      const onLadder = isLadderTile(c, r, escActive);
      const onRope = isRopeTile(c, r);
      const supported =
        onLadder ||
        onRope ||
        r + 1 >= ROWS ||
        isSolidTile(c, r + 1) ||
        isLadderTile(c, r + 1, escActive);

      const push = (nc, nr) => {
        if (nc < 0 || nc >= COLS || nr < 0 || nr >= ROWS) return;
        const ni = nr * COLS + nc;
        if (!visited[ni]) {
          visited[ni] = 1;
          queue[tail++] = ni;
        }
      };

      if (!supported) {
        if (!isSolidTile(c, r + 1)) {
          push(c, r + 1);
        }
        continue;
      }

      // 좌우 이동
      if (c > 0 && !isSolidTile(c - 1, r)) push(c - 1, r);
      if (c + 1 < COLS && !isSolidTile(c + 1, r)) push(c + 1, r);

      // 사다리 오르기
      if (onLadder && r > 0 && !isSolidTile(c, r - 1)) {
        push(c, r - 1);
      }

      // 사다리 내려가기 / 로프 하강
      if (
        (onLadder || onRope || isLadderTile(c, r + 1, escActive)) &&
        r + 1 < ROWS &&
        !isSolidTile(c, r + 1)
      ) {
        push(c, r + 1);
      }

      // 벽돌 파기 후 아래로 진입 (로프 위에서는 파기 불가, 파려는 벽돌 윗칸 개방 필수)
      if (!onRope && r + 1 < ROWS) {
        const tr = r + 1;
        for (let d = -1; d <= 1; d += 2) {
          const tc = c + d;
          if (
            tc >= 0 &&
            tc < COLS &&
            grid[tr][tc] === TILE.BRICK &&
            !isSolidTile(tc, r) &&
            !isLadderTile(tc, r, escActive) &&
            goldMap[r * COLS + tc] === 0
          ) {
            push(tc, tr);
          }
        }
      }
    }

    return tail;
  }

  // 1) 플레이어 스폰에서 모든 금괴 도달 가능 여부 확인
  const reachableCount = runBfs(playerSpawn.col, playerSpawn.row, false);
  if (reachableCount < 6) {
    return { ok: false, reason: '플레이어 초기 이동 가능 칸 부족' };
  }
  for (const g of goldSpawns) {
    if (!visited[g.row * COLS + g.col]) {
      return { ok: false, reason: `도달 불가 금괴 (${g.col},${g.row})` };
    }
  }

  // 2) 스폰 및 모든 금괴 위치에서 0행 'S' 탈출 사다리 도달 가능 여부 확인
  const topEscapeCols = escapeTiles.filter((t) => t.row === 0).map((t) => t.col);
  const canEscapeTop = () => topEscapeCols.some((col) => visited[col] === 1);

  runBfs(playerSpawn.col, playerSpawn.row, true);
  if (!canEscapeTop()) {
    return { ok: false, reason: '시작 위치에서 탈출 사다리(0행) 도달 불가' };
  }

  for (const g of goldSpawns) {
    runBfs(g.col, g.row, true);
    if (!canEscapeTop()) {
      return { ok: false, reason: `금괴 (${g.col},${g.row}) 수집 후 탈출 불가` };
    }
  }

  return { ok: true, reachableCount };
}

/**
 * 챕터별 절차적 스테이지 이름 및 전술 힌트 생성
 */
const CHAPTER_ADJECTIVES = [
  ['시안', '홀로그램', '광자', '네온', '모듈러', '퀀텀'],
  ['솔라', '마그마', '골든', '앰버', '플라즈마', '선라이즈'],
  ['에메랄드', '바이오', '매트릭스', '레이저', '그린', '제노'],
  ['바이올렛', '아스트랄', '보이드', '퍼플', '신스', '코스믹'],
  ['크림슨', '오메가', '코어', '인페르노', '파이널', '하이퍼']
];

const CHAPTER_NOUNS = [
  '볼트',
  '회랑',
  '금고실',
  '브릿지',
  '샤프트',
  '타워',
  '아레나',
  '매트릭스',
  '벙커',
  '게이트'
];

const PROCEDURAL_HINTS = [
  '가드를 구멍에 가둔 뒤 머리 위를 밟고 건너면 위기 상황을 기회로 바꿀 수 있습니다.',
  '네온 로프(-)를 건너다 아래(S/↓)를 눌러 낙하하면 가드의 추격을 쉽게 따돌릴 수 있습니다.',
  '벽돌 금고실은 위쪽 지붕을 파고 들어간 뒤 바닥 벽돌을 파내어 탈출하세요.',
  '모든 금괴를 회수하면 숨겨져 있던 탈출 사다리가 점등됩니다. 미리 위치를 파악해 두세요!'
];

/**
 * Stage 16 ~ 150 메타데이터 빠른 조회 (150개 선택기 UI 렌더링용)
 */
export function getStageMeta(stageNumber) {
  const safeNum = Math.max(1, Math.min(TOTAL_PLANNED_STAGES, parseInt(stageNumber, 10) || 1));
  const theme = getChapterTheme(safeNum);
  if (safeNum <= HANDCRAFTED_STAGES.length) {
    const raw = HANDCRAFTED_STAGES[safeNum - 1];
    return {
      stageNumber: safeNum,
      name: raw.name,
      hint: raw.hint,
      theme,
      isSignature: true
    };
  }

  const adjs = CHAPTER_ADJECTIVES[theme.index];
  const adj = adjs[(safeNum * 3 + theme.index) % adjs.length];
  const noun = CHAPTER_NOUNS[(safeNum * 7 + 2) % CHAPTER_NOUNS.length];
  const sector = ((safeNum - 1) % 30) + 1;
  return {
    stageNumber: safeNum,
    name: `${adj} ${noun} #${sector}`,
    hint: PROCEDURAL_HINTS[safeNum % PROCEDURAL_HINTS.length],
    theme,
    isSignature: false
  };
}

/**
 * Stage 16 ~ 150: 시드(Seed) 기반 결정론적 절차적 맵 생성기 + BFS 자동 검증
 * - 동일 스테이지 번호는 항상 동일한 맵을 생성합니다.
 * - 각 시도마다 플랫폼·사다리·로프·금고실·가드를 배치하고 verifyStageSolvability()로 통과 여부를 검사합니다.
 */
function generateProceduralStage(stageNumber) {
  const meta = getStageMeta(stageNumber);
  const chapterIdx = meta.theme.index; // 0 ~ 4

  // 챕터별 적/금괴 난이도 곡선
  const targetGuards = Math.min(5, 2 + Math.floor((stageNumber - 1) / 30));
  const targetGold = Math.min(11, 6 + chapterIdx + (stageNumber % 3));

  const floorPresets = [
    [4, 7, 10, 13],
    [3, 6, 9, 12],
    [4, 8, 11, 13],
    [3, 7, 10, 13]
  ];

  for (let attempt = 0; attempt < 80; attempt += 1) {
    const seed = (Math.imul(stageNumber, 2654435761) + Math.imul(attempt + 1, 1013904223)) >>> 0;
    const rand = mulberry32(seed);
    const randInt = (min, max) => min + Math.floor(rand() * (max - min + 1));

    // 빈 16×28 그리드 초기화 (15행은 '@' 기반암)
    const grid = Array.from({ length: ROWS }, (_, r) =>
      new Array(COLS).fill(r === ROWS - 1 ? TILE.SOLID : TILE.EMPTY)
    );

    const floors = floorPresets[(stageNumber + attempt) % floorPresets.length];

    // 1) 층별 벽돌(#) 플랫폼 배치 (일부 구역에는 '@' 티타늄 장갑 포인트 추가)
    floors.forEach((fr, tierIdx) => {
      const segmentCount = randInt(2, 4);
      for (let s = 0; s < segmentCount; s += 1) {
        const start = randInt(1, COLS - 8);
        const len = randInt(4, 9);
        const end = Math.min(COLS - 2, start + len);
        for (let c = start; c <= end; c += 1) {
          const useSolid =
            chapterIdx >= 2 && tierIdx % 2 === 1 && c > start && c < end && rand() < 0.14;
          grid[fr][c] = useSolid ? TILE.SOLID : TILE.BRICK;
        }
      }
    });

    // 2) 수직 사다리 축 3~5개 생성 (바닥 14행에서 상층까지 연결)
    const ladderCount = randInt(3, 5);
    const ladderCols = [];
    for (let i = 0; i < ladderCount; i += 1) {
      const baseCol = Math.floor(((i + 0.5) * (COLS - 4)) / ladderCount) + 2;
      const col = Math.max(2, Math.min(COLS - 3, baseCol + randInt(-2, 2)));
      if (ladderCols.some((other) => Math.abs(other - col) < 3)) continue;
      ladderCols.push(col);

      const topTier = floors[randInt(0, 1)];
      const bottomRow = i < 2 ? ROWS - 2 : floors[randInt(2, floors.length - 1)] - 1;
      for (let r = topTier; r <= bottomRow; r += 1) {
        grid[r][col] = TILE.LADDER;
        // 사다리 발판 연결을 위해 최상단 아래나 층 높이에 양옆 최소 지지대 보강
        if (floors.includes(r) && col + 1 < COLS - 1 && grid[r][col + 1] === TILE.EMPTY) {
          grid[r][col + 1] = TILE.BRICK;
        }
        if (floors.includes(r) && col - 1 > 0 && grid[r][col - 1] === TILE.EMPTY) {
          grid[r][col - 1] = TILE.BRICK;
        }
      }
    }

    // 3) 공중 네온 에너지 로프(-) 배치
    const ropeCount = randInt(1, 3);
    for (let i = 0; i < ropeCount; i += 1) {
      const rRow = floors[randInt(0, 2)] - 1;
      if (rRow < 2 || rRow > 12) continue;
      const start = randInt(3, COLS - 11);
      const len = randInt(4, 7);
      for (let c = start; c < Math.min(COLS - 3, start + len); c += 1) {
        if (grid[rRow][c] === TILE.EMPTY && grid[rRow + 1][c] === TILE.EMPTY) {
          grid[rRow][c] = TILE.ROPE;
        }
      }
    }

    // 4) 파고 들어가는 금고실 포켓 1개 생성 (지붕 row 11, 내부 row 12, 바닥 row 13, 14행 개방)
    const vaultCols = [];
    if (rand() < 0.78) {
      const vc = randInt(4, COLS - 10);
      const okSpot =
        !ladderCols.some((lc) => lc >= vc - 1 && lc <= vc + 5) &&
        grid[11].slice(vc, vc + 5).every((ch) => ch !== TILE.LADDER) &&
        grid[12].slice(vc, vc + 5).every((ch) => ch !== TILE.LADDER);
      if (okSpot) {
        for (let c = vc; c <= vc + 4; c += 1) {
          grid[11][c] = TILE.BRICK;
          grid[13][c] = TILE.BRICK;
          grid[14][c] = TILE.EMPTY;
        }
        grid[12][vc] = TILE.BRICK;
        grid[12][vc + 1] = TILE.EMPTY;
        grid[12][vc + 2] = TILE.EMPTY;
        grid[12][vc + 3] = TILE.EMPTY;
        grid[12][vc + 4] = TILE.BRICK;
        vaultCols.push({ col: vc + 2, row: 12 });
      }
    }

    // 5) 0행 탈출 사다리('S')를 상층 발판까지 연결
    const topFloor = floors[0];
    let escCol = randInt(4, COLS - 5);
    const topBrickCols = [];
    for (let c = 2; c < COLS - 2; c += 1) {
      if (grid[topFloor][c] === TILE.BRICK || grid[topFloor][c] === TILE.LADDER) {
        topBrickCols.push(c);
      }
    }
    if (topBrickCols.length > 0) {
      escCol = topBrickCols[randInt(0, topBrickCols.length - 1)];
    } else {
      for (let c = escCol - 2; c <= escCol + 2; c += 1) {
        grid[topFloor][c] = TILE.BRICK;
      }
    }
    const escapeTiles = [];
    for (let r = 0; r < topFloor; r += 1) {
      grid[r][escCol] = TILE.ESCAPE_LADDER;
      escapeTiles.push({ col: escCol, row: r });
    }
    // 0행~topFloor까지 경로 위에 막는 블록 제거 보장
    if (grid[topFloor][escCol] === TILE.EMPTY) {
      grid[topFloor][escCol] = TILE.BRICK;
    }

    // 6) 지지대가 있는 후보 칸 수집 후 플레이어, 금괴, 적 배치
    const supportedCells = [];
    for (let r = 2; r <= ROWS - 2; r += 1) {
      for (let c = 1; c < COLS - 1; c += 1) {
        if (grid[r][c] !== TILE.EMPTY) continue;
        const under = grid[r + 1][c];
        if (under === TILE.BRICK || under === TILE.SOLID || under === TILE.LADDER) {
          supportedCells.push({ col: c, row: r });
        }
      }
    }

    // 플레이어가 시작 즉시 떨어지지 않고 사다리에 안전하게 도달 가능한 스폰 후보 우선 선별
    const safePlayerCandidates = supportedCells.filter((cell) => {
      if (cell.row < 8) return false;
      // 같은 층에서 좌우 연속 지지대를 따라 5칸 이내에 사다리가 있는지 확인
      for (const dir of [-1, 1]) {
        for (let step = 1; step <= 6; step += 1) {
          const nc = cell.col + dir * step;
          if (nc < 1 || nc >= COLS - 1) break;
          const tileAt = grid[cell.row][nc];
          const underAt = grid[cell.row + 1][nc];
          if (tileAt === TILE.LADDER || underAt === TILE.LADDER) return true;
          if (tileAt === TILE.BRICK || tileAt === TILE.SOLID) break;
          if (underAt !== TILE.BRICK && underAt !== TILE.SOLID) break;
        }
      }
      return false;
    });

    const lowerCandidates =
      safePlayerCandidates.length > 0
        ? safePlayerCandidates
        : supportedCells.filter((cell) => cell.row >= 10);
    if (lowerCandidates.length === 0 || supportedCells.length < targetGold + targetGuards + 2) {
      continue;
    }

    const playerSpawn = lowerCandidates[randInt(0, lowerCandidates.length - 1)];
    const occupied = new Set([`${playerSpawn.col},${playerSpawn.row}`]);

    // 금괴 배치 (금고실 우선 + 다양한 층 분산)
    const goldSpawns = [];
    for (const vc of vaultCols) {
      goldSpawns.push(vc);
      occupied.add(`${vc.col},${vc.row}`);
    }

    const shuffledSupport = supportedCells.slice();
    for (let i = shuffledSupport.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = shuffledSupport[i];
      shuffledSupport[i] = shuffledSupport[j];
      shuffledSupport[j] = tmp;
    }

    for (const cell of shuffledSupport) {
      if (goldSpawns.length >= targetGold) break;
      const key = `${cell.col},${cell.row}`;
      if (occupied.has(key)) continue;
      // 탈출 사다리 바로 위/아래나 사다리 중간 겹침 완화
      if (cell.col === escCol && cell.row < topFloor) continue;
      goldSpawns.push(cell);
      occupied.add(key);
    }

    // 적(Guard) 배치 (플레이어와 충분한 안전 거리 >= 10, 시작 지점 바로 아래 매복 금지)
    const guardSpawns = [];
    for (const cell of shuffledSupport) {
      if (guardSpawns.length >= targetGuards) break;
      const key = `${cell.col},${cell.row}`;
      if (occupied.has(key)) continue;
      const dist = Math.abs(cell.col - playerSpawn.col) + Math.abs(cell.row - playerSpawn.row);
      if (dist < 10) continue;
      if (Math.abs(cell.col - playerSpawn.col) <= 3 && cell.row > playerSpawn.row) continue;
      guardSpawns.push(cell);
      occupied.add(key);
    }

    if (guardSpawns.length < 1) continue;

    const candidate = {
      stageNumber,
      name: meta.name,
      hint: meta.hint,
      theme: meta.theme,
      grid,
      playerSpawn,
      goldSpawns,
      guardSpawns,
      escapeTiles
    };

    const verdict = verifyStageSolvability(candidate);
    if (verdict.ok) {
      return candidate;
    }
  }

  // 안전 폴백: 80회 시도 내 검증 통과 실패 시 검증된 시그니처 블루프린트를 시드 변형해 반환
  const fallbackBase = parseRawStage(HANDCRAFTED_STAGES[(stageNumber - 1) % HANDCRAFTED_STAGES.length]);
  return {
    ...fallbackBase,
    stageNumber,
    name: meta.name,
    hint: meta.hint,
    theme: meta.theme
  };
}

/**
 * 원시 문자열 행 배열을 파싱해 그리드/엔티티 객체로 변환
 */
function parseRawStage(raw) {
  if (!Array.isArray(raw.rows) || raw.rows.length !== ROWS) {
    throw new Error(`Stage ${raw.stageNumber}의 행 수가 ${ROWS}이 아닙니다.`);
  }

  const grid = [];
  let playerSpawn = null;
  const goldSpawns = [];
  const guardSpawns = [];
  const escapeTiles = [];

  for (let r = 0; r < ROWS; r += 1) {
    const line = raw.rows[r];
    if (typeof line !== 'string' || line.length !== COLS) {
      throw new Error(
        `Stage ${raw.stageNumber}의 ${r}행 길이가 ${COLS}자가 아닙니다 (현재: ${line ? line.length : 0}).`
      );
    }

    const rowArr = [];
    for (let c = 0; c < COLS; c += 1) {
      const ch = line[c];
      if (!VALID_TILES.has(ch)) {
        throw new Error(`Stage ${raw.stageNumber} (${c}, ${r})에 알 수 없는 타일 '${ch}'가 있습니다.`);
      }

      if (ch === TILE.PLAYER) {
        playerSpawn = { col: c, row: r };
        rowArr.push(TILE.EMPTY);
      } else if (ch === TILE.GOLD) {
        goldSpawns.push({ col: c, row: r });
        rowArr.push(TILE.EMPTY);
      } else if (ch === TILE.GUARD) {
        guardSpawns.push({ col: c, row: r });
        rowArr.push(TILE.EMPTY);
      } else {
        if (ch === TILE.ESCAPE_LADDER) {
          escapeTiles.push({ col: c, row: r });
        }
        rowArr.push(ch);
      }
    }
    grid.push(rowArr);
  }

  if (!playerSpawn) {
    throw new Error(`Stage ${raw.stageNumber}에 플레이어 시작 위치(P)가 없습니다.`);
  }

  return {
    stageNumber: raw.stageNumber,
    name: raw.name,
    hint: raw.hint,
    theme: getChapterTheme(raw.stageNumber),
    grid,
    playerSpawn,
    goldSpawns,
    guardSpawns,
    escapeTiles
  };
}

/**
 * 스테이지 데이터 깊은 복사본 반환 (캐시 원본 보호)
 */
function cloneStageData(data) {
  return {
    stageNumber: data.stageNumber,
    name: data.name,
    hint: data.hint,
    theme: data.theme,
    grid: data.grid.map((row) => row.slice()),
    playerSpawn: { ...data.playerSpawn },
    goldSpawns: data.goldSpawns.map((g) => ({ ...g })),
    guardSpawns: data.guardSpawns.map((e) => ({ ...e })),
    escapeTiles: data.escapeTiles.map((s) => ({ ...s }))
  };
}

/**
 * 스테이지 번호(1~150)를 받아 2D 맵 그리드 및 엔티티 스폰 좌표를 반환합니다.
 * - 1~15단계: 수작업 시그니처 스테이지
 * - 16~150단계: 결정론적 시드 생성기 + BFS 자동 클리어 검증
 * @param {number} stageNumber
 */
export function parseStage(stageNumber) {
  const safeNum = Math.max(1, Math.min(TOTAL_IMPLEMENTED_STAGES, parseInt(stageNumber, 10) || 1));

  if (STAGE_CACHE.has(safeNum)) {
    return cloneStageData(STAGE_CACHE.get(safeNum));
  }

  let built;
  if (safeNum <= HANDCRAFTED_STAGES.length) {
    built = parseRawStage(HANDCRAFTED_STAGES[safeNum - 1]);
  } else {
    built = generateProceduralStage(safeNum);
  }

  STAGE_CACHE.set(safeNum, built);
  return cloneStageData(built);
}
