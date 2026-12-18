/** 파일 이름은 winget 패키지 ID와 같다. 원본은 각 앱의 공식 사이트와 설치 파일에서 가져왔다. */
const icons = import.meta.glob<string>('../assets/apps/*.webp', { eager: true, import: 'default' })

export const appIcon = (id: string): string | undefined => icons[`../assets/apps/${id}.webp`]

export function AppIcon({ id }: { id: string }) {
  return <img className="app-icon" src={appIcon(id)} alt="" width={36} height={36} draggable={false} />
}
