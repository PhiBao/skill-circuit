export function TimingSlip() {
  return (
    <section className="panel" aria-labelledby="slip-title">
      <div className="panel-head">
        <h2 className="panel-title" id="slip-title">Timing slip</h2>
        <span className="network-tag">Signal Run v1</span>
      </div>
      <div className="panel-body">
        <p className="slip-score">—</p>
        <p className="slip-label">Awaiting verified run</p>
        <dl className="slip-table">
          <dt>Course</dt><dd>Pending</dd>
          <dt>Orbs</dt><dd>—</dd>
          <dt>Checkpoint</dt><dd>—</dd>
          <dt>Rank delta</dt><dd>—</dd>
        </dl>
        <div className="status-line">
          <span className="status-dot" aria-hidden="true" />
          Practice does not post rank
        </div>
      </div>
    </section>
  );
}
