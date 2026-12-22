(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.YesolPlannerLogic = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const days = ["월", "화", "수", "목", "금"];
  const categories = {
    care: "돌봄",
    custom: "맞춤형",
    after: "방과후",
    external: "외부학원",
  };

  const clampRound = (value) => Math.max(0, Math.round(value));
  const formatTime = (value) =>
    String(Math.floor(value / 60)).padStart(2, "0") +
    ":" +
    String(value % 60).padStart(2, "0");
  const parseTime = (value) => {
    if (typeof value !== "string" || !/^\d\d:\d\d$/.test(value)) return NaN;
    const [hours, minutes] = value.split(":").map(Number);
    return hours * 60 + minutes;
  };
  const formatSpan = (start, end) => formatTime(start) + "–" + formatTime(end);
  const formatDuration = (value) =>
    Math.floor(value / 60) + "시간 " + (value % 60) + "분";
  const uid = () =>
    Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const escapeHtml = (value) =>
    String(value ?? "").replace(
      /[&<>"']/g,
      (character) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[character],
    );
  const overlaps = (a, b) => a.start < b.end && b.start < a.end;
  const exceptionTypes = {
    closure: "휴업일",
    discretionary: "재량휴업",
    "custom-closed": "맞춤형 휴강",
    "after-closed": "방과후 휴강",
    "care-closed": "돌봄 휴강",
  };
  const isDateString = (value) => {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
      return false;
    const date = new Date(value + "T00:00:00Z");
    return (
      !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
    );
  };
  const exceptionDay = (exception) => {
    if (!isDateString(exception?.date)) return -1;
    const day = new Date(exception.date + "T00:00:00Z").getUTCDay();
    return day >= 1 && day <= 5 ? day - 1 : -1;
  };
  const isException = (exception) =>
    Boolean(
      exception &&
        typeof exception.id === "string" &&
        isDateString(exception.date) &&
        Object.hasOwn(exceptionTypes, exception.type) &&
        ["term", "vac", "all"].includes(exception.mode) &&
        typeof exception.title === "string" &&
        exception.title.trim().length > 0 &&
        exception.title.length <= 100,
    );

  function mergeIntervals(intervals) {
    const merged = [];
    for (const interval of intervals
      .filter((item) => item.end > item.start)
      .sort((a, b) => a.start - b.start)) {
      const previous = merged.at(-1);
      if (previous && interval.start <= previous.end) {
        previous.end = Math.max(previous.end, interval.end);
      } else {
        merged.push({ start: interval.start, end: interval.end });
      }
    }
    return merged;
  }

  function subtractIntervals(start, end, blocks) {
    let cursor = start;
    const result = [];
    for (const block of mergeIntervals(blocks)) {
      if (block.end <= start || block.start >= end) continue;
      if (block.start > cursor)
        result.push({ start: cursor, end: Math.min(end, block.start) });
      cursor = Math.max(cursor, block.end);
    }
    if (cursor < end) result.push({ start: cursor, end });
    return result;
  }

  function layoutEvents(events) {
    const items = events
      .slice()
      .sort((a, b) => a.start - b.start || b.end - a.end);
    const result = [];
    let group = [];
    let maxEnd = -1;

    function flushGroup() {
      const laneEnds = [];
      for (const event of group) {
        let lane = laneEnds.findIndex((end) => end <= event.start);
        if (lane < 0) lane = laneEnds.length;
        laneEnds[lane] = event.end;
        result.push({ ...event, lane, _group: group });
      }
      for (const event of result.filter((item) => item._group === group))
        event.lanes = laneEnds.length;
      group = [];
      maxEnd = -1;
    }

    for (const event of items) {
      if (group.length && event.start >= maxEnd) flushGroup();
      group.push(event);
      maxEnd = Math.max(maxEnd, event.end);
    }
    if (group.length) flushGroup();
    return result;
  }

  function isEvent(event) {
    return Boolean(
      event &&
        typeof event.id === "string" &&
        ["custom", "after", "external"].includes(event.category) &&
        Number.isInteger(event.day) &&
        event.day >= 0 &&
        event.day < 5 &&
        typeof event.name === "string" &&
        event.name.length <= 150 &&
        Number.isInteger(event.start) &&
        Number.isInteger(event.end) &&
        event.start >= 0 &&
        event.end <= 1440 &&
        event.end > event.start &&
        (event.category !== "external" ||
          (Number.isFinite(event.lead) &&
            event.lead >= 0 &&
            event.lead <= 180 &&
            ["academy", "self", "parent", "other"].includes(event.ride))),
    );
  }

  function validSchoolCatalog(catalog) {
    return Boolean(
      catalog &&
        ["term", "vac"].every(
          (mode) =>
            Array.isArray(catalog[mode]) &&
            catalog[mode].length <= 500 &&
            new Set(catalog[mode].map((course) => course.id)).size ===
              catalog[mode].length &&
            catalog[mode].every(
              (course) =>
                course &&
                typeof course.id === "string" &&
                typeof course.name === "string" &&
                course.name.trim().length > 0 &&
                course.name.length <= 150 &&
                ["custom", "after"].includes(course.category) &&
                Number.isInteger(course.day) &&
                course.day >= 0 &&
                course.day < 5 &&
                Number.isInteger(course.start) &&
                Number.isInteger(course.end) &&
                course.start >= 0 &&
                course.end <= 1439 &&
                course.end > course.start &&
                Number.isInteger(course.min) &&
                Number.isInteger(course.max) &&
                course.min >= 1 &&
                course.max <= 6 &&
                course.max >= course.min &&
                (course.category !== "after" ||
                  ["A", "B"].includes(course.slot)) &&
                (course.category !== "custom" ||
                  course.group === undefined ||
                  [1, 2].includes(course.group)),
            ),
        ),
    );
  }

  function validBackup(state) {
    return Boolean(
      state &&
        state.version === 1 &&
        (state.revision === undefined ||
          (Number.isInteger(state.revision) && state.revision >= 0)) &&
        (state.updatedAt === undefined ||
          (typeof state.updatedAt === "string" &&
            !Number.isNaN(Date.parse(state.updatedAt)))) &&
        (!Object.hasOwn(state, "schoolCatalog") ||
          validSchoolCatalog(state.schoolCatalog)) &&
        Array.isArray(state.plans) &&
        state.plans.length > 0 &&
        state.plans.length <= 50 &&
        state.plans.some((plan) => plan.id === state.active) &&
        new Set(state.plans.map((plan) => plan.id)).size ===
          state.plans.length &&
        state.plans.every(
          (plan) =>
            plan &&
            typeof plan.name === "string" &&
            plan.name.length <= 100 &&
            typeof plan.id === "string" &&
            ["term", "vac"].includes(plan.mode) &&
            [0, 1020, 1140].includes(plan.care) &&
            [1, 2].includes(plan.group) &&
            (plan.year === undefined ||
              (Number.isInteger(plan.year) &&
                plan.year >= 2020 &&
                plan.year <= 2040)) &&
            (plan.profileName === undefined ||
              (typeof plan.profileName === "string" &&
                plan.profileName.length <= 100)) &&
            (plan.exceptions === undefined ||
              (Array.isArray(plan.exceptions) &&
                plan.exceptions.length <= 200 &&
                plan.exceptions.every(isException) &&
                new Set(plan.exceptions.map((item) => item.id)).size ===
                  plan.exceptions.length)) &&
            Number.isInteger(plan.grade) &&
            plan.grade >= 1 &&
            plan.grade <= 6 &&
            ["dad", "mom", "work", "commute"].every(
              (key) => Number.isFinite(plan[key]) && plan[key] >= 0,
            ) &&
            plan.dad < 1440 &&
            plan.mom < 1440 &&
            plan.work <= 960 &&
            plan.commute <= 180 &&
            ["dadWork", "dadCommute", "momWork", "momCommute"].every(
              (key) =>
                plan[key] === undefined ||
                (Number.isFinite(plan[key]) && plan[key] >= 0),
            ) &&
            (plan.dadWork === undefined || plan.dadWork <= 960) &&
            (plan.momWork === undefined || plan.momWork <= 960) &&
            (plan.dadCommute === undefined || plan.dadCommute <= 180) &&
            (plan.momCommute === undefined || plan.momCommute <= 180) &&
            ["selfOK", "rideOK", "earlyOK"].every(
              (key) =>
                plan[key] === undefined || typeof plan[key] === "boolean",
            ) &&
            Array.isArray(plan.externalCatalog) &&
            plan.externalCatalog.length <= 200 &&
            plan.externalCatalog.every(
              (item) =>
                typeof item.name === "string" &&
                Number.isInteger(item.start) &&
                Number.isInteger(item.end) &&
                item.start >= 0 &&
                item.end <= 1440 &&
                item.end > item.start &&
                Number.isFinite(item.lead) &&
                item.lead >= 0 &&
                item.lead <= 180 &&
                ["academy", "self", "parent", "other"].includes(item.ride),
            ) &&
            ["term", "vac"].every(
              (mode) =>
                plan.schedules?.[mode] &&
                Array.isArray(plan.schedules[mode].events) &&
                plan.schedules[mode].events.length <= 500 &&
                plan.schedules[mode].events.every(isEvent) &&
                new Set(plan.schedules[mode].events.map((event) => event.id))
                  .size === plan.schedules[mode].events.length &&
                Array.isArray(plan.schedules[mode].release) &&
                plan.schedules[mode].release.length === 5 &&
                plan.schedules[mode].release.every(
                  (time) => Number.isInteger(time) && time >= 0 && time <= 1440,
                ),
            ),
        ),
    );
  }

  function migrateState(candidate) {
    if (
      !candidate ||
      candidate.version !== 1 ||
      !Array.isArray(candidate.plans)
    ) {
      return candidate;
    }
    const migrated = clone(candidate);
    migrated.revision =
      Number.isInteger(migrated.revision) && migrated.revision >= 0
        ? migrated.revision
        : 0;
    if (
      typeof migrated.updatedAt !== "string" ||
      Number.isNaN(Date.parse(migrated.updatedAt))
    ) {
      delete migrated.updatedAt;
    }
    for (const plan of migrated.plans) {
      if (!plan || typeof plan !== "object") continue;
      plan.grade = Number.isInteger(plan.grade) ? plan.grade : 1;
      plan.group = [1, 2].includes(plan.group) ? plan.group : 1;
      plan.year =
        Number.isInteger(plan.year) && plan.year >= 2020 && plan.year <= 2040
          ? plan.year
          : 2027;
      plan.profileName =
        typeof plan.profileName === "string" && plan.profileName.trim()
          ? plan.profileName.slice(0, 100)
          : "예솔초 2027 기본 프로필";
      plan.exceptions = Array.isArray(plan.exceptions)
        ? plan.exceptions.filter(isException)
        : [];
      plan.mode = ["term", "vac"].includes(plan.mode) ? plan.mode : "term";
      plan.care = [0, 1020, 1140].includes(plan.care) ? plan.care : 0;
      plan.dad = Number.isFinite(plan.dad) ? plan.dad : 570;
      plan.mom = Number.isFinite(plan.mom) ? plan.mom : 480;
      plan.work = Number.isFinite(plan.work) ? plan.work : 540;
      plan.commute = Number.isFinite(plan.commute) ? plan.commute : 30;
      plan.dadWork = Number.isFinite(plan.dadWork) ? plan.dadWork : plan.work;
      plan.dadCommute = Number.isFinite(plan.dadCommute)
        ? plan.dadCommute
        : plan.commute;
      plan.momWork = Number.isFinite(plan.momWork) ? plan.momWork : plan.work;
      plan.momCommute = Number.isFinite(plan.momCommute)
        ? plan.momCommute
        : plan.commute;
      for (const key of ["selfOK", "rideOK", "earlyOK"]) {
        plan[key] = typeof plan[key] === "boolean" ? plan[key] : false;
      }
      if (!Array.isArray(plan.externalCatalog)) plan.externalCatalog = [];
      if (!plan.schedules || typeof plan.schedules !== "object") {
        plan.schedules = {};
      }
      for (const mode of ["term", "vac"]) {
        if (!plan.schedules[mode] || typeof plan.schedules[mode] !== "object") {
          plan.schedules[mode] = {
            events: [],
            release: [1000, 1000, 1000, 1000, 1000],
          };
        }
        if (!Array.isArray(plan.schedules[mode].events)) {
          plan.schedules[mode].events = [];
        }
        if (
          !Array.isArray(plan.schedules[mode].release) ||
          plan.schedules[mode].release.length !== 5
        ) {
          plan.schedules[mode].release = [1000, 1000, 1000, 1000, 1000];
        }
      }
    }
    if (!migrated.plans.some((plan) => plan?.id === migrated.active)) {
      migrated.active = migrated.plans[0]?.id;
    }
    return migrated;
  }

  function createPlannerLogic(schoolData) {
    const afterSchool = schoolData.afterSchool;
    const customGroups = schoolData.customGroups;
    const schoolEnd = (day) => schoolData.term.schoolEnd[day];
    const aStart = (day) => schoolData.term.aStart[day];
    const bStart = (day) => schoolData.term.bStart[day];
    const inTerm = (plan) => plan.mode === "term";
    const termEvents = (plan) => plan.schedules[plan.mode].events;
    const release = (plan) => plan.schedules[plan.mode].release;
    const careStart = (plan, day) =>
      inTerm(plan) ? schoolEnd(day) : schoolData.vacation.careStart;
    const careLimit = (plan) =>
      inTerm(plan) ? plan.care : schoolData.vacation.careEnd;

    function getBaseCourses(plan, day) {
      return afterSchool[day].flatMap((row, index) =>
        ["A", "B"].map((slot, slotIndex) => {
          const start = inTerm(plan)
            ? slotIndex
              ? bStart(day)
              : aStart(day)
            : slotIndex
              ? schoolData.vacation.bStart
              : schoolData.vacation.aStart;
          return {
            id: "after-" + day + "-" + index + "-" + slot,
            category: "after",
            day,
            name: row[0] + " " + slot + "반",
            subject: row[0],
            start,
            end:
              start +
              (inTerm(plan)
                ? schoolData.term.classMinutes
                : schoolData.vacation.classMinutes),
            min: row[1 + 2 * slotIndex],
            max: row[2 + 2 * slotIndex],
          };
        }),
      );
    }

    function baseCustomCourse(plan, day) {
      const start = inTerm(plan)
        ? aStart(day)
        : schoolData.vacation.customStart;
      return {
        id: "custom-" + plan.group + "-" + day,
        category: "custom",
        day,
        group: plan.group,
        name: customGroups[plan.group - 1][day],
        start,
        end: inTerm(plan)
          ? start + schoolData.term.customMinutes
          : schoolData.vacation.customEnd,
        min: 1,
        max: 2,
      };
    }

    function externalEvent(
      name,
      day,
      start = 1020,
      end = 1080,
      lead = 15,
      ride = "academy",
    ) {
      return {
        id: uid(),
        category: "external",
        day,
        name,
        start,
        end,
        lead,
        ride,
      };
    }

    const baseCatalog = Object.fromEntries(
      ["term", "vac"].map((mode) => [
        mode,
        days.flatMap((_, day) => {
          const plan = { mode, group: 1 };
          return [
            baseCustomCourse(plan, day),
            baseCustomCourse({ mode, group: 2 }, day),
            ...getBaseCourses(plan, day).map((course) => ({
              ...course,
              slot: course.id.slice(-1),
            })),
          ];
        }),
      ]),
    );

    function schoolRecords(plan, state) {
      const records = (state?.schoolCatalog || baseCatalog)[plan.mode];
      if (!state?.schoolCatalog) return records;
      const missingBaseCustom = baseCatalog[plan.mode].filter(
        (course) =>
          course.category === "custom" &&
          !records.some(
            (item) =>
              item.category === "custom" &&
              item.day === course.day &&
              (item.group || 1) === course.group,
          ),
      );
      return [...records, ...missingBaseCustom];
    }
    const getCourses = (plan, day, state) =>
      schoolRecords(plan, state).filter(
        (course) => course.category === "after" && course.day === day,
      );
    const getCustomCourses = (plan, day, state) =>
      schoolRecords(plan, state).filter(
        (course) =>
          course.category === "custom" &&
          course.day === day &&
          (course.group || 1) === plan.group,
      );
    const customCourse = (plan, day, state) =>
      getCustomCourses(plan, day, state)[0];
    function schoolCourse(plan, day, key, category, state) {
      const courses =
        category === "after"
          ? getCourses(plan, day, state)
          : getCustomCourses(plan, day, state);
      return courses.find(
        (course) =>
          course.id === key ||
          (category === "custom" && key === "custom-" + day),
      );
    }
    const selected = (course) => ({ ...course, key: course.id, id: uid() });

    function defaults(name = "A안 · 돌봄 중심", alternative = false) {
      const plan = {
        id: uid(),
        name,
        mode: "term",
        grade: 1,
        year: 2027,
        profileName: "예솔초 2027 기본 프로필",
        exceptions: [],
        care: alternative ? 0 : 1140,
        group: 1,
        dad: 570,
        mom: 480,
        work: 540,
        commute: 30,
        dadWork: 540,
        dadCommute: 30,
        momWork: 540,
        momCommute: 30,
        selfOK: false,
        rideOK: false,
        earlyOK: false,
        externalCatalog: [
          { name: "축구", start: 1020, end: 1080, lead: 20, ride: "academy" },
          { name: "태권도", start: 1020, end: 1080, lead: 10, ride: "self" },
          { name: "미술", start: 1020, end: 1080, lead: 20, ride: "academy" },
        ],
        schedules: {
          term: { events: [], release: [1000, 1000, 1000, 1050, 1000] },
          vac: { events: [], release: [1000, 1000, 1000, 1020, 1000] },
        },
      };

      for (const mode of ["term", "vac"]) {
        plan.mode = mode;
        const events = termEvents(plan);
        events.push(
          externalEvent("축구", 0, 1020, 1080, 20, "academy"),
          externalEvent("태권도", 1, 1020, 1080, 10, "self"),
          externalEvent("미술", 2, 1020, 1080, 20, "academy"),
          externalEvent("태권도", 4, 1020, 1080, 10, "self"),
        );
        if (mode === "term") {
          if (alternative) {
            for (let day = 0; day < 5; day++)
              events.push(selected(customCourse(plan, day)));
            for (const [day, subject] of [
              [0, "요가"],
              [1, "바이올린"],
              [3, "바이올린"],
              [4, "주산암산"],
            ]) {
              events.push(
                selected(
                  getCourses(plan, day).find(
                    (course) =>
                      course.subject === subject && course.id.endsWith("-B"),
                  ),
                ),
              );
            }
          } else {
            for (const [day, subject] of [
              [1, "축구"],
              [2, "바둑&체스"],
              [3, "로봇과학"],
            ]) {
              events.push(
                selected(
                  getCourses(plan, day).find(
                    (course) =>
                      course.subject === subject && course.id.endsWith("-A"),
                  ),
                ),
              );
            }
          }
        }
      }
      plan.mode = "term";
      return plan;
    }

    function initialState() {
      const first = defaults();
      const second = defaults("B안 · 맞춤형 중심", true);
      return {
        version: 1,
        revision: 0,
        active: first.id,
        plans: [first, second],
      };
    }

    function exceptionsForDay(plan, day) {
      return (plan.exceptions || []).filter(
        (exception) =>
          exceptionDay(exception) === day &&
          (exception.mode === "all" || exception.mode === plan.mode),
      );
    }

    function compute(plan, state) {
      const issues = [];
      const bad = new Set();
      const columns = [];
      let totalCare = 0;
      let totalEducation = 0;
      let totalGap = 0;
      const allEvents = termEvents(plan);
      const dadArrival =
        plan.dad +
        (plan.dadWork ?? plan.work) +
        (plan.dadCommute ?? plan.commute);
      const momArrival =
        plan.mom +
        (plan.momWork ?? plan.work) +
        (plan.momCommute ?? plan.commute);
      const parentArrival = Math.min(dadArrival, momArrival);
      const issue = (day, message, ids = [], level = "err") => {
        issues.push({ day, msg: message, level });
        if (level === "err") ids.forEach((id) => bad.add(id));
      };

      if (plan.care && allEvents.some((event) => event.category === "custom")) {
        issue(
          null,
          "돌봄과 맞춤형 프로그램은 중복 신청할 수 없습니다.",
          allEvents
            .filter((event) => event.category === "custom")
            .map((event) => event.id),
        );
      }
      if (plan.care && plan.grade > 2)
        issue(null, "오후돌봄은 1~2학년 대상입니다.");
      const dropOffTime = inTerm(plan)
        ? schoolData.term.schoolStart
        : schoolData.vacation.careStart;
      if (
        plan.dad < dropOffTime + (plan.dadCommute ?? plan.commute) &&
        plan.mom < dropOffTime + (plan.momCommute ?? plan.commute)
      ) {
        issue(null, "등교 후 출근 가능한 부모가 없습니다.");
      }

      const exceptionsByDay = days.map((_, day) => exceptionsForDay(plan, day));
      for (let day = 0; day < 5; day++) {
        const events = allEvents.filter((event) => event.day === day);
        const dayExceptions = exceptionsByDay[day];
        const fullClosure = dayExceptions.some((exception) =>
          ["closure", "discretionary"].includes(exception.type),
        );
        const closedCategories = new Set(
          dayExceptions.flatMap((exception) =>
            exception.type === "custom-closed"
              ? ["custom"]
              : exception.type === "after-closed"
                ? ["after"]
                : exception.type === "care-closed"
                  ? ["care"]
                  : [],
          ),
        );
        if (fullClosure) {
          closedCategories.add("custom");
          closedCategories.add("after");
          closedCategories.add("care");
        }
        for (const exception of dayExceptions) {
          issue(
            day,
            exception.date +
              " " +
              exceptionTypes[exception.type] +
              " · " +
              exception.title,
            [],
            "warn",
          );
        }
        const school =
          inTerm(plan) && !fullClosure
            ? [
                {
                  id: "school" + day,
                  category: "school",
                  name: "정규수업 · 급식",
                  day,
                  start: schoolData.term.schoolStart,
                  end: schoolEnd(day),
                },
              ]
            : [];
        const schoolEvents = events.filter(
          (event) => event.category !== "external",
        );
        const externalEvents = events.filter(
          (event) => event.category === "external",
        );
        const dayCareStart = careStart(plan, day);
        const dayRelease = release(plan)[day];
        const dayCareLimit = careLimit(plan);
        const careBlocks =
          plan.care && !closedCategories.has("care")
            ? subtractIntervals(
                dayCareStart,
                Math.min(dayRelease, dayCareLimit),
                schoolEvents,
              )
            : [];

        if (plan.care && closedCategories.has("care")) {
          issue(day, "날짜 예외로 오후돌봄을 이용할 수 없습니다.");
        }
        if (plan.care && !closedCategories.has("care")) {
          if (dayRelease < dayCareStart || dayRelease > dayCareLimit) {
            issue(day, "돌봄 하교시간이 운영 범위를 벗어났습니다.");
          }
          if (inTerm(plan) && dayRelease < 900) {
            issue(day, "15시 이전 귀가는 돌봄 신청 기준과 맞지 않습니다.");
          }
          if (dayRelease < dayCareLimit && !plan.earlyOK) {
            issue(day, "돌봄 조기 귀가 가능 여부 확인 필요", [], "warn");
          }
          const careMinutes = careBlocks.reduce(
            (sum, block) => sum + block.end - block.start,
            0,
          );
          totalCare += careMinutes;
          if (inTerm(plan) && careMinutes < 120) {
            issue(
              day,
              "실제 돌봄 " +
                formatDuration(careMinutes) +
                " · 하루 2시간 기준 확인 필요",
              [],
              "warn",
            );
          }
        }

        for (const event of events) {
          if (closedCategories.has(event.category)) {
            issue(day, event.name + "은(는) 날짜 예외로 휴강입니다.", [
              event.id,
            ]);
          }
          if (event.category === "after") {
            const course = getCourses(plan, day, state).find(
              (item) => item.id === event.key,
            );
            if (!course) {
              issue(day, "해당 요일에 개설되지 않는 방과후 강좌입니다.", [
                event.id,
              ]);
            } else {
              if (plan.grade < course.min || plan.grade > course.max) {
                issue(
                  day,
                  course.name +
                    "은 " +
                    course.min +
                    "~" +
                    course.max +
                    "학년 대상입니다.",
                  [event.id],
                );
              }
              if (
                event.name !== course.name ||
                event.start !== course.start ||
                event.end !== course.end
              ) {
                issue(
                  day,
                  course.name +
                    "의 지정 시간은 " +
                    formatSpan(course.start, course.end) +
                    "입니다.",
                  [event.id],
                );
              }
            }
          }

          if (event.category === "custom") {
            const course = schoolCourse(plan, day, event.key, "custom", state);
            if (plan.grade > 2)
              issue(day, "맞춤형 프로그램은 1~2학년 대상입니다.", [event.id]);
            if (!course) {
              issue(
                day,
                "오른쪽 시간표에 없는 맞춤형 과목입니다. 일정을 수정하거나 삭제하세요.",
                [event.id],
              );
            } else {
              if (plan.grade < course.min || plan.grade > course.max) {
                issue(
                  day,
                  course.name +
                    "은 " +
                    course.min +
                    "~" +
                    course.max +
                    "학년 대상입니다.",
                  [event.id],
                );
              }
              if (
                event.name !== course.name ||
                event.start !== course.start ||
                event.end !== course.end
              ) {
                issue(
                  day,
                  "맞춤형은 지정 요일·전체 시간(" +
                    formatSpan(course.start, course.end) +
                    ") 참여가 필요합니다.",
                  [event.id],
                );
              }
            }
          }

          if (
            event.category !== "external" &&
            school.some((item) => overlaps(event, item))
          ) {
            issue(day, "정규수업과 " + event.name + "이 겹칩니다.", [event.id]);
          }

          if (event.category === "external") {
            if (school.some((item) => overlaps(event, item))) {
              issue(day, "정규수업과 " + event.name + "이 겹칩니다.", [
                event.id,
              ]);
            }
            const pickup = event.start - event.lead;
            if (plan.care && dayRelease > pickup) {
              issue(
                day,
                event.name +
                  " 이동/픽업 " +
                  formatTime(pickup) +
                  "까지 학교 출발 필요",
                [event.id],
              );
            }
            if (event.ride === "parent" && parentArrival > pickup) {
              issue(
                day,
                "부모 학교 도착 " +
                  formatTime(parentArrival) +
                  " · " +
                  event.name +
                  " 인솔 불가",
                [event.id],
              );
            }
            if (event.ride === "self" && !plan.selfOK) {
              issue(
                day,
                event.name + " 자율귀가·횡단보도 안전 확인 필요",
                [],
                "warn",
              );
            }
            if (event.ride === "academy" && !plan.rideOK) {
              issue(day, event.name + " 학원 차량 인계 확인 필요", [], "warn");
            }
          }

          for (const other of events) {
            if (event.id >= other.id) continue;
            if (overlaps(event, other)) {
              issue(day, event.name + " / " + other.name + " 시간 중복", [
                event.id,
                other.id,
              ]);
            }
            if (
              event.category === "after" &&
              other.category === "after" &&
              event.subject === other.subject
            ) {
              issue(day, "같은 방과후 과목 A·B 중복", [event.id, other.id]);
            }
            if (
              event.category === "external" &&
              other.category === "external"
            ) {
              const later = event.start > other.start ? event : other;
              const earlier = later === event ? other : event;
              if (
                earlier.end > later.start - later.lead &&
                !overlaps(event, other)
              ) {
                issue(day, "외부학원 간 이동시간 부족", [event.id, other.id]);
              }
            }
          }

          if (
            event.category !== "external" &&
            plan.care &&
            event.end > dayRelease
          ) {
            issue(day, event.name + " 종료보다 돌봄 하교 예정이 이릅니다.", [
              event.id,
            ]);
          }
        }

        for (const external of externalEvents) {
          const pickup = external.start - external.lead;
          for (const schoolEvent of schoolEvents) {
            if (
              schoolEvent.end > pickup &&
              schoolEvent.start < external.start
            ) {
              issue(
                day,
                schoolEvent.name +
                  " 종료 또는 이동시간이 " +
                  external.name +
                  "과 충돌합니다.",
                [external.id, schoolEvent.id],
              );
            }
          }
        }

        const careEvents = careBlocks.map((block, index) => ({
          ...block,
          id: "care-" + day + "-" + index,
          day,
          name: "오후돌봄",
          category: "care",
          invalid: Boolean(
            closedCategories.has("care") ||
              allEvents.some((event) => event.category === "custom") ||
              plan.grade > 2 ||
              dayRelease > dayCareLimit ||
              dayRelease < dayCareStart ||
              externalEvents.some(
                (event) => dayRelease > event.start - event.lead,
              ),
          ),
        }));
        const coverage = [
          ...school,
          ...careEvents,
          ...schoolEvents,
          ...externalEvents.map((event) => ({
            start: event.start - event.lead,
            end: event.end,
          })),
        ];
        const horizon = Math.max(
          dayCareStart,
          parentArrival,
          ...externalEvents.map((event) => event.end),
        );
        const gapEvents = (
          fullClosure ? [] : subtractIntervals(dayCareStart, horizon, coverage)
        )
          .filter(
            (block) =>
              block.end - block.start > 10 && block.start < parentArrival,
          )
          .map((block, index) => ({
            ...block,
            end: Math.min(block.end, parentArrival),
            id: "gap-" + day + "-" + index,
            category: "gap",
            day,
            name: "돌봄 공백",
          }))
          .filter((block) => block.end - block.start > 10);

        for (const gap of gapEvents) {
          totalGap += gap.end - gap.start;
          issue(
            day,
            formatSpan(gap.start, gap.end) +
              " · 돌봄 공백 " +
              (gap.end - gap.start) +
              "분",
            [],
            "warn",
          );
        }

        totalEducation += mergeIntervals(
          events.filter((event) => !bad.has(event.id)),
        ).reduce((sum, block) => sum + block.end - block.start, 0);
        const exceptionEvents = dayExceptions.map((exception, index) => ({
          id: "exception-" + exception.id,
          category: "exception",
          day,
          name: exceptionTypes[exception.type] + " · " + exception.title,
          start: inTerm(plan)
            ? schoolData.term.schoolStart
            : schoolData.vacation.careStart,
          end:
            (inTerm(plan)
              ? schoolData.term.schoolStart
              : schoolData.vacation.careStart) +
            60 +
            index * 0,
        }));
        columns.push([
          ...exceptionEvents,
          ...school,
          ...careEvents,
          ...gapEvents,
          ...events,
        ]);
      }

      if (plan.care && totalCare * 4 < 1800) {
        issue(
          null,
          "월 4주 환산 돌봄 " +
            formatDuration(totalCare * 4) +
            " · 30시간 기준 미달",
        );
      } else if (plan.care && totalCare * 4 < 2400) {
        issue(
          null,
          "월 4주 환산 돌봄 " +
            formatDuration(totalCare * 4) +
            " · 비교표의 40시간 기준 확인",
          [],
          "warn",
        );
      }

      const totalFree = columns.reduce(
        (sum, column, day) =>
          sum +
          subtractIntervals(
            Math.min(1260, Math.max(careStart(plan, day), parentArrival)),
            1260,
            column.filter(
              (event) =>
                event.category !== "gap" && event.category !== "school",
            ),
          ).reduce((daySum, block) => daySum + block.end - block.start, 0),
        0,
      );

      return {
        issues,
        bad,
        totalCare,
        totalEduc: totalEducation,
        totalGap,
        totalFree,
        columns,
        exceptionsByDay,
        left: parentArrival,
        errors: issues.filter((item) => item.level === "err").length,
        warnings: issues.filter((item) => item.level === "warn").length,
      };
    }

    return {
      baseCatalog,
      schoolEnd,
      aStart,
      bStart,
      inTerm,
      termEvents,
      release,
      careStart,
      careLimit,
      getBaseCourses,
      baseCustomCourse,
      externalEvent,
      schoolRecords,
      getCourses,
      getCustomCourses,
      customCourse,
      schoolCourse,
      selected,
      exceptionsForDay,
      defaults,
      initialState,
      compute,
    };
  }

  return {
    days,
    categories,
    exceptionTypes,
    exceptionDay,
    isException,
    clampRound,
    formatTime,
    parseTime,
    formatSpan,
    formatDuration,
    uid,
    clone,
    escapeHtml,
    overlaps,
    mergeIntervals,
    subtractIntervals,
    layoutEvents,
    isEvent,
    validSchoolCatalog,
    validBackup,
    migrateState,
    createPlannerLogic,
  };
});
