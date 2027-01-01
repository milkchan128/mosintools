import { describe, expect, it } from 'vitest'
import { windowsName } from '../core/buildTasks'
import { validateIso } from '../core/validate'
import { chooseIso, chooseLanguage, imagesFor, selectedImage } from '../core/windowsImage'
import { installSampleDevice, sampleIso } from '../test/fixtures'
import type { SetupConfig } from '../types'
import { IsoError, parseImages, readIso } from './isoReader'
import type { IsoSource } from './isoReader'

installSampleDevice()

/** 일부만 읽어 주는 파일. 뒤에 붙은 값이 섞이지 않는지도 함께 확인한다. */
const source = (bytes: Uint8Array): IsoSource => ({
  size: bytes.length,
  read: async (start, length) => bytes.subarray(start, start + length),
})

const image = (index: number, edition: string, language: string, arch = 9, type = 'Client', build = 26200) =>
  `<IMAGE INDEX="${index}"><TOTALBYTES>1073741824</TOTALBYTES><WINDOWS><ARCH>${arch}</ARCH>` +
  `<EDITIONID>${edition}</EDITIONID><INSTALLATIONTYPE>${type}</INSTALLATIONTYPE><LANGUAGES><LANGUAGE>${language}</LANGUAGE><DEFAULT>${language}</DEFAULT></LANGUAGES>` +
  `<VERSION><MAJOR>10</MAJOR><BUILD>${build}</BUILD><SPBUILD>6584</SPBUILD></VERSION></WINDOWS>` +
  `<NAME>${edition}</NAME><DISPLAYNAME>Windows 11 ${edition} &amp; 테스트</DISPLAYNAME></IMAGE>`

const S = 2048
const PARTITION = 260

/** sources 폴더에 설치 이미지만 든 최소 UDF. 두 조각으로 나눠 XML이 경계에 걸치게 한다. */
function buildIso(xml: string, fileName = 'install.wim', label = 'CPBA_X64FRE_KO-KR_DV9') {
  const bytes = new Uint8Array(280 * S)
  const view = new DataView(bytes.buffer)
  const u16 = (at: number, v: number) => view.setUint16(at, v, true)
  const u32 = (at: number, v: number) => view.setUint32(at, v, true)
  const block = (n: number) => (PARTITION + n) * S

  u16(256 * S, 2)
  u32(256 * S + 16, 3 * S)
  u32(256 * S + 20, 257)
  u16(257 * S, 5)
  u32(257 * S + 188, PARTITION)
  u16(258 * S, 6)
  u32(258 * S + 252, 0)
  bytes[258 * S + 84] = 8
  bytes.set(new TextEncoder().encode(label), 258 * S + 85)
  bytes[258 * S + 84 + 127] = label.length + 1
  u16(259 * S, 8)
  u16(block(0), 256)
  u32(block(0) + 404, 1)

  const entry = (n: number, size: number, extents: [block: number, length: number][]) => {
    u16(block(n), 261)
    view.setBigUint64(block(n) + 56, BigInt(size), true)
    u32(block(n) + 172, extents.length * 8)
    extents.forEach(([start, length], i) => {
      u32(block(n) + 176 + i * 8, length)
      u32(block(n) + 180 + i * 8, start)
    })
  }
  const directory = (n: number, at: number, name: string, target: number) => {
    const size = Math.ceil((39 + name.length) / 4) * 4
    u16(block(at), 257)
    bytes[block(at) + 19] = name.length + 1
    u32(block(at) + 24, target)
    bytes[block(at) + 38] = 8
    bytes.set(new TextEncoder().encode(name), block(at) + 39)
    entry(n, size, [[at, size]])
  }
  directory(1, 2, 'sources', 3)
  directory(3, 4, fileName, 5)

  const wim = new Uint8Array(4 * S)
  const wimView = new DataView(wim.buffer)
  const text = `\uFEFF${xml}`
  wim.set(new TextEncoder().encode('MSWIM'))
  wimView.setBigUint64(80, 1900n, true)
  wimView.setBigUint64(88, BigInt(text.length * 2), true)
  for (let i = 0; i < text.length; i++) wimView.setUint16(1900 + i * 2, text.charCodeAt(i), true)
  entry(5, wim.length, [
    [12, S],
    [8, 3 * S],
  ])
  bytes.set(wim.subarray(0, S), block(12))
  bytes.set(wim.subarray(S), block(8))
  return bytes
}

describe('ISO 읽기', () => {
  it('나뉘어 저장된 설치 이미지에서 언어와 에디션을 읽는다', async () => {
    const xml = image(1, 'Core', 'ko-KR') + image(2, 'Professional', 'ko-KR')
    const iso = await readIso(source(buildIso(xml)), 'D:\\ISO\\a.iso')
    expect(iso.path).toBe('D:\\ISO\\a.iso')
    expect(iso.fileName).toBe('a.iso')
    expect(iso.modified).toBe(false)
    expect(iso.images).toHaveLength(2)
    expect(iso.images[0]).toEqual({
      index: 1,
      name: 'Windows 11 Core & 테스트',
      editionId: 'Core',
      languages: ['ko-KR'],
      build: '26200.6584',
      arch: 'x64',
      sizeMb: 1024,
    })
  })
  it('install.esd도 읽는다', async () => {
    const iso = await readIso(source(buildIso(image(1, 'Core', 'ko-KR'), 'install.esd')), 'a.iso')
    expect(iso.images).toHaveLength(1)
  })
  it('Windows ISO가 아니거나 잘린 파일은 이유를 알린다', async () => {
    await expect(readIso(source(new Uint8Array(5)), 'a.iso')).rejects.toBeInstanceOf(IsoError)
    await expect(readIso(source(buildIso('', 'setup.exe')), 'a.iso')).rejects.toThrow('Windows 설치 ISO가 아닙니다')
    await expect(readIso(source(buildIso('', 'install.swm')), 'a.iso')).rejects.toThrow('install.swm')
    const full = buildIso(image(1, 'Core', 'ko-KR'))
    await expect(readIso(source(full.slice(0, (PARTITION + 8) * S)), 'a.iso')).rejects.toThrow('손상')
  })
  it('Windows 10과 11만 받고 Server와 이전 Windows는 막는다', async () => {
    const open = (xml: string) => readIso(source(buildIso(xml)), 'a.iso')
    for (const type of ['Server', 'Server Core', 'WindowsPE', '']) {
      await expect(open(image(1, 'ServerStandard', 'ko-KR', 9, type)), type).rejects.toThrow('Windows 10이나 11')
    }
    await expect(open(image(1, 'Professional', 'ko-KR', 9, 'Client', 9600))).rejects.toThrow('Windows 10이나 11')
    const mixed = image(1, 'ServerStandard', 'ko-KR', 9, 'Server') + image(2, 'ServerRdsh', 'ko-KR', 9, 'Client', 19041)
    expect((await open(mixed)).images.map((i) => i.index)).toEqual([2])
  })
  it('원본이 아닌 ISO를 알아본다', async () => {
    const modified = async (label: string, xml = image(1, 'Core', 'ko-KR')) =>
      (await readIso(source(buildIso(xml, 'install.wim', label)), 'a.iso')).modified
    for (const label of ['ESD-ISO', 'CCCOMA_X64FRE_EN-US_DV9', 'J_CCSA_X64FRE_EN-US_DV5', 'CES_X64FREV_KO-KR_DV5', 'CPBA_X64FRE_ZH-CN_DV9']) {
      expect(await modified(label), label).toBe(false)
    }
    for (const label of ['DVD_ROM', 'tiny11', 'Windows 10_x64', '19044.7058', '']) {
      expect(await modified(label), label).toBe(true)
    }
    expect(await modified('ESD-ISO', image(1, 'Core', 'ko-KR').replace('Windows 11 Core', 'Superlite Core'))).toBe(true)
  })
  it('Windows 정보가 없는 이미지는 뺀다', () => {
    expect(parseImages('<IMAGE INDEX="1"><NAME>Setup</NAME></IMAGE>')).toEqual([])
  })
})

describe('ISO 선택', () => {
  const config = (patch: object) => ({ iso: null, driverMode: 'none', ...patch }) as SetupConfig

  it('한국어와 이 PC의 라이선스에 맞는 에디션을 먼저 고른다', () => {
    const chosen = config(chooseIso(sampleIso))
    expect(chosen.language).toBe('ko-KR')
    expect(selectedImage(chosen)?.editionId).toBe('Core')
    expect(windowsName(chosen)).toBe('Windows 11 Home (빌드 26200.6584)')
  })
  it('언어를 바꿔도 에디션을 유지한다', () => {
    const { imageIndex } = chooseLanguage(sampleIso, 'en-US', 'Professional')
    const chosen = imagesFor(sampleIso, 'en-US').find((i) => i.index === imageIndex)
    expect(chosen?.editionId).toBe('Professional')
  })
  it('ISO가 없거나 PC와 구조가 다르면 진행을 막는다', () => {
    expect(validateIso(config({}))).toBeTruthy()
    expect(validateIso(config(chooseIso(sampleIso)))).toBeUndefined()
    const arm = { ...sampleIso, images: parseImages(image(1, 'Core', 'ko-KR', 12)) }
    expect(validateIso(config(chooseIso(arm)))).toContain('ARM64')
  })
})
