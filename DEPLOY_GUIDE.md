# `game.dongwoojoe.com` 정적 호스팅 배포 및 도메인 연결 가이드

**JOE'S GAME ZONE (`dongwoojoe-game-zone`)** 는 별도의 빌드 도구(Webpack/Vite), 백엔드 서버, DB API 키가 전혀 없는 **순수 정적 웹(HTML5 / CSS3 / Vanilla JS + Three.js ES Module + Web Audio API)** 프로젝트입니다.  
따라서 GitHub 저장소를 **Cloudflare Pages**(기본 권장) 또는 **GitHub Pages**에 연결하면 루트(`/`) 그대로 100% 동일하게 배포됩니다.

---

## 1. 사전 준비 (GitHub 저장소)

- **연결 대상 저장소:** `https://github.com/anipops/dongwoojoe-game-zone`
- **배포 브랜치:** `main`
- **배포 루트 폴더:** `/` (프로젝트 최상위)

---

## 2. 방법 A: Cloudflare Pages 배포 (기본 권장)

Cloudflare Pages는 글로벌 CDN, 무료 무제한 대역폭, 자동 HTTPS 인증서 발급, `git push` 시 자동 재배포를 제공합니다.

### 2-1. Cloudflare Pages 프로젝트 생성
1. [Cloudflare 대시보드](https://dash.cloudflare.com/)에 로그인합니다.
2. 왼쪽 메뉴에서 **Workers & Pages** → **Create** → **Pages** 탭 → **Import an existing Git repository**를 클릭합니다.
3. GitHub 계정을 연동하고 **`anipops/dongwoojoe-game-zone`** 저장소를 선택합니다.
4. 빌드 설정(Build settings)을 다음과 같이 입력합니다:
   - **Project name:** `dongwoojoe-game-zone` *(예시; `<project>.pages.dev` 주소 생성)*
   - **Production branch:** `main`
   - **Framework preset:** `None`
   - **Build command:** *(비워둠 — 빌드 불필요)*
   - **Build output directory:** `/` *(또는 비워두면 루트 배포)*
5. **Save and Deploy**를 클릭하면 약 30초 내로 `https://dongwoojoe-game-zone.pages.dev` 형태로 첫 배포가 완료됩니다.

### 2-2. 커스텀 도메인(`game.dongwoojoe.com`) 연결
1. 생성된 Cloudflare Pages 프로젝트에서 **Custom domains** 탭으로 이동해 **Set up a custom domain**을 클릭합니다.
2. 도메인 입력란에 **`game.dongwoojoe.com`** 을 입력하고 **Continue**를 누릅니다.
3. DNS 설정:
   - **`dongwoojoe.com` DNS가 이미 Cloudflare에 있는 경우:** Cloudflare가 자동으로 아래 CNAME 레코드를 추가하고 SSL/TLS 인증서를 발급합니다.
   - **외부 DNS(가비아, 후이즈, Route53, Cloudflare 다른 계정 등)를 쓰는 경우:** DNS 관리 화면에서 다음 CNAME 레코드를 직접 추가하세요.
     - **Type:** `CNAME`
     - **Name / Host:** `game`
     - **Target / Value:** `dongwoojoe-game-zone.pages.dev` *(Cloudflare Pages가 안내한 실제 `.pages.dev` 주소)*
     - **TTL:** Auto (또는 가장 짧은 값)
4. DNS 전파(보통 1~5분) 후 상태가 **Active**로 바뀌면 `https://game.dongwoojoe.com`으로 HTTPS 접속이 가능해집니다.

---

## 3. 방법 B: GitHub Pages 배포 (대안)

1. GitHub 저장소 `https://github.com/anipops/dongwoojoe-game-zone` → **Settings** → **Pages** 메뉴로 이동합니다.
2. **Build and deployment** 설정:
   - **Source:** `Deploy from a branch`
   - **Branch:** `main` / `/ (root)` 선택 후 **Save**
3. **Custom domain** 입력란에 `game.dongwoojoe.com`을 입력하고 **Save**합니다.
4. 도메인 DNS 관리 화면에서 CNAME 레코드를 추가합니다:
   - **Type:** `CNAME`
   - **Name / Host:** `game`
   - **Target / Value:** `anipops.github.io`
5. DNS 확인이 완료되면 GitHub Pages 설정에서 **Enforce HTTPS** 체크박스를 활성화합니다.

---

## 4. Windows PC 동기화 및 로컬 테스트/업데이트 방법

### 4-1. 내 PC로 저장소 클론하기
원격 환경에서 구축한 최신 코드를 Windows PC(예: `C:\Users\USER\.gemini\antigravity\scratch\dongwoojoe-game-zone`)로 가져오려면 터미널에서 아래 명령을 실행하세요:

```bash
git clone https://github.com/anipops/dongwoojoe-game-zone.git
cd dongwoojoe-game-zone
```

이미 로컬 폴더가 있다면 별도 폴더로 클론하거나 원격을 연결해 동기화합니다.

### 4-2. 로컬에서 3D 게임(ES Module) 테스트 실행
`index.html` 로비는 `file://`로도 열 수 있지만, `games/lode-runner/index.html`은 `<script type="module">`과 Import Map을 사용하므로 로컬 HTTP 서버로 여는 것이 안전합니다:

```bash
# Python 3가 있는 경우
python -m http.server 8000

# 또는 Node.js가 있는 경우
npx serve .
```

이후 브라우저에서 `http://localhost:8000` 으로 접속해 테스트합니다.

### 4-3. 수정 후 사이트 자동 업데이트
코드를 수정한 뒤 GitHub에 푸시하면 Cloudflare Pages / GitHub Pages가 자동으로 최신 버전을 반영합니다:

```bash
git add .
git commit -m "feat: update game content"
git push origin main
```

---

## 5. 향후 2호·3호 새 게임 추가 방법

1. `games/<new-game-id>/` 폴더를 만들고 `index.html`, `style.css`, `game.js`를 작성합니다. (공용 스타일/저장은 `../../shared/storage.js`, `../../shared/audio.js` 재사용 가능)
2. 루트의 `games.json` (및 `file://` 폴백용 `index.html` 내부 `FALLBACK_DATA`)에 새 게임 항목을 추가합니다.
3. `git push origin main` 하면 메인 로비에 카드와 진행도 저장이 자동으로 반영됩니다.

---

## 6. 배포 후 최종 확인 체크리스트

- [ ] `https://game.dongwoojoe.com` 접속 시 자물쇠(HTTPS) 정상 표시
- [ ] 메인 로비에서 검색·카테고리 필터·사운드 ON/OFF·소개/조작법 모달 동작 확인
- [ ] `Lode Runner 3D: Neon Vault` 실행 시 3D 볼트 렌더링, 조명/그림자, 2.5D↔3D 카메라 전환(`V`) 확인
- [ ] PC 키보드(`WASD`/방향키, `Z`/`X`/`Q`/`E` 땅 파기, `P`/`R`) 및 가드(Guard) 함정·머리 위 통과·리스폰 동작 확인
- [ ] 1~150 스테이지 선택기(5개 챕터 탭, 자유 연습 모드)에서 여러 구간(예: 1, 35, 72, 108, 150) 로드 및 테마 전환 확인
- [ ] 스마트폰(세로/가로 모드)에서 터치 게임패드(D-Pad + DIG L / DIG R) 멀티터치 조작 확인
- [ ] 스테이지 클리어 후 로비로 돌아왔을 때 최고 점수와 `X / 150단계` 진행률 유지 확인
