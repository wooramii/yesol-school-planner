(function (root) {
  "use strict";
  root.YesolUI = root.YesolUI || {};
  root.YesolUI.catalog = function createCatalog(ctx) {
    function renderCatalog() {
      const p = ctx.P();
      ctx.day = Number(ctx.$("day").value);
      ctx.$("customGroupLabel").textContent = p.group + "반";
      ctx.$("afterGradeLabel").textContent = p.grade + "학년 수강 가능";
      ctx.$("schoolStatus").textContent =
        (ctx.state.schoolCatalog
          ? "사용자 편집 시간표"
          : "예솔초 기본 시간표") +
        " · " +
        (ctx.inTerm(p) ? "학기 중" : "방학 중");
      ctx.$("editSchool").textContent = ctx.schoolEditMode
        ? "편집 완료"
        : "시간표 편집";
      ctx.$("editSchool").classList.toggle("primary", ctx.schoolEditMode);
      ctx.$("customAdd").hidden = !ctx.schoolEditMode;
      ctx.$("afterAdd").hidden = !ctx.schoolEditMode;
      ctx.catalogPanel.classList.toggle(
        "school-edit-active",
        ctx.schoolEditMode,
      );
      const eligible = (c) => c.min <= p.grade && c.max >= p.grade;
      const sorted = (xs) =>
        xs
          .slice()
          .sort(
            (a, b) => a.start - b.start || a.name.localeCompare(b.name, "ko"),
          );
      makeSourceTable(ctx.$("customTable"), [
        ctx.days.map((_, d) => ({
          title: "",
          courses: sorted(ctx.getCustomCourses(p, d).filter(eligible)),
        })),
      ]);
      makeSourceTable(
        ctx.$("afterTable"),
        ["A", "B"].map((slot) =>
          ctx.days.map((_, d) => ({
            title: slot + "반",
            courses: sorted(
              ctx
                .getCourses(p, d)
                .filter((c) => c.slot === slot && eligible(c)),
            ),
          })),
        ),
      );
      ctx
        .$("externalShortcuts")
        .replaceChildren(
          ...p.externalCatalog.map((e, i) =>
            sourceCard({
              ...e,
              id: "extcat-" + i,
              category: "external",
              day: ctx.day,
            }),
          ),
        );
      const c = {
        category: "care",
        name: "오후돌봄",
        id: "care",
        day: ctx.day,
        start: ctx.careStart(p, ctx.day),
        end: ctx.release(p)[ctx.day],
      };
      ctx.$("careDrop").ondragstart = (e) => {
        ctx.drag = { type: "catalog", c };
        e.dataTransfer.setData("text/plain", "yesol");
        e.dataTransfer.effectAllowed = "copy";
      };
      ctx.$("careDrop").ondragend = () => (ctx.drag = null);
      ctx.$("careDrop").onclick = () =>
        ctx.openEditor({
          category: "care",
          day: ctx.day,
          start: c.start,
          end: c.end,
        });
      ctx.applyDayClasses();
    }
    function sourceCard(c) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "source-card " + c.category;
      btn.draggable = true;
      btn.innerHTML =
        "<b>" +
        ctx.esc(c.name) +
        "</b><small>" +
        ctx.span(c.start, c.end) +
        "</small>";
      btn.title =
        c.name +
        " · " +
        ctx.days[c.day] +
        "요일 " +
        ctx.span(c.start, c.end) +
        " · 클릭하거나 끌어서 추가";
      btn.ondragstart = (ev) => {
        ctx.drag = { type: "catalog", c };
        ev.dataTransfer.setData("text/plain", "yesol");
        ev.dataTransfer.effectAllowed = "copy";
      };
      btn.ondragend = () => (ctx.drag = null);
      btn.onclick = () =>
        ctx.openEditor({
          category: c.category,
          day: c.day,
          course: c,
          start: c.start,
          end: c.end,
        });
      if (
        ctx.schoolEditMode &&
        (c.category === "custom" || c.category === "after")
      ) {
        btn.draggable = false;
        btn.ondragstart = null;
        btn.onclick = () => ctx.openSchoolEditor(c.category, c);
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
        ctx.days.map((d) => '<th scope="col">' + d + "요일</th>").join("") +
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

    function initCatalog() {
      ctx.$("day").onchange = () => {
        ctx.day = Number(ctx.$("day").value);
        renderCatalog();
        ctx.renderBoard(ctx.P(), ctx.compute(ctx.P()));
      };
    }

    return { renderCatalog, sourceCard, makeSourceTable, initCatalog };
  };
})(window);
