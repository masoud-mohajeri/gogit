import { Suspense, lazy, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Copy, Check, FileCode2, GitCommitHorizontal } from "lucide-react";
import { CopyButton } from "@mantine/core";
import { get, type Row, type Detail } from "./api";
import { Split } from "./prefs";
const Patch = lazy(() => import("./Patch"));
export function CopyHash({ hash }: { hash: string }) {
  return (
    <CopyButton value={hash}>
      {({ copied, copy }) => (
        <button onClick={copy} title="Copy commit hash">
          {copied ? <Check /> : <Copy />}
        </button>
      )}
    </CopyButton>
  );
}
export function Inspector({
  row,
  base,
  path,
  onHistory,
}: {
  row: Row;
  base: string;
  path: string;
  onHistory: (p: string) => void;
}) {
  const [picked, select] = useState<number>();
  const { data, error } = useQuery({
    queryKey: ["detail", row.Hash, base],
    queryFn: ({ signal }) =>
      get<Detail>("commits/" + row.Hash + "?base=" + base, signal),
  });
  const index =
    picked ??
    Math.max(
      0,
      data?.Files.findIndex((f) => f.Path === path || f.Old === path) ?? 0,
    );
  const file = data?.Files[index];
  const diff = useQuery({
    queryKey: ["diff", row.Hash, index, base],
    enabled: !!file,
    gcTime: 30000,
    queryFn: ({ signal }) =>
      get<string>(
        "diff?hash=" + row.Hash + "&file=" + index + "&base=" + base,
        signal,
      ),
  });
  return (
    <section className="inspector">
      <div className="filesPanel">
        <div className="bar">
          <GitCommitHorizontal />
          <b>{base ? "Compare" : "Commit"}</b>
          <code title={row.Hash}>{row.Hash.slice(0, 9)}</code>
          <CopyHash hash={row.Hash} />
        </div>
        <div className="message">
          <b>{data?.Message || row.Subject}</b>
          {!base && (
            <small>
              {row.Author} · {new Date(row.Time * 1000).toLocaleString()}
            </small>
          )}
          {!base && (row.Parents?.length ?? 0) > 1 && (
            <small>Compared with first parent</small>
          )}
        </div>
        <div className="section">
          Changed files <em>{data?.Files.length}</em>
        </div>
        <div className="scroll">
          {error?.message}
          {data?.Files.map((f, i) => (
            <button
              key={i}
              title={f.Old ? f.Old + " → " + f.Path : f.Path}
              className={index === i ? "chosen" : ""}
              onClick={() => select(i)}
            >
              <span className={"status " + f.Status}>{f.Status}</span>
              <code className="filePath">
                <bdi>{f.Path}</bdi>
              </code>
            </button>
          ))}
        </div>
      </div>
      <Split panel="files" />
      <DiffView
        key={file?.Path}
        hash={file?.Status === "D" ? undefined : row.Hash}
        raw={diff.data}
        path={file?.Path}
        onHistory={onHistory}
        error={
          error?.message ||
          diff.error?.message ||
          (data && !file ? "No changed files" : undefined)
        }
      />
    </section>
  );
}
export function DiffView({
  raw,
  hash,
  path,
  error,
  onHistory,
}: {
  raw?: string;
  hash?: string;
  path?: string;
  error?: string;
  onHistory: (p: string) => void;
}) {
  const [blame, setBlame] = useState(false);
  const hunk = raw?.search(/^@@ /m) ?? -1;
  const patch = hunk >= 0 ? raw?.slice(hunk) : raw;
  const lines = patch?.split("\n") ?? [];
  const large = lines.length > 10000 || lines.some((l) => l.length > 12000);
  return (
    <div className="diff">
      <div className="bar">
        <FileCode2 />
        <code className="filePath" title={path}>
          <bdi>{path || "Diff"}</bdi>
        </code>
        <span className="grow" />
        {hash && path && (
          <button
            aria-pressed={blame}
            className="historyLink"
            onClick={() => setBlame(!blame)}
          >
            {blame ? "Diff" : "Blame"}
          </button>
        )}
        {path && (
          <button className="historyLink" onClick={() => onHistory(path)}>
            File history
          </button>
        )}
        {patch && (
          <span className="diffStats">
            <b className="A">
              +{lines.filter((l) => /^\+/.test(l) && hunk >= 0).length}
            </b>
            <b className="D">
              −{lines.filter((l) => /^-/.test(l) && hunk >= 0).length}
            </b>
          </span>
        )}
      </div>
      {blame && path && hash ? (
        <Blame path={path} hash={hash} />
      ) : patch && !large ? (
        <Suspense fallback={<center>Loading viewer…</center>}>
          <Patch text={patch} />
        </Suspense>
      ) : (
        <center>
          {large
            ? "Patch too large for interactive display"
            : error || (raw === "" ? "No textual changes" : "Loading patch…")}
        </center>
      )}
    </div>
  );
}
interface Annotation {
  Hash: string;
  Author: string;
  Subject: string;
  Text: string;
}
function Blame({ path, hash }: { path: string; hash: string }) {
  const { data, error } = useQuery({
    queryKey: ["blame", hash, path],
    gcTime: 30000,
    queryFn: ({ signal }) =>
      get<Annotation[]>("blame?" + new URLSearchParams({ path, hash }), signal),
  });
  if (!data?.length)
    return (
      <center>
        {error?.message || (data ? "Empty file" : "Loading annotations…")}
      </center>
    );
  return (
    <div className="scroll blame">
      {data.map((line, i) => (
        <div key={i}>
          <code title={line.Subject}>{line.Hash.slice(0, 8)}</code>
          <span title={line.Author}>{line.Author}</span>
          <code>{i + 1}</code>
          <code>{line.Text}</code>
        </div>
      ))}
    </div>
  );
}
