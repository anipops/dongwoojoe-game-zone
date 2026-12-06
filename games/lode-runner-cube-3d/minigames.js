/**
 * games/lode-runner-cube-3d/minigames.js
 * ============================================================================
 * Lode Runner: Cube 3D — 레트로 아케이드 미니게임 3종 통합 모듈
 * ----------------------------------------------------------------------------
 * 1) SpaceInvadersGame : 2층 바닥 히든 박스 획득 시 발동 -> 클리어 시 3층 공간이동
 * 2) GalaxyShooterGame : 3층 바닥 히든 박스 획득 시 발동 -> 클리어 시 위층 공간이동
 * 3) TetrisGateGame    : 마지막 층 탈출 사다리(S) 도달 시 발동 -> 통과 시 다음 판 이동
 *
 * [설계 원칙]
 * - 3D 메인 엔진(game3d.js)과 완전히 독립된 2D Canvas(480×540) 아케이드 루프로 동작합니다.
 * - 실행 중에는 3D 입력을 가로채고, 종료 시 콜백(onWin / onLose / onAbort)으로 복귀합니다.
 * - window.GameAudio 음소거 상태를 존중하며, 자체 8비트 신스 효과음을 제공합니다.
 * ============================================================================
 */

const CANVAS_W = 480;
const CANVAS_H = 540;

/** 8비트 아케이드 신스 효과음 재생기 (공용 오디오 음소거 설정 연동) */
function playRetroSfx(kind) {
  try {
    if (window.GameAudio?.isMuted?.()) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = window.GameAudio?.getContext?.() || (playRetroSfx._ctx ??= new AudioCtx());
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (kind === 'shoot') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.exponentialRampToValueAtTime(260, now + 0.08);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.start(now);
      osc.stop(now + 0.09);
    } else if (kind === 'explode') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.16);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      osc.start(now);
      osc.stop(now + 0.17);
    } else if (kind === 'hit') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(55, now + 0.24);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.start(now);
      osc.stop(now + 0.25);
    } else if (kind === 'rotate') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(740, now + 0.05);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.start(now);
      osc.stop(now + 0.06);
    } else if (kind === 'drop') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(200, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.07);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.start(now);
      osc.stop(now + 0.08);
    } else if (kind === 'lineClear') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.06);
      osc.frequency.setValueAtTime(783.99, now + 0.12);
      osc.frequency.setValueAtTime(1046.5, now + 0.18);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.start(now);
      osc.stop(now + 0.29);
    } else if (kind === 'win') {
      window.GameAudio?.playStageClear?.();
      osc.type = 'square';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.08);
      osc.frequency.setValueAtTime(783.99, now + 0.16);
      osc.frequency.setValueAtTime(1046.5, now + 0.24);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      osc.start(now);
      osc.stop(now + 0.43);
    } else if (kind === 'warp') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(1280, now + 0.34);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      osc.start(now);
      osc.stop(now + 0.37);
    }
  } catch {
    // 오디오 초기화 제한 환경에서는 조용히 무시
  }
}

/** 픽셀 아트 매트릭스(문자열 배열)를 캔버스에 선명하게 그리는 공용 헬퍼 */
function drawPixelSprite(ctx, rows, cx, cy, pixelSize, color) {
  const h = rows.length;
  const w = rows[0].length;
  const ox = Math.round(cx - (w * pixelSize) / 2);
  const oy = Math.round(cy - (h * pixelSize) / 2);
  ctx.fillStyle = color;
  for (let r = 0; r < h; r += 1) {
    const line = rows[r];
    for (let c = 0; c < w; c += 1) {
      if (line[c] === '#') {
        ctx.fillRect(ox + c * pixelSize, oy + r * pixelSize, pixelSize, pixelSize);
      }
    }
  }
}

/** CRT 스캔라인 + 별빛 배경 그리기 */
function drawRetroSpaceBackdrop(ctx, stars, dt, scrollSpeed = 0) {
  const bg = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
  bg.addColorStop(0, '#050816');
  bg.addColorStop(0.55, '#0b1029');
  bg.addColorStop(1, '#120b24');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  for (const s of stars) {
    if (scrollSpeed > 0) {
      s.y += s.speed * scrollSpeed * dt;
      if (s.y > CANVAS_H + 4) {
        s.y = -4;
        s.x = Math.random() * CANVAS_W;
      }
    }
    ctx.globalAlpha = s.alpha;
    ctx.fillStyle = s.color;
    ctx.fillRect(s.x, s.y, s.size, s.size);
  }
  ctx.globalAlpha = 1;
}

function createStarField(count = 55) {
  const palette = ['#ffffff', '#7dd3fc', '#f0abfc', '#fde68a'];
  return Array.from({ length: count }, () => ({
    x: Math.random() * CANVAS_W,
    y: Math.random() * CANVAS_H,
    size: Math.random() < 0.25 ? 2.5 : 1.5,
    speed: 32 + Math.random() * 95,
    alpha: 0.3 + Math.random() * 0.65,
    color: palette[Math.floor(Math.random() * palette.length)]
  }));
}

/* ============================================================================
 * 1. 스페이스 인베이더 미니게임 (2층 히든 박스 -> 3층 공간이동)
 * ============================================================================ */
const INVADER_SPRITES = {
  squid: [
    ['...##...', '..####..', '.######.', '##.##.##', '########', '..#..#..', '.#.##.#.', '#.#..#.#'],
    ['...##...', '..####..', '.######.', '##.##.##', '########', '.#.##.#.', '#......#', '.#....#.']
  ],
  crab: [
    ['..#...#..', '...#.#...', '..#####..', '.##.#.##.', '#########', '#.#####.#', '#.#...#.#', '...#.#...'],
    ['..#...#..', '#..#.#..#', '#.#####.#', '###.#.###', '#########', '.#######.', '..#...#..', '.#.....#.']
  ],
  octopus: [
    ['..####..', '.######.', '########', '##.##.##', '########', '..#..#..', '.#....#.', '#......#'],
    ['..####..', '.######.', '########', '##.##.##', '########', '.#.##.#.', '..#..#..', '.#....#.']
  ]
};

class SpaceInvadersGame {
  constructor(config) {
    this.stageNum = config.stageNum || 1;
    this.stars = createStarField(48);
    this.score = 0;
    this.lives = 3;
    this.status = 'PLAYING'; // PLAYING | WON | LOST
    this.bonusScore = 400;

    // 플레이어 레이저 포대
    this.player = {
      x: CANVAS_W / 2,
      y: CANVAS_H - 42,
      w: 36,
      h: 16,
      speed: 300,
      cooldown: 0,
      invuln: 0
    };

    // 3줄 × 6열 = 18기 외계인 편대
    this.invaders = [];
    const rows = [
      { kind: 'squid', color: '#f472b6', pts: 30 },
      { kind: 'crab', color: '#38bdf8', pts: 20 },
      { kind: 'octopus', color: '#4ade80', pts: 10 }
    ];
    for (let r = 0; r < rows.length; r += 1) {
      for (let c = 0; c < 6; c += 1) {
        this.invaders.push({
          x: 78 + c * 64,
          y: 78 + r * 44,
          w: 28,
          h: 22,
          alive: true,
          kind: rows[r].kind,
          color: rows[r].color,
          pts: rows[r].pts
        });
      }
    }

    this.dir = 1;
    this.animFrame = 0;
    this.animTimer = 0;
    this.enemyFireTimer = 0.75;

    // 파괴 가능한 방어 벙커 3개 (8×4 블록)
    this.bunkers = [];
    const bunkerCenters = [105, 240, 375];
    for (const bx of bunkerCenters) {
      for (let r = 0; r < 4; r += 1) {
        for (let c = 0; c < 8; c += 1) {
          // 아치형 하단 중앙 2칸 비움
          if (r === 3 && (c === 3 || c === 4)) continue;
          if (r === 0 && (c === 0 || c === 7)) continue;
          this.bunkers.push({
            x: bx - 32 + c * 8,
            y: CANVAS_H - 118 + r * 7,
            w: 8,
            h: 7,
            alive: true
          });
        }
      }
    }

    this.playerBullets = [];
    this.enemyBullets = [];
    this.particles = [];
    this.shakeTimer = 0;
  }

  getHudInfo() {
    const alive = this.invaders.filter((i) => i.alive).length;
    return {
      score: this.score,
      goalText: `남은 적 ${alive} / ${this.invaders.length}`,
      livesText: '♥'.repeat(Math.max(0, this.lives)) || '0'
    };
  }

  _spawnBurst(x, y, color, count = 10) {
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const spd = 55 + Math.random() * 145;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.25 + Math.random() * 0.22,
        maxLife: 0.45,
        color,
        size: 3
      });
    }
  }

  update(dt, input) {
    if (this.status !== 'PLAYING') return;

    this.player.cooldown = Math.max(0, this.player.cooldown - dt);
    this.player.invuln = Math.max(0, this.player.invuln - dt);
    this.shakeTimer = Math.max(0, this.shakeTimer - dt);

    // 플레이어 이동
    if (input.left) this.player.x -= this.player.speed * dt;
    if (input.right) this.player.x += this.player.speed * dt;
    this.player.x = Math.max(26, Math.min(CANVAS_W - 26, this.player.x));

    // 플레이어 레이저 발사 (최대 동시 2발)
    if (input.fire && this.player.cooldown <= 0 && this.playerBullets.length < 2) {
      this.playerBullets.push({ x: this.player.x, y: this.player.y - 12, vy: -470 });
      this.player.cooldown = 0.23;
      playRetroSfx('shoot');
    }

    // 외계인 행진 속도: 남은 적이 적을수록 가속
    const aliveInvaders = this.invaders.filter((inv) => inv.alive);
    if (aliveInvaders.length === 0) {
      this.status = 'WON';
      playRetroSfx('win');
      return;
    }

    const speedRatio = 1 + (1 - aliveInvaders.length / this.invaders.length) * 1.9;
    const marchSpeed = (52 + this.stageNum * 6) * speedRatio;

    this.animTimer += dt * speedRatio;
    if (this.animTimer >= 0.34) {
      this.animTimer = 0;
      this.animFrame = 1 - this.animFrame;
    }

    let hitEdge = false;
    for (const inv of aliveInvaders) {
      inv.x += this.dir * marchSpeed * dt;
      if (inv.x < 28 || inv.x > CANVAS_W - 28) {
        hitEdge = true;
      }
    }
    if (hitEdge) {
      this.dir *= -1;
      for (const inv of aliveInvaders) {
        inv.x = Math.max(28, Math.min(CANVAS_W - 28, inv.x));
        inv.y += 18;
        // 방어선 돌파 시 패배
        if (inv.y + 12 >= this.player.y - 8) {
          this.status = 'LOST';
          playRetroSfx('hit');
          return;
        }
      }
    }

    // 외계인 탄막 발사
    this.enemyFireTimer -= dt;
    if (this.enemyFireTimer <= 0) {
      const shooter = aliveInvaders[Math.floor(Math.random() * aliveInvaders.length)];
      this.enemyBullets.push({
        x: shooter.x,
        y: shooter.y + 12,
        vy: 215 + this.stageNum * 18
      });
      this.enemyFireTimer = Math.max(0.36, 0.92 - (1 - aliveInvaders.length / 18) * 0.42);
    }

    // 플레이어 탄환 이동 & 충돌
    for (let i = this.playerBullets.length - 1; i >= 0; i -= 1) {
      const b = this.playerBullets[i];
      b.y += b.vy * dt;
      if (b.y < -12) {
        this.playerBullets.splice(i, 1);
        continue;
      }

      // 벙커 충돌
      let removed = false;
      for (const bk of this.bunkers) {
        if (!bk.alive) continue;
        if (b.x >= bk.x - 2 && b.x <= bk.x + bk.w + 2 && b.y >= bk.y && b.y <= bk.y + bk.h) {
          bk.alive = false;
          this.playerBullets.splice(i, 1);
          removed = true;
          break;
        }
      }
      if (removed) continue;

      // 외계인 충돌
      for (const inv of aliveInvaders) {
        if (Math.abs(b.x - inv.x) <= 16 && Math.abs(b.y - inv.y) <= 13) {
          inv.alive = false;
          this.score += inv.pts;
          this._spawnBurst(inv.x, inv.y, inv.color, 12);
          playRetroSfx('explode');
          this.playerBullets.splice(i, 1);
          break;
        }
      }
    }

    // 외계인 탄환 이동 & 충돌
    for (let i = this.enemyBullets.length - 1; i >= 0; i -= 1) {
      const b = this.enemyBullets[i];
      b.y += b.vy * dt;
      if (b.y > CANVAS_H + 12) {
        this.enemyBullets.splice(i, 1);
        continue;
      }

      let removed = false;
      for (const bk of this.bunkers) {
        if (!bk.alive) continue;
        if (b.x >= bk.x - 2 && b.x <= bk.x + bk.w + 2 && b.y >= bk.y && b.y <= bk.y + bk.h) {
          bk.alive = false;
          this.enemyBullets.splice(i, 1);
          removed = true;
          break;
        }
      }
      if (removed) continue;

      if (
        this.player.invuln <= 0 &&
        Math.abs(b.x - this.player.x) <= 18 &&
        Math.abs(b.y - this.player.y) <= 12
      ) {
        this.enemyBullets.splice(i, 1);
        this.lives -= 1;
        this.player.invuln = 1.25;
        this.shakeTimer = 0.22;
        this._spawnBurst(this.player.x, this.player.y, '#00f0ff', 16);
        playRetroSfx('hit');
        if (this.lives <= 0) {
          this.status = 'LOST';
          return;
        }
      }
    }

    // 파티클 갱신
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    // 모든 적 전멸 재확인
    if (this.invaders.every((inv) => !inv.alive)) {
      this.status = 'WON';
      playRetroSfx('win');
    }
  }

  render(ctx) {
    ctx.save();
    if (this.shakeTimer > 0) {
      ctx.translate((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6);
    }

    drawRetroSpaceBackdrop(ctx, this.stars, 0.016, 0.2);

    // 방어선 네온 라인
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(18, CANVAS_H - 20);
    ctx.lineTo(CANVAS_W - 18, CANVAS_H - 20);
    ctx.stroke();

    // 방어 벙커
    ctx.fillStyle = '#22c55e';
    for (const bk of this.bunkers) {
      if (!bk.alive) continue;
      ctx.fillRect(bk.x, bk.y, bk.w - 1, bk.h - 1);
    }

    // 외계인 편대
    for (const inv of this.invaders) {
      if (!inv.alive) continue;
      const sprite = INVADER_SPRITES[inv.kind][this.animFrame];
      drawPixelSprite(ctx, sprite, inv.x, inv.y, 3, inv.color);
    }

    // 플레이어 레이저 포대 (무적 중 깜빡임)
    const blinkHide = this.player.invuln > 0 && Math.floor(this.player.invuln * 16) % 2 === 0;
    if (!blinkHide) {
      ctx.fillStyle = '#00f0ff';
      ctx.fillRect(this.player.x - 18, this.player.y, 36, 10);
      ctx.fillRect(this.player.x - 11, this.player.y - 5, 22, 6);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(this.player.x - 3, this.player.y - 11, 6, 7);
    }

    // 플레이어 탄환
    ctx.fillStyle = '#7dd3fc';
    for (const b of this.playerBullets) {
      ctx.fillRect(b.x - 2, b.y - 8, 4, 14);
    }

    // 외계인 탄환 (지그재그 느낌)
    ctx.fillStyle = '#fb7185';
    for (const b of this.enemyBullets) {
      ctx.fillRect(b.x - 2.5, b.y - 6, 5, 12);
    }

    // 폭발 파티클
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }
}

/* ============================================================================
 * 2. 갤럭시 / 갤러그 편대 슈팅 미니게임 (3층 히든 박스 -> 위층 공간이동)
 * ============================================================================ */
const GALAGA_SPRITES = {
  boss: [
    '...##...', '..####..', '.#.##.#.', '########', '##.##.##', '.######.', '..#..#..', '.#....#.'
  ],
  butterfly: [
    '.#....#.', '##.##.##', '########', '.######.', '..####..', '.#.##.#.', '#......#'
  ],
  bee: [
    '..#..#..', '.######.', '##.##.##', '########', '.######.', '..#..#..'
  ]
};

class GalaxyShooterGame {
  constructor(config) {
    this.stageNum = config.stageNum || 1;
    this.stars = createStarField(72);
    this.score = 0;
    this.lives = 3;
    this.status = 'PLAYING';
    this.bonusScore = 600;
    this.elapsed = 0;

    this.player = {
      x: CANVAS_W / 2,
      y: CANVAS_H - 46,
      speed: 330,
      cooldown: 0,
      invuln: 0
    };

    // 13기 갤럭시 편대: 커맨더 2 + 버터플라이 5 + 비 6
    this.enemies = [];
    const addUnit = (kind, homeX, homeY, hp, pts, color) => {
      this.enemies.push({
        kind,
        homeX,
        homeY,
        x: homeX,
        y: homeY - 120,
        hp,
        maxHp: hp,
        pts,
        color,
        alive: true,
        state: 'FORMATION', // FORMATION | DIVING | RETURNING
        diveT: 0,
        diveP0: null,
        diveP1: null,
        diveP2: null,
        diveP3: null,
        firedOnDive: false
      });
    };

    // Row 0: 보스 커맨더 2기 (HP 2)
    addUnit('boss', 180, 74, 2, 200, '#4ade80');
    addUnit('boss', 300, 74, 2, 200, '#4ade80');

    // Row 1: 버터플라이 5기
    for (let i = 0; i < 5; i += 1) {
      addUnit('butterfly', 100 + i * 70, 126, 1, 100, '#fb7185');
    }

    // Row 2: 비(Bee) 6기
    for (let i = 0; i < 6; i += 1) {
      addUnit('bee', 80 + i * 64, 174, 1, 60, '#fbbf24');
    }

    this.diveTimer = 1.1;
    this.playerBullets = [];
    this.enemyBullets = [];
    this.particles = [];
    this.popups = [];
    this.shakeTimer = 0;
  }

  getHudInfo() {
    const alive = this.enemies.filter((e) => e.alive).length;
    return {
      score: this.score,
      goalText: `편대 남은 적 ${alive} / ${this.enemies.length}`,
      livesText: '♥'.repeat(Math.max(0, this.lives)) || '0'
    };
  }

  _spawnBurst(x, y, color, count = 14) {
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const spd = 60 + Math.random() * 170;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.28 + Math.random() * 0.25,
        maxLife: 0.53,
        color,
        size: 3.5
      });
    }
  }

  _launchDiver() {
    const candidates = this.enemies.filter((e) => e.alive && e.state === 'FORMATION');
    if (candidates.length === 0) return;

    const unit = candidates[Math.floor(Math.random() * candidates.length)];
    unit.state = 'DIVING';
    unit.diveT = 0;
    unit.firedOnDive = false;

    const side = unit.x < CANVAS_W / 2 ? -1 : 1;
    unit.diveP0 = { x: unit.x, y: unit.y };
    unit.diveP1 = { x: Math.max(36, Math.min(CANVAS_W - 36, unit.x + side * 120)), y: unit.y + 90 };
    unit.diveP2 = { x: this.player.x - side * 55, y: CANVAS_H * 0.68 };
    unit.diveP3 = { x: Math.max(40, Math.min(CANVAS_W - 40, this.player.x + side * 70)), y: CANVAS_H + 46 };
  }

  update(dt, input) {
    if (this.status !== 'PLAYING') return;

    this.elapsed += dt;
    this.player.cooldown = Math.max(0, this.player.cooldown - dt);
    this.player.invuln = Math.max(0, this.player.invuln - dt);
    this.shakeTimer = Math.max(0, this.shakeTimer - dt);

    // 플레이어 기동
    if (input.left) this.player.x -= this.player.speed * dt;
    if (input.right) this.player.x += this.player.speed * dt;
    this.player.x = Math.max(26, Math.min(CANVAS_W - 26, this.player.x));

    // 듀얼 파이터 트윈 레이저 연사
    if (input.fire && this.player.cooldown <= 0 && this.playerBullets.length < 6) {
      this.playerBullets.push(
        { x: this.player.x - 8, y: this.player.y - 12, vy: -540 },
        { x: this.player.x + 8, y: this.player.y - 12, vy: -540 }
      );
      this.player.cooldown = 0.2;
      playRetroSfx('shoot');
    }

    // 급강하 편대 출격 타이머
    const activeDivers = this.enemies.filter((e) => e.alive && e.state === 'DIVING').length;
    this.diveTimer -= dt;
    if (this.diveTimer <= 0 && activeDivers < 2) {
      this._launchDiver();
      this.diveTimer = Math.max(0.75, 1.45 - this.stageNum * 0.12);
    }

    // 편대 호흡 오프셋
    const swayX = Math.sin(this.elapsed * 2.1) * 32;
    const swayY = Math.cos(this.elapsed * 1.4) * 7;

    for (const e of this.enemies) {
      if (!e.alive) continue;

      if (e.state === 'FORMATION') {
        const tx = e.homeX + swayX;
        const ty = e.homeY + swayY;
        e.x += (tx - e.x) * Math.min(1, dt * 6);
        e.y += (ty - e.y) * Math.min(1, dt * 6);
      } else if (e.state === 'DIVING') {
        e.diveT += dt * (0.58 + this.stageNum * 0.04);
        const t = Math.min(1, e.diveT);
        const u = 1 - t;
        // 3차 베지어 곡선 궤적
        e.x =
          u * u * u * e.diveP0.x +
          3 * u * u * t * e.diveP1.x +
          3 * u * t * t * e.diveP2.x +
          t * t * t * e.diveP3.x;
        e.y =
          u * u * u * e.diveP0.y +
          3 * u * u * t * e.diveP1.y +
          3 * u * t * t * e.diveP2.y +
          t * t * t * e.diveP3.y;

        // 급강하 중반 조준 탄막 발사
        if (!e.firedOnDive && t >= 0.36) {
          e.firedOnDive = true;
          const dx = this.player.x - e.x;
          const dy = this.player.y - e.y;
          const dist = Math.max(1, Math.hypot(dx, dy));
          const spd = 250 + this.stageNum * 15;
          this.enemyBullets.push({
            x: e.x,
            y: e.y + 8,
            vx: (dx / dist) * spd,
            vy: (dy / dist) * spd
          });
        }

        // 화면 하단 통과 -> 상단에서 부드럽게 편대 복귀
        if (t >= 1) {
          e.state = 'FORMATION';
          e.x = e.homeX + swayX;
          e.y = -28;
        }
      }

      // 적 기체와 플레이어 직접 충돌 체크
      if (
        this.player.invuln <= 0 &&
        Math.abs(e.x - this.player.x) <= 19 &&
        Math.abs(e.y - this.player.y) <= 18
      ) {
        e.alive = false;
        this._spawnBurst(e.x, e.y, e.color, 14);
        this._damagePlayer();
        if (this.status !== 'PLAYING') return;
      }
    }

    // 플레이어 탄환 이동 & 명중 판정
    for (let i = this.playerBullets.length - 1; i >= 0; i -= 1) {
      const b = this.playerBullets[i];
      b.y += b.vy * dt;
      if (b.y < -14) {
        this.playerBullets.splice(i, 1);
        continue;
      }

      for (const e of this.enemies) {
        if (!e.alive) continue;
        if (Math.abs(b.x - e.x) <= 16 && Math.abs(b.y - e.y) <= 15) {
          this.playerBullets.splice(i, 1);
          e.hp -= 1;
          if (e.hp <= 0) {
            e.alive = false;
            const gained = e.state === 'DIVING' ? e.pts * 2 : e.pts;
            this.score += gained;
            this._spawnBurst(e.x, e.y, e.color, 16);
            if (e.state === 'DIVING') {
              this.popups.push({ x: e.x, y: e.y, text: `+${gained} DIVE!`, life: 0.75 });
            }
            playRetroSfx('explode');
          } else {
            // 보스 커맨더 1발 피격 시 파랑으로 변색
            e.color = '#38bdf8';
            this._spawnBurst(e.x, e.y, '#e2e8f0', 6);
            playRetroSfx('drop');
          }
          break;
        }
      }
    }

    // 적 탄막 이동 & 충돌
    for (let i = this.enemyBullets.length - 1; i >= 0; i -= 1) {
      const b = this.enemyBullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.y > CANVAS_H + 16 || b.x < -16 || b.x > CANVAS_W + 16) {
        this.enemyBullets.splice(i, 1);
        continue;
      }
      if (
        this.player.invuln <= 0 &&
        Math.abs(b.x - this.player.x) <= 15 &&
        Math.abs(b.y - this.player.y) <= 13
      ) {
        this.enemyBullets.splice(i, 1);
        this._damagePlayer();
        if (this.status !== 'PLAYING') return;
      }
    }

    // 파티클 & 점수 팝업 갱신
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.popups.length - 1; i >= 0; i -= 1) {
      const pop = this.popups[i];
      pop.life -= dt;
      pop.y -= 36 * dt;
      if (pop.life <= 0) this.popups.splice(i, 1);
    }

    // 전멸 클리어 확인
    if (this.enemies.every((e) => !e.alive)) {
      this.status = 'WON';
      playRetroSfx('win');
    }
  }

  _damagePlayer() {
    this.lives -= 1;
    this.player.invuln = 1.3;
    this.shakeTimer = 0.24;
    this._spawnBurst(this.player.x, this.player.y, '#38bdf8', 18);
    playRetroSfx('hit');
    if (this.lives <= 0) {
      this.status = 'LOST';
    }
  }

  render(ctx) {
    ctx.save();
    if (this.shakeTimer > 0) {
      ctx.translate((Math.random() - 0.5) * 7, (Math.random() - 0.5) * 7);
    }

    drawRetroSpaceBackdrop(ctx, this.stars, 0.016, 1.25);

    // 에일리언 편대 렌더링
    for (const e of this.enemies) {
      if (!e.alive) continue;
      drawPixelSprite(ctx, GALAGA_SPRITES[e.kind], e.x, e.y, 3.2, e.color);
      // 보스 2HP 실드 링 표시
      if (e.hp > 1) {
        ctx.strokeStyle = 'rgba(74, 222, 128, 0.65)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(e.x, e.y, 17, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // 플레이어 듀얼 파이터 전투기
    const blinkHide = this.player.invuln > 0 && Math.floor(this.player.invuln * 16) % 2 === 0;
    if (!blinkHide) {
      const px = this.player.x;
      const py = this.player.y;
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(px, py - 16);
      ctx.lineTo(px + 18, py + 10);
      ctx.lineTo(px + 7, py + 6);
      ctx.lineTo(px + 4, py + 13);
      ctx.lineTo(px - 4, py + 13);
      ctx.lineTo(px - 7, py + 6);
      ctx.lineTo(px - 18, py + 10);
      ctx.closePath();
      ctx.fill();

      // 듀얼 윙 캐논 & 코크핏
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(px - 3, py - 7, 6, 9);
      ctx.fillStyle = '#f43f5e';
      ctx.fillRect(px - 11, py - 5, 3, 9);
      ctx.fillRect(px + 8, py - 5, 3, 9);
    }

    // 트윈 레이저
    ctx.fillStyle = '#38bdf8';
    for (const b of this.playerBullets) {
      ctx.fillRect(b.x - 1.5, b.y - 8, 3, 14);
    }

    // 적 조준 에너지탄
    for (const b of this.enemyBullets) {
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.arc(b.x, b.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(b.x, b.y, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // 파티클
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;

    // 급강하 격추 보너스 팝업
    ctx.font = 'bold 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    for (const pop of this.popups) {
      ctx.globalAlpha = Math.min(1, pop.life * 1.5);
      ctx.fillStyle = '#fde047';
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }
}

/* ============================================================================
 * 3. 테트리스 최종 관문 미니게임 (최상층 탈출 사다리 S 도달 -> 다음 판 이동)
 * ============================================================================ */
const TETRIS_COLS = 10;
const TETRIS_ROWS = 20;
const TETRIS_CELL = 24;
const BOARD_X = 36;
const BOARD_Y = 30;

const TETROMINOES = {
  I: {
    color: '#00f0ff',
    matrix: [
      [0, 0, 0, 0],
      [1, 1, 1, 1],
      [0, 0, 0, 0],
      [0, 0, 0, 0]
    ]
  },
  O: {
    color: '#facc15',
    matrix: [
      [1, 1],
      [1, 1]
    ]
  },
  T: {
    color: '#c084fc',
    matrix: [
      [0, 1, 0],
      [1, 1, 1],
      [0, 0, 0]
    ]
  },
  S: {
    color: '#4ade80',
    matrix: [
      [0, 1, 1],
      [1, 1, 0],
      [0, 0, 0]
    ]
  },
  Z: {
    color: '#fb7185',
    matrix: [
      [1, 1, 0],
      [0, 1, 1],
      [0, 0, 0]
    ]
  },
  J: {
    color: '#60a5fa',
    matrix: [
      [1, 0, 0],
      [1, 1, 1],
      [0, 0, 0]
    ]
  },
  L: {
    color: '#fb923c',
    matrix: [
      [0, 0, 1],
      [1, 1, 1],
      [0, 0, 0]
    ]
  }
};

function rotateMatrixCW(mat) {
  const n = mat.length;
  const out = Array.from({ length: n }, () => Array(n).fill(0));
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      out[c][n - 1 - r] = mat[r][c];
    }
  }
  return out;
}

class TetrisGateGame {
  constructor(config) {
    this.stageNum = config.stageNum || 1;
    this.targetLines = Math.max(1, config.targetLines || 2);
    this.linesCleared = 0;
    this.score = 0;
    this.status = 'PLAYING';
    this.bonusScore = 800;

    this.board = Array.from({ length: TETRIS_ROWS }, () => Array(TETRIS_COLS).fill(null));
    this.bag = [];
    this.nextType = this._drawFromBag();
    this.current = null;

    this.fallTimer = 0;
    this.fallInterval = Math.max(0.26, 0.56 - (this.stageNum - 1) * 0.05);
    this.moveRepeatTimer = 0;
    this.lastMoveDir = 0;
    this.softDropTimer = 0;
    this.flashRows = [];
    this.flashTimer = 0;
    this.stars = createStarField(36);

    this._spawnNextPiece();
  }

  getHudInfo() {
    return {
      score: this.score,
      goalText: `목표 줄 ${this.linesCleared} / ${this.targetLines}`,
      livesText: `GATE ${this.stageNum}`
    };
  }

  _drawFromBag() {
    if (this.bag.length === 0) {
      this.bag = Object.keys(TETROMINOES);
      for (let i = this.bag.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]];
      }
    }
    return this.bag.pop();
  }

  _spawnNextPiece() {
    const type = this.nextType;
    this.nextType = this._drawFromBag();
    const spec = TETROMINOES[type];
    const matrix = spec.matrix.map((row) => [...row]);
    const piece = {
      type,
      color: spec.color,
      matrix,
      x: Math.floor((TETRIS_COLS - matrix[0].length) / 2),
      y: 0
    };

    if (this._collides(piece.matrix, piece.x, piece.y)) {
      this.current = piece;
      this.status = 'LOST';
      playRetroSfx('hit');
      return;
    }
    this.current = piece;
    this.fallTimer = 0;
  }

  _collides(matrix, px, py) {
    for (let r = 0; r < matrix.length; r += 1) {
      for (let c = 0; c < matrix[r].length; c += 1) {
        if (!matrix[r][c]) continue;
        const bx = px + c;
        const by = py + r;
        if (bx < 0 || bx >= TETRIS_COLS || by >= TETRIS_ROWS) return true;
        if (by >= 0 && this.board[by][bx]) return true;
      }
    }
    return false;
  }

  _tryMove(dx, dy) {
    if (!this.current) return false;
    if (!this._collides(this.current.matrix, this.current.x + dx, this.current.y + dy)) {
      this.current.x += dx;
      this.current.y += dy;
      return true;
    }
    return false;
  }

  _tryRotate() {
    if (!this.current) return;
    const rotated = rotateMatrixCW(this.current.matrix);
    // 간이 벽 차기(Wall Kick) 오프셋 검사
    const kicks = [0, -1, 1, -2, 2];
    for (const dx of kicks) {
      if (!this._collides(rotated, this.current.x + dx, this.current.y)) {
        this.current.matrix = rotated;
        this.current.x += dx;
        playRetroSfx('rotate');
        return;
      }
    }
  }

  _hardDrop() {
    if (!this.current) return;
    let dist = 0;
    while (this._tryMove(0, 1)) {
      dist += 1;
    }
    this.score += dist * 2;
    this._lockCurrentPiece();
  }

  _lockCurrentPiece() {
    const p = this.current;
    if (!p) return;
    for (let r = 0; r < p.matrix.length; r += 1) {
      for (let c = 0; c < p.matrix[r].length; c += 1) {
        if (!p.matrix[r][c]) continue;
        const bx = p.x + c;
        const by = p.y + r;
        if (by >= 0 && by < TETRIS_ROWS && bx >= 0 && bx < TETRIS_COLS) {
          this.board[by][bx] = p.color;
        }
      }
    }
    playRetroSfx('drop');

    // 가득 찬 줄 탐지
    const full = [];
    for (let r = 0; r < TETRIS_ROWS; r += 1) {
      if (this.board[r].every((cell) => cell !== null)) {
        full.push(r);
      }
    }

    if (full.length > 0) {
      this.flashRows = full;
      this.flashTimer = 0.18;
      this.current = null;
      playRetroSfx('lineClear');
    } else {
      this._spawnNextPiece();
    }
  }

  _completeLineClear() {
    const count = this.flashRows.length;
    const fullSet = new Set(this.flashRows);
    const remaining = this.board.filter((_, idx) => !fullSet.has(idx));
    while (remaining.length < TETRIS_ROWS) {
      remaining.unshift(Array(TETRIS_COLS).fill(null));
    }
    this.board = remaining;
    this.flashRows = [];

    const linePts = [0, 100, 300, 500, 800][Math.min(4, count)] || 100 * count;
    this.score += linePts;
    this.linesCleared += count;

    if (this.linesCleared >= this.targetLines) {
      this.status = 'WON';
      playRetroSfx('win');
      return;
    }
    this._spawnNextPiece();
  }

  handleAction(action) {
    if (this.status !== 'PLAYING' || !this.current) return;
    if (action === 'left') this._tryMove(-1, 0);
    else if (action === 'right') this._tryMove(1, 0);
    else if (action === 'rotate') this._tryRotate();
    else if (action === 'hardDrop') this._hardDrop();
    else if (action === 'softDrop') {
      if (this._tryMove(0, 1)) {
        this.score += 1;
        this.fallTimer = 0;
      }
    }
  }

  update(dt, input) {
    if (this.status !== 'PLAYING') return;

    // 줄 제거 플래시 연출 대기
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) {
        this._completeLineClear();
      }
      return;
    }

    if (!this.current) return;

    // 좌우 홀드 시 부드러운 연속 이동 (DAS)
    const dir = input.left && !input.right ? -1 : input.right && !input.left ? 1 : 0;
    if (dir !== 0) {
      if (dir !== this.lastMoveDir) {
        this.lastMoveDir = dir;
        this.moveRepeatTimer = 0.17;
      } else {
        this.moveRepeatTimer -= dt;
        if (this.moveRepeatTimer <= 0) {
          this._tryMove(dir, 0);
          this.moveRepeatTimer = 0.065;
        }
      }
    } else {
      this.lastMoveDir = 0;
    }

    // 아래키 홀드 시 소프트 드롭
    if (input.down) {
      this.softDropTimer -= dt;
      if (this.softDropTimer <= 0) {
        if (this._tryMove(0, 1)) {
          this.score += 1;
          this.fallTimer = 0;
        } else {
          this._lockCurrentPiece();
          return;
        }
        this.softDropTimer = 0.05;
      }
    } else {
      this.softDropTimer = 0;
    }

    // 중력 자동 낙하
    this.fallTimer += dt;
    if (this.fallTimer >= this.fallInterval) {
      this.fallTimer = 0;
      if (!this._tryMove(0, 1)) {
        this._lockCurrentPiece();
      }
    }
  }

  _getGhostY() {
    if (!this.current) return 0;
    let gy = this.current.y;
    while (!this._collides(this.current.matrix, this.current.x, gy + 1)) {
      gy += 1;
    }
    return gy;
  }

  _drawCell(ctx, gx, gy, color, alpha = 1) {
    const px = BOARD_X + gx * TETRIS_CELL;
    const py = BOARD_Y + gy * TETRIS_CELL;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.fillRect(px + 1, py + 1, TETRIS_CELL - 2, TETRIS_CELL - 2);
    // 네온 하이라이트 베벨
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.fillRect(px + 2, py + 2, TETRIS_CELL - 4, 4);
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(px + 1.5, py + 1.5, TETRIS_CELL - 3, TETRIS_CELL - 3);
    ctx.restore();
  }

  render(ctx) {
    drawRetroSpaceBackdrop(ctx, this.stars, 0.016, 0.15);

    const bw = TETRIS_COLS * TETRIS_CELL;
    const bh = TETRIS_ROWS * TETRIS_CELL;

    // 보드 배경 & 격자
    ctx.fillStyle = 'rgba(7, 13, 28, 0.92)';
    ctx.fillRect(BOARD_X, BOARD_Y, bw, bh);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.lineWidth = 1;
    for (let c = 1; c < TETRIS_COLS; c += 1) {
      ctx.beginPath();
      ctx.moveTo(BOARD_X + c * TETRIS_CELL, BOARD_Y);
      ctx.lineTo(BOARD_X + c * TETRIS_CELL, BOARD_Y + bh);
      ctx.stroke();
    }
    for (let r = 1; r < TETRIS_ROWS; r += 1) {
      ctx.beginPath();
      ctx.moveTo(BOARD_X, BOARD_Y + r * TETRIS_CELL);
      ctx.lineTo(BOARD_X + bw, BOARD_Y + r * TETRIS_CELL);
      ctx.stroke();
    }

    // 보드 외곽 네온 프레임
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(BOARD_X - 1, BOARD_Y - 1, bw + 2, bh + 2);

    // 고정된 블록 렌더링
    const flashSet = new Set(this.flashRows);
    for (let r = 0; r < TETRIS_ROWS; r += 1) {
      for (let c = 0; c < TETRIS_COLS; c += 1) {
        const cellColor = this.board[r][c];
        if (!cellColor) continue;
        this._drawCell(ctx, c, r, flashSet.has(r) ? '#fef08a' : cellColor, 1);
      }
    }

    // 고스트 피스 + 현재 블록
    if (this.current) {
      const gy = this._getGhostY();
      const m = this.current.matrix;
      for (let r = 0; r < m.length; r += 1) {
        for (let c = 0; c < m[r].length; c += 1) {
          if (!m[r][c]) continue;
          const bx = this.current.x + c;
          const byGhost = gy + r;
          if (byGhost >= 0) {
            ctx.strokeStyle = this.current.color;
            ctx.globalAlpha = 0.42;
            ctx.lineWidth = 1.8;
            ctx.strokeRect(
              BOARD_X + bx * TETRIS_CELL + 2.5,
              BOARD_Y + byGhost * TETRIS_CELL + 2.5,
              TETRIS_CELL - 5,
              TETRIS_CELL - 5
            );
            ctx.globalAlpha = 1;
          }
          const by = this.current.y + r;
          if (by >= 0) {
            this._drawCell(ctx, bx, by, this.current.color, 1);
          }
        }
      }
    }

    // 우측 정보 패널 (NEXT / 목표 줄 게이지 / 단축키)
    const panelX = BOARD_X + bw + 22;
    const panelW = CANVAS_W - panelX - 20;

    // NEXT 박스
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.strokeStyle = 'rgba(192, 132, 252, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.fillRect(panelX, BOARD_Y, panelW, 122);
    ctx.strokeRect(panelX, BOARD_Y, panelW, 122);

    ctx.fillStyle = '#e9d5ff';
    ctx.font = 'bold 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('NEXT', panelX + panelW / 2, BOARD_Y + 22);

    const nextSpec = TETROMINOES[this.nextType];
    const nm = nextSpec.matrix;
    const previewCell = 18;
    const nw = nm[0].length * previewCell;
    const nh = nm.length * previewCell;
    const nx = panelX + (panelW - nw) / 2;
    const ny = BOARD_Y + 34 + (74 - nh) / 2;
    for (let r = 0; r < nm.length; r += 1) {
      for (let c = 0; c < nm[r].length; c += 1) {
        if (!nm[r][c]) continue;
        ctx.fillStyle = nextSpec.color;
        ctx.fillRect(nx + c * previewCell + 1, ny + r * previewCell + 1, previewCell - 2, previewCell - 2);
      }
    }

    // 목표 진행률 박스
    const progY = BOARD_Y + 142;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.fillRect(panelX, progY, panelW, 118);
    ctx.strokeRect(panelX, progY, panelW, 118);

    ctx.fillStyle = '#7dd3fc';
    ctx.font = 'bold 12px "JetBrains Mono", monospace';
    ctx.fillText('GATE GOAL', panelX + panelW / 2, progY + 24);

    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 26px "JetBrains Mono", monospace';
    ctx.fillText(`${this.linesCleared} / ${this.targetLines}`, panelX + panelW / 2, progY + 62);

    // 진행 막대
    const ratio = Math.min(1, this.linesCleared / this.targetLines);
    const barX = panelX + 16;
    const barW = panelW - 32;
    ctx.fillStyle = 'rgba(30, 41, 59, 0.9)';
    ctx.fillRect(barX, progY + 82, barW, 14);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(barX, progY + 82, Math.round(barW * ratio), 14);

    // 조작 안내 박스
    const tipY = BOARD_Y + 280;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.fillRect(panelX, tipY, panelW, 164);
    ctx.strokeRect(panelX, tipY, panelW, 164);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '12px sans-serif';
    ctx.textAlign = 'left';
    const tips = [
      '← → / A D : 이동',
      '↑ / W / X : 회전',
      '↓ / S : 빠른 낙하',
      'Space : 즉시 착지',
      '',
      `목표 ${this.targetLines}줄 제거 시`,
      '다음 판으로 탈출!'
    ];
    tips.forEach((line, idx) => {
      ctx.fillStyle = idx >= 5 ? '#fde047' : '#cbd5e1';
      ctx.fillText(line, panelX + 12, tipY + 24 + idx * 20);
    });
  }
}

/* ============================================================================
 * 4. 공용 레트로 아케이드 오버레이 컨트롤러 (RetroArcadeManager)
 * ============================================================================ */
export class RetroArcadeManager {
  constructor() {
    this.dom = {
      overlay: document.getElementById('arcade-overlay'),
      badge: document.getElementById('arcade-badge'),
      title: document.getElementById('arcade-title'),
      mission: document.getElementById('arcade-mission'),
      score: document.getElementById('arcade-score'),
      goal: document.getElementById('arcade-goal'),
      lives: document.getElementById('arcade-lives'),
      canvas: document.getElementById('arcade-canvas'),
      controlsHint: document.getElementById('arcade-controls-hint'),
      touchPad: document.getElementById('arcade-touch-pad'),
      resultBox: document.getElementById('arcade-result'),
      resultBadge: document.getElementById('arcade-result-badge'),
      resultTitle: document.getElementById('arcade-result-title'),
      resultDesc: document.getElementById('arcade-result-desc'),
      resultPrimaryBtn: document.getElementById('arcade-result-primary'),
      resultSecondaryBtn: document.getElementById('arcade-result-secondary'),
      abortBtn: document.getElementById('arcade-abort-btn')
    };

    this.ctx = this.dom.canvas?.getContext('2d') || null;
    this.active = false;
    this.config = null;
    this.game = null;
    this.rafId = null;
    this.lastTs = 0;
    this.resultShown = false;

    this.input = {
      left: false,
      right: false,
      down: false,
      fire: false
    };

    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);
    this._loop = this._loop.bind(this);

    this._bindButtons();

    // 자동 검증·디버깅용 경량 핸들
    window.__arcadeMini = {
      isActive: () => this.active,
      getType: () => this.config?.type || null,
      getState: () =>
        this.game
          ? {
              type: this.config?.type,
              status: this.game.status,
              ...this.game.getHudInfo()
            }
          : null,
      // 테스트·자동 검증 전용 헬퍼 (일반 플레이 중 노출되지 않음)
      forceWinForTest: () => {
        if (!this.active || !this.game) return false;
        this.game.status = 'WON';
        this.game.score += 300;
        this._presentResult(true);
        return true;
      }
    };
  }

  _bindButtons() {
    this.dom.abortBtn?.addEventListener('click', () => {
      if (!this.active) return;
      const onAbort = this.config?.onAbort;
      this.close();
      onAbort?.();
    });

    // 터치/마우스 보조 버튼 바인딩
    this.dom.touchPad?.querySelectorAll('[data-mini-hold]').forEach((btn) => {
      const key = btn.dataset.miniHold;
      const setHold = (val) => {
        if (!this.active) return;
        this.input[key] = val;
        if (val && this.config?.type === 'TETRIS') {
          if (key === 'left') this.game?.handleAction('left');
          if (key === 'right') this.game?.handleAction('right');
          if (key === 'down') this.game?.handleAction('softDrop');
        }
      };
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        setHold(true);
      });
      btn.addEventListener('pointerup', () => setHold(false));
      btn.addEventListener('pointerleave', () => setHold(false));
      btn.addEventListener('pointercancel', () => setHold(false));
    });

    this.dom.touchPad?.querySelectorAll('[data-mini-tap]').forEach((btn) => {
      const act = btn.dataset.miniTap;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (!this.active || !this.game) return;
        if (this.config?.type === 'TETRIS') {
          this.game.handleAction(act);
        } else if (act === 'fire') {
          this.input.fire = true;
          setTimeout(() => {
            this.input.fire = false;
          }, 120);
        }
      });
    });
  }

  /**
   * 미니게임 오버레이 시작
   * @param {Object} config
   * @param {'INVADERS'|'GALAGA'|'TETRIS'} config.type
   */
  start(config) {
    if (!this.dom.overlay || !this.ctx) {
      config.onAbort?.();
      return;
    }

    this.close();
    this.config = config;
    this.active = true;
    this.resultShown = false;
    this.input = { left: false, right: false, down: false, fire: false };

    // 게임 타입별 인스턴스 & UI 텍스트 구성
    if (config.type === 'INVADERS') {
      this.game = new SpaceInvadersGame(config);
      this.dom.badge.textContent = '2F HIDDEN BOX · SPACE INVADERS';
      this.dom.title.textContent = '👾 스페이스 인베이더 워프 챌린지';
      this.dom.mission.textContent = `외계인 편대 18기를 전멸시키면 [${config.warpLabel || '위층'}]으로 공간이동합니다!`;
      this.dom.controlsHint.innerHTML =
        '<kbd>←</kbd><kbd>→</kbd> / <kbd>A</kbd><kbd>D</kbd> 이동 · <kbd>Space</kbd> / <kbd>↑</kbd> 레이저 발사';
      this._configureTouchPad('SHOOTER');
    } else if (config.type === 'GALAGA') {
      this.game = new GalaxyShooterGame(config);
      this.dom.badge.textContent = '3F HIDDEN BOX · GALAXY FORCE';
      this.dom.title.textContent = '🚀 갤럭시 편대 슈팅 워프 챌린지';
      this.dom.mission.textContent = `급강하 편대 13기를 모두 격추하면 [${config.warpLabel || '위층'}]으로 공간이동합니다!`;
      this.dom.controlsHint.innerHTML =
        '<kbd>←</kbd><kbd>→</kbd> / <kbd>A</kbd><kbd>D</kbd> 이동 · <kbd>Space</kbd> / <kbd>↑</kbd> 트윈 레이저 연사';
      this._configureTouchPad('SHOOTER');
    } else {
      this.game = new TetrisGateGame(config);
      const target = config.targetLines || 2;
      this.dom.badge.textContent = `FINAL GATE · STAGE ${config.stageNum || 1} TETRIS`;
      this.dom.title.textContent = '🧱 최상층 탈출 관문: 테트리스';
      this.dom.mission.textContent = `테트리스 ${target}줄을 클리어하면 관문이 열리고 다음 스테이지로 이동합니다!`;
      this.dom.controlsHint.innerHTML =
        '<kbd>←</kbd><kbd>→</kbd> 이동 · <kbd>↑</kbd>/<kbd>W</kbd> 회전 · <kbd>↓</kbd> 빠른 낙하 · <kbd>Space</kbd> 즉시 착지';
      this._configureTouchPad('TETRIS');
    }

    this.dom.resultBox.hidden = true;
    this.dom.overlay.hidden = false;
    this.dom.overlay.dataset.gameType = config.type;

    window.addEventListener('keydown', this._onKeyDown, { capture: true });
    window.addEventListener('keyup', this._onKeyUp, { capture: true });

    this._syncMiniHud();
    this.lastTs = performance.now();
    this.rafId = requestAnimationFrame(this._loop);
  }

  _configureTouchPad(mode) {
    if (!this.dom.touchPad) return;
    this.dom.touchPad.dataset.padMode = mode;
  }

  close() {
    this.active = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('keydown', this._onKeyDown, { capture: true });
    window.removeEventListener('keyup', this._onKeyUp, { capture: true });
    if (this.dom.overlay) {
      this.dom.overlay.hidden = true;
    }
    this.game = null;
  }

  _onKeyDown(e) {
    if (!this.active) return;

    // 결과 창이 열려 있을 때 Enter/Space로 주 버튼 즉시 실행
    if (this.resultShown) {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        this.dom.resultPrimaryBtn?.click();
      }
      return;
    }

    const code = e.code;
    const controlled = [
      'ArrowLeft',
      'ArrowRight',
      'ArrowUp',
      'ArrowDown',
      'Space',
      'KeyA',
      'KeyD',
      'KeyW',
      'KeyS',
      'KeyZ',
      'KeyX',
      'Escape'
    ];
    if (controlled.includes(code)) {
      e.preventDefault();
      e.stopPropagation();
    }

    if (code === 'Escape') {
      const onAbort = this.config?.onAbort;
      this.close();
      onAbort?.();
      return;
    }

    if (code === 'ArrowLeft' || code === 'KeyA') {
      if (!this.input.left && this.config?.type === 'TETRIS') {
        this.game?.handleAction('left');
      }
      this.input.left = true;
    } else if (code === 'ArrowRight' || code === 'KeyD') {
      if (!this.input.right && this.config?.type === 'TETRIS') {
        this.game?.handleAction('right');
      }
      this.input.right = true;
    } else if (code === 'ArrowDown' || code === 'KeyS') {
      if (!this.input.down && this.config?.type === 'TETRIS') {
        this.game?.handleAction('softDrop');
      }
      this.input.down = true;
    } else if (code === 'ArrowUp' || code === 'KeyW' || code === 'KeyX') {
      if (this.config?.type === 'TETRIS') {
        if (!e.repeat) this.game?.handleAction('rotate');
      } else {
        this.input.fire = true;
      }
    } else if (code === 'Space' || code === 'KeyZ') {
      if (this.config?.type === 'TETRIS') {
        if (!e.repeat) this.game?.handleAction('hardDrop');
      } else {
        this.input.fire = true;
      }
    }
  }

  _onKeyUp(e) {
    if (!this.active) return;
    const code = e.code;
    if (code === 'ArrowLeft' || code === 'KeyA') this.input.left = false;
    else if (code === 'ArrowRight' || code === 'KeyD') this.input.right = false;
    else if (code === 'ArrowDown' || code === 'KeyS') this.input.down = false;
    else if (
      code === 'Space' ||
      code === 'KeyZ' ||
      code === 'ArrowUp' ||
      code === 'KeyW' ||
      code === 'KeyX'
    ) {
      this.input.fire = false;
    }
  }

  _syncMiniHud() {
    if (!this.game) return;
    const info = this.game.getHudInfo();
    if (this.dom.score) this.dom.score.textContent = String(info.score).padStart(5, '0');
    if (this.dom.goal) this.dom.goal.textContent = info.goalText;
    if (this.dom.lives) this.dom.lives.textContent = info.livesText;
  }

  _presentResult(isWin) {
    if (this.resultShown || !this.config || !this.game) return;
    this.resultShown = true;
    this.dom.resultBox.hidden = false;

    const cfg = this.config;
    const resultPayload = {
      type: cfg.type,
      score: this.game.score,
      bonus: isWin ? this.game.bonusScore : 0
    };

    if (isWin) {
      playRetroSfx(cfg.type === 'TETRIS' ? 'win' : 'warp');
      this.dom.resultBadge.textContent = cfg.type === 'TETRIS' ? 'FINAL GATE OPEN' : 'WARP UNLOCKED';
      this.dom.resultBadge.className = 'arcade-result-badge is-win';
      if (cfg.type === 'TETRIS') {
        this.dom.resultTitle.textContent = '🏆 테트리스 관문 돌파 성공!';
        this.dom.resultDesc.textContent = `목표 줄을 모두 클리어했습니다! 미니게임 점수 +${this.game.score} & 관문 보너스 +${this.game.bonusScore}점`;
        this.dom.resultPrimaryBtn.textContent = '스테이지 클리어 완료 ▶';
      } else {
        this.dom.resultTitle.textContent = `✨ ${cfg.warpLabel || '위층'} 공간이동 준비 완료!`;
        this.dom.resultDesc.textContent = `전 편대 격파 성공! 점수 +${this.game.score} & 워프 보너스 +${this.game.bonusScore}점을 획득했습니다.`;
        this.dom.resultPrimaryBtn.textContent = `${cfg.warpLabel || '위층'}으로 공간이동 ▶`;
      }
      this.dom.resultSecondaryBtn.hidden = true;
      this.dom.resultPrimaryBtn.onclick = () => {
        const cb = cfg.onWin;
        this.close();
        cb?.(resultPayload);
      };
    } else {
      this.dom.resultBadge.textContent = 'CHALLENGE FAILED';
      this.dom.resultBadge.className = 'arcade-result-badge is-lose';
      if (cfg.type === 'TETRIS') {
        this.dom.resultTitle.textContent = '블록이 천장에 닿았습니다!';
        this.dom.resultDesc.textContent = '수집한 금괴는 안전하게 유지됩니다. 테트리스 관문에 다시 도전해 보세요!';
        this.dom.resultPrimaryBtn.textContent = '테트리스 다시 도전 ↻';
        this.dom.resultPrimaryBtn.onclick = () => {
          this.start(cfg);
        };
        this.dom.resultSecondaryBtn.hidden = false;
        this.dom.resultSecondaryBtn.textContent = '3D 최상층으로 복귀';
        this.dom.resultSecondaryBtn.onclick = () => {
          const cb = cfg.onLose;
          this.close();
          cb?.(resultPayload);
        };
      } else {
        this.dom.resultTitle.textContent = '아쉽지만 격추되었습니다!';
        this.dom.resultDesc.textContent = '3D 본 게임의 목숨은 차감되지 않습니다. 원래 위치로 안전하게 복귀합니다.';
        this.dom.resultPrimaryBtn.textContent = '3D 월드로 안전 복귀';
        this.dom.resultPrimaryBtn.onclick = () => {
          const cb = cfg.onLose;
          this.close();
          cb?.(resultPayload);
        };
        this.dom.resultSecondaryBtn.hidden = true;
      }
    }
  }

  _loop(ts) {
    if (!this.active || !this.game || !this.ctx) return;

    const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
    this.lastTs = ts;

    if (!this.resultShown) {
      this.game.update(dt, this.input);
      this._syncMiniHud();

      if (this.game.status === 'WON') {
        this._presentResult(true);
      } else if (this.game.status === 'LOST') {
        this._presentResult(false);
      }
    }

    this.game.render(this.ctx);
    this.rafId = requestAnimationFrame(this._loop);
  }
}

export { playRetroSfx };
