# 💱 달러·엔화 투자 장부 (GitHub Pages)

Pickle 미니앱 `달러·엔화 투자 장부`(`mini-apps/fx-ledger/index.html`)를 GitHub Pages에서 그대로 열 수 있도록 웹 브라우저용으로 최소 보정한 정적 사이트입니다.

- **사이트 주소**: https://john-choi218.github.io/fx-ledger/
- **저장소**: https://github.com/John-Choi218/fx-ledger (Public)
- **구성**: `index.html` 하나의 정적 페이지 + `currency-exchange.png` 아이콘 — 백엔드·빌드 없음
- **데이터 저장**: 거래·설정은 각 브라우저의 `localStorage`에 통화별 키(`fx7_usd_*`, `fx7_jpy_*`)로 저장됩니다. 기기·브라우저마다 따로 저장되며 서버로 전송되지 않습니다.

## 미니앱 원본과 다른 점

- `<head>`에 Pretendard 웹폰트(jsDelivr CDN)를 추가했습니다.
- 상단 요약 카드 배경 `_platform/backdrops/j6.jpg`를 다크 그라데이션(`linear-gradient(135deg, #121a2b 0%, #162642 100%)`)으로 대체했습니다.
- `_platform/pictures/currency-exchange.png`를 `./currency-exchange.png`로 바꿔 저장소에 함께 넣었습니다.
- 미니앱 플랫폼의 SVG 스프라이트(`#glyph-…`) 대신 필요한 9개 아이콘을 페이지 안에 인라인 `<symbol>`로 정의했습니다.

## GitHub Pages 설정

Settings → Pages → Source: `Deploy from a branch`, Branch: `main`, 폴더: `/(root)`
