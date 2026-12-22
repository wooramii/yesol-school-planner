(function (root) {
  "use strict";
  root.YesolUI = root.YesolUI || {};
  root.YesolUI.profile = function createProfile(ctx) {
    function renderProfile() {
      const p = ctx.P();
      ctx.$("profileYear").value = p.year;
      ctx.$("profileGrade").value = p.grade;
      ctx.$("profileGroup").value = p.group;
      ctx.$("profileName").value = p.profileName;
      const isDefaultProfile =
        p.year === 2027 && p.grade === 1 && p.group === 1;
      ctx.$("profileNotice").textContent = isDefaultProfile
        ? "기본 프로필입니다. 학교 자료는 2027학년도 1학년 맞춤형 1반 안내를 기준으로 합니다."
        : "편집 가능한 템플릿입니다. 기본 시간표는 2027학년도 1학년 자료이므로, 선택한 연도·학년·반의 실제 학교 안내와 다를 수 있습니다. 학교 시간표 편집에서 과목과 시간을 확인해 수정하세요.";
      renderExceptions();
    }

    function renderExceptions() {
      const p = ctx.P();
      const list = ctx.$("exceptionList");
      if (!p.exceptions.length) {
        list.innerHTML = '<p class="muted">등록된 날짜 예외가 없습니다.</p>';
        return;
      }
      list.innerHTML = p.exceptions
        .slice()
        .sort((a, b) => a.date.localeCompare(b.date))
        .map(
          (item) =>
            '<div class="exception-item"><div><b>' +
            ctx.esc(item.title) +
            "</b><small>" +
            ctx.esc(item.date) +
            " · " +
            ctx.esc(ctx.logicModule.exceptionTypes[item.type]) +
            " · " +
            (item.mode === "all"
              ? "학기·방학 모두"
              : item.mode === "term"
                ? "학기 중"
                : "방학 중") +
            '</small></div><button type="button" class="danger" data-delete-exception="' +
            ctx.esc(item.id) +
            '">삭제</button></div>',
        )
        .join("");
      list.querySelectorAll("[data-delete-exception]").forEach((button) => {
        button.onclick = () => {
          const previousState = ctx.clone(ctx.state);
          p.exceptions = p.exceptions.filter(
            (item) => item.id !== button.dataset.deleteException,
          );
          ctx.render();
          ctx.offerUndo("날짜 예외를 삭제했습니다.", previousState);
        };
      });
    }

    function initProfile() {
      ctx.$("profileYear").onchange = () => {
        const value = Number(ctx.$("profileYear").value);
        if (Number.isInteger(value) && value >= 2020 && value <= 2040) {
          ctx.P().year = value;
        }
        ctx.render();
      };
      ctx.$("profileGrade").onchange = () => {
        ctx.P().grade = Number(ctx.$("profileGrade").value);
        ctx.render();
      };
      ctx.$("profileGroup").onchange = () => {
        ctx.P().group = Number(ctx.$("profileGroup").value);
        ctx.render();
      };
      ctx.$("profileName").onchange = () => {
        const value = ctx.$("profileName").value.trim();
        if (value) ctx.P().profileName = value.slice(0, 100);
        ctx.render();
      };
      ctx.$("exceptionForm").onsubmit = (event) => {
        event.preventDefault();
        const exception = {
          id: "exception-" + ctx.uid(),
          date: ctx.$("exceptionDate").value,
          type: ctx.$("exceptionType").value,
          mode: ctx.$("exceptionMode").value,
          title: ctx.$("exceptionTitle").value.trim(),
        };
        if (!ctx.logicModule.isException(exception)) {
          ctx.$("exceptionError").textContent = "날짜와 이름을 확인하세요.";
          return;
        }
        if (
          ctx
            .P()
            .exceptions.some(
              (item) =>
                item.date === exception.date &&
                item.type === exception.type &&
                item.mode === exception.mode,
            )
        ) {
          ctx.$("exceptionError").textContent =
            "같은 날짜·종류·기간의 예외가 이미 있습니다.";
          return;
        }
        ctx.P().exceptions.push(exception);
        ctx.$("exceptionTitle").value = "";
        ctx.$("exceptionError").textContent = "";
        ctx.render();
        ctx.notify("날짜 예외를 추가했습니다.");
      };
    }

    return { renderProfile, renderExceptions, initProfile };
  };
})(window);
