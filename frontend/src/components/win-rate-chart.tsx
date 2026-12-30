type Point = { label: string; winRate: number };

export function WinRateChart({ points }: { points: Point[] }) {
  if (points.length === 0) {
    return <p className="text-sm text-muted-foreground">Sem partidas neste período.</p>;
  }

  const width = 320;
  const height = 140;
  const pad = 16;
  const coords = points.map((point, index) => {
    const x = points.length === 1 ? width / 2 : pad + (index * (width - pad * 2)) / (points.length - 1);
    const y = pad + ((100 - point.winRate) * (height - pad * 2)) / 100;
    return { x, y, ...point };
  });
  const line = coords.map((point) => `${point.x},${point.y}`).join(" ");
  const baseline = pad + ((100 - 50) * (height - pad * 2)) / 100;
  const area = `${coords[0]?.x},${height - pad} ${line} ${coords[coords.length - 1]?.x},${height - pad}`;

  return (
    <figure className="grid gap-2 rounded-2xl bg-muted/50 p-3">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Evolução do aproveitamento" className="w-full">
        <line x1={pad} y1={height - pad} x2={width - pad} y2={height - pad} className="stroke-border" />
        <line x1={pad} y1={baseline} x2={width - pad} y2={baseline} className="stroke-warning" strokeDasharray="4 4" />
        <polygon points={area} className="fill-brand/25" />
        <polyline fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" points={line} className="text-primary" />
        {coords.map((point) => (
          <circle key={`${point.label}-${point.x}`} cx={point.x} cy={point.y} r="4" className="fill-brand stroke-card" strokeWidth="2" />
        ))}
      </svg>
      <figcaption className="flex justify-between text-[0.65rem] text-muted-foreground">
        <span>{points[0]?.label}</span>
        <span>{points[points.length - 1]?.winRate}%</span>
        <span>{points[points.length - 1]?.label}</span>
      </figcaption>
    </figure>
  );
}
