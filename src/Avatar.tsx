// Color order is shared by the graph, event feed and usage report.
export const colors = ['#3d73ff', '#9062f7', '#0ebc98', '#ff9b36', '#2eaeea', '#f0629c', '#667890']
const palettes = [
  ['#a1d9ff', '#3886ff', '#184adf', '#76ecff'],
  ['#dec9ff', '#a177ff', '#7034de', '#e1baff'],
  ['#a6ffe1', '#28d4ab', '#01967d', '#63ffe4'],
  ['#ffe3a3', '#ffae39', '#ec6314', '#ffd278'],
  ['#b3f4ff', '#36c7f9', '#057bdc', '#89f4ff'],
  ['#ffcfec', '#fd85bb', '#e43e83', '#ffaed9'],
  ['#e3eaff', '#93a7ce', '#465b91', '#caf2ff'],
]

export function RobotPaints() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden>
      <defs>
        <linearGradient id="visor" x1="0" y1="0" x2=".3" y2="1">
          <stop stopColor="#384466" />
          <stop offset=".55" stopColor="#121e3b" />
          <stop offset="1" stopColor="#202b47" />
        </linearGradient>
        {palettes.map(([light, mid, dark], i) => (
          <radialGradient key={i} id={'shell' + i} cx=".44" cy=".04" r=".99">
            <stop stopColor={light} />
            <stop offset=".5" stopColor={mid} />
            <stop offset="1" stopColor={dark} />
          </radialGradient>
        ))}
      </defs>
    </svg>
  )
}

export function Avatar({ index, size = 44 }: { index: number; size?: number }) {
  const i = index % palettes.length
  const [light, mid, dark, glow] = palettes[i]
  const paint = 'url(#shell' + i + ')'
  return (
    <svg className="avatar" width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden>
      <ellipse cx="32" cy="58" rx="18" ry="3.5" fill={dark} opacity=".13" />
      <rect x="18" y="42" width="28" height="16" rx="8" fill={paint} />
      <rect x="25" y="47" width="14" height="8" rx="4" fill={light} />
      <circle cx="32" cy="51" r="2" fill="white" />
      <rect x="11" y="44" width="8" height="11" rx="4" fill={paint} transform="rotate(24 15 49)" />
      <rect x="45" y="44" width="8" height="11" rx="4" fill={paint} transform="rotate(-24 49 49)" />
      <path d="M32 15V8" stroke={dark} strokeWidth="3" />
      <circle cx="32" cy="6" r="4.4" fill={paint} />
      <rect x="1" y="24" width="62" height="15" rx="6" fill={paint} />
      <rect x="6" y="12" width="52" height="35" rx="16" fill={paint} stroke={mid} strokeWidth=".6" />
      <path d="M12 23Q15 15 25 15H38" stroke="white" strokeLinecap="round" strokeWidth="2.5" opacity=".52" />
      <rect
        x="11"
        y="20"
        width="42"
        height="23"
        rx="11.5"
        fill="url(#visor)"
        stroke={light}
        strokeWidth="1.2"
      />
      <path d="M16 28Q18 23 25 23H38" stroke="white" opacity=".14" strokeWidth="2" strokeLinecap="round" />
      {[24, 40].map((x) => (
        <g key={x}>
          <rect x={x - 4.5} y="26" width="9" height="13" rx="4.5" fill={glow} opacity=".13" />
          <rect x={x - 2.8} y="27.5" width="5.6" height="9.5" rx="2.8" fill={glow} />
          <rect x={x - 1.7} y="28" width="3.4" height="5" rx="1.7" fill="white" opacity=".88" />
        </g>
      ))}
    </svg>
  )
}
