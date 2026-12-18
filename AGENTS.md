## Development Map

### Structure
```
brand/                   # 로고 원본 (마크, 가로형, 앱 아이콘)
src/
├─ App.tsx               # 창 구조, 화면 전환
├─ types.ts              # 공용 타입
├─ core/                 # React와 무관한 로직
│  ├─ taskQueue.ts       # 작업 순차 실행, 실패, 재시도
│  ├─ buildTasks.ts      # 선택 내용 → 작업 목록
│  ├─ diskPlan.ts        # 삭제 범위, 설치 후 파티션 계산
│  ├─ unattend.ts        # 설정 → autounattend.xml, 무인 여부 판단
│  ├─ windowsImage.ts    # ISO 안의 언어, 에디션 선택
│  └─ validate.ts, format.ts
├─ services/
│  ├─ isoReader.ts       # ISO(UDF) → install.wim/esd 정보 읽기
│  ├─ installer.ts       # 실제 설치 기능 연결 인터페이스
│  └─ mockInstaller.ts   # 시간만 흐르는 목업, 오류 시나리오
├─ state/
│  ├─ SetupContext.tsx   # 선택 내용, 단계(phase), 작업 큐, 로그
│  └─ UiContext.tsx      # 화면 이동, 테마, 알림
├─ data/                 # 목업 데이터, prefs(설정 문구와 적용 명령)
├─ components/           # 공용 UI (controls, progress, DiskStrip 등)
├─ screens/              # 홈, 준비, WinPE, 새 Windows, 관리, 설정
│  └─ wizard/            # 재설치 6단계, 설정 팝업(PrefGroups), Windows 미리보기
└─ styles/               # tokens(색·모션) → base → 영역별 CSS
```

### Flow
- ISO: 파일 선택 → readIso → chooseIso → SetupConfig(iso, imageIndex, language)
- 무인 설치: SetupConfig + prefs 명령 → buildUnattend → autounattend.xml 저장
- 재설치: 마법사(configure) → 준비(prepare) → WinPE(winpe) → 새 Windows(setup) → 홈
- 작업: SetupConfig → buildTasks → TaskQueue → Installer.runTask → useTasks → 화면

### Dependencies
- React, Vite, TypeScript: 화면과 빌드
- lucide-react: 아이콘
- pretendard: 글꼴
- vite-plugin-singlefile: `build:artifact` 단일 HTML 빌드

### Decisions & Constraints
- 실제 포맷, 재부팅, 다운로드, 설치를 실행하지 않는 프로토타입
- 모든 화면에 프로토타입 표시 유지
- 선택한 ISO는 읽기만 하고 필요한 부분만 읽음 (전체 로드 금지)
- 응답 파일에 디스크 삭제 명령(DiskConfiguration) 넣지 않음
- 비밀번호는 저장소, 로그, 미리보기에 남기지 않음
- 유효한 ISO가 없으면 재설치 1단계를 넘어가지 못함
- 설치 기능은 `Installer` 인터페이스로만 연결
- 디스크나 삭제 범위가 바뀌면 삭제 확인 체크 해제
- 색의 의미: 보라 = 선택·새로 설치, 빨강 = 삭제·오류, 나머지는 흑백
- 로고 형태는 `brand/mark.svg`와 `components/Mark.tsx`를 함께 수정
- 색과 모션 값은 `tokens.css` 변수만 사용 (Windows 미리보기 색만 `windows.css`)
- 미리보기의 Windows 배경과 아이콘은 직접 그린 SVG만 사용 (Microsoft 이미지 파일 금지)
- 움직임은 transform, opacity, clip-path, 색상만, 동작 줄이기 설정 준수
- 확인되지 않은 장치는 설치 결과와 분리해 표시
- 시각은 `core/format.ts`에서 Asia/Seoul로 표시
