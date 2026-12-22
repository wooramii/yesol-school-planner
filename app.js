"use strict";

(async function initPlanner() {
  const { data: schoolData, source: dataSource } =
    await window.YesolSchoolData.loadSchoolData();
  const logicModule = window.YesolPlannerLogic;
  const logic = logicModule.createPlannerLogic(schoolData);
  const {
    days,
    categories: cats,
    formatTime: fmt,
    parseTime: mins,
    formatSpan: span,
    formatDuration: dur,
    uid,
    clone,
    escapeHtml: esc,
    layoutEvents,
    validBackup,
    migrateState,
  } = logicModule;
  const {
    baseCatalog,
    schoolEnd,
    aStart: A,
    bStart: B,
    inTerm,
    termEvents,
    release,
    careStart,
    careLimit,
    externalEvent: ext,
    selected,
    defaults,
    initialState: initial,
  } = logic;

  function getCourses(plan, day) {
    return logic.getCourses(plan, day, state);
  }
  function getCustomCourses(plan, day) {
    return logic.getCustomCourses(plan, day, state);
  }
  function customCourse(plan, day) {
    return logic.customCourse(plan, day, state);
  }
  function schoolCourse(plan, day, key, category) {
    return logic.schoolCourse(plan, day, key, category, state);
  }
  function compute(plan) {
    return logic.compute(plan, state);
  }
  function mutableCatalog() {
    if (!state.schoolCatalog) state.schoolCatalog = clone(baseCatalog);
    return state.schoolCatalog;
  }
  function updateScheduledCourse(mode, course) {
    for (const plan of state.plans) {
      for (const event of plan.schedules[mode].events) {
        if (event.key === course.id) {
          const id = event.id;
          Object.assign(event, course, { id, key: course.id });
        }
      }
    }
  }
  function restoreCatalog() {
    delete state.schoolCatalog;
    for (const mode of ["term", "vac"]) {
      for (const course of baseCatalog[mode])
        updateScheduledCourse(mode, course);
    }
  }
  function normalizePlans() {
    for (const plan of state.plans) {
      plan.grade = 1;
      plan.group = 1;
    }
  }

  const $ = (id) => document.getElementById(id);
  const KEY = "yesol-planner-v1";
  let state;
  let day = 0;
  let filter = "all";
  let editing = null;
  let drag = null;
  let action = null;
  let toastTimer;
  let recoveredRawState = false;
  try {
    const rawText = localStorage.getItem(KEY);
    const raw = rawText ? migrateState(JSON.parse(rawText)) : null;
    if (validBackup(raw)) {
      state = raw;
    } else {
      if (rawText) {
        localStorage.setItem(KEY + "-recovery", rawText);
        recoveredRawState = true;
      }
      state = initial();
    }
  } catch {
    try {
      const rawText = localStorage.getItem(KEY);
      if (rawText) {
        localStorage.setItem(KEY + "-recovery", rawText);
        recoveredRawState = true;
      }
    } catch {
      // Recovery storage is best-effort; the original value remains untouched here.
    }
    state = initial();
  }
  normalizePlans();
  const P = () =>
    state.plans.find((plan) => plan.id === state.active) || state.plans[0];
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      $("saved").textContent = "자동 저장됨";
    } catch {
      $("saved").textContent = "저장 실패 · 백업 권장";
    }
  }
  let undoState = null;
  function notify(message) {
    $("undo").hidden = true;
    undoState = null;
    $("toast").textContent = message;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => ($("toast").textContent = ""), 2800);
  }
  function offerUndo(message, previousState) {
    undoState = previousState;
    $("toast").textContent = message;
    $("undo").hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      $("toast").textContent = "";
      $("undo").hidden = true;
      undoState = null;
    }, 8000);
  }
  $("undo").onclick = () => {
    if (!undoState) return;
    state = undoState;
    undoState = null;
    $("undo").hidden = true;
    render();
    notify("이전 상태로 되돌렸습니다.");
  };

  let startView = 510,
    endView = 1140,
    scale = 1;
  function render() {
    const p = P(),
      m = compute(p);
    day = Number($("day").value ?? day);
    for (const [id, val] of Object.entries({
      mode: p.mode,
      careMode: p.care,
      dad: fmt(p.dad),
      mom: fmt(p.mom),
      dadWork: (p.dadWork ?? p.work) / 60,
      dadCommute: p.dadCommute ?? p.commute,
      momWork: (p.momWork ?? p.work) / 60,
      momCommute: p.momCommute ?? p.commute,
    }))
      $(id).value = val;
    for (const k of ["selfOK", "rideOK", "earlyOK"]) $(k).checked = p[k];
    $("scenario").innerHTML = state.plans
      .map(
        (x) =>
          '<option value="' +
          esc(x.id) +
          '" ' +
          (p.id === x.id ? "selected" : "") +
          ">" +
          esc(x.name) +
          "</option>",
      )
      .join("");
    $("remove-plan").disabled = state.plans.length === 1;
    $("metrics").innerHTML = [
      ["주간 돌봄", dur(m.totalCare), "월 4주 환산 " + dur(m.totalCare * 4)],
      ["주간 교육", dur(m.totalEduc), "학교 방과후·맞춤형·외부학원"],
      ["주간 돌봄 공백", dur(m.totalGap), "10분 초과 미보호 구간"],
      ["가정 여유시간", dur(m.totalFree), "부모 도착 후~21시 (식사 포함)"],
      [
        "일정 진단",
        m.errors + "건 불가 · " + m.warnings + "건 주의",
        "학교 규정 + 시간 충돌",
      ],
    ]
      .map(
        ([a, b, c], i) =>
          '<div class="metric ' +
          (i === 4 && m.errors ? "bad" : "") +
          '"><div class="small-label">' +
          a +
          '</div><div class="value">' +
          b +
          '</div><div class="note">' +
          c +
          "</div></div>",
      )
      .join("");
    $("releases").innerHTML = days
      .map(
        (d, i) =>
          '<label class="small-label" for="rel' +
          i +
          '">' +
          d +
          '</label><input id="rel' +
          i +
          '" type="time" data-release="' +
          i +
          '" value="' +
          fmt(release(p)[i]) +
          '" ' +
          (!p.care ? "disabled" : "") +
          ">",
      )
      .join("");
    $("parentInfo").innerHTML =
      "아빠 " +
      span(p.dad, p.dad + (p.dadWork ?? p.work)) +
      " → " +
      fmt(p.dad + (p.dadWork ?? p.work) + (p.dadCommute ?? p.commute)) +
      " 도착<br>엄마 " +
      span(p.mom, p.mom + (p.momWork ?? p.work)) +
      " → " +
      fmt(p.mom + (p.momWork ?? p.work) + (p.momCommute ?? p.commute)) +
      " 도착<br>등교 후 회사 도착 예상 " +
      fmt(
        (inTerm(p)
          ? schoolData.term.schoolStart
          : schoolData.vacation.careStart) + p.commute,
      );
    $("issueCount").className =
      "pill " + (m.errors ? "error" : m.warnings ? "warning" : "care");
    $("issueCount").textContent = m.errors
      ? "불가 " + m.errors
      : m.warnings
        ? "주의 " + m.warnings
        : "충돌 없음";
    $("issues").innerHTML = m.issues.length
      ? m.issues
          .map(
            (x) =>
              '<div class="issue ' +
              (x.level === "err" ? "err" : "") +
              '"><b>' +
              (x.level === "err" ? "불가" : "주의") +
              " · " +
              (x.day === null ? "전체" : days[x.day] + "요일") +
              "</b><br>" +
              esc(x.msg) +
              "</div>",
          )
          .join("")
      : '<div class="fine">시간 충돌이 없습니다.</div>';
    renderCatalog();
    renderBoard(p, m);
    renderCompare();
    save();
    applyLayout();
  }
  function renderCatalog() {
    const p = P();
    day = Number(originalDay.value);
    originalDayLabel.textContent = days[day] + "요일";
    $("schoolStatus").textContent =
      (state.schoolCatalog ? "사용자 편집 시간표" : "예솔초 기본 시간표") +
      " · " +
      (inTerm(p) ? "학기 중" : "방학 중");
    $("editSchool").textContent = schoolEditMode ? "편집 완료" : "시간표 편집";
    $("editSchool").classList.toggle("primary", schoolEditMode);
    customAdd.hidden = !schoolEditMode;
    afterAdd.hidden = !schoolEditMode;
    catalogPanel.classList.toggle("school-edit-active", schoolEditMode);
    const eligible = (c) => c.min <= 1 && c.max >= 1;
    const sorted = (xs) =>
      xs
        .slice()
        .sort(
          (a, b) => a.start - b.start || a.name.localeCompare(b.name, "ko"),
        );
    makeSourceTable($("customTable"), [
      days.map((_, d) => ({
        title: "",
        courses: sorted(getCustomCourses(p, d).filter(eligible)),
      })),
    ]);
    makeSourceTable(
      $("afterTable"),
      ["A", "B"].map((slot) =>
        days.map((_, d) => ({
          title: slot + "반",
          courses: sorted(
            getCourses(p, d).filter((c) => c.slot === slot && eligible(c)),
          ),
        })),
      ),
    );
    $("externalShortcuts").replaceChildren(
      ...p.externalCatalog.map((e, i) =>
        sourceCard({ ...e, id: "extcat-" + i, category: "external", day }),
      ),
    );
    const c = {
      category: "care",
      name: "오후돌봄",
      id: "care",
      day,
      start: careStart(p, day),
      end: release(p)[day],
    };
    $("careDrop").ondragstart = (e) => {
      drag = { type: "catalog", c };
      e.dataTransfer.setData("text/plain", "yesol");
      e.dataTransfer.effectAllowed = "copy";
    };
    $("careDrop").ondragend = () => (drag = null);
    $("careDrop").onclick = () =>
      openEditor({ category: "care", day, start: c.start, end: c.end });
    applyDayClasses();
  }
  function renderBoard(p, m) {
    const board = $("board");
    const all = m.columns.flat();
    startView = Math.min(510, ...all.map((x) => Math.floor(x.start / 30) * 30));
    endView = Math.max(
      1140,
      Math.min(
        1440,
        Math.ceil(Math.max(m.left, ...all.map((x) => x.end)) / 30) * 30,
      ),
    );
    scale = 1;
    const h = (endView - startView) * scale;
    board.style.setProperty("--row", scale + "px");
    board.innerHTML =
      '<div class="head"><span class="muted">시간</span></div>' +
      days
        .map(
          (d, i) =>
            '<div class="head ' +
            (day === i ? "selected" : "") +
            '"><button type="button" data-day="' +
            i +
            '"><b>' +
            d +
            '요일</b></button><div class="muted">' +
            (inTerm(p) ? "하교 " + fmt(schoolEnd(i)) : "방학") +
            "</div></div>",
        )
        .join("") +
      '<div class="time-rail" style="height:' +
      h +
      'px">' +
      Array.from(
        { length: Math.floor((endView - startView) / 30) + 1 },
        (_, i) =>
          '<span class="tick" style="top:' +
          i * 30 * scale +
          'px">' +
          fmt(startView + i * 30) +
          "</span>",
      ).join("") +
      "</div>";
    board.querySelectorAll("[data-day]").forEach(
      (el) =>
        (el.onclick = () => {
          day = Number(el.dataset.day);
          $("day").value = day;
          renderCatalog();
          renderBoard(p, m);
        }),
    );
    for (let d = 0; d < 5; d++) {
      const col = document.createElement("div");
      col.className = "day-col";
      col.style.height = h + "px";
      col.dataset.dayCol = d;
      for (let t = Math.ceil(startView / 60) * 60; t < endView; t += 60) {
        const line = document.createElement("div");
        line.className = "hour-line";
        line.style.top = (t - startView) * scale + "px";
        col.append(line);
      }
      const events = layoutEvents(m.columns[d]);
      for (const e of events) {
        const block = document.createElement("button");
        block.type = "button";
        const invalid = m.bad.has(e.id) || e.invalid;
        block.className = "event " + e.category + (invalid ? " error" : "");
        block.style.top = (e.start - startView) * scale + "px";
        block.style.height = Math.max(9, (e.end - e.start) * scale - 1) + "px";
        block.style.left = "calc(" + (e.lane / e.lanes) * 100 + "% + 2px)";
        block.style.width = "calc(" + 100 / e.lanes + "% - 4px)";
        block.title =
          e.name + " " + span(e.start, e.end) + (invalid ? " · 불가" : "");
        block.innerHTML =
          '<span class="name">' +
          (invalid ? "⚠ 불가 · " : "") +
          esc(e.name) +
          '</span><span class="when">' +
          span(e.start, e.end) +
          "</span>";
        if (e.category === "school" || e.category === "gap") {
          block.tabIndex = -1;
          block.disabled = true;
        } else {
          block.draggable = e.category !== "care";
          block.onclick = (ev) => {
            ev.stopPropagation();
            openEditor(
              e.category === "care"
                ? {
                    category: "care",
                    day: d,
                    start: careStart(p, d),
                    end: release(p)[d],
                  }
                : { ...e, existing: true },
            );
          };
          if (block.draggable) {
            block.ondragstart = (ev) => {
              drag = { type: "event", c: e };
              ev.dataTransfer.setData("text/plain", "yesol");
              ev.dataTransfer.effectAllowed = "move";
              ev.stopPropagation();
            };
            block.ondragend = () => (drag = null);
          }
        }
        col.append(block);
      }
      if (m.left >= startView && m.left < endView) {
        const line = document.createElement("div");
        line.className = "arrival";
        line.style.top = (m.left - startView) * scale + "px";
        line.innerHTML = "<span>부모 " + fmt(m.left) + "</span>";
        col.append(line);
      }
      const at = (ev) =>
        Math.min(
          1430,
          Math.max(
            0,
            startView +
              Math.round(
                (ev.clientY - col.getBoundingClientRect().top) / scale / 10,
              ) *
                10,
          ),
        );
      col.addEventListener("click", (ev) => {
        day = d;
        $("day").value = d;
        openEditor({
          day: d,
          category: "external",
          start: at(ev),
          end: Math.min(1440, at(ev) + 60),
        });
      });
      col.addEventListener("dragover", (ev) => {
        if (!drag) return;
        ev.preventDefault();
        ev.dataTransfer.dropEffect = drag.type === "event" ? "move" : "copy";
        col.classList.add("drop-active");
      });
      col.addEventListener("dragleave", (ev) => {
        if (!col.contains(ev.relatedTarget))
          col.classList.remove("drop-active");
      });
      col.addEventListener("drop", (ev) => {
        ev.preventDefault();
        col.classList.remove("drop-active");
        if (!drag) return;
        const data = drag;
        drag = null;
        day = d;
        $("day").value = d;
        const event = data.c,
          t = at(ev);
        if (event.category === "care") {
          p.care = p.care || 1140;
          release(p)[d] = t;
          render();
          notify("돌봄 하교시간을 설정했습니다.");
          return;
        }
        let newEvent = data.type === "catalog" ? selected(event) : clone(event);
        delete newEvent._group;
        delete newEvent.lane;
        delete newEvent.lanes;
        newEvent.day = d;
        if (newEvent.category === "external") {
          newEvent.end = Math.min(1440, t + (event.end - event.start));
          newEvent.start = t;
        } else if (
          newEvent.category === "after" ||
          newEvent.category === "custom"
        ) {
          const course = schoolCourse(p, d, newEvent.key, newEvent.category);
          if (course) {
            newEvent = { ...selected(course), id: newEvent.id };
          }
        }
        if (data.type === "event") {
          const i = termEvents(p).findIndex((e) => e.id === event.id);
          if (i >= 0) termEvents(p)[i] = newEvent;
        } else termEvents(p).push(newEvent);
        render();
        notify("시간표에 반영했습니다.");
      });
      board.append(col);
    }
    applyDayClasses();
  }
  function renderCompare() {
    const p = P();
    $("comparison").innerHTML =
      "<table><thead><tr><th>계획</th><th>기간</th><th>돌봄/주</th><th>교육/주</th><th>공백/주</th><th>가정 여유/주</th><th>불가</th><th></th></tr></thead><tbody>" +
      state.plans
        .map((x) => {
          const m = compute(x);
          return (
            '<tr class="' +
            (p.id === x.id ? "active" : "") +
            '"><td><b>' +
            esc(x.name) +
            "</b></td><td>" +
            (x.mode === "term" ? "학기" : "방학") +
            "</td><td>" +
            dur(m.totalCare) +
            "</td><td>" +
            dur(m.totalEduc) +
            "</td><td>" +
            dur(m.totalGap) +
            '</td><td><span class="pill ' +
            (m.errors ? "error" : "care") +
            '">' +
            m.errors +
            '</span></td><td><button data-switch="' +
            esc(x.id) +
            '">열기</button></td></tr>'
          );
        })
        .join("") +
      "</tbody></table>";
    $("comparison")
      .querySelectorAll("[data-switch]")
      .forEach(
        (b) =>
          (b.onclick = () => {
            state.active = b.dataset.switch;
            render();
          }),
      );
  }
  function openEditor(opts) {
    editing = opts;
    const p = P(),
      cat = opts.category || "external";
    $("editorTitle").textContent = opts.existing ? "일정 수정" : "일정 추가";
    $("editCategory").value = cat;
    $("editDay").innerHTML = days
      .map((d, i) => '<option value="' + i + '">' + d + "요일</option>")
      .join("");
    $("editDay").value = opts.day ?? day;
    $("editName").value = opts.name || opts.course?.name || "";
    $("editStart").value = fmt(opts.start ?? 1020);
    $("editEnd").value = fmt(opts.end ?? 1080);
    $("editLead").value = opts.lead ?? opts.course?.lead ?? 15;
    $("editRide").value = opts.ride ?? opts.course?.ride ?? "academy";
    $("deleteEvent").hidden = !opts.existing && cat !== "care";
    $("editError").textContent = "";
    refreshEditor(opts.key || opts.course?.id);
    $("editor").showModal();
  }
  function refreshEditor(key) {
    const p = P(),
      cat = $("editCategory").value,
      d = Number($("editDay").value);
    $("courseField").hidden = !(cat === "after" || cat === "custom");
    $("nameField").hidden = cat !== "external";
    $("leadField").hidden = cat !== "external";
    $("rideField").hidden = cat !== "external";
    $("editStart").disabled = cat !== "external";
    $("editEnd").disabled = !(cat === "external" || cat === "care");
    if (cat === "care") {
      $("editStart").value = fmt(careStart(p, d));
      $("editEnd").value = fmt(release(p)[d]);
      $("editHint").textContent =
        "돌봄은 기존 수업 시간을 제외하여 자동 배치합니다.";
      return;
    }
    if (cat === "external") {
      $("editHint").textContent =
        "학원 차량은 탑승시각, 직접 이동은 예상 이동시간을 입력하세요.";
      return;
    }
    const cs = (
      cat === "after" ? getCourses(p, d) : getCustomCourses(p, d)
    ).filter((c) => c.min <= 1 && c.max >= 1);
    $("editCourse").innerHTML = cs
      .map(
        (c) =>
          '<option value="' +
          esc(c.id) +
          '">' +
          esc(c.name) +
          " · " +
          span(c.start, c.end) +
          (p.grade < c.min || p.grade > c.max ? " · 학년 불가" : "") +
          "</option>",
      )
      .join("");
    if (cs.some((c) => c.id === key)) $("editCourse").value = key;
    const c = cs.find((c) => c.id === $("editCourse").value);
    if (!c) {
      $("editStart").value = "";
      $("editEnd").value = "";
      $("editHint").textContent =
        "선택한 요일에 수강 가능한 과목이 없습니다. 오른쪽 시간표에서 과목을 추가하세요.";
      return;
    }
    $("editStart").value = fmt(c.start);
    $("editEnd").value = fmt(c.end);
    $("editHint").textContent =
      "학교 지정 시간 전체를 사용합니다. 불가 과목도 시뮬레이션할 수 있습니다.";
  }
  $("editCategory").onchange = () => refreshEditor();
  $("editDay").onchange = () => refreshEditor();
  $("editCourse").onchange = () => refreshEditor($("editCourse").value);
  $("cancelEdit").onclick = () => $("editor").close();
  $("editorForm").onsubmit = (ev) => {
    ev.preventDefault();
    const p = P(),
      cat = $("editCategory").value,
      d = Number($("editDay").value),
      s = mins($("editStart").value),
      e = mins($("editEnd").value);
    if (!Number.isFinite(s) || !Number.isFinite(e) || s >= e || e > 1440) {
      $("editError").textContent = "시작과 종료 시각을 확인하세요.";
      return;
    }
    if (cat === "care") {
      p.care = p.care || 1140;
      release(p)[d] = e;
      if (editing.existing) {
        p.schedules[p.mode].events = termEvents(p).filter(
          (x) => x.id !== editing.id,
        );
      }
    } else {
      let v;
      if (cat === "external") {
        const name = $("editName").value.trim(),
          lead = Number($("editLead").value);
        if (!name || !Number.isFinite(lead) || lead < 0 || lead > 180) {
          $("editError").textContent = "이름과 이동시간(0~180분)을 확인하세요.";
          return;
        }
        v = ext(name, d, s, e, Math.round(lead), $("editRide").value);
        remember(p, v);
      } else {
        const c = schoolCourse(p, d, $("editCourse").value, cat);
        if (!c) {
          $("editError").textContent = "수강 가능한 학교 과목을 선택하세요.";
          return;
        }
        v = selected(c);
      }
      if (editing.existing) {
        v.id = editing.id;
        const i = termEvents(p).findIndex((x) => x.id === editing.id);
        if (i >= 0) termEvents(p)[i] = v;
        else termEvents(p).push(v);
      } else termEvents(p).push(v);
    }
    day = d;
    $("day").value = day;
    $("editor").close();
    render();
  };
  $("deleteEvent").onclick = () => {
    const previousState = clone(state);
    const p = P();
    if (editing.category === "care") {
      p.care = 0;
    } else
      p.schedules[p.mode].events = termEvents(p).filter(
        (e) => e.id !== editing.id,
      );
    $("editor").close();
    render();
    offerUndo("일정을 삭제했습니다.", previousState);
  };
  function remember(p, e) {
    const v = {
      name: e.name,
      start: e.start,
      end: e.end,
      lead: e.lead,
      ride: e.ride,
    };
    const i = p.externalCatalog.findIndex((x) => x.name === e.name);
    if (i < 0) p.externalCatalog.push(v);
    else p.externalCatalog[i] = v;
  }
  $("addExternal").onsubmit = (ev) => {
    ev.preventDefault();
    const name = $("exName").value.trim(),
      s = mins($("exStart").value),
      e = mins($("exEnd").value),
      lead = Number($("exLead").value);
    if (
      !name ||
      !Number.isFinite(s) ||
      !Number.isFinite(e) ||
      s >= e ||
      e > 1440 ||
      !Number.isFinite(lead) ||
      lead < 0 ||
      lead > 180
    ) {
      $("exError").textContent =
        "이름, 시간 및 이동시간(0~180분)을 확인하세요.";
      return;
    }
    const p = P(),
      v = ext(name, day, s, e, Math.round(lead), $("exRide").value);
    remember(p, v);
    termEvents(p).push(v);
    $("exName").value = "";
    $("exError").textContent = "";
    render();
    notify(days[day] + "요일에 추가했습니다.");
  };
  $("day").onchange = () => {
    day = Number($("day").value);
    renderCatalog();
    renderBoard(P(), compute(P()));
  };
  $("filter").onchange = () => {
    filter = $("filter").value;
    renderCatalog();
  };
  $("scenario").onchange = () => {
    state.active = $("scenario").value;
    render();
  };
  for (const k of [
    "mode",
    "careMode",
    "dad",
    "mom",
    "dadWork",
    "dadCommute",
    "momWork",
    "momCommute",
    "selfOK",
    "rideOK",
    "earlyOK",
  ])
    $(k).onchange = () => {
      const p = P();
      if (k === "mode") p.mode = $("mode").value;
      else if (k === "careMode") p.care = Number($(k).value);
      else if (k === "dad" || k === "mom") {
        const v = mins($(k).value);
        if (Number.isFinite(v)) p[k] = v;
      } else if (k.endsWith("Work") || k.endsWith("Commute")) {
        const v = Number($(k).value);
        if (Number.isFinite(v)) {
          p[k] = k.endsWith("Work")
            ? Math.round(Math.min(16, Math.max(1, v)) * 60)
            : Math.round(Math.min(180, Math.max(0, v)));
          p.work = p.dadWork ?? p.work;
          p.commute = p.dadCommute ?? p.commute;
        }
      } else p[k] = $(k).checked;
      render();
    };
  $("releases").onchange = (ev) => {
    if (ev.target.dataset.release === undefined) return;
    const t = mins(ev.target.value);
    if (Number.isFinite(t)) release(P())[Number(ev.target.dataset.release)] = t;
    render();
  };
  function modal(title, msg, value, fn, verb = "확인") {
    action = fn;
    $("actionTitle").textContent = title;
    $("actionText").textContent = msg;
    $("actionInputWrap").hidden = value === null;
    $("actionInput").value = value ?? "";
    $("actionApply").textContent = verb;
    $("actionDialog").showModal();
  }
  $("actionCancel").onclick = () => $("actionDialog").close();
  $("actionForm").onsubmit = (ev) => {
    ev.preventDefault();
    const v = $("actionInput").value.trim();
    if (!$("actionInputWrap").hidden && !v) return;
    const run = action;
    $("actionDialog").close();
    run(v);
  };
  $("copy").onclick = () =>
    modal(
      "새 계획 만들기",
      "현재 계획의 모든 일정과 설정을 복사합니다.",
      P().name + " 복사",
      (name) => {
        const p = clone(P());
        p.id = uid();
        p.name = name;
        state.plans.push(p);
        state.active = p.id;
        render();
      },
      "복사",
    );
  $("rename").onclick = () =>
    modal(
      "계획 이름 수정",
      "",
      P().name,
      (name) => {
        P().name = name;
        render();
      },
      "저장",
    );
  $("remove-plan").onclick = () => {
    if (state.plans.length <= 1) return;
    modal(
      "계획 삭제",
      P().name + " 계획을 삭제할까요? 다른 계획은 유지됩니다.",
      null,
      () => {
        const previousState = clone(state);
        state.plans = state.plans.filter((p) => p.id !== state.active);
        state.active = state.plans[0].id;
        render();
        offerUndo("계획을 삭제했습니다.", previousState);
      },
      "삭제",
    );
  };
  $("clear").onclick = () =>
    modal(
      "현재 기간 일정 비우기",
      "선택한 계획의 " +
        (inTerm(P()) ? "학기" : "방학") +
        " 일정만 비웁니다. 돌봄 신청도 해제됩니다.",
      null,
      () => {
        const previousState = clone(state);
        P().schedules[P().mode].events = [];
        P().care = 0;
        render();
        offerUndo("현재 기간 일정을 비웠습니다.", previousState);
      },
      "비우기",
    );
  function download(blob, name) {
    const url = URL.createObjectURL(blob),
      a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const backupFileName = "yesol-planner-backup.json";
  function backupText() {
    return JSON.stringify(state, null, 2);
  }
  $("backup").onclick = () => {
    $("backupText").value = backupText();
    $("backupShare").hidden = !(
      navigator.share &&
      navigator.canShare &&
      navigator.canShare({
        files: [
          new File([backupText()], backupFileName, {
            type: "application/json",
          }),
        ],
      })
    );
    $("backupDialog").showModal();
  };
  $("backupDownload").onclick = () => {
    download(
      new Blob([backupText()], { type: "application/json" }),
      backupFileName,
    );
    notify("백업 파일 다운로드를 시작했습니다. 다운로드 폴더를 확인하세요.");
  };
  $("backupShare").onclick = async () => {
    try {
      await navigator.share({
        title: "예솔 시간표 설정 백업",
        files: [
          new File([backupText()], backupFileName, {
            type: "application/json",
          }),
        ],
      });
    } catch (error) {
      if (error?.name !== "AbortError") {
        notify("공유·저장을 열지 못했습니다. 내용 복사를 이용하세요.");
      }
    }
  };
  $("backupCopy").onclick = async () => {
    const text = $("backupText");
    text.focus();
    text.select();
    try {
      await navigator.clipboard.writeText(text.value);
      notify("백업 내용을 복사했습니다.");
    } catch {
      document.execCommand("copy");
      notify("백업 내용을 선택했습니다. 복사해 보관하세요.");
    }
  };
  $("restore").onclick = () => $("file").click();
  $("file").onchange = async () => {
    const f = $("file").files[0];
    $("file").value = "";
    if (!f) return;
    try {
      if (f.size > 2 * 1024 * 1024) throw new Error("backup too large");
      const v = migrateState(JSON.parse(await f.text()));
      if (!validBackup(v)) throw new Error("wrong format");
      modal(
        "백업 불러오기",
        "현재 브라우저에 저장된 계획 전체를 백업 파일의 내용으로 교체합니다.",
        null,
        () => {
          const previousState = clone(state);
          state = v;
          normalizePlans();
          render();
          offerUndo("백업을 불러왔습니다.", previousState);
        },
        "불러오기",
      );
    } catch {
      notify("유효한 예솔 시간표 백업 파일이 아닙니다.");
    }
  };
  $("print").onclick = () => window.print();
  $("png").onclick = () => {
    const p = P(),
      m = compute(p),
      w = 1500,
      header = 140,
      cell = (w - 100) / 5,
      k = 1.45,
      h = header + (endView - startView) * k + 35,
      c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#203f51";
    ctx.fillRect(0, 0, w, 82);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 30px Malgun Gothic,sans-serif";
    ctx.fillText("예솔초 2027 · " + p.name, 30, 40);
    ctx.font = "17px Malgun Gothic,sans-serif";
    ctx.fillText(
      (inTerm(p) ? "학기 중" : "방학 중") +
        " | 돌봄 " +
        dur(m.totalCare) +
        " | 교육 " +
        dur(m.totalEduc) +
        " | 공백 " +
        dur(m.totalGap) +
        " | 불가 " +
        m.errors +
        "건",
      30,
      68,
    );
    ctx.font = "bold 22px Malgun Gothic,sans-serif";
    ctx.fillStyle = "#203f51";
    for (let d = 0; d < 5; d++)
      ctx.fillText(days[d] + "요일", 100 + d * cell + 12, 115);
    ctx.font = "15px Malgun Gothic,sans-serif";
    for (let t = startView; t <= endView; t += 30) {
      const y = header + (t - startView) * k;
      ctx.strokeStyle = "#dee8ea";
      ctx.beginPath();
      ctx.moveTo(90, y);
      ctx.lineTo(w, y);
      ctx.stroke();
      ctx.fillStyle = "#566d79";
      ctx.fillText(fmt(t), 20, y + 5);
    }
    const colors = {
      care: ["#d8eee1", "#19583a"],
      custom: ["#dceafd", "#214c85"],
      after: ["#fbe9b9", "#80500b"],
      external: ["#eee1fa", "#633981"],
      school: ["#e7edef", "#405a69"],
      gap: ["#fff3da", "#79571f"],
    };
    for (let d = 0; d < 5; d++) {
      for (const e of layoutEvents(m.columns[d])) {
        const [bg, fg] =
            m.bad.has(e.id) || e.invalid
              ? ["#fee1e0", "#a52c2a"]
              : colors[e.category],
          x = 100 + d * cell + (e.lane * cell) / e.lanes + 3,
          y = header + (e.start - startView) * k,
          bw = cell / e.lanes - 6,
          bh = (e.end - e.start) * k - 2;
        ctx.fillStyle = bg;
        ctx.fillRect(x, y, bw, bh);
        ctx.fillStyle = fg;
        ctx.fillRect(x, y, 4, bh);
        ctx.save();
        ctx.beginPath();
        ctx.rect(x + 8, y, bw - 12, bh);
        ctx.clip();
        ctx.font = "bold 16px Malgun Gothic,sans-serif";
        ctx.fillText(
          (m.bad.has(e.id) || e.invalid ? "불가 · " : "") + e.name,
          x + 8,
          y + 20,
        );
        ctx.font = "14px Malgun Gothic,sans-serif";
        ctx.fillText(span(e.start, e.end), x + 8, y + 40);
        ctx.restore();
      }
    }
    c.toBlob((b) => {
      if (b) download(b, "yesol-weekly-timetable.png");
    }, "image/png");
  };
  // The weekly grid is the workspace. Source tables on the right are fixed school offerings.
  const layoutEl = document.querySelector(".layout"),
    boardPanel = document.querySelector(".board-panel"),
    leftCol = document.querySelector(".leftcol"),
    catalogPanel = leftCol.querySelector("section"),
    externalPanel = leftCol.querySelectorAll("section")[1];
  layoutEl.prepend(boardPanel);
  const originalDay = $("day"),
    originalFilter = $("filter"),
    originalDayLabel = $("dayLabel");
  catalogPanel.classList.add("table-panel");
  catalogPanel.innerHTML =
    '<div class="section-title"><h2>맞춤형 시간표</h2><span class="pill custom">1반</span></div><p class="muted">과목을 왼쪽 같은 요일에 놓으면 지정 시각에 배치됩니다. 편집 모드에서 과목을 클릭해 수정하세요.</p><div class="schedule-scroll" id="customTable" style="margin-top:9px"></div><div class="section-title" style="margin-top:16px"><h2>방과후 시간표</h2><span class="pill after">1학년 수강 가능</span></div><p class="muted">A반과 B반을 구분했습니다. 3학년 이상 강좌는 표시하지 않습니다.</p><div class="schedule-scroll" id="afterTable" style="margin-top:9px"></div><div class="section-title" style="margin-top:16px"><h2>돌봄</h2><span class="pill care">17시 / 19시</span></div><button id="careDrop" class="care care-drop" draggable="true">오후돌봄 · 원하는 하교 시각에 끌어놓기</button><p class="muted" style="margin-top:5px">학교 수업 시간을 제외하고 자동 배치됩니다.</p><div id="legacy" hidden></div>';
  const dayBox = document.createElement("div");
  dayBox.className = "field";
  dayBox.innerHTML = '<label for="day">추가할 요일</label>';
  dayBox.append(originalDay);
  externalPanel.insertBefore(dayBox, externalPanel.querySelector("form"));
  const shortcuts = document.createElement("div");
  shortcuts.id = "externalShortcuts";
  shortcuts.className = "external-shortcuts";
  externalPanel.insertBefore(shortcuts, externalPanel.querySelector("form"));
  $("legacy").append(originalFilter, originalDayLabel);
  originalFilter.value = "all";
  originalDay.onchange = () => {
    day = Number(originalDay.value);
    renderCatalog();
    renderBoard(P(), compute(P()));
  };
  function sourceCard(c) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "source-card " + c.category;
    btn.draggable = true;
    btn.innerHTML =
      "<b>" + esc(c.name) + "</b><small>" + span(c.start, c.end) + "</small>";
    btn.title =
      c.name +
      " · " +
      days[c.day] +
      "요일 " +
      span(c.start, c.end) +
      " · 클릭하거나 끌어서 추가";
    btn.ondragstart = (ev) => {
      drag = { type: "catalog", c };
      ev.dataTransfer.setData("text/plain", "yesol");
      ev.dataTransfer.effectAllowed = "copy";
    };
    btn.ondragend = () => (drag = null);
    btn.onclick = () =>
      openEditor({
        category: c.category,
        day: c.day,
        course: c,
        start: c.start,
        end: c.end,
      });
    if (schoolEditMode && (c.category === "custom" || c.category === "after")) {
      btn.draggable = false;
      btn.ondragstart = null;
      btn.onclick = () => openSchoolEditor(c.category, c);
      btn.classList.add("school-edit-card");
      const edit = document.createElement("span");
      edit.className = "school-edit-label";
      edit.textContent = "편집";
      btn.append(edit);
    }
    return btn;
  }
  function makeSourceTable(container, rows) {
    const tbl = document.createElement("table");
    tbl.className = "source-table";
    tbl.innerHTML =
      "<thead><tr>" +
      days.map((d) => '<th scope="col">' + d + "요일</th>").join("") +
      "</tr></thead>";
    const tb = document.createElement("tbody");
    for (const cells of rows) {
      const tr = document.createElement("tr");
      for (const contents of cells) {
        const td = document.createElement("td"),
          div = document.createElement("div");
        div.className = "source-cell";
        if (contents.title) {
          const t = document.createElement("span");
          t.className = "source-time";
          t.textContent = contents.title;
          div.append(t);
        }
        for (const c of contents.courses) div.append(sourceCard(c));
        if (!contents.courses.length) {
          const t = document.createElement("span");
          t.className = "source-empty";
          t.textContent = "해당 없음";
          div.append(t);
        }
        td.append(div);
        tr.append(td);
      }
      tb.append(tr);
    }
    tbl.append(tb);
    container.replaceChildren(tbl);
  }
  let schoolEditMode = false,
    editingSchool = null;
  const schoolTools = document.createElement("div");
  schoolTools.className = "school-tools";
  schoolTools.innerHTML =
    '<div><b>학교 시간표 관리</b><small id="schoolStatus"></small></div><div class="school-tool-buttons"><button type="button" id="editSchool">시간표 편집</button><button type="button" id="restoreSchool">기본값 불러오기</button></div>';
  catalogPanel.prepend(schoolTools);
  const customAdd = document.createElement("button");
  customAdd.type = "button";
  customAdd.className = "school-add";
  customAdd.textContent = "+ 맞춤형 과목 추가";
  document.getElementById("customTable").before(customAdd);
  const afterAdd = document.createElement("button");
  afterAdd.type = "button";
  afterAdd.className = "school-add";
  afterAdd.textContent = "+ 방과후 과목 추가";
  document.getElementById("afterTable").before(afterAdd);
  const schoolDialog = document.createElement("dialog");
  schoolDialog.id = "schoolDialog";
  schoolDialog.innerHTML =
    '<form id="schoolForm" novalidate><h2 id="schoolDialogTitle">과목 편집</h2><p class="muted" id="schoolDialogMode"></p><div class="form-grid" style="margin-top:12px"><div class="field full"><label for="schoolName">과목명</label><input id="schoolName" maxlength="80"></div><div class="field"><label for="schoolDay">요일</label><select id="schoolDay"></select></div><div class="field" id="schoolSlotField"><label for="schoolSlot">시간대</label><select id="schoolSlot"><option value="A">A반</option><option value="B">B반</option></select></div><div class="field"><label for="schoolStart">시작</label><input id="schoolStart" type="time"></div><div class="field"><label for="schoolEnd">종료</label><input id="schoolEnd" type="time"></div><div class="field full"><label for="schoolMax">수강 대상 (1학년 포함)</label><select id="schoolMax"></select></div></div><p class="muted" style="margin-top:9px">저장한 과목은 모든 계획에 공통 적용됩니다. 이미 배치된 같은 과목도 수정된 시간과 요일로 변경됩니다.</p><p id="schoolFormError" class="danger" role="alert"></p><div class="dialog-actions"><button type="button" id="schoolDelete" class="danger">과목 삭제</button><button type="button" id="schoolCancel">취소</button><button type="submit" class="primary">저장</button></div></form>';
  document.body.append(schoolDialog);
  function openSchoolEditor(category, record) {
    const p = P(),
      d = record?.day ?? day;
    editingSchool = {
      category,
      record: record ? clone(record) : null,
      mode: p.mode,
    };
    $("schoolDialogTitle").textContent =
      (category === "custom" ? "맞춤형" : "방과후") +
      (record ? " 과목 수정" : " 과목 추가");
    $("schoolDialogMode").textContent =
      (p.mode === "term" ? "학기 중" : "방학 중") + " · 1학년 시간표";
    $("schoolName").value = record?.subject ?? record?.name ?? "";
    $("schoolDay").innerHTML = days
      .map((v, i) => '<option value="' + i + '">' + v + "요일</option>")
      .join("");
    $("schoolDay").value = d;
    $("schoolSlotField").hidden = category === "custom";
    $("schoolSlot").value = record?.slot || "A";
    const st =
      record?.start ??
      (category === "custom"
        ? inTerm(p)
          ? A(d)
          : schoolData.vacation.customStart
        : inTerm(p)
          ? A(d)
          : schoolData.vacation.aStart);
    const en =
      record?.end ??
      (category === "custom"
        ? inTerm(p)
          ? st + schoolData.term.customMinutes
          : schoolData.vacation.customEnd
        : st +
          (inTerm(p)
            ? schoolData.term.classMinutes
            : schoolData.vacation.classMinutes));
    $("schoolStart").value = fmt(st);
    $("schoolEnd").value = fmt(en);
    $("schoolMax").innerHTML = Array.from(
      { length: category === "custom" ? 2 : 6 },
      (_, i) =>
        '<option value="' +
        (i + 1) +
        '">' +
        (i === 0 ? "1학년" : "1~" + (i + 1) + "학년") +
        "</option>",
    ).join("");
    $("schoolMax").value = record?.max ?? 2;
    $("schoolDelete").hidden = !record;
    $("schoolFormError").textContent = "";
    schoolDialog.showModal();
    $("schoolName").focus();
  }
  $("schoolCancel").onclick = () => schoolDialog.close();
  $("schoolForm").onsubmit = (ev) => {
    ev.preventDefault();
    const { category, record, mode } = editingSchool,
      name = $("schoolName").value.trim(),
      d = Number($("schoolDay").value),
      st = mins($("schoolStart").value),
      en = mins($("schoolEnd").value),
      max = Number($("schoolMax").value),
      slot = $("schoolSlot").value;
    if (
      !name ||
      !Number.isInteger(st) ||
      !Number.isInteger(en) ||
      st < 0 ||
      en > 1439 ||
      st >= en
    ) {
      $("schoolFormError").textContent =
        "과목명과 시작·종료 시간을 확인하세요.";
      return;
    }
    const c = {
      id: record?.id || "school-" + uid(),
      category,
      day: d,
      name: category === "after" ? name + " " + slot + "반" : name,
      start: st,
      end: en,
      min: 1,
      max,
      ...(category === "after" ? { subject: name, slot } : {}),
    };
    const list = mutableCatalog()[mode];
    if (
      list.some(
        (x) =>
          x.id !== c.id &&
          x.category === category &&
          x.day === d &&
          x.name === c.name &&
          x.start === st &&
          x.end === en,
      )
    ) {
      $("schoolFormError").textContent =
        "동일한 과목이 이미 등록되어 있습니다.";
      return;
    }
    const i = list.findIndex((x) => x.id === c.id);
    if (i < 0) list.push(c);
    else {
      list[i] = c;
      updateScheduledCourse(mode, c);
    }
    schoolDialog.close();
    render();
    notify(record ? "학교 과목을 수정했습니다." : "학교 과목을 추가했습니다.");
  };
  $("schoolDelete").onclick = () => {
    const { record, mode } = editingSchool;
    if (!record) return;
    schoolDialog.close();
    modal(
      "학교 과목 삭제",
      record.name +
        "을(를) 오른쪽 시간표에서 삭제할까요? 이미 왼쪽에 배치된 일정은 남겨 두며 불가로 표시합니다.",
      null,
      () => {
        const previousState = clone(state);
        const list = mutableCatalog()[mode];
        state.schoolCatalog[mode] = list.filter((c) => c.id !== record.id);
        render();
        offerUndo("학교 과목을 삭제했습니다.", previousState);
      },
      "삭제",
    );
  };
  $("editSchool").onclick = () => {
    schoolEditMode = !schoolEditMode;
    renderCatalog();
  };
  $("restoreSchool").onclick = () =>
    modal(
      "학교 기본 시간표 불러오기",
      "학기와 방학의 맞춤형·방과후 시간표 수정사항을 예솔초 안내자료 기준 기본값으로 되돌립니다. 외부학원과 계획은 유지됩니다. 기존 기본 과목 일정은 원래 시간으로 복원되고, 직접 추가한 학교 과목은 불가로 표시됩니다.",
      null,
      () => {
        restoreCatalog();
        schoolEditMode = false;
        render();
        notify("학교 기본 시간표를 복원했습니다.");
      },
      "기본값 복원",
    );
  customAdd.onclick = () => openSchoolEditor("custom", null);
  afterAdd.onclick = () => openSchoolEditor("after", null);
  // Responsive controls: shared timetable state; only its presentation changes.
  const VIEW_KEY = "yesol-planner-view-v3";
  function classifyLayout(width, mode) {
    if (mode === "phone") return "phone";
    if (mode === "pc") return "pc";
    if (mode === "tablet")
      return width >= 900 ? "tablet-landscape" : "tablet-portrait";
    return width >= 1400
      ? "pc"
      : width >= 900
        ? "tablet-landscape"
        : width >= 600
          ? "tablet-portrait"
          : "phone";
  }
  let viewPrefs = {
    mode: "auto",
    day: 0,
    phoneWeek: false,
    settings: false,
    stats: false,
    tools: false,
  };
  try {
    const saved = JSON.parse(localStorage.getItem(VIEW_KEY));
    if (saved && ["auto", "pc", "tablet", "phone"].includes(saved.mode)) {
      viewPrefs = {
        ...viewPrefs,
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
  } catch {}
  function saveView() {
    try {
      localStorage.setItem(VIEW_KEY, JSON.stringify(viewPrefs));
    } catch {}
  }
  const root = document.documentElement,
    viewBar = document.createElement("section");
  viewBar.className = "view-controls no-print";
  viewBar.setAttribute("aria-label", "화면 모드 설정");
  viewBar.innerHTML =
    '<div class="view-mode-group"><label for="layoutMode">화면 모드</label><select id="layoutMode"><option value="auto">자동</option><option value="pc">PC</option><option value="tablet">태블릿</option><option value="phone">휴대폰</option></select><span id="layoutStatus" class="view-status" role="status"></span></div><div class="phone-controls"><button type="button" id="settingsToggle" aria-controls="planToolbar">계획 설정</button><button type="button" id="statsToggle" aria-controls="metrics">통계 보기</button><button type="button" id="toolsToggle" aria-controls="exportTools">내보내기</button></div><p class="phone-plan-summary" id="phonePlanSummary"></p>';
  const toolbar = document.querySelector(".toolbar");
  toolbar.id = "planToolbar";
  toolbar.before(viewBar);
  document.querySelector(".top-actions").id = "exportTools";
  const mobileNav = document.createElement("section");
  mobileNav.className = "mobile-navigation no-print";
  mobileNav.setAttribute("aria-label", "휴대폰 요일별 시간표");
  mobileNav.innerHTML =
    '<div class="mobile-day-nav" id="mobileDays"></div><div class="mobile-view-actions"><div class="view-segment" role="group" aria-label="시간표 보기"><button type="button" id="dayView">요일별</button><button type="button" id="weekView">주간 전체</button></div><button type="button" id="morningView" title="시간표 상단으로 이동">오전 ↑</button><button type="button" id="afternoonView" title="방과후 시간으로 이동">오후 ↓</button><button type="button" id="courseJump">과목 선택 ↓</button></div><p id="mobileViewNote" class="muted"></p>';
  const boardTop = boardPanel.querySelector(".board-top");
  boardTop.append(mobileNav);
  const phoneSourceHeading = document.createElement("p");
  phoneSourceHeading.className = "phone-source-heading muted";
  catalogPanel.prepend(phoneSourceHeading);
  $("mobileDays").innerHTML = days
    .map(
      (d, i) =>
        '<button type="button" data-mobile-day="' +
        i +
        '" aria-pressed="false">' +
        d +
        "</button>",
    )
    .join("");
  function applyDayClasses() {
    const chosen = String(day);
    for (const head of $("board").querySelectorAll(".head")) {
      const b = head.querySelector("[data-day]");
      if (b) {
        head.dataset.uiDay = b.dataset.day;
        head.classList.toggle("selected-day", b.dataset.day === chosen);
      }
    }
    for (const col of $("board").querySelectorAll(".day-col")) {
      col.dataset.uiDay = col.dataset.dayCol;
      col.classList.toggle("selected-day", col.dataset.dayCol === chosen);
    }
    for (const table of catalogPanel.querySelectorAll(".source-table")) {
      for (const tr of table.rows) {
        [...tr.cells].forEach((cell, i) => {
          cell.dataset.uiDay = String(i);
          cell.classList.toggle("selected-day", String(i) === chosen);
        });
      }
    }
    for (const b of $("mobileDays").querySelectorAll("button")) {
      const active = b.dataset.mobileDay === chosen;
      b.setAttribute("aria-pressed", String(active));
      b.classList.toggle("active", active);
    }
    phoneSourceHeading.textContent =
      days[day] + "요일 수강 가능 과목 · 과목을 터치하여 시간표에 추가";
    if (viewPrefs.day !== day) {
      viewPrefs.day = day;
      saveView();
    }
  }
  function setMobileDay(i) {
    day = i;
    originalDay.value = i;
    render();
    applyDayClasses();
  }
  $("mobileDays")
    .querySelectorAll("button")
    .forEach(
      (b) => (b.onclick = () => setMobileDay(Number(b.dataset.mobileDay))),
    );
  const modeNames = {
    pc: "PC",
    "tablet-landscape": "태블릿 가로",
    "tablet-portrait": "태블릿 세로",
    phone: "휴대폰",
  };
  function scrollBoardTo(t) {
    const rail = boardPanel.querySelector(".board-scroll");
    if (rail) rail.scrollTop = Math.max(0, (t - startView) * scale);
  }
  function applyLayout({ jump = false } = {}) {
    const previous = root.dataset.layout,
      next = classifyLayout(window.innerWidth, viewPrefs.mode);
    root.dataset.layout = next;
    root.dataset.viewMode = viewPrefs.mode;
    root.dataset.phoneWeek = String(viewPrefs.phoneWeek);
    root.dataset.phoneSettings = String(viewPrefs.settings);
    root.dataset.phoneStats = String(viewPrefs.stats);
    root.dataset.phoneTools = String(viewPrefs.tools);
    $("layoutMode").value = viewPrefs.mode;
    $("layoutStatus").textContent =
      (viewPrefs.mode === "auto" ? "자동 적용 · " : "선택 적용 · ") +
      modeNames[next];
    $("settingsToggle").textContent = viewPrefs.settings
      ? "계획 설정 닫기"
      : "계획 설정";
    $("statsToggle").textContent = viewPrefs.stats ? "통계 닫기" : "통계 보기";
    $("toolsToggle").textContent = viewPrefs.tools
      ? "내보내기 닫기"
      : "내보내기";
    for (const [id, open] of [
      ["settingsToggle", viewPrefs.settings],
      ["statsToggle", viewPrefs.stats],
      ["toolsToggle", viewPrefs.tools],
    ])
      $(id).setAttribute("aria-expanded", String(open));
    $("dayView").setAttribute("aria-pressed", String(!viewPrefs.phoneWeek));
    $("weekView").setAttribute("aria-pressed", String(viewPrefs.phoneWeek));
    $("dayView").classList.toggle("active", !viewPrefs.phoneWeek);
    $("weekView").classList.toggle("active", viewPrefs.phoneWeek);
    $("mobileViewNote").textContent = viewPrefs.phoneWeek
      ? "주간 전체를 좌우로 스크롤하세요. 과목표는 선택 요일만 표시됩니다."
      : "선택 요일을 크게 표시합니다. 오전·오후 버튼으로 시간대를 이동하세요.";
    const result = compute(P());
    $("phonePlanSummary").textContent =
      P().name +
      " · " +
      (inTerm(P()) ? "학기 중" : "방학 중") +
      " · " +
      result.errors +
      "건 불가 / " +
      result.warnings +
      "건 주의";
    applyDayClasses();
    if (next === "phone" && (previous !== "phone" || jump)) {
      scrollBoardTo(inTerm(P()) ? 720 : 540);
    }
  }
  $("layoutMode").onchange = () => {
    viewPrefs.mode = $("layoutMode").value;
    saveView();
    applyLayout({ jump: true });
  };
  for (const [id, key] of [
    ["settingsToggle", "settings"],
    ["statsToggle", "stats"],
    ["toolsToggle", "tools"],
  ])
    $(id).onclick = () => {
      viewPrefs[key] = !viewPrefs[key];
      saveView();
      applyLayout();
      if (key === "tools" && viewPrefs.tools)
        document
          .querySelector(".top-actions")
          .scrollIntoView({ behavior: "smooth", block: "nearest" });
    };
  $("dayView").onclick = () => {
    viewPrefs.phoneWeek = false;
    saveView();
    applyLayout();
  };
  $("weekView").onclick = () => {
    viewPrefs.phoneWeek = true;
    saveView();
    applyLayout();
  };
  $("morningView").onclick = () => scrollBoardTo(inTerm(P()) ? 510 : 540);
  $("afternoonView").onclick = () => scrollBoardTo(inTerm(P()) ? 780 : 720);
  $("courseJump").onclick = () =>
    catalogPanel.scrollIntoView({ behavior: "smooth", block: "start" });
  let nextLayoutFrame = 0;
  window.addEventListener("resize", () => {
    if (nextLayoutFrame) cancelAnimationFrame(nextLayoutFrame);
    nextLayoutFrame = requestAnimationFrame(() => {
      applyLayout();
      nextLayoutFrame = 0;
    });
  });
  day = viewPrefs.day;
  originalDay.value = day;
  render();
  if (recoveredRawState) {
    notify("기존 저장 데이터를 읽지 못해 복구용으로 따로 보관했습니다.");
  }

  if (location.protocol === "https:" && "serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch((error) => {
      console.warn("오프라인 캐시를 등록하지 못했습니다.", error);
    });
  }
  const sourceLabel = document.createElement("span");
  sourceLabel.className = "muted";
  sourceLabel.textContent = dataSource;
  document.querySelector(".toolbar").append(sourceLabel);
})().catch((error) => {
  console.error(error);
  const p = document.createElement("p");
  p.setAttribute("role", "alert");
  p.textContent =
    "시간표를 불러오지 못했습니다. 기존 저장 데이터는 삭제하지 않았으니 새로고침해 주세요.";
  document.querySelector("main").prepend(p);
});
