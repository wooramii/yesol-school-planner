(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.YesolSchoolData = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // Local file execution uses this bundled offline snapshot.
  // tests/logic.test.mjs verifies that it stays in sync with data/yesol-2027.json.
  const fallback = {
    version: 1,
    school: "예솔초등학교",
    year: 2027,
    grade: 1,
    customGroup: 1,
    source: "2027학년도 신입생 입학 안내 (인쇄면 6~7, 16~19, 22, 24, 29~32쪽)",
    weekdays: ["월", "화", "수", "목", "금"],
    term: {
      schoolStart: 530,
      schoolEnd: [820, 820, 780, 820, 780],
      aStart: [830, 830, 790, 830, 790],
      bStart: [920, 920, 880, 920, 880],
      classMinutes: 80,
      customMinutes: 80,
      careEnds: [1020, 1140],
    },
    vacation: {
      careStart: 540,
      careEnd: 1020,
      aStart: 570,
      bStart: 660,
      classMinutes: 80,
      customStart: 570,
      customEnd: 660,
    },
    customGroups: [
      ["코딩놀이", "체육놀이", "생태놀이", "미술놀이", "창의놀이"],
      ["생태놀이", "창의놀이", "체육놀이", "코딩놀이", "미술놀이"],
    ],
    afterSchool: [
      [
        ["웹툰캐릭터디자인", 1, 4, 3, 6],
        ["음악줄넘기", 1, 4, 3, 6],
        ["요가", 1, 4, 1, 6],
        ["급수한자", 1, 4, 1, 6],
      ],
      [
        ["컴퓨터", 1, 2, 3, 6],
        ["영어", 1, 2, 3, 6],
        ["생명과학", 1, 2, 3, 6],
        ["축구", 1, 2, 3, 6],
        ["바이올린", 1, 2, 1, 6],
      ],
      [
        ["논술&한국사", 1, 2, 3, 6],
        ["미술", 1, 2, 3, 6],
        ["배드민턴", 1, 2, 3, 6],
        ["바둑&체스", 1, 2, 3, 6],
      ],
      [
        ["영상크리에이터", 1, 4, 3, 6],
        ["영어", 1, 2, 3, 6],
        ["로봇과학", 1, 4, 3, 6],
        ["K-POP댄스", 1, 2, 3, 6],
        ["바이올린", 1, 4, 1, 6],
      ],
      [
        ["컴퓨터", 1, 2, 3, 6],
        ["캘리그래피", 1, 2, 3, 6],
        ["토탈공예", 1, 2, 3, 6],
        ["음악줄넘기", 1, 2, 3, 6],
        ["주산암산", 1, 2, 1, 6],
      ],
    ],
    notes: [
      "방과후 배열은 [과목명,A반 최소학년,A반 최대학년,B반 최소학년,B반 최대학년] 순서입니다.",
      "시간은 자정부터의 분 단위입니다.",
      "예정 시간표로 실제 운영은 변경될 수 있습니다.",
    ],
  };

  function isMinute(value) {
    return Number.isInteger(value) && value >= 0 && value <= 1440;
  }

  function validSchoolData(data) {
    return Boolean(
      data &&
        data.version === 1 &&
        Number.isInteger(data.year) &&
        Number.isInteger(data.grade) &&
        data.grade >= 1 &&
        data.grade <= 6 &&
        Array.isArray(data.afterSchool) &&
        data.afterSchool.length === 5 &&
        data.afterSchool.every(
          (day) =>
            Array.isArray(day) &&
            day.every(
              (row) =>
                Array.isArray(row) &&
                row.length === 5 &&
                typeof row[0] === "string" &&
                row
                  .slice(1)
                  .every(
                    (grade) =>
                      Number.isInteger(grade) && grade >= 1 && grade <= 6,
                  ),
            ),
        ) &&
        Array.isArray(data.customGroups) &&
        data.customGroups.length >= 1 &&
        data.customGroups.every(
          (group) =>
            Array.isArray(group) &&
            group.length === 5 &&
            group.every((name) => typeof name === "string" && name.length > 0),
        ) &&
        data.term &&
        isMinute(data.term.schoolStart) &&
        ["schoolEnd", "aStart", "bStart"].every(
          (key) =>
            Array.isArray(data.term[key]) &&
            data.term[key].length === 5 &&
            data.term[key].every(isMinute),
        ) &&
        isMinute(data.term.classMinutes) &&
        isMinute(data.term.customMinutes) &&
        data.vacation &&
        [
          "careStart",
          "careEnd",
          "aStart",
          "bStart",
          "classMinutes",
          "customStart",
          "customEnd",
        ].every((key) => isMinute(data.vacation[key])),
    );
  }

  async function loadSchoolData() {
    if (location.protocol === "file:") {
      return { data: fallback, source: "내장 오프라인 데이터" };
    }
    try {
      const response = await fetch(
        new URL("data/yesol-2027.json", document.baseURI),
        { cache: "no-store" },
      );
      if (!response.ok) throw new Error("data load");
      const candidate = await response.json();
      if (!validSchoolData(candidate)) throw new Error("data format");
      return { data: candidate, source: "학교 JSON 데이터" };
    } catch (error) {
      console.warn("학교 데이터 로드 실패. 내장 데이터로 실행합니다.", error);
      return { data: fallback, source: "내장 오프라인 데이터" };
    }
  }

  return { fallback, validSchoolData, loadSchoolData };
});
