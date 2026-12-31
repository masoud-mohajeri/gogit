package server

import (
	"crypto/rand"
	"gogit/internal/git"
	"gogit/internal/graph"
	"net/http"
	"slices"
	"strconv"
	"sync"
)

type cursor struct {
	layout           graph.Layout
	offset           int
	tip, query, path string
	follow           bool
}
type page struct {
	Rows []graph.Row
	Next string
}

func history(api *http.ServeMux, repo git.Repo) {
	var mu sync.Mutex
	cursors := map[string]cursor{}
	handle(api, "blame", func(r *http.Request) (any, error) {
		q := r.URL.Query()
		return repo.Blame(r.Context(), q.Get("hash"), q.Get("path"))
	})
	handle(api, "refs", func(r *http.Request) (any, error) { return repo.Refs(r.Context()) })
	handle(api, "commits/{hash}", func(r *http.Request) (any, error) {
		return (git.Revision{Repo: repo, Hash: r.PathValue("hash"), Base: r.URL.Query().Get("base")}).Details(r.Context())
	})
	handle(api, "diff", func(r *http.Request) (any, error) {
		q := r.URL.Query()
		i, err := strconv.Atoi(q.Get("file"))
		if err != nil {
			return nil, git.Invalid
		}
		return (git.Revision{Repo: repo, Hash: q.Get("hash"), Base: q.Get("base")}).Patch(r.Context(), i)
	})
	handle(api, "graph", func(r *http.Request) (any, error) {
		q := r.URL.Query()
		c := cursor{tip: q.Get("tip"), query: q.Get("q"), path: q.Get("path"), follow: q.Get("follow") == "true"}
		if id := q.Get("cursor"); id != "" {
			mu.Lock()
			saved, ok := cursors[id]
			mu.Unlock()
			if !ok {
				return nil, git.Invalid
			}
			c = saved
			c.layout.Lanes = slices.Clone(saved.layout.Lanes)
		}
		commits, err := repo.Log(r.Context(), c.offset, c.tip, c.query, c.path, c.follow)
		if err != nil {
			return nil, err
		}
		result := page{Rows: []graph.Row{}}
		for _, commit := range commits[:min(len(commits), git.PageSize)] {
			if len(c.layout.Lanes)+len(commit.Parents) > 1024 {
				return nil, git.TooLarge
			}
			row := graph.Row{Commit: commit}
			if c.query == "" && c.path == "" {
				row = c.layout.Place(commit)
			}
			result.Rows = append(result.Rows, row)
		}
		if len(commits) > git.PageSize {
			c.offset += git.PageSize
			result.Next = rand.Text()
			mu.Lock()
			if len(cursors) >= 128 {
				for id := range cursors {
					delete(cursors, id)
					break
				}
			}
			cursors[result.Next] = c
			mu.Unlock()
		}
		return result, nil
	})
}
