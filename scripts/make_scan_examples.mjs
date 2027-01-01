// Draws the made-up patient lists and stickers to try Scan list with (src/lib/ward/scan/): node scripts/make_scan_examples.mjs <folder>
// Needs Playwright, which isn't one of the app's packages.
// Nobody here is real: names are put together at random and the numbers are invented.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");

const folder = process.argv[2];
if (!folder) throw new Error("Give the folder to put the pictures in.");
mkdirSync(folder, { recursive: true });

// surname, first names, folder number, birthdate, ward
const people = [
  ["Example-Nkosi", "Thandeka Grace", "104558213", "1961-03-12", "F7"],
  ["Van der Testen", "Pieter", "118203947", "1954-11-30", "F7"],
  ["Mokoenasample", "Lerato", "126640581", "1988-07-04", "G12"],
  ["Adamsdemo", "Fatima Zahra", "109371166", "1972-01-25", "G12"],
  ["Pretendlovu", "Sibusiso", "131905728", "1995-09-09", "F7"],
  ["O'Mockery", "Siobhan", "100284639", "1947-06-18", "D4"],
  ["Jacobstest", "Ashwin Peter", "122118090", "1966-12-02", "D4"],
  ["Dlaminimade", "Nomvula", "115760352", "1979-04-21", "F7"],
  ["Fakier-Sample", "Yusuf", "128457701", "1958-08-15", "G12"],
  ["Bothapretend", "Annelise", "107006418", "1983-10-07", "D4"],
  ["Mthembuexample", "Bongani Elias", "133391254", "2001-02-28", "F7"],
  ["Petersenmock", "Charlene", "119642875", "1969-05-16", "G12"],
  ["Zulusample", "Ayanda", "124083369", "1991-11-11", "D4"],
  ["Daviesdemo", "Gareth", "102917540", "1950-02-03", "G12"],
];
const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const slashes = (d) => d.split("-").reverse().join("/");
const words = (d) => { const [y, m, day] = d.split("-"); return `${day}-${MONTHS[m - 1]}-${y}`; };
const age = (d) => 2026 - Number(d.slice(0, 4));
const sex = ([, first]) => (/Pieter|Sibusiso|Ashwin|Yusuf|Bongani|Gareth/.test(first) ? "M" : "F");
const banner = `<div style="background:#fde68a;color:#713f12;padding:3px 24px;font-size:13px">MADE-UP EXAMPLE, NOT REAL PATIENTS</div>`;

const table = (heads, rows) => `<table><tr>${heads.map((h) => `<th>${h}</th>`).join("")}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</table>`;
const screen = (css, body) => `<style>*{box-sizing:border-box}body{margin:0;font:15px Arial,"Liberation Sans",sans-serif;color:#1f2937;background:#f3f4f6}
table{border-collapse:collapse;width:100%;background:#fff}th,td{text-align:left;padding:10px 14px;border-bottom:1px solid #d1d5db}${css}</style>${banner}${body}`;

const inF7 = people.slice(0, 12).map((p) => [...p.slice(0, 4), "F7"]);
const oneWard = screen("th{background:#e5e7eb;font-size:13px}", `
<div style="background:#155e75;color:#fff;padding:14px 24px;font-size:20px">Clinical Portal <span style="float:right;font-size:14px">Dr A Example &nbsp; Log out</span></div>
<div style="padding:18px 24px"><h2 style="margin:0 0 12px">Ward: F7</h2><div style="margin-bottom:12px">12 inpatients</div>
${table(["Bed", "Folder No", "Surname", "First Names", "Date of Birth", "Age", "Sex", "Admitted", "Consultant"],
  inF7.map((p, i) => [i + 1, p[2], p[0].toUpperCase(), p[1], slashes(p[3]), age(p[3]), sex(p), `${20 + (i % 9)}/12/2026`, i % 2 ? "Dr Mock" : "Prof Demo"]))}</div>`);

const allWards = screen("th{background:#1e3a8a;color:#fff}tr:nth-child(odd) td{background:#eff6ff}", `
<div style="padding:16px 24px;font-size:22px;border-bottom:3px solid #1e3a8a;background:#fff">Inpatient List: Firm B</div><div style="padding:18px 24px">
${table(["Ward", "Patient Name", "MRN", "DOB", "Diagnosis", "LOS"],
  people.map((p, i) => [p[4], `${p[0].toUpperCase()}, ${p[1]}`, p[2], words(p[3]), ["Pneumonia", "DKA", "Heart failure", "Upper GI bleed", "Stroke"][i % 5], `${(i * 3) % 11 + 1}d`]))}</div>`);

const bars = () => `<div style="height:34px;width:190px;background:repeating-linear-gradient(90deg,#000 0 2px,#fff 2px 5px,#000 5px 6px,#fff 6px 8px,#000 8px 11px,#fff 11px 13px)"></div>`;
const stickers = `<style>body{margin:0;font:15px Arial,"Liberation Sans",sans-serif;color:#111;background:#fff}</style>${banner}
<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:34px;padding:30px">${people.slice(0, 9).map((p) => `
<div style="border:1px solid #bbb;border-radius:8px;padding:12px 16px;line-height:1.45">
<b style="font-size:17px">${p[0].toUpperCase()}, ${p[1]}</b><br>Folder: <b>${p[2]}</b><br>DOB: ${slashes(p[3])} &nbsp; Sex: ${sex(p)}<br>Ward: ${p[4]}<br>Tel: 000 000 0000${bars()}</div>`).join("")}</div>`;

const answers = (rows) => rows.map((p) => p.join(" | ")).join("\n") + "\n";
const examples = [
  ["list-one-ward", oneWard, { width: 1280, height: 800 }, answers(inF7)],
  ["list-all-wards", allWards, { width: 1180, height: 760 }, answers(people)],
  ["stickers", stickers, { width: 1100, height: 680 }, answers(people.slice(0, 9))],
];

const browser = await chromium.launch();
for (const [name, html, viewport, answer] of examples) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 2 });
  await page.setContent(html);
  const clean = await page.screenshot({ type: "jpeg", quality: 88, fullPage: true });
  writeFileSync(`${folder}/${name}.jpg`, clean);
  writeFileSync(`${folder}/${name}.txt`, answer);

  // The same as if photographed: at an angle, a little blurred, with glare and, on a screen, its fine stripes.
  const photo = await browser.newPage({ viewport: { width: 1500, height: 1080 }, deviceScaleFactor: 2 });
  const stripes = name === "stickers" ? "" : `,repeating-linear-gradient(91deg,rgba(0,0,0,.05) 0 1px,transparent 1px 3.3px),repeating-linear-gradient(2deg,rgba(40,80,255,.05) 0 7px,rgba(255,120,40,.05) 7px 15px)`;
  await photo.setContent(`<body style="margin:0;background:#2b2a28;display:grid;place-items:center;height:1080px;perspective:2600px;overflow:hidden">
<div style="position:relative;width:1340px;transform:rotateY(9deg) rotateX(5deg) rotateZ(-1.4deg);filter:blur(.55px) brightness(.9) contrast(.9)">
<img style="width:100%;display:block" src="data:image/jpeg;base64,${clean.toString("base64")}">
<div style="position:absolute;inset:0;background:radial-gradient(circle at 76% 22%,rgba(255,255,255,.5),transparent 24%)${stripes}"></div></div>`);
  await photo.waitForFunction(() => document.querySelector("img").complete);
  writeFileSync(`${folder}/${name}-photo.jpg`, await photo.screenshot({ type: "jpeg", quality: 82 }));
}
await browser.close();
