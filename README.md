<p align="center">
  <img src=".github/assets/banner.svg" alt="MosinTools: USB 없이 Windows를 다시 설치하고, 쓰던 앱과 드라이버까지 이어서 설치합니다." width="100%">
</p>

<p align="center">
  <a href="https://github.com/milkchan128/mosintools/releases/latest"><img src="https://img.shields.io/github/v/release/milkchan128/mosintools?style=flat-square&label=%EB%B2%84%EC%A0%84&color=6b32c9" alt="최신 버전"></a>
  <a href="https://github.com/milkchan128/mosintools/actions/workflows/release.yml"><img src="https://img.shields.io/github/actions/workflow/status/milkchan128/mosintools/release.yml?style=flat-square&label=%EB%B9%8C%EB%93%9C" alt="빌드 상태"></a>
  <a href="https://github.com/milkchan128/mosintools/issues"><img src="https://img.shields.io/github/issues/milkchan128/mosintools?style=flat-square&label=%EC%9D%B4%EC%8A%88&color=6b32c9" alt="열린 이슈"></a>
  <img src="https://img.shields.io/badge/Windows-10%20%C2%B7%2011-141416?style=flat-square" alt="Windows 10, 11">
</p>

<p align="center">
  <a href="https://github.com/milkchan128/mosintools/releases/latest"><b>최신 버전 받기</b></a>
  &nbsp;·&nbsp; <a href="#사용-방법">사용 방법</a>
  &nbsp;·&nbsp; <a href="#문제가-생겼나요">문제 알리기</a>
  &nbsp;·&nbsp; <a href="#개발">개발</a>
</p>

USB를 만들거나 부팅 메뉴를 건드리지 않고 Windows를 다시 설치하는 프로그램입니다. Windows 버전과 설치할 앱을 고르고 재부팅하면, 새 Windows의 바탕 화면이 뜨고 앱과 드라이버가 설치될 때까지 알아서 이어집니다.

<p align="center">
  <img src=".github/assets/setup.webp" alt="새 Windows에서 드라이버와 앱을 차례로 설치하는 동안 보라색 로고 조각이 화면을 채우는 모습" width="880">
</p>

## 할 수 있는 일

- **Windows 바로 받기**: Windows 11과 10 가운데 고르면 Microsoft에서 최신 ISO를 받고, 원본과 같은 파일인지 확인합니다. Windows 언어는 한국어, 영어, 일본어, 중국어(간체) 가운데 고릅니다.
- **USB 없이 재설치**: 설치 파일을 디스크에 잠시 넣어 두고 재부팅합니다.
- **지울 곳을 직접 선택**: C:만 새로 설치하고 D:의 자료는 남길 수 있습니다. 시작하기 전에 지워질 영역을 그림으로 보여 드립니다.
- **무인 설치**: 계정, 언어, 개인정보 설정을 미리 정해 두면 설치 중에 누를 화면이 없습니다.
- **앱 95개 자동 설치**: 브라우저, AI, 메신저, 생산성, 개발, 게임, 커스터마이징 앱을 골라 두면 새 Windows에서 설치합니다.
- **드라이버 이어받기**: 지금 쓰는 드라이버를 그대로 옮기고, 빠진 것은 Windows Update에서 받습니다.
- **Windows 취향대로 설정**: 파일 확장명 표시, 광고 끄기, Edge 설치 막기 같은 설정을 미리 켜 둘 수 있습니다.
- **설정 저장과 불러오기**: 고른 앱, 계정, 세부 설정을 파일로 저장해 다음 재설치나 다른 PC에서 불러옵니다. 비밀번호와 제품 키는 저장하지 않습니다.
- **정품 인증**: 인증 상태를 확인하고, 메인보드에 저장된 키나 가지고 있는 정품 키로 인증합니다. 키는 MosinTools에 저장하지 않습니다.
- **4개 언어 지원**: 제목 표시줄의 국기 단추에서 한국어, English, 日本語, 简体中文을 바로 바꿀 수 있습니다. 재부팅한 뒤의 설치 화면도 고른 언어로 나옵니다.

재설치하지 않고 앱과 드라이버만 설치하거나 업데이트할 수도 있습니다.

## 화면

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/assets/home-dark.webp">
        <img src=".github/assets/home-light.webp" alt="홈 화면. C:에 새 Windows를 설치하고 D:는 유지하는 디스크 그림이 있습니다.">
      </picture>
      <br><sub>홈</sub>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/assets/apps-dark.webp">
        <img src=".github/assets/apps-light.webp" alt="설치하거나 업데이트할 앱을 분류별로 고르는 화면">
      </picture>
      <br><sub>앱 설치와 업데이트</sub>
    </td>
  </tr>
  <tr>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/assets/disk-dark.webp">
        <img src=".github/assets/disk-light.webp" alt="지울 디스크와 범위를 확인하는 화면. 지워질 C:가 빨간 빗금으로 표시됩니다.">
      </picture>
      <br><sub>지울 범위 확인</sub>
    </td>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/assets/activation-dark.webp">
        <img src=".github/assets/activation-light.webp" alt="Windows 정품 인증 상태와 제품 키를 확인하는 화면">
      </picture>
      <br><sub>정품 인증</sub>
    </td>
  </tr>
  <tr>
    <td colspan="2">
      <img src=".github/assets/winpe.webp" alt="재부팅한 뒤 Windows를 설치하는 화면. 진행률 42%와 포맷, 설치, 부팅 설정 단계가 보입니다.">
      <br><sub>재부팅한 뒤 설치 화면</sub>
    </td>
  </tr>
</table>

## 사용할 수 있는 PC

- 64비트 인텔·AMD PC
- UEFI로 부팅하고 GPT 디스크를 쓰는 Windows 10 또는 11
- C:에 설치 파일을 잠시 둘 빈 공간(보통 15~25GB). Windows를 C:에 받으면 ISO 크기(5~8GB)만큼 더 필요합니다.

USB, SD 카드, 저장소 공간, 동적 디스크, MBR 디스크에는 설치할 수 없습니다. 쓸 수 없는 PC나 디스크라면 시작하기 전에 알려 드립니다.

## 사용 방법

> [!WARNING]
> 재부팅해서 설치가 시작되면 고른 영역의 자료가 지워지고 되돌릴 수 없습니다. 중요한 자료는 외장 디스크나 클라우드에 먼저 백업해 주세요.

1. [최신 릴리스](https://github.com/milkchan128/mosintools/releases/latest)에서 `MosinTools_버전_x64-setup.exe`를 받아 설치합니다.
2. Windows 11이나 10을 골라 다운로드하고 에디션을 선택합니다. 이미 받아 둔 ISO 파일이 있으면 그것을 써도 됩니다. Windows 10과 11만 지원하며 Windows Server는 설치할 수 없습니다. tiny11처럼 수정된 ISO도 쓸 수 있지만 기본 앱 제외 같은 일부 세부 설정은 빠집니다.
3. 계정과 설정, 함께 설치할 앱, 드라이버 방법을 정합니다.
4. 지울 디스크와 범위를 확인하고 시작합니다.
5. 준비가 끝나면 재부팅합니다. 그다음은 바탕 화면까지 자동으로 진행됩니다.
6. 새 Windows가 켜지면 MosinTools가 화면 전체에 열려 드라이버와 앱을 이어서 설치합니다. 인터넷이 없으면 그 화면에서 Wi-Fi를 골라 연결할 수 있습니다. Windows가 Wi-Fi 목록을 보여 주려면 위치 서비스가 필요해서, 연결할 때까지만 자동으로 켰다가 원래대로 되돌립니다.

**재부팅하기 전까지는 아무 자료도 지워지지 않으며, 취소하면 C:가 원래 크기로 돌아갑니다.**

> [!NOTE]
> 코드 서명 인증서가 없어서 설치할 때 SmartScreen 경고가 나올 수 있습니다. 스마트 앱 컨트롤이 켜진 PC에서는 실행이 막힐 수도 있습니다. 설치 파일은 이 저장소의 릴리스에서만 받아 주세요.

## 문제가 생겼나요?

설치가 멈추거나 이상한 점이 있으면 **[이슈를 열어 주세요](https://github.com/milkchan128/mosintools/issues/new/choose)**. 사소한 것도 괜찮습니다.

- [버그 신고](https://github.com/milkchan128/mosintools/issues/new?template=bug.yml): 오류가 나거나 설명과 다르게 움직일 때
- [앱 추가 요청](https://github.com/milkchan128/mosintools/issues/new?template=app.yml): 목록에 없는 앱을 자동으로 설치하고 싶을 때
- [기능 제안](https://github.com/milkchan128/mosintools/issues/new?template=feature.yml): 있었으면 하는 기능이 떠올랐을 때

오류 화면의 `MT-`로 시작하는 코드와 `설정 → 로그 → 복사`로 복사한 내용을 함께 적어 주시면 원인을 훨씬 빨리 찾을 수 있습니다. 이슈는 누구나 볼 수 있으니 **제품 키, 비밀번호, 이름 같은 개인정보는 지우고 올려 주세요.**

## 정보 제공

문제를 찾아 고치는 데 쓰려고 오류와 사용 기록을 받습니다. 설치할 때 켜고 끌 수 있고, 예전 버전에서 업데이트했다면 처음 열 때 한 번 묻습니다. **답하기 전에는 아무것도 보내지 않으며**, `설정 → 정보 제공`에서 언제든 끌 수 있습니다.

- **보내는 내용**: 앱 버전과 언어, Windows 버전, 프로세서·메모리·그래픽 이름, 연 화면, 설치한 앱과 작업 결과, 로그와 오류
- **보내지 않는 내용**: 비밀번호, 제품 키, Wi-Fi 이름. 로그에 섞인 이름, 이메일, 파일 경로는 찾아서 가린 뒤에 보냅니다.
- **보관**: PC는 무작위 번호로만 구분합니다. 기록은 Cloudflare 서버와 개발자 PC에 보관하고 90일이 지나면 지웁니다. IP 주소는 저장하지 않습니다.

보내는 코드는 [`src-tauri/src/telemetry.rs`](src-tauri/src/telemetry.rs), 받는 코드는 [`relay/worker.js`](relay/worker.js)에서 볼 수 있습니다.

## 개발

필요한 것: Node.js 22 이상, Rust(stable, MSVC), Visual Studio Build Tools의 C++ 도구

```powershell
npm ci
npm run dev      # 앱을 개발 모드로 실행
npm run build    # 설치 파일 만들기 (target/release/installer)
npm test         # 화면 로직과 Rust 테스트
```

`npm test`는 `npm run build`를 한 번 실행한 뒤에 쓸 수 있습니다. 앱은 관리자 권한이 필요하므로 관리자 터미널에서 실행합니다.

> [!CAUTION]
> `npm run dev`로 연 앱도 실제 디스크를 다룹니다. 재설치 시험은 가상 머신에서 하세요.

| 폴더 | 내용 |
|---|---|
| `src/` | 화면 (React, TypeScript) |
| `src-tauri/` | 앱 (Rust, Tauri) |
| `installer/`, `src/installer/` | 설치 창 (안에 든 NSIS 설치 파일을 실행) |
| `crates/` | 재부팅 후 실행하는 설치 프로그램과 공용 형식 |
| `relay/` | 오류·사용 기록을 받아 두는 Cloudflare Worker |
| `viewer/` | 받은 기록을 보는 개발자용 앱 |
| `prototype/` | 실제 기능을 붙이기 전의 화면 프로토타입 |

<details>
<summary><b>기록 뷰어</b></summary>

```powershell
npm run viewer:build   # 설치 파일 만들기 (viewer/target/release/bundle/nsis)
npm run viewer:test    # 뷰어 테스트
cd relay; npx wrangler deploy   # 중계 서버 배포
```

뷰어는 `%USERPROFILE%\.mosintools\admin.key`의 관리자 키로 기록을 받습니다. 이 키는 Worker의 `ADMIN_KEY` 비밀 값과 같아야 하며, 저장소에 올리지 않습니다.

</details>

<details>
<summary><b>새 버전 내기</b></summary>

1. `package.json`과 `Cargo.toml`의 버전을 올리고 `updates/notes.md`를 고쳐 커밋합니다.
2. `v0.2.5`처럼 버전과 같은 태그를 푸시합니다. GitHub Actions가 설치 파일을 만들어 릴리스에 올립니다.
3. 릴리스가 올라오면 서명 키가 있는 PC에서 `npm run release:sign`을 실행합니다.
4. 만들어진 `updates/latest.json`을 main에 푸시하면 사용자에게 업데이트가 전달됩니다.

서명 키는 `%USERPROFILE%\.tauri\mosintools.key`에만 있습니다. 잃어버리면 이미 설치한 사용자에게 업데이트를 보낼 수 없으니 따로 백업해 두세요.

</details>

---

<sub>MosinTools는 Microsoft와 관련이 없는 개인 프로젝트입니다. 앱 이름과 아이콘의 권리는 각 회사에 있습니다.</sub>
