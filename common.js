// פונקציות משותפות לכל הדפים
// נוסח השאלות, כשלא כתבו נוסח אחר בטבלה
const Q_DETAIL = "איזה מהדברים הבאים קרה בסיפור?";
const Q_CHUNK = "מה מהדברים הבאים קרה אחרי האירוע הזה, והכי קרוב אליו בזמן?";
const $ = (s) => document.querySelector(s);

function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k in e) e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return e;
}

function show(...nodes) {
  const main = $("#app");
  main.replaceChildren(...nodes.flat().filter(Boolean));
  window.scrollTo(0, 0);
}

function toCSV(rows) {
  const cols = [];
  rows.forEach((r) => Object.keys(r).forEach((k) => cols.includes(k) || cols.push(k)));
  const q = (v) => {
    v = v === null || v === undefined ? "" : String(v);
    return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => q(r[c])).join(","))].join("\r\n");
}

// קורא CSV או טבלה שהודבקה מאקסל (טאבים), כולל תאים במרכאות
function parseTable(text, sep) {
  text = text.replace(/^\uFEFF/, "");
  sep = sep || (text.split("\n")[0].includes("\t") ? "\t" : ",");
  const rows = [[]];
  let cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === sep) { rows.at(-1).push(cell); cell = ""; }
    else if (c === "\n") { rows.at(-1).push(cell.replace(/\r$/, "")); cell = ""; rows.push([]); }
    else cell += c;
  }
  rows.at(-1).push(cell.replace(/\r$/, ""));
  const full = rows.filter((r) => r.some((x) => x.trim() !== ""));
  if (!full.length) return [];
  const head = full[0].map((h) => h.trim());
  return full.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? "").trim()])));
}

function download(name, text, bom = true) {
  const url = URL.createObjectURL(new Blob([(bom ? "\uFEFF" : "") + text], { type: "text/plain;charset=utf-8" }));
  const a = el("a", { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// שמירה ל-Google Drive דרך DataPipe. מחזיר true רק אם השרת אישר
async function pipeSave(filename, data) {
  if (!CONFIG.dataPipeID) return false;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch("https://pipe.jspsych.org/api/data/", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "*/*" },
        body: JSON.stringify({ experimentID: CONFIG.dataPipeID, filename, data }),
      });
      if (r.ok) return true;
      // שם הקובץ ייחודי, אז "כבר קיים" בניסיון חוזר אומר שהניסיון הקודם נשמר
      if (i > 0 && (await r.text()).includes("FILE_EXISTS")) return true;
    } catch (e) {}
    await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
  }
  return false;
}

const store = {
  get(k) { try { return JSON.parse(localStorage.getItem("seg:" + k)); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem("seg:" + k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem("seg:" + k); } catch (e) {} },
};

const cleanID = (s) => String(s || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");

function shuffle(a) {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// סדר אקראי שבו שתי שאלות על רגעים סמוכים בסיפור לא מופיעות ברצף
function spread(qs) {
  let best = null, score = Infinity;
  for (let k = 0; k < 400 && score > 0; k++) {
    const o = shuffle(qs.map((_, i) => i));
    const bad = o.filter((x, i) => i && Math.abs(x - o[i - 1]) === 1).length;
    if (bad < score) { best = o; score = bad; }
  }
  return best.map((i) => qs[i]);
}

// אילו סיפורים ובאיזה סדר: רוטציה לפי מספר המשתתף
function assignStories(id) {
  const n = STORIES.length, k = Math.min(CONFIG.storiesPerParticipant, n);
  const num = parseInt((id.match(/\d+/) || ["1"])[0], 10) || 1;
  return Array.from({ length: k }, (_, i) => STORIES[(num - 1 + i) % n].id);
}
// בודק שההקלטה של הסיפור באמת נטענת
const audioOK = (src) => new Promise((r) => {
  const a = new Audio();
  a.onloadedmetadata = () => r(true);
  a.onerror = () => r(false);
  a.preload = "metadata";
  a.src = src;
});
const storyById = (id) => STORIES.find((s) => s.id === id);

const page = (title, paras, ...rest) =>
  el("section", { class: "card" }, title && el("h1", {}, title), paras.map((p) => el("p", {}, p)), ...rest);
const button = (label, onclick, cls = "") => el("button", { class: cls, type: "button", onclick }, label);
