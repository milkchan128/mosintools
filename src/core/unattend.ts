import { t } from '../i18n'
import { DEFAULT_USER_HIVE, prefItems } from '../data/prefs'
import type { CommandStage, PrefItem } from '../data/prefs'
import type { SetupConfig, WindowsArch } from '../types'
import { selectedImage } from './windowsImage'

/**
 * 에디션을 고르는 데만 쓰는 공개 설치용 키. 정품 인증은 되지 않는다.
 * 출처: github.com/cschneegans/unattend-generator (WindowsEdition.json)
 */
const installKeys: Record<string, string> = {
  Core: 'YTMG3-N6DKC-DKB77-7M9GH-8HVX7',
  CoreN: '4CPRK-NM3K3-X6XXQ-RXX86-WXCHW',
  CoreSingleLanguage: 'BT79Q-G7N6G-PGBYW-4YWX6-6F4BT',
  Professional: 'VK7JG-NPHTM-C97JM-9MPGT-3V66T',
  ProfessionalN: '2B87N-8KFHP-DKV6R-Y2C8J-PKCKT',
  Education: 'YNMGQ-8RYV3-4PGQ3-C8XTP-7CFBY',
  EducationN: '84NGF-MHBT6-FXBX8-QWJK7-DRR8H',
  ProfessionalEducation: '8PTT6-RNW4C-6V7J2-C2D3X-MHBPB',
  ProfessionalWorkstation: 'DXG7C-N36C4-C4HTG-X4T3X-2YV77',
  Enterprise: 'XGVPP-NMH47-7TTHJ-W3FW7-8HV2C',
}

const architectures: Record<WindowsArch, string> = { x86: 'x86', x64: 'amd64', ARM64: 'arm64' }

export const isWindows11 = (config: SetupConfig) => {
  const image = selectedImage(config)
  return !image || parseInt(image.build, 10) >= 22000
}

/** tiny11처럼 이미 손댄 ISO. 시스템 구성 요소를 빼거나 정책을 바꾸는 설정은 하지 않는다. */
export const isModifiedIso = (config: SetupConfig) => !!config.iso?.modified

/** 선택한 ISO에 없거나 쓸 수 없는 기능은 화면과 응답 파일에서 모두 뺀다. */
export const isAvailable = (item: PrefItem, config: SetupConfig) =>
  (!item.win11 || isWindows11(config)) && !(item.originalOnly && isModifiedIso(config))

/** 고른 값은 남겨 두어 원본 ISO로 바꾸면 다시 적용된다. */
export const removedApps = (config: SetupConfig): string[] => (isModifiedIso(config) ? [] : config.removeApps)

export const activePrefs = (config: SetupConfig): PrefItem[] =>
  prefItems.filter((item) => config.prefs[item.key] && isAvailable(item, config))

const userKey = (config: SetupConfig) => config.productKey.trim().toUpperCase()
const productKey = (config: SetupConfig) =>
  userKey(config) || installKeys[selectedImage(config)?.editionId ?? '']

/** 이 에디션은 공개 설치용 키가 없어서 USB로 설치할 때 제품 키 화면이 나온다. */
export const asksForKey = (config: SetupConfig) => !productKey(config)

/** 새 Windows에 처음 로그인하면 MosinTools를 설치하고 열어 남은 작업을 잇는다. */
const CONTINUE = [
  '"C:\\ProgramData\\MosinTools\\MosinTools-setup.exe" /S',
  'cmd.exe /c start "" "C:\\Program Files\\MosinTools\\MosinTools.exe"',
]

/** 첫 로그인 때 바꾼 화면 설정은 탐색기를 다시 열어야 보인다. */
export const refreshesDesktop = (config: SetupConfig) =>
  activePrefs(config).some((item) => item.commands.some((c) => c.stage === 'logon' && c.run.includes('HKCU')))

/** 설치 중에 사용자가 직접 해야 하는 일. 비어 있으면 완전 무인 설치다. */
export function manualSteps(config: SetupConfig): string[] {
  const steps: string[] = []
  if (!config.unattended) {
    return [...steps, t('지역과 키보드 확인'), t('네트워크 연결'), t('계정 만들기'), t('개인정보 설정')]
  }
  if (config.account === 'microsoft') steps.push(t('네트워크 연결'), t('Microsoft 계정 로그인'))
  else if (config.password && !config.autoLogon) steps.push(t('첫 로그인 비밀번호 입력'))
  return steps
}

/** 키보드 배열을 정하는 LayeredDriver 값. 일본어는 106/109키를 쓰고, 다른 언어에서는 정하지 않는다. */
export const layeredDriver = (config: Pick<SetupConfig, 'keyboard' | 'koreanKeyboard'>): number | null =>
  config.keyboard === 'ko-KR' ? Number(config.koreanKeyboard) : config.keyboard === 'ja-JP' ? 6 : null

type Node = [tag: string, content: string | Node[]]

const escapeXml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function render([tag, content]: Node, depth: number): string {
  const pad = '  '.repeat(depth)
  const close = `</${tag.split(' ')[0]}>`
  if (typeof content === 'string') return `${pad}<${tag}>${escapeXml(content)}${close}`
  return [`${pad}<${tag}>`, ...content.map((node) => render(node, depth + 1)), `${pad}${close}`].join('\n')
}

const ADD = 'wcm:action="add"'

const commandList = (wrapper: string, item: string, line: string, commands: string[]): Node[] =>
  commands.length
    ? [
        [
          wrapper,
          commands.map((command, i): Node => [
            `${item} ${ADD}`,
            [
              ['Order', String(i + 1)],
              [line, command],
            ],
          ]),
        ],
      ]
    : []

const runSynchronous = (commands: string[]) =>
  commandList('RunSynchronous', 'RunSynchronousCommand', 'Path', commands)

const removeApp = (id: string) =>
  `powershell.exe -NoProfile -Command "Get-AppxProvisionedPackage -Online | Where-Object DisplayName -eq '${id}' | Remove-AppxProvisionedPackage -Online"`

/**
 * Windows가 읽는 응답 파일을 만든다.
 * - usb: 설치 USB에 넣는 autounattend.xml
 * - app: MosinTools로 재설치할 때 쓰는 파일. 이미지는 이미 풀려 있으므로 설치 프로그램 설정(windowsPE)을 뺀다.
 * 다른 PC에서 쓰면 엉뚱한 디스크를 지울 수 있으므로 DiskConfiguration은 절대 넣지 않는다.
 */
export function buildUnattend(config: SetupConfig, target: 'usb' | 'app' = 'usb'): string {
  const image = selectedImage(config)
  if (!image) throw new Error(t('ISO를 선택해야 응답 파일을 만들 수 있습니다.'))

  const commands = activePrefs(config).flatMap((item) => item.commands)
  const at = (stage: CommandStage) => commands.filter((c) => c.stage === stage).map((c) => c.run)
  const local = config.unattended && config.account === 'local'
  const name = config.accountName.trim()
  const key = productKey(config)
  const keyboard = layeredDriver(config)
  const password: Node[] = [
    ['Value', config.password],
    ['PlainText', 'true'],
  ]
  const locale = (): Node[] => [
    ['InputLocale', config.keyboard],
    ['SystemLocale', config.language],
    ['UILanguage', config.language],
    ['UserLocale', config.region],
  ]

  const user = at('user')
  const specialize = [
    ...at('machine'),
    ...(user.length
      ? [
          `reg.exe load "${DEFAULT_USER_HIVE}" "C:\\Users\\Default\\NTUSER.DAT"`,
          ...user,
          `reg.exe unload "${DEFAULT_USER_HIVE}"`,
        ]
      : []),
    ...removedApps(config).map(removeApp),
  ]
  const logon = at('logon')
  if (local) logon.push('net.exe accounts /maxpwage:unlimited')
  // 강제로 끝낸 탐색기는 Windows가 다시 열지 않아 바탕 화면이 사라진다. 끝냈을 때만 직접 연다.
  // 앱으로 설치할 때는 앱이 바탕 화면을 확인하며 다시 연다.
  if (target === 'app') logon.push(...CONTINUE)
  else if (refreshesDesktop(config)) {
    logon.push('cmd.exe /c "taskkill.exe /f /im explorer.exe && start C:\\Windows\\explorer.exe"')
  }

  const component = (id: string, content: Node[]): Node[] =>
    content.length
      ? [
          [
            `component name="${id}" processorArchitecture="${architectures[image.arch]}" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS"`,
            content,
          ],
        ]
      : []
  const pass = (id: string, components: Node[]): Node[] =>
    components.length ? [[`settings pass="${id}"`, components]] : []

  const passes = [
    ...(target === 'app' ? [] : pass('windowsPE', [
      ...component('Microsoft-Windows-International-Core-WinPE', [
        ['SetupUILanguage', [['UILanguage', config.language]]],
        ...locale(),
        ...(keyboard ? [['LayeredDriver', String(keyboard)] as Node] : []),
      ]),
      ...component('Microsoft-Windows-Setup', [
        ...runSynchronous(at('pe')),
        [
          'ImageInstall',
          [
            [
              'OSImage',
              [
                [
                  'InstallFrom',
                  [
                    [
                      `MetaData ${ADD}`,
                      [
                        ['Key', '/IMAGE/INDEX'],
                        ['Value', String(image.index)],
                      ],
                    ],
                  ],
                ],
              ],
            ],
          ],
        ],
        [
          'UserData',
          [
            ['AcceptEula', 'true'],
            ...(key
              ? [
                  [
                    'ProductKey',
                    [
                      ['Key', key],
                      ['WillShowUI', 'OnError'],
                    ],
                  ] as Node,
                ]
              : []),
          ],
        ],
      ]),
    ])),
    ...pass('specialize', [
      ...component('Microsoft-Windows-Deployment', runSynchronous(specialize)),
      ...component(
        'Microsoft-Windows-Shell-Setup',
        [
          ...(config.pcName.trim() ? [['ComputerName', config.pcName.trim()] as Node] : []),
          ...(target === 'app' && userKey(config) ? [['ProductKey', userKey(config)] as Node] : []),
        ],
      ),
    ]),
    ...pass('oobeSystem', [
      ...(config.unattended ? component('Microsoft-Windows-International-Core', locale()) : []),
      ...component('Microsoft-Windows-Shell-Setup', [
        ...(config.unattended
          ? ([
              ['TimeZone', config.timeZone],
              [
                'OOBE',
                [
                  ['HideEULAPage', 'true'],
                  ...(local
                    ? ([
                        ['HideOnlineAccountScreens', 'true'],
                        ['HideWirelessSetupInOOBE', 'true'],
                      ] as Node[])
                    : []),
                  ['ProtectYourPC', '3'],
                ],
              ],
            ] as Node[])
          : []),
        ...(local
          ? ([
              [
                'UserAccounts',
                [
                  [
                    'LocalAccounts',
                    [
                      [
                        `LocalAccount ${ADD}`,
                        [
                          ['Name', name],
                          ['DisplayName', name],
                          ['Group', 'Administrators'],
                          ['Password', password],
                        ],
                      ],
                    ],
                  ],
                ],
              ],
              ...(config.autoLogon
                ? [
                    [
                      'AutoLogon',
                      [
                        ['Enabled', 'true'],
                        ['Username', name],
                        ['LogonCount', '1'],
                        ['Password', password],
                      ],
                    ],
                  ]
                : []),
            ] as Node[])
          : []),
        ...commandList('FirstLogonCommands', 'SynchronousCommand', 'CommandLine', logon),
      ]),
    ]),
  ]

  const root: Node = [
    'unattend xmlns="urn:schemas-microsoft-com:unattend" xmlns:wcm="http://schemas.microsoft.com/WMIConfig/2002/State"',
    passes,
  ]
  return `<?xml version="1.0" encoding="utf-8"?>\n${render(root, 0)}\n`.replace(/\n/g, '\r\n')
}
