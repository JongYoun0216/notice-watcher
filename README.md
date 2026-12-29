# 공지 알리미

등록한 게시판에 새 글이 올라오면 텔레그램으로 바로 알리고, 매일 오후 4시 이후 카카오톡 나와의 채팅에 요약을 남깁니다.

## 구조

| 위치 | 역할 |
|---|---|
| `web/` | 웹 화면. React + TypeScript + Tailwind, shadcn 구조(`src/components/ui`). GitHub Pages에 올린다 |
| `supabase/functions/api/` | 서버 함수: 사이트 등록, 글 수집, 알림 전송. DB 구조(`lib/schema.js`)는 켜질 때 스스로 만든다 |
| `.github/workflows/check.yml` | 6시간마다 보조로 새 글 확인. 매시간 확인은 Supabase의 예약 기능(pg_cron)이 한다 |
| `dev/` | 내 PC에서 시험하는 도구 |

## 내 PC에서 시험

```
cd web
npm install
npm run build
cd ..
deno run -A --config supabase/functions/api/deno.json dev/server.js
```

<http://localhost:8787> 에서 로그인 없이 열립니다. 등록한 사이트와 글은 `dev/.data` 폴더에 남아 서버를 껐다 켜도 유지됩니다.

텔레그램과 카카오톡은 `.env` 에 값을 넣은 것만 실제로 보냅니다(`.env.example` 참고). `.env` 를 고치면 서버를 다시 켜지 않아도 반영됩니다.

- 텔레그램: `.env` 에 봇 토큰을 넣고, 봇에게 아무 말이나 보낸 뒤 `node dev/telegram-setup.mjs` 를 실행하면 채팅을 찾아 연결합니다.
- 카카오톡: `.env` 에 REST API 키와 클라이언트 시크릿을 넣고, 카카오 콘솔의 리다이렉트 URI에 `http://localhost:8787/api/kakao/callback` 을 등록한 뒤 화면의 알림에서 "카카오톡 연결"을 누릅니다.

전체 흐름 점검(`dev/flow-test.mjs`)은 실제 전송이 일어나지 않도록 시험 모드 서버에서 돌립니다. 방법은 그 파일 첫머리에 있습니다.
화면을 고치는 동안에는 `web` 폴더에서 `npm run dev` 를 함께 켜면 바로 반영됩니다.

## 배포 순서

로그인 없이 쓰는 구성입니다. 웹 화면 주소를 아는 사람은 누구나 사이트를 추가·삭제하고 시험 메시지를 보낼 수 있으니 주소를 공개된 곳에 올리지 마세요.
나중에 잠그고 싶으면 `npx supabase secrets set APP_PASSWORD=... CRON_SECRET=...` 를 실행하고 GitHub Secrets에 같은 `CRON_SECRET` 을 넣으면 화면에 비밀번호 입력이 생깁니다.
아래의 토큰과 키는 채팅이나 저장소에 올리지 않습니다.

### 1. Supabase
1. <https://supabase.com> 에서 무료(Free) 프로젝트를 만듭니다(지역: Seoul). 주소창의 `supabase.com/dashboard/project/<프로젝트 ID>` 에서 ID를 확인합니다.
2. 이 폴더에서 차례로 실행합니다. `.env` 에 넣어 둔 토큰이 그대로 서버로 올라갑니다.
   ```
   npx supabase login
   npx supabase secrets set --env-file .env --project-ref <프로젝트 ID>
   npx supabase secrets set WEB_URL=https://<깃허브 아이디>.github.io/<저장소 이름>/ --project-ref <프로젝트 ID>
   npx supabase functions deploy api --project-ref <프로젝트 ID> --no-verify-jwt
   ```
   DB 구조는 서버 함수가 처음 켜질 때 스스로 만들기 때문에 DB 비밀번호를 쓰는 단계가 없습니다.
3. `web/public/config.js` 의 `PROJECT` 를 프로젝트 ID로 바꿉니다.
4. 카카오 콘솔의 리다이렉트 URI에 `https://<프로젝트 ID>.supabase.co/functions/v1/api/kakao/callback` 을 추가하고, 배포된 화면에서 "카카오톡 연결"을 다시 누릅니다.

### 2. GitHub
1. 저장소를 만들어 이 폴더를 올립니다. 무료 계정에서 Pages를 쓰려면 공개 저장소여야 합니다(코드에 비밀 값은 없습니다).
2. Settings → Pages → Source를 "GitHub Actions"로 바꿉니다.
3. Settings → Secrets and variables → Actions에 `API_URL` 을 넣습니다: `https://<프로젝트 ID>.supabase.co/functions/v1/api`

공개 저장소에 60일 동안 변화가 없으면 GitHub이 예약 실행을 멈춥니다. 그때는 Actions 탭에서 다시 켜면 됩니다.

### 3. 텔레그램
1. 텔레그램에서 @BotFather 에게 `/newbot` 을 보내 봇을 만들고 토큰을 받습니다.
2. 만든 봇에게 아무 말이나 보낸 뒤 `https://api.telegram.org/bot<토큰>/getUpdates` 를 열어 `chat.id` 값을 확인합니다.
3. `npx supabase secrets set TELEGRAM_BOT_TOKEN=... TELEGRAM_CHAT_ID=...`

### 4. 카카오톡
1. <https://developers.kakao.com> 에서 앱을 만듭니다.
2. 카카오 로그인을 켜고 Redirect URI에 `<API_URL>/kakao/callback` 을 등록합니다.
3. 동의항목에서 "카카오톡 메시지 전송(talk_message)"을 켭니다.
4. 제품 링크 관리의 웹 도메인에 웹 화면 주소(`https://<깃허브 아이디>.github.io`)를 등록합니다.
5. `npx supabase secrets set KAKAO_REST_KEY=<REST API 키>` (Client Secret을 켰다면 `KAKAO_CLIENT_SECRET` 도)
6. 웹 화면의 알림 탭에서 "카카오톡 연결"을 누릅니다.

## 동작 방식

- 사이트를 등록할 때 이미 있던 글은 읽은 것으로 두고, 그 뒤에 처음 보이는 글만 알립니다.
- 글 목록이 0개로 읽히면 "새 글 없음"이 아니라 수집 오류로 기록하고, 3번 이어지면 텔레그램으로 알립니다.
- AICOSS, KBoard 게시판(소중사업단), 링커리어, RSS는 전용 규칙으로 읽고, 그 밖의 사이트는 모양이 같은 링크 묶음을 찾아 읽습니다.
- 카드형 목록처럼 화면에 링크가 없는 사이트는 페이지 안에 들어 있는 자료(Next.js 등)를 읽습니다. 광고 칸은 빼고, 상세 주소는 글 번호로 한 번 찾아 기억합니다.
- 요즘것들(allforyoung)은 등록할 때 분류를 여러 개 고를 수 있습니다. 사이트가 분류를 하나씩만 받아서, 고른 분류마다 한 번씩 읽어 합칩니다.
- 링커리어는 관심 분야를 주소에 넣어 걸러 받고, 포함/제외 키워드는 제목·기관·분류에 적용합니다.
- 로그인이 필요하거나 자바스크립트로만 목록을 그리는 사이트는 읽지 못합니다.
