package watcher

import (
	"context"
	"fmt"
	"github.com/fsnotify/fsnotify"
	"io/fs"
	"log"
	"net/http"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

type Events struct {
	mu      sync.Mutex
	changed chan struct{}
}

func Start(ctx context.Context, dir, common string) *Events {
	e := &Events{changed: make(chan struct{})}
	w, err := fsnotify.NewWatcher()
	if err != nil {
		log.Print("Live refresh unavailable")
		return e
	}
	refs := filepath.Join(common, "refs")
	watch := func() {
		for _, p := range []string{dir, common} {
			if err := w.Add(p); err != nil {
				log.Print("Git directory watch unavailable")
			}
		}
		filepath.WalkDir(refs, func(p string, d fs.DirEntry, err error) error {
			if err == nil && d.IsDir() {
				return w.Add(p)
			}
			return nil
		})
	}
	watch()
	go func() {
		defer w.Close()
		timer := time.NewTimer(time.Hour)
		timer.Stop()
		defer timer.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case _, ok := <-w.Errors:
				if !ok {
					return
				}
				timer.Reset(250 * time.Millisecond)
			case event, ok := <-w.Events:
				if !ok {
					return
				}
				name := filepath.Base(event.Name)
				if name == "HEAD" || name == "packed-refs" || name == "shallow" || strings.HasPrefix(event.Name, refs) {
					timer.Reset(200 * time.Millisecond)
				}
			case <-timer.C:
				watch()
				e.mu.Lock()
				close(e.changed)
				e.changed = make(chan struct{})
				e.mu.Unlock()
			}
		}
	}()
	return e
}
func (e *Events) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	f, ok := w.(http.Flusher)
	if !ok {
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	ticker := time.NewTicker(15 * time.Second)
	defer ticker.Stop()
	fmt.Fprint(w, ": ready\n\n")
	f.Flush()
	for {
		e.mu.Lock()
		ch := e.changed
		e.mu.Unlock()
		select {
		case <-r.Context().Done():
			return
		case <-ticker.C:
			fmt.Fprint(w, ": ping\n\n")
		case <-ch:
			fmt.Fprint(w, "data: changed\n\n")
		}
		f.Flush()
	}
}
