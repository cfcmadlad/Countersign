// Checks the screens against the design in docs/BUILD_PLAN.md ("UI") and exits with code 1 when something is broken.
//   npm run build, then: npm run check:ui
// Uses the local app with saved readings, so it makes no AI calls. An automatic test can't prove that the app is accessible.
import { AxeBuilder } from "@axe-core/playwright";
import { chromium } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { SITE, startApp } from "./local/app.ts";

let broken = 0;
function report(what: string, problems: string[] | string | null) {
  const list = (Array.isArray(problems) ? problems : [problems]).filter((p): p is string => !!p);
  broken += list.length;
  console.log(`${list.length ? "BROKEN" : "ok    "} ${what}${list.length ? `:\n         ${[...new Set(list)].slice(0, 12).join("\n         ")}` : ""}`);
}

const app = await startApp(3500);
// GitHub's computers have Chrome, Windows has Edge.
const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome" });
const visitor = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await visitor.newPage();
page.setDefaultTimeout(10_000);
// The live updates of the real app are not used, so the page asks every 5 seconds. Nothing leaves this computer.
await page.routeWebSocket(/supabase/, () => {});
const failures: string[] = [];
page.on("pageerror", (error) => failures.push(`${page.url()}: ${error.message}`));

const as = (role: "clerk" | "manager") => visitor.addCookies([{ name: "role", value: role, url: SITE }]);
const answered = () => page.waitForFunction(() => /On hold|Approved|Rejected/.test(document.querySelector("[data-band]")?.textContent ?? ""), null, { timeout: 20_000 });
const drawn = () => page.waitForFunction(() => (document.querySelector<HTMLCanvasElement>("[data-sheet] canvas")?.width ?? 0) > 300, null, { timeout: 20_000 });
const stageBoxes = () => page.locator("[data-stage]").evaluateAll((all) => all.map((one) => { const b = one.getBoundingClientRect(); return [b.x, b.y, b.width, b.height].join(); }));

/** Waits until everything has arrived. The buttons work only then. */
const visit = (url: string) => page.goto(url, { waitUntil: "networkidle" });

/** What every screen has to pass, at one window size. */
async function everyScreen(name: string, width: number, height: number) {
  await page.setViewportSize({ width, height });
  const found = await page.evaluate(() => {
    const seen = (e: Element) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !e.closest(".sr-only, canvas") && e.getClientRects().length > 0;
    const nameOf = (e: Element) => `<${e.tagName.toLowerCase()}> ${(e.getAttribute("aria-label") ?? e.textContent ?? "").trim().slice(0, 40)}`;
    const small: string[] = [], targets: string[] = [], unnamed: string[] = [], off: string[] = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const parent = walk.currentNode.parentElement!;
      if (!walk.currentNode.textContent!.trim() || !seen(parent) || /^(SCRIPT|STYLE|OPTION)$/.test(parent.tagName)) continue;
      if (parseFloat(getComputedStyle(parent).fontSize) < 16) small.push(nameOf(parent));
    }
    for (const e of document.querySelectorAll("button, a, input:not([type=hidden]), textarea, select, summary")) {
      if (!seen(e)) continue;
      // The whole row, card or label can be clicked.
      const link = e.matches("a") && getComputedStyle(e, "::after").position === "absolute" ? e.closest("[role=row]")! : (e.closest("label") ?? e);
      const box = link.getBoundingClientRect();
      const least = e.matches("button:not([data-value], .link), input, textarea, select") ? 44 : 24;
      if (box.height < least - 0.5 || box.width < 23.5) targets.push(`${nameOf(e)} is ${Math.round(box.width)} × ${Math.round(box.height)}`);
      if (!(e.getAttribute("aria-label") ?? "") && !e.textContent!.trim() && !(e as HTMLInputElement).labels?.length) unnamed.push(nameOf(e));
      if (box.right > innerWidth + 1) off.push(nameOf(e));
    }
    const sideways = document.documentElement.scrollWidth > innerWidth ? [`the page is ${document.documentElement.scrollWidth} px wide`] : [];
    return { small, targets, unnamed, sideways: [...sideways, ...off.map((o) => `${o} reaches out of the window`)] };
  });
  const at = `${name}, ${width} px`;
  results.small.push(...found.small.map((f) => `${at}: ${f}`));
  results.targets.push(...found.targets.map((f) => `${at}: ${f}`));
  results.unnamed.push(...found.unnamed.map((f) => `${at}: ${f}`));
  results.sideways.push(...found.sideways.map((f) => `${at}: ${f}`));
  if (width === 1440 || width === 390) {
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"]).analyze();
    results.axe.push(...violations.map((v) => `${at}: ${v.id}, ${v.nodes[0]!.target.join(" ")} ${v.nodes[0]!.html.slice(0, 120)}`));
  }
}
const results = { small: [] as string[], targets: [] as string[], unnamed: [] as string[], sideways: [] as string[], axe: [] as string[] };
async function allSizes(name: string) {
  for (const width of [1440, 1152, 720, 390, 320]) await everyScreen(name, width, width === 1440 ? 900 : width === 1152 ? 720 : 844);
  await page.setViewportSize({ width: 1440, height: 900 });
}
const inFirstScreen = async (selectors: string[], height = 900) => {
  const missing: string[] = [];
  for (const selector of selectors) {
    const all = await page.locator(selector).all();
    if (all.length === 0) missing.push(`${selector} is not on the page`);
    for (const one of all) { const box = await one.boundingBox(); if (!box || box.y + box.height > height + 0.5) missing.push(`${selector} ends at ${box ? Math.round(box.y + box.height) : "?"} px`); }
  }
  return missing;
};
/** A blue button is one with the blue token as its background. */
const blue = (selector: string) => page.locator(selector).first().evaluate((e) => getComputedStyle(e).backgroundColor === "rgb(29, 78, 216)");
const chooseFile = "[data-upload] button";

try {
  // Invoices, nothing waiting
  await visit(SITE);
  report("Choose a file is solid blue when nothing waits", (await blue(chooseFile)) ? null : "it is not");
  const area = (await page.locator("[data-upload]").boundingBox())!;
  report("Upload area is at least 460 × 200 px and starts in the top 200 px", area.width >= 460 && area.height >= 200 && area.y < 200 ? null : `${area.width} × ${area.height} at ${area.y}`);
  const uploadBefore = JSON.stringify(area);
  await allSizes("Invoices, nothing waiting");

  // Approved, from the keyboard only, with the reading screen on the way
  await visit(SITE);
  const focusProblems: string[] = [];
  const tabTo = async (name: RegExp, most = 60) => {
    for (let i = 0; i < most; i++) {
      await page.keyboard.press("Tab");
      const focus = await page.evaluate(() => {
        const e = document.activeElement as HTMLElement;
        const style = getComputedStyle(e);
        const box = e.getBoundingClientRect();
        const bar = document.querySelector("[data-answer]");
        const barTop = bar && getComputedStyle(bar).position === "sticky" && !bar.contains(e) && e.closest("[role=tabpanel]") ? bar.getBoundingClientRect().top : innerHeight;
        return { name: `${e.getAttribute("aria-label") ?? ""} ${(e as HTMLInputElement).labels?.[0]?.textContent ?? ""} ${e.textContent}`.trim(), ring: `${style.outlineWidth} ${style.outlineStyle} ${style.outlineColor}`, hidden: box.top >= barTop || box.bottom <= 0 };
      });
      if (focus.ring !== "3px solid rgb(29, 78, 216)") focusProblems.push(`"${focus.name.slice(0, 40)}" has ${focus.ring}`);
      if (focus.hidden) focusProblems.push(`"${focus.name.slice(0, 40)}" is hidden when it has the focus`);
      if (name.test(focus.name)) return true;
    }
    focusProblems.push(`${name} can't be reached with Tab`);
    return false;
  };
  const open = async (sample: string) => {
    await visit(SITE);
    await page.getByRole("button", { name: sample }).click();
    await page.waitForURL(/runs/);
  };
  await tabTo(/Matches its order/);
  await page.keyboard.press("Enter");
  await page.waitForURL(/runs/);
  const id = page.url().split("/").pop()!;
  for (let i = 0; i < 100 && (await app.sql`select from run_stages where run_id = ${id} and stage = 'read'`).length === 0; i++) await page.waitForTimeout(50);
  await page.reload();
  await page.locator("[data-stage=read] .animate-turn").waitFor();
  const [reading, before] = [page.url(), await stageBoxes()];
  const clock = async () => page.locator("[data-clock]").textContent();
  await page.emulateMedia({ reducedMotion: "reduce" });
  const [turning, first] = [await page.locator("[data-band] .animate-turn, [data-band] [class*=animate-turn]").first().evaluate((e) => getComputedStyle(e).animationName), await clock()];
  await page.waitForFunction((was) => { const now = document.querySelector("[data-clock]")?.textContent; return now && now !== was; }, first, { timeout: 2000 }).then(
    () => report("With reduced motion the ring stands still and the seconds count", turning === "none" ? null : `the ring has ${turning}`),
    () => report("With reduced motion the ring stands still and the seconds count", "the seconds stand still"));
  await page.emulateMedia({ reducedMotion: null });
  report("Nine stages in an ordered list, a polite live region without the seconds", [
    (await page.locator("ol > [data-stage]").count()) === 9 ? "" : "not nine stages in a list",
    /\d+ s/.test((await page.locator("[role=status]").allTextContents()).join()) ? "the live region says the seconds" : "",
    (await page.locator("[role=status]").allTextContents()).join().includes("running") ? "" : "the live region does not name the stage",
  ]);
  await answered();
  await drawn();
  const after = await stageBoxes();
  report("The stages stay still from the reading to the result", before.flatMap((box, i) => (box === after[i] ? [] : [`stage ${i + 1} moved from ${box} to ${after[i]}`])));
  await allSizes("Approved");

  // The other states. The rest of the samples come later, so that each one is alone on its way.
  await open("Third bill on one order");
  await answered();
  const over = page.url();
  await open("New bank account");
  await page.locator("[data-band]").waitFor();
  await everyScreen("Reading", 1440, 900);
  await answered();
  const hidden = page.url();
  await as("manager");

  await visit(SITE);
  report("Choose a file is white while something waits, in the same place", [(await blue(chooseFile)) ? "it is blue" : "", JSON.stringify(await page.locator("[data-upload]").boundingBox()) === uploadBefore ? "" : "it moved or changed size"]);
  report("Invoices at 1440 × 900 shows the upload area, samples, held invoices, filters and 4 more rows", [
    ...(await inFirstScreen(["[data-upload]", "section:has([data-upload]) li button", "[data-waiting]", "nav[aria-label=Filter] a"])),
    (await page.locator("[data-others] tbody tr").evaluateAll((rows) => rows.filter((row) => row.getBoundingClientRect().bottom <= 900).length)) >= 4 ? "" : "fewer than 4 more rows",
  ]);
  report("No filled amber in the list of other invoices", (await page.locator("[data-others] .fill-amber").count()) ? "there is" : null);
  await allSizes("Invoices, two waiting");

  for (const [name, url, needed] of [["PO-1042", over, "[data-over]"], ["hidden text", hidden, "[role=tabpanel]:not([hidden]) table"]] as const) {
    await visit(url);
    await drawn();
    report(`On hold, ${name}, at 1440 × 900 shows the headline, stages, the numbers and both buttons`, await inFirstScreen(["h1", "[data-stage]", needed, "[data-answer] button"]));
    await page.setViewportSize({ width: 1152, height: 720 });
    report(`On hold, ${name}, at 1152 × 720 shows both buttons`, await inFirstScreen(["[data-answer] button"], 720));
    await allSizes(`On hold, ${name}`);
  }

  // The keyboard, in a low window where the buttons cover part of the panel
  await page.setViewportSize({ width: 1152, height: 720 });
  await visit(over);
  await drawn();
  await page.locator("[data-value]").first().waitFor();
  await tabTo(/^Decision$/);
  await page.keyboard.press("ArrowRight");
  const second = await page.getByRole("tab", { name: "Extracted fields" }).getAttribute("aria-selected");
  await page.keyboard.press("ArrowLeft");
  const lens = page.locator("[data-lens]");
  await tabTo(/3,40,000/);
  await page.keyboard.press("Enter");
  const enlarged = await lens.isVisible();
  const inside = await lens.evaluate((e) => { const [a, b] = [e.getBoundingClientRect(), e.closest("[data-sheet]")!.getBoundingClientRect()]; return a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom; }).catch(() => false);
  await page.keyboard.press("Escape");
  const closed = !(await lens.isVisible()) && (await page.evaluate(() => document.activeElement?.textContent?.includes("3,40,000")));
  await tabTo(/^Reason/);
  await page.keyboard.type("Agreed with the plant manager");
  await tabTo(/Reject invoice/);
  await tabTo(/Approve over limit/);
  report("Keyboard: tabs, enlarge a number, close it with Escape, type a reason, reach both buttons, always a blue ring", [
    second === "true" ? "" : "the arrow keys do not change the tab", enlarged ? "" : "Enter does not enlarge the number", inside ? "" : "the enlarged part leaves the invoice",
    closed ? "" : "Escape does not close it, or the focus is lost", ...focusProblems,
  ]);

  // Answered, rejected and the smaller screens
  await page.keyboard.press("Enter");
  // Every rule runs again, and the units over the order are the next question.
  await page.waitForFunction(() => /44 more units/.test(document.querySelector("h1")?.textContent ?? ""));
  await everyScreen("On hold after an answer", 1440, 900);
  await as("clerk");
  await open("Scanned copy");
  await answered();
  await drawn();
  await allSizes("Rejected");
  for (const [name, path] of [["Orders", "/orders"], ["Page not found", "/nothing"], ["Rule stress test", "/attack"]] as const) {
    await visit(SITE + path);
    if (path === "/attack") {
      const warning = page.getByText(/^Not covered: goods billed but never delivered/);
      report("The rule stress test says what it does not cover before it starts", (await warning.isVisible()) ? null : "it does not");
      await page.getByRole("button", { name: "Test PO-1043" }).click();
      await page.locator("[data-attack=done]").waitFor();
      const [most, time] = [await page.locator("[data-most]").textContent(), await page.getByText(/^Seed/).textContent()];
      const seconds = Number(/in ([\d.]+) s/.exec(time!)![1]);
      report(`5,000 attempts take less than 3 seconds (${seconds} s, ${most} got past)`, seconds < 3 ? null : `${seconds} s`);
    }
    await allSizes(name);
  }
  for (const tab of ["Extracted fields", "Checks", "History"]) {
    await visit(reading);
    await page.getByRole("tab", { name: tab }).click();
    await everyScreen(tab, 1440, 900);
    await everyScreen(tab, 390, 844);
  }

  report("No text under 16 px outside the invoice picture", results.small);
  report("Buttons and fields at least 44 px high, other targets at least 24 px", results.targets);
  report("Every control has a name", results.unnamed);
  report("Nothing scrolls sideways at 1440, 1152, 720, 390 and 320 px", results.sideways);
  report("axe finds nothing for WCAG 2.2 A and AA", results.axe);
  report("Contrast from the tokens: text 4.5, icons and borders 3", await contrast());
  report("No error in the browser", failures);
} finally {
  await browser.close();
  await app.stop();
}
console.log(broken ? `\n${broken} problems` : "\nAll checks passed");
process.exit(broken ? 1 : 0);

async function contrast() {
  const css = await readFile("src/app/globals.css", "utf8");
  const token = (name: string) => { const hex = new RegExp(`--color-${name}: #([0-9a-f]+)`).exec(css)![1]!; return (hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex).match(/../g)!.map((c) => parseInt(c, 16)); };
  const light = (rgb: number[]) => { const [r, g, b] = rgb.map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4)) as [number, number, number]; return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a: number[], b: number[]) => { const [x, y] = [light(a), light(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const mix = (a: number[], b: number[], part: number) => a.map((c, i) => c * part + b[i]! * (1 - part));
  const marked = mix(token("amber"), token("surface"), 0.45);
  const pairs: [string, number[], number[], number][] = [
    ...["ink", "soft", "blue", "hold-text"].flatMap((text) => ["surface", "ground"].map((on): [string, number[], number[], number] => [`${text} on ${on}`, token(text), token(on), 4.5])),
    ...["ink", "blue", "hold-text"].map((text): [string, number[], number[], number] => [`${text} on hold-wash`, token(text), token("hold-wash"), 4.5]),
    ["blue on pick", token("blue"), token("pick"), 4.5], ["blue on marked amber", token("blue"), marked, 4.5], ["ink on amber", token("ink"), token("amber"), 4.5], ["surface on blue", token("surface"), token("blue"), 4.5],
    ...["control", "amber-edge", "red", "green", "blue", "soft"].flatMap((edge) => ["surface", "ground"].map((on): [string, number[], number[], number] => [`${edge} edge on ${on}`, token(edge), token(on), 3])),
    ["amber-edge on hold-wash", token("amber-edge"), token("hold-wash"), 3],
  ];
  return pairs.flatMap(([name, a, b, least]) => (ratio(a, b) < least ? [`${name}: ${ratio(a, b).toFixed(2)}, needs ${least}`] : []));
}
