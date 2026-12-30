import * as F from "./vendor/firebase.js";

/* =====================================================================
   학급 퍼포먼스 대회 · 영상대회 심사 앱
   - 주소: #            대회 선택
           #perf        퍼포먼스 대회 첫 화면  (#video 는 영상대회)
           #perf/judge  심사위원  (#perf/judge/<id>/<PIN> = QR 자동 로그인)
           #perf/admin  관리자   (학생 제출은 구글폼 → 응답 시트를 관리자가 불러옴)
           #perf/present 발표 화면   #perf/print QR 인쇄물(관리자)
   - 보안은 Firebase 보안 규칙(database.rules.json)이 지킨다. 이 파일의
     검사는 화면 안내용일 뿐이며, 규칙이 허락하지 않는 쓰기는 모두 거부된다.
   ===================================================================== */

const G = window.APP_CONFIG;
const ROLES = ["judge", "admin", "present", "print"];
const $app = document.getElementById("app");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function toast(msg, ms = 2200) { const t = document.getElementById("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), ms); }

/* ---------------- 주소 해석 ---------------- */
function parseHash() {
  let p = location.hash.slice(1).split("/").filter(Boolean).map(x => { try { return decodeURIComponent(x); } catch { return ""; } });
  if (ROLES.includes(p[0])) { p = ["perf", ...p]; history.replaceState(null, "", "#" + p.join("/")); } // 예전 주소 호환
  return { contest: G.contests[p[0]] ? p[0] : null, view: p[1] || "", args: p.slice(2) };
}
const H0 = parseHash();
const CONTEST = H0.contest;
window.addEventListener("hashchange", () => {
  const h = parseHash();
  if (h.contest !== CONTEST) return location.reload(); // 대회를 바꾸면 깨끗하게 다시 시작
  ui.cid = null; ui.draft = null; ui.msg = "";
  if (h.view === "judge" && h.args.length >= 2) qrLogin(h.args[0], h.args[1]);
  render(true);
});

/* ---------------- 대회 선택 화면 (Firebase 불필요) ---------------- */
if (!CONTEST) {
  document.title = G.schoolTitle + " 심사";
  $app.innerHTML = `<header class="top" style="background:#1d1f24"><div class="in"><div class="grow"><h1>${esc(G.schoolTitle)} 심사</h1><div class="s">대회를 선택하세요</div></div></div></header>
  <div class="wrap">${Object.entries(G.contests).map(([id, c]) => `
    <a href="#${id}" class="pick" style="--c:${esc(c.color)};--cs:${esc(c.colorSoft)}">
      <span class="pk">${esc(c.short)}</span><b>${esc(c.title)}</b><span class="muted">${esc(c.subtitle)}</span></a>`).join("")}
    <div id="installBox"></div>
  </div>`;
  installBox();
  window.addEventListener("installready", installBox);
  document.addEventListener("click", async e => {
    if (e.target.closest("#installBtn")) {
      const p = window.__installPrompt;
      if (p) { p.prompt(); try { await p.userChoice; } catch { } window.__installPrompt = null; return installBox(); }
      return installBox(true);
    }
  });
  throw new Error("contest picker"); // 이 아래는 대회 화면용
}
// 첫 화면 '앱으로 설치하기': 이미 앱으로 열었으면 숨기고, 바로 설치가 안 되는 브라우저는 방법을 보여 준다
function installBox(help) {
  const box = document.getElementById("installBox"); if (!box) return;
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  if (standalone) { box.innerHTML = ""; return; }
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua), inApp = /KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line\//i.test(ua);
  const how = ios ? "Safari 아래쪽 <b>공유 버튼(□↑)</b> → <b>홈 화면에 추가</b>를 누르세요."
    : inApp ? "지금은 다른 앱 안의 브라우저라 설치할 수 없어요. 오른쪽 위 메뉴에서 <b>다른 브라우저로 열기</b>를 누른 뒤 다시 시도하세요."
    : "브라우저 메뉴(<b>⋮</b> 또는 <b>≡</b>)에서 <b>홈 화면에 추가</b> 또는 <b>앱 설치</b>를 누르세요.";
  box.innerHTML = `<button id="installBtn" class="install">📲 앱으로 설치하기</button>
    <div class="muted" style="margin-top:6px;text-align:center">홈 화면에 아이콘이 생겨 주소창 없이 바로 열려요</div>
    ${help && !window.__installPrompt ? `<div class="install-help">${how}</div>` : ""}`;
}

const CFG = G.contests[CONTEST];
// 심사항목: 관리자가 정한 pub/crit 를 쓰고, 없으면 config.js 기본값
let CRIT = CFG.criteria, MAXSUM = 0, TIE = CFG.tieBreak;
function syncCrit() {
  const pc = (S.pub || {}).crit;
  const list = pc && pc.list ? Object.entries(pc.list).sort(([a], [b]) => a.localeCompare(b)).map(([id, k]) => ({ id, ...k, desc: k.desc || "" })) : null;
  CRIT = list && list.length ? list : CFG.criteria;
  MAXSUM = CRIT.reduce((a, c) => a + (+c.max || 0), 0);
  TIE = (pc && pc.tie && CRIT.some(k => k.id === pc.tie)) ? pc.tie : CRIT.some(k => k.id === CFG.tieBreak) ? CFG.tieBreak : CRIT[0].id;
}
const tot = sc => CRIT.reduce((a, k) => a + (+(sc && sc.s || {})[k.id] || 0), 0); // 합계는 항상 현재 심사항목으로 다시 계산
document.title = CFG.title + " 심사";
document.documentElement.style.setProperty("--red", CFG.color);
document.documentElement.style.setProperty("--red-d", CFG.colorDark);
document.documentElement.style.setProperty("--soft", CFG.colorSoft);

/* ---------------- Firebase ---------------- */
const fbApp = F.initializeApp(G.firebase);
const auth = F.getAuth(fbApp);
const db = F.getDatabase(fbApp);
if (G.emulator) { F.connectAuthEmulator(auth, G.emulator.auth, { disableWarnings: true }); F.connectDatabaseEmulator(db, G.emulator.host, G.emulator.db); }
const R = p => F.ref(db, `${CONTEST}/${p}`);
const W = (p, v) => F.set(R(p), v);
const U = obj => F.update(F.ref(db, CONTEST), obj);
const LS = k => `${CONTEST}-${k}`;

let uid = null, fatal = "", online = true, loaded = false;
// 규칙이 읽기를 허락해야만 true 가 된다. 한 기기가 둘 다일 수 있음(예: 부장 = 관리자 + 심사위원)
let isAdmin = false, isJudge = false, checkingA = false, checkingJ = false;
let myJid = null;
let S = { pub: {}, scores: {}, my: {}, keys: {}, binds: {}, sheetUrl: "", formUrl: "" }; // scores=관리자용 전체, my=심사위원 본인 것
let ui = { cid: null, draft: null, tab: "live", openRow: null, lastCurrent: undefined, msg: "", busy: false, sheet: { rows: [], unmatched: [], at: 0 } };

const unsubs = {};
function listen(key, path, onData, onErr) {
  unsubs[key]?.();
  unsubs[key] = F.onValue(R(path), snap => { onData(snap.val()); render(); },
    err => { delete unsubs[key]; onErr && onErr(err); render(); });
}
function unlisten(...keys) { keys.forEach(k => { unsubs[k]?.(); delete unsubs[k]; }); }

const pub = () => S.pub || {};
const classes = () => Object.entries(pub().classes || {}).map(([id, c]) => ({ id, ...c })).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
const judges = () => Object.entries(pub().judges || {}).map(([id, j]) => ({ id, ...j })).sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || String(a.name).localeCompare(b.name, "ko"));
const live = () => pub().live || {};
const cls = cid => (pub().classes || {})[cid];
const jdg = jid => (pub().judges || {})[jid];
const clsName = cid => cls(cid)?.name || cid;
// 시간 초과 감점: 관리자가 학급마다 초과한 분을 넣으면 1분당 PER_MIN점을 최종 점수에서 뺀다
const PER_MIN = CFG.overtimePerMin ?? 1;
const overMin = cid => Math.max(0, +((pub().penalty || {})[cid]) || 0);
const scoreOf = (cid, jid) => S.scores?.[jid]?.[cid] || null;   // 관리자 화면용
const myScore = cid => S.my?.[cid] || null;                        // 심사위원 화면용
const isHead = () => !!(isJudge && myJid && jdg(myJid)?.head);       // 합계 보기 권한(부장)
// 전체 점수를 볼 수 있는 심사위원: 부장이거나, 관리자가 채점을 마감한 뒤의 모든 심사위원
const canSeeAll = jid => !!(jdg(jid)?.head || live().locked);
const canRank = () => !!(isJudge && myJid && canSeeAll(myJid));

/* ---------------- PIN(카드 코드) ---------------- */
const ALPH = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 헷갈리는 0·O·1·I 제외, 32자
const genKey = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => ALPH[b % 32]).join("");
const normKey = s => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const fmtKey = k => k ? `${k.slice(0, 4)}-${k.slice(4)}` : "";

/* ---------------- 시작 ---------------- */
F.onValue(F.ref(db, ".info/connected"), s => { online = !!s.val(); render(); });
try {
  const cred = await F.signInAnonymously(auth);
  uid = cred.user.uid;
} catch (e) {
  fatal = "Firebase 익명 로그인에 실패했습니다. Firebase 콘솔 → Authentication → 로그인 방법에서 '익명'을 사용 설정해 주세요. (" + (e.code || e.message) + ")";
}
if (uid) {
  listen("pub", "pub", v => { S.pub = v || {}; loaded = true; syncCrit(); checkChime(); checkNotice(); if (isJudge && myJid && canSeeAll(myJid) !== !!unsubs.headscores) startHead(myJid); }, e => { fatal = "데이터를 읽을 수 없습니다. 보안 규칙이 게시되었는지 확인해 주세요. (" + e.message + ")"; });
  if (localStorage.getItem(LS("admin"))) startAdmin();
  if (localStorage.getItem(LS("judge"))) startJudge(localStorage.getItem(LS("judge")));
  if (H0.view === "judge" && H0.args.length >= 2) qrLogin(H0.args[0], H0.args[1]);
}
render();
// 실시간 연결은 권한이 바뀌어도 바로 끊기지 않으므로 40초마다 다시 확인한다
// (PIN 재발급·관리자 코드 변경·휴대폰 연결 해제가 다른 기기 화면에도 곧 반영되도록)
setInterval(() => {
  if (isJudge && myJid && !ui.draft) startJudge(myJid, true);
  if (isAdmin && !document.activeElement?.matches?.("input,textarea,select")) startAdmin(true);
}, G.recheckMs || 40000);

/* ---------------- 역할 시작/종료 ---------------- */
function judgeLost() {
  ui.msg = "심사위원 로그인이 해제되었습니다. 다른 휴대폰이나 브라우저에서 같은 카드로 들어갔거나 새 PIN이 나왔을 수 있어요. 이 휴대폰에서 쓰려면 카드를 다시 찍어 주세요.";
  unlisten("myscores", "headscores"); ui.headView = false; isJudge = false; myJid = null; checkingJ = false; S.my = {}; ui.myKey = null; localStorage.removeItem(LS("judge"));
}
function startJudge(jid, quiet) {
  if (!quiet) checkingJ = true;
  F.get(R(`sessions/${uid}/judge/key`)).then(s => { ui.myKey = s.val(); judgeCheckByAdminData(); }).catch(() => {});
  listen("myscores", `scores/${jid}`, v => { S.my = v || {}; isJudge = true; myJid = jid; checkingJ = false; judgeCheckByAdminData(); },
    judgeLost); // 규칙이 거부: PIN이 바뀌었거나 다른 휴대폰에 연결됨
  startHead(jid);
}
// 부장(합계 보기 권한)과, 채점 마감 뒤의 모든 심사위원은 전체 점수를 읽을 수 있다. 권한이 없으면 서버가 거부하고 조용히 끝난다
function startHead(jid) {
  if (!canSeeAll(jid)) { if (unsubs.headscores) { unlisten("headscores"); if (!isAdmin) S.scores = {}; } ui.headView = false; return; }
  listen("headscores", "scores", v => { S.scores = v || {}; }, () => { if (!isAdmin) S.scores = {}; ui.headView = false; });
}
// 관리자를 겸한 기기는 관리자 권한으로 점수를 계속 읽을 수 있으므로, PIN·연결 상태를 직접 비교한다
function judgeCheckByAdminData() {
  if (!isAdmin || !isJudge || !myJid || !ui.keysLoaded || !ui.bindsLoaded || !ui.myKey) return;
  if (S.keys[myJid] !== ui.myKey || S.binds[myJid] !== uid) judgeLost();
}
function startAdmin(quiet) {
  if (!quiet) checkingA = true;
  const fail = () => { if (isAdmin) toast("관리자 권한이 해제되었습니다. 다시 로그인해 주세요."); stopAdmin(); };
  listen("secret", "secret", v => { S.keys = (v && v.keys) || {}; S.sheetUrl = (v && v.sheet) || ""; S.formUrl = (v && v.form) || ""; ui.keysLoaded = true; isAdmin = true; checkingA = false; judgeCheckByAdminData(); }, fail);
  listen("scores", "scores", v => { S.scores = v || {}; }, fail);
  listen("binds", "binds", v => { S.binds = v || {}; ui.bindsLoaded = true; judgeCheckByAdminData(); }, fail);
}
function stopAdmin() {
  unlisten("secret", "scores", "binds");
  isAdmin = false; checkingA = false; ui.keysLoaded = ui.bindsLoaded = false; S.keys = {}; S.scores = {}; S.binds = {}; S.sheetUrl = S.formUrl = "";
  localStorage.removeItem(LS("admin"));
  if (isJudge && myJid) startHead(myJid);
}

async function judgeLogin(jid, key) {
  key = normKey(key);
  if (!jid || !jdg(jid)) { ui.msg = "이름을 선택해 주세요"; return render(true); }
  if (key.length < 8) { ui.msg = "PIN 8자리를 입력해 주세요"; return render(true); }
  ui.busy = true; render(true);
  try {
    await W(`sessions/${uid}/judge`, { jid, key, ts: Date.now() });
  } catch {
    await new Promise(r => setTimeout(r, 800));
    ui.busy = false; ui.msg = "PIN이 맞지 않습니다. 카드를 다시 확인해 주세요."; return render(true);
  }
  try {
    await W(`binds/${jid}`, uid);
  } catch {
    ui.busy = false; ui.msg = "이 휴대폰을 카드에 연결하지 못했습니다. 잠시 뒤 카드를 다시 찍어 보시고, 그래도 안 되면 관리자에게 '휴대폰 연결 해제'를 요청해 주세요."; return render(true);
  }
  ui.busy = false; ui.msg = "";
  localStorage.setItem(LS("judge"), jid); startJudge(jid); render(true);
}
function qrLogin(jid, key) {
  history.replaceState(null, "", `${location.pathname}${location.search}#${CONTEST}/judge`); // 주소창에서 PIN 지우기
  if (!uid) return;
  const go = () => judgeLogin(jid, key);
  if (loaded) go(); else { const t = setInterval(() => { if (loaded) { clearInterval(t); go(); } }, 100); }
}

async function adminLogin(code) {
  if (!code) return;
  ui.busy = true; render(true);
  try {
    await W(`sessions/${uid}/admin`, { key: code, ts: Date.now() });
  } catch {
    await new Promise(r => setTimeout(r, 1200));
    ui.busy = false; ui.msg = "관리자 코드가 맞지 않습니다."; return render(true);
  }
  ui.busy = false; ui.msg = "";
  localStorage.setItem(LS("admin"), "1"); startAdmin(); render(true);
}
async function adminSetup(c1, c2) {
  if (c1.length < 8) { ui.msg = "관리자 코드는 8자 이상으로 정해 주세요 (영문·숫자 섞어서)."; return render(true); }
  if (c1 !== c2) { ui.msg = "두 칸의 코드가 다릅니다."; return render(true); }
  try { await W("secret/admin", c1); } catch { ui.msg = "관리자 코드가 이미 정해져 있습니다. 그 코드로 로그인해 주세요."; return render(true); }
  try { await W("pub/adminSet", true); } catch { }
  await adminLogin(c1);
  toast("관리자 코드를 정했습니다. 잊지 않도록 따로 적어 두세요.", 3500);
}
async function adminLogout() {
  try { await W(`sessions/${uid}/admin`, null); } catch { }
  stopAdmin(); render(true);
}
async function changeAdminCode(c1, c2) {
  if (c1.length < 8) return toast("8자 이상으로 정해 주세요");
  if (c1 !== c2) return toast("두 칸의 코드가 다릅니다");
  try {
    await W("secret/admin", c1);
    await W(`sessions/${uid}/admin`, { key: c1, ts: Date.now() });
    toast("관리자 코드를 바꿨습니다. 다른 기기의 관리자 로그인은 모두 해제됩니다.", 3500);
  } catch { toast("바꾸지 못했습니다. 다시 로그인해 주세요."); }
}

/* 관리자 쓰기 공통: 실패하면 안내 */
async function adm(fn, okMsg) {
  try { await fn(); if (okMsg) toast(okMsg); }
  catch (e) { toast("저장하지 못했습니다 (권한 없음). 다시 로그인해 주세요."); console.warn(e); }
}

/* ---------------- 집계 ---------------- */
function compute() {
  const js = pub().judges || {};
  const rows = classes().map(c => {
    const list = Object.entries(S.scores || {})
      .filter(([jid, m]) => js[jid] && js[jid].homeroom !== c.id && m && m[c.id])
      .map(([jid, m]) => ({ jid, name: js[jid].name, total: tot(m[c.id]), s: m[c.id].s || {} }));
    const sorted = [...list].sort((a, b) => a.total - b.total);
    const excl = new Set();
    // 최고·최저점 제외 없이 모든 심사위원 점수의 평균 (담임 제외로 반마다 심사위원 수가 달라 합계 대신 평균)
    const used = list.filter(x => !excl.has(x.jid));
    const avg = used.length ? used.reduce((a, x) => a + x.total, 0) / used.length : null;
    const tb = used.length ? used.reduce((a, x) => a + (+x.s[TIE] || 0), 0) / used.length : 0;
    const expected = judges().filter(j => j.homeroom !== c.id).length;
    const over = overMin(c.id), pen = over * PER_MIN;
    const fin = avg === null ? null : avg - pen;
    return { c, list, excl, avg, tb, over, pen, fin, n: list.length, expected, minJ: sorted[0]?.jid, maxJ: sorted.at(-1)?.jid };
  });
  const r2 = x => Math.round(x * 1000) / 1000;
  const ranked = rows.filter(r => r.avg !== null).sort((a, b) => r2(b.fin) - r2(a.fin) || r2(b.tb) - r2(a.tb));
  ranked.forEach((r, i) => {
    r.rank = i + 1;
    const p = ranked[i - 1];
    if (p && r2(p.fin) === r2(r.fin) && r2(p.tb) === r2(r.tb)) { r.rank = p.rank; r.tie = p.tie = true; }
  });
  let idx = 0;
  CFG.awards.forEach((a, ai) => { for (let k = 0; k < a.count && idx < ranked.length; k++, idx++) { ranked[idx].award = a.name; ranked[idx].ai = ai; } });
  return { ranked, unranked: rows.filter(r => r.avg === null) };
}
// 발표 화면에서 공개하는 상 (config 의 present: false 인 상은 발표 화면에 올리지 않음). 낮은 상부터 공개
const REVEAL = CFG.awards.map((a, ai) => ai).filter(ai => CFG.awards[ai].present !== false).reverse();
function publishResults(step) {
  const n = REVEAL.length;
  step = Math.max(0, Math.min(n, step));
  const shown = new Set(REVEAL.slice(0, step));
  const { ranked } = compute();
  const tiers = CFG.awards.map((a, ai) => ({ name: a.name, prize: a.prize || "", ai,
    classes: ranked.filter(r => r.ai === ai).map(r => ({ name: r.c.name, title: r.c.title || "" })) }))
    .filter(t => shown.has(t.ai));
  return adm(() => U({ "pub/live/reveal": step, "pub/results": step ? { tiers } : null }));
}

/* ---------------- 인터미션 종 ---------------- */
// 관리자가 '종 울리기'를 누르면 pub/live/chime 에 시각이 들어가고, 발표 화면이 그 소리를 낸다
const PAGE_T0 = Date.now();
let chimeAudio = null, lastChime = null, soundOn = false;
function chime() { if (!chimeAudio) { chimeAudio = new Audio("intermission.mp3"); chimeAudio.preload = "auto"; } return chimeAudio; }
function playChime() { const a = chime(); a.currentTime = 0; return a.play(); }
function checkChime() {
  const t = +(live().chime || 0);
  if (lastChime === null) { lastChime = t; return; }   // 화면을 연 순간의 값은 울리지 않음
  if (t === lastChime) return; lastChime = t;
  if (parseHash().view !== "present" || !t || Date.now() - t > 60000 || t < PAGE_T0 - 5000) return;
  playChime().catch(() => toast("소리를 켜려면 발표 화면을 한 번 눌러 주세요", 4000));
}

/* ---------------- 공지 ---------------- */
// 관리자가 pub/notice 에 {text, ts} 를 쓰면 심사위원 화면에 크게 뜨고, 확인 후에는 위쪽 띠로 남는다
const notice = () => { const n = pub().notice; return n && n.text ? n : null; };
const hhmm = t => { const d = new Date(t); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`; };
function checkNotice() {
  const n = notice(); if (!n || parseHash().view !== "judge") return;
  if (String(n.ts) === localStorage.getItem(LS("noticeSeen")) || ui.noticePop === n.ts) return;
  ui.noticePop = n.ts; try { navigator.vibrate?.([250, 120, 250]); } catch { }
}
function noticeBar() {
  const n = notice(); if (!n) return "";
  return `<div class="banner notice"><b>📢 공지 ${esc(hhmm(n.ts))}</b><br>${esc(n.text)}</div>`;
}
function noticePopup() {
  const n = notice(); if (!n || ui.noticePop !== n.ts) return "";
  return `<div class="qrmodal"><div class="qrbox notice-pop">
    <div class="muted">📢 관리자 공지 · ${esc(hhmm(n.ts))}</div>
    <div class="ntext">${esc(n.text)}</div>
    <button class="btn red block" data-act="noticeok">확인</button>
  </div></div>`;
}

/* ---------------- 공통 화면 ---------------- */
function topbar(sub, right = "") {
  return `<header class="top"><div class="in"><div class="grow"><h1>${esc(CFG.title)}</h1><div class="s">${esc(sub)}</div></div>${right}</div></header>`;
}
function banners() {
  return online ? "" : `<div class="banner">인터넷 연결이 끊겼습니다. 다시 연결되면 자동으로 반영됩니다.</div>`;
}
const msgBox = () => ui.msg ? `<div class="banner err">${esc(ui.msg)}</div>` : "";

function viewHome() {
  return topbar(CFG.subtitle, `<a href="#"><button class="btn sm ghost">대회 선택</button></a>`) + `<div class="wrap">${banners()}
    <a href="#${CONTEST}/judge"><button class="home-btn"><b>심사위원</b><span class="muted">QR 카드를 찍거나 이름과 PIN으로 들어가 채점합니다</span></button></a>
    <a href="#${CONTEST}/admin"><button class="home-btn"><b>관리자</b><span class="muted">${esc(CFG.actLabel)} 순서 · 진행 현황 · 학급/심사위원 설정 · 결과</span></button></a>
    <a href="#${CONTEST}/present"><button class="home-btn"><b>발표 화면</b><span class="muted">강당 스크린용 (${esc(CFG.nowLabel)} / 수상 발표)</span></button></a>
  </div>`;
}

/* ---------------- 심사위원 ---------------- */
function viewJudgeLogin() {
  const js = judges();
  if (checkingJ || ui.busy) return topbar("심사위원") + `<div class="wrap"><p class="muted">확인 중…</p></div>`;
  if (!js.length) return topbar("심사위원 로그인") + `<div class="wrap">${banners()}<div class="card">아직 심사위원이 등록되지 않았습니다. 관리자에게 문의해 주세요.</div></div>`;
  return topbar("심사위원 로그인") + `<div class="wrap" data-keep>${banners()}${msgBox()}
    <div class="card">
      <p class="muted">받으신 <b>QR 카드를 휴대폰 카메라로 찍으면</b> 바로 들어갑니다. 안 될 때만 아래에 입력하세요.</p>
      <label class="f">이름</label>
      <select id="lj" class="inp"><option value="">선택하세요</option>${js.map(j => `<option value="${esc(j.id)}">${esc(j.name)}${j.homeroom && !String(j.name).includes("담임") ? ` (${esc(clsName(j.homeroom))} 담임)` : ""}</option>`).join("")}</select>
      <label class="f">PIN (카드의 8자리)</label>
      <input id="lp" class="inp pin" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="9" placeholder="ABCD-EFGH">
      <div style="height:14px"></div>
      <button class="btn red block" data-act="jlogin">들어가기</button>
    </div></div>`;
}
function viewJudgeList(jid) {
  const j = jdg(jid), L = live(), cl = classes();
  const done = cl.filter(c => c.id !== j.homeroom && myScore(c.id)).length;
  const need = cl.filter(c => c.id !== j.homeroom).length;
  const head = isHead(), rank = canRank();
  return topbar(`${j.name} 선생님 · ${done}/${need} 채점 완료`, rank ? `<button class="btn sm ${head ? "ghost" : ""}" data-act="headview">${head ? "합계 보기" : "순위 보기"}</button>` : "") + `<div class="wrap">${banners()}
    ${L.locked ? `<div class="banner">채점이 마감되었습니다. 점수를 볼 수만 있습니다.${head ? "" : " 위의 <b>순위 보기</b>를 누르면 순위를 볼 수 있습니다."}</div>` : `<div class="muted">제출한 점수도 마감 전까지는 학급을 다시 눌러 언제든 바꿀 수 있습니다.</div>`}
    ${j.homeroom ? `<div class="muted">담임 학급(${esc(clsName(j.homeroom))})은 심사에서 제외됩니다.</div>` : ""}
    ${cl.map((c, i) => {
      const mine = c.id === j.homeroom, sc = myScore(c.id), isLive = L.current === c.id;
      const st = mine ? `<span class="chip no">담임반 제외</span>` : sc ? `<span class="chip ok">${esc(tot(sc))}점${L.locked ? "" : " · 수정 가능"}</span>` : `<span class="chip">미채점</span>`;
      return `<button class="cls ${isLive ? "live" : ""} ${mine ? "off" : ""}" data-act="open" data-cid="${esc(c.id)}" ${mine ? "disabled" : ""}>
        <div class="no">${i + 1}</div>
        <div class="grow"><div class="t">${esc(c.name)} ${isLive ? `<span class="chip live">${esc(CFG.nowLabel)}</span>` : ""}</div><div class="d">${esc(c.title || "")}</div>
          ${sc && !mine ? `<div class="d myS">${CRIT.map(k => `${esc(k.name)} <b>${esc(sc.s?.[k.id] ?? "-")}</b>`).join(" · ")}</div>` : ""}</div>
        ${st}</button>`;
    }).join("")}
    <p class="muted" style="margin-top:24px">이 휴대폰은 ${esc(j.name)} 선생님 전용으로 연결되어 있습니다.</p>
  </div>`;
}
function viewJudgeScore(jid, cid) {
  const c = { id: cid, ...cls(cid) }, L = live(), locked = !!L.locked;
  const saved = myScore(cid);
  if (!ui.draft || ui.draft.cid !== cid) ui.draft = { cid, s: { ...(saved ? saved.s : {}) } };
  const d = ui.draft.s;
  const complete = CRIT.every(k => d[k.id] !== undefined);
  const total = CRIT.reduce((a, k) => a + (+d[k.id] || 0), 0);
  const idx = classes().findIndex(x => x.id === cid) + 1;
  return topbar(`${jdg(jid).name} 선생님 채점`, `<button class="btn sm ghost" data-act="back">목록</button>`) + `<div class="wrap">${banners()}
    <div class="info">
      <div class="muted">${idx}번째 순서 ${L.current === cid ? `<span class="chip live">${esc(CFG.nowLabel)}</span>` : ""}</div>
      <div class="big">${esc(c.name)}</div>
      ${c.title ? `<div class="song">${esc(c.title)}</div>` : ""}
      ${c.members ? `<div class="muted" style="margin-top:4px">참여 ${esc(c.members)}명</div>` : ""}
      ${c.desc ? `<p>${esc(c.desc)}</p>` : ""}
    </div>
    ${locked ? `<div class="banner">채점이 마감되어 수정할 수 없습니다.</div>` : saved ? `<div class="banner">내가 제출한 점수: ${CRIT.map(k => `${esc(k.name)} <b>${esc(saved.s?.[k.id] ?? "-")}</b>`).join(" · ")} · 합계 <b>${esc(tot(saved))}</b><br>바꾸려면 버튼을 다시 고른 뒤 <b>수정 제출</b>을 누르세요.</div>` : ""}
    ${CRIT.map(k => {
      const btns = []; for (let v = +k.max; v >= +k.min && btns.length < 60; v -= Math.max(1, +k.step || 1)) btns.push(v); // 만점부터
      return `<div class="crit"><div class="hd"><b>${esc(k.name)}</b><span class="muted">${k.max}점</span><span class="val">${d[k.id] ?? "–"}</span></div>
        <div class="muted" style="margin-top:4px">${esc(k.desc)}</div>
        <div class="grid">${btns.map(v => `<button class="sb ${d[k.id] === v ? "on" : ""}" data-act="pick" data-k="${k.id}" data-v="${v}" ${locked ? "disabled" : ""}>${v}</button>`).join("")}</div></div>`;
    }).join("")}
  </div>
  <div class="sticky"><div class="in">
    <div><div class="muted">내 합계 / ${MAXSUM}</div><div class="total">${complete ? total : "–"}</div></div>
    <div class="grow"></div>
    ${saved ? `<span class="chip ok">제출됨</span>` : ""}
    <button class="btn red" data-act="submit" ${!complete || locked ? "disabled" : ""}>${saved ? "수정 제출" : "제출"}</button>
  </div></div>`;
}
async function submitScore() {
  const jid = myJid, cid = ui.draft.cid, s = ui.draft.s;
  if (live().locked) return toast("채점이 마감되었습니다");
  const clean = {}; CRIT.forEach(k => clean[k.id] = +s[k.id]);
  const total = CRIT.reduce((a, k) => a + clean[k.id], 0);
  try {
    await W(`scores/${jid}/${cid}`, { s: clean, total, ts: Date.now(), uid });
  } catch {
    toast(live().locked ? "채점이 마감되어 제출하지 못했습니다." : "제출하지 못했습니다. 로그인 상태를 확인합니다.", 3000);
    ui.draft = null; ui.cid = null; startJudge(jid, true); return render(true);
  }
  toast(`${clsName(cid)} ${total}점 제출 완료`);
  ui.cid = null; ui.draft = null; render(true);
}
function viewJudge() {
  if (!isJudge || !myJid || !jdg(myJid)) return viewJudgeLogin();
  checkNotice();
  const bar = noticeBar();
  return viewJudgeInner().replace(`<div class="wrap">`, () => `<div class="wrap">${bar}`) + noticePopup();
}
function viewJudgeInner() {
  const jid = myJid, cur = live().current || null;
  const sv = ui.draft && myScore(ui.draft.cid);
  const unsaved = ui.draft && JSON.stringify(ui.draft.s) !== JSON.stringify((sv && sv.s) || {});
  if (ui.lastCurrent !== undefined && cur !== ui.lastCurrent && cur && !unsaved && jdg(jid).homeroom !== cur && cls(cur)) { ui.cid = cur; ui.draft = null; }
  ui.lastCurrent = cur;
  if (ui.cid && cls(ui.cid)) return viewJudgeScore(jid, ui.cid);
  if (ui.headView && canRank()) return isHead()
    ? topbar(`합계 보기 · ${jdg(jid).name}`, `<button class="btn sm ghost" data-act="headview">목록</button>`)
      + `<div class="wrap">${banners()}<p class="muted">부장 선생님 휴대폰에서는 마감 전에도 보이는 화면입니다. 다른 심사위원은 채점 마감 뒤에 순위를 볼 수 있습니다.</p>${adminResult(true)}</div>`
    : topbar(`순위 보기 · ${jdg(jid).name}`, `<button class="btn sm ghost" data-act="headview">목록</button>`)
      + `<div class="wrap">${banners()}<p class="muted">채점이 마감되어 보이는 순위입니다. 관리자가 마감을 풀면 다시 숨겨집니다.</p>${adminResult(true, true)}</div>`;
  return viewJudgeList(jid);
}

/* ---------------- 관리자 ---------------- */
function viewAdmin() {
  if (checkingA || ui.busy) return topbar("관리자") + `<div class="wrap"><p class="muted">확인 중…</p></div>`;
  if (!isAdmin) {
    if (!pub().adminSet) return topbar("관리자 · 처음 설정") + `<div class="wrap" data-keep>${banners()}${msgBox()}<div class="card">
      <h3>관리자 코드 만들기</h3>
      <p class="muted">${esc(CFG.title)} 관리자 화면에 들어갈 코드를 정합니다. <b>8자 이상, 영문과 숫자를 섞어</b> 주세요. 코드는 Firebase 안의 아무도 읽을 수 없는 곳에 저장되며, 이 화면은 처음 한 번만 나옵니다.</p>
      <label class="f">관리자 코드</label><input id="ac1" class="inp" type="password" autocomplete="new-password">
      <label class="f">한 번 더</label><input id="ac2" class="inp" type="password" autocomplete="new-password">
      <div style="height:14px"></div><button class="btn red block" data-act="asetup">코드 정하기</button></div></div>`;
    return topbar("관리자") + `<div class="wrap" data-keep>${banners()}${msgBox()}<div class="card">
      <label class="f">관리자 코드</label><input id="ap" class="inp" type="password" autocomplete="current-password">
      <div style="height:14px"></div><button class="btn block" data-act="alogin">들어가기</button></div></div>`;
  }
  if (!pub().classes) return topbar("관리자") + `<div class="wrap">${banners()}<div class="card">
    <h3>처음 설정</h3><p class="muted">${G.grade}학년 ${G.classCount}개 학급과 심사위원(부장, 담임 ${G.classCount}명, 초청 1명) 기본값을 만듭니다. 이름·담임 학급·학급 설명은 만든 뒤 수정할 수 있습니다.</p>
    <button class="btn red block" data-act="init">기본값 만들기</button></div></div>`;
  const tabs = [["live", "진행"], ["result", "결과"], ["present", "발표"], ["classes", "학급 정보"], ["crit", "심사기준"], ["judges", "심사위원·보안"]];
  return topbar("관리자", `<button class="btn sm ghost" data-act="alogout">로그아웃</button>`) + `<div class="wrap">${banners()}
    <div class="tabs">${tabs.map(([k, n]) => `<button class="tab ${ui.tab === k ? "on" : ""}" data-act="tab" data-t="${k}">${n}</button>`).join("")}</div>
    ${({ live: adminLive, result: adminResult, present: adminPresent, classes: adminClasses, crit: adminCrit, judges: adminJudges })[ui.tab]()}
  </div>${qrModal()}`;
}
// 관리자 화면에서 심사위원 QR을 크게 띄운다 (카드 없이 이 화면을 찍어 바로 로그인)
function qrModal() {
  const j = ui.qrJid && jdg(ui.qrJid), key = ui.qrJid && S.keys[ui.qrJid];
  if (!j || !key) return "";
  const js = judges(), i = js.findIndex(x => x.id === ui.qrJid);
  const nav = d => { const n = js[i + d]; return n && S.keys[n.id] ? `<button class="btn ghost" data-act="showqr" data-jid="${esc(n.id)}">${d < 0 ? "◀ " + esc(n.name) : esc(n.name) + " ▶"}</button>` : `<span></span>`; };
  return `<div class="qrmodal" data-act="hideqr"><div class="qrbox" data-act="noop">
    <div class="qn">${esc(j.name)}</div>
    <div class="muted">${j.homeroom ? `${esc(clsName(j.homeroom))} 제외` : "전체 학급 심사"} · PIN <b class="mono">${esc(fmtKey(key))}</b></div>
    <div class="qrbig">${qrSvgPx(judgeUrl(j))}</div>
    <p class="muted">심사위원 휴대폰 카메라로 이 화면을 찍으면 바로 채점 화면이 열립니다. 찍은 휴대폰이 새로 연결되고, 예전 휴대폰은 40초 안에 로그아웃됩니다.</p>
    <div class="row">${nav(-1)}<span class="grow"></span>${nav(1)}</div>
    <div style="height:8px"></div><button class="btn red block" data-act="hideqr">닫기</button>
  </div></div>`;
}

function adminLive() {
  const L = live(), cl = classes(), js = judges();
  const N = notice();
  return `
  <div class="card">
    <h3>심사위원 공지</h3>
    <p class="muted">보내면 모든 심사위원 휴대폰에 바로 크게 뜨고, 확인한 뒤에도 화면 위쪽에 남습니다.</p>
    ${N ? `<div class="banner notice"><b>지금 공지 (${esc(hhmm(N.ts))} 보냄)</b><br>${esc(N.text)}</div>` : ""}
    <textarea id="noticeTxt" class="inp" rows="2" maxlength="200" placeholder="예) 심사는 3시 7분까지 마치겠습니다. 입력을 마무리해 주세요."></textarea>
    <div class="row wrap2" style="margin-top:6px">
      <button class="btn sm ghost" data-act="noticepre" data-t="5분 뒤 채점을 마감합니다. 입력을 마무리해 주세요.">5분 뒤 마감</button>
      <button class="btn sm ghost" data-act="noticepre" data-t="아직 제출하지 않은 학급이 있으면 지금 제출해 주세요.">미제출 확인</button>
    </div>
    <div class="row" style="margin-top:8px">${N ? `<button class="btn ghost" data-act="noticeclear">공지 내리기</button>` : ""}<button class="btn red grow" data-act="noticesend">모든 심사위원에게 보내기</button></div>
  </div>
  <div class="card">
    <div class="row"><h3 class="grow">채점 상태</h3>${L.locked ? `<span class="chip warn">마감됨</span>` : `<span class="chip ok">채점 중</span>`}</div>
    <p class="muted">마감하면 심사위원이 더 이상 점수를 바꿀 수 없습니다 (서버에서 막힘).</p>
    <button class="btn ${L.locked ? "ghost" : "red"} block" data-act="lock">${L.locked ? "마감 해제" : "채점 마감"}</button>
  </div>
  <h2>${esc(CFG.actLabel)} 순서 · ${esc(CFG.nowLabel)}</h2>
  <p class="muted">'${esc(CFG.actLabel)}'를 누르면 심사위원 휴대폰이 그 학급 채점 화면으로 이동합니다.</p>
  ${cl.map((c, i) => {
    const isLive = L.current === c.id;
    const exp = js.filter(j => j.homeroom !== c.id).length;
    const got = js.filter(j => j.homeroom !== c.id && scoreOf(c.id, j.id)).length;
    return `<div class="cls ${isLive ? "live" : ""}" style="cursor:default">
      <div class="no">${i + 1}</div>
      <div class="grow"><div class="t">${esc(c.name)} ${isLive ? `<span class="chip live">${esc(CFG.nowLabel)}</span>` : ""}</div><div class="d">${c.title ? esc(c.title) + " · " : ""}채점 ${got}/${exp}</div></div>
      <div class="row">
        <button class="btn sm ghost" data-act="mv" data-cid="${esc(c.id)}" data-d="-1" ${i === 0 ? "disabled" : ""}>▲</button>
        <button class="btn sm ghost" data-act="mv" data-cid="${esc(c.id)}" data-d="1" ${i === cl.length - 1 ? "disabled" : ""}>▼</button>
        <button class="btn sm ${isLive ? "ghost" : "red"}" data-act="cur" data-cid="${esc(c.id)}">${isLive ? "해제" : esc(CFG.actLabel)}</button>
      </div></div>`;
  }).join("")}
  <h2>시간 초과 감점</h2>
  <p class="muted">정해진 시간을 넘긴 만큼 <b>1분마다 ${PER_MIN}점</b>을 최종 점수에서 뺍니다. 1분이 안 되게 넘긴 경우는 감점하지 않으려면 0으로 두세요. 심사위원 화면에는 보이지 않습니다.</p>
  <div class="card">${cl.map(c => { const m = overMin(c.id); return `<div class="row" style="padding:6px 0;border-bottom:1px dashed var(--line)">
    <b class="grow">${esc(c.name)}</b>
    <button class="btn sm ghost" data-act="over" data-cid="${esc(c.id)}" data-d="-1" ${m <= 0 ? "disabled" : ""}>−</button>
    <span style="min-width:92px;text-align:center">${m ? `<b>${m}분 초과</b><br><span style="color:var(--red)">−${m * PER_MIN}점</span>` : `<span class="muted">초과 없음</span>`}</span>
    <button class="btn sm ghost" data-act="over" data-cid="${esc(c.id)}" data-d="1" ${m >= 30 ? "disabled" : ""}>+</button></div>`; }).join("")}</div>
  <h2>심사위원별 진행 현황</h2>
  <div class="scroll"><table><tr><th class="l">심사위원</th>${cl.map(c => `<th>${esc(String(c.name).replace(/^\d+학년\s*/, ""))}</th>`).join("")}<th>완료</th><th>휴대폰</th><th>QR</th></tr>
  ${js.map(j => {
    let n = 0, need = 0;
    const cells = cl.map(c => {
      if (j.homeroom === c.id) return `<td class="muted">–</td>`;
      need++; const s = scoreOf(c.id, j.id); if (s) n++;
      return `<td>${s ? `<span style="color:var(--ok)">✓</span>` : ""}</td>`;
    }).join("");
    return `<tr><td class="l">${esc(j.name)}</td>${cells}<td>${n}/${need}</td><td>${S.binds[j.id] ? `<span style="color:var(--ok)">연결</span>` : `<span class="muted">미연결</span>`}</td><td>${S.keys[j.id] ? `<button class="btn sm ghost" data-act="showqr" data-jid="${esc(j.id)}">QR</button>` : ""}</td></tr>`;
  }).join("")}</table></div>`;
}

// noDetail: 마감 뒤 일반 심사위원 화면. 순위표만 보이고 다른 심사위원별 점수는 펼치지 않는다
function adminResult(readOnly, noDetail) {
  const { ranked, unranked } = compute();
  const ties = ranked.some(r => r.tie);
  const rowHtml = r => {
    const open = !noDetail && ui.openRow === r.c.id;
    const detail = open ? `<tr><td colspan="9" class="l" style="background:#fafafa">
      ${r.list.length ? [...r.list].sort((a, b) => b.total - a.total).map(x => `<div style="padding:6px 0;border-bottom:1px dashed var(--line)"><div class="row"><b class="grow ${r.excl.has(x.jid) ? "x" : ""}">${esc(x.name)}</b>${r.excl.has(x.jid) ? `<span class="chip no">${x.jid === r.maxJ ? "최고" : "최저"} 제외</span>` : ""}<b class="${r.excl.has(x.jid) ? "x" : ""}" style="min-width:40px;text-align:right">${esc(x.total)}</b></div>
        <div class="muted">${CRIT.map(k => `${esc(k.name)} ${esc(x.s[k.id] ?? "-")}`).join(" · ")}</div></div>`).join("") : "점수 없음"}
      </td></tr>` : "";
    return `<tr ${noDetail ? "" : `data-act="row" data-cid="${esc(r.c.id)}" style="cursor:pointer"`}>
      <td><b>${r.rank ?? "-"}</b>${r.tie ? `<br><span class="chip warn">동점</span>` : ""}</td>
      <td class="l" style="white-space:nowrap"><b>${esc(String(r.c.name).replace(/^\d+학년\s*/, ""))}</b></td>
      <td>${r.n}/${r.expected}</td>
      <td>${r.avg === null ? "-" : r.avg.toFixed(2)}</td>
      <td style="white-space:nowrap">${r.pen ? `<b style="color:var(--red)">−${esc(r.pen)}</b><br><span class="muted">${esc(r.over)}분</span>` : `<span class="muted">-</span>`}</td>
      <td><b>${r.fin === null ? "-" : r.fin.toFixed(2)}</b></td>
      <td class="muted">${r.avg === null ? "-" : r.tb.toFixed(2)}</td>
      <td class="award ${r.ai !== undefined ? "a" + r.ai : ""}" style="white-space:nowrap">${esc(r.award || "")}</td>
      <td>${noDetail ? "" : open ? "▲" : "▼"}</td></tr>${detail}`;
  };
  const tbName = CRIT.find(k => k.id === TIE)?.name || "";
  const missing = ranked.concat(unranked).filter(r => r.n < r.expected);
  return `
  <p class="muted">심사위원 모두의 총점 평균을 냅니다 (최고·최저점 제외 없음). 담임은 자기 반을 심사하지 않으므로 합계가 아닌 평균으로 비교합니다. 동점이면 '${esc(tbName)}' 평균이 높은 반이 앞섭니다.${noDetail ? "" : " 행을 누르면 상세 점수가 보입니다."}</p>
  <p class="muted">시간을 넘긴 학급은 <b>1분마다 ${PER_MIN}점</b>을 빼서(진행 탭에서 입력) <b>최종</b> 점수로 순위를 정합니다. 동점 기준 = '${esc(tbName)}' 평균.</p>
  ${missing.length ? `<div class="banner">아직 채점이 덜 된 학급: ${missing.map(r => `${esc(r.c.name)}(${r.n}/${r.expected})`).join(", ")}</div>` : ""}
  ${ties ? `<div class="banner">완전 동점인 학급이 있습니다. 시상 경계라면 심사위원 협의로 정해 주세요.</div>` : ""}
  <div class="scroll"><table>
    <tr><th>순위</th><th class="l">학급</th><th>심사</th><th>평균</th><th>감점</th><th>최종</th><th>동점<br>기준</th><th>시상</th><th></th></tr>
    ${ranked.map(rowHtml).join("")}${unranked.map(rowHtml).join("")}
  </table></div>
  ${readOnly ? "" : `<div style="height:12px"></div>
  <button class="btn ghost block" data-act="backup">결과 백업 파일 받기 (JSON)</button>
  <p class="muted">마감 직후 한 번 받아 두면, 무슨 일이 생겨도 원래 점수를 확인할 수 있습니다.</p>`}`;
}

function adminPresent() {
  const step = live().reveal || 0, n = REVEAL.length;
  const order = REVEAL.map(ai => CFG.awards[ai]);
  const hidden = CFG.awards.filter(a => a.present === false);
  const label = step === 0 ? `공개 전 (${CFG.nowLabel} 표시)` : `${order.slice(0, step).map(a => a.name).join(" → ")} 공개됨`;
  return `<div class="card">
    <h3>수상 발표 진행</h3>
    <p class="muted">강당 컴퓨터에서 <b>발표 화면</b>을 열어 두고 여기서 한 단계씩 공개하세요. 공개 순서: ${order.map(a => esc(a.name)).join(" → ")}<br>발표 화면에는 공개한 상의 학급 이름만 전달되고, 점수는 전달되지 않습니다.</p>
    ${hidden.length ? `<p class="muted">${hidden.map(a => esc(a.name)).join(", ")}은(는) 발표 화면에 올리지 않습니다 (결과 탭에서 학급 확인).</p>` : ""}
    <p><b>현재:</b> ${esc(label)}</p>
    <div class="row">
      <button class="btn ghost" data-act="rev" data-d="-1" ${step <= 0 ? "disabled" : ""}>이전</button>
      <button class="btn red grow" data-act="rev" data-d="1" ${step >= n ? "disabled" : ""}>${step >= n ? "모두 공개됨" : esc(order[step].name) + " 공개"}</button>
    </div>
    <div style="height:10px"></div>
    <button class="btn ghost sm" data-act="rev0">처음으로 (모두 숨기기)</button>
    ${!live().locked ? `<div class="banner" style="margin-top:12px">아직 채점이 마감되지 않았습니다. 발표 전에 '진행' 탭에서 마감해 주세요.</div>` : ""}
  </div>
  <div class="card">
    <h3>인터미션 종</h3>
    <p class="muted">종이 울린 뒤 쉬는 시간 안내 음성이 나옵니다. 누르면 <b>강당 발표 화면</b>에서 울립니다 (발표 화면을 연 뒤 화면을 한 번 눌러 소리를 켜 두세요). 약 25초입니다.</p>
    <div class="row"><button class="btn red grow" data-act="chime">강당에서 종 울리기</button><button class="btn ghost" data-act="chimehere">이 기기에서 미리 듣기</button></div>
  </div>
  <a href="#${CONTEST}/present" target="_blank" rel="noopener"><button class="btn block">발표 화면 새 창으로 열기</button></a>`;
}

const siteBase = () => G.siteUrl || (location.origin + location.pathname);
const fmtTime = ts => new Date(ts).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
function adminClasses() {
  const cl = classes(), sh = ui.sheet;
  const rowsOf = cid => sh.rows.filter(r => r.cid === cid);
  const freshOf = c => { const rs = rowsOf(c.id), k = rs.findIndex(r => r.key === c.appliedKey); return rs.slice(k + 1); };
  const pending = cl.filter(c => freshOf(c).length).length;
  return (CFG.googleForm === false ? `<p class="muted">학급 정보는 아래에서 직접 입력합니다.</p><div class="card" style="display:none">` : `<div class="card">`) + `
    <h3>구글폼 연결</h3>
    <p class="muted">학생은 앱 대신 <b>구글폼</b>으로 제출합니다. 응답 스프레드시트의 <b>공유 링크</b>(링크가 있는 모든 사용자 · 뷰어)를 그대로 붙여넣거나, 웹에 CSV로 게시한 주소를 넣어 주세요. 주소는 관리자만 볼 수 있는 곳에 저장됩니다.</p>
    <label class="f">응답 시트 주소</label><input id="sheetUrl" class="inp" type="url" value="${esc(S.sheetUrl)}" placeholder="https://docs.google.com/spreadsheets/d/…/edit?usp=sharing">
    <label class="f">구글폼 주소 (QR 인쇄물에 넣을 학생용 링크, 선택)</label><input id="formUrl" class="inp" type="url" value="${esc(S.formUrl)}" placeholder="https://forms.gle/…">
    <div class="row" style="margin-top:10px"><button class="btn sm" data-act="savesheet">주소 저장</button><button class="btn sm red" data-act="loadsheet" ${S.sheetUrl ? "" : "disabled"}>${sh.loading ? "불러오는 중…" : "시트에서 불러오기"}</button></div>
    ${sh.err ? `<div class="banner err" style="margin-top:10px">불러오지 못했습니다: ${esc(sh.err)}</div>` : ""}
    ${sh.at ? `<p class="muted" style="margin-top:8px">${esc(fmtTime(sh.at))} 불러옴 · ${esc(CFG.short)} 응답 ${sh.rows.length}건 · 반영 대기 ${pending}반${sh.unmatched.length ? ` · <b>학급을 알 수 없는 응답 ${sh.unmatched.length}건</b>` : ""}</p>` : ""}
    ${pending ? `<div class="row" style="margin-top:8px"><button class="btn sm red" data-act="applyall">새 응답 모두 반영 (${pending}반, 반마다 가장 최근 것)</button></div>` : ""}
    ${sh.unmatched.length ? `<div class="subold">학급을 알 수 없는 응답 (학급 칸: ${sh.unmatched.slice(0, 5).map(r => `'${esc(r.clsText)}'`).join(", ")}${sh.unmatched.length > 5 ? " …" : ""})</div>` : ""}
  </div>` + cl.map((c, i) => {
    const rs = rowsOf(c.id).slice().reverse(), fresh = freshOf(c), freshKeys = new Set(fresh.map(r => r.key));
    const subBox = !sh.at ? "" : rs.length ? `<div class="${fresh.length ? "banner" : "subold"}">
      <b>구글폼 응답 ${rs.length}건</b> ${fresh.length ? `<b>(새 응답 ${fresh.length}건)</b>` : "(모두 확인함)"}
      ${rs.slice(0, 5).map(r => `<div class="subitem">
        <div class="muted">${esc(r.by || "")}${r.ts ? " · " + esc(r.ts) : ""} ${r.key === c.appliedKey ? "<b>반영됨</b>" : freshKeys.has(r.key) ? "<b>새</b>" : ""}</div>
        <b>제목</b> ${esc(r.title || "-")}<br><b>참여</b> ${esc(r.members || "-")}명<br><b>소개</b> <span style="white-space:pre-wrap">${esc(r.desc || "-")}</span>
        ${r.note ? `<br><b>방송부 요청</b> <span class="muted">(심사 화면에는 안 나감)</span> <span style="white-space:pre-wrap">${esc(r.note)}</span>` : ""}
        ${r.key === c.appliedKey ? "" : `<div class="row" style="margin-top:6px"><button class="btn sm red" data-act="applyrow" data-cid="${esc(c.id)}" data-k="${esc(r.key)}">이걸로 반영</button></div>`}
      </div>`).join("")}
      ${rs.length > 5 ? `<div class="muted">외 ${rs.length - 5}건 (오래된 것)</div>` : ""}
      ${fresh.length ? `<button class="btn sm ghost" data-act="ackrow" data-cid="${esc(c.id)}">반영하지 않고 확인만</button>` : ""}
    </div>` : `<div class="muted" style="margin-top:6px">구글폼 응답 없음</div>`;
    return `<div class="card">
    <div class="row"><span class="chip soft">${i + 1}번째</span><b class="grow" style="font-size:17px">${esc(c.name)}</b></div>
    ${subBox}
    <label class="f">학급 이름</label><input class="inp" data-f="name" data-cid="${esc(c.id)}" value="${esc(c.name)}" maxlength="30">
    <label class="f">${esc(CFG.titleLabel)} (한 줄)</label><input class="inp" data-f="title" data-cid="${esc(c.id)}" value="${esc(c.title || "")}" maxlength="60" placeholder="${esc(CFG.titlePh)}">
    <label class="f">참여 인원</label><input class="inp" data-f="members" data-cid="${esc(c.id)}" value="${esc(c.members || "")}" maxlength="3" inputmode="numeric" placeholder="예) 28">
    <label class="f">학급 소개 (심사위원에게 보이는 설명)</label><textarea class="inp" rows="3" data-f="desc" data-cid="${esc(c.id)}" maxlength="300">${esc(c.desc || "")}</textarea>
    <div style="height:10px"></div><button class="btn sm" data-act="savec" data-cid="${esc(c.id)}">저장</button>
  </div>`;
  }).join("");
}

/* ---------------- 심사기준 편집 ---------------- */
const hasScores = () => Object.values(S.scores || {}).some(m => m && Object.keys(m).length);
function critDraft() {
  if (!ui.crit) ui.crit = { list: CRIT.map(k => ({ id: k.id, name: k.name, max: k.max, min: k.min ?? 0, step: k.step ?? 1, desc: k.desc || "" })), tie: TIE };
  return ui.crit;
}
function critBtnText(k) {
  const max = +k.max, min = +k.min, step = Math.max(1, +k.step || 1);
  if (!(max >= 1) || !(min >= 0) || min > max) return "배점과 최저 버튼을 확인해 주세요";
  const btns = []; for (let v = max; v >= min && btns.length < 60; v -= step) btns.push(v);
  return `버튼 ${btns.length}개: ${btns.join(" · ")}`;
}
function adminCrit() {
  const d = critDraft(), locked = hasScores(), sum = d.list.reduce((a, k) => a + (+k.max || 0), 0);
  const fromPub = !!(pub().crit && pub().crit.list);
  ui.critLocked = locked;
  return `<p class="muted">심사위원 채점 화면의 항목 이름·설명·배점·점수 버튼을 정합니다. 저장하면 모든 심사위원 휴대폰에 바로 반영됩니다.${fromPub ? "" : " (지금은 config.js 기본값을 쓰고 있습니다)"}</p>
  ${locked ? `<div class="banner">이미 들어온 점수가 있어 <b>배점 변경, 항목 추가·삭제</b>는 잠겨 있습니다. 이름·설명·점수 버튼은 바꿀 수 있습니다. 배점을 바꾸려면 '심사위원·보안' 탭에서 점수 전체 삭제 후 바꾸세요.</div>` : ""}
  ${d.list.map((k, i) => {
    return `<div class="card">
    <div class="row"><b class="grow">항목 ${i + 1}</b>${locked || d.list.length <= 1 ? "" : `<button class="btn sm ghost" data-act="critdel" data-k="${esc(k.id)}">삭제</button>`}</div>
    <label class="f">이름</label><input class="inp" data-cf="name" data-k="${esc(k.id)}" value="${esc(k.name)}" maxlength="20">
    <label class="f">설명 (채점 화면에 보임)</label><textarea class="inp" rows="2" data-cf="desc" data-k="${esc(k.id)}" maxlength="150">${esc(k.desc)}</textarea>
    <div class="row" style="gap:8px;margin-top:6px">
      <label class="grow"><span class="f">배점(만점)</span><input class="inp" type="number" inputmode="numeric" min="1" max="100" data-cf="max" data-k="${esc(k.id)}" value="${esc(k.max)}" ${locked ? "disabled" : ""}></label>
      <label class="grow"><span class="f">최저 버튼</span><input class="inp" type="number" inputmode="numeric" min="0" data-cf="min" data-k="${esc(k.id)}" value="${esc(k.min)}"></label>
      <label class="grow"><span class="f">간격</span><input class="inp" type="number" inputmode="numeric" min="1" max="20" data-cf="step" data-k="${esc(k.id)}" value="${esc(k.step)}"></label>
    </div>
    <div class="muted" style="margin-top:6px" data-cpv="${esc(k.id)}">${esc(critBtnText(k))}</div>
    </div>`;
  }).join("")}
  ${locked || d.list.length >= 6 ? "" : `<button class="btn ghost block" data-act="critadd">+ 항목 추가 (최대 6개)</button>`}
  <div class="card" style="margin-top:12px">
    <div class="row"><b class="grow">총점</b><b style="font-size:20px" id="critSum">${sum}점</b></div>
    <label class="f">동점일 때 먼저 비교할 항목</label>
    <select class="inp" data-cf="tie">${d.list.map(k => `<option value="${esc(k.id)}" ${d.tie === k.id ? "selected" : ""}>${esc(k.name)}</option>`).join("")}</select>
  </div>
  <div class="row" style="margin-top:12px"><button class="btn ghost" data-act="critreset">되돌리기</button><button class="btn red grow" data-act="critsave">심사기준 저장</button></div>`;
}

function adminJudges() {
  const cl = classes();
  return `<p class="muted">담임 학급을 지정하면 그 반은 해당 선생님 심사에서 자동으로 빠집니다 (서버에서도 막힘). PIN은 QR 카드에 인쇄되며, 카드는 <b>마지막으로 찍은 휴대폰 한 대에서만</b> 쓸 수 있습니다. 앱에서 나가져서 다시 찍으면 바로 다시 들어가고, 예전 휴대폰은 40초 안에 로그아웃됩니다. 카드가 없으면 <b>QR 보기</b>를 눌러 이 화면의 QR을 찍게 하세요.</p>
  ${judges().map(j => {
    const key = S.keys[j.id], bound = !!S.binds[j.id];
    return `<div class="card">
    <div class="row"><input class="inp grow" data-jf="name" data-jid="${esc(j.id)}" value="${esc(j.name)}" maxlength="30" placeholder="이름"></div>
    <div class="row" style="margin-top:8px">
      <select class="inp grow" data-jf="homeroom" data-jid="${esc(j.id)}"><option value="">담임 학급 없음 (전체 심사)</option>
        ${cl.map(c => `<option value="${esc(c.id)}" ${j.homeroom === c.id ? "selected" : ""}>${esc(c.name)} 담임</option>`).join("")}</select>
      <button class="btn sm" data-act="savej" data-jid="${esc(j.id)}">저장</button>
    </div>
    <label class="row" style="margin-top:8px;gap:8px"><input type="checkbox" data-act="headchk" data-jid="${esc(j.id)}" ${j.head ? "checked" : ""}> <span>합계 보기 권한 (부장) <span class="muted">· 이 선생님 휴대폰에서 전체 합계·순위를 볼 수 있음</span></span></label>
    <div class="row wrap2" style="margin-top:8px">
      <span class="muted">PIN <b class="mono">${esc(fmtKey(key)) || "없음"}</b></span>
      <span class="chip ${bound ? "ok" : "no"}">${bound ? "휴대폰 연결됨" : "휴대폰 미연결"}</span>
      <span class="grow"></span>
      ${key ? `<button class="btn sm" data-act="showqr" data-jid="${esc(j.id)}">QR 보기</button>` : ""}
      ${bound ? `<button class="btn sm ghost" data-act="unbind" data-jid="${esc(j.id)}">휴대폰 연결 해제</button>` : ""}
      <button class="btn sm ghost" data-act="newkey" data-jid="${esc(j.id)}">새 PIN</button>
      <button class="btn sm ghost" data-act="delj" data-jid="${esc(j.id)}">삭제</button>
    </div></div>`;
  }).join("")}
  <button class="btn ghost block" data-act="addj">+ 심사위원 추가</button>
  <div style="height:8px"></div>
  <a href="#${CONTEST}/print"><button class="btn red block">QR 인쇄물 (A4) 만들기</button></a>
  <p class="muted">새 PIN을 발급하면 예전 카드는 바로 쓸 수 없게 되니 다시 인쇄해 주세요.</p>

  <h2>보안</h2>
  <div class="card">
    <h3>카드를 잃어버렸거나 사진이 찍혔다면</h3>
    <p class="muted">그 심사위원의 <b>새 PIN</b>을 누르고 카드를 다시 인쇄하세요. 예전 카드와 그 카드로 연결된 휴대폰은 즉시 막힙니다. 휴대폰을 바꿔야 할 때는 <b>휴대폰 연결 해제</b>만 누르면 됩니다.</p>
    <button class="btn ghost" data-act="allkeys">모든 심사위원 PIN 새로 발급</button>
  </div>
  <div class="card" data-keep2>
    <h3>관리자 코드 변경</h3>
    <p class="muted">바꾸면 다른 기기의 관리자 로그인은 모두 해제됩니다. 8자 이상, 영문과 숫자를 섞어 주세요.</p>
    <input id="nc1" class="inp" type="password" autocomplete="new-password" placeholder="새 코드">
    <div style="height:6px"></div>
    <input id="nc2" class="inp" type="password" autocomplete="new-password" placeholder="새 코드 한 번 더">
    <div style="height:10px"></div><button class="btn sm" data-act="chcode">관리자 코드 바꾸기</button>
  </div>
  <h2>위험 구역</h2>
  <div class="card"><p class="muted">리허설·테스트 때 넣은 점수를 모두 지울 때 사용하세요. 시간 초과 감점, 마감·발표 상태도 처음으로 돌아갑니다. 학급·심사위원·PIN·휴대폰 연결·심사기준은 그대로 남습니다.</p>
    <button class="btn ghost" data-act="wipe">점수 전체 삭제</button></div>`;
}

async function initDefaults() {
  const classesObj = {}, judgesObj = {}, keys = {};
  for (let i = 1; i <= G.classCount; i++) classesObj["c" + i] = { name: `${G.grade}학년 ${i}반`, title: "", desc: "", members: "", order: i };
  judgesObj.j00 = { name: `${G.grade}학년 부장`, homeroom: "", order: 0, head: true };
  for (let i = 1; i <= G.classCount; i++) judgesObj["j" + String(i).padStart(2, "0")] = { name: `${i}반 담임`, homeroom: "c" + i, order: i };
  judgesObj.j90 = { name: "초청 선생님", homeroom: "", order: 90 };
  Object.keys(judgesObj).forEach(id => keys[id] = genKey());
  await adm(() => U({ "pub/classes": classesObj, "pub/judges": judgesObj, "pub/live": { current: "", locked: false, reveal: 0 }, "secret/keys": keys }), "기본값을 만들었습니다");
}

/* ---------------- 발표 화면 ---------------- */
function viewPresent() {
  const L = live(), step = L.reveal || 0;
  const fsBtn = `<button class="fs" data-act="fs">전체화면</button><button class="fs" style="right:auto;left:16px" data-act="soundon">${soundOn ? "🔔 종 소리 켜짐" : "🔕 눌러서 종 소리 켜기"}</button>`;
  const tiers = (pub().results && pub().results.tiers) ? Object.values(pub().results.tiers) : [];
  if (!step || !tiers.length) {
    const c = L.current && cls(L.current);
    const idx = c ? classes().findIndex(x => x.id === L.current) + 1 : 0;
    return `<div class="pres"><div class="ttl">${esc(CFG.title)}</div><div class="st">${esc(CFG.subtitle)}</div>
      ${c ? `<div class="now">${idx}번째 ${esc(CFG.actLabel)}</div><div class="nowc">${esc(c.name)}</div>${c.title ? `<div class="nows">${esc(c.title)}</div>` : ""}` : ""}
    </div>${fsBtn}`;
  }
  return `<div class="pres"><div class="ttl">${esc(CFG.title)} 결과</div>
    <div class="stage">${tiers.sort((a, b) => a.ai - b.ai).map(t => `<div class="tier t${+t.ai} ${(t.classes ? Object.values(t.classes) : []).length > 3 || REVEAL.length < 4 ? "wide" : ""}"><div class="nm">${esc(t.name)}${t.prize ? ` <span style="opacity:.6;font-size:.6em">${esc(t.prize)}</span>` : ""}</div>
      <div class="cs">${(t.classes ? Object.values(t.classes) : []).map(r => `<div class="c">${esc(r.name)}${r.title ? `<small>${esc(r.title)}</small>` : ""}</div>`).join("") || `<div class="c">-</div>`}</div></div>`).join("")}</div>
  </div>${fsBtn}`;
}

/* ---------------- 구글폼 응답 시트 ---------------- */
function parseCSV(text) {
  const rows = []; let row = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cur); cur = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cur); rows.push(row); row = []; cur = "";
    } else cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}
const hashKey = str => { let h = 5381; for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0; return h.toString(36); };
function matchClass(text) {
  const t = String(text || "").trim(); if (!t) return null;
  const byName = classes().find(c => c.name.replace(/\s/g, "") === t.replace(/\s/g, ""));
  if (byName) return byName.id;
  const m = t.match(/(\d+)\s*반/) || t.match(/^\s*(\d+)\s*$/) || t.match(/-\s*(\d+)\s*$/);
  return m && cls("c" + (+m[1])) ? "c" + (+m[1]) : null;
}
function parseSheet(text) {
  const all = parseCSV(text);
  if (!all.length) return { rows: [], unmatched: [] };
  const H = all[0].map(h => h.replace(/\s+/g, ""));
  const used = new Set();
  const col = (...kw) => { const i = H.findIndex((h, k) => !used.has(k) && kw.some(w => h.includes(w))); if (i >= 0) used.add(i); return i; };
  const ci = { contest: col("대회"), ts: col("타임스탬프", "Timestamp", "timestamp"), note: col("방송", "부탁", "음원", "요청"), desc: col("소개", "설명"), members: col("인원"),
    title: col("제목", "곡"), by: col("제출", "작성", "대표", "이름"), cls: col("학급", "반") };
  if (ci.cls < 0) throw new Error("'학급' 질문(열)을 찾지 못했습니다. 구글폼 질문 이름에 '학급'을 넣어 주세요.");
  const get = (r, k) => ci[k] >= 0 ? String(r[ci[k]] ?? "").trim() : "";
  const rows = [], unmatched = [];
  for (const r of all.slice(1)) {
    if (ci.contest >= 0 && !get(r, "contest").includes(CFG.short)) continue; // 한 폼으로 두 대회를 받을 때
    const row = { ts: get(r, "ts").slice(0, 40), clsText: get(r, "cls").slice(0, 30), title: get(r, "title").slice(0, 60),
      members: get(r, "members").replace(/\D/g, "").slice(0, 3), desc: get(r, "desc").slice(0, 300), by: get(r, "by").slice(0, 20), note: get(r, "note").slice(0, 300) };
    row.cid = matchClass(row.clsText);
    row.key = hashKey([row.ts, row.clsText, row.title, row.desc, row.by].join("\u0001"));
    (row.cid ? rows : unmatched).push(row);
  }
  return { rows, unmatched };
}
async function loadSheet() {
  if (!S.sheetUrl || CFG.googleForm === false) return;
  ui.sheet = { ...ui.sheet, loading: true, err: "" }; render(true);
  try {
    const res = await fetch(S.sheetUrl, { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" });
    if (!res.ok) throw new Error(`시트 주소 응답 오류 (${res.status}). 시트 공유가 '링크가 있는 모든 사용자'로 되어 있는지 확인해 주세요.`);
    const text = await res.text();
    if (text.length > 3000000) throw new Error("시트가 너무 큽니다.");
    if (/^\s*</.test(text)) throw new Error("CSV 형식이 아닙니다. 웹에 게시할 때 '쉼표로 구분된 값(.csv)'을 골라 주세요.");
    ui.sheet = { ...parseSheet(text), loading: false, err: "", at: Date.now() };
  } catch (e) {
    ui.sheet = { rows: [], unmatched: [], loading: false, err: e.message === "Failed to fetch" ? "주소에 연결할 수 없습니다. 시트 공유가 '링크가 있는 모든 사용자'로 되어 있는지 확인해 주세요." : e.message, at: 0 };
  }
  render(true);
}

/* ---------------- A4 인쇄물 ---------------- */
function judgeUrl(j) { return `${siteBase()}#${CONTEST}/judge/${encodeURIComponent(j.id)}/${encodeURIComponent(S.keys[j.id] || "")}`; }
function qrSvgPx(text) {
  const q = qrcode(0, "M"); q.addData(text); q.make();
  return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }).replace("<svg ", `<svg style="width:100%;height:auto;display:block" `);
}
function qrSvg(text, mm) {
  const q = qrcode(0, "M"); q.addData(text); q.make();
  return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }).replace("<svg ", `<svg style="width:${mm}mm;height:${mm}mm" `);
}
function viewPrint() {
  if (!isAdmin) return topbar("QR 인쇄물") + `<div class="wrap"><div class="card">${checkingA ? "확인 중…" : `관리자만 볼 수 있습니다. <a href="#${CONTEST}/admin">관리자 로그인</a>`}</div></div>`;
  const js = judges(), base = siteBase(), host = base.replace(/^https?:\/\//, "");
  const card = j => `<div class="qcard">
    <div class="qh"><span>${esc(CFG.title)}</span><span>심사위원 전용</span></div>
    <div class="qn">${esc(j.name)}</div>
    <div class="qs">${j.homeroom ? `${esc(clsName(j.homeroom))}은(는) 심사에서 자동 제외됩니다` : "전체 학급을 심사합니다"}</div>
    <div class="qq">${S.keys[j.id] ? qrSvg(judgeUrl(j), 44) : "PIN 없음"}</div>
    <div class="qp">PIN <b>${esc(fmtKey(S.keys[j.id]))}</b></div>
    <ol class="qo">
      <li>휴대폰 카메라로 QR을 찍으면 <b>내 채점 화면</b>이 바로 열립니다.</li>
      <li>${esc(CFG.judgeHint)}</li>
      <li>기준별 점수 버튼을 누르고 <b>제출</b>하세요. 마감 전까지 수정할 수 있습니다.</li>
    </ol>
    <div class="qw">처음 찍은 휴대폰 한 대에서만 쓸 수 있습니다. 다른 분과 공유하지 마세요.</div>
    <div class="qb">QR이 안 될 때: ${esc(host)} → ${esc(CFG.short)} → 심사위원 → 이름 선택 → 위 PIN 입력</div>
  </div>`;
  const pages = [];
  for (let i = 0; i < js.length; i += 4) pages.push(js.slice(i, i + 4));
  const crit = CRIT.map(k => `${esc(k.name)} ${k.max}`).join(" · ");
  const order = [...CFG.awards].reverse().map(a => esc(a.name)).join("→");
  const adminSheet = `<section class="sheet">
    <div class="ah"><div><div class="at">${esc(CFG.title)} 심사 안내</div><div class="as">${esc(CFG.subtitle)}</div></div><div class="keep">관리자 보관용<br>배부 금지</div></div>
    <table class="atb">
      <tr><th>화면</th><th>주소</th><th>QR</th></tr>
      <tr><td><b>관리자</b><br><span class="muted">코드는 인쇄하지 않음</span></td><td class="u">${esc(base)}#${CONTEST}/admin<br><span>${esc(CFG.actLabel)} 순서 · ${esc(CFG.nowLabel)} · 진행 현황 · 마감 · 결과</span></td><td>${qrSvg(`${base}#${CONTEST}/admin`, 20)}</td></tr>
      ${S.formUrl ? `<tr><td><b>학생 제출</b><br>구글폼</td><td class="u">${esc(S.formUrl)}<br><span>학생 응답 → 관리자 '학급 정보' 탭 '시트에서 불러오기' → 반영</span></td><td>${qrSvg(S.formUrl, 20)}</td></tr>` : ""}
      <tr><td><b>발표 화면</b><br>강당 컴퓨터</td><td class="u">${esc(base)}#${CONTEST}/present<br><span>${esc(CFG.nowLabel)} 표시, 발표 때 ${order} 공개</span></td><td>${qrSvg(`${base}#${CONTEST}/present`, 20)}</td></tr>
    </table>
    <h4>심사위원 명단 · PIN</h4>
    <table class="atb jt"><tr><th>#</th><th>심사위원</th><th>담임 학급 (심사 제외)</th><th>PIN</th><th>배부 확인</th></tr>
      ${js.map((j, i) => `<tr><td>${i + 1}</td><td>${esc(j.name)}</td><td>${j.homeroom ? esc(clsName(j.homeroom)) : "–"}</td><td class="mono"><b>${esc(fmtKey(S.keys[j.id]))}</b></td><td></td></tr>`).join("")}
    </table>
    <h4>채점 방식</h4>
    <ul class="al">
      <li>심사기준: ${crit} (100점)</li>
      <li>학급마다 <b>심사위원 모두의 총점 평균</b>을 냅니다 (최고·최저점 제외 없음). 동점이면 '${esc(CRIT.find(k => k.id === TIE)?.name || "")}' 평균이 높은 반이 앞섭니다.</li>
      <li>시상: ${CFG.awards.map(a => `${esc(a.name)} ${a.count}팀`).join(" · ")}</li>
    </ul>
    <h4>당일 진행 순서</h4>
    <ol class="al">
      <li>시작 전: 강당 컴퓨터에서 발표 화면을 열어 전체화면으로 띄우고, 심사위원께 QR 카드를 나눠 드린 뒤 <b>그 자리에서 바로 찍어</b> 이름이 맞는지 확인합니다.</li>
      <li>반 순서마다 관리자 화면 <b>진행 → ${esc(CFG.actLabel)}</b>를 누릅니다.</li>
      <li>마지막 반이 끝나면 진행 현황표에서 빠진 점수를 확인하고 <b>채점 마감</b> → <b>결과 백업 파일 받기</b>.</li>
      <li><b>결과</b> 탭에서 순위를 확인한 뒤(동점 표시 확인), <b>발표</b> 탭에서 한 단계씩 공개합니다.</li>
    </ol>
  </section>`;
  const subCard = !S.formUrl ? "" : `<div class="qcard">
    <div class="qh" style="background:#333"><span>${esc(CFG.title)}</span><span>학급 게시용</span></div>
    <div class="qn" style="font-size:19pt">우리 반 ${CONTEST === "video" ? "영상" : "공연"}을 소개해 주세요</div>
    <div class="qs">반 대표 한 명이 구글폼으로 제출하면 선생님 확인 후 심사위원 화면에 올라갑니다</div>
    <div class="qq">${qrSvg(S.formUrl, 44)}</div>
    <ol class="qo">
      <li>휴대폰 카메라로 QR을 찍어 구글폼을 엽니다.</li>
      <li>학급을 고르고 <b>제목·참여 인원·소개</b>를 적어 제출합니다.</li>
      <li>고칠 내용이 있으면 다시 제출하세요. 선생님이 최신 응답을 확인합니다.</li>
    </ol>
    <div class="qw">${esc(CFG.fileNote)}</div>
    <div class="qb">${esc(S.formUrl.replace(/^https?:\/\//, ""))}</div>
  </div>`;
  if (subCard && (!pages.length || pages.at(-1).length === 4)) pages.push([]);
  const last = pages.length - 1;
  const cardSheets = pages.map((p, i) => `<section class="sheet cards">${p.map(card).join("")}${i === last ? subCard : ""}</section>`).join("");
  return `<div class="ptools"><a href="#${CONTEST}/admin"><button class="btn ghost">← 관리자</button></a>
    <span class="muted grow">관리자용 1장 + 심사위원 카드 ${pages.length}장 (한 장에 4칸, 점선을 따라 자르세요${subCard ? " · 마지막 칸은 학급 게시용 구글폼 QR" : CFG.googleForm === false ? "" : " · 구글폼 주소를 저장하면 학급 게시용 QR도 들어갑니다"})</span>
    <button class="btn red" data-act="print">인쇄</button></div>${adminSheet}${cardSheets}`;
}

/* ---------------- 렌더 ---------------- */
function render(force) {
  const view = parseHash().view;
  if (fatal) { $app.innerHTML = topbar("연결 오류") + `<div class="wrap"><div class="banner err">${esc(fatal)}</div></div>`; return; }
  if (!loaded) { $app.innerHTML = `<div class="wrap"><p class="muted">불러오는 중…</p></div>`; return; }
  if (!force) {
    // 입력 중인 화면은 실시간 갱신으로 지우지 않음
    const ae = document.activeElement;
    if (ae && /INPUT|TEXTAREA|SELECT/.test(ae.tagName) && $app.contains(ae)) return;
    if ($app.querySelector("[data-keep]")) return;
  }
  document.body.classList.toggle("present", view === "present");
  document.body.classList.toggle("printing", view === "print");
  const y = window.scrollY;
  $app.innerHTML = view === "judge" ? viewJudge() : view === "admin" ? viewAdmin() : view === "present" ? viewPresent()
    : view === "print" ? viewPrint() : viewHome();
  window.scrollTo(0, y);
}

/* ---------------- 이벤트 ---------------- */
document.addEventListener("keydown", e => {
  if (e.key !== "Enter" || e.target.tagName === "TEXTAREA") return;
  const id = e.target.id;
  const act = id === "lp" ? "jlogin" : id === "ap" ? "alogin" : id === "ac2" ? "asetup" : null;
  if (act) document.querySelector(`[data-act="${act}"]`)?.click();
});
// 심사기준 편집 칸: 입력할 때마다 초안에 담아 둔다 (실시간 갱신으로 지워지지 않게)
document.addEventListener("input", e => {
  const el = e.target.closest?.("[data-cf]"); if (!el || !ui.crit) return;
  const f = el.dataset.cf;
  if (f === "tie") { ui.crit.tie = el.value; return; }
  const k = ui.crit.list.find(x => x.id === el.dataset.k); if (!k) return;
  k[f] = (f === "name" || f === "desc") ? el.value : el.value === "" ? "" : +el.value;
  // 화면 전체를 다시 그리지 않고 미리보기만 바꾼다 (다시 그리면 다음 칸 터치가 사라짐)
  const pv = document.querySelector(`[data-cpv="${k.id}"]`); if (pv) pv.textContent = critBtnText(k);
  const sm = document.getElementById("critSum"); if (sm) sm.textContent = ui.crit.list.reduce((a, x) => a + (+x.max || 0), 0) + "점";
  if (f === "name") { const o = document.querySelector(`[data-cf=tie] option[value="${k.id}"]`); if (o) o.textContent = el.value; }
});
// 브라우저는 사람이 한 번 누르기 전에는 소리를 막는다: 발표 화면을 누르면 소리를 미리 허락받아 둔다
function soundUnlock() {
  if (soundOn) return; const a = chime(); a.muted = true;
  a.play().then(() => { a.pause(); a.currentTime = 0; a.muted = false; soundOn = true; render(true); }).catch(() => { a.muted = false; });
}
document.addEventListener("pointerdown", () => { if (parseHash().view === "present") soundUnlock(); });
document.addEventListener("click", async e => {
  const b = e.target.closest("[data-act]"); if (!b || b.disabled) return;
  const a = b.dataset.act, cid = b.dataset.cid, jid = b.dataset.jid;
  const val = id => (document.getElementById(id)?.value || "").trim();
  const fe = document.activeElement; if (fe && fe !== b && /INPUT|TEXTAREA|SELECT/.test(fe.tagName) && !["jlogin", "alogin", "asetup", "chcode", "savec", "savej", "savesheet", "noticesend"].includes(a)) fe.blur();
  switch (a) {
    case "jlogin": return judgeLogin(val("lj"), val("lp"));
    case "open": ui.cid = cid; ui.draft = null; render(true); return window.scrollTo(0, 0);
    case "back": ui.cid = null; ui.draft = null; return render(true);
    case "pick": ui.draft.s[b.dataset.k] = +b.dataset.v; return render(true);
    case "submit": return submitScore();
    case "alogin": return adminLogin(val("ap"));
    case "asetup": return adminSetup(val("ac1"), val("ac2"));
    case "alogout": return adminLogout();
    case "chcode": { const c1 = val("nc1"), c2 = val("nc2"); await changeAdminCode(c1, c2); return render(true); }
    case "init": return initDefaults();
    case "tab": ui.tab = b.dataset.t; if (ui.tab === "crit") ui.crit = null; render(true); if (ui.tab === "classes" && S.sheetUrl && !ui.sheet.at && !ui.sheet.loading) loadSheet(); return;
    case "lock": return adm(() => W("pub/live/locked", !live().locked));
    case "cur": return adm(() => W("pub/live/current", live().current === cid ? "" : cid));
    case "mv": {
      const cl = classes(), i = cl.findIndex(c => c.id === cid), j = i + +b.dataset.d;
      if (j < 0 || j >= cl.length) return;
      const upd = {}; cl.splice(j, 0, cl.splice(i, 1)[0]); cl.forEach((c, k) => upd[`pub/classes/${c.id}/order`] = k + 1);
      return adm(() => U(upd));
    }
    case "row": ui.openRow = ui.openRow === cid ? null : cid; return render(true);
    case "showqr": ui.qrJid = jid; return render(true);
    case "hideqr": ui.qrJid = null; return render(true);
    case "noop": return;
    case "noticeok": { const n = notice(); if (n) localStorage.setItem(LS("noticeSeen"), String(n.ts)); ui.noticePop = null; return render(true); }
    case "noticepre": { const t = document.getElementById("noticeTxt"); if (t) { t.value = b.dataset.t; t.focus(); } return; }
    case "noticesend": {
      const t = val("noticeTxt"); if (!t) return toast("보낼 내용을 적어 주세요");
      await adm(() => W("pub/notice", { text: t.slice(0, 200), ts: Date.now() }), "모든 심사위원에게 공지를 보냈습니다");
      document.activeElement?.blur?.(); return render(true);
    }
    case "noticeclear": return adm(() => W("pub/notice", null), "공지를 내렸습니다");
    case "rev": return publishResults((live().reveal || 0) + +b.dataset.d);
    case "rev0": return publishResults(0);
    case "over": {
      const m = Math.min(30, Math.max(0, overMin(cid) + (+b.dataset.d)));
      return adm(() => W(`pub/penalty/${cid}`, m || null), m ? `${clsName(cid)}: ${m}분 초과, −${m * PER_MIN}점` : `${clsName(cid)}: 감점 없음`);
    }
    case "critadd": {
      const d = critDraft(); const used = new Set(d.list.map(k => k.id));
      const id = ["c1", "c2", "c3", "c4", "c5", "c6"].find(x => !used.has(x)); if (!id || hasScores()) return;
      d.list.push({ id, name: "새 항목", max: 10, min: 0, step: 1, desc: "" }); return render(true);
    }
    case "critdel": {
      const d = critDraft(); if (hasScores() || d.list.length <= 1) return;
      d.list = d.list.filter(k => k.id !== b.dataset.k); if (!d.list.some(k => k.id === d.tie)) d.tie = d.list[0].id; return render(true);
    }
    case "critreset": ui.crit = null; return render(true);
    case "critsave": {
      const d = critDraft(), locked = hasScores(), list = {};
      for (const k of d.list) {
        const name = String(k.name || "").trim().slice(0, 20), max = Math.round(+k.max), min = Math.round(+k.min), step = Math.round(+k.step);
        if (!name) return toast("항목 이름을 넣어 주세요");
        if (!(max >= 1 && max <= 100)) return toast(`'${name}' 배점은 1~100점으로 정해 주세요`, 3000);
        if (!(min >= 0 && min <= max)) return toast(`'${name}' 최저 버튼은 0~배점 사이로 정해 주세요`, 3000);
        if (!(step >= 1 && step <= 20)) return toast(`'${name}' 버튼 간격은 1~20으로 정해 주세요`, 3000);
        if (locked) { const old = CRIT.find(x => x.id === k.id); if (!old || +old.max !== max) return toast("점수가 이미 있어 배점을 바꿀 수 없습니다", 3000); }
        list[k.id] = { name, max, min, step, desc: String(k.desc || "").slice(0, 150) };
      }
      if (locked && Object.keys(list).length !== CRIT.length) return toast("점수가 이미 있어 항목을 추가·삭제할 수 없습니다", 3000);
      if (!confirm(`심사기준을 저장할까요? (총점 ${Object.values(list).reduce((a, k) => a + k.max, 0)}점) 모든 심사위원 화면에 바로 반영됩니다.`)) return;
      await adm(() => W("pub/crit", { list, tie: list[d.tie] ? d.tie : Object.keys(list)[0] }), "심사기준을 저장했습니다");
      ui.crit = null; return render(true);
    }
    case "backup": {
      const data = { contest: CONTEST, exportedAt: new Date().toISOString(), pub: S.pub, scores: S.scores, result: compute().ranked.map(r => ({ rank: r.rank, class: r.c.name, avg: r.avg, overMin: r.over, penalty: r.pen, final: r.fin, award: r.award || "" })) };
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob), link = document.createElement("a");
      link.href = url; link.download = `${CONTEST}-result-backup-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "")}.json`;
      document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      return;
    }
    case "savec": {
      const g = f => (document.querySelector(`[data-f="${f}"][data-cid="${cid}"]`)?.value || "").trim();
      await adm(() => U({ [`pub/classes/${cid}/name`]: (g("name") || cls(cid).name).slice(0, 30), [`pub/classes/${cid}/title`]: g("title").slice(0, 60),
        [`pub/classes/${cid}/members`]: g("members").replace(/\D/g, "").slice(0, 3), [`pub/classes/${cid}/desc`]: g("desc").slice(0, 300) }), "저장했습니다");
      document.activeElement?.blur(); return render(true);
    }
    case "savesheet": {
      const fu = val("formUrl"); let su = val("sheetUrl");
      // 공유 링크(…/d/<ID>/edit)는 CSV 내보내기 주소로 바꾼다. 웹에 게시한 주소(/d/e/…)는 그대로 쓴다
      const sm = su.match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/);
      if (sm && !/\/gviz\//.test(su)) { const gid = (su.match(/[#&?]gid=(\d+)/) || [])[1]; su = `https://docs.google.com/spreadsheets/d/${sm[1]}/gviz/tq?tqx=out:csv${gid ? "&gid=" + gid : ""}`; }
      if (su && !/^https:\/\/docs\.google\.com\/spreadsheets\//.test(su)) return toast("응답 시트 주소는 https://docs.google.com/spreadsheets/ 로 시작해야 합니다", 3000);
      if (su && !/output=csv|out:csv/.test(su)) toast("주소에 output=csv 가 없습니다. 웹에 게시할 때 CSV 형식을 골랐는지 확인해 주세요.", 3500);
      if (fu && !/^https:\/\/(docs\.google\.com\/forms\/|forms\.gle\/)/.test(fu)) return toast("구글폼 주소는 https://forms.gle/ 또는 https://docs.google.com/forms/ 로 시작해야 합니다", 3000);
      await adm(() => U({ "secret/sheet": su || null, "secret/form": fu || null }), "저장했습니다");
      document.activeElement?.blur(); S.sheetUrl = su; ui.sheet = { rows: [], unmatched: [], at: 0 }; render(true);
      if (su) loadSheet(); return;
    }
    case "loadsheet": return loadSheet();
    case "applyrow": {
      const r = ui.sheet.rows.find(x => x.key === b.dataset.k && x.cid === cid); if (!r) return;
      return adm(() => U({ [`pub/classes/${cid}/title`]: r.title, [`pub/classes/${cid}/members`]: r.members, [`pub/classes/${cid}/desc`]: r.desc, [`pub/classes/${cid}/appliedKey`]: r.key }), `${clsName(cid)}에 반영했습니다`);
    }
    case "applyall": {
      const upd = {}; let n = 0;
      classes().forEach(c => {
        const rs = ui.sheet.rows.filter(x => x.cid === c.id), k = rs.findIndex(x => x.key === c.appliedKey);
        if (rs.length - 1 > k) { const r = rs.at(-1); n++;
          Object.assign(upd, { [`pub/classes/${c.id}/title`]: r.title, [`pub/classes/${c.id}/members`]: r.members, [`pub/classes/${c.id}/desc`]: r.desc, [`pub/classes/${c.id}/appliedKey`]: r.key }); }
      });
      if (!n || !confirm(`${n}개 반의 학급 정보를 구글폼 최신 응답으로 바꿀까요?`)) return;
      return adm(() => U(upd), `${n}개 반에 반영했습니다`);
    }
    case "ackrow": {
      const rs = ui.sheet.rows.filter(x => x.cid === cid); if (!rs.length) return;
      return adm(() => W(`pub/classes/${cid}/appliedKey`, rs.at(-1).key));
    }
    case "headview": ui.headView = !ui.headView; return render(true);
    case "headchk": {
      const on = !jdg(jid)?.head;
      if (on && !confirm(`${jdg(jid).name} 선생님 휴대폰에서 전체 합계와 순위를 볼 수 있게 할까요?`)) return render(true);
      return adm(() => W(`pub/judges/${jid}/head`, on ? true : null), on ? "합계 보기 권한을 주었습니다" : "합계 보기 권한을 거두었습니다");
    }
    case "savej": {
      const g = f => (document.querySelector(`[data-jf="${f}"][data-jid="${jid}"]`)?.value || "").trim();
      const name = g("name").slice(0, 30), hr = g("homeroom");
      if (!name) return toast("이름을 입력해 주세요");
      const upd = { [`pub/judges/${jid}/name`]: name, [`pub/judges/${jid}/homeroom`]: hr };
      if (hr && scoreOf(hr, jid)) upd[`scores/${jid}/${hr}`] = null; // 담임 반이 된 학급의 점수는 제거
      await adm(() => U(upd), "저장했습니다");
      document.activeElement?.blur(); return render(true);
    }
    case "addj": {
      const id = "j" + Date.now().toString(36);
      return adm(() => U({ [`pub/judges/${id}`]: { name: "새 심사위원", homeroom: "", order: 50 }, [`secret/keys/${id}`]: genKey() }));
    }
    case "delj":
      if (!confirm(`${jdg(jid).name} 심사위원을 삭제할까요? 이 분이 넣은 점수도 함께 지워집니다.`)) return;
      return adm(() => U({ [`pub/judges/${jid}`]: null, [`secret/keys/${jid}`]: null, [`scores/${jid}`]: null, [`binds/${jid}`]: null }));
    case "newkey":
      if (!confirm(`${jdg(jid).name}의 PIN을 새로 만들까요? 예전 카드와 연결된 휴대폰은 바로 막힙니다. 점수는 그대로 남습니다.`)) return;
      return adm(() => U({ [`secret/keys/${jid}`]: genKey(), [`binds/${jid}`]: null }), "새 PIN을 만들었습니다. 카드를 다시 인쇄해 주세요.");
    case "unbind":
      if (!confirm(`${jdg(jid).name}의 휴대폰 연결을 해제할까요? 같은 카드를 다른 휴대폰에서 찍을 수 있게 됩니다.`)) return;
      return adm(() => W(`binds/${jid}`, null), "연결을 해제했습니다");
    case "allkeys": {
      if (!confirm("모든 심사위원의 PIN을 새로 만들까요? 이미 나눠 준 카드는 전부 쓸 수 없게 됩니다.")) return;
      const upd = { binds: null }; judges().forEach(j => upd[`secret/keys/${j.id}`] = genKey());
      return adm(() => U(upd), "모든 PIN을 새로 만들었습니다. 카드를 다시 인쇄해 주세요.");
    }
    case "wipe":
      if (!confirm("모든 점수와 시간 초과 감점을 삭제할까요? 되돌릴 수 없습니다. (학급·심사위원·심사기준은 남습니다)")) return;
      return adm(() => U({ scores: null, "pub/penalty": null, "pub/live/reveal": 0, "pub/live/locked": false, "pub/live/current": null, "pub/results": null }), "점수를 모두 지웠습니다");
    case "print": return window.print();
    case "fs": soundUnlock(); return document.documentElement.requestFullscreen?.();
    case "soundon": soundUnlock(); return;
    case "chime": return adm(() => W("pub/live/chime", Date.now()), "강당 발표 화면에서 종을 울립니다");
    case "chimehere": return playChime().catch(() => toast("소리를 재생하지 못했습니다"));
  }
});
