import type { Row } from "./api";
const colors = [
  "#589fff",
  "#bb8aff",
  "#51d4b0",
  "#ffae69",
  "#ff798c",
  "#62cee8",
  "#d4ce70",
];
const x = (i: number) => 20 + i * 16;
export function Graph({ row: r, head }: { row: Row; head: boolean }) {
  const color = colors[r.Color % colors.length];
  return (
    <svg className="graph" height={34} width="100%" aria-hidden>
      {r.Edges?.map((e, i) => {
        const start = x(e.From),
          end = x(e.To);
        let d = `M${start} 0V34`;
        if (e.Incoming) {
          d =
            start === end
              ? `M${start} 0V17`
              : `M${start} 0 C${start} 25 ${end} 14 ${end} 34`;
        } else if (e.From === r.Column) {
          d = `M${start} 17 C${end} 17 ${end} 24 ${end} 34`;
        }
        return (
          <path
            key={i}
            d={d}
            fill="none"
            stroke={colors[e.Color % colors.length]}
            strokeWidth={2}
          />
        );
      })}
      {head && (
        <circle cx={x(r.Column)} cy={17} r={8} fill="none" stroke={color} />
      )}
      <circle
        cx={x(r.Column)}
        cy={17}
        r={4.5}
        fill={(r.Parents?.length ?? 0) > 1 ? "#15181e" : color}
        stroke={color}
        strokeWidth={2}
      />
    </svg>
  );
}
