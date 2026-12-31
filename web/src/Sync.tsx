import { useState } from "react";
import { Modal, Loader } from "@mantine/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowDownToLine, ArrowUpFromLine } from "lucide-react";
import { get, post, type Repo } from "./api";

type Action = "push" | "pull";
interface Plan {
  Branch: string;
  Head: string;
  Remote: string;
  Remotes: string[];
  Destination: string;
  Version: string;
  SetUpstream: boolean;
}

export function Sync({ repo, refresh }: { repo: Repo; refresh: () => void }) {
  const [action, open] = useState<Action>();
  const reason = repo.Readonly
    ? "Read-only session"
    : !repo.Head
      ? "Create a commit first"
      : !repo.Branch
        ? "Check out a branch first"
        : "";
  return (
    <>
      {(["pull", "push"] as const).map((a) => {
        const name = a === "pull" ? "Pull" : "Push";
        return (
          <button
            key={a}
            className="syncButton"
            aria-label={name}
            title={reason || name + " · " + repo.Branch}
            disabled={!!reason}
            onClick={() => open(a)}
          >
            {a === "pull" ? <ArrowDownToLine /> : <ArrowUpFromLine />}
            <span>{name}</span>
          </button>
        );
      })}
      {action && (
        <SyncDialog
          action={action}
          close={() => open(undefined)}
          refresh={refresh}
        />
      )}
    </>
  );
}

function SyncDialog({
  action,
  close,
  refresh,
}: {
  action: Action;
  close: () => void;
  refresh: () => void;
}) {
  const [remote, choose] = useState("");
  const push = action === "push";
  const title = push ? "Push" : "Pull";
  const {
    data: plan,
    error,
    isFetching,
  } = useQuery({
    queryKey: ["sync", action, remote],
    gcTime: 0,
    staleTime: 0,
    queryFn: ({ signal }) =>
      get<Plan>("sync?" + new URLSearchParams({ action, remote }), signal),
  });
  const operation = useMutation({
    mutationFn: (p: Plan) =>
      post(action, { Version: p.Version, Remote: p.Remote, Confirm: true }),
    onSettled: () => refresh(),
  });
  const pending = operation.isPending;
  const done = operation.isSuccess || operation.isError;
  const branch = plan?.Branch;
  const target = plan?.Remote + "/" + plan?.Destination;
  return (
    <Modal
      opened
      centered
      title={title + " changes"}
      onClose={() => {
        if (!pending) close();
      }}
      withCloseButton={!pending}
      closeOnEscape={!pending}
      closeOnClickOutside={!pending}
    >
      <div className="syncDialog">
        {error ? (
          <p role="alert">{error.message}</p>
        ) : !plan ? (
          <Loader size="sm" />
        ) : !plan.Remotes.length ? (
          <p>No remote configured. Add a Git remote in your terminal first.</p>
        ) : (
          <>
            <div>
              <span>Remote</span>
              <select
                aria-label="Remote"
                value={plan.Remote}
                disabled={pending || done}
                onChange={(e) => choose(e.target.value)}
              >
                {!plan.Remote && <option value="">Select a remote</option>}
                {plan.Remotes.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            {plan.Remote && (
              <>
                <code>
                  {push ? branch : target} → {push ? target : branch}
                </code>
                {!done && (
                  <>
                    <p>
                      {push
                        ? "Publish committed changes through " +
                          plan.Head.slice(0, 10) +
                          "."
                        : "Update the checked-out branch by fast-forward only. Diverged branches require manual integration."}{" "}
                      {plan.SetUpstream &&
                        "This also sets the upstream for this branch."}
                    </p>
                    <small>
                      Continue only if you trust this repository and remote. Git
                      may run configured hooks and credential helpers.
                    </small>
                  </>
                )}
              </>
            )}
          </>
        )}
        {pending && (
          <div role="status">
            <Loader size="xs" />
            {push ? "Pushing…" : "Pulling…"}
          </div>
        )}
        {operation.isSuccess && <div role="status">{title} completed.</div>}
        {operation.error && <p role="alert">{operation.error.message}</p>}
        <div className="syncActions">
          <button disabled={pending} onClick={close}>
            {done ? "Close" : "Cancel"}
          </button>
          {!done && plan?.Version && !error && (
            <button
              className="primary"
              disabled={pending || isFetching}
              onClick={() => operation.mutate(plan)}
            >
              Confirm {action}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
