// What to call someone in a short line: their first name, or their whole name when someone else in the class has the
// same first name (two Anas, or demo students, who are all "Demo Student …").
export function callName(name: string, all: { name: string }[]): string {
  const first = name.trim().split(/\s+/)[0] ?? name;
  return all.filter((x) => x.name.trim().split(/\s+/)[0] === first).length > 1 ? name.trim() : first;
}
