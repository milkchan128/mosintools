## Development Map

### Structure
```
src/                     # 화면 (React)
├─ Boot.tsx              # PC 읽기, 자동 업데이트, 이어하기 판단
├─ core/                 # React와 무관한 로직 (작업 큐, 디스크 계획, 응답 파일, 검사)
├─ services/
│  ├─ api.ts             # Rust 명령 호출 지점
│  ├─ isoReader.ts       # ISO(UDF) → install.wim/esd 정보
│  └─ updater.ts         # 앱 업데이트
├─ state/                # device(PC 정보), SetupContext(선택·단계·큐), UiContext
├─ data/                 # catalog(winget 앱), prefs(설정과 적용 명령)
├─ assets/apps/          # 앱 아이콘 (파일 이름 = winget ID)
├─ screens/, components/, styles/
src-tauri/
├─ src/main.rs           # 명령 등록, 작업 잠금, 로그
├─ src/system.rs         # PC·디스크·드라이버 읽기, 설치 불가 디스크 판단
├─ src/prepare.rs        # 재부팅 전 준비 5단계, 취소, 재부팅
├─ src/finish.rs         # 새 Windows 뒷정리, Windows Update 드라이버
├─ src/packages.rs       # winget
└─ installer-hooks.nsh   # 재설치용 설치 파일 보관
crates/
├─ plan/                 # 앱과 WinPE가 공유하는 plan.json 형식
└─ pe/                   # mosin-pe.exe: 포맷, 이미지 적용, 부팅 설정 (GDI 화면)
updates/                 # latest.json(업데이트 주소), 릴리스 노트
scripts/sign-update.mjs  # 릴리스 파일 서명 → latest.json
prototype/               # 이전 화면 프로토타입 (빌드와 무관)
```

### Flow
- 준비: 마법사 → SetupContext → start_prepare → verify → copy-iso → drivers → environment → reboot
- 설치: 지금 재부팅 → BCD bootsequence → WinPE(mosin-pe) → plan.json → 포맷 → DISM → bcdboot
- 이어하기: unattend FirstLogonCommands → 앱 설치·실행 → resume.json → 뒷정리 → 드라이버 → 앱
- 릴리스: 태그 v* → Actions 빌드·게시 → `release:sign` → latest.json 푸시 → 앱 자동 업데이트

### Dependencies
- Tauri 2 (updater, dialog, process, single-instance): 앱, 업데이트
- windows-sys: WinPE 화면과 디스크 조회
- React, Vite, lucide-react, pretendard: 화면
- Windows 내장 도구: DISM, bcdedit, bcdboot, diskpart, pnputil, winget

### Decisions & Constraints
- UEFI, GPT, x64만 지원하고 나머지는 시작 전에 차단
- "지금 재부팅" 전에는 자료와 기본 부팅 설정을 바꾸지 않고, 모두 되돌릴 수 있어야 함
- 포맷 대상은 디스크 번호가 아니라 GPT GUID와 크기로 확인
- 지금 부팅에 쓰는 EFI 파티션은 전체 삭제여도 유지
- 포맷 직전 기본 부팅을 WinPE로 바꿔 전원이 꺼져도 이어짐
- mosin-pe는 WinPE가 아니면 바로 종료, crt-static 필수
- 앱보다 mosin-pe를 먼저 release로 빌드 (앱 안에 포함)
- 응답 파일에 디스크 삭제 명령 금지, 비밀번호는 로그·resume.json에 남기지 않음
- 외부 명령의 안내 문구는 언어마다 달라 종료 코드와 GUID만 해석
- 재설치 준비·이어하기 중에는 앱 업데이트 금지
- 서명 키는 저장소와 CI에 올리지 않음, 버전은 package.json과 Cargo.toml 함께 수정
- catalog에 앱을 추가하면 같은 ID의 아이콘도 추가
- 재설치 시험은 가상 머신에서만
- 색: 보라 = 선택·새로 설치, 빨강 = 삭제·오류, 값은 `tokens.css`만 사용
- 시각은 `core/format.ts`에서 Asia/Seoul로 표시
