// 썰무실 익명 대화 v1.1 — 제미나이 대화형 수집(제목·분류·사연·각색 동의·닉네임·확인 및 고치기) 후 구글 시트에 저장
const LOCAL = ["127.0.0.1", "localhost"].includes(location.hostname);
const API = LOCAL ? "/api" : "https://script.google.com/macros/s/AKfycby6ZmvzwHKK8qZ8wEehbfEaYp3-Lcn5SGnw-8N6Qw5jrjjzr3ElGPr5ikYazVO0Bjyn/exec";
const CATS = ["연애·썸", "상사", "동료", "신입·면접", "퇴사·이직", "연봉·승진", "회식·행사", "기타"];
const EDITABLE = ["title", "cat", "story", "nick"];
const PLACEHOLDERS = {
  title: "한 줄로 적어 주세요",
  cat: "고르거나 적어 주세요",
  story: "있었던 일을 적어 주세요 (30자 이상)",
  agree: "고르거나 적어 주세요",
  nick: "닉네임 (선택)",
  confirm: "고칠 게 있으면 말해 주세요",
};
const EDIT_PROMPTS = {
  title: "새 제목을 한 줄로 적어 주세요.",
  cat: "어느 쪽 이야기로 바꿀까요?",
  story: "사연을 처음부터 다시 적어 주세요. 지금 적힌 건 바뀌어요.",
  nick: "새 닉네임을 적어 주세요. 없애려면 건너뛰기를 눌러 주세요.",
};
const REACT = ["헉, 진짜요?", "어머…", "와, 그건 못 참죠.", "그런 일이 있었어요?"];
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
const $ = (id) => document.getElementById(id);
const chat = $("chat"), say = $("say"), send = $("send"), composer = $("composer"), count = $("count");
// 12-06 법 점검 보완: 만 14세 이상 확인과 AI(구글 Gemini) 전송·개인정보 수집·이용 동의는 대화 시작 전에 받는다(첫 메시지부터 서버→Gemini 로 가므로).
// 영상 각색 동의는 지금처럼 대화 끝에서. 같은 페이지 안에서 '처음부터'를 눌러도 다시 묻지 않는다.
let consented = false;
const pad = (n) => String(n).padStart(4, "0");
const sleep = (ms) => new Promise((r) => setTimeout(r, REDUCED ? Math.min(ms, 120) : ms));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const stripTags = (s) => String(s).replace(/<[^>]*>/g, "");
const cid = localStorage.getItem("sm_cid") || (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2));
localStorage.setItem("sm_cid", cid);

// 대화 상태: S = 수집 칸, editing = 고치는 중인 칸, history = 평문 대화 기록, run = 재시작 식별 번호
const history = [];
let S = emptySlots();
let editing = "";
let run = 0;
let mode = "off";

function emptySlots() {
  return { title: "", cat: "", story: "", agree: null, nick: "", nickDone: false };
}

function normalizeSlots(raw = {}) {
  return {
    title: typeof raw.title === "string" ? raw.title : "",
    cat: typeof raw.cat === "string" ? raw.cat : "",
    story: typeof raw.story === "string" ? raw.story : "",
    agree: raw.agree === true ? true : raw.agree === false ? false : null,
    nick: typeof raw.nick === "string" ? raw.nick : "",
    nickDone: Boolean(raw.nickDone),
  };
}

// 서버(Code.gs next_)와 같은 단계 계산
function calcStep() {
  if (EDITABLE.includes(editing)) return editing;
  if (!S.title) return "title";
  if (!S.cat) return "cat";
  if (S.story.length < 30) return "story";
  if (S.agree === null) return "agree";
  if (S.agree === false) return "declined";
  if (!S.nickDone) return "nick";
  return "confirm";
}

function logChat(who, text) {
  const clean = stripTags(text).trim();
  if (clean) history.push({ who, text: clean.slice(0, 300) });
}

async function call(body) {
  const r = await fetch(API, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}

// ── 말풍선·단추 묶음 ──
function down() { chat.scrollTop = chat.scrollHeight; }

function add(html, cls = "") {
  const d = document.createElement("div");
  d.className = cls;
  d.innerHTML = html;
  chat.append(d);
  down();
  return d;
}

// 모델 답장은 반드시 글자로만 넣는다 (innerHTML 금지)
function addBotPlain(text) {
  const row = document.createElement("div");
  row.className = "row";
  const b = document.createElement("div");
  b.className = "b";
  b.textContent = text;
  row.append(b);
  chat.append(row);
  down();
}

function markRead() {
  chat.querySelectorAll(".read:not(.gone)").forEach((r) => r.classList.add("gone"));
}

// 정해 둔 시스템·안내 문장 전용 말풍선
async function bot(html, my, unread = false) {
  if (my !== run) return false;
  if (!unread) markRead(); // 전송 실패 안내 때는 '1'을 남긴다(아직 안 읽힘)
  const t = add(`<div class="b typing" aria-label="입력 중"><i></i><i></i><i></i></div>`, "row");
  await sleep(Math.min(1300, 360 + stripTags(html).length * 16));
  t.remove();
  if (my !== run) return false;
  add(`<div class="b">${html}</div>`, "row");
  logChat("bot", html);
  return true;
}

// 이미 입력 중 점을 보여 준 직후(fallback 첫 줄) 바로 정해 둔 문장을 띄울 때 사용
function botNow(html) {
  markRead();
  add(`<div class="b">${html}</div>`, "row");
  logChat("bot", html);
}

function me(text) {
  const row = document.createElement("div");
  row.className = "row me";
  const r = document.createElement("span");
  r.className = "read";
  r.setAttribute("aria-label", "안 읽음");
  r.textContent = "1";
  const b = document.createElement("div");
  b.className = "b";
  b.textContent = text;
  row.append(r, b);
  chat.append(row);
  down();
}

// 앞선 단추 묶음과 확인 카드를 모두 잠근다
function lockControls() {
  chat.querySelectorAll(".chips, .card").forEach((el) => {
    el.setAttribute("aria-disabled", "true");
    el.querySelectorAll("button").forEach((b) => { b.disabled = true; });
  });
}

function chips(list, onPick) {
  lockControls();
  const box = add(
    list.map((c, i) => `<button type="button" class="chip${c.main ? " main" : ""}" data-i="${i}">${esc(c.label)}</button>`).join(""),
    "chips"
  );
  box.addEventListener("click", (e) => {
    const b = e.target.closest(".chip");
    if (!b || b.disabled || box.getAttribute("aria-disabled") === "true") return;
    lockControls();
    onPick(list[Number(b.dataset.i)]);
  });
  return box;
}

// ── 입력 줄 ──
function setMode(m, ph = "") {
  mode = m;
  const off = m === "off";
  composer.classList.toggle("off", off);
  say.disabled = off;
  say.placeholder = ph || PLACEHOLDERS[m] || (off ? "잠시만 기다려 주세요" : "");
  say.maxLength = 2000;
  say.setAttribute("enterkeyhint", m === "story" ? "enter" : "send");
  count.hidden = m !== "story";
  fit();
  upd();
  if (!off && !matchMedia("(pointer: coarse)").matches) say.focus({ preventScroll: true });
}

function fit() {
  say.style.height = "auto";
  say.style.height = Math.min(say.scrollHeight, 9.5 * 16) + "px";
}

function upd() {
  const n = say.value.trim().length;
  send.disabled = mode === "off" || n === 0;
  if (mode === "story") {
    count.textContent = `${n}자${n < 30 ? " · 30자 이상" : ""}`;
    count.classList.toggle("warn", n > 0 && n < 30);
  }
}

say.addEventListener("input", () => { fit(); upd(); });
say.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing && mode !== "story") {
    e.preventDefault();
    composer.requestSubmit();
  }
});
composer.addEventListener("submit", (e) => {
  e.preventDefault();
  if (!send.disabled) sendChat(say.value.trim());
});

// ── 대화 흐름 ──
async function sendChat(raw) {
  if (!raw || mode === "off") return;
  const my = run;
  const msg = raw.slice(0, 2000);
  const cur = calcStep();
  say.value = "";
  setMode("off");
  lockControls();
  $("restart").hidden = false;

  me(cur === "story" && msg.length > 140 ? `${msg.slice(0, 140)}… (전체 ${msg.length}자)` : msg);
  logChat("me", msg);

  const typingRow = add(`<div class="b typing" aria-label="입력 중"><i></i><i></i><i></i></div>`, "row");
  const waitMin = sleep(600);
  let res = null;
  try {
    res = await call({
      r: "chat",
      consent: consented,
      cid,
      hp: $("hp").value,
      editing,
      slots: S,
      history: history.slice(-10).map((h) => ({ who: h.who, text: h.text.slice(0, 300) })),
      message: msg,
    });
  } catch {
    res = null;
  }
  await waitMin;
  typingRow.remove();
  if (my !== run) return;

  if (res && res.ok) {
    markRead();
    const reply = typeof res.reply === "string" ? res.reply.trim() : "";
    if (reply) {
      addBotPlain(reply);
      logChat("bot", reply);
    }
    if (res.slots && typeof res.slots === "object") S = normalizeSlots(res.slots);
    editing = typeof res.editing === "string" && EDITABLE.includes(res.editing) ? res.editing : "";
    renderStep(res.step || calcStep(), my);
    return;
  }

  await fallback(msg, my);
}

// 서버 실패·오프라인 시 v1.0 정해 둔 흐름으로 처리
async function fallback(msg, my) {
  const cur = calcStep();
  if (cur === "title") {
    if (msg.length < 2) {
      botNow("조금만 더 적어 주세요. 한 줄이면 돼요.");
      renderStep(calcStep(), my);
      return;
    }
    S.title = msg.replace(/\s+/g, " ");
    editing = "";
    const next = calcStep();
    if (next === "cat") {
      botNow(`${REACT[Math.floor(Math.random() * REACT.length)]} 어느 쪽 이야기예요?`);
    } else if (next === "confirm") {
      botNow("이렇게 보낼게요.");
    }
    renderStep(next, my);
    return;
  }

  if (cur === "story") {
    if (msg.length < 30) {
      botNow(`조금만 더 들려주세요. 지금 ${msg.length}자예요 (30자 이상).`);
      renderStep("story", my);
      return;
    }
    S.story = msg;
    editing = "";
    const next = calcStep();
    if (next === "agree") {
      botNow("끝까지 읽었어요.");
      if (!await bot("영상으로 만들 땐 <strong>사람과 회사를 알아볼 수 없게 바꿔서</strong> 각색해요.\n이 사연, 썰무실 영상에 써도 될까요?", my)) return;
    } else if (next === "confirm") {
      botNow("이렇게 보낼게요.");
    }
    renderStep(next, my);
    return;
  }

  if (cur === "nick") {
    S.nick = msg.slice(0, 20);
    S.nickDone = true;
    editing = "";
    const next = calcStep();
    if (next === "confirm") botNow("이렇게 보낼게요.");
    renderStep(next, my);
    return;
  }

  if (cur === "cat" || cur === "agree") {
    botNow("아래에서 골라 주세요.");
    renderStep(cur, my);
    return;
  }

  botNow("아래 카드에서 '고치기'나 '보내기'를 눌러 주세요.");
  renderStep(cur, my);
}

// ── 고르기 단추 동작(네트워크 미사용) ──
async function pickCat(label, my) {
  $("restart").hidden = false;
  setMode("off");
  S.cat = label;
  editing = "";
  me(label);
  logChat("me", label);
  const next = calcStep();
  if (next === "story") {
    if (!await bot("무슨 일이 있었는지 들려주세요.\n언제, 누가, 어떻게 — 편하게 적으면 돼요.", my)) return;
    if (!await bot("<strong>이름·회사 이름·연락처는 빼고</strong> 적어 주세요.", my)) return;
  } else if (next === "confirm") {
    if (!await bot("이렇게 보낼게요.", my)) return;
  }
  renderStep(next, my);
}

async function pickAgree(choice, my) {
  $("restart").hidden = false;
  setMode("off");
  me(choice.label);
  logChat("me", choice.label);
  if (!choice.v) {
    S.agree = false;
    if (!await bot("괜찮아요. 적어 주신 건 보내지 않았어요.\n마음이 바뀌면 언제든 다시 들러 주세요.", my)) return;
    renderStep("declined", my);
    return;
  }
  S.agree = true;
  const next = calcStep();
  if (next === "nick") {
    if (!await bot("닉네임을 남기시겠어요? <strong>(선택)</strong>", my)) return;
  } else if (next === "confirm") {
    if (!await bot("이렇게 보낼게요.", my)) return;
  }
  renderStep(next, my);
}

async function pickSkip(my) {
  $("restart").hidden = false;
  setMode("off");
  S.nick = "";
  S.nickDone = true;
  editing = "";
  me("건너뛰기");
  logChat("me", "건너뛰기");
  const next = calcStep();
  if (next === "confirm") {
    if (!await bot("이렇게 보낼게요.", my)) return;
  }
  renderStep(next, my);
}

// ── 단계별 화면 그리기 ──
function renderStep(step, my) {
  if (my !== run) return;
  if (step === "cat") {
    chips(CATS.map((c) => ({ label: c })), (c) => pickCat(c.label, my));
    setMode("cat");
  } else if (step === "agree") {
    chips(
      [
        { label: "네, 각색해서 써도 돼요", main: true, v: true },
        { label: "아직은 아니에요", v: false },
      ],
      (c) => pickAgree(c, my)
    );
    setMode("agree");
  } else if (step === "nick") {
    chips([{ label: "건너뛰기" }], () => pickSkip(my));
    setMode("nick");
  } else if (step === "confirm") {
    renderCard(my);
    setMode("confirm");
  } else if (step === "declined") {
    chips([{ label: "처음부터 다시" }], () => restart());
    setMode("off", "대화가 끝났어요");
  } else if (step === "story") {
    setMode("story");
  } else {
    setMode("title");
  }
}

// ── 확인 카드·고치기·제출 ──
function renderCard(my) {
  lockControls();
  const c = add(
    `<h2>보낼 내용</h2><dl>
    <div><dt>제목</dt><dd>${esc(S.title)}</dd><button type="button" class="fix" data-k="title">고치기</button></div>
    <div><dt>분류</dt><dd>${esc(S.cat)}</dd><button type="button" class="fix" data-k="cat">고치기</button></div>
    <div><dt>사연</dt><dd><details class="full"><summary>사연 보기 · ${S.story.length}자</summary><p>${esc(S.story)}</p></details></dd><button type="button" class="fix" data-k="story">고치기</button></div>
    <div><dt>닉네임</dt><dd>${esc(S.nick || "익명")}</dd><button type="button" class="fix" data-k="nick">고치기</button></div></dl>
    <div class="consent">
      <p class="use">사연은 대가 없이, 사람·회사를 알아볼 수 없게 각색해 썰무실 영상과 홍보에 쓰일 수 있어요. 본인이 겪었거나 들은 이야기만 보내 주세요. 영상 공개 전에는 쓰지 말라고 요청할 수 있어요. · <a href="privacy.html" target="_blank" rel="noopener">개인정보 처리방침</a></p>
    </div>
    <button type="button" class="go">보내기</button>`,
    "card"
  );
  c.addEventListener("click", (e) => {
    if (c.getAttribute("aria-disabled") === "true") return;
    const fixBtn = e.target.closest(".fix");
    if (fixBtn && !fixBtn.disabled) {
      startEdit(fixBtn.dataset.k, my);
      return;
    }
    const goBtn = e.target.closest(".go");
    if (goBtn && !goBtn.disabled) submit(goBtn, c, my);
  });
}

async function startEdit(field, my) {
  if (!EDITABLE.includes(field)) return;
  $("restart").hidden = false;
  setMode("off");
  lockControls();
  editing = field;
  if (!await bot(EDIT_PROMPTS[field], my)) return;
  renderStep(field, my);
}

async function submit(btn, card, my) {
  if (!consented) return; // 시작 전 동의 없이는 보낼 수 없음(화면상 도달 불가 — 방어)
  setMode("off");
  btn.disabled = true;
  btn.textContent = "보내는 중…";
  card.querySelectorAll(".fix").forEach((b) => { b.disabled = true; });
  if (!btn.dataset.sent) {
    btn.dataset.sent = "1";
    me("이대로 보낼게요");
    logChat("me", "이대로 보낼게요");
  }
  try {
    const d = await call({
      r: "submit",
      title: S.title,
      cat: S.cat,
      story: S.story,
      nick: S.nick || "",
      agree: true,
      privacy: consented,
      hp: $("hp").value,
      cid,
    });
    if (my !== run) return;
    if (d.ok) {
      card.setAttribute("aria-disabled", "true");
      btn.textContent = "보냈어요";
      await sleep(700);
      if (!await bot("잘 받았어요. 꼭 읽어 볼게요.", my)) return;
      const when = new Date();
      const z = (n) => String(n).padStart(2, "0");
      const rec = {
        no: d.no,
        title: S.title,
        cat: S.cat,
        time: `${when.getFullYear()}.${z(when.getMonth() + 1)}.${z(when.getDate())} ${z(when.getHours())}:${z(when.getMinutes())}`,
      };
      localStorage.setItem("sm_last", JSON.stringify(rec));
      markRead();
      add(
        `<span class="lan" aria-hidden="true"></span><div class="k">SSEOL OFFICE · 출입증</div><div class="n">No. <i>${esc(pad(d.no))}</i></div>
        <div class="t">${esc(rec.title)}</div><div class="m">${esc(rec.cat)} · ${rec.time} 접수</div>`,
        "pass"
      );
      const a = add(
        `<button type="button" class="p">다른 썰 보내기</button><a class="s" href="https://www.youtube.com/@sseolmusil/shorts" target="_blank" rel="noopener">썰무실 보러 가기</a>`,
        "after"
      );
      a.querySelector(".p").addEventListener("click", () => restart());
      setMode("off", "접수가 완료되었어요");
      return;
    }
    if (d.error === "dup") {
      card.setAttribute("aria-disabled", "true");
      btn.textContent = "이미 받은 사연이에요";
      if (await bot(`이 사연은 이미 받았어요${d.no ? ` (No. ${esc(pad(d.no))})` : ""}. 다른 이야기도 들려주세요.`, my)) {
        chips([{ label: "처음부터 다시" }], () => restart());
      }
    } else if (d.error === "rate") {
      btn.disabled = false;
      btn.textContent = "다시 보내기";
      card.querySelectorAll(".fix").forEach((b) => { b.disabled = false; });
      await bot("잠깐 쉬었다가 다시 보내 주세요. (한 기기에서 10분에 3건까지)", my);
      if (my === run) setMode("confirm");
    } else {
      card.setAttribute("aria-disabled", "true");
      btn.textContent = "보내지 못했어요";
      if (await bot("앗, 적은 내용에 문제가 있어요. 처음부터 다시 해 볼까요?", my)) {
        chips([{ label: "처음부터 다시" }], () => restart());
      }
    }
  } catch {
    if (my !== run) return;
    btn.disabled = false;
    btn.textContent = "다시 보내기";
    card.querySelectorAll(".fix").forEach((b) => { b.disabled = false; });
    await bot("앗, 전송이 안 됐어요. 인터넷 연결을 확인하고 '다시 보내기'를 눌러 주세요.", my, true);
    if (my === run) setMode("confirm");
  }
}

// ── 시작 ──
async function start(first) {
  const my = ++run;
  S = emptySlots();
  editing = "";
  history.length = 0;
  chat.innerHTML = "";
  setMode("off");

  const now = new Date();
  const h = now.getHours();
  add(`${h < 12 ? "오전" : "오후"} ${((h + 11) % 12) + 1}:${String(now.getMinutes()).padStart(2, "0")}`, "time");
  add("익명이에요. 연락처는 받지 않아요.", "sys");
  const aiSys = add("썰무실 AI 비서가 답해요. 이름과 회사명은 빼 주세요.", "sys");

  try {
    const last = JSON.parse(localStorage.getItem("sm_last") || "null");
    if (last && last.no) add(`지난번에 보낸 사연 No. ${esc(pad(last.no))} · 「${esc(last.title)}」 잘 받았어요.`, "sys");
  } catch {}

  if (first) {
    call({ r: "stats" })
      .then((d) => {
        if (d && d.ok && d.total > 0 && my === run) {
          const s = document.createElement("div");
          s.className = "sys";
          s.textContent = `지금까지 털어놓은 썰 ${d.total.toLocaleString("ko-KR")}개`;
          aiSys.after(s);
        }
      })
      .catch(() => {});
  }

  if (!consented && !await gate(my)) return;
  if (!await bot("회사에선 말 못 한 썰, 여기선 말해도 돼요.", my)) return;
  if (!await bot("어떤 일이었는지 <strong>한 줄로</strong> 먼저 들려주세요.\n예) 퇴근 5분 전에 팀장님이 회의를 잡았어요", my)) return;
  renderStep("title", my);
}

// 대화 시작 전 동의 카드 — 동의하기 전엔 입력창을 막아 첫 글도 서버·AI 로 가지 않게
function gate(my) {
  return new Promise((resolve) => {
    setMode("off", "아래 안내에 동의하면 대화를 시작할 수 있어요");
    const c = add(
      `<h2>대화를 시작하기 전에</h2>
      <p class="g-ai">대화는 <strong>썰무실 AI 비서</strong>와 나눠요. 마지막에 제출한 사연만 <strong>썰무실 기록실</strong>에 남아요.</p>
      <p class="g-ai">AI 비서가 답장을 만들 때, 입력한 메시지는 <strong>Google(미국)의 Gemini</strong>에 전달돼요.</p>
      <ul class="pnote" aria-label="개인정보 수집·이용 안내">
        <li><b>수집</b> 한 줄 제목 · 분류 · 사연 · 닉네임(선택), 대화 중 입력한 글</li>
        <li><b>목적</b> 사연 검토와 영상 제작, AI 답장 생성</li>
        <li><b>보관</b> 접수일부터 1년(영상으로 만든 건 공개 기간 동안), 대화 글은 썰무실 기록실에 남지 않음</li>
        <li>동의하지 않으면 대화를 시작할 수 없어요 · <a href="privacy.html" target="_blank" rel="noopener">개인정보 처리방침</a></li>
      </ul>
      <label class="pchk"><input type="checkbox" class="privacy"> <span>[필수] 만 14세 이상이며, AI 전송과 개인정보 수집·이용에 동의해요</span></label>
      <p class="perr" role="alert"></p>
      <button type="button" class="go">동의하고 털어놓기</button>`,
      "card gate"
    );
    const box = c.querySelector("input.privacy"), err = c.querySelector(".perr"), go = c.querySelector(".go");
    box.addEventListener("change", () => { if (box.checked) err.textContent = ""; });
    go.addEventListener("click", () => {
      if (my !== run) return resolve(false);
      if (!box.checked) {
        err.textContent = "만 14세 이상·AI 전송·개인정보 동의 칸에 표시해 주세요.";
        box.focus();
        return;
      }
      consented = true;
      c.setAttribute("aria-disabled", "true");
      box.disabled = true;
      go.disabled = true;
      go.textContent = "동의했어요";
      resolve(true);
    });
  });
}

function restart() {
  say.value = "";
  $("restart").hidden = true;
  start(false);
}

$("restart").addEventListener("click", restart);
start(true);
