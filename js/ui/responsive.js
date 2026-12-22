(function (root) {
  "use strict";
  root.YesolUI = root.YesolUI || {};
  root.YesolUI.responsive = function createResponsive(ctx) {
    function saveView() {
      try {
        localStorage.setItem(ctx.VIEW_KEY, JSON.stringify(ctx.viewPrefs));
      } catch {}
    }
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
    function applyDayClasses() {
      const chosen = String(ctx.day);
      for (const head of ctx.$("board").querySelectorAll(".head")) {
        const b = head.querySelector("[data-day]");
        if (b) {
          head.dataset.uiDay = b.dataset.day;
          head.classList.toggle(
            "selected-day",
            b.dataset.day === chosen,
          );
        }
      }
      for (const col of ctx.$("board").querySelectorAll(".day-col")) {
        col.dataset.uiDay = col.dataset.dayCol;
        col.classList.toggle(
          "selected-day",
          col.dataset.dayCol === chosen,
        );
      }
      for (const table of ctx.catalogPanel.querySelectorAll(".source-table")) {
        for (const tr of table.rows) {
          [...tr.cells].forEach((cell, i) => {
            cell.dataset.uiDay = String(i);
            cell.classList.toggle("selected-day", String(i) === chosen);
          });
        }
      }
      for (const b of ctx.$("mobileDays").querySelectorAll("button")) {
        const active = b.dataset.mobileDay === chosen;
        b.setAttribute("aria-pressed", String(active));
        b.classList.toggle("active", active);
      }
      ctx.phoneSourceHeading.textContent =
        ctx.days[ctx.day] +
        "요일 수강 가능 과목 · 과목을 터치하여 시간표에 추가";
      if (ctx.viewPrefs.day !== ctx.day) {
        ctx.viewPrefs.day = ctx.day;
        saveView();
      }
    }
    function setMobileDay(i) {
      ctx.day = i;
      ctx.$("day").value = i;
      ctx.render();
      applyDayClasses();
    }
    const modeNames = {
      pc: "PC",
      "tablet-landscape": "태블릿 가로",
      "tablet-portrait": "태블릿 세로",
      phone: "휴대폰",
    };
    function scrollBoardTo(t) {
      const rail = ctx.boardPanel.querySelector(".board-scroll");
      if (rail) rail.scrollTop = Math.max(0, (t - ctx.startView) * ctx.scale);
    }
    function applyLayout({ jump = false } = {}) {
      const previous = ctx.root.dataset.layout,
        next = classifyLayout(window.innerWidth, ctx.viewPrefs.mode);
      ctx.root.dataset.layout = next;
      ctx.root.dataset.viewMode = ctx.viewPrefs.mode;
      ctx.root.dataset.phoneWeek = String(ctx.viewPrefs.phoneWeek);
      ctx.root.dataset.phoneSettings = String(ctx.viewPrefs.settings);
      ctx.root.dataset.phoneStats = String(ctx.viewPrefs.stats);
      ctx.root.dataset.phoneTools = String(ctx.viewPrefs.tools);
      ctx.$("layoutMode").value = ctx.viewPrefs.mode;
      ctx.$("layoutStatus").textContent =
        (ctx.viewPrefs.mode === "auto" ? "자동 적용 · " : "선택 적용 · ") +
        modeNames[next];
      ctx.$("settingsToggle").textContent = ctx.viewPrefs.settings
        ? "계획 설정 닫기"
        : "계획 설정";
      ctx.$("statsToggle").textContent = ctx.viewPrefs.stats
        ? "통계 닫기"
        : "통계 보기";
      ctx.$("toolsToggle").textContent = ctx.viewPrefs.tools
        ? "내보내기 닫기"
        : "내보내기";
      for (const [id, open] of [
        ["settingsToggle", ctx.viewPrefs.settings],
        ["statsToggle", ctx.viewPrefs.stats],
        ["toolsToggle", ctx.viewPrefs.tools],
      ])
        ctx.$(id).setAttribute("aria-expanded", String(open));
      ctx
        .$("dayView")
        .setAttribute("aria-pressed", String(!ctx.viewPrefs.phoneWeek));
      ctx
        .$("weekView")
        .setAttribute("aria-pressed", String(ctx.viewPrefs.phoneWeek));
      ctx.$("dayView").classList.toggle("active", !ctx.viewPrefs.phoneWeek);
      ctx.$("weekView").classList.toggle("active", ctx.viewPrefs.phoneWeek);
      ctx.$("mobileViewNote").textContent = ctx.viewPrefs.phoneWeek
        ? "주간 전체를 좌우로 스크롤하세요. 과목표는 선택 요일만 표시됩니다."
        : "선택 요일을 크게 표시합니다. 오전·오후 버튼으로 시간대를 이동하세요.";
      const result = ctx.compute(ctx.P());
      ctx.$("phonePlanSummary").textContent =
        ctx.P().name +
        " · " +
        (ctx.inTerm(ctx.P()) ? "학기 중" : "방학 중") +
        " · " +
        result.errors +
        "건 불가 / " +
        result.warnings +
        "건 주의";
      applyDayClasses();
      if (next === "phone" && (previous !== "phone" || jump)) {
        scrollBoardTo(ctx.inTerm(ctx.P()) ? 720 : 540);
      }
    }
    function initResponsive() {
      ctx.$("mobileDays").innerHTML = ctx.days
        .map(
          (d, i) =>
            '<button type="button" data-mobile-day="' +
            i +
            '" aria-pressed="false">' +
            d +
            "</button>",
        )
        .join("");
      ctx
        .$("mobileDays")
        .querySelectorAll("button")
        .forEach(
          (b) => (b.onclick = () => setMobileDay(Number(b.dataset.mobileDay))),
        );
      ctx.$("layoutMode").onchange = () => {
        ctx.viewPrefs.mode = ctx.$("layoutMode").value;
        saveView();
        applyLayout({ jump: true });
      };
      for (const [id, key] of [
        ["settingsToggle", "settings"],
        ["statsToggle", "stats"],
        ["toolsToggle", "tools"],
      ])
        ctx.$(id).onclick = () => {
          ctx.viewPrefs[key] = !ctx.viewPrefs[key];
          saveView();
          applyLayout();
          if (key === "tools" && ctx.viewPrefs.tools)
            document
              .querySelector(".top-actions")
              .scrollIntoView({ behavior: "smooth", block: "nearest" });
        };
      ctx.$("dayView").onclick = () => {
        ctx.viewPrefs.phoneWeek = false;
        saveView();
        applyLayout();
      };
      ctx.$("weekView").onclick = () => {
        ctx.viewPrefs.phoneWeek = true;
        saveView();
        applyLayout();
      };
      ctx.$("morningView").onclick = () =>
        scrollBoardTo(ctx.inTerm(ctx.P()) ? 510 : 540);
      ctx.$("afternoonView").onclick = () =>
        scrollBoardTo(ctx.inTerm(ctx.P()) ? 780 : 720);
      ctx.$("courseJump").onclick = () =>
        ctx.catalogPanel.scrollIntoView({ behavior: "smooth", block: "start" });

      let nextLayoutFrame = 0;
      window.addEventListener("resize", () => {
        if (nextLayoutFrame) cancelAnimationFrame(nextLayoutFrame);
        nextLayoutFrame = requestAnimationFrame(() => {
          applyLayout();
          nextLayoutFrame = 0;
        });
      });
      ctx.day = ctx.viewPrefs.day;
      ctx.$("day").value = ctx.day;
    }

    return {
      classifyLayout,
      applyDayClasses,
      setMobileDay,
      scrollBoardTo,
      applyLayout,
      saveView,
      initResponsive,
    };
  };
})(window);
