const key = location.hash.slice(1) || sessionStorage.getItem("session");
if (location.hash) {
  sessionStorage.setItem("session", location.hash.slice(1));
  history.replaceState(null, "", "/");
}
export const headers = { Authorization: "Bearer " + key };
export async function get<T>(path: string, signal: AbortSignal): Promise<T> {
  const res = await fetch("/api/v1/" + path, { headers, signal });
  if (res.status === 401)
    throw Error("Open the private link from gogit to connect.");
  if (!res.ok) throw Error((await res.json()).error);
  return res.json();
}
export interface Repo {
  Readonly: boolean;
  Name: string;
  Branch: string;
  Head: string;
}
export interface Ref {
  Name: string;
  Kind: string;
  Hash: string;
}
export interface Row {
  Hash: string;
  Time: number;
  Subject: string;
  Author: string;
  Parents: string[] | null;
  Column: number;
  Color: number;
  Edges:
    { From: number; To: number; Incoming: boolean; Color: number }[] | null;
}
export interface Page {
  Rows: Row[];
  Next: string;
}
export interface Detail {
  Message: string;
  Files: { Path: string; Old: string; Status: string }[];
}

export function watch(refresh: () => void, live: (ok: boolean) => void) {
  const controller = new AbortController();
  const signal = controller.signal;
  async function connect() {
    try {
      const res = await fetch("/api/v1/events", { headers, signal });
      if (!res.ok || !res.body) throw Error();
      live(true);
      const stream = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let pending = "";
      while (true) {
        const { done, value } = await stream.read();
        if (done) break;
        const messages = (pending + value).split("\n\n");
        pending = messages.pop()!;
        if (messages.some((m) => m.startsWith("data:"))) refresh();
      }
    } catch {
      if (signal.aborted) return;
    }
    live(false);
    setTimeout(() => {
      if (!signal.aborted) {
        refresh();
        connect();
      }
    }, 3000);
  }
  connect();
  return () => controller.abort();
}
export interface Change {
  Path: string;
  Old: string;
  Index: string;
  Work: string;
  Conflict: boolean;
}
export interface Status {
  Head: string;
  Branch: string;
  Version: string;
  Files: Change[];
}
export async function post(action: string, body: Record<string, unknown>) {
  const res = await fetch("/api/v1/" + action, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw Error((await res.json()).error);
}
