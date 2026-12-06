/**
 * games/lode-runner-cube-3d/game3d.js
 * ============================================================================
 * Lode Runner: Cube 3D — 2단계: 플레이어 3D 물리 & 4방향 땅 파기 엔진
 * ----------------------------------------------------------------------------
 * [1단계 기반 + 2단계 핵심 구현 항목]
 * 1. 60Hz 고정 타임스텝(FIXED_DT = 1/60) 3D 물리 엔진:
 *    - 카메라 방위각(yawStep) 기준 WASD 4방향 상대 이동 + 코너링 자동 정렬
 *    - 360° 3D 사다리 오르기/내리기(↑/↓ 또는 R/F) + 최상단 무정체 완전 등반
 *    - X/Z/+ 교차 에너지 로프 매달리기, 축 안전 가드 레일, 아래 키(↓/F) 낙하
 *    - 중력 낙하(FALL) + 바닥/사다리 경계 틈새 없는 지지 판정 + 실시간 드롭 링
 * 2. 4방향 땅 파기(Space / Z / Enter) & 구멍 재생 시스템:
 *    - 시선 방향(앞/뒤/좌/우) 앞 발밑 1칸 벽돌 굴착 + 시안 레이저 빔 & 파편 VFX
 *    - 5.2초 구멍 타이머 + 마지막 1.35초 경고 깜빡임 + 벽돌 복원 및 압사 판정
 * 3. 금괴 수집, 옥상 탈출 광선 사다리(S) 활성화, 스테이지 클리어 & 오버레이:
 *    - 모든 금괴 획득 시 탈출 사다리 발광·빛기둥 오픈 → 옥상 위로 탈출 시 클리어
 *    - 관절형 3D 캐릭터 걷기/등반/로프/낙하/굴착 모션 + GameAudio 효과음 완전 연동
 *    - 모바일 터치 전용 듀얼 컨트롤 패드(좌 4방향 + 우 오르기/내리기/땅 파기)
 * ============================================================================
 */

import * as THREE from 'three';
import {
  TILE3D,
  CHAPTER_THEMES_3D,
  TOTAL_IMPLEMENTED_STAGES_3D,
  getChapterTheme3DByIndex,
  getChapterStagesMeta3D,
  parseStage3D
} from './levels3d.js?v=4.1';
import { RetroArcadeManager, playRetroSfx } from './minigames.js?v=4.1';

/** 공용 GameStorage 저장소에서 사용하는 Game 02 고유 식별자 (games.json id와 일치) */
const GAME_ID_3D = 'lode-runner-cube-3d';

/** 히든 박스(?) 전용 네온 텍스처 생성 (2층: 인베이더 그린/퍼플, 3층: 갤럭시 마젠타/시안) */
function createHiddenBoxTexture(gameType) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const isGalaga = gameType === 'GALAGA';

  const grad = ctx.createLinearGradient(0, 0, 128, 128);
  grad.addColorStop(0, isGalaga ? '#701a75' : '#3b0764');
  grad.addColorStop(1, isGalaga ? '#db2777' : '#6d28d9');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  ctx.strokeStyle = isGalaga ? '#38bdf8' : '#fde047';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 112, 112);

  ctx.fillStyle = isGalaga ? '#e0f2fe' : '#fef08a';
  ctx.font = '900 72px "JetBrains Mono", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 64, 68);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 4방위 각도 표시 (상단 HUD 1줄 유지용 간결 라벨) */
const COMPASS_LABELS = ['45°', '135°', '225°', '315°'];

/** 4방향 단위 벡터 테이블 (남/서/북/동) */
const CARDINAL_DIRS = [
  { key: 'south', dx: 0, dz: 1, label: '앞 (+Z)', compass: '남 (S)' },
  { key: 'west', dx: -1, dz: 0, label: '좌 (-X)', compass: '서 (W)' },
  { key: 'north', dx: 0, dz: -1, label: '뒤 (-Z)', compass: '북 (N)' },
  { key: 'east', dx: 1, dz: 0, label: '우 (+X)', compass: '동 (E)' }
];

/**
 * 1층 완전 1인칭(0° 울펜슈타인) 전용 반시계 90° 순서 방향 테이블
 * - Three.js 오른손 좌표계(Y-Up)에서 yaw = step * (PI / 2)일 때
 *   바라보는 방향 벡터가 (sin(yaw), 0, cos(yaw))와 100% 일치합니다.
 * - 왼쪽 회전(←/A): fpsStep + 1, 오른쪽 회전(→/D): fpsStep - 1
 */
const FPS_DIRS = [
  CARDINAL_DIRS[0], // step 0 (yaw=0):      south (0, +1)
  CARDINAL_DIRS[3], // step 1 (yaw=+PI/2):  east  (+1, 0)
  CARDINAL_DIRS[2], // step 2 (yaw=+PI):    north (0, -1)
  CARDINAL_DIRS[1] // step 3 (yaw=+3PI/2): west  (-1, 0)
];

/**
 * 2층 이상 바닥/벽돌 앞에 띄우는 3D 홀로그램 키캡(W/A/S/D/↑/↓) 캔버스 텍스처 생성
 */
function createKeyBadgeTexture(label, variant = 'active') {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  const palettes = {
    active: { bg: 'rgba(6, 24, 54, 0.88)', border: '#38bdf8', glow: 'rgba(0, 240, 255, 0.65)', text: '#f8fafc' },
    caution: { bg: 'rgba(48, 26, 6, 0.88)', border: '#fbbf24', glow: 'rgba(251, 191, 36, 0.6)', text: '#fef08a' },
    blocked: { bg: 'rgba(15, 23, 42, 0.65)', border: 'rgba(148, 163, 184, 0.5)', glow: 'rgba(0,0,0,0)', text: '#94a3b8' },
    climb: { bg: 'rgba(44, 32, 4, 0.92)', border: '#facc15', glow: 'rgba(250, 204, 21, 0.8)', text: '#fef9c3' },
    dig: { bg: 'rgba(66, 32, 6, 0.96)', border: '#fde047', glow: 'rgba(250, 204, 21, 0.95)', text: '#fef08a' },
    deep: { bg: 'rgba(59, 7, 100, 0.92)', border: '#e879f9', glow: 'rgba(232, 121, 249, 0.9)', text: '#fdf4ff' }
  };
  const pal = palettes[variant] || palettes.active;

  // 둥근 사각형 키캡 그리기
  const pad = 16;
  const size = 128 - pad * 2;
  const radius = 22;
  ctx.save();
  ctx.shadowColor = pal.glow;
  ctx.shadowBlur = 14;
  ctx.fillStyle = pal.bg;
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 6;

  ctx.beginPath();
  ctx.moveTo(pad + radius, pad);
  ctx.lineTo(pad + size - radius, pad);
  ctx.quadraticCurveTo(pad + size, pad, pad + size, pad + radius);
  ctx.lineTo(pad + size, pad + size - radius);
  ctx.quadraticCurveTo(pad + size, pad + size, pad + size - radius, pad + size);
  ctx.lineTo(pad + radius, pad + size);
  ctx.quadraticCurveTo(pad, pad + size, pad, pad + size - radius);
  ctx.lineTo(pad, pad + radius);
  ctx.quadraticCurveTo(pad, pad, pad + radius, pad);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // 선명한 중앙 키 문자
  ctx.fillStyle = pal.text;
  ctx.font = '900 58px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 64, 67);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 울펜슈타인 3D 충전 특수 아이템 박스('W') 전용 6면 네온 텍스처 생성
 */
function createWolfItemTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 128, 128);
  grad.addColorStop(0, '#be123c');
  grad.addColorStop(0.5, '#0f172a');
  grad.addColorStop(1, '#0284c7');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 7;
  ctx.strokeRect(8, 8, 112, 112);

  ctx.strokeStyle = '#fb7185';
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 18, 92, 92);

  ctx.fillStyle = '#fef08a';
  ctx.font = '900 32px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('⚡3D', 64, 52);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 22px "JetBrains Mono", monospace';
  ctx.fillText('WOLF+1', 64, 88);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 3D 월드 플로팅 텍스트 팝업 스프라이트 텍스처 생성 ('+200', '⚡WOLF+1', 'DEEP BOX!' 등)
 */
function createFloatingTextTexture(text, colorCss = '#fde047') {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 256, 96);

  ctx.font = '900 34px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 7;
  ctx.strokeStyle = 'rgba(2, 6, 23, 0.92)';
  ctx.strokeText(text, 128, 48);
  ctx.fillStyle = colorCss;
  ctx.fillText(text, 128, 48);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 90° 오빗 카메라 단계(yawStep: 0~3)별 WASD -> 3D 월드 4방향 1:1 직교 매핑 테이블
 * - 45° 쿼터뷰에서 sin/cos 동률로 축이 겹치는 문제를 원천 차단합니다.
 * - 매 단계마다 W(↗), D(↘), S(↙), A(↖)가 서로 정확히 직교하는 4개 축에 매핑됩니다.
 */
const CAMERA_DIR_TABLE = [
  // yawStep 0 (45°, 카메라 +X/+Z): W=-Z(↗), D=+X(↘), S=+Z(↙), A=-X(↖)
  { up: CARDINAL_DIRS[2], right: CARDINAL_DIRS[3], down: CARDINAL_DIRS[0], left: CARDINAL_DIRS[1] },
  // yawStep 1 (135°, 카메라 +X/-Z): W=-X(↗), D=-Z(↘), S=+X(↙), A=+Z(↖)
  { up: CARDINAL_DIRS[1], right: CARDINAL_DIRS[2], down: CARDINAL_DIRS[3], left: CARDINAL_DIRS[0] },
  // yawStep 2 (225°, 카메라 -X/-Z): W=+Z(↗), D=-X(↘), S=-Z(↙), A=+X(↖)
  { up: CARDINAL_DIRS[0], right: CARDINAL_DIRS[1], down: CARDINAL_DIRS[2], left: CARDINAL_DIRS[3] },
  // yawStep 3 (315°, 카메라 -X/+Z): W=+X(↗), D=+Z(↘), S=-X(↙), A=-Z(↖)
  { up: CARDINAL_DIRS[3], right: CARDINAL_DIRS[0], down: CARDINAL_DIRS[1], left: CARDINAL_DIRS[2] }
];

/** 각 90° 오빗 스텝(0~3)의 카메라 위치 방향 단위 벡터 (자동 시야 회전 계산용) */
const YAW_STEP_VECTORS = [
  { x: Math.SQRT1_2, z: Math.SQRT1_2 }, // 0 (45°): +X, +Z 앞우측
  { x: Math.SQRT1_2, z: -Math.SQRT1_2 }, // 1 (135°): +X, -Z 뒤우측
  { x: -Math.SQRT1_2, z: -Math.SQRT1_2 }, // 2 (225°): -X, -Z 뒤좌측
  { x: -Math.SQRT1_2, z: Math.SQRT1_2 } // 3 (315°): -X, +Z 앞좌측
];

/** 플레이어 물리 상태 한글 표시 테이블 */
const STATE_LABELS = {
  IDLE: '대기',
  WALK: '이동',
  CLIMB: '사다리',
  ROPE: '로프',
  FALL: '낙하',
  DIG: '땅 파기',
  DEAD: '압사'
};

/** 60Hz 고정 물리 및 지형 정찰(Preview) 상수 */
const FIXED_DT = 1 / 60;
const PLAYER_SPEED = 4.8; // 수평 이동 속도 (칸/초)
const CLIMB_SPEED = 3.85; // 사다리 오르기/내리기 속도 (칸/초)
const FALL_SPEED = 7.4; // 중력 낙하 속도 (칸/초)
const ALIGN_SPEED = 12.5; // 코너링/사다리/낙하 시 격자 중앙 정렬 속도
const DIG_LOCK_TIME = 0.22; // 땅 파기 모션 잠금 시간 (초)
const HOLE_DURATION = 5.2; // 파인 구멍 유지 시간 (초)
const HOLE_WARN_TIME = 1.35; // 벽돌 복원 경고 깜빡임 구간 (초)
const INITIAL_LIVES = 5;
const PREVIEW_DURATION = 6.0; // 게임 시작 전 3D 지형 파악(정찰) 기본 시간 (초)
const POWER_MODE_DURATION = 6.5; // 금괴 획득 시 빨간 팩맨 파워 모드 지속 시간 (초)
const POWER_WARN_TIME = 1.8; // 파워 모드 종료 직전 깜빡임 경고 구간 (초)
const POWER_SPEED_MULT = 1.42; // 파워 모드 플레이어 이동 속도 부스트 배율 (+42%)
const GUARD_PATROL_SPEED = 2.65; // 일반 상태 가드 미로 추격·순찰 속도 (칸/초)
const GUARD_CLIMB_SPEED = 2.45; // 가드 사다리 등반/하강 속도 (칸/초)
const GUARD_FALL_SPEED = 6.4; // 가드 구멍·공중 낙하 속도 (칸/초)
const GUARD_FLEE_SPEED = 2.2; // 1층 파워 모드 중 겁먹고 도망치는 가드 속도 (칸/초)
const GUARD_TRAP_TIME = 3.2; // 벽돌 구멍에 갇혀 있는 포획 시간 (초)
const GUARD_CLIMB_OUT_SPEED = 2.6; // 구멍 탈출 기어오르기 속도 (칸/초)
const GUARD_RESPAWN_TIME = 6.0; // 1층 파워 모드로 먹힌 가드 재등장 시간 (초)
const GUARD_CRUSH_RESPAWN_TIME = 2.4; // 벽돌 압사 처치 후 상층 텔레포트 리스폰 대기 시간 (초)
const GUARD_BFS_INTERVAL = 0.18; // 3D 역방향 BFS 거리 필드 갱신 주기 (초)
const GUARD_STUCK_TIMEOUT = 0.65; // 무정체 안전망: 0.65초 정체 감지 시 즉시 탈출 복구
const GUARD_CRUSH_SCORE = 150; // 벽돌 구멍 복원 압사 처치 보너스 점수

// v4.0 카메라 4단 각도 프리셋 & 2층+ 방향키 단타/홀드/더블탭 & 울펜 3D 특수 모드 상수
const CAMERA_ANGLE_PRESETS = [15, 30, 45, 60];
const DOUBLE_TAP_WINDOW_MS = 270; // 270ms 이내 같은 방향키 2연타 -> 즉시 땅 파기
const HOLD_CONTINUOUS_MS = 145; // 145ms 이상 누르고 있으면 부드러운 연속 이동
const STEP_DELAY_SEC = 0.072; // 단타 1칸 이동 시작 전 짧은 더블탭 대기(72ms)
const WOLF_MODE_DURATION = 12.0; // 2~4층 울펜슈타인 3D 특수 모드 1회 기본 지속 시간 (초)
const WOLF_PICKUP_SCORE = 150; // 울펜 3D 충전 박스('W') 획득 보너스 점수

/** 3D 정수 좌표를 Map 키 문자열로 변환 */
function voxelKey(x, y, z) {
  return `${x},${y},${z}`;
}

/** 값을 목표값 쪽으로 최대 maxDelta만큼 부드럽게 이동 */
function moveTowards(current, target, maxDelta) {
  if (Math.abs(target - current) <= maxDelta) return target;
  return current + Math.sign(target - current) * maxDelta;
}

/**
 * 외부 HDR 파일 없이도 금속·벽돌 재질이 어둡게 죽지 않도록
 * 프로시저럴 스튜디오 환경맵(IBL)을 생성합니다.
 */
function createStudioEnvMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x1b2d52);

  const ceilingLight = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 24),
    new THREE.MeshBasicMaterial({ color: 0xe2f1ff, side: THREE.DoubleSide })
  );
  ceilingLight.position.set(0, 12, 0);
  ceilingLight.rotation.x = Math.PI / 2;
  envScene.add(ceilingLight);

  const leftPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 12),
    new THREE.MeshBasicMaterial({ color: 0x93c5fd, side: THREE.DoubleSide })
  );
  leftPanel.position.set(-14, 4, 6);
  leftPanel.rotation.y = Math.PI / 2.3;
  envScene.add(leftPanel);

  const rightPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 12),
    new THREE.MeshBasicMaterial({ color: 0xfde68a, side: THREE.DoubleSide })
  );
  rightPanel.position.set(14, 4, -6);
  rightPanel.rotation.y = -Math.PI / 2.3;
  envScene.add(rightPanel);

  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return rt.texture;
}

/**
 * 2단 조적 벽돌 컬러맵 & 범프맵을 캔버스로 절차 생성합니다.
 */
function createBrickTextures(theme) {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d');

  const baseColor = new THREE.Color(theme.brickHex);
  const mortarColor = new THREE.Color(theme.brickMortarHex);
  const hiColor = baseColor.clone().offsetHSL(0, 0.02, 0.14);
  const loColor = baseColor.clone().offsetHSL(0, 0, -0.09);

  // 줄눈 배경
  ctx.fillStyle = `#${mortarColor.getHexString()}`;
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#252525';
  bctx.fillRect(0, 0, size, size);

  const rows = 4;
  const rowH = size / rows;
  const gap = 8;

  for (let r = 0; r < rows; r += 1) {
    const offset = r % 2 === 0 ? 0 : size / 4;
    const cols = 2;
    const brickW = size / cols;

    for (let c = -1; c <= cols; c += 1) {
      const bx = c * brickW + offset + gap / 2;
      const by = r * rowH + gap / 2;
      const bw = brickW - gap;
      const bh = rowH - gap;

      const grad = ctx.createLinearGradient(bx, by, bx, by + bh);
      grad.addColorStop(0, `#${hiColor.getHexString()}`);
      grad.addColorStop(0.55, `#${baseColor.getHexString()}`);
      grad.addColorStop(1, `#${loColor.getHexString()}`);
      ctx.fillStyle = grad;
      ctx.fillRect(bx, by, bw, bh);

      // 상단 미세 하이라이트 테두리
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.fillRect(bx + 2, by + 2, bw - 4, 4);

      // 범프맵 (돌출 벽돌)
      bctx.fillStyle = '#dcdcdc';
      bctx.fillRect(bx, by, bw, bh);
      bctx.strokeStyle = '#999999';
      bctx.lineWidth = 3;
      bctx.strokeRect(bx + 1.5, by + 1.5, bw - 3, bh - 3);
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = 4;

  return { map, bumpMap };
}

/**
 * 파괴 불가능한 티타늄 장갑 블록(4코너 리벳 + X 보강 프레임) 텍스처를 생성합니다.
 */
function createSolidTextures(theme) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d');

  const base = new THREE.Color(theme.solidHex);
  const edge = new THREE.Color(theme.solidEdgeHex);
  const dark = base.clone().offsetHSL(0, 0, -0.18);

  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, `#${base.clone().offsetHSL(0, 0, 0.08).getHexString()}`);
  grad.addColorStop(1, `#${dark.getHexString()}`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  bctx.fillStyle = '#888888';
  bctx.fillRect(0, 0, size, size);

  // 외곽 베벨 프레임
  ctx.strokeStyle = `#${edge.getHexString()}`;
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, size - 14, size - 14);

  bctx.strokeStyle = '#ededed';
  bctx.lineWidth = 14;
  bctx.strokeRect(7, 7, size - 14, size - 14);

  // X자 대각 보강 리브
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(28, 28);
  ctx.lineTo(size - 28, size - 28);
  ctx.moveTo(size - 28, 28);
  ctx.lineTo(28, size - 28);
  ctx.stroke();

  bctx.strokeStyle = '#cfcfcf';
  bctx.lineWidth = 10;
  bctx.beginPath();
  bctx.moveTo(28, 28);
  bctx.lineTo(size - 28, size - 28);
  bctx.moveTo(size - 28, 28);
  bctx.lineTo(28, size - 28);
  bctx.stroke();

  // 4코너 리벳 볼트
  const rivets = [
    [34, 34],
    [size - 34, 34],
    [34, size - 34],
    [size - 34, size - 34]
  ];
  for (const [rx, ry] of rivets) {
    ctx.fillStyle = `#${edge.getHexString()}`;
    ctx.beginPath();
    ctx.arc(rx, ry, 9, 0, Math.PI * 2);
    ctx.fill();

    bctx.fillStyle = '#ffffff';
    bctx.beginPath();
    bctx.arc(rx, ry, 9, 0, Math.PI * 2);
    bctx.fill();
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = 4;

  return { map, bumpMap };
}

/**
 * 3D 큐브 하단 받침대(Pedestal)용 네온 그리드 텍스처를 생성합니다.
 */
function createPedestalGridTexture(theme) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = `#${new THREE.Color(theme.pedestalHex).getHexString()}`;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = theme.gridLineCss;
  ctx.lineWidth = 2;
  const cells = 12;
  const step = size / cells;
  for (let i = 0; i <= cells; i += 1) {
    const pos = i * step;
    ctx.beginPath();
    ctx.moveTo(pos, 0);
    ctx.lineTo(pos, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, pos);
    ctx.lineTo(size, pos);
    ctx.stroke();
  }

  // 외곽 발광 보더
  ctx.strokeStyle = theme.primaryCss;
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, size - 8, size - 8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Safari 등 <dialog closedby="any"> 미지원 브라우저용 경량 라이트 디스미스 폴백
 */
function installDialogLightDismissFallback() {
  if ('closedBy' in HTMLDialogElement.prototype) return;
  const isOutside = (e, dialog) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = isOutside(e, dialog);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && isOutside(e, dialog)) {
        dialog.close();
      }
    });
  }
}

class Cube3DWorldEngine {
  constructor() {
    this.canvas = document.getElementById('cube-canvas');
    this.stageDialog = document.getElementById('stage-dialog');
    this.helpDialog = document.getElementById('help-dialog');
    this.statusBanner = document.getElementById('status-banner');
    this.overlay = document.getElementById('game-overlay');
    this.overlayBadge = document.getElementById('overlay-badge');
    this.overlayTitle = document.getElementById('overlay-title');
    this.overlayDesc = document.getElementById('overlay-desc');
    this.overlayPrimaryBtn = document.getElementById('overlay-primary-btn');
    this.overlaySecondaryBtn = document.getElementById('overlay-secondary-btn');
    this.previewBar = document.getElementById('preview-bar');
    this.previewCountdownEl = document.getElementById('preview-countdown');
    this.fpsHudEl = document.getElementById('fps-hud');
    this.fpsCompassEl = document.getElementById('fps-compass');
    this.fpsLadderHintEl = document.getElementById('fps-ladder-hint');
    this.radarWrapEl = document.getElementById('maze-radar-wrap');
    this.radarTitleEl = document.getElementById('radar-title');
    this.radarCanvas = document.getElementById('maze-radar');
    this.radarCtx = this.radarCanvas ? this.radarCanvas.getContext('2d') : null;
    this.powerVignetteEl = document.getElementById('power-vignette');
    this.powerHudBarEl = document.getElementById('power-hud-bar');
    this.powerHudTimeEl = document.getElementById('power-hud-time');
    this.powerHudFillEl = document.getElementById('power-hud-fill');
    this.desktopHintEl = document.getElementById('desktop-hint-bar');
    this.bannerTimer = null;

    // 게임 진행 상태 ('PREVIEW' | 'PLAYING' | 'PAUSED' | 'DEAD' | 'CLEAR' | 'GAME_OVER')
    this.progress = window.GameStorage?.getGameProgress?.(GAME_ID_3D, TOTAL_IMPLEMENTED_STAGES_3D) || {
      highScore: 0,
      clearedStages: [],
      clearedCount: 0,
      totalStages: TOTAL_IMPLEMENTED_STAGES_3D,
      progressPercent: 0,
      lastStage: 1,
      bestStageScores: {},
      updatedAt: null
    };
    this.highScore = this.progress.highScore || 0;
    this.modalChapterIndex = Math.min(
      CHAPTER_THEMES_3D.length - 1,
      Math.floor((Math.max(1, this.progress.lastStage || 1) - 1) / 20)
    );

    this.currentStageNum = 1;
    this.mode = 'PREVIEW';
    this.previewTimer = PREVIEW_DURATION;
    this.previewManualControl = false;
    this.score = 0;
    this.lives = INITIAL_LIVES;
    this.collectedGold = 0;
    this.totalGold = 0;
    this.escapeActive = false;

    // 팩맨 스타일 파워 모드(금괴 획득 시 빨간색 변신 + 속도 부스트 + 가드 먹기!)
    this.powerTimer = 0;
    this.powerCombo = 0;
    this.eatenGuardsCount = 0;

    this.themeOverrideIndex = null;
    this.activeTheme = CHAPTER_THEMES_3D[0];
    this.levelData = null;

    // 층별 자동 진화 카메라 상태 (1층 0° 완전 1인칭 → 2층 15° → 3층 45° → 4층 60°)
    this.currentFloorIndex = 0;
    this.isFirstPerson = false; // PREVIEW 중에는 false(외부 조망), PLAYING 1층에서 true!
    this.fpsStep = 2; // FPS_DIRS 인덱스 (연속 누적해 360° 경계 플립 방지)
    this.targetFpsYaw = Math.PI;
    this.currentFpsYaw = Math.PI;
    this.currentFov = 42;
    this.targetFov = 42;

    // 3인칭 90° 오빗 카메라 상태 (v4.0: 15°/30°/45°/60° 4단 자유 각도 조정 지원)
    this.yawStep = 0; // 0, 1, 2, 3 -> 45°, 135°, 225°, 315°
    this.targetYaw = Math.PI / 4;
    this.currentYaw = Math.PI / 4;
    this.highAngleOverride = false; // 하위 호환 플래그
    this.customPitchDeg = null; // null이면 층 기본 각도, 수동 조정 시 15 | 30 | 45 | 60
    this.targetPitch = THREE.MathUtils.degToRad(30);
    this.currentPitch = THREE.MathUtils.degToRad(30);
    this.targetDistance = 19.5;
    this.currentDistance = 19.5;
    this.baseCameraTarget = new THREE.Vector3(0, 2.4, 0);
    this.cameraTarget = new THREE.Vector3(0, 2.4, 0);
    this.smoothCamPos = new THREE.Vector3(14, 12, 14);
    this.smoothCamLook = new THREE.Vector3(0, 2.4, 0);
    this.camBlendReady = false;

    // 1층 1인칭 전 방향키 & 코너 선입력 버퍼
    this.fpsHeldKeys = new Set();
    this.pendingFpsTurn = null; // { delta: 1 | -1, timer: number }

    // 2층 이상 방향키 단독 통합 조작 상태 (단타 1칸 · 홀드 연속 · 빠른 2연타 땅 파기)
    this.arrowHeld = { up: false, down: false, left: false, right: false };
    this.arrowPressTime = { up: 0, down: 0, left: 0, right: 0 };
    this.lastDirTap = { dir: null, time: 0 };
    this.stepMove = null; // { dirKey, worldDir, originX, originZ, targetX, targetZ, delay }
    this.climbStep = null; // { dir: 1 | -1, targetY }
    this.digFlashDir = null;
    this.digFlashTimer = 0;

    // 2층 이상 바닥/벽돌 앞 3D 방향키(↑↓←→) 홀로그램 배지 풀 & 받침대·InstancedMesh 참조
    this.pedestalMesh = null;
    this.solidInstancedMesh = null;
    this.wasdGuideGroup = null;
    this.wasdSprites = {};
    this.keyBadgeTextures = {};
    this.mobileControlsEl = document.querySelector('.mobile-controls');
    this.mobileLeftBtn = document.querySelector('.mobile-controls [data-hold="left"]');
    this.mobileRightBtn = document.querySelector('.mobile-controls [data-hold="right"]');

    // 스마트 자동 오빗 카메라 (2층 이상에서 안 보이는 면으로 이동 시 자동 90° 회전)
    this.autoOrbitEnabled = true;
    this.autoOrbitHoldTime = 0;
    this.autoOrbitCooldown = 0;
    this.lastFadedCount = 0;
    // 회전 중 누르고 있던 이동 키의 월드 방향을 잠금 유지
    this.latchedScreenDir = null;
    this.latchedWorldDir = null;

    // 스마트 시야 확보 (Auto-Cutaway) & 벽돌/구멍 관리
    this.autoCutawayEnabled = true;
    this.brickRecords = [];
    this.brickMap = new Map(); // voxelKey(x,y,z) -> brickRecord
    this.dugHoles = new Map(); // voxelKey(x,y,z) -> { x, y, z, timer, maxTimer, brickRec, holeFrame }

    // 2단계 플레이어 3D 물리 객체
    this.player = {
      x: 1,
      y: 1,
      z: 7,
      state: 'IDLE',
      facing: CARDINAL_DIRS[0],
      digTimer: 0,
      dropThroughTimer: 0,
      animTime: 0,
      wasFalling: false
    };
    this.playerRig = null; // { root, parts }
    this.playerDropRing = null;
    this.digPreviewGroup = null;
    this.currentDigTarget = { valid: false, x: 0, y: 0, z: 0 };

    // 씬 오브젝트 컬렉션
    this.goldItems = [];
    this.wolfItems = []; // v4.0: 2~4층 울펜슈타인 3D 특수 모드 충전 박스 ('W')
    this.hiddenBoxes = []; // 2·3층 바닥 벽돌에 숨겨진 미니게임 워프 박스
    this.warpBeams = []; // 공간이동 시 출력되는 3D 워프 빛기둥 VFX
    this.guardRecords = [];
    this.escapeEntries = [];
    this.activeLasers = [];
    this.particles = [];
    this.floatingTexts = []; // 3D 월드 플로팅 점수/이벤트 팝업
    this.cameraShake = 0; // 굴착·압사·파워 포식 미세 카메라 진동 강도

    // v4.0: 2~4층 울펜슈타인 3D 특수 모드 상태 (스테이지별 충전 횟수 + 발동 타이머)
    this.wolfCharges = 1;
    this.wolfModeTimer = 0;
    this.wolfModeBtnEl = document.getElementById('wolf-mode-btn');
    this.wolfModeLabelEl = document.getElementById('wolf-mode-label');
    this.mobileWolfBtnEl = document.getElementById('mobile-wolf-btn');
    this.wolfBoxTex = createWolfItemTexture();
    this.wolfBoxMat = new THREE.MeshStandardMaterial({
      map: this.wolfBoxTex,
      emissive: 0xe11d48,
      emissiveIntensity: 0.45,
      roughness: 0.24,
      metalness: 0.35
    });
    this.wolfHaloMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide
    });

    // 3단계: 3D 역방향 멀티-소스 BFS 거리 필드 & 가드 압사 통계
    this.guardDistField = null;
    this.guardBfsTimer = 0;
    this.guardBfsDirty = true;
    this.lastBfsPlayerKey = '';
    this.crushedGuardsCount = 0;

    // 레트로 아케이드 미니게임 오버레이 관리자 (인베이더 / 갤럭시 / 테트리스)
    this.arcade = new RetroArcadeManager();

    // 실시간 입력 상태 (키보드 + 모바일 터치 패드 통합)
    this.keys = {
      up: false,
      down: false,
      left: false,
      right: false,
      climbUp: false,
      climbDown: false
    };
    this.touchKeys = {
      up: false,
      down: false,
      left: false,
      right: false,
      climbUp: false,
      climbDown: false
    };
    // 'left' | 'right' | 'front' | null (← 좌파기, → 우파기, Space 앞파기)
    this.digQueuedMode = null;

    // 60Hz 고정 타임스텝 누적기
    this.accumulator = 0;

    // 마우스 드래그 / 모바일 스와이프 회전 제어 상태
    this.dragState = {
      active: false,
      pointerId: null,
      startX: 0,
      lastX: 0,
      accumulatedDx: 0
    };

    // 임시 재사용 벡터
    this._tmpCamToPlayer = new THREE.Vector3();
    this._tmpCamToBrick = new THREE.Vector3();
    this._tmpClosest = new THREE.Vector3();
    this._tmpTargetPos = new THREE.Vector3();
    this._tmpDesiredCamPos = new THREE.Vector3();
    this._tmpDesiredLook = new THREE.Vector3();

    this._initRendererAndScene();
    this._initSharedGeometries();
    this._initKeyBadgeTextures();
    this._initHiddenBoxAssets();
    this._initTexturesAndMaterials(this.activeTheme);
    // 저장된 사운드 & 배경음악(BGM) 설정 동기화 (공용 GameStorage <-> GameAudio)
    if (window.GameStorage && window.GameAudio) {
      const savedSoundOn = window.GameStorage.getSoundEnabled();
      if (typeof window.GameAudio.setMuted === 'function') {
        window.GameAudio.setMuted(!savedSoundOn);
      } else if (typeof window.GameAudio.isMuted === 'function' && window.GameAudio.isMuted() === savedSoundOn) {
        window.GameAudio.toggleMute?.();
      }
      if (
        typeof window.GameStorage.getBgmEnabled === 'function' &&
        typeof window.GameAudio.setBgmEnabled === 'function'
      ) {
        window.GameAudio.setBgmEnabled(window.GameStorage.getBgmEnabled());
      }
    }
    this._lastBgmSignature = '';

    // URL 파라미터(?stage=N) 우선, 없으면 마지막 플레이 스테이지 이어하기
    const urlStageParam = new URLSearchParams(window.location.search).get('stage');
    const requestedStage = urlStageParam ? parseInt(urlStageParam, 10) : (this.progress.lastStage || 1);
    const initialStage = Math.max(
      1,
      Math.min(TOTAL_IMPLEMENTED_STAGES_3D, Number.isInteger(requestedStage) ? requestedStage : 1)
    );

    this._bindUI();
    this._bindInput();
    this.loadStage(initialStage, { resetLives: true });

    this.clock = new THREE.Clock();
    this._animate = this._animate.bind(this);
    requestAnimationFrame(this._animate);

    // 자동화 테스트/디버그용 경량 핸들 노출
    window.__cube3D = {
      getState: () => {
        const fp = this._getCurrentFloorProfile();
        return {
          stageNumber: this.currentStageNum,
          mode: this.mode,
          previewTimer: Number(this.previewTimer.toFixed(2)),
          themeId: this.activeTheme.id,
          currentFloor: fp ? fp.floorNumber : 1,
          floorLabel: fp ? fp.label : '1F · 0°',
          pitchDeg: fp ? (this.highAngleOverride ? 60 : fp.pitchDeg) : 0,
          isFirstPerson: this.isFirstPerson,
          wasdGuideVisible: Boolean(this.wasdGuideGroup && this.wasdGuideGroup.visible),
          yawStep: this.yawStep,
          fpsStep: ((this.fpsStep % 4) + 4) % 4,
          autoOrbitEnabled: this.autoOrbitEnabled,
          autoCutawayEnabled: this.autoCutawayEnabled,
          fadedBrickCount: this.brickRecords.filter((b) => b.isFaded).length,
          player: {
            x: Number(this.player.x.toFixed(3)),
            y: Number(this.player.y.toFixed(3)),
            z: Number(this.player.z.toFixed(3)),
            state: this.player.state,
            facing: this.player.facing.label
          },
          digTarget: { ...this.currentDigTarget },
          collectedGold: this.collectedGold,
          totalGold: this.totalGold,
          escapeActive: this.escapeActive,
          hiddenBoxes: this.hiddenBoxes.map((hb) => ({
            id: hb.id,
            x: hb.x,
            y: hb.y,
            z: hb.z,
            floorNumber: hb.floorNumber,
            gameType: hb.gameType,
            revealed: hb.revealed,
            consumed: hb.consumed,
            warpTarget: hb.warpTarget
          })),
          tetrisTargetLines: this.levelData?.tetrisTargetLines || 2,
          powerActive: this.powerTimer > 0,
          powerTimer: Number(this.powerTimer.toFixed(2)),
          powerCombo: this.powerCombo,
          eatenGuardsCount: this.eatenGuardsCount,
          crushedGuardsCount: this.crushedGuardsCount,
          trappedGuardsCount: this.guardRecords.filter((g) => !g.eaten && g.state === 'TRAPPED').length,
          dugHoleCount: this.dugHoles.size,
          score: this.score,
          highScore: this.highScore,
          clearedCount: this.progress?.clearedCount || 0,
          totalStages: TOTAL_IMPLEMENTED_STAGES_3D,
          lives: this.lives,
          guardCount: this.guardRecords.filter((g) => !g.eaten).length,
          guards: this.guardRecords.map((g) => ({
            x: Number(g.x.toFixed(2)),
            y: Number(g.y.toFixed(2)),
            z: Number(g.z.toFixed(2)),
            state: g.state,
            eaten: g.eaten,
            carryingGold: Boolean(g.carryingGold)
          }))
        };
      },
      getProgress: () =>
        window.GameStorage?.getGameProgress?.(GAME_ID_3D, TOTAL_IMPLEMENTED_STAGES_3D) || this.progress,
      openStageModal: () => this._openStageDialog(),
      selectChapter: (idx) => {
        this.modalChapterIndex = Math.max(0, Math.min(CHAPTER_THEMES_3D.length - 1, idx | 0));
        this._renderStageModalList();
      },
      rotateStep: (delta) => this.rotateCameraByStep(delta),
      rotateFps: (delta) => this.rotateFpsByStep(delta),
      loadStage: (num, opts) => this.loadStage(num, opts),
      startNow: () => this.startPlayingFromPreview(),
      dig: (side = 'front') => this.tryDigByMode(side),
      teleportPlayer: (x, y, z) => {
        this.player.x = x;
        this.player.y = y;
        this.player.z = z;
        this._syncFloorProfileFromY(true);
      },
      setTouchKey: (key, pressed) => {
        if (key in this.touchKeys) this.touchKeys[key] = Boolean(pressed);
      },
      stepFrames: (count) => {
        for (let i = 0; i < count; i += 1) this._stepPhysics(FIXED_DT);
      },
      // 검증/테스트용 보조 메서드: 모든 금괴 즉시 수집(탈출 사다리 오픈 확인)
      collectAllGoldForTest: () => {
        for (const g of this.goldItems) {
          if (!g.collected) {
            g.collected = true;
            g.group.visible = false;
            this.collectedGold += 1;
          }
        }
        if (!this.escapeActive) this._activateEscapeLadders();
        this._syncHUD();
      }
    };
  }

  /**
   * 1. WebGL 렌더러, PMREM 환경맵, 3점 조명 초기화
   */
  _initRendererAndScene() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(this.activeTheme.bgHex);
    this.scene.fog = new THREE.FogExp2(this.activeTheme.fogHex, 0.011);

    // 스튜디오 환경맵(IBL) 적용 → 금속/벽돌 암전 완벽 방지
    this.envTexture = createStudioEnvMap(this.renderer);
    this.scene.environment = this.envTexture;

    this.camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.08, 160);

    // 3점 + 환경 조명
    this.hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x1e293b, 0.98);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xffffff, 1.35);
    this.dirLight.position.set(13, 22, 15);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.dirLight.shadow.camera.near = 2;
    this.dirLight.shadow.camera.far = 56;
    const shadowBound = 14;
    this.dirLight.shadow.camera.left = -shadowBound;
    this.dirLight.shadow.camera.right = shadowBound;
    this.dirLight.shadow.camera.top = shadowBound;
    this.dirLight.shadow.camera.bottom = -shadowBound;
    this.dirLight.shadow.bias = -0.0006;
    this.scene.add(this.dirLight);

    this.fillLight = new THREE.DirectionalLight(0x93c5fd, 0.65);
    this.fillLight.position.set(-14, 11, -12);
    this.scene.add(this.fillLight);

    this.accentPointLight = new THREE.PointLight(this.activeTheme.primaryHex, 1.25, 32);
    this.accentPointLight.position.set(0, 10, 0);
    this.scene.add(this.accentPointLight);

    // 1층 완전 1인칭 미로 탐험용 플레이어 헤드라이트 (좁은 복도 시인성 극대화)
    this.playerTorchLight = new THREE.PointLight(0xe0f2fe, 0, 9.5, 1.4);
    this.scene.add(this.playerTorchLight);

    // 스테이지 오브젝트 루트 그룹
    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);

    this._handleResize();
    window.addEventListener('resize', () => this._handleResize());
  }

  _handleResize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const w = Math.max(320, parent.clientWidth);
    const h = Math.max(240, parent.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  /**
   * 2. 공용 3D 지오메트리 풀 (메모리 절약 및 60fps 최적화)
   */
  _initSharedGeometries() {
    this.geo = {
      brickBox: new THREE.BoxGeometry(0.96, 0.96, 0.96),
      brickEdge: new THREE.EdgesGeometry(new THREE.BoxGeometry(0.97, 0.97, 0.97)),
      brickCap: new THREE.BoxGeometry(0.97, 0.08, 0.97),
      solidBox: new THREE.BoxGeometry(0.98, 0.98, 0.98),
      solidEdge: new THREE.EdgesGeometry(new THREE.BoxGeometry(0.99, 0.99, 0.99)),
      ladderRail: new THREE.CylinderGeometry(0.04, 0.04, 1.0, 8),
      ladderRing: new THREE.BoxGeometry(0.46, 0.045, 0.46),
      ropeBarX: new THREE.CylinderGeometry(0.045, 0.045, 1.0, 10),
      ropeBarZ: new THREE.CylinderGeometry(0.045, 0.045, 1.0, 10),
      ropeNode: new THREE.OctahedronGeometry(0.12, 0),
      goldGem: new THREE.OctahedronGeometry(0.28, 0),
      goldHalo: new THREE.TorusGeometry(0.36, 0.024, 8, 24),
      hiddenBox: new THREE.BoxGeometry(0.54, 0.54, 0.54),
      hiddenHalo: new THREE.TorusGeometry(0.42, 0.03, 8, 24),
      hiddenHintRing: new THREE.RingGeometry(0.26, 0.42, 24),
      warpBeam: new THREE.CylinderGeometry(0.32, 0.52, 5.2, 16, 1, true),
      dropRing: new THREE.RingGeometry(0.24, 0.37, 24),
      digFrame: new THREE.EdgesGeometry(new THREE.BoxGeometry(1.03, 1.03, 1.03)),
      digGlow: new THREE.BoxGeometry(0.98, 0.12, 0.98),
      holeFrame: new THREE.EdgesGeometry(new THREE.BoxGeometry(0.92, 0.92, 0.92)),
      laserBeam: new THREE.CylinderGeometry(0.045, 0.085, 1.0, 8),
      escapeBeam: new THREE.CylinderGeometry(0.24, 0.38, 4.2, 12, 1, true),
      particleCube: new THREE.BoxGeometry(0.13, 0.13, 0.13),
      // 캐릭터 & 가드 파츠
      charTorso: new THREE.BoxGeometry(0.38, 0.42, 0.28),
      charHead: new THREE.BoxGeometry(0.32, 0.3, 0.3),
      charVisor: new THREE.BoxGeometry(0.24, 0.1, 0.06),
      charLimb: new THREE.BoxGeometry(0.12, 0.32, 0.12),
      beacon: new THREE.SphereGeometry(0.08, 10, 10)
    };
    this.geo.ropeBarX.rotateZ(Math.PI / 2);
    this.geo.ropeBarZ.rotateX(Math.PI / 2);
    this.geo.dropRing.rotateX(-Math.PI / 2);
    this.geo.hiddenHintRing.rotateX(-Math.PI / 2);
  }

  /**
   * 2-B2. 히든 박스 & 공간이동 워프 전용 재질 초기화 (테마 독립)
   */
  _initHiddenBoxAssets() {
    const texInvaders = createHiddenBoxTexture('INVADERS');
    const texGalaga = createHiddenBoxTexture('GALAGA');
    this.hiddenAssets = {
      matInvaders: new THREE.MeshStandardMaterial({
        map: texInvaders,
        emissive: 0x7c3aed,
        emissiveIntensity: 0.45,
        roughness: 0.25,
        metalness: 0.35
      }),
      matGalaga: new THREE.MeshStandardMaterial({
        map: texGalaga,
        emissive: 0xdb2777,
        emissiveIntensity: 0.5,
        roughness: 0.25,
        metalness: 0.35
      }),
      matHaloInvaders: new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0.85
      }),
      matHaloGalaga: new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.88
      }),
      matHintInvaders: new THREE.MeshBasicMaterial({
        color: 0xc084fc,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false
      }),
      matHintGalaga: new THREE.MeshBasicMaterial({
        color: 0xf472b6,
        transparent: true,
        opacity: 0.58,
        side: THREE.DoubleSide,
        depthWrite: false
      }),
      matWarpBeam: new THREE.MeshBasicMaterial({
        color: 0xa855f7,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false
      })
    };
  }

  /**
   * 2-B. 2층 이상 바닥/벽돌 앞 3D W/A/S/D/↑/↓ 홀로그램 키 배지 텍스처 캐싱
   */
  _initKeyBadgeTextures() {
    for (const [key, glyph] of [
      ['up', '↑'],
      ['down', '↓'],
      ['left', '←'],
      ['right', '→']
    ]) {
      this.keyBadgeTextures[`${key}_active`] = createKeyBadgeTexture(glyph, 'active');
      this.keyBadgeTextures[`${key}_caution`] = createKeyBadgeTexture(glyph, 'caution');
      this.keyBadgeTextures[`${key}_blocked`] = createKeyBadgeTexture(glyph, 'blocked');
      this.keyBadgeTextures[`${key}_dig`] = createKeyBadgeTexture(glyph, 'dig');
    }
    this.keyBadgeTextures.UP_climb = createKeyBadgeTexture('▲', 'climb');
    this.keyBadgeTextures.DOWN_climb = createKeyBadgeTexture('▼', 'climb');
    this.keyBadgeTextures.DEEP_2 = createKeyBadgeTexture('▼2', 'deep');
    this.keyBadgeTextures.DEEP_3 = createKeyBadgeTexture('▼3', 'deep');
  }

  /**
   * 3. 챕터 테마별 절차적 텍스처 & PBR 재질 초기화 (층별 명도 그라데이션 포함)
   */
  _initTexturesAndMaterials(theme) {
    if (this.textures) {
      Object.values(this.textures).forEach((t) => t?.dispose?.());
    }
    if (this.mat) {
      if (Array.isArray(this.mat.brickLayers)) {
        this.mat.brickLayers.forEach((m) => m.dispose());
      }
      Object.entries(this.mat).forEach(([k, v]) => {
        if (k !== 'brickLayers' && v?.dispose) v.dispose();
      });
    }

    const brickTex = createBrickTextures(theme);
    const solidTex = createSolidTextures(theme);
    const pedestalTex = createPedestalGridTexture(theme);
    this.textures = {
      brickMap: brickTex.map,
      brickBump: brickTex.bumpMap,
      solidMap: solidTex.map,
      solidBump: solidTex.bumpMap,
      pedestalMap: pedestalTex
    };

    // 층수(y = 0..17, 4층 3겹 최대 높이 14칸 포함)에 따라 살짝 밝아지는 벽돌 재질 배열
    const brickLayers = [];
    for (let y = 0; y < 18; y += 1) {
      const tint = new THREE.Color(0xffffff);
      const factor = 0.84 + Math.min(1, y / 13) * 0.28;
      tint.setRGB(factor, factor, factor);
      brickLayers.push(
        new THREE.MeshStandardMaterial({
          map: brickTex.map,
          bumpMap: brickTex.bumpMap,
          bumpScale: 0.055,
          color: tint,
          roughness: 0.48,
          metalness: 0.18
        })
      );
    }

    // Auto-Cutaway 시 카메라 앞쪽 벽돌에 적용하는 반투명 투시 재질
    const brickFade = new THREE.MeshStandardMaterial({
      color: theme.brickHex,
      emissive: theme.primaryHex,
      emissiveIntensity: 0.18,
      transparent: true,
      opacity: 0.2,
      roughness: 0.3,
      metalness: 0.1,
      depthWrite: false
    });

    // 파인 구멍 복원 직전 경고 깜빡임 재질
    const brickWarn = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf97316,
      emissiveIntensity: 0.72,
      transparent: true,
      opacity: 0.65,
      roughness: 0.25,
      metalness: 0.2
    });

    this.mat = {
      brickLayers,
      brickFade,
      brickWarn,
      brickCap: new THREE.MeshStandardMaterial({
        color: theme.brickEdgeHex,
        roughness: 0.36,
        metalness: 0.22
      }),
      brickEdge: new THREE.LineBasicMaterial({
        color: theme.brickEdgeHex,
        transparent: true,
        opacity: 0.55
      }),
      brickEdgeFade: new THREE.LineBasicMaterial({
        color: theme.primaryHex,
        transparent: true,
        opacity: 0.32
      }),
      holeEdge: new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.78
      }),
      solid: new THREE.MeshStandardMaterial({
        map: solidTex.map,
        bumpMap: solidTex.bumpMap,
        bumpScale: 0.05,
        roughness: 0.42,
        metalness: 0.38
      }),
      solidEdge: new THREE.LineBasicMaterial({
        color: theme.solidEdgeHex,
        transparent: true,
        opacity: 0.42
      }),
      pedestal: new THREE.MeshStandardMaterial({
        map: pedestalTex,
        roughness: 0.58,
        metalness: 0.22
      }),
      ladderMetal: new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.28,
        metalness: 0.62
      }),
      ladderRung: new THREE.MeshStandardMaterial({
        color: theme.primaryHex,
        emissive: theme.primaryHex,
        emissiveIntensity: 0.55,
        roughness: 0.25,
        metalness: 0.2
      }),
      escapeRungLocked: new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xfbbf24,
        emissiveIntensity: 0.5,
        roughness: 0.25,
        metalness: 0.2,
        transparent: true,
        opacity: 0.24
      }),
      escapeRungActive: new THREE.MeshStandardMaterial({
        color: 0xfef9c3,
        emissive: 0xfacc15,
        emissiveIntensity: 1.45,
        roughness: 0.15,
        metalness: 0.25
      }),
      escapeBeam: new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0.26,
        side: THREE.DoubleSide,
        depthWrite: false
      }),
      rope: new THREE.MeshStandardMaterial({
        color: theme.accentHex,
        emissive: theme.accentHex,
        emissiveIntensity: 0.72,
        roughness: 0.22,
        metalness: 0.25
      }),
      gold: new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0xd97706,
        emissiveIntensity: 0.45,
        roughness: 0.18,
        metalness: 0.72
      }),
      goldHalo: new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.72
      }),
      playerArmor: new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        roughness: 0.3,
        metalness: 0.24
      }),
      playerAccent: new THREE.MeshStandardMaterial({
        color: 0x00f0ff,
        emissive: 0x00f0ff,
        emissiveIntensity: 0.85,
        roughness: 0.2
      }),
      playerLimb: new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        roughness: 0.35,
        metalness: 0.25
      }),
      guardArmor: new THREE.MeshStandardMaterial({
        color: 0xe11d48,
        emissive: 0x881337,
        emissiveIntensity: 0.28,
        roughness: 0.34,
        metalness: 0.28
      }),
      guardLimb: new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        roughness: 0.36,
        metalness: 0.42
      }),
      guardBeacon: new THREE.MeshBasicMaterial({ color: 0xff3355 }),
      dropRingPlayer: new THREE.MeshBasicMaterial({
        color: 0x00f0ff,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide
      }),
      dropRingGuard: new THREE.MeshBasicMaterial({
        color: 0xfb7185,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide
      }),
      digFrame: new THREE.LineBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.95
      }),
      digGlow: new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.35
      }),
      laserBeam: new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.92
      }),
      particleBrick: new THREE.MeshStandardMaterial({
        color: theme.brickEdgeHex,
        emissive: theme.primaryHex,
        emissiveIntensity: 0.38,
        roughness: 0.4
      }),
      particleGold: new THREE.MeshBasicMaterial({
        color: 0xfef08a
      }),
      // 팩맨 파워 모드(빨간색 광폭화 플레이어 + 파란색 취약 가드) 전용 재질
      playerPowerArmor: new THREE.MeshStandardMaterial({
        color: 0xff2244,
        emissive: 0xdc2626,
        emissiveIntensity: 0.95,
        roughness: 0.22,
        metalness: 0.3
      }),
      playerPowerLimb: new THREE.MeshStandardMaterial({
        color: 0xfb7185,
        emissive: 0xef4444,
        emissiveIntensity: 0.65,
        roughness: 0.28,
        metalness: 0.25
      }),
      dropRingPower: new THREE.MeshBasicMaterial({
        color: 0xff2244,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide
      }),
      guardFrightArmor: new THREE.MeshStandardMaterial({
        color: 0x2563eb,
        emissive: 0x1d4ed8,
        emissiveIntensity: 0.92,
        roughness: 0.25,
        metalness: 0.25
      }),
      guardFrightFlashArmor: new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        emissive: 0x93c5fd,
        emissiveIntensity: 0.95,
        roughness: 0.2,
        metalness: 0.2
      }),
      particlePowerRed: new THREE.MeshBasicMaterial({ color: 0xff3355 }),
      particlePowerBlue: new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    };

    // 씬 배경/안개/포인트 라이트 동기화
    this.scene.background = new THREE.Color(theme.bgHex);
    this.scene.fog = new THREE.FogExp2(theme.fogHex, 0.011);
    this.accentPointLight.color.setHex(theme.primaryHex);
    document.documentElement.style.setProperty('--accent', theme.primaryCss);
  }

  /**
   * 3D 격자 좌표 (x, y, z) → Three.js 월드 좌표 변환
   */
  _gridToWorld(x, y, z) {
    const ox = (this.levelData.width - 1) / 2;
    const oz = (this.levelData.depth - 1) / 2;
    return new THREE.Vector3(x - ox, y, z - oz);
  }

  /**
   * 4. 스테이지 로드 및 3D 입체 큐브 씬 구성
   */
  loadStage(stageNumber, options = {}) {
    if (options.resetLives) {
      this.lives = INITIAL_LIVES;
      this.score = 0;
    }

    const clampedStage = Math.max(
      1,
      Math.min(TOTAL_IMPLEMENTED_STAGES_3D, parseInt(stageNumber, 10) || 1)
    );
    this.currentStageNum = clampedStage;
    this.modalChapterIndex = Math.min(
      CHAPTER_THEMES_3D.length - 1,
      Math.floor((clampedStage - 1) / 20)
    );
    window.GameStorage?.setLastStage?.(GAME_ID_3D, clampedStage);

    this.levelData = parseStage3D(clampedStage);
    this.escapeActive = false;
    this.collectedGold = 0;
    this.totalGold = this.levelData.goldSpawns.length;
    this.powerTimer = 0;
    this.powerCombo = 0;
    this.wolfCharges = this.levelData.wolfStartCharges ?? 1;
    this.wolfModeTimer = 0;
    this.cameraShake = 0;
    this.digQueuedMode = null;
    this.fpsHeldKeys.clear();
    this.pendingFpsTurn = null;
    this.arrowHeld = { up: false, down: false, left: false, right: false };
    this.arrowPressTime = { up: 0, down: 0, left: 0, right: 0 };
    this.lastDirTap = { dir: null, time: 0 };
    this.stepMove = null;
    this.climbStep = null;
    this.digFlashDir = null;
    this.digFlashTimer = 0;
    this.latchedScreenDir = null;
    this.latchedWorldDir = null;
    this.autoOrbitHoldTime = 0;
    this.autoOrbitCooldown = 0;
    this.accumulator = 0;
    this._hideOverlay();

    // 게임 시작 전 3D 지형 정찰(Preview) 모드 진입
    if (options.skipPreview) {
      this.mode = 'PLAYING';
      this.previewTimer = 0;
      this._setPreviewBarVisible(false);
    } else {
      this.mode = 'PREVIEW';
      this.previewTimer = PREVIEW_DURATION;
      this.previewManualControl = false;
      this._setPreviewBarVisible(true);
    }

    // 입력 초기화
    Object.keys(this.keys).forEach((k) => {
      this.keys[k] = false;
      this.touchKeys[k] = false;
    });

    const chosenTheme =
      this.themeOverrideIndex !== null
        ? getChapterTheme3DByIndex(this.themeOverrideIndex)
        : this.levelData.theme;
    this.activeTheme = chosenTheme;
    this._initTexturesAndMaterials(chosenTheme);

    // 5단계: 이전 스테이지에서 동적으로 생성된 GPU 리소스 안전 해제
    this._disposeStageResources();

    // 기존 월드 자식 제거
    while (this.worldGroup.children.length > 0) {
      this.worldGroup.remove(this.worldGroup.children[0]);
    }
    this.arcade?.close();
    this.brickRecords = [];
    this.brickMap.clear();
    this.dugHoles.clear();
    this.goldItems = [];
    this.wolfItems = [];
    this.hiddenBoxes = [];
    this.warpBeams = [];
    this.guardRecords = [];
    this.guardDistField = null;
    this.guardBfsTimer = 0;
    this.guardBfsDirty = true;
    this.lastBfsPlayerKey = '';
    this.crushedGuardsCount = 0;
    this.escapeEntries = [];
    this.activeLasers = [];
    this.particles = [];
    this.floatingTexts = [];

    const { width, height, depth, grid } = this.levelData;

    // 대형 맵(최대 31×31, 4층 3겹)에서도 그림자·안개·시야가 잘리지 않도록 동적 확장!
    const mapSpan = Math.max(width, depth);
    const shadowBound = Math.max(14, Math.ceil(mapSpan * 0.72));
    this.dirLight.shadow.camera.left = -shadowBound;
    this.dirLight.shadow.camera.right = shadowBound;
    this.dirLight.shadow.camera.top = shadowBound;
    this.dirLight.shadow.camera.bottom = -shadowBound;
    this.dirLight.shadow.camera.far = Math.max(64, mapSpan * 3.2);
    this.dirLight.shadow.camera.updateProjectionMatrix();
    this.camera.far = Math.max(180, mapSpan * 7.5);
    this.camera.updateProjectionMatrix();
    const fogDensity = Math.max(0.0052, 0.011 * (17 / Math.max(15, mapSpan)));
    this.scene.fog = new THREE.FogExp2(chosenTheme.fogHex, fogDensity);

    // 4-1. 네온 그리드 받침대 (Pedestal)
    const pedW = width + 3.2;
    const pedD = depth + 3.2;
    const pedestal = new THREE.Mesh(new THREE.BoxGeometry(pedW, 0.42, pedD), this.mat.pedestal);
    pedestal.position.set(0, -0.72, 0);
    pedestal.receiveShadow = true;
    this.pedestalMesh = pedestal;
    this.worldGroup.add(pedestal);

    // 4-2. 모든 3D 복셀 타일 생성 (기반암/외벽 '@'은 InstancedMesh 단 1회 드로우콜로 60fps 최적화!)
    const solidPositions = [];
    for (let y = 0; y < height; y += 1) {
      for (let z = 0; z < depth; z += 1) {
        for (let x = 0; x < width; x += 1) {
          const tile = grid[y][z][x];
          if (tile === TILE3D.EMPTY) continue;
          const pos = this._gridToWorld(x, y, z);

          if (tile === TILE3D.SOLID) {
            solidPositions.push(pos);
          } else if (tile === TILE3D.BRICK) {
            this._addBrickBlock(x, y, z, pos);
          } else if (tile === TILE3D.LADDER) {
            this._addLadder3D(x, y, z, pos, false);
          } else if (tile === TILE3D.ESCAPE_LADDER) {
            this._addLadder3D(x, y, z, pos, true);
          } else if (
            tile === TILE3D.ROPE_X ||
            tile === TILE3D.ROPE_Z ||
            tile === TILE3D.ROPE_CROSS
          ) {
            this._addRope3D(pos, tile);
          }
        }
      }
    }

    if (solidPositions.length > 0) {
      const inst = new THREE.InstancedMesh(this.geo.solidBox, this.mat.solid, solidPositions.length);
      inst.receiveShadow = true;
      inst.castShadow = solidPositions.length <= 500;
      const dummy = new THREE.Object3D();
      for (let i = 0; i < solidPositions.length; i += 1) {
        dummy.position.copy(solidPositions[i]);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      this.solidInstancedMesh = inst;
      this.worldGroup.add(inst);
    }

    // 4-3. 3D 금괴 생성
    for (const g of this.levelData.goldSpawns) {
      const pos = this._gridToWorld(g.x, g.y, g.z);
      const group = new THREE.Group();
      group.position.copy(pos);

      const gem = new THREE.Mesh(this.geo.goldGem, this.mat.gold);
      gem.castShadow = true;
      group.add(gem);

      const halo = new THREE.Mesh(this.geo.goldHalo, this.mat.goldHalo);
      halo.rotation.x = Math.PI / 2;
      group.add(halo);

      this.worldGroup.add(group);
      this.goldItems.push({
        x: g.x,
        y: g.y,
        z: g.z,
        originX: g.x,
        originY: g.y,
        originZ: g.z,
        group,
        gem,
        halo,
        baseY: pos.y,
        phase: (g.x + g.z) * 0.7,
        collected: false,
        carriedBy: null
      });
    }

    // 4-3B. 2·3층 바닥 숨겨진 히든 박스(인베이더/갤럭시 워프) 생성
    this._createHiddenBoxes();

    // 4-3C. 울펜슈타인 3D 특수 모드 충전 아이템 박스 ('W') 생성
    for (const w of this.levelData.wolfItemSpawns || []) {
      const pos = this._gridToWorld(w.x, w.y, w.z);
      const group = new THREE.Group();
      group.position.copy(pos);

      const cube = new THREE.Mesh(this.geo.hiddenBox, this.wolfBoxMat);
      cube.scale.setScalar(0.84);
      cube.castShadow = true;
      group.add(cube);

      const halo = new THREE.Mesh(this.geo.goldHalo, this.wolfHaloMat);
      halo.rotation.x = Math.PI / 2;
      halo.scale.setScalar(1.22);
      group.add(halo);

      this.worldGroup.add(group);
      this.wolfItems.push({
        x: w.x,
        y: w.y,
        z: w.z,
        group,
        cube,
        halo,
        baseY: pos.y,
        phase: (w.x * 1.3 + w.z * 0.7) * 0.9,
        collected: false
      });
    }

    // 4-4. 3D 플레이어 & 드롭 섀도우 링 & 4방향 굴착 조준기 & 2층+ WASD 3D 키 배지 생성
    const sp = this.levelData.playerSpawn;
    const startFacingKey = this.levelData.playerStartFacing || 'north';
    const startFpsIdx = Math.max(
      0,
      FPS_DIRS.findIndex((d) => d.key === startFacingKey)
    );
    const startFacing = FPS_DIRS[startFpsIdx];

    this.fpsStep = startFpsIdx;
    this.targetFpsYaw = startFpsIdx * (Math.PI / 2);
    this.currentFpsYaw = this.targetFpsYaw;

    this.player = {
      x: sp.x,
      y: sp.y,
      z: sp.z,
      state: 'IDLE',
      facing: startFacing,
      digTimer: 0,
      dropThroughTimer: 0,
      animTime: 0,
      wasFalling: false
    };
    this.playerRig = this._createRunnerMesh(false);
    this.playerRig.root.position.copy(this._gridToWorld(sp.x, sp.y, sp.z));
    this.worldGroup.add(this.playerRig.root);

    this.playerDropRing = new THREE.Mesh(this.geo.dropRing, this.mat.dropRingPlayer);
    this._placeDropRing(this.playerDropRing, sp.x, sp.y, sp.z);
    this.worldGroup.add(this.playerDropRing);

    this._createDigPreviewMesh();
    this._createWasdGuideSprites();
    this._updateDigPreview();

    // 4-5. 3D 가드 생성 (3단계: 3D 역방향 BFS 층간 추격 · 구멍 포획/머리 위 건너기/압사 리스폰 · 금괴 휴대)
    for (let i = 0; i < this.levelData.guardSpawns.length; i += 1) {
      const gs = this.levelData.guardSpawns[i];
      const rig = this._createRunnerMesh(true);
      const gWorld = this._gridToWorld(gs.x, gs.y, gs.z);
      rig.root.position.copy(gWorld);

      // 가드가 금괴를 훔쳐 들고 다닐 때 머리 위에 표시되는 미니 황금 보석
      const carryGem = new THREE.Mesh(this.geo.goldGem, this.mat.gold);
      carryGem.scale.setScalar(0.52);
      carryGem.position.set(0, 0.72, 0);
      carryGem.visible = false;
      rig.root.add(carryGem);

      this.worldGroup.add(rig.root);

      const ring = new THREE.Mesh(this.geo.dropRing, this.mat.dropRingGuard);
      this._placeDropRing(ring, gs.x, gs.y, gs.z);
      this.worldGroup.add(ring);

      this.guardRecords.push({
        id: i,
        x: gs.x,
        y: gs.y,
        z: gs.z,
        spawnX: gs.x,
        spawnY: gs.y,
        spawnZ: gs.z,
        dir: CARDINAL_DIRS[i % 4],
        state: 'CHASE', // CHASE | FALL | TRAPPED | CLIMB_OUT | RESPAWN
        eaten: false,
        respawnMode: 'SPAWN', // SPAWN (1층 파워 먹힘) | TOP (벽돌 압사 후 상층 리스폰)
        respawnTimer: 0,
        trappedHoleKey: null,
        trapTimer: 0,
        climbOutStage: 0,
        climbOutTarget: null,
        moveTarget: null,
        stuckTimer: 0,
        lastProgressX: gs.x,
        lastProgressY: gs.y,
        lastProgressZ: gs.z,
        carryingGold: null,
        goldPickupCooldown: 1.5,
        goldStepsHeld: 0,
        carryGem,
        animTime: i * 1.2,
        group: rig.root,
        parts: rig.parts,
        ring,
        baseY: gWorld.y,
        phase: i * 1.4
      });
    }
    this._rebuildGuardDistField();

    // 카메라 중심 및 정찰(Preview) 외부 조망 초기화
    this.baseCameraTarget.set(0, (height - 1) * 0.42, 0);
    this.cameraTarget.copy(this.baseCameraTarget);
    const span = Math.max(width, depth, height * 1.4);
    this.previewDistance = Math.max(19.5, span * 1.62);
    this.highAngleOverride = false;
    this.customPitchDeg = null;
    this.currentFloorIndex = 0;
    this.camBlendReady = false;

    const bestStep = this._getBestYawStepForPlayer();
    this.yawStep = bestStep;
    this.targetYaw = Math.PI / 4 + bestStep * (Math.PI / 2);
    this.currentYaw = this.targetYaw;

    if (this.mode === 'PREVIEW') {
      // 정찰 시간에는 피라미드 전체 외관을 36° 각도로 360° 감상
      this.isFirstPerson = false;
      this.targetPitch = THREE.MathUtils.degToRad(36);
      this.currentPitch = this.targetPitch;
      this.targetDistance = this.previewDistance;
      this.currentDistance = this.previewDistance;
      this.targetFov = 42;
      this.currentFov = 42;
      this._applyVisualModeVisibility();
    } else {
      this._syncFloorProfileFromY(true);
    }

    // 금괴가 0개인 특수 맵이라면 즉시 탈출구 개방
    if (this.totalGold === 0) {
      this._activateEscapeLadders();
    }

    this._syncHUD();
    this._syncFloorModeUI();
    this._renderStageModalList();
    if (this.mode === 'PREVIEW') {
      this._updatePreviewUI();
      this.showBanner(`🔍 지형 파악 (${Math.ceil(this.previewTimer)}초) — ${width}×${depth} · ${this.levelData.floorAngles.length}층 · 벽돌 ${this.levelData.slabThickness || 1}겹!`);
    } else {
      this.showBanner(`CUBE ${String(this.levelData.stageNumber).padStart(2, '0')} · ${this.levelData.name} — 1층 0° 1인칭 미로 출발!`);
    }
  }

  /**
   * GPU 메모리 위생: 스테이지 전환 시 동적으로 생성된 지오메트리·재질·InstancedMesh 안전 해제
   */
  _disposeStageResources() {
    if (this.pedestalMesh) {
      this.pedestalMesh.geometry?.dispose?.();
      this.pedestalMesh = null;
    }
    if (this.solidInstancedMesh) {
      this.solidInstancedMesh.dispose?.();
      this.solidInstancedMesh = null;
    }
    for (const hb of this.hiddenBoxes) {
      hb.depthSprite?.material?.dispose?.();
    }
    for (const l of this.activeLasers) {
      l.mesh?.material?.dispose?.();
    }
    for (const wb of this.warpBeams) {
      wb.mesh?.material?.dispose?.();
    }
    for (const ft of this.floatingTexts) {
      ft.sprite?.material?.map?.dispose?.();
      ft.sprite?.material?.dispose?.();
    }
    this.floatingTexts = [];
    if (this.wasdSprites) {
      Object.values(this.wasdSprites).forEach((sp) => {
        sp?.sprite?.material?.dispose?.();
      });
      this.wasdSprites = {};
    }
    this.wasdGuideGroup = null;
  }

  _addSolidBlock(pos) {
    const group = new THREE.Group();
    group.position.copy(pos);

    const mesh = new THREE.Mesh(this.geo.solidBox, this.mat.solid);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    group.add(mesh);

    const outline = new THREE.LineSegments(this.geo.solidEdge, this.mat.solidEdge);
    group.add(outline);

    this.worldGroup.add(group);
  }

  _addBrickBlock(x, y, z, pos) {
    const group = new THREE.Group();
    group.position.copy(pos);

    // 2~3겹 다층 벽돌에서 바로 위에 또 벽돌이 덮여 있는 지하 매립 벽돌인지 판별 (성능·시인성 최적화)
    const buriedUnderBrick =
      y + 1 < this.levelData.height && this.levelData.grid[y + 1][z][x] === TILE3D.BRICK;
    const isLargeMap = this.levelData.width >= 21;

    const opaqueMat = this.mat.brickLayers[Math.min(this.mat.brickLayers.length - 1, y)];
    const mesh = new THREE.Mesh(this.geo.brickBox, opaqueMat);
    mesh.receiveShadow = !buriedUnderBrick;
    mesh.castShadow = !buriedUnderBrick && !isLargeMap;
    group.add(mesh);

    // 윗면 데크 캡으로 층 경계 시인성 강화 (지하 매립 벽돌은 위 벽돌이 파일 때 노출)
    const cap = new THREE.Mesh(this.geo.brickCap, this.mat.brickCap);
    cap.position.y = 0.46;
    cap.receiveShadow = !buriedUnderBrick;
    cap.visible = !buriedUnderBrick;
    group.add(cap);

    const outline = new THREE.LineSegments(this.geo.brickEdge, this.mat.brickEdge);
    outline.visible = !buriedUnderBrick;
    group.add(outline);

    this.worldGroup.add(group);
    const rec = {
      x,
      y,
      z,
      worldPos: pos.clone(),
      group,
      mesh,
      cap,
      outline,
      opaqueMat,
      buriedUnderBrick,
      isFaded: false,
      isDug: false
    };
    this.brickRecords.push(rec);
    this.brickMap.set(voxelKey(x, y, z), rec);
  }

  /**
   * 360° 3D 중앙 기둥 사다리 (어느 각도로 회전해도 4면 모두 동일하게 등반·시인 가능)
   */
  _addLadder3D(x, y, z, pos, isEscape) {
    const group = new THREE.Group();
    group.position.copy(pos);

    const offsets = [
      [-0.21, -0.21],
      [0.21, -0.21],
      [-0.21, 0.21],
      [0.21, 0.21]
    ];
    for (const [ox, oz] of offsets) {
      const rail = new THREE.Mesh(this.geo.ladderRail, this.mat.ladderMetal);
      rail.position.set(ox, 0, oz);
      group.add(rail);
    }

    const rungMat = isEscape ? this.mat.escapeRungLocked : this.mat.ladderRung;
    const rungs = [];
    for (const ry of [-0.34, -0.11, 0.12, 0.35]) {
      const rung = new THREE.Mesh(this.geo.ladderRing, rungMat);
      rung.position.y = ry;
      group.add(rung);
      rungs.push(rung);
    }

    let beam = null;
    if (isEscape) {
      // 모든 금괴 획득 시 하늘로 솟아오르는 황금 탈출 빛기둥
      beam = new THREE.Mesh(this.geo.escapeBeam, this.mat.escapeBeam);
      beam.position.y = 2.1;
      beam.visible = false;
      group.add(beam);
      this.escapeEntries.push({ x, y, z, group, rungs, beam });
    }

    this.worldGroup.add(group);
  }

  /**
   * 3D 에너지 로프 (X축 '-', Z축 '|', 교차점 '+')
   */
  _addRope3D(pos, tile) {
    const group = new THREE.Group();
    group.position.set(pos.x, pos.y + 0.32, pos.z);

    if (tile === TILE3D.ROPE_X || tile === TILE3D.ROPE_CROSS) {
      group.add(new THREE.Mesh(this.geo.ropeBarX, this.mat.rope));
    }
    if (tile === TILE3D.ROPE_Z || tile === TILE3D.ROPE_CROSS) {
      group.add(new THREE.Mesh(this.geo.ropeBarZ, this.mat.rope));
    }
    if (tile === TILE3D.ROPE_CROSS) {
      group.add(new THREE.Mesh(this.geo.ropeNode, this.mat.goldHalo));
    }

    this.worldGroup.add(group);
  }

  /**
   * 관절형 3D 러너(플레이어) 및 크림슨 가드 메시 생성 (애니메이션 파츠 참조 포함)
   */
  _createRunnerMesh(isGuard) {
    const root = new THREE.Group();
    const armorMat = isGuard ? this.mat.guardArmor : this.mat.playerArmor;
    const limbMat = isGuard ? this.mat.guardLimb : this.mat.playerLimb;

    const torso = new THREE.Mesh(this.geo.charTorso, armorMat);
    torso.position.y = 0.02;
    torso.castShadow = true;
    root.add(torso);

    const head = new THREE.Mesh(this.geo.charHead, armorMat);
    head.position.y = 0.38;
    head.castShadow = true;
    root.add(head);

    // 앞(+Z)을 향하는 발광 바이저로 캐릭터 시선 방향 표시
    const visor = new THREE.Mesh(
      this.geo.charVisor,
      isGuard ? this.mat.guardBeacon : this.mat.playerAccent
    );
    visor.position.set(0, 0.39, 0.15);
    root.add(visor);

    if (isGuard) {
      const beacon = new THREE.Mesh(this.geo.beacon, this.mat.guardBeacon);
      beacon.position.set(0, 0.61, 0);
      root.add(beacon);
    }

    const leftArm = new THREE.Mesh(this.geo.charLimb, limbMat);
    leftArm.position.set(-0.26, 0.02, 0);
    leftArm.castShadow = true;
    root.add(leftArm);

    const rightArm = new THREE.Mesh(this.geo.charLimb, limbMat);
    rightArm.position.set(0.26, 0.02, 0);
    rightArm.castShadow = true;
    root.add(rightArm);

    const leftLeg = new THREE.Mesh(this.geo.charLimb, limbMat);
    leftLeg.position.set(-0.11, -0.32, 0);
    leftLeg.castShadow = true;
    root.add(leftLeg);

    const rightLeg = new THREE.Mesh(this.geo.charLimb, limbMat);
    rightLeg.position.set(0.11, -0.32, 0);
    rightLeg.castShadow = true;
    root.add(rightLeg);

    return {
      root,
      parts: { torso, head, leftArm, rightArm, leftLeg, rightLeg }
    };
  }

  /**
   * 캐릭터 발밑 바로 아래 가장 가까운 지지 타일 윗면에 위치 링(Drop Shadow Ring) 배치
   * - 연속 좌표 (px, py, pz)와 실시간 파인 구멍 상태를 모두 반영합니다.
   */
  _placeDropRing(ringMesh, px, py, pz) {
    const gx = Math.max(0, Math.min(this.levelData.width - 1, Math.round(px)));
    const gz = Math.max(0, Math.min(this.levelData.depth - 1, Math.round(pz)));
    const startY = Math.min(this.levelData.height - 1, Math.floor(py - 0.02));
    let supportY = 0;

    for (let y = startY; y >= 0; y -= 1) {
      if (this._isSolidForMovement(gx, y, gz) || this._isClimbableLadder(gx, y, gz)) {
        supportY = y;
        break;
      }
    }
    const world = this._gridToWorld(px, supportY, pz);
    ringMesh.position.set(world.x, world.y + 0.506, world.z);
  }

  /**
   * 4방향 땅 파기 노란 3D 홀로그램 조준 프레임 생성
   */
  _createDigPreviewMesh() {
    const group = new THREE.Group();
    const frame = new THREE.LineSegments(this.geo.digFrame, this.mat.digFrame);
    const glow = new THREE.Mesh(this.geo.digGlow, this.mat.digGlow);
    glow.position.y = 0.45;
    group.add(frame, glow);
    this.worldGroup.add(group);
    this.digPreviewGroup = group;
  }

  /**
   * 2층 이상(15°/45°/60°)에서 캐릭터 주변 바닥/벽돌 앞에 띄우는 3D WASD + ↑↓ 홀로그램 스프라이트 생성
   */
  _createWasdGuideSprites() {
    const group = new THREE.Group();
    group.visible = false;
    this.wasdSprites = {};

    const createBadgeSprite = (tex) => {
      const mat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        opacity: 0.95,
        depthTest: false,
        depthWrite: false
      });
      const sprite = new THREE.Sprite(mat);
      sprite.renderOrder = 12;
      sprite.scale.set(0.56, 0.56, 1);
      group.add(sprite);
      return sprite;
    };

    for (const dirKey of ['up', 'down', 'left', 'right']) {
      this.wasdSprites[dirKey] = {
        key: dirKey,
        sprite: createBadgeSprite(this.keyBadgeTextures[`${dirKey}_active`])
      };
    }

    this.wasdSprites.climbUp = {
      key: 'UP',
      sprite: createBadgeSprite(this.keyBadgeTextures.UP_climb)
    };
    this.wasdSprites.climbDown = {
      key: 'DOWN',
      sprite: createBadgeSprite(this.keyBadgeTextures.DOWN_climb)
    };

    this.worldGroup.add(group);
    this.wasdGuideGroup = group;
  }

  /**
   * 2층 이상 플레이 시 캐릭터 주변 4방향 바닥에 현재 카메라 기준 방향키(↑↓←→) 홀로그램 갱신
   * - 빠른 2연타 땅 파기 직후 해당 방향 화살표가 황금빛('dig')으로 번쩍입니다!
   */
  _updateWasdGuides(elapsed) {
    if (!this.wasdGuideGroup || !this.levelData) return;
    const shouldShow = this.mode === 'PLAYING' && !this.isFirstPerson;
    this.wasdGuideGroup.visible = shouldShow;
    if (!shouldShow) return;

    const p = this.player;
    const gx = Math.round(p.x);
    const curY = Math.round(p.y);
    const gz = Math.round(p.z);
    const bob = Math.sin(elapsed * 4.5) * 0.04;

    for (const dirKey of ['up', 'down', 'left', 'right']) {
      const entry = this.wasdSprites[dirKey];
      const worldDir = this._screenDirToWorldDir(dirKey);
      const nx = gx + worldDir.dx;
      const nz = gz + worldDir.dz;

      if (!this._inBounds(nx, curY, nz)) {
        entry.sprite.visible = false;
        continue;
      }

      entry.sprite.visible = true;
      const isDigFlashing = this.digFlashTimer > 0 && this.digFlashDir === dirKey;
      const blocked = this._isSolidForMovement(nx, curY, nz);
      if (isDigFlashing) {
        entry.sprite.material.map = this.keyBadgeTextures[`${dirKey}_dig`];
        entry.sprite.material.opacity = 1.0;
        entry.sprite.scale.set(0.68, 0.68, 1);
        entry.sprite.position.copy(this._gridToWorld(nx, p.y - 0.1 + bob, nz));
      } else if (blocked) {
        entry.sprite.material.map = this.keyBadgeTextures[`${dirKey}_blocked`];
        entry.sprite.material.opacity = 0.28;
        entry.sprite.scale.set(0.36, 0.36, 1);
        entry.sprite.position.copy(
          this._gridToWorld(gx + worldDir.dx * 0.56, p.y + 0.08, gz + worldDir.dz * 0.56)
        );
      } else {
        const hasFloorBelow =
          this._isSolidForMovement(nx, curY - 1, nz) ||
          this._isClimbableLadder(nx, curY - 1, nz) ||
          this._isClimbableLadder(nx, curY, nz) ||
          this._isRope(nx, curY, nz);
        const variant = hasFloorBelow ? 'active' : 'caution';
        entry.sprite.material.map = this.keyBadgeTextures[`${dirKey}_${variant}`];
        entry.sprite.material.opacity = 0.96;
        entry.sprite.scale.set(0.56, 0.56, 1);
        entry.sprite.position.copy(this._gridToWorld(nx, p.y - 0.14 + bob, nz));
      }
    }

    // 사다리/로프 수직 조작 배지 (▲ / ▼)
    const topLadderY = this._getTopClimbLadderY(gx, p.y, gz);
    const canClimbUp = topLadderY !== null && p.y < topLadderY + 0.99;
    const canClimbDown =
      this._isClimbableLadder(gx, Math.floor(p.y + 0.45), gz) ||
      this._isClimbableLadder(gx, Math.floor(p.y - 0.02), gz) ||
      this._isRope(gx, curY, gz);

    this.wasdSprites.climbUp.sprite.visible = canClimbUp;
    if (canClimbUp) {
      this.wasdSprites.climbUp.sprite.position.copy(this._gridToWorld(p.x, p.y + 0.92 + bob, p.z));
      this.wasdSprites.climbUp.sprite.scale.set(0.48, 0.48, 1);
    }

    this.wasdSprites.climbDown.sprite.visible = canClimbDown && curY > 1;
    if (this.wasdSprites.climbDown.sprite.visible) {
      this.wasdSprites.climbDown.sprite.position.copy(this._gridToWorld(p.x, p.y - 0.52 - bob * 0.5, p.z));
      this.wasdSprites.climbDown.sprite.scale.set(0.44, 0.44, 1);
    }
  }

  /* ==========================================================================
   * 5. 3D 타일 판정 헬퍼 (2단계 플레이어 & 3단계 3D 가드 AI 공용 기반)
   * ========================================================================== */

  _inBounds(x, y, z) {
    return (
      x >= 0 &&
      x < this.levelData.width &&
      y >= 0 &&
      y < this.levelData.height &&
      z >= 0 &&
      z < this.levelData.depth
    );
  }

  _isDugHole(x, y, z) {
    return this.dugHoles.has(voxelKey(x, y, z));
  }

  _getRawTile(x, y, z) {
    if (x < 0 || x >= this.levelData.width || z < 0 || z >= this.levelData.depth || y < 0) {
      return TILE3D.SOLID;
    }
    if (y >= this.levelData.height) {
      return TILE3D.EMPTY;
    }
    return this.levelData.grid[y][z][x];
  }

  /** 지정된 복셀 좌표(x, y, z)에 벽돌 구멍에 갇힌 가드(TRAPPED)가 있는지 확인 */
  _hasTrappedGuardAt(x, y, z, excludeGuard = null) {
    for (const gr of this.guardRecords) {
      if (gr === excludeGuard || gr.eaten || gr.state !== 'TRAPPED') continue;
      if (Math.round(gr.x) === x && Math.round(gr.y) === y && Math.round(gr.z) === z) {
        return true;
      }
    }
    return false;
  }

  /**
   * 이동·낙하 시 통과할 수 없는 고체 블록인지 판정
   * - 파인 벽돌 구멍은 빈 공간이지만, 그 안에 가드(TRAPPED)가 갇혀 있으면
   *   플레이어와 다른 가드가 머리 위를 밟고 건널 수 있도록 고체 발판(true)으로 취급합니다!
   */
  _isSolidForMovement(x, y, z, ignoreTrappedGuards = false) {
    if (x < 0 || x >= this.levelData.width || z < 0 || z >= this.levelData.depth || y < 0) {
      return true;
    }
    if (y >= this.levelData.height) return false;
    const t = this.levelData.grid[y][z][x];
    if (t === TILE3D.SOLID) return true;
    if (t === TILE3D.BRICK) {
      if (!this._isDugHole(x, y, z)) return true;
      return !ignoreTrappedGuards && this._hasTrappedGuardAt(x, y, z);
    }
    return false;
  }

  /** 오를 수 있는 사다리인지 판정 (탈출 사다리 S는 모든 금괴 획득 후 활성화) */
  _isClimbableLadder(x, y, z) {
    if (!this._inBounds(x, y, z)) return false;
    const t = this.levelData.grid[y][z][x];
    if (t === TILE3D.LADDER) return true;
    if (t === TILE3D.ESCAPE_LADDER) return this.escapeActive;
    return false;
  }

  /** 현재 타일이 3D 에너지 로프(-, |, +)인지 판정 */
  _isRope(x, y, z) {
    if (!this._inBounds(x, y, z)) return false;
    const t = this.levelData.grid[y][z][x];
    return t === TILE3D.ROPE_X || t === TILE3D.ROPE_Z || t === TILE3D.ROPE_CROSS;
  }

  /**
   * Game 01 무정체 사다리 원칙의 3D Y-Up 확장:
   * 현재 셀(y+0.45) 또는 발밑(y-0.01)의 사다리 기둥 최상단 y를 반환합니다.
   */
  _getTopClimbLadderY(gx, y, gz) {
    const curY = Math.floor(y + 0.45);
    const footY = Math.floor(y - 0.01);
    let baseY = null;

    if (this._isClimbableLadder(gx, curY, gz)) {
      baseY = curY;
    } else if (this._isClimbableLadder(gx, footY, gz)) {
      baseY = footY;
    }
    if (baseY === null) return null;

    let topY = baseY;
    while (topY + 1 < this.levelData.height && this._isClimbableLadder(gx, topY + 1, gz)) {
      topY += 1;
    }
    return topY;
  }

  /** 현재 플레이어 발밑/몸통을 기준으로 앞쪽 발밑 1칸 땅 파기 가능 여부 계산 */
  _computeDigTarget() {
    const gx = Math.round(this.player.x);
    const gy = Math.round(this.player.y);
    const gz = Math.round(this.player.z);
    const tx = gx + this.player.facing.dx;
    const ty = gy - 1;
    const tz = gz + this.player.facing.dz;

    const inBounds = this._inBounds(tx, ty, tz);
    if (!inBounds) {
      return { valid: false, inBounds: false, x: tx, y: ty, z: tz };
    }

    const targetTile = this.levelData.grid[ty][tz][tx];
    const alreadyDug = this._isDugHole(tx, ty, tz);
    const aboveTile = this._getRawTile(tx, ty + 1, tz);
    // 목표 벽돌 바로 위가 벽돌(안 파인)·강철·사다리로 막혀 있으면 파기 불가
    const aboveBlocked =
      aboveTile === TILE3D.SOLID ||
      (aboveTile === TILE3D.BRICK && !this._isDugHole(tx, ty + 1, tz)) ||
      aboveTile === TILE3D.LADDER ||
      (aboveTile === TILE3D.ESCAPE_LADDER && this.escapeActive);

    const playerStable = this.player.state !== 'FALL' && this.player.state !== 'DEAD';
    const valid =
      playerStable && targetTile === TILE3D.BRICK && !alreadyDug && !aboveBlocked;

    return { valid, inBounds: true, x: tx, y: ty, z: tz };
  }

  /**
   * 4방향 땅 파기 조준 프레임 갱신 (파기 가능 시 노란색, 불가 시 은은한 시안색)
   */
  _updateDigPreview() {
    if (!this.digPreviewGroup || !this.levelData) return;
    const target = this._computeDigTarget();
    this.currentDigTarget = target;

    if (this.playerRig) {
      this.playerRig.root.rotation.y = Math.atan2(this.player.facing.dx, this.player.facing.dz);
    }

    if (!target.inBounds || this.mode !== 'PLAYING' || (this.isFirstPerson && !target.valid)) {
      this.digPreviewGroup.visible = false;
      return;
    }

    this.digPreviewGroup.visible = true;
    this.digPreviewGroup.position.copy(this._gridToWorld(target.x, target.y, target.z));

    this.mat.digFrame.color.setHex(target.valid ? 0xfacc15 : 0x38bdf8);
    this.mat.digFrame.opacity = target.valid ? 0.96 : 0.35;
    this.mat.digGlow.color.setHex(target.valid ? 0xfacc15 : 0x38bdf8);
    this.mat.digGlow.opacity = target.valid ? 0.36 : 0.12;
  }

  /* ==========================================================================
   * 6. 2단계 핵심 — 60Hz 3D 플레이어 물리, 4방향 땅 파기, 금괴·탈출 판정
   * ========================================================================== */

  /** 통합 입력 읽기 (키보드 OR 모바일 터치 패드) */
  _getActiveInput() {
    return {
      up: this.keys.up || this.touchKeys.up,
      down: this.keys.down || this.touchKeys.down,
      left: this.keys.left || this.touchKeys.left,
      right: this.keys.right || this.touchKeys.right,
      climbUp: this.keys.climbUp || this.touchKeys.climbUp,
      climbDown: this.keys.climbDown || this.touchKeys.climbDown
    };
  }

  /**
   * 지정 방향('up' | 'down' | 'left' | 'right' | 'front')으로 시선을 전환한 뒤 앞 발밑 벽돌 굴착
   */
  tryDigByMode(mode = 'front') {
    if (this.mode !== 'PLAYING') return false;
    if (mode === 'up' || mode === 'down' || mode === 'left' || mode === 'right') {
      this.player.facing = this._screenDirToWorldDir(mode);
      this.digFlashDir = mode;
      this.digFlashTimer = 0.28;
      this._updateDigPreview();
      this._syncHUD();
    }
    return this.tryDigFront();
  }

  /**
   * 현재 시선 방향(앞/뒤/좌/우) 앞 발밑 1칸 땅 파기 시도
   * - v4.0 다층 벽돌 지원: 1~3겹 두께에 따라 구멍 유지 시간 자동 연장(5.8s / 9.2s / 13.0s)
   *   및 바로 아래 매립 벽돌의 상단 캡/윤곽선 자동 노출!
   */
  tryDigFront() {
    if (this.mode !== 'PLAYING') return false;
    if (this.player.digTimer > 0) return false;

    const target = this._computeDigTarget();
    if (!target.valid) {
      return false;
    }

    const { x: tx, y: ty, z: tz } = target;
    const key = voxelKey(tx, ty, tz);
    const brickRec = this.brickMap.get(key);
    if (!brickRec) return false;

    // 굴착 시 진행 중이던 1칸 스텝 이동을 취소하고 격자 중심 정렬
    this.stepMove = null;
    this.player.x = Math.round(this.player.x);
    this.player.z = Math.round(this.player.z);
    this.player.digTimer = DIG_LOCK_TIME;
    this.player.state = 'DIG';

    // 벽돌 숨김 + 구멍 홀로그램 테두리 생성
    brickRec.isDug = true;
    brickRec.isFaded = false;
    brickRec.mesh.visible = false;
    brickRec.cap.visible = false;
    brickRec.outline.visible = false;

    // 다층 벽돌(2~3겹): 바로 아래에 묻혀 있던 하단 벽돌의 데크 캡/윤곽선을 즉시 밝혀 계단식 굴착 시인성 강화!
    const belowBrick = this.brickMap.get(voxelKey(tx, ty - 1, tz));
    if (belowBrick && !belowBrick.isDug) {
      belowBrick.cap.visible = true;
      belowBrick.outline.visible = true;
    }

    const holeFrame = new THREE.LineSegments(this.geo.holeFrame, this.mat.holeEdge);
    holeFrame.position.copy(brickRec.worldPos);
    this.worldGroup.add(holeFrame);

    const holeLife = this.levelData?.holeDuration || HOLE_DURATION;
    this.dugHoles.set(key, {
      x: tx,
      y: ty,
      z: tz,
      timer: holeLife,
      maxTimer: holeLife,
      brickRec,
      holeFrame
    });
    this.guardBfsDirty = true;

    // 레이저 빔 & 블록 파편 3D 이펙트 + 신스 사운드 + 미세 카메라 진동
    this._spawnDigLaserVfx(tx, ty, tz);
    this._spawnParticles(brickRec.worldPos, this.mat.particleBrick, 9);
    const curFp = this._getCurrentFloorProfile();
    const isDeepLayer = curFp && curFp.slabTopY !== undefined && ty < curFp.slabTopY;
    const digDepthNow = isDeepLayer ? Math.min(3, curFp.slabTopY - ty + 1) : 1;
    if (isDeepLayer) {
      window.GameAudio?.playDeepLayerBreak?.(digDepthNow);
      this._triggerShake(0.16);
      this._spawnFloatingText(brickRec.worldPos, `⛏ ${digDepthNow}단 돌파!`, '#e879f9');
    } else if (this.digFlashTimer > 0) {
      window.GameAudio?.playDoubleTapDig?.();
      this._triggerShake(0.08);
    } else {
      window.GameAudio?.playDig?.();
      this._triggerShake(0.06);
    }

    // 파낸 벽돌에 히든 박스(표층 1단 또는 심층 2·3단)가 숨겨져 있으면 바로 위 칸(ty+1)에 부양 스폰!
    this._revealHiddenBoxAt(tx, ty, tz);

    this._syncHUD();
    return true;
  }

  /** 플레이어에서 목표 벽돌로 쏘는 시안 3D 레이저 빔 생성 */
  _spawnDigLaserVfx(tx, ty, tz) {
    const start = this._gridToWorld(this.player.x, this.player.y + 0.08, this.player.z);
    const end = this._gridToWorld(tx, ty + 0.15, tz);
    const delta = new THREE.Vector3().subVectors(end, start);
    const len = Math.max(0.2, delta.length());

    const mesh = new THREE.Mesh(this.geo.laserBeam, this.mat.laserBeam.clone());
    mesh.position.copy(start).addScaledVector(delta, 0.5);
    mesh.scale.set(1, len, 1);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
    this.worldGroup.add(mesh);

    this.activeLasers.push({ mesh, life: 0.22, maxLife: 0.22 });
  }

  /** 3D 파편 / 황금 스파클 파티클 버스트 */
  _spawnParticles(originWorldPos, material, count) {
    for (let i = 0; i < count; i += 1) {
      const mesh = new THREE.Mesh(this.geo.particleCube, material);
      mesh.position.copy(originWorldPos);
      mesh.position.x += (Math.random() - 0.5) * 0.45;
      mesh.position.y += (Math.random() - 0.5) * 0.35;
      mesh.position.z += (Math.random() - 0.5) * 0.45;
      this.worldGroup.add(mesh);

      const angle = Math.random() * Math.PI * 2;
      const spd = 1.2 + Math.random() * 2.4;
      this.particles.push({
        mesh,
        vx: Math.cos(angle) * spd,
        vy: 2.0 + Math.random() * 2.5,
        vz: Math.sin(angle) * spd,
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.7
      });
    }
  }

  /** 3D 월드 플로팅 점수·이벤트 팝업 생성 (자동 상승 후 메모리 해제) */
  _spawnFloatingText(originWorldPos, text, colorCss = '#fde047') {
    const tex = createFloatingTextTexture(text, colorCss);
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      opacity: 1,
      depthTest: false,
      depthWrite: false
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.copy(originWorldPos);
    sprite.position.y += 0.65;
    sprite.scale.set(1.65, 0.62, 1);
    sprite.renderOrder = 18;
    this.worldGroup.add(sprite);
    this.floatingTexts.push({ sprite, life: 1.05, maxLife: 1.05, vy: 1.35 });
  }

  /** 미세 카메라 쉐이크 트리거 */
  _triggerShake(amount = 0.1) {
    this.cameraShake = Math.min(0.35, Math.max(this.cameraShake, amount));
  }

  /**
   * 60Hz 고정 물리 스텝 1회 실행
   */
  _stepPhysics(dt) {
    if (this.mode !== 'PLAYING' || !this.levelData) return;

    this._updateDugHoles(dt);
    if (this.mode !== 'PLAYING') return; // 구멍 복원 압사로 상태가 바뀌었을 수 있음

    this._updatePowerMode(dt);
    this._updateWolfMode(dt);

    this._updatePlayerPhysics(dt);
    if (this.mode !== 'PLAYING') return;

    this._syncFloorProfileFromY(false);
    this._checkGoldCollection();
    this._checkWolfItemCollection();
    this._checkHiddenBoxCollection();
    if (this.mode !== 'PLAYING') return;
    this._updateGuards(dt);
    if (this.mode !== 'PLAYING') return;

    this._checkEscapeClear();
  }

  /**
   * 파인 구멍 타이머 갱신, 마지막 1.35초 경고 깜빡임, 벽돌 복원 및 압사 판정
   */
  _updateDugHoles(dt) {
    const expiredKeys = [];

    for (const [key, hole] of this.dugHoles.entries()) {
      hole.timer -= dt;
      const rec = hole.brickRec;

      if (hole.timer <= 0) {
        expiredKeys.push(key);
        continue;
      }

      // 마지막 1.35초: 벽돌이 서서히 차오르며 노란/주황 경고 깜빡임 표시
      if (hole.timer <= HOLE_WARN_TIME) {
        const progress = 1 - hole.timer / HOLE_WARN_TIME;
        const blink = Math.floor(hole.timer * 14) % 2 === 0;
        rec.mesh.visible = blink;
        rec.mesh.material = this.mat.brickWarn;
        rec.mesh.scale.set(0.95, 0.25 + progress * 0.75, 0.95);
        rec.cap.visible = false;
        rec.outline.visible = true;
      }
    }

    for (const key of expiredKeys) {
      const hole = this.dugHoles.get(key);
      if (!hole) continue;
      this.dugHoles.delete(key);

      // 구멍 홀로그램 제거 & 벽돌 완전 복원
      if (hole.holeFrame) {
        this.worldGroup.remove(hole.holeFrame);
      }
      const rec = hole.brickRec;
      rec.isDug = false;
      rec.isFaded = false;
      rec.mesh.visible = true;
      rec.mesh.scale.set(1, 1, 1);
      rec.mesh.material = rec.opaqueMat;
      const exposedTop = !rec.buriedUnderBrick || this._isDugHole(rec.x, rec.y + 1, rec.z);
      rec.cap.visible = exposedTop;
      rec.outline.visible = exposedTop;
      rec.outline.material = this.mat.brickEdge;

      // 바로 아래가 원래 매립 벽돌이었다면 윗벽돌 복원 시 캡/윤곽선을 다시 숨겨 GPU 절약
      const belowBrick = this.brickMap.get(voxelKey(rec.x, rec.y - 1, rec.z));
      if (belowBrick && belowBrick.buriedUnderBrick && !belowBrick.isDug) {
        belowBrick.cap.visible = false;
        belowBrick.outline.visible = false;
      }

      window.GameAudio?.playBrickRestore?.();
      this.guardBfsDirty = true;

      // 1) 가드 압사 판정: 복원되는 벽돌 구멍 안에 갇혀 있던 가드는 압사 처치 후 상층 리스폰!
      for (const gr of this.guardRecords) {
        if (gr.eaten) continue;
        const inThisHole =
          (gr.state === 'TRAPPED' && gr.trappedHoleKey === key) ||
          (Math.round(gr.x) === hole.x && Math.round(gr.y) === hole.y && Math.round(gr.z) === hole.z);
        if (inThisHole) {
          if (gr.carryingGold) {
            this._dropGuardGold(gr, hole.x, hole.y + 1, hole.z);
          }
          const crushPos = this._gridToWorld(hole.x, hole.y, hole.z);
          gr.eaten = true;
          gr.state = 'RESPAWN';
          gr.respawnMode = 'TOP';
          gr.respawnTimer = GUARD_CRUSH_RESPAWN_TIME;
          gr.trappedHoleKey = null;
          gr.moveTarget = null;
          gr.group.visible = false;
          gr.ring.visible = false;

          this.score += GUARD_CRUSH_SCORE;
          this.crushedGuardsCount += 1;
          this._spawnParticles(crushPos, this.mat.particlePowerRed, 14);
          this._spawnFloatingText(crushPos, `💥 +${GUARD_CRUSH_SCORE}`, '#fb7185');
          this._triggerShake(0.18);
          window.GameAudio?.playGuardCrush?.();
          this._syncHUD();
          this.showBanner(`💥 가드 벽돌 압사 처치! (+${GUARD_CRUSH_SCORE}점 · 상층 리스폰 예정)`);
        }
      }

      // 2) 플레이어 압사 판정: 플레이어 중심이 복원된 벽돌 안에 갇혀 있으면 압사!
      const px = Math.round(this.player.x);
      const py = Math.round(this.player.y);
      const pz = Math.round(this.player.z);
      if (px === hole.x && py === hole.y && pz === hole.z) {
        this._handlePlayerDeath('복원되는 벽돌에 끼여 압사했습니다!');
        return;
      }
    }
  }

  /**
   * 플레이어 3D 이동, 사다리, 로프, 중력 낙하 물리 갱신
   */
  _updatePlayerPhysics(dt) {
    const p = this.player;
    if (p.dropThroughTimer > 0) {
      p.dropThroughTimer = Math.max(0, p.dropThroughTimer - dt);
    }

    // 1) 땅 파기 모션 잠금 구간
    if (p.digTimer > 0) {
      p.digTimer = Math.max(0, p.digTimer - dt);
      p.state = 'DIG';
      p.animTime += dt * 10;
      if (p.digTimer === 0) {
        p.state = 'IDLE';
      }
      return;
    }

    // 대기 중인 땅 파기 입력 처리 (← 좌파기 / → 우파기 / Space 앞파기)
    if (this.digQueuedMode) {
      const mode = this.digQueuedMode;
      this.digQueuedMode = null;
      if (this.tryDigByMode(mode)) {
        return;
      }
    }

    const input = this._getActiveInput();
    const gx = Math.round(p.x);
    const gz = Math.round(p.z);
    const curY = Math.round(p.y);

    // 2) 현재 지지 상태 점검 (사다리, 로프, 바닥/아래 사다리)
    const ladderHere = this._isClimbableLadder(gx, Math.floor(p.y + 0.45), gz);
    const topLadderY = this._getTopClimbLadderY(gx, p.y, gz);
    const ladderBelow = this._isClimbableLadder(gx, Math.floor(p.y - 0.02), gz);
    const onRopeNow =
      p.dropThroughTimer <= 0 &&
      this._isRope(gx, curY, gz) &&
      Math.abs(p.y - curY) <= 0.24;

    const nearFloor = Math.abs(p.y - curY) <= 0.08;
    const supportedBelow =
      nearFloor &&
      (this._isSolidForMovement(gx, curY - 1, gz) ||
        this._isClimbableLadder(gx, curY - 1, gz));

    // 3) 공중 낙하(FALL) 판정 — 현재/발밑 사다리·로프·바닥 어디에도 지지되지 않으면 낙하!
    // (ladderBelow를 포함해 사다리 최상단 y = topLadderY + 0.55~1.0 구간 지지 사각지대 원천 차단)
    const isSupported = ladderHere || ladderBelow || onRopeNow || supportedBelow;
    if (!isSupported) {
      if (!p.wasFalling) {
        window.GameAudio?.playFall?.();
        p.wasFalling = true;
      }
      p.state = 'FALL';
      p.animTime += dt * 8;

      // 낙하 중 구멍이나 1칸 통로에 걸리지 않도록 수평 중앙 정렬
      p.x = moveTowards(p.x, gx, ALIGN_SPEED * dt);
      p.z = moveTowards(p.z, gz, ALIGN_SPEED * dt);

      const prevY = p.y;
      const nextY = prevY - FALL_SPEED * dt;
      const landY = Math.floor(prevY);

      // 낙하 중 로프를 지나치면 자동 포착
      if (
        p.dropThroughTimer <= 0 &&
        nextY <= landY &&
        this._isRope(gx, landY, gz)
      ) {
        p.y = landY;
        p.state = 'ROPE';
        p.wasFalling = false;
        return;
      }

      // 바닥 또는 사다리 꼭대기에 착지
      if (
        nextY <= landY &&
        (this._isSolidForMovement(gx, landY - 1, gz) ||
          this._isClimbableLadder(gx, landY - 1, gz))
      ) {
        p.y = landY;
        p.state = 'IDLE';
        p.wasFalling = false;
        window.GameAudio?.playLand?.();
        return;
      }

      p.y = Math.max(1, nextY);
      return;
    }

    // 착지 직후 플래그 해제
    if (p.wasFalling) {
      p.wasFalling = false;
      window.GameAudio?.playLand?.();
    }

    // =========================================================================
    // [모드 A] 1층 완전 1인칭(0° 울펜슈타인 × 팩맨 미로) 물리 조작
    // - 전진/후진은 ↑/↓ (또는 W/S) 키로만 이동 (사다리 칸에서는 ↑ 등반 / ↓ 하강)
    // - 좌/우 회전(←/→ 또는 A/D)은 앞·뒤 이동 없이 제자리에서 90° 회전만 수행!
    // =========================================================================
    if (this.isFirstPerson) {
      const { dx, dz } = p.facing;
      const moveForwardHeld =
        this.fpsHeldKeys.has('ArrowUp') ||
        this.fpsHeldKeys.has('KeyW') ||
        input.up ||
        input.climbUp;
      const moveBackwardHeld =
        this.fpsHeldKeys.has('ArrowDown') ||
        this.fpsHeldKeys.has('KeyS') ||
        input.down ||
        input.climbDown;
      const climbDownOnLadder = moveBackwardHeld && (ladderHere || ladderBelow) && p.y > 1.08;

      // 1) 사다리 중간에서 ↓/S 누르면 1층으로 부드럽게 하강
      if (climbDownOnLadder) {
        p.x = moveTowards(p.x, gx, ALIGN_SPEED * dt);
        p.z = moveTowards(p.z, gz, ALIGN_SPEED * dt);
        const nextY = p.y - CLIMB_SPEED * dt;
        const floorY = Math.floor(nextY - 0.001);
        if (this._isSolidForMovement(gx, floorY, gz)) {
          p.y = Math.max(nextY, floorY + 1);
          p.state = 'IDLE';
        } else {
          p.y = Math.max(1, nextY);
          p.state = 'CLIMB';
          p.animTime += dt * 9;
          window.GameAudio?.playClimb?.();
        }
        return;
      }

      // 2) 사다리 칸에서 ↑/W 누르면 2층으로 상승!
      if (moveForwardHeld && !moveBackwardHeld && topLadderY !== null && p.y < topLadderY + 0.99) {
        p.x = moveTowards(p.x, gx, ALIGN_SPEED * dt);
        p.z = moveTowards(p.z, gz, ALIGN_SPEED * dt);
        const nextY = p.y + CLIMB_SPEED * dt;
        const headCellY = Math.ceil(nextY - 0.02);
        if (this._isSolidForMovement(gx, headCellY, gz)) {
          p.y = Math.min(nextY, headCellY - 1);
        } else {
          p.y = Math.min(nextY, topLadderY + 1.0);
        }
        p.state = 'CLIMB';
        p.animTime += dt * 9;
        window.GameAudio?.playClimb?.();
        return;
      }

      // 3) 전진(↑/W: +1) 또는 후진(↓/S: -1)만 이동 처리 (좌/우 회전 키는 이동 없음)
      const moveSign = moveForwardHeld && !moveBackwardHeld ? 1 : moveBackwardHeld && !moveForwardHeld ? -1 : 0;
      if (moveSign !== 0) {
        const snapY = Math.round(p.y);
        p.y = moveTowards(p.y, snapY, ALIGN_SPEED * dt);

        const mdx = dx * moveSign;
        const mdz = dz * moveSign;
        const curSpeed = this.powerTimer > 0 ? PLAYER_SPEED * POWER_SPEED_MULT : PLAYER_SPEED;
        const sideBlocked = this._isSolidForMovement(gx + mdx, snapY, gz + mdz);
        if (mdx !== 0) {
          p.z = moveTowards(p.z, gz, ALIGN_SPEED * dt);
          let nextX = p.x + mdx * curSpeed * dt;
          const cx = Math.round(p.x);
          if (mdx > 0 && this._isSolidForMovement(cx + 1, snapY, gz)) {
            nextX = Math.min(nextX, cx);
          } else if (mdx < 0 && this._isSolidForMovement(cx - 1, snapY, gz)) {
            nextX = Math.max(nextX, cx);
          }
          p.x = THREE.MathUtils.clamp(nextX, 0, this.levelData.width - 1);
        } else if (mdz !== 0) {
          p.x = moveTowards(p.x, gx, ALIGN_SPEED * dt);
          let nextZ = p.z + mdz * curSpeed * dt;
          const cz = Math.round(p.z);
          if (mdz > 0 && this._isSolidForMovement(gx, snapY, cz + 1)) {
            nextZ = Math.min(nextZ, cz);
          } else if (mdz < 0 && this._isSolidForMovement(gx, snapY, cz - 1)) {
            nextZ = Math.max(nextZ, cz);
          }
          p.z = THREE.MathUtils.clamp(nextZ, 0, this.levelData.depth - 1);
        }

        if (sideBlocked && Math.abs(p.x - gx) < 0.02 && Math.abs(p.z - gz) < 0.02) {
          p.state = 'IDLE';
        } else {
          p.state = 'WALK';
          p.animTime += dt * 11;
          window.GameAudio?.playStep?.();
        }
        return;
      }

      if (supportedBelow) {
        p.y = moveTowards(p.y, curY, ALIGN_SPEED * dt);
      }
      p.state = ladderHere && !supportedBelow ? 'CLIMB' : 'IDLE';
      return;
    }

    // =========================================================================
    // [모드 B] 2층 이상(15°/30°/45°/60° 피라미드 모드) 방향키 단독 통합 물리 조작
    // - 방향키 1회 짧게 누름: 1칸 스텝 이동 (사다리 칸에서는 자동 등반/하강!)
    // - 방향키 계속 누름(홀드): 부드러운 연속 이동 / 연속 사다리 등반·하강
    // - 방향키 빠르게 2연타(더블탭): 출발 칸 정렬 후 해당 방향 앞 발밑 즉시 땅 파기!
    // =========================================================================
    if (this.digFlashTimer > 0) {
      this.digFlashTimer = Math.max(0, this.digFlashTimer - dt);
    }

    const nowMs = performance.now();
    const isArrowHeldContinuous = (dirKey) =>
      this.arrowHeld[dirKey] && nowMs - this.arrowPressTime[dirKey] >= HOLD_CONTINUOUS_MS;

    // 4) 수직 입력 처리: 모바일 사다리 버튼 OR 사다리 칸에서 ↑/↓ 방향키 스마트 등반·하강
    const canClimbUpHere =
      topLadderY !== null && p.y < topLadderY + 1.0 - 0.001 && (ladderHere || p.y < topLadderY + 0.99);
    const onLadderSolidFloor =
      Math.abs(p.y - curY) <= 0.08 &&
      this._isSolidForMovement(gx, curY - 1, gz) &&
      !this._isClimbableLadder(gx, curY - 1, gz);
    const canClimbDownHere = (ladderHere || ladderBelow) && !onLadderSolidFloor;

    const wantClimbUp =
      input.climbUp ||
      (canClimbUpHere && (isArrowHeldContinuous('up') || (this.climbStep && this.climbStep.dir === 1)));
    const wantClimbDown =
      input.climbDown ||
      (canClimbDownHere &&
        (isArrowHeldContinuous('down') || (this.climbStep && this.climbStep.dir === -1)));

    if (wantClimbUp && canClimbUpHere) {
      this.stepMove = null;
      p.x = moveTowards(p.x, gx, ALIGN_SPEED * dt);
      p.z = moveTowards(p.z, gz, ALIGN_SPEED * dt);

      const nextY = p.y + CLIMB_SPEED * dt;
      const headCellY = Math.ceil(nextY - 0.02);
      const isTopEscape =
        topLadderY === this.levelData.height - 1 &&
        this.levelData.grid[topLadderY][gz][gx] === TILE3D.ESCAPE_LADDER &&
        this.escapeActive;

      const limitY =
        !isTopEscape && this._isSolidForMovement(gx, headCellY, gz)
          ? headCellY - 1
          : topLadderY + 1.0;

      if (this.climbStep && this.climbStep.dir === 1 && !isArrowHeldContinuous('up') && !input.climbUp) {
        const stopY = Math.min(limitY, this.climbStep.targetY);
        p.y = Math.min(nextY, stopY);
        if (p.y >= stopY - 0.005) {
          p.y = stopY;
          this.climbStep = null;
        }
      } else {
        p.y = Math.min(nextY, limitY);
        if (p.y >= limitY - 0.005) this.climbStep = null;
      }

      p.state = 'CLIMB';
      p.animTime += dt * 9;
      window.GameAudio?.playClimb?.();
      return;
    }

    if (wantClimbDown) {
      if (canClimbDownHere) {
        this.stepMove = null;
        p.x = moveTowards(p.x, gx, ALIGN_SPEED * dt);
        p.z = moveTowards(p.z, gz, ALIGN_SPEED * dt);

        const nextY = p.y - CLIMB_SPEED * dt;
        const floorY = Math.floor(nextY - 0.001);
        const minY = this._isSolidForMovement(gx, floorY, gz) ? floorY + 1 : 1;

        if (this.climbStep && this.climbStep.dir === -1 && !isArrowHeldContinuous('down') && !input.climbDown) {
          const stopY = Math.max(minY, this.climbStep.targetY);
          p.y = Math.max(nextY, stopY);
          if (p.y <= stopY + 0.005) {
            p.y = stopY;
            this.climbStep = null;
          }
        } else {
          p.y = Math.max(minY, nextY);
          if (p.y <= minY + 0.005) this.climbStep = null;
        }

        p.state = p.y <= minY + 0.005 && this._isSolidForMovement(gx, floorY, gz) ? 'IDLE' : 'CLIMB';
        if (p.state === 'CLIMB') {
          p.animTime += dt * 9;
          window.GameAudio?.playClimb?.();
        }
        return;
      }

      // 모바일 내림 버튼으로 로프 낙하
      if (onRopeNow && input.climbDown) {
        p.dropThroughTimer = 0.24;
        p.y = curY - 0.09;
        p.state = 'FALL';
        p.wasFalling = true;
        window.GameAudio?.playFall?.();
        return;
      }
    }

    // 5) 연속 홀드 방향 판별 (방향키 0.145초 이상 홀드 OR 모바일/기존 호환 입력)
    let holdScreenDir = null;
    if (isArrowHeldContinuous('up') && !this.arrowHeld.down) holdScreenDir = 'up';
    else if (isArrowHeldContinuous('down') && !this.arrowHeld.up) holdScreenDir = 'down';
    else if (isArrowHeldContinuous('left') && !this.arrowHeld.right) holdScreenDir = 'left';
    else if (isArrowHeldContinuous('right') && !this.arrowHeld.left) holdScreenDir = 'right';

    // 연속 홀드 중이라면 단타 스텝은 해제하고 자연스럽게 연속 주행으로 전환
    if (holdScreenDir) {
      this.stepMove = null;
      this.climbStep = null;
    }

    // 5A) 단타 1칸 스텝 이동 처리 (방향키 한 번 톡 눌렀을 때 정확히 1칸 이동 후 정지!)
    if (!holdScreenDir && this.stepMove) {
      const sm = this.stepMove;
      if (sm.delay > 0) {
        // 72ms 더블탭 감지 버퍼 대기 (이 안에 2번째 탭이 오면 원위치에서 즉시 땅 파기!)
        sm.delay = Math.max(0, sm.delay - dt);
        p.facing = sm.worldDir;
        p.state = 'IDLE';
        return;
      }

      const snapY = Math.round(p.y);
      if (Math.abs(p.y - snapY) > 0.28) {
        this.stepMove = null;
        return;
      }

      const { dx, dz } = sm.worldDir;
      p.facing = sm.worldDir;

      // 목표 칸이 벽이거나 공중 로프 가드레일에 걸리면 스텝 종료
      if (this._isSolidForMovement(sm.targetX, snapY, sm.targetZ)) {
        this.stepMove = null;
        p.state = 'IDLE';
        return;
      }

      // 공중 단일 축 로프에서 직교 이탈 방지
      if (onRopeNow && !supportedBelow) {
        const ropeTile = this.levelData.grid[snapY][gz][gx];
        const movingOffAxis =
          (ropeTile === TILE3D.ROPE_X && dz !== 0) ||
          (ropeTile === TILE3D.ROPE_Z && dx !== 0);
        if (movingOffAxis) {
          const neighborSafe =
            this._isRope(sm.targetX, snapY, sm.targetZ) ||
            this._isClimbableLadder(sm.targetX, snapY, sm.targetZ) ||
            this._isSolidForMovement(sm.targetX, snapY - 1, sm.targetZ) ||
            this._isClimbableLadder(sm.targetX, snapY - 1, sm.targetZ);
          if (!neighborSafe) {
            this.stepMove = null;
            p.state = 'ROPE';
            return;
          }
        }
      }

      const curSpeed = this.powerTimer > 0 ? PLAYER_SPEED * POWER_SPEED_MULT : PLAYER_SPEED;
      p.y = moveTowards(p.y, snapY, ALIGN_SPEED * dt);
      p.x = moveTowards(p.x, sm.targetX, curSpeed * dt);
      p.z = moveTowards(p.z, sm.targetZ, curSpeed * dt);
      p.state = onRopeNow && !supportedBelow ? 'ROPE' : 'WALK';
      p.animTime += dt * 11;
      window.GameAudio?.playStep?.();

      if (Math.abs(p.x - sm.targetX) < 0.015 && Math.abs(p.z - sm.targetZ) < 0.015) {
        p.x = sm.targetX;
        p.z = sm.targetZ;
        this.stepMove = null;
      }
      return;
    }

    // 5B) 연속 홀드 수평 이동 (카메라 기준 4방향 + 자동 회전 중 방향 잠금)
    if (!holdScreenDir) {
      this.latchedScreenDir = null;
      this.latchedWorldDir = null;
    }

    if (holdScreenDir) {
      if (holdScreenDir !== this.latchedScreenDir || !this.latchedWorldDir) {
        this.latchedScreenDir = holdScreenDir;
        this.latchedWorldDir = this._screenDirToWorldDir(holdScreenDir);
      }
      const worldDir = this.latchedWorldDir;
      p.facing = worldDir;
      const { dx, dz } = worldDir;

      const snapY = Math.round(p.y);
      if (Math.abs(p.y - snapY) > 0.28) {
        p.state = 'CLIMB';
        return;
      }

      const sideBlocked = this._isSolidForMovement(gx + dx, snapY, gz + dz);

      // 공중 단일 축 로프(- 또는 |)에서 직교 방향 공중으로 실수 이탈 방지 (가드 레일)
      let ropeGuardBlocked = false;
      if (onRopeNow && !supportedBelow) {
        const ropeTile = this.levelData.grid[snapY][gz][gx];
        const movingOffAxis =
          (ropeTile === TILE3D.ROPE_X && dz !== 0) ||
          (ropeTile === TILE3D.ROPE_Z && dx !== 0);
        if (movingOffAxis) {
          const nx = gx + dx;
          const nz = gz + dz;
          const neighborSafe =
            this._isRope(nx, snapY, nz) ||
            this._isClimbableLadder(nx, snapY, nz) ||
            this._isSolidForMovement(nx, snapY - 1, nz) ||
            this._isClimbableLadder(nx, snapY - 1, nz);
          if (!neighborSafe) {
            ropeGuardBlocked = true;
          }
        }
      }

      if (ropeGuardBlocked) {
        p.y = moveTowards(p.y, snapY, ALIGN_SPEED * dt);
        p.state = 'ROPE';
        return;
      }

      const curSpeed = this.powerTimer > 0 ? PLAYER_SPEED * POWER_SPEED_MULT : PLAYER_SPEED;
      p.y = moveTowards(p.y, snapY, ALIGN_SPEED * dt);

      if (dx !== 0) {
        p.z = moveTowards(p.z, gz, ALIGN_SPEED * dt);
        let nextX = p.x + dx * curSpeed * dt;
        const cx = Math.round(p.x);
        if (dx > 0 && this._isSolidForMovement(cx + 1, snapY, gz)) {
          nextX = Math.min(nextX, cx);
        } else if (dx < 0 && this._isSolidForMovement(cx - 1, snapY, gz)) {
          nextX = Math.max(nextX, cx);
        }
        p.x = THREE.MathUtils.clamp(nextX, 0, this.levelData.width - 1);
      } else if (dz !== 0) {
        p.x = moveTowards(p.x, gx, ALIGN_SPEED * dt);
        let nextZ = p.z + dz * curSpeed * dt;
        const cz = Math.round(p.z);
        if (dz > 0 && this._isSolidForMovement(gx, snapY, cz + 1)) {
          nextZ = Math.min(nextZ, cz);
        } else if (dz < 0 && this._isSolidForMovement(gx, snapY, cz - 1)) {
          nextZ = Math.max(nextZ, cz);
        }
        p.z = THREE.MathUtils.clamp(nextZ, 0, this.levelData.depth - 1);
      }

      if (sideBlocked && Math.abs(p.x - gx) < 0.02 && Math.abs(p.z - gz) < 0.02) {
        p.state = onRopeNow ? 'ROPE' : ladderHere && !supportedBelow ? 'CLIMB' : 'IDLE';
      } else {
        p.state = onRopeNow && !supportedBelow ? 'ROPE' : 'WALK';
        p.animTime += dt * 11;
        window.GameAudio?.playStep?.();
      }
      return;
    }

    // 6) 입력이 없는 정지 상태
    if (onRopeNow && !supportedBelow) {
      p.y = moveTowards(p.y, curY, ALIGN_SPEED * dt);
      p.state = 'ROPE';
    } else if (ladderHere && !supportedBelow) {
      p.state = 'CLIMB';
    } else {
      if (supportedBelow) {
        p.y = moveTowards(p.y, curY, ALIGN_SPEED * dt);
      }
      p.state = 'IDLE';
    }
  }

  /** 3D 금괴 수집 체크 */
  _checkGoldCollection() {
    for (const item of this.goldItems) {
      if (item.collected || item.carriedBy) continue;
      const dist = Math.hypot(
        this.player.x - item.x,
        this.player.y - item.y,
        this.player.z - item.z
      );
      if (dist < 0.62) {
        item.collected = true;
        item.group.visible = false;
        this.collectedGold += 1;
        this.score += 100;

        this._spawnParticles(item.group.position, this.mat.particleGold, 10);
        window.GameAudio?.playGold?.();

        // 1층 미로 금괴 OR 2~4층 울펜슈타인 3D 특수 모드 발동 중 금괴 획득 시 빨간 파워 모드 발동!
        if ((item.y === 1 && this.currentFloorIndex === 0) || this.wolfModeTimer > 0) {
          this._activatePowerMode();
          // 울펜 3D 모드 중 금괴를 먹으면 파워 모드 잔여 시간만큼 자동 보너스 연장!
          if (this.wolfModeTimer > 0) {
            this.wolfModeTimer = Math.max(this.wolfModeTimer, this.powerTimer + 0.6);
          }
        }

        if (this.collectedGold >= this.totalGold && !this.escapeActive) {
          this._activateEscapeLadders();
        }
        this._syncHUD();
      }
    }
  }

  /** v4.0: 울펜슈타인 3D 특수 모드 충전 아이템 박스('W') 획득 체크 (선택형 전략 아이템) */
  _checkWolfItemCollection() {
    for (const item of this.wolfItems) {
      if (item.collected) continue;
      const dist = Math.hypot(
        this.player.x - item.x,
        this.player.y - item.y,
        this.player.z - item.z
      );
      if (dist < 0.65) {
        item.collected = true;
        item.group.visible = false;
        this.wolfCharges += 1;
        this.score += WOLF_PICKUP_SCORE;
        this._spawnParticles(item.group.position, this.mat.particlePowerBlue, 14);
        this._spawnFloatingText(item.group.position, `⚡ WOLF +1`, '#38bdf8');
        this._triggerShake(0.1);
        window.GameAudio?.playWolfChargePickup?.();
        this._syncHUD();
        this.showBanner(
          `⚡ 울펜 3D 충전 박스 획득! (+${WOLF_PICKUP_SCORE}점 · 잔여 충전 ${this.wolfCharges}회 — 2층+에서 [F] 또는 🔫 버튼!)`
        );
      }
    }
  }

  /**
   * v4.0: 2~4층 울펜슈타인 3D 특수 모드 전환 (제한 횟수제 특수 버튼 / 단축키 F)
   * - 1회 사용 시 12초간 2~4층에서도 0° 울펜슈타인 1인칭 시점으로 전환!
   * - 이 상태에서 금괴를 먹으면 빨간 파워 모드가 발동해 2~4층 추격 가드도 처치할 수 있습니다!
   */
  toggleWolfMode() {
    if (this.mode !== 'PLAYING' || !this.levelData) return;

    if (this.currentFloorIndex === 0) {
      this.showBanner('1층은 기본 울펜슈타인 3D 모드입니다! 2층 이상에 올라가면 특수 버튼이 활성화됩니다.');
      return;
    }

    // 이미 발동 중이라면 언제든 조기 3인칭 복귀 가능
    if (this.wolfModeTimer > 0) {
      this._exitWolfMode(true);
      return;
    }

    if (this.wolfCharges <= 0) {
      this.showBanner('⚡ 울펜 3D 충전 횟수가 부족합니다! 맵에 놓인 [⚡3D WOLF+1] 박스를 찾아 충전하세요!');
      return;
    }

    this.wolfCharges -= 1;
    this.wolfModeTimer = WOLF_MODE_DURATION;
    this.isFirstPerson = true;
    this._clearAllMovementInputs();
    this._syncFpsYawFromFacing();
    this.targetFov = this.powerTimer > 0 ? 70 : 66;
    this._triggerShake(0.14);
    window.GameAudio?.playWolfModeActivate?.();

    const pWorld = this._gridToWorld(this.player.x, this.player.y, this.player.z);
    this._spawnParticles(pWorld, this.mat.particlePowerRed, 14);
    this._spawnFloatingText(pWorld, '🔫 WOLF 3D!', '#fb7185');

    this._applyVisualModeVisibility();
    this._syncFloorModeUI();
    this._syncHUD();
    const fp = this._getCurrentFloorProfile();
    this.showBanner(
      `🔫 ${fp ? fp.floorNumber : 2}층 울펜슈타인 3D 발동 (${WOLF_MODE_DURATION.toFixed(0)}초 · 잔여 ${this.wolfCharges}회)! 금괴를 먹어 가드를 처치하세요!`
    );
  }

  /** 2~4층 울펜슈타인 3D 특수 모드 타이머 카운트다운 */
  _updateWolfMode(dt) {
    if (this.wolfModeTimer <= 0) return;
    // 1층으로 내려갔다면 기본 1인칭이므로 특수 타이머만 깔끔히 정리
    if (this.currentFloorIndex === 0) {
      this.wolfModeTimer = 0;
      this._syncHUD();
      return;
    }
    this.wolfModeTimer = Math.max(0, this.wolfModeTimer - dt);
    if (this.wolfModeTimer === 0) {
      this._exitWolfMode(false);
    } else {
      // 남은 시간 UI만 경량 갱신
      if (this.wolfModeLabelEl) {
        this.wolfModeLabelEl.textContent = `울펜 ${this.wolfModeTimer.toFixed(1)}s`;
      }
      if (this.fpsCompassEl) {
        const fp = this._getCurrentFloorProfile();
        this.fpsCompassEl.textContent = `${fp ? fp.floorNumber : 2}F 울펜 3D · ${this.wolfModeTimer.toFixed(1)}s · ${this.player.facing.compass || this.player.facing.label}`;
      }
    }
  }

  /** 2~4층 울펜슈타인 3D 특수 모드 종료 및 3인칭 시점 복귀 */
  _exitWolfMode(manual = false) {
    this.wolfModeTimer = 0;
    if (this.currentFloorIndex > 0) {
      this.isFirstPerson = false;
      this.powerTimer = 0;
      this.powerCombo = 0;
      this._clearAllMovementInputs();
      this._syncThirdPersonYawFromFacing();
      const fp = this._getCurrentFloorProfile();
      const chosenDeg = this.customPitchDeg ?? (fp ? fp.pitchDeg : 30);
      this.targetPitch = THREE.MathUtils.degToRad(chosenDeg);
      this.targetDistance =
        this.customPitchDeg !== null
          ? this._computeCameraDistanceForPitch(chosenDeg)
          : fp
            ? fp.distance
            : 14.5;
      this.targetFov = 42;
      window.GameAudio?.playCameraSwitch?.();
      this._applyVisualModeVisibility();
      this._syncFloorModeUI();
      this._syncHUD();
      this.showBanner(
        manual
          ? `🎥 3인칭(${chosenDeg}°) 시점으로 복귀했습니다. (잔여 울펜 충전: ${this.wolfCharges}회)`
          : `🎥 울펜 3D 모드 종료 — 3인칭(${chosenDeg}°) 시점으로 자동 복귀했습니다.`
      );
    }
  }

  /**
   * 팩맨 파워 모드(RED OVERDRIVE) 발동:
   * - 1층 기본 또는 2~4층 울펜 3D 특수 모드에서 금괴 획득 시 발동!
   * - 속도 +42% 부스트 및 해당 층 추격 가드 파란 공포화 & 접촉 포식 가능!
   */
  _activatePowerMode() {
    const wasActive = this.powerTimer > 0;
    const dur = this.levelData?.powerDuration || POWER_MODE_DURATION;
    this.powerTimer = dur;
    if (!wasActive) {
      this.powerCombo = 0;
    }
    this._triggerShake(0.12);
    window.GameAudio?.playPowerStart?.();
    this._applyPowerVisuals();
    const floorTag = this.wolfModeTimer > 0 && this.currentFloorIndex > 0 ? `${this.currentFloorIndex + 1}층 울펜 ` : '';
    this.showBanner(`🔥 ${floorTag}RED POWER MODE (${dur.toFixed(1)}초)! 속도 UP + 파란 가드를 추격해 먹어 치우세요!`);
  }

  /** 파워 모드 카운트다운 및 종료 시 일반 상태 복구 */
  _updatePowerMode(dt) {
    if (this.powerTimer <= 0) return;
    this.powerTimer = Math.max(0, this.powerTimer - dt);
    this._applyPowerVisuals();
    if (this.powerTimer === 0) {
      this.powerCombo = 0;
      this.showBanner('파워 모드 종료 — 금괴를 먹어 다시 빨간 파워 모드를 발동하세요!');
    }
  }

  /** 플레이어·가드 3D 재질, 1인칭 레드 라이트/FOV, 화면 비네트·게이지 동기화 */
  _applyPowerVisuals() {
    const active = this.powerTimer > 0;
    const warning = active && this.powerTimer <= POWER_WARN_TIME;
    const flash = warning && Math.floor(this.powerTimer * 10) % 2 === 0;

    // 1) 3인칭 플레이어 갑옷 & 발밑 링 (빨간색 변신!)
    if (this.playerRig) {
      const armorMat = active && !flash ? this.mat.playerPowerArmor : this.mat.playerArmor;
      const limbMat = active && !flash ? this.mat.playerPowerLimb : this.mat.playerLimb;
      this.playerRig.parts.torso.material = armorMat;
      this.playerRig.parts.head.material = armorMat;
      this.playerRig.parts.leftArm.material = limbMat;
      this.playerRig.parts.rightArm.material = limbMat;
      this.playerRig.parts.leftLeg.material = limbMat;
      this.playerRig.parts.rightLeg.material = limbMat;
    }
    if (this.playerDropRing) {
      this.playerDropRing.material = active ? this.mat.dropRingPower : this.mat.dropRingPlayer;
    }

    // 2) 가드 갑옷 (1층 파워 모드 시 1층 가드 / 2~4층 울펜 3D 파워 모드 시 현재 층 가드 파란색 취약!)
    const wolfFloorPower = this.wolfModeTimer > 0 && this.currentFloorIndex > 0;
    for (const gr of this.guardRecords) {
      const is1FGuard = Math.round(gr.y) === 1;
      const vulnHere =
        active &&
        ((is1FGuard && this.currentFloorIndex === 0) ||
          (wolfFloorPower && Math.abs(gr.y - this.player.y) <= 1.8));
      const gArmor = vulnHere
        ? flash
          ? this.mat.guardFrightFlashArmor
          : this.mat.guardFrightArmor
        : this.mat.guardArmor;
      gr.parts.torso.material = gArmor;
      gr.parts.head.material = gArmor;
    }

    // 3) 1인칭 레드 헤드라이트 & 와이드 질주 FOV
    if (this.playerTorchLight && this.isFirstPerson && this.mode === 'PLAYING') {
      this.playerTorchLight.color.setHex(active ? 0xff2a4b : 0xe0f2fe);
      this.playerTorchLight.intensity = active ? 2.2 : 1.4;
    }
    if (this.isFirstPerson && this.mode === 'PLAYING') {
      this.targetFov = active ? 70 : 64;
    }

    // 4) 화면 레드 비네트, 상단 파워 게이지, 상시 레이더 레드 테두리 동기화
    if (this.powerVignetteEl) {
      this.powerVignetteEl.hidden = !active;
      this.powerVignetteEl.classList.toggle('is-warning', warning);
    }
    if (this.powerHudBarEl) {
      this.powerHudBarEl.hidden = !active;
      if (active) {
        if (this.powerHudTimeEl) this.powerHudTimeEl.textContent = `${this.powerTimer.toFixed(1)}s`;
        if (this.powerHudFillEl) {
          const maxDur = this.levelData?.powerDuration || POWER_MODE_DURATION;
          this.powerHudFillEl.style.width = `${Math.max(0, Math.min(100, (this.powerTimer / maxDur) * 100))}%`;
        }
      }
    }
    if (this.radarWrapEl) {
      this.radarWrapEl.classList.toggle('is-power-mode', active);
    }
  }

  /**
  /**
   * 3단계 핵심: 가드가 특정 복셀(x, y, z)에서 중력에 의해 추락하지 않고 지지되는지 판정
   * - 발밑이 고체(또는 구멍에 갇힌 다른 가드의 머리 위), 현재 칸/발밑이 사다리, 현재 칸이 로프
   */
  _isGuardSupportedAt(x, y, z, excludeGuard = null) {
    if (this._isClimbableLadder(x, y, z)) return true;
    if (this._isClimbableLadder(x, y - 1, z)) return true;
    if (this._isRope(x, y, z)) return true;
    if (this._isSolidForMovement(x, y - 1, z, true)) return true;
    if (this._hasTrappedGuardAt(x, y - 1, z, excludeGuard)) return true;
    return false;
  }

  /**
   * 3단계 핵심: 3D 역방향 멀티-소스 BFS 최단 거리 필드 재계산 (W × H × D)
   * - 플레이어 현재 위치(공중 낙하 중이면 착지 지점 포함)에서 출발해
   *   4방향 수평 이동 + 사다리 상·하 + 3D 로프 + 중력 낙하 간선을 역추적합니다.
   * - 1층~4층 사다리·로프·낙하를 모두 관통하는 3D 최단 추격 경로를 <0.3ms 만에 계산합니다.
   */
  _rebuildGuardDistField() {
    if (!this.levelData) return;
    const { width, height, depth } = this.levelData;
    const total = width * height * depth;
    if (!this.guardDistField || this.guardDistField.length !== total) {
      this.guardDistField = new Int16Array(total);
    }
    const dist = this.guardDistField;
    dist.fill(-1);

    const idxOf = (x, y, z) => (y * depth + z) * width + x;
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    const enqueueSeed = (x, y, z) => {
      if (!this._inBounds(x, y, z)) return;
      const id = idxOf(x, y, z);
      if (dist[id] !== -1) return;
      dist[id] = 0;
      queue[tail++] = id;
    };

    const px = THREE.MathUtils.clamp(Math.round(this.player.x), 0, width - 1);
    const py = THREE.MathUtils.clamp(Math.round(this.player.y), 0, height - 1);
    const pz = THREE.MathUtils.clamp(Math.round(this.player.z), 0, depth - 1);
    enqueueSeed(px, py, pz);

    // 플레이어가 공중에 떠 있다면 바로 아래 착지 지점도 멀티-소스 시드로 추가
    let landY = py;
    while (landY > 1 && !this._isGuardSupportedAt(px, landY, pz)) {
      landY -= 1;
    }
    enqueueSeed(px, landY, pz);

    const canTraverseRope = (x, y, z, dx, dz) => {
      const t = this._getRawTile(x, y, z);
      if (t === TILE3D.ROPE_X) return dx !== 0 && dz === 0;
      if (t === TILE3D.ROPE_Z) return dz !== 0 && dx === 0;
      return true;
    };

    while (head < tail) {
      const curId = queue[head++];
      const curDist = dist[curId];
      const vx = curId % width;
      const rem = (curId - vx) / width;
      const vz = rem % depth;
      const vy = (rem - vz) / depth;

      // 1) 위 칸 u = (vx, vy+1, vz)에서 v로 하강/낙하할 수 있는가?
      if (vy + 1 < height) {
        const uy = vy + 1;
        const uId = idxOf(vx, uy, vz);
        if (dist[uId] === -1 && !this._isSolidForMovement(vx, uy, vz, true)) {
          const uSupported = this._isGuardSupportedAt(vx, uy, vz);
          const canDescend =
            !uSupported ||
            this._isClimbableLadder(vx, uy, vz) ||
            this._isClimbableLadder(vx, vy, vz) ||
            this._isRope(vx, uy, vz);
          if (canDescend) {
            dist[uId] = curDist + 1;
            queue[tail++] = uId;
          }
        }
      }

      // 2) 아래 칸 u = (vx, vy-1, vz)에서 v로 사다리 등반할 수 있는가?
      if (vy - 1 >= 0) {
        const uy = vy - 1;
        const uId = idxOf(vx, uy, vz);
        if (
          dist[uId] === -1 &&
          !this._isSolidForMovement(vx, uy, vz, true) &&
          this._isClimbableLadder(vx, uy, vz)
        ) {
          dist[uId] = curDist + 1;
          queue[tail++] = uId;
        }
      }

      // 3) 수평 4방향 u = (vx - dx, vy, vz - dz)에서 v로 걸어갈 수 있는가?
      for (const d of CARDINAL_DIRS) {
        const ux = vx - d.dx;
        const uz = vz - d.dz;
        if (!this._inBounds(ux, vy, uz)) continue;
        const uId = idxOf(ux, vy, uz);
        if (dist[uId] !== -1) continue;
        if (this._isSolidForMovement(ux, vy, uz, true)) continue;
        // 정통 로드러너 함정 유인: 파인 벽돌 구멍 위도 가드 시야에선 건널 수 있는 길로 취급해 구멍에 빠지게 유도!
        const uSupportedForBfs =
          this._isGuardSupportedAt(ux, vy, uz) || this._isDugHole(ux, vy - 1, uz);
        if (!uSupportedForBfs) continue;
        if (this._isRope(ux, vy, uz) && !canTraverseRope(ux, vy, uz, d.dx, d.dz)) continue;
        dist[uId] = curDist + 1;
        queue[tail++] = uId;
      }
    }

    this.guardBfsDirty = false;
    this.guardBfsTimer = GUARD_BFS_INTERVAL;
    this.lastBfsPlayerKey = `${px},${py},${pz}`;
  }

  /** BFS 거리 조회 헬퍼 (도달 불가 시 Infinity 반환) */
  _getGuardBfsDist(x, y, z) {
    if (!this.guardDistField || !this._inBounds(x, y, z)) return Infinity;
    const { width, depth } = this.levelData;
    const d = this.guardDistField[(y * depth + z) * width + x];
    return d >= 0 ? d : Infinity;
  }

  /** 가드가 현재 셀(gx, gy, gz)에서 이동 가능한 합법 3D 출구 목록 계산 */
  _getGuardLegalMoves(gr, gx, gy, gz) {
    const moves = [];
    const onLadder = this._isClimbableLadder(gx, gy, gz);
    const ladderBelow = this._isClimbableLadder(gx, gy - 1, gz);
    const onRope = this._isRope(gx, gy, gz);
    const curTile = this._getRawTile(gx, gy, gz);

    // 1) 수평 4방향 (벽돌·기반암만 차단, 파인 구멍 위는 밟고 진입해 포획 가능!)
    for (const d of CARDINAL_DIRS) {
      if (onRope) {
        if (curTile === TILE3D.ROPE_X && d.dz !== 0) continue;
        if (curTile === TILE3D.ROPE_Z && d.dx !== 0) continue;
      }
      const nx = gx + d.dx;
      const nz = gz + d.dz;
      if (!this._inBounds(nx, gy, nz)) continue;
      if (this._isSolidForMovement(nx, gy, nz)) continue;
      moves.push({ x: nx, y: gy, z: nz, dx: d.dx, dy: 0, dz: d.dz, kind: onRope ? 'ROPE' : 'WALK', dir: d });
    }

    // 2) 사다리 위로 오르기 (Game 01 무정체 사다리 원칙: 최상단 y+1 데크까지 완전 등반)
    if (onLadder && gy + 1 < this.levelData.height && !this._isSolidForMovement(gx, gy + 1, gz)) {
      moves.push({ x: gx, y: gy + 1, z: gz, dx: 0, dy: 1, dz: 0, kind: 'CLIMB_UP', dir: gr.dir });
    }

    // 3) 사다리 아래로 내리기 또는 로프에서 낙하
    if (gy - 1 >= 0 && !this._isSolidForMovement(gx, gy - 1, gz)) {
      if (onLadder || ladderBelow || onRope) {
        moves.push({
          x: gx,
          y: gy - 1,
          z: gz,
          dx: 0,
          dy: -1,
          dz: 0,
          kind: onLadder || ladderBelow ? 'CLIMB_DOWN' : 'DROP',
          dir: gr.dir
        });
      }
    }

    return moves;
  }

  /** 가드가 미획득 금괴 칸을 지나갈 때 확률적으로 금괴 1개 휴대 */
  _tryGuardPickupGold(gr, gx, gy, gz) {
    if (gr.carryingGold || gr.goldPickupCooldown > 0) return;
    for (const g of this.goldItems) {
      if (g.collected || g.carriedBy) continue;
      if (g.x === gx && g.y === gy && g.z === gz) {
        if (Math.random() < 0.55) {
          g.carriedBy = gr;
          g.group.visible = false;
          gr.carryingGold = g;
          gr.goldStepsHeld = 0;
          if (gr.carryGem) gr.carryGem.visible = true;
          this.showBanner('⚠️ 가드가 금괴를 훔쳐 달아납니다! 구멍에 가둬 되찾으세요!');
        } else {
          gr.goldPickupCooldown = 2.0;
        }
        return;
      }
    }
  }

  /** 가드가 들고 있던 금괴를 지정 안전 칸(또는 인접 빈 바닥)에 드롭 (영구 분실 0%) */
  _dropGuardGold(gr, prefX, prefY, prefZ) {
    const g = gr.carryingGold;
    if (!g) return;

    const candidates = [
      { x: prefX, y: prefY, z: prefZ },
      { x: prefX + 1, y: prefY, z: prefZ },
      { x: prefX - 1, y: prefY, z: prefZ },
      { x: prefX, y: prefY, z: prefZ + 1 },
      { x: prefX, y: prefY, z: prefZ - 1 },
      { x: g.originX, y: g.originY, z: g.originZ }
    ];

    let chosen = { x: g.originX, y: g.originY, z: g.originZ };
    for (const c of candidates) {
      if (!this._inBounds(c.x, c.y, c.z)) continue;
      if (this._isSolidForMovement(c.x, c.y, c.z, true)) continue;
      if (this._isDugHole(c.x, c.y, c.z)) continue;
      chosen = c;
      break;
    }

    const pos = this._gridToWorld(chosen.x, chosen.y, chosen.z);
    g.x = chosen.x;
    g.y = chosen.y;
    g.z = chosen.z;
    g.baseY = pos.y;
    g.group.position.copy(pos);
    g.group.visible = true;
    g.carriedBy = null;

    gr.carryingGold = null;
    gr.goldPickupCooldown = 4.5;
    gr.goldStepsHeld = 0;
    if (gr.carryGem) gr.carryGem.visible = false;
    window.GameAudio?.playGuardDropGold?.();
  }

  /** 벽돌 압사 처치 후 피라미드 상층(위층부터 검색)의 안전한 빈 발판 좌표 찾기 */
  _findTopRespawnSpot(gr) {
    const { width, height, depth } = this.levelData;
    const p = this.player;
    const candidates = [];

    for (let y = height - 1; y >= 1; y -= 1) {
      for (let z = 0; z < depth; z += 1) {
        for (let x = 0; x < width; x += 1) {
          if (this._isSolidForMovement(x, y, z, true)) continue;
          if (this._isDugHole(x, y, z)) continue;
          if (!this._isSolidForMovement(x, y - 1, z, true)) continue;
          const distP = Math.hypot(x - p.x, z - p.z) + Math.abs(y - p.y) * 1.5;
          if (distP >= 3.2) {
            candidates.push({ x, y, z });
          }
        }
      }
      if (candidates.length > 0) {
        return candidates[Math.floor(Math.random() * candidates.length)];
      }
    }
    return { x: gr.spawnX, y: gr.spawnY, z: gr.spawnZ };
  }

  /**
   * 3단계: 3D 역방향 BFS 층간 추격 + 구멍 포획/머리 위 건너기/기어오르기/압사 리스폰
   * (1층 빨간 파워 모드 중에는 1층 가드 공포 도주 & 먹기 콤보 완벽 호환!)
   */
  _updateGuards(dt) {
    const p = this.player;
    const isPower = this.powerTimer > 0;

    // 3D 역방향 BFS 주기적 / 이벤트성 갱신
    const curPKey = `${Math.round(p.x)},${Math.round(p.y)},${Math.round(p.z)}`;
    this.guardBfsTimer -= dt;
    if (this.guardBfsDirty || this.guardBfsTimer <= 0 || curPKey !== this.lastBfsPlayerKey) {
      this._rebuildGuardDistField();
    }

    for (const gr of this.guardRecords) {
      if (gr.goldPickupCooldown > 0) {
        gr.goldPickupCooldown = Math.max(0, gr.goldPickupCooldown - dt);
      }

      // 1) 먹힘(1층 파워) 또는 압사(2층+ 벽돌) 후 리스폰 카운트다운
      if (gr.eaten) {
        gr.respawnTimer -= dt;
        if (gr.respawnTimer <= 0) {
          const spot =
            gr.respawnMode === 'TOP'
              ? this._findTopRespawnSpot(gr)
              : { x: gr.spawnX, y: gr.spawnY, z: gr.spawnZ };
          gr.eaten = false;
          gr.state = 'CHASE';
          gr.x = spot.x;
          gr.y = spot.y;
          gr.z = spot.z;
          gr.moveTarget = null;
          gr.trappedHoleKey = null;
          gr.stuckTimer = 0;
          gr.lastProgressX = spot.x;
          gr.lastProgressY = spot.y;
          gr.lastProgressZ = spot.z;
          gr.group.visible = true;
          gr.ring.visible = true;
          const rWorld = this._gridToWorld(gr.x, gr.y, gr.z);
          gr.group.position.copy(rWorld);
          this._placeDropRing(gr.ring, gr.x, gr.y, gr.z);
          this._spawnParticles(rWorld, this.mat.particleGold, 10);
          window.GameAudio?.playGuardRespawn?.();
          this._syncHUD();
        }
        continue;
      }

      const is1FGuard = Math.round(gr.y) === 1;
      const wolfFloorPower = this.wolfModeTimer > 0 && this.currentFloorIndex > 0;
      const guardPowerVuln =
        isPower &&
        ((is1FGuard && this.currentFloorIndex === 0) ||
          (wolfFloorPower && Math.abs(gr.y - p.y) <= 1.8));
      const stageGuardSpeed = Math.max(
        2.0,
        Math.min(4.2, PLAYER_SPEED * (this.levelData?.guardSpeedRatio || 0.72) * 0.78)
      );
      const curGuardSpeed = guardPowerVuln ? Math.min(GUARD_FLEE_SPEED, stageGuardSpeed * 0.85) : stageGuardSpeed;

      const gx = Math.round(gr.x);
      const gy = Math.round(gr.y);
      const gz = Math.round(gr.z);

      // 2) 구멍 포획(TRAPPED) 상태: 구멍 안에서 발버둥 대기 -> 시간 만료 시 기어오르기 시작!
      if (gr.state === 'TRAPPED') {
        const hole = gr.trappedHoleKey ? this.dugHoles.get(gr.trappedHoleKey) : null;
        if (!hole) {
          gr.state = 'CHASE';
          gr.trappedHoleKey = null;
          gr.ring.visible = true;
        } else {
          gr.x = moveTowards(gr.x, hole.x, ALIGN_SPEED * dt);
          gr.y = moveTowards(gr.y, hole.y, ALIGN_SPEED * dt);
          gr.z = moveTowards(gr.z, hole.z, ALIGN_SPEED * dt);
          gr.trapTimer -= dt;
          gr.animTime += dt * 16;

          const gWorld = this._gridToWorld(gr.x, gr.y, gr.z);
          gr.group.position.copy(gWorld);
          gr.group.position.x += Math.sin(gr.animTime * 2.1) * 0.045;
          gr.parts.leftArm.rotation.x = -2.4 + Math.sin(gr.animTime) * 0.35;
          gr.parts.rightArm.rotation.x = -2.4 - Math.sin(gr.animTime) * 0.35;
          gr.parts.leftLeg.rotation.x = 0.25;
          gr.parts.rightLeg.rotation.x = -0.25;
          gr.ring.visible = false;

          if (gr.trapTimer <= 0) {
            gr.state = 'CLIMB_OUT';
            gr.climbOutStage = 0;
            const exitY = hole.y + 1;
            const exitChoices = CARDINAL_DIRS.filter((d) => {
              const ex = hole.x + d.dx;
              const ez = hole.z + d.dz;
              return this._inBounds(ex, exitY, ez) && !this._isSolidForMovement(ex, exitY, ez);
            });
            exitChoices.sort((a, b) => {
              const da = Math.hypot(hole.x + a.dx - p.x, hole.z + a.dz - p.z);
              const db = Math.hypot(hole.x + b.dx - p.x, hole.z + b.dz - p.z);
              return da - db;
            });
            const exitDir = exitChoices[0] || gr.dir;
            gr.dir = exitDir;
            gr.climbOutTarget = {
              holeX: hole.x,
              holeY: hole.y,
              holeZ: hole.z,
              exitX: hole.x + exitDir.dx,
              exitY,
              exitZ: hole.z + exitDir.dz
            };
            gr.trappedHoleKey = null;
            gr.ring.visible = true;
          }
          // 구멍에 갇힌 가드는 플레이어가 머리 위를 안전하게 밟고 지나갈 수 있으므로 접촉 즉사 면제!
          continue;
        }
      }

      // 3) 구멍 기어오르기(CLIMB_OUT) 상태: 수직 상승 -> 옆 안전 칸으로 빠져나오기
      if (gr.state === 'CLIMB_OUT' && gr.climbOutTarget) {
        const ct = gr.climbOutTarget;
        if (gr.climbOutStage === 0) {
          gr.x = moveTowards(gr.x, ct.holeX, ALIGN_SPEED * dt);
          gr.z = moveTowards(gr.z, ct.holeZ, ALIGN_SPEED * dt);
          gr.y = moveTowards(gr.y, ct.exitY, GUARD_CLIMB_OUT_SPEED * dt);
          if (Math.abs(gr.y - ct.exitY) < 0.02) {
            gr.y = ct.exitY;
            gr.climbOutStage = 1;
          }
        } else {
          gr.y = ct.exitY;
          gr.x = moveTowards(gr.x, ct.exitX, GUARD_CLIMB_OUT_SPEED * dt);
          gr.z = moveTowards(gr.z, ct.exitZ, GUARD_CLIMB_OUT_SPEED * dt);
          if (Math.hypot(gr.x - ct.exitX, gr.z - ct.exitZ) < 0.04) {
            gr.x = ct.exitX;
            gr.z = ct.exitZ;
            gr.state = 'CHASE';
            gr.climbOutTarget = null;
            gr.moveTarget = null;
            gr.stuckTimer = 0;
          }
        }
      } else {
        // 4) 파인 구멍(dugHoles) 진입 시 즉시 포획(TRAPPED) 판정!
        const curHoleKey = voxelKey(gx, gy, gz);
        if (
          this.dugHoles.has(curHoleKey) &&
          !this._hasTrappedGuardAt(gx, gy, gz, gr) &&
          Math.abs(gr.x - gx) < 0.36 &&
          Math.abs(gr.z - gz) < 0.36 &&
          Math.abs(gr.y - gy) < 0.42
        ) {
          gr.state = 'TRAPPED';
          gr.trappedHoleKey = curHoleKey;
          gr.trapTimer = GUARD_TRAP_TIME;
          gr.x = gx;
          gr.y = gy;
          gr.z = gz;
          gr.moveTarget = null;
          gr.ring.visible = false;
          if (gr.carryingGold) {
            this._dropGuardGold(gr, gx, gy + 1, gz);
          }
          window.GameAudio?.playTrap?.();
          this.guardBfsDirty = true;
          this.showBanner('🕳️ 가드를 벽돌 구멍에 가두었습니다! 머리 위를 밟고 건너거나 압사를 노리세요!');
          continue;
        }

        // 5) 중력 낙하(FALL) 판정: 발밑이 비어 있고 사다리/로프도 없으면 수직 낙하!
        const isSupported = this._isGuardSupportedAt(gx, gy, gz, gr);
        const alignedY = Math.abs(gr.y - gy) < 0.08;
        if (!isSupported && (!alignedY || !this._isGuardSupportedAt(gx, Math.floor(gr.y), gz, gr))) {
          gr.state = 'FALL';
          gr.moveTarget = null;
          gr.x = moveTowards(gr.x, gx, ALIGN_SPEED * dt);
          gr.z = moveTowards(gr.z, gz, ALIGN_SPEED * dt);
          const nextY = gr.y - GUARD_FALL_SPEED * dt;
          const belowY = Math.floor(nextY - 0.001);
          const hitFloor =
            this._isSolidForMovement(gx, belowY, gz, true) ||
            this._hasTrappedGuardAt(gx, belowY, gz, gr);
          if (hitFloor) {
            gr.y = Math.max(nextY, belowY + 1);
            gr.state = 'CHASE';
          } else {
            gr.y = Math.max(1, nextY);
          }
        } else {
          gr.state = 'CHASE';

          // 6) Game 01 무정체 3원칙: 0.65초 스턱 감지 시 격자 정렬 + 경로 강제 재탐색
          const movedDist = Math.hypot(
            gr.x - gr.lastProgressX,
            gr.y - gr.lastProgressY,
            gr.z - gr.lastProgressZ
          );
          if (movedDist > 0.08) {
            gr.stuckTimer = 0;
            gr.lastProgressX = gr.x;
            gr.lastProgressY = gr.y;
            gr.lastProgressZ = gr.z;
          } else {
            gr.stuckTimer += dt;
            if (gr.stuckTimer >= GUARD_STUCK_TIMEOUT) {
              gr.x = gx;
              gr.y = gy;
              gr.z = gz;
              gr.moveTarget = null;
              gr.stuckTimer = 0;
            }
          }

          // 7) 목표 셀 도착 시 다음 합법 3D 이동 타겟 선택 (1층 파워 도주 vs 3D BFS 최단 추격)
          const needNewTarget =
            !gr.moveTarget ||
            (Math.abs(gr.x - gr.moveTarget.x) < 0.04 &&
              Math.abs(gr.y - gr.moveTarget.y) < 0.04 &&
              Math.abs(gr.z - gr.moveTarget.z) < 0.04);

          if (needNewTarget) {
            if (gr.moveTarget) {
              gr.x = gr.moveTarget.x;
              gr.y = gr.moveTarget.y;
              gr.z = gr.moveTarget.z;
              if (gr.carryingGold) {
                gr.goldStepsHeld += 1;
                if (
                  gr.goldStepsHeld >= 6 &&
                  Math.random() < 0.25 &&
                  this._isSolidForMovement(gr.x, gr.y - 1, gr.z, true)
                ) {
                  this._dropGuardGold(gr, gr.x, gr.y, gr.z);
                }
              } else if (!guardPowerVuln) {
                this._tryGuardPickupGold(gr, gr.x, gr.y, gr.z);
              }
            }

            const cx = Math.round(gr.x);
            const cy = Math.round(gr.y);
            const cz = Math.round(gr.z);
            const legalMoves = this._getGuardLegalMoves(gr, cx, cy, cz);

            if (legalMoves.length > 0) {
              let chosen = null;

              if (guardPowerVuln) {
                const fleeMoves = legalMoves.filter(
                  (m) =>
                    m.dy === 0 &&
                    (this._isSolidForMovement(m.x, m.y - 1, m.z) ||
                      this._isClimbableLadder(m.x, m.y, m.z))
                );
                const pool = fleeMoves.length > 0 ? fleeMoves : legalMoves;
                pool.sort((a, b) => {
                  const da = Math.hypot(a.x - p.x, a.z - p.z);
                  const db = Math.hypot(b.x - p.x, b.z - p.z);
                  return db - da;
                });
                chosen = pool[0];
              } else {
                let bestScore = Infinity;
                const bestMoves = [];
                for (const m of legalMoves) {
                  const bfsD = this._getGuardBfsDist(m.x, m.y, m.z);
                  const isSameDir = m.dx === gr.dir.dx && m.dz === gr.dir.dz && m.dy === 0;
                  const euclidTie =
                    Math.hypot(m.x - p.x, m.z - p.z) * 0.01 + Math.abs(m.y - p.y) * 0.02;
                  const score = bfsD + euclidTie - (isSameDir ? 0.15 : 0);
                  if (score < bestScore - 0.001) {
                    bestScore = score;
                    bestMoves.length = 0;
                    bestMoves.push(m);
                  } else if (Math.abs(score - bestScore) <= 0.001) {
                    bestMoves.push(m);
                  }
                }
                chosen = bestMoves[Math.floor(Math.random() * bestMoves.length)] || legalMoves[0];
              }

              gr.moveTarget = chosen;
              if (chosen.dx !== 0 || chosen.dz !== 0) {
                gr.dir = chosen.dir;
              }
            } else {
              gr.moveTarget = null;
            }
          }

          // 8) 확정된 목표 셀(moveTarget)을 향해 3축 정렬 조향 이동
          if (gr.moveTarget) {
            const mt = gr.moveTarget;
            if (mt.dy !== 0) {
              gr.x = moveTowards(gr.x, mt.x, ALIGN_SPEED * dt);
              gr.z = moveTowards(gr.z, mt.z, ALIGN_SPEED * dt);
              const vSpeed = mt.kind === 'DROP' ? GUARD_FALL_SPEED : GUARD_CLIMB_SPEED;
              gr.y = moveTowards(gr.y, mt.y, vSpeed * dt);
            } else {
              gr.y = moveTowards(gr.y, mt.y, ALIGN_SPEED * dt);
              if (mt.dx !== 0) {
                gr.z = moveTowards(gr.z, mt.z, ALIGN_SPEED * dt);
                gr.x = moveTowards(gr.x, mt.x, curGuardSpeed * dt);
              } else if (mt.dz !== 0) {
                gr.x = moveTowards(gr.x, mt.x, ALIGN_SPEED * dt);
                gr.z = moveTowards(gr.z, mt.z, curGuardSpeed * dt);
              }
            }
          }
        }
      }

      // 9) 가드 3D 메시 위치·시선·관절 애니메이션 & 머리 위 금괴 회전 & 드롭 링 갱신
      gr.animTime += dt * (guardPowerVuln ? 12 : 9.0);
      const gWorld = this._gridToWorld(gr.x, gr.y, gr.z);
      gr.group.position.copy(gWorld);
      gr.group.rotation.y = Math.atan2(gr.dir.dx, gr.dir.dz);
      const swing = Math.sin(gr.animTime) * 0.65;
      if (gr.state === 'CLIMB_OUT' || (gr.moveTarget && gr.moveTarget.dy !== 0)) {
        gr.parts.leftArm.rotation.x = -2.1 + swing * 0.8;
        gr.parts.rightArm.rotation.x = -2.1 - swing * 0.8;
        gr.parts.leftLeg.rotation.x = swing * 0.7;
        gr.parts.rightLeg.rotation.x = -swing * 0.7;
      } else {
        gr.parts.leftArm.rotation.x = swing;
        gr.parts.rightArm.rotation.x = -swing;
        gr.parts.leftLeg.rotation.x = -swing;
        gr.parts.rightLeg.rotation.x = swing;
      }
      if (gr.carryGem && gr.carryGem.visible) {
        gr.carryGem.rotation.y += dt * 3.0;
      }
      gr.ring.visible = true;
      this._placeDropRing(gr.ring, gr.x, gr.y, gr.z);

      // 10) 플레이어와 접촉 판정! (1층 파워 모드에서만 먹기 처치, 2층+는 정통 로드러너!)
      const hitDist = Math.hypot(p.x - gr.x, p.y - gr.y, p.z - gr.z);
      if (hitDist < 0.72) {
        if (guardPowerVuln) {
          if (gr.carryingGold) {
            this._dropGuardGold(gr, Math.round(gr.x), Math.round(gr.y), Math.round(gr.z));
          }
          gr.eaten = true;
          gr.state = 'RESPAWN';
          gr.respawnMode = 'SPAWN';
          gr.respawnTimer = GUARD_RESPAWN_TIME;
          gr.moveTarget = null;
          gr.group.visible = false;
          gr.ring.visible = false;

          this.powerCombo += 1;
          this.eatenGuardsCount += 1;
          const bonus = 200 * Math.pow(2, Math.min(3, this.powerCombo - 1));
          this.score += bonus;

          this._spawnParticles(gWorld, this.mat.particlePowerRed, 9);
          this._spawnParticles(gWorld, this.mat.particlePowerBlue, 9);
          this._spawnFloatingText(gWorld, `+${bonus} 🔥`, '#fde047');
          this._triggerShake(0.16);
          window.GameAudio?.playPowerEat?.(this.powerCombo);
          this._syncHUD();
          const floorNumTag = this.currentFloorIndex + 1;
          this.showBanner(`💥 ${floorNumTag}층 가드 처치! (+${bonus}점 · ${this.powerCombo} COMBO!)`);
        } else {
          const msg =
            this.currentFloorIndex === 0
              ? '가드에게 붙잡혔습니다! 1층 금괴를 먹어 빨간 파워 모드로 반격하세요!'
              : '가드에게 붙잡혔습니다! 2층 이상에서는 방향키 2연타 땅 파기 함정 또는 🔫 울펜 3D 모드로 반격해 보세요!';
          this._handlePlayerDeath(msg);
          return;
        }
      }
    }
  }

  /** 모든 금괴 수집 시 옥상 탈출 광선 사다리(S) 활성화 */
  _activateEscapeLadders() {
    this.escapeActive = true;
    for (const entry of this.escapeEntries) {
      for (const rung of entry.rungs) {
        rung.material = this.mat.escapeRungActive;
      }
      if (entry.beam) {
        entry.beam.visible = true;
      }
    }
    window.GameAudio?.playEscapeOpen?.();
    this.showBanner('✨ 모든 금괴 획득! 옥상의 황금 탈출 사다리를 타고 올라가 탈출하세요!');
  }

  /**
   * 2·3층 바닥 벽돌에 숨겨진 히든 박스(인베이더/갤럭시) 3D 오브젝트 생성
   * - 파기 전: 벽돌 윗면에 은은하게 맥동하는 보라/핑크 시크릿 힌트 링만 표시
   * - 땅 파기 후: 벽돌 바로 위 공간(y+1)에 안전하게 회전 '?' 워프 박스 스폰
   */
  _createHiddenBoxes() {
    const specs = this.levelData?.hiddenBoxes || [];
    for (const spec of specs) {
      const brickRec = this.brickMap.get(voxelKey(spec.x, spec.y, spec.z));
      if (!brickRec) continue;

      const isGalaga = spec.gameType === 'GALAGA';
      const digDepth = spec.digDepth || 1;
      const surfaceY = spec.surfaceY ?? spec.y;
      const surfaceRec = this.brickMap.get(voxelKey(spec.x, surfaceY, spec.z)) || brickRec;

      // 1) 파기 전 표층 벽돌 윗면의 은은한 시크릿 반짝임 링 (2~3겹 심층 박스는 표층에 표시!)
      const hintRing = new THREE.Mesh(
        this.geo.hiddenHintRing,
        isGalaga ? this.hiddenAssets.matHintGalaga : this.hiddenAssets.matHintInvaders
      );
      hintRing.position.copy(surfaceRec.worldPos);
      hintRing.position.y += 0.505;
      this.worldGroup.add(hintRing);

      // 1B) 2~3단 심층 히든 박스 전용 깊이 안내 마커 (▼2 / ▼3)
      let depthSprite = null;
      if (digDepth >= 2) {
        const dTex = digDepth >= 3 ? this.keyBadgeTextures.DEEP_3 : this.keyBadgeTextures.DEEP_2;
        const dMat = new THREE.SpriteMaterial({
          map: dTex,
          transparent: true,
          opacity: 0.92,
          depthTest: false,
          depthWrite: false
        });
        depthSprite = new THREE.Sprite(dMat);
        depthSprite.position.copy(surfaceRec.worldPos);
        depthSprite.position.y += 0.88;
        depthSprite.scale.set(0.46, 0.46, 1);
        depthSprite.renderOrder = 11;
        this.worldGroup.add(depthSprite);
      }

      // 2) 파낸 뒤 바로 위 칸(y + 1)에 떠오르는 '?' 히든 박스
      const spawnPos = this._gridToWorld(spec.x, spec.y + 1, spec.z);
      const boxGroup = new THREE.Group();
      boxGroup.position.copy(spawnPos);
      boxGroup.visible = false;

      const cube = new THREE.Mesh(
        this.geo.hiddenBox,
        isGalaga ? this.hiddenAssets.matGalaga : this.hiddenAssets.matInvaders
      );
      cube.castShadow = true;
      boxGroup.add(cube);

      const halo = new THREE.Mesh(
        this.geo.hiddenHalo,
        isGalaga ? this.hiddenAssets.matHaloGalaga : this.hiddenAssets.matHaloInvaders
      );
      halo.rotation.x = Math.PI / 2;
      boxGroup.add(halo);

      this.worldGroup.add(boxGroup);

      this.hiddenBoxes.push({
        ...spec,
        digDepth,
        surfaceY,
        hintRing,
        depthSprite,
        boxGroup,
        cube,
        halo,
        baseY: spawnPos.y,
        phase: (spec.x + spec.z) * 0.9,
        revealed: false,
        consumed: false
      });
    }
  }

  /** 특정 벽돌(tx, ty, tz) 굴착 시 숨겨진 히든 박스를 바로 위 공간(ty + 1)에 출현 */
  _revealHiddenBoxAt(tx, ty, tz) {
    for (const hb of this.hiddenBoxes) {
      if (hb.revealed || hb.consumed) continue;
      if (hb.x === tx && hb.y === ty && hb.z === tz) {
        hb.revealed = true;
        hb.hintRing.visible = false;
        if (hb.depthSprite) hb.depthSprite.visible = false;
        hb.boxGroup.visible = true;
        this._spawnParticles(hb.boxGroup.position, this.mat.particleGold, 16);
        this._spawnFloatingText(
          hb.boxGroup.position,
          hb.digDepth >= 2 ? `🎁 DEEP ${hb.digDepth}단!` : '🎁 HIDDEN!',
          '#e879f9'
        );
        this._triggerShake(0.15);
        window.GameAudio?.playHiddenReveal?.();
        const gameLabel = hb.gameType === 'GALAGA' ? '🚀 갤럭시(갤러그)' : '👾 스페이스 인베이더';
        const depthTag = hb.digDepth >= 2 ? ` [심층 ${hb.digDepth}단 발굴!]` : '';
        this.showBanner(
          `🎁 히든 박스 발견!${depthTag} 박스를 먹으면 [${gameLabel}] 워프 챌린지가 시작됩니다!`
        );
      }
    }
  }

  /** 진행 중인 모든 이동·터치·1인칭·방향키 스텝 입력 초기화 */
  _clearAllMovementInputs() {
    for (const k of Object.keys(this.keys)) this.keys[k] = false;
    for (const k of Object.keys(this.touchKeys)) this.touchKeys[k] = false;
    for (const k of Object.keys(this.arrowHeld)) this.arrowHeld[k] = false;
    this.fpsHeldKeys.clear();
    this.pendingFpsTurn = null;
    this.digQueuedMode = null;
    this.stepMove = null;
    this.climbStep = null;
    this.lastDirTap = { dir: null, time: 0 };
  }

  /** 발견된 히든 박스 획득 감지 -> 인베이더 / 갤럭시 미니게임 진입 */
  _checkHiddenBoxCollection() {
    for (const hb of this.hiddenBoxes) {
      if (!hb.revealed || hb.consumed) continue;
      const dx = this.player.x - hb.x;
      const dy = this.player.y - (hb.y + 1);
      const dz = this.player.z - hb.z;
      if (Math.hypot(dx, dz) <= 0.56 && Math.abs(dy) <= 0.65) {
        hb.consumed = true;
        hb.boxGroup.visible = false;
        this._clearAllMovementInputs();
        this.mode = 'MINIGAME';
        playRetroSfx('warp');

        this.arcade.start({
          type: hb.gameType,
          stageNum: this.currentStageNum,
          warpLabel: hb.warpTarget.label,
          onWin: (res) => {
            const totalGain = (res?.score || 0) + (res?.bonus || 400);
            this._warpPlayerToTarget(hb.warpTarget, totalGain);
          },
          onLose: () => {
            this.mode = 'PLAYING';
            this.accumulator = 0;
            this._clearAllMovementInputs();
            this.showBanner('원래 위치로 안전 복귀했습니다! (3D 목숨 차감 없음)');
          },
          onAbort: () => {
            this.mode = 'PLAYING';
            this.accumulator = 0;
            this._clearAllMovementInputs();
            this.showBanner('미니게임을 종료하고 3D 월드로 돌아왔습니다.');
          }
        });
        return;
      }
    }
  }

  /** 공간이동(워프) 3D 빛기둥 VFX 생성 */
  _spawnWarpBeamVfx(worldPos) {
    const beam = new THREE.Mesh(this.geo.warpBeam, this.hiddenAssets.matWarpBeam.clone());
    beam.position.set(worldPos.x, worldPos.y + 2.2, worldPos.z);
    this.worldGroup.add(beam);
    this.warpBeams.push({ mesh: beam, life: 0.95, maxLife: 0.95 });
  }

  /** 인베이더/갤럭시 클리어 시 지정된 위층 안전 좌표로 플레이어 공간이동(워프) */
  _warpPlayerToTarget(target, bonusPoints) {
    const fromPos = this._gridToWorld(this.player.x, this.player.y, this.player.z);
    this._spawnWarpBeamVfx(fromPos);
    this._spawnParticles(fromPos, this.mat.particleGold, 16);

    this.score += bonusPoints;
    this.powerTimer = 0; // 2층 이상 공간이동 시 1층 파워 모드 안전 종료
    this.powerCombo = 0;

    this.player.x = target.x;
    this.player.y = target.y;
    this.player.z = target.z;
    this.player.state = 'IDLE';
    this.player.wasFalling = false;
    this.player.digTimer = 0;
    this.player.dropThroughTimer = 0;

    const destPos = this._gridToWorld(target.x, target.y, target.z);
    if (this.playerRig) {
      this.playerRig.root.position.copy(destPos);
    }
    if (this.playerDropRing) {
      this._placeDropRing(this.playerDropRing, target.x, target.y, target.z);
    }
    this._spawnWarpBeamVfx(destPos);
    this._spawnParticles(destPos, this.mat.particleGold, 22);
    this._spawnFloatingText(destPos, `🚀 WARP +${bonusPoints}`, '#38bdf8');
    this._triggerShake(0.16);

    this._syncFloorProfileFromY(true);
    this._clearAllMovementInputs();
    this.accumulator = 0;
    this.mode = 'PLAYING';
    this._syncHUD();
    window.GameAudio?.playWarpJump?.();
    this.showBanner(`✨ 공간이동 성공! [${target.label}]에 도착했습니다! (+${bonusPoints}점)`);
  }

  /** 탈출 사다리(S) 최상단 도달 -> 테트리스 최종 관문 실행 -> 통과 시 다음 판 이동 */
  _checkEscapeClear() {
    if (!this.escapeActive || this.mode !== 'PLAYING') return;
    const gx = Math.round(this.player.x);
    const gz = Math.round(this.player.z);
    const topTile = this._getRawTile(gx, this.levelData.height - 1, gz);

    if (
      topTile === TILE3D.ESCAPE_LADDER &&
      this.player.y >= this.levelData.height - 0.25
    ) {
      this._clearAllMovementInputs();
      this.mode = 'MINIGAME';

      this.arcade.start({
        type: 'TETRIS',
        stageNum: this.currentStageNum,
        targetLines: this.levelData.tetrisTargetLines || 2,
        onWin: (res) => this._completeStageClear(res),
        onLose: () => this._returnFromFailedTetris(),
        onAbort: () => this._returnFromFailedTetris()
      });
    }
  }

  /** 테트리스 관문 실패/중단 시 최상층 사다리 한 칸 아래로 안전 복귀 (언제든 재도전 가능) */
  _returnFromFailedTetris() {
    this.player.y = Math.max(1, this.levelData.height - 1.25);
    this.player.state = 'CLIMB';
    this._clearAllMovementInputs();
    this.accumulator = 0;
    this.mode = 'PLAYING';
    this.showBanner('최상층 사다리로 복귀했습니다! 다시 꼭대기로 올라가 테트리스 관문에 재도전하세요.');
  }

  /**
   * 레트로 미니게임(인베이더 / 갤럭시 / 테트리스) 단독 미리보기(연습 모드) 실행
   * - 현재 3D 진행 상태(mode)를 보존한 뒤 미니게임이 끝나면 안전하게 원래 화면으로 복귀합니다.
   */
  launchMinigamePreview(gameType) {
    const validTypes = ['INVADERS', 'GALAGA', 'TETRIS'];
    if (!validTypes.includes(gameType)) return;
    if (this.mode === 'MINIGAME') return;

    const prevMode = this.mode;
    const labelMap = {
      INVADERS: '👾 스페이스 인베이더',
      GALAGA: '🚀 갤럭시(갤러그)',
      TETRIS: '🧱 테트리스 관문'
    };

    this._clearAllMovementInputs();
    this.mode = 'MINIGAME';

    const restore = (msg) => {
      this.mode = prevMode;
      this.accumulator = 0;
      this._clearAllMovementInputs();
      this.showBanner(msg);
    };

    this.arcade.start({
      type: gameType,
      stageNum: this.currentStageNum,
      targetLines: this.levelData?.tetrisTargetLines || 2,
      warpLabel: '미리보기 완료 (3D 복귀)',
      onWin: () => restore(`✨ ${labelMap[gameType]} 미리보기 클리어! 원래 3D 화면으로 복귀했습니다.`),
      onLose: () => restore(`${labelMap[gameType]} 미리보기를 마치고 3D 화면으로 복귀했습니다.`),
      onAbort: () => restore(`${labelMap[gameType]} 미리보기를 닫고 3D 화면으로 복귀했습니다.`)
    });
  }

  /** 테트리스 최종 관문 통과 후 실제 스테이지 클리어 처리 + GameStorage 영구 저장 */
  _completeStageClear(tetrisResult) {
    this.mode = 'CLEAR';
    const clearBonus = 500 + (tetrisResult?.score || 0) + (tetrisResult?.bonus || 0);
    this.score += clearBonus;

    // 공용 GameStorage에 클리어 스테이지·최고 점수·다음 이어하기 스테이지 영구 기록
    if (window.GameStorage?.recordStageClear) {
      this.progress = window.GameStorage.recordStageClear(
        GAME_ID_3D,
        this.currentStageNum,
        this.score,
        TOTAL_IMPLEMENTED_STAGES_3D
      );
      this.highScore = Math.max(this.highScore, this.progress.highScore || 0);
    } else if (this.score > this.highScore) {
      this.highScore = this.score;
    }

    window.GameAudio?.playStageClear?.();
    this._syncHUD();
    this._renderStageModalList();

    const stageTag = String(this.currentStageNum).padStart(2, '0');
    const hasNext = this.currentStageNum < TOTAL_IMPLEMENTED_STAGES_3D;
    this._showOverlay({
      badge: `CUBE ${stageTag} CLEAR`,
      title: '테트리스 관문 돌파 & 큐브 탈출 성공!',
      desc: hasNext
        ? `테트리스 관문 포함 +${clearBonus}점 획득! 누적 클리어 ${this.progress.clearedCount}/${TOTAL_IMPLEMENTED_STAGES_3D} · 총점 ${String(this.score).padStart(6, '0')}점으로 다음 판에 도전하세요.`
        : `전설 달성! 100단계 3D 피라미드 큐브와 테트리스 최종 관문을 모두 정복했습니다! 최종 총점 ${String(this.score).padStart(6, '0')}점`,
      primaryLabel: hasNext ? `다음 판 (CUBE ${String(this.currentStageNum + 1).padStart(2, '0')}) ▶` : 'CUBE 01부터 다시 플레이',
      onPrimary: () => {
        this.themeOverrideIndex = null;
        this.loadStage(hasNext ? this.currentStageNum + 1 : 1);
      },
      secondaryLabel: '스테이지 선택 (100단계)',
      onSecondary: () => {
        this._hideOverlay();
        this._openStageDialog();
      }
    });
  }

  /** 플레이어 압사/실패 처리 */
  _handlePlayerDeath(reason) {
    this.player.state = 'DEAD';
    this.lives = Math.max(0, this.lives - 1);
    this._recordHighScoreIfNeeded();
    window.GameAudio?.playFail?.();
    this._syncHUD();

    if (this.lives <= 0) {
      this.mode = 'GAME_OVER';
      this._showOverlay({
        badge: 'GAME OVER',
        title: '생명을 모두 소진했습니다',
        desc: `${reason} 최종 점수 ${String(this.score).padStart(6, '0')}점 (최고 기록 ${String(this.highScore).padStart(6, '0')}점)`,
        primaryLabel: '새 게임 시작 (생명 5)',
        onPrimary: () => this.loadStage(this.currentStageNum, { resetLives: true }),
        secondaryLabel: '스테이지 선택',
        onSecondary: () => {
          this._hideOverlay();
          this._openStageDialog();
        }
      });
    } else {
      this.mode = 'DEAD';
      this._showOverlay({
        badge: 'CRUSHED',
        title: '작전 실패!',
        desc: `${reason} (남은 생명: × ${this.lives})`,
        primaryLabel: '현재 큐브 재도전 (↻)',
        onPrimary: () => this.loadStage(this.currentStageNum),
        secondaryLabel: '스테이지 선택',
        onSecondary: () => {
          this._hideOverlay();
          this._openStageDialog();
        }
      });
    }
  }

  togglePause() {
    if (this.mode === 'PLAYING') {
      this.mode = 'PAUSED';
      this._clearAllMovementInputs();
      this._syncHUD();
      this._showOverlay({
        badge: 'PAUSED',
        title: '일시정지',
        desc: '1층: ↑/↓ 전진·후진 · ←/→ 제자리 90° 회전 | 2층+: WASD 이동 · ↑/↓ 사다리 · ←/→·Space 땅 파기 · Q/E 회전',
        primaryLabel: '계속 플레이 (P)',
        onPrimary: () => this.togglePause(),
        secondaryLabel: '현재 큐브 재시작',
        onSecondary: () => this.loadStage(this.currentStageNum)
      });
    } else if (this.mode === 'PAUSED') {
      this.mode = 'PLAYING';
      this._hideOverlay();
      this._syncHUD();
    }
  }

  _showOverlay({ badge, title, desc, primaryLabel, onPrimary, secondaryLabel, onSecondary }) {
    if (!this.overlay) return;
    this.overlayBadge.textContent = badge;
    this.overlayTitle.textContent = title;
    this.overlayDesc.textContent = desc;
    this.overlayPrimaryBtn.textContent = primaryLabel;
    this.overlaySecondaryBtn.textContent = secondaryLabel;

    this._overlayPrimaryAction = onPrimary;
    this._overlaySecondaryAction = onSecondary;
    this.overlay.hidden = false;
  }

  _hideOverlay() {
    if (this.overlay) this.overlay.hidden = true;
  }

  /* ==========================================================================
   * 7. 지형 정찰(Preview), 스마트 자동 오빗 회전, 부감 전환, Auto-Cutaway
   * ========================================================================== */

  _setPreviewBarVisible(visible) {
    if (this.previewBar) {
      this.previewBar.hidden = !visible;
    }
  }

  _updatePreviewUI() {
    if (this.previewCountdownEl) {
      this.previewCountdownEl.textContent = `${Math.max(1, Math.ceil(this.previewTimer))}초`;
    }
  }

  /** 지형 파악(정찰) 시간을 +5초 연장합니다. */
  extendPreviewTime(extraSeconds = 5) {
    if (this.mode !== 'PREVIEW') return;
    this.previewTimer = Math.min(30, this.previewTimer + extraSeconds);
    this._updatePreviewUI();
    window.GameAudio?.playClick?.();
    this.showBanner(`🔍 지형 파악 시간 +${extraSeconds}초 연장 (남은 시간: ${Math.ceil(this.previewTimer)}초)`);
  }

  /** 지형 정찰을 마치고 현재 층(1층 0° 완전 1인칭)으로 다이빙하며 게임을 시작합니다. */
  startPlayingFromPreview() {
    if (this.mode !== 'PREVIEW') return;
    this.mode = 'PLAYING';
    this.previewTimer = 0;
    this._setPreviewBarVisible(false);

    // 현재 층(1층: 0° 완전 1인칭 미로) 프로필로 즉시 전환하며 부드럽게 줌인
    this._syncFloorProfileFromY(true);
    window.GameAudio?.playCameraSwitch?.();
    this._syncHUD();
    this._syncFloorModeUI();
    this.showBanner('🚀 1층 1인칭 미로 진입! ↑/↓(W/S) 전진·후진 · ←/→(A/D) 제자리 좌·우 90° 회전');
  }

  /** 현재 층의 카메라 프로필 객체 반환 */
  _getCurrentFloorProfile() {
    if (!this.levelData || !this.levelData.floorProfiles) return null;
    const idx = Math.max(0, Math.min(this.levelData.floorProfiles.length - 1, this.currentFloorIndex));
    return this.levelData.floorProfiles[idx];
  }

  /** 현재 맵 크기와 선택된 피치 각도(15°/30°/45°/60°)에 어울리는 최적 카메라 거리 계산 */
  _computeCameraDistanceForPitch(pitchDeg) {
    const mapSpan = Math.max(this.levelData?.width || 17, this.levelData?.depth || 17);
    const sizeScale = Math.max(0.76, Math.min(1.75, mapSpan / 17));
    const baseDist =
      pitchDeg <= 18 ? 11.4 : pitchDeg <= 34 ? 13.6 : pitchDeg <= 50 ? 15.6 : 17.6;
    return Number((baseDist * sizeScale).toFixed(2));
  }

  /**
   * 플레이어 높이(y)에 따라 층(1F → 2F → 3F → 4F)과 카메라 시점을 자동 전환
   * - v4.0 다층 벽돌(1~3겹) 대응: 각 층의 activeY와 slabBottomY를 기준으로 판정하여
   *   2층 바닥 2~3겹을 파고 내려가 심층 굴착하는 도중에 1인칭으로 급전환되는 현상을 방지합니다!
   */
  _syncFloorProfileFromY(forceApply = false) {
    if (!this.levelData || !this.levelData.floorProfiles) return;
    if (this.mode === 'PREVIEW') return;

    const profiles = this.levelData.floorProfiles;
    const maxIdx = profiles.length - 1;
    let nextIdx = this.currentFloorIndex;

    if (forceApply) {
      if (this.player.y <= 1.25) {
        nextIdx = 0;
      } else {
        nextIdx = 0;
        for (let i = 1; i <= maxIdx; i += 1) {
          const slabBottom = profiles[i].slabBottomY ?? (profiles[i].activeY - 1);
          if (this.player.y >= slabBottom - 0.1) {
            nextIdx = i;
          }
        }
      }
    } else {
      // 위로 상승 체크: 다음 층 통로 높이(activeY) 근처에 도달하면 위층으로 전환
      while (nextIdx < maxIdx) {
        const upBoundary = profiles[nextIdx + 1].activeY - 0.35;
        if (this.player.y >= upBoundary) {
          nextIdx += 1;
        } else {
          break;
        }
      }
      // 아래로 하강 체크: 2층 -> 1층은 실제로 1층 바닥(y <= 1.22)에 닿았을 때만 1인칭 전환!
      while (nextIdx > 0) {
        const downBoundary =
          nextIdx === 1 ? 1.22 : profiles[nextIdx - 1].activeY + 0.15;
        if (this.player.y <= downBoundary) {
          nextIdx -= 1;
        } else {
          break;
        }
      }
    }

    if (!forceApply && nextIdx === this.currentFloorIndex) return;

    const prevIdx = this.currentFloorIndex;
    this.currentFloorIndex = nextIdx;
    const profile = profiles[nextIdx];
    this.highAngleOverride = false;
    this.latchedScreenDir = null;
    this.latchedWorldDir = null;
    this.fpsHeldKeys.clear();
    this.pendingFpsTurn = null;
    for (const k of Object.keys(this.arrowHeld)) this.arrowHeld[k] = false;
    this.stepMove = null;
    this.climbStep = null;

    if (profile.isFps) {
      // 1층: 0° 완전 1인칭 울펜슈타인 미로 모드 진입 (2~4층 특수 울펜 타이머 정리)
      this.wolfModeTimer = 0;
      this.isFirstPerson = true;
      this._syncFpsYawFromFacing();
      this.targetFov = 64;
      if (!forceApply && prevIdx > 0) {
        window.GameAudio?.playCameraSwitch?.();
        this.showBanner('🧭 1층 미로 진입 — 0° 완전 1인칭 시점 전환');
      }
    } else if (this.wolfModeTimer > 0) {
      // 2~4층 울펜 3D 특수 모드 발동 중 층 이동 시 1인칭 시점 유지!
      this.isFirstPerson = true;
      if (!forceApply && nextIdx > prevIdx) {
        window.GameAudio?.playFloorUp?.();
        this.showBanner(`🔫 ${profile.floorNumber}층 울펜 3D 돌파 중! (잔여 ${this.wolfModeTimer.toFixed(1)}s)`);
      }
    } else {
      // 2층 이상: 15°/30°/45°/60° 정통 3D 로드러너 피라미드 모드 (1층 파워 모드 종료)
      this.isFirstPerson = false;
      if (this.powerTimer > 0) {
        this.powerTimer = 0;
        this.powerCombo = 0;
      }
      if (prevIdx === 0) {
        this._syncThirdPersonYawFromFacing();
      }
      const chosenDeg = this.customPitchDeg ?? profile.pitchDeg;
      this.targetPitch = THREE.MathUtils.degToRad(chosenDeg);
      this.targetDistance =
        this.customPitchDeg !== null
          ? this._computeCameraDistanceForPitch(chosenDeg)
          : profile.distance;
      this.targetFov = 42;
      if (!forceApply) {
        if (nextIdx > prevIdx) window.GameAudio?.playFloorUp?.();
        else window.GameAudio?.playCameraSwitch?.();
        this.showBanner(
          nextIdx === maxIdx
            ? `🏔️ ${profile.floorNumber}층 옥상 도달! 방향키 1회=1칸 · 홀드=연속 · 빠른 2연타=땅 파기 · [F] 울펜 3D`
            : `🪜 ${profile.floorNumber}층 진입 (${chosenDeg}°)! 방향키 이동·2연타 땅 파기 · [F] 울펜 3D 활성화!`
        );
      }
    }

    this._applyVisualModeVisibility();
    this._syncFloorModeUI();
    this._syncHUD();
  }

  /** 1인칭 ↔ 3인칭 전환 시 캐릭터 메시·드롭 링·크로스헤어 가시성 동기화 (미로 레이더는 상시 표시!) */
  _applyVisualModeVisibility() {
    const fpsActive = this.isFirstPerson && this.mode === 'PLAYING';
    if (this.playerRig) {
      this.playerRig.root.visible = !fpsActive;
    }
    if (this.playerDropRing) {
      this.playerDropRing.visible = !fpsActive;
    }
    if (this.playerTorchLight) {
      this.playerTorchLight.intensity = fpsActive ? (this.powerTimer > 0 ? 2.2 : 1.4) : 0;
    }
    if (this.fpsHudEl) {
      this.fpsHudEl.hidden = !fpsActive;
    }
    // 팩맨 스타일 미로 레이더는 1층~옥상 모든 층에서 상시 표시!
    if (this.radarWrapEl) {
      this.radarWrapEl.hidden = false;
    }
    this._applyPowerVisuals();
  }

  /** 현재 층(1층 1인칭 vs 2층+ 울펜 3D 특수모드 vs 2층+ 피라미드)에 맞춰 하단 PC 조작 안내 바 동적 전환 */
  _syncFloorModeUI() {
    if (!this.desktopHintEl) return;
    if (this.isFirstPerson && this.mode === 'PLAYING') {
      if (this.wolfModeTimer > 0 && this.currentFloorIndex > 0) {
        const floorNum = this.currentFloorIndex + 1;
        this.desktopHintEl.innerHTML =
          `<strong>🔫 ${floorNum}층 울펜슈타인 3D 모드</strong> · <kbd>↑</kbd>/<kbd>↓</kbd> 전진·후진 · <kbd>←</kbd>/<kbd>→</kbd> 90° 회전 · ` +
          '금괴로 가드 처치! · <kbd>Space</kbd> 앞 파기 · <kbd>F</kbd> 3인칭 복귀';
      } else {
        this.desktopHintEl.innerHTML =
          '<strong>1층 1인칭 팩맨 미로</strong> · <kbd>↑</kbd>/<kbd>↓</kbd> 전진·후진 · <kbd>←</kbd>/<kbd>→</kbd> 제자리 90° 회전 · 사다리에서 <kbd>↑</kbd> 2층 등반';
      }
    } else {
      this.desktopHintEl.innerHTML =
        '<strong>2층+ 방향키 통합</strong> · <kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd> 1회=1칸 · 꾹=연속 · ' +
        '<strong>빠른 2연타=땅 파기</strong> (<kbd>Space</kbd>) · 각도 <kbd>V</kbd> · <strong>울펜 3D <kbd>F</kbd></strong>';
    }
  }

  /**
   * 1층 1인칭 팩맨식 스마트 회전 요청:
   * - 좌(+1)/우(-1)를 눌렀을 때 현재 칸 옆이 열려 있으면 즉시 90° 회전,
   * - 교차로 바로 직전(옆은 벽이지만 앞 1칸 옆이 열림)이라면 0.48초 선입력 버퍼에 담아
   *   벽에 막히지 않고 교차로에 닿는 순간 매끄럽게 90° 꺾어 진입합니다!
   * - 뒤(2, ↓/S)를 누르면 즉시 180° 유턴해 정면을 보며 달려나갑니다!
   */
  _requestFpsTurn(deltaStep) {
    if (deltaStep === 2) {
      this.pendingFpsTurn = null;
      this.rotateFpsByStep(2);
      return;
    }

    const gx = Math.round(this.player.x);
    const gz = Math.round(this.player.z);
    const curMod = ((this.fpsStep % 4) + 4) % 4;
    const targetMod = ((curMod + deltaStep) % 4 + 4) % 4;
    const curDir = FPS_DIRS[curMod];
    const targetDir = FPS_DIRS[targetMod];

    const targetOpenNow = !this._isSolidForMovement(gx + targetDir.dx, 1, gz + targetDir.dz);
    if (targetOpenNow) {
      this.pendingFpsTurn = null;
      this.rotateFpsByStep(deltaStep);
      return;
    }

    // 바로 앞 칸이 열려 있고 그 칸에서 목표 방향이 열려 있으면 코너 선입력 예약!
    const fx = gx + curDir.dx;
    const fz = gz + curDir.dz;
    const frontOpen = !this._isSolidForMovement(fx, 1, fz);
    const targetOpenAhead = frontOpen && !this._isSolidForMovement(fx + targetDir.dx, 1, fz + targetDir.dz);
    if (targetOpenAhead) {
      this.pendingFpsTurn = { delta: deltaStep, timer: 0.48 };
      return;
    }

    // 일반 막힌 구간에서는 즉시 방향 전환
    this.pendingFpsTurn = null;
    this.rotateFpsByStep(deltaStep);
  }

  /** 1층 1인칭에서 좌(+1)/우(-1) 90° 부드러운 시선 회전 */
  rotateFpsByStep(deltaStep) {
    this.fpsStep += deltaStep;
    this.targetFpsYaw = this.fpsStep * (Math.PI / 2);
    const mod = ((this.fpsStep % 4) + 4) % 4;
    this.player.facing = FPS_DIRS[mod];
    window.GameAudio?.playClick?.();
    this._updateDigPreview();
    this._syncHUD();
  }

  /** 현재 player.facing에서 1인칭 fpsStep/targetFpsYaw 동기화 */
  _syncFpsYawFromFacing() {
    const idx = FPS_DIRS.findIndex((d) => d.key === this.player.facing.key);
    const targetMod = idx >= 0 ? idx : 2;
    const curMod = ((this.fpsStep % 4) + 4) % 4;
    let diff = ((targetMod - curMod) % 4 + 4) % 4;
    if (diff === 3) diff = -1;
    this.fpsStep += diff;
    this.targetFpsYaw = this.fpsStep * (Math.PI / 2);
    this.currentFpsYaw = this.targetFpsYaw;
  }

  /** 1층 → 2층 상승 시, 1층 정면 시선의 등 뒤에서 바라보는 가장 가까운 90° 오빗 각도로 정렬 */
  _syncThirdPersonYawFromFacing() {
    // facing이 (-dx, -dz) 방향이 카메라 위치 쪽이 되도록 가장 가까운 yawStep 선택
    const backX = -this.player.facing.dx;
    const backZ = -this.player.facing.dz;
    let bestStep = this.yawStep;
    let bestDot = -Infinity;
    for (let step = 0; step < 4; step += 1) {
      const v = YAW_STEP_VECTORS[step];
      const d = backX * v.x + backZ * v.z;
      if (d > bestDot) {
        bestDot = d;
        bestStep = step;
      }
    }
    this._snapTargetYawToStep(bestStep);
    this.currentYaw = this.targetYaw;
  }

  /**
   * 상시 표시 북쪽 고정 대형 팩맨 미로 레이더 (228×228, 색·모양 고대비 구분)
   * - 나(플레이어): 굵은 흰 테두리 시안 화살표 + 시야 부채꼴 (1층 파워 모드 시 빨간색 확대!)
   * - 가드(적): 흰 눈 2개가 달린 팩맨 유령 모양 (평소 강렬한 주황/적색, 1층 파워 모드 시 파란 취약 유령!)
   * - 사다리: 밝은 초록색 사다리 가로줄 아이콘
   * - 금괴: 반짝이는 황금 다이아몬드(◆)
   */
  _drawMazeRadar() {
    if (!this.radarCtx || !this.levelData) return;
    const ctx = this.radarCtx;
    const w = this.radarCanvas.width;
    const h = this.radarCanvas.height;
    const { width, depth, grid } = this.levelData;
    const cellW = w / width;
    const cellH = h / depth;
    const fp = this._getCurrentFloorProfile();
    const activeY = fp ? fp.activeY : 1;
    const isPower = this.powerTimer > 0 && (activeY === 1 || this.wolfModeTimer > 0);
    const powerFlash = isPower && this.powerTimer <= POWER_WARN_TIME && Math.floor(this.powerTimer * 10) % 2 === 0;

    if (this.radarTitleEl) {
      this.radarTitleEl.textContent = isPower
        ? `🔥 POWER · ${fp ? `${fp.floorNumber}F` : '1F'} 팩맨 맵`
        : this.wolfModeTimer > 0 && activeY > 1
          ? `🔫 WOLF 3D · ${fp ? `${fp.floorNumber}F` : '2F'} 레이더 (북↑)`
          : `${fp ? `${fp.floorNumber}F` : '1F'} 팩맨 미로 레이더 (북↑)`;
    }

    // 1) 차분한 어두운 배경 (나·가드·금괴 아이콘이 팍 튀도록 높은 명도 대비 확보)
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = isPower ? '#18060e' : '#050d1e';
    ctx.fillRect(0, 0, w, h);

    // 2) 북쪽 고정 미로 / 현재 층 지형 그리기
    for (let z = 0; z < depth; z += 1) {
      for (let x = 0; x < width; x += 1) {
        const rx = x * cellW;
        const rz = z * cellH;
        const t1 = grid[1][z][x];

        if (activeY === 1) {
          if (t1 === TILE3D.SOLID) {
            ctx.fillStyle = '#273549';
            ctx.fillRect(rx + 0.5, rz + 0.5, cellW - 1, cellH - 1);
          } else if (t1 === TILE3D.BRICK && !this._isDugHole(x, 1, z)) {
            ctx.fillStyle = isPower ? 'rgba(190, 24, 93, 0.36)' : 'rgba(30, 64, 124, 0.72)';
            ctx.fillRect(rx + 0.6, rz + 0.6, cellW - 1.2, cellH - 1.2);
            ctx.strokeStyle = isPower ? 'rgba(251, 113, 133, 0.45)' : 'rgba(56, 189, 248, 0.32)';
            ctx.lineWidth = 0.8;
            ctx.strokeRect(rx + 0.8, rz + 0.8, cellW - 1.6, cellH - 1.6);
          } else if (t1 === TILE3D.LADDER) {
            // 사다리: 초록 테두리 + 가로 발판 3줄 아이콘
            ctx.fillStyle = 'rgba(34, 197, 94, 0.28)';
            ctx.fillRect(rx + 1, rz + 1, cellW - 2, cellH - 2);
            ctx.fillStyle = '#4ade80';
            ctx.fillRect(rx + 2, rz + 2, 1.6, cellH - 4);
            ctx.fillRect(rx + cellW - 3.6, rz + 2, 1.6, cellH - 4);
            for (const f of [0.28, 0.52, 0.74]) {
              ctx.fillRect(rx + 2, rz + cellH * f, cellW - 4, 1.5);
            }
          }
        } else {
          // 2층 이상: 1층 윤곽은 연하게, 현재 층 발판·벽·사다리·로프는 선명하게
          if (t1 === TILE3D.SOLID || t1 === TILE3D.BRICK) {
            ctx.fillStyle = 'rgba(51, 65, 85, 0.22)';
            ctx.fillRect(rx + 0.5, rz + 0.5, cellW - 1, cellH - 1);
          }
          const floorBelow = grid[activeY - 1]?.[z]?.[x];
          if (floorBelow === TILE3D.BRICK && !this._isDugHole(x, activeY - 1, z)) {
            ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
            ctx.fillRect(rx + 0.6, rz + 0.6, cellW - 1.2, cellH - 1.2);
          }
          const tCur = grid[activeY]?.[z]?.[x];
          if (tCur === TILE3D.BRICK) {
            ctx.fillStyle = '#3b82f6';
            ctx.fillRect(rx + 0.8, rz + 0.8, cellW - 1.6, cellH - 1.6);
          } else if (tCur === TILE3D.LADDER || tCur === TILE3D.ESCAPE_LADDER) {
            const isEsc = tCur === TILE3D.ESCAPE_LADDER;
            ctx.fillStyle = isEsc ? '#fde047' : '#4ade80';
            ctx.fillRect(rx + 2, rz + 2, 1.8, cellH - 4);
            ctx.fillRect(rx + cellW - 3.8, rz + 2, 1.8, cellH - 4);
            for (const f of [0.3, 0.55, 0.78]) {
              ctx.fillRect(rx + 2, rz + cellH * f, cellW - 4, 1.6);
            }
          } else if (tCur === TILE3D.ROPE_X || tCur === TILE3D.ROPE_Z || tCur === TILE3D.ROPE_CROSS) {
            ctx.fillStyle = '#f472b6';
            if (tCur === TILE3D.ROPE_X || tCur === TILE3D.ROPE_CROSS) {
              ctx.fillRect(rx, rz + cellH * 0.44, cellW, 2.2);
            }
            if (tCur === TILE3D.ROPE_Z || tCur === TILE3D.ROPE_CROSS) {
              ctx.fillRect(rx + cellW * 0.44, rz, 2.2, cellH);
            }
          }
        }
      }
    }

    // 3) 현재 층 미획득 금괴 — 반짝이는 황금 다이아몬드(◆)
    for (const g of this.goldItems) {
      if (g.collected || g.carriedBy || g.y !== activeY) continue;
      const gx = (g.x + 0.5) * cellW;
      const gz = (g.z + 0.5) * cellH;
      const r = cellW * 0.34;
      ctx.save();
      ctx.translate(gx, gz);
      ctx.fillStyle = '#facc15';
      ctx.strokeStyle = '#fef9c3';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r, 0);
      ctx.lineTo(0, r);
      ctx.lineTo(-r, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 3B) 현재 층에 발견된 히든 워프 박스 — 보라 사각형 + 흰색 '?'
    for (const hb of this.hiddenBoxes) {
      if (!hb.revealed || hb.consumed || hb.y + 1 !== activeY) continue;
      const hx = (hb.x + 0.5) * cellW;
      const hz = (hb.z + 0.5) * cellH;
      const s = cellW * 0.72;
      ctx.save();
      ctx.fillStyle = hb.gameType === 'GALAGA' ? '#db2777' : '#9333ea';
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.4;
      ctx.fillRect(hx - s / 2, hz - s / 2, s, s);
      ctx.strokeRect(hx - s / 2, hz - s / 2, s, s);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', hx, hz + 0.5);
      ctx.restore();
    }

    // 3C) 현재 층 미획득 울펜 3D 충전 박스('W') — 네온 크림슨·시안 사각형
    for (const wi of this.wolfItems) {
      if (wi.collected || wi.y !== activeY) continue;
      const wx = (wi.x + 0.5) * cellW;
      const wz = (wi.z + 0.5) * cellH;
      const s = Math.max(4.5, cellW * 0.68);
      ctx.save();
      ctx.fillStyle = '#e11d48';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.5;
      ctx.fillRect(wx - s / 2, wz - s / 2, s, s);
      ctx.strokeRect(wx - s / 2, wz - s / 2, s, s);
      ctx.restore();
    }

    // 4) 현재 층 가드 — 눈 2개가 달린 팩맨 유령 아이콘! (플레이어 화살표와 100% 모양·색 구분)
    for (const gr of this.guardRecords) {
      if (gr.eaten || Math.round(gr.y) !== activeY) continue;
      const gx = (gr.x + 0.5) * cellW;
      const gz = (gr.z + 0.5) * cellH;
      const r = cellW * 0.46;

      ctx.save();
      ctx.translate(gx, gz);
      // 평소: 선명한 주황/마젠타 유령 + 노란 테두리, 1층 파워 모드: 파란 취약 유령(종료 직전 흰색 점멸)
      ctx.fillStyle = isPower ? (powerFlash ? '#ffffff' : '#2563eb') : '#ff2e63';
      ctx.strokeStyle = isPower ? '#bfdbfe' : '#fde047';
      ctx.lineWidth = 1.5;

      // 팩맨 유령 실루엣 (둥근 머리 + 물결 밑단)
      ctx.beginPath();
      ctx.arc(0, -r * 0.12, r * 0.86, Math.PI, 0, false);
      ctx.lineTo(r * 0.86, r * 0.72);
      ctx.lineTo(r * 0.42, r * 0.46);
      ctx.lineTo(0, r * 0.72);
      ctx.lineTo(-r * 0.42, r * 0.46);
      ctx.lineTo(-r * 0.86, r * 0.72);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 선명한 흰 눈동자 2개
      ctx.fillStyle = isPower && powerFlash ? '#1d4ed8' : '#ffffff';
      ctx.beginPath();
      ctx.arc(-r * 0.3, -r * 0.16, r * 0.22, 0, Math.PI * 2);
      ctx.arc(r * 0.3, -r * 0.16, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 5) 나(플레이어) — 외곽 링 + 시야 부채꼴 + 굵은 흰 테두리 대형 화살표!
    const px = (this.player.x + 0.5) * cellW;
    const pz = (this.player.z + 0.5) * cellH;
    const yaw = this.isFirstPerson ? this.currentFpsYaw : Math.atan2(this.player.facing.dx, this.player.facing.dz);
    const dirX = Math.sin(yaw);
    const dirZ = Math.cos(yaw);
    const scale = isPower ? 1.24 : 1.08;

    // 1층 시야 부채꼴 (지금 3D 화면으로 바라보는 방향을 레이더에 명확히 표시!)
    if (this.isFirstPerson && this.mode === 'PLAYING') {
      const viewAngle = Math.atan2(dirZ, dirX);
      ctx.save();
      ctx.translate(px, pz);
      ctx.fillStyle = isPower ? 'rgba(255, 34, 68, 0.32)' : 'rgba(0, 240, 255, 0.26)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, cellW * 2.5, viewAngle - 0.48, viewAngle + 0.48);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 플레이어 외곽 발광 링
    ctx.save();
    ctx.translate(px, pz);
    ctx.strokeStyle = isPower ? '#ff2244' : '#00f0ff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, cellW * 0.58 * scale, 0, Math.PI * 2);
    ctx.stroke();

    // 굵은 흰 테두리 대형 화살표(▲)
    ctx.fillStyle = isPower ? '#ff1e42' : '#00f0ff';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(dirX * cellW * 0.62 * scale, dirZ * cellH * 0.62 * scale);
    ctx.lineTo(
      (-dirZ * cellW * 0.42 - dirX * cellW * 0.34) * scale,
      (dirX * cellH * 0.42 - dirZ * cellH * 0.34) * scale
    );
    ctx.lineTo(-dirX * cellW * 0.14 * scale, -dirZ * cellH * 0.14 * scale);
    ctx.lineTo(
      (dirZ * cellW * 0.42 - dirX * cellW * 0.34) * scale,
      (-dirX * cellH * 0.42 - dirZ * cellH * 0.34) * scale
    );
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  /** 현재 targetYaw에서 가장 가까운 회전 경로로 지정 yawStep(0~3)에 스냅 */
  _snapTargetYawToStep(targetStep) {
    const currentStepContinuous = Math.round((this.targetYaw - Math.PI / 4) / (Math.PI / 2));
    const currentMod = ((currentStepContinuous % 4) + 4) % 4;
    let diff = ((targetStep - currentMod) % 4 + 4) % 4;
    if (diff === 3) diff = -1;
    this.targetYaw = Math.PI / 4 + (currentStepContinuous + diff) * (Math.PI / 2);
    this.yawStep = targetStep;
  }

  /** 플레이어 현재 위치가 가장 정면에서 가림 없이 보이는 최적 yawStep(0~3) 계산 */
  _getBestYawStepForPlayer() {
    if (!this.levelData) return 0;
    const rx = this.player.x - (this.levelData.width - 1) / 2;
    const rz = this.player.z - (this.levelData.depth - 1) / 2;

    let bestStep = this.yawStep;
    let bestScore = -Infinity;
    for (let step = 0; step < 4; step += 1) {
      const vec = YAW_STEP_VECTORS[step];
      const score = rx * vec.x + rz * vec.z;
      if (score > bestScore) {
        bestScore = score;
        bestStep = step;
      }
    }
    return bestStep;
  }

  /**
   * 스마트 자동 오빗 카메라:
   * 플레이어가 큐브 뒤쪽이나 벽돌에 가려지는 안 보이는 면으로 이동하면
   * 가장 잘 보이는 90° 각도로 부드럽게 자동 회전해 시야를 확보합니다.
   */
  _updateAutoOrbit(dt) {
    if (this.autoOrbitCooldown > 0) {
      this.autoOrbitCooldown = Math.max(0, this.autoOrbitCooldown - dt);
    }
    if (
      !this.autoOrbitEnabled ||
      this.isFirstPerson ||
      this.mode !== 'PLAYING' ||
      this.dragState.active ||
      !this.levelData
    ) {
      this.autoOrbitHoldTime = 0;
      return;
    }

    const rx = this.player.x - (this.levelData.width - 1) / 2;
    const rz = this.player.z - (this.levelData.depth - 1) / 2;
    const distFromCenter = Math.hypot(rx, rz);

    // 큐브 정중앙 부근에서는 카메라 흔들림 방지를 위해 자동 회전 보류
    if (distFromCenter < 1.35) {
      this.autoOrbitHoldTime = 0;
      return;
    }

    const curVec = YAW_STEP_VECTORS[this.yawStep];
    const curScore = rx * curVec.x + rz * curVec.z;
    const bestStep = this._getBestYawStepForPlayer();
    const bestVec = YAW_STEP_VECTORS[bestStep];
    const bestScore = rx * bestVec.x + rz * bestVec.z;

    // 1) 큐브 반대쪽/안 보이는 면으로 충분히 넘어갔거나
    // 2) 앞쪽 벽돌에 2칸 이상 가려져 시야가 답답한 경우 자동 회전 대상
    const movedToHiddenSide = bestStep !== this.yawStep && bestScore - curScore >= 2.15 && curScore < 0.75;
    const heavilyOccluded = bestStep !== this.yawStep && this.lastFadedCount >= 2 && bestScore > curScore + 0.85;

    if (movedToHiddenSide || heavilyOccluded) {
      this.autoOrbitHoldTime += dt;
      if (this.autoOrbitHoldTime >= 0.28 && this.autoOrbitCooldown <= 0) {
        let diff = ((bestStep - this.yawStep) % 4 + 4) % 4;
        if (diff === 3) diff = -1;
        else if (diff === 2) diff = 1; // 180° 반대일 때는 부드럽게 90°씩 순차 회전
        this.rotateCameraByStep(diff, { isAuto: true });
        this.autoOrbitHoldTime = 0;
        this.autoOrbitCooldown = 1.05;
      }
    } else {
      this.autoOrbitHoldTime = 0;
    }
  }

  rotateCameraByStep(deltaStep, options = {}) {
    if (this.mode === 'PREVIEW' && !options.isAuto) {
      this.previewManualControl = true;
    }
    this.yawStep = ((this.yawStep + deltaStep) % 4 + 4) % 4;
    this.targetYaw += deltaStep * (Math.PI / 2);
    if (!options.isAuto) {
      // 사용자가 수동으로 회전한 직후에는 잠시 자동 회전을 유예
      this.autoOrbitCooldown = 2.0;
      window.GameAudio?.playClick?.();
    }
    this._syncHUD();
  }

  toggleAutoOrbit() {
    this.autoOrbitEnabled = !this.autoOrbitEnabled;
    this.autoOrbitHoldTime = 0;
    this._syncHUD();
    this.showBanner(
      this.autoOrbitEnabled
        ? '스마트 자동 회전 ON — 안 보이는 면으로 이동 시 자동으로 시점을 돌립니다'
        : '스마트 자동 회전 OFF — Q/E 또는 드래그로 수동 회전합니다'
    );
  }

  /**
   * 실시간 카메라 각도 4단 조정 (15° → 30° → 45° → 60° 순환!)
   * - 정찰(PREVIEW) 중이나 2층 이상 플레이 중 언제든 V 키 또는 상단 🎥 버튼으로 원하는 각도를 선택할 수 있습니다.
   */
  toggleCameraAngle() {
    if (this.mode === 'PLAYING' && this.isFirstPerson) {
      this.showBanner('1층은 0° 완전 1인칭 미로입니다! 2층에 올라가면 15°·30°·45°·60° 각도를 자유롭게 조절할 수 있어요.');
      return;
    }

    const fp = this._getCurrentFloorProfile();
    const curDeg =
      this.customPitchDeg ??
      (this.mode === 'PREVIEW' ? 36 : fp ? fp.pitchDeg : 30);
    // 현재 각도보다 큰 다음 프리셋 선택, 60° 이상이면 15°로 순환
    let nextDeg = CAMERA_ANGLE_PRESETS.find((deg) => deg > curDeg + 1);
    if (nextDeg === undefined) {
      nextDeg = CAMERA_ANGLE_PRESETS[0];
    }

    if (this.mode === 'PREVIEW') {
      this.previewManualControl = true;
    }
    this.customPitchDeg = nextDeg;
    this.highAngleOverride = nextDeg >= 60;
    this.targetPitch = THREE.MathUtils.degToRad(nextDeg);
    this.targetDistance =
      this.mode === 'PREVIEW'
        ? this.previewDistance
        : this._computeCameraDistanceForPitch(nextDeg);
    window.GameAudio?.playCameraSwitch?.();
    this._syncHUD();
    const modeTag =
      nextDeg === 15
        ? '15° 로우 백뷰'
        : nextDeg === 30
          ? '30° 표준 시점'
          : nextDeg === 45
            ? '45° 입체 쿼터뷰'
            : '60° 전체 탑뷰';
    this.showBanner(`🎥 카메라 각도 전환: ${modeTag} (15°→30°→45°→60° 순환)`);
  }

  toggleAutoCutaway() {
    this.autoCutawayEnabled = !this.autoCutawayEnabled;
    if (!this.autoCutawayEnabled) {
      for (const rec of this.brickRecords) {
        if (rec.isFaded && !rec.isDug) {
          rec.mesh.material = rec.opaqueMat;
          rec.cap.visible = true;
          rec.outline.material = this.mat.brickEdge;
          rec.isFaded = false;
        }
      }
      this.lastFadedCount = 0;
    }
    this._syncHUD();
    this.showBanner(
      this.autoCutawayEnabled
        ? '자동 투시(Auto-Cutaway) ON — 앞 벽돌을 자동으로 투명화합니다'
        : '자동 투시(Auto-Cutaway) OFF — 원본 불투명 블록 표시'
    );
  }

  cycleThemePreview() {
    const nextIdx =
      this.themeOverrideIndex === null
        ? (this.activeTheme.index + 1) % CHAPTER_THEMES_3D.length
        : (this.themeOverrideIndex + 1) % CHAPTER_THEMES_3D.length;
    this.themeOverrideIndex = nextIdx;
    this.loadStage(this.currentStageNum);
    this.showBanner(`컬러 테마 미리보기: ${this.activeTheme.name} (${this.activeTheme.shortName})`);
  }

  /**
   * 카메라 기준 상대 방향(up/down/left/right)을 3D 월드 격자 방향 (dx, dz)로 변환
   * - 현재 90° 오빗 회전 단계(yawStep: 0~3)의 1:1 직교 매핑 테이블을 사용해
   *   45° 대각선 시점에서도 W/A/S/D 4방향이 절대 겹치지 않고 정확히 작동합니다.
   */
  _screenDirToWorldDir(screenDir) {
    const stepTable = CAMERA_DIR_TABLE[this.yawStep] || CAMERA_DIR_TABLE[0];
    return stepTable[screenDir] || CARDINAL_DIRS[0];
  }

  /**
   * Auto-Cutaway: 카메라와 플레이어 사이를 가로막는 벽돌 자동 반투명화
   */
  _updateAutoCutaway() {
    if (!this.playerRig) return;

    const camPos = this.camera.position;
    const pPos = this.playerRig.root.position;
    this._tmpCamToPlayer.subVectors(pPos, camPos);
    const distToPlayer = this._tmpCamToPlayer.length();
    if (distToPlayer < 0.5) return;
    const dir = this._tmpCamToPlayer.divideScalar(distToPlayer);

    let occludedCount = 0;
    for (const rec of this.brickRecords) {
      if (rec.isDug) continue;
      this._tmpCamToBrick.subVectors(rec.worldPos, camPos);
      const proj = this._tmpCamToBrick.dot(dir);

      let shouldFade = false;
      if (proj > 0.5 && proj < distToPlayer - 0.55 && rec.y >= Math.floor(this.player.y)) {
        this._tmpClosest.copy(camPos).addScaledVector(dir, proj);
        const perpDist = this._tmpClosest.distanceTo(rec.worldPos);
        if (perpDist < 1.32) {
          shouldFade = true;
          occludedCount += 1;
        }
      }

      if (this.autoCutawayEnabled && shouldFade !== rec.isFaded) {
        rec.isFaded = shouldFade;
        rec.mesh.material = shouldFade ? this.mat.brickFade : rec.opaqueMat;
        rec.cap.visible = !shouldFade;
        rec.outline.material = shouldFade ? this.mat.brickEdgeFade : this.mat.brickEdge;
      }
    }
    this.lastFadedCount = occludedCount;
  }

  /* ==========================================================================
   * 8. 관절형 3D 캐릭터 애니메이션 & VFX 업데이트
   * ========================================================================== */

  _updatePlayerVisuals() {
    if (!this.playerRig) return;
    const p = this.player;
    const worldPos = this._gridToWorld(p.x, p.y, p.z);
    this.playerRig.root.position.copy(worldPos);
    this.playerRig.root.rotation.y = Math.atan2(p.facing.dx, p.facing.dz);

    const { leftArm, rightArm, leftLeg, rightLeg, torso } = this.playerRig.parts;
    // 기본 자세 리셋
    leftArm.rotation.set(0, 0, 0);
    rightArm.rotation.set(0, 0, 0);
    leftLeg.rotation.set(0, 0, 0);
    rightLeg.rotation.set(0, 0, 0);
    torso.position.y = 0.02;

    if (p.state === 'WALK') {
      const swing = Math.sin(p.animTime) * 0.72;
      leftArm.rotation.x = swing;
      rightArm.rotation.x = -swing;
      leftLeg.rotation.x = -swing;
      rightLeg.rotation.x = swing;
      torso.position.y = 0.02 + Math.abs(Math.sin(p.animTime)) * 0.04;
    } else if (p.state === 'CLIMB') {
      const swing = Math.sin(p.animTime) * 0.65;
      leftArm.rotation.x = -2.2 + swing;
      rightArm.rotation.x = -2.2 - swing;
      leftLeg.rotation.x = -swing * 0.6;
      rightLeg.rotation.x = swing * 0.6;
    } else if (p.state === 'ROPE') {
      const sway = Math.sin(p.animTime) * 0.35;
      leftArm.rotation.x = -2.85;
      rightArm.rotation.x = -2.85;
      leftLeg.rotation.z = 0.14 + sway * 0.25;
      rightLeg.rotation.z = -0.14 - sway * 0.25;
    } else if (p.state === 'FALL') {
      leftArm.rotation.z = 0.75;
      rightArm.rotation.z = -0.75;
      leftLeg.rotation.x = 0.25;
      rightLeg.rotation.x = -0.25;
    } else if (p.state === 'DIG') {
      leftArm.rotation.x = -1.15;
      rightArm.rotation.x = -1.15;
    }

    if (this.playerDropRing) {
      this._placeDropRing(this.playerDropRing, p.x, p.y, p.z);
    }
    this._updateDigPreview();
  }

  _updateEffects(dt) {
    // 레이저 빔 감쇠
    for (let i = this.activeLasers.length - 1; i >= 0; i -= 1) {
      const l = this.activeLasers[i];
      l.life -= dt;
      if (l.life <= 0) {
        this.worldGroup.remove(l.mesh);
        l.mesh.material.dispose();
        this.activeLasers.splice(i, 1);
      } else {
        const ratio = l.life / l.maxLife;
        l.mesh.material.opacity = ratio * 0.92;
        l.mesh.scale.x = 0.6 + ratio * 0.6;
        l.mesh.scale.z = 0.6 + ratio * 0.6;
      }
    }

    // 3D 파티클 이동·중력·소멸
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.worldGroup.remove(pt.mesh);
        this.particles.splice(i, 1);
      } else {
        pt.vy -= 9.5 * dt;
        pt.mesh.position.x += pt.vx * dt;
        pt.mesh.position.y += pt.vy * dt;
        pt.mesh.position.z += pt.vz * dt;
        pt.mesh.rotation.x += dt * 7;
        pt.mesh.rotation.y += dt * 5;
        pt.mesh.scale.setScalar(Math.max(0.05, pt.life / pt.maxLife));
      }
    }

    // 3D 플로팅 텍스트 팝업 상승·페이드아웃·메모리 해제
    for (let i = this.floatingTexts.length - 1; i >= 0; i -= 1) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      if (ft.life <= 0) {
        this.worldGroup.remove(ft.sprite);
        ft.sprite.material.map?.dispose?.();
        ft.sprite.material.dispose();
        this.floatingTexts.splice(i, 1);
      } else {
        const ratio = ft.life / ft.maxLife;
        ft.sprite.position.y += ft.vy * dt;
        ft.sprite.material.opacity = Math.min(1, ratio * 1.45);
      }
    }

    // 미세 카메라 쉐이크 감쇠
    if (this.cameraShake > 0) {
      this.cameraShake = Math.max(0, this.cameraShake - dt * 1.15);
    }
  }

  /* ==========================================================================
   * 9. HUD, 오버레이, 모달, 키보드 + 드래그 + 모바일 듀얼 터치 패드 바인딩
   * ========================================================================== */

  _bindUI() {
    installDialogLightDismissFallback();

    // 브라우저 오토플레이 정책 대응: AudioContext가 완전히 running 상태가 될 때까지 상호작용마다 안전하게 잠금 해제
    const ensureAudioUnlocked = () => {
      const ctx = window.GameAudio?.unlock?.();
      if (ctx && ctx.state === 'running') {
        this._syncBgmState(true);
      }
    };
    document.addEventListener('pointerdown', ensureAudioUnlocked, { passive: true });
    document.addEventListener('keydown', ensureAudioUnlocked);

    // 다른 탭으로 이동 시 BGM 자동 일시정지, 복귀 시 자동 재개
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        window.GameAudio?.pauseBgm?.();
      } else {
        window.GameAudio?.resumeBgm?.();
        this._syncBgmState(true);
      }
    });

    document.getElementById('rotate-left-btn').addEventListener('click', () => this.rotateCameraByStep(-1));
    document.getElementById('rotate-right-btn').addEventListener('click', () => this.rotateCameraByStep(1));
    document.getElementById('auto-orbit-btn')?.addEventListener('click', () => this.toggleAutoOrbit());
    document.getElementById('wolf-mode-btn')?.addEventListener('click', () => this.toggleWolfMode());
    document.getElementById('angle-toggle-btn').addEventListener('click', () => this.toggleCameraAngle());
    document.getElementById('cutaway-toggle-btn').addEventListener('click', () => this.toggleAutoCutaway());
    document.getElementById('theme-cycle-btn').addEventListener('click', () => this.cycleThemePreview());
    document.getElementById('stage-select-btn').addEventListener('click', () => this._openStageDialog());
    document.getElementById('arcade-preview-btn')?.addEventListener('click', () => this._openStageDialog());
    document.getElementById('help-btn').addEventListener('click', () => this.helpDialog.showModal());

    // 레트로 미니게임 바로 미리보기 버튼 (인베이더 / 갤럭시 / 테트리스)
    document.querySelectorAll('[data-preview-mini]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const gameType = btn.dataset.previewMini;
        if (this.stageDialog.open) this.stageDialog.close();
        this.launchMinigamePreview(gameType);
      });
    });

    document.getElementById('preview-extend-btn')?.addEventListener('click', () => this.extendPreviewTime(5));
    document.getElementById('preview-start-btn')?.addEventListener('click', () => this.startPlayingFromPreview());

    document.getElementById('bgm-toggle-btn')?.addEventListener('click', () => {
      const nextOn = window.GameAudio?.toggleBgm?.() ?? true;
      window.GameStorage?.setBgmEnabled?.(nextOn);
      this._syncBgmState(true);
      this._syncHUD();
      this.showBanner(
        nextOn
          ? '🎵 적응형 배경음악 ON (울펜 3D: 다이나믹 · 로드러너: 클래식)'
          : '🎵 배경음악을 껐습니다. (효과음은 계속 재생됩니다)'
      );
    });

    document.getElementById('sound-toggle-btn')?.addEventListener('click', () => {
      window.GameAudio?.toggleMute?.();
      const isMuted = window.GameAudio?.isMuted?.() ?? false;
      window.GameStorage?.setSoundEnabled?.(!isMuted);
      this._syncBgmState(true);
      this._syncHUD();
    });
    document.getElementById('restart-btn')?.addEventListener('click', () => {
      this.loadStage(this.currentStageNum);
    });
    document.getElementById('pause-btn')?.addEventListener('click', () => {
      this.togglePause();
    });

    // 교육자/시연용 기록 초기화 안전 버튼 (2차 확인 후 GameStorage 초기화)
    document.getElementById('reset-progress-btn')?.addEventListener('click', () => {
      const ok = window.confirm(
        'Mancity Classic Game Runner의 클리어 기록과 최고 점수를 초기화할까요?'
      );
      if (!ok) return;
      if (window.GameStorage?.resetGameProgress) {
        this.progress = window.GameStorage.resetGameProgress(GAME_ID_3D);
      } else {
        this.progress = {
          highScore: 0,
          clearedStages: [],
          clearedCount: 0,
          totalStages: TOTAL_IMPLEMENTED_STAGES_3D,
          progressPercent: 0,
          lastStage: 1,
          bestStageScores: {},
          updatedAt: null
        };
      }
      this.highScore = 0;
      this._renderStageModalList();
      this._syncHUD();
      this.showBanner('🔄 클리어 진행도와 최고 기록을 초기화했습니다.');
    });

    // 5단계: 브라우저 탭 전환/포커스 이탈 시 키 꼬임 방지 및 플레이 중 자동 일시정지 보호
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this._clearAllMovementInputs();
        if (this.mode === 'PLAYING') {
          this.togglePause();
        }
      }
    });
    window.addEventListener('blur', () => {
      this._clearAllMovementInputs();
    });

    this.overlayPrimaryBtn?.addEventListener('click', () => {
      this._overlayPrimaryAction?.();
    });
    this.overlaySecondaryBtn?.addEventListener('click', () => {
      this._overlaySecondaryAction?.();
    });

    // 모바일 단발 액션 버튼 (회전, 시점, 투시, 좌/우/앞 땅 파기)
    document.querySelectorAll('.mobile-controls [data-action]').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        window.GameAudio?.unlock?.();
        const act = btn.dataset.action;
        if (act === 'rot-left') this.rotateCameraByStep(-1);
        else if (act === 'rot-right') this.rotateCameraByStep(1);
        else if (act === 'angle') this.toggleCameraAngle();
        else if (act === 'wolf') this.toggleWolfMode();
        else if (act === 'cutaway') this.toggleAutoCutaway();
        else if (act === 'dig-left') {
          if (this.mode === 'PREVIEW') this.startPlayingFromPreview();
          this.digQueuedMode = 'left';
        } else if (act === 'dig-right') {
          if (this.mode === 'PREVIEW') this.startPlayingFromPreview();
          this.digQueuedMode = 'right';
        } else if (act === 'dig') {
          if (this.mode === 'PREVIEW') this.startPlayingFromPreview();
          this.digQueuedMode = 'front';
        }
      });
    });

    // 모바일 연속 입력 패드 (1층: 제자리 회전·전진후진 / 2층+: 키보드와 동일한 단타 1칸·홀드·빠른 2연타 땅 파기!)
    document.querySelectorAll('.mobile-controls [data-hold]').forEach((btn) => {
      const holdKey = btn.dataset.hold;
      const isDirPad = holdKey === 'up' || holdKey === 'down' || holdKey === 'left' || holdKey === 'right';
      const setPressed = (pressed) => {
        if (holdKey in this.touchKeys) {
          if (pressed && this.mode === 'PREVIEW') {
            this.startPlayingFromPreview();
          }
          if (this.isFirstPerson) {
            if (pressed && holdKey === 'left') {
              this.rotateFpsByStep(1);
              btn.classList.add('is-pressed');
              return;
            }
            if (pressed && holdKey === 'right') {
              this.rotateFpsByStep(-1);
              btn.classList.add('is-pressed');
              return;
            }
            this.touchKeys[holdKey] = pressed;
            btn.classList.toggle('is-pressed', pressed);
            return;
          }
          // 2층 이상: 좌측 D-Pad는 방향키 통합 핸들러(단타/홀드/2연타 굴착)와 100% 동일 작동
          if (isDirPad) {
            if (pressed) this._handleArrowPress(holdKey);
            else this._handleArrowRelease(holdKey);
            btn.classList.toggle('is-pressed', pressed);
            return;
          }
          this.touchKeys[holdKey] = pressed;
          btn.classList.toggle('is-pressed', pressed);
        }
      };
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        window.GameAudio?.unlock?.();
        btn.setPointerCapture?.(e.pointerId);
        setPressed(true);
      });
      btn.addEventListener('pointerup', () => setPressed(false));
      btn.addEventListener('pointercancel', () => setPressed(false));
      btn.addEventListener('lostpointercapture', () => setPressed(false));
    });
  }

  /** 최고 점수 실시간 보존 헬퍼 (GameStorage 연동) */
  _recordHighScoreIfNeeded() {
    if (this.score > this.highScore) {
      this.highScore = this.score;
      if (window.GameStorage?.updateHighScore) {
        this.highScore = window.GameStorage.updateHighScore(GAME_ID_3D, this.score);
      }
      if (this.progress) {
        this.progress.highScore = Math.max(this.progress.highScore || 0, this.highScore);
      }
    }
  }

  /** 스테이지 선택 모달 열기 (현재 스테이지 챕터 탭 자동 포커스 + 최신 기록 반영) */
  _openStageDialog() {
    if (window.GameStorage?.getGameProgress) {
      this.progress = window.GameStorage.getGameProgress(GAME_ID_3D, TOTAL_IMPLEMENTED_STAGES_3D);
      this.highScore = Math.max(this.highScore, this.progress.highScore || 0);
    }
    this.modalChapterIndex = Math.min(
      CHAPTER_THEMES_3D.length - 1,
      Math.floor((Math.max(1, this.currentStageNum) - 1) / 20)
    );
    this._renderStageModalList();
    if (!this.stageDialog.open) {
      this.stageDialog.showModal();
    }
  }

  /** 5개 챕터 탭(각 20스테이지 = 총 100단계) 스테이지 선택 모달 렌더링 */
  _renderStageModalList() {
    const container = document.getElementById('stage-list');
    const tabsEl = document.getElementById('chapter-tabs');
    const metaEl = document.getElementById('chapter-meta-line');
    if (!container) return;

    const clearedSet = new Set(this.progress?.clearedStages || []);
    const clearedCount = clearedSet.size;
    const pct = Math.min(100, Math.round((clearedCount / TOTAL_IMPLEMENTED_STAGES_3D) * 100));

    // 상단 진행률 요약 바 동기화
    const clearedCountEl = document.getElementById('modal-cleared-count');
    if (clearedCountEl) clearedCountEl.textContent = `${clearedCount} / ${TOTAL_IMPLEMENTED_STAGES_3D} (${pct}%)`;
    const bestScoreEl = document.getElementById('modal-best-score');
    if (bestScoreEl) bestScoreEl.textContent = String(this.highScore).padStart(6, '0');
    const fillEl = document.getElementById('modal-progress-fill');
    if (fillEl) fillEl.style.width = `${pct}%`;

    // 5개 챕터 탭 렌더링
    if (tabsEl) {
      tabsEl.innerHTML = '';
      CHAPTER_THEMES_3D.forEach((ch, idx) => {
        const startNum = idx * 20 + 1;
        const endNum = startNum + 19;
        let chCleared = 0;
        for (let s = startNum; s <= endNum; s += 1) {
          if (clearedSet.has(s)) chCleared += 1;
        }
        const tabBtn = document.createElement('button');
        tabBtn.type = 'button';
        tabBtn.role = 'tab';
        tabBtn.setAttribute('aria-selected', String(idx === this.modalChapterIndex));
        tabBtn.className = `chapter-tab-btn${idx === this.modalChapterIndex ? ' is-active' : ''}`;
        tabBtn.style.setProperty('--ch-color', ch.primaryCss);
        tabBtn.innerHTML = `
          <span>Ch ${ch.chapterNumber} · ${String(startNum).padStart(2, '0')}-${endNum}</span>
          <small>${ch.shortName} · ${chCleared}/20</small>
        `;
        tabBtn.addEventListener('click', () => {
          this.modalChapterIndex = idx;
          this._renderStageModalList();
        });
        tabsEl.appendChild(tabBtn);
      });
    }

    const activeChapter = getChapterTheme3DByIndex(this.modalChapterIndex);
    const chapterStages = getChapterStagesMeta3D(this.modalChapterIndex);
    if (metaEl) {
      metaEl.textContent = `Ch ${activeChapter.chapterNumber} · ${activeChapter.name} (${activeChapter.rangeLabel}) — 100단계 자유 선택 가능`;
      metaEl.style.color = activeChapter.primaryCss;
    }

    container.innerHTML = '';
    for (const st of chapterStages) {
      const isCurrent = st.stageNumber === this.currentStageNum;
      const isCleared = clearedSet.has(st.stageNumber);
      const numLabel = String(st.stageNumber).padStart(2, '0');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `stage-option-btn${isCurrent ? ' is-current' : ''}${isCleared ? ' is-cleared' : ''}`;
      btn.style.setProperty('--ch-color', st.theme.primaryCss);
      btn.innerHTML = `
        <span class="stage-option-head">
          <span class="stage-option-num">CUBE ${numLabel}</span>
          <span class="stage-option-badges">
            <span class="stage-floor-tag">${st.width}×${st.width} · ${st.floors}F · ${st.slabThickness}겹</span>
            ${isCleared ? '<span class="stage-clear-check" title="클리어 완료">✓</span>' : ''}
          </span>
        </span>
        <span class="stage-option-title">${st.name}</span>
        <span class="stage-option-meta">테트리스 ${st.tetrisTargetLines}줄${st.hasRopes ? ' · 로프' : ''} · ${st.theme.shortName}</span>
      `;
      btn.addEventListener('click', () => {
        this.themeOverrideIndex = null;
        this.loadStage(st.stageNumber);
        this.stageDialog.close();
      });
      container.appendChild(btn);
    }
  }

  /**
   * 2층 이상 방향키 단독 통합 입력 처리 (키보드 방향키 & 모바일 D-Pad 공용)
   * - 1회 짧게 누름: 정확히 1칸 이동 (사다리 칸에서는 자동 등반/하강)
   * - 계속 누르고 있음(홀드): 부드러운 연속 이동
   * - 빠르게 2번 연속 누름(더블탭 270ms 이내): 출발 칸 정렬 후 해당 방향 앞 발밑 즉시 땅 파기!
   */
  _handleArrowPress(dirKey) {
    if (this.mode !== 'PLAYING' || this.isFirstPerson || !this.levelData) return;

    const now = performance.now();
    // 1) 빠른 2연타 감지 -> 즉시 해당 방향 땅 파기!
    if (this.lastDirTap.dir === dirKey && now - this.lastDirTap.time <= DOUBLE_TAP_WINDOW_MS) {
      if (this.stepMove) {
        // 첫 탭으로 살짝 움직이기 시작했다면 출발 격자로 깔끔히 복귀해 낭떠러지 추락 방지
        this.player.x = this.stepMove.originX;
        this.player.z = this.stepMove.originZ;
      }
      this.stepMove = null;
      this.climbStep = null;
      this.arrowHeld[dirKey] = false;
      this.lastDirTap = { dir: null, time: 0 };
      this.digQueuedMode = dirKey;
      return;
    }

    // 2) 첫 번째 탭 기록 + 홀드 시작
    this.lastDirTap = { dir: dirKey, time: now };
    this.arrowHeld[dirKey] = true;
    this.arrowPressTime[dirKey] = now;

    const p = this.player;
    const gx = Math.round(p.x);
    const curY = Math.round(p.y);
    const gz = Math.round(p.z);

    // 사다리 스마트 판정 (↑ 등반 / ↓ 하강)
    const ladderHere = this._isClimbableLadder(gx, Math.floor(p.y + 0.45), gz);
    const topLadderY = this._getTopClimbLadderY(gx, p.y, gz);
    const ladderBelow = this._isClimbableLadder(gx, Math.floor(p.y - 0.02), gz);
    const onLadderSolidFloor =
      Math.abs(p.y - curY) <= 0.08 &&
      this._isSolidForMovement(gx, curY - 1, gz) &&
      !this._isClimbableLadder(gx, curY - 1, gz);

    if (dirKey === 'up' && topLadderY !== null && p.y < topLadderY + 0.99) {
      this.stepMove = null;
      this.climbStep = { dir: 1, targetY: Math.min(topLadderY + 1.0, Math.floor(p.y + 0.05) + 1) };
      return;
    }
    if (dirKey === 'down' && (ladderHere || ladderBelow) && !onLadderSolidFloor) {
      this.stepMove = null;
      this.climbStep = { dir: -1, targetY: Math.max(1, Math.ceil(p.y - 0.05) - 1) };
      return;
    }

    // 공중 동서('-') 로프에 매달린 상태에서 ↓를 누르면 안전 낙하
    const onRopeNow = p.dropThroughTimer <= 0 && this._isRope(gx, curY, gz) && Math.abs(p.y - curY) <= 0.24;
    if (dirKey === 'down' && onRopeNow && !this._isSolidForMovement(gx, curY - 1, gz)) {
      const tile = this.levelData.grid[curY][gz][gx];
      if (tile === TILE3D.ROPE_X) {
        this.stepMove = null;
        p.dropThroughTimer = 0.24;
        p.y = curY - 0.09;
        p.state = 'FALL';
        p.wasFalling = true;
        window.GameAudio?.playFall?.();
        return;
      }
    }

    // 평면 1칸 스텝 이동 예약 (72ms 짧은 더블탭 버퍼 후 출발)
    const worldDir = this._screenDirToWorldDir(dirKey);
    p.facing = worldDir;
    const targetX = THREE.MathUtils.clamp(gx + worldDir.dx, 0, this.levelData.width - 1);
    const targetZ = THREE.MathUtils.clamp(gz + worldDir.dz, 0, this.levelData.depth - 1);
    this.climbStep = null;
    this.stepMove = {
      dirKey,
      worldDir,
      originX: gx,
      originZ: gz,
      targetX,
      targetZ,
      delay: STEP_DELAY_SEC
    };
    this._updateDigPreview();
    this._syncHUD();
  }

  /** 2층 이상 방향키 해제 처리 */
  _handleArrowRelease(dirKey) {
    if (dirKey in this.arrowHeld) {
      this.arrowHeld[dirKey] = false;
    }
  }

  _bindInput() {
    const codeToArrowDir = (code) => {
      if (code === 'ArrowUp') return 'up';
      if (code === 'ArrowDown') return 'down';
      if (code === 'ArrowLeft') return 'left';
      if (code === 'ArrowRight') return 'right';
      return null;
    };

    const isFpsDirCode = (code) =>
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'KeyW' ||
      code === 'KeyS' ||
      code === 'KeyA' ||
      code === 'KeyD';

    window.addEventListener('keydown', (e) => {
      if (this.mode === 'MINIGAME' || this.stageDialog.open || this.helpDialog.open) return;
      const code = e.code;

      // 정찰(Preview) 중 아무 방향키를 누르면 즉시 1층 1인칭 미로 시작!
      if (this.mode === 'PREVIEW' && isFpsDirCode(code)) {
        e.preventDefault();
        this.startPlayingFromPreview();
      }

      // [1층 완전 1인칭 울펜슈타인×팩맨 모드]:
      // ↑/↓(W/S) 전진·후진, ←/→(A/D) 제자리 좌·우 90° 회전 유지!
      if (this.mode === 'PLAYING' && this.isFirstPerson && isFpsDirCode(code)) {
        e.preventDefault();
        if (code === 'ArrowLeft' || code === 'KeyA') {
          if (!e.repeat) this.rotateFpsByStep(1);
        } else if (code === 'ArrowRight' || code === 'KeyD') {
          if (!e.repeat) this.rotateFpsByStep(-1);
        } else if (code === 'ArrowDown' || code === 'KeyS') {
          this.fpsHeldKeys.add(code);
        } else {
          this.fpsHeldKeys.add(code);
        }
        return;
      }

      // [2층 이상 3D 피라미드 모드]: 오직 방향키(↑↓←→)만으로 단타 1칸 · 홀드 연속 · 빠른 2연타 땅 파기!
      const arrowDir = codeToArrowDir(code);
      if (arrowDir) {
        e.preventDefault();
        if (this.mode === 'PLAYING' && !this.isFirstPerson && !e.repeat) {
          this._handleArrowPress(arrowDir);
        }
        return;
      }

      // 보조 단축키: Space / Z / Enter → 바라보는 앞 발밑 즉시 땅 파기 (결정사항 반영)
      if (code === 'Space' || code === 'KeyZ' || code === 'Enter') {
        e.preventDefault();
        if (this.mode === 'PREVIEW') {
          this.startPlayingFromPreview();
        } else if (this.mode === 'PLAYING') {
          this.digQueuedMode = 'front';
        } else if (this.mode === 'CLEAR' || this.mode === 'DEAD' || this.mode === 'GAME_OVER') {
          this._overlayPrimaryAction?.();
        }
        return;
      }

      if (code === 'KeyQ') {
        e.preventDefault();
        this.rotateCameraByStep(-1);
      } else if (code === 'KeyE') {
        e.preventDefault();
        this.rotateCameraByStep(1);
      } else if (code === 'KeyO') {
        e.preventDefault();
        this.toggleAutoOrbit();
      } else if (code === 'KeyV') {
        e.preventDefault();
        this.toggleCameraAngle();
      } else if (code === 'KeyF') {
        e.preventDefault();
        this.toggleWolfMode();
      } else if (code === 'KeyC') {
        e.preventDefault();
        this.toggleAutoCutaway();
      } else if (code === 'KeyP' || code === 'Escape') {
        e.preventDefault();
        this.togglePause();
      } else if (code === 'KeyB') {
        e.preventDefault();
        const nextOn = window.GameAudio?.toggleBgm?.() ?? true;
        window.GameStorage?.setBgmEnabled?.(nextOn);
        this._syncBgmState(true);
        this._syncHUD();
        this.showBanner(
          nextOn
            ? '🎵 적응형 배경음악 ON (울펜 3D: 다이나믹 · 로드러너: 클래식)'
            : '🎵 배경음악을 껐습니다. (효과음은 계속 재생됩니다)'
        );
      } else if (code === 'KeyM') {
        e.preventDefault();
        window.GameAudio?.toggleMute?.();
        const isMuted = window.GameAudio?.isMuted?.() ?? false;
        window.GameStorage?.setSoundEnabled?.(!isMuted);
        this._syncBgmState(true);
        this._syncHUD();
      } else if (code === 'Backspace') {
        e.preventDefault();
        this.loadStage(this.currentStageNum);
      }
    });

    window.addEventListener('keyup', (e) => {
      this.fpsHeldKeys.delete(e.code);
      const arrowDir = codeToArrowDir(e.code);
      if (arrowDir) {
        this._handleArrowRelease(arrowDir);
      }
    });

    // 창 포커스 이탈 시 키 고착 방지
    window.addEventListener('blur', () => {
      this._clearAllMovementInputs();
      this.latchedScreenDir = null;
      this.latchedWorldDir = null;
    });

    // 마우스 드래그 / 모바일 터치 스와이프 90° 오빗 회전
    this.canvas.addEventListener('pointerdown', (e) => {
      this.dragState.active = true;
      this.dragState.pointerId = e.pointerId;
      this.dragState.startX = e.clientX;
      this.dragState.lastX = e.clientX;
      this.dragState.accumulatedDx = 0;
      if (this.mode === 'PREVIEW') {
        this.previewManualControl = true;
      }
      this.canvas.classList.add('is-dragging');
      this.canvas.setPointerCapture?.(e.pointerId);
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.dragState.active || e.pointerId !== this.dragState.pointerId) return;
      const dx = e.clientX - this.dragState.lastX;
      this.dragState.lastX = e.clientX;
      this.dragState.accumulatedDx += dx;
      this.targetYaw -= dx * 0.0045;
    });

    const endDrag = (e) => {
      if (!this.dragState.active || e.pointerId !== this.dragState.pointerId) return;
      this.dragState.active = false;
      this.canvas.classList.remove('is-dragging');

      const stepDelta = Math.round((this.targetYaw - Math.PI / 4) / (Math.PI / 2));
      this.targetYaw = Math.PI / 4 + stepDelta * (Math.PI / 2);
      this.yawStep = ((stepDelta % 4) + 4) % 4;
      this.autoOrbitCooldown = 2.0;
      this._syncHUD();
    };

    this.canvas.addEventListener('pointerup', endDrag);
    this.canvas.addEventListener('pointercancel', endDrag);

    // 마우스 휠 확대/축소
    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.targetDistance = THREE.MathUtils.clamp(
          this.targetDistance + e.deltaY * 0.012,
          10.5,
          26.0
        );
      },
      { passive: false }
    );
  }

  _syncHUD() {
    if (!this.levelData) return;
    this._recordHighScoreIfNeeded();
    const stageTag = String(this.levelData.stageNumber).padStart(2, '0');
    document.getElementById('hud-stage-label').textContent =
      `CUBE ${stageTag} · ${this.levelData.name}`;
    document.getElementById('hud-gold').textContent = `${this.collectedGold} / ${this.totalGold}`;
    const scoreEl = document.getElementById('hud-score');
    if (scoreEl) scoreEl.textContent = String(this.score).padStart(6, '0');
    const livesEl = document.getElementById('hud-lives');
    if (livesEl) livesEl.textContent = `× ${this.lives}`;
    const holesEl = document.getElementById('hud-holes');
    if (holesEl) holesEl.textContent = String(this.dugHoles.size);
    document.getElementById('hud-guards').textContent = `${this.guardRecords.filter((g) => !g.eaten).length}`;
    const fp = this._getCurrentFloorProfile();
    const activeDeg = this.mode === 'PREVIEW'
      ? (this.customPitchDeg ?? 36)
      : this.isFirstPerson
        ? 0
        : (this.customPitchDeg ?? (fp ? fp.pitchDeg : 30));

    document.getElementById('hud-compass').textContent =
      this.mode === 'PREVIEW'
        ? `정찰 · ${COMPASS_LABELS[this.yawStep]}`
        : fp
          ? `${fp.floorNumber}F · ${activeDeg}°`
          : COMPASS_LABELS[this.yawStep];
    document.getElementById('angle-mode-label').textContent = `${activeDeg}°`;

    if (this.fpsCompassEl) {
      const floorNum = fp ? fp.floorNumber : 1;
      const compassText = this.player.facing.compass || this.player.facing.label;
      this.fpsCompassEl.textContent =
        this.wolfModeTimer > 0 && floorNum > 1
          ? `${floorNum}F 울펜 3D · ${this.wolfModeTimer.toFixed(1)}s · ${compassText}`
          : `1F 미로 · ${compassText}`;
    }

    // v4.0: 2~4층 울펜슈타인 3D 특수 버튼 상태 동기화 (1층 잠금 / 2층+ 활성 / 발동 중 타이머)
    const canUseWolfFloor = this.mode === 'PLAYING' && this.currentFloorIndex > 0;
    const isWolfOn = this.wolfModeTimer > 0 && this.currentFloorIndex > 0;
    if (this.wolfModeBtnEl) {
      this.wolfModeBtnEl.classList.toggle('is-wolf-active', isWolfOn);
      this.wolfModeBtnEl.classList.toggle('is-ready', canUseWolfFloor && !isWolfOn && this.wolfCharges > 0);
      this.wolfModeBtnEl.classList.toggle('is-locked', !canUseWolfFloor || (!isWolfOn && this.wolfCharges <= 0));
      this.wolfModeBtnEl.setAttribute('aria-pressed', String(isWolfOn));
    }
    if (this.wolfModeLabelEl) {
      if (isWolfOn) {
        this.wolfModeLabelEl.textContent = `울펜 ${this.wolfModeTimer.toFixed(1)}s`;
      } else if (!canUseWolfFloor) {
        this.wolfModeLabelEl.textContent = `1F기본(×${this.wolfCharges})`;
      } else {
        this.wolfModeLabelEl.textContent = `울펜 ×${this.wolfCharges}`;
      }
    }
    if (this.mobileWolfBtnEl) {
      this.mobileWolfBtnEl.classList.toggle('is-wolf-active', isWolfOn);
      this.mobileWolfBtnEl.classList.toggle('is-ready', canUseWolfFloor && !isWolfOn && this.wolfCharges > 0);
    }

    const autoOrbitBtn = document.getElementById('auto-orbit-btn');
    if (autoOrbitBtn) {
      autoOrbitBtn.classList.toggle('is-active', this.autoOrbitEnabled);
      autoOrbitBtn.setAttribute('aria-pressed', String(this.autoOrbitEnabled));
    }

    const cutBtn = document.getElementById('cutaway-toggle-btn');
    cutBtn.classList.toggle('is-active', this.autoCutawayEnabled);
    cutBtn.setAttribute('aria-pressed', String(this.autoCutawayEnabled));
    document.getElementById('cutaway-label').textContent = this.autoCutawayEnabled ? '투시 ON' : '투시 OFF';

    const bgmBtn = document.getElementById('bgm-toggle-btn');
    if (bgmBtn) {
      const bgmOn = (window.GameAudio?.isBgmEnabled?.() ?? true) && !(window.GameAudio?.isMuted?.() ?? false);
      bgmBtn.classList.toggle('is-active', bgmOn);
      bgmBtn.style.opacity = bgmOn ? '1' : '0.52';
      bgmBtn.setAttribute('aria-pressed', String(bgmOn));
    }

    const soundBtn = document.getElementById('sound-toggle-btn');
    if (soundBtn) {
      const isMuted = window.GameAudio?.isMuted?.() ?? false;
      soundBtn.textContent = isMuted ? '🔇' : '🔊';
      soundBtn.setAttribute('aria-pressed', String(!isMuted));
    }

    const pauseBtn = document.getElementById('pause-btn');
    if (pauseBtn) {
      pauseBtn.textContent = this.mode === 'PAUSED' ? '▶' : '⏸';
    }

    document.getElementById('info-dims').textContent =
      `${this.levelData.width}×${this.levelData.depth} · ${this.levelData.floorAngles.length}F · ${this.levelData.slabThickness || 1}겹`;
    document.getElementById('info-theme').textContent = this.activeTheme.name;
    document.getElementById('info-facing').textContent = this.player.facing.label;
    const stateEl = document.getElementById('info-state');
    if (stateEl) stateEl.textContent = STATE_LABELS[this.player.state] || this.player.state;
    const digEl = document.getElementById('info-dig-status');
    if (digEl) {
      digEl.textContent = this.currentDigTarget.valid ? '파기 가능 (2연타/Space)' : '불가';
      digEl.style.color = this.currentDigTarget.valid ? '#fde047' : '#94a3b8';
    }
    const bestEl = document.getElementById('info-best-score');
    if (bestEl) {
      bestEl.textContent = String(this.highScore).padStart(6, '0');
    }
    const clearedEl = document.getElementById('info-cleared');
    if (clearedEl) {
      const cnt = this.progress?.clearedCount ?? (this.progress?.clearedStages?.length || 0);
      clearedEl.textContent = `${cnt} / ${TOTAL_IMPLEMENTED_STAGES_3D}`;
    }

    // 5단계: 모바일 터치 컨트롤 1층(제자리 좌/우 90° 회전) ↔ 2층+(4방향 이동·땅 파기) 직관 표시 동기화
    if (this.mobileControlsEl) {
      const fpsTouchMode = this.isFirstPerson && this.mode === 'PLAYING';
      this.mobileControlsEl.classList.toggle('is-fps-mode', fpsTouchMode);
      if (this.mobileLeftBtn) {
        this.mobileLeftBtn.textContent = fpsTouchMode ? '↶' : '◀';
        this.mobileLeftBtn.setAttribute('aria-label', fpsTouchMode ? '제자리 왼쪽 90도 회전' : '왼쪽으로 이동');
      }
      if (this.mobileRightBtn) {
        this.mobileRightBtn.textContent = fpsTouchMode ? '↷' : '▶';
        this.mobileRightBtn.setAttribute('aria-label', fpsTouchMode ? '제자리 오른쪽 90도 회전' : '오른쪽으로 이동');
      }
    }
  }

  showBanner(text) {
    if (!this.statusBanner) return;
    this.statusBanner.textContent = text;
    this.statusBanner.classList.add('visible');
    if (this.bannerTimer) clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => {
      this.statusBanner.classList.remove('visible');
    }, 3600);
  }

  /**
   * 10. 메인 60fps 렌더링 + 60Hz 고정 물리 루프
   */
  _animate() {
    requestAnimationFrame(this._animate);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;

    // 지형 파악(Preview) 카운트다운 및 자동 360° 천천히 선회
    if (this.mode === 'PREVIEW') {
      this.previewTimer -= dt;
      if (!this.previewManualControl && !this.dragState.active) {
        this.targetYaw += dt * 0.55;
      }
      this._updatePreviewUI();
      if (this.previewTimer <= 0) {
        this.startPlayingFromPreview();
      }
    }

    // 60Hz 고정 타임스텝 물리 업데이트
    if (this.mode === 'PLAYING') {
      this.accumulator += dt;
      while (this.accumulator >= FIXED_DT) {
        this._stepPhysics(FIXED_DT);
        this.accumulator -= FIXED_DT;
      }
      // 안 보이는 면으로 이동 시 스마트 자동 오빗 카메라 회전
      this._updateAutoOrbit(dt);
    }

    // 플레이어 메시·애니메이션·드롭 링·조준기·2층+ WASD 3D 배지 갱신
    this._updatePlayerVisuals();
    this._updateWasdGuides(elapsed);
    this._updateEffects(dt);

    // 통합 카메라 보간기: 1층 0° 완전 1인칭 ↔ 2층+ 15°/45°/60° 피라미드 3인칭 매끄러운 전환
    const smooth = 1 - Math.exp(-9.5 * dt);
    const camBlend = 1 - Math.exp(-8.5 * dt);

    // 시야각(FOV) 부드럽게 보간 (1인칭 64° ↔ 3인칭 42°)
    if (Math.abs(this.currentFov - this.targetFov) > 0.05) {
      this.currentFov = THREE.MathUtils.lerp(this.currentFov, this.targetFov, smooth);
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    if (this.isFirstPerson && this.mode === 'PLAYING') {
      // [1층 완전 1인칭 0° 울펜슈타인 카메라]
      this.currentFpsYaw = THREE.MathUtils.lerp(this.currentFpsYaw, this.targetFpsYaw, 1 - Math.exp(-13 * dt));
      const headBob =
        this.player.state === 'WALK' ? Math.sin(this.player.animTime * 1.1) * 0.045 : 0;
      const eyeWorld = this._gridToWorld(this.player.x, this.player.y + 0.3 + headBob, this.player.z);
      const lookDirX = Math.sin(this.currentFpsYaw);
      const lookDirZ = Math.cos(this.currentFpsYaw);

      this._tmpDesiredCamPos.copy(eyeWorld);
      this._tmpDesiredLook.set(eyeWorld.x + lookDirX * 6, eyeWorld.y - 0.05, eyeWorld.z + lookDirZ * 6);

      if (this.playerTorchLight) {
        this.playerTorchLight.position.set(eyeWorld.x + lookDirX * 0.4, eyeWorld.y + 0.1, eyeWorld.z + lookDirZ * 0.4);
      }

      // 1층 사다리 인접 힌트 OR 2~4층 울펜 3D 모드 발밑 낭떠러지/구멍 실시간 경고!
      if (this.fpsLadderHintEl) {
        const gx = Math.round(this.player.x);
        const gy = Math.round(this.player.y);
        const gz = Math.round(this.player.z);
        const fx = gx + this.player.facing.dx;
        const fz = gz + this.player.facing.dz;
        const nearLadder =
          this._isClimbableLadder(gx, gy, gz) ||
          this._isClimbableLadder(fx, gy, fz);

        if (this.currentFloorIndex > 0 && this.wolfModeTimer > 0) {
          const frontInBounds = this._inBounds(fx, gy, fz);
          const frontWall = !frontInBounds || this._isSolidForMovement(fx, gy, fz);
          const frontHasFloor =
            frontInBounds &&
            (this._isSolidForMovement(fx, gy - 1, fz) ||
              this._isClimbableLadder(fx, gy - 1, fz) ||
              this._isClimbableLadder(fx, gy, fz) ||
              this._isRope(fx, gy, fz));
          const frontDropHazard = !frontWall && !frontHasFloor;

          if (frontDropHazard) {
            this.fpsLadderHintEl.hidden = false;
            this.fpsLadderHintEl.classList.add('is-danger');
            this.fpsLadderHintEl.innerHTML = '⚠️ <strong>앞쪽 낭떠러지 / 구멍 주의!</strong> (<kbd>Space</kbd> 앞 파기 · <kbd>F</kbd> 3인칭 복귀)';
          } else if (nearLadder) {
            this.fpsLadderHintEl.hidden = false;
            this.fpsLadderHintEl.classList.remove('is-danger');
            this.fpsLadderHintEl.innerHTML = '🪜 사다리 발견! <kbd>↑</kbd> 등반 / <kbd>↓</kbd> 하강 · <kbd>F</kbd> 3인칭 복귀';
          } else {
            this.fpsLadderHintEl.hidden = true;
            this.fpsLadderHintEl.classList.remove('is-danger');
          }
        } else {
          this.fpsLadderHintEl.classList.remove('is-danger');
          this.fpsLadderHintEl.hidden = !nearLadder;
          if (nearLadder) {
            this.fpsLadderHintEl.innerHTML = '🪜 사다리 발견! <kbd>↑</kbd>를 길게 눌러 2층으로 올라가세요';
          }
        }
      }
    } else {
      // [정찰(Preview) 또는 2층+ (15° / 45° / 60°) 피라미드 3인칭 카메라]
      if (this.playerRig) {
        const fp = this._getCurrentFloorProfile();
        // 낮은 층(15°)일수록 플레이어를 바짝 추적해 정면 질주감 강화, 옥상(60°)일수록 전체 조망
        const trackRatio = this.mode === 'PREVIEW' ? 0 : fp && fp.pitchDeg <= 20 ? 0.72 : fp && fp.pitchDeg <= 45 ? 0.46 : 0.25;
        this._tmpTargetPos.copy(this.baseCameraTarget).lerp(this.playerRig.root.position, trackRatio);
        this.cameraTarget.lerp(this._tmpTargetPos, 1 - Math.exp(-6.5 * dt));
      }

      this.currentYaw = THREE.MathUtils.lerp(this.currentYaw, this.targetYaw, smooth);
      this.currentPitch = THREE.MathUtils.lerp(this.currentPitch, this.targetPitch, smooth);
      this.currentDistance = THREE.MathUtils.lerp(this.currentDistance, this.targetDistance, smooth);

      const horizR = Math.cos(this.currentPitch) * this.currentDistance;
      this._tmpDesiredCamPos.set(
        this.cameraTarget.x + Math.sin(this.currentYaw) * horizR,
        this.cameraTarget.y + Math.sin(this.currentPitch) * this.currentDistance,
        this.cameraTarget.z + Math.cos(this.currentYaw) * horizR
      );
      this._tmpDesiredLook.copy(this.cameraTarget);
    }

    if (!this.camBlendReady) {
      this.smoothCamPos.copy(this._tmpDesiredCamPos);
      this.smoothCamLook.copy(this._tmpDesiredLook);
      this.camBlendReady = true;
    } else {
      this.smoothCamPos.lerp(this._tmpDesiredCamPos, camBlend);
      this.smoothCamLook.lerp(this._tmpDesiredLook, camBlend);
    }
    this.camera.position.copy(this.smoothCamPos);
    if (this.cameraShake > 0.002) {
      const s = this.cameraShake * 0.42;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
      this.camera.position.z += (Math.random() - 0.5) * s;
    }
    this.camera.lookAt(this.smoothCamLook);

    // 1층~옥상 상시 북쪽 고정 미로 레이더 갱신
    this._drawMazeRadar();

    // 3D 금괴 부유 및 회전 애니메이션
    for (const g of this.goldItems) {
      if (g.collected || g.carriedBy) continue;
      g.gem.rotation.y = elapsed * 1.8 + g.phase;
      g.group.position.y = g.baseY + Math.sin(elapsed * 2.6 + g.phase) * 0.08;
      g.halo.rotation.z = -elapsed * 1.4;
    }

    // 3D 울펜슈타인 충전 특수 아이템 박스('W') 회전·부유 애니메이션
    for (const wi of this.wolfItems) {
      if (wi.collected) continue;
      wi.cube.rotation.y = elapsed * 2.4 + wi.phase;
      wi.cube.rotation.x = Math.sin(elapsed * 1.9 + wi.phase) * 0.28;
      wi.group.position.y = wi.baseY + Math.sin(elapsed * 3.1 + wi.phase) * 0.1;
      wi.halo.rotation.z = elapsed * 2.1;
    }

    // 2·3층 히든 박스 시크릿 힌트 링 맥동 & 발견된 '?' 박스 회전 애니메이션
    for (const hb of this.hiddenBoxes) {
      if (hb.consumed) continue;
      if (!hb.revealed && hb.hintRing.visible) {
        const p = 0.88 + Math.sin(elapsed * 3.8 + hb.phase) * 0.14;
        hb.hintRing.scale.setScalar(p);
        hb.hintRing.rotation.z = elapsed * 0.9;
      } else if (hb.revealed && hb.boxGroup.visible) {
        hb.cube.rotation.y = elapsed * 2.2 + hb.phase;
        hb.cube.rotation.x = Math.sin(elapsed * 1.8 + hb.phase) * 0.2;
        hb.boxGroup.position.y = hb.baseY + Math.sin(elapsed * 3.2 + hb.phase) * 0.1;
        hb.halo.rotation.z = -elapsed * 2.0;
      }
    }

    // 공간이동 워프 빛기둥 페이드아웃 갱신
    for (let i = this.warpBeams.length - 1; i >= 0; i -= 1) {
      const wb = this.warpBeams[i];
      wb.life -= dt;
      if (wb.life <= 0) {
        this.worldGroup.remove(wb.mesh);
        wb.mesh.material.dispose();
        this.warpBeams.splice(i, 1);
      } else {
        const ratio = wb.life / wb.maxLife;
        wb.mesh.material.opacity = ratio * 0.72;
        wb.mesh.rotation.y += dt * 4.5;
        wb.mesh.scale.set(1 + (1 - ratio) * 0.45, 1, 1 + (1 - ratio) * 0.45);
      }
    }

    // 탈출 사다리 활성화 빛기둥 맥동
    if (this.escapeActive) {
      for (const entry of this.escapeEntries) {
        if (entry.beam) {
          entry.beam.rotation.y = elapsed * 1.6;
          entry.beam.scale.x = 1 + Math.sin(elapsed * 4.5) * 0.08;
          entry.beam.scale.z = 1 + Math.sin(elapsed * 4.5) * 0.08;
        }
      }
    }

    // 발밑 위치 링 맥동 (살아있는 가드 링만 맥동; 가드 위치는 _updateGuards에서 실시간 갱신)
    const pulse = 1 + Math.sin(elapsed * 4.0) * 0.08;
    if (this.playerDropRing) {
      this.playerDropRing.scale.setScalar(pulse);
    }
    for (const gr of this.guardRecords) {
      if (gr.eaten) continue;
      gr.ring.scale.setScalar(1 + Math.sin(elapsed * 4.4 + gr.phase) * 0.08);
    }

    // 굴착 조준기 맥동
    if (this.digPreviewGroup && this.digPreviewGroup.visible) {
      this.digPreviewGroup.scale.setScalar(1 + Math.sin(elapsed * 6.0) * 0.025);
    }

    // Auto-Cutaway 전면 벽돌 시야 확보 업데이트 (1인칭 모드에서는 불필요하므로 해제)
    if (this.isFirstPerson && this.mode === 'PLAYING') {
      for (const rec of this.brickRecords) {
        if (rec.isFaded && !rec.isDug) {
          rec.isFaded = false;
          rec.mesh.material = rec.opaqueMat;
          rec.cap.visible = true;
          rec.outline.material = this.mat.brickEdge;
        }
      }
      this.lastFadedCount = 0;
    } else {
      this._updateAutoCutaway();
    }

    // 상태·조준 HUD 실시간 동기화 (가벼운 텍스트 갱신)
    const stateEl = document.getElementById('info-state');
    if (stateEl) stateEl.textContent = STATE_LABELS[this.player.state] || this.player.state;
    const facingEl = document.getElementById('info-facing');
    if (facingEl) facingEl.textContent = this.player.facing.label;
    const digEl = document.getElementById('info-dig-status');
    if (digEl) {
      digEl.textContent = this.currentDigTarget.valid ? '파기 가능 (2연타/Space)' : '불가';
      digEl.style.color = this.currentDigTarget.valid ? '#fde047' : '#94a3b8';
    }
    const holesEl = document.getElementById('hud-holes');
    if (holesEl) holesEl.textContent = String(this.dugHoles.size);

    // 적응형 BGM 상태 동기화 (울펜 3D 다이나믹 / 파워 업템포 / 로드러너 클래식 자동 전환)
    this._syncBgmState(false);

    this.renderer.render(this.scene, this.camera);
  }

  /**
   * 현재 게임 상태와 시점에 따라 적응형 배경음악(BGM) 테마를 자동 전환합니다.
   * - 1층 1인칭 또는 2~4층 울펜 3D 특수 모드: 'wolf' (다이나믹 신스웨이브)
   *   └ 빨간 파워 모드 발동 중이면 'wolf-power' (업템포 추격전 변주)
   * - 2~4층 기본 로드러너 3인칭 또는 정찰 화면(PREVIEW): 'classic' (따뜻한 클래식 칩튠)
   * - 미니게임 진행 중: 'classic' + 은은한 덕킹(미니게임 효과음 강조)
   * - 일시정지/클리어/사망/게임오버: 'none' (정지)
   */
  _syncBgmState(force = false) {
    if (!window.GameAudio || typeof window.GameAudio.setBgmTheme !== 'function') return;

    let desiredTheme = 'none';
    let shouldDuck = false;

    if (this.mode === 'PLAYING') {
      if (this.isFirstPerson) {
        desiredTheme = this.powerTimer > 0 ? 'wolf-power' : 'wolf';
      } else {
        desiredTheme = 'classic';
      }
    } else if (this.mode === 'PREVIEW') {
      desiredTheme = 'classic';
      shouldDuck = false;
    } else if (this.mode === 'MINIGAME') {
      desiredTheme = 'classic';
      shouldDuck = true;
    } else {
      // PAUSED, CLEAR, DEAD, GAME_OVER
      desiredTheme = 'none';
      shouldDuck = false;
    }

    const sig = `${desiredTheme}|${shouldDuck ? 1 : 0}`;
    if (!force && sig === this._lastBgmSignature) return;
    this._lastBgmSignature = sig;

    window.GameAudio.setBgmTheme(desiredTheme);
    if (typeof window.GameAudio.setBgmDucking === 'function') {
      window.GameAudio.setBgmDucking(shouldDuck);
    }

    // BGM 버튼에 현재 테마 상태 반영 (툴팁 + 접근성/테스트용 data 속성)
    const bgmBtn = document.getElementById('bgm-toggle-btn');
    if (bgmBtn) {
      const bgmOn = (window.GameAudio?.isBgmEnabled?.() ?? true) && !(window.GameAudio?.isMuted?.() ?? false);
      const effectiveTheme = bgmOn ? desiredTheme : 'off';
      bgmBtn.dataset.bgmTheme = effectiveTheme;
      const themeLabelMap = {
        wolf: '울펜 3D 다이나믹',
        'wolf-power': '울펜 3D 파워 업템포',
        classic: '로드러너 클래식',
        none: '대기 중',
        off: '꺼짐'
      };
      bgmBtn.title = `적응형 배경음악 (${themeLabelMap[effectiveTheme] || effectiveTheme}) · 단축키 B`;
    }
  }
}

/** WebGL 안전 부트스트랩 */
try {
  new Cube3DWorldEngine();
} catch (err) {
  console.error('Cube 3D 초기화 오류:', err);
  const overlay = document.getElementById('error-overlay');
  const msg = document.getElementById('error-message');
  if (overlay && msg) {
    msg.textContent = `3D 렌더링 초기화 중 문제가 발생했습니다: ${err.message}`;
    overlay.hidden = false;
  }
}
