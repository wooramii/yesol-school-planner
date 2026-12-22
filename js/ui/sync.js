(function (root) {
  "use strict";
  root.YesolUI = root.YesolUI || {};
  root.YesolUI.sync = function createSync(ctx) {
    function syncUrl() {
      return ctx.syncModule.makeSyncUrl(location.href, ctx.state);
    }

    function openSyncDialog() {
      const url = syncUrl();
      ctx.$("syncText").value = url;
      ctx.$("syncMeta").textContent =
        "revision " +
        (ctx.state.revision || 0) +
        (ctx.state.updatedAt
          ? " · 마지막 수정 " +
            new Date(ctx.state.updatedAt).toLocaleString("ko-KR")
          : "") +
        (url.length > 8000
          ? " · 링크가 길어 일부 메신저에서 잘릴 수 있습니다. 설정 백업 파일도 함께 보관하세요."
          : "");
      ctx.$("syncShare").hidden = !navigator.share;
      ctx.$("syncDialog").showModal();
    }

    function clearSyncFragment() {
      if (location.hash.startsWith("#sync=")) {
        history.replaceState(null, "", location.pathname + location.search);
      }
    }

    function importFromLocation() {
      if (!location.hash.startsWith("#sync=")) return;
      let envelope;
      try {
        envelope = ctx.syncModule.decodePayload(location.href, (candidate) =>
          ctx.validBackup(ctx.migrateState(candidate)),
        );
      } catch {
        clearSyncFragment();
        ctx.notify("유효한 동기화 링크가 아니어서 가져오지 않았습니다.");
        return;
      }
      const incoming = ctx.migrateState(envelope.state);
      const relation = ctx.syncModule.compareStates(ctx.state, incoming);
      const relationText =
        relation === "newer"
          ? "링크의 revision이 현재 브라우저보다 최신입니다."
          : relation === "older"
            ? "주의: 링크의 revision이 현재 브라우저보다 오래됐습니다. 가져오면 최신 변경을 덮어쓸 수 있습니다."
            : "주의: 링크와 현재 브라우저의 revision이 같습니다. 내용이 다르면 현재 변경을 덮어쓸 수 있습니다.";
      ctx.modal(
        "동기화 링크 가져오기",
        relationText +
          " 현재 계획 전체를 링크 내용으로 교체할까요? 가져온 뒤에는 실행 취소할 수 있습니다. (링크 revision " +
          envelope.revision +
          ", 현재 revision " +
          (ctx.state.revision || 0) +
          ")",
        null,
        () => {
          const previousState = ctx.clone(ctx.state);
          ctx.state = incoming;
          clearSyncFragment();
          ctx.render();
          ctx.offerUndo("동기화 링크를 가져왔습니다.", previousState);
        },
        "가져오기",
      );
      const cancel = ctx.$("actionCancel");
      const previousCancel = cancel.onclick;
      cancel.onclick = () => {
        clearSyncFragment();
        if (previousCancel) previousCancel();
      };
    }

    function initSync() {
      ctx.$("syncLink").onclick = openSyncDialog;
      ctx.$("syncCopy").onclick = async () => {
        const text = ctx.$("syncText");
        text.focus();
        text.select();
        try {
          await navigator.clipboard.writeText(text.value);
          ctx.notify("동기화 링크를 복사했습니다.");
        } catch {
          document.execCommand("copy");
          ctx.notify("동기화 링크를 선택했습니다. 복사해 보내세요.");
        }
      };
      ctx.$("syncShare").onclick = async () => {
        try {
          await navigator.share({
            title: "예솔 시간표 동기화 링크",
            text: "링크를 가진 사람은 일정 내용을 볼 수 있습니다.",
            url: ctx.$("syncText").value,
          });
        } catch (error) {
          if (error?.name !== "AbortError") {
            ctx.notify("공유를 열지 못했습니다. 링크 복사를 이용하세요.");
          }
        }
      };
    }

    return { openSyncDialog, importFromLocation, initSync };
  };
})(window);
