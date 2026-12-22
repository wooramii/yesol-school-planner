(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.YesolPlannerSync = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const KIND = "yesol-planner-sync";
  const MAX_PAYLOAD_LENGTH = 500000;

  function bytesToBase64Url(bytes) {
    let binary = "";
    const chunkSize = 0x8000;
    for (let index = 0; index < bytes.length; index += chunkSize) {
      binary += String.fromCharCode(
        ...bytes.subarray(index, index + chunkSize),
      );
    }
    return btoa(binary)
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/g, "");
  }

  function base64UrlToBytes(value) {
    if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error("invalid encoding");
    const padded = value.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
  }

  function encodeState(state, exportedAt = new Date().toISOString()) {
    const envelope = {
      kind: KIND,
      version: 1,
      exportedAt,
      revision: Number.isInteger(state?.revision) ? state.revision : 0,
      updatedAt: state?.updatedAt || null,
      state,
    };
    return bytesToBase64Url(new TextEncoder().encode(JSON.stringify(envelope)));
  }

  function extractPayload(input) {
    if (typeof input !== "string") return "";
    const marker = "#sync=";
    const markerIndex = input.indexOf(marker);
    const payload =
      markerIndex >= 0 ? input.slice(markerIndex + marker.length) : input;
    return decodeURIComponent(payload.split("&")[0] || "");
  }

  function decodePayload(input, validateState) {
    const payload = extractPayload(input);
    if (!payload || payload.length > MAX_PAYLOAD_LENGTH) {
      throw new Error("invalid sync payload length");
    }
    const envelope = JSON.parse(
      new TextDecoder().decode(base64UrlToBytes(payload)),
    );
    if (
      !envelope ||
      envelope.kind !== KIND ||
      envelope.version !== 1 ||
      !Number.isInteger(envelope.revision) ||
      envelope.revision < 0 ||
      typeof envelope.exportedAt !== "string" ||
      Number.isNaN(Date.parse(envelope.exportedAt)) ||
      !envelope.state ||
      (typeof validateState === "function" && !validateState(envelope.state))
    ) {
      throw new Error("invalid sync envelope");
    }
    return envelope;
  }

  function compareStates(current, incoming) {
    const currentRevision = Number.isInteger(current?.revision)
      ? current.revision
      : 0;
    const incomingRevision = Number.isInteger(incoming?.revision)
      ? incoming.revision
      : 0;
    if (incomingRevision > currentRevision) return "newer";
    if (incomingRevision < currentRevision) return "older";
    const currentUpdated = Date.parse(current?.updatedAt || "");
    const incomingUpdated = Date.parse(incoming?.updatedAt || "");
    if (Number.isFinite(currentUpdated) && Number.isFinite(incomingUpdated)) {
      if (incomingUpdated > currentUpdated) return "newer";
      if (incomingUpdated < currentUpdated) return "older";
    }
    return "same-revision";
  }

  function makeSyncUrl(baseUrl, state) {
    const url = new URL(baseUrl);
    url.hash = "sync=" + encodeState(state);
    return url.toString();
  }

  return {
    KIND,
    MAX_PAYLOAD_LENGTH,
    encodeState,
    decodePayload,
    extractPayload,
    compareStates,
    makeSyncUrl,
  };
});
