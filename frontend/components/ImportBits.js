// Pieces shared by Import Bookings and Import pending

// What is missing / wrong in an imported row, in words
export function RowIssues({ row, labels }) {
  if (!row.missing.length && !row.problems.length) return null;
  return (
    <div className="imp-issues">
      {row.missing.length > 0 && <span className="imp-missing">Missing: {row.missing.map((k) => labels[k] || k).join(', ')}</span>}
      {row.problems.map((p, i) => <span key={i} className="imp-wrong">{labels[p.key] || p.key}: {p.text}</span>)}
    </div>
  );
}
