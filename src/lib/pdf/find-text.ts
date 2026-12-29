/** A piece of text in a PDF, as PDF.js reports it: "transform" holds its size and position. */
export type TextPiece = { str: string; transform: number[]; width: number };
export type Rectangle = [left: number, bottom: number, right: number, top: number];

const isWordCharacter = (character: string | undefined) => !!character && /[\p{L}\p{N}]/u.test(character);

/**
 * Every place where a text is printed on the page, in PDF points. Spaces are ignored, because PDFs split text in odd
 * places. A match inside a longer word or number does not count, so "250.00" is not found in "1,250.00".
 */
export function findText(pieces: TextPiece[], wanted: string): Rectangle[] {
  const needle = wanted.replace(/\s+/g, "").toUpperCase();
  if (!needle) return [];
  const letters = pieces.flatMap((piece, index) =>
    [...piece.str].flatMap((letter, at) => (/\s/.test(letter) ? [] : [{ letter: letter.toUpperCase(), piece: index, at }])),
  );
  const text = letters.map((l) => l.letter[0]).join("");

  const found: Rectangle[] = [];
  for (let start = text.indexOf(needle); start >= 0; start = text.indexOf(needle, start + 1)) {
    const first = letters[start]!;
    const last = letters[start + needle.length - 1]!;
    const before = pieces[first.piece]!.str[first.at - 1];
    const beforeThat = pieces[first.piece]!.str[first.at - 2];
    const after = pieces[last.piece]!.str[last.at + 1];
    const insideNumber = /^\d/.test(needle) && /[.,]/.test(before ?? "") && /\d/.test(beforeThat ?? "");
    if ((isWordCharacter(before) && isWordCharacter(needle[0])) || (isWordCharacter(after) && isWordCharacter(needle.at(-1))) || insideNumber) continue;
    for (let index = first.piece; index <= last.piece; index++) {
      const { str, transform, width } = pieces[index]!;
      const [, , , height = 0, x = 0, y = 0] = transform;
      // Letters differ in width, so a part of a piece is only roughly placed. That is enough to point at it.
      const from = index === first.piece ? first.at / str.length : 0;
      const to = index === last.piece ? (last.at + 1) / str.length : 1;
      if (str.trim()) found.push([x + width * from, y - height * 0.25, x + width * to, y + height * 0.9]);
    }
  }
  return found;
}
