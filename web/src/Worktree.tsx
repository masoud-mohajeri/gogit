import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Modal } from "@mantine/core";
import {
  Plus,
  Minus,
  GitCommitHorizontal,
  Files,
  ShieldCheck,
} from "lucide-react";
import { get, post, type Status, type Detail } from "./api";
import { DiffView } from "./Inspector";
import { Split } from "./prefs";

type Mode = "simple" | "amend" | "fixup";
interface Props {
  readonly: boolean;
  onHistory: (path: string) => void;
  refresh: () => void;
}
export function Worktree({ readonly, onHistory, refresh }: Props) {
  const client = useQueryClient();
  const [trusted, trust] = useState(false);
  const [selected, pick] = useState("");
  const [mode, setMode] = useState<Mode>("simple");
  const [draft, edit] = useState("");
  const [amend, setAmend] = useState<{ head: string; text: string }>();
  const [target, setTarget] = useState("");
  const [confirm, ask] = useState<string>();
  const [notice, notify] = useState("");
  const { data, error } = useQuery({
    queryKey: ["status"],
    queryFn: ({ signal }) => get<Status>("status", signal),
    refetchInterval: 4000,
  });
  const head = data?.Head ?? "";
  const previous = useQuery({
    queryKey: ["detail", head],
    enabled: mode === "amend" && !!head,
    queryFn: ({ signal }) => get<Detail>("commits/" + head, signal),
  });
  const message =
    mode === "amend"
      ? amend?.head === head
        ? amend.text
        : (previous.data?.Message ?? "")
      : draft;
  const groups = (["index", "work"] as const).map((side) => ({
    side,
    items: (data?.Files ?? []).flatMap((file) => {
      const status = side === "index" ? file.Index : file.Work;
      return status ? [{ file, status, side, id: side + ":" + file.Path }] : [];
    }),
  }));
  const all = groups.flatMap((g) => g.items);
  const current = all.find((x) => x.id === selected) ?? all[0];
  const path = current?.file.Path;
  const version = data?.Version ?? "";
  const diff = useQuery({
    queryKey: ["work-diff", current?.id, version],
    enabled: !!current,
    gcTime: 5000,
    queryFn: ({ signal }) =>
      get<string>(
        "work-diff?" +
          new URLSearchParams({
            version,
            side: current.side,
            path: current.file.Path,
          }),
        signal,
      ),
  });
  const mutation = useMutation({
    mutationFn: ({
      action,
      body,
    }: {
      action: string;
      body: Record<string, unknown>;
    }) => post(action, body),
    onMutate: () => notify(""),
    onSuccess: (_, vars) => {
      if (vars.action === "commit") {
        notify(
          mode === "amend"
            ? "Commit amended. Previous HEAD saved."
            : mode === "fixup"
              ? "Fixup created. Use autosquash to fold it in."
              : "Commit created.",
        );
        edit("");
        setTarget("");
        setAmend(undefined);
        setMode("simple");
      } else
        pick(
          (vars.action === "stage" ? "index" : "work") + ":" + vars.body.Path,
        );
    },
    onSettled: async () => {
      refresh();
      await client.invalidateQueries({ queryKey: ["status"] });
    },
  });
  if (!data) return <center>{error?.message || "Reading changes…"}</center>;
  const blocked = !!error || data.Files.some((f) => f.Conflict);
  const disabled = blocked || mutation.isPending || !trusted || readonly;
  const staged = groups[0].items.length;
  const canCommit =
    !disabled &&
    (staged > 0 || (mode === "amend" && head)) &&
    (mode === "fixup" ? /^[a-f0-9]{4,64}$/i.test(target) : message.trim());
  function stage(action: string, path?: string, partial = false) {
    const needsConfirmation = !path || partial;
    if (
      needsConfirmation &&
      !window.confirm(
        (action.startsWith("unstage") ? "Unstage" : "Stage") +
          " " +
          (path || "all listed files") +
          "? This replaces index entries. Changes stored only in the index can be lost.",
      )
    )
      return;
    mutation.mutate({
      action,
      body: { Version: version, Path: path, Confirm: needsConfirmation },
    });
  }
  const commit = (snapshot: string) => {
    ask(undefined);
    mutation.mutate({
      action: "commit",
      body: {
        Version: snapshot,
        Mode: mode,
        Message: mode === "fixup" ? "" : message,
        Target: target,
        Confirm: mode === "amend",
      },
    });
  };
  return (
    <>
      <div className="tools">
        <Files />
        <b>Working tree</b>
        <em>{data.Files.length} changed</em>
        <span className="grow" />
        {!readonly && !trusted && (
          <button className="enable" onClick={() => ask("trust")}>
            <ShieldCheck />
            Enable Git writes
          </button>
        )}
      </div>
      <section className="changes">
        <div className="filesPanel">
          <div className="scroll changeList">
            {groups.map(({ side, items }) => (
              <div key={side}>
                <div className="section">
                  {side === "index" ? "Staged" : "Unstaged & untracked"}
                  <em>{items.length}</em>
                  {!readonly && items.length > 0 && (
                    <button
                      disabled={disabled}
                      className="batch"
                      onClick={() =>
                        stage(side === "index" ? "unstage-all" : "stage-all")
                      }
                    >
                      {side === "index" ? "Unstage all" : "Stage all"}
                    </button>
                  )}
                </div>
                {!items.length && (
                  <small>
                    {side === "index"
                      ? "No staged files"
                      : "No unstaged changes"}
                  </small>
                )}
                {items.map(({ file, status, id }) => {
                  const action = side === "index" ? "unstage" : "stage";
                  return (
                    <div
                      key={id}
                      className={
                        "change " + (id === current?.id ? "chosen" : "")
                      }
                    >
                      <button
                        onClick={() => pick(id)}
                        title={
                          file.Old ? file.Old + " → " + file.Path : file.Path
                        }
                      >
                        <span className={"status " + status}>{status}</span>
                        <code className="filePath">
                          <bdi>{file.Path}</bdi>
                        </code>
                      </button>
                      {!readonly && (
                        <button
                          disabled={disabled}
                          title={action + " " + file.Path}
                          onClick={() =>
                            stage(
                              action,
                              file.Path,
                              !!file.Index && !!file.Work,
                            )
                          }
                        >
                          {side === "index" ? <Minus /> : <Plus />}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          {blocked && (
            <p role="alert">
              {error?.message || "Resolve conflicts before committing."}
            </p>
          )}
          {!readonly && (
            <div className="composer">
              <div className="modes">
                {(["simple", "amend", "fixup"] as const).map((m, i) => (
                  <button
                    key={m}
                    disabled={mutation.isPending || (!head && i > 0)}
                    aria-pressed={mode === m}
                    className={mode === m ? "chosen" : ""}
                    onClick={() => setMode(m)}
                  >
                    {["Simple", "Amend", "Fixup"][i]}
                  </button>
                ))}
              </div>
              {mode === "fixup" ? (
                <>
                  <textarea
                    rows={2}
                    className="targetHash"
                    spellCheck={false}
                    aria-label="Target commit hash"
                    placeholder="Target commit hash"
                    value={target}
                    disabled={mutation.isPending}
                    onChange={(e) => setTarget(e.target.value.trim())}
                  />
                  <small>Creates a fixup commit for later autosquash.</small>
                </>
              ) : (
                <textarea
                  aria-label="Commit message"
                  placeholder="Commit message"
                  value={message}
                  disabled={
                    mutation.isPending || (mode === "amend" && !previous.data)
                  }
                  onChange={(e) =>
                    mode === "amend"
                      ? setAmend({ head, text: e.target.value })
                      : edit(e.target.value)
                  }
                />
              )}
              {mode === "amend" && previous.error && (
                <p role="alert">{previous.error.message}</p>
              )}
              {mutation.error && <p role="alert">{mutation.error.message}</p>}
              {notice && <small role="status">{notice}</small>}
              <button
                className="primary"
                disabled={!canCommit}
                onClick={() =>
                  mode === "amend" ? ask(version) : commit(version)
                }
              >
                <GitCommitHorizontal />
                {mutation.isPending
                  ? "Running Git…"
                  : mode === "amend"
                    ? "Amend HEAD"
                    : mode === "fixup"
                      ? "Create fixup"
                      : "Commit staged"}{" "}
                · {staged}
              </button>
            </div>
          )}
        </div>
        <Split panel="files" />
        <DiffView
          path={path}
          raw={diff.data}
          error={
            diff.error?.message || (!current ? "Working tree clean" : undefined)
          }
          onHistory={onHistory}
        />
      </section>
      <Modal
        classNames={{ body: "confirmation" }}
        opened={!!confirm}
        centered
        onClose={() => ask(undefined)}
        title={
          confirm === "trust"
            ? "Trust this repository?"
            : "Replace the latest commit?"
        }
      >
        {confirm === "trust" ? (
          <>
            <p>
              Staging and committing can run this repository’s filters, hooks
              and signing tools. Enable writes only for a repository you trust.
            </p>
            <button
              className="primary"
              onClick={() => {
                trust(true);
                ask(undefined);
              }}
            >
              Trust repository
            </button>
          </>
        ) : (
          <>
            <p>
              Amend rewrites HEAD and includes all staged changes. A backup ref
              preserves the previous commit. Uncommitted edits are outside the
              backup.
            </p>
            <button
              className="primary"
              disabled={disabled || confirm !== version}
              onClick={() => confirm && commit(confirm)}
            >
              Confirm amend
            </button>
          </>
        )}
        <button className="cancel" onClick={() => ask(undefined)}>
          Cancel
        </button>
      </Modal>
    </>
  );
}
