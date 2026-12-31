package git

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"slices"
	"strings"
)

var PushRejected = errors.New("Push failed. Check remote access, hooks and whether the remote branch has advanced.")
var PullRejected = errors.New("Pull failed. Check remote access, local edits and whether the branches have diverged. Only fast-forward pulls are allowed.")
var SyncUnavailable = errors.New("Select a configured remote with a single destination and a checked-out branch with commits.")

// SyncPlan is built from local Git metadata. URLs stay in the Git process
// boundary and only contribute to the stale-state check.
type SyncPlan struct {
	Branch, Head, Remote, Destination, Version string
	Remotes                                    []string
	SetUpstream                                bool
}

func (r Repo) PlanSync(ctx context.Context, s Status, action, remote string) (SyncPlan, error) {
	p := SyncPlan{Branch: s.Branch, Head: s.Head, Remotes: []string{}}
	if action != "push" && action != "pull" {
		return p, Invalid
	}
	if s.Head == "" || s.Branch == "" || s.Branch == "(detached)" {
		return p, SyncUnavailable
	}
	raw, err := r.Read(ctx, 64<<10, "remote")
	if err != nil {
		return p, err
	}
	for name := range strings.Lines(raw) {
		name = strings.TrimSuffix(name, "\n")
		if name != "" && !strings.HasPrefix(name, "-") && !strings.ContainsAny(name, ":\\\r\t ") {
			p.Remotes = append(p.Remotes, name)
		}
	}
	if len(p.Remotes) == 0 {
		return p, nil
	}
	local := "refs/heads/" + s.Branch
	info, err := r.Read(ctx, 64<<10, "for-each-ref", "--format=%(upstream:remotename)%00%(upstream:remoteref)%00%(push:remotename)%00%(push:remoteref)", local)
	if err != nil {
		return p, err
	}
	fields := strings.Split(strings.TrimSuffix(info, "\n"), "\x00")
	if len(fields) != 4 {
		return p, SyncUnavailable
	}
	upstream, merge, pushRemote, pushRef := fields[0], fields[1], fields[2], fields[3]
	if remote == "" {
		remote = upstream
		if action == "push" && pushRemote != "" {
			remote = pushRemote
		}
		if !slices.Contains(p.Remotes, remote) {
			if slices.Contains(p.Remotes, "origin") {
				remote = "origin"
			} else if len(p.Remotes) == 1 {
				remote = p.Remotes[0]
			} else {
				return p, nil
			}
		}
	}
	if !slices.Contains(p.Remotes, remote) {
		return p, Invalid
	}
	p.Remote = remote
	dest := local
	if remote == upstream && merge != "" {
		dest = merge
	}
	if action == "push" && remote == pushRemote && pushRef != "" {
		dest = pushRef
	}
	if !strings.HasPrefix(dest, "refs/heads/") {
		return p, SyncUnavailable
	}
	if _, err := r.Read(ctx, 256, "check-ref-format", dest); err != nil {
		return p, SyncUnavailable
	}
	p.Destination = strings.TrimPrefix(dest, "refs/heads/")
	p.SetUpstream = action == "push" && upstream == ""
	args := []string{"remote", "get-url", "--all"}
	if action == "push" {
		args = append(args, "--push")
	}
	urls, err := r.Read(ctx, 64<<10, append(args, remote)...)
	if err != nil || strings.Count(urls, "\n") != 1 || strings.TrimSpace(urls) == "" {
		return p, SyncUnavailable
	}
	p.Version = fmt.Sprintf("%x", sha256.Sum256([]byte(strings.Join([]string{s.Version, action, remote, dest, info, urls}, "\x00"))))
	return p, nil
}

func (r Repo) syncBranch(ctx context.Context, s Status, action string, in Mutation) error {
	if !in.Confirm || in.Remote == "" {
		return Invalid
	}
	p, err := r.PlanSync(ctx, s, action, in.Remote)
	if err != nil {
		return err
	}
	if p.Remote == "" || p.Version != in.Version {
		return Stale
	}
	destination := "refs/heads/" + p.Destination
	if action == "push" {
		args := []string{"push", "--no-follow-tags", "--recurse-submodules=no"}
		if p.SetUpstream {
			args = append(args, "--set-upstream")
		}
		args = append(args, "--", p.Remote, "refs/heads/"+p.Branch+":"+destination)
		err = r.write(ctx, "", args...)
		if err == Rejected {
			return PushRejected
		}
		return err
	}
	err = r.write(ctx, "", "pull", "--ff-only", "--no-rebase", "--no-autostash", "--no-recurse-submodules", "--", p.Remote, destination)
	if err == Rejected {
		return PullRejected
	}
	return err
}
