import { FileText, Folder, Image, FileCog, Search, Grid2x2, AppWindow } from 'lucide-react'
import type { SetupConfig } from '../../types'

const files = [
  { name: '회사 자료', ext: '', icon: Folder },
  { name: '견적서', ext: '.docx', icon: FileText },
  { name: '제주 여행', ext: '.jpg', icon: Image },
]

/** 왼쪽에서 고른 설정이 새 Windows에서 어떻게 보이는지 바로 보여 주는 작은 바탕 화면 */
export function DesktopPreview({ prefs }: { prefs: SetupConfig['prefs'] }) {
  return (
    <figure className="preview-wrap">
      <div
        className="desktop"
        data-dark={prefs.darkMode || undefined}
        data-left={prefs.taskbarLeft || undefined}
        data-ext={prefs.showExtensions || undefined}
        data-hidden={prefs.showHidden || undefined}
        role="img"
        aria-label={`설정 미리보기: ${prefs.darkMode ? '다크' : '라이트'} 모드, 작업 표시줄 ${
          prefs.taskbarLeft ? '왼쪽' : '가운데'
        } 정렬, 확장명 ${prefs.showExtensions ? '표시' : '숨김'}, 숨김 파일 ${
          prefs.showHidden ? '표시' : '숨김'
        }`}
      >
        <div className="desktop-window">
          <div className="desktop-title">문서</div>
          <ul>
            {files.map(({ name, ext, icon: Icon }) => (
              <li key={name}>
                <Icon />
                <span>
                  {name}
                  <span className="desktop-ext">{ext}</span>
                </span>
              </li>
            ))}
            <li className="desktop-hidden">
              <FileCog />
              <span>
                desktop<span className="desktop-ext">.ini</span>
              </span>
            </li>
          </ul>
        </div>
        <div className="desktop-taskbar">
          <span className="desktop-icons">
            <Grid2x2 />
            {!prefs.hideSearch && <Search />}
            <Folder />
            <AppWindow />
          </span>
        </div>
      </div>
      <figcaption className="hint">화면과 탐색기 설정을 바꾸면 여기에 바로 보입니다.</figcaption>
    </figure>
  )
}
