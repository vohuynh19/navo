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

const OUT = path.join(NAVO, ".verify");
const NAMES = {
  G1: "Core không bị đụng", G2: "File thay thế còn khớp", G3: "Kiểu dữ liệu", G4: "Bản build là NAVO", G5: "Mở được mọi trang",
  G6: "Duyệt", G7: "Trả lại kèm lý do", G8: "Kéo việc", G9: "Tạo việc trong bảng", G10: "Trang báo cáo riêng",
  G11: "Khung trên điện thoại", G12: "Duyệt trọn màn hình", G13: "Nói dài vẫn thấy chữ mới", G14: "Mở app vào Duyệt", G15: "Một khung cho mọi màn",
  G16: "Hai ngôn ngữ", G17: "Mở việc bên cạnh bảng", G18: "Lọc nhiều bảng",
};
const ON_SERVER = Object.keys(NAMES).slice(4);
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
  const interaction = async (task) => (await call("GET", `/issues/${task.id}/interactions`)).at(-1);
  const waiting = (page) => page.locator("[data-navo-approve]").getAttribute("data-navo-approve").then(Number);
  const pick = async (page, task) => {
    await page.goto(at("decisions"));
    await page.locator(".navo-queue-row", { hasText: task.title }).click();
    await page.locator("[data-navo-subject]").waitFor();
  };

  await check("G5", async () => {
    const routes = {
      "duyet": "decisions", "cong-viec": "issues?view=all", "bang": "projects/marketing/issues", "viec": `issues/${tasks.lan.identifier}`,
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
          const reachable = buttons.every((node) => { const box = node.getBoundingClientRect(); return node.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)); });
          const nav = document.querySelector(".mobile-bottom-nav");
          const floor = nav?.checkVisibility() ? nav.getBoundingClientRect().top : innerHeight;
          return { framed, reachable, gap: Math.round(floor - actions.getBoundingClientRect().bottom) };
        }), "Không thấy nút duyệt");
        expect(!state.framed, `${size.width}px: vẫn còn khung thẻ`);
        expect(state.reachable, `${size.width}px: nút duyệt bị che`);
        expect(Math.abs(state.gap) <= 1, `${size.width}px: nút duyệt cách mép dưới ${state.gap}px`);
        seen.push(`${size.width}px`);
      }
      return `${seen.join(" và ")}: không khung thẻ, nút duyệt nằm sát mép dưới và bấm được`;
    }),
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
      for (const address of [url, at(""), at("dashboard")]) {
        await page.goto(address);
        await page.waitForURL(/\/decisions$/).catch(() => { throw new Error(`${address} mở ra ${page.url()}`); });
      }
      expect(!(await page.locator(".navo-rail").innerText()).includes("Trang chủ"), "Thanh bên vẫn còn Trang chủ");
      return "địa chỉ gốc, trang công ty và dashboard đều vào Duyệt";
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
      for (const route of ["decisions", "issues?view=all", "routines", "agents", "reports"]) {
        await page.goto(at(route));
        await page.waitForLoadState("networkidle", { timeout: 6000 }).catch(() => {});
        const found = (await page.locator("body").innerText()).match(/\b(Tasks?|Blocked|Approve|Reject|Review|Settings|Search|Filter|In progress|moving again|No one|hours? ago|minutes? ago)\b/i);
        if (found) leaks.push(`${route}: ${found[0]}`);
      }
      expect(!leaks.length, `Tiếng Anh lẫn trong bản tiếng Việt: ${leaks.join(", ")}`);
      await page.goto(at("company/settings"));
      await page.getByRole("button", { name: "English", exact: true }).click();
      const rail = page.locator(".navo-rail");
      await rail.getByText("Approve", { exact: true }).waitFor();
      await page.goto(at("decisions"));
      const words = await rail.innerText();
      expect(!/[À-ỹđĐ]/.test(words), `Thanh bên còn tiếng Việt: ${words.replace(/\n/g, " ")}`);
      expect(await page.evaluate(() => document.documentElement.lang) === "en", "Trang chưa khai báo tiếng Anh");
      await page.goto(at("company/settings"));
      await page.getByRole("button", { name: "Tiếng Việt", exact: true }).click();
      await rail.getByText("Duyệt", { exact: true }).waitFor();
      return "5 màn chính không lẫn tiếng Anh, đổi sang English rồi về Tiếng Việt đều giữ sau khi tải lại";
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
  check("G3", async () => { const { code, out } = await typecheck(); expect(!code, out); return "tsc không báo lỗi"; }),
  check("G4", buildIsNavo),
]);
if (wanted("G4") ? results.get("G4").ok : fs.existsSync(path.join(DIST, "index.html"))) await onServer();
else for (const id of ON_SERVER) await check(id, () => { throw new Error("Chưa chạy vì chưa có bản build"); });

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
