import { expect, test } from "@playwright/test";

async function openPlanner(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(page.locator("#board .event").first()).toBeVisible();
  await expect(page.locator("#metrics .metric")).toHaveCount(5);
  return errors;
}

test("기존 계획을 표시하고 일정 추가·방학 전환이 동작한다", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "yesol-planner-view-v3",
      JSON.stringify({ mode: "auto", day: 0 }),
    );
  });
  const errors = await openPlanner(page);
  if (await page.locator("#settingsToggle").isVisible()) {
    await page.locator("#settingsToggle").click();
  }

  await page.locator("#scenario").selectOption({ index: 0 });
  await page.locator("#exName").fill("E2E 수영");
  await page.locator("#exStart").fill("17:00");
  await page.locator("#exEnd").fill("18:00");
  await page
    .locator("#addExternal")
    .getByRole("button", { name: "+ 외부학원 / 일정 추가" })
    .click();
  await expect(page.locator("#board")).toContainText("E2E 수영");

  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("yesol-planner-v1")),
  );
  expect(saved.revision).toBeGreaterThan(0);
  expect(
    saved.plans[0].schedules.term.events.some(
      (event) => event.name === "E2E 수영",
    ),
  ).toBeTruthy();

  if (!(await page.locator("#mode").isVisible())) {
    await page.locator("#settingsToggle").click();
  }
  await page.locator("#mode").selectOption("vac");
  await expect(page.locator("#phonePlanSummary")).toContainText("방학 중");
  expect(errors).toEqual([]);
});

test("학년·반 프로필과 날짜 예외를 반영한다", async ({ page }) => {
  const errors = await openPlanner(page);
  await page.locator("#profileGrade").selectOption("3");
  await expect(page.locator("#afterGradeLabel")).toContainText("3학년");
  await expect(page.locator("#profileNotice")).toContainText("템플릿");
  await page.locator("#profileGroup").selectOption("2");
  await expect(page.locator("#customGroupLabel")).toHaveText("2반");

  await page.locator("#exceptionDate").fill("2027-03-01");
  await page.locator("#exceptionType").selectOption("closure");
  await page.locator("#exceptionTitle").fill("E2E 휴업일");
  await page
    .locator("#exceptionForm")
    .getByRole("button", { name: "날짜 예외 추가" })
    .click();
  await expect(page.locator("#exceptionList")).toContainText("E2E 휴업일");
  await expect(page.locator("#board .event.exception")).toContainText(
    "E2E 휴업일",
  );
  expect(errors).toEqual([]);
});

test("동기화 링크를 다른 브라우저 컨텍스트에서 확인 후 가져온다", async ({
  page,
  browser,
}) => {
  const errors = await openPlanner(page);
  if (await page.locator("#settingsToggle").isVisible()) {
    await page.locator("#settingsToggle").click();
  }
  await page.locator("#rename").click();
  await page.locator("#actionInput").fill("동기화 E2E 계획");
  await page.locator("#actionApply").click();
  if (await page.locator("#toolsToggle").isVisible()) {
    await page.locator("#toolsToggle").click();
  }
  await page.locator("#syncLink").click();
  await expect(page.locator("#syncDialog")).toContainText("개인정보성");
  const syncUrl = await page.locator("#syncText").inputValue();
  expect(syncUrl).toContain("#sync=");

  const otherContext = await browser.newContext();
  const otherPage = await otherContext.newPage();
  await otherPage.goto(syncUrl);
  await expect(otherPage.locator("#actionDialog")).toContainText(
    "동기화 링크 가져오기",
  );
  await otherPage.locator("#actionApply").click();
  await expect(otherPage.locator("#scenario")).toContainText(
    "동기화 E2E 계획",
  );
  await otherContext.close();
  expect(errors).toEqual([]);
});

test("PNG 다운로드를 생성한다", async ({ page }) => {
  const errors = await openPlanner(page);
  if (await page.locator("#toolsToggle").isVisible()) {
    await page.locator("#toolsToggle").click();
  }
  const downloadPromise = page.waitForEvent("download");
  await page.locator("#png").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("yesol-weekly-timetable.png");
  const path = await download.path();
  expect(path).toBeTruthy();
  expect(errors).toEqual([]);
});

test("service worker 등록 후 오프라인 재접속이 가능하다", async ({
  page,
  context,
}) => {
  test.skip(
    test.info().project.name !== "desktop-chromium",
    "service worker는 데스크톱 프로젝트에서 한 번 검증합니다.",
  );
  const errors = await openPlanner(page);
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    if (!registration.active) {
      await new Promise((resolve) => {
        const worker = registration.installing || registration.waiting;
        if (!worker) return resolve();
        worker.addEventListener("statechange", () => {
          if (worker.state === "activated") resolve();
        });
      });
    }
  });
  await page.reload();
  await expect(page.locator("#board .event").first()).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator("#board .event").first()).toBeVisible();
  await context.setOffline(false);
  expect(errors).toEqual([]);
});
