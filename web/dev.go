//go:build dev

package web

import (
	"net/http"
	"net/http/httputil"
	"net/url"
)

// Only development builds can load scripts from the local Vite process.
func Handler() http.Handler {
	proxy := httputil.NewSingleHostReverseProxy(&url.URL{Scheme: "http", Host: "127.0.0.1:5173"})
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Security-Policy", "default-src 'self' 'unsafe-inline'; connect-src 'self' ws://127.0.0.1:*; img-src 'self' data:; frame-ancestors 'none'")
		proxy.ServeHTTP(w, r)
	})
}
