# mosintools



USB 없이 Windows를 다시 설치하고, 쓰던 앱과 드라이버까지 이어서 설치하는 프로그램의 프론트엔드 프로토타입입니다.
실제 포맷, 재부팅, 다운로드, 설치는 실행하지 않으며 PC, 앱, 드라이버 정보는 모두 예시입니다.
재설치 첫 단계에서 선택한 ISO만 실제로 읽어 언어와 에디션을 보여 줍니다. 파일은 읽기만 하고 외부로 보내지 않습니다.
기본 설정 단계에서는 고른 내용으로 Windows 무인 설치 파일(`autounattend.xml`)을 실제로 만들어 저장할 수 있습니다. 이 파일에는 디스크를 지우는 명령이 들어가지 않습니다.

## 실행

```bash
npm install
npm run dev
```

| 명령 | 설명 |
| --- | --- |
| `npm run build` | 타입 검사 후 `dist/`에 빌드 |
| `npm run build:artifact` | 파일 하나로 열 수 있는 `dist-artifact/index.html` 빌드 |
| `npm test` | 단위 테스트 |

제목 표시줄의 ‘프로토타입’ 버튼에서 진행 속도와 오류 재현을 바꾸고, 원하는 설치 단계를 바로 열 수 있습니다.

## 실제 기능 연결

`src/services/installer.ts`의 `Installer`를 구현한 뒤 `src/state/SetupContext.tsx`에서 목업 대신 사용합니다.
