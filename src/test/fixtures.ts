import type { RawDisk, RawPartition, RawPc } from '../services/api'
import { setDevice, toDisk } from '../state/device'
import type { IsoInfo } from '../types'

const GB = 1024 ** 3

const rawPc: RawPc = {
  deviceName: 'DESKTOP-7K2M',
  windows: 'Windows 11 Home 24H2',
  build: '26100.4652',
  license: 'Core',
  arch: 'x64',
  processor: 'AMD Ryzen 7 7700',
  memory: '32GB DDR5',
  graphics: 'NVIDIA GeForce RTX 4060',
  uefi: true,
  secureBoot: true,
}

const part = (guid: string, gb: number, rest: Partial<RawPartition> = {}): RawPartition => ({
  guid,
  kind: '',
  letter: '',
  label: '',
  fileSystem: 'NTFS',
  size: gb * GB,
  used: 0,
  isBoot: false,
  isSystem: false,
  ...rest,
})

const rawDisks: RawDisk[] = [
  {
    guid: '{system}',
    number: 0,
    name: 'Samsung SSD 990 PRO 1TB',
    bus: 'NVMe',
    media: 'SSD',
    size: 932 * GB,
    blocked: null,
    partitions: [
      part('{efi}', 0.25, { kind: 'efi', fileSystem: 'FAT32', isSystem: true }),
      part('{msr}', 0.015, { kind: 'reserved', fileSystem: '' }),
      part('{c}', 476, { letter: 'C', used: 312 * GB, isBoot: true }),
      part('{recovery}', 0.7, { kind: 'recovery' }),
      part('{d}', 454, { letter: 'D', label: '자료', used: 187 * GB }),
    ],
  },
  {
    guid: '{storage}',
    number: 1,
    name: 'WD Blue 2TB',
    bus: 'SATA',
    media: 'HDD',
    size: 1863 * GB,
    blocked: null,
    partitions: [part('{old-efi}', 0.1, { kind: 'efi' }), part('{e}', 1862, { letter: 'E', label: '보관함' })],
  },
  {
    guid: '{usb}',
    number: 2,
    name: 'USB',
    bus: 'USB',
    media: 'Unspecified',
    size: 64 * GB,
    blocked: '분리할 수 있는 디스크',
    partitions: [],
  },
]

export const samplePc = rawPc
export const sampleDisks = rawDisks.map(toDisk)

/** 테스트에서 쓸 PC. 실제 PC는 읽지 않는다. */
export const installSampleDevice = () => setDevice({ pc: samplePc, disks: sampleDisks })

export const sampleIso: IsoInfo = {
  path: 'D:\\ISO\\Windows11.iso',
  fileName: 'Windows11.iso',
  sizeMb: 5840,
  modified: false,
  images: ['ko-KR', 'en-US'].flatMap((language, group) =>
    [
      { name: 'Windows 11 Home', editionId: 'Core' },
      { name: 'Windows 11 Pro', editionId: 'Professional' },
      { name: 'Windows 11 Education', editionId: 'Education' },
    ].map((edition, i) => ({
      ...edition,
      index: group * 3 + i + 1,
      languages: [language],
      build: '26200.6584',
      arch: 'x64' as const,
      sizeMb: 18200,
    })),
  ),
}
