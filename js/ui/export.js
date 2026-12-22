(function (root) {
  "use strict";
  root.YesolUI = root.YesolUI || {};
  root.YesolUI.export = function createExport(ctx) {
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
      return JSON.stringify(ctx.state, null, 2);
    }

    function initExport() {
      ctx.$("backup").onclick = () => {
        ctx.$("backupText").value = backupText();
        ctx.$("backupShare").hidden = !(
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
        ctx.$("backupDialog").showModal();
      };
      ctx.$("backupDownload").onclick = () => {
        download(
          new Blob([backupText()], { type: "application/json" }),
          backupFileName,
        );
        ctx.notify(
          "백업 파일 다운로드를 시작했습니다. 다운로드 폴더를 확인하세요.",
        );
      };
      ctx.$("backupShare").onclick = async () => {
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
            ctx.notify("공유·저장을 열지 못했습니다. 내용 복사를 이용하세요.");
          }
        }
      };
      ctx.$("backupCopy").onclick = async () => {
        const text = ctx.$("backupText");
        text.focus();
        text.select();
        try {
          await navigator.clipboard.writeText(text.value);
          ctx.notify("백업 내용을 복사했습니다.");
        } catch {
          document.execCommand("copy");
          ctx.notify("백업 내용을 선택했습니다. 복사해 보관하세요.");
        }
      };
      ctx.$("restore").onclick = () => ctx.$("file").click();
      ctx.$("file").onchange = async () => {
        const f = ctx.$("file").files[0];
        ctx.$("file").value = "";
        if (!f) return;
        try {
          if (f.size > 2 * 1024 * 1024) throw new Error("backup too large");
          const v = ctx.migrateState(JSON.parse(await f.text()));
          if (!ctx.validBackup(v)) throw new Error("wrong format");
          ctx.modal(
            "백업 불러오기",
            "현재 브라우저에 저장된 계획 전체를 백업 파일의 내용으로 교체합니다.",
            null,
            () => {
              const previousState = ctx.clone(ctx.state);
              ctx.state = v;

              ctx.render();
              ctx.offerUndo("백업을 불러왔습니다.", previousState);
            },
            "불러오기",
          );
        } catch {
          ctx.notify("유효한 예솔 시간표 백업 파일이 아닙니다.");
        }
      };
      ctx.$("print").onclick = () => window.print();
      ctx.$("png").onclick = () => {
        const p = ctx.P(),
          m = ctx.compute(p),
          w = 1500,
          header = 140,
          cell = (w - 100) / 5,
          k = 1.45,
          h = header + (ctx.endView - ctx.startView) * k + 35,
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
        ctx.fillText("예솔초 " + p.year + " · " + p.name, 30, 40);
        ctx.font = "17px Malgun Gothic,sans-serif";
        ctx.fillText(
          (ctx.inTerm(p) ? "학기 중" : "방학 중") +
            " | 돌봄 " +
            ctx.dur(m.totalCare) +
            " | 교육 " +
            ctx.dur(m.totalEduc) +
            " | 공백 " +
            ctx.dur(m.totalGap) +
            " | 불가 " +
            m.errors +
            "건",
          30,
          68,
        );
        ctx.font = "bold 22px Malgun Gothic,sans-serif";
        ctx.fillStyle = "#203f51";
        for (let d = 0; d < 5; d++)
          ctx.fillText(ctx.days[d] + "요일", 100 + d * cell + 12, 115);
        ctx.font = "15px Malgun Gothic,sans-serif";
        for (let t = ctx.startView; t <= ctx.endView; t += 30) {
          const y = header + (t - ctx.startView) * k;
          ctx.strokeStyle = "#dee8ea";
          ctx.beginPath();
          ctx.moveTo(90, y);
          ctx.lineTo(w, y);
          ctx.stroke();
          ctx.fillStyle = "#566d79";
          ctx.fillText(ctx.fmt(t), 20, y + 5);
        }
        const colors = {
          care: ["#d8eee1", "#19583a"],
          custom: ["#dceafd", "#214c85"],
          after: ["#fbe9b9", "#80500b"],
          external: ["#eee1fa", "#633981"],
          school: ["#e7edef", "#405a69"],
          gap: ["#fff3da", "#79571f"],
          exception: ["#f3e8ff", "#5b2a86"],
        };
        for (let d = 0; d < 5; d++) {
          for (const e of ctx.layoutEvents(m.columns[d])) {
            const [bg, fg] =
                m.bad.has(e.id) || e.invalid
                  ? ["#fee1e0", "#a52c2a"]
                  : colors[e.category],
              x = 100 + d * cell + (e.lane * cell) / e.lanes + 3,
              y = header + (e.start - ctx.startView) * k,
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
            ctx.fillText(ctx.span(e.start, e.end), x + 8, y + 40);
            ctx.restore();
          }
        }
        c.toBlob((b) => {
          if (b) download(b, "yesol-weekly-timetable.png");
        }, "image/png");
      };
      // The weekly grid is the workspace. Source tables on the right are fixed school offerings.
    }

    return { download, backupText, initExport };
  };
})(window);
