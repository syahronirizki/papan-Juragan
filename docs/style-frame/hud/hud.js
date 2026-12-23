// Sketches of the interface over the real board. ?view=portrait|landscape|desktop, and &dialog=build|trade
const query = new URLSearchParams(location.search);
const view = query.get('view') ?? 'portrait';
const dialog = query.get('dialog');
document.body.className = view;
document.body.style.backgroundImage = `url(board-${view}.png)`;
const wide = view === 'desktop';

const icon = (path) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
const MAP = icon('<rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M8.5 4v16M15.5 4v16M4 8.5h16M4 15.5h16"/><rect x="8.5" y="8.5" width="7" height="7" fill="rgb(38 46 92)" stroke="none"/>');
const FULL = icon('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>');
const MENU = icon('<path d="M4 7h16M4 12h16M4 17h16"/>');
const key = (name) => (wide ? `<kbd>${name}</kbd>` : '');

const PLAYERS = [
  ['becak', 'Roni', 340, '#1D4E9E', true],
  ['kancil', 'Bu Sri', 390, '#C4311F'],
  ['pinisi', 'Ani', 505, '#F6B73C'],
  ['ayam', 'Budi', 360, '#2F7D4F'],
];
const players = PLAYERS.map(([piece, name, cash, color, turn]) => `
  <div class="plate player ${turn ? 'turn' : ''}" style="--color:${color}">
    <img src="token-${piece}.png" alt="" /><div style="min-width:0;max-width:100%"><div class="name">${name}</div><div class="cash">Rp${cash} jt</div></div>
  </div>`).join('');

/** The clock runs around the button: `part` of the way is left. */
const main = (text, part, hint = '') => `
  <button class="main"><svg><rect class="track" x="2" y="2" rx="15" pathLength="100" style="width:calc(100% - 4px);height:calc(100% - 4px)"/><rect x="2" y="2" rx="15" pathLength="100" stroke-dasharray="${part} 100" style="width:calc(100% - 4px);height:calc(100% - 4px)"/></svg>${text}${hint}</button>`;

const waves = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='18' height='14'%3E%3Cpath d='M0 9L4.5 5L9 9L13.500 5L18 9' fill='none' stroke='white' stroke-width='1.8'/%3E%3C/svg%3E")`;
const now = `
  <section class="plate now" style="--rim:#2E9E8F">
    <div class="band"></div>
    <div class="head"><h2>Jayapura</h2><span class="time">31 detik</span></div>
    <p>Sewa <b>Rp15 jt</b>. Kamu sudah punya Ambon, jadi setelah ini <b>bisa mulai membangun</b>.${view === 'landscape' ? '' : ' Sisa uang Rp220 jt.'}</p>
    ${main('Beli Rp120 jt', 69, key('Spasi'))}
    <div class="tray"><button class="second">Lelang saja${key('L')}</button><button class="second">Jual / gadai${key('B')}</button></div>
  </section>`;

const region = { sumatra: '#D9A21B', timur: '#2E9E8F', jawa: '#7A4FBF', transport: '#1F2F6B' };
const choice = (name, color, has, note, on) => `
  <div class="choice ${on ? 'on' : ''}" style="--region:${color}"><i></i><div><b>${name}</b><div class="steps">${[1, 2, 3, 4].map((n) => `<span class="${n <= has ? 'has' : n === has + 1 && on ? 'new' : ''}"></span>`).join('')}</div></div><small>${note}</small></div>`;
const build = `
  <div class="shade"></div>
  <section class="plate dialog">
    <div class="head"><h2>Bangun</h2><span class="time">38 detik</span></div>
    <div>
      ${choice('Palembang', region.sumatra, 2, 'Rp115 jt', true)}
      ${choice('Medan', region.sumatra, 2, 'Rp120 jt')}
      ${choice('Ambon', region.timur, 0, 'Rp50 jt')}
    </div>
    <div><small>Ruko jadi Pasar, sisa uang Rp225 jt. Sewa dari</small>
      <div class="change"><del>Rp290 jt</del> menjadi <ins>Rp530 jt</ins></div></div>
    <div class="buttons"><button class="second">Kembali</button>${main('Bangun Rp115 jt', 84)}</div>
  </section>`;
const pick = (name, color, on) => `<div class="pick" style="--region:${color}"><i></i>${name}<u class="${on ? 'on' : ''}"></u></div>`;
const cash = (text) => `<div class="cashrow"><span>−</span>${text}<span>+</span></div>`;
const trade = `
  <div class="shade"></div>
  <section class="plate dialog">
    <div class="head"><h2>Tukar dengan Budi</h2><span class="time">38 detik</span></div>
    <div class="sides">
      <div style="--color:#1D4E9E"><h3>Kamu beri</h3>${pick('Ambon', region.timur, true)}${pick('Semarang', region.jawa)}${pick('Dermaga Merak', region.transport)}${cash('Rp120 jt')}</div>
      <div style="--color:#2F7D4F"><h3>Kamu dapat</h3>${pick('Padang', region.sumatra, true)}${pick('Sorong', region.timur)}${pick('Kupang', '#E8743B')}${cash('Rp0 jt')}</div>
    </div>
    <div class="result">Setelah ini kamu punya <b>seluruh Sumatra</b>: sewa Palembang dan Medan naik 25%. Budi jadi punya 2 kota di Maluku &amp; Papua dan bisa membangun di sana.</div>
    <div class="buttons"><button class="second">Kembali${key('Esc')}</button>${main('Tawarkan ke Budi', 84, key('Enter'))}</div>
  </section>`;

document.body.innerHTML = `
  <div class="top"><span class="round">Putaran 8 dari 12</span><button class="tool" aria-label="Seluruh papan">${MAP}${key('M')}</button><button class="tool" aria-label="Layar penuh">${FULL}${key('F')}</button><button class="tool" aria-label="Menu">${MENU}${key('Esc')}</button></div>
  <div class="players">${players}</div>
  ${dialog ? '' : now}
  ${dialog === 'build' ? build : dialog === 'trade' ? trade : ''}`;
const plate = document.querySelector('.now');
plate?.style.setProperty('--pattern', waves);
