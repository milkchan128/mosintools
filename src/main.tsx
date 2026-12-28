import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css'
import './styles/tokens.css'
import './styles/base.css'
import './styles/controls.css'
import './styles/shell.css'
import './styles/progress.css'
import './styles/home.css'
import './styles/wizard.css'
import './styles/windows.css'
import './styles/stages.css'
import './styles/pages.css'
import './styles/cover.css'
import { Boot } from './Boot'
import { watchCrashes } from './services/telemetry'

watchCrashes()

// 새로 고침하면 진행 중인 작업을 화면이 잃어버리므로 브라우저 단축키와 메뉴를 막는다.
if (import.meta.env.PROD) {
  window.addEventListener('keydown', (e) => {
    if (e.key === 'F5' || (e.ctrlKey && ['r', 'p'].includes(e.key.toLowerCase()))) e.preventDefault()
  })
  window.addEventListener('contextmenu', (e) => {
    if (!(e.target as Element).closest('input, pre, code, .log')) e.preventDefault()
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Boot />
  </StrictMode>,
)
