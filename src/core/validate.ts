import { pcInfo } from '../data/mock'
import type { SetupConfig } from '../types'
import { selectedImage } from './windowsImage'

export function validateIso(config: SetupConfig): string | undefined {
  const image = selectedImage(config)
  if (!image) return 'Windows 설치 ISO 파일을 선택해 주세요.'
  if (image.arch !== pcInfo.arch) {
    return `${image.arch}용 Windows라서 이 PC(${pcInfo.arch})에 설치할 수 없습니다. 다른 ISO를 선택해 주세요.`
  }
  return undefined
}

export function validateAccountName(
  config: Pick<SetupConfig, 'account' | 'accountName'>,
): string | undefined {
  if (config.account !== 'local') return undefined
  const name = config.accountName.trim()
  if (!name) return '계정 이름을 입력해 주세요.'
  if (name.length > 20) return '20자 이내로 줄여 주세요.'
  if (/["/\\[\]:;|=,+*?<>@]/.test(name)) return '특수 문자를 빼고 입력해 주세요.'
  return undefined
}

export function validatePcName(pcName: string): string | undefined {
  const name = pcName.trim()
  if (!name) return undefined
  if (name.length > 15) return '15자 이내로 줄여 주세요.'
  if (!/^[A-Za-z0-9-]+$/.test(name)) return '영문, 숫자, 하이픈(-)만 입력해 주세요.'
  if (/^\d+$/.test(name)) return '숫자만으로는 만들 수 없습니다. 영문을 섞어 주세요.'
  return undefined
}
