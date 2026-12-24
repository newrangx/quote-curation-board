# 글반장 SNS 인기글 큐레이터

SNS에서 좋아요·공유·댓글 반응이 큰 글을 모아 보고, **채택 / 보류 / 제외**로 고른 뒤 **글반장 문구로 다듬어** 적어 두는 단일 화면 도구.
`https://newrangx.github.io/quote-curation-board/`

2026-12-24: 기존 문장 수집 체계(책·시·작가 명언·일상 문장 8세트 119건, 세트 넘기기, 담기/건너뛰기, 출처 상태·영문 원문)를 모두 없애고 **SNS 인기·고공유 글 전용**으로 전면 개편했다. 글반장 본진(`banjang`)과 `qc_state` 테이블은 건드리지 않는다.

## 화면
- 상단 **플랫폼 탭**: 전체 / Instagram / Threads / X / Facebook / 기타 (건수 표시).
- 검토 상태 칩: 전체 / 미검토 / 채택 / 보류 / 제외.
- 정렬: **인기순**(좋아요 + 공유×2 + 댓글×3) · **공유순** · **좋아요순** · **최신순**(게시물 작성일).
- 카드: 플랫폼 · 주제 · 작성일 · 지표 확인 여부 / 본문 발췌 / **좋아요 · 공유·리포스트 · 댓글 · 조회**(없는 값은 `미공개`) / 계정 · 원문 링크 / 다듬은 문구 / `채택 · 보류 · 제외 · 문구 다듬기`.
- 카드 동작은 토스트의 `되돌리기`로 직전 상태를 되돌린다.
- 상세 패널(PC는 오른쪽, 모바일은 아래 시트 · 밀어서 닫기 · ESC): 전체 본문, 계정, 원문 링크, 작성일·수집일, 반응 지표 5종(좋아요·공유·댓글·조회·북마크), **지표 확인 방법**, `글반장 문구로 다듬기` 입력칸(저장·복사), 결정 버튼.
- `+ 직접 추가`: 플랫폼·계정·원문 링크·본문 발췌·주제·반응 수치(확인된 것만, 비우면 미공개)를 넣어 SNS 게시물을 직접 추가한다. 추가한 글은 `이 글 삭제`로 뺄 수 있다.
- 라이트 기본 + 다크 토글, Pretendard, PC 3열 · 모바일 1열.

## 데이터
- `data/sns-posts.json` — 2026-12-24 1차 시드 **21건** (X 11 · Threads 5 · Instagram 5).
  - 필드: `id, platform, author, authorName, text, postedAt, collectedAt, topic, url, likes, likesRaw, shares, sharesRaw, comments, commentsRaw, views, viewsRaw, bookmarks, bookmarksRaw, metricsSource, note`.
  - `*Raw`는 게시물에 보이는 표기 그대로(예: `38.3K`, `8.1k`), 숫자 필드는 정렬용. 없으면 `null` → 화면 `미공개`.
  - **허구 수치 금지.** 확인하지 못한 값은 `null`로 두고 `metricsSource`에 확인 경로를 적는다.
    - X: xoutlier 공개 집계(2026-10-17~18 스캔). X 원문 페이지는 로그인 없이 열리지 않아 직접 재확인은 하지 않았다.
    - Threads: 게시물 페이지를 2026-12-24 직접 열어 확인(조회·좋아요·답글·리포스트·공유).
    - Instagram: 게시물 페이지를 2026-12-24 직접 열어 확인(좋아요·댓글만 공개 — 공유·조회는 미공개).
  - Facebook은 로그인 없이 페이지 게시물 반응 수를 읽을 수 없어 1차 시드에서 뺐다. 기타(Facebook·기타)는 탭이 비어 있고 `+ 직접 추가`로 넣는다.
- 빌드: `python3 scripts/build_sns.py` → `sns.src.html`에 `data/sns-posts.json`을 주입해 `index.html`을 만든다. `sns.src.html`·`scripts/`는 저장소에 올리지 않는다.

## 폰·PC 동기화
- `dsync.js` — Supabase `geulbanjang`의 `dashboard_state` 테이블을 `app='quoteCuration'`으로 쓴다(다른 대시보드와 같은 표, 추가 SQL 없음).
- 저장 키: `decisions`(`{id:{v:'adopt'|'hold'|'exclude'|'none', t}}`) · `refined`(`{id:{text, t}}`) · `custom`(직접 추가한 글) · `removed`(직접 추가 삭제 기록). 항목마다 `t`(시각)이 더 최신인 쪽을 남긴다.
- 로컬 `localStorage` 키는 `snsCur.v1.*`. 연결이 끊기면 `로컬 저장`으로 두고, 연결이 돌아오면 밀린 변경을 올린다.
- 이전 문장 큐레이터가 쓰던 `qc_state` 테이블·SQL(`supabase/qc_state.sql`)과 저장 키(`banjang_curation_v2_*`)는 이 화면에서 더 쓰지 않는다.
