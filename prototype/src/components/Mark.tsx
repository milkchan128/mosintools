/** 두 기둥 사이로 새 조각이 내려와 M이 완성되는 로고. 원본은 brand/mark.svg */
export function Mark({ size = 16 }: { size?: number }) {
  return (
    <svg className="mark" viewBox="0 0 16 16" width={size} height={size} aria-hidden="true">
      <path className="mark-post" d="M1 2l3 3v9H1z" />
      <path className="mark-post" d="M15 2l-3 3v9h3z" />
      <path className="mark-piece" d="M5 6l3 3 3-3v4l-3 3-3-3z" />
    </svg>
  )
}
