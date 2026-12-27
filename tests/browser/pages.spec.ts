import { expect, test, type Page } from "@playwright/test";
import { MODELS } from "../../app/data/arena.ts";

const site = "https://georgebuilds.github.io/llm-arena";
const provider = "https://openrouter.ai/api/v1/chat/completions";
const providerHeaders = { "access-control-allow-origin": "*" };
const key = "llm-arena-browser-test-only";
const topic = "What makes a reliable night bus?";
const opening = "How should we measure a reliable night bus?";
const reply = "Publish a timetable and measure missed connections.";
const reason = "The answer proposed two concrete reliability measures.";

test.beforeEach(async ({ context, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    if (url.href === "https://analytics.georgebuilds.com/b.js") {
      return route.fulfill({ contentType: "text/javascript", body: "void 0;" });
    }
    return route.abort();
  });
});

test("serves prerendered Pages metadata, routes, and assets under the project path", async ({ page, request, baseURL }) => {
  const home = await request.get(baseURL!);
  expect(home.ok()).toBe(true);
  const homeHtml = await home.text();
  expect(homeHtml).toContain(`href="${site}"`);
  expect(homeHtml).toContain('href="/llm-arena/sample/"');
  expect(homeHtml).toContain('"price":"0","priceCurrency":"USD"');

  const sample = await request.get("sample/");
  expect(sample.ok()).toBe(true);
  const sampleHtml = await sample.text();
  expect(sampleHtml).toContain(`href="${site}/sample/"`);
  expect(sampleHtml).toContain("The late bus debate");

  const robots = await request.get("robots.txt");
  expect(robots.ok()).toBe(true);
  expect(await robots.text()).toContain(`Sitemap: ${site}/sitemap.xml`);
  const sitemap = await request.get("sitemap.xml");
  expect(sitemap.ok()).toBe(true);
  const urls = await page.evaluate((xml) => {
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    return Array.from(doc.getElementsByTagName("loc"), (loc) => loc.textContent);
  }, await sitemap.text());
  expect(urls.map((url) => url?.replace(/\/$/, "")).sort()).toEqual([site, `${site}/sample`]);
  for (const url of urls) {
    expect((await request.get(new URL(url!).pathname)).ok()).toBe(true);
  }

  for (const path of ["favicon.svg", "og-image.svg", "llms.txt"]) {
    expect((await request.get(path)).ok()).toBe(true);
  }
  expect((await request.get("/sample/")).status()).toBe(404);
  const missing = await page.goto("missing/");
  expect(missing?.status()).toBe(404);
  await page.getByRole("button", { name: /Back to the arena/ }).click();
  await expect(page).toHaveURL(baseURL!);
});

function watchHydration(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" || /hydrat/i.test(message.text())) errors.push(message.text());
  });
  return errors;
}

async function expectHydratedArena(page: Page) {
  // During prerender both wheels use the first model. The selected names
  // diverge after the client initializes the loadout and syncs the wheels.
  const homeModel = page.locator(".slot--left .ctl-name").first();
  const challenger = page.locator(".slot--right .ctl-name").first();
  await expect.poll(async () => await homeModel.textContent() !== await challenger.textContent()).toBe(true);
}

async function startBout(page: Page) {
  await page.getByRole("button", { name: /^ready/i }).click();
  const decrease = page.getByRole("button", { name: "Decrease rounds" });
  for (let round = 5; round > 1; round--) await decrease.click();
  await page.getByRole("button", { name: "Interview", exact: true }).click();
  await page.getByRole("textbox", { name: "Seed" }).fill(topic);
  const models = await page.locator(".briefing .bust-name").allTextContents();
  await page.getByRole("button", { name: /^ignite/i }).focus();
  await page.keyboard.down("Enter");
  try {
    await expect(page.getByText("Bout", { exact: true })).toHaveClass(/active/);
  } finally {
    await page.keyboard.up("Enter");
  }
  return models;
}

test("hydrates the Pages app and completes a one-round interview with a saved browser key", async ({ page, baseURL }) => {
  const requests: { auth: string | undefined; model: string; stream: boolean; messages: { role: string; content: string }[] }[] = [];
  await page.route(provider, async (route) => {
    const request = route.request();
    const payload = request.postDataJSON();
    requests.push({ ...payload, auth: request.headers().authorization });
    if (payload.stream) {
      const text = requests.length === 1 ? opening : reply;
      const frames = [
        { choices: [{ delta: { content: text.slice(0, 10) } }] },
        { choices: [{ delta: { content: text.slice(10) } }] },
        { usage: { prompt_tokens: 8, completion_tokens: 12, total_tokens: 20 } },
      ];
      return route.fulfill({
        contentType: "text/event-stream",
        headers: providerHeaders,
        body: `${frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join("")}data: [DONE]\n\n`,
      });
    }
    return route.fulfill({
      headers: providerHeaders,
      json: { choices: [{ message: { content: JSON.stringify({
        winner: "right", reason, scores: { clarity: { left: 75, right: 92 } },
      }) } }] },
    });
  });

  const errors = watchHydration(page);
  await page.goto(baseURL!);
  await expectHydratedArena(page);
  await page.getByRole("link", { name: "Read sample" }).click();
  await expect(page).toHaveURL(`${baseURL}sample/`);
  await expect(page.getByRole("heading", { name: "The late bus debate" })).toBeVisible();
  await page.getByRole("link", { name: /Open desktop arena/ }).click();
  await expect(page).toHaveURL(baseURL!);
  await expectHydratedArena(page);

  await page.getByRole("button", { name: "API key not set" }).click();
  const dialog = page.getByRole("dialog", { name: "OpenRouter API key" });
  const input = dialog.getByLabel("OpenRouter API key");
  await expect(input).toBeFocused();
  await input.fill(`  ${key}  `);
  await input.press("Enter");
  await expect(dialog).toBeHidden();
  await page.reload();
  const savedKey = page.getByRole("button", { name: "API key set", exact: true });
  await savedKey.click();
  await expect(input).toHaveValue(key);
  await input.fill("   ");
  await expect(dialog.getByRole("button", { name: "Save" })).toBeDisabled();
  await input.press("Enter");
  await expect(dialog).toBeVisible();
  await input.press("Escape");
  await expect(dialog).toBeHidden();

  const models = await startBout(page);
  await expect(page.getByText(reason, { exact: false })).toBeVisible({ timeout: 25_000 });
  await expect(page.getByText("AI verdict", { exact: true })).toBeVisible();
  await expect(page.locator(".verdict").getByText("Unscored", { exact: true })).toBeVisible();
  await page.getByText("Prompt, models and format").click();
  await expect(page.getByText(/Format: interview · 1 round/)).toBeVisible();
  await page.getByRole("button", { name: "View transcript" }).click();
  await expect(page.getByText(opening, { exact: true })).toBeVisible();
  await expect(page.getByText(reply, { exact: true })).toBeVisible();
  await expect(page.locator(".tok-side")).toHaveText(["20", "20"]);

  expect(requests.map((request) => [request.auth, request.stream])).toEqual([
    [`Bearer ${key}`, true], [`Bearer ${key}`, true], [`Bearer ${key}`, false],
  ]);
  expect(requests.slice(0, 2).map((request) => request.model)).toEqual(
    models.map((name) => MODELS.find((model) => model.displayName === name)?.openrouterId),
  );
  expect(requests[0].messages[0].content).toContain("You are the INTERVIEWER");
  expect(requests[0].messages[1]).toEqual({ role: "user", content: `Interview topic: ${topic}` });
  expect(requests[1].messages[0].content).toContain("You are the INTERVIEWEE");
  expect(requests[1].messages[1].content).toContain(opening);
  expect(requests[2].messages[1].content).toContain(reply);
  expect(await page.evaluate(() => sessionStorage.getItem("arena:bouts"))).not.toContain(key);

  await page.reload();
  await page.getByRole("button", { name: /Past bouts \(1\)/i }).click();
  const history = page.getByRole("dialog", { name: "Bout history" });
  await history.getByRole("button", { name: /judged/i }).click();
  await expect(history.getByText(`Topic: ${topic}`, { exact: false })).toBeVisible();
  await page.keyboard.press("Escape");
  await savedKey.click();
  await dialog.getByRole("button", { name: "Clear" }).click();
  await page.reload();
  await expectHydratedArena(page);
  await expect(page.getByRole("button", { name: "API key not set" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("shows a provider rejection and lets the user return to the briefing", async ({ page, baseURL }) => {
  let requests = 0;
  await page.route(provider, async (route) => {
    requests++;
    await route.fulfill({ status: 401, headers: providerHeaders, json: { error: { message: "Fixture key rejected" } } });
  });
  await page.addInitScript((key) => localStorage.setItem("arena:settings", JSON.stringify({ apiKey: key })), key);
  await page.goto(baseURL!);
  await expectHydratedArena(page);
  await expect(page.getByRole("button", { name: "API key set", exact: true })).toBeVisible();
  await startBout(page);
  await expect(page.getByText(/OpenRouter 401.*Fixture key rejected/)).toBeVisible({ timeout: 25_000 });
  await expect(page.getByText("AI verdict", { exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("textbox", { name: "Seed" })).toHaveValue(topic);
  expect(requests).toBe(1);
  expect(await page.evaluate(() => sessionStorage.getItem("arena:bouts"))).toBeNull();
});
