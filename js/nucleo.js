/* Inventário Alvoar · núcleo: utilidades de tela, armazenamento local e datas */
'use strict';

const CFG = window.INV_CONFIG || {};
const $ = s => document.querySelector(s);
const app = $('#app');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
const uid = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now() + '-' + Math.random().toString(16).slice(2) + Math.random().toString(16).slice(2));
let toastT;
function toast(msg, ms = 2800) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); }
const num = v => { if (v === '' || v == null) return null; const n = Number(String(v).replace(',', '.')); return isNaN(n) ? null : n; };
const fmtN = n => n == null ? '' : Number(n).toLocaleString('pt-BR');

/* ---------- datas ---------- */
const pad = n => String(n).padStart(2, '0');
const isoLocal = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hoje = () => isoLocal(new Date());
const dUTC = iso => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const diasEntre = (a, b) => Math.round((dUTC(b) - dUTC(a)) / 864e5);
const fmtBR = iso => iso ? iso.split('-').reverse().join('/') : '';
const fmtCurta = iso => { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${Number(d)}/${Number(m)}/${y.slice(2)}`; };
const fmtHora = ts => { if (!ts) return ''; const d = new Date(ts); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };

// Data como se escreve na folha: "24-1", "05-2", "24/01", "24/1/27", "2401", "240127".
// Sem ano: usa o ano da contagem; se ficar mais de 60 dias no passado, vai para o ano seguinte.
function parseData(txt, refIso) {
  const s = String(txt || '').trim();
  if (!s) return null;
  let d, m, y = null;
  if (/\D/.test(s)) {
    const p = s.split(/\D+/).filter(Boolean);
    if (p.length < 2 || p.length > 3) return null;
    d = +p[0]; m = +p[1]; if (p[2]) y = p[2].length === 2 ? 2000 + +p[2] : +p[2];
  } else {
    if (![4, 6, 8].includes(s.length)) return null;
    d = +s.slice(0, 2); m = +s.slice(2, 4); if (s.length === 6) y = 2000 + +s.slice(4, 6); if (s.length === 8) y = +s.slice(4, 8);
  }
  const ok = yy => { const dt = new Date(Date.UTC(yy, m - 1, d)); return m >= 1 && m <= 12 && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d; };
  const semAno = y == null; if (semAno) y = +refIso.slice(0, 4);
  if (!ok(y)) return null;
  let iso = `${y}-${pad(m)}-${pad(d)}`;
  if (semAno && diasEntre(refIso, iso) < -60 && ok(y + 1)) iso = `${y + 1}-${pad(m)}-${pad(d)}`;
  return iso;
}
