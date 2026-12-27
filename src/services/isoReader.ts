import { t } from '../i18n'
import type { IsoInfo, WindowsArch, WindowsImage } from '../types'

/** 화면에 그대로 보여 줄 수 있는 문구를 담은 오류 */
export class IsoError extends Error {}

interface Extent {
  start: number
  length: number
}

interface UdfFile {
  size: number
  extents: Extent[]
}

const SECTOR = 2048
const MAX_DIRECTORY = 4 * 1024 * 1024
const MAX_XML = 16 * 1024 * 1024
const IMAGE_FILES = ['install.wim', 'install.esd']

const notWindowsIso = () => new IsoError(t('Windows 설치 ISO가 아닙니다. 다른 파일을 선택해 주세요.'))
const damaged = () =>
  new IsoError(t('ISO 파일이 손상됐거나 끝까지 받아지지 않았습니다. 파일을 다시 받아 주세요.'))

/** 원하는 위치만 읽을 수 있는 파일 */
export interface IsoSource {
  size: number
  read: (start: number, length: number) => Promise<Uint8Array>
}

async function read(source: IsoSource, start: number, length: number): Promise<DataView> {
  if (start + length > source.size) throw damaged()
  const bytes = await source.read(start, length)
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
}

const u64 = (view: DataView, offset: number) => Number(view.getBigUint64(offset, true))

/** Windows 설치 ISO가 쓰는 UDF에서 파일 위치를 찾는다. 필요한 부분만 읽으므로 용량이 커도 빠르다. */
async function openUdf(source: IsoSource) {
  if (source.size < 257 * SECTOR) throw notWindowsIso()
  const anchor = await read(source, 256 * SECTOR, SECTOR)
  if (anchor.getUint16(0, true) !== 2) throw notWindowsIso()

  let partitionStart = -1
  let fileSetBlock = -1
  const sequenceStart = anchor.getUint32(20, true)
  const sequenceCount = Math.min(64, anchor.getUint32(16, true) / SECTOR)
  for (let i = 0; i < sequenceCount; i++) {
    const descriptor = await read(source, (sequenceStart + i) * SECTOR, SECTOR)
    const tag = descriptor.getUint16(0, true)
    if (tag === 5) partitionStart = descriptor.getUint32(188, true)
    if (tag === 6) fileSetBlock = descriptor.getUint32(252, true)
    if (tag === 8) break
  }
  if (partitionStart < 0 || fileSetBlock < 0) throw notWindowsIso()

  const position = (block: number) => (partitionStart + block) * SECTOR

  const openFile = async (block: number): Promise<UdfFile> => {
    const entry = await read(source, position(block), SECTOR)
    const tag = entry.getUint16(0, true)
    if (tag !== 261 && tag !== 266) throw damaged()
    const size = u64(entry, 56)
    const lengths = tag === 261 ? 168 : 208
    const start = lengths + 8 + entry.getUint32(lengths, true)
    const end = start + entry.getUint32(lengths + 4, true)
    if (end > SECTOR) throw damaged()

    const kind = entry.getUint16(34, true) & 7
    if (kind === 3) return { size, extents: [{ start: position(block) + start, length: size }] }
    if (kind > 1) throw damaged()
    const step = kind === 0 ? 8 : 16
    const extents: Extent[] = []
    for (let at = start; at + step <= end; at += step) {
      const raw = entry.getUint32(at, true)
      const length = raw & 0x3fffffff
      if (!length) break
      // 상위 2비트가 0이 아니면 일반 데이터 영역이 아니다. 정상 설치 ISO에는 없다.
      if (raw >>> 30) throw damaged()
      extents.push({ start: position(entry.getUint32(at + 4, true)), length })
    }
    return { size, extents }
  }

  const readFile = async (file: UdfFile, offset: number, length: number): Promise<DataView> => {
    if (offset + length > file.size) throw damaged()
    const result = new Uint8Array(length)
    let skip = offset
    let left = length
    for (const extent of file.extents) {
      if (!left) break
      if (skip >= extent.length) {
        skip -= extent.length
        continue
      }
      const take = Math.min(left, extent.length - skip)
      const from = extent.start + skip
      const part = await read(source, from, take)
      result.set(new Uint8Array(part.buffer, part.byteOffset, take), length - left)
      left -= take
      skip = 0
    }
    if (left) throw damaged()
    return new DataView(result.buffer)
  }

  const listDirectory = async (block: number) => {
    const file = await openFile(block)
    if (file.size > MAX_DIRECTORY) throw damaged()
    const data = await readFile(file, 0, file.size)
    const entries = new Map<string, number>()
    let at = 0
    while (at + 38 <= data.byteLength && data.getUint16(at, true) === 257) {
      const nameLength = data.getUint8(at + 19)
      const nameStart = at + 38 + data.getUint16(at + 36, true)
      if (nameStart + nameLength > data.byteLength) throw damaged()
      if (nameLength > 1) {
        const encoding = data.getUint8(nameStart) === 16 ? 'utf-16be' : 'latin1'
        const name = new Uint8Array(data.buffer, data.byteOffset + nameStart + 1, nameLength - 1)
        entries.set(new TextDecoder(encoding).decode(name).toLowerCase(), data.getUint32(at + 24, true))
      }
      at += Math.ceil((nameStart - at + nameLength) / 4) * 4
    }
    return entries
  }

  const fileSet = await read(source, position(fileSetBlock), SECTOR)
  if (fileSet.getUint16(0, true) !== 256) throw damaged()
  return { rootBlock: fileSet.getUint32(404, true), openFile, readFile, listDirectory }
}

const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

const text = (xml: string, tag: string) =>
  new RegExp(`<${tag}>([^<]*)</${tag}>`)
    .exec(xml)?.[1]
    .replace(/&(amp|lt|gt|quot|apos);/g, (_, name: string) => entities[name])
    .trim()

const architectures: Record<string, WindowsArch> = { '0': 'x86', '9': 'x64', '12': 'ARM64' }

/** WIM과 ESD 안의 이미지 목록(XML)을 읽는다. */
export function parseImages(xml: string): WindowsImage[] {
  return [...xml.matchAll(/<IMAGE INDEX="(\d+)">([\s\S]*?)<\/IMAGE>/g)].flatMap(([, index, body]) => {
    const languages = [...body.matchAll(/<LANGUAGE>([^<]+)<\/LANGUAGE>/g)].map((m) => m[1].trim())
    const editionId = text(body, 'EDITIONID')
    const build = text(body, 'BUILD')
    const arch = architectures[text(body, 'ARCH') ?? '']
    // Windows 정보가 없는 이미지는 설치 대상이 아니다.
    if (!languages.length || !editionId || !build || !arch) return []
    const patch = text(body, 'SPBUILD')
    return {
      index: Number(index),
      name: text(body, 'DISPLAYNAME') || text(body, 'NAME') || editionId,
      editionId,
      languages,
      build: patch ? `${build}.${patch}` : build,
      arch,
      sizeMb: Number(text(body, 'TOTALBYTES') ?? 0) / 1024 ** 2,
    }
  })
}

/** ISO를 읽기만 한다. 파일을 바꾸거나 다른 곳으로 보내지 않는다. */
export async function readIso(file: IsoSource, path: string): Promise<IsoInfo> {
  const udf = await openUdf(file)
  const sources = (await udf.listDirectory(udf.rootBlock)).get('sources')
  if (sources === undefined) throw notWindowsIso()
  const names = await udf.listDirectory(sources)
  const block = IMAGE_FILES.map((name) => names.get(name)).find((b) => b !== undefined)
  if (block === undefined) {
    if (names.has('install.swm')) {
      throw new IsoError(t('설치 파일이 여러 개로 나뉜 ISO(install.swm)는 지원하지 않습니다. 다른 ISO를 선택해 주세요.'))
    }
    throw notWindowsIso()
  }

  const wim = await udf.openFile(block)
  const header = await udf.readFile(wim, 0, 208)
  if (new TextDecoder('latin1').decode(new Uint8Array(header.buffer, 0, 5)) !== 'MSWIM') throw damaged()
  const xmlOffset = u64(header, 80)
  const xmlSize = u64(header, 88)
  if (xmlSize > MAX_XML) throw damaged()
  const xml = new TextDecoder('utf-16le').decode(await udf.readFile(wim, xmlOffset, xmlSize))

  const images = parseImages(xml)
  if (!images.length) throw notWindowsIso()
  return { path, fileName: path.split(/[\\/]/).at(-1) ?? path, sizeMb: file.size / 1024 ** 2, images }
}
