(function (root) {
  "use strict";
  root.YesolUI = root.YesolUI || {};
  root.YesolUI.editor = function createEditor(ctx) {
    function openEditor(opts) {
      ctx.editing = opts;
      const p = ctx.P(),
        cat = opts.category || "external";
      ctx.$("editorTitle").textContent = opts.existing
        ? "일정 수정"
        : "일정 추가";
      ctx.$("editCategory").value = cat;
      ctx.$("editDay").innerHTML = ctx.days
        .map((d, i) => '<option value="' + i + '">' + d + "요일</option>")
        .join("");
      ctx.$("editDay").value = opts.day ?? ctx.day;
      ctx.$("editName").value = opts.name || opts.course?.name || "";
      ctx.$("editStart").value = ctx.fmt(opts.start ?? 1020);
      ctx.$("editEnd").value = ctx.fmt(opts.end ?? 1080);
      ctx.$("editLead").value = opts.lead ?? opts.course?.lead ?? 15;
      ctx.$("editRide").value = opts.ride ?? opts.course?.ride ?? "academy";
      ctx.$("deleteEvent").hidden = !opts.existing && cat !== "care";
      ctx.$("editError").textContent = "";
      refreshEditor(opts.key || opts.course?.id);
      ctx.$("editor").showModal();
    }
    function refreshEditor(key) {
      const p = ctx.P(),
        cat = ctx.$("editCategory").value,
        d = Number(ctx.$("editDay").value);
      ctx.$("courseField").hidden = !(cat === "after" || cat === "custom");
      ctx.$("nameField").hidden = cat !== "external";
      ctx.$("leadField").hidden = cat !== "external";
      ctx.$("rideField").hidden = cat !== "external";
      ctx.$("editStart").disabled = cat !== "external";
      ctx.$("editEnd").disabled = !(cat === "external" || cat === "care");
      if (cat === "care") {
        ctx.$("editStart").value = ctx.fmt(ctx.careStart(p, d));
        ctx.$("editEnd").value = ctx.fmt(ctx.release(p)[d]);
        ctx.$("editHint").textContent =
          "돌봄은 기존 수업 시간을 제외하여 자동 배치합니다.";
        return;
      }
      if (cat === "external") {
        ctx.$("editHint").textContent =
          "학원 차량은 탑승시각, 직접 이동은 예상 이동시간을 입력하세요.";
        return;
      }
      const cs =
        cat === "after" ? ctx.getCourses(p, d) : ctx.getCustomCourses(p, d);
      ctx.$("editCourse").innerHTML = cs
        .map(
          (c) =>
            '<option value="' +
            ctx.esc(c.id) +
            '">' +
            ctx.esc(c.name) +
            " · " +
            ctx.span(c.start, c.end) +
            (p.grade < c.min || p.grade > c.max ? " · 학년 불가" : "") +
            "</option>",
        )
        .join("");
      if (cs.some((c) => c.id === key)) ctx.$("editCourse").value = key;
      const c = cs.find((c) => c.id === ctx.$("editCourse").value);
      if (!c) {
        ctx.$("editStart").value = "";
        ctx.$("editEnd").value = "";
        ctx.$("editHint").textContent =
          "선택한 요일에 수강 가능한 과목이 없습니다. 오른쪽 시간표에서 과목을 추가하세요.";
        return;
      }
      ctx.$("editStart").value = ctx.fmt(c.start);
      ctx.$("editEnd").value = ctx.fmt(c.end);
      ctx.$("editHint").textContent =
        "학교 지정 시간 전체를 사용합니다. 불가 과목도 시뮬레이션할 수 있습니다.";
    }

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

    function initEditor() {
      ctx.$("editCategory").onchange = () => refreshEditor();
      ctx.$("editDay").onchange = () => refreshEditor();
      ctx.$("editCourse").onchange = () =>
        refreshEditor(ctx.$("editCourse").value);
      ctx.$("cancelEdit").onclick = () => ctx.$("editor").close();
      ctx.$("editorForm").onsubmit = (ev) => {
        ev.preventDefault();
        const p = ctx.P(),
          cat = ctx.$("editCategory").value,
          d = Number(ctx.$("editDay").value),
          s = ctx.mins(ctx.$("editStart").value),
          e = ctx.mins(ctx.$("editEnd").value);
        if (!Number.isFinite(s) || !Number.isFinite(e) || s >= e || e > 1440) {
          ctx.$("editError").textContent = "시작과 종료 시각을 확인하세요.";
          return;
        }
        if (cat === "care") {
          p.care = p.care || 1140;
          ctx.release(p)[d] = e;
          if (ctx.editing.existing) {
            p.schedules[p.mode].events = ctx
              .termEvents(p)
              .filter((x) => x.id !== ctx.editing.id);
          }
        } else {
          let v;
          if (cat === "external") {
            const name = ctx.$("editName").value.trim(),
              lead = Number(ctx.$("editLead").value);
            if (!name || !Number.isFinite(lead) || lead < 0 || lead > 180) {
              ctx.$("editError").textContent =
                "이름과 이동시간(0~180분)을 확인하세요.";
              return;
            }
            v = ctx.ext(
              name,
              d,
              s,
              e,
              Math.round(lead),
              ctx.$("editRide").value,
            );
            remember(p, v);
          } else {
            const c = ctx.schoolCourse(p, d, ctx.$("editCourse").value, cat);
            if (!c) {
              ctx.$("editError").textContent =
                "수강 가능한 학교 과목을 선택하세요.";
              return;
            }
            v = ctx.selected(c);
          }
          if (ctx.editing.existing) {
            v.id = ctx.editing.id;
            const i = ctx
              .termEvents(p)
              .findIndex((x) => x.id === ctx.editing.id);
            if (i >= 0) ctx.termEvents(p)[i] = v;
            else ctx.termEvents(p).push(v);
          } else ctx.termEvents(p).push(v);
        }
        ctx.day = d;
        ctx.$("day").value = ctx.day;
        ctx.$("editor").close();
        ctx.render();
      };
      ctx.$("deleteEvent").onclick = () => {
        const previousState = ctx.clone(ctx.state);
        const p = ctx.P();
        if (ctx.editing.category === "care") {
          p.care = 0;
        } else
          p.schedules[p.mode].events = ctx
            .termEvents(p)
            .filter((e) => e.id !== ctx.editing.id);
        ctx.$("editor").close();
        ctx.render();
        ctx.offerUndo("일정을 삭제했습니다.", previousState);
      };
      ctx.$("addExternal").onsubmit = (ev) => {
        ev.preventDefault();
        const name = ctx.$("exName").value.trim(),
          s = ctx.mins(ctx.$("exStart").value),
          e = ctx.mins(ctx.$("exEnd").value),
          lead = Number(ctx.$("exLead").value);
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
          ctx.$("exError").textContent =
            "이름, 시간 및 이동시간(0~180분)을 확인하세요.";
          return;
        }
        const p = ctx.P(),
          v = ctx.ext(
            name,
            ctx.day,
            s,
            e,
            Math.round(lead),
            ctx.$("exRide").value,
          );
        remember(p, v);
        ctx.termEvents(p).push(v);
        ctx.$("exName").value = "";
        ctx.$("exError").textContent = "";
        ctx.render();
        ctx.notify(ctx.days[ctx.day] + "요일에 추가했습니다.");
      };
    }

    return { openEditor, refreshEditor, remember, initEditor };
  };
})(window);
