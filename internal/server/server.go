package server

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"gogit/internal/git"
	"gogit/internal/repository"
	"gogit/internal/watcher"
	"gogit/web"
	"net"
	"net/http"
	"time"
)

type endpoint func(*http.Request) (any, error)

func handle(m *http.ServeMux, path string, fn endpoint) {
	route(m, "GET", path, fn)
}
func route(m *http.ServeMux, method, path string, fn endpoint) {
	m.HandleFunc(method+" /api/v1/"+path, func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		v, err := fn(r)
		if err != nil {
			code, msg := 400, "Invalid request"
			if err == git.Failed {
				code, msg = 422, err.Error()
			}
			if err == git.TooLarge {
				code, msg = 413, err.Error()
			}
			switch err {
			case git.Stale, git.Blocked:
				code, msg = 409, err.Error()
			case git.Target, git.Rejected, git.Timeout, git.SyncUnavailable, git.PushRejected, git.PullRejected:
				code, msg = 422, err.Error()
			}
			w.WriteHeader(code)
			v = map[string]string{"error": msg}
		}
		json.NewEncoder(w).Encode(v)
	})
}
func secure(host, key string, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Cache-Control", "no-store")
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'")
		origin := r.Header.Get("Origin")
		if r.Host != host || (origin != "" && origin != "http://"+host) || r.Header.Get("Sec-Fetch-Site") == "cross-site" {
			http.Error(w, "Forbidden", 403)
			return
		}
		if key != "" && subtle.ConstantTimeCompare([]byte(r.Header.Get("Authorization")), []byte("Bearer "+key)) != 1 {
			http.Error(w, "Unauthorized", 401)
			return
		}
		next.ServeHTTP(w, r)
	})
}
func Run(ctx context.Context, repo repository.Repository, port int, readonly bool, ready func(string)) error {
	ln, err := net.Listen("tcp4", fmt.Sprintf("127.0.0.1:%d", port))
	if err != nil {
		return err
	}
	defer ln.Close()
	host := ln.Addr().String()
	key := base64.RawURLEncoding.EncodeToString(randBytes())
	api := http.NewServeMux()
	history(api, repo.Git)
	worktree(api, repo, readonly)
	api.Handle("GET /api/v1/events", watcher.Start(ctx, repo.Dir, repo.Common))
	handle(api, "repository", func(r *http.Request) (any, error) {
		info, err := repo.Info(r.Context())
		return struct {
			repository.Info
			Readonly bool
		}{info, readonly}, err
	})
	root := http.NewServeMux()
	root.Handle("GET /api/", secure(host, key, api))
	root.Handle("POST /api/", secure(host, key, api))
	root.Handle("GET /", web.Handler())
	srv := http.Server{Handler: secure(host, "", root), ReadHeaderTimeout: 5 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 16384, BaseContext: func(net.Listener) context.Context { return ctx }}
	go func() { <-ctx.Done(); srv.Close() }()
	ready("http://" + host + "/#" + key)
	err = srv.Serve(ln)
	if err == http.ErrServerClosed {
		return nil
	}
	return err
}
func randBytes() []byte { b := make([]byte, 32); rand.Read(b); return b }
