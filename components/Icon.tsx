// 单色线性图标（24 网格，描边），取代原来的表情符号。

const P: Record<string, React.ReactNode> = {
  // A card's own picture, picked in the editor (lib/cards CARD_ICONS).
  "edu-book": <><path d="M2 4.5h6a4 4 0 0 1 4 4V21a3 3 0 0 0-3-3H2z" /><path d="M22 4.5h-6a4 4 0 0 0-4 4V21a3 3 0 0 1 3-3h7z" /></>,
  "edu-writing": <><path d="M16.5 3.5a2.6 2.6 0 0 1 3.7 3.7L7.5 20 3 21l1-4.5z" /><path d="m14.5 5.5 3.7 3.7" /></>,
  "edu-idea": <><path d="M9 18h6" /><path d="M10 21.5h4" /><path d="M15 14.5c.2-1 .8-1.8 1.6-2.6A6 6 0 1 0 6 8c0 1.5.5 2.9 1.4 3.9.8.8 1.4 1.6 1.6 2.6" /></>,
  "edu-science": <><path d="M9 3h6" /><path d="M10 3v6.5L4.6 18.8A1.5 1.5 0 0 0 5.9 21h12.2a1.5 1.5 0 0 0 1.3-2.2L14 9.5V3" /><path d="M7.2 15h9.6" /></>,
  "edu-world": <><circle cx="12" cy="12" r="9.5" /><path d="M2.5 12h19" /><path d="M12 2.5a14.5 14.5 0 0 1 0 19 14.5 14.5 0 0 1 0-19" /></>,
  "edu-music": <><path d="M9 18V5.5l11-2.5v13" /><circle cx="6.5" cy="18" r="2.8" /><circle cx="17.5" cy="16" r="2.8" /></>,
  "edu-maths": <><rect x="4.5" y="2.5" width="15" height="19" rx="2.5" /><path d="M8 7h8" /><path d="M8 11.5h.01M12 11.5h.01M16 11.5h.01M8 15h.01M12 15h.01M16 15h.01M8 18.5h.01M12 18.5h.01M16 18.5h.01" /></>,
  "edu-art": <><path d="M12 21.5a9.5 9.5 0 1 1 9.5-9.5c0 2.6-2 3.8-3.8 3.8h-1.6a1.9 1.9 0 0 0-1.4 3.2 1.6 1.6 0 0 1-1.2 2.5z" /><circle cx="7.5" cy="11" r=".9" fill="currentColor" /><circle cx="10" cy="7" r=".9" fill="currentColor" /><circle cx="14.5" cy="7" r=".9" fill="currentColor" /><circle cx="17" cy="11" r=".9" fill="currentColor" /></>,
  "edu-grad": <><path d="M22 9.5 12 4.5 2 9.5l10 5z" /><path d="M6 11.5v5c3.3 2.6 8.7 2.6 12 0v-5" /><path d="M22 9.5V15" /></>,
  "edu-language": <><path d="M3 5h10" /><path d="M8 3v2" /><path d="M11 5c-.8 4-3.4 7-7 8.5" /><path d="M5.5 8.5c1.2 2.2 3 3.8 5.5 4.8" /><path d="m12.5 21 4-9 4 9" /><path d="M14 17.5h5" /></>,
  "edu-history": <><path d="M3 9 12 4l9 5" /><path d="M5 10v7.5M9.7 10v7.5M14.3 10v7.5M19 10v7.5" /><path d="M3.5 18h17" /><path d="M2.5 21h19" /></>,
  selfcheck: <><path d="M20 7h-9" /><path d="M14 17H5" /><circle cx="17" cy="17" r="3" /><circle cx="7" cy="7" r="3" /></>,
  studio: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.9" /><path d="M16 3.1a4 4 0 0 1 0 7.8" /></>,
  clock: <><circle cx="12" cy="12" r="9.5" /><path d="M12 7v5l3 2" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2" /><path d="M12 20v2" /><path d="m4.9 4.9 1.4 1.4" /><path d="m17.7 17.7 1.4 1.4" /><path d="M2 12h2" /><path d="M20 12h2" /><path d="m6.3 17.7-1.4 1.4" /><path d="m19.1 4.9-1.4 1.4" /></>,
  moon: <path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11z" />,
  calendar: <><rect x="3" y="4.5" width="18" height="16.5" rx="2.5" /><path d="M3 9.5h18" /><path d="M8 2.5v4" /><path d="M16 2.5v4" /></>,
  star: <path d="M11.5 2.8a.6.6 0 0 1 1 0l2.6 5.3 5.8.8a.6.6 0 0 1 .3 1l-4.2 4.1 1 5.8a.6.6 0 0 1-.8.6L12 17.7l-5.2 2.7a.6.6 0 0 1-.8-.6l1-5.8-4.2-4.1a.6.6 0 0 1 .3-1l5.8-.8z" />,
  camera: <><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z" /><circle cx="12" cy="13" r="3" /></>,
  message: <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />,
  timer: <><path d="M10 2h4" /><path d="M12 14l3-3" /><circle cx="12" cy="14" r="8" /></>,
  screen: <><rect x="2.5" y="3.5" width="19" height="13" rx="2" /><path d="M8.5 21h7" /><path d="M12 16.5V21" /></>,
  // Settings → AI's jobs (0.6.100): watching videos, listening to recordings, making pictures.
  // A card to another lesson (the card's ⋯ menu, Move to).
  "move-to": <><path d="M4 12h12" /><path d="m12 7 5 5-5 5" /><path d="M20 4v16" /></>,
  "screen-play": <><rect x="2.5" y="3.5" width="19" height="13" rx="2" /><path d="M8 21h8M12 16.5V21" /><path d="m10.5 7.5 4 2.5-4 2.5z" /></>,
  "ear-waves": <><path d="M5 9a5.5 5.5 0 1 1 11 0c0 5-5 5-5 8.5a3 3 0 1 1-6 0" /><path d="M19.5 7a6 6 0 0 1 0 6M22 4.5a10 10 0 0 1 0 11" /></>,
  "image-star": <><path d="M21 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7" /><path d="m3 17 5-5 4 4 3-3 6 6" /><path d="M18.5 1.8c.3 1.9 1.1 2.7 3 3-1.9.3-2.7 1.1-3 3-.3-1.9-1.1-2.7-3-3 1.9-.3 2.7-1.1 3-3z" /></>,
  board: <><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></>,
  text: <><path d="M4 6h16" /><path d="M4 12h16" /><path d="M4 18h10" /></>,
  image: <><rect x="3" y="3" width="18" height="18" rx="2.5" /><circle cx="9" cy="9" r="2" /><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21" /></>,
  video: <><rect x="2.5" y="5" width="14" height="14" rx="2.5" /><path d="m16.5 10 5-3v10l-5-3" /></>,
  audio: <><path d="M2 10v3" /><path d="M6 6v11" /><path d="M10 3v18" /><path d="M14 8v7" /><path d="M18 5v13" /><path d="M22 10v3" /></>,
  file: <><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5z" /><path d="M14 2v6h6" /></>,
  addtable: <><rect x="3" y="4" width="18" height="16" rx="2.5" /><path d="M5.5 4h13A2.5 2.5 0 0 1 21 6.5V10H3V6.5A2.5 2.5 0 0 1 5.5 4z" fill="currentColor" /><path d="M12 10v10" /><path d="M3 15h18" /></>,
  table: <><rect x="3" y="4" width="18" height="16" rx="2.5" /><path d="M3 10h18" /><path d="M3 15h18" /><path d="M10 4v16" /></>,
  checkbox: <><rect x="3" y="3" width="18" height="18" rx="3.5" /><path d="m8 12.5 2.8 2.8L16.5 9" /></>,
  ordered: <><path d="M10 6h11" /><path d="M10 12h11" /><path d="M10 18h11" /><path d="M4 4.5 5.5 4v5" /><path d="M6.5 19.5h-3l3-3.5a1.4 1.4 0 0 0-2.6-1" /></>,
  groups: <><circle cx="6" cy="7" r="2.5" /><circle cx="18" cy="7" r="2.5" /><path d="M2 15.5a4 4 0 0 1 8 0" /><path d="M14 15.5a4 4 0 0 1 8 0" /><path d="M2 20h8" /><path d="M14 20h8" /></>,
  glue: <><path d="M12 2.5 10.2 7h3.6z" /><path d="M7.5 10a3 3 0 0 1 3-3h3a3 3 0 0 1 3 3v9a2.5 2.5 0 0 1-2.5 2.5h-4A2.5 2.5 0 0 1 7.5 19z" /><path d="M7.5 13.5h9" /></>,
  scissors: <><circle cx="6" cy="6" r="3" /><circle cx="6" cy="18" r="3" /><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12" /></>,
  link: <><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" /><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" /></>,
  mic: <><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M19 10v1a7 7 0 0 1-14 0v-1" /><path d="M12 18v4" /></>,
  ear: <><path d="M6 8.5a6.5 6.5 0 1 1 13 0c0 6-6 6-6 10a3.5 3.5 0 1 1-7 0" /><path d="M15 8.5a2.5 2.5 0 0 0-5 0v1a2 2 0 1 1 0 4" /></>,
  upload: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m17 8-5-5-5 5" /><path d="M12 3v12" /></>,
  download: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m7 10 5 5 5-5" /><path d="M12 15V3" /></>,
  play: <path d="M7 4.5v15l12-7.5z" />,
  pause: <><rect x="6" y="4.5" width="4" height="15" rx="1" /><rect x="14" y="4.5" width="4" height="15" rx="1" /></>,
  stop: <rect x="6" y="6" width="12" height="12" rx="2" />,
  read: <><path d="M2 4h6a4 4 0 0 1 4 4v12a3 3 0 0 0-3-3H2z" /><path d="M22 4h-6a4 4 0 0 0-4 4v12a3 3 0 0 1 3-3h7z" /></>,
  explore: <><circle cx="12" cy="12" r="9.5" /><path d="m15.9 8.1-1.9 5.9-5.9 1.9 1.9-5.9z" /></>,
  practice: <><path d="M20.2 6.8a2.1 2.1 0 0 0-3-3L4.3 16.7a2 2 0 0 0-.5.8L2.6 21.4l3.9-1.2a2 2 0 0 0 .8-.5z" /><path d="m14.5 6.5 3 3" /></>,
  wall: <><path d="M15.5 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8.5z" /><path d="M15 3v4a2 2 0 0 0 2 2h4" /></>,
  submit: <><path d="M22 12h-6l-2 3h-4l-2-3H2" /><path d="M5.4 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.4-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.8 1.1z" /></>,
  quiz: <><circle cx="12" cy="12" r="9.5" /><circle cx="12" cy="12" r="5.5" /><circle cx="12" cy="12" r="1.5" /></>,
  questions: <><path d="m3 6.5 2 2 3.5-4" /><path d="m3 17 2 2 3.5-4" /><path d="M12.5 7H21" /><path d="M12.5 17.5H21" /></>,
  page: <><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5z" /><path d="M8 11h8" /><path d="M8 15h5" /></>,
  discuss: <><path d="M14.5 8.5a2 2 0 0 1-2 2H6l-4 3.5v-10a2 2 0 0 1 2-2h8.5a2 2 0 0 1 2 2z" /><path d="M18 8h2a2 2 0 0 1 2 2v11.5l-4-3.5h-6.5a2 2 0 0 1-2-2v-1.5" /></>,
  reflect: <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22z" />,
  lock: <><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7.5a4 4 0 0 1 8 0V11" /></>,
  unlock: <><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7.5a4 4 0 0 1 7.6-1.7" /></>,
  check: <path d="M20 6 9 17l-5-5" />,
  x: <><path d="M18 6 6 18" /><path d="m6 6 12 12" /></>,
  plus: <><path d="M5 12h14" /><path d="M12 5v14" /></>,
  minus: <path d="M5 12h14" />,
  more: <><circle cx="5" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="19" cy="12" r="1.2" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5" /><path d="M12 7.6v.4" /></>,
  grip: <><circle cx="9" cy="6" r="1" /><circle cx="9" cy="12" r="1" /><circle cx="9" cy="18" r="1" /><circle cx="15" cy="6" r="1" /><circle cx="15" cy="12" r="1" /><circle cx="15" cy="18" r="1" /></>,
  search: <><circle cx="11" cy="11" r="7.5" /><path d="m20.5 20.5-4.2-4.2" /></>,
  cloud: <path d="M17.5 19H9a7 7 0 1 1 6.7-9h1.8a4.5 4.5 0 1 1 0 9z" />,
  globe: <><circle cx="12" cy="12" r="9.5" /><path d="M12 2.5a14 14 0 0 0 0 19 14 14 0 0 0 0-19" /><path d="M2.5 12h19" /></>,
  sparkles: <path d="M9.9 15.5a2 2 0 0 0-1.4-1.4l-6.1-1.6a.5.5 0 0 1 0-1l6.1-1.6a2 2 0 0 0 1.4-1.4l1.6-6.1a.5.5 0 0 1 1 0l1.6 6.1a2 2 0 0 0 1.4 1.4l6.1 1.6a.5.5 0 0 1 0 1l-6.1 1.6a2 2 0 0 0-1.4 1.4l-1.6 6.1a.5.5 0 0 1-1 0z" />,
  library: <><path d="m16 6 4 14" /><path d="M12 6v14" /><path d="M8 8v12" /><path d="M4 4v16" /></>,
  type: <><path d="M4 7V4h16v3" /><path d="M9 20h6" /><path d="M12 4v16" /></>,
  plug: <><path d="M12 22v-5" /><path d="M9 8V2" /><path d="M15 8V2" /><path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8z" /></>,
  chevron: <path d="m6 9 6 6 6-6" />,
  alignleft: <path d="M4 6h16M4 10h10M4 14h16M4 18h10" />,
  aligncenter: <path d="M4 6h16M7 10h10M4 14h16M7 18h10" />,
  alignright: <path d="M4 6h16M10 10h10M4 14h16M10 18h10" />,
  alignjustify: <path d="M4 6h16M4 10h16M4 14h16M4 18h16" />,
  pencil: <><path d="M17 3a2.8 2.8 0 0 1 4 4L7.5 20.5 2 22l1.5-5.5z" /><path d="m15 5 4 4" /></>,
  fold: <><path d="m7 20 5-5 5 5" /><path d="m7 4 5 5 5-5" /></>,
  unfold: <><path d="m7 15 5 5 5-5" /><path d="m7 9 5-5 5 5" /></>,
  back: <><path d="m12 19-7-7 7-7" /><path d="M19 12H5" /></>,
  users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.9" /><path d="M16 3.1a4 4 0 0 1 0 7.8" /></>,
  send: <><path d="M22 2 11 13" /><path d="M22 2 15 22l-4-9-9-4 20-7z" /></>,
  share: <path d="M14 4.5 21 10.5 14 16.5V13c-5 0-8.5 1.6-11 6 .6-6.5 4.3-10.6 11-11z" />,
  user: <><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></>,
  split: <><path d="M16 3h5v5" /><path d="M8 3H3v5" /><path d="M12 22v-8.3a4 4 0 0 0-1.2-2.9L3 3" /><path d="m15 9 6-6" /></>,
  tool: <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z" />,
  external: <><path d="M15 3h6v6" /><path d="M10 14 21 3" /><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /></>,
  trash: <><path d="M3 6h18" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></>,
  eye: <><path d="M2.1 12.3a1 1 0 0 1 0-.6 10.8 10.8 0 0 1 19.8 0 1 1 0 0 1 0 .6 10.8 10.8 0 0 1-19.8 0" /><circle cx="12" cy="12" r="3" /></>,
  "eye-off": <><path d="M2.1 12.3a1 1 0 0 1 0-.6 10.8 10.8 0 0 1 19.8 0 1 1 0 0 1 0 .6 10.8 10.8 0 0 1-19.8 0" /><circle cx="12" cy="12" r="3" /><path d="m3 21 18-18" /></>,
  reset: <><path d="M3 12a9 9 0 1 0 9-9 9.8 9.8 0 0 0-6.7 2.7L3 8" /><path d="M3 3v5h5" /></>,
  insert: <><path d="M20 4v7a4 4 0 0 1-4 4H4" /><path d="m9 10-5 5 5 5" /></>,
  arrow: <><path d="M5 12h14" /><path d="m12 5 7 7-7 7" /></>,
  swap: <><path d="M4 8h14" /><path d="m14 4 4 4-4 4" /><path d="M20 16H6" /><path d="m10 20-4-4 4-4" /></>,
  settings: <><path d="M20 7h-9" /><path d="M14 17H5" /><circle cx="17" cy="17" r="3" /><circle cx="7" cy="7" r="3" /></>,
  builder: <><rect x="3" y="3" width="8" height="8" rx="1.5" /><rect x="13" y="13" width="8" height="8" rx="1.5" /><path d="M17 3v8" /><path d="M13 7h8" /><path d="M3 17h8" /></>,
  translate: <><path d="m5 8 6 6" /><path d="m4 14 6-6 2-3" /><path d="M2 5h12" /><path d="M7 2h1" /><path d="m22 22-5-10-5 10" /><path d="M14 18h6" /></>,
  spellcheck: <><path d="m6 16 6-12 6 12" /><path d="M8 12h8" /><path d="m16 20 2 2 4-4" /></>,
  chart: <><path d="M3 3v16a2 2 0 0 0 2 2h16" /><path d="M18 17V9" /><path d="M13 17V5" /><path d="M8 17v-3" /></>,
  activity: <path d="M22 12h-2.5a2 2 0 0 0-1.9 1.5l-2.4 8.3a.3.3 0 0 1-.5 0L9.2 2.2a.3.3 0 0 0-.5 0l-2.3 8.3A2 2 0 0 1 4.5 12H2" />,
  leaf: <><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10Z" /><path d="M2 21c0-3 1.9-5.4 5.1-6C9.5 14.5 12 13 13 12" /></>,
  flask: <><path d="M10 2v7.3" /><path d="M14 9.3V2" /><path d="M8.5 2h7" /><path d="M14 9.3a6.5 6.5 0 1 1-4 0" /><path d="M5.5 16h13" /></>,
  coins: <><circle cx="8" cy="8" r="6" /><path d="M18.1 10.4A6 6 0 1 1 10.3 18" /><path d="M7 6h1v4" /><path d="m16.7 13.9.7.7-2.8 2.8" /></>,
  graduation: <><path d="M21.4 10.9a1 1 0 0 0 0-1.8l-8.6-3.9a2 2 0 0 0-1.7 0L2.6 9.1a1 1 0 0 0 0 1.8l8.6 3.9a2 2 0 0 0 1.7 0z" /><path d="M22 10v6" /><path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5" /></>,
  // Lists: dots, or numbers, before three lines.
  "list-bullets": <><path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4.5" cy="6" r="1" fill="currentColor" /><circle cx="4.5" cy="12" r="1" fill="currentColor" /><circle cx="4.5" cy="18" r="1" fill="currentColor" /></>,
  "list-numbers": <><path d="M10 6h10M10 12h10M10 18h10" /><path d="M4 4.5 5.5 4v4M4 8h3" /><path d="M4 11.2c.3-.8 2.8-.9 2.8.4 0 1-2.8 1.6-2.8 3.4h3" /></>,
  // Layers, struck through: a bundle undone (Unbundle).
  "layers-off": <><path d="m12.8 2.2a2 2 0 0 0-1.6 0L2.6 6.1a1 1 0 0 0 0 1.8l8.6 3.9a2 2 0 0 0 1.6 0l8.6-3.9a1 1 0 0 0 0-1.8z" /><path d="m2 12 9.2 4.2a2 2 0 0 0 1.6 0L22 12" /><path d="m2 17 9.2 4.2a2 2 0 0 0 1.6 0L22 17" /><path d="M3 3l18 18" /></>,
  shelf: <><path d="M3 3h18v17.5H3z" /><path d="M3 11.8h18" /><path d="M6.5 11.8V6.5M9.5 11.8V5.5M12.5 11.8V7.3M6.5 20.5v-5.2M9.8 20.5v-6M15 20.5v-4.6" /></>,
  copy: <><rect x="8.5" y="8.5" width="12.5" height="12.5" rx="2.5" /><path d="M15.5 8.5V5.5a2.5 2.5 0 0 0-2.5-2.5H5.5A2.5 2.5 0 0 0 3 5.5V13a2.5 2.5 0 0 0 2.5 2.5h3" /></>,
  layers: <><path d="m12.8 2.2a2 2 0 0 0-1.6 0L2.6 6.1a1 1 0 0 0 0 1.8l8.6 3.9a2 2 0 0 0 1.6 0l8.6-3.9a1 1 0 0 0 0-1.8z" /><path d="m2 12 9.2 4.2a2 2 0 0 0 1.6 0L22 12" /><path d="m2 17 9.2 4.2a2 2 0 0 0 1.6 0L22 17" /></>,
};

export const CONNECTOR_ICON: Record<string, string> = {
  wikipedia: "globe",
  openlibrary: "library",
  weather: "cloud",
  ai: "sparkles",
  words: "type",
  dictionary: "read",
  grammar: "spellcheck",
  speech: "mic",
  translate: "translate",
  openalex: "graduation",
  openverse: "image",
  worldbank: "chart",
  quakes: "activity",
  species: "leaf",
  chemistry: "flask",
  currency: "coins",
  nasa: "star",
  youtube: "video",
};

export function Icon({ name, size = 15, className = "", strokeWidth = 1.7 }: { name: string; size?: number; className?: string; strokeWidth?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`flex-none ${className}`}
      aria-hidden="true"
    >
      {P[name] ?? P.plug}
    </svg>
  );
}

/** 像 Linear 一样的状态图标：虚线圈 = 没开始，半圆 = 进行中，实心勾 = 完成。 */
export function StatusIcon({ status, size = 14 }: { status: "todo" | "doing" | "done"; size?: number }) {
  if (status === "done") {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" className="flex-none" aria-hidden="true">
        <circle cx="8" cy="8" r="7" fill="var(--color-ok)" />
        <path d="m5 8.2 2 2 4-4.2" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (status === "doing") {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" className="flex-none" aria-hidden="true">
        <circle cx="8" cy="8" r="6.2" fill="none" stroke="var(--color-warn)" strokeWidth="1.6" />
        <path d="M8 4.2a3.8 3.8 0 0 1 0 7.6z" fill="var(--color-warn)" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" className="flex-none" aria-hidden="true">
      <circle cx="8" cy="8" r="6.2" fill="none" stroke="#8f8f8a" strokeWidth="1.6" strokeDasharray="2.4 2.2" />
    </svg>
  );
}

export function Avatar({ name, size = 20 }: { name: string; size?: number }) {
  return (
    <span
      className="inline-flex flex-none items-center justify-center rounded-full bg-[#ececea] font-medium text-ink-2"
      style={{ width: size, height: size, fontSize: size * 0.48 }}
      aria-hidden="true"
    >
      {/* The first letter (skipping a leading @ or symbol), always a capital. A name ending in a single letter or number
          (Demo Student A, Team 2) shows that instead, so names that start the same stay apart. */}
      {(name.trim().match(/\s([\p{L}\p{N}])$/u)?.[1] ?? name.match(/\p{L}|\p{N}/u)?.[0] ?? "?").toUpperCase()}
    </span>
  );
}
