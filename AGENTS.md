## Development Map

### Structure
```
src/                     # 화면 (React)
├─ Boot.tsx              # PC 읽기, 자동 업데이트, 이어하기 판단
├─ core/                 # React와 무관한 로직 (작업 큐, 인터넷 대기, 디스크 계획, 응답 파일, 설정 파일, 모자이크)
├─ services/
│  ├─ api.ts             # Rust 명령 호출 지점
│  ├─ isoReader.ts       # ISO(UDF) → install.wim/esd 정보
│  └─ updater.ts, window.ts  # 앱 업데이트, 전체 화면 전환
├─ state/                # device(PC 정보), SetupContext(선택·단계·큐), isoDownload, UiContext
├─ i18n/                 # 언어 선택, 번역표 (messages = 화면, native = Rust 메시지)
├─ data/                 # catalog(설치할 앱), prefs(설정과 적용 명령)
├─ assets/apps/          # 앱 아이콘 (파일 이름 = catalog ID)
├─ assets/flags/         # 언어 국기 (파일 이름 = Lang, flag-icons MIT)
├─ screens/SetupCover.tsx  # 마무리 전체 화면 애니메이션, NetworkPanel(Wi-Fi) 표시
├─ components/Tutorial.tsx  # 실제 위치를 비추는 사용 방법 (data-tour, core/tour.ts)
├─ components/About.tsx  # 버전·커밋·GitHub 링크 (메뉴 아래, 설정)
├─ components/Consent.tsx, services/telemetry.ts  # 정보 제공 동의 팝업, 기록 보내기
├─ installer/             # 설치 창 화면 (installer.html, Scene = CSS 애니메이션)
├─ screens/, components/, styles/
src-tauri/
├─ src/main.rs           # 명령 등록, 작업 잠금, 로그
├─ src/system.rs         # PC·디스크·드라이버 읽기, 설치 불가 디스크 판단
├─ src/iso.rs            # Windows ISO 주소 찾기, 이어받기, 해시 확인
├─ src/prepare.rs        # 재부팅 전 준비 5단계, 취소, 재부팅
├─ src/finish.rs         # 새 Windows 뒷정리, Windows Update 드라이버
├─ src/desktop.rs        # 탐색기 확인, 다시 열기, GitHub 링크 열기
├─ src/wifi.rs           # Wi-Fi 목록·연결, 위치 권한
├─ src/activation.rs     # 정품 인증 상태, 제품 키 등록
├─ src/packages.rs       # winget, 인터넷 확인
├─ src/telemetry.rs      # 동의 확인, 개인정보 가리기, 기록 전송
├─ src/github.rs         # winget에 없는 앱을 GitHub 릴리스에서 설치
└─ installer-hooks.nsh   # 재설치용 설치 파일 보관
installer/               # mosin-setup.exe: 설치 창, 안에 든 NSIS 실행, 동의 저장
relay/                   # Cloudflare Worker + D1: 기록 중계, 90일 보관
viewer/                  # 개발자용 기록 뷰어 (별도 Cargo 작업 공간, ui/ = 화면, store.rs = SQLite 통계)
crates/
├─ consent/              # 앱과 설치 창이 공유하는 consent.json
├─ plan/                 # 앱과 WinPE가 공유하는 plan.json 형식
└─ pe/                   # mosin-pe.exe: 포맷, 이미지 적용, 부팅 설정 (scene.rs = 애니메이션, i18n.rs = 번역)
updates/                 # latest.json(업데이트 주소), 릴리스 노트
scripts/sign-update.mjs  # 릴리스 파일 서명 → latest.json
scripts/pack-installer.mjs, smoke-installer.ps1  # 릴리스 파일 모으기, CI 설치 시험
.github/                 # 릴리스 빌드, 이슈 양식, README 그림(assets)
prototype/               # 이전 화면 프로토타입 (빌드와 무관)
```

### Flow
- ISO: 버전 선택 → 숨긴 창(Microsoft 다운로드 페이지) → 링크·SHA-256 → .part 이어받기 → 확인 → isoReader
- 준비: 마법사 → SetupContext → start_prepare → verify → copy-iso → drivers → environment → reboot
- 설치: 지금 재부팅 → BCD bootsequence → WinPE(mosin-pe) → plan.json → 포맷 → DISM → bcdboot
- 언어: 제목 표시줄 → i18n → start_prepare → mosin-language.txt(WinPE), resume.json(이어하기)
- 이어하기: unattend FirstLogonCommands → 앱 설치·실행 → resume.json → 바탕 화면 → 뒷정리 → 인터넷·Wi-Fi → 드라이버 → 앱
- 앱 설치: setup.exe(설치 창) → 동의 → NSIS `/S` → consent.json → 앱 실행
- 기록: track() → telemetry.rs(동의·가리기) → telemetry.jsonl → relay → viewer(SQLite)
- 릴리스: 태그 v* → Actions 빌드·설치 시험·게시 → `release:sign` → latest.json 푸시 → 앱 자동 업데이트

### Dependencies
- Tauri 2 (updater, dialog, process, single-instance): 앱, 업데이트
- reqwest(native-tls): ISO 다운로드
- windows-sys: WinPE 화면, 디스크 조회, Wi-Fi
- rusqlite: 뷰어 저장소
- Cloudflare Workers, D1: 기록 중계
- React, Vite, lucide-react, pretendard: 화면
- Windows 내장 도구: DISM, bcdedit, bcdboot, diskpart, pnputil, winget

### Decisions & Constraints
- UEFI, GPT, x64만 지원하고 나머지는 시작 전에 차단
- "지금 재부팅" 전에는 자료와 기본 부팅 설정을 바꾸지 않고, 모두 되돌릴 수 있어야 함
- ISO는 Microsoft 서버에서만 받고, 링크는 24시간만 유효해 저장하지 않음
- ISO는 Client 형식의 Windows 10·11 이미지만 허용 (에디션 이름의 Server로 판단 금지)
- 수정된 ISO(볼륨 이름·이미지 이름으로 판별)는 `originalOnly` 설정과 기본 앱 제외를 적용하지 않음
- ISO 창에는 앱 권한(capabilities)을 주지 않음, 기존 파일은 덮어쓰지 않음
- 포맷 대상은 디스크 번호가 아니라 GPT GUID와 크기로 확인
- 지금 부팅에 쓰는 EFI 파티션은 전체 삭제여도 유지
- 포맷 직전 기본 부팅을 WinPE로 바꿔 전원이 꺼져도 이어짐
- mosin-pe는 WinPE가 아니면 바로 종료, crt-static 필수
- 설정 파일(settingsFile.ts)에 비밀번호·제품 키·ISO·디스크 선택 금지, 불러올 때 아는 값만 허용
- 앱보다 mosin-pe를 먼저 release로 빌드 (앱 안에 포함)
- 응답 파일에 디스크 삭제 명령 금지, 비밀번호는 로그·resume.json에 남기지 않음
- 외부 명령의 안내 문구는 언어마다 달라 종료 코드와 GUID만 해석
- 재설치 준비·이어하기 중에는 앱 업데이트 금지
- consent.json이 없으면(답하기 전) 아무것도 보내지 않음, 스위치 기본값은 켜짐
- 보내는 항목을 바꾸면 ConsentFields.tsx, README의 정보 제공, worker.js를 함께 수정
- 중계 관리자 키(~/.mosintools/admin.key)는 저장소·앱에 넣지 않음, 기록은 서버와 뷰어 모두 90일 뒤 삭제
- 사람은 setup.exe, 자동 업데이트와 재설치 이어하기는 update.exe(NSIS)를 사용
- 뷰어는 GitHub 릴리스에 올리지 않음
- 서명 키는 저장소와 CI에 올리지 않음, 버전은 package.json과 Cargo.toml 함께 수정
- winget 해시가 자주 어긋나는 앱은 Microsoft Store ID(점 없음)로 catalog에 등록
- winget에 없는 앱은 catalog와 github.rs에 같은 ID로 등록, SHA-256이 맞는 무음 설치 파일만 실행
- catalog에 앱을 추가하면 같은 ID의 아이콘도 추가, 자동 설치가 안 되는 앱은 제외
- catalog는 일반 사용자용 앱 위주, 개발 도구는 기본만, winget에 남아 있어도 서비스가 끝난 앱은 제외
- 튜토리얼이 비추는 요소의 `data-tour` 이름을 바꾸면 Tutorial.tsx도 함께 수정
- 외부 링크는 desktop.rs의 정해 둔 GitHub 주소만, 탐색기로 일반 권한에서 열기
- 커밋 해시는 vite.config.ts가 빌드할 때 `__COMMIT__`로 넣음
- 새 Windows의 드라이버·앱 작업은 인터넷 연결 뒤에만 실행 (core/network.ts), 건너뛰기 금지
- 오류 코드는 20자 이내 (넘으면 중계가 묶음 전체를 거부), 자세한 값은 문구에 넣기
- 드라이버는 내려받기·설치 결과를 하나씩 확인하고 실패한 것만 재시도, 실제 오류 코드를 남김
- 탐색기를 끝내면 반드시 다시 열기 (taskkill 뒤에는 저절로 켜지지 않음)
- Edge를 막아도 앱이 쓰는 WebView2는 유지, Edge 제거 프로그램은 무인 실행 불가
- Wi-Fi 목록을 찾기 전에 위치 서비스를 켜고 마칠 때 원래대로, 비밀번호와 이름은 로그 금지
- 인터넷을 기다리는 동안에는 전체 화면의 맨 위 고정 해제 (설정·허용 창이 가려짐)
- 정품 인증은 사용자의 정품 키만 사용 (KMS 서버 지정·공개 키 인증 금지), 전체 키는 로그에 남기지 않음
- WinPE 화면은 WinPE 기본 DLL만 사용, 그리기가 느리면 간격을 늘림
- 재설치 시험은 가상 머신에서만
- 색: 보라 = 선택·새로 설치, 빨강 = 삭제·오류, 값은 `tokens.css`만 사용
- 번역 키는 한국어 원문, 새 문구는 `t()`로 감싸고 en·ja·zh를 모두 추가 (테스트가 확인)
- Rust 메시지는 한국어로 보내고 화면에서 `tm()`으로 번역, 문구를 바꾸면 native.ts도 수정
- 언어를 추가하면 i18n, prefs 기본값, iso.rs `picker`, plan 글꼴, pe i18n, NSIS 언어를 함께 수정
- 시각은 `core/format.ts`에서 Asia/Seoul로 표시
