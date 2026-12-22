import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { JSDOM } from "jsdom";

const root = new URL("../", import.meta.url);
const html = await readFile(new URL("index.html", root), "utf8");
const schoolJson = await readFile(new URL("data/yesol-2027.json", root), "utf8");
const scripts = await Promise.all(
  ["js/school-data.js", "js/logic.js", "app.js"].map((path) =>
    readFile(new URL(path, root), "utf8"),
  ),
);

async function runPlanner(seed) {
  const errors = [];
  const dom = new JSDOM(html, {
    url: "https://wooramii.github.io/yesol-school-planner/",
    runScripts: "dangerously",
    pretendToBeVisual: true,
    beforeParse(window) {
      window.HTMLDialogElement.prototype.showModal = function () {
        this.open = true;
      };
      window.HTMLDialogElement.prototype.close = function () {
        this.open = false;
      };
      window.fetch = async () => ({
        ok: true,
        json: async () => JSON.parse(schoolJson),
      });
      window.addEventListener("error", (event) => errors.push(event.message));
      if (seed) window.localStorage.setItem("yesol-planner-v1", seed);
    },
  });
  for (const script of scripts) dom.window.eval(script);
  await new Promise((resolve) => setTimeout(resolve, 80));
  return { dom, errors };
}

test("기존 사용자 계획과 시간표가 화면에 표시된다", async () => {
  const first = await runPlanner();
  const state = JSON.parse(
    first.dom.window.localStorage.getItem("yesol-planner-v1"),
  );
  state.plans[0].name = "기존 내 계획";
  first.dom.window.close();

  const { dom, errors } = await runPlanner(JSON.stringify(state));
  const document = dom.window.document;
  assert.equal(
    document.querySelector("#scenario").selectedOptions[0].textContent,
    "기존 내 계획",
  );
  assert.equal(document.querySelectorAll("#metrics .metric").length, 5);
  assert.ok(document.querySelectorAll("#board .event").length > 0);
  assert.ok(document.querySelectorAll("#afterTable .source-card").length > 0);
  assert.deepEqual(errors, []);
  dom.window.close();
});

test("방학 전환, 휴대폰 레이아웃, 일정 편집 창이 동작한다", async () => {
  const { dom, errors } = await runPlanner();
  const document = dom.window.document;
  const mode = document.querySelector("#mode");
  mode.value = "vac";
  mode.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  assert.match(document.querySelector("#phonePlanSummary").textContent, /방학 중/);

  const layout = document.querySelector("#layoutMode");
  layout.value = "phone";
  layout.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  assert.equal(document.documentElement.dataset.layout, "phone");

  document.querySelector("#afterTable .source-card").click();
  assert.equal(document.querySelector("#editor").open, true);
  assert.deepEqual(errors, []);
  dom.window.close();
});

test("읽지 못한 저장값은 복구 키에 보존된다", async () => {
  const { dom } = await runPlanner('{"broken":true}');
  assert.equal(
    dom.window.localStorage.getItem("yesol-planner-v1-recovery"),
    '{"broken":true}',
  );
  assert.ok(dom.window.document.querySelectorAll("#board .event").length > 0);
  dom.window.close();
});
