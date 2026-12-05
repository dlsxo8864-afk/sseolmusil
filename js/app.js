// 썰무실 익명 대화 v1.0 — 사내 메신저처럼 하나씩 묻고(한 줄 제목 → 분류 → 사연 → 각색 동의 → 닉네임) 구글 시트에 저장
const LOCAL = ["127.0.0.1", "localhost"].includes(location.hostname);
const API = LOCAL ? "/api" : "https://script.google.com/macros/s/AKfycbw1NkUC9OzABdCw-YjChbsF3XRLbfBdIdk1c1ssa1ksRuP4LqEW393gOCjDqtYeE56a/exec";
const CATS = ["연애·썸", "상사", "동료", "신입·면접", "퇴사·이직", "연봉·승진", "회식·행사", "기타"];
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
const $ = (id) => document.getElementById(id);
const chat = $("chat"), say = $("say"), send = $("send"), composer = $("composer"), count = $("count");
const pad = (n) => String(n).padStart(4, "0");
const sleep = (ms) => new Promise((r) => setTimeout(r, REDUCED ? Math.min(ms, 120) : ms));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const cid = localStorage.getItem("sm_cid") || (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2));
localStorage.setItem("sm_cid", cid);

let S, run = 0; // S = 지금 대화의 답, run = 처음부터 다시 누르면 앞 대화의 남은 연출을 끊는 번호

async function call(body) {
  const r = await fetch(API, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}

// ── 말풍선 ──
function down() { chat.scrollTop = chat.scrollHeight; }
function add(html, cls = "") { const d = document.createElement("div"); d.className = cls; d.innerHTML = html; chat.append(d); down(); return d; }
function markRead() { chat.querySelectorAll(".read:not(.gone)").forEach((r) => r.classList.add("gone")); }
async function bot(text, my, unread = false) {
  if (my !== run) return false;
  if (!unread) markRead(); // 전송 실패 안내 때는 '1'을 남긴다(아직 안 읽힘)
  const t = add(`<div class="b typing" aria-label="입력 중"><i></i><i></i><i></i></div>`, "row");
  await sleep(Math.min(1300, 360 + text.length * 16));
  t.remove();
  if (my !== run) return false;
  add(`<div class="b">${text}</div>`, "row");
  return true;
}
function me(text) { add(`<span class="read" aria-label="안 읽음">1</span><div class="b">${esc(text)}</div>`, "row me"); }
function chips(list, onPick) {
  const box = add(list.map((c, i) => `<button type="button" class="chip${c.main ? " main" : ""}" data-i="${i}">${esc(c.label)}</button>`).join(""), "chips");
  box.addEventListener("click", (e) => {
    const b = e.target.closest(".chip");
    if (!b || box.getAttribute("aria-disabled") === "true") return;
    box.setAttribute("aria-disabled", "true");
    onPick(list[Number(b.dataset.i)]);
  });
  return box;
}

// ── 입력 줄 ──
let mode = "off";
function setMode(m, ph = "") {
  mode = m;
  composer.classList.toggle("off", m === "off");
  say.disabled = m === "off";
  say.placeholder = ph || (m === "off" ? "위에서 골라 주세요" : "");
  say.maxLength = m === "story" ? 2000 : m === "nick" ? 20 : 40;
  say.setAttribute("enterkeyhint", m === "story" ? "enter" : "send");
  count.hidden = m !== "story";
  fit(); upd();
  if (m !== "off" && !matchMedia("(pointer: coarse)").matches) say.focus({ preventScroll: true });
}
function fit() { say.style.height = "auto"; say.style.height = Math.min(say.scrollHeight, 9.5 * 16) + "px"; }
function upd() {
  const n = say.value.trim().length;
  send.disabled = mode === "off" || n === 0;
  if (mode === "story") { count.textContent = `${n}자${n < 30 ? " · 30자 이상" : ""}`; count.classList.toggle("warn", n > 0 && n < 30); }
}
say.addEventListener("input", () => { fit(); upd(); });
say.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing && mode !== "story") { e.preventDefault(); composer.requestSubmit(); }
});
composer.addEventListener("submit", (e) => { e.preventDefault(); if (!send.disabled) answer(say.value.trim()); });

// ── 대화 흐름 ──
const REACT = ["헉, 진짜요?", "어머…", "와, 그건 못 참죠.", "그런 일이 있었어요?"];
async function answer(v) {
  const my = run;
  if (mode === "title") {
    if (v.length < 2) return void bot("조금만 더 적어 주세요. 한 줄이면 돼요.", my);
    S.title = v.replace(/\s+/g, " "); say.value = ""; setMode("off"); me(S.title); $("restart").hidden = false;
    if (!await bot(REACT[Math.floor(Math.random() * REACT.length)] + " 어느 쪽 이야기예요?", my)) return;
    chips(CATS.map((c) => ({ label: c })), async (c) => { S.cat = c.label; me(c.label); await askStory(my); });
  } else if (mode === "story") {
    if (v.length < 30) return void bot(`조금만 더 들려주세요. 지금 ${v.length}자예요 (30자 이상).`, my);
    S.story = v; say.value = ""; setMode("off");
    me(v.length > 140 ? v.slice(0, 140) + `… (전체 ${v.length}자)` : v);
    if (!await bot("끝까지 읽었어요.", my)) return;
    if (!await bot("영상으로 만들 땐 <strong>사람과 회사를 알아볼 수 없게 바꿔서</strong> 각색해요.\n이 사연, 썰무실 영상에 써도 될까요?", my)) return;
    chips([{ label: "네, 각색해서 써도 돼요", main: true, v: true }, { label: "아직은 아니에요", v: false }], async (c) => {
      me(c.label);
      if (!c.v) {
        await bot("괜찮아요. 적어 주신 건 보내지 않았어요.\n마음이 바뀌면 언제든 다시 들러 주세요.", my);
        chips([{ label: "처음부터 다시" }], () => restart());
        return;
      }
      S.agree = true;
      if (!await bot("닉네임을 남기시겠어요? <strong>(선택)</strong>", my)) return;
      const skip = chips([{ label: "건너뛰기" }], () => { setMode("off"); me("건너뛰기"); confirm(my); });
      setMode("nick", "닉네임 (선택)");
      S._skip = skip;
    });
  } else if (mode === "nick") {
    S.nick = v.slice(0, 20); say.value = ""; setMode("off");
    if (S._skip) S._skip.setAttribute("aria-disabled", "true");
    me(S.nick); confirm(my);
  }
}
async function askStory(my) {
  if (!await bot("무슨 일이 있었는지 들려주세요.\n언제, 누가, 어떻게 — 편하게 적으면 돼요.", my)) return;
  if (!await bot("<strong>이름·회사 이름·연락처는 빼고</strong> 적어 주세요.", my)) return;
  setMode("story", "있었던 일을 적어 주세요 (30자 이상)");
}
async function confirm(my) {
  if (!await bot("이렇게 보낼게요.", my)) return;
  const c = add(`<h2>보낼 내용</h2><dl>
    <div><dt>제목</dt><dd>${esc(S.title)}</dd></div><div><dt>분류</dt><dd>${esc(S.cat)}</dd></div>
    <div><dt>사연</dt><dd><details class="full"><summary>사연 보기 · ${S.story.length}자</summary><p>${esc(S.story)}</p></details></dd></div><div><dt>닉네임</dt><dd>${esc(S.nick || "익명")}</dd></div></dl>
    <button type="button" class="go">보내기</button>`, "card");
  c.querySelector(".go").addEventListener("click", (e) => submit(e.currentTarget, my));
}
async function submit(btn, my) {
  btn.disabled = true; btn.textContent = "보내는 중…";
  if (!btn.dataset.sent) { btn.dataset.sent = "1"; me("이대로 보낼게요"); }
  try {
    const d = await call({ r: "submit", title: S.title, cat: S.cat, story: S.story, nick: S.nick || "", agree: true, hp: $("hp").value, cid, ua: navigator.userAgent.slice(0, 60) });
    if (d.ok) {
      btn.textContent = "보냈어요";
      await sleep(700);
      if (!await bot("잘 받았어요. 꼭 읽어 볼게요.", my)) return;
      const when = new Date();
      const z = (n) => String(n).padStart(2, "0");
      const rec = { no: d.no, title: S.title, cat: S.cat, time: `${when.getFullYear()}.${z(when.getMonth() + 1)}.${z(when.getDate())} ${z(when.getHours())}:${z(when.getMinutes())}` };
      localStorage.setItem("sm_last", JSON.stringify(rec));
      markRead();
      add(`<span class="lan" aria-hidden="true"></span><div class="k">SSEOL OFFICE · 출입증</div><div class="n">No. <i>${pad(d.no)}</i></div>
        <div class="t">${esc(rec.title)}</div><div class="m">${esc(rec.cat)} · ${rec.time} 접수</div>`, "pass");
      const a = add(`<button type="button" class="p">다른 썰 보내기</button><a class="s" href="https://www.youtube.com/@sseolmusil/shorts" target="_blank" rel="noopener">썰무실 보러 가기</a>`, "after");
      a.querySelector(".p").addEventListener("click", () => restart());
      return;
    }
    if (d.error === "dup") {
      btn.textContent = "이미 받은 사연이에요";
      if (await bot(`이 사연은 이미 받았어요${d.no ? ` (No. ${pad(d.no)})` : ""}. 다른 이야기도 들려주세요.`, my)) chips([{ label: "처음부터 다시" }], () => restart());
    } else if (d.error === "rate") {
      btn.disabled = false; btn.textContent = "다시 보내기";
      await bot("잠깐 쉬었다가 다시 보내 주세요. (한 기기에서 10분에 3건까지)", my);
    } else {
      btn.textContent = "보내지 못했어요";
      if (await bot("앗, 적은 내용에 문제가 있어요. 처음부터 다시 해 볼까요?", my)) chips([{ label: "처음부터 다시" }], () => restart());
    }
  } catch {
    btn.disabled = false; btn.textContent = "다시 보내기";
    await bot("앗, 전송이 안 됐어요. 인터넷 연결을 확인하고 '다시 보내기'를 눌러 주세요.", my, true);
  }
}

// ── 시작 ──
async function start(first) {
  const my = ++run;
  S = { title: "", cat: "", story: "", nick: "", agree: false };
  chat.innerHTML = "";
  setMode("off");
  const now = new Date();
  const h = now.getHours();
  add(`${h < 12 ? "오전" : "오후"} ${((h + 11) % 12) + 1}:${String(now.getMinutes()).padStart(2, "0")}`, "time");
  add("익명이에요. 연락처는 받지 않아요.\n이름·회사명은 빼고 적어 주세요.", "sys");
  try {
    const last = JSON.parse(localStorage.getItem("sm_last") || "null");
    if (last && last.no) add(`지난번에 보낸 사연 No. ${pad(last.no)} · 「${esc(last.title)}」 잘 받았어요.`, "sys");
  } catch {}
  if (first) call({ r: "stats" }).then((d) => { if (d && d.ok && d.total > 0 && my === run) { const s = document.createElement("div"); s.className = "sys"; s.textContent = `지금까지 털어놓은 썰 ${d.total.toLocaleString("ko-KR")}개`; chat.children[1]?.after(s); } }).catch(() => {});
  if (!await bot("회사에선 말 못 한 썰, 여기선 말해도 돼요.", my)) return;
  if (!await bot("어떤 일이었는지 <strong>한 줄로</strong> 먼저 들려주세요.\n예) 퇴근 5분 전에 팀장님이 회의를 잡았어요", my)) return;
  setMode("title", "한 줄로 적어 주세요");
}
function restart() { say.value = ""; $("restart").hidden = true; start(false); }
$("restart").addEventListener("click", restart);
start(true);
