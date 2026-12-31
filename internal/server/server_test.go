package server

import (
	"context"
	"gogit/internal/repository"
	"io"
	"net/http"
	"net/http/httptest"
	"os/exec"
	"strings"
	"testing"
)

func TestSession(t *testing.T) {
	dir := t.TempDir()
	if err := exec.Command("git", "init", "-b", "main", dir).Run(); err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	repo, err := repository.Discover(ctx, dir)
	if err != nil {
		t.Fatal(err)
	}
	urls := make(chan string)
	go func() {
		if err := Run(ctx, repo, 0, true, func(u string) { urls <- u }); err != nil {
			t.Error(err)
		}
		close(urls)
	}()
	u := <-urls
	if u == "" {
		t.Fatal("server unavailable")
	}
	base, key, _ := strings.Cut(u, "#")
	for _, tc := range []struct {
		token, host, origin string
		want                int
	}{{"", "", "", 401}, {key, "evil.test", "", 403}, {key, "", "https://evil.test", 403}, {key, "", "", 200}} {
		req, _ := http.NewRequest("GET", base+"api/v1/repository", nil)
		req.Header.Set("Authorization", "Bearer "+tc.token)
		req.Header.Set("Origin", tc.origin)
		if tc.host != "" {
			req.Host = tc.host
		}
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		b, _ := io.ReadAll(res.Body)
		res.Body.Close()
		if res.StatusCode != tc.want || tc.want == 200 && !strings.Contains(string(b), `"Branch":"main"`) {
			t.Fatal(res.Status, string(b))
		}
	}
}

func TestWriteBoundary(t *testing.T) {
	for _, readonly := range []bool{false, true} {
		api := http.NewServeMux()
		worktree(api, repository.Repository{}, readonly)
		host := "127.0.0.1:9123"
		handler := secure(host, "secret", api)
		for _, tc := range []struct {
			token, origin string
			status        int
		}{
			{"", "http://" + host, 401}, {"secret", "https://untrusted.example", 403}, {"secret", "", 400}, {"secret", "http://" + host, 400},
		} {
			req := httptest.NewRequest("POST", "http://"+host+"/api/v1/commit", strings.NewReader(`{"Unexpected":true}`))
			req.Header.Set("Origin", tc.origin)
			req.Header.Set("Authorization", "Bearer "+tc.token)
			req.Header.Set("Content-Type", "application/json")
			res := httptest.NewRecorder()
			handler.ServeHTTP(res, req)
			want := tc.status
			if readonly && want == 400 {
				want = 404
			}
			if res.Code != want {
				t.Fatalf("readonly=%v, got %d want %d", readonly, res.Code, want)
			}
		}
	}
}
