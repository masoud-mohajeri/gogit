import { test, expect } from "@playwright/test";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
test.use({ channel: process.env.BROWSER_CHANNEL || undefined });

async function workspace(page, run) {
  const base = mkdtempSync(join(tmpdir(), "gogit-ui-"));
  const cwd = join(base, "workspace-service");
  const env = {
    ...process.env,
    GIT_CONFIG_GLOBAL: join(base, "empty"),
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_AUTHOR_NAME: "Taylor Reed",
    GIT_AUTHOR_EMAIL: "test@example.org",
    GIT_COMMITTER_NAME: "Taylor Reed",
    GIT_COMMITTER_EMAIL: "test@example.org",
    GIT_ALLOW_PROTOCOL: "file",
  };
  mkdirSync(cwd);
  const git = (...args) =>
    execFileSync("git", args, { cwd, env, encoding: "utf8" }).trim();
  git("init", "-qb", "main");
  const file = "internal/api/requests/handlers/validate-incoming-events.go";
  mkdirSync(join(cwd, "internal/api/requests/handlers"), { recursive: true });
  writeFileSync(
    join(cwd, file),
    'package handlers\n\nfunc Valid(name string) bool {\n  return name != ""\n}\n',
  );
  git("add", ".");
  git("commit", "-qm", "Validate incoming events before dispatch");
  git("branch", "feature/validate-incoming-workspace-events");
  git("tag", "v0.1.0");
  const app = spawn(resolve("../bin/gogit"), ["--no-open"], { cwd, env });
  const snap = async (name) => {
    if (process.env.GOGIT_DEMO)
      await page.screenshot({
        animations: "disabled",
        path: join(process.env.GOGIT_DEMO, name + ".png"),
      });
  };
  try {
    const [out] = await once(app.stdout, "data");
    await page.goto(out.toString().trim().split(" ").at(-1));
    await expect(page.locator(".view-lines")).toContainText("Valid", {
      timeout: 10000,
    });
    await run({ git, cwd, base, env, snap, file });
  } finally {
    await page.close();
    app.kill();
    rmSync(base, { recursive: true, force: true });
  }
}

test("short history, compact panes and keyboard resizing", async ({ page }) => {
  const requests = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/v1/graph?")) requests.push(r.url());
  });
  await workspace(page, async ({ snap, cwd, file }) => {
    const handle = page.getByRole("separator", { name: "Resize bottom" });
    const start = await handle.boundingBox();
    await handle.press("ArrowUp");
    await expect
      .poll(async () => (await handle.boundingBox()).y)
      .toBeLessThan(start.y);
    await handle.press("Enter");
    await expect
      .poll(async () => (await handle.boundingBox()).y)
      .toBeCloseTo(start.y);
    for (const width of [1440, 1024, 760, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(page.locator("aside")).toHaveCount(width > 760 ? 1 : 0);
      await expect(page.locator(".summaryText")).toBeInViewport();
      await expect(page.locator(".historyLink").last()).toBeInViewport();
      if (width >= 760) {
        const bars = await page
          .locator(".inspector .bar")
          .evaluateAll((els) => els.map((e) => e.clientHeight));
        expect(bars[0]).toBe(bars[1]);
      }
      await snap("graph-" + width);
    }
    expect(requests).toHaveLength(1);
    await page.getByTitle("Toggle sidebar").click();
    await snap("navigation");
    writeFileSync(join(cwd, file), "package handlers\n");
    await page.locator("aside").getByText("Working tree").click();
    await expect(page.locator(".changes .view-lines")).toContainText("Valid");
    await snap("working-narrow");
    await page.getByText("Enable Git writes").click();
    await expect(page.getByText("Trust repository")).toBeInViewport();
    await snap("trust");
    await page.getByText("Cancel").click();
    await page.getByTitle("Command palette").click();
    await expect(page.getByText("Search commits")).toBeVisible();
    await expect(page.getByRole("dialog", { name: "Commands" })).toHaveCSS(
      "opacity",
      "1",
    );
    await snap("commands");
    await page.getByText("Search commits").click();
    await expect(page.getByLabel("Search commit messages")).toBeFocused();
    await page.getByTitle("Settings").click();
    await expect(page.getByText("Reset layout")).toBeVisible();
    await snap("settings");
    await page.getByText("Reset layout").click();
    await page.getByTitle("Filter by branch").click();
    await expect(page.getByPlaceholder("Search branches")).toBeVisible();
    await snap("branches");
  });
});

test("push, initial upstream and fast-forward pull with a local remote", async ({
  page,
}) => {
  await workspace(page, async ({ git, base, snap }) => {
    const remote = join(base, "origin.git"),
      peer = join(base, "peer");
    git("init", "--bare", "-qb", "main", remote);
    git("remote", "add", "origin", remote);
    await page.getByRole("button", { name: "Push", exact: true }).click();
    await expect(page.getByText("Confirm push")).toBeEnabled();
    await snap("push");
    await page.getByText("Confirm push").click();
    await expect(page.getByText("Push completed.")).toBeVisible();
    expect(git("rev-parse", "@{upstream}")).toBe(git("rev-parse", "HEAD"));
    await page.getByText("Close", { exact: true }).click();
    git("clone", "-q", remote, peer);
    git("-C", peer, "commit", "-qm", "Remote update", "--allow-empty");
    git("-C", peer, "push", "-q");
    await page.getByRole("button", { name: "Pull", exact: true }).click();
    await page.getByText("Confirm pull").click();
    await expect(page.getByText("Pull completed.")).toBeVisible();
    expect(git("rev-parse", "HEAD")).toBe(git("-C", peer, "rev-parse", "HEAD"));
    await page.getByText("Close", { exact: true }).click();
    git("commit", "-qm", "Local change", "--allow-empty");
    git("-C", peer, "commit", "-qm", "Divergent change", "--allow-empty");
    git("-C", peer, "push", "-q");
    const local = git("rev-parse", "HEAD");
    const published = git("-C", peer, "rev-parse", "HEAD");
    for (const action of ["Pull", "Push"]) {
      await page.getByRole("button", { name: action, exact: true }).click();
      await page.getByText("Confirm " + action.toLowerCase()).click();
      await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
        action + " failed",
      );
      await page.getByText("Close", { exact: true }).click();
      expect(git("rev-parse", "HEAD")).toBe(local);
      expect(git("-C", remote, "rev-parse", "HEAD")).toBe(published);
    }
  });
});

test("long history only requests another page near the end", async ({
  page,
}) => {
  await workspace(page, async ({ cwd, env }) => {
    const pages = [];
    page.on("request", (r) => {
      if (new URL(r.url()).searchParams.get("cursor")) pages.push(r.url());
    });
    const history = Array.from(
      { length: 210 },
      (_, i) =>
        "commit refs/heads/extra\ncommitter Test <t@example.com> " +
        (1600000000 + i) +
        " +0000\ndata 5\nextra\n\n",
    ).join("");
    execFileSync("git", ["fast-import", "--quiet"], {
      cwd,
      env,
      input: history,
    });
    const list = page.locator(".table > .scroll");
    await expect
      .poll(() => list.evaluate((e) => e.scrollHeight))
      .toBe(200 * 34);
    expect(pages).toHaveLength(0);
    await list.evaluate((e) => {
      e.scrollTop = e.scrollHeight;
    });
    await expect
      .poll(() => list.evaluate((e) => e.scrollHeight))
      .toBe(211 * 34);
    await list.evaluate((e) => {
      e.scrollTop = e.scrollHeight;
    });
    await expect(page.locator(".row").last()).toContainText("extra");
    expect(pages).toHaveLength(1);
  });
});
