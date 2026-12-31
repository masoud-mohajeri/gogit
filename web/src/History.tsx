import { useEffect, useMemo, useRef, useState } from "react";
import { useClipboard } from "@mantine/hooks";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  GitBranch,
  Tag,
  Cloud,
  Search,
  GitCommitHorizontal,
  Copy,
  GitCompare,
  PanelBottom,
  GitGraph,
} from "lucide-react";
import { type Ref, type Page, get } from "./api";
import { Graph } from "./Graph";
import { Inspector } from "./Inspector";
import { Split } from "./prefs";

const rowHeight = 34;
const overscan = 12;

export function relative(time: number) {
  const seconds = Math.round(Date.now() / 1000 - time);
  if (seconds < 0) return new Date(time * 1000).toLocaleDateString();
  if (seconds < 60) return "just now";
  for (const [n, u] of [
    [31536000, "y"],
    [2592000, "mo"],
    [86400, "d"],
    [3600, "h"],
    [60, "m"],
  ] as const)
    if (seconds >= n) return Math.floor(seconds / n) + u + " ago";
}
export function History({
  refs,
  head,
  tip,
  query,
  path,
  follow,
  onHistory,
}: {
  path: string;
  follow: boolean;
  onHistory: (path: string) => void;
  refs: Ref[];
  head: string;
  tip: string;
  query: string;
}) {
  const clipboard = useClipboard();
  const filtered = !!query || !!path;
  const view = useRef<HTMLDivElement>(null);
  const [selected, set] = useState<string[]>([]);
  const [menu, show] = useState<{ hash: string; x: number; y: number }>();
  const {
    data,
    error,
    hasNextPage,
    fetchNextPage,
    isFetching,
    isPending,
    isFetchingNextPage,
  } = useInfiniteQuery({
    queryKey: ["graph", tip, query, path, follow],
    initialPageParam: "",
    queryFn: ({ pageParam, signal }) =>
      get<Page>(
        "graph?" +
          new URLSearchParams({
            cursor: pageParam,
            tip,
            q: query,
            path,
            follow: String(follow),
          }),
        signal,
      ),
    getNextPageParam: (last) => last.Next || undefined,
    gcTime: 30000,
  });
  const rows = useMemo(() => data?.pages.flatMap((p) => p.Rows) ?? [], [data]);
  const labels = useMemo(() => {
    const map = new Map<string, Ref[]>();
    for (const ref of refs) {
      const list = map.get(ref.Hash) ?? [];
      list.push(ref);
      map.set(ref.Hash, list);
    }
    return map;
  }, [refs]);
  const max = useMemo(
    () =>
      rows.reduce(
        (n, r) =>
          Math.max(
            n,
            r.Column,
            ...(r.Edges ?? []).map((e) => Math.max(e.From, e.To)),
          ),
        0,
      ),
    [rows],
  );
  const idx = Math.max(
    0,
    rows.findIndex((r) => r.Hash === selected.at(-1)),
  );
  const current = rows[idx];
  const base =
    selected.length > 1 && selected.at(-1) === current?.Hash ? selected[0] : "";
  const virtual = useVirtualizer({
    count: rows.length,
    getScrollElement: () => view.current,
    estimateSize: () => rowHeight,
    overscan,
  });
  const items = virtual.getVirtualItems();
  function loadNearEnd(list: HTMLDivElement) {
    if (!hasNextPage || isFetching || error || list.scrollTop <= 0) return;
    const remaining = list.scrollHeight - list.clientHeight - list.scrollTop;
    if (remaining <= overscan * rowHeight)
      void fetchNextPage({ cancelRefetch: false });
  }
  useEffect(() => {
    if (!menu) return;
    const dismiss = (e: Event) => {
      if (!(e.target instanceof Element && e.target.closest(".context")))
        show(undefined);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [menu]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") {
        show(undefined);
        return;
      }
      if (
        document.activeElement?.closest(
          "[role=dialog],.context,[role=separator]",
        ) ||
        e.target instanceof HTMLSelectElement ||
        (e.key === "Enter" &&
          e.target instanceof HTMLButtonElement &&
          !e.target.classList.contains("row")) ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        !current
      )
        return;
      const delta =
        e.key === "ArrowDown"
          ? 1
          : e.key === "ArrowUp"
            ? -1
            : e.key === "Enter"
              ? 0
              : null;
      if (delta === null || !rows[idx + delta]) return;
      e.preventDefault();
      set([rows[idx + delta].Hash]);
      virtual.scrollToIndex(idx + delta);
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [idx, rows, current, virtual]);
  return (
    <div
      className="workspace"
      onClick={() => show(undefined)}
      style={
        {
          "--lanes": 40 + max * 16 + "px",
        } as React.CSSProperties
      }
    >
      <section className={filtered ? "table filtered" : "table"}>
        <div className="grid columns">
          <span>{filtered ? <Search /> : "Graph"}</span>
          <span>Commit message</span>
          <span>Author</span>
          <span>Hash</span>
          <span>Date</span>
        </div>
        <div
          className="scroll"
          ref={view}
          onScroll={(e) => {
            if (menu) show(undefined);
            loadNearEnd(e.currentTarget);
          }}
        >
          <div style={{ height: virtual.getTotalSize(), position: "relative" }}>
            {items.map((v) => {
              const r = rows[v.index],
                isHead = r.Hash === head;
              const decorations = labels.get(r.Hash) ?? [];
              const active =
                r.Hash === current.Hash || selected.includes(r.Hash);
              return (
                <button
                  key={r.Hash}
                  aria-pressed={active}
                  className={"grid row " + (active ? "chosen" : "")}
                  style={{ transform: "translateY(" + v.start + "px)" }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    set([r.Hash]);
                    show({
                      hash: r.Hash,
                      x: Math.max(6, Math.min(innerWidth - 218, e.clientX)),
                      y: Math.max(6, Math.min(innerHeight - 134, e.clientY)),
                    });
                  }}
                  onClick={(e) => {
                    if (e.shiftKey) {
                      const range = rows
                        .slice(
                          Math.min(idx, v.index),
                          Math.max(idx, v.index) + 1,
                        )
                        .map((x) => x.Hash);
                      set(idx > v.index ? range.reverse() : range);
                    } else if (e.metaKey || e.ctrlKey) {
                      const prev = selected.length ? selected : [current.Hash];
                      set(
                        prev.includes(r.Hash)
                          ? prev.filter((h) => h !== r.Hash)
                          : [...prev, r.Hash],
                      );
                    } else set([r.Hash]);
                  }}
                >
                  {filtered ? (
                    <GitCommitHorizontal />
                  ) : (
                    <Graph row={r} head={isHead} />
                  )}
                  <span
                    className={
                      decorations.length > 1 ? "subject multiple" : "subject"
                    }
                    title={decorations.map((d) => d.Name).join(", ")}
                  >
                    {isHead && <i className="head">HEAD</i>}
                    {decorations.length > 1 && (
                      <i className="moreRefs compactRefs">
                        {decorations.length} refs
                      </i>
                    )}
                    {decorations.slice(0, 2).map((l) => (
                      <i
                        key={l.Kind + l.Name}
                        title={l.Name}
                        className={l.Kind}
                      >
                        {l.Kind === "tags" ? (
                          <Tag />
                        ) : l.Kind === "heads" ? (
                          <GitBranch />
                        ) : (
                          <Cloud />
                        )}
                        <span>{l.Name}</span>
                      </i>
                    ))}
                    {decorations.length > 2 && (
                      <i
                        className="moreRefs"
                        title={decorations
                          .slice(2)
                          .map((d) => d.Name)
                          .join(", ")}
                      >
                        +{decorations.length - 2}
                      </i>
                    )}
                    <span className="summaryText" title={r.Subject}>
                      {r.Subject || "(no subject)"}
                    </span>
                  </span>
                  <span title={r.Author}>{r.Author}</span>
                  <code
                    className="copyHash"
                    title={"Copy " + r.Hash}
                    onClick={(e) => {
                      e.stopPropagation();
                      clipboard.copy(r.Hash);
                    }}
                  >
                    {r.Hash.slice(0, 8)}
                  </code>
                  <span title={new Date(r.Time * 1000).toLocaleString()}>
                    {relative(r.Time)}
                  </span>
                </button>
              );
            })}
          </div>
          {error ? (
            <center>{error.message}</center>
          ) : isPending || isFetchingNextPage ? (
            <center>Loading history…</center>
          ) : (
            !rows.length && (
              <div className="emptyState">
                {filtered ? <Search /> : <GitGraph />}
                <b>{filtered ? "No matching commits" : "No commits yet"}</b>
                <small>
                  {query
                    ? "Try another commit message."
                    : path
                      ? "No history found for this path."
                      : "New commits will appear here."}
                </small>
              </div>
            )
          )}
        </div>
      </section>
      {current && (
        <>
          <Split panel="bottom" />
          <Inspector
            key={base + current.Hash}
            base={base}
            row={current}
            path={path}
            onHistory={onHistory}
          />
        </>
      )}
      {(clipboard.copied || clipboard.error) && (
        <div role="status" className="toast">
          {clipboard.error ? "Clipboard unavailable" : "Full hash copied"}
        </div>
      )}
      {menu && (
        <div className="context" style={{ top: menu.y, left: menu.x }}>
          <button onClick={() => clipboard.copy(menu.hash)}>
            <Copy />
            Copy hash
          </button>
          <button
            disabled={!head || head === menu.hash}
            onClick={() => set([head, menu.hash])}
          >
            <GitCompare />
            Compare with HEAD
          </button>
          <button onClick={() => set([menu.hash])}>
            <PanelBottom />
            View details
          </button>
        </div>
      )}
    </div>
  );
}
