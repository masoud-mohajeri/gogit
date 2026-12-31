package server

import (
	"encoding/json"
	"gogit/internal/git"
	"gogit/internal/repository"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"sync"
)

func worktree(api *http.ServeMux, repo repository.Repository, readonly bool) {
	r := repo.Git
	handle(api, "status", func(req *http.Request) (any, error) { return r.Status(req.Context()) })
	handle(api, "files", func(req *http.Request) (any, error) { return r.Tracked(req.Context()) })
	handle(api, "work-diff", func(req *http.Request) (any, error) {
		q := req.URL.Query()
		s, err := r.Status(req.Context())
		if err != nil {
			return nil, err
		}
		if s.Version != q.Get("version") {
			return nil, git.Stale
		}
		for _, f := range s.Files {
			if f.Path == q.Get("path") {
				return r.WorkPatch(req.Context(), f, q.Get("side") == "index")
			}
		}
		return nil, git.Invalid
	})
	if readonly {
		return
	}
	handle(api, "sync", func(req *http.Request) (any, error) {
		s, err := r.Status(req.Context())
		if err != nil {
			return nil, err
		}
		q := req.URL.Query()
		return r.PlanSync(req.Context(), s, q.Get("action"), q.Get("remote"))
	})
	var mu sync.Mutex
	for _, action := range []string{"stage", "unstage", "stage-all", "unstage-all", "commit", "push", "pull"} {
		route(api, "POST", action, func(req *http.Request) (any, error) {
			if req.Header.Get("Origin") != "http://"+req.Host || req.Header.Get("Content-Type") != "application/json" {
				return nil, git.Invalid
			}
			var in git.Mutation
			dec := json.NewDecoder(http.MaxBytesReader(nil, req.Body, 128<<10))
			dec.DisallowUnknownFields()
			if dec.Decode(&in) != nil || dec.Decode(&struct{}{}) != io.EOF {
				return nil, git.Invalid
			}
			if !mu.TryLock() {
				return nil, git.Stale
			}
			defer mu.Unlock()
			for _, m := range []string{"rebase-merge", "rebase-apply", "MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "sequencer", "BISECT_START"} {
				if _, err := os.Lstat(filepath.Join(repo.Dir, m)); !os.IsNotExist(err) {
					return nil, git.Blocked
				}
			}
			return struct{}{}, r.Apply(req.Context(), action, in)
		})
	}
}
