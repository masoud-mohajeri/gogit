package graph

import (
	"gogit/internal/git"
	"testing"
)

func TestOctopus(t *testing.T) {
	var g Layout
	place := func(hash string, p ...string) Row { return g.Place(git.Commit{Hash: hash, Parents: p}) }
	start := place("merge", "a", "b", "c")
	if len(start.Edges) != 3 {
		t.Fatal(start)
	}
	for _, name := range []string{"c", "b", "a"} {
		place(name, "base")
	}
	base := place("base")
	if base.Column != start.Column || base.Color != start.Color || len(g.Lanes) > 0 {
		t.Fatal(base, g)
	}
}
func BenchmarkLayout100k(b *testing.B) {
	a := git.Commit{Hash: "a", Parents: []string{"b"}}
	c := git.Commit{Hash: "b", Parents: []string{"a"}}
	for b.Loop() {
		var g Layout
		for range 50000 {
			g.Place(a)
			g.Place(c)
		}
	}
}
