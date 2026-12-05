/**
 * shared/audio.js
 * ============================================================================
 * JOE'S GAME ZONE (game.dongwoojoe.com) Web Audio API 신스 효과음 모듈
 * ----------------------------------------------------------------------------
 * - 외부 MP3/WAV 파일 다운로드 없이 브라우저 내장 Web Audio API 오실레이터와
 *   필터드 노이즈만으로 모던 네온 아케이드 신스 사운드를 실시간 합성합니다.
 * - 브라우저의 오토플레이 정책(사용자 제스처 후 AudioContext 활성화)을 준수하며,
 *   window.GameStorage의 soundEnabled 설정과 자동으로 동기화됩니다.
 * ============================================================================
 */
(function (global) {
  'use strict';

  var audioCtx = null;
  var muted = false;
  var lastStepTime = 0;
  var lastClimbTime = 0;
  var noiseBufferCache = null;

  // GameStorage가 먼저 로드되어 있다면 저장된 음소거 상태 반영
  if (global.GameStorage && typeof global.GameStorage.getSoundEnabled === 'function') {
    muted = !global.GameStorage.getSoundEnabled();
  }

  /**
   * AudioContext 지연 초기화 및 일시정지 해제
   * - 반드시 클릭·터치·키 입력 등 사용자 상호작용 시점에 호출되어야 소리가 납니다.
   */
  function getContext() {
    var AudioCtx = global.AudioContext || global.webkitAudioContext;
    if (!AudioCtx) return null;

    if (!audioCtx) {
      try {
        audioCtx = new AudioCtx();
      } catch (_err) {
        return null;
      }
    }

    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(function () {});
    }
    return audioCtx;
  }

  /**
   * 화이트 노이즈 버퍼 생성(레이저 굴착·착지 타격음 합성용, 최초 1회 캐싱)
   */
  function getNoiseBuffer(ctx) {
    if (noiseBufferCache && noiseBufferCache.sampleRate === ctx.sampleRate) {
      return noiseBufferCache;
    }
    var length = Math.floor(ctx.sampleRate * 0.35);
    var buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    var data = buffer.getChannelData(0);
    for (var i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    noiseBufferCache = buffer;
    return buffer;
  }

  /**
   * 단일 톤(주파수 슬라이드 및 엔벨로프 포함) 재생 유틸리티
   * - 클릭 잡음(Pop)을 막기 위해 0.0001에서 시작해 부드럽게 감쇠합니다.
   */
  function playTone(opts) {
    if (muted) return;
    var ctx = getContext();
    if (!ctx) return;

    var now = ctx.currentTime + (opts.delay || 0);
    var duration = opts.duration || 0.12;
    var startFreq = opts.startFreq || 440;
    var endFreq = opts.endFreq || startFreq;
    var peakGain = opts.gain || 0.12;
    var wave = opts.type || 'sine';

    var osc = ctx.createOscillator();
    var gainNode = ctx.createGain();

    osc.type = wave;
    osc.frequency.setValueAtTime(startFreq, now);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    gainNode.gain.setValueAtTime(0.0001, now);
    gainNode.gain.linearRampToValueAtTime(peakGain, now + Math.min(0.015, duration * 0.25));
    gainNode.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gainNode);
    gainNode.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  /**
   * 필터가 적용된 노이즈 버스트 재생 (레이저 크랙·착지 마찰음)
   */
  function playFilteredNoise(opts) {
    if (muted) return;
    var ctx = getContext();
    if (!ctx) return;

    var now = ctx.currentTime + (opts.delay || 0);
    var duration = opts.duration || 0.15;
    var source = ctx.createBufferSource();
    source.buffer = getNoiseBuffer(ctx);

    var filter = ctx.createBiquadFilter();
    filter.type = opts.filterType || 'bandpass';
    filter.frequency.setValueAtTime(opts.startFreq || 1200, now);
    if (opts.endFreq) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, opts.endFreq), now + duration);
    }
    filter.Q.value = opts.q || 1.6;

    var gainNode = ctx.createGain();
    gainNode.gain.setValueAtTime(0.0001, now);
    gainNode.gain.linearRampToValueAtTime(opts.gain || 0.09, now + 0.01);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    source.connect(filter);
    filter.connect(gainNode);
    gainNode.connect(ctx.destination);

    source.start(now);
    source.stop(now + duration + 0.02);
  }

  var GameAudio = {
    /** 오디오 컨텍스트 잠금 해제 (첫 클릭/키입력 시 호출) */
    unlock: function () {
      return getContext();
    },

    /** 음소거 상태 조회 */
    isMuted: function () {
      return muted;
    },

    /** 음소거 상태 설정 및 로컬 스토리지 동기화 */
    setMuted: function (nextMuted) {
      muted = Boolean(nextMuted);
      if (global.GameStorage && typeof global.GameStorage.setSoundEnabled === 'function') {
        global.GameStorage.setSoundEnabled(!muted);
      }
      return muted;
    },

    /** 음소거 토글 */
    toggleMute: function () {
      var next = !muted;
      this.setMuted(next);
      if (!next) {
        this.unlock();
        this.playClick();
      }
      return next;
    },

    /** 1. UI 버튼 클릭음 — 맑고 짧은 네온 글래스 탭 */
    playClick: function () {
      playTone({
        type: 'triangle',
        startFreq: 760,
        endFreq: 1120,
        duration: 0.055,
        gain: 0.09
      });
    },

    /** 2. 땅 파기 레이저 — 사이버 펄스 하강음 + 블록 분해 노이즈 */
    playDig: function () {
      playTone({
        type: 'sawtooth',
        startFreq: 980,
        endFreq: 165,
        duration: 0.21,
        gain: 0.11
      });
      playTone({
        type: 'sine',
        startFreq: 1450,
        endFreq: 320,
        duration: 0.16,
        gain: 0.07
      });
      playFilteredNoise({
        filterType: 'bandpass',
        startFreq: 2100,
        endFreq: 420,
        duration: 0.18,
        gain: 0.09,
        q: 2.0
      });
    },

    /** 3. 벽돌 재생 — 단단히 잠기는 상승 크리스탈 톤 */
    playBrickRestore: function () {
      playTone({
        type: 'triangle',
        startFreq: 260,
        endFreq: 520,
        duration: 0.11,
        gain: 0.07
      });
      playTone({
        type: 'sine',
        startFreq: 520,
        endFreq: 780,
        duration: 0.09,
        delay: 0.05,
        gain: 0.06
      });
    },

    /** 4. 금괴 획득 — 영롱한 3음 상승 아르페지오 (C6 → E6 → G6) */
    playGold: function () {
      playTone({ type: 'sine', startFreq: 1046.5, endFreq: 1080, duration: 0.08, delay: 0.0, gain: 0.11 });
      playTone({ type: 'sine', startFreq: 1318.5, endFreq: 1350, duration: 0.09, delay: 0.055, gain: 0.11 });
      playTone({ type: 'triangle', startFreq: 1567.98, endFreq: 1640, duration: 0.16, delay: 0.11, gain: 0.12 });
    },

    /** 5. 발걸음 효과음 — 과도한 중첩을 막기 위해 180ms 간격으로 쓰로틀링 */
    playStep: function () {
      var now = performance.now();
      if (now - lastStepTime < 180) return;
      lastStepTime = now;
      playTone({
        type: 'triangle',
        startFreq: 195,
        endFreq: 120,
        duration: 0.038,
        gain: 0.035
      });
    },

    /** 6. 사다리 오르기 — 금속 횡목 탭 사운드 (170ms 쓰로틀링) */
    playClimb: function () {
      var now = performance.now();
      if (now - lastClimbTime < 170) return;
      lastClimbTime = now;
      playTone({
        type: 'square',
        startFreq: 410,
        endFreq: 540,
        duration: 0.032,
        gain: 0.025
      });
    },

    /** 7. 추락 시작 — 짧은 공기 하강음 */
    playFall: function () {
      playTone({
        type: 'sine',
        startFreq: 420,
        endFreq: 160,
        duration: 0.19,
        gain: 0.055
      });
    },

    /** 8. 착지 충격음 — 묵직한 저음 덤프 */
    playLand: function () {
      playTone({
        type: 'sine',
        startFreq: 145,
        endFreq: 58,
        duration: 0.09,
        gain: 0.09
      });
      playFilteredNoise({
        filterType: 'lowpass',
        startFreq: 380,
        endFreq: 110,
        duration: 0.07,
        gain: 0.05,
        q: 1.0
      });
    },

    /** 9. 탈출 사다리 활성화 — 모든 금괴 수집 시 영웅적 화음 */
    playEscapeOpen: function () {
      var chord = [523.25, 659.25, 783.99, 1046.5];
      chord.forEach(function (freq, idx) {
        playTone({
          type: 'triangle',
          startFreq: freq,
          endFreq: freq * 1.02,
          duration: 0.34,
          delay: idx * 0.06,
          gain: 0.09
        });
      });
    },

    /** 10. 카메라 시점 전환 — 퓨처리스틱 2.5D ↔ 3D 스윕 */
    playCameraSwitch: function () {
      playTone({
        type: 'sine',
        startFreq: 380,
        endFreq: 920,
        duration: 0.14,
        gain: 0.07
      });
    },

    /** 11. 스테이지 클리어 팡파르 — 5음 신스 브라스 멜로디 */
    playStageClear: function () {
      var notes = [
        { f: 523.25, d: 0.0, len: 0.13 },
        { f: 659.25, d: 0.10, len: 0.13 },
        { f: 783.99, d: 0.20, len: 0.13 },
        { f: 1046.5, d: 0.31, len: 0.22 },
        { f: 1318.5, d: 0.48, len: 0.42 }
      ];
      notes.forEach(function (n) {
        playTone({
          type: 'triangle',
          startFreq: n.f,
          endFreq: n.f,
          duration: n.len,
          delay: n.d,
          gain: 0.12
        });
      });
    },

    /** 12. 실패 / 압사 사운드 — 시스템 다운 하강음 */
    playFail: function () {
      playTone({
        type: 'sawtooth',
        startFreq: 330,
        endFreq: 95,
        duration: 0.32,
        gain: 0.11
      });
      playTone({
        type: 'triangle',
        startFreq: 210,
        endFreq: 55,
        duration: 0.42,
        delay: 0.12,
        gain: 0.11
      });
    },

    /** 13. 가드 함정 포획 — 구멍에 빠질 때 자기장 잠금 버즈음 */
    playTrap: function () {
      playTone({
        type: 'sawtooth',
        startFreq: 480,
        endFreq: 190,
        duration: 0.16,
        gain: 0.08
      });
      playTone({
        type: 'square',
        startFreq: 620,
        endFreq: 740,
        duration: 0.09,
        delay: 0.07,
        gain: 0.055
      });
    },

    /** 14. 가드 압사 처치 — 묵직한 타격 + 보너스 점수 차임 */
    playGuardCrush: function () {
      playTone({
        type: 'sawtooth',
        startFreq: 220,
        endFreq: 70,
        duration: 0.18,
        gain: 0.1
      });
      playTone({
        type: 'triangle',
        startFreq: 660,
        endFreq: 990,
        duration: 0.15,
        delay: 0.06,
        gain: 0.09
      });
    },

    /** 15. 가드 상단 리스폰 — 사이버 텔레포트 강하 신스 */
    playGuardRespawn: function () {
      playTone({
        type: 'sine',
        startFreq: 1180,
        endFreq: 390,
        duration: 0.24,
        gain: 0.065
      });
      playTone({
        type: 'triangle',
        startFreq: 880,
        endFreq: 440,
        duration: 0.18,
        delay: 0.05,
        gain: 0.045
      });
    },

    /** 16. 가드 금괴 드롭 — 구멍 위나 바닥에 금괴를 떨어뜨리는 금속성 톤 */
    playGuardDropGold: function () {
      playTone({
        type: 'triangle',
        startFreq: 920,
        endFreq: 1240,
        duration: 0.08,
        gain: 0.065
      });
    }
  };

  global.GameAudio = GameAudio;
})(window);
