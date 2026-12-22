(function (root) {
  "use strict";
  root.YesolUI = root.YesolUI || {};
  root.YesolUI.schoolEditor = function createSchoolEditor(ctx) {
    function openSchoolEditor(category, record) {
      const p = ctx.P(),
        d = record?.day ?? ctx.day;
      ctx.editingSchool = {
        category,
        record: record ? ctx.clone(record) : null,
        mode: p.mode,
      };
      ctx.$("schoolDialogTitle").textContent =
        (category === "custom" ? "맞춤형" : "방과후") +
        (record ? " 과목 수정" : " 과목 추가");
      ctx.$("schoolDialogMode").textContent =
        (p.mode === "term" ? "학기 중" : "방학 중") +
        " · " +
        p.year +
        "년 " +
        p.grade +
        "학년 프로필";
      ctx.$("schoolName").value = record?.subject ?? record?.name ?? "";
      ctx.$("schoolDay").innerHTML = ctx.days
        .map((v, i) => '<option value="' + i + '">' + v + "요일</option>")
        .join("");
      ctx.$("schoolDay").value = d;
      ctx.$("schoolSlotField").hidden = category === "custom";
      ctx.$("schoolSlot").value = record?.slot || "A";
      ctx.$("schoolGroupField").hidden = category !== "custom";
      ctx.$("schoolGroup").value = record?.group || p.group;
      const st =
        record?.start ??
        (category === "custom"
          ? ctx.inTerm(p)
            ? ctx.A(d)
            : ctx.schoolData.vacation.customStart
          : ctx.inTerm(p)
            ? ctx.A(d)
            : ctx.schoolData.vacation.aStart);
      const en =
        record?.end ??
        (category === "custom"
          ? ctx.inTerm(p)
            ? st + ctx.schoolData.term.customMinutes
            : ctx.schoolData.vacation.customEnd
          : st +
            (ctx.inTerm(p)
              ? ctx.schoolData.term.classMinutes
              : ctx.schoolData.vacation.classMinutes));
      ctx.$("schoolStart").value = ctx.fmt(st);
      ctx.$("schoolEnd").value = ctx.fmt(en);
      const gradeOptions = Array.from(
        { length: 6 },
        (_, i) =>
          '<option value="' + (i + 1) + '">' + (i + 1) + "학년</option>",
      ).join("");
      ctx.$("schoolMin").innerHTML = gradeOptions;
      ctx.$("schoolMax").innerHTML = gradeOptions;
      ctx.$("schoolMin").value =
        record?.min ?? (category === "custom" ? 1 : p.grade);
      ctx.$("schoolMax").value =
        record?.max ?? (category === "custom" ? 2 : p.grade);
      ctx.$("schoolDelete").hidden = !record;
      ctx.$("schoolFormError").textContent = "";
      ctx.$("schoolDialog").showModal();
      ctx.$("schoolName").focus();
    }

    function initSchoolEditor() {
      ctx.$("schoolCancel").onclick = () => ctx.$("schoolDialog").close();
      ctx.$("schoolForm").onsubmit = (ev) => {
        ev.preventDefault();
        const { category, record, mode } = ctx.editingSchool,
          name = ctx.$("schoolName").value.trim(),
          d = Number(ctx.$("schoolDay").value),
          st = ctx.mins(ctx.$("schoolStart").value),
          en = ctx.mins(ctx.$("schoolEnd").value),
          min = Number(ctx.$("schoolMin").value),
          max = Number(ctx.$("schoolMax").value),
          slot = ctx.$("schoolSlot").value,
          group = Number(ctx.$("schoolGroup").value);
        if (
          !name ||
          !Number.isInteger(st) ||
          !Number.isInteger(en) ||
          st < 0 ||
          en > 1439 ||
          st >= en ||
          min > max
        ) {
          ctx.$("schoolFormError").textContent =
            "과목명과 시작·종료 시간을 확인하세요.";
          return;
        }
        const c = {
          id: record?.id || "school-" + ctx.uid(),
          category,
          day: d,
          name: category === "after" ? name + " " + slot + "반" : name,
          start: st,
          end: en,
          min,
          max,
          ...(category === "after" ? { subject: name, slot } : { group }),
        };
        const list = ctx.mutableCatalog()[mode];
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
          ctx.$("schoolFormError").textContent =
            "동일한 과목이 이미 등록되어 있습니다.";
          return;
        }
        const i = list.findIndex((x) => x.id === c.id);
        if (i < 0) list.push(c);
        else {
          list[i] = c;
          ctx.updateScheduledCourse(mode, c);
        }
        ctx.$("schoolDialog").close();
        ctx.render();
        ctx.notify(
          record ? "학교 과목을 수정했습니다." : "학교 과목을 추가했습니다.",
        );
      };
      ctx.$("schoolDelete").onclick = () => {
        const { record, mode } = ctx.editingSchool;
        if (!record) return;
        ctx.$("schoolDialog").close();
        ctx.modal(
          "학교 과목 삭제",
          record.name +
            "을(를) 오른쪽 시간표에서 삭제할까요? 이미 왼쪽에 배치된 일정은 남겨 두며 불가로 표시합니다.",
          null,
          () => {
            const previousState = ctx.clone(ctx.state);
            const list = ctx.mutableCatalog()[mode];
            ctx.state.schoolCatalog[mode] = list.filter(
              (c) => c.id !== record.id,
            );
            ctx.render();
            ctx.offerUndo("학교 과목을 삭제했습니다.", previousState);
          },
          "삭제",
        );
      };
      ctx.$("editSchool").onclick = () => {
        ctx.schoolEditMode = !ctx.schoolEditMode;
        ctx.renderCatalog();
      };
      ctx.$("restoreSchool").onclick = () =>
        ctx.modal(
          "학교 기본 시간표 불러오기",
          "학기와 방학의 맞춤형·방과후 시간표 수정사항을 예솔초 안내자료 기준 기본값으로 되돌립니다. 외부학원과 계획은 유지됩니다. 기존 기본 과목 일정은 원래 시간으로 복원되고, 직접 추가한 학교 과목은 불가로 표시됩니다.",
          null,
          () => {
            ctx.restoreCatalog();
            ctx.schoolEditMode = false;
            ctx.render();
            ctx.notify("학교 기본 시간표를 복원했습니다.");
          },
          "기본값 복원",
        );
      ctx.$("customAdd").onclick = () => openSchoolEditor("custom", null);
      ctx.$("afterAdd").onclick = () => openSchoolEditor("after", null);
    }

    return { openSchoolEditor, initSchoolEditor };
  };
})(window);
