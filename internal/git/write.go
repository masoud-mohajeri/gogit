package git

import (
	"context"
	"crypto/rand"
	"errors"
	"os"
	"os/exec"
	"regexp"
	"strings"
	"time"
)

var Stale = errors.New("Repository changed. Refresh and review the staged files.")
var Target = errors.New("Enter an unambiguous commit hash from the current history.")
var Blocked = errors.New("Resolve conflicts or finish the current Git operation first.")
var Rejected = errors.New("Git rejected the operation. Check identity, hooks and signing in your terminal.")
var Timeout = errors.New("Git timed out. Check repository state before retrying.")
var shortHash = regexp.MustCompile("^[a-fA-F0-9]{4,64}$")

type Mutation struct {
	Version, Path, Mode, Message, Target, Remote string
	Confirm                                      bool
}

func (r Repo) write(ctx context.Context, message string, args ...string) error {
	ctx, cancel := context.WithTimeout(ctx, 90*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, "git", append([]string{"--literal-pathspecs", "--no-pager"}, args...)...)
	cmd.Dir = string(r)
	cmd.Env = append(os.Environ(), "GIT_TERMINAL_PROMPT=0", "GIT_EDITOR=:")
	cmd.Stdin = strings.NewReader(message)
	cmd.WaitDelay = 2 * time.Second
	if err := cmd.Run(); err != nil {
		if ctx.Err() != nil {
			return Timeout
		}
		return Rejected
	}
	return nil
}

func (r Repo) Apply(ctx context.Context, action string, in Mutation) error {
	s, err := r.Status(ctx)
	if err != nil {
		return err
	}
	syncAction := action == "push" || action == "pull"
	if !syncAction && in.Version != s.Version {
		return Stale
	}
	staged := false
	for _, f := range s.Files {
		if f.Conflict {
			return Blocked
		}
		staged = staged || f.Index != ""
	}
	if syncAction {
		return r.syncBranch(ctx, s, action, in)
	}
	if action == "stage-all" || action == "unstage-all" {
		if !in.Confirm {
			return Invalid
		}
		var paths []string
		for _, f := range s.Files {
			if !validPath(f.Path) {
				return Invalid
			}
			if action == "stage-all" && f.Work != "" {
				paths = append(paths, f.Path)
			}
			if action == "unstage-all" && f.Index != "" {
				paths = append(paths, f.Path)
				if f.Old != "" {
					paths = append(paths, f.Old)
				}
			}
		}
		if len(paths) == 0 {
			return Invalid
		}
		args := []string{"add"}
		if action == "unstage-all" {
			args = []string{"restore", "--staged", "--source=" + s.Head}
			if s.Head == "" {
				args = []string{"rm", "--cached"}
			}
		}
		return r.write(ctx, strings.Join(paths, "\x00")+"\x00", append(args, "--pathspec-from-file=-", "--pathspec-file-nul")...)
	}
	if action == "commit" {
		if !staged && in.Mode != "amend" {
			return Invalid
		}
		return r.commit(ctx, s, in)
	}
	for _, f := range s.Files {
		if in.Path != f.Path || !validPath(f.Path) {
			continue
		}
		if f.Index != "" && f.Work != "" && !in.Confirm {
			return Invalid
		}
		if action == "stage" && f.Work != "" {
			return r.write(ctx, "", "add", "--", f.Path)
		}
		if action == "unstage" && f.Index != "" {
			if s.Head == "" {
				return r.write(ctx, "", "rm", "--cached", "--", f.Path)
			}
			args := []string{"restore", "--staged", "--source=" + s.Head, "--", f.Path}
			if f.Old != "" {
				args = append(args, f.Old)
			}
			return r.write(ctx, "", args...)
		}
	}
	return Invalid
}
func (r Repo) commit(ctx context.Context, s Status, in Mutation) error {
	args := []string{"commit", "--no-edit"}
	if in.Mode == "fixup" {
		if !shortHash.MatchString(in.Target) || s.Head == "" {
			return Target
		}
		hash, err := r.Read(ctx, 256, "rev-parse", "--verify", "--end-of-options", in.Target+"^{commit}")
		hash = strings.TrimSpace(hash)
		if err != nil || !oid.MatchString(hash) || !strings.HasPrefix(hash, strings.ToLower(in.Target)) {
			return Target
		}
		if _, err = r.Read(ctx, 256, "merge-base", "--is-ancestor", hash, s.Head); err != nil {
			return Target
		}
		return r.write(ctx, "", append(args, "--fixup="+hash)...)
	}
	if strings.TrimSpace(in.Message) == "" || strings.ContainsRune(in.Message, 0) {
		return Invalid
	}
	switch in.Mode {
	case "simple":
	case "amend":
		if !in.Confirm || s.Head == "" {
			return Invalid
		}
		if err := r.write(ctx, "", "update-ref", "refs/gogit/backups/amend-"+rand.Text(), s.Head, ""); err != nil {
			return err
		}
		args = append(args, "--amend")
	default:
		return Invalid
	}
	return r.write(ctx, in.Message, append(args, "--file=-")...)
}
