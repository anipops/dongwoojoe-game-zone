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
  var bgmEnabled = true;
  var lastStepTime = 0;
  var lastClimbTime = 0;
  var noiseBufferCache = null;

  // 적응형 배경음악(BGM) 시퀀서 상태 변수
  var bgmMasterGain = null;
  var bgmFilterNode = null;
  var bgmCurrentTheme = 'none'; // 'none' | 'wolf' | 'wolf-power' | 'classic'
  var bgmPaused = false;
  var bgmDucked = false;
  var bgmTimerId = null;
  var bgmNextNoteTime = 0;
  var bgmStepIndex = 0;

  var BGM_BASE_VOLUME = 0.24; // 은은하고 효과음을 가리지 않는 기본 배경음 레벨
  var BGM_DUCK_VOLUME = 0.085; // 미니게임/중요 안내 중 감쇠 레벨
  var BGM_LOOKAHEAD_MS = 25; // 스케줄러 폴링 주기(ms)
  var BGM_SCHEDULE_AHEAD_SEC = 0.14; // 미리 예약할 오디오 버퍼 구간(초)

  // GameStorage가 먼저 로드되어 있다면 저장된 음소거 및 BGM 상태 반영
  if (global.GameStorage) {
    if (typeof global.GameStorage.getSoundEnabled === 'function') {
      muted = !global.GameStorage.getSoundEnabled();
    }
    if (typeof global.GameStorage.getBgmEnabled === 'function') {
      bgmEnabled = global.GameStorage.getBgmEnabled();
    }
  }

  /**
   * MIDI 음표 번호를 평균율 주파수(Hz)로 변환합니다. (예: 69 = A4 = 440Hz)
   */
  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  /**
   * AudioContext 지연 초기화 및 일시정지 해제
   * - 반드시 클릭·터치·키 입력 등 사용자 상호작용 시점에 호출되어야 소리가 납니다.
   * - 컨텍스트가 running 상태로 전환되면 대기 중이던 BGM도 자동으로 시작합니다.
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
      audioCtx.resume().then(function () {
        if (shouldBgmRun()) {
          startBgmScheduler();
        }
      }).catch(function () {});
    }
    return audioCtx;
  }

  /**
   * BGM 전용 마스터 출력 버스(마스터 게인 + 부드러운 로우패스 필터) 생성
   * - 칩튠/신스웨이브의 날카로운 고주파 피로감을 줄여 은은한 청취감을 유지합니다.
   */
  function ensureBgmBus(ctx) {
    if (!ctx) return null;
    if (bgmMasterGain && bgmFilterNode) {
      return bgmFilterNode;
    }
    bgmFilterNode = ctx.createBiquadFilter();
    bgmFilterNode.type = 'lowpass';
    bgmFilterNode.frequency.value = 2500;
    bgmFilterNode.Q.value = 0.65;

    bgmMasterGain = ctx.createGain();
    bgmMasterGain.gain.value = 0.0001;

    bgmFilterNode.connect(bgmMasterGain);
    bgmMasterGain.connect(ctx.destination);
    return bgmFilterNode;
  }

  /** 현재 BGM이 재생되어야 하는 조건인지 판단 */
  function shouldBgmRun() {
    return !muted && bgmEnabled && !bgmPaused && bgmCurrentTheme !== 'none';
  }

  /** 목표 BGM 볼륨 계산 및 부드러운 페이드 적용 */
  function syncBgmGain(fadeSec) {
    if (!audioCtx || !bgmMasterGain) return;
    var now = audioCtx.currentTime;
    var target = shouldBgmRun()
      ? (bgmDucked ? BGM_DUCK_VOLUME : BGM_BASE_VOLUME)
      : 0.0001;
    var tc = Math.max(0.02, fadeSec || 0.14);
    try {
      bgmMasterGain.gain.cancelScheduledValues(now);
      bgmMasterGain.gain.setTargetAtTime(target, now, tc);
    } catch (_err) {
      bgmMasterGain.gain.value = target;
    }

    // 테마별 필터 음색 미세 조정 (울펜 모드는 조금 더 선명, 클래식은 따뜻하게)
    if (bgmFilterNode) {
      var cutoff = bgmCurrentTheme === 'classic' ? 2200 : (bgmCurrentTheme === 'wolf-power' ? 3100 : 2600);
      try {
        bgmFilterNode.frequency.setTargetAtTime(cutoff, now, 0.12);
      } catch (_err2) {
        bgmFilterNode.frequency.value = cutoff;
      }
    }
  }

  /**
   * BGM 전용 신스 음표 1개 스케줄링 (클릭 잡음 방지를 위해 부드러운 ADSR 적용)
   */
  function scheduleBgmTone(ctx, bus, opts) {
    var time = opts.time;
    var dur = Math.max(0.03, opts.duration || 0.12);
    var freq = opts.freq;
    if (!freq || freq < 20) return;

    var osc = ctx.createOscillator();
    var gainNode = ctx.createGain();
    osc.type = opts.type || 'triangle';
    osc.frequency.setValueAtTime(freq, time);
    if (opts.detune) {
      osc.detune.setValueAtTime(opts.detune, time);
    }

    var peak = opts.gain || 0.08;
    var attack = Math.min(opts.attack || 0.012, dur * 0.35);
    gainNode.gain.setValueAtTime(0.0001, time);
    gainNode.gain.linearRampToValueAtTime(peak, time + attack);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    if (opts.lowpass) {
      var lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(opts.lowpass, time);
      osc.connect(lp);
      lp.connect(gainNode);
    } else {
      osc.connect(gainNode);
    }
    gainNode.connect(bus);

    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  /** BGM 전용 은은한 킥 드럼 (울펜 3D 다이나믹 리듬용) */
  function scheduleBgmKick(ctx, bus, time, gainLevel) {
    var osc = ctx.createOscillator();
    var gainNode = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.09);

    gainNode.gain.setValueAtTime(0.0001, time);
    gainNode.gain.linearRampToValueAtTime(gainLevel || 0.14, time + 0.005);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, time + 0.12);

    osc.connect(gainNode);
    gainNode.connect(bus);
    osc.start(time);
    osc.stop(time + 0.14);
  }

  /** BGM 전용 부드러운 노이즈 퍼커션 (하이햇 / 스네어 / 우드틱) */
  function scheduleBgmPerc(ctx, bus, time, opts) {
    var source = ctx.createBufferSource();
    source.buffer = getNoiseBuffer(ctx);

    var filter = ctx.createBiquadFilter();
    filter.type = opts.filterType || 'highpass';
    filter.frequency.setValueAtTime(opts.freq || 5200, time);
    filter.Q.value = opts.q || 1.2;

    var dur = opts.duration || 0.045;
    var gainNode = ctx.createGain();
    gainNode.gain.setValueAtTime(0.0001, time);
    gainNode.gain.linearRampToValueAtTime(opts.gain || 0.03, time + 0.004);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    source.connect(filter);
    filter.connect(gainNode);
    gainNode.connect(bus);
    source.start(time);
    source.stop(time + dur + 0.02);
  }

  /* ==========================================================================
   * 3가지 적응형 BGM 악보 패턴 (각 64스텝 = 4마디 × 16분음표 루프, 0 = 쉼표)
   * ========================================================================== */

  // 1) 울펜슈타인 3D 모드 ('wolf' / 'wolf-power'): 다이나믹 신스웨이브 (D Minor: Dm - Bb - C - A7)
  var WOLF_BASS = [
    // 마디 1: Dm (D2=38, F2=41, A2=45, D3=50)
    38, 38, 50, 38, 41, 38, 45, 38, 38, 38, 50, 38, 43, 41, 40, 38,
    // 마디 2: Bb (Bb1=34, D2=38, F2=41, Bb2=46)
    34, 34, 46, 34, 38, 34, 41, 34, 34, 34, 46, 34, 41, 38, 36, 34,
    // 마디 3: C (C2=36, E2=40, G2=43, C3=48)
    36, 36, 48, 36, 40, 36, 43, 36, 36, 36, 48, 36, 43, 40, 38, 36,
    // 마디 4: A7 (A1=33, C#2=37, E2=40, A2=45)
    33, 33, 45, 33, 37, 33, 40, 33, 33, 37, 40, 45, 43, 40, 37, 33
  ];

  var WOLF_LEAD = [
    // 마디 1: 긴장감 있는 D 단조 행진 모티프
    62, 0, 62, 0, 65, 0, 69, 0, 67, 0, 65, 64, 62, 0, 0, 0,
    // 마디 2: 상승 전개 (Bb)
    58, 0, 62, 0, 65, 0, 67, 0, 69, 0, 0, 67, 65, 0, 62, 0,
    // 마디 3: 힘찬 추진력 (C)
    60, 0, 64, 0, 67, 0, 69, 0, 67, 0, 64, 0, 62, 0, 64, 0,
    // 마디 4: 도미넌트 해결감 (A7)
    69, 0, 67, 0, 65, 0, 64, 0, 61, 0, 64, 0, 69, 0, 0, 0
  ];

  var WOLF_ARP = [
    // 마디 1: Dm 아르페지오
    62, 65, 69, 74, 62, 65, 69, 74, 62, 65, 69, 74, 69, 65, 64, 62,
    // 마디 2: Bb 아르페지오
    58, 62, 65, 70, 58, 62, 65, 70, 58, 62, 65, 70, 65, 62, 60, 58,
    // 마디 3: C 아르페지오
    60, 64, 67, 72, 60, 64, 67, 72, 60, 64, 67, 72, 67, 64, 62, 60,
    // 마디 4: A7 아르페지오
    57, 61, 64, 69, 57, 61, 64, 69, 61, 64, 69, 73, 69, 64, 61, 57
  ];

  // 2) 로드러너 스타일 모드 ('classic'): 클래식 칩튠 퍼즐 어드벤처 (C - Am - F - G7)
  var CLASSIC_BASS = [
    // 마디 1: C (C3=48, G2=43, E3=52)
    48, 0, 43, 0, 52, 0, 43, 0, 48, 0, 43, 0, 50, 0, 47, 0,
    // 마디 2: Am (A2=45, E2=40, C3=48)
    45, 0, 40, 0, 48, 0, 40, 0, 45, 0, 40, 0, 47, 0, 43, 0,
    // 마디 3: F (F2=41, C3=48, A2=45)
    41, 0, 48, 0, 45, 0, 48, 0, 41, 0, 48, 0, 45, 0, 43, 0,
    // 마디 4: G7 (G2=43, D3=50, B2=47)
    43, 0, 50, 0, 47, 0, 50, 0, 43, 0, 47, 0, 50, 0, 43, 0
  ];

  var CLASSIC_LEAD = [
    // 마디 1: 밝고 경쾌한 고전 아케이드 테마 (C)
    64, 0, 67, 0, 69, 0, 67, 0, 64, 0, 60, 0, 62, 0, 64, 0,
    // 마디 2: 따뜻한 단조 포인트 (Am)
    60, 0, 64, 0, 69, 0, 67, 0, 64, 0, 62, 0, 60, 0, 0, 0,
    // 마디 3: 탐험의 설렘 (F)
    65, 0, 69, 0, 72, 0, 69, 0, 67, 0, 65, 0, 64, 0, 62, 0,
    // 마디 4: 경쾌한 마무리 및 회귀 (G7)
    67, 0, 64, 0, 62, 0, 59, 0, 60, 0, 64, 0, 67, 0, 0, 0
  ];

  var CLASSIC_ARP = [
    // 은은한 오르골풍 화음 반주
    60, 0, 64, 0, 67, 0, 64, 0, 60, 0, 64, 0, 67, 0, 64, 0,
    57, 0, 60, 0, 64, 0, 60, 0, 57, 0, 60, 0, 64, 0, 60, 0,
    53, 0, 57, 0, 60, 0, 57, 0, 53, 0, 57, 0, 60, 0, 57, 0,
    55, 0, 59, 0, 62, 0, 59, 0, 55, 0, 59, 0, 62, 0, 59, 0
  ];

  /** 현재 스텝(0~63)에 해당하는 테마 음표를 오디오 타임라인에 예약 */
  function scheduleBgmStep(ctx, bus, step, time) {
    var idx = step % 64;
    if (bgmCurrentTheme === 'wolf' || bgmCurrentTheme === 'wolf-power') {
      var isPower = bgmCurrentTheme === 'wolf-power';
      var stepDur = 60 / (isPower ? 142 : 126) / 4;

      // 1) 드라이빙 16분음표 신스 베이스
      var bassMidi = WOLF_BASS[idx];
      if (bassMidi) {
        scheduleBgmTone(ctx, bus, {
          time: time,
          freq: midiToFreq(bassMidi),
          duration: stepDur * 0.88,
          type: 'sawtooth',
          lowpass: isPower ? 880 : 620,
          gain: isPower ? 0.13 : 0.11,
          attack: 0.006
        });
      }

      // 2) 다이나믹 펄스 리드 멜로디
      var leadMidi = WOLF_LEAD[idx];
      if (leadMidi) {
        scheduleBgmTone(ctx, bus, {
          time: time,
          freq: midiToFreq(isPower ? leadMidi + 12 : leadMidi),
          duration: stepDur * 1.85,
          type: isPower ? 'square' : 'triangle',
          lowpass: isPower ? 2600 : 1850,
          gain: isPower ? 0.085 : 0.095,
          attack: 0.01
        });
      }

      // 3) 은은한 신스 아르페지오 (파워 모드에서는 매 16분음표, 일반 울펜에서는 8분음표)
      if (isPower || idx % 2 === 0) {
        var arpMidi = WOLF_ARP[idx];
        if (arpMidi) {
          scheduleBgmTone(ctx, bus, {
            time: time,
            freq: midiToFreq(isPower ? arpMidi + 12 : arpMidi),
            duration: stepDur * 0.72,
            type: 'sine',
            gain: isPower ? 0.06 : 0.042,
            attack: 0.008
          });
        }
      }

      // 4) 리듬 퍼커션 (킥 4분박, 스네어 2·4박, 오프비트 하이햇)
      if (idx % 4 === 0) {
        scheduleBgmKick(ctx, bus, time, isPower ? 0.16 : 0.13);
      }
      if (idx % 8 === 4) {
        scheduleBgmPerc(ctx, bus, time, {
          filterType: 'bandpass',
          freq: 1650,
          q: 0.9,
          duration: 0.085,
          gain: isPower ? 0.055 : 0.042
        });
      }
      if (idx % 2 === 1) {
        scheduleBgmPerc(ctx, bus, time, {
          filterType: 'highpass',
          freq: 6200,
          q: 1.4,
          duration: 0.032,
          gain: isPower ? 0.03 : 0.022
        });
      }
      return stepDur;
    }

    // 로드러너 스타일 ('classic'): 클래식 칩튠 퍼즐 어드벤처 (106 BPM)
    var classicStepDur = 60 / 106 / 4;

    // 1) 따뜻한 삼각파 워킹 베이스
    var cBass = CLASSIC_BASS[idx];
    if (cBass) {
      scheduleBgmTone(ctx, bus, {
        time: time,
        freq: midiToFreq(cBass),
        duration: classicStepDur * 1.65,
        type: 'triangle',
        lowpass: 950,
        gain: 0.135,
        attack: 0.01
      });
    }

    // 2) 맑고 정겨운 클래식 멜로디 (삼각파 + 부드러운 사인 배음)
    var cLead = CLASSIC_LEAD[idx];
    if (cLead) {
      scheduleBgmTone(ctx, bus, {
        time: time,
        freq: midiToFreq(cLead),
        duration: classicStepDur * 1.75,
        type: 'triangle',
        lowpass: 2100,
        gain: 0.095,
        attack: 0.012
      });
      scheduleBgmTone(ctx, bus, {
        time: time,
        freq: midiToFreq(cLead + 12),
        duration: classicStepDur * 1.25,
        type: 'sine',
        gain: 0.024,
        attack: 0.016
      });
    }

    // 3) 은은한 오르골 아르페지오 코드
    var cArp = CLASSIC_ARP[idx];
    if (cArp) {
      scheduleBgmTone(ctx, bus, {
        time: time,
        freq: midiToFreq(cArp),
        duration: classicStepDur * 1.4,
        type: 'sine',
        gain: 0.04,
        attack: 0.014
      });
    }

    // 4) 클래식 경쾌함을 살리는 가벼운 2·4박 우드블록/틱
    if (idx % 8 === 4) {
      scheduleBgmPerc(ctx, bus, time, {
        filterType: 'bandpass',
        freq: 2600,
        q: 2.2,
        duration: 0.036,
        gain: 0.022
      });
    }

    return classicStepDur;
  }

  /** Lookahead BGM 스케줄러 루프 */
  function bgmSchedulerTick() {
    if (!shouldBgmRun()) {
      stopBgmScheduler(false);
      return;
    }
    if (!audioCtx || audioCtx.state !== 'running') {
      return;
    }
    var bus = ensureBgmBus(audioCtx);
    if (!bus) return;

    // 탭 일시정지 복귀 등으로 시간이 크게 벌어졌다면 현재 시점으로 재정렬
    if (bgmNextNoteTime < audioCtx.currentTime - 0.25) {
      bgmNextNoteTime = audioCtx.currentTime + 0.04;
    }

    while (bgmNextNoteTime < audioCtx.currentTime + BGM_SCHEDULE_AHEAD_SEC) {
      var stepDur = scheduleBgmStep(audioCtx, bus, bgmStepIndex, bgmNextNoteTime);
      bgmNextNoteTime += stepDur;
      bgmStepIndex = (bgmStepIndex + 1) % 64;
    }
  }

  /** BGM 스케줄러 시작 */
  function startBgmScheduler() {
    if (!shouldBgmRun()) return;
    var ctx = audioCtx;
    if (!ctx) return;
    ensureBgmBus(ctx);
    syncBgmGain(0.18);

    if (ctx.state !== 'running') {
      return;
    }

    if (bgmTimerId === null) {
      bgmNextNoteTime = ctx.currentTime + 0.05;
      bgmTimerId = global.setInterval(bgmSchedulerTick, BGM_LOOKAHEAD_MS);
      bgmSchedulerTick();
    }
  }

  /** BGM 스케줄러 정지 */
  function stopBgmScheduler(resetStep) {
    if (bgmTimerId !== null) {
      global.clearInterval(bgmTimerId);
      bgmTimerId = null;
    }
    if (resetStep) {
      bgmStepIndex = 0;
    }
    syncBgmGain(0.08);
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
    /** 현재 AudioContext 인스턴스 반환 (공유용) */
    getContext: function () {
      return getContext();
    },

    /** 오디오 컨텍스트 잠금 해제 (클릭/키입력 시 호출, 대기 중인 BGM 자동 시작) */
    unlock: function () {
      var ctx = getContext();
      if (ctx && ctx.state === 'running' && shouldBgmRun()) {
        startBgmScheduler();
      }
      return ctx;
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
      if (muted) {
        stopBgmScheduler(false);
      } else if (shouldBgmRun()) {
        getContext();
        startBgmScheduler();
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

    /** 배경음악(BGM) 활성화 여부 조회 */
    isBgmEnabled: function () {
      return bgmEnabled;
    },

    /** 배경음악(BGM) 활성화 상태 설정 및 저장 */
    setBgmEnabled: function (enabled) {
      bgmEnabled = Boolean(enabled);
      if (global.GameStorage && typeof global.GameStorage.setBgmEnabled === 'function') {
        global.GameStorage.setBgmEnabled(bgmEnabled);
      }
      if (!bgmEnabled) {
        stopBgmScheduler(false);
      } else if (shouldBgmRun()) {
        this.unlock();
        startBgmScheduler();
      }
      return bgmEnabled;
    },

    /** 배경음악(BGM) ON/OFF 토글 */
    toggleBgm: function () {
      var next = !bgmEnabled;
      this.setBgmEnabled(next);
      if (!muted) {
        this.unlock();
        this.playClick();
      }
      return next;
    },

    /** 현재 설정된 BGM 테마 조회 ('none' | 'wolf' | 'wolf-power' | 'classic') */
    getBgmTheme: function () {
      return bgmCurrentTheme;
    },

    /**
     * 적응형 BGM 테마 전환
     * @param {'none'|'wolf'|'wolf-power'|'classic'} theme
     */
    setBgmTheme: function (theme) {
      var valid =
        theme === 'wolf' || theme === 'wolf-power' || theme === 'classic'
          ? theme
          : 'none';
      if (valid === bgmCurrentTheme) {
        if (shouldBgmRun() && audioCtx && audioCtx.state === 'running' && bgmTimerId === null) {
          startBgmScheduler();
        }
        return bgmCurrentTheme;
      }

      var prevGroup = bgmCurrentTheme === 'wolf-power' ? 'wolf' : bgmCurrentTheme;
      var nextGroup = valid === 'wolf-power' ? 'wolf' : valid;
      bgmCurrentTheme = valid;

      if (valid === 'none') {
        stopBgmScheduler(true);
        return bgmCurrentTheme;
      }

      // 서로 다른 곡(울펜 <-> 클래식)으로 바뀔 때만 마디 첫 박으로 깔끔하게 전환
      // 울펜 일반 <-> 울펜 파워 변주는 현재 마디 흐름을 이어서 박진감 유지!
      if (prevGroup !== nextGroup) {
        bgmStepIndex = 0;
        if (audioCtx && bgmMasterGain) {
          var now = audioCtx.currentTime;
          try {
            bgmMasterGain.gain.cancelScheduledValues(now);
            bgmMasterGain.gain.setTargetAtTime(0.0001, now, 0.04);
          } catch (_err) {}
        }
      }

      if (shouldBgmRun()) {
        if (audioCtx && audioCtx.state === 'running') {
          startBgmScheduler();
        }
      }
      return bgmCurrentTheme;
    },

    /** BGM 일시정지 (게임 일시정지, 탭 백그라운드 등) */
    pauseBgm: function () {
      if (bgmPaused) return;
      bgmPaused = true;
      stopBgmScheduler(false);
    },

    /** BGM 재개 */
    resumeBgm: function () {
      if (!bgmPaused) return;
      bgmPaused = false;
      if (shouldBgmRun() && audioCtx && audioCtx.state === 'running') {
        startBgmScheduler();
      }
    },

    /** BGM 덕킹 (미니게임 등 효과음 강조 구간에서 볼륨 은은하게 감쇠) */
    setBgmDucking: function (ducked) {
      bgmDucked = Boolean(ducked);
      syncBgmGain(0.16);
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
        startFreq: 205,
        endFreq: 122,
        duration: 0.042,
        gain: 0.065
      });
    },

    /** 6. 사다리 오르기 — 금속 횡목 탭 사운드 (170ms 쓰로틀링) */
    playClimb: function () {
      var now = performance.now();
      if (now - lastClimbTime < 170) return;
      lastClimbTime = now;
      playTone({
        type: 'square',
        startFreq: 420,
        endFreq: 550,
        duration: 0.036,
        gain: 0.05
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
    },

    /** 17. 방향키 2연타 퀵 굴착 — 경쾌한 차징+레이저 발사음 */
    playDoubleTapDig: function () {
      playTone({
        type: 'triangle',
        startFreq: 680,
        endFreq: 1320,
        duration: 0.055,
        gain: 0.08
      });
      playTone({
        type: 'sawtooth',
        startFreq: 1120,
        endFreq: 210,
        duration: 0.19,
        delay: 0.035,
        gain: 0.1
      });
      playFilteredNoise({
        filterType: 'bandpass',
        startFreq: 2400,
        endFreq: 480,
        duration: 0.16,
        delay: 0.03,
        gain: 0.085,
        q: 2.2
      });
    },

    /** 18. 2~3단 심층 벽돌 관통 — 깊이에 따라 묵직하고 공명감 있는 크리스탈 파쇄음 */
    playDeepLayerBreak: function (depth) {
      var d = Math.max(2, Math.min(3, depth || 2));
      var baseFreq = d >= 3 ? 280 : 380;
      playTone({
        type: 'sawtooth',
        startFreq: baseFreq * 2.4,
        endFreq: baseFreq * 0.55,
        duration: 0.24,
        gain: 0.11
      });
      playTone({
        type: 'triangle',
        startFreq: baseFreq * 3.1,
        endFreq: baseFreq * 4.2,
        duration: 0.16,
        delay: 0.06,
        gain: 0.08
      });
    },

    /** 19. 히든 박스 발굴 — 마법 같은 5음 상승 신스 팡파르 */
    playHiddenReveal: function () {
      var notes = [587.33, 739.99, 880, 1174.66, 1479.98];
      notes.forEach(function (f, i) {
        playTone({
          type: i % 2 === 0 ? 'triangle' : 'sine',
          startFreq: f,
          endFreq: f * 1.03,
          duration: 0.16,
          delay: i * 0.055,
          gain: 0.095
        });
      });
    },

    /** 20. 빨간 파워 모드(RED OVERDRIVE) 돌입 사이렌 */
    playPowerStart: function () {
      playTone({
        type: 'sawtooth',
        startFreq: 320,
        endFreq: 960,
        duration: 0.18,
        gain: 0.095
      });
      playTone({
        type: 'square',
        startFreq: 480,
        endFreq: 1280,
        duration: 0.2,
        delay: 0.1,
        gain: 0.07
      });
    },

    /** 21. 파워 모드 가드 포식 — 콤보(1, 2, 3...)가 오를수록 음정이 높아지는 짜릿한 아케이드음 */
    playPowerEat: function (combo) {
      var mult = Math.pow(1.16, Math.min(5, Math.max(0, (combo || 1) - 1)));
      playTone({
        type: 'square',
        startFreq: 420 * mult,
        endFreq: 920 * mult,
        duration: 0.11,
        gain: 0.09
      });
      playTone({
        type: 'triangle',
        startFreq: 780 * mult,
        endFreq: 1480 * mult,
        duration: 0.16,
        delay: 0.07,
        gain: 0.11
      });
    },

    /** 22. 위층 공간이동(워프) 텔레포트 스윕음 */
    playWarpJump: function () {
      playTone({
        type: 'sine',
        startFreq: 260,
        endFreq: 1680,
        duration: 0.34,
        gain: 0.11
      });
      playTone({
        type: 'triangle',
        startFreq: 520,
        endFreq: 2093,
        duration: 0.28,
        delay: 0.08,
        gain: 0.085
      });
    },

    /** 23. 새 층 도달 체크포인트 상승 차임 */
    playFloorUp: function () {
      playTone({ type: 'sine', startFreq: 523.25, endFreq: 659.25, duration: 0.12, gain: 0.075 });
      playTone({ type: 'triangle', startFreq: 659.25, endFreq: 987.77, duration: 0.18, delay: 0.07, gain: 0.085 });
    },

    /** 24. 2~4층 울펜슈타인 3D 특수 모드 발동 사이버 바이저 전개음 */
    playWolfModeActivate: function () {
      playTone({
        type: 'sawtooth',
        startFreq: 180,
        endFreq: 720,
        duration: 0.22,
        gain: 0.11
      });
      playTone({
        type: 'square',
        startFreq: 880,
        endFreq: 440,
        duration: 0.12,
        delay: 0.12,
        gain: 0.07
      });
      playTone({
        type: 'triangle',
        startFreq: 660,
        endFreq: 1320,
        duration: 0.22,
        delay: 0.2,
        gain: 0.1
      });
    },

    /** 25. 울펜 3D 충전 아이템 박스('W') 획득 에너지 리차지 아르페지오 */
    playWolfChargePickup: function () {
      var notes = [659.25, 987.77, 1318.51, 1760.0];
      notes.forEach(function (f, i) {
        playTone({
          type: 'triangle',
          startFreq: f,
          endFreq: f * 1.04,
          duration: 0.13,
          delay: i * 0.045,
          gain: 0.095
        });
      });
    }
  };

  global.GameAudio = GameAudio;
})(window);
