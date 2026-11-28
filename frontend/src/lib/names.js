/** The same rule the server uses: capitals, spacing and punctuation do not make a name different. */
export const nameKey = (value) => String(value || "").toLowerCase().replace(/&/g, "and").replace(/[\s.,'’_()\-]+/g, "");
export const findName = (list, value) => (nameKey(value) ? list.find((item) => nameKey(item) === nameKey(value)) : undefined);
