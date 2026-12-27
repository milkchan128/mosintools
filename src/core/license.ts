import { t } from '../i18n'
import type { LicenseStatus } from '../services/api'

/** 붙여 넣은 글에서도 25자리만 골라 다섯 자리씩 끊는다. */
export const formatKey = (text: string) =>
  (text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 25).match(/.{1,5}/g) ?? []).join('-')

const editionNames: Record<string, string> = {
  Core: 'Home',
  CoreN: 'Home N',
  CoreSingleLanguage: 'Home Single Language',
  CoreCountrySpecific: 'Home China',
  Professional: 'Pro',
  ProfessionalN: 'Pro N',
  ProfessionalEducation: 'Pro Education',
  ProfessionalWorkstation: 'Pro for Workstations',
  Education: 'Education',
  Enterprise: 'Enterprise',
}

export const editionName = (id: string) => editionNames[id] ?? id

/** ‘[4.0] Professional OEM:DM’ 같은 설명에서 에디션 ID를 찾는다. 모르는 형식이면 빈 값이다. */
export const firmwareEdition = (description: string) =>
  description.split(/\s+/).find((word) => word in editionNames) ?? ''

export function channelName(channel: string) {
  if (channel.startsWith('OEM')) return t('PC 제조사 라이선스(OEM)')
  if (channel.startsWith('Volume')) return t('회사·학교용 볼륨 라이선스')
  if (channel === 'Retail') return t('일반 사용자 라이선스')
  return channel || t('없음')
}

export function licenseTitle({ status }: LicenseStatus) {
  if (status === 1) return t('정품 인증되었습니다')
  // 2, 3, 6: 유예 기간, 4: 정품이 아님, 5: 알림 상태
  return status === 4 ? t('정품이 아닌 라이선스입니다') : t('정품 인증이 필요합니다')
}
