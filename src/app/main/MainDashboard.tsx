"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getFirestoreDb, isFirebaseConfigured } from "@/lib/firebase";
import {
  fetchCollection,
  fetchCollectionWithFallback,
  fetchUsersMap,
  joinUsers,
  getAllColumns,
  moveDocsToBin,
  restoreDocsFromBin,
  permanentDeleteFromBin,
  type FirestoreRow,
} from "@/lib/firestore";
import { isLoggedIn, setLoggedIn } from "@/lib/auth";

const LOAD_TIMEOUT_MS = 12_000;

type PanelId = "surveys" | "survey2" | "trash";

const SIDEBAR_ITEMS: { id: PanelId; label: string }[] = [
  { id: "surveys", label: "과학에 대한 태도" },
  { id: "survey2", label: "AI활용에 대한 인식" },
  { id: "trash", label: "휴지통" },
];

/** 두 테이블 모두에서 표시하지 않을 컬럼 */
const HIDDEN_COLUMNS = new Set([
  "id",
  "scoreGrade",
  "scoreTotal",
  "studentId",
  "user_createdAt",
  "user_displayName",
  "user_email",
  "user_loginMethod",
  "user_photoURL",
  "user_updatedAt",
  "userId",
]);

/** 테이블 컬럼 표시 순서 (있으면 이 순서로, 나머지는 뒤에 알파벳 순) */
const DISPLAY_COLUMN_ORDER: string[] = [
  "user_studentId",
  "displayName",
  "user_course",
  "reason",
  "reasonOther",
  "expectation",
  "expectationOther",
  "highschool_science",
  "highschool_scienceOther",
  "university_courses",
  "science_interest",
  "science_attitude.q1",
  "science_attitude.q2",
  "science_attitude.q3",
  "science_attitude.q4",
  "science_attitude.q5",
  "science_attitude.q6",
  "science_attitude.q7",
  "science_attitude.q8",
  "science_attitude.q9",
  "science_attitude.q10",
  "science_attitude.q11",
  "science_attitude.q12",
  "science_attitude.q13",
  "science_attitude.q14",
  "science_attitude.q15",
  "completedAt",
];

/** 컬럼 키 → 헤더 라벨 (없으면 키 그대로 표시. \n은 헤더에서 줄바꿈) */
const COLUMN_LABELS: Record<string, string> = {
  user_studentId: "학번",
  displayName: "이름",
  user_course: "수강강좌",
  reason: "이 강의를\n수강신청한 이유",
  reasonOther: "기타",
  expectation: "강의에서 얻고\n싶은 것",
  expectationOther: "기타",
  highschool_science: "고등학교 시절\n수강한 과학교과",
  highschool_scienceOther: "기타",
  university_courses: "대학에서 자연과학 연계 강의 수강\n경험",
  science_interest: "가장 관심 있는\n과학 분야 + 계기",
  "science_attitude.q1": "과학 관련 이슈에 대한 관심",
  "science_attitude.q2": "과학 학습이 일상생활에 도움\n(학습 측면)",
  "science_attitude.q3": "과학 공부·활동이 즐겁다",
  "science_attitude.q4": "과학 학습이 일상생활에 도움\n(실용 측면)",
  "science_attitude.q5": "과학 학습이 직업 선택 기회 확대",
  "science_attitude.q6": "과학 학습이 미래 적응에 중요",
  "science_attitude.q7": "과학 이론·연구 결과에 대한 신뢰도",
  "science_attitude.q8": "학창시절\n과학 교과 성적",
  "science_attitude.q9": "과학은 일반인도\n이해 가능하다",
  "science_attitude.q10": "과학연구에 대한\n국가 지원 필요성",
  completedAt: "입력시간",
};

/** survey2(AI활용에 대한 인식) 전용: science_attitude 컬럼 문항 라벨 (q1~q15, 20자 내외, 'AI' 생략) */
const SURVEY2_ATTITUDE_LABELS: Record<string, string> = {
  "science_attitude.q1": "이슈에 대한\n관심이 높다",
  "science_attitude.q2": "배우는 것이\n일상에 도움",
  "science_attitude.q3": "공부·활동이\n즐겁다",
  "science_attitude.q4": "활용법이\n일상에 도움",
  "science_attitude.q5": "활용법이\n직업 기회 확대",
  "science_attitude.q6": "활용법이\n미래 적응에 중요",
  "science_attitude.q7": "답변·산출물\n정확성 확인",
  "science_attitude.q8": "답변 불만 시\n피드백·재질문",
  "science_attitude.q9": "형식·톤\n스타일 요청",
  "science_attitude.q10": "다양한 기능\n적극 활용",
  "science_attitude.q11": "답변 부족 시\n검색·다른 것 비교",
  "science_attitude.q12": "대화에서\n자기 기준 중요",
  "science_attitude.q13": "부정적 영향\n걱정한다",
  "science_attitude.q14": "사용이\n학습 윤리 위반 우려",
  "science_attitude.q15": "산출물도\n개인 역량 반영",
};

const SURVEY2_COLUMN_LABELS: Record<string, string> = {
  ...COLUMN_LABELS,
  ...SURVEY2_ATTITUDE_LABELS,
};

/** completedAt 값을 UTC 기준으로 받아 한국시간(UTC+9)으로 "YYYY-MM-DD HH:mm" 형식 반환 */
function formatCompletedAt(v: unknown): string {
  if (v == null) return "";
  let date: Date | null = null;
  if (typeof v === "object" && v !== null) {
    const o = v as Record<string, unknown>;
    if (typeof o.toDate === "function") {
      date = (o.toDate as () => Date)();
    } else if (typeof o.seconds === "number") {
      date = new Date(o.seconds * 1000);
    } else if (typeof o._seconds === "number") {
      date = new Date(o._seconds * 1000);
    }
  }
  if (!date && (typeof v === "string" || typeof v === "number")) {
    date = new Date(v);
  }
  if (!date || Number.isNaN(date.getTime())) return "";
  const kst = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  const y = kst.getUTCFullYear();
  const m = String(kst.getUTCMonth() + 1).padStart(2, "0");
  const d = String(kst.getUTCDate()).padStart(2, "0");
  const h = String(kst.getUTCHours()).padStart(2, "0");
  const min = String(kst.getUTCMinutes()).padStart(2, "0");
  return `${y}-${m}-${d} ${h}:${min}`;
}

/** 리스트 값에서 'other'·'기타'는 기타 입력란용이므로 표시에서 제외 */
function cellValue(v: unknown): string {
  if (v == null) return "";
  if (Array.isArray(v)) {
    const filtered = v
      .map((x) => String(x).trim())
      .filter((x) => x.toLowerCase() !== "other" && x !== "기타");
    return filtered.join(", ");
  }
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

/** CSV 필드 이스케이프 (쉼표·줄바꿈·따옴표 포함 시 쌍따옴표로 감싸기) */
function escapeCsvField(s: string): string {
  if (!/[\n,"]/.test(s)) return s;
  return `"${s.replace(/"/g, '""')}"`;
}

/** 테이블 데이터를 CSV 문자열(UTF-8)로 생성 (화면 테이블과 동일한 컬럼·헤더 라벨) */
function buildCsv(
  columns: string[],
  flatRows: FirestoreRow[],
  labels: Record<string, string>
): string {
  const headerLine = columns
    .map((col) => (labels[col] ?? col).replace(/\n/g, " "))
    .map(escapeCsvField)
    .join(",");
  const rows: string[] = [headerLine];
  for (const row of flatRows) {
    const cells = columns.map((col) => {
      const raw = row[col];
      const display =
        col === "completedAt"
          ? formatCompletedAt(raw)
          : cellValue(raw);
      return escapeCsvField(display || "");
    });
    rows.push(cells.join(","));
  }
  return rows.join("\r\n");
}

/** 중첩 객체를 한 단계 풀어서 parent.child 키로 펼침 (예: science_attitude → science_attitude.q1, science_attitude.q2) */
function flattenRow(row: FirestoreRow): FirestoreRow {
  const out: FirestoreRow = { id: row.id as string };
  for (const [k, v] of Object.entries(row)) {
    if (k === "id") continue;
    if (
      v != null &&
      typeof v === "object" &&
      !Array.isArray(v) &&
      Object.getPrototypeOf(v) === Object.prototype
    ) {
      const obj = v as Record<string, unknown>;
      for (const [subK, subV] of Object.entries(obj)) {
        out[`${k}.${subK}`] = subV;
      }
    } else {
      out[k] = v;
    }
  }
  return out;
}

function DataTable({
  title,
  rows,
  loading,
  hiddenColumns = HIDDEN_COLUMNS,
  columnLabels,
  showCheckboxes = false,
  selectedIds = new Set<string>(),
  onToggleSelect,
  onToggleSelectAll,
  onDeselectAll,
  onMoveToBin,
}: {
  title: string;
  rows: FirestoreRow[];
  loading: boolean;
  hiddenColumns?: Set<string>;
  columnLabels?: Record<string, string>;
  showCheckboxes?: boolean;
  selectedIds?: Set<string>;
  onToggleSelect?: (id: string, checked: boolean) => void;
  onToggleSelectAll?: (checked: boolean) => void;
  onDeselectAll?: () => void;
  onMoveToBin?: () => void;
}) {
  const labels = columnLabels ?? COLUMN_LABELS;
  const flatRows = rows.map(flattenRow);
  const allColumns = getAllColumns(flatRows);
  const filtered = allColumns.filter((col) => !hiddenColumns.has(col));
  const orderSet = new Set(DISPLAY_COLUMN_ORDER);
  const ordered = DISPLAY_COLUMN_ORDER.filter((col) => filtered.includes(col));
  const rest = filtered.filter((col) => !orderSet.has(col)).sort((a, b) => a.localeCompare(b));
  const columns = [...ordered, ...rest];

  const duplicateStudentIds = (() => {
    const count = new Map<string, number>();
    for (const row of flatRows) {
      const id = String(row["user_studentId"] ?? "").trim();
      if (id) count.set(id, (count.get(id) ?? 0) + 1);
    }
    const set = new Set<string>();
    count.forEach((n, id) => {
      if (n > 1) set.add(id);
    });
    return set;
  })();

  const duplicateRowIds = new Set(
    flatRows
      .filter((r) =>
        duplicateStudentIds.has(String(r["user_studentId"] ?? "").trim())
      )
      .map((r) => r.id as string)
  );
  const allSelected =
    flatRows.length > 0 && flatRows.every((r) => selectedIds.has(r.id as string));
  const someSelected = selectedIds.size > 0;

  if (loading) {
    return (
      <section className="rounded-xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="border-b border-zinc-200 px-4 py-3 text-sm font-semibold text-zinc-700 dark:border-zinc-800 dark:text-zinc-300">
          {title}
        </h2>
        <div className="p-8 text-center text-zinc-500">데이터 불러오는 중...</div>
      </section>
    );
  }

  if (rows.length === 0) {
    return (
      <section className="rounded-xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="border-b border-zinc-200 px-4 py-3 text-sm font-semibold text-zinc-700 dark:border-zinc-800 dark:text-zinc-300">
          {title}
        </h2>
        <div className="p-8 text-center text-zinc-500">데이터가 없습니다.</div>
      </section>
    );
  }

  const [exporting, setExporting] = useState(false);
  const showSelectionActions =
    showCheckboxes && selectedIds.size > 0 && (onDeselectAll != null || onMoveToBin != null);

  const handleDownloadCsv = useCallback(async () => {
    const csv = buildCsv(columns, flatRows, labels);
    const filename = `${title.replace(/\s+/g, "_")}.csv`;
    setExporting(true);
    try {
      const res = await fetch("/api/export-csv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csv, filename }),
      });
      if (res.ok) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
        return;
      }
      // API 실패 시 UTF-8 BOM으로 내려받기 (Excel에서 한글 인식 가능)
      const bom = "\uFEFF";
      const blob = new Blob([bom + csv], { type: "text/csv; charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // eslint-disable-next-line no-alert
      alert("CSV 다운로드에 실패했습니다.");
    } finally {
      setExporting(false);
    }
  }, [columns, flatRows, labels, title]);

  return (
    <section className="flex h-full min-h-0 flex-col rounded-xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <div
        className={`shrink-0 flex min-h-14 items-center justify-between border-b border-zinc-200 px-4 py-3 text-sm font-semibold text-zinc-700 dark:border-zinc-800 dark:text-zinc-300 ${
          showSelectionActions ? "bg-amber-50/80 dark:bg-amber-950/30" : "bg-zinc-50 dark:bg-zinc-800/95"
        }`}
      >
        <div className="flex items-center gap-2">
          <h2 className="text-zinc-700 dark:text-zinc-300">
            {title} ({flatRows.length}건)
          </h2>
          <button
            type="button"
            onClick={handleDownloadCsv}
            disabled={exporting || flatRows.length === 0}
            title={exporting ? "다운로드 중…" : "CSV 다운로드"}
            className="rounded p-1.5 text-zinc-700 hover:bg-zinc-200 hover:text-zinc-900 disabled:opacity-50 dark:text-zinc-300 dark:hover:bg-zinc-600 dark:hover:text-zinc-100"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
          </button>
        </div>
        <div className="flex items-center gap-3">
          {showSelectionActions ? (
            <>
              <span className="text-amber-800 dark:text-amber-200">
                {selectedIds.size}건 선택됨
              </span>
              <button
                type="button"
                onClick={() => onDeselectAll?.()}
                className="rounded bg-zinc-200 px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-300 dark:bg-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-600"
              >
                선택 해제
              </button>
              <button
                type="button"
                onClick={() => onMoveToBin?.()}
                className="rounded bg-amber-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-amber-700 dark:bg-amber-600 dark:hover:bg-amber-500"
              >
                휴지통으로 이동
              </button>
            </>
          ) : null}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full table-fixed border-collapse text-center text-sm">
          <thead>
            <tr className="sticky top-0 z-10 bg-zinc-100 dark:bg-zinc-800">
              {showCheckboxes && (
                <th className="w-10 shrink-0 border border-zinc-200 px-1 py-1.5 text-center align-middle">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    ref={(el) => {
                      if (el) el.indeterminate = someSelected && !allSelected;
                    }}
                    onChange={(e) => onToggleSelectAll?.(e.target.checked)}
                    className="h-4 w-4 rounded border-zinc-300"
                    aria-label="전체 선택"
                  />
                </th>
              )}
              {columns.map((col) => (
                <th
                  key={col}
                  className="w-28 max-w-28 break-words border border-zinc-200 px-2 py-1.5 text-center align-middle font-medium text-zinc-700 dark:border-zinc-700 dark:text-zinc-300"
                >
                  <span className="inline-block text-xs leading-tight whitespace-pre-line">
                    {labels[col] ?? col}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {flatRows.filter((row) => row.id != null).map((row, idx) => {
              const studentId = String(row["user_studentId"] ?? "").trim();
              const isDuplicate = duplicateStudentIds.has(studentId);
              return (
              <tr
                key={row.id ?? idx}
                className={
                  isDuplicate
                    ? "bg-amber-50 hover:bg-amber-100/90 dark:bg-amber-950/40 dark:hover:bg-amber-900/50"
                    : "bg-white hover:bg-zinc-50 dark:bg-zinc-900 dark:hover:bg-zinc-800/80"
                }
              >
                {showCheckboxes && (
                  <td className="w-10 shrink-0 border border-zinc-200 px-1 py-1.5 align-middle">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(row.id as string)}
                      onChange={(e) => onToggleSelect?.(row.id as string, e.target.checked)}
                      className="h-4 w-4 rounded border-zinc-300"
                      aria-label={`행 선택 ${row.id}`}
                    />
                  </td>
                )}
                {columns.map((col) => {
                  const raw = row[col];
                  const display =
                    col === "completedAt"
                      ? formatCompletedAt(raw)
                      : cellValue(raw);
                  return (
                    <td
                      key={col}
                      className="w-28 max-w-28 border border-zinc-200 px-2 py-1.5 align-middle text-center text-zinc-600 dark:border-zinc-700 dark:text-zinc-400"
                      title={display}
                    >
                      <span className="block truncate text-xs">
                        {display || "—"}
                      </span>
                    </td>
                  );
                })}
              </tr>
            );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function TrashTable({
  rows,
  collectionName,
  onRestore,
  onDelete,
  onMainRefresh,
}: {
  rows: FirestoreRow[];
  collectionName: string;
  onRestore: () => void;
  onDelete: () => void;
  onMainRefresh: () => void;
}) {
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const flatRows = rows.map(flattenRow);
  const db = getFirestoreDb();

  const handleRestore = async (id: string) => {
    if (!db) return;
    setLoadingId(id);
    try {
      await restoreDocsFromBin(db, collectionName, [id]);
      onRestore();
      onMainRefresh();
    } finally {
      setLoadingId(null);
    }
  };

  const handlePermanentDelete = async (id: string) => {
    if (!db) return;
    setLoadingId(id);
    try {
      await permanentDeleteFromBin(db, collectionName, [id]);
      onDelete();
      setConfirmDelete(null);
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <>
      <div className="overflow-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="bg-zinc-100 dark:bg-zinc-800">
              <th className="border border-zinc-200 px-3 py-2 font-medium">학번</th>
              <th className="border border-zinc-200 px-3 py-2 font-medium">이름</th>
              <th className="border border-zinc-200 px-3 py-2 font-medium">입력시간</th>
              <th className="w-32 border border-zinc-200 px-2 py-2 text-center">작업</th>
            </tr>
          </thead>
          <tbody>
            {flatRows.map((row) => (
              <tr
                key={row.id}
                className="border-b border-zinc-200 bg-white dark:bg-zinc-900 dark:border-zinc-700"
              >
                <td className="border border-zinc-200 px-3 py-2">
                  {cellValue(row["user_studentId"] ?? row["studentId"]) || "—"}
                </td>
                <td className="border border-zinc-200 px-3 py-2">
                  {cellValue(row["displayName"] ?? row["user_displayName"]) || "—"}
                </td>
                <td className="border border-zinc-200 px-3 py-2">
                  {formatCompletedAt(row["completedAt"]) || "—"}
                </td>
                <td className="border border-zinc-200 px-2 py-2">
                  <div className="flex flex-wrap justify-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleRestore(row.id as string)}
                      disabled={loadingId !== null}
                      className="rounded bg-blue-100 px-2 py-1 text-xs font-medium text-blue-800 hover:bg-blue-200 dark:bg-blue-900/50 dark:text-blue-200 dark:hover:bg-blue-800"
                    >
                      복원
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(row.id as string)}
                      disabled={loadingId !== null}
                      className="rounded bg-red-100 px-2 py-1 text-xs font-medium text-red-800 hover:bg-red-200 dark:bg-red-900/50 dark:text-red-200 dark:hover:bg-red-800"
                    >
                      완전삭제
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="rounded-lg bg-white p-4 shadow-xl dark:bg-zinc-800">
            <p className="mb-4 text-sm text-zinc-700 dark:text-zinc-300">
              선택한 항목을 완전히 삭제하면 복구할 수 없습니다. 계속할까요?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="rounded bg-zinc-200 px-3 py-1.5 text-sm font-medium dark:bg-zinc-700"
              >
                취소
              </button>
              <button
                type="button"
                onClick={() => handlePermanentDelete(confirmDelete)}
                disabled={loadingId !== null}
                className="rounded bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700"
              >
                완전 삭제
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default function MainDashboard() {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [surveyRows, setSurveyRows] = useState<FirestoreRow[]>([]);
  const [survey2Rows, setSurvey2Rows] = useState<FirestoreRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [firebaseError, setFirebaseError] = useState<string | null>(null);
  const [activePanel, setActivePanel] = useState<PanelId>("surveys");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [dataVersion, setDataVersion] = useState(0);
  const [binDataVersion, setBinDataVersion] = useState(0);
  const [confirmMove, setConfirmMove] = useState<{ ids: string[]; collection: string } | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [surveyBinRows, setSurveyBinRows] = useState<FirestoreRow[]>([]);
  const [survey2BinRows, setSurvey2BinRows] = useState<FirestoreRow[]>([]);
  const [loadingTrash, setLoadingTrash] = useState(false);

  const currentRows = activePanel === "surveys" ? surveyRows : survey2Rows;

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setSelectedIds(new Set());
  }, [activePanel]);

  useEffect(() => {
    if (!mounted) return;
    if (!isLoggedIn()) {
      router.replace("/");
      return;
    }

    if (!isFirebaseConfigured) {
      fetch("/api/check-env")
        .then((res) => res.json())
        .then(
          (data: {
            firebaseConfigured: boolean;
            apiKeySet: boolean;
            projectIdSet?: boolean;
          }) => {
            if (data.firebaseConfigured) {
              setFirebaseError(
                "서버에는 환경 변수가 설정되어 있습니다. 브라우저에 반영되려면 개발 서버를 한 번 끄고 다시 실행한 뒤 이 페이지를 새로고침하세요."
              );
            } else {
              const missing: string[] = [];
              if (!data.apiKeySet) missing.push("NEXT_PUBLIC_FIREBASE_API_KEY");
              if (!data.projectIdSet)
                missing.push("NEXT_PUBLIC_FIREBASE_PROJECT_ID");
              setFirebaseError(
                `환경 변수가 서버에서 읽히지 않습니다. .env.local에 다음을 확인하세요: ${missing.join(", ")}. 저장 후 개발 서버를 재시작하세요.`
              );
            }
          }
        )
        .catch(() => {
          setFirebaseError(
            "Firebase 환경 변수가 설정되지 않았습니다. .env.local에 NEXT_PUBLIC_FIREBASE_API_KEY, NEXT_PUBLIC_FIREBASE_PROJECT_ID를 넣은 뒤 개발 서버를 재시작하세요."
          );
        });
      setLoading(false);
      return;
    }

    const db = getFirestoreDb();
    if (!db) {
      setFirebaseError("Firebase에 연결할 수 없습니다.");
      setLoading(false);
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setLoading(false);
      setFirebaseError(
        "데이터를 불러오는 데 시간이 너무 걸립니다. Firestore 규칙과 네트워크를 확인하세요."
      );
    }, LOAD_TIMEOUT_MS);

    Promise.all([
      fetchUsersMap(db),
      fetchCollectionWithFallback(db, "surveys", ["survey", "Survey"]),
      fetchCollection(db, "survey2"),
    ])
      .then(([usersMap, survey, survey2]) => {
        setSurveyRows(joinUsers(survey, usersMap));
        setSurvey2Rows(joinUsers(survey2, usersMap));
        setFirebaseError(null);
      })
      .catch((err) => {
        setFirebaseError(err?.message ?? "데이터를 불러오지 못했습니다.");
      })
      .finally(() => {
        window.clearTimeout(timeoutId);
        setLoading(false);
      });
  }, [mounted, router, dataVersion]);

  const handleLogout = () => {
    setLoggedIn(false);
    router.replace("/");
    router.refresh();
  };

  useEffect(() => {
    if (activePanel !== "trash" || !getFirestoreDb()) return;
    const db = getFirestoreDb()!;
    setLoadingTrash(true);
    Promise.all([
      fetchUsersMap(db),
      fetchCollection(db, "surveys_bin"),
      fetchCollection(db, "survey2_bin"),
    ])
      .then(([usersMap, surveyBin, survey2Bin]) => {
        setSurveyBinRows(joinUsers(surveyBin, usersMap));
        setSurvey2BinRows(joinUsers(survey2Bin, usersMap));
      })
      .catch(() => {
        setSurveyBinRows([]);
        setSurvey2BinRows([]);
      })
      .finally(() => setLoadingTrash(false));
  }, [activePanel, binDataVersion]);

  const handleToggleSelect = useCallback((id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  const handleToggleSelectAll = useCallback((checked: boolean) => {
    if (checked && currentRows.length > 0) {
      const flat = currentRows.map(flattenRow);
      setSelectedIds(new Set(flat.map((r) => r.id as string)));
    } else {
      setSelectedIds(new Set());
    }
  }, [currentRows]);

  const handleMoveToBin = useCallback(() => {
    const ids = Array.from(selectedIds);
    const collection = activePanel === "surveys" ? "surveys" : "survey2";
    setConfirmMove({ ids, collection });
  }, [selectedIds, activePanel]);

  const confirmMoveToBin = useCallback(async () => {
    if (!confirmMove) return;
    const db = getFirestoreDb();
    if (!db) return;
    setActionLoading(true);
    try {
      await moveDocsToBin(db, confirmMove.collection, confirmMove.ids);
      setDataVersion((v) => v + 1);
      setSelectedIds(new Set());
      setConfirmMove(null);
    } catch (err) {
      setFirebaseError(err instanceof Error ? err.message : "휴지통으로 이동하지 못했습니다.");
    } finally {
      setActionLoading(false);
    }
  }, [confirmMove]);

  if (!mounted || !isLoggedIn()) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-100 dark:bg-zinc-950">
        <p className="text-zinc-500">로딩 중...</p>
      </div>
    );
  }

  const renderRightPanel = () => {
    if (activePanel === "trash") {
      return (
        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-auto p-4">
          <section className="rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            <h2 className="border-b border-zinc-200 px-4 py-3 text-sm font-semibold text-zinc-700 dark:border-zinc-800 dark:text-zinc-300">
              과학에 대한 태도 (휴지통)
            </h2>
            {loadingTrash ? (
              <div className="p-8 text-center text-zinc-500">불러오는 중...</div>
            ) : surveyBinRows.length === 0 ? (
              <div className="p-8 text-center text-zinc-500">비어 있음</div>
            ) : (
              <TrashTable
                rows={surveyBinRows}
                collectionName="surveys"
                onRestore={() => setBinDataVersion((v) => v + 1)}
                onDelete={() => setBinDataVersion((v) => v + 1)}
                onMainRefresh={() => setDataVersion((v) => v + 1)}
              />
            )}
          </section>
          <section className="rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            <h2 className="border-b border-zinc-200 px-4 py-3 text-sm font-semibold text-zinc-700 dark:border-zinc-800 dark:text-zinc-300">
              AI활용에 대한 인식 (휴지통)
            </h2>
            {loadingTrash ? (
              <div className="p-8 text-center text-zinc-500">불러오는 중...</div>
            ) : survey2BinRows.length === 0 ? (
              <div className="p-8 text-center text-zinc-500">비어 있음</div>
            ) : (
              <TrashTable
                rows={survey2BinRows}
                collectionName="survey2"
                onRestore={() => setBinDataVersion((v) => v + 1)}
                onDelete={() => setBinDataVersion((v) => v + 1)}
                onMainRefresh={() => setDataVersion((v) => v + 1)}
              />
            )}
          </section>
        </div>
      );
    }
    if (activePanel === "surveys") {
      return (
        <div className="min-h-0 flex-1 overflow-auto">
          <DataTable
            title="과학에 대한 태도"
            rows={surveyRows}
            loading={loading}
            showCheckboxes
            selectedIds={selectedIds}
            onToggleSelect={handleToggleSelect}
            onToggleSelectAll={handleToggleSelectAll}
            onDeselectAll={() => setSelectedIds(new Set())}
            onMoveToBin={handleMoveToBin}
          />
        </div>
      );
    }
    return (
      <div className="min-h-0 flex-1 overflow-auto">
        <DataTable
          title="AI활용에 대한 인식"
          rows={survey2Rows}
          loading={loading}
          columnLabels={SURVEY2_COLUMN_LABELS}
          showCheckboxes
          selectedIds={selectedIds}
          onToggleSelect={handleToggleSelect}
          onToggleSelectAll={handleToggleSelectAll}
          onDeselectAll={() => setSelectedIds(new Set())}
          onMoveToBin={handleMoveToBin}
        />
      </div>
    );
  };

  return (
    <div className="flex min-h-screen bg-zinc-100 dark:bg-zinc-950">
      {/* 왼쪽 사이드바 */}
      <aside className="flex w-56 shrink-0 flex-col border-r border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
          <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
            설문 데이터
          </span>
          <button
            type="button"
            onClick={handleLogout}
            className="rounded px-2 py-1 text-xs text-zinc-500 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-300"
          >
            로그아웃
          </button>
        </div>
        <nav className="flex flex-1 flex-col gap-0.5 p-2">
          {SIDEBAR_ITEMS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActivePanel(id)}
              className={`flex items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                activePanel === id
                  ? id === "trash"
                    ? "bg-zinc-200 text-zinc-800 dark:bg-zinc-700 dark:text-zinc-100"
                    : "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200"
                  : "text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
              }`}
            >
              {id === "trash" && <span aria-hidden>🗑️</span>}
              {label}
            </button>
          ))}
        </nav>
      </aside>

      {/* 오른쪽 패널: 엑셀 스타일 테이블 */}
      <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {firebaseError && (
          <div className="shrink-0 border-b border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
            {firebaseError}
          </div>
        )}
        <div className="flex min-h-0 flex-1 flex-col overflow-auto p-4">
          <div className="flex min-h-0 flex-1 flex-col">
            {renderRightPanel()}
          </div>
        </div>
      </main>

      {confirmMove && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="rounded-lg bg-white p-4 shadow-xl dark:bg-zinc-800">
            <p className="mb-4 text-sm text-zinc-700 dark:text-zinc-300">
              선택한 {confirmMove.ids.length}건을 휴지통으로 보낼까요?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmMove(null)}
                disabled={actionLoading}
                className="rounded bg-zinc-200 px-3 py-1.5 text-sm font-medium dark:bg-zinc-700"
              >
                취소
              </button>
              <button
                type="button"
                onClick={confirmMoveToBin}
                disabled={actionLoading}
                className="rounded bg-amber-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-amber-700"
              >
                {actionLoading ? "이동 중…" : "휴지통으로 이동"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
