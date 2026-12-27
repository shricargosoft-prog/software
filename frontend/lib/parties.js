// Client names for the dropdown; the admin also sees the branch code
export function partyLabels(parties, withBranch) {
  const seen = {};
  return parties.map((p) => {
    let label = withBranch ? `${p.name} (${p.branch.code})` : p.name;
    if (seen[label]) label = `${label} #${p.id}`;
    seen[label] = true;
    return { id: p.id, name: p.name, label, email: p.email, emails: [p.email, ...(p.extraEmails || [])].filter(Boolean), gstType: p.gstType };
  });
}

// Party choices of the MIS report: clients, then walk-in (cash) senders. names = GET /mis/parties
export function misOptions({ clients, senders }, withBranch) {
  return [
    ...partyLabels(clients, withBranch).map((c) => ({ label: c.label, name: c.name, partyId: c.id, email: c.email, emails: c.emails })),
    ...senders.map((s) => ({ label: `${s} · cash`, name: s, sender: s })),
  ];
}
