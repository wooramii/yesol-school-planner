(function (root) {
  "use strict";
  root.YesolUI = root.YesolUI || {};
  root.YesolUI.render = function createRender(ctx) {
    function render() {
      const p = ctx.P(),
        m = ctx.compute(p);
      ctx.day = Number(ctx.$("day").value ?? ctx.day);
      for (const [id, val] of Object.entries({
        mode: p.mode,
        careMode: p.care,
        dad: ctx.fmt(p.dad),
        mom: ctx.fmt(p.mom),
        dadWork: (p.dadWork ?? p.work) / 60,
        dadCommute: p.dadCommute ?? p.commute,
        momWork: (p.momWork ?? p.work) / 60,
        momCommute: p.momCommute ?? p.commute,
      }))
        ctx.$(id).value = val;
      for (const k of ["selfOK", "rideOK", "earlyOK"]) ctx.$(k).checked = p[k];
      ctx.$("scenario").innerHTML = ctx.state.plans
        .map(
          (x) =>
            '<option value="' +
            ctx.esc(x.id) +
            '" ' +
            (p.id === x.id ? "selected" : "") +
            ">" +
            ctx.esc(x.name) +
            "</option>",
        )
        .join("");
      ctx.$("remove-plan").disabled = ctx.state.plans.length === 1;
      ctx.$("metrics").innerHTML = [
        [
          "주간 돌봄",
          ctx.dur(m.totalCare),
          "월 4주 환산 " + ctx.dur(m.totalCare * 4),
        ],
        ["주간 교육", ctx.dur(m.totalEduc), "학교 방과후·맞춤형·외부학원"],
        ["주간 돌봄 공백", ctx.dur(m.totalGap), "10분 초과 미보호 구간"],
        [
          "가정 여유시간",
          ctx.dur(m.totalFree),
          "부모 도착 후~21시 (식사 포함)",
        ],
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
      ctx.$("releases").innerHTML = ctx.days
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
            ctx.fmt(ctx.release(p)[i]) +
            '" ' +
            (!p.care ? "disabled" : "") +
            ">",
        )
        .join("");
      ctx.$("parentInfo").innerHTML =
        "아빠 " +
        ctx.span(p.dad, p.dad + (p.dadWork ?? p.work)) +
        " → " +
        ctx.fmt(p.dad + (p.dadWork ?? p.work) + (p.dadCommute ?? p.commute)) +
        " 도착<br>엄마 " +
        ctx.span(p.mom, p.mom + (p.momWork ?? p.work)) +
        " → " +
        ctx.fmt(p.mom + (p.momWork ?? p.work) + (p.momCommute ?? p.commute)) +
        " 도착<br>등교 후 회사 도착 예상 " +
        ctx.fmt(
          (ctx.inTerm(p)
            ? ctx.schoolData.term.schoolStart
            : ctx.schoolData.vacation.careStart) + p.commute,
        );
      ctx.$("issueCount").className =
        "pill " + (m.errors ? "error" : m.warnings ? "warning" : "care");
      ctx.$("issueCount").textContent = m.errors
        ? "불가 " + m.errors
        : m.warnings
          ? "주의 " + m.warnings
          : "충돌 없음";
      ctx.$("issues").innerHTML = m.issues.length
        ? m.issues
            .map(
              (x) =>
                '<div class="issue ' +
                (x.level === "err" ? "err" : "") +
                '"><b>' +
                (x.level === "err" ? "불가" : "주의") +
                " · " +
                (x.day === null ? "전체" : ctx.days[x.day] + "요일") +
                "</b><br>" +
                ctx.esc(x.msg) +
                "</div>",
            )
            .join("")
        : '<div class="fine">시간 충돌이 없습니다.</div>';
      ctx.renderCatalog();
      ctx.renderProfile();
      renderBoard(p, m);
      renderCompare();
      ctx.save();
      ctx.applyLayout();
    }
    function renderBoard(p, m) {
      const board = ctx.$("board");
      const all = m.columns.flat();
      ctx.startView = Math.min(
        510,
        ...all.map((x) => Math.floor(x.start / 30) * 30),
      );
      ctx.endView = Math.max(
        1140,
        Math.min(
          1440,
          Math.ceil(Math.max(m.left, ...all.map((x) => x.end)) / 30) * 30,
        ),
      );
      ctx.scale = 1;
      const h = (ctx.endView - ctx.startView) * ctx.scale;
      board.style.setProperty("--row", ctx.scale + "px");
      board.innerHTML =
        '<div class="head"><span class="muted">시간</span></div>' +
        ctx.days
          .map(
            (d, i) =>
              '<div class="head ' +
              (ctx.day === i ? "selected" : "") +
              '"><button type="button" data-day="' +
              i +
              '"><b>' +
              d +
              '요일</b></button><div class="muted">' +
              (ctx.inTerm(p) ? "하교 " + ctx.fmt(ctx.schoolEnd(i)) : "방학") +
              "</div></div>",
          )
          .join("") +
        '<div class="time-rail" style="height:' +
        h +
        'px">' +
        Array.from(
          { length: Math.floor((ctx.endView - ctx.startView) / 30) + 1 },
          (_, i) =>
            '<span class="tick" style="top:' +
            i * 30 * ctx.scale +
            'px">' +
            ctx.fmt(ctx.startView + i * 30) +
            "</span>",
        ).join("") +
        "</div>";
      board.querySelectorAll("[data-day]").forEach(
        (el) =>
          (el.onclick = () => {
            ctx.day = Number(el.dataset.day);
            ctx.$("day").value = ctx.day;
            ctx.renderCatalog();
            ctx.renderProfile();
            renderBoard(p, m);
          }),
      );
      for (let d = 0; d < 5; d++) {
        const col = document.createElement("div");
        col.className = "day-col";
        col.style.height = h + "px";
        col.dataset.dayCol = d;
        for (
          let t = Math.ceil(ctx.startView / 60) * 60;
          t < ctx.endView;
          t += 60
        ) {
          const line = document.createElement("div");
          line.className = "hour-line";
          line.style.top = (t - ctx.startView) * ctx.scale + "px";
          col.append(line);
        }
        const events = ctx.layoutEvents(m.columns[d]);
        for (const e of events) {
          const block = document.createElement("button");
          block.type = "button";
          const invalid = m.bad.has(e.id) || e.invalid;
          block.className = "event " + e.category + (invalid ? " error" : "");
          block.style.top = (e.start - ctx.startView) * ctx.scale + "px";
          block.style.height =
            Math.max(9, (e.end - e.start) * ctx.scale - 1) + "px";
          block.style.left = "calc(" + (e.lane / e.lanes) * 100 + "% + 2px)";
          block.style.width = "calc(" + 100 / e.lanes + "% - 4px)";
          block.title =
            e.name +
            " " +
            ctx.span(e.start, e.end) +
            (invalid ? " · 불가" : "");
          block.innerHTML =
            '<span class="name">' +
            (invalid ? "⚠ 불가 · " : "") +
            ctx.esc(e.name) +
            '</span><span class="when">' +
            ctx.span(e.start, e.end) +
            "</span>";
          if (["school", "gap", "exception"].includes(e.category)) {
            block.tabIndex = -1;
            block.disabled = true;
          } else {
            block.draggable = e.category !== "care";
            block.onclick = (ev) => {
              ev.stopPropagation();
              ctx.openEditor(
                e.category === "care"
                  ? {
                      category: "care",
                      day: d,
                      start: ctx.careStart(p, d),
                      end: ctx.release(p)[d],
                    }
                  : { ...e, existing: true },
              );
            };
            if (block.draggable) {
              block.ondragstart = (ev) => {
                ctx.drag = { type: "event", c: e };
                ev.dataTransfer.setData("text/plain", "yesol");
                ev.dataTransfer.effectAllowed = "move";
                ev.stopPropagation();
              };
              block.ondragend = () => (ctx.drag = null);
            }
          }
          col.append(block);
        }
        if (m.left >= ctx.startView && m.left < ctx.endView) {
          const line = document.createElement("div");
          line.className = "arrival";
          line.style.top = (m.left - ctx.startView) * ctx.scale + "px";
          line.innerHTML = "<span>부모 " + ctx.fmt(m.left) + "</span>";
          col.append(line);
        }
        const at = (ev) =>
          Math.min(
            1430,
            Math.max(
              0,
              ctx.startView +
                Math.round(
                  (ev.clientY - col.getBoundingClientRect().top) /
                    ctx.scale /
                    10,
                ) *
                  10,
            ),
          );
        col.addEventListener("click", (ev) => {
          ctx.day = d;
          ctx.$("day").value = d;
          ctx.openEditor({
            day: d,
            category: "external",
            start: at(ev),
            end: Math.min(1440, at(ev) + 60),
          });
        });
        col.addEventListener("dragover", (ev) => {
          if (!ctx.drag) return;
          ev.preventDefault();
          ev.dataTransfer.dropEffect =
            ctx.drag.type === "event" ? "move" : "copy";
          col.classList.add("drop-active");
        });
        col.addEventListener("dragleave", (ev) => {
          if (!col.contains(ev.relatedTarget))
            col.classList.remove("drop-active");
        });
        col.addEventListener("drop", (ev) => {
          ev.preventDefault();
          col.classList.remove("drop-active");
          if (!ctx.drag) return;
          const data = ctx.drag;
          ctx.drag = null;
          ctx.day = d;
          ctx.$("day").value = d;
          const event = data.c,
            t = at(ev);
          if (event.category === "care") {
            p.care = p.care || 1140;
            ctx.release(p)[d] = t;
            render();
            ctx.notify("돌봄 하교시간을 설정했습니다.");
            return;
          }
          let newEvent =
            data.type === "catalog" ? ctx.selected(event) : ctx.clone(event);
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
            const course = ctx.schoolCourse(
              p,
              d,
              newEvent.key,
              newEvent.category,
            );
            if (course) {
              newEvent = { ...selected(course), id: newEvent.id };
            }
          }
          if (data.type === "event") {
            const i = ctx.termEvents(p).findIndex((e) => e.id === event.id);
            if (i >= 0) ctx.termEvents(p)[i] = newEvent;
          } else ctx.termEvents(p).push(newEvent);
          render();
          ctx.notify("시간표에 반영했습니다.");
        });
        board.append(col);
      }
      ctx.applyDayClasses();
    }
    function renderCompare() {
      const p = ctx.P();
      ctx.$("comparison").innerHTML =
        "<table><thead><tr><th>계획</th><th>기간</th><th>돌봄/주</th><th>교육/주</th><th>공백/주</th><th>가정 여유/주</th><th>불가</th><th></th></tr></thead><tbody>" +
        ctx.state.plans
          .map((x) => {
            const m = ctx.compute(x);
            return (
              '<tr class="' +
              (p.id === x.id ? "active" : "") +
              '"><td><b>' +
              ctx.esc(x.name) +
              "</b></td><td>" +
              (x.mode === "term" ? "학기" : "방학") +
              "</td><td>" +
              ctx.dur(m.totalCare) +
              "</td><td>" +
              ctx.dur(m.totalEduc) +
              "</td><td>" +
              ctx.dur(m.totalGap) +
              "</td><td>" +
              ctx.dur(m.totalFree) +
              '</td><td><span class="pill ' +
              (m.errors ? "error" : "care") +
              '">' +
              m.errors +
              '</span></td><td><button data-switch="' +
              ctx.esc(x.id) +
              '">열기</button></td></tr>'
            );
          })
          .join("") +
        "</tbody></table>";
      ctx
        .$("comparison")
        .querySelectorAll("[data-switch]")
        .forEach(
          (b) =>
            (b.onclick = () => {
              ctx.state.active = b.dataset.switch;
              render();
            }),
        );
    }

    return { render, renderBoard, renderCompare };
  };
})(window);
