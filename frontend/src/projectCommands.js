const ranks = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];
const key = value => value.trim().toLocaleLowerCase().replace(/^["']|["']$/g, '').replace(/\s+/g, ' ');

export function projectCommand(text) {
  if (/^(?:list|show)(?: me)? (?:all |my |the )?projects$/i.test(text)) return { type: 'list' };
  if (/^(?:create|make) another design version$/i.test(text)) return { type: 'variant' };
  if (/^(?:switch back to|show|open) (?:my |the )?previous design$/i.test(text)) return { type: 'previousVariant' };
  if (/^continue (?:my |the )?previous project$/i.test(text)) return { type: 'open', query: 'previous project' };
  const named = text.match(/^(create|rename) (?:a |the |this |my )?(?:new )?project(?: (?:called|named|to))? (.+)$/i);
  if (named) return { type: named[1].toLowerCase(), query: named[2].trim() };
  const open = text.match(/^(?:open|load|take me to|continue)\s+(.+)$/i);
  if (!open || /^(?:the )?(?:(?:project )?dashboard|material catalogue|estimate|preview|regions|region editor|report(?: screen)?|original photograph|photo)$/i.test(open[1])) return null;
  if (/ editor$/i.test(open[1])) return null;
  return { type: 'open', query: open[1].trim().replace(/^project (?:called |named )?/i, '') };
}

function oneEditApart(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length > b.length) return oneEditApart(b, a);
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + Number(a.length === b.length)) === b.slice(i + 1);
}

export function resolveProject(rows, query, { listed = [], previous = [], current } = {}) {
  const term = key(query);
  const exact = rows.filter(row => key(row.name) === term);
  if (exact.length) return exact;
  const rank = term.match(/^(?:the )?(?:project )?(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|\d+(?:st|nd|rd|th)?)(?: project)?$/);
  if (rank) {
    const index = /^\d/.test(rank[1]) ? parseInt(rank[1], 10) - 1 : ranks.indexOf(rank[1]);
    return rows.filter(row => row.id === listed[index]);
  }
  if (/^(?:(?:my|the) )?(?:most recently updated|latest|most recent) project$/.test(term)) return rows.slice(0, 1);
  if (/^(?:my |the )?previous project$/.test(term)) {
    const id = previous.find(item => item !== current);
    return rows.filter(row => row.id === id);
  }
  const name = term.replace(/^(?:my|the) /, '').replace(/ project$/, '');
  if (!name) return [];
  const partial = rows.filter(row => key(row.name) === name || key(row.name).split(/[\s-]+/).some(word => word === name) ||
    key(row.name).startsWith(name + ' ') || key(row.name).endsWith(' ' + name) || key(row.name).includes(' ' + name + ' '));
  if (partial.length || name.length < 5) return partial;
  return rows.filter(row => oneEditApart(name, key(row.name)));
}
