/**
 * shared/storage.js
 * ============================================================================
 * JOE'S GAME ZONE (game.dongwoojoe.com) 로컬 기록 및 설정 저장 모듈
 * ----------------------------------------------------------------------------
 * - 개인정보 수집 없이 브라우저 내부(localStorage)에 게임별 최고 점수,
 *   150단계 클리어 진행률, 스테이지별 최고 점수, 사운드·카메라 설정을 저장합니다.
 * - file:// 프로토콜로 직접 열어도 CORS 오류 없이 동작하도록 ES Module이 아닌
 *   전역 IIFE(즉시 실행 함수) 패턴으로 작성되어 `window.GameStorage`를 제공합니다.
 * - 시크릿 모드나 스토리지 차단 환경에서도 오류가 나지 않도록 메모리 폴백을 지원합니다.
 * ============================================================================
 */
(function (global) {
  'use strict';

  /** 로컬 스토리지에 데이터를 저장할 고유 키 (버전 관리 포함) */
  var STORAGE_KEY = 'dongwoojoe_game_zone_v1';

  /** localStorage 접근 실패 시 사용할 메모리 내 임시 저장소 폴백 */
  var memoryFallbackState = null;

  /**
   * 기본 상태 객체 생성기
   * - 새로운 사용자이거나 저장 데이터가 손상된 경우 초기 구조로 복구합니다.
   */
  function createDefaultState() {
    return {
      settings: {
        soundEnabled: true,
        bgmEnabled: true,
        cameraMode: '2.5d', // '2.5d' (정면 시점) | '3d' (입체 추적 시점)
        practiceMode: true // 자유 연습 모드(1~150단계 전체 선택 가능 여부)
      },
      games: {
        'lode-runner': {
          highScore: 0,
          clearedStages: [],
          lastStage: 1,
          bestStageScores: {},
          updatedAt: null
        }
      }
    };
  }

  /**
   * 안전한 상태 정규화(Sanitize)
   * - 저장된 JSON에 누락된 필드나 비정상 타입이 있어도 안전하게 보정합니다.
   */
  function normalizeState(raw) {
    var base = createDefaultState();
    if (!raw || typeof raw !== 'object') {
      return base;
    }

    if (raw.settings && typeof raw.settings === 'object') {
      if (typeof raw.settings.soundEnabled === 'boolean') {
        base.settings.soundEnabled = raw.settings.soundEnabled;
      }
      if (typeof raw.settings.bgmEnabled === 'boolean') {
        base.settings.bgmEnabled = raw.settings.bgmEnabled;
      }
      if (raw.settings.cameraMode === '2.5d' || raw.settings.cameraMode === '3d') {
        base.settings.cameraMode = raw.settings.cameraMode;
      }
      if (typeof raw.settings.practiceMode === 'boolean') {
        base.settings.practiceMode = raw.settings.practiceMode;
      }
    }

    if (raw.games && typeof raw.games === 'object') {
      Object.keys(raw.games).forEach(function (gameId) {
        var entry = raw.games[gameId];
        if (!entry || typeof entry !== 'object') return;

        var cleared = Array.isArray(entry.clearedStages)
          ? entry.clearedStages
              .map(function (n) { return parseInt(n, 10); })
              .filter(function (n, idx, arr) {
                return Number.isInteger(n) && n >= 1 && n <= 999 && arr.indexOf(n) === idx;
              })
              .sort(function (a, b) { return a - b; })
          : [];

        var bestStageScores = {};
        if (entry.bestStageScores && typeof entry.bestStageScores === 'object') {
          Object.keys(entry.bestStageScores).forEach(function (stageKey) {
            var val = Number(entry.bestStageScores[stageKey]);
            if (Number.isFinite(val) && val >= 0) {
              bestStageScores[String(stageKey)] = Math.floor(val);
            }
          });
        }

        var highScore = Number(entry.highScore);
        var lastStage = parseInt(entry.lastStage, 10);

        base.games[gameId] = {
          highScore: Number.isFinite(highScore) && highScore >= 0 ? Math.floor(highScore) : 0,
          clearedStages: cleared,
          lastStage: Number.isInteger(lastStage) && lastStage >= 1 ? lastStage : 1,
          bestStageScores: bestStageScores,
          updatedAt: typeof entry.updatedAt === 'string' ? entry.updatedAt : null
        };
      });
    }

    return base;
  }

  /**
   * 현재 저장 상태 읽어오기
   */
  function loadState() {
    try {
      if (global.localStorage) {
        var serialized = global.localStorage.getItem(STORAGE_KEY);
        if (serialized) {
          return normalizeState(JSON.parse(serialized));
        }
      }
    } catch (_err) {
      // localStorage 비활성화 또는 JSON 파싱 오류 시 메모리 폴백 사용
    }

    if (memoryFallbackState) {
      return normalizeState(memoryFallbackState);
    }
    return createDefaultState();
  }

  /**
   * 상태 저장하기 (localStorage 우선, 실패 시 메모리 폴백)
   */
  function saveState(state) {
    var normalized = normalizeState(state);
    memoryFallbackState = normalized;
    try {
      if (global.localStorage) {
        global.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
      }
    } catch (_err) {
      // 용량 초과 또는 보안 정책으로 localStorage 저장이 막혀도 게임은 계속 동작
    }
    return normalized;
  }

  /**
   * 특정 게임 엔트리 보장 helper
   */
  function ensureGameEntry(state, gameId) {
    if (!state.games[gameId]) {
      state.games[gameId] = {
        highScore: 0,
        clearedStages: [],
        lastStage: 1,
        bestStageScores: {},
        updatedAt: null
      };
    }
    return state.games[gameId];
  }

  /**
   * 외부에 공개할 GameStorage API 객체
   */
  var GameStorage = {
    /** 사운드 활성화 여부 조회 */
    getSoundEnabled: function () {
      return loadState().settings.soundEnabled;
    },

    /** 사운드 활성화 여부 저장 */
    setSoundEnabled: function (enabled) {
      var state = loadState();
      state.settings.soundEnabled = Boolean(enabled);
      saveState(state);
      return state.settings.soundEnabled;
    },

    /** 배경음악(BGM) 활성화 여부 조회 */
    getBgmEnabled: function () {
      return loadState().settings.bgmEnabled;
    },

    /** 배경음악(BGM) 활성화 여부 저장 */
    setBgmEnabled: function (enabled) {
      var state = loadState();
      state.settings.bgmEnabled = Boolean(enabled);
      saveState(state);
      return state.settings.bgmEnabled;
    },

    /** 카메라 모드 조회 ('2.5d' | '3d') */
    getCameraMode: function () {
      return loadState().settings.cameraMode;
    },

    /** 카메라 모드 저장 */
    setCameraMode: function (mode) {
      var state = loadState();
      state.settings.cameraMode = mode === '3d' ? '3d' : '2.5d';
      saveState(state);
      return state.settings.cameraMode;
    },

    /** 자유 연습 모드 조회 (true면 1~150단계 즉시 선택 가능) */
    getPracticeMode: function () {
      return loadState().settings.practiceMode;
    },

    /** 자유 연습 모드 설정 저장 */
    setPracticeMode: function (enabled) {
      var state = loadState();
      state.settings.practiceMode = Boolean(enabled);
      saveState(state);
      return state.settings.practiceMode;
    },

    /**
     * 특정 게임의 진행도 요약 조회
     * @param {string} gameId - 게임 식별자 (예: 'lode-runner')
     * @param {number} [totalStages=150] - 전체 스테이지 수
     */
    getGameProgress: function (gameId, totalStages) {
      var total = Number.isInteger(totalStages) && totalStages > 0 ? totalStages : 150;
      var state = loadState();
      var entry = state.games[gameId] || {
        highScore: 0,
        clearedStages: [],
        lastStage: 1,
        bestStageScores: {},
        updatedAt: null
      };

      var clearedCount = entry.clearedStages.length;
      var progressPercent = Math.min(100, Math.round((clearedCount / total) * 100));

      return {
        highScore: entry.highScore,
        clearedStages: entry.clearedStages.slice(),
        clearedCount: clearedCount,
        totalStages: total,
        progressPercent: progressPercent,
        lastStage: entry.lastStage,
        bestStageScores: Object.assign({}, entry.bestStageScores),
        updatedAt: entry.updatedAt
      };
    },

    /**
     * 스테이지 클리어 기록 저장
     * - 중복 없는 클리어 스테이지 목록 갱신
     * - 스테이지별 최고 점수 및 전체 최고 점수 갱신
     * - 다음 플레이를 위해 lastStage를 다음 스테이지로 전진
     */
    recordStageClear: function (gameId, stageNumber, score, totalStages) {
      var total = Number.isInteger(totalStages) && totalStages > 0 ? totalStages : 150;
      var stage = Math.max(1, parseInt(stageNumber, 10) || 1);
      var safeScore = Math.max(0, Math.floor(Number(score) || 0));

      var state = loadState();
      var entry = ensureGameEntry(state, gameId);

      if (entry.clearedStages.indexOf(stage) === -1) {
        entry.clearedStages.push(stage);
        entry.clearedStages.sort(function (a, b) { return a - b; });
      }

      var stageKey = String(stage);
      var prevBest = entry.bestStageScores[stageKey] || 0;
      if (safeScore > prevBest) {
        entry.bestStageScores[stageKey] = safeScore;
      }

      if (safeScore > entry.highScore) {
        entry.highScore = safeScore;
      }

      entry.lastStage = Math.min(total, stage + 1);
      entry.updatedAt = new Date().toISOString();

      saveState(state);
      return this.getGameProgress(gameId, total);
    },

    /**
     * 최고 점수만 단독 갱신 (플레이 도중 또는 실패 시점에도 최고 점수 보존)
     */
    updateHighScore: function (gameId, score) {
      var safeScore = Math.max(0, Math.floor(Number(score) || 0));
      var state = loadState();
      var entry = ensureGameEntry(state, gameId);

      if (safeScore > entry.highScore) {
        entry.highScore = safeScore;
        entry.updatedAt = new Date().toISOString();
        saveState(state);
      }
      return entry.highScore;
    },

    /** 마지막으로 선택한 스테이지 저장 */
    setLastStage: function (gameId, stageNumber) {
      var stage = Math.max(1, parseInt(stageNumber, 10) || 1);
      var state = loadState();
      var entry = ensureGameEntry(state, gameId);
      entry.lastStage = stage;
      entry.updatedAt = new Date().toISOString();
      saveState(state);
      return entry.lastStage;
    },

    /**
     * 로비 상단 통계 배지용 전체 게임 요약 정보 계산
     * @param {Array} gamesList - games.json의 게임 목록 배열
     */
    getSummaryStats: function (gamesList) {
      var state = loadState();
      var list = Array.isArray(gamesList) ? gamesList : [];
      var playableCount = 0;
      var totalClearedStages = 0;
      var topHighScore = 0;

      list.forEach(function (game) {
        if (game.status === 'playable') {
          playableCount += 1;
        }
        var entry = state.games[game.id];
        if (entry) {
          totalClearedStages += entry.clearedStages.length;
          if (entry.highScore > topHighScore) {
            topHighScore = entry.highScore;
          }
        }
      });

      return {
        totalGames: list.length,
        playableGames: playableCount,
        totalClearedStages: totalClearedStages,
        topHighScore: topHighScore
      };
    },

    /** 특정 게임 기록 초기화 */
    resetGameProgress: function (gameId) {
      var state = loadState();
      state.games[gameId] = {
        highScore: 0,
        clearedStages: [],
        lastStage: 1,
        bestStageScores: {},
        updatedAt: new Date().toISOString()
      };
      saveState(state);
      return this.getGameProgress(gameId);
    }
  };

  global.GameStorage = GameStorage;
})(window);
