import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import test from "node:test";

const require = createRequire(import.meta.url);
const schoolDataModule = require("../js/school-data.js");
const logicModule = require("../js/logic.js");
const syncModule = require("../js/sync.js");
const logic = logicModule.createPlannerLogic(schoolDataModule.fallback);

function emptyPlan(overrides = {}) {
  const plan = logic.defaults("테스트 계획");
  plan.care = 0;
  plan.schedules.term.events = [];
  plan.schedules.vac.events = [];
  return Object.assign(plan, overrides);
}

test("오프라인 학교 데이터가 JSON 파일과 일치한다", async () => {
  const json = JSON.parse(
    await readFile(new URL("../data/yesol-2027.json", import.meta.url), "utf8"),
  );
  assert.deepEqual(schoolDataModule.fallback, json);
  assert.equal(schoolDataModule.validSchoolData(json), true);
});

test("기본 A안과 B안은 유효한 백업 상태로 생성된다", () => {
  const state = logic.initialState();
  assert.equal(state.plans.length, 2);
  assert.equal(logicModule.validBackup(state), true);
  for (const plan of state.plans) {
    const result = logic.compute(plan, state);
    assert.equal(result.columns.length, 5);
    assert.ok(result.totalEduc > 0);
  }
});

test("돌봄과 맞춤형 중복 신청을 불가로 표시한다", () => {
  const plan = emptyPlan({ care: 1140 });
  plan.schedules.term.events.push(logic.selected(logic.customCourse(plan, 0)));
  const result = logic.compute(plan);
  assert.ok(result.issues.some((issue) => issue.msg.includes("중복 신청")));
  assert.ok(result.errors > 0);
});

test("같은 방과후 과목 A반과 B반 중복을 찾는다", () => {
  const plan = emptyPlan();
  const courses = logic
    .getCourses(plan, 1)
    .filter((course) => course.subject === "바이올린");
  assert.equal(courses.length, 2);
  plan.schedules.term.events.push(
    ...courses.map((course) => logic.selected(course)),
  );
  const result = logic.compute(plan);
  assert.ok(
    result.issues.some((issue) =>
      issue.msg.includes("같은 방과후 과목 A·B 중복"),
    ),
  );
});

test("외부학원 이동시간과 부모 도착시간 충돌을 찾는다", () => {
  const plan = emptyPlan({ mom: 570, dad: 600 });
  plan.schedules.term.events.push(
    logic.externalEvent("첫 학원", 0, 1020, 1080, 10, "academy"),
    logic.externalEvent("두 번째 학원", 0, 1090, 1150, 20, "parent"),
  );
  const result = logic.compute(plan);
  assert.ok(
    result.issues.some((issue) =>
      issue.msg.includes("외부학원 간 이동시간 부족"),
    ),
  );
  assert.ok(result.issues.some((issue) => issue.msg.includes("인솔 불가")));
});

test("보호되지 않은 구간을 돌봄 공백으로 계산한다", () => {
  const plan = emptyPlan();
  const result = logic.compute(plan);
  assert.ok(result.totalGap > 0);
  assert.ok(result.issues.some((issue) => issue.msg.includes("돌봄 공백")));
});

test("방학 모드에서는 방학 방과후 시간으로 과목을 만든다", () => {
  const plan = emptyPlan({ mode: "vac" });
  const courses = logic.getCourses(plan, 0);
  assert.ok(
    courses.some(
      (course) => course.start === schoolDataModule.fallback.vacation.aStart,
    ),
  );
  assert.ok(
    courses.some(
      (course) => course.start === schoolDataModule.fallback.vacation.bStart,
    ),
  );
  assert.equal(logic.compute(plan).columns.length, 5);
});

test("사용자 편집 학교 과목이 검증에 반영된다", () => {
  const plan = emptyPlan();
  const state = {
    version: 1,
    active: plan.id,
    plans: [plan],
    schoolCatalog: structuredClone(logic.baseCatalog),
  };
  const course = state.schoolCatalog.term.find(
    (item) => item.category === "after" && item.day === 0,
  );
  course.start += 10;
  course.end += 10;
  plan.schedules.term.events.push(logic.selected(course));
  const result = logic.compute(plan, state);
  assert.ok(!result.issues.some((issue) => issue.msg.includes("지정 시간")));
});

test("잘못된 백업과 일정 데이터를 거부한다", () => {
  const state = logic.initialState();
  assert.equal(logicModule.validBackup({ ...state, version: 2 }), false);
  assert.equal(logicModule.validBackup({ ...state, active: "missing" }), false);
  assert.equal(
    logicModule.isEvent({
      id: "x",
      category: "external",
      day: 0,
      name: "학원",
      start: 1000,
      end: 900,
      lead: 10,
      ride: "self",
    }),
    false,
  );
});

test("겹치는 일정은 서로 다른 레인에 배치한다", () => {
  const laidOut = logicModule.layoutEvents([
    { id: "a", start: 600, end: 700 },
    { id: "b", start: 650, end: 720 },
    { id: "c", start: 730, end: 800 },
  ]);
  assert.equal(laidOut.find((event) => event.id === "a").lanes, 2);
  assert.notEqual(
    laidOut.find((event) => event.id === "a").lane,
    laidOut.find((event) => event.id === "b").lane,
  );
  assert.equal(laidOut.find((event) => event.id === "c").lanes, 1);
});

test("이전 저장 형식을 현재 형식으로 보완한다", () => {
  const state = logic.initialState();
  delete state.plans[0].externalCatalog;
  delete state.plans[0].dadWork;
  delete state.plans[0].selfOK;
  state.active = "missing";
  const migrated = logicModule.migrateState(state);
  assert.equal(logicModule.validBackup(migrated), true);
  assert.equal(migrated.active, migrated.plans[0].id);
  assert.equal(migrated.plans[0].dadWork, migrated.plans[0].work);
});

test("부모별 근무·통근시간으로 가장 이른 도착시간을 계산한다", () => {
  const plan = emptyPlan({
    dad: 570,
    dadWork: 480,
    dadCommute: 0,
    mom: 480,
    momWork: 720,
    momCommute: 30,
  });
  assert.equal(logic.compute(plan).left, 1050);
});

test("중복된 계획과 일정 ID를 거부한다", () => {
  const state = logic.initialState();
  state.plans[1].id = state.plans[0].id;
  assert.equal(logicModule.validBackup(state), false);

  const plan = emptyPlan();
  const event = logic.externalEvent("학원", 0);
  plan.schedules.term.events.push(event, { ...event });
  assert.equal(
    logicModule.validBackup({ version: 1, active: plan.id, plans: [plan] }),
    false,
  );
});

test("학년·맞춤형 반·연도 프로필과 기존 custom 키를 호환한다", () => {
  const plan = emptyPlan({ grade: 3, group: 2, year: 2028 });
  const custom = logic.customCourse(plan, 0);
  assert.equal(custom.group, 2);
  assert.equal(custom.name, schoolDataModule.fallback.customGroups[1][0]);
  assert.equal(
    logic.schoolCourse({ ...plan, group: 1 }, 0, "custom-0", "custom").group,
    1,
  );
  const migrated = logicModule.migrateState({
    version: 1,
    active: plan.id,
    plans: [
      {
        ...plan,
        year: undefined,
        profileName: undefined,
        exceptions: undefined,
      },
    ],
  });
  assert.equal(migrated.plans[0].year, 2027);
  assert.deepEqual(migrated.plans[0].exceptions, []);
  assert.equal(logicModule.validBackup(migrated), true);
});

test("날짜 예외가 휴강 검증과 시간표 표시 데이터에 반영된다", () => {
  const plan = emptyPlan({ care: 1140 });
  const after = logic.getCourses(plan, 0).find((course) => course.slot === "A");
  plan.schedules.term.events.push(logic.selected(after));
  plan.exceptions.push({
    id: "closed-1",
    date: "2027-03-01", // Monday
    type: "closure",
    mode: "term",
    title: "개교기념일",
  });
  const result = logic.compute(plan);
  assert.equal(logicModule.exceptionDay(plan.exceptions[0]), 0);
  assert.ok(result.issues.some((issue) => issue.msg.includes("개교기념일")));
  assert.ok(result.issues.some((issue) => issue.msg.includes("휴강")));
  assert.ok(result.columns[0].some((event) => event.category === "exception"));
  assert.ok(!result.columns[0].some((event) => event.category === "school"));
  assert.equal(
    logicModule.validBackup({ version: 1, active: plan.id, plans: [plan] }),
    true,
  );
  plan.exceptions[0].date = "2027-02-30";
  assert.equal(
    logicModule.validBackup({ version: 1, active: plan.id, plans: [plan] }),
    false,
  );
});

test("동기화 링크 인코딩·디코딩과 revision 비교가 동작한다", () => {
  const state = logic.initialState();
  state.revision = 7;
  state.updatedAt = "2026-12-22T09:00:00.000Z";
  state.plans[0].name = "한글 계획";
  const url = syncModule.makeSyncUrl(
    "https://wooramii.github.io/yesol-school-planner/",
    state,
  );
  const decoded = syncModule.decodePayload(url, (candidate) =>
    logicModule.validBackup(logicModule.migrateState(candidate)),
  );
  assert.equal(decoded.revision, 7);
  assert.equal(decoded.state.plans[0].name, "한글 계획");
  assert.equal(syncModule.compareStates({ revision: 6 }, state), "newer");
  assert.equal(syncModule.compareStates({ revision: 8 }, state), "older");
  assert.throws(() => syncModule.decodePayload("#sync=not-valid!!"));
  assert.throws(() =>
    syncModule.decodePayload(
      "#sync=" + syncModule.encodeState({ version: 2, plans: [] }),
      logicModule.validBackup,
    ),
  );
});
