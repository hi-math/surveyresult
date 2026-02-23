# Firebase 연결 및 환경 변수 설정 가이드

이 문서는 Firebase Realtime Database 연결 방법과 환경 변수 설정 방법을 설명합니다.

---

## 1. 환경 변수 설정 방법

### 1-1. 로컬 개발용 `.env.local` 만들기

프로젝트 **루트 디렉터리**에 `.env.local` 파일을 생성합니다.

```
c:\Users\PC\Documents\cording\surveyResult\.env.local
```

이 파일은 Git에 올리지 않습니다 (`.gitignore`에 `.env*`가 포함되어 있음).

### 1-2. 필요한 변수 복사

`.env.example` 파일을 복사해 `.env.local`로 저장한 뒤, 아래 값들을 채웁니다.

```powershell
# PowerShell에서 예시 파일 복사
Copy-Item .env.example .env.local
```

또는 직접 `.env.local` 파일을 만들고 아래 내용을 넣습니다.

---

## 2. 환경 변수 목록 및 설명

### 로그인용 (비밀번호)

| 변수명 | 설명 | 예시 |
|--------|------|------|
| `NEXT_PUBLIC_LOGIN_PASSWORD` | 메인 페이지 접근용 비밀번호. 입력한 값과 일치하면 로그인됩니다. | `mySecret123` |

- **주의**: `NEXT_PUBLIC_` 로 시작하는 변수는 브라우저 번들에 포함되어 사용자에게 노출될 수 있습니다.  
  강한 보안이 필요하면, 나중에 서버 API에서 비밀번호를 검증하도록 바꾸는 것을 권장합니다.

### Firebase (Realtime Database)

Firebase 콘솔에서 **프로젝트 설정 > 일반 > 내 앱** 에서 확인할 수 있습니다.

| 변수명 | 설명 | 어디서 확인 |
|--------|------|-------------|
| `NEXT_PUBLIC_FIREBASE_API_KEY` | 웹 API 키 | Firebase 콘솔 > 프로젝트 설정 > 일반 |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | 인증 도메인 (보통 `프로젝트ID.firebaseapp.com`) | 위와 동일 |
| `NEXT_PUBLIC_FIREBASE_DATABASE_URL` | **Realtime Database URL** (필수) | Firebase 콘솔 > Realtime Database > URL |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | 프로젝트 ID | 프로젝트 설정 > 일반 |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | Storage 버킷 (선택) | 위와 동일 |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | 메시징 발신자 ID (선택) | 위와 동일 |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | 앱 ID | 위와 동일 |

**.env.local 예시 (실제 값으로 채우기):**

```env
NEXT_PUBLIC_LOGIN_PASSWORD=원하는비밀번호

NEXT_PUBLIC_FIREBASE_API_KEY=AIza...
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
NEXT_PUBLIC_FIREBASE_DATABASE_URL=https://your-project-default-rtdb.firebaseio.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=your-project
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=your-project.appspot.com
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=123456789
NEXT_PUBLIC_FIREBASE_APP_ID=1:123456789:web:abcdef
```

### 1-3. 환경 변수 적용 (Next.js)

- **로컬**: `.env.local` 수정 후 **개발 서버를 다시 실행**해야 반영됩니다.  
  `npm run dev` 를 중지했다가 다시 실행하세요.
- **배포 (Vercel 등)**: 해당 서비스의 "Environment Variables" 설정 화면에 위 변수들을 그대로 입력합니다.  
  `NEXT_PUBLIC_` 변수는 빌드 시점에 포함되므로, 빌드 전에 설정되어 있어야 합니다.

---

## 3. Firebase 데이터베이스 연결 방법

### 3-1. Firebase 프로젝트 만들기

1. [Firebase Console](https://console.firebase.google.com/) 접속
2. **프로젝트 추가** 로 새 프로젝트 생성 (또는 기존 프로젝트 선택)
3. 필요 시 Google 로그인으로 계정 연결

### 3-2. Realtime Database 사용 설정

1. Firebase 콘솔 왼쪽 메뉴에서 **빌드 > Realtime Database** 선택
2. **데이터베이스 만들기** 클릭
3. 위치 선택 (예: `asia-northeast3` 서울)
4. **보안 규칙** 설정:
   - 개발 단계: 아래 규칙으로 **읽기/쓰기 허용** (운영 시에는 반드시 제한할 것)
   - 이 프로젝트는 `surveyData` 경로만 사용하므로, 해당 경로만 열어두는 것을 권장:

```json
{
  "rules": {
    "surveyData": {
      ".read": true,
      ".write": true
    }
  }
}
```

5. 생성 후 상단에 나오는 **데이터베이스 URL** 을 복사해  
   `NEXT_PUBLIC_FIREBASE_DATABASE_URL` 에 넣습니다.  
   예: `https://your-project-default-rtdb.firebaseio.com`

### 3-3. 웹 앱 등록 및 설정 값 복사

1. Firebase 콘솔 **프로젝트 설정** (톱니바퀴) > **일반** 탭
2. 아래로 내려가 **내 앱** 에서 **</> (웹)** 아이콘 클릭
3. 앱 닉네임 입력 후 **앱 등록**
4. 나오는 `firebaseConfig` 객체에서 다음 값을 복사해 `.env.local` 에 넣습니다.
   - `apiKey` → `NEXT_PUBLIC_FIREBASE_API_KEY`
   - `authDomain` → `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`
   - `databaseURL` → `NEXT_PUBLIC_FIREBASE_DATABASE_URL`  
     (Realtime Database 페이지의 URL과 동일해야 함)
   - `projectId` → `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
   - `storageBucket` → `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`
   - `messagingSenderId` → `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`
   - `appId` → `NEXT_PUBLIC_FIREBASE_APP_ID`

### 3-4. 이 프로젝트에서의 데이터 경로

- 코드에서는 Realtime Database의 **`surveyData`** 경로를 사용합니다.
- Firebase 콘솔 > Realtime Database 에서 `surveyData` 아래에 데이터가 쌓입니다.
- 다른 경로를 쓰고 싶다면 `src/app/main/MainDashboard.tsx` 안의 `DATA_PATH` 상수를 수정하면 됩니다.

---

## 4. 동작 확인 순서

1. `.env.local` 에 로그인 비밀번호와 Firebase 변수 모두 입력
2. `npm run dev` 로 개발 서버 실행 (변수 수정 후에는 서버 재시작)
3. 브라우저에서 `http://localhost:3000` 접속
4. 로그인 화면에서 `NEXT_PUBLIC_LOGIN_PASSWORD` 에 넣은 비밀번호 입력 후 로그인
5. 메인 페이지에서 데이터 목록이 보이고, 추가/수정/삭제가 되면 연결이 정상입니다.
6. Firebase 콘솔 > Realtime Database 에서 `surveyData` 노드가 생성·변경되는지 확인

---

## 5. 문제 해결

| 증상 | 확인할 것 |
|------|------------|
| 로그인되지 않음 | `NEXT_PUBLIC_LOGIN_PASSWORD` 가 .env.local에 있고, 서버 재시작 후 같은 값으로 입력했는지 확인 |
| "Firebase 환경 변수가 설정되지 않았습니다" | `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_DATABASE_URL` 이 비어 있지 않은지 확인 |
| **"데이터를 불러오는 데 시간이 너무 걸립니다"** | **Realtime Database 규칙**에서 `surveyData` 읽기가 허용되는지 확인 (아래 5-1 참고) |
| "권한 거부" / 403 | Realtime Database 규칙에서 해당 경로(`surveyData`) 읽기/쓰기가 허용되는지 확인 |
| 데이터가 안 보임 | Firebase 콘솔에서 같은 프로젝트·같은 Database URL 인지, `surveyData` 경로에 데이터가 있는지 확인 |

### 5-1. "데이터를 불러오는 데 시간이 너무 걸립니다" 해결 (규칙 수정)

이 메시지는 Realtime Database에 **읽기 규칙**이 없거나 막혀 있을 때 자주 나타납니다. 아래 순서대로 적용하세요.

1. [Firebase 콘솔](https://console.firebase.google.com/) → 프로젝트 선택
2. 왼쪽 메뉴 **빌드** → **Realtime Database** 클릭
3. 상단 **규칙** 탭 클릭
4. 규칙을 아래와 같이 **전부 교체**한 뒤 **게시** 버튼 클릭

```json
{
  "rules": {
    "surveyData": {
      ".read": true,
      ".write": true
    }
  }
}
```

5. 브라우저에서 설문 앱 페이지를 **새로고침** (F5) 후 다시 시도

프로젝트 루트의 `database.rules.json` 파일에도 같은 내용이 있으므로, Firebase CLI로 배포할 때 참고할 수 있습니다.

이후 보안 규칙을 엄격하게 바꾸려면 [Firebase 보안 규칙 문서](https://firebase.google.com/docs/database/security)를 참고하세요.
