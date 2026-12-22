"use strict";

(async function initPlanner() {
  const { data: schoolData, source: dataSource } =
    await window.YesolSchoolData.loadSchoolData();
  const logicModule = window.YesolPlannerLogic;
  const logic = logicModule.createPlannerLogic(schoolData);
  const syncModule = window.YesolPlannerSync;
  const $ = (id) => document.getElementById(id);
  const KEY = "yesol-planner-v1";
  const senderId =
    Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
  const ctx = {
    schoolData,
    dataSource,
    logicModule,
    logic,
    syncModule,
    $,
    KEY,
    days: logicModule.days,
    cats: logicModule.categories,
    fmt: logicModule.formatTime,
    mins: logicModule.parseTime,
    span: logicModule.formatSpan,
    dur: logicModule.formatDuration,
    uid: logicModule.uid,
    clone: logicModule.clone,
    esc: logicModule.escapeHtml,
    layoutEvents: logicModule.layoutEvents,
    validBackup: logicModule.validBackup,
    migrateState: logicModule.migrateState,
    baseCatalog: logic.baseCatalog,
    schoolEnd: logic.schoolEnd,
    A: logic.aStart,
    B: logic.bStart,
    inTerm: logic.inTerm,
    termEvents: logic.termEvents,
    release: logic.release,
    careStart: logic.careStart,
    careLimit: logic.careLimit,
    ext: logic.externalEvent,
    selected: logic.selected,
    defaults: logic.defaults,
    initial: logic.initialState,
    state: null,
    day: 0,
    editing: null,
    drag: null,
    action: null,
    toastTimer: null,
    recoveredRawState: false,
    undoState: null,
    startView: 510,
    endView: 1140,
    scale: 1,
    schoolEditMode: false,
    editingSchool: null,
    boardPanel: $("boardPanel"),
    catalogPanel: $("catalogPanel"),
    phoneSourceHeading: $("phoneSourceHeading"),
    root: document.documentElement,
    viewPrefs: {
      mode: "auto",
      day: 0,
      phoneWeek: false,
      settings: false,
      stats: false,
      tools: false,
    },
  };
  ctx.getCourses = (plan, day) => logic.getCourses(plan, day, ctx.state);
  ctx.getCustomCourses = (plan, day) =>
    logic.getCustomCourses(plan, day, ctx.state);
  ctx.customCourse = (plan, day) => logic.customCourse(plan, day, ctx.state);
  ctx.schoolCourse = (plan, day, key, category) =>
    logic.schoolCourse(plan, day, key, category, ctx.state);
  ctx.compute = (plan) => logic.compute(plan, ctx.state);
  ctx.mutableCatalog = () => {
    if (!ctx.state.schoolCatalog)
      ctx.state.schoolCatalog = ctx.clone(ctx.baseCatalog);
    return ctx.state.schoolCatalog;
  };
  ctx.updateScheduledCourse = (mode, course) => {
    for (const plan of ctx.state.plans) {
      for (const event of plan.schedules[mode].events) {
        if (event.key === course.id) {
          const id = event.id;
          Object.assign(event, course, { id, key: course.id });
        }
      }
    }
  };
  ctx.restoreCatalog = () => {
    delete ctx.state.schoolCatalog;
    for (const mode of ["term", "vac"]) {
      for (const course of ctx.baseCatalog[mode])
        ctx.updateScheduledCourse(mode, course);
    }
  };
  ctx.P = () =>
    ctx.state.plans.find((plan) => plan.id === ctx.state.active) ||
    ctx.state.plans[0];

  function loadState() {
    try {
      const rawText = localStorage.getItem(KEY);
      const raw = rawText ? ctx.migrateState(JSON.parse(rawText)) : null;
      if (ctx.validBackup(raw)) return raw;
      if (rawText) {
        localStorage.setItem(KEY + "-recovery", rawText);
        ctx.recoveredRawState = true;
      }
    } catch {
      try {
        const rawText = localStorage.getItem(KEY);
        if (rawText) {
          localStorage.setItem(KEY + "-recovery", rawText);
          ctx.recoveredRawState = true;
        }
      } catch {
        // Recovery storage is best-effort; the original value remains untouched.
      }
    }
    return ctx.initial();
  }
  ctx.state = loadState();

  function contentFingerprint(state) {
    const copy = { ...state };
    delete copy.revision;
    delete copy.updatedAt;
    return JSON.stringify(copy);
  }
  let lastSavedFingerprint = contentFingerprint(ctx.state);
  let lastSavedRevision = ctx.state.revision || 0;
  const channel =
    "BroadcastChannel" in window
      ? new BroadcastChannel("yesol-planner-sync")
      : null;
  ctx.save = () => {
    const fingerprint = contentFingerprint(ctx.state);
    if (fingerprint !== lastSavedFingerprint) {
      ctx.state.revision =
        Math.max(ctx.state.revision || 0, lastSavedRevision) + 1;
      ctx.state.updatedAt = new Date().toISOString();
    }
    try {
      localStorage.setItem(KEY, JSON.stringify(ctx.state));
      $("saved").textContent = "자동 저장됨";
      if (fingerprint !== lastSavedFingerprint) {
        channel?.postMessage({
          senderId,
          revision: ctx.state.revision,
          updatedAt: ctx.state.updatedAt,
          state: ctx.state,
        });
      }
      lastSavedFingerprint = fingerprint;
      lastSavedRevision = ctx.state.revision || 0;
    } catch {
      $("saved").textContent = "저장 실패 · 백업 권장";
    }
  };
  ctx.notify = (message) => {
    $("undo").hidden = true;
    ctx.undoState = null;
    $("toast").textContent = message;
    clearTimeout(ctx.toastTimer);
    ctx.toastTimer = setTimeout(() => ($("toast").textContent = ""), 2800);
  };
  ctx.offerUndo = (message, previousState) => {
    ctx.undoState = previousState;
    $("toast").textContent = message;
    $("undo").hidden = false;
    clearTimeout(ctx.toastTimer);
    ctx.toastTimer = setTimeout(() => {
      $("toast").textContent = "";
      $("undo").hidden = true;
      ctx.undoState = null;
    }, 8000);
  };
  $("undo").onclick = () => {
    if (!ctx.undoState) return;
    ctx.state = ctx.undoState;
    ctx.undoState = null;
    $("undo").hidden = true;
    ctx.render();
    ctx.notify("이전 상태로 되돌렸습니다.");
  };

  try {
    const saved = JSON.parse(localStorage.getItem("yesol-planner-view-v3"));
    if (saved && ["auto", "pc", "tablet", "phone"].includes(saved.mode)) {
      ctx.viewPrefs = {
        ...ctx.viewPrefs,
        ...saved,
        day:
          Number.isInteger(saved.day) && saved.day >= 0 && saved.day <= 4
            ? saved.day
            : 0,
        phoneWeek: !!saved.phoneWeek,
        settings: !!saved.settings,
        stats: !!saved.stats,
        tools: !!saved.tools,
      };
    }
  } catch {
    // View preferences are optional.
  }

  Object.assign(
    ctx,
    window.YesolUI.render(ctx),
    window.YesolUI.catalog(ctx),
    window.YesolUI.editor(ctx),
    window.YesolUI.controls(ctx),
    window.YesolUI.schoolEditor(ctx),
    window.YesolUI.profile(ctx),
    window.YesolUI.export(ctx),
    window.YesolUI.sync(ctx),
    window.YesolUI.responsive(ctx),
  );

  function applyExternalState(candidate, source) {
    const incoming = ctx.migrateState(candidate);
    if (!ctx.validBackup(incoming)) return;
    if (syncModule.compareStates(ctx.state, incoming) !== "newer") return;
    ctx.state = incoming;
    lastSavedFingerprint = contentFingerprint(ctx.state);
    lastSavedRevision = ctx.state.revision || 0;
    ctx.render();
    ctx.notify(source + "에서 변경된 계획을 동기화했습니다.");
  }
  window.addEventListener("storage", (event) => {
    if (event.key !== KEY || !event.newValue) return;
    try {
      applyExternalState(JSON.parse(event.newValue), "다른 탭");
    } catch {
      // Ignore malformed values written by another tab.
    }
  });
  if (channel) {
    channel.onmessage = (event) => {
      if (event.data?.senderId !== senderId)
        applyExternalState(event.data?.state, "다른 탭");
    };
  }

  ctx.initCatalog();
  ctx.initEditor();
  ctx.initControls();
  ctx.initSchoolEditor();
  ctx.initProfile();
  ctx.initExport();
  ctx.initSync();
  ctx.initResponsive();
  $("dataSource").textContent = dataSource;
  ctx.render();
  if (ctx.recoveredRawState)
    ctx.notify("기존 저장 데이터를 읽지 못해 복구용으로 따로 보관했습니다.");
  ctx.importFromLocation();

  if (
    (location.protocol === "https:" ||
      ["localhost", "127.0.0.1"].includes(location.hostname)) &&
    "serviceWorker" in navigator
  ) {
    navigator.serviceWorker.register("./sw.js").catch((error) => {
      console.warn("오프라인 캐시를 등록하지 못했습니다.", error);
    });
  }
})().catch((error) => {
  console.error(error);
  const p = document.createElement("p");
  p.setAttribute("role", "alert");
  p.textContent =
    "시간표를 불러오지 못했습니다. 기존 저장 데이터는 삭제하지 않았으니 새로고침해 주세요.";
  document.querySelector("main").prepend(p);
});
