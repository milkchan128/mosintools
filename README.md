# MosinTools

USB 없이 Windows를 다시 설치하고, 쓰던 앱과 드라이버까지 이어서 설치하는 프로그램입니다.

[최신 버전 받기](https://github.com/milkchan128/mosintools/releases/latest)

## 사용할 수 있는 PC

- 64비트 인텔·AMD PC
- UEFI로 부팅하고 GPT 디스크를 쓰는 Windows 10 또는 11
- C:에 설치 파일을 잠시 둘 빈 공간(보통 15~25GB)

USB, SD 카드, 저장소 공간, 동적 디스크, MBR 디스크에는 설치할 수 없습니다.

## 사용 방법

1. Microsoft에서 받은 Windows 설치 ISO를 고르고 에디션을 선택합니다.
2. 계정과 설정, 함께 설치할 앱, 드라이버 방법을 정합니다.
3. 지울 디스크와 범위를 확인하고 시작합니다.
4. 준비가 끝나면 재부팅합니다. 그다음은 바탕 화면까지 자동으로 진행됩니다.
5. 새 Windows가 켜지면 MosinTools가 화면 전체에 열려 드라이버와 앱을 이어서 설치합니다. 인터넷이 없으면 그 화면에서 Wi-Fi를 골라 연결할 수 있습니다.

**재부팅하기 전까지는 아무 자료도 지워지지 않으며, 취소하면 C:가 원래 크기로 돌아갑니다.** 재부팅한 뒤에는 되돌릴 수 없으니 중요한 자료는 먼저 백업해 주세요.

코드 서명 인증서가 없어서 설치할 때 SmartScreen 경고가 나올 수 있습니다.

## 정품 인증

‘정품 인증’ 탭에서 Windows 인증 상태를 확인하고, 메인보드에 저장된 키나 가지고 있는 제품 키로 인증할 수 있습니다. 제품 키는 MosinTools에 저장하지 않습니다.

## 개발

필요한 것: Node.js 22 이상, Rust(stable, MSVC), Visual Studio Build Tools의 C++ 도구

```powershell
npm ci
npm run dev      # 앱을 개발 모드로 실행
npm run build    # 설치 파일 만들기 (target/release/bundle/nsis)
npm test         # 화면 로직과 Rust 테스트
```

`npm run dev`로 연 앱도 실제 디스크를 다룹니다. 재설치 시험은 가상 머신에서 하세요. 앱은 관리자 권한이 필요하므로 관리자 터미널에서 실행합니다.

`npm test`는 `npm run build`를 한 번 실행한 뒤에 쓸 수 있습니다.

## 새 버전 내기

1. `package.json`과 `Cargo.toml`의 버전을 올리고 `updates/notes.md`를 고쳐 커밋합니다.
2. `v0.2.5`처럼 버전과 같은 태그를 푸시합니다. GitHub Actions가 설치 파일을 만들어 릴리스에 올립니다.
3. 릴리스가 올라오면 서명 키가 있는 PC에서 `npm run release:sign`을 실행합니다.
4. 만들어진 `updates/latest.json`을 main에 푸시하면 사용자에게 업데이트가 전달됩니다.

서명 키는 `%USERPROFILE%\.tauri\mosintools.key`에만 있습니다. 잃어버리면 이미 설치한 사용자에게 업데이트를 보낼 수 없으니 따로 백업해 두세요.

## 폴더

- `src/`: 화면 (React, TypeScript)
- `src-tauri/`: 앱 (Rust, Tauri)
- `crates/`: 재부팅 후 실행하는 설치 프로그램과 공용 형식
- `prototype/`: 실제 기능을 붙이기 전의 화면 프로토타입
