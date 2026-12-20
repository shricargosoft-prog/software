// Client names for the dropdown; the admin also sees the branch code
export function partyLabels(parties, withBranch) {
  const seen = {};
  return parties.map((p) => {
    let label = withBranch ? `${p.name} (${p.branch.code})` : p.name;
    if (seen[label]) label = `${label} #${p.id}`;
    seen[label] = true;
    return { id: p.id, name: p.name, label };
  });
}
