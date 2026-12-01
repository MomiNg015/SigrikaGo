import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

for (const width of [390, 320]) {
  for (const reducedMotion of ["no-preference", "reduce"]) {
    test(`IRIS touch feedback stays near its anchor at ${width} with ${reducedMotion}`, async ({ browser }, testInfo) => {
      const context = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true, reducedMotion });
      const page = await context.newPage();
      try {
        await page.goto("http://127.0.0.1:5297/tests/e2e/fixtures/window-surfaces.html?surface=Iris");
        await page.evaluate(() => document.fonts.ready);
        const entry = page.getByRole("button", { name: "打开 IRIS 数据库" });
        const initial = await entry.boundingBox();
        const touch = await context.newCDPSession(page);
        await touch.send("DOM.enable");
        await touch.send("CSS.enable");
        const { root } = await touch.send("DOM.getDocument");
        const { nodeId } = await touch.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".iris-database-entry" });
        // Touch browsers differ in when they apply/stick hover and active. Cover each CSS state explicitly.
        for (const forcedPseudoClasses of [["hover"], ["active"], ["hover", "active"], ["focus-visible"]]) {
          await touch.send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses });
          await page.waitForTimeout(180);
          const current = await entry.boundingBox();
          const active = forcedPseudoClasses.includes("active");
          expect(current.x).toBeCloseTo(initial.x - (active ? 5 : 0), 0);
          expect(current.y).toBeCloseTo(initial.y + (active ? 1 : 0), 0);
          for (const dimension of ["width", "height"]) {
            expect(Math.abs(current[dimension] - initial[dimension])).toBeLessThan(1);
          }
          if (forcedPseudoClasses.length === 2) {
            await page.screenshot({ path: testInfo.outputPath(`iris-pressed-${width}-${reducedMotion}.png`) });
          }
        }
        await touch.send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: [] });
        await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: initial.x + initial.width * 0.65, y: initial.y + 8 }] });
        await page.waitForTimeout(350);
        const pressed = await entry.boundingBox();
        expect(Math.abs(pressed.y - initial.y)).toBeLessThanOrEqual(1.1);
        expect(Math.abs(pressed.x - initial.x)).toBeLessThanOrEqual(5.1);
        await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await expect(page.getByRole("dialog")).toBeVisible();
        await page.getByRole("button", { name: "关闭 IRIS 数据库" }).tap();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect.poll(async () => (await entry.boundingBox()).y).toBeCloseTo(initial.y, 0);
        await expect.poll(async () => (await entry.boundingBox()).x).toBeCloseTo(initial.x, 0);
        await entry.tap();
        await expect(page.getByRole("dialog")).toBeVisible();
      } finally {
        await context.close();
      }
    });
  }
}

test("IRIS desktop hover keeps its original placement feedback", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/tests/e2e/fixtures/window-surfaces.html?surface=Iris");
  const entry = page.getByRole("button", { name: "打开 IRIS 数据库" });
  const initial = await entry.boundingBox();
  await entry.hover();
  await expect.poll(async () => (await entry.boundingBox()).x).toBeCloseTo(initial.x - 10, 0);
  await entry.click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

for (const width of [1440, 390, 360, 320]) {
  test(`campus auth card anchors the action and keeps feedback readable at ${width}`, async ({ page }, testInfo) => {
    const height = width === 1440 ? 900 : width === 390 ? 844 : 640;
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const image = readFileSync("public/assets/preload/orange-mascot.png").toString("base64");
    const shortMessage = "服务暂时不可用，请检查网络后重试。";
    let serverMessage = shortMessage;
    await page.route("**/api/auth/**", (route) => {
      if (new URL(route.request().url()).pathname === "/api/auth/challenge") {
        return route.fulfill({ json: { id: "fixture", image: `data:image/png;base64,${image}`, expiresAt: Date.now() + 60000 } });
      }
      return route.fulfill({ status: 503, json: { error: serverMessage } });
    });
    for (const mode of ["login", "register"]) {
      serverMessage = shortMessage;
      await page.goto(`/tests/e2e/fixtures/window-surfaces.html?surface=Auth&mode=${mode}`);
      await page.evaluate(() => document.fonts.ready);
      const card = page.locator(".auth-panel");
      const submit = page.getByRole("button", { name: mode === "register" ? "登记" : "START！", exact: true });
      await expect(card).toHaveCSS("background-image", /mail-body-paper-natural/);
      const title = card.getByRole("heading", { level: 1 });
      await expect(title).toHaveCSS("white-space", "nowrap");
      expect(await title.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      const input = page.locator("#auth-username");
      await expect(input).toHaveCSS("border-top-width", "3px");
      await expect(input).toHaveCSS("box-shadow", /3px 3px 0px/);
      for (const label of await card.locator(".auth-label-row > span").all()) {
        await expect(label).toHaveCSS("white-space", "nowrap");
        await expect(label).toHaveCSS("font-weight", "700");
      }
      for (const hint of await card.locator(".auth-label-row > small").all()) {
        await expect(hint).toHaveCSS("white-space", "nowrap");
        expect(await hint.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      }
      if (width < 900) {
        const frame = await card.boundingBox();
        const mascot = await card.locator(".login-title-mascot").boundingBox();
        expect(frame.x + frame.width / 2).toBeCloseTo(width / 2, 0);
        expect(mascot.x).toBeGreaterThanOrEqual(0);
        expect(mascot.x).toBeLessThan(frame.x);
        if (width === 390 || mode === "login") expect(frame.y + frame.height / 2).toBeCloseTo(height / 2, 0);
      }
      await page.screenshot({ path: testInfo.outputPath(`${mode}-idle-${width}.png`) });
      await submit.hover();
      await expect(submit).toHaveCSS("transform", "none");
      await expect(submit).toHaveCSS("rotate", "-5deg");
      const assertSubmitPosition = async () => {
        const a = await card.boundingBox();
        const b = await submit.boundingBox();
        const fontSize = await submit.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
        expect(a.x + a.width - b.x - b.width).toBeCloseTo(2 * fontSize, 0);
        expect(b.y + b.height).toBeGreaterThan(a.y + a.height);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      };
      await assertSubmitPosition();
      await submit.click();
      const notes = page.locator(".auth-field-error");
      await expect(notes).toHaveCount(mode === "register" ? 3 : 2);
      await input.fill("bad-name");
      const usernameError = card.locator("#auth-username-error");
      await expect(usernameError).toHaveText("中日韩字／半角字母数字／_");
      expect(await usernameError.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      for (const note of await notes.all()) {
        await expect(note).toHaveCSS("text-align", "right");
        await expect(note).toHaveCSS("white-space", "nowrap");
        expect(await note.evaluate((el) => {
          const label = el.previousElementSibling.getBoundingClientRect();
          const message = el.getBoundingClientRect();
          const input = el.closest(".auth-field").querySelector("input").getBoundingClientRect();
          return message.left >= label.right && Math.abs(message.top - label.top) < 4 && message.bottom <= input.top;
        })).toBe(true);
      }
      await page.locator("#auth-username").fill("TestUser");
      await page.locator("#auth-password").fill("password123");
      if (mode === "register") {
        await page.locator("#auth-confirm-password").fill("password123");
        await expect(page.locator(".auth-challenge-refresh img")).toBeVisible();
        await page.locator("#auth-challenge-answer").fill("ABC234");
      }
      await submit.click();
      const feedback = page.getByRole("region", { name: "请求错误" });
      await expect(feedback.locator(".form-error")).toHaveText(shortMessage);
      await expect(feedback.locator(".form-error")).toHaveCSS("text-align", "left");
      await assertSubmitPosition();
      const error = await feedback.boundingBox();
      const button = await submit.boundingBox();
      expect(error.x + error.width).toBeLessThan(button.x);
      expect(error.y + error.height).toBeGreaterThan(button.y);
      await expect(feedback).toHaveJSProperty("scrollTop", 0);
      await page.screenshot({ path: testInfo.outputPath(`${mode}-server-error-${width}.png`), fullPage: true });
      serverMessage = shortMessage.repeat(6);
      if (mode === "register") {
        await expect(page.locator(".auth-challenge-refresh img")).toBeVisible();
        await page.locator("#auth-challenge-answer").fill("ABC234");
      }
      await submit.click();
      await expect(feedback.locator(".form-error")).toHaveText(serverMessage);
      expect(await feedback.evaluate((el) => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
      await assertSubmitPosition();
    }
  });

  test(`entry loading tip and first-load note stay centered at ${width}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/tests/e2e/fixtures/window-surfaces.html?surface=Loading");
    await page.evaluate(() => document.fonts.ready);
    const tip = page.locator(".login-loading-tip[aria-live]");
    const note = page.getByText("（第一次加载需要2-3分钟，请耐心等待）");
    const illustration = page.locator(".login-loading-screen .preload-illustration");
    await expect(illustration).toHaveAttribute("src", "/assets/preload/sigrika-page-turn.webp");
    await expect.poll(() => illustration.evaluate((img) => img.naturalWidth)).toBe(512);
    await expect(illustration).toHaveCSS("animation-name", "none");
    await expect(page.locator(".login-loading-screen .preload-character")).toHaveCount(0);
    const bar = await page.getByRole("progressbar").boundingBox();
    const imageBounds = await illustration.boundingBox();
    expect(imageBounds.width).toBeCloseTo(width > 640 ? 336 : Math.min(280, width * 0.72), 1);
    expect(imageBounds.y + imageBounds.height).toBeLessThan(bar.y);
    expect(Math.abs(imageBounds.x + imageBounds.width / 2 - width / 2)).toBeLessThan(1);
    await expect(tip).toHaveCSS("text-align", "center");
    const paper = await page.locator(".preload-bar").boundingBox();
    const noteBounds = await note.boundingBox();
    expect(noteBounds.y).toBeGreaterThanOrEqual(paper.y + paper.height);
    for (const locator of [tip, note]) {
      const bounds = await locator.boundingBox();
      expect(Math.abs(bounds.x + bounds.width / 2 - width / 2)).toBeLessThan(1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({ path: testInfo.outputPath(`loading-${width}.png`), fullPage: true });
  });
}

for (const width of [1440, 390]) {
  test(`battle and tutorial entry load the thinking animation at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const surface of ["BattleLoading", "TutorialLoading"]) {
      await page.goto(`/tests/e2e/fixtures/window-surfaces.html?surface=${surface}`);
      const illustration = page.locator(".preload-illustration");
      await expect(illustration).toHaveAttribute("src", "/assets/preload/sigrika-go-thinking.webp");
      await expect.poll(() => illustration.evaluate((img) => img.naturalWidth)).toBe(512);
      await expect(illustration).toBeVisible();
      await expect(page.locator(".preload-character")).toHaveCount(0);
      const art = await illustration.boundingBox();
      expect(art.width).toBeCloseTo(width > 640 ? 336 : Math.min(280, width * 0.72), 1);
      const bar = await page.getByRole("progressbar").boundingBox();
      expect(art.y + art.height).toBeLessThan(bar.y);
      expect(Math.abs(art.x + art.width / 2 - width / 2)).toBeLessThan(1);
    }
  });
}
