// Liegestütz-Charakter „Pear“: eine kleine Birne, die mit jeder Liegestütze stärker wird.
// Reines SVG, ohne Bilder. Stärke s läuft stufenlos von 0 bis 6 (eine Stufe pro Meilenstein),
// dazwischen wachsen Arme und Schultern ein kleines Stück mit.

export const MILESTONES = [
  { n: 100, icon: '🌱', name: 'Frischling', text: 'Die ersten 100 Liegestütze' },
  { n: 500, icon: '🔥', name: 'Durchstarter', text: '500 Liegestütze' },
  { n: 1000, icon: '💪', name: 'Kraftpaket', text: '1.000 Liegestütze' },
  { n: 2500, icon: '🏅', name: 'Muskelbirne', text: '2.500 Liegestütze' },
  { n: 5000, icon: '🦸', name: 'Superbirne', text: '5.000 Liegestütze' },
  { n: 10000, icon: '👑', name: 'Legende', text: '10.000 Liegestütze' },
];
export const START_NAME = 'Birnchen';

/** Stufe (0–6) und Fortschritt zur nächsten Stufe aus der Gesamtzahl. */
export function levelOf(total) {
  let level = 0;
  while (level < MILESTONES.length && total >= MILESTONES[level].n) level++;
  const from = level ? MILESTONES[level - 1].n : 0;
  const next = MILESTONES[level] || null;
  const frac = next ? Math.max(0, Math.min(1, (total - from) / (next.n - from))) : 1;
  return {
    level,
    name: level ? MILESTONES[level - 1].name : START_NAME,
    next,
    frac,
    missing: next ? next.n - total : 0,
    strength: Math.min(MILESTONES.length, level + (next ? frac * 0.6 : 0)),
  };
}

const f = (n) => Math.round(n * 10) / 10;

/** SVG des Charakters. strength: 0–6 (darf Kommastellen haben). */
export function buddySvg(strength, { size = 180, anim = true, cls = '' } = {}) {
  const s = Math.max(0, Math.min(6, strength || 0));
  const L = Math.floor(s + 1e-9); // erreichte Stufe
  const gold = L >= 6;
  const body = gold ? '#ffd23f' : '#a3d65c';
  const shade = gold ? '#e0a400' : '#7fbf3f';
  const skin = gold ? '#f2b705' : '#8cc94a';

  // Maße, die mit der Stärke wachsen
  const chestRx = 30 + s * 3.2;
  const chestRy = 31 + s * 0.8;
  const armW = 8 + s * 2.3;
  const bicep = s > 0.25 ? 2 + s * 2.5 : 0;
  const fist = 6.5 + s * 1.1;
  const shX = chestRx - 5;
  const elX = chestRx + 20 + s * 2;
  const elY = 12;
  const fiX = elX + 2;
  const fiY = -20 - s * 1.5;

  const arm = (dir) => {
    const sx = dir * shX, ex = dir * elX, fx = dir * fiX;
    const bx = dir * (shX + (elX - shX) * 0.5), by = elY - 3 - s * 0.4;
    return `<g>
      ${anim ? `<animateTransform attributeName="transform" type="rotate" values="0 ${f(sx)} 10;${-dir * 7} ${f(sx)} 10;0 ${f(sx)} 10" dur="1.8s" repeatCount="indefinite"/>` : ''}
      <path d="M${f(sx)} 10 L${f(ex)} ${elY} L${f(fx)} ${f(fiY)}" fill="none" stroke="${skin}" stroke-width="${f(armW)}" stroke-linecap="round" stroke-linejoin="round"/>
      ${bicep ? `<circle cx="${f(bx)}" cy="${f(by)}" r="${f(bicep)}" fill="${skin}"/><path d="M${f(bx - dir * bicep * 0.5)} ${f(by - bicep * 0.55)} q${f(dir * bicep * 0.45)} ${f(-bicep * 0.35)} ${f(dir * bicep * 0.9)} 0" fill="none" stroke="#ffffff" stroke-opacity=".45" stroke-width="2" stroke-linecap="round"/>` : ''}
      ${L >= 2 ? `<rect x="${f(fx - armW / 2 - 1.5)}" y="${f(fiY + fist * 0.9)}" width="${f(armW + 3)}" height="6" rx="2" fill="#ff5c5c"/>` : ''}
      <circle cx="${f(fx)}" cy="${f(fiY)}" r="${f(fist)}" fill="${skin}"/>
    </g>`;
  };

  const cape = L >= 5 ? `<path d="M${f(-shX + 4)} -4 C ${f(-chestRx - 34)} 60, ${f(-chestRx - 20)} 96, ${f(-chestRx - 38)} 104 L ${f(chestRx + 38)} 104 C ${f(chestRx + 20)} 96, ${f(chestRx + 34)} 60, ${f(shX - 4)} -4 Z" fill="#e8384f"/>` : '';
  const crown = gold ? `<g transform="translate(0 ${f(-chestRy - 22)})">
      <path d="M-20 10 L-22 -10 L-10 0 L0 -14 L10 0 L22 -10 L20 10 Z" fill="#ffd23f" stroke="#c98d00" stroke-width="2" stroke-linejoin="round"/>
      <circle cx="0" cy="-14" r="3" fill="#ff5c8a"/><circle cx="-22" cy="-10" r="2.5" fill="#4aa8ff"/><circle cx="22" cy="-10" r="2.5" fill="#4aa8ff"/>
    </g>` : '';
  const sparkles = gold ? ['-70,-60', '72,-40', '-64,40', '70,52'].map((p, i) => `<path transform="translate(${p})" d="M0 -7 L2 -2 L7 0 L2 2 L0 7 L-2 2 L-7 0 L-2 -2 Z" fill="#ffd23f">${anim ? `<animate attributeName="opacity" values="0;1;0" dur="1.6s" begin="${i * 0.4}s" repeatCount="indefinite"/>` : ''}</path>`).join('') : '';
  const headband = L >= 1 ? `<path d="M${f(-chestRx * 0.93)} ${f(-chestRy * 0.42)} Q 0 ${f(-chestRy * 0.62)} ${f(chestRx * 0.93)} ${f(-chestRy * 0.42)}" fill="none" stroke="#ff5c5c" stroke-width="7" stroke-linecap="round"/>
      <path d="M${f(chestRx * 0.9)} ${f(-chestRy * 0.42)} l10 -6 M${f(chestRx * 0.9)} ${f(-chestRy * 0.42)} l12 3" stroke="#ff5c5c" stroke-width="4.5" stroke-linecap="round"/>` : '';
  const brows = L >= 3
    ? `<path d="M-18 -18 L-7 -14 M18 -18 L7 -14" stroke="#1d2b16" stroke-width="3.2" stroke-linecap="round"/>`
    : '';
  const mouth = L >= 2
    ? `<path d="M-10 4 Q0 15 10 4 Z" fill="#1d2b16"/><path d="M-6 9 Q0 12 6 9" stroke="#ff8fa3" stroke-width="2.5" fill="none" stroke-linecap="round"/>`
    : `<path d="M-6 5 Q0 10 6 5" stroke="#1d2b16" stroke-width="2.6" fill="none" stroke-linecap="round"/>`;
  const sweat = L === 0 ? `<path d="M${f(chestRx - 2)} -16 q4 7 0 10 q-4 -3 0 -10Z" fill="#7cc7ff">${anim ? '<animate attributeName="opacity" values="1;.2;1" dur="2s" repeatCount="indefinite"/>' : ''}</path>` : '';
  const abs = L >= 3 ? [-1, 1].map((x) => [28, 42, 56].map((y) => `<rect x="${x < 0 ? -15 : 3}" y="${y}" width="12" height="10" rx="4" fill="${shade}" opacity=".55"/>`).join('')).join('') : '';
  const medal = L >= 4 ? `<path d="M-9 ${f(chestRy - 8)} L0 ${f(chestRy + 6)} L9 ${f(chestRy - 8)}" stroke="#4aa8ff" stroke-width="4" fill="none"/><circle cx="0" cy="${f(chestRy + 12)}" r="7" fill="#ffd23f" stroke="#c98d00" stroke-width="2"/>` : '';

  return `<svg class="buddy ${cls}" viewBox="0 0 200 220" width="${size}" height="${Math.round(size * 1.1)}" role="img" aria-label="Pear-Charakter Stufe ${L}">
    <ellipse cx="100" cy="208" rx="${f(52 + s * 4)}" ry="7" fill="#000" opacity=".18"/>
    <g transform="translate(100 102)">
      <g>
        ${anim ? '<animateTransform attributeName="transform" type="translate" values="0 0;0 -4;0 0" dur="1.8s" repeatCount="indefinite"/>' : ''}
        ${sparkles}
        ${cape}
        <path d="M-14 84 v14 h-9 M14 84 v14 h9" stroke="${shade}" stroke-width="8" stroke-linecap="round" fill="none"/>
        <ellipse cx="0" cy="46" rx="44" ry="${f(43 - s * 0.4)}" fill="${body}"/>
        <path d="M${f(-chestRx + 2)} 8 L-42 40 L42 40 L${f(chestRx - 2)} 8 Z" fill="${body}"/>
        <ellipse cx="0" cy="0" rx="${f(chestRx)}" ry="${f(chestRy)}" fill="${body}"/>
        <ellipse cx="-14" cy="-12" rx="9" ry="6" fill="#fff" opacity=".22" transform="rotate(-30 -14 -12)"/><ellipse cx="-24" cy="40" rx="8" ry="16" fill="#fff" opacity=".12"/>
        ${abs}
        ${medal}
        <path d="M0 ${f(-chestRy + 1)} l4 -13" stroke="#6b4a2b" stroke-width="4.5" stroke-linecap="round"/>
        <ellipse cx="13" cy="${f(-chestRy - 14)}" rx="9" ry="4.5" fill="#5fae3a" transform="rotate(-18 13 ${f(-chestRy - 14)})"/>
        ${crown}
        ${headband}
        <circle cx="-11" cy="-8" r="4.6" fill="#1d2b16"/><circle cx="11" cy="-8" r="4.6" fill="#1d2b16"/>
        <circle cx="-9.5" cy="-9.5" r="1.5" fill="#fff"/><circle cx="12.5" cy="-9.5" r="1.5" fill="#fff"/>
        ${brows}
        <ellipse cx="-20" cy="3" rx="5" ry="3" fill="#ff8fa3" opacity=".55"/><ellipse cx="20" cy="3" rx="5" ry="3" fill="#ff8fa3" opacity=".55"/>
        ${mouth}
        ${sweat}
        ${arm(-1)}${arm(1)}
      </g>
    </g>
  </svg>`;
}
