/* My Finance – personal finance PWA
 * Data lives in Google Sheets (via Apps Script web app); this file does all calculations.
 * Works offline: every change is queued locally and synced when online. */
'use strict';

/* =============================================================== basics */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { toast('Storage full – please sync / export'); } }
};
const clone = o => JSON.parse(JSON.stringify(o));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => { if (v === null || v === undefined || v === '') return 0; const n = +String(v).replace(/,/g, ''); return isFinite(n) ? n : 0; };
const has = v => v !== null && v !== undefined && v !== '';
const pad = n => String(n).padStart(2, '0');
const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const TODAY = isoOf(new Date());
const dim = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();               // m: 1-12
const mkDate = (y, m, d) => { const x = new Date(Date.UTC(y, m - 1, d)); return x.toISOString().slice(0, 10); };
const parts = iso => iso.split('-').map(Number);
const addMonths = (iso, n) => { const [y, m, d] = parts(iso); const t = new Date(Date.UTC(y, m - 1 + n, 1)); const yy = t.getUTCFullYear(), mm = t.getUTCMonth() + 1; return mkDate(yy, mm, Math.min(d, dim(yy, mm))); };
const eom = ym => { const [y, m] = ym.split('-').map(Number); return mkDate(y, m, dim(y, m)); };
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);      // b - a
const normDate = v => { if (!has(v)) return ''; const s = String(v).trim(); if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10); const d = new Date(s); return isNaN(d) ? '' : isoOf(d); };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtD = iso => { if (!iso) return ''; const [y, m, d] = parts(iso); return `${pad(d)} ${MONTHS[m - 1]} ${String(y).slice(2)}`; };
const fmtM = ym => { const [y, m] = ym.split('-').map(Number); return `${MONTHS[m - 1]} ${y}`; };
const nf0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const f0 = n => nf0.format(Math.round(n || 0));
const f2 = n => nf2.format(n || 0);
const money = (n, cur = 'SAR') => `${cur} ${f0(n)}`;
const pct = n => isFinite(n) ? `${(n * 100).toFixed(1)}%` : '–';
const uid = () => 'T' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();
const PAL = ['#6366F1', '#F43F5E', '#10B981', '#F59E0B', '#0EA5E9', '#A855F7', '#EC4899', '#14B8A6', '#84CC16', '#F97316', '#64748B', '#06B6D4', '#8B5CF6', '#EAB308', '#22C55E'];
function toast(msg, ms = 2400) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), ms); }

/* =============================================================== schema */
const OPT = {
  cur: ['SAR', 'INR'], atype: ['Current', 'Savings', 'Salary', 'NRE', 'NRO', 'Wallet', 'Cash'], country: ['KSA', 'India'],
  net: ['Visa', 'Mastercard', 'American Express', 'Mada', 'RuPay', 'Other'], vtype: ['Sedan', 'SUV', 'Pickup', 'Hatchback', 'Van', 'Motorbike', 'Other'],
  grade: ['Petrol 91', 'Petrol 95', 'Diesel', 'Electric'], cycle: ['Monthly', 'Quarterly', 'Half-Yearly', 'Yearly', 'One-time', 'Lifetime'],
  subcat: ['Streaming / Media', 'Software / Cloud', 'Telecom', 'Gym / Sports', 'Club / Association', 'Professional Body', 'News / Magazine', 'Shopping / Delivery', 'Other'],
  kind: ['Subscription', 'Membership'], itype: ['Fixed Deposit', 'Recurring Deposit', 'Gold / Silver', 'Stocks / Shares', 'Mutual Fund (Lumpsum)', 'Bonds / Sukuk', 'Real Estate', 'Other'],
  sipcat: ['Equity – Large Cap', 'Equity – Mid Cap', 'Equity – Small Cap', 'Equity – Flexi Cap', 'ELSS (Tax Saver)', 'Index Fund', 'Hybrid', 'Debt', 'Other'],
  sipst: ['Active', 'Paused', 'Stopped'], yn: ['Yes', 'No'], ctype: ['Income', 'Expense'],
  comkind: ['Group Collection', 'Charity / Pledge', 'Advance Loan', 'Other Monthly']
};
const CYCLE_M = { Monthly: 1, Quarterly: 3, 'Half-Yearly': 6, Yearly: 12, 'One-time': 0, Lifetime: 0 };
const F = (k, l, t = 'text', o = null, w) => ({ k, l, t, o, w });
const REG = {
  accounts: { label: 'Bank Accounts & Cash', g: 'ACC', f: [F('short', 'Short Name ★'), F('name', 'Account Name', 'text', null, 'wide'), F('bank', 'Bank'), F('no', 'Account No.'), F('iban', 'IBAN / IFSC'), F('atype', 'Type', 'sel', 'atype'), F('country', 'Country', 'sel', 'country'), F('cur', 'Currency', 'sel', 'cur'), F('obal', 'Opening Balance', 'num'), F('odate', 'Opening Date', 'date')] },
  cash: { label: 'Cash in Hand', g: 'ACC', f: [F('short', 'Short Name ★'), F('name', 'Cash Pocket / Wallet', 'text', null, 'wide'), F('cur', 'Currency', 'sel', 'cur'), F('country', 'Country', 'sel', 'country'), F('obal', 'Cash Available (opening)', 'num'), F('odate', 'Beginning Date', 'date'), F('notes', 'Notes', 'text', null, 'wide')] },
  cards: { label: 'Credit Cards', g: 'CARD', f: [F('short', 'Short Name ★'), F('name', 'Card Name', 'text', null, 'wide'), F('bank', 'Bank'), F('net', 'Network', 'sel', 'net'), F('last4', 'Last 4'), F('cur', 'Currency', 'sel', 'cur'), F('limit', 'Limit', 'num'), F('sday', 'Statement Day', 'num'), F('dday', 'Due Day', 'num'), F('minp', 'Min Due % (0.05)', 'num'), F('exp', 'Card Expiry', 'date'), F('fee', 'Annual Fee', 'num'), F('obal', 'Opening Outstanding', 'num'), F('odate', 'Opening Date', 'date')] },
  cardplans: { label: 'Card Instalment Plans', f: [F('card', 'Card', 'ent', 'CARD'), F('desc', 'Purchase / Plan', 'text', null, 'wide'), F('pdate', 'Purchase Date', 'date'), F('total', 'Total Amount', 'num'), F('months', 'No. of Instalments', 'num'), F('monthly', 'Monthly Instalment (auto if blank)', 'num'), F('first', 'First Billed Statement (date)', 'date')] },
  vehicles: { label: 'Vehicles', g: 'VEH', f: [F('short', 'Short Name ★'), F('make', 'Make'), F('model', 'Model'), F('variant', 'Variant'), F('vtype', 'Type', 'sel', 'vtype'), F('year', 'Year', 'num'), F('plate', 'Plate No.'), F('vin', 'VIN / Chassis'), F('color', 'Colour'), F('grade', 'Fuel Grade', 'sel', 'grade'), F('tank', 'Tank (L)', 'num'), F('cur', 'Currency', 'sel', 'cur'), F('pdate', 'Purchase Date', 'date'), F('price', 'Purchase Price', 'num'), F('basekm', 'Base KM ★', 'num'), F('basedate', 'Base Date', 'date'), F('svcint', 'Service Interval km', 'num'), F('lastsvc', 'Last Service km', 'num'), F('ins', 'Insurance Expiry', 'date'), F('ist', 'Istimara Expiry', 'date'), F('mvpi', 'MVPI Expiry', 'date')] },
  fuelprices: { label: 'Fuel Prices', f: [F('grade', 'Fuel Grade', 'sel', 'grade'), F('eff', 'Effective From', 'date'), F('price', 'Price / Litre', 'num')] },
  chitty: { label: 'Chitty / Kuri', g: 'CHIT', f: [F('short', 'Short Name ★'), F('name', 'Chitty Name', 'text', null, 'wide'), F('org', 'Organiser'), F('cur', 'Currency', 'sel', 'cur'), F('value', 'Chitty Value (Sala)', 'num'), F('inst', 'Monthly Amount', 'num'), F('dur', 'Total Instalments', 'num'), F('start', 'Starting Period (1st instalment)', 'date'), F('bn', 'Instalments Paid So Far*', 'num'), F('bpaid', 'Amount Paid So Far*', 'num'), F('brec', 'Received So Far*', 'num')] },
  commitments: { label: 'Monthly Commitments & Advances', g: 'COM', f: [F('short', 'Short Name ★'), F('name', 'Name / Purpose', 'text', null, 'wide'), F('kind', 'Kind', 'sel', 'comkind'), F('leader', 'Collected by / Team leader'), F('cur', 'Currency', 'sel', 'cur'), F('monthly', 'Monthly Amount', 'num'), F('payday', 'Payment Day (1-28)', 'num'), F('start', 'Start Date', 'date'), F('months', 'Total Months (optional)', 'num'), F('bloan', 'Advance / Loan Received*', 'num'), F('bpaid', 'Paid So Far*', 'num'), F('expcat', 'Count as Expense (category)', 'cat'), F('notes', 'Notes', 'text', null, 'wide')] },
  teams: { label: 'Teams – Court Fee Account', g: 'TEAM', f: [F('short', 'Short Name ★'), F('name', 'Team Name', 'text', null, 'wide'), F('leader', 'Collected by'), F('cur', 'Currency', 'sel', 'cur'), F('obal', 'Opening (+ advance / − due)', 'num'), F('odate', 'Opening Date', 'date'), F('expcat', 'Expense Category', 'cat'), F('notes', 'Notes', 'text', null, 'wide')] },
  crypto: { label: 'Crypto', g: 'CRY', f: [F('short', 'Short Name ★'), F('coin', 'Coin'), F('plat', 'Exchange / Wallet'), F('ref', 'Ref'), F('cur', 'Currency', 'sel', 'cur'), F('bunits', 'Units at Start', 'num'), F('binv', 'Invested at Start', 'num'), F('asof', 'Start Date', 'date'), F('price', 'Current Price', 'num')] },
  sip: { label: 'SIP / Mutual Funds', g: 'SIP', f: [F('short', 'Short Name ★'), F('fund', 'Fund', 'text', null, 'wide'), F('amc', 'AMC / Platform'), F('folio', 'Folio'), F('cat', 'Category', 'sel', 'sipcat'), F('cur', 'Currency', 'sel', 'cur'), F('msip', 'Monthly SIP', 'num'), F('dday', 'Debit Day', 'num'), F('start', 'SIP Start', 'date'), F('status', 'Status', 'sel', 'sipst'), F('bunits', 'Units at Start', 'num'), F('binv', 'Invested at Start', 'num'), F('asof', 'Tracking Start', 'date'), F('nav', 'Current NAV', 'num')] },
  deposits: { label: 'Deposits, Gold & Other', g: 'FD', f: [F('short', 'Short Name ★'), F('name', 'Name', 'text', null, 'wide'), F('itype', 'Type', 'sel', 'itype'), F('bank', 'Bank / Platform'), F('ref', 'Ref'), F('cur', 'Currency', 'sel', 'cur'), F('bprin', 'Opening Principal', 'num'), F('rate', 'Interest p.a. (0.071)', 'num'), F('start', 'Start Date', 'date'), F('mat', 'Maturity Date', 'date'), F('manual', 'Current Value (manual)', 'num')] },
  people: { label: 'People – Lent / Borrowed', g: 'PER', f: [F('short', 'Short Name ★'), F('name', 'Full Name'), F('rel', 'Relation'), F('phone', 'Phone'), F('cur', 'Currency', 'sel', 'cur'), F('obal', 'Opening (+ owes me / − I owe)', 'num'), F('due', 'Due Date', 'date'), F('notes', 'Notes', 'text', null, 'wide')] },
  subscriptions: { label: 'Subscriptions & Memberships', g: 'SUB', f: [F('short', 'Short Name ★'), F('name', 'Name', 'text', null, 'wide'), F('kind', 'Kind', 'sel', 'kind'), F('cat', 'Category', 'sel', 'subcat'), F('prov', 'Provider'), F('mem', 'Member No.'), F('cycle', 'Cycle', 'sel', 'cycle'), F('cur', 'Currency', 'sel', 'cur'), F('amt', 'Amount', 'num'), F('blast', 'Last Paid Before', 'date'), F('fixexp', 'Fixed Expiry', 'date'), F('autor', 'Auto-Renew', 'sel', 'yn'), F('active', 'Active', 'sel', 'yn')] },
  sources: { label: 'Income Sources', g: 'SRC', f: [F('short', 'Short Name ★'), F('name', 'Income Source', 'text', null, 'wide')] },
  categories: { label: 'Categories & Budgets', f: [F('type', 'Type', 'sel', 'ctype'), F('name', 'Category', 'text', null, 'wide'), F('budget', 'Monthly Budget (SAR)', 'num')] },
  pricelog: { label: 'Month-end Prices / NAV', f: [F('month', 'Month (yyyy-mm)'), F('short', 'Holding (short)'), F('price', 'Price / NAV', 'num')] },
  settings: { label: 'Settings', f: [F('key', 'Setting'), F('value', 'Value')] }
};
const TABS = Object.keys(REG).concat(['transactions']);
const GROUPS = [['accounts', 'ACC'], ['cash', 'ACC'], ['cards', 'CARD'], ['vehicles', 'VEH'], ['chitty', 'CHIT'], ['commitments', 'COM'], ['teams', 'TEAM'], ['crypto', 'CRY'], ['sip', 'SIP'], ['deposits', 'FD'], ['people', 'PER'], ['subscriptions', 'SUB'], ['sources', 'SRC']];
const GLABEL = { COM: 'Commitments & advances', TEAM: 'Teams', ACC: 'Accounts & cash', CARD: 'Credit cards', VEH: 'Vehicles', CHIT: 'Chitty', CRY: 'Crypto', SIP: 'SIP', FD: 'Deposits & other', PER: 'People', SUB: 'Subscriptions', SRC: 'Income sources' };
const TYPES = [
  { n: 'Expense', from: ['ACC', 'CARD'], to: ['VEH', 'SUB'], toOpt: true, c: '#E11D48', i: '−', h: 'Spending. Link a vehicle (fuel / service) or a subscription in “For”.' },
  { n: 'Income', from: ['SRC'], to: ['ACC'], fromOpt: true, c: '#059669', i: '+', h: 'Money received into an account.' },
  { n: 'Transfer', from: ['ACC'], to: ['ACC'], c: '#0284C7', i: '⇄', h: 'Between your own accounts (also SAR → INR remittance).' },
  { n: 'Card Payment', from: ['ACC'], to: ['CARD'], c: '#DB2777', i: '▭', h: 'Paying a credit-card bill.' },
  { n: 'Team / Court Fee', from: ['ACC', 'CARD'], fromOpt: true, to: ['TEAM'], c: '#16A34A', i: '🏸', h: 'Court day: your share, what you paid and what others gave back to you.' },
  { n: 'Monthly Commitment', from: ['ACC', 'CARD'], to: ['COM'], c: '#9333EA', i: '◷', h: 'Monthly collection, charity share or advance repayment.' },
  { n: 'Advance Taken', from: ['COM'], to: ['ACC'], c: '#A855F7', i: '↓', h: 'Advance / loan received from a group fund.' },
  { n: 'Investment', from: ['ACC', 'CARD'], to: ['CRY', 'SIP', 'FD'], c: '#0D9488', i: '↗', h: 'Buy crypto, SIP instalment, new deposit or gold.' },
  { n: 'Redemption', from: ['CRY', 'SIP', 'FD'], to: ['ACC'], c: '#14B8A6', i: '↙', h: 'Sell / redeem an investment.' },
  { n: 'Chitty Paid', from: ['ACC', 'CARD'], to: ['CHIT'], c: '#D97706', i: 'C', h: 'Chitty installment paid.' },
  { n: 'Chitty Received', from: ['CHIT'], to: ['ACC'], c: '#CA8A04', i: 'C', h: 'Chitty prize / dividend received.' },
  { n: 'Lent', from: ['ACC'], to: ['PER'], c: '#7C3AED', i: '→', h: 'You gave a loan.' },
  { n: 'Recovered', from: ['PER'], to: ['ACC'], c: '#8B5CF6', i: '←', h: 'A loan you gave is paid back.' },
  { n: 'Borrowed', from: ['PER'], to: ['ACC'], c: '#6366F1', i: '←', h: 'You took a loan.' },
  { n: 'Repaid', from: ['ACC', 'CARD'], to: ['PER'], c: '#4F46E5', i: '→', h: 'You paid back a loan you took.' }
];
const TYPE = Object.fromEntries(TYPES.map(t => [t.n, t]));
const EXTRA_CATS = ['Sports / Badminton', 'Charity / Palliative'];
const VEH_CATS = ['Fuel', 'Vehicle – Service & Maintenance', 'Vehicle – Repair', 'Vehicle – Cleaning', 'Vehicle – Insurance & Registration', 'Vehicle – Other'];
const STATUS = {
  good: ['Advance Paid', 'Up to date', 'Settled', 'Active', 'Valid', 'Paid in Full', 'No Dues', 'Completed', 'Running', 'Active (No Expiry)', 'Paid', 'To Get', 'OK', 'Prize Taken'],
  warn: ['Due to Pay', 'Due Soon', 'Renew Soon', 'Maturing Soon', 'Pay Soon', 'Partly Paid', 'Bill Pending', 'Service Soon', 'Pending'],
  bad: ['Overdue', 'Expired', 'Unpaid', 'Overdrawn', 'Duplicate!', 'Service Due'],
  info: ['Open', 'Matured', 'To Pay', 'Upcoming', 'Not Taken', 'Not Started'],
  mute: ['Cancelled', 'Closed', 'Stopped', 'Paused']
};
const pill = s => { if (!s) return ''; const k = Object.keys(STATUS).find(k => STATUS[k].includes(s)) || 'mute'; return `<span class="pill s-${k}">${esc(s)}</span>`; };

/* =============================================================== state */
const EMPTY = () => {
  const o = Object.fromEntries(TABS.map(t => [t, []]));
  o.settings = [{ key: 'FX', value: '23.6' }, { key: 'AlertDays', value: '30' }, { key: 'SoonDays', value: '7' }, { key: 'SvcWarn', value: '500' }, { key: 'Owner', value: 'Yousef Ali' }];
  o.categories = clone(window.DEMO_DATA.categories);
  return o;
};
let CFG = LS.get('pfm_cfg', { mode: 'demo', url: '', key: '' });
let DATA = LS.get('pfm_data', null) || (CFG.mode === 'demo' ? clone(window.DEMO_DATA) : EMPTY());
TABS.forEach(t => { if (!Array.isArray(DATA[t])) DATA[t] = []; });
let QUEUE = LS.get('pfm_queue', []);
let META = LS.get('pfm_meta', { lastSync: null, lastErr: null });
const UI = { page: 'home', month: TODAY.slice(0, 7), regTab: 'accounts', txFilter: { q: '', type: '', acct: '', scope: 'month' }, veh: '', card: '', edit: null, repYear: +TODAY.slice(0, 4) };
let C = null;   // computed model
const charts = {};
const save = () => { LS.set('pfm_data', DATA); LS.set('pfm_queue', QUEUE); LS.set('pfm_meta', META); };

/* =============================================================== engine */
function compute() {
  // normalise: trim names / links so 'ALR ' and 'ALR' match, numbers become text
  const tr = x => has(x) ? String(x).trim() : '';
  const D = {};
  TABS.forEach(t => { D[t] = (Array.isArray(DATA[t]) ? DATA[t] : []).map(r => {
    const o = { ...r };
    ['short', 'from', 'to', 'type', 'cat', 'cur', 'grade', 'card', 'kind', 'expcat', 'key', 'name', 'cycle', 'status', 'atype', 'country', 'itype', 'active'].forEach(k => { if (k in o) o[k] = tr(o[k]); });
    return o;
  }); });

  const set = Object.fromEntries(D.settings.map(s => [s.key, s.value]));
  const FX = num(set.FX) || 23.6, ALERT = num(set.AlertDays) || 30, SOON = num(set.SoonDays) || 7, SVCW = num(set.SvcWarn) || 500;
  const sar = (v, cur) => cur === 'INR' ? v / FX : v;
  const ent = {};
  GROUPS.forEach(([tab, g]) => DATA[tab].forEach(r => { if (has(r.short)) { const s = String(r.short).trim(); ent[s] = ent[s] ? { ...ent[s], dup: true } : { g, cur: g === 'SRC' ? '' : (r.cur || 'SAR'), r }; } }));
  const tx = D.transactions.filter(t => has(t.date)).map(t => {
    const e = { ...t, date: normDate(t.date), amt: num(t.amt) };
    e.fg = t.from ? (ent[t.from]?.g || '?') : ''; e.tg = t.to ? (ent[t.to]?.g || '?') : '';
    e.fcur = t.from ? (ent[t.from]?.cur || '') : ''; e.tcur = t.to ? (ent[t.to]?.cur || '') : '';
    e.cur = e.fcur || e.tcur || 'SAR';
    e.sar = sar(e.amt, e.cur);
    e.toAmt = !t.to ? 0 : (!e.tcur || e.tcur === e.cur) ? e.amt : has(t.recv) ? num(t.recv) : (e.cur === 'SAR' ? e.amt * FX : e.amt / FX);
    e.mon = e.date.slice(0, 7); e.units = num(t.units); e.odo = has(t.odo) ? num(t.odo) : null;
    if (e.type === 'Team / Court Fee') { e.toAmt = e.amt; e.got = num(t.recv); e.share = num(t.share); }
    const tr_ = e.to ? ent[e.to]?.r : null;
    if (e.type === 'Expense') { e.expSar = e.sar; e.expCat = e.cat || 'Uncategorised'; }
    else if (e.type === 'Monthly Commitment' && tr_ && has(tr_.expcat)) { e.expSar = e.sar; e.expCat = tr_.expcat; }
    else if (e.type === 'Team / Court Fee') { e.expSar = sar(e.share, e.tcur || e.cur); e.expCat = (tr_ && tr_.expcat) || 'Sports / Badminton'; }
    else e.expSar = 0;
    return e;
  }).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : String(a.created || a.id).localeCompare(String(b.created || b.id)));
  const byFrom = {}, byTo = {};
  tx.forEach(t => { if (t.from) (byFrom[t.from] = byFrom[t.from] || []).push(t); if (t.to) (byTo[t.to] = byTo[t.to] || []).push(t); });
  const OUT = (s, p = () => true) => (byFrom[s] || []).reduce((a, t) => a + (p(t) ? t.amt : 0), 0);
  const IN = (s, p = () => true) => (byTo[s] || []).reduce((a, t) => a + (p(t) ? t.toAmt : 0), 0);
  const UOUT = (s, p = () => true) => (byFrom[s] || []).reduce((a, t) => a + (p(t) ? t.units : 0), 0);
  const UIN = (s, p = () => true) => (byTo[s] || []).reduce((a, t) => a + (p(t) ? t.units : 0), 0);
  const upto = (from, to) => t => (!from || t.date >= from) && (!to || t.date <= to);

  // accounts
  const GOT = (s, p) => (byFrom[s] || []).reduce((a, t) => a + (t.got && p(t) ? t.got : 0), 0);
  const accounts = D.accounts.map(r => ({ ...r, _src: 'accounts' })).concat(D.cash.map(r => ({ ...r, atype: 'Cash', bank: r.bank || 'Cash', country: r.country || (r.cur === 'INR' ? 'India' : 'KSA'), _src: 'cash' }))).filter(r => has(r.short)).map(r => {
    const s = r.short, od = normDate(r.odate), cur = r.cur || 'SAR';
    const balAt = d => num(r.obal) + IN(s, upto(od, d)) - OUT(s, upto(od, d)) + GOT(s, upto(od, d));
    const bal = balAt(null), last = [...(byFrom[s] || []), ...(byTo[s] || [])].reduce((m, t) => t.date > m ? t.date : m, '');
    return { r, s, cur, od, balAt, bal, sar: sar(bal, cur), last, inn: IN(s, upto(od)), out: OUT(s, upto(od)), status: ent[s]?.dup ? 'Duplicate!' : bal < 0 ? 'Overdrawn' : 'Active' };
  });
  // cards
  const lastStmt = sd => { const [y, m, d] = parts(TODAY); if (d >= sd) return mkDate(y, m, Math.min(sd, dim(y, m))); const p = addMonths(mkDate(y, m, 1), -1); const [py, pm] = parts(p); return mkDate(py, pm, Math.min(sd, dim(py, pm))); };
  const dueAfter = (st, sd, dd) => { const [y, m] = parts(st); if (dd > sd) return mkDate(y, m, Math.min(dd, dim(y, m))); const n = addMonths(mkDate(y, m, 1), 1); const [ny, nm] = parts(n); return mkDate(ny, nm, Math.min(dd, dim(ny, nm))); };
  const cards = D.cards.filter(r => has(r.short)).map(r => {
    const s = r.short, od = normDate(r.odate), cur = r.cur || 'SAR', sd = num(r.sday) || 1, dd = num(r.dday) || 1, lim = num(r.limit);
    const outAt = d => num(r.obal) + OUT(s, upto(od, d)) - IN(s, upto(od, d));
    const out = outAt(null), ls = lastStmt(sd);
    // instalment plans: only the billed instalments are due; the rest is 'instalment balance'
    const plans = D.cardplans.filter(p => p.card === s && num(p.total) > 0).map(p => {
      const total = num(p.total), n = num(p.months) || 1, mon = num(p.monthly) || total / n, pd = normDate(p.pdate) || TODAY;
      let first = normDate(p.first); if (!first) { const [y, m, dd_] = parts(pd); first = dd_ <= sd ? mkDate(y, m, Math.min(sd, dim(y, m))) : addMonths(mkDate(y, m, Math.min(sd, dim(y, m))), 1); }
      const billedAt = st => { if (st < first) return 0; const [a1, b1] = parts(first), [a2, b2] = parts(st); return Math.min(n, (a2 - a1) * 12 + (b2 - b1) + 1); };
      const unbilledAt = st => (pd > st ? 0 : Math.max(0, total - mon * billedAt(st)));
      return { p, total, n, mon, first, billedAt, unbilledAt, billed: billedAt(ls), left: Math.max(0, n - billedAt(ls)), bal: unbilledAt(ls) };
    });
    const instAt = st => plans.reduce((a, q) => a + q.unbilledAt(st), 0);
    const instBal = instAt(ls);
    const stTotal = outAt(ls), stBal = Math.max(0, stTotal - instBal), paidSince = IN(s, t => t.date > ls), due = Math.max(0, stBal - paidSince);
    const dueDate = dueAfter(ls, sd, dd), dleft = days(TODAY, dueDate);
    const minDue = Math.min(due, stBal * (num(r.minp) > 1 ? num(r.minp) / 100 : num(r.minp)));
    const status = ent[s]?.dup ? 'Duplicate!' : due <= 0.005 ? 'No Dues' : dueDate < TODAY ? 'Overdue' : dleft <= SOON ? 'Pay Soon' : 'Bill Pending';
    const statements = year => Array.from({ length: 12 }, (_, i) => {
      const m = i + 1, st = mkDate(year, m, Math.min(sd, dim(year, m)));
      const pv = addMonths(mkDate(year, m, 1), -1), [py, pm] = parts(pv), from = mkDate(py, pm, Math.min(sd, dim(py, pm)));
      const ddt = dueAfter(st, sd, dd);
      if (od && st < od) return { st, from, ddt, skip: true };
      const charges = OUT(s, t => t.date > from && t.date <= st && (!od || t.date >= od));
      const pays = IN(s, t => t.date > from && t.date <= st && (!od || t.date >= od));
      const closing = outAt(st), inst = instAt(st), actual = Math.max(0, closing - inst), paidByDue = IN(s, t => t.date > st && t.date <= ddt);
      let stt = st > TODAY ? 'Upcoming' : actual <= 0.005 ? 'No Dues' : paidByDue >= actual - 0.005 ? 'Paid in Full' : ddt < TODAY ? 'Overdue' : paidByDue > 0 ? 'Partly Paid' : 'Bill Pending';
      return { st, from, ddt, charges, pays, closing, inst, actual, minDue: actual * (num(r.minp) > 1 ? num(r.minp) / 100 : num(r.minp)), paidByDue, after: Math.max(0, actual - paidByDue), status: stt, util: lim ? closing / lim : 0 };
    });
    return { r, s, cur, lim, out, outAt, plans, instBal, instAt, stTotal, avail: lim - out, util: lim ? out / lim : 0, ls, stBal, paidSince, due, minDue, dueDate, dleft, unbilled: OUT(s, t => t.date > ls), outSar: sar(out, cur), limSar: sar(lim, cur), dueSar: sar(due, cur), status, statements };
  });
  // fuel & vehicles
  const fp = D.fuelprices.filter(p => has(p.grade) && has(p.price)).map(p => ({ g: p.grade, eff: normDate(p.eff) || '1900-01-01', price: num(p.price) })).sort((a, b) => a.eff < b.eff ? -1 : 1);
  const priceOn = (g, d) => { let p = null; fp.forEach(x => { if (x.g === g && x.eff <= d) p = x.price; }); return p; };
  const vehicles = D.vehicles.filter(r => has(r.short)).map(r => {
    const s = r.short, vt = (byTo[s] || []);
    const fills = vt.filter(t => t.cat === 'Fuel' && t.odo !== null).sort((a, b) => a.odo - b.odo || (a.date < b.date ? -1 : 1));
    fills.forEach((t, i) => {
      t.fprice = has(t.ppl) ? num(t.ppl) : priceOn(r.grade, t.date);
      t.ltr = t.fprice ? t.amt / t.fprice : null;
      t.prev = i ? fills[i - 1].odo : (has(r.basekm) ? num(r.basekm) : null);
      t.since = t.prev !== null ? t.odo - t.prev : null;
      t.next = i < fills.length - 1 ? fills[i + 1].odo : null;
      t.run = t.next !== null ? t.next - t.odo : null;
      t.kpl = t.run !== null && t.ltr ? t.run / t.ltr : null;
      t.cpk = t.run ? t.sar / t.run : null;
      t.ndays = i < fills.length - 1 ? days(t.date, fills[i + 1].date) : null;
    });
    const odos = vt.filter(t => t.odo !== null).map(t => t.odo);
    const curkm = Math.max(num(r.basekm), ...odos, 0), kmrun = curkm - num(r.basekm);
    const fuel = fills.reduce((a, t) => a + t.sar, 0) + vt.filter(t => t.cat === 'Fuel' && t.odo === null).reduce((a, t) => a + t.sar, 0);
    const ltr = fills.reduce((a, t) => a + (t.ltr || 0), 0);
    const runs = fills.filter(t => t.run > 0 && t.ltr);
    const kpl = runs.length ? runs.reduce((a, t) => a + t.run, 0) / runs.reduce((a, t) => a + t.ltr, 0) : null;
    const other = vt.filter(t => t.cat !== 'Fuel').reduce((a, t) => a + t.sar, 0);
    const svcOdos = vt.filter(t => t.cat === 'Vehicle – Service & Maintenance' && t.odo !== null).map(t => t.odo);
    const nextSvc = has(r.svcint) ? Math.max(num(r.lastsvc), ...svcOdos, 0) + num(r.svcint) : null;
    const kmto = nextSvc !== null ? nextSvc - curkm : null;
    const docs = [['Insurance', r.ins], ['Istimara', r.ist], ['MVPI', r.mvpi]].filter(d => has(d[1])).map(([n, d]) => ({ n, d: normDate(d), left: days(TODAY, normDate(d)) }));
    const docMin = docs.length ? Math.min(...docs.map(d => d.left)) : null;
    const status = ent[s]?.dup ? 'Duplicate!' : docMin !== null && docMin < 0 ? 'Expired' : kmto !== null && kmto <= 0 ? 'Service Due' : docMin !== null && docMin <= ALERT ? 'Renew Soon' : kmto !== null && kmto <= SVCW ? 'Service Soon' : 'OK';
    return { r, s, fills, vt, curkm, kmrun, fuel, ltr, kpl, other, cpk: kmrun ? (fuel + other) / kmrun : null, nextSvc, kmto, docs, docMin, status, priceToday: priceOn(r.grade, TODAY) };
  });
  // chitty
  const chitty = D.chitty.filter(r => has(r.short)).map(r => {
    const s = r.short, cur = r.cur || 'SAR';
    const n = num(r.bn) + (byTo[s] || []).filter(t => t.type === 'Chitty Paid').length;
    const paid = num(r.bpaid) + IN(s), rec = num(r.brec) + OUT(s), dur = num(r.dur);
    const rem = dur ? Math.max(0, dur - n) : null, next = rem && has(r.start) ? addMonths(normDate(r.start), n) : '';
    const dl = next ? days(TODAY, next) : null;
    const status = rem === 0 ? 'Completed' : !next ? 'Running' : next < TODAY ? 'Overdue' : dl <= SOON ? 'Due Soon' : 'Running';
    const toRec = rec > 0 ? 0 : num(r.value);
    return { r, s, cur, n, paid, rec, net: rec - paid, rem, dur, toRec, bal: (rem || 0) * num(r.inst), next, dl, status, prize: rec > 0 ? 'Prize Taken' : 'Not Taken', netSar: sar(rec - paid, cur), balSar: sar((rem || 0) * num(r.inst), cur) };
  });
  // monthly commitments, group funds & advances
  const firstDueOf = (start, pday) => { const [y, m, d] = parts(start); const pd = pday || d; const f = mkDate(y, m, Math.min(pd, dim(y, m))); return f < start ? addMonths(mkDate(y, m, Math.min(pd, dim(y, m))), 1) : f; };
  const commitments = D.commitments.filter(r => has(r.short)).map(r => {
    const s = r.short, cur = r.cur || 'SAR', mon = num(r.monthly), total = num(r.months), isLoan = r.kind === 'Advance Loan';
    const paidAt = d => num(r.bpaid) + IN(s, upto(null, d)), loanAt = d => num(r.bloan) + OUT(s, upto(null, d));
    const paid = paidAt(null), loan = loanAt(null), start = normDate(r.start);
    const nPaid = (byTo[s] || []).length;
    let res = { r, s, cur, mon, paid, loan, isLoan, nPaid, paidAt, loanAt };
    if (!start || !mon) return Object.assign(res, { status: start ? 'Active' : 'Not Started', next: '', dl: null, expected: 0, due: 0, bal: isLoan ? loan - paid : null });
    const first = firstDueOf(start, num(r.payday));
    if (isLoan) {
      const bal = Math.max(0, loan - paid), covered = Math.floor(paid / mon + 1e-6), next = bal > 0.005 ? addMonths(first, covered) : '';
      const dl = next ? days(TODAY, next) : null, left = Math.ceil(bal / mon - 1e-6);
      let expected = 0; for (let d = first, k = 0; d <= TODAY && expected < loan; d = addMonths(first, ++k)) expected = Math.min(loan, expected + mon);
      const arrears = Math.max(0, expected - paid);
      const status = bal <= 0.005 ? 'Settled' : next > TODAY && first > TODAY ? 'Not Started' : arrears > 0.005 ? 'Overdue' : dl <= SOON ? 'Due Soon' : 'Running';
      return Object.assign(res, { bal, left, next, dl, expected, due: arrears, status, balSar: sar(bal, cur), dueSar: sar(arrears, cur), endDate: bal > 0 ? addMonths(first, covered + left - 1) : '' });
    }
    let nDue = 0; for (let d = first; d <= TODAY && (!total || nDue < total); d = addMonths(first, nDue)) nDue++;
    const expected = nDue * mon, diff = expected - paid;            // + arrears, − advance
    const covered = Math.floor(paid / mon + 1e-6), next = total && covered >= total ? '' : addMonths(first, covered);
    const dl = next ? days(TODAY, next) : null;
    const remaining = total ? Math.max(0, total * mon - paid) : null;
    const status = total && paid >= total * mon - 0.005 ? 'Completed' : first > TODAY ? 'Not Started' : diff > 0.005 ? 'Overdue' : diff < -0.005 ? 'Advance Paid' : dl !== null && dl <= SOON ? 'Due Soon' : 'Up to date';
    return Object.assign(res, { nDue, expected, due: Math.max(0, diff), adv: Math.max(0, -diff), remaining, next, dl, status, dueSar: sar(Math.max(0, diff), cur), monthsLeft: total ? Math.max(0, total - covered) : null });
  });
  const teams = D.teams.filter(r => has(r.short)).map(r => {
    const s = r.short, cur = r.cur || 'SAR', od = normDate(r.odate);
    const days_ = (byTo[s] || []).filter(t => t.type === 'Team / Court Fee' && (!od || t.date >= od));
    const balAt = d => num(r.obal) + days_.filter(t => !d || t.date <= d).reduce((a, t) => a + t.amt - (t.got || 0) - (t.share || 0), 0);
    const bal = balAt(null), share = days_.reduce((a, t) => a + (t.share || 0), 0), paid = days_.reduce((a, t) => a + t.amt, 0), got = days_.reduce((a, t) => a + (t.got || 0), 0);
    const status = Math.abs(bal) < 0.005 ? 'Settled' : bal > 0 ? 'Advance Paid' : 'Due to Pay';
    return { r, s, cur, bal, balAt, share, paid, got, days: days_, plays: days_.filter(t => t.share > 0).length, status, balSar: sar(bal, cur) };
  });
  // price log
  const plog = {};
  D.pricelog.forEach(p => { if (has(p.short) && has(p.month) && has(p.price)) (plog[p.short] = plog[p.short] || {})[String(p.month).slice(0, 7)] = num(p.price); });
  const priceAt = (s, ym, cur) => { const h = plog[s] || {}; const ks = Object.keys(h).filter(k => k <= ym).sort(); return ks.length ? h[ks[ks.length - 1]] : cur; };
  // crypto / sip
  const holding = (r, priceKey) => {
    const s = r.short, cur = r.cur || 'SAR';
    const unitsAt = d => num(r.bunits) + UIN(s, upto(null, d)) - UOUT(s, upto(null, d));
    const invAt = d => num(r.binv) + IN(s, upto(null, d)) - OUT(s, upto(null, d));
    const units = unitsAt(null), inv = invAt(null), price = num(r[priceKey]);
    const value = price ? units * price : inv;
    return { r, s, cur, units, inv, value, gain: value - inv, ret: inv ? (value - inv) / inv : null, valSar: sar(value, cur), invSar: sar(inv, cur), unitsAt, invAt,
      valueAt: (d, ym) => { const p = priceAt(s, ym, price); return p ? unitsAt(d) * p : invAt(d); } };
  };
  const crypto = D.crypto.filter(r => has(r.short)).map(r => holding(r, 'price'));
  const sip = D.sip.filter(r => has(r.short)).map(r => {
    const h = holding(r, 'nav'), dd = num(r.dday);
    const active = (r.status || 'Active') === 'Active';
    const [y, m, d] = parts(TODAY);
    const next = active && dd ? (d <= dd ? mkDate(y, m, Math.min(dd, dim(y, m))) : addMonths(mkDate(y, m, Math.min(dd, dim(y, m))), 1)) : '';
    const paidThis = IN(h.s, t => t.mon === TODAY.slice(0, 7)) > 0;
    h.next = next; h.thism = !active ? '' : paidThis ? 'Paid' : d < dd ? 'Upcoming' : d > dd + 3 ? 'Overdue' : 'Pending';
    h.msar = sar(num(r.msip), h.cur);
    return h;
  });
  const deposits = D.deposits.filter(r => has(r.short)).map(r => {
    const s = r.short, cur = r.cur || 'SAR'; let rate = num(r.rate); if (rate > 1) rate /= 100;
    const prinAt = d => num(r.bprin) + IN(s, upto(null, d)) - OUT(s, upto(null, d));
    const start = normDate(r.start), mat = normDate(r.mat);
    const valAt = d => { const p = prinAt(d); if (p <= 0) return 0; if (has(r.manual)) return num(r.manual);
      if (rate && start && start <= d) { const end = mat && mat < d ? mat : d; return p * Math.pow(1 + rate / 4, 4 * days(start, end) / 365.25); } return p; };
    const prin = prinAt(null), value = valAt(TODAY);
    const matVal = rate && start && mat ? prin * Math.pow(1 + rate / 4, 4 * days(start, mat) / 365.25) : null;
    const dl = mat && prin > 0 ? days(TODAY, mat) : null;
    const status = prin <= 0 ? 'Closed' : !mat ? 'Active' : mat < TODAY ? 'Matured' : dl <= ALERT ? 'Maturing Soon' : 'Active';
    return { r, s, cur, prin, value, matVal, dl, status, valSar: sar(value, cur), invSar: sar(prin, cur), valAt, prinAt };
  });
  const people = D.people.filter(r => has(r.short)).map(r => {
    const s = r.short, cur = r.cur || 'SAR';
    const balAt = d => num(r.obal) + IN(s, upto(null, d)) - OUT(s, upto(null, d));
    const bal = balAt(null), due = normDate(r.due), dl = due && Math.abs(bal) > 0.005 ? days(TODAY, due) : null;
    const status = Math.abs(bal) < 0.005 ? 'Settled' : !due ? (bal > 0 ? 'To Get' : 'To Pay') : due < TODAY ? 'Overdue' : dl <= ALERT ? 'Due Soon' : (bal > 0 ? 'To Get' : 'To Pay');
    return { r, s, cur, bal, balAt, given: IN(s), taken: OUT(s), dl, status, getSar: sar(Math.max(0, bal), cur), paySar: sar(Math.max(0, -bal), cur) };
  });
  const subs = D.subscriptions.filter(r => has(r.short)).map(r => {
    const s = r.short, cur = r.cur || 'SAR', cm = CYCLE_M[r.cycle] ?? 0, active = r.active !== 'No';
    const lastTx = (byTo[s] || []).reduce((m, t) => t.date > m ? t.date : m, '');
    const last = [normDate(r.blast), lastTx].sort().pop() || '';
    const next = normDate(r.fixexp) || (last && cm ? addMonths(last, cm) : '');
    const dl = next && active ? days(TODAY, next) : null;
    const status = !active ? 'Cancelled' : !next ? 'Active (No Expiry)' : dl < 0 ? 'Expired' : dl <= ALERT ? 'Renew Soon' : 'Active';
    return { r, s, cur, last, next, dl, status, annual: active && cm ? sar(num(r.amt) * 12 / cm, cur) : 0, paidYr: (byTo[s] || []).filter(t => t.date.slice(0, 4) === TODAY.slice(0, 4)).reduce((a, t) => a + t.sar, 0) };
  });
  // totals now
  const T = {};
  T.liquid = accounts.reduce((a, x) => a + x.sar, 0);
  T.bankKSA = accounts.filter(x => x.r.country !== 'India' && x.r.atype !== 'Cash').reduce((a, x) => a + x.sar, 0);
  T.bankIND = accounts.filter(x => x.r.country === 'India' && x.r.atype !== 'Cash').reduce((a, x) => a + x.sar, 0);
  T.cash = accounts.filter(x => x.r.atype === 'Cash').reduce((a, x) => a + x.sar, 0);
  T.crypto = crypto.reduce((a, x) => a + x.valSar, 0); T.sip = sip.reduce((a, x) => a + x.valSar, 0);
  T.fd = deposits.filter(x => /Deposit/.test(x.r.itype || 'Fixed Deposit')).reduce((a, x) => a + x.valSar, 0);
  T.otherInv = deposits.reduce((a, x) => a + x.valSar, 0) - T.fd;
  T.inv = T.crypto + T.sip + T.fd + T.otherInv;
  T.invCost = crypto.concat(sip, deposits).reduce((a, x) => a + x.invSar, 0);
  T.rec = people.reduce((a, x) => a + x.getSar, 0); T.pay = people.reduce((a, x) => a + x.paySar, 0);
  T.cards = cards.reduce((a, x) => a + x.outSar, 0); T.cardDue = cards.reduce((a, x) => a + x.dueSar, 0); T.limit = cards.reduce((a, x) => a + x.limSar, 0);
  T.chit = chitty.reduce((a, x) => a + x.netSar, 0);   // received − paid
  T.cardInst = cards.reduce((a, x) => a + sar(x.instBal, x.cur), 0);
  T.comLoan = commitments.filter(x => x.isLoan).reduce((a, x) => a + (x.balSar || 0), 0);
  T.comDue = commitments.reduce((a, x) => a + (x.dueSar || 0), 0);
  T.teamAdv = teams.reduce((a, x) => a + Math.max(0, x.balSar), 0); T.teamDue = teams.reduce((a, x) => a + Math.max(0, -x.balSar), 0);
  T.assets = T.liquid + T.inv + T.rec + Math.max(0, -T.chit) + T.teamAdv;
  T.liab = T.cards + T.pay + Math.max(0, T.chit) + T.comLoan + T.teamDue;
  T.nw = T.assets - T.liab;
  T.subsYr = subs.reduce((a, x) => a + x.annual, 0);

  // categories & budgets
  const cats = { Income: [], Expense: [] }, budget = {};
  D.categories.forEach(c => { if (has(c.name) && cats[c.type]) { cats[c.type].push(c.name); if (c.type === 'Expense') budget[c.name] = num(c.budget); } });
  EXTRA_CATS.forEach(c => { if (!cats.Expense.includes(c)) { cats.Expense.push(c); budget[c] = budget[c] || 0; } });
  const budgetTotal = Object.values(budget).reduce((a, b) => a + b, 0);

  // year series
  const series = year => {
    const months = Array.from({ length: 12 }, (_, i) => `${year}-${pad(i + 1)}`);
    const z = () => months.map(() => 0);
    const inc = z(), exp = z(), byCat = {}, byType = {}, incCat = {};
    tx.forEach(t => {
      const i = months.indexOf(t.mon); if (i < 0) return;
      if (t.type === 'Income') { inc[i] += t.sar; (incCat[t.cat || 'Uncategorised'] = incCat[t.cat || 'Uncategorised'] || z())[i] += t.sar; return; }
      if (t.expSar) { exp[i] += t.expSar; (byCat[t.expCat] = byCat[t.expCat] || z())[i] += t.expSar; }
      if (t.type !== 'Expense' && !(t.type === 'Monthly Commitment' && t.expSar) && t.sar) (byType[t.type] = byType[t.type] || z())[i] += t.sar;
    });
    const nw = months.map(ym => {
      if (ym + '-01' > TODAY) return null;
      const d = eom(ym) > TODAY ? TODAY : eom(ym);
      const liq = accounts.reduce((a, x) => a + ((x.od && d < x.od) ? 0 : sar(x.balAt(d), x.cur)), 0);
      const cc = cards.reduce((a, x) => a + ((x.r.odate && d < normDate(x.r.odate)) ? 0 : sar(x.outAt(d), x.cur)), 0);
      let rec = 0, pay = 0; people.forEach(p => { const b = sar(p.balAt(d), p.cur); if (b > 0) rec += b; else pay -= b; });
      const chit = D.chitty.reduce((a, r) => a + sar(num(r.brec) - num(r.bpaid), r.cur || 'SAR'), 0)
        + tx.filter(t => t.date <= d && t.type === 'Chitty Received').reduce((a, t) => a + t.sar, 0) - tx.filter(t => t.date <= d && t.type === 'Chitty Paid').reduce((a, t) => a + t.sar, 0);
      const inv = crypto.concat(sip).reduce((a, h) => a + sar(h.valueAt(d, ym), h.cur), 0) + deposits.reduce((a, x) => a + sar(x.valAt(d), x.cur), 0);
      const loans = commitments.filter(x => x.isLoan).reduce((a, x) => a + sar(Math.max(0, x.loanAt(d) - x.paidAt(d)), x.cur), 0);
      const team = teams.reduce((a, x) => a + sar(x.balAt(d), x.cur), 0);
      return { liq, cc, rec, pay, chit, inv, nw: liq + inv + rec + Math.max(0, -chit) - cc - pay - Math.max(0, chit) - loans + team };
    });
    return { months, inc, exp, byCat, byType, incCat, nw };
  };
  // alerts
  const A = [];
  cards.forEach(c => { if (c.status === 'Overdue') A.push(['bad', `${c.s} card bill overdue`, money(c.due, c.cur), 'cards', c.s]); else if (c.status === 'Pay Soon') A.push(['warn', `${c.s} card bill due ${fmtD(c.dueDate)}`, money(c.due, c.cur), 'cards', c.s]); });
  subs.forEach(x => { if (x.status === 'Expired') A.push(['bad', `${x.r.name || x.s} expired ${fmtD(x.next)}`, money(num(x.r.amt), x.cur), 'wallet']); else if (x.status === 'Renew Soon') A.push(['warn', `${x.r.name || x.s} renews ${fmtD(x.next)}`, money(num(x.r.amt), x.cur), 'wallet']); });
  vehicles.forEach(v => { v.docs.forEach(d => { if (d.left < 0) A.push(['bad', `${v.s} ${d.n} expired ${fmtD(d.d)}`, '', 'vehicle', v.s]); else if (d.left <= ALERT) A.push(['warn', `${v.s} ${d.n} expires ${fmtD(d.d)}`, `${d.left} d`, 'vehicle', v.s]); });
    if (v.kmto !== null && v.kmto <= SVCW) A.push([v.kmto <= 0 ? 'bad' : 'warn', `${v.s} service ${v.kmto <= 0 ? 'overdue' : 'due soon'}`, `${f0(v.kmto)} km`, 'vehicle', v.s]); });
  people.forEach(p => { if (p.status === 'Overdue' || p.status === 'Due Soon') A.push([p.status === 'Overdue' ? 'bad' : 'warn', `${p.r.name || p.s}: ${p.bal > 0 ? 'to get' : 'to pay'} – ${p.status.toLowerCase()}`, money(Math.abs(p.bal), p.cur), 'wallet']); });
  chitty.forEach(c => { if (c.status === 'Overdue' || c.status === 'Due Soon') A.push([c.status === 'Overdue' ? 'bad' : 'warn', `${c.s} installment ${c.status === 'Overdue' ? 'overdue' : 'due'} ${fmtD(c.next)}`, money(num(c.r.inst), c.cur), 'wallet']); });
  sip.forEach(h => { if (h.thism === 'Pending' || h.thism === 'Overdue') A.push([h.thism === 'Overdue' ? 'bad' : 'warn', `SIP ${h.s} ${h.thism.toLowerCase()} this month`, money(num(h.r.msip), h.cur), 'wallet']); });
  deposits.forEach(x => { if (x.status === 'Maturing Soon' || x.status === 'Matured') A.push(['info', `${x.r.name || x.s} ${x.status === 'Matured' ? 'matured' : 'matures'} ${fmtD(normDate(x.r.mat))}`, money(x.value, x.cur), 'wallet']); });
  commitments.forEach(x => { if (x.status === 'Overdue') A.push(['bad', `${x.r.name || x.s} – ${x.isLoan ? 'repayment' : 'payment'} overdue`, money(x.due, x.cur), 'wallet']); else if (x.status === 'Due Soon') A.push(['warn', `${x.r.name || x.s} due ${fmtD(x.next)}`, money(x.mon, x.cur), 'wallet']); });
  teams.forEach(x => { if (x.bal < -0.005) A.push(['warn', `${x.r.name || x.s}: court fee due`, money(-x.bal, x.cur), 'wallet']); });
  const ord = { bad: 0, warn: 1, info: 2 }; A.sort((a, b) => ord[a[0]] - ord[b[0]]);

  C = { FX, ALERT, SOON, ent, tx, byFrom, byTo, accounts, commitments, teams, cards, vehicles, chitty, crypto, sip, deposits, people, subs, T, cats, budget, budgetTotal, series, alerts: A, priceOn, sar };
  return C;
}

/* =============================================================== sync */
function setSyncUI(state, label) {
  const b = $('#syncBtn'); b.className = 'syncbtn ' + state; $('#syncLbl').textContent = label;
}
function refreshSyncBadge() {
  if (CFG.mode === 'demo') return setSyncUI('demo', 'Demo');
  if (QUEUE.length) return setSyncUI('pending', `${QUEUE.length} to sync`);
  if (META.lastErr) return setSyncUI('err', 'Offline');
  setSyncUI('ok', META.lastSync ? 'Synced ' + new Date(META.lastSync).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Sync');
}
function queue(op) {
  if (CFG.mode === 'live') QUEUE.push(op);
  save(); compute(); refreshSyncBadge();
  if (CFG.mode === 'live') debounceSync();
}
let _syncT = null, _syncing = false;
const debounceSync = () => { clearTimeout(_syncT); _syncT = setTimeout(syncNow, 1200); };
function cleanUrl(u) { return String(u || '').trim().replace(/\s+/g, '').replace(/[?#].*$/, ''); }
function urlProblem(u) {
  if (!u) return 'Paste the Web-app URL from Apps Script (Deploy → Manage deployments).';
  if (/\/dev$/.test(u)) return 'This is the TEST (/dev) URL – it only works inside your Google login. Use the Web-app URL that ends in /exec (Deploy → Manage deployments).';
  if (/docs\.google\.com\/spreadsheets/.test(u)) return 'This is the Google Sheet link. You need the Apps Script Web-app URL (script.google.com/macros/s/…/exec).';
  if (/script\.google\.com\/(home|d\/)/.test(u)) return 'This is the Apps Script editor link. Use Deploy → Manage deployments → copy the Web-app URL ending in /exec.';
  if (!/^https:\/\/script\.google\.com\/(a\/[^/]+\/)?macros\/s\/[\w-]+\/exec$/.test(u)) return 'The URL should look like https://script.google.com/macros/s/AKfy…/exec';
  return '';
}
async function api(method, payload) {
  const url = cleanUrl(CFG.url);
  let r;
  try {
    r = method === 'GET'
      ? await fetch(`${url}?key=${encodeURIComponent((CFG.key || '').trim())}&${payload || 'action=all'}&_=${Date.now()}`, { method: 'GET', redirect: 'follow' })
      : await fetch(url, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ key: (CFG.key || '').trim(), ...payload }) });
  } catch (e) {
    throw new Error(navigator.onLine === false ? 'No internet connection' : 'Could not reach the script. Usually: deployment access is not “Anyone”, or the URL is wrong.');
  }
  const txt = await r.text();
  let j;
  try { j = JSON.parse(txt); } catch (e) {
    if (/accounts\.google|ServiceLogin|Sign in/i.test(txt)) throw new Error('Google asked for sign-in → redeploy with “Who has access: Anyone” (not “Anyone with Google account”).');
    if (/Script function not found: do(Get|Post)/i.test(txt)) throw new Error('Script code not deployed → paste Code.gs, Save, then Deploy → Manage deployments → Edit → Version: New version.');
    if (/authoriz|permission/i.test(txt)) throw new Error('Script not authorised → in Apps Script run “setup” once and click Allow.');
    throw new Error('Unexpected reply from Google (HTTP ' + r.status + '). Check the deployment settings.');
  }
  if (!j.ok) throw new Error(j.error === 'Invalid API key' ? 'Invalid API key → in Apps Script run “showApiKey” and copy the key exactly.' : (j.error || 'Server error'));
  return j;
}
async function diagnose(box) {
  const out = []; const line = (ok, t) => { out.push(`<div class="alert ${ok === true ? 'info' : ok === 'warn' ? 'warn' : 'bad'}">${ok === true ? '✅' : ok === 'warn' ? '⚠️' : '❌'} <span>${t}</span></div>`); box.innerHTML = out.join(''); };
  box.innerHTML = '<div class="hint">Checking…</div>';
  const p = urlProblem(cleanUrl(CFG.url)); if (p) return line(false, esc(p));
  line(true, 'URL format looks right');
  if (!(CFG.key || '').trim()) return line(false, 'API key is empty – run “showApiKey” in Apps Script and paste it.');
  try { const j = await api('GET', 'action=ping'); line(true, `Reached the script · sheet “${esc(j.name)}” · key accepted`); }
  catch (e) { return line(false, esc(e.message)); }
  try { const j = await api('GET'); const n = j.data.transactions?.length || 0, a = j.data.accounts?.length || 0;
    const missing = TABS.filter(t => !(t in j.data)); if (missing.length) line('warn', 'Old script version – missing tabs: ' + missing.join(', ') + '. Paste the latest Code.gs, run setup, deploy a new version.');
    line(true, `Read OK · ${a} account(s), ${n} transaction(s) in the sheet`); }
  catch (e) { return line(false, 'Reading data failed: ' + esc(e.message)); }
  try { const id = 'TEST-' + Date.now(); await api('POST', { ops: [{ action: 'upsertTxn', row: { id, date: TODAY, type: 'Expense', desc: 'connection test', amt: '0' } }, { action: 'deleteTxn', id }] }); line(true, 'Write OK – the app can save to the sheet'); }
  catch (e) { return line(false, 'Writing failed: ' + esc(e.message)); }
  if (CFG.mode !== 'live') line('warn', 'All good – now press “Connect & load my data”.');
  else if (QUEUE.length) line('warn', `${QUEUE.length} change(s) waiting – press Sync now.`);
}
function applyOpLocal(op, data) {
  if (op.action === 'upsertTxn') { const i = data.transactions.findIndex(t => t.id === op.row.id); if (i >= 0) data.transactions[i] = op.row; else data.transactions.push(op.row); }
  else if (op.action === 'deleteTxn') data.transactions = data.transactions.filter(t => t.id !== op.id);
  else if (op.action === 'saveTab') data[op.tab] = op.rows;
  else if (op.action === 'importAll') TABS.forEach(t => { if (op.data[t]) data[t] = op.data[t]; });
}
async function syncNow(manual) {
  if (CFG.mode !== 'live') { if (manual) toast('Demo mode – connect your Google Sheet in Settings'); return; }
  if (_syncing) return; _syncing = true; $('#syncBtn').classList.add('spin');
  try {
    if (QUEUE.length) {
      const batch = QUEUE.slice(0, 200);
      await api('POST', { ops: batch });
      QUEUE = QUEUE.slice(batch.length);
    }
    const j = await api('GET');
    const fresh = Object.fromEntries(TABS.map(t => [t, j.data[t] || []]));
    QUEUE.forEach(op => applyOpLocal(op, fresh));          // keep anything still pending
    DATA = fresh; META.lastSync = Date.now(); META.lastErr = null; save();
    try { compute(); } catch (ce) { console.error(ce); META.lastErr = 'Data loaded, but one row could not be calculated: ' + ce.message; save(); }
    if (QUEUE.length) { _syncing = false; return syncNow(); }
    if (manual) toast('✓ Synced with Google Sheet');
    render();
  } catch (e) {
    META.lastErr = String(e.message || e); save();
    if (manual) toast('Sync failed – changes kept on this device. ' + META.lastErr, 4000);
  } finally { _syncing = false; $('#syncBtn').classList.remove('spin'); refreshSyncBadge(); }
}

/* =============================================================== navigation */
const ICON = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  add: '<path d="M12 5v14M5 12h14"/>',
  txns: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  wallet: '<rect x="3" y="6" width="18" height="14" rx="3"/><path d="M3 10h18M16 15h2"/>',
  reports: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  cards: '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20M6 15h4"/>',
  vehicle: '<path d="M5 17h14M3 13l2-6h14l2 6v5h-3M3 13v5h3M3 13h18"/><circle cx="7.5" cy="17" r="1.6"/><circle cx="16.5" cy="17" r="1.6"/>',
  register: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>'
};
const svg = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON[k]}</svg>`;
const PAGES = { home: 'Dashboard', add: 'New Entry', txns: 'Transactions', wallet: 'Wallet', reports: 'Reports', cards: 'Card Statements', vehicle: 'Vehicle & Fuel', register: 'Register', settings: 'Settings', more: 'More' };
function buildNav() {
  $('#sidenav').innerHTML = ['home', 'add', 'txns', 'wallet', 'reports', 'cards', 'vehicle', 'register', 'settings'].map(p => `<a data-go="${p}">${svg(p)}<span>${PAGES[p]}</span></a>`).join('');
  $('#tabbar').innerHTML = [['home', 'Home'], ['txns', 'Activity'], ['add', ''], ['wallet', 'Wallet'], ['more', 'More']].map(([p, l]) =>
    p === 'add' ? `<a class="plus" data-go="add"><span>+</span></a>` : `<a data-go="${p}">${svg(p)}<span>${l}</span></a>`).join('');
  document.addEventListener('click', e => { const a = e.target.closest('[data-go]'); if (a) { e.preventDefault(); go(a.dataset.go, a.dataset.arg); } });
}
function go(page, arg) {
  if (page === 'add' && !arg) UI.edit = null;
  if (page === 'add' && arg) UI.edit = arg;
  if (page === 'vehicle' && arg) UI.veh = arg;
  if (page === 'cards' && arg) UI.card = arg;
  if (page === 'register' && arg) UI.regTab = arg;
  UI.page = page; location.hash = page; render(); window.scrollTo(0, 0);
}
function render() {
  if (!C) compute();
  const p = UI.page;
  $('#title').textContent = PAGES[p] || 'My Finance';
  $$('#sidenav a, #tabbar a').forEach(a => a.classList.toggle('on', a.dataset.go === p || (p !== 'home' && p !== 'txns' && p !== 'wallet' && p !== 'add' && a.dataset.go === 'more')));
  $('#month').classList.toggle('hidden', !['home', 'txns'].includes(p));
  $('#fab').classList.toggle('hidden', p === 'add');
  Object.values(charts).forEach(c => c.destroy()); for (const k in charts) delete charts[k];
  const v = $('#view');
  ({ home: pHome, add: pAdd, txns: pTxns, wallet: pWallet, reports: pReports, cards: pCards, vehicle: pVehicle, register: pRegister, settings: pSettings, more: pMore }[p] || pHome)(v);
  const owner = DATA.settings.find(s => s.key === 'Owner'); $('#ownerName').textContent = owner?.value || 'My Finance';
  $('#sideFoot').innerHTML = CFG.mode === 'demo' ? 'Demo data · connect your Google Sheet in Settings' : `Google Sheet connected${META.lastSync ? '<br>Last sync ' + new Date(META.lastSync).toLocaleString() : ''}`;
  refreshSyncBadge();
}

/* =============================================================== charts */
function chart(id, cfg) {
  const el = document.getElementById(id); if (!el || !window.Chart) return;
  charts[id] = new Chart(el, cfg);
}
function grad(ctx, a, b) { const g = ctx.createLinearGradient(0, 0, 0, ctx.canvas.height || 300); g.addColorStop(0, a); g.addColorStop(1, b); return g; }
const legendR = { position: 'right', labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true, padding: 10, font: { size: 11 } } };
const legendB = { position: 'bottom', labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true, padding: 12, font: { size: 11 } } };
const tipSAR = { callbacks: { label: c => ` ${c.dataset.label ? c.dataset.label + ': ' : (c.label ? c.label + ': ' : '')}SAR ${f0(c.parsed.y ?? c.parsed.x ?? c.parsed)}` } };
const centerText = { id: 'center', afterDraw(ch) { const o = ch.options.plugins.center; if (!o) return; const { ctx, chartArea: a } = ch; const x = (a.left + a.right) / 2, y = (a.top + a.bottom) / 2 + (o.dy || 0);
  ctx.save(); ctx.textAlign = 'center'; ctx.fillStyle = '#0F172A'; ctx.font = `800 ${o.size || 20}px ${getComputedStyle(document.body).fontFamily}`; ctx.fillText(o.text, x, y);
  if (o.sub) { ctx.font = `600 11px ${getComputedStyle(document.body).fontFamily}`; ctx.fillStyle = '#64748B'; ctx.fillText(o.sub, x, y + 16); } ctx.restore(); } };
function topN(obj, n = 7) {
  const arr = Object.entries(obj).filter(([, v]) => v > 0.005).sort((a, b) => b[1] - a[1]);
  const top = arr.slice(0, n), rest = arr.slice(n).reduce((a, [, v]) => a + v, 0);
  if (rest > 0) top.push(['Others', rest]);
  return top;
}

/* =============================================================== pages: HOME */
function kpiTile(label, value, color, icon, sub = '') {
  return `<div class="card kpi"><div class="ic" style="background:${color}1a;color:${color}">${icon}</div><div style="min-width:0"><div class="l">${label}</div><div class="v">${value}</div>${sub ? `<div class="hint" style="margin:0">${sub}</div>` : ''}</div></div>`;
}
function ringTile(label, frac, color, sub) {
  const p = Math.max(0, Math.min(100, (frac || 0) * 100));
  return `<div class="card kpi"><div class="ring" style="--p:${p};--c:${color}"><i>${isFinite(frac) ? Math.round((frac || 0) * 100) + '%' : '–'}</i></div><div><div class="l">${label}</div><div class="hint" style="margin:2px 0 0">${sub}</div></div></div>`;
}
function pHome(v) {
  const ym = UI.month, year = +ym.slice(0, 4), mi = +ym.slice(5) - 1, S = C.series(year), T = C.T;
  const inc = S.inc[mi], exp = S.exp[mi], net = inc - exp, rate = inc ? net / inc : NaN;
  const monthTx = C.tx.filter(t => t.mon === ym);
  const fuel = monthTx.filter(t => t.cat === 'Fuel').reduce((a, t) => a + t.sar, 0);
  const km = monthTx.filter(t => t.since !== undefined && t.since !== null).reduce((a, t) => a + t.since, 0);
  const prevNw = S.nw.filter(x => x).slice(-2);
  const nwChange = prevNw.length === 2 ? prevNw[1].nw - prevNw[0].nw : null;
  const banner = (CFG.mode === 'live' && META.lastErr) ? `<div class="banner" style="border-color:#FDA4AF;background:#FFF1F2;color:#9F1239">⚠️ Not syncing: ${esc(META.lastErr)} ${QUEUE.length ? `(${QUEUE.length} change(s) safe on this device)` : ''} <a class="btn sm pri" data-go="settings">Fix</a></div>` : CFG.mode === 'demo' ? `<div class="banner">👋 You are viewing <b>sample data</b>. Connect your Google Sheet to start with your own records. <a class="btn sm pri" data-go="settings">Connect</a></div>` : '';
  v.innerHTML = `${banner}
  <div class="grid herogrid">
    <div class="hero"><div class="lbl">Net worth today</div><div class="big">SAR ${f0(T.nw)}</div>
      <div class="sub"><span>Assets <b>${f0(T.assets)}</b></span><span>Liabilities <b>${f0(T.liab)}</b></span>${nwChange !== null ? `<span>${nwChange >= 0 ? '▲' : '▼'} <b>${f0(Math.abs(nwChange))}</b> this month</span>` : ''}</div>
      <canvas id="chHero"></canvas></div>
    <div class="card"><h3>Alerts <small>${C.alerts.length ? C.alerts.length + ' item' + (C.alerts.length > 1 ? 's' : '') : 'all clear'}</small></h3>
      <div style="max-height:190px;overflow:auto">${C.alerts.length ? C.alerts.slice(0, 12).map(a => `<div class="alert ${a[0]}" data-go="${a[3]}" data-arg="${esc(a[4] || '')}">${a[0] === 'bad' ? '⛔' : a[0] === 'warn' ? '⚠️' : 'ℹ️'} <span>${esc(a[1])}</span><b>${esc(a[2])}</b></div>`).join('') : '<div class="empty">✅ Nothing due. Well done!</div>'}</div></div>
  </div>
  <div class="sec-title">${fmtM(ym)}</div>
  <div class="grid g4">
    ${kpiTile('Income', money(inc), '#059669', svg('add'))}
    ${kpiTile('Expenses', money(exp), '#E11D48', svg('txns'))}
    ${ringTile('Savings rate', rate, '#7C3AED', `Saved <b>${money(net)}</b>`)}
    ${ringTile('Budget used', C.budgetTotal ? exp / C.budgetTotal : NaN, exp > C.budgetTotal ? '#E11D48' : '#D97706', `${money(exp)} of ${money(C.budgetTotal)}`)}
    ${kpiTile('Card due now', money(T.cardDue), '#DB2777', svg('cards'), `Outstanding ${f0(T.cards)}${T.cardInst ? ' · instalments ' + f0(T.cardInst) : ''}`)}
    ${kpiTile('To get / To pay', `${f0(T.rec)} / ${f0(T.pay + T.comLoan + T.teamDue)}`, '#0284C7', svg('wallet'), 'SAR · people, advances, team')}
    ${kpiTile('Fuel this month', money(fuel), '#CA8A04', svg('vehicle'), `${f0(km)} km driven`)}
    ${kpiTile('Investments', money(T.inv), '#0D9488', svg('reports'), `Gain ${money(T.inv - T.invCost)}`)}
  </div>
  <div class="sec-title">Insights</div>
  <div class="grid g2">
    <div class="card"><h3>Income vs Expenses <small>${year}</small></h3><div class="chartbox lg"><canvas id="chIE"></canvas></div></div>
    <div class="card"><h3>Where the money went <small>${fmtM(ym)}</small></h3><div class="chartbox lg"><canvas id="chCat"></canvas></div></div>
  </div>
  <div class="grid g3" style="margin-top:16px">
    <div class="card"><h3>Savings gauge</h3><div class="chartbox sm"><canvas id="chGauge"></canvas></div></div>
    <div class="card"><h3>Assets mix</h3><div class="chartbox sm"><canvas id="chAssets"></canvas></div></div>
    <div class="card"><h3>Investment allocation</h3><div class="chartbox sm"><canvas id="chInv"></canvas></div></div>
  </div>
  <div class="grid g2" style="margin-top:16px">
    <div class="card"><h3>Net worth trend <small>${year}</small></h3><div class="chartbox"><canvas id="chNW"></canvas></div></div>
    <div class="card"><h3>Budget vs actual <small>${fmtM(ym)}</small></h3><div class="chartbox"><canvas id="chBud"></canvas></div></div>
  </div>
  <div class="grid g3" style="margin-top:16px">
    <div class="card"><h3>Paid from <small>${fmtM(ym)}</small></h3><div class="chartbox sm"><canvas id="chFrom"></canvas></div></div>
    <div class="card"><h3>Spending by weekday</h3><div class="chartbox sm"><canvas id="chWeek"></canvas></div></div>
    <div class="card"><h3>Liabilities</h3><div class="chartbox sm"><canvas id="chLiab"></canvas></div></div>
  </div>
  <div class="grid g2" style="margin-top:16px">
    <div class="card"><h3>Daily spending <small>${fmtM(ym)}</small></h3><div class="chartbox"><canvas id="chDaily"></canvas></div></div>
    <div class="card"><h3>Money by account <small>today</small></h3><div class="chartbox"><canvas id="chAcc"></canvas></div></div>
  </div>
  <div class="grid g2" style="margin-top:16px">
    <div class="card"><h3>Car – km & mileage <small>${year}</small></h3><div class="chartbox"><canvas id="chCar"></canvas></div></div>
    <div class="card"><h3>Recent activity <a class="btn sm" data-go="txns">See all</a></h3><div class="list">${monthTx.slice(-7).reverse().map(txRow).join('') || '<div class="empty">No entries this month yet</div>'}</div></div>
  </div>`;
  if (!window.Chart) return;
  // hero sparkline
  const nwPts = S.nw.map(x => x ? x.nw : null);
  chart('chHero', { type: 'line', data: { labels: MONTHS, datasets: [{ data: nwPts, borderColor: 'rgba(255,255,255,.9)', borderWidth: 2.5, tension: .4, pointRadius: 0, fill: true, backgroundColor: 'rgba(255,255,255,.14)', spanGaps: false }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { enabled: false } }, scales: { x: { display: false }, y: { display: false } } } });
  chart('chIE', { type: 'bar', data: { labels: MONTHS, datasets: [
    { label: 'Income', data: S.inc, backgroundColor: '#10B981', borderRadius: 6, maxBarThickness: 18 },
    { label: 'Expenses', data: S.exp, backgroundColor: '#FB7185', borderRadius: 6, maxBarThickness: 18 },
    { label: 'Net', type: 'line', data: S.inc.map((x, i) => x - S.exp[i]), borderColor: '#6366F1', backgroundColor: '#6366F1', tension: .35, pointRadius: 3 }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: legendB, tooltip: tipSAR }, scales: { y: { grid: { color: '#F1F5F9' }, ticks: { callback: v => f0(v) } }, x: { grid: { display: false } } } } });
  const catObj = {}; Object.entries(S.byCat).forEach(([k, arr]) => catObj[k] = arr[mi]);
  const tc = topN(catObj, 7);
  chart('chCat', { type: 'doughnut', data: { labels: tc.map(x => x[0]), datasets: [{ data: tc.map(x => x[1]), backgroundColor: PAL, borderColor: '#fff', borderWidth: 3, hoverOffset: 10 }] },
    options: { responsive: true, maintainAspectRatio: false, cutout: '64%', plugins: { legend: legendR, tooltip: tipSAR, center: { text: f0(exp), sub: 'SAR spent', size: 22 } } }, plugins: [centerText] });
  chart('chGauge', { type: 'doughnut', data: { labels: ['Saved', 'Spent'], datasets: [{ data: [Math.max(0, net), Math.max(0, Math.min(exp, inc || exp))], backgroundColor: ['#8B5CF6', '#FDE2E7'], borderWidth: 0 }] },
    options: { responsive: true, maintainAspectRatio: false, rotation: -90, circumference: 180, cutout: '72%', plugins: { legend: legendB, tooltip: tipSAR, center: { text: isFinite(rate) ? Math.round(rate * 100) + '%' : '–', sub: 'of income saved', dy: 30, size: 26 } } }, plugins: [centerText] });
  const assets = [['Bank – KSA', T.bankKSA], ['Bank – India', T.bankIND], ['Cash', T.cash], ['Investments', T.inv], ['Receivables', T.rec], ['Chitty paid-in', Math.max(0, -T.chit)]].filter(x => x[1] > 0);
  chart('chAssets', { type: 'polarArea', data: { labels: assets.map(x => x[0]), datasets: [{ data: assets.map(x => x[1]), backgroundColor: ['#6366F1cc', '#10B981cc', '#F59E0Bcc', '#0EA5E9cc', '#A855F7cc', '#F97316cc'], borderWidth: 0 }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: legendR, tooltip: { callbacks: { label: c => ` ${c.label}: SAR ${f0(c.parsed.r)}` } } }, scales: { r: { ticks: { display: false }, grid: { color: '#EEF2FF' } } } } });
  const inv = [['Crypto', T.crypto], ['SIP / MF', T.sip], ['Deposits', T.fd], ['Gold & other', T.otherInv]].filter(x => x[1] > 0);
  chart('chInv', { type: 'pie', data: { labels: inv.map(x => x[0]), datasets: [{ data: inv.map(x => x[1]), backgroundColor: ['#F59E0B', '#6366F1', '#0EA5E9', '#EAB308'], borderColor: '#fff', borderWidth: 3 }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: legendR, tooltip: tipSAR } } });
  const ctxNW = document.getElementById('chNW')?.getContext('2d');
  if (ctxNW) chart('chNW', { type: 'line', data: { labels: MONTHS, datasets: [
    { label: 'Net worth', data: S.nw.map(x => x && x.nw), borderColor: '#4F46E5', backgroundColor: grad(ctxNW, 'rgba(99,102,241,.35)', 'rgba(99,102,241,0)'), fill: true, tension: .4, pointRadius: 3, pointBackgroundColor: '#4F46E5' },
    { label: 'Bank & cash', data: S.nw.map(x => x && x.liq), borderColor: '#10B981', borderDash: [5, 4], tension: .4, pointRadius: 0 }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: legendB, tooltip: tipSAR }, scales: { y: { grid: { color: '#F1F5F9' }, ticks: { callback: v => f0(v) } }, x: { grid: { display: false } } } } });
  const bud = Object.keys(C.budget).filter(k => C.budget[k] > 0 || catObj[k] > 0).map(k => [k, C.budget[k], catObj[k] || 0]).sort((a, b) => b[2] - a[2]).slice(0, 8);
  chart('chBud', { type: 'bar', data: { labels: bud.map(x => x[0].replace('Vehicle – ', 'Car – ')), datasets: [
    { label: 'Budget', data: bud.map(x => x[1]), backgroundColor: '#E0E7FF', borderRadius: 6, barPercentage: .9, categoryPercentage: .8 },
    { label: 'Actual', data: bud.map(x => x[2]), backgroundColor: bud.map(x => x[2] > x[1] ? '#F43F5E' : '#8B5CF6'), borderRadius: 6, barPercentage: .55, categoryPercentage: .8 }] },
    options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, plugins: { legend: legendB, tooltip: { callbacks: { label: c => ` ${c.dataset.label}: SAR ${f0(c.parsed.x)}` } } }, scales: { x: { grid: { color: '#F1F5F9' } }, y: { grid: { display: false }, ticks: { font: { size: 11 } } } } } });
  const fromObj = {}; monthTx.filter(t => t.expSar && t.from).forEach(t => fromObj[t.from] = (fromObj[t.from] || 0) + t.expSar);
  const tf = topN(fromObj, 6);
  chart('chFrom', { type: 'doughnut', data: { labels: tf.map(x => x[0]), datasets: [{ data: tf.map(x => x[1]), backgroundColor: ['#0EA5E9', '#6366F1', '#14B8A6', '#22C55E', '#8B5CF6', '#06B6D4', '#94A3B8'], borderColor: '#fff', borderWidth: 3 }] },
    options: { responsive: true, maintainAspectRatio: false, cutout: '50%', plugins: { legend: legendR, tooltip: tipSAR } } });
  const wk = [0, 0, 0, 0, 0, 0, 0]; monthTx.filter(t => t.expSar).forEach(t => { wk[new Date(t.date + 'T12:00:00').getDay()] += t.expSar; });
  chart('chWeek', { type: 'radar', data: { labels: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], datasets: [{ label: 'Spent', data: wk, borderColor: '#EC4899', backgroundColor: 'rgba(236,72,153,.2)', pointBackgroundColor: '#EC4899' }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => ` SAR ${f0(c.parsed.r)}` } } }, scales: { r: { ticks: { display: false }, grid: { color: '#FCE7F3' }, angleLines: { color: '#FCE7F3' } } } } });
  const liab = [['Card – due', T.cards - T.cardInst], ['Card – instalments', T.cardInst], ['Loans to pay', T.pay], ['Advances to repay', T.comLoan], ['Team dues', T.teamDue], ['Chitty to pay', Math.max(0, T.chit)]].filter(x => x[1] > 0.5);
  chart('chLiab', { type: 'doughnut', data: { labels: liab.length ? liab.map(x => x[0]) : ['None'], datasets: [{ data: liab.length ? liab.map(x => x[1]) : [1], backgroundColor: liab.length ? ['#EC4899', '#F9A8D4', '#F43F5E', '#A855F7', '#22C55E', '#F97316'] : ['#D1FAE5'], borderColor: '#fff', borderWidth: 3 }] },
    options: { responsive: true, maintainAspectRatio: false, cutout: '68%', plugins: { legend: legendR, tooltip: tipSAR, center: { text: f0(T.liab), sub: 'SAR owed', size: 18 } } }, plugins: [centerText] });
  const dn = dim(year, mi + 1), daily = Array(dn).fill(0); monthTx.filter(t => t.expSar).forEach(t => daily[+t.date.slice(8) - 1] += t.expSar);
  let cum = 0; const cumA = daily.map(x => cum += x);
  const ctxD = document.getElementById('chDaily')?.getContext('2d');
  if (ctxD) chart('chDaily', { type: 'bar', data: { labels: daily.map((_, i) => i + 1), datasets: [
    { label: 'Daily', data: daily, backgroundColor: '#FDBA74', borderRadius: 4, yAxisID: 'y' },
    { label: 'Cumulative', type: 'line', data: cumA, borderColor: '#EA580C', backgroundColor: grad(ctxD, 'rgba(234,88,12,.18)', 'rgba(234,88,12,0)'), fill: true, tension: .35, pointRadius: 0, yAxisID: 'y2' }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: legendB, tooltip: tipSAR }, scales: { y: { grid: { color: '#F1F5F9' } }, y2: { position: 'right', grid: { display: false } }, x: { grid: { display: false }, ticks: { maxTicksLimit: 10 } } } } });
  const accs = C.accounts.filter(a => Math.abs(a.sar) > 0.5).sort((a, b) => b.sar - a.sar);
  chart('chAcc', { type: 'bar', data: { labels: accs.map(a => a.s), datasets: [{ label: 'Balance', data: accs.map(a => a.sar), backgroundColor: accs.map((_, i) => PAL[i % PAL.length]), borderRadius: 8 }] },
    options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => ` SAR ${f0(c.parsed.x)}` } } }, scales: { x: { grid: { color: '#F1F5F9' }, ticks: { callback: v => f0(v) } }, y: { grid: { display: false } } } } });
  const fills = C.vehicles.flatMap(x => x.fills);
  const kmM = MONTHS.map((_, i) => fills.filter(t => t.mon === `${year}-${pad(i + 1)}`).reduce((a, t) => a + (t.since || 0), 0));
  const kplM = MONTHS.map((_, i) => { const f = fills.filter(t => t.mon === `${year}-${pad(i + 1)}` && t.run > 0 && t.ltr); return f.length ? f.reduce((a, t) => a + t.run, 0) / f.reduce((a, t) => a + t.ltr, 0) : null; });
  chart('chCar', { type: 'bar', data: { labels: MONTHS, datasets: [
    { label: 'Km driven', data: kmM, backgroundColor: '#93C5FD', borderRadius: 6, yAxisID: 'y' },
    { label: 'km/L', type: 'line', data: kplM, borderColor: '#16A34A', backgroundColor: '#16A34A', tension: .3, yAxisID: 'y2', spanGaps: true }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: legendB }, scales: { y: { grid: { color: '#F1F5F9' } }, y2: { position: 'right', grid: { display: false } }, x: { grid: { display: false } } } } });
}

/* =============================================================== tx row */
function txRow(t) {
  const ty = TYPE[t.type] || { c: '#64748B', i: '•' };
  const sign = t.type === 'Income' ? '+' : t.type === 'Expense' ? '−' : '';
  const cls = t.type === 'Income' ? 'pos' : t.type === 'Expense' ? 'neg' : '';
  const pending = QUEUE.some(o => (o.row && o.row.id === t.id));
  const extra = t.ltr ? ` · ${f2(t.ltr)} L${t.kpl ? ' · ' + t.kpl.toFixed(1) + ' km/L' : ''}` : t.type === 'Team / Court Fee' ? ` · share ${f2(t.share || 0)}${t.got ? ' · got ' + f2(t.got) : ''}` : '';
  return `<div class="li" data-go="add" data-arg="${esc(t.id)}"><div class="av" style="background:${ty.c}1a;color:${ty.c}">${ty.i}</div>
    <div class="mid"><div class="t1">${esc(t.desc || t.cat || t.type)}</div><div class="t2">${esc(t.cat ? t.cat + ' · ' : '')}${esc(t.from || '')}${t.to ? ' → ' + esc(t.to) : ''}${extra}</div></div>
    <div class="amt ${cls}">${sign}${t.cur} ${f2(t.amt)}<small>${fmtD(t.date)}${pending ? ' · ⏳' : ''}</small></div></div>`;
}

/* =============================================================== pages: ADD */
function entOptions(groups, sel) {
  const out = [];
  groups.forEach(g => {
    const items = GROUPS.filter(x => x[1] === g).flatMap(([tab]) => DATA[tab] || []).filter(r => has(r.short) && String(r.short).trim()).map(r => ({ ...r, short: String(r.short).trim() }));
    if (!items.length) return;
    out.push(`<optgroup label="${GLABEL[g]}">` + items.map(r => {
      const extra = g === 'ACC' ? (C.accounts.find(a => a.s === r.short) ? ' · ' + (r.cur || 'SAR') + ' ' + f0(C.accounts.find(a => a.s === r.short).bal) : '') : (r.name || r.coin || r.fund || r.make ? ' · ' + (r.name || r.coin || r.fund || (r.make + ' ' + (r.model || ''))) : '');
      return `<option value="${esc(r.short)}" ${r.short === sel ? 'selected' : ''}>${esc(r.short)}${esc(extra)}</option>`;
    }).join('') + '</optgroup>');
  });
  return out.join('');
}
function pAdd(v) {
  const editing = UI.edit ? DATA.transactions.find(t => t.id === UI.edit) : null;
  const last = LS.get('pfm_last', {});
  const t = editing ? { ...editing } : { date: TODAY, type: last.type || 'Expense', from: '', to: '', cat: '' };
  if (!editing && last.from && last.from[t.type]) t.from = last.from[t.type];
  v.innerHTML = `<div class="form">
    <div class="card">
      <label class="f">Type</label>
      <div class="chips" id="fType">${TYPES.map(x => `<button type="button" class="chip ty-${x.n.replace(/ /g, '')} ${x.n === t.type ? 'on' : ''}" data-t="${x.n}">${x.n}</button>`).join('')}</div>
      <div class="hint" id="fHint"></div>
      <input class="in amount" id="fAmt" type="number" inputmode="decimal" step="0.01" placeholder="0.00" value="${esc(t.amt ?? '')}">
      <div style="text-align:center;margin-top:4px;font-weight:700;color:var(--muted)" id="fCur">SAR</div>
      <div class="row2"><div><label class="f">Date</label><input class="in" id="fDate" type="date" value="${esc(normDate(t.date) || TODAY)}"></div>
        <div id="wrapCat"><label class="f">Category</label><select class="in" id="fCat"></select></div></div>
      <div id="recentCats" class="chips" style="margin-top:8px"></div>
      <div class="row2"><div><label class="f" id="lFrom">From</label><select class="in" id="fFrom"></select></div>
        <div><label class="f" id="lTo">To</label><select class="in" id="fTo"></select></div></div>
      <div id="wrapOdo"><label class="f">Odometer (km)</label><input class="in" id="fOdo" type="number" inputmode="numeric" value="${esc(t.odo ?? '')}" placeholder="Current km reading"></div>
      <div id="wrapUnits"><label class="f">Units / Qty</label><input class="in" id="fUnits" type="number" inputmode="decimal" step="any" value="${esc(t.units ?? '')}" placeholder="Coins or units bought / sold"></div>
      <div id="wrapRecv"><label class="f">Amount received in <span id="lRecvCur"></span></label><input class="in" id="fRecv" type="number" inputmode="decimal" step="0.01" value="${esc(t.recv ?? '')}" placeholder="Leave blank to convert at Settings rate"></div>
      <div id="wrapPpl"><label class="f">Price / Litre (today's pump price)</label><input class="in" id="fPpl" type="number" inputmode="decimal" step="0.001" value="${esc(t.ppl ?? '')}" placeholder="e.g. 2.33"></div>
      <div id="wrapTeam" class="row2"><div><label class="f">My share today</label><input class="in" id="fShare" type="number" inputmode="decimal" step="0.01" value="${esc(t.share ?? '')}" placeholder="0.00"></div>
        <div><label class="f">Received from others</label><input class="in" id="fGot" type="number" inputmode="decimal" step="0.01" value="${esc(t.type === 'Team / Court Fee' ? (t.recv ?? '') : '')}" placeholder="0.00"></div>
        <div><label class="f">Court fee total (info)</label><input class="in" id="fFee" type="number" inputmode="decimal" step="0.01" value="${esc(t.fee ?? '')}" placeholder="optional"></div></div>
      <label class="f">Description</label><input class="in" id="fDesc" value="${esc(t.desc ?? '')}" placeholder="e.g. Grocery – Lulu" list="descList">
      <datalist id="descList">${[...new Set(DATA.transactions.slice(-200).map(x => x.desc).filter(Boolean))].slice(-60).map(d => `<option value="${esc(d)}">`).join('')}</datalist>
      <label class="f">Notes</label><input class="in" id="fNotes" value="${esc(t.notes ?? '')}">
      <div class="preview hidden" id="fPrev"></div>
      <div class="err" id="fErr"></div>
      <div class="actions">${editing ? '<button class="btn danger" id="fDel">Delete</button>' : ''}
        ${editing ? '' : '<button class="btn" id="fSaveNew">Save & add another</button>'}
        <button class="btn pri" id="fSave">${editing ? 'Update' : 'Save'}</button></div>
    </div></div>`;
  let type = t.type;
  const fill = () => {
    const ty = TYPE[type];
    $('#fHint').textContent = ty.h;
    const isIE = type === 'Income' || type === 'Expense';
    $('#fAmt').placeholder = type === 'Team / Court Fee' ? 'I paid today (0 if none)' : '0.00';
    $('#wrapCat').classList.toggle('hidden', !isIE);
    if (isIE) {
      const cur = $('#fCat').value || t.cat;
      $('#fCat').innerHTML = '<option value="">– choose –</option>' + C.cats[type].map(c => `<option ${c === cur ? 'selected' : ''}>${esc(c)}</option>`).join('');
      const freq = {}; DATA.transactions.slice(-300).filter(x => x.type === type && x.cat).forEach(x => freq[x.cat] = (freq[x.cat] || 0) + 1);
      $('#recentCats').innerHTML = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([c]) => `<button type="button" class="chip" data-c="${esc(c)}">${esc(c)}</button>`).join('');
    } else $('#recentCats').innerHTML = '';
    $('#lFrom').textContent = type === 'Income' ? 'From (source)' : type === 'Team / Court Fee' ? 'Paid from / received into' : 'From'; $('#lTo').textContent = type === 'Expense' ? 'For (optional)' : type === 'Team / Court Fee' ? 'Team' : type === 'Monthly Commitment' ? 'Commitment / fund' : 'To';
    if (type === 'Team / Court Fee' && !$('#fTo').value && C.teams.length === 1) t.to = C.teams[0].s;
    const fv = $('#fFrom').value || t.from, tv = $('#fTo').value || t.to;
    $('#fFrom').innerHTML = (ty.fromOpt ? '<option value="">– none –</option>' : '<option value="">– choose –</option>') + entOptions(ty.from, fv);
    $('#fTo').innerHTML = (ty.toOpt ? '<option value="">– none –</option>' : '<option value="">– choose –</option>') + entOptions(ty.to, tv);
    update();
  };
  const update = () => {
    const from = $('#fFrom').value, to = $('#fTo').value, amt = num($('#fAmt').value), cat = $('#fCat').value;
    const fcur = from ? C.ent[from]?.cur : '', tcur = to ? C.ent[to]?.cur : '';
    const cur = fcur || tcur || 'SAR'; $('#fCur').textContent = cur;
    const tg = to ? C.ent[to]?.g : '';
    $('#wrapOdo').classList.toggle('hidden', tg !== 'VEH');
    $('#wrapUnits').classList.toggle('hidden', !((type === 'Investment' && ['CRY', 'SIP'].includes(tg)) || (type === 'Redemption' && ['CRY', 'SIP'].includes(C.ent[from]?.g))));
    const isTeam = type === 'Team / Court Fee';
    const cross = !isTeam && tcur && fcur && tcur !== fcur; $('#wrapRecv').classList.toggle('hidden', !cross); $('#lRecvCur').textContent = tcur;
    $('#wrapTeam').classList.toggle('hidden', !isTeam);
    const isFuel = cat === 'Fuel' && tg === 'VEH'; $('#wrapPpl').classList.toggle('hidden', !isFuel);
    if (isFuel && !$('#fPpl').value) { const veh = C.vehicles.find(x => x.s === to); const lastP = veh && veh.fills.filter(f => f.id !== (editing && editing.id) && has(f.ppl)).pop(); const p = lastP ? num(lastP.ppl) : C.priceOn(veh?.r.grade, $('#fDate').value || TODAY); if (p) $('#fPpl').value = p; }
    let prev = '';
    if (isFuel) {
      const veh = C.vehicles.find(x => x.s === to), date = $('#fDate').value || TODAY;
      const price = num($('#fPpl').value);
      const odo = num($('#fOdo').value);
      const lastF = veh ? veh.fills.filter(f => f.odo < (odo || Infinity)).pop() : null;
      const prevOdo = lastF ? lastF.odo : num(veh?.r.basekm);
      prev = price ? `⛽ <b>${f2(amt / price)} L</b> at ${f2(price)}/L (${esc(veh?.r.grade || '')})` : '⛽ Enter the price per litre shown on the pump';
      if (odo && prevOdo) prev += ` · <b>${f0(odo - prevOdo)} km</b> since last fill`;
      if (odo && lastF && lastF.ltr) prev += ` · last fill mileage <b>${((odo - lastF.odo) / lastF.ltr).toFixed(2)} km/L</b>`;
    } else if (isTeam && to) { const tm = C.teams.find(x => x.s === to); const sh = num($('#fShare').value), got = num($('#fGot').value);
      const after = (tm ? tm.bal - (editing && editing.type === 'Team / Court Fee' ? num(editing.amt) - num(editing.recv) - num(editing.share) : 0) : 0) + amt - got - sh;
      prev = `🏸 Team balance after today: <b>${after >= 0 ? 'advance ' : 'due '}${tm ? tm.cur : ''} ${f2(Math.abs(after))}</b>`;
    } else if (type === 'Monthly Commitment' && to) { const cm = C.commitments.find(x => x.s === to); if (cm) prev = cm.isLoan ? `Advance balance after: <b>${cm.cur} ${f2(Math.max(0, cm.bal - amt))}</b>` : `Status: <b>${cm.status}</b>${cm.due ? ' · arrears ' + cm.cur + ' ' + f2(cm.due) : cm.adv ? ' · advance ' + cm.cur + ' ' + f2(cm.adv) : ''}`;
    } else if (cross && amt) prev = `💱 ≈ ${tcur} ${f2(num($('#fRecv').value) || (cur === 'SAR' ? amt * C.FX : amt / C.FX))} arrives in ${esc(to)}`;
    else if (from && C.ent[from]?.g === 'ACC' && amt) { const a = C.accounts.find(x => x.s === from); if (a) prev = `Balance after: <b>${a.cur} ${f2(a.bal - amt + (editing && editing.from === from ? num(editing.amt) : 0))}</b>`; }
    else if (from && C.ent[from]?.g === 'CARD' && amt) { const c = C.cards.find(x => x.s === from); if (c) prev = `Card available after: <b>${c.cur} ${f2(c.avail - amt)}</b>`; }
    $('#fPrev').innerHTML = prev; $('#fPrev').classList.toggle('hidden', !prev);
  };
  $('#fType').onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; type = b.dataset.t; $$('#fType .chip').forEach(x => x.classList.toggle('on', x === b)); t.from = (LS.get('pfm_last', {}).from || {})[type] || ''; t.to = ''; $('#fFrom').value = ''; $('#fTo').value = ''; fill(); };
  $('#recentCats').onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; $('#fCat').value = b.dataset.c; catChanged(); };
  const catChanged = () => {
    if ($('#fCat').value === 'Fuel' || VEH_CATS.includes($('#fCat').value)) { if (!$('#fTo').value && C.vehicles.length) $('#fTo').value = C.vehicles[0].s; }
    if ($('#fCat').value === 'Subscriptions & Memberships' && !$('#fTo').value && C.subs.length) $('#fTo').value = '';
    if (!$('#fDesc').value && $('#fCat').value === 'Fuel') $('#fDesc').value = 'Fuel fill';
    update();
  };
  $('#fCat').onchange = catChanged;
  ['#fFrom', '#fTo', '#fAmt', '#fOdo', '#fRecv', '#fPpl', '#fDate', '#fShare', '#fGot'].forEach(s => $(s).addEventListener('input', update));
  const collect = () => {
    const row = { id: editing ? editing.id : uid(), date: $('#fDate').value, type, cat: (type === 'Income' || type === 'Expense') ? $('#fCat').value : '', desc: $('#fDesc').value.trim(),
      from: $('#fFrom').value, to: $('#fTo').value, amt: $('#fAmt').value, odo: $('#wrapOdo').classList.contains('hidden') ? '' : $('#fOdo').value,
      units: $('#wrapUnits').classList.contains('hidden') ? '' : $('#fUnits').value, ppl: $('#wrapPpl').classList.contains('hidden') ? '' : $('#fPpl').value,
      recv: type === 'Team / Court Fee' ? $('#fGot').value : ($('#wrapRecv').classList.contains('hidden') ? '' : $('#fRecv').value), notes: $('#fNotes').value.trim(),
      share: type === 'Team / Court Fee' ? $('#fShare').value : '', fee: type === 'Team / Court Fee' ? $('#fFee').value : '',
      created: editing ? editing.created : new Date().toISOString(), updated: new Date().toISOString(), device: /Mobi|Android|iPhone/i.test(navigator.userAgent) ? 'Mobile' : 'PC' };
    const ty = TYPE[type];
    const isTeam = type === 'Team / Court Fee';
    const err = !row.date ? 'Pick a date' : isTeam ? (!row.to ? 'Pick the team' : !(num(row.amt) > 0 || num(row.share) > 0 || num(row.recv) > 0) ? 'Enter your share, what you paid or what you received' : ((num(row.amt) > 0 || num(row.recv) > 0) && !row.from) ? 'Pick the account / cash used' : '')
      : !(num(row.amt) > 0) ? 'Enter an amount' : (!row.from && !ty.fromOpt) ? 'Pick where the money comes from' : (!row.to && !ty.toOpt) ? 'Pick where the money goes'
      : ((type === 'Income' || type === 'Expense') && !row.cat) ? 'Pick a category' : (row.cat === 'Fuel' && C.ent[row.to]?.g !== 'VEH') ? 'For fuel, pick the vehicle in “For”'
      : (C.ent[row.to]?.g === 'VEH' && !row.odo) ? 'Enter the odometer reading' : (row.cat === 'Fuel' && !(num(row.ppl) > 0)) ? 'Enter the price per litre' : '';
    return { row, err };
  };
  const doSave = again => {
    const { row, err } = collect(); if (err) { $('#fErr').textContent = err; return; }
    const i = DATA.transactions.findIndex(x => x.id === row.id); if (i >= 0) DATA.transactions[i] = row; else DATA.transactions.push(row);
    const L = LS.get('pfm_last', { from: {} }); L.type = type; L.from = L.from || {}; if (row.from) L.from[type] = row.from; LS.set('pfm_last', L);
    queue({ action: 'upsertTxn', row });
    toast(editing ? '✓ Updated' : '✓ Saved' + (CFG.mode === 'live' ? ' – syncing…' : ''));
    if (again) { UI.edit = null; render(); $('#fAmt').focus(); } else go(UI.backTo || 'txns');
  };
  $('#fSave').onclick = () => doSave(false);
  if ($('#fSaveNew')) $('#fSaveNew').onclick = () => doSave(true);
  if ($('#fDel')) $('#fDel').onclick = () => { if (!confirm('Delete this entry?')) return; DATA.transactions = DATA.transactions.filter(x => x.id !== editing.id); queue({ action: 'deleteTxn', id: editing.id }); toast('Deleted'); go('txns'); };
  fill();
  if (t.cat) { $('#fCat').value = t.cat; }
  if (t.to) $('#fTo').value = t.to;
  update();
  if (!editing) setTimeout(() => $('#fAmt').focus(), 50);
}

/* =============================================================== pages: TRANSACTIONS */
function pTxns(v) {
  const F_ = UI.txFilter;
  const accts = Object.keys(C.ent).filter(k => ['ACC', 'CARD'].includes(C.ent[k].g));
  v.innerHTML = `<div class="toolbar">
      <input class="in" id="tq" placeholder="🔍 Search description, category, account…" value="${esc(F_.q)}">
      <select class="in" id="tt" style="flex:0 1 170px"><option value="">All types</option>${TYPES.map(t => `<option ${F_.type === t.n ? 'selected' : ''}>${t.n}</option>`).join('')}</select>
      <select class="in" id="ta" style="flex:0 1 170px"><option value="">All accounts</option>${accts.map(a => `<option ${F_.acct === a ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select>
      <div class="seg" id="tscope"><button data-s="month" class="${F_.scope === 'month' ? 'on' : ''}">This month</button><button data-s="all" class="${F_.scope === 'all' ? 'on' : ''}">All</button></div>
      <button class="btn sm" id="tcsv">⬇ CSV</button></div>
    <div id="tsum" class="grid g3" style="margin-bottom:12px"></div><div class="card" style="padding:8px 12px" id="tlist"></div>`;
  const draw = () => {
    const q = F_.q.toLowerCase();
    let L = C.tx.filter(t => (F_.scope === 'all' || t.mon === UI.month) && (!F_.type || t.type === F_.type) && (!F_.acct || t.from === F_.acct || t.to === F_.acct)
      && (!q || [t.desc, t.cat, t.from, t.to, t.notes, t.type].join(' ').toLowerCase().includes(q)));
    const inc = L.filter(t => t.type === 'Income').reduce((a, t) => a + t.sar, 0), exp = L.reduce((a, t) => a + (t.expSar || 0), 0);
    $('#tsum').innerHTML = kpiTile('Income', money(inc), '#059669', svg('add')) + kpiTile('Expenses', money(exp), '#E11D48', svg('txns')) + kpiTile('Entries', f0(L.length), '#4F46E5', svg('reports'));
    L = L.slice().reverse(); const show = L.slice(0, 400);
    let html = '', day = '';
    show.forEach(t => { if (t.date !== day) { day = t.date; const tot = L.filter(x => x.date === day).reduce((a, x) => a + (x.expSar || 0), 0); html += `<div class="daygrp"><span>${fmtD(day)}</span><span>${tot ? 'Spent SAR ' + f0(tot) : ''}</span></div>`; } html += txRow(t); });
    $('#tlist').innerHTML = html || '<div class="empty">No entries match. Tap + to add one.</div>';
    v._rows = L;
  };
  $('#tq').oninput = e => { F_.q = e.target.value; draw(); };
  $('#tt').onchange = e => { F_.type = e.target.value; draw(); };
  $('#ta').onchange = e => { F_.acct = e.target.value; draw(); };
  $('#tscope').onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; F_.scope = b.dataset.s; $$('#tscope button').forEach(x => x.classList.toggle('on', x === b)); draw(); };
  $('#tcsv').onclick = () => downloadCSV('transactions.csv', ['date', 'type', 'cat', 'desc', 'from', 'to', 'amt', 'cur', 'sar', 'odo', 'units', 'ltr', 'kpl', 'notes'], v._rows);
  draw();
}
function downloadCSV(name, cols, rows) {
  const csv = [cols.join(',')].concat(rows.map(r => cols.map(c => { const x = r[c] ?? ''; return /[",\n]/.test(String(x)) ? `"${String(x).replace(/"/g, '""')}"` : (typeof x === 'number' ? +x.toFixed(4) : x); }).join(','))).join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = name; a.click();
}

/* =============================================================== pages: WALLET */
function pWallet(v) {
  const T = C.T;
  const grads = ['linear-gradient(135deg,#4338CA,#6366F1)', 'linear-gradient(135deg,#047857,#10B981)', 'linear-gradient(135deg,#0369A1,#0EA5E9)', 'linear-gradient(135deg,#7C2D12,#F97316)', 'linear-gradient(135deg,#6D28D9,#A855F7)', 'linear-gradient(135deg,#0F766E,#14B8A6)', 'linear-gradient(135deg,#334155,#64748B)'];
  const sec = (t, html, link) => `<div class="sec-title" style="display:flex;justify-content:space-between;align-items:center">${t}${link ? `<a class="btn sm" data-go="register" data-arg="${link}">Edit</a>` : ''}</div>${html}`;
  v.innerHTML = `<div class="grid g4">
      ${kpiTile('Net worth', money(T.nw), '#4F46E5', svg('wallet'))}${kpiTile('Bank & cash', money(T.liquid), '#059669', svg('home'))}
      ${kpiTile('Investments', money(T.inv), '#0D9488', svg('reports'))}${kpiTile('Owed (cards, loans, advances)', money(T.cards + T.pay + T.comLoan + T.teamDue), '#E11D48', svg('cards'))}</div>
    ${sec('Bank accounts', `<div class="grid g4">${C.accounts.filter(a => a.r.atype !== 'Cash').map((a, i) => `<div class="tile" style="background:${grads[i % grads.length]}" data-go="txns" onclick="UI.txFilter.acct='${esc(a.s)}';UI.txFilter.scope='all'">
      <div class="n">${esc(a.s)} · ${esc(a.r.bank || '')}</div><div class="b">${a.cur} ${f2(a.bal)}</div><div class="s">${esc(a.r.atype || '')} ${a.r.no ? '· ' + esc(a.r.no) : ''}${a.cur === 'INR' ? ' · ≈ SAR ' + f0(a.sar) : ''}</div><div class="tag">${a.status !== 'Active' ? pill(a.status) : ''}</div></div>`).join('') || '<div class="empty">Add accounts in the Register</div>'}</div>`, 'accounts')}
    ${sec('Cash in hand', `<div class="grid g4">${C.accounts.filter(a => a.r.atype === 'Cash').map(a => `<div class="tile" style="background:linear-gradient(135deg,#15803D,#22C55E 60%,#86EFAC)" data-go="txns" onclick="UI.txFilter.acct='${esc(a.s)}';UI.txFilter.scope='all'">
      <div class="n">💵 ${esc(a.r.name || a.s)}</div><div class="b">${a.cur} ${f2(a.bal)}</div><div class="s">since ${fmtD(a.od) || 'start'} · in ${f0(a.inn)} · out ${f0(a.out)}</div><div class="tag">${a.status !== 'Active' ? pill(a.status) : ''}</div></div>`).join('') || '<div class="empty">Add your cash in Register → Cash in Hand</div>'}</div>`, 'cash')}
    ${sec('Credit cards', `<div class="grid g3">${C.cards.map(c => `<div class="tile cc" data-go="cards" data-arg="${esc(c.s)}">
      <div class="n">${esc(c.r.name || c.s)} ${c.r.last4 ? '•••• ' + esc(c.r.last4) : ''}</div><div class="b">${c.cur} ${f2(c.out)}</div>
      <div class="s">Pay ${c.cur} ${f2(c.due)} by ${fmtD(c.dueDate)}${c.instBal ? ' · instalments ' + f0(c.instBal) : ''} · avail. ${f0(c.avail)}</div><div class="bar" style="margin-top:8px;background:rgba(255,255,255,.3)"><i style="width:${Math.min(100, c.util * 100)}%;background:#fff"></i></div><div class="tag">${pill(c.status)}</div></div>`).join('') || '<div class="empty">No cards</div>'}</div>`, 'cards')}
    <div class="grid g2" style="margin-top:4px">
      <div>${sec('People – lent & borrowed', `<div class="card" style="padding:6px 14px"><div class="list">${C.people.map(p => `<div class="li"><div class="av" style="background:${p.bal >= 0 ? '#D1FAE5' : '#FFE4E6'};color:${p.bal >= 0 ? '#047857' : '#BE123C'}">${esc(String(p.s).slice(0, 2))}</div><div class="mid"><div class="t1">${esc(p.r.name || p.s)}</div><div class="t2">${esc(p.r.rel || '')}${p.r.due ? ' · due ' + fmtD(normDate(p.r.due)) : ''}</div></div><div class="amt ${p.bal >= 0 ? 'pos' : 'neg'}">${p.cur} ${f0(Math.abs(p.bal))}<small>${pill(p.status)}</small></div></div>`).join('') || '<div class="empty">No entries</div>'}</div></div>`, 'people')}</div>
      <div>${sec('Chitty', `<div class="card" style="padding:6px 14px"><div class="list">${C.chitty.map(c => `<div class="li"><div class="av" style="background:#FEF3C7;color:#B45309">C</div><div class="mid"><div class="t1">${esc(c.r.name || c.s)}</div><div class="t2">${c.n}/${num(c.r.dur)} paid · ${c.rem ?? '–'} left · ${c.cur} ${f0(num(c.r.inst))}/month${c.next ? ' · next ' + fmtD(c.next) : ''}</div>
      <div class="t2">Paid ${f0(c.paid)} · ${c.rec > 0 ? 'Received ' + f0(c.rec) : 'To receive ' + f0(c.toRec)} · Balance to pay <b>${f0(c.bal)}</b></div><div class="bar" style="margin-top:6px"><i style="width:${num(c.r.dur) ? c.n / num(c.r.dur) * 100 : 0}%"></i></div></div><div class="amt">${pill(c.prize)}<small>${pill(c.status)}</small></div></div>`).join('') || '<div class="empty">No chitty</div>'}</div></div>`, 'chitty')}</div>
    </div>
    <div class="grid g2" style="margin-top:4px">
      <div>${sec('Monthly commitments & advances', `<div class="card" style="padding:6px 14px"><div class="list">${C.commitments.map(x => `<div class="li"><div class="av" style="background:#F3E8FF;color:#7E22CE">${x.isLoan ? '↓' : '◷'}</div><div class="mid"><div class="t1">${esc(x.r.name || x.s)}</div>
        <div class="t2">${esc(x.r.kind || '')}${x.r.leader ? ' · ' + esc(x.r.leader) : ''} · ${x.cur} ${f0(x.mon)}/month${x.next ? ' · next ' + fmtD(x.next) : ''}</div>
        <div class="t2">${x.isLoan ? `Advance ${f0(x.loan)} · repaid ${f0(x.paid)} · balance <b>${f0(x.bal || 0)}</b>${x.left ? ' · ' + x.left + ' months left' : ''}` : `Paid ${f0(x.paid)} of ${f0(x.expected)} due so far${x.due ? ' · <b class="neg">arrears ' + f0(x.due) + '</b>' : x.adv ? ' · <b class="pos">advance ' + f0(x.adv) + '</b>' : ''}${x.monthsLeft !== null && x.monthsLeft !== undefined ? ' · ' + x.monthsLeft + ' months left' : ''}`}</div></div>
        <div class="amt">${pill(x.status)}</div></div>`).join('') || '<div class="empty">Add group collections, charity shares or advances in the Register</div>'}</div></div>`, 'commitments')}</div>
      <div>${sec('Team court-fee account', `<div class="card" style="padding:6px 14px">${C.teams.map(x => `<div class="li" style="cursor:default"><div class="av" style="background:#DCFCE7;color:#15803D">🏸</div><div class="mid"><div class="t1">${esc(x.r.name || x.s)}</div>
        <div class="t2">${x.plays} play days · my share ${f0(x.share)} · paid ${f0(x.paid)} · received ${f0(x.got)}</div></div><div class="amt ${x.bal >= 0 ? 'pos' : 'neg'}">${x.cur} ${f2(Math.abs(x.bal))}<small>${pill(x.status)}</small></div></div>
        <div class="tblwrap" style="max-height:220px;margin:4px 0 10px"><table class="t"><thead><tr><th>Date</th><th class="n">Court fee</th><th class="n">My share</th><th class="n">I paid</th><th class="n">Received</th><th class="n">Balance</th></tr></thead><tbody>
        ${(() => { let b = num(x.r.obal); return x.days.map(t => { b += t.amt - (t.got || 0) - (t.share || 0); return { t, b }; }).reverse().slice(0, 30).map(({ t, b }) => `<tr data-go="add" data-arg="${esc(t.id)}" style="cursor:pointer"><td>${fmtD(t.date)}</td><td class="n">${has(t.fee) ? f2(num(t.fee)) : ''}</td><td class="n">${f2(t.share || 0)}</td><td class="n">${f2(t.amt)}</td><td class="n">${f2(t.got || 0)}</td><td class="n ${b >= 0 ? 'pos' : 'neg'}">${f2(b)}</td></tr>`).join(''); })()}</tbody></table></div>`).join('') || '<div class="empty">Add your team in Register → Teams</div>'}</div>`, 'teams')}</div>
    </div>
    ${sec('Investments', `<div class="card" style="padding:0"><div class="tblwrap" style="border:0;max-height:none"><table class="t"><thead><tr><th>Holding</th><th>Type</th><th class="n">Units</th><th class="n">Invested</th><th class="n">Value</th><th class="n">Gain</th><th class="n">Return</th><th>Status</th></tr></thead><tbody>
      ${C.crypto.map(h => `<tr><td><b>${esc(h.s)}</b> ${esc(h.r.coin || '')}</td><td>Crypto</td><td class="n">${h.units.toFixed(6)}</td><td class="n">${h.cur} ${f0(h.inv)}</td><td class="n">${h.cur} ${f0(h.value)}</td><td class="n ${h.gain >= 0 ? 'pos' : 'neg'}">${f0(h.gain)}</td><td class="n">${pct(h.ret)}</td><td></td></tr>`).join('')}
      ${C.sip.map(h => `<tr><td><b>${esc(h.s)}</b> ${esc(h.r.fund || '')}</td><td>SIP</td><td class="n">${h.units.toFixed(3)}</td><td class="n">${h.cur} ${f0(h.inv)}</td><td class="n">${h.cur} ${f0(h.value)}</td><td class="n ${h.gain >= 0 ? 'pos' : 'neg'}">${f0(h.gain)}</td><td class="n">${pct(h.ret)}</td><td>${pill(h.thism || h.r.status)}</td></tr>`).join('')}
      ${C.deposits.map(h => `<tr><td><b>${esc(h.s)}</b> ${esc(h.r.name || '')}</td><td>${esc(h.r.itype || '')}</td><td class="n">–</td><td class="n">${h.cur} ${f0(h.prin)}</td><td class="n">${h.cur} ${f0(h.value)}</td><td class="n ${h.value - h.prin >= 0 ? 'pos' : 'neg'}">${f0(h.value - h.prin)}</td><td class="n">${h.prin ? pct((h.value - h.prin) / h.prin) : '–'}</td><td>${pill(h.status)}${h.dl !== null ? ` <small>${h.dl} d</small>` : ''}</td></tr>`).join('')}
      </tbody></table></div></div>`, 'crypto')}
    ${sec('Subscriptions & memberships', `<div class="grid g3">${C.subs.map(s => `<div class="card kpi"><div class="ring" style="--p:${s.dl !== null ? Math.max(0, Math.min(100, 100 - s.dl / ((CYCLE_M[s.r.cycle] || 12) * 30.4) * 100)) : 0};--c:${s.status === 'Expired' ? '#E11D48' : s.status === 'Renew Soon' ? '#F59E0B' : '#8B5CF6'}"><i>${s.dl !== null ? s.dl + 'd' : '∞'}</i></div><div style="min-width:0"><div class="t1" style="font-weight:700">${esc(s.r.name || s.s)}</div><div class="hint" style="margin:2px 0">${esc(s.r.cycle || '')} · ${s.cur} ${f2(num(s.r.amt))}${s.next ? ' · ' + fmtD(s.next) : ''}</div>${pill(s.status)}</div></div>`).join('') || '<div class="empty">None</div>'}</div>`, 'subscriptions')}
    ${sec('Vehicles', `<div class="grid g3">${C.vehicles.map(x => `<div class="card" data-go="vehicle" data-arg="${esc(x.s)}" style="cursor:pointer"><h3>${esc(x.s)} <small>${esc((x.r.make || '') + ' ' + (x.r.model || ''))} · ${esc(x.r.plate || '')}</small></h3>
      <div class="kv"><span>Current km</span><b>${f0(x.curkm)}</b><span>Avg mileage</span><b>${x.kpl ? x.kpl.toFixed(2) + ' km/L' : '–'}</b><span>Next service</span><b>${x.nextSvc ? f0(x.nextSvc) + ' km (' + f0(x.kmto) + ' left)' : '–'}</b><span>Status</span><b>${pill(x.status)}</b></div></div>`).join('') || '<div class="empty">No vehicles</div>'}</div>`, 'vehicles')}`;
}

/* =============================================================== pages: REPORTS */
function pReports(v) {
  const y = UI.repYear, S = C.series(y);
  const years = [...new Set(C.tx.map(t => +t.date.slice(0, 4)).concat([+TODAY.slice(0, 4)]))].sort();
  const elapsed = y < +TODAY.slice(0, 4) ? 12 : y > +TODAY.slice(0, 4) ? 0 : +TODAY.slice(5, 7);
  const mi = +UI.month.slice(5) - 1;
  const row = (name, arr, opts = {}) => { const tot = arr.reduce((a, b) => a + b, 0);
    const bud = opts.budget; const cur = arr[mi];
    return `<tr${opts.cls ? ` class="${opts.cls}"` : ''}><td><b>${esc(name)}</b></td>${arr.map(x => `<td class="n">${x ? f0(x) : '<span style="color:#CBD5E1">–</span>'}</td>`).join('')}<td class="n"><b>${f0(tot)}</b></td><td class="n">${elapsed ? f0(tot / elapsed) : '–'}</td>
      ${opts.showBud ? `<td class="n">${bud ? f0(bud) : ''}</td><td>${bud ? `<div class="bar ${cur > bud ? 'over' : ''}" title="${pct(cur / bud)}"><i style="width:${Math.min(100, cur / bud * 100)}%"></i></div>` : ''}</td>` : '<td></td><td></td>'}</tr>`; };
  const expCats = [...new Set(C.cats.Expense.concat(Object.keys(S.byCat)))].filter(c => S.byCat[c] || C.budget[c]);
  const incCats = [...new Set(C.cats.Income.concat(Object.keys(S.incCat)))].filter(c => S.incCat[c]);
  const net = S.inc.map((x, i) => x - S.exp[i]);
  v.innerHTML = `<div class="toolbar"><div class="seg" id="ry">${years.map(yy => `<button data-y="${yy}" class="${yy === y ? 'on' : ''}">${yy}</button>`).join('')}</div>
     <span class="hint">Budget bars show <b>${fmtM(UI.month)}</b> (change month on the Dashboard)</span><button class="btn sm" id="rcsv" style="margin-left:auto">⬇ CSV</button></div>
    <div class="grid g4">${kpiTile('Income ' + y, money(S.inc.reduce((a, b) => a + b, 0)), '#059669', svg('add'))}${kpiTile('Expenses ' + y, money(S.exp.reduce((a, b) => a + b, 0)), '#E11D48', svg('txns'))}
      ${kpiTile('Net saved', money(net.reduce((a, b) => a + b, 0)), '#4F46E5', svg('wallet'))}${ringTile('Savings rate', S.inc.reduce((a, b) => a + b, 0) ? net.reduce((a, b) => a + b, 0) / S.inc.reduce((a, b) => a + b, 0) : NaN, '#7C3AED', 'year to date')}</div>
    <div class="grid g2" style="margin-top:16px"><div class="card"><h3>Expense categories <small>${y}</small></h3><div class="chartbox"><canvas id="rCat"></canvas></div></div>
      <div class="card"><h3>Cumulative savings <small>${y}</small></h3><div class="chartbox"><canvas id="rCum"></canvas></div></div></div>
    <div class="sec-title">Monthly summary</div>
    <div class="tblwrap"><table class="t"><thead><tr><th>Item</th>${MONTHS.map(m => `<th class="n">${m}</th>`).join('')}<th class="n">Total</th><th class="n">Avg</th><th class="n">Budget</th><th>Used</th></tr></thead><tbody>
      ${row('Total income', S.inc, { cls: '' })}${row('Total expenses', S.exp)}${row('Net savings', net)}
      <tr><td colspan="17" style="background:#ECFDF5;font-weight:800;color:#047857">INCOME</td></tr>${incCats.map(c => row(c, S.incCat[c])).join('')}
      <tr><td colspan="17" style="background:#FFF1F2;font-weight:800;color:#BE123C">EXPENSES</td></tr>${expCats.map(c => row(c, S.byCat[c] || MONTHS.map(() => 0), { showBud: true, budget: C.budget[c] })).join('')}
      <tr><td colspan="17" style="background:#EEF2FF;font-weight:800;color:#3730A3">OTHER MONEY MOVEMENTS</td></tr>${TYPES.slice(2).map(t => S.byType[t.n] ? row(t.n, S.byType[t.n]) : '').join('')}
    </tbody></table></div>`;
  $('#ry').onclick = e => { const b = e.target.closest('[data-y]'); if (b) { UI.repYear = +b.dataset.y; render(); } };
  $('#rcsv').onclick = () => downloadCSV(`summary-${y}.csv`, ['item'].concat(MONTHS), [['Income', S.inc], ['Expenses', S.exp]].concat(expCats.map(c => [c, S.byCat[c] || []])).map(([n, a]) => Object.assign({ item: n }, Object.fromEntries(MONTHS.map((m, i) => [m, a[i] || 0])))));
  const tot = {}; Object.entries(S.byCat).forEach(([k, a]) => tot[k] = a.reduce((x, y) => x + y, 0));
  const tc = topN(tot, 9);
  chart('rCat', { type: 'doughnut', data: { labels: tc.map(x => x[0]), datasets: [{ data: tc.map(x => x[1]), backgroundColor: ['#F97316', '#EF4444', '#F59E0B', '#EAB308', '#FB7185', '#D946EF', '#8B5CF6', '#6366F1', '#0EA5E9', '#94A3B8'], borderColor: '#fff', borderWidth: 3 }] },
    options: { responsive: true, maintainAspectRatio: false, cutout: '58%', plugins: { legend: legendR, tooltip: tipSAR, center: { text: f0(S.exp.reduce((a, b) => a + b, 0)), sub: 'SAR this year' } } }, plugins: [centerText] });
  let c = 0; const cum = net.map((x, i) => `${y}-${pad(i + 1)}-01` > TODAY ? null : (c += x));
  const ctx = document.getElementById('rCum')?.getContext('2d');
  if (ctx) chart('rCum', { type: 'line', data: { labels: MONTHS, datasets: [{ label: 'Cumulative savings', data: cum, borderColor: '#7C3AED', backgroundColor: grad(ctx, 'rgba(124,58,237,.3)', 'rgba(124,58,237,0)'), fill: true, tension: .4, pointRadius: 3 }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: tipSAR }, scales: { y: { grid: { color: '#F1F5F9' } }, x: { grid: { display: false } } } } });
}

/* =============================================================== pages: CARDS */
function pCards(v) {
  if (!C.cards.length) { v.innerHTML = '<div class="empty card">No credit cards yet – add them in <a data-go="register" data-arg="cards">Register → Credit Cards</a>.</div>'; return; }
  if (!C.cards.find(c => c.s === UI.card)) UI.card = C.cards[0].s;
  const c = C.cards.find(x => x.s === UI.card), y = UI.repYear, rows = c.statements(y);
  v.innerHTML = `<div class="toolbar"><div class="seg" id="csel">${C.cards.map(x => `<button data-c="${esc(x.s)}" class="${x.s === c.s ? 'on' : ''}">${esc(x.s)}</button>`).join('')}</div>
      <div class="seg" id="cy">${[y - 1, y, y + 1].map(yy => `<button data-y="${yy}" class="${yy === y ? 'on' : ''}">${yy}</button>`).join('')}</div></div>
    <div class="grid g4"><div class="tile cc"><div class="n">${esc(c.r.name || c.s)} ${c.r.last4 ? '•••• ' + esc(c.r.last4) : ''}</div><div class="b">${c.cur} ${f2(c.out)}</div><div class="s">Outstanding · limit ${f0(c.lim)}</div><div class="tag">${pill(c.status)}</div></div>
      ${kpiTile('Pay by due date', `${c.cur} ${f2(c.due)}`, '#DB2777', svg('cards'), `by ${fmtD(c.dueDate)} · statement ${f2(c.stBal)} · min ${f2(c.minDue)}`)}
      ${ringTile('Utilisation', c.util, c.util > .5 ? '#E11D48' : '#EC4899', `Available ${c.cur} ${f0(c.avail)}`)}
      ${kpiTile('Instalment balance', `${c.cur} ${f2(c.instBal)}`, '#7C3AED', svg('txns'), `not due yet · unbilled spend ${f2(c.unbilled)}`)}</div>
    ${c.plans.length ? `<div class="sec-title">Instalment plans</div><div class="tblwrap" style="max-height:none"><table class="t"><thead><tr><th>Purchase</th><th>Date</th><th class="n">Total</th><th class="n">Monthly</th><th class="n">Billed</th><th class="n">Left</th><th class="n">Balance (not due yet)</th></tr></thead><tbody>
      ${c.plans.map(q => `<tr><td><b>${esc(q.p.desc || '')}</b></td><td>${fmtD(normDate(q.p.pdate))}</td><td class="n">${f2(q.total)}</td><td class="n">${f2(q.mon)}</td><td class="n">${q.billed}/${q.n}</td><td class="n">${q.left}</td><td class="n"><b>${f2(q.bal)}</b></td></tr>`).join('')}</tbody></table></div>` : ''}
    <div class="grid g2" style="margin-top:16px"><div class="card"><h3>Charges vs payments <small>${y}</small></h3><div class="chartbox"><canvas id="cc1"></canvas></div></div>
      <div class="card"><h3>Spending categories on this card</h3><div class="chartbox"><canvas id="cc2"></canvas></div></div></div>
    <div class="sec-title">Statements ${y}</div>
    <div class="tblwrap"><table class="t"><thead><tr><th>Statement</th><th>Cycle</th><th class="n">Charges</th><th class="n">Payments</th><th class="n">Closing (total)</th><th class="n">Instalment bal.</th><th class="n">Statement due</th><th class="n">Min due</th><th>Due date</th><th class="n">Paid by due</th><th class="n">Balance after</th><th>Status</th></tr></thead><tbody>
    ${rows.map(r => r.skip ? `<tr><td>${fmtD(r.st)}</td><td colspan="11" class="hint">before opening date</td></tr>` : `<tr><td><b>${fmtD(r.st)}</b></td><td>${fmtD(r.from)} → ${fmtD(r.st)}</td><td class="n">${f2(r.charges)}</td><td class="n">${f2(r.pays)}</td><td class="n">${f2(r.closing)}</td><td class="n">${r.inst ? f2(r.inst) : '–'}</td><td class="n"><b>${f2(r.actual)}</b></td><td class="n">${f2(r.minDue)}</td><td>${fmtD(r.ddt)}</td><td class="n">${r.st > TODAY ? '' : f2(r.paidByDue)}</td><td class="n">${r.st > TODAY ? '' : f2(r.after)}</td><td>${pill(r.status)}</td></tr>`).join('')}</tbody></table></div>`;
  $('#csel').onclick = e => { const b = e.target.closest('[data-c]'); if (b) { UI.card = b.dataset.c; render(); } };
  $('#cy').onclick = e => { const b = e.target.closest('[data-y]'); if (b) { UI.repYear = +b.dataset.y; render(); } };
  const ok = rows.filter(r => !r.skip);
  chart('cc1', { type: 'bar', data: { labels: ok.map(r => MONTHS[+r.st.slice(5, 7) - 1]), datasets: [
    { label: 'Charges', data: ok.map(r => r.charges), backgroundColor: '#F472B6', borderRadius: 6 }, { label: 'Payments', data: ok.map(r => r.pays), backgroundColor: '#A5B4FC', borderRadius: 6 },
    { label: 'Closing', type: 'line', data: ok.map(r => r.closing), borderColor: '#BE185D', tension: .35, pointRadius: 3 }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: legendB, tooltip: tipSAR }, scales: { y: { grid: { color: '#F1F5F9' } }, x: { grid: { display: false } } } } });
  const cat = {}; (C.byFrom[c.s] || []).filter(t => t.date.slice(0, 4) === String(y)).forEach(t => { const k = t.cat || t.type; cat[k] = (cat[k] || 0) + t.amt; });
  const tc = topN(cat, 7);
  chart('cc2', { type: 'doughnut', data: { labels: tc.map(x => x[0]), datasets: [{ data: tc.map(x => x[1]), backgroundColor: ['#EC4899', '#F43F5E', '#F97316', '#A855F7', '#6366F1', '#0EA5E9', '#14B8A6', '#94A3B8'], borderColor: '#fff', borderWidth: 3 }] },
    options: { responsive: true, maintainAspectRatio: false, cutout: '60%', plugins: { legend: legendR, tooltip: tipSAR } } });
}

/* =============================================================== pages: VEHICLE */
function pVehicle(v) {
  if (!C.vehicles.length) { v.innerHTML = '<div class="empty card">No vehicles yet – add one in <a data-go="register" data-arg="vehicles">Register → Vehicles</a> with its base KM reading.</div>'; return; }
  if (!C.vehicles.find(x => x.s === UI.veh)) UI.veh = C.vehicles[0].s;
  const x = C.vehicles.find(q => q.s === UI.veh), r = x.r, y = +UI.month.slice(0, 4);
  const months = MONTHS.map((_, i) => `${y}-${pad(i + 1)}`);
  const mrow = months.map(m => { const f = x.fills.filter(t => t.mon === m), runs = f.filter(t => t.run > 0 && t.ltr);
    return { m, n: f.length, ltr: f.reduce((a, t) => a + (t.ltr || 0), 0), cost: f.reduce((a, t) => a + t.sar, 0), km: f.reduce((a, t) => a + (t.since || 0), 0),
      kpl: runs.length ? runs.reduce((a, t) => a + t.run, 0) / runs.reduce((a, t) => a + t.ltr, 0) : null, other: x.vt.filter(t => t.mon === m && t.cat !== 'Fuel').reduce((a, t) => a + t.sar, 0) }; });
  v.innerHTML = `<div class="toolbar"><div class="seg" id="vsel">${C.vehicles.map(q => `<button data-v="${esc(q.s)}" class="${q.s === x.s ? 'on' : ''}">${esc(q.s)}</button>`).join('')}</div>
      <span class="hint">${esc([r.make, r.model, r.variant].filter(Boolean).join(' '))} · ${esc(r.plate || '')} · ${esc(r.grade || '')} · today ${x.priceToday ? f2(x.priceToday) + '/L' : 'no price'}</span>
      <a class="btn sm pri" data-go="add" style="margin-left:auto" onclick="UI.edit=null">⛽ Add fuel</a></div>
    <div class="grid g4">${kpiTile('Current km', f0(x.curkm), '#EA580C', svg('vehicle'), `+${f0(x.kmrun)} since base`)}${kpiTile('Avg mileage', x.kpl ? x.kpl.toFixed(2) + ' km/L' : '–', '#16A34A', svg('reports'))}
      ${kpiTile('Running cost', money(x.fuel + x.other), '#4F46E5', svg('wallet'), `${x.cpk ? f2(x.cpk) + ' SAR/km' : ''} · fuel ${f0(x.fuel)}`)}
      ${ringTile('Service', x.kmto !== null && num(r.svcint) ? 1 - x.kmto / num(r.svcint) : NaN, x.kmto !== null && x.kmto <= 0 ? '#E11D48' : '#F59E0B', x.nextSvc ? `next at ${f0(x.nextSvc)} km · ${f0(x.kmto)} left` : 'set a service interval')}</div>
    <div class="grid g3" style="margin-top:16px"><div class="card"><h3>Km & mileage <small>${y}</small></h3><div class="chartbox"><canvas id="v1"></canvas></div></div>
      <div class="card"><h3>Fuel price trend</h3><div class="chartbox"><canvas id="v2"></canvas></div></div>
      <div class="card"><h3>Cost split</h3><div class="chartbox"><canvas id="v3"></canvas></div></div></div>
    <div class="grid g2" style="margin-top:16px"><div class="card"><h3>Documents</h3>${x.docs.length ? x.docs.map(d => `<div class="alert ${d.left < 0 ? 'bad' : d.left <= C.ALERT ? 'warn' : 'info'}">📄 ${d.n}<b>${fmtD(d.d)} · ${d.left} d</b></div>`).join('') : '<div class="empty">Add expiry dates in the Register</div>'}</div>
      <div class="card"><h3>Monthly status <small>${y}</small></h3><div class="tblwrap" style="max-height:300px"><table class="t"><thead><tr><th>Month</th><th class="n">Fills</th><th class="n">Litres</th><th class="n">Fuel</th><th class="n">Km</th><th class="n">km/L</th><th class="n">Other</th></tr></thead><tbody>
      ${mrow.map(q => `<tr><td>${fmtM(q.m)}</td><td class="n">${q.n || ''}</td><td class="n">${q.ltr ? q.ltr.toFixed(1) : ''}</td><td class="n">${q.cost ? f0(q.cost) : ''}</td><td class="n">${q.km ? f0(q.km) : ''}</td><td class="n">${q.kpl ? q.kpl.toFixed(2) : ''}</td><td class="n">${q.other ? f0(q.other) : ''}</td></tr>`).join('')}</tbody></table></div></div></div>
    <div class="sec-title">Fuel log</div>
    <div class="tblwrap"><table class="t"><thead><tr><th>Date</th><th>Paid from</th><th class="n">Odometer</th><th class="n">Price/L</th><th class="n">Amount</th><th class="n">Litres</th><th class="n">Km since prev</th><th class="n">Km run</th><th class="n">km/L</th><th class="n">Cost/km</th><th class="n">Days</th></tr></thead><tbody>
      ${x.fills.slice().reverse().map(t => `<tr data-go="add" data-arg="${esc(t.id)}" style="cursor:pointer"><td>${fmtD(t.date)}</td><td>${esc(t.from)}</td><td class="n">${f0(t.odo)}</td><td class="n">${t.fprice ? f2(t.fprice) : '⚠️'}</td><td class="n">${f2(t.amt)}</td><td class="n">${t.ltr ? f2(t.ltr) : ''}</td><td class="n">${t.since !== null ? f0(t.since) : ''}</td><td class="n">${t.run !== null ? f0(t.run) : '<span class="hint">next fill</span>'}</td><td class="n"><b>${t.kpl ? t.kpl.toFixed(2) : ''}</b></td><td class="n">${t.cpk ? t.cpk.toFixed(3) : ''}</td><td class="n">${t.ndays ?? ''}</td></tr>`).join('') || '<tr><td colspan="11" class="empty">No fuel entries yet</td></tr>'}</tbody></table></div>
    <div class="sec-title">Service, repairs & other costs</div>
    <div class="card" style="padding:6px 14px"><div class="list">${x.vt.filter(t => t.cat !== 'Fuel').slice().reverse().map(txRow).join('') || '<div class="empty">No entries</div>'}</div></div>`;
  $('#vsel').onclick = e => { const b = e.target.closest('[data-v]'); if (b) { UI.veh = b.dataset.v; render(); } };
  chart('v1', { type: 'bar', data: { labels: MONTHS, datasets: [{ label: 'Km', data: mrow.map(q => q.km), backgroundColor: '#FDBA74', borderRadius: 6, yAxisID: 'y' },
    { label: 'km/L', type: 'line', data: mrow.map(q => q.kpl), borderColor: '#16A34A', backgroundColor: '#16A34A', tension: .3, spanGaps: true, yAxisID: 'y2' }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: legendB }, scales: { y: { grid: { color: '#F1F5F9' } }, y2: { position: 'right', grid: { display: false } }, x: { grid: { display: false } } } } });
  const fpx = x.fills.slice(-20);
  chart('v2', { type: 'line', data: { labels: fpx.map(t => fmtD(t.date)), datasets: [{ label: 'Price/L', data: fpx.map(t => t.fprice), borderColor: '#CA8A04', backgroundColor: 'rgba(234,179,8,.15)', fill: true, stepped: true, pointRadius: 2 }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { ticks: { maxTicksLimit: 6 }, grid: { display: false } }, y: { grid: { color: '#F1F5F9' } } } } });
  const split = {}; x.vt.forEach(t => { const k = (t.cat || 'Other').replace('Vehicle – ', ''); split[k] = (split[k] || 0) + t.sar; });
  const sp = topN(split, 6);
  chart('v3', { type: 'doughnut', data: { labels: sp.map(q => q[0]), datasets: [{ data: sp.map(q => q[1]), backgroundColor: ['#F59E0B', '#6366F1', '#EF4444', '#14B8A6', '#A855F7', '#0EA5E9', '#94A3B8'], borderColor: '#fff', borderWidth: 3 }] },
    options: { responsive: true, maintainAspectRatio: false, cutout: '62%', plugins: { legend: legendB, tooltip: tipSAR, center: { text: f0(x.fuel + x.other), sub: 'SAR total' } } }, plugins: [centerText] });
}

/* =============================================================== pages: REGISTER (editor) */
const CALC = {
  accounts: [['Balance', r => { const a = C.accounts.find(x => x.s === r.short); return a ? `${a.cur} ${f2(a.bal)}` : ''; }], ['Status', r => pill(C.accounts.find(x => x.s === r.short)?.status)]],
  cards: [['Outstanding', r => { const c = C.cards.find(x => x.s === String(r.short || '').trim()); return c ? f2(c.out) : ''; }], ['Instalment bal.', r => { const c = C.cards.find(x => x.s === String(r.short || '').trim()); return c && c.instBal ? f2(c.instBal) : ''; }], ['Pay by due', r => { const c = C.cards.find(x => x.s === String(r.short || '').trim()); return c ? `${f2(c.due)} · ${fmtD(c.dueDate)}` : ''; }], ['Status', r => pill(C.cards.find(x => x.s === r.short)?.status)]],
  vehicles: [['Current km', r => f0(C.vehicles.find(x => x.s === r.short)?.curkm)], ['km/L', r => C.vehicles.find(x => x.s === r.short)?.kpl?.toFixed(2) || ''], ['Status', r => pill(C.vehicles.find(x => x.s === r.short)?.status)]],
  cash: [['Cash now', r => { const a = C.accounts.find(x => x.s === String(r.short || '').trim()); return a ? `${a.cur} ${f2(a.bal)}` : ''; }], ['In / Out', r => { const a = C.accounts.find(x => x.s === String(r.short || '').trim()); return a ? `${f0(a.inn)} / ${f0(a.out)}` : ''; }]],
  commitments: [['Paid', r => { const x = C.commitments.find(q => q.s === String(r.short || '').trim()); return x ? f0(x.paid) : ''; }],
    ['Balance', r => { const x = C.commitments.find(q => q.s === String(r.short || '').trim()); return !x ? '' : x.isLoan ? 'to repay ' + f0(x.bal || 0) : x.due ? 'arrears ' + f0(x.due) : x.adv ? 'advance ' + f0(x.adv) : '0'; }],
    ['Next due', r => fmtD(C.commitments.find(q => q.s === String(r.short || '').trim())?.next)], ['Status', r => pill(C.commitments.find(q => q.s === String(r.short || '').trim())?.status)]],
  teams: [['Share / Paid / Got', r => { const x = C.teams.find(q => q.s === String(r.short || '').trim()); return x ? `${f0(x.share)} / ${f0(x.paid)} / ${f0(x.got)}` : ''; }], ['Balance', r => { const x = C.teams.find(q => q.s === String(r.short || '').trim()); return x ? f2(x.bal) : ''; }], ['Status', r => pill(C.teams.find(q => q.s === String(r.short || '').trim())?.status)]],
  cardplans: [['Billed', r => { const c = C.cards.find(x => x.s === String(r.card || '').trim()); const q = c && c.plans.find(p => p.p.desc === r.desc && p.p.pdate === r.pdate); return q ? `${q.billed}/${q.n}` : ''; }], ['Balance', r => { const c = C.cards.find(x => x.s === String(r.card || '').trim()); const q = c && c.plans.find(p => p.p.desc === r.desc && p.p.pdate === r.pdate); return q ? f2(q.bal) : ''; }]],
  chitty: [['Paid inst.', r => { const c = C.chitty.find(x => x.s === String(r.short || '').trim()); return c ? `${c.n}/${c.dur || '?'}` : ''; }], ['Balance inst.', r => C.chitty.find(x => x.s === String(r.short || '').trim())?.rem ?? ''],
    ['Total paid', r => f0(C.chitty.find(x => x.s === String(r.short || '').trim())?.paid)], ['Received', r => f0(C.chitty.find(x => x.s === String(r.short || '').trim())?.rec)],
    ['To pay', r => f0(C.chitty.find(x => x.s === String(r.short || '').trim())?.bal)], ['To receive', r => f0(C.chitty.find(x => x.s === String(r.short || '').trim())?.toRec)], ['Next due', r => fmtD(C.chitty.find(x => x.s === r.short)?.next)], ['Status', r => pill(C.chitty.find(x => x.s === r.short)?.status)]],
  crypto: [['Units', r => C.crypto.find(x => x.s === r.short)?.units.toFixed(6) || ''], ['Value', r => f0(C.crypto.find(x => x.s === r.short)?.value)], ['Gain', r => f0(C.crypto.find(x => x.s === r.short)?.gain)]],
  sip: [['Units', r => C.sip.find(x => x.s === r.short)?.units.toFixed(3) || ''], ['Value', r => f0(C.sip.find(x => x.s === r.short)?.value)], ['This month', r => pill(C.sip.find(x => x.s === r.short)?.thism)]],
  deposits: [['Value', r => f0(C.deposits.find(x => x.s === r.short)?.value)], ['Status', r => pill(C.deposits.find(x => x.s === r.short)?.status)]],
  people: [['Balance', r => { const p = C.people.find(x => x.s === r.short); return p ? `${p.cur} ${f0(p.bal)}` : ''; }], ['Status', r => pill(C.people.find(x => x.s === r.short)?.status)]],
  subscriptions: [['Next due', r => fmtD(C.subs.find(x => x.s === r.short)?.next)], ['Status', r => pill(C.subs.find(x => x.s === r.short)?.status)]]
};
function pRegister(v) {
  const tab = UI.regTab, def = REG[tab];
  const rows = clone(DATA[tab]); if (!rows.length) rows.push({});
  v.innerHTML = `<div class="tabs" id="rtabs">${Object.keys(REG).map(k => `<button data-k="${k}" class="${k === tab ? 'on' : ''}">${REG[k].label}</button>`).join('')}</div>
    <div class="hint">Edit cells directly, then press <b>Save</b>. ${def.g ? 'The <b>Short Name</b> is what you pick in Transactions – keep it short and unique (e.g. ALR, SBI-NRE).' : ''} Grey columns are calculated.${tab === 'pricelog' ? ' Enter month-end prices / NAVs for crypto & SIP holdings.' : tab === 'chitty' || tab === 'commitments' ? ' * = position on the day you start using the app; later payments come from Transactions.' : tab === 'cardplans' ? ' Record the full purchase on the card in Transactions, then add the plan here – only the billed instalments count as due.' : tab === 'teams' ? ' Daily court fees are entered in Transactions (type Team / Court Fee).' : ''}</div>
    <div class="tblwrap" id="rgrid"></div>
    <div class="actions" style="max-width:640px"><button class="btn" id="radd">＋ Add row</button><button class="btn pri" id="rsave">Save ${esc(def.label)}</button></div>`;
  const calc = CALC[tab] || [];
  const draw = () => {
    $('#rgrid').innerHTML = `<table class="t"><thead><tr><th>#</th>${def.f.map(f => `<th>${esc(f.l)}</th>`).join('')}${calc.map(c => `<th class="calc">${c[0]}</th>`).join('')}<th></th></tr></thead><tbody>
      ${rows.map((r, i) => `<tr data-i="${i}"><td class="hint">${i + 1}</td>${def.f.map(f => `<td>${cellInput(f, r[f.k])}</td>`).join('')}${calc.map(c => `<td class="calc">${c[1](r) || ''}</td>`).join('')}<td><button class="btn sm danger" data-del="${i}">✕</button></td></tr>`).join('')}</tbody></table>`;
  };
  const cellInput = (f, val) => {
    const v_ = esc(f.t === 'date' ? normDate(val) : (val ?? ''));
    if (f.t === 'ent') { const opts = DATA[GROUPS.find(g => g[1] === f.o)[0]].map(x => String(x.short || '').trim()).filter(Boolean); return `<select data-k="${f.k}"><option value=""></option>${opts.map(o => `<option ${o === String(val ?? '').trim() ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`; }
    if (f.t === 'cat') return `<select data-k="${f.k}"><option value=""></option>${C.cats.Expense.map(o => `<option ${o === val ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
    if (f.t === 'sel') return `<select data-k="${f.k}"><option value=""></option>${OPT[f.o].map(o => `<option ${o === val ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
    return `<input data-k="${f.k}" class="${f.w || ''}" type="${f.t === 'date' ? 'date' : f.t === 'num' ? 'number' : 'text'}" ${f.t === 'num' ? 'step="any" inputmode="decimal"' : ''} value="${v_}">`;
  };
  draw();
  $('#rgrid').addEventListener('input', e => { const el = e.target; const tr = el.closest('tr'); if (!tr || !el.dataset.k) return; rows[+tr.dataset.i][el.dataset.k] = el.value; });
  $('#rgrid').addEventListener('click', e => { const b = e.target.closest('[data-del]'); if (!b) return; if (confirm('Remove this row?')) { rows.splice(+b.dataset.del, 1); draw(); } });
  $('#radd').onclick = () => { rows.push({}); draw(); const last = $$('#rgrid tbody tr').pop(); last?.querySelector('input,select')?.focus(); };
  $('#rtabs').onclick = e => { const b = e.target.closest('[data-k]'); if (b) { UI.regTab = b.dataset.k; render(); } };
  $('#rsave').onclick = () => {
    const clean = rows.map(r => Object.fromEntries(def.f.map(f => [f.k, typeof r[f.k] === 'string' ? r[f.k].trim() : (r[f.k] ?? '')]).filter(([, x]) => has(x)))).filter(r => Object.keys(r).length);
    if (def.g) { const s = clean.map(r => r.short).filter(Boolean); const d = s.find((x, i) => s.indexOf(x) !== i); if (d) return toast(`Short name “${d}” is used twice`); if (clean.some(r => !r.short)) return toast('Every row needs a Short Name'); }
    DATA[tab] = clean; queue({ action: 'saveTab', tab, rows: clean }); toast(`✓ ${def.label} saved`); render();
  };
}

/* =============================================================== pages: MORE / SETTINGS */
function pMore(v) {
  const items = [['reports', 'Reports', 'Monthly summary, budgets, CSV'], ['cards', 'Card Statements', 'Dues, statements, utilisation'], ['vehicle', 'Vehicle & Fuel', 'Fuel log, mileage, service'],
    ['register', 'Register', 'Accounts, cards, vehicles, chitty, SIP…'], ['settings', 'Settings & Sync', 'Google Sheet connection, import, backup']];
  v.innerHTML = `<div class="card" style="padding:6px 14px"><div class="list">${items.map(([p, t, s]) => `<div class="li" data-go="${p}"><div class="av" style="background:#EEF2FF;color:#4F46E5">${svg(p)}</div><div class="mid"><div class="t1">${t}</div><div class="t2">${s}</div></div><div>›</div></div>`).join('')}</div></div>`;
}
let deferredInstall = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; });
function pSettings(v) {
  v.innerHTML = `<div class="grid g2">
    <div class="card"><h3>Google Sheet connection ${CFG.mode === 'live' ? '<span class="pill s-good">Connected</span>' : '<span class="pill s-info">Demo mode</span>'}</h3>
      <label class="f">Apps Script Web-app URL</label><input class="in" id="sUrl" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(CFG.url)}">
      <label class="f">API key (from setup)</label><input class="in" id="sKey" value="${esc(CFG.key)}" placeholder="20-character key">
      <div class="actions"><button class="btn" id="sTest">Check connection</button><button class="btn pri" id="sConn">${CFG.mode === 'live' ? 'Save & re-sync' : 'Connect & load my data'}</button></div>
      <div class="hint" style="margin-top:12px">Status: ${CFG.mode === 'live' ? `last sync ${META.lastSync ? new Date(META.lastSync).toLocaleString() : 'never'} · ${QUEUE.length} change(s) waiting${META.lastErr ? ' · <span class="neg">' + esc(META.lastErr) + '</span>' : ''}` : 'using sample data on this device only'}</div>
      <div id="sDiag" style="margin-top:12px"></div>
      ${CFG.mode === 'live' ? '<div class="actions"><button class="btn" id="sSync">Sync now</button><button class="btn danger" id="sDemo">Disconnect</button></div>' : ''}
    </div>
    <div class="card"><h3>Install on this device</h3>
      <p class="hint">Add “My Finance” to your home screen / desktop – it opens full-screen with your photo as the icon and works offline.</p>
      <ul class="hint" style="padding-left:18px"><li><b>Android / Chrome / Edge:</b> menu ⋮ → <i>Install app</i> (or the button below)</li><li><b>iPhone (Safari):</b> Share → <i>Add to Home Screen</i></li><li><b>Windows / Mac Chrome:</b> install icon in the address bar</li></ul>
      <div style="display:flex;align-items:center;gap:12px;margin:10px 0"><img src="icon-192.png?v=3" alt="" style="width:64px;height:64px;border-radius:16px;box-shadow:var(--shadow)" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'alert bad',textContent:'❌ Icon files not found on GitHub – upload icon-192.png, icon-512.png, maskable-512.png, apple-touch-icon.png and avatar.jpg to the top level of the repo.'}))"><span class="hint" style="margin:0">This is your app icon. If you installed the app before the icon files were in place, remove it and install again.</span></div>
      <button class="btn pri" id="sInst">⬇ Install app</button></div>
    <div class="card"><h3>Move data</h3>
      <p class="hint">Import the Excel workbook (Personal Finance Manager v2) – Register, Transactions, Settings and month-end prices are read automatically.</p>
      <input type="file" id="sXlsx" accept=".xlsx,.xlsm" class="in">
      <div class="actions"><button class="btn" id="sUp" ${CFG.mode === 'live' ? '' : 'disabled'}>Upload this device's data to the Sheet</button></div>
      <div class="actions"><button class="btn" id="sBak">⬇ Backup (JSON)</button><label class="btn" style="cursor:pointer">⬆ Restore<input type="file" id="sRes" accept=".json" hidden></label></div></div>
    <div class="card"><h3>Preferences</h3>
      <div class="kv"><span>INR per SAR</span><b>${C.FX}</b><span>Alert window</span><b>${C.ALERT} days</b><span>Short alert</span><b>${C.SOON} days</b></div>
      <div class="actions"><button class="btn" data-go="register" data-arg="settings">Edit settings</button><button class="btn" data-go="register" data-arg="categories">Categories & budgets</button></div>
      <div class="actions"><button class="btn danger" id="sClear">Clear this device's cache</button></div></div>
  </div>`;
  const read = () => ({ url: cleanUrl($('#sUrl').value), key: $('#sKey').value.trim() });
  $('#sTest').onclick = async () => { const o = read(); const keep = { ...CFG }; Object.assign(CFG, o); await diagnose($('#sDiag')); Object.assign(CFG, keep); };
  $('#sConn').onclick = async () => {
    const o = read(); o.url = cleanUrl(o.url); const bad = urlProblem(o.url); if (bad) return toast(bad, 6000); if (!o.key) return toast('Enter the API key');
    const wasDemo = CFG.mode !== 'live';
    CFG = { ...o, mode: 'live' }; LS.set('pfm_cfg', CFG);
    if (wasDemo) { DATA = EMPTY(); QUEUE = []; META = { lastSync: null }; save(); compute(); }
    await syncNow(true); render();
  };
  if ($('#sSync')) $('#sSync').onclick = () => syncNow(true);
  if ($('#sDemo')) $('#sDemo').onclick = () => { if (QUEUE.length && !confirm(`${QUEUE.length} change(s) not synced yet will be lost. Disconnect?`)) return; CFG = { mode: 'demo', url: CFG.url, key: CFG.key }; LS.set('pfm_cfg', CFG); DATA = clone(window.DEMO_DATA); QUEUE = []; save(); compute(); render(); };
  $('#sInst').onclick = async () => { if (deferredInstall) { deferredInstall.prompt(); deferredInstall = null; } else toast('Use your browser menu → Install / Add to Home Screen'); };
  $('#sUp').onclick = () => { if (!confirm('Replace ALL data in the Google Sheet with the data on this device?')) return; queue({ action: 'importAll', data: DATA }); syncNow(true); };
  $('#sBak').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(DATA, null, 1)], { type: 'application/json' })); a.download = `my-finance-backup-${TODAY}.json`; a.click(); };
  $('#sRes').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { const d = JSON.parse(await f.text()); if (!d.transactions) throw 0; if (!confirm('Restore this backup on this device' + (CFG.mode === 'live' ? ' and upload it to the Sheet' : '') + '?')) return; DATA = d; TABS.forEach(t => DATA[t] = DATA[t] || []); queue({ action: 'importAll', data: DATA }); render(); toast('✓ Restored'); } catch (x) { toast('Not a valid backup file'); } };
  $('#sClear').onclick = () => { if (!confirm('Clear cached data on this device? (Your Google Sheet is not touched.)')) return; ['pfm_data', 'pfm_queue', 'pfm_meta'].forEach(k => localStorage.removeItem(k)); location.reload(); };
  $('#sXlsx').onchange = e => importExcel(e.target.files[0]);
}

/* =============================================================== Excel import */
function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); }); }
async function importExcel(file) {
  if (!file) return;
  try {
    if (!window.XLSX) await loadScript('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js');
    const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true });
    const aoa = n => wb.Sheets[n] ? XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: null }) : [];
    const cv = x => x instanceof Date ? isoOf(x) : (typeof x === 'number' ? +x.toFixed(6) : x);
    const out = EMPTY(); out.categories = []; out.settings = [];
    const order = ['accounts', 'cards', 'vehicles', 'fuelprices', 'chitty', 'crypto', 'sip', 'deposits', 'people', 'subscriptions', 'sources'];
    const R = aoa('Register'); let si = 0;
    for (let r = 0; r < R.length && si < order.length; r++) {
      const h = R[r] && R[r][1];
      if (h === 'Short Name ★' || h === 'Fuel Grade') {
        const tab = order[si++], ks = REG[tab].f.map(f => f.k); let rr = r + 1;
        while (R[rr] && has(R[rr][1])) { const o = {}; ks.forEach((k, i) => { const x = R[rr][1 + i]; if (has(x)) o[k] = cv(x); }); out[tab].push(o); rr++; }
        r = rr;
      }
    }
    const TX = aoa('Transactions'); const tk = ['date', 'type', 'cat', 'desc', 'from', 'to', 'amt', null, 'odo', 'units', 'ppl', 'recv', 'notes'];
    for (let r = 7; r < TX.length; r++) { const row = TX[r]; if (!row || !has(row[1])) continue; const o = { id: uid() + r }; tk.forEach((k, i) => { if (k && has(row[1 + i])) o[k] = cv(row[1 + i]); }); out.transactions.push(o); }
    const ST = aoa('Settings');
    if (ST.length > 8) { [['FX', 5], ['AlertDays', 6], ['SoonDays', 7], ['SvcWarn', 8]].forEach(([k, r]) => out.settings.push({ key: k, value: ST[r]?.[3] ?? '' })); out.settings.push({ key: 'Owner', value: 'Yousef Ali' });
      for (let r = 13; r < Math.min(ST.length, 53); r++) { if (has(ST[r]?.[1])) out.categories.push({ type: 'Income', name: ST[r][1] }); }
      for (let r = 13; r < Math.min(ST.length, 53); r++) { if (has(ST[r]?.[2])) out.categories.push({ type: 'Expense', name: ST[r][2], budget: ST[r][3] ?? 0 }); } }
    if (!out.categories.length) out.categories = clone(window.DEMO_DATA.categories);
    if (!out.settings.length) out.settings = EMPTY().settings;
    const IT = aoa('Investment Tracker');
    if (IT.length > 27) for (let r = 7; r < 27; r++) { const s = IT[r]?.[1]; if (!has(s)) continue; for (let c = 4; c < 16; c++) { const hd = IT[6]?.[c], v = IT[r][c]; if (has(v) && hd instanceof Date) out.pricelog.push({ month: isoOf(hd).slice(0, 7), short: s, price: v }); } }
    const n = order.reduce((a, t) => a + out[t].length, 0);
    if (!confirm(`Found ${n} register rows and ${out.transactions.length} transactions.\nReplace the data ${CFG.mode === 'live' ? 'in your Google Sheet' : 'on this device'} with it?`)) return;
    DATA = out; queue({ action: 'importAll', data: DATA }); toast('✓ Imported'); go('home');
  } catch (e) { console.error(e); toast('Could not read that workbook: ' + (e.message || e), 4000); }
}

/* =============================================================== boot */
function boot() {
  if (window.Chart) { Chart.defaults.font.family = getComputedStyle(document.body).fontFamily; Chart.defaults.color = '#475569'; Chart.defaults.plugins.tooltip.cornerRadius = 10; Chart.defaults.plugins.tooltip.padding = 10; }
  buildNav();
  $('#month').value = UI.month;
  $('#month').onchange = e => { if (e.target.value) { UI.month = e.target.value; render(); } };
  $('#syncBtn').onclick = () => syncNow(true);
  $('#fab').onclick = () => go('add');
  const h = location.hash.slice(1); if (PAGES[h]) UI.page = h;
  compute(); render();
  window.addEventListener('hashchange', () => { const p = location.hash.slice(1); if (PAGES[p] && p !== UI.page) { UI.page = p; render(); } });
  window.addEventListener('online', () => syncNow());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); });
  setInterval(() => { if (!document.hidden) syncNow(); }, 5 * 60 * 1000);
  if (CFG.mode === 'live') syncNow();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
}
document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', boot) : boot();
