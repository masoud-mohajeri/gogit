package repository

import (
	"gogit/internal/git"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func setup(t testing.TB, format string) (Repository, func(...string) string) {
	dir := t.TempDir()
	run := func(args ...string) string {
		cmd := exec.Command("git", append([]string{"-c", "user.email=t@example.org", "-c", "user.name=Test", "-c", "core.hooksPath=" + os.DevNull, "-c", "commit.gpgSign=false"}, args...)...)
		cmd.Dir = dir
		b, err := cmd.CombinedOutput()
		if err != nil {
			if args[0] == "init" && format == "sha256" {
				t.Skip(string(b))
			}
			t.Fatal(err, string(b))
		}
		return strings.TrimSpace(string(b))
	}
	run("init", "-qb", "main", "--object-format="+format)
	repo, err := Discover(t.Context(), dir)
	if err != nil {
		t.Fatal(err)
	}
	return repo, run
}
func TestHistory(t *testing.T) {
	for _, format := range []string{"sha1", "sha256"} {
		t.Run(format, func(t *testing.T) {
			repo, run := setup(t, format)
			ctx := t.Context()
			rows, err := repo.Git.History(ctx, 0, "", "")
			if err != nil || len(rows) != 0 {
				t.Fatal(rows, err)
			}
			name := "-- سلام [a] ?.go"
			if err := os.WriteFile(filepath.Join(string(repo.Git), name), []byte("package main\n"), 0600); err != nil {
				t.Fatal(err)
			}
			run("add", "--", name)
			run("commit", "-qm", "first")
			root := run("rev-parse", "HEAD")
			run("mv", "--", name, "renamed.go")
			run("commit", "-qm", "rename")
			run("tag", "-a", "v1", "-m", "version")
			run("pack-refs", "--all")
			run("checkout", "-q", "--detach")
			info, err := repo.Info(ctx)
			if err != nil || info.Branch != "" {
				t.Fatal(info, err)
			}
			refs, err := repo.Git.Refs(ctx)
			if err != nil || len(refs) != 2 || refs[1].Hash != info.Head {
				t.Fatal(refs, err)
			}
			rows, err = repo.Git.History(ctx, 0, "", "")
			if err != nil || len(rows) != 2 || rows[0].Parents[0] != root {
				t.Fatal(rows, err)
			}
			d, err := repo.Git.Details(ctx, info.Head)
			if err != nil || len(d.Files) != 1 || d.Files[0].Old != name {
				t.Fatal(d, err)
			}
			patch, err := repo.Git.Patch(ctx, root, 0)
			if err != nil || !strings.Contains(patch, "+package main") {
				t.Fatal(patch, err)
			}
			if _, err = repo.Git.Patch(ctx, "--help", 0); err != git.Invalid {
				t.Fatal(err)
			}
			linked := filepath.Join(t.TempDir(), "linked")
			run("worktree", "add", "--detach", linked)
			other, err := Discover(ctx, linked)
			if err != nil || other.Common != repo.Common || other.Dir == repo.Dir {
				t.Fatal(other, err)
			}
		})
	}
}
func BenchmarkRepositoryLoad(b *testing.B) {
	repo, run := setup(b, "sha1")
	run("commit", "--allow-empty", "-qm", "first")
	for b.Loop() {
		r, err := Discover(b.Context(), string(repo.Git))
		if err != nil {
			b.Fatal(err)
		}
		if _, err = r.Git.History(b.Context(), 0, "", ""); err != nil {
			b.Fatal(err)
		}
	}
}

func TestBrowseDisablesExternalPrograms(t *testing.T) {
	repo, run := setup(t, "sha1")
	dir := string(repo.Git)
	for name, contents := range map[string]string{"file.txt": "hello\n", ".gitattributes": "*.txt diff=probe filter=probe\n"} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(contents), 0600); err != nil {
			t.Fatal(err)
		}
	}
	run("add", "--", ".gitattributes", "file.txt")
	run("commit", "-qm", "root")
	head := run("rev-parse", "HEAD")
	for _, key := range []string{"diff.external", "diff.probe.textconv", "filter.probe.clean", "filter.probe.smudge", "core.fsmonitor"} {
		run("config", key, "touch gogit-program-ran; exit 1")
	}
	if _, err := repo.Git.History(t.Context(), 0, "", ""); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.Git.Patch(t.Context(), head, 1); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "file.txt"), []byte("changed"), 0600); err != nil {
		t.Fatal(err)
	}
	s, err := repo.Git.Status(t.Context())
	if err != nil || len(s.Files) != 1 {
		t.Fatal(s, err)
	}
	if _, err = repo.Git.WorkPatch(t.Context(), s.Files[0], false); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(dir, "gogit-program-ran")); !os.IsNotExist(err) {
		t.Fatal("external program invoked")
	}
}

func TestChangesAndCommits(t *testing.T) {
	repo, run := setup(t, "sha1")
	run("config", "user.email", "test@example.org")
	run("config", "user.name", "Test")
	run("config", "commit.gpgSign", "false")
	run("config", "core.hooksPath", os.DevNull)
	r := repo.Git
	ctx := t.Context()
	status := func() git.Status {
		s, err := r.Status(ctx)
		if err != nil {
			t.Fatal(err)
		}
		return s
	}
	file := "- one 文.txt"
	write := func(content string) {
		if err := os.WriteFile(filepath.Join(string(r), file), []byte(content), 0600); err != nil {
			t.Fatal(err)
		}
	}
	apply := func(action string, in git.Mutation) {
		in.Version = status().Version
		if err := r.Apply(ctx, action, in); err != nil {
			t.Fatal(action, in.Mode, err)
		}
	}
	write("first")
	s := status()
	if len(s.Files) != 1 || s.Files[0].Work != "?" {
		t.Fatal(s)
	}
	apply("stage", git.Mutation{Path: file})
	if r.Apply(ctx, "commit", git.Mutation{Version: s.Version, Mode: "simple", Message: "stale"}) != git.Stale {
		t.Fatal("accepted stale version")
	}
	apply("unstage", git.Mutation{Path: file})
	apply("stage", git.Mutation{Path: file})
	apply("commit", git.Mutation{Mode: "simple", Message: "initial"})
	root := status().Head
	write("second")
	apply("stage", git.Mutation{Path: file})
	write("third")
	if f := status().Files[0]; f.Work != "M" || f.Index != "M" {
		t.Fatal(f)
	}
	apply("commit", git.Mutation{Mode: "fixup", Target: root[:10]})
	if run("log", "-1", "--format=%s") != "fixup! initial" || run("show", "HEAD:"+file) != "second" {
		t.Fatal("wrong fixup")
	}
	old := status().Head
	apply("commit", git.Mutation{Mode: "amend", Confirm: true, Message: "updated"})
	if run("for-each-ref", "--format=%(objectname)", "refs/gogit/backups") != old {
		t.Fatal("missing backup")
	}
	run("add", "--", file)
	run("commit", "-qm", "third")
	run("mv", "--", file, "new.txt")
	run("commit", "-qm", "rename")
	rows, err := r.Log(ctx, 0, "", "", "new.txt", true)
	if err != nil || len(rows) != 4 {
		t.Fatal(len(rows), err)
	}
	if _, err = r.Log(ctx, 0, "", "", "../escape", true); err != git.Invalid {
		t.Fatal(err)
	}
}

func TestBulkStageAndValidation(t *testing.T) {
	repo, run := setup(t, "sha1")
	r := repo.Git
	ctx := t.Context()
	files := []string{"foo", ":(glob)bar", "-test"}
	write := func(content string) {
		for _, name := range files {
			if err := os.WriteFile(filepath.Join(string(r), name), []byte(content), 0600); err != nil {
				t.Fatal(err)
			}
		}
	}
	apply := func(action string) {
		s, err := r.Status(ctx)
		if err != nil {
			t.Fatal(err)
		}
		if err := r.Apply(ctx, action, git.Mutation{Version: s.Version, Confirm: true}); err != nil {
			t.Fatal(action, err)
		}
	}
	for _, value := range []string{"first", "second"} {
		write(value)
		apply("stage-all")
		apply("unstage-all")
		if run("diff", "--cached", "--name-only") != "" {
			t.Fatal("files still staged")
		}
		apply("stage-all")
		s, err := r.Status(ctx)
		if err != nil {
			t.Fatal(err)
		}
		for _, f := range s.Files {
			if f.Work != "" || f.Index == "" {
				t.Fatal(f)
			}
		}
		if err := r.Apply(ctx, "commit", git.Mutation{Version: s.Version, Mode: "fixup", Target: "--help"}); err != git.Target {
			t.Fatal(err)
		}
		if err := r.Apply(ctx, "commit", git.Mutation{Version: s.Version, Mode: "amend", Message: "unsafe"}); err != git.Invalid {
			t.Fatal(err)
		}
		run("commit", "-qm", value)
	}
}
