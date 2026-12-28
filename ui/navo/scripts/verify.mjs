// Checks every postcondition in docs/trust.md and writes .verify/report.md.
//   node ui/navo/scripts/verify.mjs            everything
//   node ui/navo/scripts/verify.mjs G1 G2      only these
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DIST, NAVO, ROOT, api, build, freePort, needNode, prepareServer, removeHome, run, startServer, typecheck } from "./lib.mjs";
import { addDemoData } from "./demo-data.mjs";
import { replacedFiles } from "./adopt.mjs";
import { audit } from "./i18n.mjs";
import { addDemoPeople } from "./demo-people.mjs";
import { patchedFiles } from "../server/patches.mjs";

const OUT = path.join(NAVO, ".verify");
const NAMES = {
  G1: "Core không bị đụng", G2: "File thay thế còn khớp", G3: "Kiểu dữ liệu", G4: "Bản build là NAVO", G5: "Mở được mọi trang",
  G6: "Duyệt", G7: "Trả lại kèm lý do", G8: "Kéo việc", G9: "Tạo việc trong bảng", G10: "Trang báo cáo riêng",
  G11: "Khung trên điện thoại", G12: "Duyệt trọn màn hình", G13: "Nói dài vẫn thấy chữ mới", G14: "Mở app vào Everything", G15: "Một khung cho mọi màn",
  G16: "Hai ngôn ngữ", G17: "Mở việc bên cạnh bảng", G18: "Lọc nhiều bảng",
  G19: "Duyệt ngay trong Everything", G20: "Everything trên điện thoại", G21: "Nhắn trợ lý riêng",
  G22: "Luật ở server", G23: "Mỗi người một trợ lý", G24: "Nhân viên chỉ dùng nhân sự AI được cấp",
  G25: "Trợ lý tự giao việc", G26: "Không sót thẻ, không đi vòng",
};
const ON_SERVER = Object.keys(NAMES).slice(4, 21);
const asked = process.argv.slice(2).map((id) => id.toUpperCase());
const unknown = asked.filter((id) => !NAMES[id]);
if (unknown.length) { console.error(`Không có mục ${unknown.join(", ")}. Có: ${Object.keys(NAMES).join(", ")}`); process.exit(2); }
const wanted = (id) => !asked.length || asked.includes(id);
const results = new Map();
const started = Date.now();

function expect(truth, message) { if (!truth) throw new Error(message); }
async function until(read, message, limit = 10_000) {
  const end = Date.now() + limit;
  let last;
  do {
    last = await read();
    if (last) return last;
    await new Promise((resolve) => setTimeout(resolve, 150));
  } while (Date.now() < end);
  throw new Error(message);
}
/** Runs one check. The text it returns is the evidence in the report. */
async function check(id, work) {
  if (!wanted(id)) return;
  try {
    results.set(id, { ok: true, note: await work() });
  } catch (error) {
    results.set(id, { ok: false, note: String(error?.message ?? error).split("\n").slice(0, 12).join(" ").slice(0, 900) });
  }
  const { ok, note } = results.get(id);
  console.log(`${ok ? "ĐẠT  " : "HỎNG "} ${id.padEnd(3)} ${NAMES[id]}: ${note}`);
}

const upstream = JSON.parse(fs.readFileSync(path.join(NAVO, "upstream.json"), "utf8"));

async function coreUntouched() {
  const changed = await run("git", ["diff", "--name-only", upstream.commit]);
  expect(!changed.code, `Không so được với bản gốc ${upstream.commit}: ${changed.out}`);
  const added = await run("git", ["ls-files", "--others", "--exclude-standard"]);
  const files = [...new Set(`${changed.out}\n${added.out}`.split("\n").filter(Boolean))];
  const outside = files.filter((file) => !file.startsWith("ui/navo/") && file !== ".github/README.md");
  expect(!outside.length, `${outside.length} file ngoài ui/navo khác bản gốc: ${outside.slice(0, 10).join(", ")}`);
  return `${files.length} file khác bản gốc ${upstream.commit.slice(0, 10)}, tất cả nằm trong phần của NAVO`;
}

async function replacementsMatch() {
  const now = replacedFiles();
  const gone = Object.keys(now).filter((file) => !now[file]);
  const moved = Object.keys(now).filter((file) => now[file] && now[file] !== upstream.replaced[file]);
  const { unused, broken, untranslated } = audit();
  expect(!gone.length && !moved.length && !broken.length && !untranslated.length, [
    untranslated.length && `Chưa có tiếng Anh: ${untranslated.join(" / ")}`,
    gone.length && `Paperclip đã bỏ: ${gone.join(", ")}`, moved.length && `Paperclip đã đổi, cần đọc lại: ${moved.join(", ")}`,
    broken.length && `Dịch làm hỏng cú pháp: ${broken.join(", ")}`,
  ].filter(Boolean).join(". "));
  return `${Object.keys(now).length} file thay thế còn khớp${unused.length ? `, ${unused.length} câu dịch không còn dùng` : ""}`;
}

async function typesFit() {
  const [screens, server] = await Promise.all([typecheck(), run(process.execPath, [path.join(NAVO, "server/typecheck.mjs")])]);
  expect(!screens.code, screens.out);
  expect(!server.code, server.out);
  return `màn hình và server không báo lỗi (${server.out.trim().split("\n").at(-1)})`;
}

/** The rules themselves, against real databases. Each patch still has to fit Paperclip's file, or nothing starts. */
async function serverRules() {
  const report = path.join(OUT, "server-tests.json");
  const { out } = await run(process.execPath, ["node_modules/vitest/vitest.mjs", "run", "--silent", "--reporter=json", `--outputFile=${report}`, "-c", "../ui/navo/server/vitest.config.ts"], { cwd: path.join(ROOT, "server") });
  expect(fs.existsSync(report), out.slice(-600));
  const tests = JSON.parse(fs.readFileSync(report, "utf8"));
  const failed = tests.testResults.flatMap((file) => file.assertionResults).filter((test) => test.status !== "passed").map((test) => test.title);
  expect(tests.success && tests.numPassedTests > 0, `Hỏng: ${failed.join(" / ") || out.slice(-600)}`);
  return `${patchedFiles().length} bản vá còn khớp, ${tests.numPassedTests} bài thử luật đều đạt`;
}

async function buildIsNavo() {
  const before = Date.now();
  const { code, out } = await build();
  expect(!code, `Build lỗi: ${out.slice(-700)}`);
  const page = fs.readFileSync(path.join(DIST, "index.html"), "utf8");
  expect(fs.statSync(path.join(DIST, "index.html")).mtimeMs >= before - 1000, "ui/dist không phải bản vừa build");
  expect(/<title>[^<]*NAVO/.test(page) && /lang="vi"/.test(page) && page.includes("data-navo"), "index.html chưa mang tên NAVO");
  expect(page.includes("You approve. Navo moves."), "Thiếu câu khẩu hiệu");
  expect(fs.readFileSync(path.join(DIST, "favicon.svg")).equals(fs.readFileSync(path.join(NAVO, "public/favicon.svg"))), "Biểu tượng chưa phải của NAVO");
  const scripts = fs.readdirSync(path.join(DIST, "assets")).filter((file) => file.endsWith(".js")).map((file) => fs.readFileSync(path.join(DIST, "assets", file), "utf8")).join("\n");
  expect(["Tự sắp xếp", "Việc mới", "Chờ duyệt"].every((word) => scripts.includes(word)), "Thiếu chữ tiếng Việt");
  return "ui/dist có tên, khẩu hiệu, biểu tượng và tiếng Việt";
}

async function openBrowser() {
  const { chromium } = createRequire(path.join(ROOT, "package.json"))("@playwright/test");
  const choices = [process.env.NAVO_CHROME && { executablePath: process.env.NAVO_CHROME }, {}, { channel: "chrome" }, { channel: "msedge" }].filter(Boolean);
  for (const choice of choices) {
    const browser = await chromium.launch(choice).catch(() => null);
    if (browser) return browser;
  }
  throw new Error("Không tìm thấy trình duyệt. Cài Chrome, hoặc chạy: npx playwright install chromium");
}

const DESKTOP = { name: "may-tinh", viewport: { width: 1440, height: 900 } };
const PHONE = { name: "dien-thoai", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

async function screenChecks({ url, call, demo, browser }) {
  const { company, tasks, boards, agents } = demo;
  const prefix = company.issuePrefix;
  const at = (route) => `${url}/${prefix}/${route}`;
  const open = async ({ name: _name, ...options } = DESKTOP) => {
    const context = await browser.newContext({ ...options, locale: "vi-VN", timezoneId: "Asia/Ho_Chi_Minh" });
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    return page;
  };
  /** Runs a check in its own page and keeps a picture of how it ended. */
  const scene = (id, work, device) => check(id, async () => {
    const page = await open(device);
    const refused = [];
    page.on("response", async (answer) => { if (answer.request().method() !== "GET" && !answer.ok()) refused.push(`${answer.request().method()} ${new URL(answer.url()).pathname}: ${answer.status()} ${(await answer.text().catch(() => "")).slice(0, 200)}`); });
    try { return await work(page); } catch (error) {
      throw new Error([String(error.message).split("\n").slice(0, 4).join(" "), ...refused].join(". Server từ chối: "));
    } finally {
      await page.screenshot({ path: path.join(OUT, `${id}.png`) }).catch(() => {});
      await page.context().close();
    }
  });
  const interaction = async (task) => (await call("GET", `/issues/${task.id}/interactions`))[0];
  const waiting = (page) => page.locator("[data-navo-approve]").getAttribute("data-navo-approve").then(Number);
  const pick = async (page, task) => {
    await page.goto(at("decisions"));
    await page.locator(".navo-queue-row", { hasText: task.title }).click();
    await page.locator("[data-navo-subject]").waitFor();
  };

  await check("G5", async () => {
    const routes = {
      "everything": "everything", "duyet": "decisions", "cong-viec": "issues?view=all", "bang": "projects/marketing/issues", "viec": `issues/${tasks.lan.identifier}`,
      "quy-trinh": "routines", "doi-ngu": "agents", "bao-cao": "reports", "so-do": "org", "tim-kiem": "search", "tro-chuyen": "chats", "tat-ca-bang": "projects",
      "tai-lieu": "artifacts", "ky-nang": "skills", "cong-cu": "apps", "muc-tieu": "goals", "chi-phi": "costs", "nhat-ky": "activity", "cai-dat": "company/settings",
    };
    const jobs = [DESKTOP, PHONE].flatMap((device) => Object.entries(routes).map(([name, route]) => ({ device, name, route })));
    const total = jobs.length;
    const problems = [];
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        const page = await open(job.device);
        const errors = [];
        page.on("pageerror", (error) => errors.push(error.message.slice(0, 160)));
        try {
          await page.goto(at(job.route));
          await page.waitForLoadState("networkidle", { timeout: 6000 }).catch(() => {});
          const seen = await until(() => page.evaluate(() => {
            const main = document.querySelector("main");
            const text = main?.innerText.trim() ?? "";
            return text.length > 5 ? { text, wide: document.documentElement.scrollWidth - innerWidth } : null;
          }), "trang trống");
          if (seen.wide > 1) errors.push(`tràn ngang ${seen.wide}px`);
          if (/something went wrong|page not found|không tìm thấy trang/i.test(seen.text)) errors.push(`trang báo lỗi: ${seen.text.slice(0, 80)}`);
        } catch (error) { errors.push(String(error.message).slice(0, 160)); }
        await page.screenshot({ path: path.join(OUT, `${job.device.name}-${job.name}.png`) }).catch(() => {});
        await page.context().close();
        if (errors.length) problems.push(`${job.device.name} ${job.route}: ${errors.join("; ")}`);
      }
    }));
    expect(!problems.length, problems.join(" | "));
    return `${total} lượt mở (${Object.keys(routes).length} trang, 1440px và 390px) có nội dung, không lỗi, không tràn ngang`;
  });

  await scene("G6", async (page) => {
    await pick(page, tasks.hd);
    const before = await waiting(page);
    expect((await interaction(tasks.hd)).status === "pending", "Thẻ thử không ở trạng thái chờ");
    await page.locator("[data-attention-card]:visible").getByRole("button", { name: "Duyệt chi", exact: true }).click();
    await until(async () => (await interaction(tasks.hd)).status === "accepted", "Server không ghi accepted");
    await until(async () => (await waiting(page)) === before - 1, `Số thẻ chờ không giảm từ ${before} xuống ${before - 1}`);
    const next = await until(async () => {
      const title = await page.locator(".navo-queue-row[aria-current], .navo-queue-row[data-active], .navo-queue-row[aria-selected=true]").first().innerText({ timeout: 500 }).catch(() => "");
      return title && !title.includes(tasks.hd.title) ? title.split("\n")[0] : null;
    }, "Màn hình không sang thẻ kế");
    return `server ghi accepted, còn ${before - 1}/${before} thẻ, tự sang "${next}"`;
  });

  const pinned = (page) => page.locator("[data-navo-waiting]").getAttribute("data-navo-waiting").then(Number);
  await scene("G19", async (page) => {
    await page.goto(at("everything"));
    const before = await until(() => pinned(page).catch(() => 0), "Không có dải chờ duyệt trên ô nhắn");
    const badge = () => page.locator(".navo-rail .navo-badge").innerText().then(Number);
    expect(await badge() === before, `Thanh bên ghi ${await badge()}, trên ô nhắn ghi ${before}`);
    const beside = page.locator(".navo-beside");
    await beside.locator("[data-attention-card]:visible").waitFor();
    // Closed and opened again, the cards are still pinned.
    await beside.getByRole("button", { name: "Đóng", exact: true }).click();
    await page.reload();
    await page.locator(".navo-waiting-row").first().waitFor();
    expect(await pinned(page) === before && !(await beside.count()), `Đóng thẻ rồi tải lại: còn ${await pinned(page)}/${before} thẻ`);
    await page.locator(".navo-waiting-row", { hasText: tasks.kv.title }).click();
    await beside.locator("[data-attention-card]:visible").getByRole("button", { name: "Duyệt", exact: true }).click();
    await until(async () => (await interaction(tasks.kv)).status === "accepted", "Server không ghi accepted");
    await until(async () => (await pinned(page)) === before - 1 && (await badge()) === before - 1, `Số chờ duyệt không giảm từ ${before} xuống ${before - 1} ở cả hai chỗ`);
    const next = await beside.locator("[data-navo-subject]").innerText();
    expect(!next.includes(tasks.kv.title), "Thẻ vừa duyệt vẫn còn mở");
    expect(page.url().includes("/chats/"), `Đã rời Everything sang ${page.url()}`);
    await page.locator(".navo-rail-row", { hasText: agents.mk.name }).click();
    await page.waitForURL(new RegExp(`/chats/${agents.mk.urlKey}$`));
    await until(async () => !(await page.locator("[data-navo-waiting]").count()) && page.locator('[data-testid="task-chat-composer-input"]').count(), "Chat với nhân sự khác hiện dải chờ duyệt");
    expect(await badge() === before - 1, `Sang chat khác, thanh bên ghi ${await badge()} thay vì ${before - 1}`);
    const lit = await page.locator(".navo-rail [aria-current=page]").allInnerTexts();
    expect(lit.join() === agents.mk.name, `Thanh bên đang sáng "${lit.join()}"`);
    await page.getByRole("heading", { name: agents.mk.name, exact: true }).waitFor();
    return `duyệt cạnh chat: server ghi accepted, còn ${before - 1}/${before} ở cả ô nhắn và thanh bên, sang thẻ kế, đóng hay tải lại không mất`;
  });

  // Before the other checks change anything: these only look.
  await Promise.all([
    scene("G11", async (page) => {
      // The installed app shows no browser bar, which is where Paperclip adds a row of its own.
      await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { get: () => true }));
      const other = await call("POST", "/companies", { name: "Công ty thứ hai" });
      for (const route of ["decisions", "issues?view=all", "reports"]) {
        await page.goto(at(route));
        await page.locator("#main-content > *").first().waitFor();
        const header = await page.evaluate(() => [...document.querySelectorAll(".app-breadcrumb, header")].filter((node) => !node.closest("main") && node.getBoundingClientRect().height > 1 && node.checkVisibility()).length);
        expect(!header, `${route} vẫn còn header`);
      }
      await page.getByRole("button", { name: "Mở menu" }).click();
      const menu = page.locator(".navo-menu");
      const places = await menu.locator("nav a").count();
      expect(places >= 12, `Menu chỉ có ${places} trang`);
      await menu.locator(".navo-menu-top button").nth(1).click();
      await page.getByRole("menuitem", { name: other.name }).or(page.getByRole("option", { name: other.name })).or(page.getByRole("button", { name: other.name })).first().click();
      await until(() => page.url().includes(`/${other.issuePrefix}/`), `Không chuyển sang ${other.name}, đang ở ${page.url()}`);
      return `3 tab chính không có header, menu mở từ thanh dưới có ${places} trang, đổi được sang "${other.name}"`;
    }, PHONE),
    scene("G12", async (page) => {
      const seen = [];
      for (const size of [PHONE.viewport, DESKTOP.viewport]) {
        await page.setViewportSize(size);
        await page.goto(at("decisions"));
        await page.locator("[data-navo-subject]").waitFor();
        const state = await until(() => page.evaluate(() => {
          const card = [...document.querySelectorAll("[data-attention-card]")].find((node) => node.checkVisibility());
          const actions = card?.querySelector("[data-decision-actions]");
          const buttons = [...(actions?.querySelectorAll("button, a") ?? [])].filter((node) => node.checkVisibility());
          if (!buttons.length) return null;
          const framed = [card, card.closest(".coordinator-task-commitment")].filter(Boolean).some((node) => { const style = getComputedStyle(node); return parseFloat(style.borderTopWidth) > 0 || style.boxShadow !== "none"; });
          const over = buttons.map((node) => { const box = node.getBoundingClientRect(); const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2); return node.contains(top) || (node.disabled && top?.contains(node) && actions.contains(top)) ? null : `"${node.innerText}" ở ${Math.round(box.y)}px, bên trên là ${top?.outerHTML.slice(0, 120)}`; }).find(Boolean);
          const nav = document.querySelector(".mobile-bottom-nav");
          const floor = nav?.checkVisibility() ? nav.getBoundingClientRect().top : innerHeight;
          return { framed, over, gap: Math.round(floor - actions.getBoundingClientRect().bottom) };
        }), "Không thấy nút duyệt");
        expect(!state.framed, `${size.width}px: vẫn còn khung thẻ`);
        expect(!state.over, `${size.width}px: nút duyệt bị che: ${state.over}`);
        expect(Math.abs(state.gap) <= 1, `${size.width}px: nút duyệt cách mép dưới ${state.gap}px`);
        seen.push(`${size.width}px`);
      }
      return `${seen.join(" và ")}: không khung thẻ, nút duyệt nằm sát mép dưới và bấm được`;
    }),
    scene("G20", async (page) => {
      await page.goto(at("everything"));
      const count = await until(() => pinned(page).catch(() => 0), "Không có dải chờ duyệt trên ô nhắn");
      // The name on top only says whose chat this is. It opens no list of other agents.
      for (const chat of [new URL(page.url()).pathname, `/${prefix}/chats/${agents.mk.id}`]) {
        if (!page.url().endsWith(chat)) await page.goto(new URL(chat, page.url()).href);
        await page.locator('[data-testid="task-chat-composer-input"]').waitFor();
        expect(!(await page.locator('[data-mobile-contextual-nav="agent-chat"]').count()), `Header ở ${chat} vẫn đổi được chatbot`);
      }
      await page.goto(at("everything"));
      await page.locator("[data-navo-chat-name]").click();
      await page.waitForTimeout(500);
      expect(!(await page.getByRole("dialog").count()) && /\/chats\//.test(page.url()), "Bấm tên trên header vẫn mở danh sách chatbot");
      await page.locator(".navo-waiting").waitFor();
      const bar = page.locator(".navo-waiting");
      const place = await page.evaluate(() => {
        const box = document.querySelector(".navo-waiting").getBoundingClientRect();
        return { height: box.height, gap: document.querySelector('[data-testid="task-chat-composer-input"]').getBoundingClientRect().top - box.bottom };
      });
      expect(place.height <= 60 && place.gap >= 0, `Dải cao ${place.height}px, cách ô nhắn ${place.gap}px`);
      await bar.locator("button").first().click();
      await page.waitForURL(/\/decisions$/);
      await page.locator("[data-navo-subject]").waitFor();
      expect(await waiting(page) === count, `Dải ghi ${count}, màn Duyệt có ${await waiting(page)}`);
      expect(await page.locator(".mobile-bottom-nav .navo-badge").innerText().then(Number) === count, "Số ở thanh dưới khác số thẻ");
      return `một dòng ngay trên ô nhắn, bấm vào mở màn Duyệt đủ ${count} thẻ, thanh dưới cũng ghi ${count}, header không đổi chatbot`;
    }, PHONE),
    scene("G13", async (page) => {
      await page.addInitScript(() => {
        window.SpeechRecognition = window.webkitSpeechRecognition = class { start() { window.fakeVoice = this; } stop() { this.onend?.(); } abort() { this.onend?.(); } };
      });
      await page.goto(at("reports"));
      const box = page.getByLabel("Bạn muốn trang này có gì?");
      await box.fill("Mở đầu");
      await page.getByLabel("Nói", { exact: true }).click();
      for (const count of [5, 60, 400]) {
        await page.evaluate((words) => window.fakeVoice.onresult({ results: [[{ transcript: Array.from({ length: words }, (_, index) => `từ${index + 1}`).join(" ") }]] }), count);
        const state = await until(() => box.evaluate((field, last) => (field.value.endsWith(last) ? {
          start: field.value.startsWith("Mở đầu từ1 "), caret: field.selectionStart === field.value.length && document.activeElement === field,
          newest: field.scrollTop + field.clientHeight >= field.scrollHeight - 1, height: field.offsetHeight,
        } : null), `từ${count}`), "Chữ nghe được không vào ô");
        expect(state.start, "Mất phần chữ đã gõ trước khi nói");
        expect(state.caret, `${count} từ: con trỏ không ở cuối`);
        expect(state.newest, `${count} từ: chữ mới nhất bị khuất`);
        expect(state.height <= 0.45 * PHONE.viewport.height, `Ô nhập cao ${state.height}px`);
      }
      return "nói tới 400 từ, con trỏ và chữ mới nhất luôn hiện, chữ gõ trước đó còn nguyên";
    }, PHONE),
    scene("G14", async (page) => {
      const mine = `/${prefix}/chats/${agents.chief.urlKey}`;
      for (const address of [url, at(""), at("dashboard"), at("everything")]) {
        await page.goto(address);
        // Another check may have added a company, and the bare address opens the newest one.
        await page.waitForURL(({ pathname }) => pathname === mine || (address === url && pathname.endsWith("/everything"))).catch(() => { throw new Error(`${address} mở ra ${page.url()}`); });
      }
      // Signing in opens the page twice, and the second time can come just as the first one moves on to the chat.
      await page.addInitScript(() => {
        const replace = history.replaceState;
        history.replaceState = function (...change) {
          if (String(change[2]).includes("/chats/")) {
            history.replaceState = replace;
            queueMicrotask(() => document.querySelector('.navo-rail a[href$="/everything"]').click());
          }
          return replace.apply(this, change);
        };
      });
      await page.goto(at("everything"));
      await page.locator("[data-navo-waiting]").waitFor({ timeout: 10_000 }).catch(() => { throw new Error("Mở Everything hai lần liền nhau, như lúc vừa đăng nhập, thì màn trống"); });
      const empty = await call("POST", "/companies", { name: "Công ty chưa có trợ lý" });
      const here = await page.locator(".navo-rail [aria-current=page]").innerText();
      expect(here.startsWith("Everything"), `Thanh bên đang sáng "${here}"`);
      await page.goto(`${url}/${empty.issuePrefix}/everything`);
      await page.getByRole("link", { name: "Tạo nhân sự đầu tiên" }).waitFor();
      return "địa chỉ gốc, trang công ty và dashboard đều vào chat với trợ lý riêng, ai chưa có thì được mời tạo";
    }),
    scene("G15", async (page) => {
      const frames = {};
      for (const route of ["issues?view=all", "routines", "agents", "reports", "projects", "artifacts", "skills", "apps", "costs", "activity"]) {
        await page.goto(at(route));
        frames[route] = await until(() => page.evaluate(() => {
          const main = document.querySelector("#main-content");
          const box = [...(main?.children ?? [])].map((node) => node.getBoundingClientRect()).find((rect) => rect.width > 300);
          return box ? `${Math.round(box.left)}-${Math.round(box.right)}` : null;
        }), `${route}: chưa có nội dung`);
      }
      await page.goto(at("decisions"));
      await page.locator("[data-navo-subject]").waitFor();
      frames.decisions = await page.evaluate(() => `${Math.round(document.querySelector(".navo-queue-row").getBoundingClientRect().left)}-${Math.round(document.querySelector("[data-navo-subject]").getBoundingClientRect().right)}`);
      const kinds = new Set(Object.values(frames));
      expect(kinds.size === 1, `Khung lệch nhau: ${JSON.stringify(frames)}`);
      return `${Object.keys(frames).length} màn cùng mép trái phải ${[...kinds][0]} ở 1440px`;
    }),
    scene("G16", async (page) => {
      const leaks = [];
      for (const route of ["everything", "decisions", "issues?view=all", "routines", "agents", "reports"]) {
        await page.goto(at(route));
        await page.waitForLoadState("networkidle", { timeout: 6000 }).catch(() => {});
        const found = (await page.locator("body").innerText()).match(/\b(Tasks?|Blocked|Approve|Reject|Review|Settings|Search|Filter|In progress|moving again|No one|hours? ago|minutes? ago)\b/i);
        if (found) leaks.push(`${route}: ${found[0]}`);
      }
      expect(!leaks.length, `Tiếng Anh lẫn trong bản tiếng Việt: ${leaks.join(", ")}`);
      await page.goto(at("company/settings"));
      await page.getByRole("button", { name: "English", exact: true }).click();
      const rail = page.locator(".navo-rail");
      await rail.getByText("Settings", { exact: true }).waitFor();
      await page.goto(at("decisions"));
      const words = (await rail.locator(".navo-rail-item, .navo-rail-section h2").allInnerTexts()).join(" ");
      expect(!/[À-ỹđĐ]/.test(words), `Thanh bên còn tiếng Việt: ${words.replace(/\n/g, " ")}`);
      expect(await page.evaluate(() => document.documentElement.lang) === "en", "Trang chưa khai báo tiếng Anh");
      await page.goto(at("company/settings"));
      await page.getByRole("button", { name: "Tiếng Việt", exact: true }).click();
      await rail.getByText("Cài đặt", { exact: true }).waitFor();
      return "6 màn chính không lẫn tiếng Anh, đổi sang English rồi về Tiếng Việt đều giữ sau khi tải lại";
    }),
    scene("G18", async (page) => {
      const shown = () => page.locator("[data-navo-card]").evaluateAll((cards) => cards.map((card) => card.querySelector(".navo-tag").textContent));
      const settle = (truth, message) => until(async () => { const now = await shown(); return now.length && truth(now) ? now : null; }, message);
      await page.goto(at("issues?view=all"));
      const all = await settle((now) => now.includes("CSKH") && now.includes("Marketing"), "Bảng chung chưa có đủ việc");
      const chip = page.locator(".navo-switch", { hasText: "CSKH" });
      await chip.hover();
      await chip.getByRole("button", { name: "Ẩn CSKH" }).click();
      const without = await settle((now) => !now.includes("CSKH"), "Việc CSKH vẫn hiện");
      expect(without.length === all.filter((name) => name !== "CSKH").length, `Ẩn CSKH còn ${without.length}/${all.length} việc`);
      await page.goto(at("issues?view=all"));
      await settle((now) => !now.includes("CSKH"), "Lựa chọn mất sau khi mở lại");
      await page.getByRole("button", { name: "Tất cả", exact: true }).click();
      await settle((now) => now.length === all.length, "Tất cả không hiện lại đủ việc");
      for (const name of ["Marketing", "Kế toán"]) await page.getByRole("button", { name, exact: true }).click();
      const wanted = all.filter((name) => ["Marketing", "Kế toán"].includes(name)).length;
      const two = await settle((now) => now.length === wanted && new Set(now).size === 2 && now.every((name) => ["Marketing", "Kế toán"].includes(name)), "Chọn hai bảng không hiện đúng việc của hai bảng đó");
      return `ẩn CSKH còn ${without.length}/${all.length} việc và giữ khi mở lại, chọn Marketing với Kế toán hiện ${two.length} việc`;
    }),
  ]);

  const REASON = "Thêm giờ shipper tới lấy áo";
  const TITLE = "Kiểm tra: viết bài giới thiệu áo dài";
  const REQUEST = "Thêm doanh thu theo ngày của tuần này";
  const MESSAGE = "Kiểm tra: đếm thêm kệ số 3";
  await Promise.all([
    scene("G21", async (page) => {
      await page.goto(at("everything"));
      const card = page.locator(".navo-beside [data-attention-card]:visible");
      await card.waitFor();
      const box = page.locator('[data-testid="task-chat-composer-input"] :is(textarea, [contenteditable=true])');
      const words = () => box.evaluate((field) => field.value ?? field.innerText);
      await page.locator(".navo-beside").getByRole("button", { name: `Hỏi ${agents.chief.name}` }).click();
      const code = await until(async () => (await words()).match(/LUM-\d+/)?.[0], "Câu hỏi về thẻ không vào ô nhắn");
      const task = Object.values(tasks).find((entry) => entry.identifier === code);
      const { id } = await call("POST", `/companies/${company.id}/chats/${agents.chief.id}`, {});
      const mine = async () => (await call("GET", `/issues/${id}/comments`)).filter((comment) => comment.authorUserId && comment.body.includes(task.identifier));
      expect(!(await mine()).length, "Câu hỏi tự gửi khi chưa bấm gửi");
      await box.click();
      await page.keyboard.press("Enter");
      await until(async () => (await mine()).length === 1, "Tin nhắn không có trên server");
      const reply = await until(async () => (await call("GET", `/issues/${id}/comments`)).find((comment) => comment.authorAgentId === agents.chief.id && comment.body.startsWith(`[${task.identifier} `)), "Trợ lý không trả lời", 30_000);
      const chip = page.locator('[data-testid="task-chat-thread"] a[href*="/issues/"]', { hasText: `${task.identifier} ${task.title}` }).last();
      await chip.click();
      await page.locator(".navo-peek").getByText(task.title).first().waitFor();
      expect(page.url().includes("/chats/"), `Đã rời Everything sang ${page.url()}`);
      return `câu hỏi điền sẵn, chỉ gửi khi bấm, ${agents.chief.name} trả lời ${reply.body.length} chữ, việc trong câu trả lời mở ngay bên cạnh`;
    }),
    scene("G17", async (page) => {
      const task = tasks.kho;
      await page.goto(at("issues?view=all"));
      await page.locator(`[data-navo-card="${tasks.kv.identifier}"] a`).click();
      const side = page.locator(".navo-peek");
      await side.getByText(tasks.kv.title).first().waitFor();
      await page.locator(`[data-navo-card="${task.identifier}"] a`).click();
      await side.getByText(task.title).first().waitFor();
      expect(new URL(page.url()).pathname.endsWith("/issues"), `Đã rời bảng sang ${page.url()}`);
      await side.locator("[contenteditable=true], textarea").last().click();
      await page.keyboard.type(MESSAGE);
      await page.keyboard.press("Enter");
      await until(async () => (await call("GET", `/issues/${task.id}/comments`)).some((comment) => comment.body.includes(MESSAGE)), "Tin nhắn không có trên server");
      await side.getByRole("button", { name: "Chi tiết", exact: true }).click();
      await side.getByText("Trạng thái", { exact: true }).waitFor();
      await side.getByRole("button", { name: "Đóng", exact: true }).click();
      await side.waitFor({ state: "detached" });
      return `mở ${tasks.kv.identifier} rồi ${task.identifier} cạnh bảng, nhắn từ đó tới server, xem được trạng thái, đóng lại vẫn ở bảng`;
    }),
    scene("G7", async (page) => {
      await pick(page, tasks.lan);
      const card = page.locator("[data-attention-card]:visible");
      await card.getByRole("button", { name: "Sửa lại…" }).click();
      await card.locator("textarea").fill(REASON);
      await card.getByRole("button", { name: "Sửa lại", exact: true }).click();
      const saved = await until(async () => { const found = await interaction(tasks.lan); return found.status === "rejected" ? found : null; }, "Server không ghi rejected");
      expect(saved.result?.reason === REASON, `Lý do trên server là ${JSON.stringify(saved.result?.reason)}`);
      return `server ghi rejected với lý do "${REASON}"`;
    }),
    scene("G8", async (page) => {
      await page.goto(at("projects/marketing/issues"));
      const card = page.locator(`[data-navo-card="${tasks.sub.identifier}"]`);
      const target = page.locator("[data-navo-column=backlog]");
      const from = await card.boundingBox();
      const to = await target.boundingBox();
      const before = (await call("GET", `/issues/${tasks.sub.id}`)).status;
      expect(before === "todo", `Việc thử đang ở ${before}`);
      await page.mouse.move(from.x + from.width / 2, from.y + 12);
      await page.mouse.down();
      await page.mouse.move(from.x + from.width / 2 - 20, from.y + 24, { steps: 5 });
      await page.mouse.move(to.x + to.width / 2, to.y + 90, { steps: 15 });
      await page.waitForTimeout(150);
      await page.mouse.up();
      await until(async () => (await call("GET", `/issues/${tasks.sub.id}`)).status === "backlog", "Trạng thái trên server không đổi sang backlog");
      await target.locator(`[data-navo-card="${tasks.sub.identifier}"]`).waitFor();
      return `${tasks.sub.identifier}: server đổi từ todo sang backlog`;
    }),
    scene("G9", async (page) => {
      await page.goto(at("projects/ke-toan/issues"));
      const board = boards.kt;
      const route = board.urlKey ?? board.id;
      if (!page.url().includes(route)) await page.goto(at(`projects/${route}/issues`));
      await page.locator("[data-navo-column=todo] .navo-add").click();
      const dialog = page.getByRole("dialog");
      await dialog.locator("[contenteditable=true]").first().click();
      await page.keyboard.type(TITLE);
      await dialog.getByRole("button", { name: "Tạo việc" }).click();
      const made = await until(async () => (await call("GET", `/companies/${company.id}/issues`)).find((issue) => `${issue.title}\n${issue.description}`.includes(TITLE)), "Không thấy việc mới trên server");
      expect(made.projectId === board.id, `Việc mới thuộc bảng ${made.projectId}, không phải ${board.id}`);
      return `${made.identifier} thuộc bảng ${board.name}, trạng thái ${made.status}`;
    }),
    scene("G10", async (page) => {
      const pageTask = async () => (await call("GET", `/companies/${company.id}/issues?q=navo-page`)).find((issue) => issue.description?.includes("navo-page:"));
      expect(!(await pageTask()), "Người dùng đã có trang riêng từ trước");
      await page.goto(at("reports"));
      await page.getByLabel("Tự sắp xếp").click();
      await page.getByRole("button", { name: "Đang bị kẹt", exact: true }).click();
      const task = await until(pageTask, "Không thấy việc giữ trang cá nhân");
      await until(() => call("GET", `/issues/${task.id}/documents/navo-reports`).catch(() => null), "Trang chưa được lưu");
      await page.locator('[data-navo-block="bi-ket"]').waitFor();
      await page.reload();
      await page.locator('[data-navo-block="bi-ket"]').waitFor();

      await page.getByLabel("Bạn muốn trang này có gì?").fill(REQUEST);
      await page.getByLabel("Gửi", { exact: true }).click();
      await until(async () => (await call("GET", `/issues/${task.id}/comments`)).some((comment) => comment.body.endsWith(REQUEST)), "Yêu cầu không có trên server");
      const asked = await call("GET", `/issues/${task.id}`);
      expect(asked.assigneeAgentId === agents.chief.id, "Yêu cầu chưa giao cho nhân sự AI điều phối");
      expect(asked.visibility === "private", `Trang cá nhân đang ở chế độ ${asked.visibility}`);

      const saved = await call("GET", `/issues/${task.id}/documents/navo-reports`);
      const body = '```json\n{"version":1,"blocks":[{"type":"khong-co"},{"id":"tot","type":"note","title":"Ghi chú","text":"Ô này đúng"}]}\n```';
      await call("PUT", `/issues/${task.id}/documents/navo-reports`, { title: "Báo cáo", format: "markdown", body, changeSummary: null, baseRevisionId: saved.latestRevisionId });
      await page.reload();
      await page.locator('[data-navo-block="tot"]').waitFor();
      expect(await page.locator("[data-navo-block]").count() === 1, "Ô hỏng vẫn hiện");
      return `ô mới còn sau khi tải lại, yêu cầu tới ${agents.chief.name}, việc để riêng tư, dữ liệu hỏng bị bỏ mà trang vẫn mở`;
    }),
  ]);
}

const team = (page) => page.locator(".navo-rail-row").allInnerTexts();
const words = (page) => page.locator('[data-testid="task-chat-composer-input"] :is(textarea, [contenteditable=true])');
/** The status a person gets for a request. */
const statusOf = (person, method, route, body) => person.call(method, route, body).then(() => 200, (error) => Number(/: (\d{3}) /.exec(error.message)?.[1]));

/** An owner and two employees, each signed in in their own browser. */
async function asPeople(id, browser, { url, people, lets }) {
  const at = (route) => `${url}/${people.company.issuePrefix}/${route}`;
  const pages = {};
  for (const name of ["owner", "lan", "duc"]) {
    const context = await browser.newContext({ ...DESKTOP, name: undefined, locale: "vi-VN", timezoneId: "Asia/Ho_Chi_Minh" });
    await context.addCookies(people[name].cookies);
    pages[name] = await context.newPage();
    pages[name].setDefaultTimeout(20_000);
  }
  try {
    return await lets({ ...people, pages, at });
  } finally {
    for (const [name, page] of Object.entries(pages)) await page.screenshot({ path: path.join(OUT, `${id}-${name}.png`) }).catch(() => {});
    await Promise.all(Object.values(pages).map((page) => page.context().close()));
  }
}

async function ownAssistants({ company, owner, lan, duc, chief, marketer, pages, at }) {
  await pages.lan.goto(at("everything"));
  await pages.lan.locator('[data-navo-assistant="none"]').waitFor();
  expect(!(await team(pages.lan)).includes(chief.name) && (await team(pages.lan)).includes(marketer.name), `Lan thấy: ${await team(pages.lan)}`);
  await pages.lan.getByLabel("Tên trợ lý").fill("Trợ lý của Lan");
  await pages.lan.screenshot({ path: path.join(OUT, "G23-tao.png") });
  await pages.lan.getByRole("button", { name: "Tạo trợ lý", exact: true }).click();
  await pages.lan.waitForURL(/\/chats\//);
  const { mine } = await lan.call("GET", `/companies/${company.id}/navo/assistants`);
  expect(mine.length === 1, "Server không ghi trợ lý của Lan");
  await words(pages.lan).click();
  await pages.lan.keyboard.type("Hôm nay có gì cần tôi quyết?");
  await pages.lan.keyboard.press("Enter");
  const chat = await lan.call("POST", `/companies/${company.id}/chats/${mine[0].agentId}`, {});
  await until(async () => (await lan.call("GET", `/issues/${chat.id}/comments`)).some((comment) => comment.authorAgentId === mine[0].agentId), "Trợ lý của Lan không trả lời", 40_000);
  expect(!(await pages.lan.getByText("đọc được cuộc chat này").count()), "Chat của Lan còn dòng ghi ai đọc được");

  const use = `/companies/${company.id}/chats/${mine[0].agentId}`;
  expect(await statusOf(owner, "GET", `/issues/${chat.id}/comments`) === 200, "Chủ công ty không đọc được chat của Lan");
  expect(await statusOf(duc, "GET", `/issues/${chat.id}/comments`) === 404, "Đồng nghiệp đọc được chat của Lan");
  for (const person of [owner, duc]) expect(await statusOf(person, "POST", use, {}) === 403, `${person.name} chat được với trợ lý của Lan`);
  expect(await statusOf(duc, "PATCH", `/agents/${mine[0].agentId}`, { title: "Của tôi" }) === 403, "Đồng nghiệp sửa được trợ lý của Lan");

  await pages.duc.goto(at("everything"));
  await pages.duc.locator('[data-navo-assistant="none"]').waitFor();
  expect((await team(pages.duc)).join() === marketer.name, `Đức thấy: ${await team(pages.duc)}`);
  await pages.duc.goto(at(`chats/${mine[0].agentId}`));
  await pages.duc.getByText("là trợ lý riêng của người khác").waitFor();
  expect(!(await pages.duc.getByRole("link", { name: "Đọc cuộc chat" }).count()), "Đồng nghiệp thấy nút đọc chat");
  await pages.owner.goto(at("everything"));
  await pages.owner.waitForURL(new RegExp(`/chats/${chief.urlKey}$`));
  await pages.owner.goto(at(`chats/${mine[0].agentId}`));
  await pages.owner.getByRole("link", { name: "Đọc cuộc chat" }).click();
  await pages.owner.getByText("Hôm nay có gì cần tôi quyết?").first().waitFor();
  await pages.owner.locator("[data-navo-reading]").waitFor();
  expect(!(await words(pages.owner).count()), "Chủ công ty vẫn thấy ô nhắn trong chat của Lan");
  return "Lan tự tạo trợ lý và được trả lời; chủ công ty đọc được nhưng không nhắn được; Đức không thấy, không đọc, không nhắn, không sửa được";
}

/** The owner turns shared agents on and off for Lan. */
async function givenAgents({ company, owner, lan, duc, marketer, accountant, pages, at }) {
  const chatWith = (agent) => `/companies/${company.id}/chats/${agent.id}`;
  const old = await lan.call("POST", chatWith(marketer), {});
  await lan.call("POST", `/issues/${old.id}/comments`, { body: "Viết giúp bài đăng tuần này", clientRequestId: crypto.randomUUID() });
  expect(await statusOf(lan, "POST", chatWith(accountant), {}) === 403, `Lan chat được với ${accountant.name} khi chưa được cấp`);

  await pages.owner.goto(at("company/settings/members"));
  const row = pages.owner.locator(`[data-navo-access="${lan.id}"]`);
  await row.getByText("1/2 nhân sự AI").waitFor();
  await row.getByRole("button").first().click();
  await row.getByRole("switch", { name: accountant.name }).click();
  await row.getByText("2/2 nhân sự AI").waitFor();
  await until(async () => await statusOf(lan, "POST", chatWith(accountant), {}) === 200, `Đã bật mà Lan vẫn không chat được với ${accountant.name}`);
  await row.getByRole("switch", { name: marketer.name }).click();
  await row.getByText("1/2 nhân sự AI").waitFor();
  await until(async () => await statusOf(lan, "POST", `/issues/${old.id}/comments`, { body: "Còn đó không?", clientRequestId: crypto.randomUUID() }) === 403, `Đã tắt mà Lan vẫn nhắn được cho ${marketer.name}`);
  await pages.owner.screenshot({ path: path.join(OUT, "G24-chon.png") });
  await pages.owner.reload();
  await row.getByText("1/2 nhân sự AI").waitFor();
  expect(await statusOf(lan, "POST", `/companies/${company.id}/issues`, { title: "Việc thử", assigneeAgentId: marketer.id }) === 403, `Lan giao được việc cho ${marketer.name}`);
  expect(await statusOf(lan, "PUT", `/companies/${company.id}/navo/access/${lan.id}`, { agentIds: [marketer.id], allowed: true }) === 403, "Lan tự cấp quyền cho mình được");

  await pages.lan.goto(at("agents/all"));
  await pages.lan.locator(".navo-rail-row", { hasText: accountant.name }).waitFor();
  expect(!(await team(pages.lan)).includes(marketer.name), `Lan vẫn thấy ${marketer.name} ở thanh bên`);
  await pages.lan.locator("#main-content").getByText(accountant.name, { exact: true }).first().waitFor();
  expect(!(await pages.lan.locator("#main-content").getByText(marketer.name, { exact: true }).count()), `Lan vẫn thấy ${marketer.name} ở Đội ngũ`);
  const { others } = await lan.call("GET", `/companies/${company.id}/navo/assistants`);
  const personal = (await owner.call("GET", `/companies/${company.id}/agents`)).filter((agent) => others.includes(agent.id));
  expect(personal.length, "Không có trợ lý của người khác để thử");
  await pages.owner.goto(at("agents/all"));
  for (const { name } of personal) {
    expect(!(await pages.lan.locator("#main-content").getByText(name, { exact: true }).count()), `Lan thấy ${name}, trợ lý của người khác, ở Đội ngũ`);
    await pages.owner.locator("#main-content").getByText(name, { exact: true }).first().waitFor();
  }
  await pages.lan.goto(at(`chats/${marketer.urlKey}`));
  await pages.lan.getByText(`Bạn chưa được dùng ${marketer.name}`).waitFor();
  await pages.lan.getByRole("link", { name: "Đọc cuộc chat cũ" }).click();
  await pages.lan.getByText("Viết giúp bài đăng tuần này").first().waitFor();
  await pages.lan.locator("[data-navo-reading]").waitFor();
  expect(!(await words(pages.lan).count()), `Lan vẫn thấy ô nhắn trong chat cũ với ${marketer.name}`);
  await pages.lan.screenshot({ path: path.join(OUT, "G24-chat-cu.png") });
  await pages.lan.goto(at("company/settings/members"));
  await pages.lan.getByText("Bạn không có quyền quản lý thành viên").waitFor();
  expect(!(await pages.lan.locator("[data-navo-access]").count()), "Nhân viên thấy chỗ cấp quyền");

  const task = await owner.call("POST", `/companies/${company.id}/issues`, { title: "Đối chiếu tiền tuần này", assigneeAgentId: accountant.id });
  await pages.duc.goto(at(`issues/${task.identifier}`));
  await pages.duc.locator("[data-navo-not-given]").waitFor();
  // The box is still there: a comment is also for the people on the task.
  await words(pages.duc).first().waitFor();
  return `chủ công ty bật ${accountant.name} và tắt ${marketer.name} cho Lan; Lan dùng được ngay người vừa bật, không nhắn, giao việc hay thấy được người vừa tắt, vẫn đọc chat cũ, và không tự cấp quyền được`;
}

/** Lan asks without naming anyone; the assistant chooses out of the agents Lan may use, and Lan decides what has to be decided. */
async function handsWorkOn({ company, owner, lan, marketer, accountant, pages, at }) {
  const allow = (agent, allowed) => owner.call("PUT", `/companies/${company.id}/navo/access/${lan.id}`, { agentIds: [agent.id], allowed });
  await allow(marketer, true);
  await allow(accountant, false);
  const mine = async () => (await lan.call("GET", `/companies/${company.id}/navo/assistants`)).mine[0];
  if (!(await mine())) await lan.call("POST", `/companies/${company.id}/navo/assistant`, { name: "Trợ lý của Lan" });
  const { agentId } = await mine();
  const chat = await lan.call("POST", `/companies/${company.id}/chats/${agentId}`, {});
  const said = async (text) => (await lan.call("GET", `/issues/${chat.id}/comments`)).find((comment) => comment.authorAgentId === agentId && comment.body.includes(text));
  const tasks = () => lan.call("GET", `/companies/${company.id}/issues`);
  const ask = async (text) => {
    await words(pages.lan).click();
    await pages.lan.keyboard.type(text);
    await pages.lan.keyboard.press("Enter");
  };
  await pages.lan.goto(at("everything"));
  await words(pages.lan).waitFor();

  const POST = "Viết bài khoe áo dài mới về";
  await ask(POST);
  const task = await until(async () => (await tasks()).find((entry) => entry.title === POST), "Trợ lý không tạo việc", 40_000);
  expect(task.assigneeAgentId === marketer.id, `Việc không tới ${marketer.name}`);
  await until(() => said(`Tôi giao cho ${marketer.name}`), "Trợ lý không nói đã giao cho ai", 40_000);
  const line = pages.lan.locator(`[data-navo-handed-task="${task.identifier}"]`);
  await line.getByText(marketer.name, { exact: true }).waitFor();
  await pages.lan.screenshot({ path: path.join(OUT, "G25-dang-lam.png") });
  await line.click();
  await pages.lan.locator(".navo-peek").getByText(POST).first().waitFor();
  expect(pages.lan.url().includes("/chats/"), `Đã rời Everything sang ${pages.lan.url()}`);
  const waiting = pages.lan.locator('[data-navo-waiting="1"]');
  // Paperclip refreshes the list every 45 seconds outside its own page.
  await waiting.waitFor({ timeout: 15_000 });
  expect((await lan.call("GET", `/issues/${task.id}/interactions`)).at(-1).status === "pending", "Thẻ đã bị trả lời trước khi Lan bấm");
  await line.waitFor({ state: "detached" });
  await waiting.getByRole("button").first().click();
  const card = pages.lan.locator(".navo-beside [data-attention-card]:visible");
  await card.getByRole("button", { name: "Đăng", exact: true }).click();
  await until(() => said("Xong rồi bạn nhé"), "Việc xong mà trợ lý không báo lại", 60_000);

  await pages.lan.getByTestId("coordinator-chat-decision-receipt").getByText("Đã duyệt").waitFor();
  const MONEY = "Đối chiếu doanh thu tuần này";
  await ask(MONEY);
  await until(() => said("cần người làm Kế toán"), `Trợ lý không nói là thiếu người làm Kế toán`, 40_000);
  expect(!(await tasks()).some((entry) => entry.title === MONEY), `Trợ lý vẫn tạo việc cho ${accountant.name}`);
  await pages.lan.screenshot({ path: path.join(OUT, "G25-xong.png") });
  return `Lan không nêu tên ai, trợ lý tự giao cho ${marketer.name}; thẻ chờ Lan bấm, xong thì báo lại trong chat; việc của ${accountant.name} không được giao vì Lan chưa được dùng`;
}

/** A card about the whole company reaches the owner, and an employee cannot start the waiting task of an agent they were not given. */
async function nothingMissed({ company, owner, lan, accountant, pages, at }) {
  await owner.call("PUT", `/companies/${company.id}/navo/access/${lan.id}`, { agentIds: [accountant.id], allowed: false });
  const count = async (page) => Number(await page.locator("[data-navo-waiting]").getAttribute("data-navo-waiting"));
  await pages.owner.goto(at("everything"));
  await pages.owner.locator("[data-navo-waiting]").waitFor();
  const before = await count(pages.owner);
  const broken = await owner.call("POST", `/companies/${company.id}/agents`, { name: "Sơn", role: "general", title: "In ấn", adapterType: "process", adapterConfig: { command: process.execPath, args: ["-e", "process.exit(3)"] } });
  await owner.call("POST", `/agents/${broken.id}/wakeup`, {});
  await until(async () => (await owner.call("GET", `/agents/${broken.id}`)).status === "error", "Nhân sự hỏng không báo lỗi", 30_000);
  await pages.owner.reload();
  await until(async () => (await count(pages.owner)) === before + 1, `Nhân sự AI bị lỗi mà số thẻ của chủ công ty vẫn là ${before}`);
  await pages.owner.goto(at("decisions"));
  await pages.owner.getByRole("button", { name: "Tất cả" }).first().click().catch(() => {});
  await pages.owner.locator("[data-attention-card]", { hasText: broken.name }).first().waitFor();
  await pages.owner.screenshot({ path: path.join(OUT, "G26-the.png") });

  const task = await owner.call("POST", `/companies/${company.id}/issues`, { title: "Trả tiền vải tháng này", status: "backlog", assigneeAgentId: accountant.id });
  expect(await statusOf(lan, "PATCH", `/issues/${task.id}`, { status: "todo" }) === 403, `Lan cho ${accountant.name} bắt đầu việc được`);
  await pages.lan.goto(at(`issues/${task.identifier}`));
  await pages.lan.locator("[data-navo-not-given]").waitFor();
  await words(pages.lan).first().click();
  await pages.lan.keyboard.type("Khi nào trả vậy?");
  await pages.lan.keyboard.press("Enter");
  await until(async () => (await owner.call("GET", `/issues/${task.id}/comments`)).length === 1, "Bình luận của Lan không được lưu");
  await pages.lan.getByText("Khi nào trả vậy?").first().waitFor();
  expect(!(await pages.lan.getByText("Đang chuẩn bị").count()), `Màn của Lan báo ${accountant.name} đang làm, trong khi không chạy`);
  for (const size of [DESKTOP.viewport, PHONE.viewport]) {
    await pages.lan.setViewportSize(size);
    const [note, box] = [await pages.lan.locator("[data-navo-not-given]").boundingBox(), await words(pages.lan).first().boundingBox()];
    expect(note && note.y + note.height <= box.y, `Màn rộng ${size.width}px: lời giải thích không nằm trên ô nhắn`);
  }
  await pages.lan.screenshot({ path: path.join(OUT, "G26-lan.png") });
  expect((await owner.call("GET", `/issues/${task.id}`)).status === "backlog", "Việc đã bị chuyển đi");
  return `thẻ báo ${broken.name} bị lỗi tới chủ công ty; Lan không cho ${accountant.name} bắt đầu việc đang chờ được, bình luận thì được lưu và màn nói rõ ${accountant.name} không làm theo`;
}

/** People have to sign in here, so this check gets a server of its own. */
async function withAccounts() {
  const checks = { G23: ownAssistants, G24: givenAgents, G25: handsWorkOn, G26: nothingMissed };
  const ids = Object.keys(checks).filter(wanted);
  if (!ids.length) return;
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "navo-verify-"));
  let server;
  let browser;
  try {
    [server, browser] = await Promise.all([startServer({ home, port: await freePort(), isolated: true, accounts: true, logFile: path.join(OUT, "server-accounts.log") }), openBrowser()]);
    const people = await addDemoPeople(server.url);
    for (const id of ids) await check(id, () => asPeople(id, browser, { url: server.url, people, lets: checks[id] }));
  } catch (error) {
    for (const id of ids) if (!results.has(id)) await check(id, () => { throw new Error(`Chưa chạy được. ${error.message}`); });
  } finally {
    await browser?.close();
    await server?.stop();
    removeHome(home);
  }
}

async function onServer() {
  const ids = ON_SERVER.filter(wanted);
  if (!ids.length) return;
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "navo-verify-"));
  let server;
  let browser;
  try {
    const ready = await prepareServer();
    expect(!ready.code, ready.out.slice(-600));
    [server, browser] = await Promise.all([startServer({ home, port: await freePort(), isolated: true, logFile: path.join(OUT, "server.log") }), openBrowser()]);
    const call = api(server.url);
    await screenChecks({ url: server.url, call, demo: await addDemoData(call), browser });
  } catch (error) {
    for (const id of ids) if (!results.has(id)) await check(id, () => { throw new Error(`Chưa chạy được. ${error.message}`); });
  } finally {
    await browser?.close();
    await server?.stop();
    removeHome(home);
  }
}

try { needNode(); } catch (error) { console.error(error.message); process.exit(2); }
if (!fs.existsSync(path.join(ROOT, "node_modules/typescript"))) { console.error("Chưa cài gói. Chạy node ui/navo/scripts/start.mjs một lần trước."); process.exit(2); }
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
await Promise.all([
  check("G1", coreUntouched),
  check("G2", replacementsMatch),
  check("G3", typesFit),
  check("G4", buildIsNavo),
]);
if (wanted("G4") ? results.get("G4").ok : fs.existsSync(path.join(DIST, "index.html"))) {
  await onServer();
  await Promise.all([withAccounts(), check("G22", serverRules)]);
} else for (const id of [...ON_SERVER, "G22", "G23", "G24", "G25", "G26"]) await check(id, () => { throw new Error("Chưa chạy vì chưa có bản build"); });

const rows = Object.keys(NAMES).filter((id) => results.has(id)).map((id) => ({ id, ...results.get(id) }));
const failed = rows.filter((row) => !row.ok);
const head = (await run("git", ["rev-parse", "--short", "HEAD"])).out.trim();
const { missing, total } = audit();
fs.writeFileSync(path.join(OUT, "report.md"), `# Kết quả kiểm tra NAVO

${rows.length - failed.length}/${rows.length} mục đạt, chạy ${Math.round((Date.now() - started) / 1000)} giây, lúc ${new Date().toISOString()}, bản ${head}, Paperclip ${upstream.commit.slice(0, 10)}.

| Mã | Phần | Kết quả | Bằng chứng |
|---|---|---|---|
${rows.map((row) => `| ${row.id} | ${NAMES[row.id]} | ${row.ok ? "Đạt" : "**Hỏng**"} | ${row.note.replace(/\|/g, "\\|")} |`).join("\n")}

Còn ${missing.size} câu ở các màn ít dùng chưa có tiếng Việt, trên ${total} chỗ hiện chữ. Xem bằng \`node ui/navo/scripts/i18n.mjs\`.
Những gì lệnh này không kiểm được nằm ở cuối [docs/trust.md](../docs/trust.md).
`);
console.log(`\n${rows.length - failed.length}/${rows.length} mục đạt. Báo cáo: ${path.relative(process.cwd(), path.join(OUT, "report.md"))}`);
process.exit(failed.length ? 1 : 0);
