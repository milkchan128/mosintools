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
import { App } from './App'
import { SetupProvider } from './state/SetupContext'
import { UiProvider } from './state/UiContext'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <UiProvider>
      <SetupProvider>
        <App />
      </SetupProvider>
    </UiProvider>
  </StrictMode>,
)
