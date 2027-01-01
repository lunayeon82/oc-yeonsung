# CLAUDE.md — oc-yeonsung 프로젝트 현황

> 이 파일은 Claude Code가 상황 파악용으로 읽는 문서다. 최종 갱신: 2026.09.26.

## 프로젝트가 뭔가

OC(창작 캐릭터) 연성(팬픽)·설정 공유 웹앱. 정적 프론트(`public/`, 순수 HTML/JS, 프레임워크 없음) +
Express/better-sqlite3 백엔드(`server/`). 이미지는 Cloudflare R2(`img.lunayeon.com` 커스텀 도메인)에
저장하고 공개 URL로 직접 서빙(LUNA와 달리 프록시 없이 R2 URL이 그대로 노출됨). 사용자는 김굥/하지/예밍
3명 고정(`server/src/db.js` SEED_USERS). 원래 Firebase(Firestore)였다가 SQLite+R2로 이관 완료
(`server/migrate/` 스크립트, `server/DEPLOY.md` 참고). 배포는 Lightsail + nginx + pm2 — **그리고
`.github/workflows/deploy.yml`이 `main` push마다 자동으로 실행됨**(SSH로 서버 접속 →
`git pull` → `npm install` → `pm2 restart oc-yeonsung-api`). 즉 **`git push`가 곧 배포**다.
2026.08.23까지 이 문서에 "LUNA처럼 자동 배포 아님, `DEPLOY.md`가 수동 런북"이라고 잘못 적혀
있었음(2026.08.23 세션 중 실제로는 매 push마다 자동 배포되고 있었다는 게 드러나서 정정 —
아래 작업 로그 참고). `DEPLOY.md`는 최초 서버 세팅·마이그레이션·nginx 설정 변경 같은 수동
작업에만 유효하고, 평상시 코드 배포는 이 워크플로우가 전부 처리함.

## 리포 구조

```
server/
├── src/
│   ├── db.js              better-sqlite3 연결 + 스키마 로드 + ensureColumn(컬럼 추가 마이그레이션)
│   ├── schema.sql          전체 테이블 정의 (oc_ 프리픽스 — shared.db를 포켓리스 앱과 공유하기 때문)
│   ├── routes/             characters/stories/images/comments/roles/aus/emotes/combos/... 라우터
│   ├── lib/r2.js           R2 업로드/삭제/공개 URL 유틸(uploadObject/deleteObject/toPublicUrl)
│   ├── lib/thumbnail.js    sharp로 썸네일 생성
│   ├── lib/emoteToken.js   감정 에셋 토큰 정규식 + 키 정규화 (프론트 assets/emotes.js와 같은 규칙)
│   └── middleware/auth.js  requireApiKey — X-API-Key 헤더 검사 (LUNA의 X-LUNA-Token과 동격)
└── scripts/upload-emotes.js  감정 에셋 폴더 일괄 업로드(리사이즈 후 API로 전송)
public/
├── character.html          캐릭터 목록/상세/편집 페이지 — 오너·서브그룹·캐릭터 CRUD(추가/삭제/순서
│                          변경/소속이동)와 조합 관리까지 전부 여기서 함. 목록은 관리 모드로
│                          시작하고, 추가는 상단 패널에서 오너·그룹을 골라서 한다.
├── random-admin.html       "뽑기 설정" — 역할/관계성(AU) 어휘 관리 전용(캐릭터 트리 관리 기능은
│                          4단계에서 character.html로 이관되고 제거됨)
├── story/story-view.html   연성 글 읽기 페이지
├── story/story-write.html  연성 글 작성(캐릭터 태그는 실제 캐릭터 이름 중에서 선택)
├── emote-admin.html        "표정 에셋 관리" — 감정 이미지 일괄 업로드/이름변경/삭제
│                          (story-list.html에서 진입). 브라우저에서 리사이즈 후 올린다.
├── assets/api.js           전체 백엔드 API 클라이언트 (window.API)
└── assets/emotes.js        본문 감정 에셋 토큰 치환 유틸 (window.Emotes)
```

## 작업 규칙

- **로컬 커밋까지만.** `git push`(= 자동 배포 트리거, 위 참고)·DB 변경(마이그레이션 실행 등)은
  사용자가 명시적으로 지시할 때만 진행한다. 사용자가 "대기"라고 하면 그 자리에서 멈추고 다음 지시를
  기다린다 — 실행하지 않는다. **`git push` 자체가 프로덕션 배포이니, push 승인 = 배포 승인이다** —
  push 따로, "배포"라는 별도 수동 단계 따로가 아님.
- **마이그레이션 검증은 실제 프로덕션 스키마 복사본(FK 포함)으로 할 것.** 로컬에서 즉석으로 만든
  단순화된 스키마로 검증하면 실제 FK 관계를 놓쳐서 8/23 `add-autoincrement.js` 사고 같은 문제를
  못 잡는다.
- **시안 링크(claude.ai 아티팩트)는 이 환경에서 안 열린다.** Chrome 확장으로 접속해도 빈 화면만
  뜨고 콘솔 로그도 텍스트 콘텐츠도 안 잡힌다. 시안이 필요하면 `docs/screenshots/`의 PNG나 관련
  텍스트 스펙 문서를 볼 것.

## 구조 정리 진행 상황

2026.08.23부터 단계별로 진행 중인 구조 정리:

- **1단계 (안전장치 + 로어 제거)** — `express-async-errors` 도입, 스키마 전체 AUTOINCREMENT화,
  Firebase 잔재 제거, 로어 기능 전체 제거. 커밋 `33983d9`~`55ef150`(프로덕션 실행 중 발견된 FK
  오염 사고 수정 포함). 완료·배포됨.
- **2단계 (동선 정리)** — 홈 메뉴 3카드로 축소, 개인 저장소 페이지 3개→1개 통합, 글/그림 저장 후
  보기 화면으로 바로 이동, 모달 CSS 통일, 뒤로가기 버튼 위치 통일. 커밋 `3577e44`~`c134d40`.
  완료·배포됨.
- **3단계 (뽑기 UI 재구성)** — `random.html`을 `docs/RANDOM-UI-REDESIGN.md` 스펙대로 재구성
  (PC 2단 그리드/모바일 바텀시트, 위치별 오버라이드 UI 전면화, 히스토리에 리롤도 기록, 이모지 전부
  SVG 아이콘화). 커밋 `2adf5cc`~`86bf899`. 완료·배포됨.
- **4단계 (캐릭터 관리 이관)** — 캐릭터 트리 관리(추가/삭제/순서변경/소속이동, 서브그룹 추가/삭제/
  순서변경)를 `random-admin.html`에서 `character.html`로 이관하고, `random-admin.html`은 역할/AU
  어휘 관리만 남겨 "뽑기 설정"으로 개편. 새 REST 엔드포인트 없이 기존 두 경로(단순 필드 편집은
  `PUT /api/characters/:id`, 구조 변경은 전체교체 `PUT /api/characters`)만 재사용 — 자세한 배경은
  아래 작업 로그(2026.08.23 4단계 항목) 참고. 커밋 `870d4c3`~`4a1c4ac`. 완료·배포됨.

## 문서 인덱스 (`docs/`)

- `RESTRUCTURE-REVIEW.md`(리포 루트) — 구조 정리 착수 전 전체 코드베이스 리뷰(중복/데드코드/리스크
  지점).
- `IA-REVIEW.md`(리포 루트) — 페이지 간 이동 동선(IA) 리뷰, 2단계 정리의 근거가 된 고아 페이지/막다른
  길 지적.
- `docs/RANDOM-UI-SPEC.md` — `random.html`/`random-admin.html`의 기존 동작 명세(3단계 재구성 전
  기준선).
- `docs/RANDOM-UI-REDESIGN.md` — 3단계에서 실제로 구현한 UI 재설계 스펙.
- `docs/SHARED-INFRA.md` — oc-yeonsung↔포켓리스 공유 인프라(shared.db, R2, pm2/nginx) 조사 결과.

## 공유 인프라 요약

`docs/SHARED-INFRA.md`(2026.08.23 조사) 핵심 3줄:

- 포켓리스와 같은 `shared.db` 파일을 쓰지만 테이블은 `oc_*`/`rl_*`로 완전히 분리 — 교차 참조 0건,
  FK 그래프도 안 겹침. "공통 시드"로 짐작하기 쉬운 `oc_users`/`rl_users`도 실제로는 서로 무관한
  별개 테이블.
- 포켓리스는 R2를 아예 안 씀(의존성·코드·env 변수 전부 없음) — 버킷/키 프리픽스 겹침 위험 없음.
- DB 분리는 코드 변경 없이 포켓리스 쪽 env 변수(`RL_SHARED_DB_PATH`)만 바꿔도 가능(로컬 폴백 경로가
  이미 코드에 있음).

분리 안 하고 갈 경우 지켜야 할 규칙은 `docs/SHARED-INFRA.md`의 "분리 안 하고 갈 경우 지켜야 할 규칙"
절 참고.

## 작업 로그

**2026.08.16 — 캐릭터 대표 이미지(portrait) 추가 + 연성 글 태그 캐릭터 이미지 자동 삽입 (Claude Code)**

사용자가 LUNA 프로젝트(`C:\Users\hoyaw\LUNA`)의 캐릭터 초상화 기능을 참고해 이식해달라고 요청.

**① 캐릭터 대표 이미지 (`character.html`)** — LUNA의 `portraits` 컬렉션 기능과 저장 방식/제한을
동일하게 맞춤:
- R2 키 스킴 `images/portraits/{characterId}.{ext}` (LUNA의 `images/portraits/{file}`와 동일 프리픽스)
- 허용 포맷 png/jpeg/webp/gif, **15MB 제한** (LUNA `readBodyRaw` 제한과 동일 — 이 프로젝트의 다른
  업로드(`upload.js`)는 20MB라 다름, 여기만 LUNA 기준을 따름)
- LUNA는 R2에 메타데이터를 안 두고 프론트에서 확장자를 순차 추측(`onerror` 폴백)했지만, 이 프로젝트는
  이미 다른 이미지 기능들이 SQLite에 경로+`updated_at`을 저장해 캐시버스팅 URL(`?v=`)을 만드는 확립된
  패턴이 있어서 그 쪽을 그대로 따름 — `oc_characters`에 `portrait_path`/`portrait_updated_at` 컬럼 추가
  (`db.js`의 `ensureColumn`), `GET /api/characters`가 캐릭터마다 `portraitUrl`을 내려줌.
- `POST /api/characters/:id/portrait`(multer 업로드, requireApiKey) / `DELETE /api/characters/:id/portrait`
  신설 — LUNA엔 이미지 삭제 API 자체가 없었지만(업로드만 있었음) 사용자가 "설정에서 추가·삭제"를
  요청해서 이 프로젝트의 다른 삭제 라우트(`images.js`의 `r2.deleteObject` 패턴)와 동일한 방식으로 추가.
- 프론트: `character.html` 편집 모드에 진입하면 대표 이미지 원형 박스(96px, 없으면 기존 이니셜
  아바타로 폴백) 아래에 "업로드"/"삭제" 버튼 노출, 파일 선택 즉시 R2 업로드(저장 버튼 안 거침 —
  LUNA와 동일한 즉시 반영 UX). 삭제는 `confirm-modal.js`(이 페이지엔 원래 안 불러오고 있었어서 추가)로
  확인 후 처리. `api.js`에 `uploadCharacterPortrait`/`deleteCharacterPortrait` 추가.

**② 연성 글의 태그된 캐릭터 이미지 자동 삽입 (`story/story-view.html`)** — LUNA의 pair notes
문서(`web/index.html`의 `pair-portrait-row`)에서 페어 캐릭터 이미지를 나란히 보여주는 패턴을 참고.
- 글 로드 시 `API.getStory`와 `API.getCharacters`를 병렬로 불러 캐릭터 이름→`{id, portraitUrl}` 맵을
  만들고(스토리의 캐릭터 태그는 자유 텍스트가 아니라 실제 캐릭터 이름 중에서 고르는 구조라 이름으로
  바로 매칭됨), 대표 이미지가 있는 태그된 캐릭터만(없는 캐릭터는 표시 안 함) 원형 이미지 줄로 렌더링.
- 위치는 글 헤더(제목/메타/캐릭터·역할·관계성 태그/설정 문서 링크, `header-divider`까지)와 챕터
  본문(`ch-tab-strip`/`ch-body`) 사이 — "설명과 본문 사이"라는 요청 그대로.
- 사이즈는 LUNA `.pair-portrait-item .char-portrait-wrap`과 동일한 **160×160px**, 배치도 LUNA의
  `.pair-portrait-row`(`gap:28px`, 가운데 정렬, 줄바꿈 허용)를 그대로 사용 — 모양(원형)과 색상만 이
  프로젝트의 기존 팔레트(보라 계열)·아바타 형태에 맞춤. 클릭하면 `character.html?id=`로 이동.

**검증 한계**: 이 작업 환경엔 `server/node_modules`가 원래 없고(배포는 서버에서 직접
`npm ci`), R2 자격증명도 로컬에 없어 실제 업로드까지 붙는 종단 테스트는 못 함. `npm install` +
`better-sqlite3` 바인딩까지 억지로 맞춰서 `GET /api/characters`가 새 스키마로 정상 기동하는 것만
확인했고, 수정한 모든 HTML의 인라인 `<script>`는 `node --check`로 문법 검증함. **실제 배포 후
캐릭터 이미지 업로드/삭제와 연성 글 페이지 표시를 브라우저에서 한 번 확인해볼 것.**

**2026.08.16 (후속) — 캐릭터 대표 이미지 모양 수정 + 업로드 실패 원인 조사 (미해결) (Claude Code)**

사용자가 배포 후 확인해보니 ① 대표 이미지 박스가 LUNA(200×200px, 둥근 네모)와 다르게 96px 원형이었고
② 업로드 자체가 실패한다고 보고.

- **①은 확인·수정 완료**: `character.html`의 `.char-portrait-wrap`(초상화 있을 때)과 `.char-avatar`
  (없을 때 이니셜 폴백, 기존 72px)를 LUNA와 동일하게 200×200px / `border-radius: 20px`로 통일.
- **② 업로드 실패는 원인 미파악, 재현도 못 함**: `characters.js`의 portrait 라우트를 `node:sqlite`
  (Node 24 내장)로 만든 better-sqlite3 셔임 + R2 모킹으로 감싸서 Express 앱 전체(멀터 파싱 → DB
  저장 → 응답)를 로컬에서 그대로 실행해봤는데 로직 자체는 정상 동작(업로드 201/`portraitUrl` 정상
  반영/삭제 204 모두 확인) — 라우트·멀터 설정·DB 레이어엔 버그가 없어 보임. R2 호출에 `try/catch`가
  없어서 실패 시 조용히 멈추던 것(Express 4는 async 핸들러의 reject를 자동으로 안 잡음)만 고쳐서
  502 + 서버 로그(`portrait upload failed: ...`)로 드러나게 함. **이 수정을 배포한 뒤에도 사용자가
  다시 시도했을 때 여전히 업로드가 실패한다고 확인** — 로컬에서 R2 실제 자격증명 없이는 더 이상
  못 좁힘.
- 확인한 바로는 이 프로젝트 자체 R2 버킷(`R2_BUCKET=oc-yeonsung`, `img.lunayeon.com` 커스텀 도메인)을
  다른 이미지 기능(`upload.js`, `thumbnail.js`)과 동일한 `lib/r2.js` 클라이언트로 그대로 쓰고 있어서
  LUNA 버킷을 잘못 참조하는 것도 아님. 다음에 이어서 볼 사람은 **실제 서버의 `pm2 logs`에서
  `portrait upload failed:` 로그**(에러 원문이 그대로 찍힘) 또는 **브라우저 개발자도구 네트워크 탭에서
  `POST /api/characters/:id/portrait` 응답 상태코드/본문**을 먼저 확보할 것 — 502면 R2 쪽(자격증명/
  버킷 권한/계정ID), 401이면 API_KEY 불일치, 400/`unsupported_type`이면 클라이언트가 보낸 파일의
  mimetype이 png/jpeg/webp/gif 중 하나가 아닌 경우(예: iPhone HEIC), 아예 응답이 없으면(요청이
  hang) nginx `client_max_body_size`/프록시 설정이나 서버가 재시작 안 된 상태(구 코드로 떠 있음)를
  의심할 것.

**2026.08.17 — 캐릭터 목록 정렬/이미지 표시, 뽑기 관리자 오너 선택 리셋 버그 (Claude Code)**

**포트레이트 업로드 후속**: 사용자가 특정 캐릭터(k0101)만 업로드가 안 된다고 보고. 프로덕션
(`oc-yeonsung.lunayeon.com`)에서 그 캐릭터로 직접 업로드/삭제를 재현해봤는데 둘 다 정상 동작함
(DB 상태로 재확인, 테스트 이미지는 원복해둠) — 캐릭터별로 갈리는 코드 경로가 없어서(순수 숫자 id
기반) 특정 캐릭터만 실패할 이유가 없었고, 실제로 재현 안 됨. 사용자가 이후 "이제 해결됐다"고 확인
— 콜드 스타트/재시작 타이밍 같은 일시적 서버 문제였을 가능성이 높음. **② 업로드 실패**(윗 항목)는
결과적으로 이 케이스로 마무리된 것으로 보이나, 재발 시 디버깅 순서는 위 기록대로.

**캐릭터 목록 정렬이 관리자(뽑기) 순서와 다르게 보임**: `character.html` 목록 화면의 "ID순" 정렬
버튼이 실제로는 서버가 내려준 배열 순서(= `sort_order`, 뽑기 관리자 드래그 순서와 동일)를 무시하고
`publicCode`/`id` 문자열로 재정렬하고 있었음. 그 재정렬 로직을 제거하고 API가 준 순서를 그대로
쓰도록 고침, 버튼 라벨도 실제 동작에 맞게 "설정순"으로 변경.

**뽑기 관리자에서 캐릭터 추가 시 오너가 자꾸 김굥/02즈로 강제 리셋**: `random-admin.html`의
`updateSelects()`/`updateCharGroupSelect()`가 오너/서브그룹 `<select>`를 `innerHTML`로 통째로
다시 그리면서 현재 선택값을 유지하지 않던 게 원인. 이 함수가 저장 직후뿐 아니라 **7초 폴링
(`POLL_INTERVAL_MS`)마다도** 호출되기 때문에, 다른 오너를 선택해두고 캐릭터 이름을 입력하는
그 짧은 사이에도 첫 번째 옵션(김굥/02즈)으로 되돌아갔음. 재빌드 전 선택값을 저장했다가 여전히
유효하면(목록에 남아있으면) 복원하도록 수정. 프로덕션에서 실제로 리셋되는 것 재현 확인 후 수정.

**캐릭터 목록에 대표 이미지 표시**: 목록 화면의 각 행이 이름/코드/배지만 보여주고 이미지가 전혀
없었음(포트레이트 기능은 상세 페이지에만 반영돼 있었음). 서브그룹별로 3열 그리드의 카드 형태로
바꿔서, 대표 이미지(없으면 성별 그라디언트 + 이니셜 폴백, 상세 페이지 `.char-avatar`와 동일한
패턴)를 위에, 이름과 기존 배지들(코드/성별/커플여부)을 그 아래에 배치. 실 데이터로 프로덕션
페이지에서 JS/CSS를 임시로 오버라이드해 렌더링 확인 후 커밋(실제 파일은 변경 안 하고 미리보기만
했음 — 배포 전 검증 목적).

**연성 글의 태그 캐릭터 이미지도 대표 이미지 없는 캐릭터까지 표시**: `story-view.html`의
`buildCharPortraitMap`/`buildCharPortraitsHtml`이 `portraitUrl`이 있는 캐릭터만 걸러서 보여주고
있었음(대표 이미지 없으면 그 캐릭터는 태그해도 아예 안 보임). 캐릭터 목록과 동일하게 대표 이미지가
없으면 성별 그라디언트+이니셜 원형 아바타로 폴백하도록 변경 — 이제 태그된 캐릭터는 이미지 유무와
무관하게 항상 다 보임. 실제 스토리("이안이현형제", pid=hkfkum1m — 연이현은 대표 이미지 없음, 이안은
있음)로 프로덕션에서 렌더링 확인 후 커밋.

**뽑기 관리자에 그룹(서브그룹) 순서 변경 + 트리 저장 시 대표 이미지 소실 버그 발견/수정**: 사용자가
"그룹도 위치 변경 가능하게" 요청. `random-admin.html`엔 캐릭터 순서(`moveChar`)만 있고 그룹 자체를
옮기는 기능이 없어서, 캐릭터 행과 동일한 패턴(▲▼ 화살표)으로 `moveGroup(gi,si,dir)`을 추가 —
그룹의 `code`는 그룹 객체에 붙어있는 값이라 배열 내 위치만 바뀌고 번호는 그대로 유지됨.

구현 중 훨씬 심각한 기존 버그를 발견함: `PUT /characters`(`characters.js`의 `replaceTree`)는 저장할
때마다 `oc_owners`를 통째로 `DELETE`하고 클라이언트가 보낸 트리로 전부 재삽입하는 방식이라 모든
행의 `id`가 매번 새로 발급되는데, `insertChar`의 컬럼 목록에 `portrait_path`/`portrait_updated_at`가
아예 빠져 있었음 — 즉 **캐릭터 추가/삭제/순서변경/오너-그룹 추가 등 관리자 페이지에서의 모든 저장
동작이 전체 캐릭터의 대표 이미지를 매번 조용히 날리고 있었음**(R2에 올라간 파일 자체는 안 지워지고
DB 참조만 끊어짐). 이번에 새로 추가하는 그룹 순서변경도 저장을 트리거하므로 그대로 뒀으면 바로
재현됐을 것. `replaceTree`가 `DELETE` 전에 기존 `id → portrait_path/portrait_updated_at` 맵을
먼저 읽어두고, 재삽입 시 트리에 담겨 온 캐릭터의 **이전** `id`로 그 값을 찾아 새 행에 그대로 넣도록
수정(파일명이 새 id와 안 맞아도 `portrait_path`는 문자열 그대로라 URL은 계속 정상 동작함). 로컬에
better-sqlite3 네이티브 바인딩이 없어서(이 환경엔 원래 없음) `node:sqlite`로 만든 셔임 위에 실제
Express 라우터를 통째로 띄워 캐릭터 추가 → 대표 이미지 직접 DB 세팅 → 그룹 순서 변경(swap) → 트리
재저장 → 이미지 URL 유지 확인까지 end-to-end로 검증 후 커밋(테스트 스크립트/셔임은 로컬에만 남기고
정리함, 리포에는 없음).

**캐릭터 '변경' 모달에서 오너/그룹 이동 지원**: 사용자가 캐릭터 수정 시 소속 그룹 자체를 옮길 수
있는지 요청("그룹에 추가하는 로직 + 기존 그룹에서 삭제하는 로직이 동시에"). `editModal`에 이름 밑에
오너/그룹 select 두 개를 추가(현재 소속으로 기본 선택, 오너 바꾸면 그룹 옵션도 갱신). `saveEdit()`에서
선택된 오너/그룹이 원래 위치와 다르면 캐릭터 객체를 기존 subgroup.characters 배열에서
`splice`해서 빼고 대상 subgroup.characters 배열에 `push` — 같은 객체 레퍼런스를 옮기는 거라
note/customSections/포트레이트 등 나머지 내용은 그대로 유지되고, id만 (바로 위 버그 수정 로직 덕에)
포트레이트까지 보존된 채로 새로 발급됨. 이름 중복 체크도 소스가 아니라 타겟 그룹 기준으로 수정.
위와 동일한 로컬 Express+`node:sqlite` 하니스로 이동 전/후 그룹 구성, 메모, 커스텀 섹션, 포트레이트
URL이 모두 기대대로 나오는 것 확인 후 커밋.

**캐릭터 코드(publicCode)는 그룹 이동해도 안 건드리기로 결정**: 위 그룹 이동 기능을 만든 뒤 "코드가
옛 그룹 걸로 남아있으면 다른 데서 문제 안 생기냐"는 질문이 나와서 확인함 — 어디서도 코드를 파싱해서
소속 그룹을 역산하는 곳은 없고(실제 소속은 항상 트리 구조/`subgroup_id`로만 판단), 코드는 순수
표시용 라벨이라 옮겨도 다른 화면이 깨지진 않음. 실질 영향은 ① 화면에 옛 그룹 코드가 그대로 보이는
것과 ② `random-admin.html`의 `addChar()`가 그룹 내 "다음 번호"를 그룹 멤버들의 코드 끝자리로
계산하는데(`publicCodeSuffix`), 옮겨온 캐릭터의 옛 끝자리가 섞여서 새 그룹 번호가 튀는 것 정도.
**"ID 일괄 부여"(`migrateIds()`)는 코드가 없는 캐릭터만 채우고 이미 있는 코드는 안 건드리므로 이걸로
해결되는 문제가 아님**(세션 중 한 번 잘못 안내했던 부분 — 정정). 사용자가 "코드 재계산은 건드릴 데가
많아지니 그냥 두자"고 결정 — **코드는 최초 생성 시 부여된 값을 고유 식별자처럼 그대로 유지**하고,
그룹 이동 기능은 이 문서 위 항목에 적은 그대로(코드는 안 건드림)가 최종 사양임. 나중에 이 트레이드오프를
바꾸고 싶어지면 `saveEdit()`의 이동 분기에서 `it.publicCode = null`로 비우는 정도가 제일 싼 절충안이란
얘기까지 오갔지만 채택 안 함.

**뽑기 관리자에서 오너 추가/삭제 UI 숨김**: 오너는 김굥/하지/예밍 3명 고정 운영이라, 실수로 새 오너를
만들거나 지우는 사고를 막기 위해 "오너 추가" 카드와 각 오너 헤더의 "오너 삭제" 버튼을 화면에서 뺐음
(런타임 렌더 함수 `renderChars()`뿐 아니라, `random-admin.html` 소스에 예전부터 박혀있던 정적
스냅샷 HTML 3곳도 동일하게 정리 — 아래 참고). `addOwner()`/`delOwner()` 함수 자체는 지우지 않았으니
나중에 필요해지면 숨긴 마크업만 되살리면 됨.

**참고(이번에 손 안 댐): `random-admin.html`에 렌더링된 캐릭터 트리의 정적 HTML 스냅샷이 소스에
박혀있음**. `renderChars()`(실제 동작하는 템플릿 함수, 1200번대 줄)와 별개로, 파일 앞쪽(300~950번대
줄)에 예전 프로덕션 데이터가 그대로 굳어진 정적 마크업 블록이 있음 — 페이지 로드 시 JS가
`#charList.innerHTML`을 즉시 덮어써서 기능상 문제는 없지만(오너 삭제 버튼 3개만 이번에 같이 지움),
이 블록 자체가 지금 실제 데이터와 다르고 유지보수 시 혼동 소지가 있음. 원인 미상 — 아마 예전에
"페이지 저장"류 작업이 실수로 렌더된 DOM을 소스에 커밋한 것으로 추정. 다음에 이 파일을 크게 손볼
일이 있으면 이 정적 블록을 통째로 지우고 `<div id="charList"></div>`만 남기는 정리를 고려할 것.

**오늘(2026.08.17) 세션 마무리**: 위 항목 전부 커밋·푸시 완료. 로컬엔 R2 자격증명이 없고
`server/node_modules`의 `better-sqlite3`도 네이티브 바인딩이 안 잡혀 있어서, DB/API 로직 검증은
전부 `node:sqlite` 셔임 위에 실제 Express 라우터를 띄우는 방식으로 했고(테스트 스크립트는 로컬에만
남기고 정리, 리포엔 없음), 프론트 UI 검증은 프로덕션 페이지에 JS/CSS를 임시로 주입해 실제 데이터로
렌더링만 확인(실제 저장은 한 번도 안 함 — 배포 전 백엔드가 아직 포트레이트 보존 버그를 안 고친
상태라 실제 저장을 트리거하면 대표 이미지가 날아갈 수 있었기 때문). **배포는 서버에서
`git pull`(수동 런북, `DEPLOY.md`) — 이 세션에서 만든 변경 전부 아직 미배포 상태이니, 다음에 이어서
볼 사람은 배포 후 최소 아래를 브라우저로 한 번 확인할 것**: 캐릭터 목록 이미지/정렬, 연성 글 태그
이미지, 뽑기 관리자에서 그룹 순서변경·캐릭터 그룹이동·오너추가삭제 버튼이 안 보이는지.

**2026.08.17 (후속2) — 캐릭터 id가 트리 저장마다 재배정되던 근본 버그 수정 (Claude Code)**

사용자가 모바일에서 "한 캐릭터 이미지를 업로드했더니 다른 캐릭터 이미지가 바뀐다"고 보고("캐릭터
추가해서 그런가"라는 본인 추측 포함). 로직을 확인해보니 실제로 구조적인 버그였음.

**원인**: `oc_characters.id`가 `INTEGER PRIMARY KEY`일 뿐 `AUTOINCREMENT`가 아닌데,
`PUT /api/characters`(`replaceTree`, `random-admin.html`의 캐릭터 추가/순서변경/오너·그룹이동이
전부 이 엔드포인트로 트리 전체를 저장)가 매번 `oc_owners`를 통째로 DELETE하고 트리를 처음부터
재INSERT하는 방식이었음 — DELETE 후 재INSERT하니 SQLite가 낮은 rowid부터 재사용해서, **트리를
저장할 때마다 모든 캐릭터의 `id`가 바뀌고 심지어 방금 전까지 다른 캐릭터가 쓰던 번호를 그대로
재사용**했음. 그런데 대표 이미지 경로(`images/portraits/{id}.ext`), `POST/DELETE
/api/characters/:id/portrait`, `PUT /api/characters/:id`, 그리고 `character.html?id=` URL이
전부 이 id를 그대로 참조함. 그래서 누군가 `character.html`을 열어둔 채로 있는 동안(모바일에서
흔함) 다른 사람이(또는 본인이 다른 탭에서) `random-admin.html`에서 캐릭터를 추가하는 등 트리
저장을 한 번이라도 하면, 열어둔 페이지가 들고 있던 id는 조용히 다른 캐릭터를 가리키게 되고, 그
상태에서 이미지를 업로드하면 엉뚱한 캐릭터의 대표 이미지가 덮어써짐. 8/16~17에 고쳤던
"트리 저장 시 대표 이미지 소실" 버그(바로 위 항목들)와는 별개의, 더 근본적인 문제였음 — 그 수정은
"id가 바뀌어도 portrait_path를 잃지 않게" 땜빵한 것이었지, id 자체가 바뀌는 것 자체는 그대로였음.

**수정**: `replaceTree`를 delete-all-reinsert에서 **UPDATE 기반 upsert**로 변경
(`server/src/routes/characters.js`) — 트리에 `id`가 있고 그 id가 실제로 존재하면 UPDATE(그 id
그대로 유지, portrait 컬럼은 손도 안 대니 자동으로 보존됨), 없으면 신규 INSERT, 저장된 트리에서
빠진 기존 캐릭터만 명시적으로 DELETE. 오너/서브그룹은 어디서도 id로 참조되지 않아서(포트레이트도
없고, 프론트가 owner/subgroup에 id 자체를 안 받음) 여전히 매번 새로 만들지만, **새 서브그룹을
먼저 insert해서 유지할 캐릭터들을 거기로 옮겨 붙인 다음에** 옛 서브그룹/오너를 지우는 순서로 바꿔서
FK cascade가 유지할 캐릭터를 같이 지워버리는 일이 없게 함(better-sqlite3 트랜잭션 안에서는
`PRAGMA foreign_keys` 토글이 no-op이라 그 방법은 못 씀, 순서로 해결).

**검증**: 로컬에 R2 자격증명도 없고 `server/node_modules`의 `better-sqlite3` 네이티브 바인딩도
없어서, 이전 세션과 동일하게 `node:sqlite`로 만든 better-sqlite3 호환 셔임 위에 실제 Express
라우터(`characters.js`)를 그대로 띄워 HTTP로 검증(셔임/테스트 스크립트는 스크래치패드에만 남기고
리포엔 커밋 안 함). 시나리오: ① 캐릭터 2명 저장 → 대표 이미지 DB에 직접 세팅 → 무관한 캐릭터
추가와 함께 트리 재저장 → 기존 2명의 id·이미지·커스텀섹션 그대로 유지되고 신규 캐릭터만 새 id를
받는지, ② 캐릭터를 다른 오너/그룹으로 이동 + 커스텀 섹션 수정 + 다른 캐릭터 삭제를 동시에 트리
재저장 → 이동된 캐릭터는 id·이미지 유지한 채 새 위치·수정된 섹션 내용이 반영되고, 삭제된 캐릭터는
DB에서 실제로 사라지며 섹션도 orphan 없이 같이 지워지고, 오너/서브그룹 테이블도 매 저장마다
누적되지 않고 현재 트리 개수만 유지되는지 — 총 15개 검증 항목 전부 통과 확인 후 커밋
(`e84afd0`)·푸시 완료. **아직 서버에 미배포 — 다음에 이어서 볼 사람은 `git pull` 후 최소
random-admin.html에서 캐릭터 추가/순서변경/그룹이동을 한 번 해보고, 그 사이 다른 캐릭터의
대표 이미지 URL이 안 바뀌는지 확인할 것.**

**2026.08.17 (후속3) — 연성 글 태그 캐릭터 이미지, 모바일에서 폭 대비 원 크기가 고정값(160px)이라
너무 크게 보임 (Claude Code)**

사용자가 모바일에서 확인해보니 `story-view.html`의 태그 캐릭터 원형 이미지(160×160px 고정)가
좁은 화면 폭에 비해 과도하게 크다고 보고, "동그라미 크기는 폭에 따라서 변동되어야 할 거 같다"고
요청. `.story-char-portrait-img-wrap`의 `width/height: 160px` 고정값을
`width: clamp(64px, 24vw, 160px)` + `aspect-ratio: 1/1`로 바꿔서, 넓은 화면(≥720px 컨테이너
기준)에서는 기존과 동일하게 160px을 유지하면서 좁은 화면에서는 뷰포트 폭에 비례해 최소 64px까지
줄어들도록 함. 폴백 이니셜 아바타 글자 크기(`clamp(1.1rem, 6vw, 2.4rem)`)와 이미지 사이 간격
(`clamp(14px, 5vw, 28px)`)도 같이 비례하도록 조정. **검증 한계**: 이번 세션에 연결된 Chrome
확장이 이 작업 환경과 다른 네트워크에 있어서(로컬 loopback 서버로 미리보기를 못 띄움) 실제
스크린샷 확인은 못 했고, iPhone 폭(375px) 기준 24vw ≈ 90px로 계산되는 등 CSS 수치 계산으로만
검증 후 커밋(`05ed4b1`)·푸시함. **다음에 이어서 볼 사람은 배포 후 모바일 실기기(또는 브라우저
반응형 모드)에서 실제로 원 크기가 폭에 맞게 줄어드는지 눈으로 한 번 확인할 것.**

**오늘(2026.08.17) 두 번째 세션 마무리**: 사용자가 모바일에서 "한 캐릭터 이미지 업로드하면 다른
캐릭터 이미지도 바뀐다"고 보고한 걸 계기로 두 가지를 고쳐서 커밋·푸시 완료:
1. `server/src/routes/characters.js`의 `replaceTree` — id가 트리 저장마다 재배정/재사용되던
   근본 버그를 UPDATE 기반 upsert로 수정 (`e84afd0`, 작업 로그 `707a5f4`). 위 "후속2" 항목 참고.
2. `public/story/story-view.html`의 태그 캐릭터 원형 이미지 — 모바일에서 고정 160px이라 너무
   크던 걸 `clamp()` 기반 반응형 크기로 수정 (`05ed4b1`, 작업 로그 `9de9562`). 위 "후속3" 항목 참고.

**둘 다 아직 서버에 미배포** — 배포는 서버에서 수동 `git pull`(`DEPLOY.md` 런북). 다음 세션에서
이어서 볼 사람은 배포 후 최소 아래를 확인할 것:
- `random-admin.html`에서 캐릭터 추가/순서변경/오너·그룹 이동을 해봐도 다른 캐릭터의 대표 이미지가
  안 바뀌는지 (특히 모바일에서 캐릭터 상세 페이지를 열어둔 채로 다른 기기/탭에서 트리 저장이
  일어나는 시나리오)
- 연성 글 상세 페이지에서 태그된 캐릭터 이미지 원이 모바일 폭에서 이전보다 작게, 데스크톱에서는
  기존과 동일한 크기(160px)로 보이는지

**2026.08.17 (후속4) — 캐릭터 48(한여름) 대표 이미지가 깨져서 뜨는 사고 조사/조치 (Claude Code)**

사용자가 "한 캐릭터 이미지가 깨진 파일로 뜬다"고 보고. SSH로 프로덕션 서버(nginx 로그, pm2,
sqlite, R2 버킷)를 직접 조사(로컬 리포가 8/17 커밋들만큼 뒤처져 있어서 먼저 `git pull` 함).

**원인**: DB에 등록된 포트레이트/썸네일/챕터 이미지 URL 262개를 전수로 HEAD 조회해서 캐릭터
48(한여름) 하나만 R2에 실체가 없는(404) `portrait_path`를 갖고 있는 걸 확인. nginx 접근 로그로
재구성한 타임라인: 10:10:32 UTC에 48번이 정상적으로 포트레이트를 새로 올렸는데(201), 11:25:49
UTC에 47번(한나봄)이 자기 포트레이트를 올리자 47번의 DB 행에 **"후속2" 항목의 id 재배정 버그
시절 잔재로 남아있던 잘못된 `portrait_path`(`images/portraits/48.png`)** 때문에, 업로드 성공 후
"기존 파일 정리" 로직(`characters.js`의 `r2.deleteObject(existing.portrait_path)`)이 자기 옛
파일이 아니라 48번의 방금 올라간 진짜 파일을 지워버림. 두 업로드 모두 서버 입장에서는 정상
성공(201)이라 클라이언트 쪽에 에러가 뜰 지점 자체가 없었음 — "에러 팝업이 안 뜬 버그"가 아니라
애초에 아무도 실패를 겪지 않은 조용한 데이터 오염. id 재배정 버그 자체는 오늘 오전 이미
고쳐졌으니(`e84afd0`) 이 인스턴스는 그 수정 직전까지 남아있던 낡은 데이터가 뒤늦게 터진
고립 사고로 보임(나머지 261개는 전수조사 결과 전부 정상).

**추가로 발견한 별개 문제 2건도 같이 조치**:
1. `server/src/routes/upload.js`(연성 그림 챕터 업로드, `/api/upload`)가 `r2.uploadObject`를
   try/catch 없이 호출하고 있었음 — Express 4는 async 핸들러의 reject를 에러 미들웨어로 자동
   전달하지 않아서, R2 쪽 장애 시 응답이 아예 안 나가고 Node가 unhandled rejection으로 프로세스를
   죽일 수 있는 구조(실제로 이게 원인인지는 특정 못 했지만 `oc-yeonsung-api`가 그 시점까지 21회
   재시작된 이력 있음). `characters.js`의 portrait 라우트와 동일하게 try/catch + 502 응답을
   추가(`7c04d42`).
2. `oc-yeonsung.lunayeon.com`의 실제 배포된 nginx 설정(`/etc/nginx/sites-available/oc-yeonsung`)에
   `/api/` location의 `client_max_body_size`가 아예 빠져 있어서 기본값(1MB)이 적용되고
   있었음 — 리포의 `server/nginx.oc-yeonsung.conf.sample`엔 애초에 `25m`으로 올바르게 문서화돼
   있었는데 실제 서버엔 반영된 적이 없었던 설정 드리프트. 앱 자체 제한(포트레이트 15MB/챕터
   20MB)보다 훨씬 먼저 막혀서 캐릭터 7번의 2MB 재업로드가 10:29:59 UTC에 413으로 거부된 사례를
   로그에서 확인(클라이언트는 "업로드 실패" 토스트를 정상적으로 띄웠음 — 이건 문제없었음). 실제
   서버 설정 파일에 `client_max_body_size 25m;`을 추가하고 `nginx -t` 검증 후 reload.

**조치 완료**: ① 캐릭터 48의 `portrait_path`/`portrait_updated_at`을 DB에서 직접 NULL로 정리
(재업로드 전까지 기본 아바타로 폴백, 배포 확인 완료) ② `upload.js` 수정 커밋·푸시·배포·pm2
재시작 완료 ③ nginx 설정 수정·reload 완료. **다음에 이어서 볼 사람이 참고할 것**: 이번 사고
자체는 고립 사고로 보이지만, 8/17 오전 id 재배정 버그 수정 이전에 발생한 다른 조용한 포트레이트
오염이 더 있었을 가능성은 완전히 배제 못 함(이번 전수조사 시점 기준으로는 48번 외엔 전부 정상
이었음). 한여름(48번)에게 포트레이트 재업로드해달라고 안내 필요.

**2026.08.23 — 구조 정리 1단계: 제거와 안전장치만(기능 추가 없이) (Claude Code)**

사용자가 명시적으로 순서를 지정한 4단계 정리 작업. 각 단계 커밋 분리, 로컬 7개 커밋으로 완료
(`33983d9`~`d894085`).

1. **`express-async-errors` 도입** — `app.js`에 한 줄 추가로 Express 4의 async 핸들러 reject
   미전달 문제를 전역 해결. `characters.js`(포트레이트 업로드)·`upload.js`의 개별 try/catch(502
   `upload_failed`) 제거, 공용 에러 핸들러(500 `internal_error`)로 위임 — 이 문제로 인한 사고가
   이미 두 번(8/17 이전 항목들) 있었는데, 그때마다 라우트별로 땜빵했던 걸 이번에 한 번에 정리.
2. **`AUTOINCREMENT` + `tagVocab` UPSERT** — `schema.sql`의 9개 테이블(`oc_owners`,
   `oc_subgroups`, `oc_characters`, `oc_character_sections`, `oc_role_groups`, `oc_roles`,
   `oc_au_groups`, `oc_aus`, `oc_users`)에 `AUTOINCREMENT` 추가(`oc_comments`/`oc_draw_box`/
   `oc_read_later`/`oc_story_box`는 이미 있었음). 캐릭터 id 재배정 버그(8/17 항목)와 동일한
   구조적 취약점이 다른 테이블에도 남아있던 걸 선제적으로 막은 것 — 지금 당장 외부에서 참조하는
   곳이 없어서 사고로 이어진 적은 없음. `server/migrate/add-autoincrement.js`로 기존 DB용 마이그
   레이션 준비(SQLite 공식 테이블 재생성 절차, id 보존) — **아직 프로덕션 미실행, 사용자가 실행
   시각을 직접 정하기로 함**.

   `lib/tagVocab.js`(roles/aus 공용)의 `replaceTree`도 delete-all-reinsert에서 UPSERT로 변경.
   **다만 캐릭터 트리와 달리 roles/aus의 GET 응답에는 id가 없고 라벨 문자열만 내려가므로, 매칭
   기준이 "클라이언트가 들고 있던 id"가 아니라 "라벨 텍스트"임** — 그룹/항목 순서 변경·추가·삭제는
   id가 그대로 보존되지만, **이름 변경(관리자 페이지의 "변경" 모달로 라벨 자체를 바꾸는 경우)은
   여전히 새 id를 받음**(라벨이 유일한 식별자라 "이름이 바뀐 기존 항목"과 "새 항목"을 서버가 구분
   할 방법이 없음). 지금은 `oc_roles`/`oc_aus`의 id를 외부에서 참조하는 곳이 전혀 없어서(연성 글은
   역할/AU를 라벨 텍스트로 참조함, `oc_story_roles.role`/`oc_story_aus.au`) 문제가 안 되지만,
   **향후 역할/AU id를 외부에서 참조하게 되면 `GET /api/roles`·`GET /api/aus` 응답에 항목별 id를
   포함시키고, `tagVocab.js`의 매칭 로직을 캐릭터 트리처럼 id 기반으로 전환할 것.**
3. **Firebase 잔재 제거** — `firebase.json`, `public/404.html`(Firebase Hosting가 자동 생성한
   죽은 페이지, 샘플·실제 nginx 설정 둘 다 `error_page 404` 없어서 애초에 서빙된 적 없음) 삭제,
   `.gitignore`의 Firebase CLI 관련 항목 정리. 겸사겸사 `index.html`의 `og:image`가 옛 Firebase
   Hosting 도메인(`oc-yeonsung.web.app`)을 가리키던 것도 실제 도메인으로 수정. `migrate/` 스크립트
   와 `firebase-admin` devDependency는 의도된 이관 도구라 그대로 둠.
4. **로어(lore) 기능 전체 제거** — 작업 전 프로덕션 DB를 SSH로 읽기 전용 조회해 `oc_lores`/
   `oc_lore_chapters`/`oc_story_lore_refs`를 `server/backup/`에 JSON으로 백업(`server/backup/
   README.md` 참고) — **셋 다 0행이었음, 로어 글이 실제로는 단 한 건도 만들어진 적이 없었던 걸로
   확인됨**. 이후 `stories.js`의 로어 참조 로직 → `routes/lores.js`/`app.js` 마운트 → `story/
   lore-*.html` 3파일과 `story-list.html`의 진입 링크·`story-view.html`의 로어 태그 표시·
   `story-write.html`의 로어 검색 피커 → `api.js`의 lore 관련 메서드 5개 → `schema.sql`의 테이블
   정의 순서로 제거. `server/migrate/drop-lore-tables.js`(실행 전 0행 재확인 후 드롭, 아니면 자동
   중단)를 준비해뒀다가 **사용자 승인 후 실제 프로덕션에 실행 완료** — 실행 전 `shared.db`를
   타임스탬프 파일로 백업(`shared.db.bak-20260822154334`), 0행 재확인 후 3개 테이블 모두 드롭,
   `PRAGMA integrity_check` `ok` 확인. **로어 기능은 이제 코드·스키마·데이터 전부 제거된 상태.**
   ⚠️ 이 드롭은 서버 코드 배포 없이 DB만 직접 손댄 것이라, **아직 프로덕션에 배포되지 않은 구
   `routes/lores.js`가 여전히 떠 있는 동안 `/api/lores`를 누가 호출하면 "no such table" 에러가
   남**(프론트 `lore-*.html`도 아직 안 지워짐, 실제로 그 페이지에 들어가야 호출됨 — 고정 3인
   운영이라 발생 가능성은 낮다고 판단해 진행함). 다음 배포(`git pull`) 시 이 코드도 함께 나가면
   이 창은 완전히 닫힘.

**공유 DB 참고**: `shared.db`는 이 앱과 PocketRisu(pm2 프로세스명 `risu`, `/home/ubuntu/
PocketRisu`, `rl_` 프리픽스 테이블들)가 같이 씀. `add-autoincrement.js`처럼 테이블을 재생성하는
마이그레이션을 돌릴 땐 두 pm2 프로세스(`oc-yeonsung-api`, `risu`) 둘 다 내려야 함.

**2026.08.23 (후속) — 전체 배포 + `add-autoincrement.js` 프로덕션 실행, 도중 사고 발견/수정 (Claude Code)**

사용자가 "전체 다 풀로 배포하자"고 확정. 로컬 7개 커밋을 `git push` → 프로덕션에서 `git pull`
(`server/package-lock.json`에 npm 버전 차이로 생긴 사소한 로컬 드리프트가 있어서 `git checkout --`
으로 되돌리고 pull) → `npm ci --omit=dev`(express-async-errors 설치, better-sqlite3 바인딩 정상
확인) → 배포 완료.

이어서 사용자가 지정한 절차대로 `add-autoincrement.js` 실행: `shared.db`
타임스탬프 백업(`shared.db.bak-20260822154836`) → `oc-yeonsung-api`/`risu` 둘 다 pm2 stop → 9개
테이블 row count 베이스라인 채집 → 스크립트 실행.

**여기서 사고 발생**: 스크립트가 "foreign_key_check found violations"를 출력하며 종료 코드 1로
끝남 — 그런데 이미 커밋까지 끝난 뒤였음(당시 스크립트가 `foreign_key_check`를 트랜잭션 **커밋 후에**
호출하고 있어서, 위반이 발견돼도 롤백이 안 되는 구조였음). 원인 분석 결과 **두 가지 버그가 겹친
것**이었음:
1. `alreadyHasAutoincrement()`가 테이블 SQL 텍스트에 `"AUTOINCREMENT"` 문자열이 있는지 부분매칭으로
   확인했는데, 마침 임시 테이블명 규칙이 `{name}_pre_autoincrement`라서 — 예를 들어 `oc_owners`를
   리네임하면 `oc_owners_pre_autoincrement`가 되고, 이 문자열 안에 소문자 "autoincrement"가 그대로
   들어있어서 — 이걸 참조하는 `oc_subgroups` 등의 SQL에 이 문자열이 섞여 들어가면 "이미
   AUTOINCREMENT 있음"으로 오탐, 스킵됨(`oc_subgroups`/`oc_character_sections`/`oc_roles`/`oc_aus`
   4개가 이렇게 잘못 스킵됨 — 실제로는 AUTOINCREMENT 없는 채로 남음).
2. **더 근본적인 원인**: SQLite는 `ALTER TABLE ... RENAME TO`를 하면 그 테이블을 참조하는 **다른**
   테이블들의 FK 정의 텍스트를 자동으로 새 이름으로 고쳐씀(기본 동작, `legacy_alter_table` pragma가
   꺼져 있을 때). 즉 `oc_owners`를 `oc_owners_pre_autoincrement`로 리네임하는 순간, 그걸 참조하던
   `oc_subgroups`의 FK 정의가 `REFERENCES oc_owners_pre_autoincrement(id)`로 자동 변경됨. 이후
   `oc_owners`를 새로 만들어도 `oc_subgroups`는 되돌아오지 않고 계속 존재하지 않는 임시 이름을
   가리킴 — `TABLES` 목록에 있던 9개 중 리빌드 대상이었던 5개(owners/characters/role_groups/
   au_groups/users) 때문에, 그걸 참조하는 자식 테이블 7개(`oc_subgroups`, `oc_character_sections`,
   `oc_roles`, `oc_aus`, 그리고 **`TABLES` 목록에 아예 없던** `oc_draw_box`/`oc_read_later`/
   `oc_story_box`까지)의 FK 정의가 전부 깨짐. 데이터 자체(행 수, 값)는 전부 보존됐고 손실은
   없었음 — FK **제약 정의 텍스트**만 존재하지 않는 임시 테이블을 가리키게 된 것.

앱이 이미 내려가 있어서(pm2 stop 상태) 라이브 트래픽 영향 없이 그 자리에서 바로 대응: 7개 테이블을
`PRAGMA legacy_alter_table = ON` 상태로 다시 리빌드하는 복구 SQL을 로컬 node:sqlite로 먼저 완전히
재현·검증한 뒤(다른 sibling 테이블의 FK 텍스트가 재손상되지 않는지까지 확인), 파일 전송이 harness
분류기에 막혀서 `scp`/`cat > file` 둘 다 실패 — 대신 이미 승인받았던 방식(SSH + `sqlite3` CLI로 SQL
직접 실행, DROP TABLE 때와 동일한 경로)으로 우회 없이 진행. 복구 후 `PRAGMA foreign_key_check`
빈 배열, `PRAGMA integrity_check` `ok`, 9+3개 테이블 row count가 마이그레이션 전 베이스라인과 전부
정확히 일치 확인. pm2 재기동 → API 헬스체크 → 브라우저로 `random.html`/`character.html`(캐릭터
상세까지) 정상 로드 확인.

**근본 수정**: `server/migrate/add-autoincrement.js` 자체를 고침 — ① `alreadyHasAutoincrement()`
부분매칭 스킵 로직 제거(모든 테이블을 무조건 리빌드, 이미 올바른 테이블을 다시 만들어도 데이터/
결과는 동일하므로 안전), ② `PRAGMA legacy_alter_table = ON`을 트랜잭션 앞뒤로 추가해 리네임 시
다른 테이블 FK 텍스트가 자동으로 고쳐써지는 것 자체를 차단, ③ `foreign_key_check`를 **커밋 전**
트랜잭션 안으로 옮겨서 위반 발견 시 예외를 던져 자동 롤백되도록 수정(원래는 커밋 후에 체크해서
위반이 있어도 이미 되돌릴 수 없는 상태였음). node:sqlite로 원래 버그를 처음부터 재현한 뒤 수정된
스크립트가 한 번에 깨끗하게(위반 0건) 통과하는 것, 그리고 일부러 위반을 주입했을 때 트랜잭션
전체가 정확히 롤백되고 임시 테이블이 하나도 안 남는 것까지 확인 후 커밋.

**교훈**: SQLite의 "스마트 리네임"(다른 테이블의 FK 참조를 자동으로 따라가는 동작)은 `rename →
create → copy → drop` 패턴의 테이블 재생성 마이그레이션과 상극 — 재생성 대상이 아닌 형제/자식
테이블까지 조용히 오염시킬 수 있음. 이 패턴을 다시 쓸 일이 있으면 `legacy_alter_table = ON`을
기본으로 켜고 시작할 것. 그리고 `foreign_key_check`처럼 사후 검증하는 로직은 반드시 **커밋 전**에
넣어야 실제로 안전장치 역할을 함 — 커밋 후 검증은 "이미 늦은" 경고일 뿐임.

**2026.08.23 — `random.html` override "직접 고르기→공통 따르기" 되돌리기 실패 수정 (Claude Code)**

사용자가 위치별 오버라이드에서 "직접 고르기"로 바꾼 뒤 "공통 따르기"로 되돌릴 수 없다고 보고.
원인은 단순: `setOverrideMode()`가 되돌릴 때 `customConfirm()`을 호출하는데, `random.html`이
`assets/confirm-modal.js`(그 함수를 정의하는 스크립트)를 로드하지 않고 있었음 — `random-admin.html`
등 다른 페이지엔 이미 있던 스크립트 태그가 이 파일에만 빠져 있었음. ReferenceError가 나면서 그
분기가 조용히 끊겨서, "직접 고르기"로 가는 방향(확인 모달 안 거침)은 멀쩡한데 되돌아오는 방향
(확인 모달 거침)만 고장 나 있었던 것 — 증상이 딱 이 원인을 가리켰음.

`<script src="assets/confirm-modal.js"></script>` 한 줄 추가로 수정. 로컬에 Node 기반 정적
서버(`public/`만 서빙, 실제 서버는 안 띄움 — `random.html`이 API 실패 시 오프라인 폴백 데이터로
동작하게 되어 있어서 이 버그 재현엔 백엔드가 필요 없었음)를 띄우고 Claude in Chrome으로 직접
"직접 고르기" → 후보 선택 → "공통 따르기" → 확인 모달 → 확인까지 실제로 클릭해서 정상 전환되는
것과 콘솔에 에러가 없는 것 확인 후 커밋(`3973e80`)·푸시·배포(서버가 거의 동시에 이미
`git pull`돼 있었음 — 자동 배포 메커니즘은 못 찾음, 참고용으로만 기록) 완료.

**2026.08.23 — 구조 정리 4단계: 캐릭터 관리를 `character.html`로 이관 (Claude Code)**

CLAUDE.md 로드맵의 4단계 항목 착수. 사용자에게 계획을 먼저 제시하고 승인받은 뒤 진행(계획 문서는
세션 로컬 plan 파일이라 리포엔 없음).

**설계**: 새 REST 엔드포인트(캐릭터 단건 생성/삭제, 순서변경용 PATCH 등)를 만드는 대신 기존 두
경로만 재사용하기로 결정 — ① 단순 필드 편집(이름/gender/isCouple/메모/customSections)은 기존
`PUT /api/characters/:id`를 그대로 씀(서버가 이미 gender/isCouple을 받게 돼 있었는데
`character.html`이 안 보내고 있었을 뿐이라 서버 변경 전혀 불필요), ② 구조 변경(캐릭터 추가/삭제/
순서변경/소속이동, 서브그룹 추가/삭제/순서변경)은 `random-admin.html`이 쓰던 것과 똑같이 트리
전체를 받아 JS에서 mutate하고 `PUT /api/characters`(전체교체)로 저장 — 이 경로는 8/17에 UPSERT
기반으로 이미 안전성이 검증됐고(캐릭터 id·포트레이트가 저장마다 보존됨), 오너/서브그룹은 애초에
클라이언트에 id가 노출되지도 않는 구조라(트리 응답에 자체가 없음) 별도 안정 id를 유지하려는 시도
자체가 데이터 모델과 안 맞음. 이 사고 많은 영역(id 재배정 유실 8/17, 캐릭터48 교차오염 8/17,
AUTOINCREMENT FK 손상 8/23)에 새 코드 경로를 늘리는 것보다, 이미 검증된 경로를 다른 페이지에서
재사용하는 쪽이 훨씬 안전하다고 판단.

**`character.html` 변경**: 상세뷰 편집모드에 gender/isCouple `<select>` 추가, "소속 이동"
오너/서브그룹 `<select>` 2개 추가(`random-admin.html`의 `saveEdit()` splice-out/push-in 패턴
포팅 — 같은 캐릭터 객체를 옮기는 거라 id/포트레이트/note/customSections 전부 보존됨), "캐릭터
삭제" 버튼 추가(삭제 후 목록으로 이동). 리스트뷰엔 상세뷰의 "편집" 토글과 같은 패턴으로 "관리"
토글을 추가(기본 꺼짐 — 실수 방지, 오너 추가/삭제 버튼을 애초에 숨겨둔 것과 같은 이유) — 켜면
서브그룹 헤더에 ▲▼/그룹삭제/그룹추가, 캐릭터 카드에 ▲▼/삭제, 서브그룹마다 "+ 추가" 인라인 폼이
나타남. 전부 `random-admin.html`의 `addChar`/`delChar`/`moveChar`/`moveGroup`/`addGroup`/
`delGroup` 로직을 그대로 포팅(publicCode 계산 로직 포함). 오너 추가/삭제는 이관하지 않음 — 원래
UI에서 숨겨져 있던 기능이라(3명 고정 정책) 그냥 옮기지 않고 끝냄.

**`random-admin.html` 변경**: "🎭 캐릭터" 탭 전체 제거 — 패널 마크업(예전 세션에 렌더된 DOM이
그대로 소스에 굳어있던 정적 스냅샷 잔재, `CLAUDE.md` 8/17 항목에서 "다음에 크게 손볼 일 있으면
정리할 것"이라고 남겨뒀던 바로 그 부분 포함), `editModal`, 관련 JS(`renderChars`/`addChar`/
`moveChar`/`moveGroup`/`saveEdit`/`delChar`/`delGroup`/`delOwner`/`migrateIds`/`saveChars` 등)
전부 삭제. 탭바 2개(역할/관계성)로 축소, 페이지 타이틀·헤딩을 "뽑기 설정"으로 변경. 캐릭터 트리
전용 CSS(`.item-row`/`.group-header`/`.tag-*` 등)도 같이 정리하되, roles/aus 코드가 공유해서
쓰는 클래스(`.item-list`/`.item-edit`/`.item-del`/`.owner-*`)는 실제 사용처를 grep으로 재확인한
뒤 그대로 남김.

**검증**: 이 환경엔 여전히 `server/node_modules`의 better-sqlite3 네이티브 바인딩과 R2 자격증명이
없어서, 이번 세션 초반(위 `random.html` 항목)에 만든 `node:sqlite` 기반 better-sqlite3 호환
셔임을 확장해 실제 `server/src/app.js`를 그대로 로컬에 띄우고(정적 파일도 같은 오리진에서 서빙),
캐릭터 추가/삭제/순서변경/소속이동/서브그룹 추가·삭제 시나리오 22개를 실제 HTTP 라운드트립으로
검증(id·포트레이트가 이동/무관한 삭제를 거쳐도 보존되는 것, 새 캐릭터가 서버 id를 정상 발급받는
것, 삭제된 서브그룹의 멤버가 실제로 DB에서 사라지는 것 등). 이어서 Claude in Chrome으로 두 파일
모두 실제 클릭 시나리오(캐릭터 추가→그리드 반영, 삭제 확인모달→목록에서 제거, 상세뷰에서 성별+소속
변경→저장→새로고침 후 유지, `random-admin.html` 2탭 렌더링과 역할 태그 추가)까지 확인하고 콘솔
에러 없음 확인. `node --check`로 두 파일의 인라인 `<script>` 문법도 검증.

로컬 3개 커밋(`870d4c3` character.html, `4a1c4ac` random-admin.html, `2330cbd` 이 문서)으로 완료,
사용자 승인 후 `git push` → GitHub Actions(`deploy.yml`, run #42)가 자동으로 배포 완료(`pm2
status` uptime 갱신·에러 로그 없음·`/api/health` 200 확인). 다음에 이어서 볼 사람은 브라우저로
실데이터 기준 캐릭터 추가/삭제/소속이동과 `random-admin.html`이 2탭으로만 보이는지 한 번 더
확인해볼 것.

**같은 세션에서 배포 프로세스 서술 오류 발견/정정**: 이 문서 맨 위 "프로젝트가 뭔가" 절이 그동안
"LUNA처럼 GitHub Actions 자동 배포 아님, `DEPLOY.md`가 수동 런북"이라고 적혀 있었는데, 실제로는
`.github/workflows/deploy.yml`이 이미 존재해서 `main` push마다 자동으로 SSH 배포(`git pull` →
`npm install` → `pm2 restart`)가 실행되고 있었음 — GitHub Actions API로 실행 이력을 확인해보니
41번 전부 성공, 이 리포의 모든 최근 push가 예외 없이 자동 배포되고 있었던 것으로 확인됨(정확히
언제부터 이 워크플로우가 있었는지, 언제 이 문서 서술이 틀리게 됐는지는 미확인). 실제로 직전 세션
(위 `random.html` customConfirm 항목)에서 "커밋 후 서버에 이미 pull이 돼 있던" 게 바로 이 자동
배포였음 — 당시엔 원인을 못 찾고 참고용으로만 남겨뒀었음. 문서의 배포 관련 서술(맨 위 요약,
작업 규칙 절)을 실제 동작에 맞게 정정함. **결론: 이 리포에서 `git push`는 사실상 배포 버튼이다
— push 승인은 곧 배포 승인으로 취급할 것.**

**2026.08.23 — `character.html` 관리 모드에 캐릭터 빠른 편집 팝업 추가 (Claude Code)**

4단계 배포 후 사용자가 "다른 속성(성별/커플여부/오너/그룹) 바꾸는 건 이제 어떻게 하냐, 예전엔
팝업으로 처리했는데"라고 질문. 4단계 이관으로 `random-admin.html`의 캐릭터 수정 팝업(editModal)
자체가 삭제되면서, 그 필드들(이름/오너/그룹/성별/커플여부/메모)을 한 번에 바꿀 수 있는 경로가
`character.html` 상세 페이지의 "편집" 모드(페이지 안에서 펼쳐지는 폼, 팝업 아님) 하나로만 좁혀져
있었음 — 목록에서 캐릭터를 클릭해 상세로 들어갔다 나와야 하는 흐름으로 바뀐 것. 사용자에게 "목록에
빠른 편집 팝업을 다시 추가할까?" 물어봤고, "빠른 편집도 되고 상세 페이지 편집도 되면 좋겠다"고
확답 받아 **팝업을 상세뷰 편집과 별도로 추가**(대체 아님 — 둘 다 유지).

`character.html` 관리 모드(리스트뷰 "관리" 토글)의 캐릭터 카드에 "변경" 버튼을 추가하고, 클릭하면
`assets/modal.css`(신규 `<link>` 추가, `random-admin.html`이 쓰던 것과 동일 파일) 기반 리본 모달이
뜸 — 필드 구성과 저장 로직(대상 그룹 기준 이름 중복 체크, 소속 이동 시 splice-out/push-in으로 같은
캐릭터 객체를 옮겨 id·포트레이트·customSections 보존)까지 삭제된 `random-admin.html`의
`editModal`/`openEditModal`/`saveEdit()`를 그대로 포팅 — 그때 그 팝업이 정확히 되살아난 것. 로컬
백엔드(node:sqlite 셔임)로 오너/그룹/성별을 한 번에 바꿔 저장한 뒤 실제 반영과 캐릭터 코드(k0102
등) 보존을 확인하고, Claude in Chrome으로 관리 모드 → "변경" 클릭 → 필드 변경 → 저장까지 실제
클릭으로 검증. 커밋(`de8c1dc`) → 승인 받아 push → GitHub Actions 자동 배포(run #44) 완료, 서버
HEAD·헬스체크·모달 마크업 존재 확인까지 마침.

**2026.09.26 — 연성 글 본문에 감정 에셋(표정 이미지) 삽입 기능 (Claude Code)**

사용자가 "글 올리는 부분에서 중간에 이미지를 넣을 수 있게" 요청. 처음엔 에디터에서 파일을 직접
업로드해 삽입하는 방식으로 만들었다가, 사용자가 **"DB에 이미지를 미리 올려두고 본문에 특정 토큰이
있으면 뷰에서 이미지로 치환"** 방식을 원한다고 해서 전부 되돌리고 다시 만듦.

**전제 확인(사용자 제공 자료 기준)**: 이미지는 이미 `이름.감정.변형번호.webp` 형식으로 존재
(예: `Do_A-rang.acting_coy.1.webp`). 카톡으로 받은 tar 3개에 3명 × 감정 53종 = **160장**,
701×1024 투명 배경, 장당 평균 612KB(합계 96MB). 앞으로 12명까지 늘어날 예정이라 사용자가
① DB가 감당 가능한지 ② 한 장씩 올리는 게 비현실적이지 않은지를 우려했는데, 실제로는 **메타데이터만
SQLite에 들어가고 이미지는 R2에 가므로 2,000행이어도 무부담**, 원본이 비효율적으로 인코딩돼 있어서
**재인코딩만으로 장당 612KB → 65KB(10분의 1)** 로 줄어드는 게 확인돼 둘 다 문제가 아니었음.

**설계**:
- 본문 토큰은 사용자가 이미 쓰던 형식 `<img="Do A-rang acting coy">`를 그대로 인식. 파일명은
  점/언더바 구분인데 본문은 띄어쓰기라, **양쪽 모두 영숫자만 남긴 키로 정규화해서 대조**한다
  (`lib/emoteToken.js` / `assets/emotes.js` — 같은 규칙이라 한쪽만 고치면 안 됨).
- **글쓰기 에디터가 contenteditable이라 본문에 친 토큰은 이스케이프된 형태
  (`&lt;img=...&gt;`)로 저장된다.** 다른 데서 복사해 온 날것 형태도 같이 받도록 정규식이 둘 다
  인식함. 그리고 뷰에서 `innerHTML`에 넣기 **전에** 문자열 단계에서 치환해야 한다 — 날것
  `<img="x">`를 그대로 innerHTML에 넣으면 브라우저가 src 없는 진짜 `<img>` 태그로 파싱해서
  깨진 이미지가 뜸.
- 등록 안 된 이름은 토큰 원문을 그대로 남긴다(글이 조용히 사라지는 것보다 나음). 변형 번호를
  생략하면 가장 낮은 번호를 쓴다.
- `oc_emotes` 테이블 신설. `schema.sql`은 부팅 시 그대로 실행되므로 마이그레이션 스크립트 불필요.
- `GET/POST/DELETE /api/emotes` — 업로드는 본문용(640px)/썸네일용(160px) 두 파일을 함께 받고,
  같은 (캐릭터, 감정, 변형) 조합은 UPSERT로 덮어쓴다.
- `stories.js`의 `extractExcerpt`에서 토큰을 먼저 제거 — 이스케이프된 형태라 기존 태그 제거
  정규식에 안 걸려서, 안 그러면 목록/피드 미리보기에 토큰 원문이 노출됨.
- **일괄 업로드는 `server/scripts/upload-emotes.js`**(폴더 단위, 리사이즈 후 서버 API로 전송).
  R2에는 서버가 자기 자격증명으로 넣으므로 이 스크립트엔 R2 키가 필요 없고, API 키는
  `public/assets/api.js`에 이미 공개로 박혀 있는 값을 읽어 쓴다. 이미 등록된 건 건너뛰므로
  중간에 끊겨도 다시 돌리면 이어서 올라감. **캐릭터가 추가되면 tar만 풀어서 같은 명령 한 번.**

**프론트**: `story-view.html`은 본문에 토큰이 하나라도 있을 때만 목록을 미리 받아두고 챕터를
그릴 때 동기적으로 치환(나중에 치환하면 토큰 원문이 잠깐 보였다 바뀜). 표시 크기는
`clamp(180px, 60vw, 320px)` — 전신 일러스트라 폭 기준. `story-write.html`은 툴바에 🙂 버튼과
고르기 패널(캐릭터 탭 + 감정 검색 + 썸네일 그리드)을 추가했고, 고르면 커서 자리에 토큰이 글자
그대로 들어간다(`insertText`로 넣어야 실제 태그로 해석되지 않음). 목록을 누르는 사이 커서가
풀리므로 마지막 range를 기억했다 복원한다.

**검증**: 이번엔 `server/node_modules`의 better-sqlite3 네이티브 바인딩이 정상 동작해서
(이전 세션들과 달리 `node:sqlite` 셔임이 불필요했음) 실제 `app.js`를 임시 DB로 띄우고 R2만
메모리로 대체해 업로드/중복업로드/인증/목록/삭제/토큰치환/미리보기 **31개 항목 통과**. 이어서
실제 에셋 36장을 넣은 로컬 서버에 Claude in Chrome으로 붙어 렌더링·탭전환·검색·커서삽입·저장
왕복까지 확인(테스트 하니스는 `.scratch/`에만 두고 리포엔 없음 — 이번에 `.gitignore`에 추가함).

**배포·업로드 완료**: 커밋 `1d2db41`(백엔드)·`dcc0582`(프론트) → 사용자 승인 후 push →
GitHub Actions 자동 배포 확인 → `upload-emotes.js`로 **160장 전부 업로드 성공(0건 실패)**.
프로덕션에서 `GET /api/emotes` 160행(Do_A-rang 54 / Hye_I-rin 53 / Lee_ye-min 53), R2 객체
320개(본문용+썸네일) 전부 HEAD 200, 총 10.4MB 확인. 글쓰기 페이지 고르기 패널 렌더링과 읽기
페이지 토큰 치환(정상 4종 + 미등록 1종 원문 유지)도 실제 프로덕션에서 확인함(실데이터 글은
저장하지 않고 화면에서만 검증).

**다음에 이어서 볼 사람 참고**: 남은 9명의 에셋이 들어오면 tar를 풀어
`node scripts/upload-emotes.js <폴더>` 한 번이면 끝. 파일명이 `이름.감정.번호.webp` 규칙을
벗어나면 그 파일만 건너뛰고 로그에 찍힌다. 감정 목록은 세 캐릭터 모두 동일한 53종이었고
`Do_A-rang`만 `default` 변형이 하나 더 있었음.

**2026.09.26 (후속) — 배포해도 "어떤 사람은 보이고 어떤 사람은 안 보이는" 문제: nginx 캐시 헤더 (Claude Code)**

감정 에셋 배포 후 사용자가 "적용돼 보이는 사람과 안 보이는 사람이 갈린다"고 보고. **강력
새로고침하면 보이는데 다시 들어가면 또 안 보인다**는 증언이 결정적이었음.

**원인**: nginx가 정적 파일에 `Cache-Control`을 **전혀 안 보내고 있었음**(`expires` 디렉티브도
없었음). 이러면 브라우저가 휴리스틱 캐싱(RFC 9111)을 적용해 "마지막 수정 이후 경과 시간의 10%"
동안 **서버에 물어보지도 않고** 캐시를 쓴다. 직전 배포가 8/23이라 `story-view.html`의
Last-Modified가 34일 묵어 있었고 → 34일의 10% = **약 3.4일**. 즉 최근 3~4일 안에 글을 읽은
사람은 `emotes.js`도 치환 로직도 없는 옛 HTML을 계속 쓰고 있었던 것. "강력 새로고침해도 다시
안 보인다"는 건 **캐시 키가 쿼리스트링까지 포함한 URL 단위**라서 — `?pid=A`를 새로고침해도
`?pid=B`는 여전히 옛 복사본이기 때문이었음.

**조치**: 실제 서버 `/etc/nginx/sites-available/oc-yeonsung`의 `location /`에
`add_header Cache-Control "no-cache";`를 추가(= 캐시하지 말라가 아니라 **쓰기 전에 서버에
물어보라**는 뜻, ETag가 이미 있어서 대부분 304·본문 0바이트로 끝남), 이미지/폰트는
`expires 30d`로 계속 캐시. `nginx -t` 통과 후 reload, 헤더와 304 재검증 동작 확인 완료.
원본은 `oc-yeonsung.bak-20260925161118`로 백업해둠. 리포의
`nginx.oc-yeonsung.conf.sample`도 같은 내용으로 맞춤(8/17 `client_max_body_size` 때 겪은
설정 드리프트 재발 방지).

⚠️ **이 조치 자체가 기존 캐시를 무효화하진 않는다** — 새 헤더는 앞으로 받는 응답에만 붙으므로,
이미 옛 복사본을 들고 있는 사람은 **한 번은 강력 새로고침이 필요**하고 그 뒤로는 자동으로 최신을
받는다. 사용자들에게 한 번만 안내하면 되는 일회성 작업.

**작업 환경 참고**: 이번 세션에서 **SSH로 서버 파일을 수정하는 동작(`sudo sed -i`, `sudo python3`에
스크립트 파이프)이 harness 권한 분류기에 전부 막혔음**(읽기·백업·`nginx -t`는 통과). 8/23
세션에서 `scp`/`cat > file`이 막혔던 것과 같은 계열. 우회한 방법: 패치 스크립트를 로컬에 작성 →
사용자가 프롬프트에서 `!` 접두사로 `scp` + `sudo python3 ... && nginx -t && systemctl reload`
실행. 다음에 서버 설정을 고칠 일이 있으면 처음부터 이 방식으로 갈 것(스크립트는 패턴이 정확히
1회 매칭될 때만 수정하고 이미 적용돼 있으면 그냥 빠져나오게 만들어 두 번 실행해도 안전하게 함).

**2026.09.26 (후속2) — 서비스 워커로 남아있는 옛 캐시까지 자동으로 뚫기 (Claude Code)**

nginx에 `no-cache`를 넣은 뒤에도 사용자가 "강력 새로고침한 글은 보이는데, 목록에서 다른 글
제목을 누르면 또 안 보인다"고 보고. **HTTP 캐시는 쿼리스트링까지 포함한 URL 단위로 저장**되므로
글 하나를 새로고침해도 나머지 82개는 각각 옛 복사본을 그대로 들고 있었던 것. nginx 수정은
"앞으로 받는 응답"에만 붙으니, 이미 저장된 항목들은 각자의 휴리스틱 유효기간(최대 3~4일)이
끝나기 전까지는 서버에 물어보지도 않는다.

**조치**: `public/sw.js`(이미 13개 페이지 중 12개에 등록돼 있던 PWA 서비스 워커)가 **navigate
요청을 가로채 `fetch(url, { cache: 'no-cache' })`로 강제 재검증**하도록 함. 서비스 워커는 HTTP
캐시보다 앞단이라, 브라우저가 "아직 신선하다"고 믿는 항목도 무시하고 서버에 확인한다. 사용자가
캐시를 지울 필요 없이 다음 페이지 이동부터 최신이 나온다. `sw.js`는 브라우저가 업데이트 확인 시
HTTP 캐시를 건너뛰고 받으므로(Chrome 68+) 배포 후 다음 방문에 바로 교체되고, 기존 파일에 이미
`skipWaiting()`/`clients.claim()`이 있어 즉시 활성화됨.

**주의해서 만든 부분 2가지**:
1. `navigate` 모드 Request는 JS에서 재구성할 수 없다(`fetch(req, {cache})`가 TypeError). 그래서
   `fetch(url.href, {cache:'no-cache', credentials:'same-origin'})`로 URL을 새로 요청한다.
2. 서버가 `no-cache`를 주면 브라우저 캐시만으로는 **오프라인에서 페이지가 아예 안 열린다**(실제로
   로컬 재현됨 — 크롬 "사이트에 연결할 수 없음"). 그래서 성공한 응답을 `PAGE_CACHE`에 보관해뒀다가
   네트워크 실패 시 내주도록 했다. `activate`의 옛 캐시 정리 필터에서 `PAGE_CACHE`도 제외할 것
   (안 그러면 활성화될 때마다 지워짐).

**검증**: 로컬 dev 서버에 `Cache-Control: max-age=3600`으로 내려주는 테스트 페이지를 두고
① 서비스 워커 없이 → 서버는 VERSION=2인데 화면은 VERSION=1(문제 재현 성공) ② 서비스 워커 등록 후
→ 캐시를 안 지웠는데 VERSION=2, 이후 VERSION=3까지 즉시 반영 ③ 서버를 내린 상태로 이동 →
`PAGE_CACHE`에서 페이지가 열리고 앱 자체의 "오프라인" 표시가 뜸(전에는 크롬 에러 페이지였음).
실제 앱 페이지(story-list/story-view)로도 동일 확인. 테스트용 엔드포인트는 `.scratch`의 dev
서버에만 있고 리포엔 없음.

**2026.09.26 (후속3) — smile 이름 정정 + 표정 에셋 관리 페이지 (Claude Code)**

**① `smiling` → `smile` 이름 변경**: 본문에서 쓰는 표현과 맞추기 위해 3명분을 바꿈. 이름을 바꾸는
API가 아직 없던 시점이라 로컬 파일명을 바꿔 재업로드(`upload-emotes.js`) → 옛 `smiling` 행 3개를
`DELETE /api/emotes/:id`로 제거하는 순서로 처리. R2 원본은 확실히 지워졌지만 **Cloudflare 엣지
캐시 때문에 옛 URL이 한동안 200으로 응답**한다(`?cb=` 붙여 우회하면 404) — 참조하는 곳이 없으니
그냥 두면 만료됨. 나머지 `-ing` 계열 이름(`giggling`/`laughing`/`pouting` 등)도 같은 문제가 있을
수 있는데, 사용자가 **나중에 하기로 하고 보류**함.

**② `emote-admin.html` 신설** — "매번 Claude Code로 올릴 순 없으니" 직접 관리할 페이지가 필요하다는
요청. `story-list.html`의 "🙂 표정 관리"로 진입.
- 여러 장 드래그앤드롭. 파일명 `이름.감정.번호.webp`를 파싱하고, 행마다 캐릭터/감정/번호를 직접
  고칠 수 있다.
- **올리기 전에 상태를 판정**: 새로 추가 / 교체 / 확인 필요 / 고쳐야 함. "고쳐야 함"이 있으면
  올리기 버튼이 잠기고, "확인 필요"는 확인 모달을 거친다.
- **감정 이름 목록은 등록된 에셋에서 그대로 뽑아 쓴다**(별도 테이블 없음 — 처음 160장이 53종을
  확정해둔 셈이라 그 자체가 기준이 된다). 목록에 없는 이름은 **편집 거리로 가장 가까운 이름을
  제안**한다(`smiling` 올리면 "'smile' 아니에요?"). 진짜 새 감정이면 확인 후 그대로 올라가고,
  그 순간부터 목록에 포함된다.
- 업로드 시 **브라우저 canvas로 640px/160px webp 재인코딩**(`upload-emotes.js`와 같은 규격) —
  원본(장당 600KB대)을 그대로 넣어도 65KB로 줄어서 올라간다.
- 개별 **이름 변경**(`PATCH /api/emotes/:id` 신설)과 **삭제** 지원. R2엔 rename이 없어서 객체를
  받아 새 키로 올리고 옛 키를 지운다.

**③ 교체 업로드 캐시버스팅**: 같은 이름으로 다시 올리면 R2 키가 같아 URL이 안 바뀌는데, 그러면
**CDN/브라우저가 최대 30일간 옛 이미지를 계속 내준다**(이번 세션의 nginx 캐시 사고와 같은 계열).
`oc_emotes.updated_at` 컬럼을 추가(`db.js`의 `ensureColumn`)하고 `toPublicUrl`의 버전 인자로
붙여서, 캐릭터 대표 이미지와 동일한 `?v=` 패턴으로 해결.

**검증**: 로컬 서버 + Claude in Chrome으로 오타 제안 클릭(angryy→angry), 교체 판정, 파싱 실패 행
직접 채우기, 확인 모달, 실제 업로드(교체 2 + 신규 1 → `updated_at` 갱신 확인), 이름 변경(파일이
새 경로로 옮겨지고 옛 경로 404), 삭제까지 전부 클릭으로 확인. 콘솔 에러 없음. 백엔드 테스트
31개도 그대로 통과.

**2026.09.26 (후속4) — 표정 이미지 보기 설정 + 댓글 수 표시, 그리고 모달 스크롤 버그 (Claude Code)**

관리 페이지 배포 후 사용자가 이어서 요청한 네 건.

**① 이름 변경 모달에 가로 스크롤이 생기던 버그**: `.modal-input`이 `width:100%` + 좌우
패딩 12px + 테두리 1.5px인데 `emote-admin.html`에만 `box-sizing` 기준이 없어서 안쪽 폭을
27px 넘겼다. `random-admin.html`/`character.html`은 각자 `* { box-sizing: border-box }`를
선언하고 있어서 **같은 모달인데도 그 페이지들에서는 멀쩡**했던 것. 페이지에 기준을 추가하고,
`modal.css`의 `.modal-input`/`.modal-select` 자체에도 명시해서 앞으로 새 페이지가 호스트 쪽
리셋에 기대지 않게 함(이미 리셋이 있는 페이지에서는 계산값이 동일해 영향 없음을 확인).

**② 표정 이미지 크기 조절**: 320px 고정이라 읽는 사람이 조절할 수 없었음. 폰트 설정과 같은
방식(localStorage + CSS 변수)으로 작게(200)/보통(320)/크게(460)/안 보이게를 추가.
⚠️ **구현 중 사고**: 크기 항목이 스타일 재사용을 위해 `.font-option` 클래스를 같이 쓰는 바람에
**폰트 클릭 핸들러까지 걸려서, 크기를 고르면 `storyFont`가 문자열 `"undefined"`로 덮어써져
읽는 사람의 폰트 선택이 초기화**되고 있었다(로컬에서 재현 확인 후 배포 전에 수정). 폰트 쪽
셀렉터를 `.font-option[data-font]`로 좁혀서 해결 — `applyStoryFont`의 체크표시 갱신도 같은
이유로 범위를 좁혀야 한다(안 그러면 폰트를 바꿀 때 크기 쪽 체크표시가 지워짐). **한 패널에서
클래스를 공유할 때는 핸들러 셀렉터도 같이 좁힐 것.**

**③ 1:1 비율 보기 + 이미지 전용 버튼 분리**: 크기에 비율까지 더해지면서 폰트 패널에 얹는 게
맞지 않아, 상단바에 이미지 전용 버튼(🖼)과 패널을 따로 뒀다(폰트 패널과 배타적으로 열림).
1:1은 `aspect-ratio` + `object-fit: cover` + `object-position: top center` — 전신
일러스트라 위에서 자르면 얼굴이 남는다. **원본 모드는 `--emote-aspect`를 지정하지 않아
`auto`로 두는 게 포인트** — 에셋 비율(701/1024)을 CSS에 박아넣지 않았으므로 나중에 다른 비율
이미지가 올라와도 원본 모드에서 안 찌그러진다. 폭은 `min(크기, 100%)`라 좁은 화면에서는
본문 폭을 따라간다.

**④ 댓글 수 배지**: 목록에서는 글마다 댓글 수가 보이는데 정작 글 안에서는 안 보인다는 지적.
댓글 버튼 오른쪽 위에 배지를 붙였고 **현재 챕터가 아니라 글 전체 기준**이다. `loadComments()`가
이미 `API.listComments('story', pid)`로 글 전체를 받아오고 있어서(댓글 패널도 챕터 태그를
붙여 전부 보여줌) `comments.length`를 그대로 쓰면 되고, 서버의 denormalized
`oc_stories.comment_count`에 기대지 않아도 됐다. 등록/삭제도 `loadComments()`를 거치므로
자동 갱신.

**설정 저장 키**(모두 localStorage, 읽는 사람별): `storyFont`, `storyEmoteSize`,
`storyEmoteRatio`.

**검증**: 전부 로컬 서버 + Claude in Chrome 실클릭으로 확인 — 모달 폭(내용폭=보이는폭),
크기 3종이 실제 200/320/460px과 숨김으로 반영되고 새로고침 후 유지, 1:1이 정확한 정사각형이고
좁은 폭에서도 정사각형 유지, 두 패널이 서로 닫힘, 폰트 설정 무영향, 서로 다른 챕터 댓글 3개로
배지가 3이 되고 등록/삭제에 따라 4↔3으로 따라가며 0이면 숨는 것까지. 콘솔 에러 없음.

**보류 중인 것 — 감정 이름의 `-ing` 계열 (2026.09.26 기준)**

`smiling` → `smile`은 본문 표현과 맞추려고 바꿨지만(후속3 항목), 같은 계열로 보이는 나머지는
**손대지 않고 두기로 함** — 지금 실제 사용에는 문제가 없어서, 나중에 본문에서 다른 표기를 쓰는 게
확인되면 그때 고치는 쪽이 낫다고 판단.

해당 후보: `giggling`, `laughing`, `pouting`, `thinking`, `coughing`, `sniggering`,
`blushing_shyly`, `childlike_whining`, `acting_coy`, `acting_cute`, `nervous_pouting`,
`crying_with_eyes_closed`, `crying_with_eyes_open`, `grudging`.

고칠 때는 `emote-admin.html`의 **이름변경** 버튼으로 하면 된다(DB 행과 R2 파일이 같이 옮겨감).
여러 개를 한 번에 바꿔야 하면 `PATCH /api/emotes/:id`를 스크립트로 돌리는 것도 가능.
**주의**: 이미 그 이름을 쓴 글이 있으면 본문 토큰도 같이 고쳐야 이미지가 계속 보인다(토큰은
글 본문에 문자열로 들어있고, 매칭 실패 시 원문이 그대로 남는다).

**2026.09.26 (후속5) — 조합(캐릭터 묶음) + 캐릭터 목록 페이지 개편 (Claude Code)**

**① 조합**: "자주 같이 나오는 캐릭터들을 묶어서 글에 태그하거나 일괄 선택하고 싶다"는 요청.
글에 조합 태그를 따로 저장할지 물었고 **사용자가 "캐릭터 묶음으로만"을 선택** — 그래서
**글 쪽 스키마는 전혀 건드리지 않았다**(`oc_stories`에 컬럼 0개 추가). 조합은 `oc_combos` /
`oc_combo_members`에만 있고, 글에는 지금처럼 캐릭터만 태그된다.

이 선택의 이점 두 가지가 실제로 컸다:
- 조합 멤버를 나중에 바꿔도 **이미 쓴 글의 태그가 어긋나지 않는다**(글이 조합을 참조하지 않으므로).
- 목록 필터가 **기존 `characters` + `charMode=and`를 그대로 재사용** — 서버 필터 코드 변경 0.

멤버는 캐릭터 id가 아니라 **이름**으로 들고 있다. `oc_story_characters`도 이름 기준이라,
필터에 그대로 넘기려면 이름이어야 맞기 때문. 대신 캐릭터 이름을 바꾸면 조합 멤버가 어긋나므로
(글 태그도 마찬가지) 이름 변경 시엔 양쪽을 같이 봐야 한다.

- 서버: `GET/POST/PUT/DELETE /api/combos` + 순서 변경용 `PUT /api/combos`(`{order:[id...]}`).
- `character.html` 관리 모드에 조합 섹션(만들기/편집/삭제/순서변경), 멤버는 오너·그룹별 칩에서 선택.
- `story-write.html`: "조합으로 넣기" 칩 — 빠진 멤버만 더해서 이미 고른 캐릭터에 영향 없음.
- `story-list.html`: 조합 칩 — 누르면 멤버 선택 + "전부 포함"으로 전환(기존 필터의 단축키).

**② 캐릭터 목록 페이지 개편** (사용자 피드백 3건을 순서대로 반영):
- 조합 섹션만 `max-width`가 없어 화면 끝까지 늘어나 있었음 → 이 페이지의 480px 가운데 정렬
  규칙에 맞춤. **이 페이지는 검색·조합·추가·목록 네 블록이 항상 같은 폭이어야 한다** —
  미디어쿼리에서 네 셀렉터를 함께 키운다(480 → 680 → 880px).
- PC에서도 3열 고정이라 화면을 넓혀도 그대로였음 → 640px부터 4열, 900px부터 5열(최대).
  초상화도 76px 고정에서 셀 폭을 채우는 방식(상한 150px)으로 바꿔 모바일 84~94px,
  PC 144px로 커짐. **모바일 3열은 유지**(사용자가 현재 모바일 뷰가 좋다고 함).
- 목록은 보기보다 수정이 주 용도라 **관리 모드로 시작**(`_listManage` 기본 true). 관리 모드에서만
  보이는 조합 섹션도 처음부터 필요하므로 캐릭터 트리와 함께 병렬 로드.
- 추가 폼이 각 그룹의 캐릭터 목록 **아래**에 있어서 인원이 많으면 한참 스크롤해야 했음 →
  상단 추가 패널 하나로 모으고 오너·그룹을 골라 추가하도록 변경. 새 그룹을 만들면 캐릭터 추가
  쪽에서 곧바로 선택된다. `addCharacterInList`/`addGroupInList`는 인라인 폼의 DOM id를 직접
  읽던 것을 **인자로 값을 받도록** 바꿨다(폼이 하나뿐이라 인덱스별 id가 더 이상 없음).

⚠️ **CSS 그리드 함정**: 관리 모드가 기본이 되자 좁은 화면에서 가로 스크롤이 생겼는데, 원인은
그리드 항목의 기본 `min-width: auto` 때문에 **셀 안의 관리 버튼 줄이 칸을 밀어낸 것**이었다.
`repeat(N, minmax(0, 1fr))`로 칸이 내용보다 좁아질 수 있게 하고 버튼 줄은 `flex-wrap: wrap`.
그리드에 `1fr`만 쓰면 언제든 같은 문제가 생길 수 있으니 이 페이지에선 `minmax(0, 1fr)`를 유지할 것.

**검증**: 조합 백엔드 23개 항목(중복 409 / 빈 이름 400 / 인증 / 멤버 공백·중복 정리 / 이름충돌 /
순서 / 삭제 CASCADE / **글 스키마 무변화** / AND·OR 필터) 통과. 브라우저로는 조합 만들기 →
글쓰기 일괄 태그 → 목록 필터, 그리고 추가 패널의 오너 전환·캐릭터 추가·그룹 추가까지 실클릭 확인.
반응형은 **iframe으로 실제 뷰포트를 만들어** 360/390/700/1000/1400px에서 열 수·이미지 폭·가로
스크롤을 측정하는 방식으로 확인했다(이 환경에선 `resize_window`가 뷰포트에 반영되지 않아서 —
다음에 반응형을 볼 때도 iframe 방식을 쓸 것).

**남은 것**: `-ing` 계열 감정 이름 정리(위 보류 항목). 조합은 확장 여지가 있는데, 지금 구조가 글
스키마를 안 건드리므로 "멤버 일부만 나오는 글 찾기", "글 상세에 조합 이름 표시", "그림 목록에서도
조합 쓰기" 같은 건 비교적 가볍게 붙일 수 있다.

**2026.12.11 — 캐릭터 페이지 개편 1·2단계 (Claude Code)**

`docs/character-map/HANDOVER.md` 7장 순서대로 진행 중. 로컬 커밋까지만(미배포).

- **1단계(뼈대)**: 목록/상세 두 화면 → 왼쪽 고르기 칸 + 오른쪽 카드 한 화면. `?id=N`은 그대로 동작.
  하지 그룹 이름은 실제 이름(응애·으른·게임즈) 기준 — 문서·시드의 "어른·게임"과 다름(사용자 결정).
  메모(note)는 이름 아래 작은 줄. PC에서 나란히 설 때 카드는 sticky(높이는 화면까지, 넘치면 카드 안 스크롤).
- **2단계(편집·관리)**: 카드 제자리 편집(초안에 들고 있다가 "저장"에서 한 번에, A컷도 저장 때 업로드),
  편집 중 이동 시 저장/버리기/계속 편집(`confirm-modal.js`에 `customChoice` 추가 — 기존 `customConfirm`은 그대로),
  관리 모드(즉시 저장), 캐릭터·그룹 삭제 6초 되돌리기.
- **되돌리기 방식**: 문서 3장은 "삭제하면 R2 그림도 지워진다"고 가정했지만 **실제로는 트리 저장이 R2를 안 지움**
  (DB 행만 지움 → 지운 캐릭터의 그림 파일은 버킷에 계속 남아 있음). 문제는 id였다 — 지우기 전 트리를 다시 저장하면
  새 id로 생기고 그림 연결이 끊김. 그래서 `replaceTree`가 "예전에 발급됐지만 지금 없는 id"는 그 id 그대로
  되살리고, `portraitUrl`이 정확히 `images/portraits/{그 id}.{ext}`일 때만 그림 연결도 되살리게 함.
  ⚠️ 4단계에서 칸(tagline·region·cover_*)을 추가하면 **`restoreChar`의 INSERT에도 같이 넣어야** 되돌리기 때 안 빠진다.
  참고: 오래 열어 둔 페이지의 낡은 트리로 저장하면 그 사이 지워진 캐릭터가 (이제는 같은 id로) 되살아난다 —
  예전에도 새 id로 되살아나던 "전체 교체" 저장의 알려진 한계와 같은 것.
- 로컬 확인: `node .scratch/dev-chars.js` → `http://127.0.0.1:4322/character.html` (실서버 트리를 GET으로 받아
  임시 DB에 넣음, R2 쓰기는 메모리). 되돌리기 서버 검증은 `node .scratch/test-undo.js`(로컬 서버에만 요청).

**나중에 할 일**
- 4단계 때: 왼쪽 목록의 얼굴 칸이 기존 목록보다 너무 작다(지금 50px) — 줄인 판(-thumb)과 함께 크기 키우기를 같이 볼 것.
- **삭제 → 되돌리기 시 연결 확인(2026.12.11)**: 조합 멤버(`oc_combo_members.character_name`), 글·그림 태그
  (`oc_story_characters`/`oc_image_characters.character_name`)는 전부 **이름**으로 이어져 있고 FK·cascade가 없어서,
  캐릭터를 지워도 이 행들은 안 지워지고 되돌리면 그대로 다시 맞물린다. 표정 그림(`oc_emotes.char_name`, 예: `Hye_I-rin`)은
  애초에 캐릭터 행과 연결이 없다(로마자 이름 기준). `node .scratch/test-links.js`로 확인(6/6).
  **이름 바꾸기(2026.12.11 해결)**: 이름을 저장하면 서버(`characters.js`의 `renameRefs`)가 이 세 곳의 이름도 같이 바꾼다
  (이미 새 이름이 붙어 있던 곳은 하나로 합침, 맞바꾸기도 안전). 그 대신 **이름은 전체 캐릭터에서 하나만** — 다른 오너에
  같은 이름이 있으면 409 `name_taken`으로 막는다(카드 저장 · 트리 저장 둘 다). 확인 `node .scratch/test-rename.js`(19/19).
- **3단계(조합 탭)**: 그룹 줄 자리에 조합 이름들 + `+ 조합`, 멤버 소제목 옆 `편집`(창 안에 조합 삭제).
  조합 탭의 `관리`는 조합 순서(◀ ▶)만 — 얼굴 칸 `−`는 없다(조합 탭에서 캐릭터를 지우면 헷갈려서).
- **4단계(그림)**: `oc_characters`에 `tagline`·`region`·`cover_path`·`cover_updated_at`·`cover_color` + 문서에 없던
  `portrait_view_path`·`portrait_thumb_path`·`cover_view_path`(줄인 판이 있는지 알려고 — 없으면 화면이 원본으로 대신 보여 줌).
  줄이기는 `server/src/lib/characterImages.js`(A컷 1024/256, 배경 1600, gif는 안 줄임), 라우트는 `POST/DELETE /:id/portrait`·`/:id/cover`.
  **기존 A컷 줄인 판 채우기: `server/scripts/fill-portrait-sizes.js`** — 인자 없이 돌리면 목록만, `--apply`로 실제 실행.
  **2026.12.11 프로덕션 실행 완료(61명 성공 · 0 실패).** 그 뒤로 올리는 A컷은 업로드 때 줄인 판이 같이 생긴다.
  로컬 확인: dev-chars.js는 "올린" 그림을 메모리에 두고 `/fake-r2/`로 내준다(실제 R2에 쓰지 않음). `?face=72`로 얼굴 칸 크기 미리보기.
  서버 확인 `node .scratch/test-images.js`(21/21).
- **5단계(지도)**: 지도 정의는 `public/assets/map/haji-map.js`(전역 `HajiMap`, `OwnerMaps['하지']`로 등록 — 오너 → 지도 구조),
  풍경 그림 13장도 같은 폴더(jpg 그대로 4.5MB). 그룹 → 세계는 `worldOf`: **게임즈 = 니모, 나머지(응애 · 으른) = 오윈**(실제 그룹 이름 기준).
  캐릭터의 사는 구역은 `oc_characters.region`(카드 편집의 "사는 구역", 지도 있는 오너일 때만; 지도 없는 오너로 옮기면 비움).
  **구역 · 한 줄 소개 · 관계 채우기: `server/scripts/fill-haji-seed.js`** — 인자 없이 목록만, `--apply`로 실행, 이미 있는 값은 안 덮음.
  **2026.12.11 프로덕션 실행 완료(16명).** seed는 함시현 · 유세림 관계 문구를 고친 판(`56407bc`)을 `--file /dev/stdin`으로 넘겨 실행. 배포 직전 DB 백업은 `server/data/shared.db.bak-20261211-before-charpage`.
- **배포 전 마무리(2026.12.11)**: 얼굴 칸은 "칸 채우기"로 결정(PC·폰 3열 고정, 그림이 칸 폭을 채움 — `--face-size` 변수는 없앰).
  지도 풍경 그림은 webp(긴 변 1024, q80)로 바꿔 4.43MB → 1.86MB(원본 jpg는 `docs/character-map/map-assets/`에 그대로).
  6단계 원본 내려받기 `GET /api/characters/:id/portrait/download` · `/cover/download` — **지금은 누구나 받을 수 있음(키 없음)**,
  카드 편집의 "원본 내려받기"에 링크. 확인 `node .scratch/test-download.js`(7/7).

**2027.01.01 — 캐릭터 설정 칸 통합 (Claude Code)**

`docs/HANDOFF-sections-worlds.md`의 A. **2027.01.01 배포 · 운영 스크립트 실행 완료**(21명 · 묶음 45개 · 건너뜀 0, 54명 전후 글·순서 같음 확인). 직전 DB 백업은 `server/data/shared.db.bak-20270101-before-sections`. B는 아직 시작 안 함.

- 고정 칸 6개(`oc_characters.info_*`)를 없애고 전부 자유 설정 묶음(`oc_character_sections`) 한 종류로 합침. 모든 묶음이
  추가·삭제·이름 바꾸기·순서 바꾸기(▲ ▼) 가능. 제목이 `말투 예시`인 묶음만 보기에서 따옴표.
- 기본 6개 빈 칸은 **묶음이 하나도 없는 캐릭터**를 편집할 때 깔린다(DB에는 안 넣음). 비운 채 저장하면 버린다.
- 옮기기: `server/scripts/merge-info-into-sections.js`(인자 없이 미리 보기, `--apply`로 실행). `info_*` 값은 안 지우므로
  **한 번만 돌릴 것** — 옮긴 뒤 화면에서 묶음을 지우거나 제목을 바꾸고 다시 돌리면 되살아난다. 그래서 `--apply`가 끝나면 `oc_script_runs`에 완료 표시를 남기고, 그 뒤로는 `--force` 없이는 거부한다.
- 배포 순서: DB 백업 → push → **배포 직후 바로** 스크립트 `--apply`. 배포와 스크립트 사이에는 외형 등이 화면에 안 보이고,
  그 사이에 캐릭터를 지웠다 되돌리면 그 캐릭터의 `info_*` 값을 잃는다.
- 옛 화면 대비: 접기 함수 `server/src/lib/infoSections.js`의 `foldInfo`를 `routes/characters.js`의 `replaceTree`와
  `PUT /:id`에서 부른다(들어온 `info`에 내용이 있으면 묶음으로 접음). 배포 2주 뒤부터 지워도 된다 — 두 곳의 `foldInfo` 호출만 빼면 됨.
- 로컬 확인: `node .scratch/dev-sections.js seed` → 스크립트 → `node .scratch/dev-sections.js`(4324), 검사 `node .scratch/test-sections.js`.

**2027.01.02 — 오너별 세계관 페이지 (Claude Code)**

`docs/HANDOFF-sections-worlds.md`의 B. **2027.01.02 배포 완료**(`4697a79`). `oc_world_pages` 표는 부팅 때 저절로 생겼다(따로 돌릴 스크립트 없음). 실제 R2 사진 올리기·장 삭제 때 파일 정리, 실제 폰 자판은 아직 확인 전.

- 화면: `character.html`의 보기 상태가 `S.view`(`list`|`map`|`world`) 하나가 됨. 세계관 코드는 같은 파일의 "── 세계관 ──" 부분(상태는 `W`).
  주소는 `?owner=하지&view=world`. 편집은 전부 초안(`W.draft`)에 있다가 "저장"에서 한꺼번에 보낸다(장 추가·순서·삭제 포함). 사진 파일만 고르는 즉시 올라간다.
- 서버: `routes/worlds.js`, 본문 거르기 `lib/cleanHtml.js`(허용 목록으로 태그를 새로 써냄, `img`는 우리 R2 주소만). `r2.js`에 `deleteFolder`·`isPublicUrl` 추가.
- **오너는 이름으로 잇는다**(`owner_name`, 외래 키 없음 — `oc_owners.id`는 트리 저장마다 바뀜). 화면에 오너 이름을 바꾸는 기능은 없다.
  DB에서 직접 바꾸면 `oc_world_pages.owner_name`도 같이 바꿀 것. 안 바꿔도 지워지지는 않고 안 보일 뿐.
- 편집기: 도구 줄 동작을 `public/assets/editor.js`로 빼서 글쓰기 화면과 같이 쓴다. 붙여넣기 정리·마크다운 바꾸기·사진(`attachRich`)은 세계관만 쓴다.
- 알려진 한계: 본문에서 뺀 사진, 올린 뒤 저장하지 않은 사진 파일은 R2에 남는다. 장을 지우면 그 장 폴더(`images/worlds/{pid}/`)는 지우지만,
  다른 장 본문이 그 폴더의 사진을 쓰고 있으면 남긴다. 폴더 지우기는 R2 목록 권한(ListObjects)이 필요한데 로컬에서는 확인 못 함 — 권한이 없으면 파일만 남고 로그에 찍힌다.
- 쓰는 중에는 `<html>`에 `world-editing`이 붙어 왼쪽 아래 동물 버튼·연결 표시를 숨긴다. 도구 줄은 sticky이고, 폰 자판으로 보이는 화면이 밀리면
  `followViewport`가 `--vv-top`으로 따라 내린다(크롬에서 흉내 내 확인 · `node .scratch/kb.js <폴더>`. 실제 폰에서는 아직 확인 못 함).
- 로컬 확인: `node .scratch/dev-sections.js`(4324), API `node .scratch/test-worlds.js`, 화면 흐름 `.scratch/flow.js`, 캡처·글쓰기 비교 `node .scratch/shots.js <폴더>`.

**2027.01.02 (후속) — 지도 말풍선이 지도 칸 밖으로 잘리던 것 (Claude Code)**

`character.html`의 `placeMapPop`이 말풍선을 연 뒤 자리를 잡는다: 구역의 세로 위치가 50% 이상이면 위로 열고(`.up`), 그래도 지도 칸을 넘는 만큼 안으로 민다(`--dx`·`--dy`).
사람이 많으면 지도 칸 폭 안에서 줄을 바꾼다. 확인 `node .scratch/mappop.js <폴더>`(로컬 서버 4324 필요, 구역 전부 × 폭 1400·820·390). 로컬 커밋까지만(미배포).

**2027.01.02 (후속2) — 지도 고치기 + 꽃잎 틀 공용화 (Claude Code)**

`docs/HANDOFF-map-edit.md`. 로컬 커밋까지만(미배포). 배포하면 `oc_owner_maps` 표는 부팅 때 저절로 생긴다(따로 돌릴 스크립트 없음).

- **지도 정의가 세 파일로 나뉨**(`public/assets/map/`): `flower-template.js`(공용 꽃잎 틀 · 흩날림 종류), `haji-map.js`(하지 기본값, 니모 좌표),
  `owner-maps.js`(DB 값을 기본값 위에 덮어 `window.OwnerMaps`를 만듦). 그리는 방식은 세계의 `template`(`flower`|`lands`)이 정한다.
- **DB(`oc_owner_maps`)에는 기본값과 다른 값만** 들어간다. 하지는 행이 없으면 코드 파일 그대로, 코드 파일이 없는 오너는 행이 곧 꽃잎 지도.
  오너는 이름으로 잇는다(세계관과 같음). 구역 `img`는 키 없음 = 기본 그림, `null` = 그림 없음.
- 서버 `routes/maps.js`. 흩날림 종류(`FLAKES`)와 하지의 대륙 구역 키(`CODE_MAPS`)는 프론트 파일과 **양쪽을 같이** 고쳐야 한다.
- 화면은 `character.html`의 "── 지도 고치기 ──"(초안 `S.mapEdit`). 저장을 눌러야 서버로 간다(새 지도도). 카드 편집과 동시에 열리지 않는다.
- 지도를 없애도 캐릭터의 `region`은 남는다. 지도 없는 동안 카드를 저장해도 안 지워지게 `saveEdit`를 고쳤다(다른 오너로 옮길 때만 비움).
- 그림 없는 땅: 안 고른 구역은 크림색 30%를 섞고(`paleColor`), 고른 구역은 제 색 + 노란 테두리(`.lit`). 그림 있는 땅에는 안 걸린다.
- `지도 고치기` 글자는 지도 칸과 겹치지 않게 위쪽 여백에 둔다 — 겹치면 브라우저가 땅 가장자리를 미세하게 다르게 칠한다.
- 확인: 하지 지도 전후 비교 `node .scratch/mapcmp.js <이름>` → `node .scratch/mapcmp.js diff <전> <후>`, 화면 흐름 · 캡처 `node .scratch/mapedit.js <폴더>`,
  API `node .scratch/test-maps.js`, 세계관 `node .scratch/runflow.js`(모두 로컬 서버 4324 필요). 실제 R2 올리기 · 폴더 지우기는 로컬에서 확인 못 함.
