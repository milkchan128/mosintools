import { invoke } from '@tauri-apps/api/core'

/** viewer/src/store.rs의 구조체와 같은 모양 */
export interface Day {
  /** 1970-01-01부터 센 한국 날짜 */
  day: number
  installs: number
  launches: number
  errors: number
}

export interface Count {
  name: string
  count: number
}

export interface Overview {
  installs: number
  newInstalls: number
  launches: number
  errors: number
  previous: { installs: number; launches: number; errors: number }
  days: Day[]
  versions: Count[]
  windows: Count[]
  languages: Count[]
  screens: Count[]
  tasks: { name: string; ok: number; failed: number }[]
}

export interface Problem {
  key: string
  kind: 'error' | 'crash'
  code: string | null
  name: string | null
  message: string | null
  count: number
  installs: number
  first: number
  last: number
  versions: string
  resolved: boolean
  returned: boolean
}

export interface Entry {
  id: number
  at: number
  install: string
  version: string
  kind: 'start' | 'screen' | 'task' | 'log' | 'error' | 'crash'
  level: 'info' | 'warn' | 'error' | null
  name: string | null
  code: string | null
  message: string | null
  data: string | null
}

export interface Filter {
  query?: string
  kind?: '' | 'error' | 'log' | 'usage'
  install?: string
  problem?: string
  before?: [at: number, id: number]
}

export interface Install {
  id: string
  version: string
  first: number
  last: number
  launches: number
  errors: number
  pc: string | null
}

export const api = {
  status: () => invoke<{ hasKey: boolean; syncedAt: number }>('status'),
  saveKey: (key: string) => invoke<void>('save_key', { key }),
  sync: () => invoke<number>('sync'),
  overview: (days: number) => invoke<Overview>('overview', { days }),
  problems: () => invoke<Problem[]>('problems'),
  resolve: (key: string, resolved: boolean) => invoke<void>('resolve', { key, resolved }),
  entries: (filter: Filter) => invoke<Entry[]>('entries', { filter }),
  installs: () => invoke<Install[]>('installs'),
}

/** store.rs의 LOG_PAGE. 이보다 적게 오면 더 없는 것이다. */
export const PAGE = 200
