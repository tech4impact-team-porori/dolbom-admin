# 다로리 관리자 웹 실행 및 Render 배포

`daroli-admin`은 다로리인 운영 담당자 전용 Next.js 웹이다. `dolbom-service`의 Fastify API와 PostgreSQL을 사용한다. 가정과 돌봄매니저는 별도 저장소 `dolbom-app`에 접속한다. 배포할 때는 세 저장소의 호환되는 커밋을 함께 기록한다. 이 문서의 주소는 예시이며 실제 배포 상태를 뜻하지 않는다.

## 1. 로컬에서 실제 API로 실행

Node.js 22.19 기준. `../dolbom-service/README.md`에 따라 먼저 API와 개발용 DB를 준비한다. 로컬 API의 `WEB_ORIGIN`에는 `http://localhost:3000`을 포함한다.

관리자 저장소 루트에서 실행한다. 이 저장소는 `package-lock.json`과 `.npmrc`를 사용하므로 `npm ci`로 설치한다.

```bash
npm ci
export NEXT_PUBLIC_USE_REAL_API=true
export NEXT_PUBLIC_API_URL=http://localhost:4000
export INTERNAL_API_URL=http://localhost:4000
npm run dev -- -p 3000
```

`http://localhost:3000/login`에서 `ADMIN` 계정으로 로그인한다. 가정·매니저와 동시에 확인할 때는 역할별로 별도 브라우저 프로필을 쓴다. 같은 호스트의 쿠키는 포트별로 분리되지 않는다.

`NEXT_PUBLIC_USE_REAL_API`가 `true`가 아니면 업무 데이터는 예시 자료다. 로그인과 세션 확인은 여전히 API를 사용한다. 전화 접수 및 보관 대상자 복구는 실제 API 모드에서 확인한다. 개발 환경은 `.env.local`을 사용할 수 있으나 Git에는 넣지 않는다.

## 2. 배포 전 검사

통합 테스트는 인접한 `../dolbom-service`의 소스와 메모리 저장소를 불러온다. 해당 저장소의 의존성 설치와 Prisma 클라이언트 생성을 먼저 마친다. 실제 DB 통합 검사는 서비스 저장소에서 따로 실행한다.

```bash
npm test
npm run lint
npm exec -- tsc --noEmit
npm run build
npm run start -- -p 3000
```

브라우저에서 세 역할을 함께 확인할 때는 `../dolbom-app/README.md`의 포트와 환경 변수를 **빌드 전**에 적용한다. `tests/visit_flow.py`는 테스트 전용 데이터베이스에 요청과 정산을 만든다.

## 3. Render 배포 순서

### 먼저 DB와 `dolbom-service`

PostgreSQL 내부 연결 주소는 서비스에만 `DATABASE_URL`로 설정한다. 백업 복구와 기존 활동일지의 매니저 ID 변환을 검증한 뒤 진행한다. 서비스의 루트 디렉터리는 `apps/api`가 아니라 **저장소 루트**다.

| 단계 | 명령 |
| --- | --- |
| Build | `pnpm install --frozen-lockfile && pnpm --filter api prisma:generate && pnpm --filter api build` |
| Pre-deploy | `pnpm db:migrate:deploy` |
| Start | `pnpm --filter api start` |
| Health check | `/health` |

`PORT`는 Render가 지정한다. `WEB_ORIGIN`에는 관리자 웹과 가정용 웹의 정확한 HTTPS 출처를 쉼표로 구분해 등록한다. `COOKIE_SECURE=true`, `SESSION_TTL_DAYS=14`를 설정한다. Pre-deploy를 사용할 수 없으면 전환 전 별도로 마이그레이션을 한 번 실행한다. 운영 환경에서는 **개발용 시드와 데모 비밀번호를 사용하지 않는다.** 관리 계정은 별도로 발급한다.

### 다음으로 `daroli-admin`

- Node 웹 서비스, 저장소 루트에서 `npm ci && npm run build`로 빌드한다.
- 실행 명령: `npm run start -- -p "$PORT" -H 0.0.0.0`. 상태 확인 경로는 `/login`이다.
- `NEXT_PUBLIC_USE_REAL_API=true`를 설정한다. `INTERNAL_API_URL`과 `NEXT_PUBLIC_API_URL`을 해당 환경의 API 주소로 명시한다. 뒤에 `/api`나 `/`를 붙이지 않는다. 공개 변수에 비밀값을 넣지 않는다.
- `*.onrender.com`에서 브라우저는 `/api/*`를 호출한다. Next가 `INTERNAL_API_URL`을 우선 사용해 전달한다. 별도 도메인에서는 브라우저가 `NEXT_PUBLIC_API_URL`을 직접 사용하므로 HTTPS와 CORS를 확인한다. 주소·모드 변경 후에는 **다시 빌드**한다.

## 4. 담당자 확인 순서

1. `/`에서 검토·출금 대기열을 확인하고 `/managers`에서 활동 승인된 매니저를 찾는다. `/settings`에서 단가와 예산을 확인한다.
2. `/recipients`에서 담당 매니저를 배정하고 **전화 접수**로 한 건을 등록한다. 로그인 없는 가정도 가능하다. 통신 장애 시 같은 창에서 같은 내용으로 재시도한다. 새로 접수하기 전에 `/requests`에서 중복 여부를 확인한다.
3. **일정 확인**에서 실제로 통화한 뒤에만 제안 시간을 확정하거나 확정 전에 취소한다. 앱으로 접수한 건은 해당 가정에서 처리한다. **계정 연결**은 대면 확인과 9자리 번호가 모두 필요하다.
4. 미해결 요청·일지가 남으면 담당자를 교체하지 않는다. 다른 담당자가 먼저 변경하면 목록을 다시 확인한다. 보관은 삭제가 아니다. **보관 대상자 포함**을 선택해 기존 대상자를 복구할 수 있다.
5. `/review`에서 일지를 한 건씩 검토한다. 반려 시 사유를 입력하고 같은 일지의 수정본을 검토한다. 가정에는 승인된 일지의 시간과 활동 유형만 전달된다.
6. `/payments`에서 서울 기준 월별 승인 일지만 산정한다. 재산정은 미승인 정산만 갱신한다. 지급 완료액, 신청 중 금액을 제외한 승인 잔액, 검토 대기 예상액은 서로 다르다. **산정, 정산 승인, 실제 송금은 별개다.** 은행에서 이체를 확인한 후에만 기존 출금 신청에 지급 완료를 기록한다.

## 5. 장애 확인

- `GET /health`의 `{"status":"ok"}`는 프로세스 확인용이다. DB 마이그레이션과 `GET /auth/me`의 `ADMIN` 응답까지 확인한다.
- 로그인 요청은 최대 45초, 로그인 상태 확인은 최대 15초 기다린다. 연결이 끊기거나 상태 확인이 지연되면 업무 데이터를 표시하지 않는다. 네트워크와 API 상태를 확인한 뒤 **다시 시도**를 누른다.
- 관리자 API가 `401` 또는 `403`을 반환하면 업무 화면을 닫고 로그인 화면으로 이동한다. 다른 탭에서 로그아웃해도 다음 업무 요청에서 적용된다. 로그인이 반복되면 콜드 스타트, API 주소, `WEB_ORIGIN`, HTTPS 쿠키와 브라우저의 실제 요청 경로를 확인한다.
- 오류는 HTTP 상태, `code`, `reason`으로 확인한다. 비밀번호·쿠키·인증 번호·돌봄 기록은 장애 보고에 붙이지 않는다.
- 가족에게 잘못된 기록이 보이거나 요청·정산이 맞지 않으면 신규 온라인 접수를 중단한다. 전화 접수를 유지하고 원본을 보존한 채 운영 담당자와 대조한다.
