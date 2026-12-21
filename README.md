# 💱 달러·엔화 투자 장부 (GitHub Pages)

Pickle 미니앱 `달러·엔화 투자 장부`(`mini-apps/fx-ledger/index.html`)를 GitHub Pages에서 그대로 열 수 있도록 웹 브라우저용으로 최소 보정한 정적 사이트입니다.

- **사이트 주소**: https://john-choi218.github.io/fx-ledger/
- **저장소**: https://github.com/John-Choi218/fx-ledger (Public)
- **구성**: `index.html` 하나의 정적 페이지 + `currency-exchange.png` 아이콘 + `apps-script.gs`(구글 시트 동기화용 백엔드 코드) — 빌드 없음
- **데이터 저장**: 거래·설정은 각 브라우저의 `localStorage`에 통화별 키(`fx7_usd_*`, `fx7_jpy_*`)로 저장됩니다. 여기에 더해 구글 Apps Script 웹 앱 URL을 연결하면 모든 변경이 구글 시트로 자동 동기화되어 다른 기기에서도 같은 내용을 볼 수 있습니다.

## 실시간 환율 자동 조회

- 페이지를 열 때와 통화를 바꿀 때 USD/KRW·100JPY/KRW 시장 환율을 비동기로 불러와 `cfg.rate`와 헤더 환율 칩(`#rateChip`), 평가 손익·수익률에 바로 반영합니다. 3분 이내에는 `sessionStorage` 캐시(`fx7rt_cache`)를 재사용하고, 헤더 환율 칩 오른쪽 ↻ 버튼(또는 ⚙ 설정의 **[실시간 환율 불러오기]**)을 누르면 캐시를 건너뛰고 즉시 다시 불러옵니다.
- CORS(`Access-Control-Allow-Origin: *`)를 지원하는 API를 1순위 `api.fxratesapi.com` → 2순위 `open.er-api.com` → 3순위 `cdn.jsdelivr.net` `@fawazahmed0/currency-api` 순서로 시도합니다. 100엔/원은 `(KRW / JPY) × 100`을 소수 둘째 자리에서 반올림합니다.
- 자동 갱신은 `localStorage`에 조용히(`lsSetRaw`) 저장해 Google Sheets `doPost`(동기화 저장)를 부르지 않습니다. 설정에서 환율을 직접 고치면 그 값이 우선하며, 다음 자동 갱신 전까지 그 값으로 계산합니다.

## 공매도 진행중 (2단계)

- 진행 중 거래의 **공매도**에서 `공매도 환율`과 `목표 재매수 환율`을 입력하고 **[공매도 기록]**을 누르면, 그 거래는 `shortPending`(`{ shortRate, rebuyRate, date }`) 상태가 됩니다. 이때는 평단가가 아직 바뀌지 않고, 목록 행이 `is-shorting` 배경색 + `공매도 진행중` 배지로 표시되며 첫 칸이 `목표 매수 환율`(공매도 환율은 아래 작은 글씨)로 바뀝니다.
- 공매도 진행중인 거래를 열면 매도 버튼 대신 **매수**(`open-rebuy`)와 **공매도 취소**(`cancel-short`)가 나타납니다. **매수**를 누르면 목표 재매수 환율이 미리 채워진 `공매도 재매수` 시트에서 실제 매수 환율을 확인해 **[매수 확정]**을 누르고, `공매도 환율 − 매수 환율`만큼 평단가를 조정하면서 거래 이력에 `short` 이벤트를 남기고 기본 진행 중 거래로 돌아옵니다.
- `shortPending`은 진행 중 거래 키(`fx7_{통화}_active_{id}`)에 함께 저장되고, 구글 시트 동기화(`state_json`)에도 그대로 실립니다.
- 진행 중 거래 목록에서는 `shortPending`인 거래를 맨 아래로 정렬합니다(일반 거래는 기존처럼 최신 등록순, 여러 건이면 그 안에서도 최신 등록순). **매수 확정**이나 **공매도 취소**로 `shortPending`이 풀리면 원래 등록순 위치로 돌아갑니다.

## 구글 시트 자동 동기화

1. 구글 드라이브의 스프레드시트 **달러·엔화 투자 장부**를 엽니다.
2. 시트 메뉴 **확장 프로그램 → Apps Script**에 `apps-script.gs` 내용(웹페이지 ⚙ 설정의 **[Apps Script 코드 복사]** 버튼으로 복사 가능)을 붙여넣고 저장합니다.
3. **[배포] → [새 배포] → 유형: 웹 앱** (실행 계정: 나, 액세스 권한: 모든 사용자)으로 배포하고 웹 앱 URL(`https://script.google.com/macros/s/…/exec`)을 복사합니다.
4. 장부 웹페이지 **⚙ 설정 → 구글 시트 동기화**에 URL을 붙여넣고 **[연결 및 불러오기]**를 누릅니다.

- 시트가 비어 있으면 자동으로 덮어쓰지 않습니다. **[지금 저장]**을 눌러 이 기기의 내용을 올립니다.
- **[다른 기기용 동기화 링크 복사]**로 받은 `https://john-choi218.github.io/fx-ledger/#sync=<인코딩된 웹 앱 URL>` 링크를 새 기기에서 한 번 열면 자동으로 연결됩니다.
- 시트 구조: `state_json`(A1에 전체 장부 JSON), `USD_진행중`, `USD_완료`, `JPY_진행중`, `JPY_완료`(사람이 읽기 좋은 표). 표 탭은 저장할 때마다 새로 갱신됩니다.
- 요청은 CORS preflight를 피하기 위해 `Content-Type: text/plain;charset=utf-8`인 단순 요청으로 보냅니다.

## 미니앱 원본과 다른 점

- 헤더 현재 환율 칩에 실시간 환율 표시(초록 점 + `실시간 환율`)와 새로고침 버튼(↻)을 추가했습니다.

- `<head>`에 Pretendard 웹폰트(jsDelivr CDN)를 추가했습니다.
- 상단 요약 카드 배경 `_platform/backdrops/j6.jpg`를 다크 그라데이션(`linear-gradient(135deg, #121a2b 0%, #162642 100%)`)으로 대체했습니다.
- `_platform/pictures/currency-exchange.png`를 `./currency-exchange.png`로 바꿔 저장소에 함께 넣었습니다.
- 미니앱 플랫폼의 SVG 스프라이트(`#glyph-…`) 대신 필요한 9개 아이콘을 페이지 안에 인라인 `<symbol>`로 정의했습니다.

## GitHub Pages 설정

Settings → Pages → Source: `Deploy from a branch`, Branch: `main`, 폴더: `/(root)`
