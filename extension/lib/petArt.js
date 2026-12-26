// Draws the pet as an SVG string. Inputs are fixed ids, never user text, so it is safe as HTML.

const INK = "#1b1530";
const line = `stroke="${INK}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"`;

const shinyEye = (x) => `
  <ellipse cx="${x}" cy="102" rx="13" ry="16" fill="${INK}"/>
  <ellipse cx="${x}" cy="107" rx="9" ry="9" fill="#4a7bff"/>
  <circle cx="${x - 4}" cy="96" r="5" fill="#fff"/><circle cx="${x + 5}" cy="109" r="2.5" fill="#fff"/>`;
const curveEye = (x, bend) => `<path d="M${x - 12} 104 q12 ${bend} 24 0" fill="none" ${line}/>`;
const both = (draw, ...args) => draw(70, ...args) + draw(130, ...args);

const smile = `<path d="M90 124 q5 7 10 0 q5 7 10 0" fill="none" ${line}/>`;
const FACES = {
  focused: `${both(shinyEye)}${smile}
    <path d="M56 80 l22 6 M144 80 l-22 6" ${line}/>`,
  content: both(shinyEye) + smile,
  worried: `${both(shinyEye)}<ellipse cx="100" cy="128" rx="6" ry="7" fill="${INK}"/>
    <path d="M56 84 l20 -8 M144 84 l-20 -8" ${line}/>
    <path d="M160 78 q9 14 0 18 q-9 -4 0 -18" fill="#7fd6ff" stroke="${INK}" stroke-width="3"/>`,
  happy: `${both(curveEye, -18)}
    <path d="M87 121 q13 22 26 0 z" fill="#ff7d92" ${line}/>`,
  sad: `${both(shinyEye)}<path d="M90 130 q10 -10 20 0" fill="none" ${line}/>
    <path d="M56 84 l20 -8 M144 84 l-20 -8" ${line}/>`,
  sleepy: `${both(curveEye, 4)}<path d="M92 126 h16" ${line}/>`,
  sleeping: `${both(curveEye, 14)}<path d="M94 125 q6 5 12 0" fill="none" ${line}/>
    <g class="zzz" fill="#ffd76a" font-family="system-ui" font-weight="800">
      <text x="158" y="54" font-size="22">z</text><text x="174" y="34" font-size="16">z</text></g>`,
};

const LOOKS_BEHIND = {
  wings: `<g fill="#fff" ${line}>
    <path d="M58 158 q-46 -34 -48 6 q10 2 14 10 q10 2 14 8 q14 0 24 -8 z"/>
    <path d="M142 158 q46 -34 48 6 q-10 2 -14 10 q-10 2 -14 8 q-14 0 -24 -8 z"/></g>`,
};
const LOOKS_FRONT = {
  scarf: `<path d="M62 142 q38 20 76 0 l3 14 q-41 20 -82 0 z" fill="#25b8a8" ${line}/>
    <path d="M118 158 l16 26 l-18 3 l-10 -26 z" fill="#1d978b" ${line}/>`,
  halo: `<ellipse cx="100" cy="22" rx="32" ry="9" fill="none" stroke="${INK}" stroke-width="13"/>
    <ellipse cx="100" cy="22" rx="32" ry="9" fill="none" stroke="#ffd76a" stroke-width="6"/>`,
  crown: `<path d="M72 42 l-4 -30 l18 14 l14 -20 l14 20 l18 -14 l-4 30 z" fill="#ffc83d" ${line}/>
    <circle cx="100" cy="31" r="4.5" fill="#e0455e"/>`,
};

export function petSvg({ mood = "content", look = "none", size = 160 } = {}) {
  return `<svg class="pet pet-${mood}" width="${size}" height="${size}" viewBox="0 0 200 210" aria-hidden="true">
    <ellipse cx="100" cy="200" rx="52" ry="7" fill="#000" opacity=".28"/>
    <g class="pet-body">
      ${LOOKS_BEHIND[look] ?? ""}
      <path class="pet-tail" d="M138 184 q38 4 34 -30" fill="none" stroke="${INK}" stroke-width="18" stroke-linecap="round"/>
      <path class="pet-tail" d="M138 184 q38 4 34 -30" fill="none" stroke="#a98bf0" stroke-width="9" stroke-linecap="round"/>
      <path d="M66 142 q-14 54 8 56 h52 q22 -2 8 -56 z" fill="#c9b6ff" ${line}/>
      <path d="M84 160 q16 -10 32 0 q6 28 -4 37 h-24 q-10 -9 -4 -37" fill="#f3ecff"/>
      <path d="M82 198 v-12 M118 198 v-12" ${line}/>
      <path d="M38 74 L40 24 L78 46 Z M162 74 L160 24 L122 46 Z" fill="#c9b6ff" ${line}/>
      <path d="M48 60 L49 38 L66 49 Z M152 60 L151 38 L134 49 Z" fill="#ff9db0"/>
      <path d="M100 38 c50 0 72 28 72 62 c0 36 -30 52 -72 52 s-72 -16 -72 -52 c0 -34 22 -62 72 -62 z" fill="#c9b6ff" ${line}/>
      <path d="M31 114 c6 26 34 35 69 35 s63 -9 69 -35 c-14 18 -38 24 -69 24 s-55 -6 -69 -24 z" fill="#a98bf0" opacity=".65"/>
      <path d="M92 42 l8 16 l8 -16" fill="#a98bf0" ${line}/>
      <ellipse cx="48" cy="124" rx="9" ry="5.5" fill="#ff9db0"/><ellipse cx="152" cy="124" rx="9" ry="5.5" fill="#ff9db0"/>
      ${FACES[mood] ?? FACES.content}
      ${LOOKS_FRONT[look] ?? ""}
    </g></svg>`;
}
