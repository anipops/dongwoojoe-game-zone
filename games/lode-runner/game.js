/**
 * games/lode-runner/game.js
 * ============================================================================
 * Lode Runner 3D: Neon Vault — Three.js 3D 렌더러 & 핵심 게임 엔진 (2단계)
 * ----------------------------------------------------------------------------
 * 주요 구성 요소:
 * 1. Scene & Lighting: WebGLRenderer(ACESFilmicToneMapping, 소프트 그림자),
 *    배경 네온 그리드 월(CanvasTexture), 5개 챕터 컬러 테마 실시간 전환
 * 2. Procedural 3D Assets: 입체 벽돌(#), 장갑 블록(@), 메탈 사다리(H/S),
 *    네온 에너지 로프(-), 회전하는 3D 금괴(G), 관절형 3D 러너 캐릭터
 * 3. VFX & Particles: 땅 파기 3D 레이저 빔, 파편 큐브 물리 파티클, 재생 경고 깜빡임
 * 4. Player State Machine: 고정 타임스텝(60Hz) 물리, 사다리/로프 스냅, 낙하,
 *    땅 파기 & 벽돌 재생/압사 판정, 모든 금괴 수집 시 탈출 사다리 활성화
 * 5. Dual Input & Dynamic Camera: PC 키보드(WASD/방향키/Z/X/Q/E/V/P/R) +
 *    모바일 멀티터치 가상 패드 + 2.5D 정면 ↔ 3D 추적 카메라 부드러운 전환
 * ============================================================================
 */

import * as THREE from 'three';
import {
  COLS,
  ROWS,
  TILE,
  CHAPTER_THEMES,
  TOTAL_IMPLEMENTED_STAGES,
  TOTAL_PLANNED_STAGES,
  getChapterThemeByIndex,
  getStageMeta,
  parseStage
} from './levels.js';

const GAME_ID = 'lode-runner';

/** 고정 물리 시뮬레이션 상수 */
const FIXED_DT = 1 / 60;
const WALK_SPEED = 6.0;
const CLIMB_SPEED = 4.8;
const ROPE_SPEED = 5.6;
const FALL_SPEED = 8.8;
const SNAP_SPEED = 16.0;
const DIG_DURATION = 0.2;
const HOLE_DURATION = 6.0;
const HOLE_WARN_TIME = 1.5;
const STAGE_INTRO_GRACE = 5.0; // 시작 직후 첫 조작 전까지 최대 5초간 가드 대기(움직이면 즉시 시작)
const GOLD_SCORE = 250;
const STAGE_CLEAR_BONUS = 1500;

/** 적(Guard) AI 물리 및 함정 상수 */
const GUARD_WALK_SPEED = 3.35;
const GUARD_CLIMB_SPEED = 2.85;
const GUARD_ROPE_SPEED = 3.1;
const GUARD_FALL_SPEED = 7.8;
const GUARD_TRAP_TIME = 3.2;
const GUARD_CLIMB_OUT_TIME = 0.5;
const GUARD_RESPAWN_TIME = 1.5;
const GUARD_TRAP_SCORE = 100;
const GUARD_CRUSH_SCORE = 150;

/**
 * 그리드 좌표 (col, row) → Three.js 월드 좌표 변환
 * - X축: 0 ~ 27 → -13.5 ~ +13.5 (오른쪽이 +X)
 * - Y축: 0 ~ 15 → +7.5 ~ -7.5 (위쪽이 +Y)
 */
function toWorldX(col) {
  return col - (COLS - 1) / 2;
}

function toWorldY(row) {
  return (ROWS - 1) / 2 - row;
}

/**
 * 숫자 RGB 헥스(0xRRGGBB)를 CSS 문자열('#rrggbb')로 변환
 */
function hexToCss(hex) {
  return `#${(hex >>> 0).toString(16).padStart(6, '0')}`;
}

/**
 * Three.js PMREM 기반 프로시저럴 스튜디오 환경맵 생성
 * - 외부 HDRI 파일 없이도 금속성 바닥, 사다리, 금괴, 헬멧, 가드 갑옷이
 *   검게 죽지 않고 부드러운 스튜디오 광택을 반사하도록 만듭니다.
 */
function createStudioEnvMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x16243d);

  // 상단 소프트박스 조명 패널
  const topLight = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 24),
    new THREE.MeshBasicMaterial({ color: 0xe0f2fe, side: THREE.DoubleSide })
  );
  topLight.position.set(0, 12, 0);
  topLight.rotation.x = Math.PI / 2;
  envScene.add(topLight);

  // 좌·우 네온 림 패널
  const leftPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 12),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide })
  );
  leftPanel.position.set(-14, 2, 4);
  leftPanel.rotation.y = Math.PI / 2;
  envScene.add(leftPanel);

  const rightPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 12),
    new THREE.MeshBasicMaterial({ color: 0xfde68a, side: THREE.DoubleSide })
  );
  rightPanel.position.set(14, 2, 4);
  rightPanel.rotation.y = -Math.PI / 2;
  envScene.add(rightPanel);

  // 전면 보조 반사판
  const frontPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(22, 12),
    new THREE.MeshBasicMaterial({ color: 0x94a3b8, side: THREE.DoubleSide })
  );
  frontPanel.position.set(0, 1, 14);
  frontPanel.rotation.y = Math.PI;
  envScene.add(frontPanel);

  const renderTarget = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return renderTarget;
}

/**
 * 모던 3D 조적 벽돌(#)용 절차적 컬러맵 + 범프(요철)맵 생성
 * - 2단 엇갈린 벽돌 패턴, 입체 베벨 하이라이트, 어두운 줄눈, 미세 네온 회로선 표현
 */
function createBrickTextures(theme) {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  const baseColor = new THREE.Color(theme.brickHex);
  const brightColor = baseColor.clone().offsetHSL(0, 0.04, 0.14);
  const darkColor = baseColor.clone().offsetHSL(0, 0.02, -0.1);
  const mortarCss = theme.brickMortarHex || '#0d1b2a';
  const accentCss = hexToCss(theme.brickEdgeHex);

  // 1) 줄눈(모르타르) 배경 채우기
  cCtx.fillStyle = mortarCss;
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#181818';
  bCtx.fillRect(0, 0, size, size);

  // 2) 2단 엇갈린 조적 벽돌 블록 그리기
  const rows = 4;
  const rowH = size / rows;
  const gap = 8;

  for (let r = 0; r < rows; r += 1) {
    const y = r * rowH;
    const offset = r % 2 === 1 ? size * 0.25 : 0;
    const brickW = size / 2;

    for (let i = -1; i <= 2; i += 1) {
      const bx = i * brickW + offset + gap / 2;
      const by = y + gap / 2;
      const bw = brickW - gap;
      const bh = rowH - gap;

      // 각 벽돌마다 미묘한 명암 변화를 주어 자연스러운 입체감 구현
      const toneShift = ((r * 7 + (i + 2) * 13) % 5) * 0.018 - 0.036;
      const tileCol = baseColor.clone().offsetHSL(0, 0, toneShift);
      const grad = cCtx.createLinearGradient(bx, by, bx, by + bh);
      grad.addColorStop(0, `#${tileCol.clone().offsetHSL(0, 0, 0.09).getHexString()}`);
      grad.addColorStop(0.55, `#${tileCol.getHexString()}`);
      grad.addColorStop(1, `#${tileCol.clone().offsetHSL(0, 0, -0.07).getHexString()}`);

      cCtx.fillStyle = grad;
      cCtx.fillRect(bx, by, bw, bh);

      // 상단·좌측 밝은 베벨 하이라이트
      cCtx.fillStyle = `#${brightColor.getHexString()}`;
      cCtx.globalAlpha = 0.55;
      cCtx.fillRect(bx, by, bw, 4);
      cCtx.fillRect(bx, by, 4, bh);

      // 하단·우측 깊은 베벨 음영
      cCtx.fillStyle = `#${darkColor.getHexString()}`;
      cCtx.globalAlpha = 0.72;
      cCtx.fillRect(bx, by + bh - 4, bw, 4);
      cCtx.fillRect(bx + bw - 4, by, 4, bh);
      cCtx.globalAlpha = 1;

      // 범프맵: 벽돌 몸통은 높게(밝게), 줄눈은 낮게(어둡게)
      bCtx.fillStyle = '#d8d8d8';
      bCtx.fillRect(bx, by, bw, bh);
      bCtx.fillStyle = '#ffffff';
      bCtx.fillRect(bx + 2, by + 2, bw - 4, 4);
      bCtx.fillStyle = '#909090';
      bCtx.fillRect(bx, by + bh - 3, bw, 3);
    }

    // 수평 줄눈 중앙에 은은한 네온 에너지 라인
    cCtx.fillStyle = accentCss;
    cCtx.globalAlpha = 0.28;
    cCtx.fillRect(0, y + rowH - 2, size, 2);
    cCtx.globalAlpha = 1;
  }

  // 상단 플랫폼 엣지 하이라이트 띠
  cCtx.fillStyle = accentCss;
  cCtx.globalAlpha = 0.52;
  cCtx.fillRect(0, 0, size, 6);
  cCtx.globalAlpha = 1;

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.anisotropy = 4;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = 4;

  return { colorMap, bumpMap };
}

/**
 * 파괴 불가능한 티타늄 기반암(@)용 절차적 산업용 장갑 플레이트 텍스처 생성
 * - 벽돌(#)과 0.1초 만에 구분되는 4코너 리벳 + X 보강 리브 + 밝은 메탈 프레임
 */
function createSolidTextures(theme) {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  const base = new THREE.Color(theme.solidHex);
  const light = base.clone().offsetHSL(0, 0, 0.14);
  const dark = base.clone().offsetHSL(0, 0, -0.14);

  // 베이스 메탈 판
  const grad = cCtx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, `#${light.getHexString()}`);
  grad.addColorStop(0.5, `#${base.getHexString()}`);
  grad.addColorStop(1, `#${dark.getHexString()}`);
  cCtx.fillStyle = grad;
  cCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#9a9a9a';
  bCtx.fillRect(0, 0, size, size);

  // 외곽 장갑 프레임
  cCtx.strokeStyle = '#cbd5e1';
  cCtx.globalAlpha = 0.45;
  cCtx.lineWidth = 10;
  cCtx.strokeRect(10, 10, size - 20, size - 20);
  cCtx.globalAlpha = 1;

  bCtx.strokeStyle = '#ececec';
  bCtx.lineWidth = 12;
  bCtx.strokeRect(10, 10, size - 20, size - 20);

  // 내부 오목 패널
  cCtx.fillStyle = `#${dark.getHexString()}`;
  cCtx.globalAlpha = 0.55;
  cCtx.fillRect(30, 30, size - 60, size - 60);
  cCtx.globalAlpha = 1;

  // 대각선 X 보강 리브
  cCtx.strokeStyle = `#${light.getHexString()}`;
  cCtx.lineWidth = 14;
  cCtx.beginPath();
  cCtx.moveTo(42, 42);
  cCtx.lineTo(size - 42, size - 42);
  cCtx.moveTo(size - 42, 42);
  cCtx.lineTo(42, size - 42);
  cCtx.stroke();

  bCtx.strokeStyle = '#e0e0e0';
  bCtx.lineWidth = 14;
  bCtx.beginPath();
  bCtx.moveTo(42, 42);
  bCtx.lineTo(size - 42, size - 42);
  bCtx.moveTo(size - 42, 42);
  bCtx.lineTo(42, size - 42);
  bCtx.stroke();

  // 네 모서리 금속 리벳 볼트
  const rivets = [
    [28, 28],
    [size - 28, 28],
    [28, size - 28],
    [size - 28, size - 28]
  ];
  rivets.forEach(([rx, ry]) => {
    cCtx.fillStyle = '#e2e8f0';
    cCtx.beginPath();
    cCtx.arc(rx, ry, 9, 0, Math.PI * 2);
    cCtx.fill();
    cCtx.fillStyle = '#475569';
    cCtx.beginPath();
    cCtx.arc(rx + 2, ry + 2, 4, 0, Math.PI * 2);
    cCtx.fill();

    bCtx.fillStyle = '#ffffff';
    bCtx.beginPath();
    bCtx.arc(rx, ry, 9, 0, Math.PI * 2);
    bCtx.fill();
  });

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.anisotropy = 4;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = 4;

  return { colorMap, bumpMap };
}

/**
 * 배경 사이버 볼트 벽면용 CanvasTexture 생성 (외부 이미지 파일 불필요)
 * @param {string} accentColor - CSS 헥스 컬러
 */
function createVaultGridTexture(accentColor) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  // 지나치게 어두운 블랙 대신 깊이감 있는 다크 네이비 패널
  const grad = ctx.createLinearGradient(0, 0, 256, 256);
  grad.addColorStop(0, '#0c182e');
  grad.addColorStop(1, '#081122');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = accentColor;
  ctx.globalAlpha = 0.16;
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, 252, 252);

  ctx.globalAlpha = 0.08;
  ctx.lineWidth = 1;
  for (let i = 64; i < 256; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }

  // 모서리 미세 테크 마커
  ctx.fillStyle = accentColor;
  ctx.globalAlpha = 0.22;
  ctx.fillRect(8, 8, 6, 6);
  ctx.fillRect(242, 8, 6, 6);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(16, 10);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Safari 등 closedby="any" 미지원 브라우저용 다이얼로그 외부 클릭 닫기 폴백
 */
function installDialogLightDismissFallback(dialog) {
  if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;
  let pressedOutside = false;
  const isOutside = (e) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  dialog.addEventListener('pointerdown', (e) => {
    pressedOutside = isOutside(e);
  });
  dialog.addEventListener('pointerup', (e) => {
    if (pressedOutside && isOutside(e)) {
      dialog.close();
    }
    pressedOutside = false;
  });
}

/**
 * PC 키보드 + 모바일 멀티터치 통합 입력 관리자
 * - 키보드와 터치 입력 소스를 분리해 한쪽을 떼더라도 다른 쪽 입력이 유지됩니다.
 */
class InputManager {
  constructor(onQuickAction) {
    this.onQuickAction = onQuickAction;
    this.keyState = { left: false, right: false, up: false, down: false };
    this.touchDirs = new Map(); // pointerId -> dir ('left'|'right'|'up'|'down')
    this.digBuffer = { dir: 0, timer: 0 };

    this.dpadEl = document.getElementById('dpad-cluster');
    this.digLeftBtn = document.getElementById('dig-left-btn');
    this.digRightBtn = document.getElementById('dig-right-btn');
    this.dpadButtons = new Map();

    if (this.dpadEl) {
      this.dpadEl.querySelectorAll('[data-dir]').forEach((btn) => {
        this.dpadButtons.set(btn.getAttribute('data-dir'), btn);
      });
    }

    this._bindKeyboard();
    this._bindTouchControls();
  }

  _unlockAudio() {
    if (window.GameAudio) {
      window.GameAudio.unlock();
    }
  }

  _bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      const code = e.code;
      const isModalOpen = Boolean(document.querySelector('dialog[open]'));

      // 모달이 열려 있을 때 R/P 단축키의 예외 처리
      if (isModalOpen) {
        if (code === 'KeyR' && document.getElementById('stage-fail-dialog')?.open) {
          e.preventDefault();
          this.onQuickAction('retry');
        }
        return;
      }

      this._unlockAudio();

      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }

      if (code === 'ArrowLeft' || code === 'KeyA') this.keyState.left = true;
      if (code === 'ArrowRight' || code === 'KeyD') this.keyState.right = true;
      if (code === 'ArrowUp' || code === 'KeyW') this.keyState.up = true;
      if (code === 'ArrowDown' || code === 'KeyS') this.keyState.down = true;

      if (!e.repeat) {
        if (code === 'KeyZ' || code === 'KeyQ') {
          this.queueDig(-1);
        } else if (code === 'KeyX' || code === 'KeyE') {
          this.queueDig(1);
        } else if (code === 'KeyV') {
          this.onQuickAction('toggleCamera');
        } else if (code === 'KeyP') {
          this.onQuickAction('togglePause');
        } else if (code === 'KeyR') {
          this.onQuickAction('restart');
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      const code = e.code;
      if (code === 'ArrowLeft' || code === 'KeyA') this.keyState.left = false;
      if (code === 'ArrowRight' || code === 'KeyD') this.keyState.right = false;
      if (code === 'ArrowUp' || code === 'KeyW') this.keyState.up = false;
      if (code === 'ArrowDown' || code === 'KeyS') this.keyState.down = false;
    });

    window.addEventListener('blur', () => {
      this.clearAll();
    });
  }

  /**
   * D-Pad 내 포인터 좌표를 4방향(상/하/좌/우)으로 판별해
   * 엄지손가락을 떼지 않고 드래그해도 방향이 자연스럽게 전환됩니다.
   */
  _resolveDpadDirection(clientX, clientY) {
    if (!this.dpadEl) return null;
    const rect = this.dpadEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist < 10) return null;

    if (Math.abs(dx) > Math.abs(dy)) {
      return dx < 0 ? 'left' : 'right';
    }
    return dy < 0 ? 'up' : 'down';
  }

  _syncDpadVisuals() {
    const activeDirs = new Set(this.touchDirs.values());
    this.dpadButtons.forEach((btn, dir) => {
      btn.classList.toggle('is-pressed', activeDirs.has(dir));
    });
  }

  _bindTouchControls() {
    if (this.dpadEl) {
      const updatePointer = (e) => {
        const dir = this._resolveDpadDirection(e.clientX, e.clientY);
        if (dir) {
          this.touchDirs.set(e.pointerId, dir);
        } else {
          this.touchDirs.delete(e.pointerId);
        }
        this._syncDpadVisuals();
      };

      const releasePointer = (e) => {
        this.touchDirs.delete(e.pointerId);
        this._syncDpadVisuals();
      };

      this.dpadEl.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this._unlockAudio();
        try {
          this.dpadEl.setPointerCapture(e.pointerId);
        } catch (_err) {
          // 일부 브라우저 환경 예외 무시
        }
        updatePointer(e);
      });

      this.dpadEl.addEventListener('pointermove', (e) => {
        if (!this.touchDirs.has(e.pointerId) && e.buttons === 0) return;
        e.preventDefault();
        updatePointer(e);
      });

      this.dpadEl.addEventListener('pointerup', releasePointer);
      this.dpadEl.addEventListener('pointercancel', releasePointer);
    }

    const bindDigButton = (btn, dir) => {
      if (!btn) return;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this._unlockAudio();
        btn.classList.add('is-pressed');
        this.queueDig(dir);
      });
      const clearBtn = () => btn.classList.remove('is-pressed');
      btn.addEventListener('pointerup', clearBtn);
      btn.addEventListener('pointercancel', clearBtn);
      btn.addEventListener('pointerleave', clearBtn);
    };

    bindDigButton(this.digLeftBtn, -1);
    bindDigButton(this.digRightBtn, 1);
  }

  queueDig(dir) {
    this.digBuffer.dir = dir;
    this.digBuffer.timer = 0.14;
  }

  consumeDig() {
    const dir = this.digBuffer.dir;
    this.digBuffer.dir = 0;
    this.digBuffer.timer = 0;
    return dir;
  }

  step(dt) {
    if (this.digBuffer.timer > 0) {
      this.digBuffer.timer = Math.max(0, this.digBuffer.timer - dt);
      if (this.digBuffer.timer === 0) {
        this.digBuffer.dir = 0;
      }
    }
  }

  getMovement() {
    const touchValues = Array.from(this.touchDirs.values());
    return {
      left: this.keyState.left || touchValues.includes('left'),
      right: this.keyState.right || touchValues.includes('right'),
      up: this.keyState.up || touchValues.includes('up'),
      down: this.keyState.down || touchValues.includes('down')
    };
  }

  clearAll() {
    this.keyState = { left: false, right: false, up: false, down: false };
    this.touchDirs.clear();
    this._syncDpadVisuals();
    this.digLeftBtn?.classList.remove('is-pressed');
    this.digRightBtn?.classList.remove('is-pressed');
    this.digBuffer.dir = 0;
    this.digBuffer.timer = 0;
  }
}

/**
 * Three.js 기반 Lode Runner 3D 메인 엔진 클래스
 */
class LodeRunnerEngine {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.viewportEl = document.querySelector('.stage-viewport');
    this.shellEl = document.getElementById('game-shell');

    // UI DOM 참조
    this.hudStageLabel = document.getElementById('hud-stage-label');
    this.hudGold = document.getElementById('hud-gold');
    this.hudScore = document.getElementById('hud-score');
    this.hudLives = document.getElementById('hud-lives');
    this.hudHoles = document.getElementById('hud-holes');
    this.hudGuards = document.getElementById('hud-guards');
    this.cameraModeLabel = document.getElementById('camera-mode-label');
    this.cameraToggleBtn = document.getElementById('camera-toggle-btn');
    this.padToggleBtn = document.getElementById('pad-toggle-btn');
    this.soundToggleBtn = document.getElementById('sound-toggle-btn');
    this.soundIcon = document.getElementById('sound-icon');
    this.statusBanner = document.getElementById('status-banner');
    this.statusTimer = 0;

    // 네이티브 <dialog> 참조
    this.pauseDialog = document.getElementById('pause-dialog');
    this.clearDialog = document.getElementById('stage-clear-dialog');
    this.failDialog = document.getElementById('stage-fail-dialog');
    this.stageSelectDialog = document.getElementById('stage-select-dialog');
    this.controlsDialog = document.getElementById('controls-dialog');

    // 게임 진행 상태
    this.currentStageNum = this._loadInitialStage();
    this.selectorChapterIdx = Math.floor((this.currentStageNum - 1) / 30);
    this.themeOverrideIdx = null;
    this.activeTheme = getChapterThemeByIndex(0);
    this.cameraMode = window.GameStorage ? window.GameStorage.getCameraMode() : '2.5d';
    this.score = 0;
    this.lives = 5;
    this.paused = false;
    this.stageEnded = false;
    this.escapeActive = false;
    this.fallSoundPlayed = false;
    this.introGraceTimer = 0;

    // 맵 & 엔티티 상태
    this.levelData = null;
    this.grid = [];
    this.dugHoles = new Map(); // "c,r" -> { col, row, timer, brickGroup, outline, fillBar, trappedGuard }
    this.goldItems = [];
    this.guards = [];
    this.aiField = new Int16Array(COLS * ROWS);
    this.aiFieldTimer = 0;
    this.escapeMeshes = [];
    this.particles = [];
    this.laserBeams = [];

    // 플레이어 상태 머신
    this.player = {
      x: 0,
      y: 0,
      facing: 1,
      state: 'IDLE', // IDLE | WALK | CLIMB | ROPE | FALL | DIG | CLEAR | CRUSHED
      digTimer: 0,
      ropeDropCooldown: 0,
      animPhase: 0
    };

    // 카메라 보간 상태
    this.fitZ = 24;
    this.camCurrentPos = new THREE.Vector3(0, 0, 24);
    this.camCurrentLook = new THREE.Vector3(0, 0, 0);

    // Three.js 리소스 초기화
    this._initThree();
    this._initSharedAssets();
    this._initBackdrop();
    this._initPlayerMesh();
    this._initDigPreview();

    // 입력 및 UI 이벤트 바인딩
    this.input = new InputManager((action) => this._handleQuickAction(action));
    this._bindUIEvents();
    this._syncSoundUI();
    this._syncCameraUI();

    // 첫 스테이지 로드 및 루프 시작
    this.loadStage(this.currentStageNum, { resetScore: false });
    this._exposeDebugHandle();

    this.lastTime = performance.now();
    this.accumulator = 0;
    this._animate = this._animate.bind(this);
    requestAnimationFrame(this._animate);
  }

  _loadInitialStage() {
    if (!window.GameStorage) return 1;
    const progress = window.GameStorage.getGameProgress(GAME_ID, TOTAL_PLANNED_STAGES);
    return Math.max(1, Math.min(TOTAL_IMPLEMENTED_STAGES, progress.lastStage || 1));
  }

  /**
   * 1. Three.js WebGL 렌더러, 씬, 카메라, 조명 구축
   */
  _initThree() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.24;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(this.activeTheme.bgHex);
    // 안개 농도를 낮춰 맵 가장자리 벽돌과 사다리가 뿌옇게 어두워지지 않게 유지
    this.scene.fog = new THREE.FogExp2(this.activeTheme.fogHex, 0.0062);

    // 프로시저럴 스튜디오 환경맵(IBL) 적용 → 금속/장갑/금괴가 검게 죽지 않고 선명하게 반사됨
    this.envTarget = createStudioEnvMap(this.renderer);
    this.scene.environment = this.envTarget.texture;

    const width = Math.max(1, this.viewportEl.clientWidth);
    const height = Math.max(1, this.viewportEl.clientHeight);
    this.camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 160);

    // 균등하고 선명한 3점 + 전역 보강 조명 구성
    this.hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x26354d, 1.45);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xffffff, 2.25);
    this.keyLight.position.set(11, 16, 24);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 68;
    this.keyLight.shadow.camera.left = -18;
    this.keyLight.shadow.camera.right = 18;
    this.keyLight.shadow.camera.top = 12;
    this.keyLight.shadow.camera.bottom = -12;
    this.keyLight.shadow.bias = -0.0005;
    this.scene.add(this.keyLight);

    // 맵 좌측·하단 암부를 부드럽게 밝혀 벽돌과 가드 시인성을 높이는 전면 보조광
    this.fillLight = new THREE.DirectionalLight(0xbae6fd, 1.05);
    this.fillLight.position.set(-14, -4, 18);
    this.scene.add(this.fillLight);

    this.rimLight = new THREE.DirectionalLight(this.activeTheme.primaryHex, 1.25);
    this.rimLight.position.set(-12, 10, -10);
    this.scene.add(this.rimLight);

    this.playerLight = new THREE.PointLight(this.activeTheme.lightHex, 2.1, 13.0, 1.4);
    this.scene.add(this.playerLight);

    this.fxLight = new THREE.PointLight(0xffffff, 0, 11, 1.6);
    this.scene.add(this.fxLight);
    this.fxLightTimer = 0;

    // 씬 컨테이너 그룹 (스테이지 전환 시 깔끔하게 비우기 용도)
    this.levelGroup = new THREE.Group();
    this.vfxGroup = new THREE.Group();
    this.scene.add(this.levelGroup);
    this.scene.add(this.vfxGroup);

    this._handleResize();
    if (typeof ResizeObserver === 'function') {
      this.resizeObserver = new ResizeObserver(() => this._handleResize());
      this.resizeObserver.observe(this.viewportEl);
    } else {
      window.addEventListener('resize', () => this._handleResize());
    }
  }

  _handleResize() {
    const width = Math.max(1, this.viewportEl.clientWidth);
    const height = Math.max(1, this.viewportEl.clientHeight);
    const aspect = width / height;

    this.renderer.setSize(width, height, false);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();

    // 28×16 전체 맵이 어떤 화면 비율에서도 잘리지 않도록 최적 Z 거리 계산
    const vFovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const tanHalfFov = Math.tan(vFovRad / 2);
    const boardWidth = COLS + 2.4;
    const boardHeight = ROWS + 2.2;
    const zHeight = boardHeight / 2 / tanHalfFov;
    const zWidth = boardWidth / 2 / (tanHalfFov * Math.max(0.4, aspect));
    this.fitZ = Math.max(zHeight, zWidth, 21);
  }

  /**
   * 2. 공유 지오메트리 및 테마 연동 머티리얼 풀 생성 (드로우 효율 극대화)
   */
  _initSharedAssets() {
    this.brickTextures = createBrickTextures(this.activeTheme);
    this.solidTextures = createSolidTextures(this.activeTheme);

    this.geometries = {
      brickCore: new THREE.BoxGeometry(0.96, 0.96, 0.92),
      brickTopDeck: new THREE.BoxGeometry(0.96, 0.08, 0.94),
      brickTrim: new THREE.BoxGeometry(0.88, 0.09, 0.05),
      brickEdge: new THREE.EdgesGeometry(new THREE.BoxGeometry(0.97, 0.97, 0.93)),
      holeFillBar: new THREE.BoxGeometry(0.84, 0.1, 0.86),
      solidCube: new THREE.BoxGeometry(0.98, 0.98, 0.98),
      solidEdge: new THREE.EdgesGeometry(new THREE.BoxGeometry(0.99, 0.99, 0.99)),
      ladderRail: new THREE.CylinderGeometry(0.055, 0.055, 1.02, 8),
      ladderRung: new THREE.CylinderGeometry(0.044, 0.044, 0.7, 8),
      ropeBar: new THREE.CylinderGeometry(0.05, 0.05, 1.02, 10),
      ropeNode: new THREE.SphereGeometry(0.08, 8, 8),
      goldCrystal: new THREE.OctahedronGeometry(0.33, 0),
      goldHalo: new THREE.TorusGeometry(0.39, 0.034, 8, 24),
      spawnPad: new THREE.RingGeometry(0.24, 0.34, 24),
      debrisCube: new THREE.BoxGeometry(0.18, 0.18, 0.18),
      sparkle: new THREE.OctahedronGeometry(0.11, 0),
      laserUnit: new THREE.CylinderGeometry(0.048, 0.048, 1, 8),
      laserGlowUnit: new THREE.CylinderGeometry(0.125, 0.125, 1, 8),
      guardTorso: new THREE.BoxGeometry(0.48, 0.44, 0.3),
      guardCore: new THREE.BoxGeometry(0.22, 0.18, 0.32),
      guardHead: new THREE.BoxGeometry(0.35, 0.28, 0.31),
      guardVisor: new THREE.BoxGeometry(0.3, 0.11, 0.18),
      guardBeacon: new THREE.SphereGeometry(0.085, 10, 10),
      guardArm: (() => {
        const g = new THREE.BoxGeometry(0.13, 0.34, 0.13);
        g.translate(0, -0.14, 0);
        return g;
      })(),
      guardLeg: (() => {
        const g = new THREE.BoxGeometry(0.16, 0.33, 0.17);
        g.translate(0, -0.15, 0);
        return g;
      })(),
      guardGoldMini: new THREE.OctahedronGeometry(0.19, 0)
    };

    this.materials = {
      // 절차적 벽돌 텍스처 + 요철 범프맵 적용 (낮은 금속성으로 색감과 줄눈이 선명하게 유지)
      brick: new THREE.MeshStandardMaterial({
        map: this.brickTextures.colorMap,
        bumpMap: this.brickTextures.bumpMap,
        bumpScale: 0.075,
        roughness: 0.54,
        metalness: 0.18
      }),
      brickTopDeck: new THREE.MeshStandardMaterial({
        color: this.activeTheme.brickHex,
        emissive: this.activeTheme.brickEdgeHex,
        emissiveIntensity: 0.16,
        roughness: 0.38,
        metalness: 0.25
      }),
      brickTrim: new THREE.MeshStandardMaterial({
        color: this.activeTheme.brickEdgeHex,
        emissive: this.activeTheme.brickEdgeHex,
        emissiveIntensity: 0.72,
        roughness: 0.25,
        metalness: 0.25
      }),
      // 멀쩡한 벽돌끼리 경계가 또렷하게 구분되도록 은은한 네온 외곽선 추가
      brickOutline: new THREE.LineBasicMaterial({
        color: this.activeTheme.brickEdgeHex,
        transparent: true,
        opacity: 0.26
      }),
      holeOutline: new THREE.LineBasicMaterial({
        color: this.activeTheme.primaryHex,
        transparent: true,
        opacity: 0.78
      }),
      holeWarnOutline: new THREE.LineBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.98
      }),
      holeFill: new THREE.MeshBasicMaterial({
        color: this.activeTheme.primaryHex,
        transparent: true,
        opacity: 0.42
      }),
      // 땅 파기 조준 미리보기 프레임 재질
      digPreviewEdge: new THREE.LineBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.92
      }),
      digPreviewFill: new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.16,
        depthWrite: false
      }),
      // 산업용 티타늄 장갑 기반암 (@) — 벽돌과 확실히 구분되는 리벳 금속 질감
      solid: new THREE.MeshStandardMaterial({
        map: this.solidTextures.colorMap,
        bumpMap: this.solidTextures.bumpMap,
        bumpScale: 0.085,
        roughness: 0.38,
        metalness: 0.42
      }),
      solidOutline: new THREE.LineBasicMaterial({
        color: 0xcbd5e1,
        transparent: true,
        opacity: 0.34
      }),
      ladder: new THREE.MeshStandardMaterial({
        color: this.activeTheme.ladderHex,
        emissive: this.activeTheme.primaryHex,
        emissiveIntensity: 0.34,
        roughness: 0.28,
        metalness: 0.55
      }),
      escapeLadder: new THREE.MeshStandardMaterial({
        color: this.activeTheme.escapeHex,
        emissive: this.activeTheme.escapeHex,
        emissiveIntensity: 1.15,
        roughness: 0.2,
        metalness: 0.4
      }),
      rope: new THREE.MeshStandardMaterial({
        color: this.activeTheme.ropeHex,
        emissive: this.activeTheme.ropeHex,
        emissiveIntensity: 0.95,
        roughness: 0.22,
        metalness: 0.3
      }),
      gold: new THREE.MeshStandardMaterial({
        color: 0xfde047,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.82,
        roughness: 0.16,
        metalness: 0.72
      }),
      goldHalo: new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.72
      }),
      spawnPad: new THREE.MeshBasicMaterial({
        color: 0xfb7185,
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide
      }),
      // 고시인성 적(Guard) 드론 아머 — 어두운 배경에서도 단번에 눈에 띄는 크림슨 + 실버
      guardArmor: new THREE.MeshStandardMaterial({
        color: 0xd9264b,
        emissive: 0x4c091a,
        emissiveIntensity: 0.45,
        roughness: 0.32,
        metalness: 0.28
      }),
      guardCore: new THREE.MeshStandardMaterial({
        color: 0xff6b8b,
        emissive: 0xff2255,
        emissiveIntensity: 1.2,
        roughness: 0.2,
        metalness: 0.3
      }),
      guardVisor: new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xff5533,
        emissiveIntensity: 1.35,
        roughness: 0.15,
        metalness: 0.5
      }),
      guardLimb: new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        roughness: 0.36,
        metalness: 0.45
      }),
      guardBeaconAlert: new THREE.MeshBasicMaterial({
        color: 0xff3b5c
      }),
      guardBeaconTrapped: new THREE.MeshBasicMaterial({
        color: 0xfacc15
      })
    };
  }

  /**
   * 3. 배경 볼트 월, 사이버 기둥, 부유 네온 먼지 파티클 구축
   */
  _initBackdrop() {
    this.backdropGroup = new THREE.Group();

    const wallGeo = new THREE.PlaneGeometry(54, 34);
    this.wallTexture = createVaultGridTexture(this.activeTheme.gridColor);
    this.wallMat = new THREE.MeshStandardMaterial({
      map: this.wallTexture,
      roughness: 0.9,
      metalness: 0.2
    });
    const backWall = new THREE.Mesh(wallGeo, this.wallMat);
    backWall.position.set(0, 0, -1.65);
    backWall.receiveShadow = true;
    this.backdropGroup.add(backWall);

    // 좌/우 볼트 프레임 기둥 (시야를 가리지 않는 슬림 아키텍처 레일)
    const pillarGeo = new THREE.BoxGeometry(0.2, ROWS + 0.6, 0.55);
    this.pillarMat = new THREE.MeshStandardMaterial({
      color: this.activeTheme.primaryHex,
      emissive: this.activeTheme.primaryHex,
      emissiveIntensity: 0.28,
      roughness: 0.35,
      metalness: 0.45
    });

    const leftPillar = new THREE.Mesh(pillarGeo, this.pillarMat);
    leftPillar.position.set(toWorldX(-0.72), 0, -0.35);
    const rightPillar = new THREE.Mesh(pillarGeo, this.pillarMat);
    rightPillar.position.set(toWorldX(COLS - 0.28), 0, -0.35);
    this.backdropGroup.add(leftPillar, rightPillar);

    // 하단 기반암 플랫폼 받침대
    const deckGeo = new THREE.BoxGeometry(COLS + 2.4, 0.9, 3.6);
    const deckMat = new THREE.MeshStandardMaterial({
      color: 0x1a2842,
      roughness: 0.58,
      metalness: 0.32
    });
    const deck = new THREE.Mesh(deckGeo, deckMat);
    deck.position.set(0, toWorldY(ROWS) - 0.05, -0.4);
    deck.receiveShadow = true;
    this.backdropGroup.add(deck);

    // 배경 부유 네온 먼지 (Points)
    const dustCount = 150;
    const positions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i += 1) {
      positions[i * 3] = (Math.random() - 0.5) * 38;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 22;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 8 - 1.5;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.dustMat = new THREE.PointsMaterial({
      color: this.activeTheme.primaryHex,
      size: 0.11,
      transparent: true,
      opacity: 0.55
    });
    this.dustPoints = new THREE.Points(dustGeo, this.dustMat);
    this.backdropGroup.add(this.dustPoints);

    this.scene.add(this.backdropGroup);
  }

  /**
   * 4. 관절형 3D 러너 캐릭터(머리 바이저 + 몸통 + 백팩 + 팔/다리 피벗) 생성
   */
  _initPlayerMesh() {
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const suitMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.3,
      metalness: 0.45
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: 0x00f0ff,
      emissiveIntensity: 0.75,
      roughness: 0.25,
      metalness: 0.5
    });
    const visorMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.0,
      roughness: 0.15,
      metalness: 0.8
    });
    const limbMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.45,
      metalness: 0.55
    });

    this.playerTrimMat = trimMat;

    // 몸통 & 가슴 네온 코어
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.26), suitMat);
    torso.position.y = 0.04;
    torso.castShadow = true;
    bodyGroup.add(torso);

    const chestCore = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.28), trimMat);
    chestCore.position.y = 0.07;
    bodyGroup.add(chestCore);

    // 등쪽 에너지 팩
    const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.3, 0.14), limbMat);
    backpack.position.set(0, 0.06, -0.17);
    bodyGroup.add(backpack);

    // 헬멧 & 바이저
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.3, 0.3), suitMat);
    head.position.y = 0.39;
    head.castShadow = true;
    bodyGroup.add(head);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.11, 0.16), visorMat);
    visor.position.set(0.05, 0.41, 0.1);
    bodyGroup.add(visor);

    // 좌/우 팔 피벗 (오른팔 끝에 레이저 방출 노즐 부착)
    const armGeo = new THREE.BoxGeometry(0.12, 0.34, 0.12);
    armGeo.translate(0, -0.14, 0);

    const leftArmPivot = new THREE.Group();
    leftArmPivot.position.set(-0.27, 0.21, 0);
    const leftArm = new THREE.Mesh(armGeo, limbMat);
    leftArm.castShadow = true;
    leftArmPivot.add(leftArm);
    bodyGroup.add(leftArmPivot);

    const rightArmPivot = new THREE.Group();
    rightArmPivot.position.set(0.27, 0.21, 0);
    const rightArm = new THREE.Mesh(armGeo, limbMat);
    rightArm.castShadow = true;
    rightArmPivot.add(rightArm);

    const emitterTip = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), trimMat);
    emitterTip.position.set(0, -0.32, 0.04);
    rightArmPivot.add(emitterTip);
    bodyGroup.add(rightArmPivot);

    // 좌/우 다리 피벗
    const legGeo = new THREE.BoxGeometry(0.15, 0.33, 0.16);
    legGeo.translate(0, -0.16, 0);

    const leftLegPivot = new THREE.Group();
    leftLegPivot.position.set(-0.11, -0.15, 0);
    const leftLeg = new THREE.Mesh(legGeo, limbMat);
    leftLeg.castShadow = true;
    leftLegPivot.add(leftLeg);
    bodyGroup.add(leftLegPivot);

    const rightLegPivot = new THREE.Group();
    rightLegPivot.position.set(0.11, -0.15, 0);
    const rightLeg = new THREE.Mesh(legGeo, limbMat);
    rightLeg.castShadow = true;
    rightLegPivot.add(rightLeg);
    bodyGroup.add(rightLegPivot);

    this.playerMesh = {
      root,
      bodyGroup,
      leftArmPivot,
      rightArmPivot,
      leftLegPivot,
      rightLegPivot,
      emitterTip
    };
    this.scene.add(root);
  }

  /**
   * 4-B. 실시간 땅 파기 대상 벽돌 조준 프레임 (플레이어가 파기 가능 블록을 한눈에 인지)
   */
  _initDigPreview() {
    const group = new THREE.Group();
    const outline = new THREE.LineSegments(
      this.geometries.brickEdge,
      this.materials.digPreviewEdge
    );
    outline.scale.setScalar(1.03);
    const fill = new THREE.Mesh(this.geometries.brickCore, this.materials.digPreviewFill);
    fill.scale.setScalar(1.01);
    group.add(outline, fill);
    group.visible = false;
    this.digPreviewGroup = group;
    this.scene.add(group);
  }

  /**
   * 5개 챕터 컬러 테마를 씬 머티리얼, 절차적 텍스처 및 CSS 변수(--theme-accent)에 즉시 반영
   */
  applyTheme(theme) {
    this.activeTheme = theme;
    document.documentElement.style.setProperty('--theme-accent', theme.hudAccent);

    this.scene.background.setHex(theme.bgHex);
    this.scene.fog.color.setHex(theme.fogHex);
    this.rimLight.color.setHex(theme.primaryHex);
    this.playerLight.color.setHex(theme.lightHex);

    // 벽돌/기반암 절차적 텍스처 재생성 및 이전 리소스 해제
    if (this.brickTextures) {
      this.brickTextures.colorMap.dispose();
      this.brickTextures.bumpMap.dispose();
    }
    this.brickTextures = createBrickTextures(theme);
    this.materials.brick.map = this.brickTextures.colorMap;
    this.materials.brick.bumpMap = this.brickTextures.bumpMap;
    this.materials.brick.needsUpdate = true;

    if (this.solidTextures) {
      this.solidTextures.colorMap.dispose();
      this.solidTextures.bumpMap.dispose();
    }
    this.solidTextures = createSolidTextures(theme);
    this.materials.solid.map = this.solidTextures.colorMap;
    this.materials.solid.bumpMap = this.solidTextures.bumpMap;
    this.materials.solid.needsUpdate = true;

    this.materials.brickTopDeck.color.setHex(theme.brickHex);
    this.materials.brickTopDeck.emissive.setHex(theme.brickEdgeHex);
    this.materials.brickTrim.color.setHex(theme.brickEdgeHex);
    this.materials.brickTrim.emissive.setHex(theme.brickEdgeHex);
    this.materials.brickOutline.color.setHex(theme.brickEdgeHex);
    this.materials.holeOutline.color.setHex(theme.primaryHex);
    this.materials.holeFill.color.setHex(theme.primaryHex);
    this.materials.ladder.color.setHex(theme.ladderHex);
    this.materials.ladder.emissive.setHex(theme.primaryHex);
    this.materials.escapeLadder.color.setHex(theme.escapeHex);
    this.materials.escapeLadder.emissive.setHex(theme.escapeHex);
    this.materials.rope.color.setHex(theme.ropeHex);
    this.materials.rope.emissive.setHex(theme.ropeHex);

    this.pillarMat.color.setHex(theme.primaryHex);
    this.pillarMat.emissive.setHex(theme.primaryHex);
    this.dustMat.color.setHex(theme.primaryHex);
    this.playerTrimMat.color.setHex(theme.primaryHex);
    this.playerTrimMat.emissive.setHex(theme.primaryHex);

    if (this.wallTexture) {
      this.wallTexture.dispose();
    }
    this.wallTexture = createVaultGridTexture(theme.gridColor);
    this.wallMat.map = this.wallTexture;
    this.wallMat.needsUpdate = true;

    this._syncStageLabel();
  }

  /**
   * 스테이지 로드 및 3D 타일/금괴/사다리/로프 메시 구축
   */
  loadStage(stageNumber, { resetScore = false } = {}) {
    this.currentStageNum = Math.max(
      1,
      Math.min(TOTAL_IMPLEMENTED_STAGES, parseInt(stageNumber, 10) || 1)
    );
    if (resetScore) {
      this.score = 0;
      this.lives = 5;
    }

    if (window.GameStorage) {
      window.GameStorage.setLastStage(GAME_ID, this.currentStageNum);
    }

    this.levelData = parseStage(this.currentStageNum);
    this.grid = this.levelData.grid.map((row) => row.slice());
    this.dugHoles.clear();
    this.goldItems = [];
    this.guards = [];
    this.aiFieldTimer = 0;
    this.escapeMeshes = [];
    this.escapeActive = false;
    this.stageEnded = false;
    this.paused = false;
    this.fallSoundPlayed = false;
    this.introGraceTimer = STAGE_INTRO_GRACE;

    // 테마 적용 (사용자가 수동 미리보기 중이면 해당 테마 유지, 아니면 스테이지 기본 챕터 적용)
    const theme =
      this.themeOverrideIdx !== null
        ? getChapterThemeByIndex(this.themeOverrideIdx)
        : this.levelData.theme;
    this.applyTheme(theme);

    // 이전 스테이지 3D 객체 및 VFX 정리
    this.levelGroup.clear();
    this._clearVfx();

    // 타일 3D 메시 생성
    this.tileMeshes = Array.from({ length: ROWS }, () => new Array(COLS).fill(null));
    for (let r = 0; r < ROWS; r += 1) {
      for (let c = 0; c < COLS; c += 1) {
        const tile = this.grid[r][c];
        const wx = toWorldX(c);
        const wy = toWorldY(r);

        if (tile === TILE.BRICK) {
          const brickGroup = this._createBrickMesh(wx, wy);
          this.levelGroup.add(brickGroup);
          this.tileMeshes[r][c] = brickGroup;
        } else if (tile === TILE.SOLID) {
          const solidGroup = this._createSolidMesh(wx, wy);
          this.levelGroup.add(solidGroup);
          this.tileMeshes[r][c] = solidGroup;
        } else if (tile === TILE.LADDER) {
          const ladderGroup = this._createLadderMesh(wx, wy, false);
          this.levelGroup.add(ladderGroup);
          this.tileMeshes[r][c] = ladderGroup;
        } else if (tile === TILE.ESCAPE_LADDER) {
          const escGroup = this._createLadderMesh(wx, wy, true);
          escGroup.visible = false;
          this.levelGroup.add(escGroup);
          this.escapeMeshes.push({ col: c, row: r, group: escGroup });
        } else if (tile === TILE.ROPE) {
          const ropeGroup = this._createRopeMesh(wx, wy);
          this.levelGroup.add(ropeGroup);
          this.tileMeshes[r][c] = ropeGroup;
        }
      }
    }

    // 3D 금괴 스폰
    this.levelData.goldSpawns.forEach((g, idx) => {
      const goldGroup = this._createGoldMesh(toWorldX(g.col), toWorldY(g.row));
      this.levelGroup.add(goldGroup);
      this.goldItems.push({
        col: g.col,
        row: g.row,
        collected: false,
        carriedBy: null,
        phase: idx * 0.9,
        group: goldGroup
      });
    });

    // 플레이어 초기 스폰 설정
    this.player.x = this.levelData.playerSpawn.col;
    this.player.y = this.levelData.playerSpawn.row;
    this.player.facing = 1;
    this.player.state = 'IDLE';
    this.player.digTimer = 0;
    this.player.ropeDropCooldown = 0;
    this.player.animPhase = 0;
    this.input.clearAll();

    // 적(Guard) 3D 캐릭터 스폰 및 바닥 패드 표시
    this.levelData.guardSpawns.forEach((spawn, idx) => {
      const padMesh = new THREE.Mesh(this.geometries.spawnPad, this.materials.spawnPad);
      padMesh.rotation.x = -Math.PI / 2;
      padMesh.position.set(toWorldX(spawn.col), toWorldY(spawn.row) - 0.44, 0);
      this.levelGroup.add(padMesh);

      const guard = this._createGuardEntity(spawn.col, spawn.row, idx);
      this.guards.push(guard);
    });

    this._rebuildAiDistanceField();
    this._syncGuardVisuals(0);

    // 카메라 초기 스냅
    this._syncPlayerTransform(0);
    const { targetPos, lookAt } = this._computeCameraTarget();
    this.camCurrentPos.copy(targetPos);
    this.camCurrentLook.copy(lookAt);
    this.camera.position.copy(targetPos);
    this.camera.lookAt(lookAt);

    this._syncHUD();
    this.showBanner(`STAGE ${String(this.currentStageNum).padStart(2, '0')} · ${this.levelData.name}`);
  }

  _createBrickMesh(wx, wy) {
    const group = new THREE.Group();
    group.position.set(wx, wy, 0);

    // 1) 절차적 3D 조적 벽돌 본체
    const core = new THREE.Mesh(this.geometries.brickCore, this.materials.brick);
    core.castShadow = true;
    core.receiveShadow = true;
    group.add(core);

    // 2) 밟을 수 있는 플랫폼 상단 데크 캡
    const topDeck = new THREE.Mesh(this.geometries.brickTopDeck, this.materials.brickTopDeck);
    topDeck.position.set(0, 0.45, 0);
    topDeck.receiveShadow = true;
    group.add(topDeck);

    // 3) 전면 상단 네온 립 하이라이트
    const topTrim = new THREE.Mesh(this.geometries.brickTrim, this.materials.brickTrim);
    topTrim.position.set(0, 0.4, 0.46);
    group.add(topTrim);

    // 4) 인접 벽돌끼리 또렷하게 구분되는 입체 윤곽선
    const outline = new THREE.LineSegments(this.geometries.brickEdge, this.materials.brickOutline);
    group.add(outline);

    return group;
  }

  _createSolidMesh(wx, wy) {
    const group = new THREE.Group();
    group.position.set(wx, wy, 0);

    const cube = new THREE.Mesh(this.geometries.solidCube, this.materials.solid);
    cube.castShadow = true;
    cube.receiveShadow = true;
    group.add(cube);

    const outline = new THREE.LineSegments(this.geometries.solidEdge, this.materials.solidOutline);
    group.add(outline);

    return group;
  }

  _createLadderMesh(wx, wy, isEscape) {
    const mat = isEscape ? this.materials.escapeLadder : this.materials.ladder;
    const group = new THREE.Group();
    group.position.set(wx, wy, -0.14);

    const leftRail = new THREE.Mesh(this.geometries.ladderRail, mat);
    leftRail.position.x = -0.32;
    const rightRail = new THREE.Mesh(this.geometries.ladderRail, mat);
    rightRail.position.x = 0.32;
    group.add(leftRail, rightRail);

    [-0.36, -0.12, 0.12, 0.36].forEach((offsetY) => {
      const rung = new THREE.Mesh(this.geometries.ladderRung, mat);
      rung.rotation.z = Math.PI / 2;
      rung.position.y = offsetY;
      group.add(rung);
    });

    return group;
  }

  _createRopeMesh(wx, wy) {
    const group = new THREE.Group();
    group.position.set(wx, wy + 0.34, 0);

    const bar = new THREE.Mesh(this.geometries.ropeBar, this.materials.rope);
    bar.rotation.z = Math.PI / 2;
    group.add(bar);

    const leftNode = new THREE.Mesh(this.geometries.ropeNode, this.materials.rope);
    leftNode.position.x = -0.46;
    const rightNode = new THREE.Mesh(this.geometries.ropeNode, this.materials.rope);
    rightNode.position.x = 0.46;
    group.add(leftNode, rightNode);

    return group;
  }

  _createGoldMesh(wx, wy) {
    const group = new THREE.Group();
    group.position.set(wx, wy - 0.05, 0);

    const crystal = new THREE.Mesh(this.geometries.goldCrystal, this.materials.gold);
    crystal.scale.set(1.05, 0.9, 0.85);
    crystal.castShadow = true;
    group.add(crystal);

    const halo = new THREE.Mesh(this.geometries.goldHalo, this.materials.goldHalo);
    halo.rotation.x = Math.PI / 2.6;
    group.add(halo);

    return group;
  }

  /**
   * 그리드 충돌·지지 판정 헬퍼 함수들
   */
  _isInBounds(c, r) {
    return c >= 0 && c < COLS && r >= 0 && r < ROWS;
  }

  _isDug(c, r) {
    return this.dugHoles.has(`${c},${r}`);
  }

  _isSolidOrIntactBrick(c, r) {
    if (c < 0 || c >= COLS || r >= ROWS) return true;
    if (r < 0) return false;
    const t = this.grid[r][c];
    if (t === TILE.SOLID) return true;
    if (t === TILE.BRICK && !this._isDug(c, r)) return true;
    return false;
  }

  _isClimbableLadder(c, r) {
    if (!this._isInBounds(c, r)) return false;
    const t = this.grid[r][c];
    if (t === TILE.LADDER) return true;
    if (t === TILE.ESCAPE_LADDER && this.escapeActive) return true;
    return false;
  }

  _isRope(c, r) {
    if (!this._isInBounds(c, r)) return false;
    return this.grid[r][c] === TILE.ROPE;
  }

  _hasTrappedGuardAt(c, r) {
    const hole = this.dugHoles.get(`${c},${r}`);
    return Boolean(hole && hole.trappedGuard);
  }

  _hasSupportUnder(c, r) {
    if (r + 1 >= ROWS) return true;
    return (
      this._isSolidOrIntactBrick(c, r + 1) ||
      this._isClimbableLadder(c, r + 1) ||
      this._hasTrappedGuardAt(c, r + 1)
    );
  }

  _hasGuardSupportUnder(c, r) {
    if (r + 1 >= ROWS) return true;
    return (
      this._isSolidOrIntactBrick(c, r + 1) ||
      this._isClimbableLadder(c, r + 1) ||
      this._hasTrappedGuardAt(c, r + 1)
    );
  }

  _hasGoldAt(c, r) {
    return this.goldItems.some((g) => !g.collected && !g.carriedBy && g.col === c && g.row === r);
  }

  /**
   * 5. 고정 타임스텝 물리 및 상태 머신 업데이트
   */
  _fixedUpdate(dt) {
    if (this.paused || this.stageEnded) return;

    this.input.step(dt);

    // 1) 파여 있는 구멍 타이머 진행 및 벽돌 재생 (플레이어/가드 압사 포함)
    this._updateDugHoles(dt);
    if (this.stageEnded) return;

    // 2) 플레이어 상태 머신
    this._updatePlayer(dt);
    if (this.stageEnded) return;

    // 3) 금괴 수집 및 탈출 사다리 활성화 검사
    this._checkGoldPickup();

    // 4) 적(Guard) AI 거리 필드 갱신 (0.16초 주기) 및 가드 이동·함정 처리
    // 스테이지 시작 직후 플레이어가 첫 이동/파기 조작을 하거나 최대 5초가 지날 때까지 가드 대기
    const moveNow = this.input.getMovement();
    const playerActed =
      moveNow.left ||
      moveNow.right ||
      moveNow.up ||
      moveNow.down ||
      this.player.state === 'DIG' ||
      this.dugHoles.size > 0;
    if (playerActed && this.introGraceTimer > 0.35) {
      this.introGraceTimer = 0.35;
    }

    if (this.introGraceTimer > 0) {
      this.introGraceTimer = Math.max(0, this.introGraceTimer - dt);
    } else {
      this.aiFieldTimer -= dt;
      if (this.aiFieldTimer <= 0) {
        this._rebuildAiDistanceField();
        this.aiFieldTimer = 0.16;
      }
      this._updateGuards(dt);
    }

    // 5) 플레이어-가드 접촉 판정
    this._checkGuardCatchPlayer();
  }

  _updatePlayer(dt) {
    const p = this.player;
    const move = this.input.getMovement();

    if (p.ropeDropCooldown > 0) {
      p.ropeDropCooldown = Math.max(0, p.ropeDropCooldown - dt);
    }

    // 땅 파기 모션 중에는 잠시 대기
    if (p.state === 'DIG') {
      p.digTimer -= dt;
      if (p.digTimer <= 0) {
        p.state = 'IDLE';
      }
      return;
    }

    // 입력 버퍼에 땅 파기 요청이 있으면 실행 시도
    if (this.input.digBuffer.timer > 0) {
      const requestedDir = this.input.digBuffer.dir;
      if (this._tryDig(requestedDir)) {
        this.input.consumeDig();
        return;
      }
    }

    const col = Math.round(p.x);
    const row = Math.round(p.y);
    const nearCol = Math.abs(p.x - col) < 0.42;

    const ladderAtCenter = nearCol && this._isClimbableLadder(col, Math.floor(p.y + 0.52));
    const ladderSupport = this._isClimbableLadder(col, Math.floor(p.y + 0.52));
    const ladderAbove = nearCol && this._isClimbableLadder(col, Math.floor(p.y + 0.08));
    const ladderBelow = nearCol && this._isClimbableLadder(col, Math.floor(p.y + 0.995));
    const topLadderRowForClimb = this._getClimbTopLadderRow(col, p.y, nearCol);
    const minClimbY = topLadderRowForClimb >= 0 ? Math.max(0, topLadderRowForClimb - 1) : 0;
    // 발밑이 최상단 사다리에 걸쳐 있고 아직 위 플랫폼 높이(minClimbY)까지 덜 올라왔다면 끝까지 오를 수 있도록 허용
    const canClimbUp =
      topLadderRowForClimb >= 0 &&
      (ladderAtCenter || ladderAbove || (ladderBelow && p.y > minClimbY + 0.004));
    const onRope =
      p.ropeDropCooldown <= 0 &&
      this._isRope(col, row) &&
      Math.abs(p.y - row) < 0.25;

    const supported =
      ladderSupport ||
      onRope ||
      (p.y >= row - 0.03 && this._hasSupportUnder(col, row));

    // A. 추락(FALL) 처리
    if (!supported) {
      if (p.state !== 'FALL' && !this.fallSoundPlayed) {
        this.fallSoundPlayed = true;
        window.GameAudio?.playFall();
      }
      p.state = 'FALL';

      // 1칸 구멍으로 매끄럽게 떨어질 수 있도록 X 좌표를 열 중앙으로 정렬
      const dxSnap = col - p.x;
      const snapStep = Math.sign(dxSnap) * Math.min(Math.abs(dxSnap), SNAP_SPEED * dt);
      p.x += snapStep;

      const prevY = p.y;
      p.y += FALL_SPEED * dt;

      // 낙하 중 로프 잡기 (아래 키를 누르고 있지 않을 때)
      if (p.ropeDropCooldown <= 0 && !move.down) {
        const ropeRow = Math.round(p.y);
        if (this._isRope(col, ropeRow) && prevY <= ropeRow + 0.12 && p.y >= ropeRow - 0.16) {
          p.y = ropeRow;
          p.state = 'ROPE';
          this.fallSoundPlayed = false;
          return;
        }
      }

      // 바닥 또는 사다리 상단 착지
      const floorRow = Math.floor(p.y);
      if (p.y >= floorRow && this._hasSupportUnder(col, floorRow)) {
        p.y = floorRow;
        p.state = 'IDLE';
        if (this.fallSoundPlayed) {
          window.GameAudio?.playLand();
          this.fallSoundPlayed = false;
        }
      } else if (p.y > ROWS - 2) {
        p.y = ROWS - 2;
        p.state = 'IDLE';
        this.fallSoundPlayed = false;
      }
      return;
    }

    this.fallSoundPlayed = false;

    // B. 로프에서 아래(DOWN)를 눌러 뛰어내리기
    if (onRope && move.down) {
      p.y += 0.28;
      p.ropeDropCooldown = 0.24;
      p.state = 'FALL';
      return;
    }

    // C. 사다리 오르기/내려가기 (UP / DOWN)
    const wantsClimbUp = move.up && canClimbUp;
    const wantsClimbDown = move.down && (ladderAtCenter || ladderBelow);

    if (wantsClimbUp || wantsClimbDown) {
      const dxSnap = col - p.x;
      p.x += Math.sign(dxSnap) * Math.min(Math.abs(dxSnap), SNAP_SPEED * dt);

      if (wantsClimbUp) {
        const nextY = p.y - CLIMB_SPEED * dt;
        const onTopEscape = this.escapeActive && this._isClimbableLadder(col, 0);

        // 활성화된 탈출 사다리 꼭대기를 지나면 스테이지 클리어!
        if (onTopEscape && nextY <= -0.32) {
          p.y = -0.35;
          this._handleStageClear();
          return;
        }

        if (onTopEscape && nextY < 0) {
          p.y = nextY;
        } else {
          const headRow = Math.floor(nextY + 0.05);
          if (headRow < 0) {
            p.y = 0;
          } else if (!this._isSolidOrIntactBrick(col, headRow)) {
            // 사다리 맨 꼭대기 바로 윗칸(플랫폼 높이)까지 끊김 없이 올라설 수 있도록 제한
            p.y = Math.max(minClimbY, nextY);
          } else {
            p.y = Math.max(headRow + 1, nextY);
          }
        }
      } else if (wantsClimbDown) {
        const nextY = p.y + CLIMB_SPEED * dt;
        const footRow = Math.floor(nextY + 0.98);
        if (this._isSolidOrIntactBrick(col, footRow)) {
          p.y = footRow - 1;
        } else {
          p.y = nextY;
        }
      }

      p.state = 'CLIMB';
      p.animPhase += dt * 11;
      window.GameAudio?.playClimb();
      return;
    }

    // D. 좌/우 이동 (걷기 또는 로프 매달려 이동)
    let moveDir = 0;
    if (move.left && !move.right) moveDir = -1;
    else if (move.right && !move.left) moveDir = 1;

    if (moveDir !== 0) {
      p.facing = moveDir;

      // 사다리 중간에서 좌우로 빠져나올 때 Y좌표를 행 중앙에 부드럽게 맞춤
      const targetRow = Math.round(p.y);
      const dySnap = targetRow - p.y;
      p.y += Math.sign(dySnap) * Math.min(Math.abs(dySnap), SNAP_SPEED * dt);

      const speed = onRope ? ROPE_SPEED : WALK_SPEED;
      const nextX = p.x + moveDir * speed * dt;
      const edgeCol = moveDir < 0 ? Math.floor(nextX + 0.14) : Math.ceil(nextX - 0.14);

      if (edgeCol < 0) {
        p.x = 0;
      } else if (edgeCol >= COLS) {
        p.x = COLS - 1;
      } else if (this._isSolidOrIntactBrick(edgeCol, targetRow)) {
        p.x = moveDir < 0 ? edgeCol + 1 : edgeCol - 1;
      } else {
        p.x = nextX;
      }

      p.state = onRope ? 'ROPE' : 'WALK';
      p.animPhase += dt * 13;
      if (!onRope) {
        window.GameAudio?.playStep();
      }
      return;
    }

    // 정지 상태
    p.state = onRope ? 'ROPE' : ladderAtCenter && !this._hasSupportUnder(col, row) ? 'CLIMB' : 'IDLE';
    p.animPhase += dt * 2.5;
  }

  _findTopConnectedLadderRow(col, startRow) {
    let r = Math.max(0, Math.min(ROWS - 1, startRow));
    while (r > 0 && this._isClimbableLadder(col, r - 1)) {
      r -= 1;
    }
    return r;
  }

  /**
   * 현재 캐릭터(플레이어/가드)의 중심·머리·발밑 중 연결된 사다리의 최상단 행을 반환합니다.
   * 사다리 꼭대기 경계(topLadderRow - 0.52 ~ topLadderRow - 1.0)에서 끊기지 않고
   * 완전히 위 플랫폼 높이까지 올라설 수 있게 해주는 핵심 헬퍼입니다.
   */
  _getClimbTopLadderRow(col, y, nearCol) {
    if (!nearCol) return -1;
    const centerRow = Math.floor(y + 0.52);
    if (this._isClimbableLadder(col, centerRow)) {
      return this._findTopConnectedLadderRow(col, centerRow);
    }
    const aboveRow = Math.floor(y + 0.08);
    if (this._isClimbableLadder(col, aboveRow)) {
      return this._findTopConnectedLadderRow(col, aboveRow);
    }
    const footRow = Math.floor(y + 0.995);
    if (this._isClimbableLadder(col, footRow)) {
      return this._findTopConnectedLadderRow(col, footRow);
    }
    return -1;
  }

  /**
   * 특정 방향(dir: -1 좌, +1 우) 대각선 아래 벽돌을 현재 팔 수 있는지 판정하고 좌표를 반환
   */
  _getDigTarget(dir) {
    const p = this.player;
    if (p.state === 'FALL' || p.state === 'DIG' || p.state === 'ROPE') {
      return null;
    }

    const baseCol = Math.round(p.x);
    const baseRow = Math.round(p.y);
    // 발밑 지지 확인 (플랫폼 가장자리 미세 오차 허용)
    const hasStandingSupport =
      this._hasSupportUnder(baseCol, baseRow) ||
      this._isClimbableLadder(baseCol, baseRow);
    if (!hasStandingSupport) return null;

    const tc = baseCol + dir;
    const tr = baseRow + 1;

    if (!this._isInBounds(tc, tr)) return null;
    if (this.grid[tr][tc] !== TILE.BRICK) return null;
    if (this._isDug(tc, tr)) return null;

    // 대상 벽돌 바로 위 칸(tc, tr - 1)이 막혀 있거나 사다리/금괴가 있으면 팔 수 없음
    const aboveRow = tr - 1;
    if (
      this._isSolidOrIntactBrick(tc, aboveRow) ||
      this._isClimbableLadder(tc, aboveRow) ||
      this._hasGoldAt(tc, aboveRow)
    ) {
      return null;
    }

    return { baseCol, tc, tr };
  }

  /**
   * 땅 파기 시도 (좌: dir=-1, 우: dir=+1)
   */
  _tryDig(dir) {
    const p = this.player;
    const target = this._getDigTarget(dir);
    if (!target) return false;

    const { baseCol, tc, tr } = target;

    // 발밑 안전 보정: 플레이어가 구멍 경계에 걸려 같이 빠지지 않도록 현 열 중심으로 살짝 보정
    p.x = THREE.MathUtils.lerp(p.x, baseCol, 0.72);
    p.facing = dir;
    p.state = 'DIG';
    p.digTimer = DIG_DURATION;

    this._openHole(tc, tr);
    this._spawnDigVfx(tc, tr);
    window.GameAudio?.playDig();
    this._syncHUD();
    return true;
  }

  _openHole(col, row) {
    const key = `${col},${row}`;
    const brickGroup = this.tileMeshes[row][col];
    if (brickGroup) {
      brickGroup.visible = false;
    }

    const wx = toWorldX(col);
    const wy = toWorldY(row);

    // 파인 구멍 홀로그램 테두리 + 재생 진행 게이지 바
    const outline = new THREE.LineSegments(this.geometries.brickEdge, this.materials.holeOutline);
    outline.position.set(wx, wy, 0);
    this.levelGroup.add(outline);

    const fillBar = new THREE.Mesh(this.geometries.holeFillBar, this.materials.holeFill);
    fillBar.position.set(wx, wy - 0.39, 0);
    fillBar.scale.y = 0.05;
    this.levelGroup.add(fillBar);

    this.dugHoles.set(key, {
      col,
      row,
      timer: HOLE_DURATION,
      brickGroup,
      outline,
      fillBar,
      trappedGuard: null
    });
  }

  _updateDugHoles(dt) {
    if (this.dugHoles.size === 0) return;
    let restoredAny = false;

    for (const [key, hole] of this.dugHoles.entries()) {
      hole.timer -= dt;
      const progress = 1 - Math.max(0, hole.timer) / HOLE_DURATION;
      hole.fillBar.scale.y = 0.1 + progress * 0.9;

      // 재생 1.4초 전부터 경고 깜빡임 및 미세 떨림 연출
      if (hole.timer <= HOLE_WARN_TIME && hole.timer > 0) {
        const pulse = Math.sin(hole.timer * 26) > 0;
        hole.outline.material = pulse
          ? this.materials.holeWarnOutline
          : this.materials.holeOutline;
        hole.outline.position.x = toWorldX(hole.col) + (pulse ? 0.025 : -0.025);
      }

      if (hole.timer <= 0) {
        this.levelGroup.remove(hole.outline);
        this.levelGroup.remove(hole.fillBar);
        if (hole.brickGroup) {
          hole.brickGroup.visible = true;
        }
        this.dugHoles.delete(key);
        restoredAny = true;

        this._spawnRestoreParticles(hole.col, hole.row);
        window.GameAudio?.playBrickRestore();

        // 갇혀 있거나 구멍 내부에 남은 가드 압사 → 보너스 점수 + 상단 리스폰 예약
        for (const guard of this.guards) {
          if (guard.state === 'RESPAWNING') continue;
          const inCell =
            hole.trappedGuard === guard ||
            (guard.state !== 'CLIMB_OUT' &&
              Math.round(guard.x) === hole.col &&
              Math.round(guard.y) === hole.row);
          if (inCell) {
            if (guard.carryingGold) {
              this._dropGuardGold(guard, hole.col, Math.max(0, hole.row - 1));
            }
            guard.state = 'RESPAWNING';
            guard.respawnTimer = GUARD_RESPAWN_TIME;
            guard.trapTimer = 0;
            guard.mesh.root.visible = false;
            this.score += GUARD_CRUSH_SCORE;
            if (window.GameStorage) {
              window.GameStorage.updateHighScore(GAME_ID, this.score);
            }
            this._spawnGuardCrushParticles(hole.col, hole.row);
            window.GameAudio?.playGuardCrush();
          }
        }
        hole.trappedGuard = null;

        // 플레이어가 재생되는 벽돌 내부에 있으면 압사 판정
        if (Math.round(this.player.x) === hole.col && Math.round(this.player.y) === hole.row) {
          this._handlePlayerFail('재생된 벽돌에 갇혀 에너지가 소진되었습니다.');
          return;
        }
      }
    }

    if (restoredAny) {
      this._syncHUD();
    }
  }

  /**
   * 6. 금괴 수집 및 탈출 사다리 활성화
   */
  _checkGoldPickup() {
    let remaining = 0;
    let pickedAny = false;

    for (const gold of this.goldItems) {
      if (gold.collected) continue;
      if (gold.carriedBy) {
        remaining += 1;
        continue;
      }

      const dist = Math.hypot(this.player.x - gold.col, this.player.y - gold.row);
      if (dist < 0.56) {
        gold.collected = true;
        gold.group.visible = false;
        this.score += GOLD_SCORE;
        pickedAny = true;

        window.GameAudio?.playGold();
        this._spawnGoldParticles(gold.col, gold.row);

        if (window.GameStorage) {
          window.GameStorage.updateHighScore(GAME_ID, this.score);
        }
      } else {
        remaining += 1;
      }
    }

    if (pickedAny) {
      if (remaining === 0 && !this.escapeActive) {
        this.escapeActive = true;
        this.escapeMeshes.forEach((item) => {
          item.group.visible = true;
          this._spawnEscapeBeaconParticles(item.col, item.row);
        });
        window.GameAudio?.playEscapeOpen();
        this.showBanner('탈출 사다리가 열렸습니다! 꼭대기까지 올라가세요!');
      }
      this._syncHUD();
    }
  }

  _handleStageClear() {
    if (this.stageEnded) return;
    this.stageEnded = true;
    this.player.state = 'CLEAR';
    this.score += STAGE_CLEAR_BONUS;
    window.GameAudio?.playStageClear();

    let progress = { clearedCount: 1, totalStages: TOTAL_PLANNED_STAGES };
    if (window.GameStorage) {
      progress = window.GameStorage.recordStageClear(
        GAME_ID,
        this.currentStageNum,
        this.score,
        TOTAL_PLANNED_STAGES
      );
    }
    this._syncHUD();

    document.getElementById('clear-subtitle').textContent =
      `STAGE ${String(this.currentStageNum).padStart(2, '0')} (${this.levelData.name}) 클리어!`;
    document.getElementById('clear-bonus').textContent = `+${STAGE_CLEAR_BONUS.toLocaleString('ko-KR')}`;
    document.getElementById('clear-score').textContent = this.score.toLocaleString('ko-KR');
    document.getElementById('clear-progress').textContent =
      `${progress.clearedCount} / ${progress.totalStages}`;

    const nextBtn = document.getElementById('clear-next-btn');
    if (this.currentStageNum >= TOTAL_IMPLEMENTED_STAGES) {
      nextBtn.textContent = '1스테이지부터 다시';
    } else {
      nextBtn.textContent = `다음 스테이지 (${this.currentStageNum + 1}) →`;
    }

    this.clearDialog.showModal();
  }

  _handlePlayerFail(reasonText) {
    if (this.stageEnded) return;
    this.stageEnded = true;
    this.player.state = 'CRUSHED';
    this.lives = Math.max(0, this.lives - 1);
    window.GameAudio?.playFail();
    this._syncHUD();

    const reasonEl = document.getElementById('fail-reason');
    const retryBtn = document.getElementById('fail-retry-btn');
    if (this.lives === 0) {
      reasonEl.textContent = `${reasonText} 모든 에너지를 소진해 생명 5개가 초기화됩니다.`;
      retryBtn.textContent = '새로 도전하기 (R)';
    } else {
      reasonEl.textContent = `${reasonText} (남은 생명: ${this.lives})`;
      retryBtn.textContent = '즉시 재도전 (R)';
    }
    this.failDialog.showModal();
  }

  /**
   * 6-B. 적(Guard) 3D 모델, BFS 추적 AI & 함정 상호작용
   */
  _createGuardMesh() {
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const torso = new THREE.Mesh(this.geometries.guardTorso, this.materials.guardArmor);
    torso.position.y = 0.04;
    torso.castShadow = true;
    bodyGroup.add(torso);

    const chestCore = new THREE.Mesh(this.geometries.guardCore, this.materials.guardCore);
    chestCore.position.y = 0.07;
    bodyGroup.add(chestCore);

    const head = new THREE.Mesh(this.geometries.guardHead, this.materials.guardArmor);
    head.position.y = 0.39;
    head.castShadow = true;
    bodyGroup.add(head);

    const visor = new THREE.Mesh(this.geometries.guardVisor, this.materials.guardVisor);
    visor.position.set(0.04, 0.4, 0.11);
    bodyGroup.add(visor);

    // 머리 위 상태 경보등 (추격 중: 붉은색 / 구멍에 갇힘: 노란 경고등)
    const beaconMesh = new THREE.Mesh(
      this.geometries.guardBeacon,
      this.materials.guardBeaconAlert
    );
    beaconMesh.position.set(0, 0.59, 0);
    bodyGroup.add(beaconMesh);

    const leftArmPivot = new THREE.Group();
    leftArmPivot.position.set(-0.29, 0.21, 0);
    const leftArm = new THREE.Mesh(this.geometries.guardArm, this.materials.guardLimb);
    leftArm.castShadow = true;
    leftArmPivot.add(leftArm);
    bodyGroup.add(leftArmPivot);

    const rightArmPivot = new THREE.Group();
    rightArmPivot.position.set(0.29, 0.21, 0);
    const rightArm = new THREE.Mesh(this.geometries.guardArm, this.materials.guardLimb);
    rightArm.castShadow = true;
    rightArmPivot.add(rightArm);
    bodyGroup.add(rightArmPivot);

    const leftLegPivot = new THREE.Group();
    leftLegPivot.position.set(-0.11, -0.15, 0);
    const leftLeg = new THREE.Mesh(this.geometries.guardLeg, this.materials.guardLimb);
    leftLeg.castShadow = true;
    leftLegPivot.add(leftLeg);
    bodyGroup.add(leftLegPivot);

    const rightLegPivot = new THREE.Group();
    rightLegPivot.position.set(0.11, -0.15, 0);
    const rightLeg = new THREE.Mesh(this.geometries.guardLeg, this.materials.guardLimb);
    rightLeg.castShadow = true;
    rightLegPivot.add(rightLeg);
    bodyGroup.add(rightLegPivot);

    // 금괴 소지 시 머리 위에 떠 있는 미니 금괴 표시
    const goldCarryMesh = new THREE.Mesh(this.geometries.guardGoldMini, this.materials.gold);
    goldCarryMesh.position.set(0, 0.78, 0);
    goldCarryMesh.visible = false;
    bodyGroup.add(goldCarryMesh);

    this.levelGroup.add(root);

    return {
      root,
      bodyGroup,
      leftArmPivot,
      rightArmPivot,
      leftLegPivot,
      rightLegPivot,
      goldCarryMesh,
      beaconMesh
    };
  }

  _createGuardEntity(col, row, id) {
    return {
      id,
      x: col,
      y: row,
      facing: -1,
      moveDir: 0, // -1 left, 1 right, 2 up, -2 down
      state: 'IDLE', // IDLE | WALK | CLIMB | ROPE | FALL | TRAPPED | CLIMB_OUT | RESPAWNING
      trapTimer: 0,
      climbOutProgress: 0,
      climbStartX: col,
      climbStartY: row,
      climbExitX: col,
      climbExitY: row,
      respawnTimer: 0,
      ropeDropCooldown: 0,
      pickupCooldown: 0,
      goldHoldTimer: 0,
      carryingGold: null,
      lastGridIntent: null,
      stuckAnchorX: col,
      stuckAnchorY: row,
      stuckTimer: 0,
      stuckEscapeDir: null,
      stuckEscapeTimer: 0,
      animPhase: id * 1.1,
      mesh: this._createGuardMesh()
    };
  }

  /**
   * 플레이어 위치에서 역방향 BFS 거리 필드를 계산하여 가드 AI의 길찾기 가이드를 생성합니다.
   * 플레이어가 공중에서 떨어지는 중일 때도 착지 예정 지점을 함께 출발점으로 넣어 길찾기 단절을 막습니다.
   */
  _rebuildAiDistanceField() {
    this.aiField.fill(-1);
    const pc = Math.max(0, Math.min(COLS - 1, Math.round(this.player.x)));
    const pr = Math.max(0, Math.min(ROWS - 1, Math.round(this.player.y)));

    const queue = new Int16Array(COLS * ROWS);
    let head = 0;
    let tail = 0;
    const startIdx = pr * COLS + pc;
    this.aiField[startIdx] = 0;
    queue[tail++] = startIdx;

    if (
      !this._hasGuardSupportUnder(pc, pr) &&
      !this._isClimbableLadder(pc, pr) &&
      !this._isRope(pc, pr)
    ) {
      let landR = pr;
      while (
        landR + 1 < ROWS &&
        !this._isSolidOrIntactBrick(pc, landR + 1) &&
        !this._hasGuardSupportUnder(pc, landR) &&
        !this._isClimbableLadder(pc, landR) &&
        !this._isRope(pc, landR)
      ) {
        landR += 1;
      }
      const landIdx = landR * COLS + pc;
      if (this.aiField[landIdx] === -1 && !this._isSolidOrIntactBrick(pc, landR)) {
        this.aiField[landIdx] = 0;
        queue[tail++] = landIdx;
      }
    }

    while (head < tail) {
      const idx = queue[head++];
      const c = idx % COLS;
      const r = (idx / COLS) | 0;
      const nextDist = this.aiField[idx] + 1;

      const tryNeighbor = (nc, nr, canMoveToCur) => {
        if (nc < 0 || nc >= COLS || nr < 0 || nr >= ROWS) return;
        const ni = nr * COLS + nc;
        if (this.aiField[ni] !== -1) return;
        if (canMoveToCur()) {
          this.aiField[ni] = nextDist;
          queue[tail++] = ni;
        }
      };

      // 좌/우 이웃에서 (c, r)로 걸어오거나 로프로 건너올 수 있는 경우
      for (const dc of [-1, 1]) {
        const nc = c + dc;
        tryNeighbor(nc, r, () => {
          if (this._isSolidOrIntactBrick(nc, r) || this._isSolidOrIntactBrick(c, r)) return false;
          return (
            this._hasGuardSupportUnder(nc, r) ||
            this._isClimbableLadder(nc, r) ||
            this._isRope(nc, r)
          );
        });
      }

      // 아래칸 (c, r + 1)에서 사다리를 타고 위로 올라와 (c, r)에 도달하는 경우
      tryNeighbor(c, r + 1, () => {
        return !this._isSolidOrIntactBrick(c, r) && this._isClimbableLadder(c, r + 1);
      });

      // 윗칸 (c, r - 1)에서 사다리·로프·낙하로 내려와 (c, r)에 도달하는 경우
      tryNeighbor(c, r - 1, () => {
        if (this._isSolidOrIntactBrick(c, r - 1) || this._isSolidOrIntactBrick(c, r)) return false;
        return (
          this._isClimbableLadder(c, r) ||
          this._isClimbableLadder(c, r - 1) ||
          this._isRope(c, r - 1) ||
          !this._hasGuardSupportUnder(c, r - 1)
        );
      });
    }
  }

  _trapGuardInHole(guard, hole) {
    guard.x = hole.col;
    guard.y = hole.row;
    guard.state = 'TRAPPED';
    guard.trapTimer = GUARD_TRAP_TIME;
    guard.moveDir = 0;
    hole.trappedGuard = guard;

    // 금괴를 들고 있었다면 구멍 바로 윗칸에 즉시 떨어뜨림
    if (guard.carryingGold) {
      this._dropGuardGold(guard, hole.col, Math.max(0, hole.row - 1));
    }

    this.score += GUARD_TRAP_SCORE;
    if (window.GameStorage) {
      window.GameStorage.updateHighScore(GAME_ID, this.score);
    }
    window.GameAudio?.playTrap();
    this._syncHUD();
  }

  _dropGuardGold(guard, targetCol, targetRow) {
    const gold = guard.carryingGold;
    if (!gold) return;

    let dropCol = Math.max(0, Math.min(COLS - 1, targetCol));
    let dropRow = Math.max(0, Math.min(ROWS - 2, targetRow));

    // 만약 해당 위치가 막혀 있거나 이미 다른 금괴가 있으면 인접한 열린 칸 탐색
    const isSpotClear = (c, r) =>
      this._isInBounds(c, r) &&
      !this._isSolidOrIntactBrick(c, r) &&
      !this._hasGoldAt(c, r);

    if (!isSpotClear(dropCol, dropRow)) {
      const offsets = [
        [-1, 0],
        [1, 0],
        [0, -1],
        [-1, -1],
        [1, -1]
      ];
      for (const [dc, dr] of offsets) {
        if (isSpotClear(dropCol + dc, dropRow + dr)) {
          dropCol += dc;
          dropRow += dr;
          break;
        }
      }
    }

    gold.col = dropCol;
    gold.row = dropRow;
    gold.carriedBy = null;
    gold.group.position.set(toWorldX(dropCol), toWorldY(dropRow) - 0.05, 0);
    gold.group.visible = true;

    guard.carryingGold = null;
    guard.pickupCooldown = 2.2;
    guard.mesh.goldCarryMesh.visible = false;
    window.GameAudio?.playGuardDropGold();
  }

  _updateGuards(dt) {
    for (const guard of this.guards) {
      if (guard.ropeDropCooldown > 0) {
        guard.ropeDropCooldown = Math.max(0, guard.ropeDropCooldown - dt);
      }
      if (guard.pickupCooldown > 0) {
        guard.pickupCooldown = Math.max(0, guard.pickupCooldown - dt);
      }

      // 1) 리스폰 대기 상태
      if (guard.state === 'RESPAWNING') {
        guard.respawnTimer -= dt;
        if (guard.respawnTimer <= 0) {
          this._respawnGuardAtTop(guard);
        }
        continue;
      }

      // 2) 구멍에 갇힌 상태
      if (guard.state === 'TRAPPED') {
        guard.trapTimer -= dt;
        guard.animPhase += dt * 18;
        if (guard.trapTimer <= 0) {
          const hole = this.dugHoles.get(`${Math.round(guard.x)},${Math.round(guard.y)}`);
          const hc = hole ? hole.col : Math.round(guard.x);
          const hr = hole ? hole.row : Math.round(guard.y);
          const preferredDir = this.player.x >= hc ? 1 : -1;
          let exitCol = hc + preferredDir;
          if (exitCol < 0 || exitCol >= COLS || this._isSolidOrIntactBrick(exitCol, hr - 1)) {
            const altCol = hc - preferredDir;
            exitCol =
              altCol >= 0 && altCol < COLS && !this._isSolidOrIntactBrick(altCol, hr - 1)
                ? altCol
                : hc;
          }

          guard.state = 'CLIMB_OUT';
          guard.climbOutProgress = 0;
          guard.climbStartX = hc;
          guard.climbStartY = hr;
          guard.climbExitX = exitCol;
          guard.climbExitY = Math.max(0, hr - 1);
          guard.facing = exitCol >= hc ? 1 : -1;
        }
        continue;
      }

      // 3) 구멍에서 기어오르는 상태
      if (guard.state === 'CLIMB_OUT') {
        guard.climbOutProgress += dt / GUARD_CLIMB_OUT_TIME;
        guard.animPhase += dt * 14;
        const p = Math.min(1, guard.climbOutProgress);
        if (p < 0.58) {
          const t = p / 0.58;
          guard.x = guard.climbStartX;
          guard.y = THREE.MathUtils.lerp(guard.climbStartY, guard.climbExitY, t);
        } else {
          const hole = this.dugHoles.get(`${guard.climbStartX},${guard.climbStartY}`);
          if (hole && hole.trappedGuard === guard) {
            hole.trappedGuard = null;
          }
          const t = (p - 0.58) / 0.42;
          guard.x = THREE.MathUtils.lerp(guard.climbStartX, guard.climbExitX, t);
          guard.y = guard.climbExitY;
        }
        if (p >= 1) {
          guard.x = guard.climbExitX;
          guard.y = guard.climbExitY;
          guard.state = 'WALK';
        }
        continue;
      }

      // 4) 구멍 빠짐 체크
      const col = Math.round(guard.x);
      const row = Math.round(guard.y);
      const openHole = this.dugHoles.get(`${col},${row}`);
      if (openHole && !openHole.trappedGuard && Math.abs(guard.y - row) < 0.35) {
        this._trapGuardInHole(guard, openHole);
        continue;
      }

      // 5) 금괴 줍기 / 일정 시간 후 내려놓기
      if (!guard.carryingGold && guard.pickupCooldown <= 0) {
        for (const gold of this.goldItems) {
          if (gold.collected || gold.carriedBy) continue;
          if (Math.hypot(guard.x - gold.col, guard.y - gold.row) < 0.42) {
            gold.carriedBy = guard;
            gold.group.visible = false;
            guard.carryingGold = gold;
            guard.goldHoldTimer = 4.5 + Math.random() * 5.5;
            guard.mesh.goldCarryMesh.visible = true;
            break;
          }
        }
      } else if (guard.carryingGold) {
        guard.goldHoldTimer -= dt;
        if (
          guard.goldHoldTimer <= 0 &&
          !openHole &&
          this._isSolidOrIntactBrick(col, row + 1) &&
          !this._hasGoldAt(col, row) &&
          Math.abs(guard.y - row) < 0.16
        ) {
          this._dropGuardGold(guard, col, row);
        }
      }

      if (guard.stuckEscapeTimer > 0) {
        guard.stuckEscapeTimer = Math.max(0, guard.stuckEscapeTimer - dt);
        if (guard.stuckEscapeTimer === 0) {
          guard.stuckEscapeDir = null;
        }
      }

      // 6) 추락 및 AI 이동 판정
      const nearCol = Math.abs(guard.x - col) < 0.42;
      const ladderAtCenter = nearCol && this._isClimbableLadder(col, Math.floor(guard.y + 0.52));
      const ladderSupport = this._isClimbableLadder(col, Math.floor(guard.y + 0.52));
      const ladderAbove = nearCol && this._isClimbableLadder(col, Math.floor(guard.y + 0.08));
      const ladderBelow = nearCol && this._isClimbableLadder(col, Math.floor(guard.y + 0.995));
      const topLadderRowForClimb = this._getClimbTopLadderRow(col, guard.y, nearCol);
      const minClimbY = topLadderRowForClimb >= 0 ? Math.max(0, topLadderRowForClimb - 1) : 0;
      const canClimbUp =
        topLadderRowForClimb >= 0 &&
        (ladderAtCenter || ladderAbove || (ladderBelow && guard.y > minClimbY + 0.004));
      const onRope =
        guard.ropeDropCooldown <= 0 &&
        this._isRope(col, row) &&
        Math.abs(guard.y - row) < 0.24;

      const supported =
        ladderSupport ||
        onRope ||
        (guard.y >= row - 0.03 && this._hasGuardSupportUnder(col, row));

      if (!supported) {
        guard.state = 'FALL';
        guard.stuckTimer = 0;
        const dxSnap = col - guard.x;
        guard.x += Math.sign(dxSnap) * Math.min(Math.abs(dxSnap), SNAP_SPEED * dt);
        const prevY = guard.y;
        guard.y += GUARD_FALL_SPEED * dt;

        // 낙하 중 구멍 착지 시 즉시 포획
        const fallRow = Math.round(guard.y);
        const fallHole = this.dugHoles.get(`${col},${fallRow}`);
        if (fallHole && !fallHole.trappedGuard && guard.y >= fallRow - 0.12) {
          this._trapGuardInHole(guard, fallHole);
          continue;
        }

        // 로프 잡기 (플레이어가 아래에 있을 때는 통과)
        if (guard.ropeDropCooldown <= 0 && Math.round(this.player.y) <= fallRow) {
          if (this._isRope(col, fallRow) && prevY <= fallRow + 0.12 && guard.y >= fallRow - 0.15) {
            guard.y = fallRow;
            guard.state = 'ROPE';
            continue;
          }
        }

        const floorRow = Math.floor(guard.y);
        if (guard.y >= floorRow && this._hasGuardSupportUnder(col, floorRow)) {
          guard.y = floorRow;
          guard.state = 'IDLE';
        } else if (guard.y > ROWS - 2) {
          guard.y = ROWS - 2;
          guard.state = 'IDLE';
        }
        continue;
      }

      // BFS 거리 필드와 축 정렬 우선 조향을 바탕으로 최적 이동 방향 결정
      const intent = this._chooseGuardDirection(
        guard,
        col,
        row,
        ladderAtCenter,
        canClimbUp,
        ladderBelow,
        onRope
      );

      if (intent === 'drop_rope') {
        guard.y += 0.28;
        guard.ropeDropCooldown = 0.28;
        guard.state = 'FALL';
        guard.stuckTimer = 0;
        continue;
      }

      if (intent === 'up' || intent === 'down') {
        const dxSnap = col - guard.x;
        guard.x += Math.sign(dxSnap) * Math.min(Math.abs(dxSnap), SNAP_SPEED * dt);

        if (intent === 'up') {
          const nextY = guard.y - GUARD_CLIMB_SPEED * dt;
          const headRow = Math.floor(nextY + 0.05);
          if (headRow < 0) {
            guard.y = 0;
          } else if (!this._isSolidOrIntactBrick(col, headRow)) {
            guard.y = Math.max(minClimbY, nextY);
          } else {
            guard.y = Math.max(headRow + 1, nextY);
          }
        } else {
          const nextY = guard.y + GUARD_CLIMB_SPEED * dt;
          const footRow = Math.floor(nextY + 0.98);
          if (this._isSolidOrIntactBrick(col, footRow)) {
            guard.y = footRow - 1;
          } else {
            guard.y = nextY;
          }
        }
        guard.state = 'CLIMB';
        guard.animPhase += dt * 9.5;
      } else if (intent === 'left' || intent === 'right') {
        const dir = intent === 'left' ? -1 : 1;
        guard.facing = dir;

        const targetRow = Math.round(guard.y);
        const dySnap = targetRow - guard.y;
        guard.y += Math.sign(dySnap) * Math.min(Math.abs(dySnap), SNAP_SPEED * dt);

        const speed = onRope ? GUARD_ROPE_SPEED : GUARD_WALK_SPEED;
        const nextX = guard.x + dir * speed * dt;
        const edgeCol = dir < 0 ? Math.floor(nextX + 0.14) : Math.ceil(nextX - 0.14);

        if (edgeCol < 0) {
          guard.x = 0;
        } else if (edgeCol >= COLS) {
          guard.x = COLS - 1;
        } else if (this._isSolidOrIntactBrick(edgeCol, targetRow)) {
          guard.x = dir < 0 ? edgeCol + 1 : edgeCol - 1;
        } else {
          guard.x = nextX;
        }
        guard.state = onRope ? 'ROPE' : 'WALK';
        guard.animPhase += dt * 11;
      } else {
        guard.state = onRope ? 'ROPE' : 'IDLE';
        guard.animPhase += dt * 2.5;
      }

      // 7) 스턱(Stuck) 자동 감지기: 예외 상황에서 0.65초 이상 제자리에 갇히면 중앙 정렬 후 대안 방향 탐색
      const movedDist = Math.hypot(guard.x - guard.stuckAnchorX, guard.y - guard.stuckAnchorY);
      if (movedDist > 0.12) {
        guard.stuckAnchorX = guard.x;
        guard.stuckAnchorY = guard.y;
        guard.stuckTimer = 0;
      } else if (Math.hypot(guard.x - this.player.x, guard.y - this.player.y) > 0.85) {
        guard.stuckTimer += dt;
        if (guard.stuckTimer >= 0.65) {
          guard.stuckTimer = 0;
          guard.stuckAnchorX = guard.x;
          guard.stuckAnchorY = guard.y;
          // 현재 유효한 격자 중심에 살짝 정렬해 모서리 끼임 해제
          if (!this._isSolidOrIntactBrick(col, row)) {
            guard.x = THREE.MathUtils.lerp(guard.x, col, 0.6);
            guard.y = THREE.MathUtils.lerp(guard.y, row, 0.6);
          }
          // 직전 고착 방향을 피해 탈출 가능한 다른 유효 방향을 0.55초간 우선 부여
          const altDirs = this._getValidGuardCellDirections(col, row, guard).filter(
            (d) => d !== guard.lastGridIntent
          );
          if (altDirs.length > 0) {
            guard.stuckEscapeDir = altDirs[Math.floor(Math.random() * altDirs.length)];
            guard.stuckEscapeTimer = 0.55;
          }
          guard.lastGridIntent = null;
        }
      }
    }
  }

  /**
   * 현재 격자 셀 (col, row)에서 BFS 그래프 규칙과 100% 동일하게 이동 가능한 방향 목록을 반환합니다.
   */
  _getValidGuardCellDirections(col, row, guard) {
    const dirs = [];
    const hasCellHorizontalSupport =
      this._hasGuardSupportUnder(col, row) ||
      this._isClimbableLadder(col, row) ||
      this._isRope(col, row);
    const hasLadderInCell = this._isClimbableLadder(col, row);
    const hasLadderBelowCell = this._isClimbableLadder(col, row + 1);
    const hasRopeInCell = guard.ropeDropCooldown <= 0 && this._isRope(col, row);

    if (hasCellHorizontalSupport) {
      if (col > 0 && !this._isSolidOrIntactBrick(col - 1, row)) {
        dirs.push('left');
      }
      if (col + 1 < COLS && !this._isSolidOrIntactBrick(col + 1, row)) {
        dirs.push('right');
      }
    }
    if (hasLadderInCell && row > 0 && !this._isSolidOrIntactBrick(col, row - 1)) {
      dirs.push('up');
    }
    if ((hasLadderInCell || hasLadderBelowCell) && row + 1 < ROWS && !this._isSolidOrIntactBrick(col, row + 1)) {
      dirs.push('down');
    }
    if (hasRopeInCell && !hasLadderInCell && row + 1 < ROWS && !this._isSolidOrIntactBrick(col, row + 1)) {
      dirs.push('drop_rope');
    }
    return dirs;
  }

  /**
   * 2단계 축 정렬 우선(Axis-Aligned Grid Steering) 가드 방향 결정기
   * 1단계: 현재 격자 셀 (col, row)에서 BFS 기준 최적 출구(best.dir)를 먼저 확정합니다.
   * 2단계: 목표 출구 축과 직교하는 좌표 오차가 크면, 반대 방향으로 도망가지 않고
   *        먼저 현재 셀 중심(col 또는 row)으로 이동 정렬한 뒤 매끄럽게 방향을 전환합니다.
   */
  _chooseGuardDirection(guard, col, row, ladderAtCenter, canClimbUp, ladderBelow, onRope) {
    const scoreAt = (c, r) => {
      if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return 9999;
      const d = this.aiField[r * COLS + c];
      if (d >= 0) return d;
      // 경로가 일시적으로 끊겨 있을 때는 맨해튼 거리로 폴백 유도
      return 1000 + Math.abs(c - Math.round(this.player.x)) + Math.abs(r - Math.round(this.player.y));
    };

    const validDirs = this._getValidGuardCellDirections(col, row, guard);
    const options = validDirs.map((dir) => {
      if (dir === 'left') return { dir, cost: scoreAt(col - 1, row) };
      if (dir === 'right') return { dir, cost: scoreAt(col + 1, row) };
      if (dir === 'up') return { dir, cost: scoreAt(col, row - 1) };
      return { dir, cost: scoreAt(col, row + 1) }; // 'down' | 'drop_rope'
    });

    if (options.length === 0) {
      if (canClimbUp && row > 0 && !this._isSolidOrIntactBrick(col, row - 1)) return 'up';
      if ((ladderAtCenter || ladderBelow) && row + 1 < ROWS && !this._isSolidOrIntactBrick(col, row + 1)) {
        return 'down';
      }
      return this.player.x >= guard.x ? 'right' : 'left';
    }

    // 1단계: 현재 셀에서 가장 유리한 출구 선택 (동점 시 기존 의도 유지로 미세 떨림 방지)
    let best = options[0];
    let bestScore = Infinity;
    for (const opt of options) {
      let adjusted = opt.cost;
      if (opt.dir === guard.lastGridIntent) adjusted -= 0.15;
      if (guard.stuckEscapeDir && opt.dir === guard.stuckEscapeDir) adjusted -= 1.2;
      if (adjusted < bestScore) {
        bestScore = adjusted;
        best = opt;
      }
    }
    guard.lastGridIntent = best.dir;

    // 2단계: 축 정렬 우선 조향 (사다리 꼭대기·분기점 끼임 및 앞뒤 진동 원천 차단)
    if (best.dir === 'left' || best.dir === 'right') {
      const dy = row - guard.y;
      if (Math.abs(dy) > 0.14) {
        if (dy < 0 && canClimbUp) {
          // 아직 목표 행(row)보다 아래에 있음(예: 사다리 최상단 경계) -> 위로 마저 올라감
          return 'up';
        }
        if (dy > 0 && (ladderAtCenter || ladderBelow)) {
          // 아직 목표 행(row)보다 위에 있음 -> 아래로 마저 내려감
          return 'down';
        }
      }
      return best.dir;
    }

    if (best.dir === 'up' || best.dir === 'down' || best.dir === 'drop_rope') {
      const dx = col - guard.x;
      if (Math.abs(dx) > 0.14) {
        const alignDir = dx < 0 ? 'left' : 'right';
        const checkCol = alignDir === 'left' ? Math.floor(guard.x - 0.14) : Math.ceil(guard.x + 0.14);
        if (!this._isSolidOrIntactBrick(checkCol, row)) {
          return alignDir;
        }
      }
      if (best.dir === 'up' && !canClimbUp) {
        return guard.x > col ? 'left' : guard.x < col ? 'right' : 'idle';
      }
      if (best.dir === 'drop_rope' && !onRope) {
        return guard.x > col ? 'left' : 'right';
      }
      return best.dir;
    }

    return best.dir;
  }

  _respawnGuardAtTop(guard) {
    const candidates = [];
    for (const row of [1, 2]) {
      for (let c = 1; c < COLS - 1; c += 1) {
        if (this.grid[row][c] === TILE.EMPTY && !this._isSolidOrIntactBrick(c, row)) {
          candidates.push({ col: c, row, dist: Math.abs(c - this.player.x) });
        }
      }
    }
    candidates.sort((a, b) => b.dist - a.dist);
    const chosen = candidates[0] || { col: Math.floor(COLS / 2), row: 1 };

    guard.x = chosen.col;
    guard.y = chosen.row;
    guard.state = 'FALL';
    guard.mesh.root.visible = true;
    this._spawnGuardRespawnParticles(chosen.col, chosen.row);
    window.GameAudio?.playGuardRespawn();
  }

  _checkGuardCatchPlayer() {
    for (const guard of this.guards) {
      if (
        guard.state === 'TRAPPED' ||
        guard.state === 'RESPAWNING' ||
        guard.state === 'CLIMB_OUT'
      ) {
        continue;
      }
      const dist = Math.hypot(this.player.x - guard.x, this.player.y - guard.y);
      if (dist < 0.52) {
        this._handlePlayerFail('적(가드)에게 붙잡혔습니다!');
        return;
      }
    }
  }

  _syncGuardVisuals() {
    for (const guard of this.guards) {
      const gm = guard.mesh;
      if (guard.state === 'RESPAWNING') {
        gm.root.visible = false;
        continue;
      }
      gm.root.visible = true;
      gm.root.position.set(toWorldX(guard.x), toWorldY(guard.y), 0.04);

      const targetRotY = guard.state === 'CLIMB' ? Math.PI : guard.facing >= 0 ? 0 : Math.PI;
      gm.bodyGroup.rotation.y = THREE.MathUtils.lerp(gm.bodyGroup.rotation.y, targetRotY, 0.25);

      const ph = guard.animPhase;
      if (guard.state === 'TRAPPED') {
        gm.leftArmPivot.rotation.x = -Math.PI * 0.8 + Math.sin(ph) * 0.45;
        gm.rightArmPivot.rotation.x = -Math.PI * 0.8 - Math.sin(ph) * 0.45;
        gm.leftLegPivot.rotation.x = Math.sin(ph) * 0.35;
        gm.rightLegPivot.rotation.x = -Math.sin(ph) * 0.35;
        gm.bodyGroup.position.x = Math.sin(ph * 1.5) * 0.035;
      } else if (guard.state === 'WALK' || guard.state === 'CLIMB_OUT') {
        gm.bodyGroup.position.x = 0;
        gm.leftLegPivot.rotation.x = Math.sin(ph) * 0.65;
        gm.rightLegPivot.rotation.x = -Math.sin(ph) * 0.65;
        gm.leftArmPivot.rotation.x = -Math.sin(ph) * 0.5;
        gm.rightArmPivot.rotation.x = Math.sin(ph) * 0.5;
      } else if (guard.state === 'CLIMB') {
        gm.bodyGroup.position.x = 0;
        gm.leftArmPivot.rotation.x = -Math.PI * 0.65 + Math.sin(ph) * 0.45;
        gm.rightArmPivot.rotation.x = -Math.PI * 0.65 - Math.sin(ph) * 0.45;
        gm.leftLegPivot.rotation.x = Math.sin(ph) * 0.38;
        gm.rightLegPivot.rotation.x = -Math.sin(ph) * 0.38;
      } else if (guard.state === 'ROPE') {
        gm.bodyGroup.position.x = 0;
        gm.leftArmPivot.rotation.x = -Math.PI * 0.85;
        gm.rightArmPivot.rotation.x = -Math.PI * 0.85;
        gm.leftLegPivot.rotation.x = Math.sin(ph) * 0.3;
        gm.rightLegPivot.rotation.x = -Math.sin(ph) * 0.3;
      } else {
        gm.bodyGroup.position.x = 0;
        gm.leftLegPivot.rotation.x = 0;
        gm.rightLegPivot.rotation.x = 0;
        gm.leftArmPivot.rotation.x = 0.1;
        gm.rightArmPivot.rotation.x = -0.1;
      }

      if (gm.beaconMesh) {
        if (guard.state === 'TRAPPED') {
          gm.beaconMesh.material = this.materials.guardBeaconTrapped;
          gm.beaconMesh.scale.setScalar(1.0 + Math.sin(ph * 1.6) * 0.25);
        } else {
          gm.beaconMesh.material = this.materials.guardBeaconAlert;
          gm.beaconMesh.scale.setScalar(1.0);
        }
      }

      if (gm.goldCarryMesh.visible) {
        gm.goldCarryMesh.rotation.y += 0.08;
      }
    }
  }

  _spawnGuardCrushParticles(col, row) {
    const center = new THREE.Vector3(toWorldX(col), toWorldY(row), 0.15);
    for (let i = 0; i < 14; i += 1) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xff3e6c : 0xfbbf24,
        transparent: true,
        opacity: 1
      });
      const mesh = new THREE.Mesh(this.geometries.debrisCube, mat);
      mesh.position.copy(center);
      this.vfxGroup.add(mesh);
      this.particles.push({
        mesh,
        mat,
        vx: (Math.random() - 0.5) * 4.8,
        vy: Math.random() * 4.6 + 1.5,
        vz: (Math.random() - 0.5) * 3.5 + 0.8,
        rx: (Math.random() - 0.5) * 14,
        ry: (Math.random() - 0.5) * 14,
        gravity: 11,
        life: 0.55,
        maxLife: 0.55
      });
    }
  }

  _spawnGuardRespawnParticles(col, row) {
    const center = new THREE.Vector3(toWorldX(col), toWorldY(row), 0.15);
    for (let i = 0; i < 12; i += 1) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xfb7185 : this.activeTheme.primaryHex,
        transparent: true,
        opacity: 0.95
      });
      const mesh = new THREE.Mesh(this.geometries.sparkle, mat);
      mesh.position.set(
        center.x + (Math.random() - 0.5) * 0.5,
        center.y + 0.6,
        0.2
      );
      this.vfxGroup.add(mesh);
      this.particles.push({
        mesh,
        mat,
        vx: (Math.random() - 0.5) * 1.4,
        vy: -2.2 - Math.random() * 1.6,
        vz: 0.3,
        rx: 6,
        ry: 6,
        gravity: 0,
        life: 0.45,
        maxLife: 0.45
      });
    }
  }

  /**
   * 7. 3D 레이저 빔 & 파편 파티클 이펙트
   */
  _spawnDigVfx(col, row) {
    const targetPos = new THREE.Vector3(toWorldX(col), toWorldY(row), 0);
    const startPos = new THREE.Vector3();
    this.playerMesh.emitterTip.getWorldPosition(startPos);

    const delta = new THREE.Vector3().subVectors(targetPos, startPos);
    const length = Math.max(0.2, delta.length());
    const mid = new THREE.Vector3().addVectors(startPos, targetPos).multiplyScalar(0.5);
    const quat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      delta.clone().normalize()
    );

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95
    });
    const glowMat = new THREE.MeshBasicMaterial({
      color: this.activeTheme.primaryHex,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending
    });

    const coreMesh = new THREE.Mesh(this.geometries.laserUnit, coreMat);
    coreMesh.scale.set(1, length, 1);
    coreMesh.position.copy(mid);
    coreMesh.quaternion.copy(quat);

    const glowMesh = new THREE.Mesh(this.geometries.laserGlowUnit, glowMat);
    glowMesh.scale.set(1, length, 1);
    glowMesh.position.copy(mid);
    glowMesh.quaternion.copy(quat);

    this.vfxGroup.add(coreMesh, glowMesh);
    this.laserBeams.push({ coreMesh, glowMesh, coreMat, glowMat, life: 0.22, maxLife: 0.22 });

    // 순간 섬광 포인트 라이트
    this.fxLight.color.setHex(this.activeTheme.primaryHex);
    this.fxLight.position.copy(targetPos).add(new THREE.Vector3(0, 0.2, 0.8));
    this.fxLight.intensity = 4.2;
    this.fxLightTimer = 0.2;

    // 3D 벽돌 파편 큐브 16개 생성
    for (let i = 0; i < 16; i += 1) {
      const mat = new THREE.MeshStandardMaterial({
        color: i % 3 === 0 ? this.activeTheme.primaryHex : this.activeTheme.brickHex,
        emissive: this.activeTheme.primaryHex,
        emissiveIntensity: i % 3 === 0 ? 0.9 : 0.25,
        transparent: true,
        opacity: 1
      });
      const mesh = new THREE.Mesh(this.geometries.debrisCube, mat);
      mesh.position.set(
        targetPos.x + (Math.random() - 0.5) * 0.6,
        targetPos.y + (Math.random() - 0.5) * 0.6,
        (Math.random() - 0.5) * 0.5
      );
      this.vfxGroup.add(mesh);
      this.particles.push({
        mesh,
        mat,
        vx: (Math.random() - 0.5) * 5.2,
        vy: Math.random() * 4.5 + 1.2,
        vz: (Math.random() - 0.5) * 4.2 + 1.0,
        rx: (Math.random() - 0.5) * 14,
        ry: (Math.random() - 0.5) * 14,
        gravity: 12,
        life: 0.55 + Math.random() * 0.25,
        maxLife: 0.75
      });
    }
  }

  _spawnRestoreParticles(col, row) {
    const center = new THREE.Vector3(toWorldX(col), toWorldY(row), 0.2);
    for (let i = 0; i < 10; i += 1) {
      const mat = new THREE.MeshBasicMaterial({
        color: this.activeTheme.primaryHex,
        transparent: true,
        opacity: 0.9
      });
      const mesh = new THREE.Mesh(this.geometries.sparkle, mat);
      const angle = (Math.PI * 2 * i) / 10;
      mesh.position.set(
        center.x + Math.cos(angle) * 0.55,
        center.y + Math.sin(angle) * 0.55,
        0.25
      );
      this.vfxGroup.add(mesh);
      this.particles.push({
        mesh,
        mat,
        vx: -Math.cos(angle) * 2.2,
        vy: -Math.sin(angle) * 2.2,
        vz: 0,
        rx: 6,
        ry: 6,
        gravity: 0,
        life: 0.3,
        maxLife: 0.3
      });
    }
  }

  _spawnGoldParticles(col, row) {
    const center = new THREE.Vector3(toWorldX(col), toWorldY(row), 0.15);
    this.fxLight.color.setHex(0xfde047);
    this.fxLight.position.copy(center).add(new THREE.Vector3(0, 0, 0.8));
    this.fxLight.intensity = 4.5;
    this.fxLightTimer = 0.22;

    for (let i = 0; i < 14; i += 1) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xfef08a : 0xf59e0b,
        transparent: true,
        opacity: 1
      });
      const mesh = new THREE.Mesh(this.geometries.sparkle, mat);
      mesh.position.copy(center);
      this.vfxGroup.add(mesh);
      this.particles.push({
        mesh,
        mat,
        vx: (Math.random() - 0.5) * 4.4,
        vy: Math.random() * 4.2 + 1.5,
        vz: (Math.random() - 0.5) * 3.2,
        rx: 8,
        ry: 10,
        gravity: 7,
        life: 0.55,
        maxLife: 0.55
      });
    }
  }

  _spawnEscapeBeaconParticles(col, row) {
    const center = new THREE.Vector3(toWorldX(col), toWorldY(row), 0);
    for (let i = 0; i < 4; i += 1) {
      const mat = new THREE.MeshBasicMaterial({
        color: this.activeTheme.escapeHex,
        transparent: true,
        opacity: 0.95
      });
      const mesh = new THREE.Mesh(this.geometries.sparkle, mat);
      mesh.position.set(
        center.x + (Math.random() - 0.5) * 0.5,
        center.y + (Math.random() - 0.5) * 0.4,
        0.15
      );
      this.vfxGroup.add(mesh);
      this.particles.push({
        mesh,
        mat,
        vx: (Math.random() - 0.5) * 0.8,
        vy: 2.2 + Math.random() * 1.4,
        vz: 0.5,
        rx: 4,
        ry: 4,
        gravity: -1.5,
        life: 0.7,
        maxLife: 0.7
      });
    }
  }

  _updateVfx(dt, elapsed) {
    // 1) 레이저 빔 감쇠
    for (let i = this.laserBeams.length - 1; i >= 0; i -= 1) {
      const beam = this.laserBeams[i];
      beam.life -= dt;
      if (beam.life <= 0) {
        this.vfxGroup.remove(beam.coreMesh, beam.glowMesh);
        beam.coreMat.dispose();
        beam.glowMat.dispose();
        this.laserBeams.splice(i, 1);
      } else {
        const ratio = beam.life / beam.maxLife;
        beam.coreMat.opacity = ratio;
        beam.glowMat.opacity = ratio * 0.55;
      }
    }

    // 2) 3D 파편 및 스파클 업데이트
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.vfxGroup.remove(pt.mesh);
        pt.mat.dispose();
        this.particles.splice(i, 1);
      } else {
        pt.vy -= pt.gravity * dt;
        pt.mesh.position.x += pt.vx * dt;
        pt.mesh.position.y += pt.vy * dt;
        pt.mesh.position.z += pt.vz * dt;
        pt.mesh.rotation.x += pt.rx * dt;
        pt.mesh.rotation.y += pt.ry * dt;
        const ratio = Math.max(0.05, pt.life / pt.maxLife);
        pt.mesh.scale.setScalar(ratio);
        pt.mat.opacity = ratio;
      }
    }

    // 3) 동적 효과 라이트 페이드아웃
    if (this.fxLightTimer > 0) {
      this.fxLightTimer = Math.max(0, this.fxLightTimer - dt);
      this.fxLight.intensity = (this.fxLightTimer / 0.22) * 4.2;
    } else {
      this.fxLight.intensity = 0;
    }

    // 4) 금괴 회전 및 부유 애니메이션
    for (const gold of this.goldItems) {
      if (gold.collected) continue;
      gold.group.rotation.y = elapsed * 2.1 + gold.phase;
      gold.group.position.y =
        toWorldY(gold.row) - 0.05 + Math.sin(elapsed * 3.1 + gold.phase) * 0.08;
    }

    // 5) 배경 먼지 천천히 회전
    if (this.dustPoints) {
      this.dustPoints.rotation.y = Math.sin(elapsed * 0.08) * 0.08;
    }
  }

  _clearVfx() {
    this.laserBeams.forEach((b) => {
      b.coreMat.dispose();
      b.glowMat.dispose();
    });
    this.particles.forEach((p) => p.mat.dispose());
    this.laserBeams = [];
    this.particles = [];
    this.vfxGroup.clear();
  }

  /**
   * 8. 플레이어 3D 캐릭터 위치·관절 애니메이션 및 다이나믹 카메라 보간
   */
  _syncPlayerTransform(dt) {
    const p = this.player;
    const pm = this.playerMesh;

    const wx = toWorldX(p.x);
    const wy = toWorldY(p.y);
    pm.root.position.set(wx, wy, 0.05);

    // 플레이어 주위 동적 라이트 동기화
    this.playerLight.position.set(wx, wy + 0.35, 1.35);

    // 방향 전환 회전
    const targetRotY = p.state === 'CLIMB' ? Math.PI : p.facing >= 0 ? 0 : Math.PI;
    pm.bodyGroup.rotation.y = THREE.MathUtils.lerp(pm.bodyGroup.rotation.y, targetRotY, 0.28);

    // 상태별 관절 모션
    const ph = p.animPhase;
    if (p.state === 'WALK') {
      pm.leftLegPivot.rotation.x = Math.sin(ph) * 0.72;
      pm.rightLegPivot.rotation.x = -Math.sin(ph) * 0.72;
      pm.leftArmPivot.rotation.x = -Math.sin(ph) * 0.55;
      pm.rightArmPivot.rotation.x = Math.sin(ph) * 0.55;
      pm.bodyGroup.position.y = Math.abs(Math.sin(ph)) * 0.05;
    } else if (p.state === 'CLIMB') {
      pm.leftArmPivot.rotation.x = -Math.PI * 0.65 + Math.sin(ph) * 0.45;
      pm.rightArmPivot.rotation.x = -Math.PI * 0.65 - Math.sin(ph) * 0.45;
      pm.leftLegPivot.rotation.x = Math.sin(ph) * 0.4;
      pm.rightLegPivot.rotation.x = -Math.sin(ph) * 0.4;
      pm.bodyGroup.position.y = 0;
    } else if (p.state === 'ROPE') {
      pm.leftArmPivot.rotation.x = -Math.PI * 0.88;
      pm.rightArmPivot.rotation.x = -Math.PI * 0.88;
      pm.leftLegPivot.rotation.x = Math.sin(ph) * 0.32;
      pm.rightLegPivot.rotation.x = -Math.sin(ph) * 0.32;
      pm.bodyGroup.position.y = -0.05;
    } else if (p.state === 'FALL') {
      pm.leftArmPivot.rotation.x = -Math.PI * 0.72;
      pm.rightArmPivot.rotation.x = -Math.PI * 0.72;
      pm.leftLegPivot.rotation.x = 0.25;
      pm.rightLegPivot.rotation.x = -0.25;
      pm.bodyGroup.position.y = 0;
    } else if (p.state === 'DIG') {
      pm.rightArmPivot.rotation.x = -Math.PI * 0.48;
      pm.leftArmPivot.rotation.x = 0.22;
      pm.leftLegPivot.rotation.x = 0.15;
      pm.rightLegPivot.rotation.x = -0.15;
    } else {
      // IDLE 호흡 애니메이션
      pm.leftLegPivot.rotation.x = THREE.MathUtils.lerp(pm.leftLegPivot.rotation.x, 0, 0.2);
      pm.rightLegPivot.rotation.x = THREE.MathUtils.lerp(pm.rightLegPivot.rotation.x, 0, 0.2);
      pm.leftArmPivot.rotation.x = THREE.MathUtils.lerp(pm.leftArmPivot.rotation.x, 0.08, 0.2);
      pm.rightArmPivot.rotation.x = THREE.MathUtils.lerp(pm.rightArmPivot.rotation.x, -0.08, 0.2);
      pm.bodyGroup.position.y = Math.sin(ph) * 0.025;
    }

    // 실시간 땅 파기 조준 미리보기 동기화 (바라보는 방향 우선, 불가능하면 반대쪽 확인)
    if (this.digPreviewGroup) {
      if (this.paused || this.stageEnded) {
        this.digPreviewGroup.visible = false;
      } else {
        const primaryDir = p.facing >= 0 ? 1 : -1;
        const target = this._getDigTarget(primaryDir) || this._getDigTarget(-primaryDir);
        if (target) {
          this.digPreviewGroup.visible = true;
          this.digPreviewGroup.position.set(toWorldX(target.tc), toWorldY(target.tr), 0.02);
        } else {
          this.digPreviewGroup.visible = false;
        }
      }
    }

    // 상태 토스트 자동 페이드 아웃
    if (this.statusTimer > 0) {
      this.statusTimer = Math.max(0, this.statusTimer - dt);
      if (this.statusTimer === 0) {
        this.statusBanner.classList.remove('is-visible');
      }
    }
  }

  _computeCameraTarget() {
    const px = toWorldX(this.player.x);
    const py = toWorldY(this.player.y);

    if (this.cameraMode === '3d') {
      // 전체 28×16 보드와 좌우 경계 기둥이 어떤 위치에서도 잘리지 않는 디오라마 3D 시점
      return {
        targetPos: new THREE.Vector3(px * 0.14, py * 0.14 + 2.3, this.fitZ * 1.07),
        lookAt: new THREE.Vector3(px * 0.08, py * 0.08 - 0.1, 0)
      };
    }

    return {
      targetPos: new THREE.Vector3(px * 0.1, py * 0.07 + 0.2, this.fitZ),
      lookAt: new THREE.Vector3(px * 0.04, py * 0.03, 0)
    };
  }

  _updateCamera(dt) {
    const { targetPos, lookAt } = this._computeCameraTarget();
    const alpha = Math.min(1, 1 - Math.exp(-7 * dt));
    this.camCurrentPos.lerp(targetPos, alpha);
    this.camCurrentLook.lerp(lookAt, alpha);
    this.camera.position.copy(this.camCurrentPos);
    this.camera.lookAt(this.camCurrentLook);
  }

  /**
   * 메인 rAF 루프 (고정 타임스텝 물리 + 렌더링)
   */
  _animate(now) {
    const frameDt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    if (!this.paused && !this.stageEnded) {
      this.accumulator += frameDt;
      while (this.accumulator >= FIXED_DT) {
        this._fixedUpdate(FIXED_DT);
        this.accumulator -= FIXED_DT;
      }
    }

    this._syncPlayerTransform(frameDt);
    this._syncGuardVisuals();
    this._updateVfx(frameDt, now / 1000);
    this._updateCamera(frameDt);
    this.renderer.render(this.scene, this.camera);

    requestAnimationFrame(this._animate);
  }

  /**
   * 9. HUD, 네이티브 모달 및 버튼 상호작용 바인딩
   */
  _bindUIEvents() {
    [
      this.pauseDialog,
      this.clearDialog,
      this.failDialog,
      this.stageSelectDialog,
      this.controlsDialog
    ].forEach((dlg) => {
      installDialogLightDismissFallback(dlg);
      dlg.addEventListener('close', () => {
        dlg.returnValue = '';
        if (dlg === this.pauseDialog || dlg === this.stageSelectDialog || dlg === this.controlsDialog) {
          this.paused = false;
        }
      });
    });

    this.cameraToggleBtn.addEventListener('click', () => this.toggleCameraMode());

    document.getElementById('theme-cycle-btn').addEventListener('click', () => {
      window.GameAudio?.unlock();
      window.GameAudio?.playClick();
      const currentIdx =
        this.themeOverrideIdx !== null ? this.themeOverrideIdx : this.activeTheme.index;
      this.selectThemePreview((currentIdx + 1) % CHAPTER_THEMES.length);
    });

    this.padToggleBtn.addEventListener('click', () => {
      window.GameAudio?.unlock();
      window.GameAudio?.playClick();
      const active = this.shellEl.getAttribute('data-force-pad') === 'true';
      const next = !active;
      this.shellEl.setAttribute('data-force-pad', String(next));
      this.padToggleBtn.setAttribute('aria-pressed', String(next));
      this.padToggleBtn.classList.toggle('is-active', next);
      setTimeout(() => this._handleResize(), 40);
    });

    this.soundToggleBtn.addEventListener('click', () => {
      if (window.GameAudio) {
        window.GameAudio.toggleMute();
      }
      this._syncSoundUI();
    });

    document.getElementById('restart-btn').addEventListener('click', () => {
      window.GameAudio?.unlock();
      window.GameAudio?.playClick();
      this.restartCurrentStage();
    });

    document.getElementById('pause-btn').addEventListener('click', () => this.openPauseModal());
    document.getElementById('stage-select-btn').addEventListener('click', () =>
      this.openStageSelectModal()
    );
    document.getElementById('help-btn').addEventListener('click', () => {
      window.GameAudio?.unlock();
      window.GameAudio?.playClick();
      this.paused = true;
      this.controlsDialog.showModal();
    });

    document.getElementById('pause-restart-btn').addEventListener('click', () => {
      this.pauseDialog.close();
      this.restartCurrentStage();
    });
    document.getElementById('pause-stage-select-btn').addEventListener('click', () => {
      this.pauseDialog.close();
      this.openStageSelectModal();
    });

    document.getElementById('clear-replay-btn').addEventListener('click', () => {
      this.clearDialog.close();
      this.loadStage(this.currentStageNum, { resetScore: false });
    });
    document.getElementById('clear-next-btn').addEventListener('click', () => {
      this.clearDialog.close();
      const nextStage =
        this.currentStageNum >= TOTAL_IMPLEMENTED_STAGES ? 1 : this.currentStageNum + 1;
      this.themeOverrideIdx = null;
      this.loadStage(nextStage, { resetScore: false });
    });

    document.getElementById('fail-retry-btn').addEventListener('click', () => {
      this.failDialog.close();
      this.restartCurrentStage();
    });

    // 1~150 스테이지 선택기 내부 컨트롤
    const practiceBtn = document.getElementById('practice-toggle-btn');
    practiceBtn?.addEventListener('click', () => {
      window.GameAudio?.unlock();
      window.GameAudio?.playClick();
      const next = !(window.GameStorage ? window.GameStorage.getPracticeMode() : true);
      if (window.GameStorage) {
        window.GameStorage.setPracticeMode(next);
      }
      this._renderStageSelector();
    });

    const jumpForm = document.getElementById('stage-jump-form');
    jumpForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      const inputEl = document.getElementById('stage-jump-input');
      const target = Math.max(
        1,
        Math.min(TOTAL_IMPLEMENTED_STAGES, parseInt(inputEl?.value || '1', 10) || 1)
      );
      window.GameAudio?.unlock();
      window.GameAudio?.playClick();
      this.themeOverrideIdx = null;
      this.stageSelectDialog.close();
      this.loadStage(target, { resetScore: false });
    });
  }

  _handleQuickAction(action) {
    if (action === 'toggleCamera') {
      this.toggleCameraMode();
    } else if (action === 'togglePause') {
      if (this.pauseDialog.open) {
        this.pauseDialog.close();
      } else if (!this.stageEnded) {
        this.openPauseModal();
      }
    } else if (action === 'restart') {
      this.restartCurrentStage();
    } else if (action === 'retry') {
      if (this.failDialog.open) {
        this.failDialog.close();
      }
      this.restartCurrentStage();
    }
  }

  toggleCameraMode() {
    window.GameAudio?.unlock();
    window.GameAudio?.playCameraSwitch();
    this.cameraMode = this.cameraMode === '2.5d' ? '3d' : '2.5d';
    if (window.GameStorage) {
      window.GameStorage.setCameraMode(this.cameraMode);
    }
    this._syncCameraUI();
    this.showBanner(
      this.cameraMode === '3d' ? '입체 3D 추적 카메라 활성화' : '2.5D 정면 시네마틱 뷰 전환'
    );
  }

  selectThemePreview(index) {
    this.themeOverrideIdx = index;
    const theme = getChapterThemeByIndex(index);
    this.applyTheme(theme);
    this.showBanner(`${theme.name} (${theme.rangeLabel}) 테마 적용`);
  }

  restartCurrentStage() {
    const resetLives = this.lives <= 0;
    if (resetLives) {
      this.lives = 5;
      this.score = 0;
    }
    this.loadStage(this.currentStageNum, { resetScore: false });
  }

  openPauseModal() {
    window.GameAudio?.unlock();
    window.GameAudio?.playClick();
    this.paused = true;
    document.getElementById('pause-stage-hint').textContent =
      `STAGE ${String(this.currentStageNum).padStart(2, '0')} (${this.levelData.name}): ${this.levelData.hint}`;
    this.pauseDialog.showModal();
  }

  openStageSelectModal() {
    window.GameAudio?.unlock();
    window.GameAudio?.playClick();
    this.paused = true;
    this.selectorChapterIdx = Math.floor((this.currentStageNum - 1) / 30);

    const jumpInput = document.getElementById('stage-jump-input');
    if (jumpInput) {
      jumpInput.value = String(this.currentStageNum);
    }

    this._renderStageSelector();
    this.stageSelectDialog.showModal();
  }

  _renderStageSelector() {
    const progress = window.GameStorage
      ? window.GameStorage.getGameProgress(GAME_ID, TOTAL_PLANNED_STAGES)
      : { clearedStages: [], clearedCount: 0, totalStages: TOTAL_PLANNED_STAGES };
    const practiceMode = window.GameStorage ? window.GameStorage.getPracticeMode() : true;
    const maxCleared = progress.clearedStages.length
      ? Math.max(...progress.clearedStages)
      : 0;
    const maxUnlocked = Math.max(1, maxCleared + 1);

    const badge = document.getElementById('stage-progress-badge');
    if (badge) {
      badge.textContent = `클리어 ${progress.clearedCount} / ${TOTAL_PLANNED_STAGES}`;
    }

    const practiceBtn = document.getElementById('practice-toggle-btn');
    if (practiceBtn) {
      practiceBtn.setAttribute('aria-pressed', String(practiceMode));
      practiceBtn.classList.toggle('is-active', practiceMode);
      practiceBtn.textContent = practiceMode ? '자유 연습 모드 ON' : '도전 진행 모드';
    }

    // 5개 챕터 탭 렌더
    const tabsEl = document.getElementById('stage-chapter-tabs');
    tabsEl.innerHTML = '';
    CHAPTER_THEMES.forEach((theme, idx) => {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.role = 'tab';
      tab.className = `chapter-tab-btn ${idx === this.selectorChapterIdx ? 'is-active' : ''}`;
      tab.style.setProperty('--tab-accent', theme.hudAccent);
      tab.setAttribute('aria-selected', String(idx === this.selectorChapterIdx));
      const startS = idx * 30 + 1;
      const endS = (idx + 1) * 30;
      tab.innerHTML = `<span class="theme-swatch" style="background:${theme.hudAccent}"></span>CH ${idx + 1} (${startS}~${endS})`;
      tab.addEventListener('click', () => {
        window.GameAudio?.playClick();
        this.selectorChapterIdx = idx;
        this._renderStageSelector();
      });
      tabsEl.appendChild(tab);
    });

    // 선택된 챕터의 30개 스테이지 그리드 렌더
    const activeChapter = getChapterThemeByIndex(this.selectorChapterIdx);
    const captionEl = document.getElementById('stage-chapter-caption');
    if (captionEl) {
      captionEl.textContent = `${activeChapter.name} (${activeChapter.rangeLabel}) · ★ 시그니처 1~15 / ✓ 클리어 완료`;
    }

    const gridEl = document.getElementById('stage-num-grid');
    gridEl.innerHTML = '';
    const startStage = this.selectorChapterIdx * 30 + 1;
    const endStage = Math.min(TOTAL_IMPLEMENTED_STAGES, startStage + 29);

    for (let s = startStage; s <= endStage; s += 1) {
      const meta = getStageMeta(s);
      const isCleared = progress.clearedStages.includes(s);
      const isUnlocked = practiceMode || isCleared || s <= maxUnlocked;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.disabled = !isUnlocked;
      btn.title = `${meta.name} (${activeChapter.name})`;
      btn.className = `stage-num-btn ${s === this.currentStageNum ? 'is-current' : ''} ${
        isCleared ? 'is-cleared' : ''
      }`;
      const tag = isCleared ? '✓ 클리어' : meta.isSignature ? '★ 시그니처' : isUnlocked ? '도전' : '잠금';
      btn.innerHTML = `<span>${String(s).padStart(3, '0')}</span><span class="stage-num-tag">${tag}</span>`;
      btn.addEventListener('click', () => {
        window.GameAudio?.playClick();
        this.themeOverrideIdx = null;
        this.stageSelectDialog.close();
        this.loadStage(s, { resetScore: false });
      });
      gridEl.appendChild(btn);
    }

    // 5개 컬러 테마 빠른 미리보기 칩
    const themeRow = document.getElementById('theme-chip-row');
    themeRow.innerHTML = '';
    CHAPTER_THEMES.forEach((theme, idx) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'theme-chip-btn';
      chip.innerHTML = `
        <span class="theme-swatch" style="background:${theme.hudAccent}"></span>
        <span>${theme.name}</span>
      `;
      chip.addEventListener('click', () => {
        window.GameAudio?.playClick();
        this.selectThemePreview(idx);
      });
      themeRow.appendChild(chip);
    });
  }

  showBanner(text, duration = 2.6) {
    this.statusBanner.textContent = text;
    this.statusBanner.classList.add('is-visible');
    this.statusTimer = duration;
  }

  _syncStageLabel() {
    if (!this.levelData) return;
    this.hudStageLabel.textContent = `STAGE ${String(this.currentStageNum).padStart(2, '0')} · ${this.activeTheme.name}`;
  }

  _syncHUD() {
    const collected = this.goldItems.filter((g) => g.collected).length;
    const total = this.goldItems.length;
    this.hudGold.textContent = `${collected} / ${total}`;
    this.hudScore.textContent = String(this.score).padStart(6, '0');
    this.hudLives.textContent = `× ${this.lives}`;
    this.hudHoles.textContent = String(this.dugHoles.size);
    if (this.hudGuards) {
      this.hudGuards.textContent = String(this.guards.length);
    }
    this._syncStageLabel();
  }

  _syncCameraUI() {
    const is3d = this.cameraMode === '3d';
    this.cameraModeLabel.textContent = is3d ? '3D' : '2.5D';
    this.cameraToggleBtn.classList.toggle('is-active', is3d);
  }

  _syncSoundUI() {
    const muted = window.GameAudio ? window.GameAudio.isMuted() : false;
    this.soundToggleBtn.setAttribute('aria-pressed', String(!muted));
    this.soundIcon.textContent = muted ? '🔇' : '🔊';
  }

  _exposeDebugHandle() {
    window.__lodeRunner = {
      getSnapshot: () => ({
        stageNumber: this.currentStageNum,
        themeId: this.activeTheme.id,
        cameraMode: this.cameraMode,
        score: this.score,
        lives: this.lives,
        activeHoles: this.dugHoles.size,
        escapeActive: this.escapeActive,
        stageEnded: this.stageEnded,
        goldCollected: this.goldItems.filter((g) => g.collected).length,
        goldTotal: this.goldItems.length,
        guardCount: this.guards.length,
        guards: this.guards.map((g) => ({
          id: g.id,
          x: Number(g.x.toFixed(2)),
          y: Number(g.y.toFixed(2)),
          state: g.state,
          carryingGold: Boolean(g.carryingGold)
        })),
        player: {
          x: Number(this.player.x.toFixed(2)),
          y: Number(this.player.y.toFixed(2)),
          state: this.player.state,
          facing: this.player.facing
        }
      }),
      setPlayerPosition: (x, y) => {
        this.player.x = x;
        this.player.y = y;
        this.player.state = 'IDLE';
        this.player.ropeDropCooldown = 0;
      },
      setGuardPosition: (idx, x, y) => {
        const g = this.guards[idx];
        if (!g) return;
        g.x = x;
        g.y = y;
        g.state = 'IDLE';
        g.trapTimer = 0;
        g.respawnTimer = 0;
        g.ropeDropCooldown = 0;
        g.mesh.root.visible = true;
      },
      forceRegenerateHoles: () => {
        for (const hole of this.dugHoles.values()) {
          hole.timer = 0.01;
        }
      },
      collectAllGold: () => {
        this.goldItems.forEach((g) => {
          if (!g.collected) {
            g.collected = true;
            g.carriedBy = null;
            g.group.visible = false;
            this.score += GOLD_SCORE;
          }
        });
        this.guards.forEach((guard) => {
          guard.carryingGold = null;
          guard.mesh.goldCarryMesh.visible = false;
        });
        this.escapeActive = true;
        this.escapeMeshes.forEach((item) => {
          item.group.visible = true;
        });
        this._syncHUD();
      }
    };
  }
}

/**
 * WebGL 지원 확인 및 안전 부트스트랩
 */
try {
  new LodeRunnerEngine();
} catch (err) {
  console.error('Lode Runner 3D 초기화 오류:', err);
  const overlay = document.getElementById('error-overlay');
  const msg = document.getElementById('error-message');
  if (overlay && msg) {
    msg.textContent = `3D 렌더링 초기화 중 문제가 발생했습니다: ${err.message}`;
    overlay.hidden = false;
  }
}
