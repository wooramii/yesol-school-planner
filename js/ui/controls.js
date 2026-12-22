(function (root) {
  "use strict";
  root.YesolUI = root.YesolUI || {};
  root.YesolUI.controls = function createControls(ctx) {
    function modal(title, msg, value, fn, verb = "확인") {
      ctx.action = fn;
      ctx.$("actionTitle").textContent = title;
      ctx.$("actionText").textContent = msg;
      ctx.$("actionInputWrap").hidden = value === null;
      ctx.$("actionInput").value = value ?? "";
      ctx.$("actionApply").textContent = verb;
      ctx.$("actionDialog").showModal();
    }
    function initControls() {
      ctx.$("scenario").onchange = () => {
        ctx.state.active = ctx.$("scenario").value;
        ctx.render();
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
        ctx.$(k).onchange = () => {
          const p = ctx.P();
          if (k === "mode") p.mode = ctx.$("mode").value;
          else if (k === "careMode") p.care = Number(ctx.$(k).value);
          else if (k === "dad" || k === "mom") {
            const v = ctx.mins(ctx.$(k).value);
            if (Number.isFinite(v)) p[k] = v;
          } else if (k.endsWith("Work") || k.endsWith("Commute")) {
            const v = Number(ctx.$(k).value);
            if (Number.isFinite(v)) {
              p[k] = k.endsWith("Work")
                ? Math.round(Math.min(16, Math.max(1, v)) * 60)
                : Math.round(Math.min(180, Math.max(0, v)));
              p.work = p.dadWork ?? p.work;
              p.commute = p.dadCommute ?? p.commute;
            }
          } else p[k] = ctx.$(k).checked;
          ctx.render();
        };
      ctx.$("releases").onchange = (ev) => {
        if (ev.target.dataset.release === undefined) return;
        const t = ctx.mins(ev.target.value);
        if (Number.isFinite(t))
          ctx.release(ctx.P())[Number(ev.target.dataset.release)] = t;
        ctx.render();
      };
      ctx.$("actionCancel").onclick = () => ctx.$("actionDialog").close();
      ctx.$("actionForm").onsubmit = (ev) => {
        ev.preventDefault();
        const v = ctx.$("actionInput").value.trim();

        if (!ctx.$("actionInputWrap").hidden && !v) return;
        const run = ctx.action;
        ctx.$("actionDialog").close();
        run(v);
      };
      ctx.$("copy").onclick = () =>
        modal(
          "새 계획 만들기",
          "현재 계획의 모든 일정과 설정을 복사합니다.",
          ctx.P().name + " 복사",
          (name) => {
            const p = ctx.clone(ctx.P());
            p.id = ctx.uid();
            p.name = name;
            ctx.state.plans.push(p);
            ctx.state.active = p.id;
            ctx.render();
          },
          "복사",
        );
      ctx.$("rename").onclick = () =>
        modal(
          "계획 이름 수정",
          "",
          ctx.P().name,
          (name) => {
            ctx.P().name = name;
            ctx.render();
          },
          "저장",
        );
      ctx.$("remove-plan").onclick = () => {
        if (ctx.state.plans.length <= 1) return;
        modal(
          "계획 삭제",
          ctx.P().name + " 계획을 삭제할까요? 다른 계획은 유지됩니다.",
          null,
          () => {
            const previousState = ctx.clone(ctx.state);
            ctx.state.plans = ctx.state.plans.filter(
              (p) => p.id !== ctx.state.active,
            );
            ctx.state.active = ctx.state.plans[0].id;
            ctx.render();
            ctx.offerUndo("계획을 삭제했습니다.", previousState);
          },
          "삭제",
        );
      };
      ctx.$("clear").onclick = () =>
        modal(
          "현재 기간 일정 비우기",
          "선택한 계획의 " +
            (ctx.inTerm(ctx.P()) ? "학기" : "방학") +
            " 일정만 비웁니다. 돌봄 신청도 해제됩니다.",
          null,
          () => {
            const previousState = ctx.clone(ctx.state);
            ctx.P().schedules[ctx.P().mode].events = [];
            ctx.P().care = 0;
            ctx.render();
            ctx.offerUndo("현재 기간 일정을 비웠습니다.", previousState);
          },
          "비우기",
        );
    }

    return { modal, initControls };
  };
})(window);
