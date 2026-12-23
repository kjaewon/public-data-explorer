# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.

## 데이터 갱신

공공데이터포털의 [목록개방현황](https://www.data.go.kr/data/15062804/fileData.do)이 새로 올라오면 다음을 실행한다.
최신 CSV 를 내려받아 달라진 행만 Supabase 에 반영하고, 앱은 그 변경분만 받는다.

```bash
node scripts/update_datasets.js --dry-run   # 변경 건수만 확인
node scripts/update_datasets.js             # 반영
node scripts/update_datasets.js 파일.csv     # 직접 받은 파일로 반영
```

`.env.local` 에 `SUPABASE_URL` 과 `SUPABASE_SERVICE_KEY` 가 필요하다. 중간에 실패하면 다시 실행하면 된다.
테이블을 비우고 새로 넣지 않는다. 등록·변경 차수가 사라져 앱이 전체를 다시 받게 된다.

DB 구조는 `scripts/setup_db.sql` 다음에 `supabase/migrations/` 를 순서대로 적용한 것이다.
