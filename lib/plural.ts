/** "1 team", "4 teams". For irregular words, give the plural: plural(2, "person", "people"). */
export const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;
