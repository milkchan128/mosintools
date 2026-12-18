import { useState } from 'react'
import type { ReactNode } from 'react'
import {
  ArrowDownUp,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Ban,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CirclePlus,
  ClipboardPaste,
  Copy,
  Ellipsis,
  ExternalLink,
  House,
  LayoutGrid,
  Minus,
  Monitor,
  Paintbrush,
  Plus,
  RotateCw,
  Scissors,
  Search,
  Square,
  SquareTerminal,
  Sun,
  Trash2,
  Volume2,
  Wifi,
  X,
} from 'lucide-react'
import { formatTrayClock } from '../../core/format'
import { activePrefs, isWindows11 } from '../../core/unattend'
import type { PrefKey, SetupConfig } from '../../types'
import {
  BinIcon,
  DriveIcon,
  EdgeIcon,
  ExplorerIcon,
  FolderIcon,
  PcIcon,
  PhotoIcon,
  PlaceIcon,
  StoreIcon,
  TaskViewIcon,
  Wallpaper,
  WindowsLogo,
  WordIcon,
} from './windowsArt'

const places = [
  { place: 'desktop', name: '바탕 화면' },
  { place: 'downloads', name: '다운로드' },
  { place: 'documents', name: '문서' },
  { place: 'pictures', name: '사진' },
] as const

const files = [
  { name: '견적서', ext: '.docx', Icon: WordIcon, folder: '문서' },
  { name: '제주 여행', ext: '.jpg', Icon: PhotoIcon, folder: '사진' },
]

const modernMenu: (readonly [ReactNode, string, boolean?] | null)[] = [
  [<LayoutGrid />, '보기', true],
  [<ArrowDownUp />, '정렬 기준', true],
  [<RotateCw />, '새로 고침'],
  null,
  [<CirclePlus />, '새로 만들기', true],
  null,
  [<Monitor />, '디스플레이 설정'],
  [<Paintbrush />, '개인 설정'],
  null,
  [<SquareTerminal />, '터미널에서 열기'],
  [<ExternalLink />, '추가 옵션 표시'],
]

const classicMenu: typeof modernMenu = [
  [null, '보기(V)', true],
  [null, '정렬 기준(O)', true],
  [null, '새로 고침(E)'],
  null,
  [null, '붙여넣기(P)'],
  [null, '바로 가기 붙여넣기(S)'],
  null,
  [null, '새로 만들기(W)', true],
  null,
  [null, '디스플레이 설정(D)'],
  [null, '개인 설정(R)'],
]

interface DesktopPreviewProps {
  config: SetupConfig
  /** 지금 살펴보는 설정. 우클릭 메뉴처럼 눌러야 보이는 화면을 열어 준다. */
  focusKey?: PrefKey
}

/** 고른 설정이 새 Windows에서 어떻게 보이는지 실제 바탕 화면 모양으로 보여 준다. */
export function DesktopPreview({ config, focusKey }: DesktopPreviewProps) {
  const [clock] = useState(() => formatTrayClock(new Date()))
  const on = new Set(activePrefs(config).map((item) => item.key))
  const win10 = !isWindows11(config)
  const dark = on.has('darkMode')
  const left = win10 || on.has('taskbarLeft')
  const widgets = !win10 && !on.has('disableWidgets')
  const menuOpen = focusKey === 'classicMenu'
  const classic = on.has('classicMenu')
  const ext = (value: string) => on.has('showExtensions') && <span className="win-ext">{value}</span>

  const label = [
    `${win10 ? 'Windows 10' : 'Windows 11'} 미리보기: ${dark ? '다크' : '라이트'} 모드`,
    `작업 표시줄 ${left ? '왼쪽' : '가운데'} 정렬`,
    `확장명 ${on.has('showExtensions') ? '표시' : '숨김'}`,
    `숨김 파일 ${on.has('showHidden') ? '표시' : '숨김'}`,
    `탐색기 첫 화면 ${on.has('openThisPc') ? '내 PC' : '홈'}`,
    `검색 상자 ${on.has('hideSearch') ? '숨김' : '표시'}`,
    `작업 보기 단추 ${on.has('hideTaskView') ? '숨김' : '표시'}`,
    !win10 && `위젯 ${widgets ? '표시' : '숨김'}`,
    menuOpen && `${classic ? '예전' : '새'} 우클릭 메뉴`,
  ]
    .filter(Boolean)
    .join(', ')

  return (
    <div
      className="win"
      role="img"
      aria-label={label}
      data-dark={dark || undefined}
      data-win10={win10 || undefined}
    >
      <div className="win-screen" aria-hidden="true">
        <Wallpaper dark={dark} win10={win10} />

        <ul className="win-shortcuts">
          <li>
            <BinIcon />
            <span>휴지통</span>
          </li>
          {files.map(({ name, ext: value, Icon }) => (
            <li key={name}>
              <Icon />
              <span>
                {name}
                {ext(value)}
              </span>
            </li>
          ))}
          {on.has('showHidden') && (
            <li className="win-hidden">
              <FolderIcon />
              <span>숨긴 폴더</span>
            </li>
          )}
        </ul>

        <div className="win-window" data-away={menuOpen || undefined}>
          <Explorer thisPc={on.has('openThisPc')} win10={win10} ext={ext} />
        </div>

        {menuOpen && (
          <ul className="win-menu" data-classic={classic || undefined} key={String(classic)}>
            {(classic ? classicMenu : modernMenu).map((item, i) =>
              item ? (
                <li key={item[1]}>
                  <span className="win-menu-icon">{item[0]}</span>
                  {item[1]}
                  {item[2] && <ChevronRight />}
                </li>
              ) : (
                <li key={i} className="win-menu-line" />
              ),
            )}
          </ul>
        )}

        <div className="win-taskbar" data-left={left || undefined}>
          {widgets && (
            <span className="win-widget">
              <Sun />
              <span>
                12°C
                <small>맑음</small>
              </span>
            </span>
          )}
          <span className="win-apps">
            <span className="win-app">
              <WindowsLogo />
            </span>
            {!on.has('hideSearch') && (
              <span className="win-search">
                <Search />
                {win10 ? '검색하려면 여기에 입력하십시오.' : '검색'}
              </span>
            )}
            {!on.has('hideTaskView') && (
              <span className="win-app">
                <TaskViewIcon />
              </span>
            )}
            <span className="win-app" data-open={!menuOpen || undefined}>
              <ExplorerIcon />
            </span>
            <span className="win-app">
              <EdgeIcon />
              {focusKey === 'taskbarEndTask' && (
                <ul className="win-menu win-jump">
                  <li>
                    <span className="win-menu-icon">
                      <EdgeIcon />
                    </span>
                    Microsoft Edge
                  </li>
                  {on.has('taskbarEndTask') && (
                    <li className="win-menu-new">
                      <span className="win-menu-icon">
                        <Ban />
                      </span>
                      작업 끝내기
                    </li>
                  )}
                  <li>
                    <span className="win-menu-icon">
                      <X />
                    </span>
                    창 닫기
                  </li>
                </ul>
              )}
            </span>
            <span className="win-app">
              <StoreIcon />
            </span>
          </span>
          <span className="win-tray">
            <ChevronUp />
            <span>{config.language.startsWith('ko') ? '가' : 'A'}</span>
            <Wifi />
            <Volume2 />
            <span className="win-clock">
              {clock.time}
              <br />
              {clock.date}
            </span>
          </span>
        </div>
      </div>
    </div>
  )
}

interface ExplorerProps {
  thisPc: boolean
  win10: boolean
  ext: (value: string) => ReactNode
}

function Explorer({ thisPc, win10, ext }: ExplorerProps) {
  const home = win10 ? '즐겨찾기' : '홈'
  const here = thisPc ? '내 PC' : home
  const HereIcon = thisPc ? <PcIcon /> : win10 ? <FolderIcon /> : <House />

  return (
    <>
      <div className="win-titlebar">
        <span className="win-tab">
          {HereIcon}
          {win10 ? (thisPc ? '내 PC' : '파일 탐색기') : here}
          {!win10 && <X />}
        </span>
        {!win10 && <Plus />}
        <span className="win-caption">
          <Minus />
          <Square />
          <X />
        </span>
      </div>
      {win10 && (
        <div className="win-ribbon">
          <b>파일</b>
          {(thisPc ? ['컴퓨터', '보기'] : ['홈', '공유', '보기']).map((name) => (
            <span key={name}>{name}</span>
          ))}
        </div>
      )}
      <div className="win-nav">
        <ArrowLeft />
        <ArrowRight />
        <ArrowUp />
        {!win10 && <RotateCw />}
        <span className="win-address">
          {HereIcon}
          <ChevronRight />
          {here}
        </span>
        <span className="win-find">
          {here} 검색
          <Search />
        </span>
      </div>
      {!win10 && (
        <div className="win-commands">
          <CirclePlus />
          <span>새로 만들기</span>
          <ChevronDown />
          <i />
          <Scissors />
          <Copy />
          <ClipboardPaste />
          <Trash2 />
          <i />
          <ArrowDownUp />
          <span>정렬</span>
          <LayoutGrid />
          <span>보기</span>
          <Ellipsis />
        </div>
      )}
      <div className="win-body">
        <ul className="win-side">
          <li data-here={!thisPc || undefined}>
            {win10 ? <FolderIcon /> : <House />}
            {home}
          </li>
          {places.map(({ place, name }) => (
            <li key={place}>
              <PlaceIcon place={place} />
              {name}
            </li>
          ))}
          <li className="win-side-pc" data-here={thisPc || undefined}>
            <PcIcon />내 PC
          </li>
        </ul>
        {/* 첫 화면이 바뀌면 새로 열린 것처럼 다시 나타난다. */}
        <div className="win-content" key={here}>
          {thisPc ? (
            <>
              <h3>
                <ChevronDown />
                장치 및 드라이브
              </h3>
              <ul className="win-drives">
                <li>
                  <DriveIcon system />
                  <span>
                    로컬 디스크 (C:)
                    <span className="win-usage" data-size="low" />
                    <small>476GB 중 391GB 사용 가능</small>
                  </span>
                </li>
                <li>
                  <DriveIcon />
                  <span>
                    자료 (D:)
                    <span className="win-usage" />
                    <small>931GB 중 402GB 사용 가능</small>
                  </span>
                </li>
              </ul>
            </>
          ) : (
            <>
              <h3>
                <ChevronDown />
                {win10 ? '자주 사용하는 폴더' : '빠른 액세스'}
              </h3>
              <ul className="win-places">
                {places.map(({ place, name }) => (
                  <li key={place}>
                    <PlaceIcon place={place} />
                    <span>
                      {name}
                      <small>로컬에 저장됨</small>
                    </span>
                  </li>
                ))}
              </ul>
              <h3>
                <ChevronDown />
                {win10 ? '최근에 사용한 파일' : '최근 항목'}
              </h3>
              <ul className="win-recent">
                {files.map(({ name, ext: value, Icon, folder }) => (
                  <li key={name}>
                    <Icon />
                    <span>
                      {name}
                      {ext(value)}
                    </span>
                    <small>{folder}</small>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
    </>
  )
}
