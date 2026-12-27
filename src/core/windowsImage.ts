import { getLang, langTag } from '../i18n'
import { getDevice } from '../state/device'
import type { IsoInfo, SetupConfig, WindowsImage } from '../types'

export function languageName(tag: string): string {
  try {
    return new Intl.DisplayNames([getLang()], { type: 'language' }).of(tag) ?? tag
  } catch {
    return tag
  }
}

export const isoLanguages = (iso: IsoInfo): string[] => [
  ...new Set(iso.images.flatMap((image) => image.languages)),
]

export const imagesFor = (iso: IsoInfo, language: string): WindowsImage[] =>
  iso.images.filter((image) => image.languages.includes(language))

export const selectedImage = (config: SetupConfig): WindowsImage | undefined =>
  config.iso?.images.find((image) => image.index === config.imageIndex)

/** 언어를 바꿔도 고른 에디션을 지킨다. 그 에디션이 없으면 이 PC의 라이선스, 첫 이미지 순으로 고른다. */
export function chooseLanguage(iso: IsoInfo, language: string, editionId = getDevice().pc.license) {
  const images = imagesFor(iso, language)
  const find = (id: string) => images.find((image) => image.editionId === id)
  return { language, imageIndex: (find(editionId) ?? find(getDevice().pc.license) ?? images[0]).index }
}

export function chooseIso(iso: IsoInfo) {
  const languages = isoLanguages(iso)
  const language = languages.find((tag) => tag.toLowerCase() === langTag().toLowerCase()) ?? languages[0]
  return { iso, ...chooseLanguage(iso, language) }
}
