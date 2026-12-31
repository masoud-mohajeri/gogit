import { createRoot } from "react-dom/client";
import { useState, useEffect, useRef } from "react";
import { MantineProvider, Modal, Loader } from "@mantine/core";
import { useDebouncedValue, useMediaQuery } from "@mantine/hooks";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import {
  GitFork,
  FolderGit2,
  GitBranch,
  RefreshCw,
  Search,
  ChevronDown,
  Settings2,
  Command,
  Tag,
  Cloud,
  Network,
  LockKeyhole,
  Files,
  History as FileHistory,
  X,
  PanelLeft,
  Check,
  GitGraph,
} from "lucide-react";
import "@mantine/core/styles.css";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./style.css";
import { BranchPicker, FilePicker } from "./Navigation";
import { Worktree } from "./Worktree";
import { Sync } from "./Sync";
import { get, watch, type Repo, type Ref } from "./api";
import { History } from "./History";
import { Split, usePrefs } from "./prefs";
const client = new QueryClient({
  defaultOptions: {
    queries: { retry: false, staleTime: 30000, refetchOnWindowFocus: false },
  },
});
function refresh() {
  client.invalidateQueries({
    predicate: (q) =>
      ["repository", "graph", "refs", "status", "files"].includes(
        String(q.queryKey[0]),
      ),
  });
}
function App() {
  const { data, error } = useQuery({
    queryKey: ["repository"],
    queryFn: ({ signal }) => get<Repo>("repository", signal),
  });
  const refs = useQuery({
    queryKey: ["refs"],
    queryFn: ({ signal }) => get<Ref[]>("refs", signal),
  });
  const [working, setWorking] = useState<boolean>();
  const [path, setPath] = useState("");
  const [follow, setFollow] = useState(true);
  const [picker, setPicker] = useState(false);
  function fileHistory(file: string) {
    showDrawer(false);
    setWorking(false);
    setPicker(false);
    setPath(file);
    choose("");
    change("");
    setFollow(true);
  }
  const [filter, choose] = useState("");
  const [search, change] = useState("");
  const [query] = useDebouncedValue(search.trim(), 250);
  const [panel, open] = useState("");
  const narrow = useMediaQuery("(max-width: 760px)");
  const [drawer, showDrawer] = useState(false);
  const [hidden, hide] = useState(false);
  const sidebarVisible = narrow ? drawer : !hidden;
  const toggleSidebar = () => (narrow ? showDrawer(!drawer) : hide(!hidden));
  const modifier = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl";
  function focusSearch() {
    setWorking(false);
    open("");
    requestAnimationFrame(() => input.current?.focus());
  }
  const [live, status] = useState(false);
  const { side, files, bottom } = usePrefs();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => watch(refresh, status), []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") showDrawer(false);
      if (
        !(e.metaKey || e.ctrlKey) ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target instanceof HTMLInputElement && e.target !== input.current)
      )
        return;
      const k = e.key.toLowerCase();
      if (k === "k") open("Commands");
      else if (k === "f") focusSearch();
      else if (k === "r") refresh();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  if (!data) return <center>{error?.message || <Loader />}</center>;
  const all = refs.data ?? [];
  const chosen = all.find((r) => r.Kind + "/" + r.Name === filter);
  const branch = data.Branch || "Detached · " + data.Head.slice(0, 8);
  const select = (r?: Ref) => {
    setWorking(false);
    setPath("");
    showDrawer(false);
    choose(r ? r.Kind + "/" + r.Name : "");
    change("");
    open("");
  };
  return (
    <div
      id="app"
      style={
        {
          "--side": side + "px",
          "--files": files + "px",
          "--bottom": bottom + "%",
        } as React.CSSProperties
      }
    >
      <header>
        <strong>
          <GitFork />
          gogit
        </strong>
        <button
          className="sidebarToggle"
          title="Toggle sidebar"
          aria-label="Toggle sidebar"
          aria-expanded={sidebarVisible}
          onClick={toggleSidebar}
        >
          <PanelLeft />
        </button>
        <div className="repo" title={data.Name}>
          <FolderGit2 />
          <span>{data.Name}</span>
        </div>
        <BranchPicker
          name={chosen?.Name || branch}
          refs={all}
          select={select}
        />
        <span className="grow" />
        <Sync repo={data} refresh={refresh} />
        <button title="Refresh repository" onClick={refresh}>
          <RefreshCw />
        </button>
        <button
          aria-label="Command palette"
          title="Command palette"
          onClick={() => open("Commands")}
        >
          <Command />
          <kbd>{modifier} K</kbd>
        </button>
        <button title="Settings" onClick={() => open("Settings")}>
          <Settings2 />
        </button>
      </header>
      <main>
        {sidebarVisible && (
          <>
            {narrow && (
              <button
                className="navBackdrop"
                aria-label="Close sidebar"
                onClick={() => showDrawer(false)}
              />
            )}
            <aside aria-label="Repository navigation" className="scroll">
              <div className="section">
                Repository
                {narrow && (
                  <button
                    aria-label="Close navigation"
                    onClick={() => showDrawer(false)}
                  >
                    <X />
                  </button>
                )}
              </div>
              <button
                className={!working && !path && !chosen ? "chosen" : ""}
                onClick={() => select()}
              >
                <GitGraph />
                Commit graph
              </button>
              <button
                className={working ? "chosen" : ""}
                onClick={() => {
                  showDrawer(false);
                  setWorking(true);
                }}
              >
                <Files />
                Working tree
              </button>
              <button
                className={!working && path ? "chosen" : ""}
                onClick={() => {
                  showDrawer(false);
                  setPicker(true);
                }}
              >
                <FileHistory />
                File history
              </button>
              {refs.error?.message}
              {(["heads", "remotes", "tags"] as const).map((kind, i) => {
                const list = all.filter((r) => r.Kind === kind);
                const Icon = [GitBranch, Cloud, Tag][i];
                return (
                  <details key={kind} open>
                    <summary className="section">
                      <ChevronDown />
                      {["Local branches", "Remotes", "Tags"][i]}
                      <em>{list.length}</em>
                    </summary>
                    {list.map((r) => (
                      <button
                        key={r.Name}
                        title={r.Name}
                        className={!working && chosen === r ? "chosen" : ""}
                        onClick={() => select(r)}
                      >
                        <Icon />
                        <span>{r.Name}</span>
                        {kind === "heads" && r.Name === data.Branch && (
                          <Check className="check" />
                        )}
                      </button>
                    ))}
                    {!list.length && (
                      <small>
                        No {["local branches", "remote branches", "tags"][i]}
                      </small>
                    )}
                  </details>
                );
              })}
            </aside>
            <Split panel="side" />
          </>
        )}
        {working !== undefined && (
          <article style={{ display: working ? "flex" : "none" }}>
            <Worktree
              readonly={data.Readonly}
              onHistory={fileHistory}
              refresh={refresh}
            />
          </article>
        )}
        {!working && (
          <article>
            <div className={path ? "tools fileTools" : "tools"}>
              {path ? <FileHistory /> : <Network />}
              <b title={path}>{path || chosen?.Name || "Commit graph"}</b>
              {path && (
                <>
                  <button
                    className={follow ? "chosen" : ""}
                    aria-pressed={follow}
                    title="Toggle rename detection"
                    onClick={() => setFollow(!follow)}
                  >
                    {follow ? "Follow renames" : "Exact path"}
                  </button>
                  <button title="Clear file history" onClick={() => select()}>
                    <X />
                  </button>
                </>
              )}
              <span className="grow" />
              <label>
                <Search />
                <input
                  ref={input}
                  type="search"
                  placeholder={
                    narrow ? "Search commits" : "Search commit messages"
                  }
                  aria-label="Search commit messages"
                  value={search}
                  onChange={(e) => change(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      change("");
                      e.currentTarget.blur();
                    }
                  }}
                />
              </label>
            </div>
            <History
              key={JSON.stringify([filter, query, path, follow])}
              path={path}
              follow={follow}
              onHistory={fileHistory}
              refs={all}
              head={data.Head}
              tip={chosen?.Hash ?? ""}
              query={query}
            />
          </article>
        )}
      </main>
      <footer>
        <GitBranch />
        <span className="footerBranch" title={branch}>
          {branch}
        </span>
        <span className="grow" />
        {data.Readonly && (
          <>
            <LockKeyhole />
            Read-only
          </>
        )}{" "}
        <u className={live ? "live" : ""} />
        {live ? "Live" : "Reconnecting"}
      </footer>
      {picker && (
        <FilePicker close={() => setPicker(false)} select={fileHistory} />
      )}
      <Modal
        opened={!!panel}
        onClose={() => open("")}
        title={panel}
        centered
        returnFocus={false}
        classNames={{ body: panel === "Commands" ? "commands" : "settings" }}
      >
        {panel === "Settings" ? (
          <>
            <p>
              {data.Readonly ? "Read-only session · " : ""}Panel sizes are saved
              in this browser.
            </p>
            <button
              className="primary"
              onClick={() => {
                usePrefs.setState(usePrefs.getInitialState());
                hide(false);
                open("");
              }}
            >
              Reset layout
            </button>
          </>
        ) : (
          <>
            <button
              onClick={() => {
                focusSearch();
              }}
            >
              <Search />
              Search commits<kbd>{modifier} F</kbd>
            </button>
            <button
              onClick={() => {
                refresh();
                open("");
              }}
            >
              <RefreshCw />
              Refresh repository<kbd>{modifier} R</kbd>
            </button>
            <button
              onClick={() => {
                setWorking(true);
                open("");
              }}
            >
              <Files />
              Working tree
            </button>
            <button
              onClick={() => {
                setPicker(true);
                open("");
              }}
            >
              <FileHistory />
              File history
            </button>
            <button onClick={() => select()}>
              <GitGraph />
              Show all references
            </button>
            <button
              onClick={() => {
                toggleSidebar();
                open("");
              }}
            >
              <PanelLeft />
              Toggle sidebar
            </button>
          </>
        )}
      </Modal>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <MantineProvider
    forceColorScheme="dark"
    theme={{ fontFamily: "Inter Variable, sans-serif" }}
  >
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>
  </MantineProvider>,
);
