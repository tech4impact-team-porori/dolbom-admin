# Render Deployment & Troubleshooting Guide

## 1. 서비스 정보 및 배포 주소

* **서비스 이름**: `daroli-admin`
* **서비스 ID**: `srv-dabgcou10ojc73a8fne0`
* **인스턴스 유형**: Node (Free Tier)
* **저장소**: [tech4impact-team-porori / daroli-admin](https://github.com/tech4impact-team-porori/daroli-admin) (브랜치: `main`, 배포 커밋: `9a30483`)
* **관리자 웹 배포 URL**: [https://daroli-admin.onrender.com](https://daroli-admin.onrender.com)

---

## 2. 웹사이트 접속 시 무한 로딩(Infinite Loading) 원인 분석

`https://daroli-admin.onrender.com` 접속 시 화면이 로딩 상태에서 멈추는 주요 원인은 다음 3가지입니다.

### ① Render Free Tier의 슬립(Cold Start) 대기
* **현상**: 브라우저 탭 아이콘이 계속 회전하면서 아무것도 뜨지 않음.
* **원인**: Render Free 인스턴스는 **15분간 요청이 없으면 컨테이너가 절전 모드(0개 인스턴스)로 전환**됩니다.
* **영향**: 절전 상태에서 첫 요청이 들어오면 컨테이너 기동, Node 런타임 준비, Next.js 부팅에 **50초~90초 이상** 소요되며, 이 동안 브라우저는 무한 로딩처럼 보입니다.

### ② 백엔드 API 미연결 및 Mixed Content 차단 (인증 스피너 무한 회전)
* **현상**: 화면 가운데 "인증 상태를 확인하고 있습니다..." 초록색 스피너가 무한 회전함.
* **원인**:
  1. `daroli-admin`의 모든 페이지는 로딩 시 `AuthProvider`에서 세션 검증(`requireAdminSession()`)을 거칩니다.
  2. 세션 검증 함수는 `${NEXT_PUBLIC_API_URL}/auth/me`를 호출합니다.
  3. Render의 `daroli-admin` 환경변수에 `NEXT_PUBLIC_API_URL`이 설정되어 있지 않으면, 기본값인 `http://localhost:4000/auth/me`로 요청을 보냅니다.
  4. **HTTPS 사이트(`https://daroli-admin.onrender.com`)에서 HTTP 주소(`http://localhost:4000`)를 호출하면 브라우저 보안 정책(Mixed Content)에 의해 즉시 차단되거나 타임아웃**될 때까지 멈춥니다.
  5. 또한, **현재 Render에는 백엔드(`dolbom-service`) API 서비스가 아직 배포되지 않은 상태**입니다.

### ③ Render 포트 바인딩 및 Start Command 설정
* **원인**: Render는 내부적으로 `$PORT`(보통 `10000`) 환경변수를 주입하고 해당 포트로 트래픽을 프록시합니다.
* `next start`가 포트 옵션 없이 기본 포트(`3000`)나 `localhost`에만 바인딩되면 Render 프록시가 응답을 받지 못해 연결이 계속 대기 상태(Gateway Timeout)로 남습니다.

---

## 3. 해결 및 정상 운영 절차

### 1단계: `daroli-admin`의 Render 설정 수정

Render 대시보드 > `daroli-admin` > **Settings**에서 다음을 점검/수정합니다.

1. **Build Command**:
   ```bash
   npm install && npm run build
   ```
2. **Start Command**:
   ```bash
   npx next start -p $PORT -H 0.0.0.0
   ```
3. **Environment Variables**:
   * `NEXT_PUBLIC_API_URL`: 백엔드 Render 배포 주소 (예: `https://dolbom-service.onrender.com`)
   * `NEXT_PUBLIC_USE_REAL_API`: `true` (백엔드가 연결되었을 때) 또는 백엔드 배포 전까지 임시 확인을 위해 `false` (Mock 모드)

> **💡 백엔드 배포 전 화면을 먼저 확인하고 싶다면?**
> `daroli-admin`의 환경변수에 `NEXT_PUBLIC_USE_REAL_API=false`를 주면 가짜 데이터(Mock)로 동작하므로 백엔드 없이도 관리자 대시보드 화면을 바로 둘러볼 수 있습니다.

---

### 2단계: 백엔드 API (`dolbom-service`) Render 신규 배포

관리자 대시보드가 실제 동작하려면 백엔드와 데이터베이스가 Render에 함께 배포되어야 합니다.

#### A. PostgreSQL 데이터베이스 생성
1. Render 대시보드 > **New +** > **PostgreSQL** 클릭
2. Name: `darori-db`
3. 생성 완료 후 **Internal Database URL** (또는 External Database URL) 복사

#### B. `dolbom-service` Web Service 생성
1. Render 대시보드 > **New +** > **Web Service** 클릭
2. GitHub 저장소: `tech4impact-team-porori/dolbom-service` 선택
3. 설정값 입력:
   * **Root Directory**: 빈칸 또는 `.`
   * **Runtime**: `Node`
   * **Build Command**:
     ```bash
     pnpm install && pnpm --filter api build && pnpm --filter api prisma:migrate:deploy && pnpm --filter api prisma:seed
     ```
   * **Start Command**:
     ```bash
     pnpm --filter api start
     ```
4. **Environment Variables (환경변수)** 등록:
   * `DATABASE_URL`: 위에서 생성한 PostgreSQL 연결 URL
   * `API_PORT`: `10000` (Render 포트)
   * `WEB_ORIGIN`: `https://daroli-admin.onrender.com`
   * `COOKIE_SECURE`: `true` (HTTPS 필수 - `SameSite=None; Secure` 쿠키 적용)
   * `SESSION_TTL_DAYS`: `14`
   * `SEED_DEMO_PASSWORD`: 초기 관리자 비밀번호 (예: `admin1234!`)

---

## 4. 최종 연결 확인 체크리스트

- [ ] 백엔드 헬스체크 정상 응답 확인: `GET https://<dolbom-backend>.onrender.com/health` -> `{"status":"ok"}`
- [ ] `daroli-admin` 환경변수의 `NEXT_PUBLIC_API_URL`을 위 백엔드 주소로 지정 후 재배포 (Manual Deploy > Clear build cache & deploy)
- [ ] `https://daroli-admin.onrender.com` 접속 시 로그인 화면(`/login`)으로 정상 리다이렉트
- [ ] `admin@example.com` / `SEED_DEMO_PASSWORD`로 로그인 후 대시보드 정상 진입 확인
