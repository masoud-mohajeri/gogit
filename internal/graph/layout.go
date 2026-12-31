// Package graph lays out topologically ordered commits. A lane is reserved
// for a specific future parent until that commit appears.
package graph

import "gogit/internal/git"

type Lane struct {
	Target string
	Color  int
}
type Layout struct {
	Lanes []Lane
	Next  int
}
type Edge struct {
	From, To, Color int
	Incoming        bool
}
type Row struct {
	git.Commit
	Column, Color int
	Edges         []Edge
}

func (l *Layout) find(hash string) int {
	for i, v := range l.Lanes {
		if v.Target == hash {
			return i
		}
	}
	return -1
}
func (l *Layout) reserve(hash string) int {
	i := l.find("")
	if i < 0 {
		i = len(l.Lanes)
		l.Lanes = append(l.Lanes, Lane{})
	}
	l.Lanes[i] = Lane{hash, l.Next}
	l.Next++
	return i
}
func (l *Layout) Place(c git.Commit) Row {
	col := l.find(c.Hash)
	row := Row{Commit: c, Edges: []Edge{}}
	for i, v := range l.Lanes {
		if v.Target != "" {
			row.Edges = append(row.Edges, Edge{i, i, v.Color, i == col})
		}
	}
	if col < 0 {
		col = l.reserve(c.Hash)
	}
	row.Column, row.Color = col, l.Lanes[col].Color
	// Keep the node's column occupied until every outgoing edge is routed.
	keep := false
	for n, p := range c.Parents {
		dst := l.find(p)
		// Prefer the leftmost lane when histories converge. Bend the
		// already-reserved lane into the continuing first-parent line.
		if n == 0 && dst > col {
			for i := range row.Edges {
				if row.Edges[i].From == dst {
					row.Edges[i].To = col
					row.Edges[i].Incoming = true
				}
			}
			l.Lanes[dst] = Lane{}
			dst = -1
		}
		if dst < 0 {
			if n == 0 {
				dst = col
				l.Lanes[col].Target = p
				keep = true
			} else {
				dst = l.reserve(p)
			}
		}
		color := l.Lanes[dst].Color
		if n == 0 {
			color = row.Color
		}
		row.Edges = append(row.Edges, Edge{col, dst, color, false})
	}
	if !keep {
		l.Lanes[col] = Lane{}
	}
	for len(l.Lanes) > 0 && l.Lanes[len(l.Lanes)-1].Target == "" {
		l.Lanes = l.Lanes[:len(l.Lanes)-1]
	}
	return row
}
