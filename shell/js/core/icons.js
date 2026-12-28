// Jeu d'icônes original de Chablais OS (24×24, trait arrondi).
const P = {
  play: '<path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" fill="currentColor" stroke="none"/>',
  pause: '<rect x="6.5" y="5" width="4" height="14" rx="1.3" fill="currentColor" stroke="none"/><rect x="13.5" y="5" width="4" height="14" rx="1.3" fill="currentColor" stroke="none"/>',
  expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  shrink: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/>',
  next: '<path d="M6 6.5v11l8-5.5-8-5.5Z" fill="currentColor" stroke="none"/><path d="M17.5 6v12"/>',
  prev: '<path d="M18 6.5v11l-8-5.5 8-5.5Z" fill="currentColor" stroke="none"/><path d="M6.5 6v12"/>',
  fwd10: '<path d="M19 12a7 7 0 1 1-2.05-4.95"/><path d="M19 4.5V8h-3.5"/><text x="12" y="15.2" font-size="7.5" font-weight="700" text-anchor="middle" fill="currentColor" stroke="none" font-family="sans-serif">10</text>',
  back10: '<path d="M5 12a7 7 0 1 0 2.05-4.95"/><path d="M5 4.5V8h3.5"/><text x="12" y="15.2" font-size="7.5" font-weight="700" text-anchor="middle" fill="currentColor" stroke="none" font-family="sans-serif">10</text>',
  home: '<path d="M4 11.2 12 4.5l8 6.7"/><path d="M6.2 9.6V19h4.3v-5h3v5h4.3V9.6"/>',
  back: '<path d="M10 6 4 12l6 6"/><path d="M4.5 12H15a5 5 0 0 1 0 10h-2"/>',
  arrowLeft: '<path d="M15 5l-7 7 7 7"/>', arrowRight: '<path d="M9 5l7 7-7 7"/>',
  arrowUp: '<path d="M5 15l7-7 7 7"/>', arrowDown: '<path d="M5 9l7 7 7-7"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 4.5 4.5"/>',
  mic: '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
  settings: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.4M12 18.8v2.4M21.2 12h-2.4M5.2 12H2.8M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7M18.5 18.5l-1.7-1.7M7.2 7.2 5.5 5.5"/>',
  power: '<path d="M12 3.5v8"/><path d="M7 6.3a7.5 7.5 0 1 0 10 0"/>',
  restart: '<path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5"/><path d="M4.5 4v4.5H9"/>',
  moon: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10Z"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>', check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.5 4.5 0 0 1 12 7.2 4.5 4.5 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10Z"/>',
  heartFill: '<path d="M12 20s-7.5-4.6-7.5-10A4.5 4.5 0 0 1 12 7.2 4.5 4.5 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10Z" fill="currentColor"/>',
  star: '<path d="m12 3.8 2.5 5.2 5.7.8-4.1 4 1 5.6L12 16.8l-5.1 2.6 1-5.6-4.1-4 5.7-.8L12 3.8Z"/>',
  volume: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  volumeLow: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6"/>',
  mute: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>',
  wifi: '<path d="M2.8 9a13.5 13.5 0 0 1 18.4 0"/><path d="M6 12.4a9 9 0 0 1 12 0"/><path d="M9.2 15.7a4.5 4.5 0 0 1 5.6 0"/><circle cx="12" cy="19" r="1.1" fill="currentColor"/>',
  wifiOff: '<path d="M3 3l18 18"/><path d="M9.2 15.7a4.5 4.5 0 0 1 5.6 0M6 12.4a9 9 0 0 1 4-2.1M2.8 9a13.5 13.5 0 0 1 4.6-2.8"/><circle cx="12" cy="19" r="1.1" fill="currentColor"/>',
  ethernet: '<rect x="4" y="5" width="16" height="11" rx="2"/><path d="M8 16v3h8v-3M8 9v2M11 9v2M13 9v2M16 9v2"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  phone: '<rect x="7" y="2.8" width="10" height="18.4" rx="2.6"/><path d="M10.5 18h3"/>',
  remote: '<rect x="7.5" y="2.5" width="9" height="19" rx="4.5"/><circle cx="12" cy="8.5" r="2.2"/><path d="M10.5 13.5h3M10.5 16.5h3"/>',
  keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6 10h.01M9 10h.01M12 10h.01M15 10h.01M18 10h.01M7.5 14h9"/>',
  backspace: '<path d="M8.5 5.5H20v13H8.5L3 12l5.5-6.5Z"/><path d="m11.5 9.5 5 5M16.5 9.5l-5 5"/>',
  shift: '<path d="M12 4 4 12h4.5v7h7v-7H20L12 4Z"/>',
  space: '<path d="M4 11v3h16v-3"/>', enter: '<path d="M19 6v5a3 3 0 0 1-3 3H6"/><path d="m9.5 10.5-3.5 3.5 3.5 3.5"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.5 3.8 5.3 3.8 8.5s-1.2 6-3.8 8.5c-2.6-2.5-3.8-5.3-3.8-8.5S9.4 6 12 3.5Z"/>',
  folder: '<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.2h7a2 2 0 0 1 2 2v7.8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z"/>',
  file: '<path d="M7 3.5h6.5L18 8v12.5H7Z"/><path d="M13 3.5V8.5h5"/>',
  usb: '<path d="M12 21V4M12 4l-2 2.5h4L12 4ZM12 17l-4-3v-2.5M12 14.5l4-2.5V10"/><circle cx="8" cy="10.6" r="1.1"/><rect x="15" y="8" width="2" height="2"/>',
  image: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="m4 17 5-4.5 3.5 3 3-2.5 4.5 3.8"/>',
  film: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M7.5 4.5v15M16.5 4.5v15M3.5 9h4M3.5 15h4M16.5 9h4M16.5 15h4"/>',
  music: '<path d="M9 18V6.5l10-2V16"/><circle cx="6.8" cy="18" r="2.4"/><circle cx="16.8" cy="16" r="2.4"/>',
  note: '<path d="M10 17.5V5l8 2.5"/><circle cx="7.3" cy="17.5" r="2.8"/>',
  tv: '<rect x="2.8" y="5" width="18.4" height="12" rx="2.4"/><path d="M8 20.5h8M9 2.8l3 2.2 3-2.2"/>',
  radio: '<rect x="3" y="8.5" width="18" height="11.5" rx="2.5"/><path d="M7 8.5 17 4"/><circle cx="15.5" cy="14.2" r="2.6"/><path d="M6.5 12.5h4M6.5 15.5h4"/>',
  podcast: '<circle cx="12" cy="10" r="2.4"/><path d="M8 14.3a5.5 5.5 0 1 1 8 0M5.3 17a9 9 0 1 1 13.4 0"/><path d="M11 21h2l.6-6h-3.2Z"/>',
  sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.8v2M12 19.2v2M21.2 12h-2M4.8 12h-2M18.5 5.5l-1.4 1.4M6.9 17.1l-1.4 1.4M18.5 18.5l-1.4-1.4M6.9 6.9 5.5 5.5"/>',
  cloud: '<path d="M7 18.5h10a4 4 0 0 0 .4-8 5.5 5.5 0 0 0-10.6 1.4A3.3 3.3 0 0 0 7 18.5Z"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.2 2"/>',
  alarm: '<circle cx="12" cy="13" r="7"/><path d="M12 9.5V13l2.4 1.6M4 5.5 6.5 3M20 5.5 17.5 3"/>',
  timer: '<circle cx="12" cy="13.5" r="7"/><path d="M12 13.5 15 10.5M10 3h4M12 3v3.5"/>',
  stopwatch: '<circle cx="12" cy="13.5" r="7"/><path d="M12 9.5v4h3M10 3h4M18.5 6.5l1.2-1.2"/>',
  world: '<circle cx="12" cy="12" r="8.5"/><path d="M5 8.5c2 .5 3 1.6 3 3.5s1.5 2 1.5 4-1 3-1 3.5M14 4c-.5 1.5.5 3 2 3.2s2.5 1.6 1.8 3.3-.3 3.5 1.7 4"/>',
  gamepad: '<path d="M7.5 7.5h9a5 5 0 0 1 4.8 6.4l-1 3.4a2.5 2.5 0 0 1-4.3.9l-1.7-2H9.7L8 18.2a2.5 2.5 0 0 1-4.3-.9l-1-3.4A5 5 0 0 1 7.5 7.5Z"/><path d="M7.8 10.5v3M6.3 12h3"/><circle cx="15.5" cy="11" r=".9" fill="currentColor"/><circle cx="17.5" cy="13" r=".9" fill="currentColor"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5"/><circle cx="12" cy="7.8" r="1" fill="currentColor"/>',
  chip: '<rect x="6.5" y="6.5" width="11" height="11" rx="2"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/><path d="M9.5 3v3.5M14.5 3v3.5M9.5 17.5V21M14.5 17.5V21M3 9.5h3.5M3 14.5h3.5M17.5 9.5H21M17.5 14.5H21"/>',
  palette: '<path d="M12 3.5a8.5 8.5 0 0 0 0 17c1.4 0 2-.9 2-1.8 0-1.4-1.3-1.6-1.3-2.9 0-1 .8-1.8 1.8-1.8h2.3a3.7 3.7 0 0 0 3.7-3.7C20.5 6.6 16.7 3.5 12 3.5Z"/><circle cx="7.8" cy="11" r="1.2" fill="currentColor"/><circle cx="10.5" cy="7.3" r="1.2" fill="currentColor"/><circle cx="15" cy="7.6" r="1.2" fill="currentColor"/>',
  display: '<rect x="3" y="4" width="18" height="12.5" rx="2"/><path d="M9 20.5h6M12 16.5v4"/>',
  speaker: '<rect x="6" y="3" width="12" height="18" rx="2.5"/><circle cx="12" cy="14.5" r="3.2"/><circle cx="12" cy="7.3" r="1.2"/>',
  user: '<circle cx="12" cy="8.5" r="3.8"/><path d="M4.8 20a7.2 7.2 0 0 1 14.4 0"/>',
  bell: '<path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.8H5Z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/>',
  trending: '<path d="m3.5 16.5 6-6 4 4 7-7"/><path d="M15.5 7.5h5v5"/>',
  history: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 4.5V8H8M12 8v4.3l3 1.8"/>',
  list: '<path d="M8.5 6.5h11M8.5 12h11M8.5 17.5h11"/><circle cx="4.8" cy="6.5" r="1" fill="currentColor"/><circle cx="4.8" cy="12" r="1" fill="currentColor"/><circle cx="4.8" cy="17.5" r="1" fill="currentColor"/>',
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6"/>',
  shuffle: '<path d="M3.5 7h3.3c4.2 0 6.2 10 10.4 10h3.3M3.5 17h3.3c1.7 0 3-1.6 4-3.4M14.3 9.4c1-1.4 2-2.4 3-2.4h3.2"/><path d="m18 4.5 2.5 2.5L18 9.5M18 14.5l2.5 2.5-2.5 2.5"/>',
  repeat: '<path d="M4.5 11V9.5a3 3 0 0 1 3-3h11l-2.5-2.5M19.5 13v1.5a3 3 0 0 1-3 3h-11l2.5 2.5"/>',
  subscriptions: '<rect x="3.5" y="8" width="17" height="12" rx="2.3"/><path d="M6 5h12M8.5 2.5h7"/><path d="m10.5 11.5 4 2.5-4 2.5Z" fill="currentColor"/>',
  bookmark: '<path d="M6.5 3.5h11v17L12 16.5l-5.5 4Z"/>',
  reader: '<path d="M4 5.5h6.5a2.5 2.5 0 0 1 1.5.5 2.5 2.5 0 0 1 1.5-.5H20v13h-6.5a2 2 0 0 0-1.5.7 2 2 0 0 0-1.5-.7H4Z"/><path d="M12 6v13"/>',
  external: '<path d="M14 4.5h5.5V10M19.5 4.5 11 13M17 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 4 18.5v-10A1.5 1.5 0 0 1 5.5 7H10"/>',
  refresh: '<path d="M19.5 12a7.5 7.5 0 0 1-13.2 4.9M4.5 12A7.5 7.5 0 0 1 17.7 7.1"/><path d="M18 3.5v4h-4M6 20.5v-4h4"/>',
  download: '<path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 19.5h14"/>',
  drop: '<path d="M12 3.5s6 6.4 6 10.5a6 6 0 0 1-12 0c0-4.1 6-10.5 6-10.5Z"/>',
  wind: '<path d="M3 9h11a3 3 0 1 0-3-3M3 15h15a3 3 0 1 1-3 3M3 12h7"/>',
  sunrise: '<path d="M5 17.5a7 7 0 0 1 14 0M2.5 20.5h19M12 3.5v5M9 6.5l3-3 3 3M4.5 11l1.5 1M19.5 11 18 12"/>',
  sunset: '<path d="M5 17.5a7 7 0 0 1 14 0M2.5 20.5h19M12 8.5v-5M9 5.5l3 3 3-3M4.5 11l1.5 1M19.5 11 18 12"/>',
  thermo: '<path d="M10 14.5V5a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0Z"/><path d="M12 10v6.5"/>',
  cpu: '<rect x="5" y="5" width="14" height="14" rx="2.5"/><path d="M9 9h6v6H9z"/>',
  memory: '<rect x="3" y="7" width="18" height="9" rx="1.6"/><path d="M7 16v2.5M11 16v2.5M15 16v2.5M7 10v3M11 10v3M15 10v3"/>',
  disk: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="12" cy="12" r="3.5"/><circle cx="12" cy="12" r=".9" fill="currentColor"/>',
  qr: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h2.5v2.5H14zM17.5 17.5H20V20h-2.5zM14 20h2M20 14v2"/>',
  sparkle: '<path d="M12 3.5 13.8 10 20.5 12l-6.7 2L12 20.5 10.2 14 3.5 12l6.7-2Z"/>',
  layout: '<rect x="3.5" y="4" width="17" height="16" rx="2.5"/><path d="M3.5 9.5h17M10 9.5V20"/>',
  touch: '<path d="M9.5 11V5.5a1.5 1.5 0 0 1 3 0V11l4.2.9a2 2 0 0 1 1.6 2.3l-.9 4.8H10l-3.6-4.4a1.4 1.4 0 0 1 2-1.9l1.1 1V11"/>',
  numbers: '<path d="M5 8.5 7 7v10M10.5 9a2 2 0 1 1 3.4 1.5L10.5 17h4M17 7.5h3l-2 3a2.2 2.2 0 1 1-1.5 4"/>',
  live: '<circle cx="12" cy="12" r="2.6" fill="currentColor"/><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14"/>',
  blocks: '<rect x="4" y="13" width="5.5" height="5.5" rx="1.2"/><rect x="9.5" y="13" width="5.5" height="5.5" rx="1.2"/><rect x="9.5" y="7.5" width="5.5" height="5.5" rx="1.2"/><rect x="15" y="13" width="5.5" height="5.5" rx="1.2"/>',
  mountain: '<path d="M3 19 9.5 7l4 7 2-3.2L21 19Z"/><path d="m7.6 10.6 2 1.6 1.8-1.7"/>',
  bolt: '<path d="M13 3 5.5 13.5H11L10 21l7.5-10.5H12Z"/>',
  snake: '<path d="M4 18h7a3 3 0 0 0 0-6H8a3 3 0 0 1 0-6h9"/><circle cx="18.5" cy="6" r="1.6"/>',
  cards: '<rect x="3.5" y="6" width="10" height="14" rx="2" transform="rotate(-8 8.5 13)"/><rect x="10.5" y="4" width="10" height="14" rx="2" transform="rotate(8 15.5 11)"/>',
  tiles: '<rect x="4" y="4" width="7" height="7" rx="1.8"/><rect x="13" y="4" width="7" height="7" rx="1.8"/><rect x="4" y="13" width="7" height="7" rx="1.8"/><text x="16.5" y="18.6" font-size="6.5" font-weight="800" text-anchor="middle" fill="currentColor" stroke="none" font-family="sans-serif">2k</text>',
  trophy: '<path d="M8 4.5h8v5a4 4 0 0 1-8 0Z"/><path d="M8 6.5H5a3 3 0 0 0 3 4M16 6.5h3a3 3 0 0 1-3 4M12 13.5V17M8.5 20h7M9.5 17h5v3h-5z"/>',
  subtitles: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M6.5 13h4M12.5 13h5M6.5 16h7M15.5 16h2"/>',
  hd: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M7 9v6M7 12h3.5M10.5 9v6M13.5 9v6h1.5a3 3 0 0 0 0-6Z"/>',
  dots: '<circle cx="6" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="18" cy="12" r="1.4" fill="currentColor"/>',
  logo: '',
};

// Météo : icônes colorées
const W = {
  sun: '<circle cx="12" cy="12" r="4.6" fill="#FFB547" stroke="#FF8A3D"/><path stroke="#FF8A3D" d="M12 2.5v2M12 19.5v2M21.5 12h-2M4.5 12h-2M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4M18.7 18.7l-1.4-1.4M6.7 6.7 5.3 5.3"/>',
  'sun-cloud': '<circle cx="9" cy="9" r="3.8" fill="#FFB547" stroke="#FF8A3D"/><path stroke="#FF8A3D" d="M9 2.5v1.5M3 9H1.5M4.5 4.5l1 1M13.5 4.5l-1 1"/><path d="M8.5 19.5h9a3.6 3.6 0 0 0 .3-7.2 5 5 0 0 0-9.6 1.2 3 3 0 0 0 .3 6Z" fill="#fff" stroke="#6FA889"/>',
  cloud: '<path d="M7 18.5h10a4 4 0 0 0 .4-8 5.5 5.5 0 0 0-10.6 1.4A3.3 3.3 0 0 0 7 18.5Z" fill="#fff" stroke="#6FA889"/>',
  fog: '<path d="M7 13.5h10a3.5 3.5 0 0 0 .3-7 5 5 0 0 0-9.6 1.2A3 3 0 0 0 7 13.5Z" fill="#fff" stroke="#8aa596"/><path stroke="#8aa596" d="M4 16.5h16M6 19.5h12"/>',
  drizzle: '<path d="M7 14.5h10a3.6 3.6 0 0 0 .3-7.2 5 5 0 0 0-9.6 1.2 3 3 0 0 0-.7 6Z" fill="#fff" stroke="#6FA889"/><path stroke="#3d9be0" d="M9 17.5v1.5M13 17.5v1.5M17 17.5v1.5"/>',
  rain: '<path d="M7 14.5h10a3.6 3.6 0 0 0 .3-7.2 5 5 0 0 0-9.6 1.2 3 3 0 0 0-.7 6Z" fill="#fff" stroke="#6FA889"/><path stroke="#3d9be0" d="m9 17-1 3M13 17l-1 3M17 17l-1 3"/>',
  snow: '<path d="M7 14.5h10a3.6 3.6 0 0 0 .3-7.2 5 5 0 0 0-9.6 1.2 3 3 0 0 0-.7 6Z" fill="#fff" stroke="#6FA889"/><path stroke="#7cb8e6" d="M9 17.5v3M7.7 18.2l2.6 1.6M7.7 19.8l2.6-1.6M15 17.5v3M13.7 18.2l2.6 1.6M13.7 19.8l2.6-1.6"/>',
  storm: '<path d="M7 14.5h10a3.6 3.6 0 0 0 .3-7.2 5 5 0 0 0-9.6 1.2 3 3 0 0 0-.7 6Z" fill="#e8eee9" stroke="#5f7a6b"/><path d="m12.5 14.5-2 4h3l-1.5 3.5" stroke="#FF8A3D"/>',
  moon: '<path d="M18.5 14.5A7.5 7.5 0 0 1 9.5 5.5a7.5 7.5 0 1 0 9 9Z" fill="#fff6d6" stroke="#e0a63c"/>',
};

export function icon(name, cls = '') {
  const body = P[name] ?? P.info;
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

export function wicon(name, night = false) {
  if (night && name === 'sun') name = 'moon';
  const body = W[name] ?? W.cloud;
  return `<svg viewBox="0 0 24 24" fill="none" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

// Dégradés SVG partagés : un dégradé référencé par url(#id) ne s'affiche pas si le
// premier élément portant cet id est dans un bloc masqué (display:none) — c'était le cas
// du logo en mode installation (barre du haut cachée). On regroupe donc toutes les <defs>
// dans un seul SVG toujours rendu (taille nulle) et on les retire des dessins.
let sprite = null;
const pending = [];
function mountSprite() {
  if (sprite || !document.body) return;
  sprite = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  sprite.setAttribute('aria-hidden', 'true');
  sprite.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
  sprite.innerHTML = '<defs>' + pending.join('') + '</defs>';
  document.body.prepend(sprite);
}
export function hoistDefs(svgText) {
  return svgText.replace(/<defs>([\s\S]*?)<\/defs>/g, (_, inner) => {
    pending.push(inner);
    if (sprite) sprite.firstChild.insertAdjacentHTML('beforeend', inner);
    return '';
  });
}
if (typeof document !== 'undefined') {
  if (document.body) queueMicrotask(mountSprite); else document.addEventListener('DOMContentLoaded', mountSprite);
}

export const LOGO = hoistDefs(`<svg class="logo" viewBox="0 0 64 64" aria-hidden="true">
  <defs>
    <linearGradient id="lg-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5ad694"/><stop offset="1" stop-color="#1d9152"/></linearGradient>
    <linearGradient id="lg-o" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffb070"/><stop offset="1" stop-color="#ec6b1c"/></linearGradient>
    <linearGradient id="lg-s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/></linearGradient>
  </defs>
  <rect x="2" y="2" width="60" height="60" rx="18" fill="url(#lg-g)"/>
  <path d="M10 46 24 26l8 10 6-7 16 17Z" fill="#fff" opacity=".92"/>
  <path d="M24 26l4 5-4 3-3-2Z" fill="#e9f8ef"/>
  <circle cx="45" cy="19" r="7" fill="url(#lg-o)"/>
  <path d="M8 50c8-3 16-3 24 0s16 3 24 0v4a8 8 0 0 1-8 6H16a8 8 0 0 1-8-6Z" fill="#136b3b" opacity=".35"/>
  <rect x="2" y="2" width="60" height="60" rx="18" fill="url(#lg-s)"/>
</svg>`);
