package repository

import (
	"context"
	"errors"
	"gogit/internal/git"
	"path/filepath"
	"strings"
)

type Repository struct {
	Git         git.Repo
	Dir, Common string
}

func Discover(ctx context.Context, path string) (Repository, error) {
	raw, err := git.Repo(path).Read(ctx, 65536, "rev-parse", "--path-format=absolute", "--show-toplevel", "--git-dir", "--git-common-dir")
	if err != nil {
		return Repository{}, errors.New("cannot discover Git worktree (check path, Git installation and repository ownership)")
	}
	paths := strings.Split(strings.TrimSuffix(raw, "\n"), "\n")
	if len(paths) != 3 {
		return Repository{}, errors.New("unsupported worktree path")
	}
	return Repository{git.Repo(paths[0]), paths[1], paths[2]}, nil
}

type Info struct{ Name, Branch, Head string }

func (r Repository) Info(ctx context.Context) (Info, error) {
	branch, err := r.Git.Read(ctx, 4096, "symbolic-ref", "-q", "HEAD")
	head, headErr := r.Git.Read(ctx, 256, "rev-parse", "--verify", "HEAD^{commit}")
	if err != nil && headErr != nil {
		return Info{}, git.Failed
	}
	return Info{filepath.Base(string(r.Git)), strings.TrimPrefix(strings.TrimSpace(branch), "refs/heads/"), strings.TrimSpace(head)}, nil
}
