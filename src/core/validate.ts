import { getDevice } from '../state/device'
import type { SetupConfig } from '../types'
import { selectedDisk } from './diskPlan'
import { selectedImage } from './windowsImage'

export function validateIso(config: SetupConfig): string | undefined {
  const { pc } = getDevice()
  if (!pc.uefi) return '이 PC는 레거시(BIOS) 방식으로 켜져 있습니다. UEFI 방식 PC에서만 설치할 수 있습니다.'
  if (pc.arch !== 'x64') return '64비트 인텔·AMD PC에서만 설치할 수 있습니다.'
  const image = selectedImage(config)
  if (!image) return 'Windows를 다운로드하거나 ISO 파일을 선택해 주세요.'
  if (image.arch !== pc.arch) {
    return `${image.arch}용 Windows라서 이 PC(${pc.arch})에 설치할 수 없습니다. 다른 ISO를 선택해 주세요.`
  }
  if (parseInt(image.build, 10) < 10240) return 'Windows 10이나 11의 설치 ISO를 선택해 주세요.'
  return undefined
}

export function validateDisk(config: SetupConfig): string | undefined {
  const disk = selectedDisk(config)
  return disk ? disk.blocked : '설치할 수 있는 디스크를 찾지 못했습니다.'
}

const reservedNames = ['administrator', 'guest', 'defaultaccount', 'wdagutilityaccount', 'system', 'none']

export function validateAccountName(
  config: Pick<SetupConfig, 'account' | 'accountName'>,
): string | undefined {
  if (config.account !== 'local') return undefined
  const name = config.accountName.trim()
  if (!name) return '계정 이름을 입력해 주세요.'
  if (name.length > 20) return '20자 이내로 줄여 주세요.'
  if (/["/\\[\]:;|=,+*?<>@]|\.$/.test(name)) return '특수 문자를 빼고 입력해 주세요.'
  if (reservedNames.includes(name.toLowerCase())) return 'Windows가 이미 쓰는 이름입니다. 다른 이름을 입력해 주세요.'
  return undefined
}

export function validatePcName(pcName: string, accountName = ''): string | undefined {
  const name = pcName.trim()
  if (!name) return undefined
  if (name.length > 15) return '15자 이내로 줄여 주세요.'
  if (!/^[A-Za-z0-9-]+$/.test(name)) return '영문, 숫자, 하이픈(-)만 입력해 주세요.'
  if (/^\d+$/.test(name)) return '숫자만으로는 만들 수 없습니다. 영문을 섞어 주세요.'
  if (name.toLowerCase() === accountName.trim().toLowerCase()) return '계정 이름과 다르게 입력해 주세요.'
  return undefined
}

export function validatePasswordConfirm(
  config: Pick<SetupConfig, 'password' | 'passwordConfirm'>,
): string | undefined {
  return config.password && config.password !== config.passwordConfirm
    ? '비밀번호가 서로 다릅니다.'
    : undefined
}

export function validateProductKey(productKey: string): string | undefined {
  const key = productKey.trim()
  return key && !/^[A-Z0-9]{5}(-[A-Z0-9]{5}){4}$/i.test(key)
    ? '하이픈을 넣어 25자리를 모두 입력해 주세요.'
    : undefined
}

/** 2단계 설정 전체를 검사한다. 화면에 나오지 않는 항목은 검사하지 않는다. */
export function validateSettings(config: SetupConfig): string | undefined {
  const local = config.unattended && config.account === 'local'
  return (
    (local ? (validateAccountName(config) ?? validatePasswordConfirm(config)) : undefined) ??
    validatePcName(config.pcName, local ? config.accountName : '') ??
    validateProductKey(config.productKey)
  )
}
