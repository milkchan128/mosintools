/** 한 획으로 그려지는 M. 첫 표시 때 선이 한 번 그어진다. */
export function Mark({ size = 18 }: { size?: number }) {
  return (
    <svg className="mark" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path d="M4 20V5l8 9 8-9v15" pathLength="1" />
    </svg>
  )
}
