import { useState } from "react";
import { Popover, Modal } from "@mantine/core";
import { Search, ChevronDown, GitBranch, Cloud, File } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { get, type Ref } from "./api";
export function BranchPicker({
  name,
  refs,
  select,
}: {
  name: string;
  refs: Ref[];
  select: (r?: Ref) => void;
}) {
  const [open, set] = useState(false);
  const [term, search] = useState("");
  const list = refs.filter(
    (r) =>
      r.Kind !== "tags" && r.Name.toLowerCase().includes(term.toLowerCase()),
  );
  function pick(r?: Ref) {
    select(r);
    set(false);
    search("");
  }
  return (
    <Popover
      opened={open}
      onChange={(opened) => {
        set(opened);
        if (!opened) search("");
      }}
      position="bottom-start"
      width={300}
      trapFocus
    >
      <Popover.Target>
        <button
          className="branch"
          title="Filter by branch"
          onClick={() => {
            search("");
            set(!open);
          }}
        >
          <GitBranch />
          <span>{name}</span>
          <ChevronDown />
        </button>
      </Popover.Target>
      <Popover.Dropdown className="picker">
        <label>
          <Search />
          <input
            data-autofocus
            type="search"
            placeholder="Search branches"
            aria-label="Search branches"
            value={term}
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && list[0]) pick(list[0]);
            }}
          />
        </label>
        <div className="scroll">
          <button onClick={() => pick()}>All references</button>
          {list.map((r) => (
            <button key={r.Kind + r.Name} onClick={() => pick(r)}>
              {r.Kind === "heads" ? <GitBranch /> : <Cloud />}
              {r.Name}
            </button>
          ))}
          {!list.length && <small>No matching branches</small>}
        </div>
      </Popover.Dropdown>
    </Popover>
  );
}
export function FilePicker({
  close,
  select,
}: {
  close: () => void;
  select: (path: string) => void;
}) {
  const [term, search] = useState("");
  const files = useQuery({
    queryKey: ["files"],
    queryFn: ({ signal }) => get<string[]>("files", signal),
    staleTime: 0,
  });
  const list =
    files.data?.filter((f) => f.toLowerCase().includes(term.toLowerCase())) ??
    [];
  return (
    <Modal opened onClose={close} title="File history" size="lg" centered>
      <div className="picker">
        <label>
          <Search />
          <input
            data-autofocus
            type="search"
            placeholder="Search tracked files"
            aria-label="Search tracked files"
            value={term}
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && list[0]) select(list[0]);
            }}
          />
        </label>
        <div className="scroll">
          {list.slice(0, 200).map((p) => (
            <button key={p} title={p} onClick={() => select(p)}>
              <File />
              <code className="filePath">
                <bdi>{p}</bdi>
              </code>
            </button>
          ))}
          {list.length > 200 && (
            <small>Showing 200 of {list.length}. Refine your search.</small>
          )}
          {!list.length && (
            <small>
              {files.error?.message ||
                (files.isFetching ? "Loading…" : "No matching files")}
            </small>
          )}
        </div>
      </div>
    </Modal>
  );
}
