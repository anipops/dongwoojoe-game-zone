# JOE'S GAME ZONE (`game.dongwoojoe.com`)

PC와 스마트폰 브라우저에서 설치 없이 바로 즐길 수 있는 **모던 네온 3D 아케이드 웹 게임 허브**입니다.

## 주요 구성

### 1. Game Zone 메인 로비 허브
- `index.html` — 네온 다크 글래스모피즘 로비, 실시간 검색·카테고리 필터, 네이티브 `<dialog>` 소개/조작법 모달, `dongwoojoe.com` 메인 링크
- `games.json` — 게임 카탈로그 메타데이터 (`games/` 아래 새 게임 추가 시 자동 카드 연동)
- `shared/hub.css` — 공용 디자인 토큰, 터치 기기 44px 타깃, `safe-area-inset` 반응형 레이아웃
- `shared/storage.js` — `localStorage` 기반 게임별 최고 점수 및 150단계 클리어 진행도 로컬 저장
- `shared/audio.js` — 외부 음원 파일 없이 Web Audio API로 신스 효과음을 실시간 합성

### 2. 1호 게임: Lode Runner 3D: Neon Vault (`games/lode-runner/`)
- **Three.js (WebGL) 2.5D ↔ 3D 시네마틱 그래픽:** 입체 벽돌, 티타늄 블록, 메탈 사다리, 네온 에너지 로프, 회전 3D 금괴, 레이저 굴착 빔 & 파편 파티클
- **적(Guard) AI & 클래식 함정 물리:** 역방향 BFS 추적 AI, 구멍 포획 & 금괴 드롭, 가드 머리 위 통과, 벽돌 재생 압사(+150점) 후 상단 리스폰
- **총 150단계 하이브리드 스테이지 & 5개 챕터 테마:**
  - Stage 1~15: 수작업 시그니처 스테이지
  - Stage 16~150: 시드(Seed) 기반 결정론적 생성 + 내장 BFS 자동 클리어 검증기
  - 30단계마다 테마 전환: 사이버 시안 → 솔라 앰버 → 에메랄드 랩 → 네온 바이올렛 → 크림슨 코어
- **PC & 모바일 듀얼 컨트롤:**
  - PC: 방향키 / `WASD` 이동, `Z`/`Q` 좌 파기, `X`/`E` 우 파기, `V` 시점 전환, `P` 일시정지, `R` 재시작
  - 모바일: 세로/가로 반응형 멀티터치 D-Pad + `DIG L` / `DIG R` 버튼

## 로컬 실행 방법

ES Module(`type="module"`) 로드를 위해 간단한 정적 서버로 실행하세요:

```bash
python3 -m http.server 8000
```

자세한 호스팅 배포 및 `game.dongwoojoe.com` 도메인 연결 방법은 [DEPLOY_GUIDE.md](./DEPLOY_GUIDE.md)를 참고하세요.
