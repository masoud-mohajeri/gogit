import { test, expect } from "@playwright/test";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { once } from "node:events";
test.use({ channel: process.env.BROWSER_CHANNEL || undefined });
test("embedded history, patches, search, resize and live updates", async ({
  page,
}) => {
  const base = mkdtempSync(join(tmpdir(), "gogit-"));
  const dir = join(base, "atlas");
  mkdirSync(dir);
  const frame = async (n) => {
    if (process.env.GOGIT_DEMO)
      await page.screenshot({ path: join(process.env.GOGIT_DEMO, n + ".png") });
  };
  const git = (...args) =>
    execFileSync(
      "git",
      [
        "-c",
        "user.name=Taylor Reed",
        "-c",
        "user.email=test@example.com",
        "-c",
        "commit.gpgSign=false",
        "-c",
        "core.hooksPath=/dev/null",
        ...args,
      ],
      { cwd: dir },
    );
  git("init", "-q", "-b", "main");
  git("config", "user.name", "Taylor Reed");
  git("config", "user.email", "test@example.com");
  git("config", "commit.gpgSign", "false");
  git("config", "core.hooksPath", "/dev/null");
  const app = spawn(resolve("../bin/gogit"), ["--no-open"], { cwd: dir });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().split("http:")[0]);
  });
  try {
    const [out] = await once(app.stdout, "data");
    await page.goto(out.toString().trim().split(" ").at(-1));
    await expect(page.getByText("No commits yet")).toBeVisible();
    function commit(msg, name = "main.go") {
      writeFileSync(
        join(dir, name),
        "package main\n\n// " +
          msg +
          '\nfunc main() {\n  println("hello")\n}\n',
      );
      git("add", "--", name);
      git("commit", "-qm", msg);
    }
    commit("Initialize local workspace");
    git("tag", "v0.1.0");
    for (const m of [
      "Load workspace configuration",
      "Add keyboard navigation",
      "Debounce repository refresh",
      "Resolve linked worktrees",
    ])
      commit(m);
    git("switch", "-qc", "feature/search");
    commit("Index commit subjects", "search.go");
    git("switch", "-q", "main");
    commit("Update graph colors");
    git(
      "merge",
      "-q",
      "--no-ff",
      "feature/search",
      "-m",
      "Merge search support",
    );
    git("update-ref", "refs/remotes/origin/main", "HEAD");
    commit("Improve query cancellation", "search.go");
    await expect(page.locator(".row").first()).toContainText(
      "Improve query cancellation",
      { timeout: 10000 },
    );
    await expect(page.locator(".monaco-editor .view-lines")).toContainText(
      "cancellation",
      { timeout: 10000 },
    );
    await expect(page.locator(".row .remotes")).toHaveText("origin/main");
    if (process.env.SCREENSHOTS)
      await page.screenshot({ path: join(tmpdir(), "gogit-desktop.png") });
    await frame(1);
    await page.locator(".row").last().click({ button: "right" });
    await page.getByText("Compare with HEAD").click();
    await expect(page.locator(".filesPanel .scroll button")).toHaveCount(2);
    await page.locator(".row").first().click();
    await page
      .context()
      .grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.locator(".copyHash").first().click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      git("rev-parse", "HEAD").toString().trim(),
    );
    await page.getByTitle("Filter by branch").click();
    await page.getByPlaceholder("Search branches").fill("feature");
    await page
      .locator(".picker button")
      .filter({ hasText: "feature/search" })
      .click();
    await expect(page.locator(".row")).toHaveCount(6);
    await page.locator("aside").getByText("Commit graph").click();
    await expect(page.locator(".row")).toHaveCount(9);
    await page
      .locator(".row")
      .filter({ hasText: "Index commit subjects" })
      .click();
    await expect(page.locator(".message")).toContainText(
      "Index commit subjects",
    );
    await page.keyboard.press("ArrowDown");
    await expect(page.locator(".message")).not.toContainText(
      "Index commit subjects",
    );
    await page.getByPlaceholder("Search commit messages").fill("workspace");
    await expect(page.locator(".row")).toHaveCount(2);
    await page.getByPlaceholder("Search commit messages").press("Escape");
    await expect(page.locator(".row")).toHaveCount(9);
    await page.locator(".row").first().click();
    await page.getByRole("button", { name: "Blame" }).click();
    await expect(page.locator(".blame")).toContainText("Taylor Reed");
    await page
      .locator(".historyLink")
      .filter({ hasText: "File history" })
      .click();
    await expect(page.getByText("Follow renames")).toBeVisible();
    const historyCount = (path) =>
      git("log", "--topo-order", "--all", "--follow", "--format=%H", "--", path)
        .toString()
        .trim()
        .split("\n").length;
    await expect(page.locator(".row")).toHaveCount(historyCount("search.go"));
    await expect(page.locator(".view-lines")).toContainText("cancellation");
    await frame(2);
    await page.locator("aside").getByText("File history").click();
    await page.getByPlaceholder("Search tracked files").fill("main.go");
    await expect(
      page.locator(".picker button").filter({ hasText: "main.go" }),
    ).toBeVisible();
    await page.getByPlaceholder("Search tracked files").press("Enter");
    await expect(page.locator(".row")).toHaveCount(historyCount("main.go"));
    await page.locator("aside").getByText("Commit graph").click();
    const target = git("rev-parse", "HEAD").toString().trim();
    writeFileSync(
      join(dir, "search.go"),
      "package main\n\nfunc search(term string) bool {\n  return len(term) > 0\n}\n",
    );
    writeFileSync(join(dir, "notes.md"), "Search coverage");
    await page.locator("aside").getByText("Working tree").click();
    await page.getByText("Enable Git writes").click();
    await page.getByRole("button", { name: "Trust repository" }).click();
    await page.getByTitle("stage search.go", { exact: true }).click();
    await expect(
      page.getByTitle("unstage search.go", { exact: true }),
    ).toBeEnabled();
    await page.getByLabel("Commit message").fill("Validate search terms");
    await expect(page.locator(".changes .view-lines")).toContainText("return");
    for (const name of ["Simple", "Amend", "Fixup"])
      await expect(
        page.getByRole("button", { name, exact: true }),
      ).toBeInViewport();
    await frame(3);
    await page.getByText("Commit staged", { exact: false }).click();
    await expect(page.getByText("Commit created.")).toBeVisible();
    expect(git("log", "-1", "--format=%s").toString().trim()).toBe(
      "Validate search terms",
    );
    await page.getByRole("button", { name: "Amend", exact: true }).click();
    await page.getByLabel("Commit message").fill("Reject empty search terms");
    await page.getByText("Amend HEAD", { exact: false }).click();
    await page.getByText("Confirm amend").click();
    await expect(
      page.getByText("Commit amended.", { exact: false }),
    ).toBeVisible();
    expect(git("log", "-1", "--format=%s").toString().trim()).toBe(
      "Reject empty search terms",
    );
    await page.getByTitle("stage notes.md", { exact: true }).click();
    await expect(
      page.getByTitle("unstage notes.md", { exact: true }),
    ).toBeEnabled();
    await page.getByRole("button", { name: "Fixup", exact: true }).click();
    await page.getByLabel("Target commit hash").fill(target);
    await expect(page.locator(".changes .view-lines")).toContainText(
      "coverage",
    );
    await frame(4);
    await page.getByText("Create fixup", { exact: false }).click();
    await expect(
      page.getByText("Fixup created.", { exact: false }),
    ).toBeVisible();
    expect(git("log", "-1", "--format=%s").toString().trim()).toBe(
      "fixup! Improve query cancellation",
    );
    await page.locator("aside").getByText("Commit graph").click();
    await expect(page.locator(".row").first()).toContainText("fixup!");
    await expect(page.locator(".workspace .view-lines")).toContainText(
      "coverage",
    );
    await frame(5);
    await page.setViewportSize({ width: 860, height: 620 });
    await page
      .locator("aside button")
      .filter({ hasText: "feature/search" })
      .click();
    await expect(page.locator(".row")).toHaveCount(6);
    await expect(page.locator(".workspace .view-lines")).toContainText(
      "subjects",
    );
    const handle = page.getByRole("separator", { name: "Resize bottom" });
    const bounds = await handle.boundingBox();
    await page.mouse.move(bounds.x + 10, bounds.y + 0.5);
    await page.mouse.down();
    await page.mouse.move(bounds.x + 10, bounds.y - 55);
    await page.mouse.up();
    await expect
      .poll(async () => (await handle.boundingBox()).y)
      .toBeLessThan(bounds.y - 40);
    if (process.env.SCREENSHOTS)
      await page.screenshot({ path: join(tmpdir(), "gogit-small.png") });
    expect(errors).toEqual([]);
  } finally {
    await page.close();
    app.kill();
    rmSync(base, { recursive: true, force: true });
  }
});
