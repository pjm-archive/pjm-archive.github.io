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
    <button class="btn solid" id="again">다시 하기</button>
    <a class="btn" href="../">아카이브로 가기</a>
  </section>`;
  $("#again").onclick = start;
  window.scrollTo({ top: 0 });
}

// 퀴즈에서 아카이브로 넘어간 클릭 기록 (답 확인 화면 / 결과 화면)
document.addEventListener("click", e => {
  const a = e.target.closest('a[href^="../#ev="]');
  if (a) track(`퀴즈 · 아카이브로 이동 (${a.classList.contains("go") ? "문제" : "결과"})`);
});

boot();
