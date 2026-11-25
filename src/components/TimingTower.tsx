export interface TowerRow {
  position: number;
  player: string;
  score: number;
}

export function TimingTower({ rows = [] }: { rows?: TowerRow[] }) {
  return (
    <section className="panel" aria-labelledby="tower-title">
      <div className="panel-head">
        <h2 className="panel-title" id="tower-title">Cup tower</h2>
        <span className="network-tag">Live standings</span>
      </div>
      <div className="panel-body">
        <div className="tower-head" aria-hidden="true">
          <span>Pos</span><span>Player</span><span>Score</span>
        </div>
        {rows.length === 0 ? (
          <p className="tower-empty">No verified runs posted yet.</p>
        ) : (
          rows.map((row) => (
            <div className="tower-row" key={`${row.position}-${row.player}`}>
              <span>{String(row.position).padStart(2, "0")}</span>
              <span>{row.player}</span>
              <span>{row.score.toLocaleString()}</span>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
