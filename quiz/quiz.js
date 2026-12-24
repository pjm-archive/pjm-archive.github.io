/* 착장 퀴즈: 아카이브 시트의 아이템(잡화·기타 제외)을 보여주고, 그 옷을 입은 일정을 4지선다로 맞힌다. */
const SHEET_ID = "1grh6Fgcdro-318wagpvrZYaXj7u9OLxEupDwSTikbgk";
const csvUrl = tab => `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&headers=1&sheet=${encodeURIComponent(tab)}`;
const ROUND = 5;
const SKIP_CATS = ["잡화", "기타"];
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const pad = n => String(n).padStart(2, "0");
const DOW = ["일", "월", "화", "수", "목", "금", "토"];
const fmtDate = s => { const d = new Date(s + "T00:00"); return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${DOW[d.getDay()]}`; };
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = a => a[Math.floor(Math.random() * a.length)];
function track(name) { try { window.goatcounter?.count?.({ path: name, title: name, event: true }); } catch (e) {} }

function parseCSV(text) {
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  return body.filter(r => r.some(v => v.trim() !== "")).map(r => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? "").trim()])));
}
async function loadTab(tab) {
  const res = await fetch(csvUrl(tab), { cache: "no-store" });
  const text = await res.text();
  if (!res.ok || text.trimStart().startsWith("<")) throw new Error(tab);
  return parseCSV(text);
}
// 아카이브와 같은 기준으로 같은 옷을 묶는다: 구매 링크가 같거나, 없으면 브랜드+이름
const normUrl = u => (u || "").trim().replace(/^https?:\/\/(www\.|m\.)?/i, "").replace(/[/#]+$/, "").toLowerCase();
const keyOf = it => normUrl(it.url) ? "u:" + normUrl(it.url) : "n:" + it.brand.toLowerCase() + "|" + it.name.toLowerCase();
const imgSrc = p => /^images\/items\/[\w.-]+$/.test(p || "") ? "../" + p : (/^https?:\/\//.test(p || "") ? p : "");

let EV = {}, GROUPS = [], ITEM_EVENTS = [], CAT_EVENTS = {};   // CAT_EVENTS: 카테고리 → 그 카테고리 옷이 기록된 일정들
let round = [], qi = 0, log = [];

async function boot() {
  try {
    const [ev, it] = await Promise.all([loadTab("일정"), loadTab("아이템")]);
    ev.forEach(r => { if (r["행사ID"] && /^\d{4}-\d{2}-\d{2}$/.test(r["날짜"])) EV[r["행사ID"]] = { id: r["행사ID"], date: r["날짜"], title: r["행사명"] }; });
    const g = {};
    it.forEach(r => {
      const e = EV[r["행사ID"]]; if (!e) return;
      const item = { cat: r["카테고리"], name: r["아이템명"], brand: r["브랜드"], url: r["구매링크"], img: r["이미지"] };
      if (!item.name) return;
      if (SKIP_CATS.includes(item.cat)) return;
      const ce = CAT_EVENTS[item.cat] ??= []; if (!ce.includes(e.id)) ce.push(e.id);
      if (!imgSrc(item.img)) return;
      const k = keyOf(item);
      (g[k] ??= { item, wears: [] }).wears.push(e.id);
    });
    GROUPS = Object.values(g).map(x => ({ ...x, wears: [...new Set(x.wears)] }));
    ITEM_EVENTS = [...new Set(Object.values(CAT_EVENTS).flat())];
    if (GROUPS.length < 4 || ITEM_EVENTS.length < 4) throw new Error("data");
    intro();
  } catch (e) {
    $("#app").innerHTML = `<p class="status">문제를 불러오지 못했어요. 잠시 후 새로고침해 주세요.</p>`;
  }
}

function intro() {
  $("#app").innerHTML = `<section class="intro">
    <h2>박정민,<br>이 옷 언제 입었게?</h2>
    <p>옷 사진을 보고 그 옷을 입은 일정을 골라보세요. 한 판에 ${Math.min(ROUND, GROUPS.length)}문제, 아카이브에 기록된 옷에서 매번 새로 뽑아요.</p>
    <button class="btn solid" id="start">시작하기</button>
  </section>`;
  $("#start").onclick = start;
}

function makeQuestion(g) {
  const answer = pick(g.wears);
  const ansDate = EV[answer].date;
  // 오답 보기는 "같은 카테고리의 다른 옷이 기록된 날"에서 고른다 → 그날은 이 옷을 안 입은 게 확실.
  // 부족하면 옷이 기록된 다른 날로 채운다. 정답과 같은 날짜, 보기끼리 같은 날짜는 피한다.
  const ok = id => !g.wears.includes(id) && EV[id].date !== ansDate;
  const pools = [shuffle((CAT_EVENTS[g.item.cat] || []).filter(ok)), shuffle(ITEM_EVENTS.filter(ok))];
  const wrong = [];
  for (const pool of pools) for (const id of pool) {
    if (wrong.length === 3) break;
    if (!wrong.includes(id) && !wrong.some(w => EV[w].date === EV[id].date)) wrong.push(id);
  }
  return { g, answer, options: shuffle([answer, ...wrong]) };
}

function start() {
  round = shuffle(GROUPS).slice(0, ROUND).map(makeQuestion);
  qi = 0; log = [];
  track("퀴즈 · 시작");
  show();
}

function dots() {
  return `<span class="dots">${round.map((_, i) => `<i class="${i < log.length ? (log[i].ok ? "ok" : "no") : i === qi ? "now" : ""}"></i>`).join("")}</span>`;
}

function show() {
  const { g, options } = round[qi], it = g.item;
  $("#app").innerHTML = `
    <div class="bar"><span>Q${qi + 1} / ${round.length}</span>${dots()}</div>
    <div class="pic"><img src="${esc(imgSrc(it.img))}" alt="${esc(it.name)}" referrerpolicy="no-referrer"></div>
    <div class="meta"><div class="b">${esc(it.cat)} · ${esc(it.brand)}</div><div class="n">${esc(it.name)}</div></div>
    <p class="q">이 옷을 입은 일정은?</p>
    <div class="opts">${options.map((id, i) => `<button class="opt" data-id="${id}"><span class="k">${"ABCD"[i]}</span><span class="t">${esc(EV[id].title)}</span></button>`).join("")}</div>
    <div class="res" id="res" hidden></div>`;
  document.querySelectorAll(".opt").forEach(b => b.onclick = () => choose(b.dataset.id));
  window.scrollTo({ top: 0 });
}

function choose(id) {
  const q = round[qi], ok = id === q.answer;
  log.push({ ok, q, picked: id });
  document.querySelectorAll(".opt").forEach(b => {
    b.disabled = true;
    if (b.dataset.id === q.answer) b.classList.add("right");
    else if (b.dataset.id === id) b.classList.add("wrong");
  });
  $(".bar").innerHTML = `<span>Q${qi + 1} / ${round.length}</span>${dots()}`;
  const e = EV[q.answer], others = q.g.wears.filter(w => w !== q.answer).map(w => EV[w]).sort((a, b) => a.date.localeCompare(b.date));
  const last = qi === round.length - 1;
  const res = $("#res");
  res.hidden = false;
  res.innerHTML = `<div class="v ${ok ? "ok" : "no"}">${ok ? "정답이에요" : "아쉬워요"}</div>
    <div class="d">${fmtDate(e.date)}</div><div class="tt">${esc(e.title)}</div>
    ${others.length ? `<div class="more">이 옷은 ${others.map(o => fmtDate(o.date).slice(5, 10)).join(", ")}에도 입었어요.</div>` : ""}
    <a class="go" href="../#ev=${encodeURIComponent(e.id)}" target="_blank" rel="noopener">이 일정 아카이브에서 보기 ↗</a>
    <button class="btn solid" id="next">${last ? "결과 보기" : "다음 문제"}</button>`;
  $("#next").onclick = () => { if (last) end(); else { qi++; show(); } };
  res.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function end() {
  const n = log.filter(l => l.ok).length, total = log.length;
  track(`퀴즈 · 완료 ${n}/${total}`);
  const msg = n === total ? "전부 맞혔어요. 이 아카이브를 만든 사람 아니에요?" :
    n >= total - 1 ? "거의 다 맞혔어요. 착장 기억력이 좋네요." :
    n >= Math.ceil(total / 2) ? "절반 넘게 맞혔어요. 아카이브 한 바퀴 돌고 다시 도전해보세요." :
    "옷만 보고 맞히긴 어렵죠. 아카이브에서 복습하고 다시 해봐요.";
  $("#app").innerHTML = `<section class="end">
    <div class="sc">${n}<small> / ${total}</small></div>
    <p>${msg}</p>
    <div class="log">${log.map(l => { const e = EV[l.q.answer]; return `<a href="../#ev=${encodeURIComponent(e.id)}" target="_blank" rel="noopener">
      <span class="m ${l.ok ? "ok" : "no"}">${l.ok ? "○" : "×"}</span><img src="${esc(imgSrc(l.q.g.item.img))}" alt="" referrerpolicy="no-referrer">
      <span class="x"><div>${esc(l.q.g.item.name)}</div><div class="s">${fmtDate(e.date)} · ${esc(e.title)}</div></span></a>`; }).join("")}</div>
    <button class="btn solid" id="share">결과 공유하기</button>
    <div class="sharebox" id="shareBox" hidden></div>
    <button class="btn" id="again">다시 하기</button>
    <a class="btn" href="../">아카이브로 가기</a>
  </section>`;
  $("#again").onclick = start;
  $("#share").onclick = () => shareResult(n, total);
  window.scrollTo({ top: 0 });
}

// ── 결과 공유: 결과 카드 이미지 + 퀴즈 링크 ──
const QUIZ_URL = "https://pjm-archive.github.io/quiz/";
// 틀린 개수별 [트윗 첫 줄, 카드 속 한 줄]
const SHARE_TIERS = [
  ["만점 ㅁㅊ 나 박정민 옷장 관리인인가봐 다들 덤벼", "옷장 관리인 인증 완료"],
  ["… 하나 틀린 거 진짜 억울함 그건 실수였음", "하나는 실수"],
  ["과반 넘김 이 정도면 합격 아님?", "과반수 합격"],
  ["옷 볼 시간이 어딨어 얼굴 보기도 바쁜데 ㅋㅋㅋ", "얼굴 보느라 옷 못 봄"],
  ["이건 퀴즈가 어려운 거임 출제자 나와", "출제자 나와"],
  ["옷은 기억 못해도 박정민은 사랑함", "옷은 몰라도 사랑은 함"],
];
const tier = (n, total) => SHARE_TIERS[Math.min(total - n, SHARE_TIERS.length - 1)];
const shareText = (n, total) => { const [t] = tier(n, total); return `${n}/${total}${t.startsWith("…") ? "" : " "}${t}\n박정민 착장 퀴즈 👉 ${QUIZ_URL}`; };

function loadImg(src) {
  return new Promise(res => {
    if (!src) return res(null);
    const im = new Image();
    if (/^https?:/.test(src)) im.crossOrigin = "anonymous";
    im.onload = () => res(im); im.onerror = () => res(null);
    im.src = src;
  });
}

async function makeCard(n, total) {
  const W = 1080, H = 1350, P = 84, cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const c = cv.getContext("2d"), SANS = '"IBM Plex Sans KR", "Apple SD Gothic Neo", sans-serif', MONO = '"IBM Plex Mono", Menlo, monospace';
  try { await Promise.all([`600 64px "IBM Plex Sans KR"`, `400 30px "IBM Plex Sans KR"`, `500 40px "IBM Plex Mono"`].map(f => document.fonts.load(f, "박정민 0123"))); } catch (e) {}
  const imgs = await Promise.all(log.map(l => loadImg(imgSrc(l.q.g.item.img))));
  const FG = "#111", MUTED = "#777a7d", LINE = "#d9dadb", OK = "#2f6b3f", NO = "#9a3b3b";
  c.fillStyle = "#fff"; c.fillRect(0, 0, W, H);
  c.textBaseline = "alphabetic";
  // 머리
  c.fillStyle = FG; c.font = `600 34px ${SANS}`; c.fillText("착장 퀴즈", P, P + 34);
  c.fillStyle = MUTED; c.font = `400 26px ${SANS}`; c.textAlign = "right"; c.fillText("박정민 스케줄 아카이브", W - P, P + 32); c.textAlign = "left";
  c.fillStyle = FG; c.fillRect(P, P + 62, W - P * 2, 2);
  // 질문
  c.font = `600 66px ${SANS}`; c.fillText("박정민,", P, 300); c.fillText("이 옷 언제 입었게?", P, 390);
  // 점수
  c.font = `500 210px ${MONO}`; const sc = String(n); c.fillText(sc, P - 8, 650);
  const sw = c.measureText(sc).width;
  c.fillStyle = MUTED; c.font = `400 80px ${MONO}`; c.fillText(` / ${total}`, P + sw, 650);
  c.font = `400 30px ${SANS}`; c.fillStyle = FG; c.font = `500 40px ${SANS}`; c.fillText(tier(n, total)[1], P, 725);
  // 문제별 썸네일
  const gap = 18, cnt = log.length, size = Math.floor((W - P * 2 - gap * (cnt - 1)) / cnt), y0 = 800;
  log.forEach((l, i) => {
    const x = P + i * (size + gap), im = imgs[i];
    c.fillStyle = "#fff"; c.fillRect(x, y0, size, size);
    if (im) { const r = Math.min(size * .86 / im.width, size * .86 / im.height), w = im.width * r, h = im.height * r; c.drawImage(im, x + (size - w) / 2, y0 + (size - h) / 2, w, h); }
    c.strokeStyle = l.ok ? FG : LINE; c.lineWidth = l.ok ? 3 : 2; c.strokeRect(x + 1, y0 + 1, size - 2, size - 2);
    c.fillStyle = l.ok ? OK : NO; c.font = `500 40px ${MONO}`; c.textAlign = "center";
    c.fillText(l.ok ? "○" : "×", x + size / 2, y0 + size + 58); c.textAlign = "left";
  });
  // 바닥
  c.fillStyle = LINE; c.fillRect(P, H - P - 90, W - P * 2, 2);
  c.fillStyle = MUTED; c.font = `400 28px ${SANS}`; c.fillText("너도 맞혀볼래?", P, H - P - 30);
  c.fillStyle = FG; c.font = `500 30px ${MONO}`; c.textAlign = "right"; c.fillText("pjm-archive.github.io/quiz", W - P, H - P - 30); c.textAlign = "left";
  return new Promise(res => cv.toBlob(res, "image/png"));
}

async function shareResult(n, total) {
  const btn = $("#share"), box = $("#shareBox");
  btn.disabled = true; const label = btn.textContent; btn.textContent = "이미지 만드는 중…";
  let blob = null;
  try { blob = await makeCard(n, total); } catch (e) {}
  btn.disabled = false; btn.textContent = label;
  const text = shareText(n, total);
  const file = blob && new File([blob], `pjm-quiz-${n}of${total}.png`, { type: "image/png" });
  if (file && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], text }); track("퀴즈 · 공유 (기기 공유)"); return; }
    catch (e) { if (e.name === "AbortError") return; }
  }
  // 기기 공유를 못 쓰는 환경(PC, 앱 안 브라우저 등): 이미지 미리보기 + 저장/링크 복사/X
  const url = blob ? URL.createObjectURL(blob) : "";
  box.hidden = false;
  box.innerHTML = `${url ? `<img src="${url}" alt="퀴즈 결과 카드"><p class="hint">이미지를 길게 누르거나 저장 버튼으로 받을 수 있어요.</p>
    <a class="btn" id="shSave" href="${url}" download="${file.name}">이미지 저장</a>` : ""}
    <button class="btn" id="shCopy">링크 복사</button>
    <a class="btn" id="shX" href="https://x.com/intent/post?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">X에 올리기</a>`;
  track("퀴즈 · 공유 (미리보기 열림)");
  $("#shSave") && ($("#shSave").onclick = () => track("퀴즈 · 공유 (이미지 저장)"));
  $("#shX").onclick = () => track("퀴즈 · 공유 (X)");
  $("#shCopy").onclick = async () => {
    try { await navigator.clipboard.writeText(text); } catch (e) {
      const t = document.createElement("textarea"); t.value = text; document.body.append(t); t.select(); try { document.execCommand("copy"); } catch (_) {} t.remove();
    }
    $("#shCopy").textContent = "복사했어요"; track("퀴즈 · 공유 (링크 복사)");
    setTimeout(() => { const b = $("#shCopy"); if (b) b.textContent = "링크 복사"; }, 1600);
  };
  box.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

// 퀴즈에서 아카이브로 넘어간 클릭 기록 (답 확인 화면 / 결과 화면)
document.addEventListener("click", e => {
  const a = e.target.closest('a[href^="../#ev="]');
  if (a) track(`퀴즈 · 아카이브로 이동 (${a.classList.contains("go") ? "문제" : "결과"})`);
});

boot();
