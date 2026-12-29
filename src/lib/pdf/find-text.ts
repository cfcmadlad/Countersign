/** A piece of text in a PDF, as PDF.js reports it: "transform" holds its size and position. */
export type TextPiece = { str: string; transform: number[]; width: number };
export type Rectangle = [left: number, bottom: number, right: number, top: number];

export type Place = { page: number; rectangle: Rectangle };

const isWordCharacter = (character: string | undefined) => !!character && /[\p{L}\p{N}]/u.test(character);

/**
 * Every place where a text is printed on the page, in PDF points. Spaces are ignored, because PDFs split text in odd
 * places, and so are commas, because "250000.00" is often printed as "2,50,000.00". A match inside a longer word or number does not count, so "250.00" is not found in "1,250.00".
 */
export function findText(pieces: TextPiece[], wanted: string): Rectangle[] {
  const needle = wanted.replace(/[\s,]+/g, "").toUpperCase();
  if (!needle) return [];
  const letters = pieces.flatMap((piece, index) =>
    [...piece.str].flatMap((letter, at) => (/[\s,]/.test(letter) ? [] : [{ letter: letter.toUpperCase(), piece: index, at }])),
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

/**
 * The one place a value is meant at. The same amount is often printed several times, so the place closest to "near",
 * such as the label or the item in the same row, is taken. Without that it is the first one.
 */
export function findPlace(pages: TextPiece[][], text: string, near?: string | null): Place | null {
  for (const [page, pieces] of pages.entries()) {
    const places = findText(pieces, text);
    if (places.length === 0) continue;
    const anchors = near ? findText(pieces, near) : [];
    const distance = ([, bottom]: Rectangle) => Math.min(...anchors.map((anchor) => Math.abs(anchor[1] - bottom)));
    const rectangle = anchors.length ? places.reduce((best, place) => (distance(place) < distance(best) - 1 ? place : best)) : places[0]!;
    return { page, rectangle };
  }
  return null;
}

/** A place and the label that belongs to it: the closest text on its left in the same row, or else the closest above. */
export function withLabel(pieces: TextPiece[], [left, bottom, right, top]: Rectangle): Rectangle {
  const boxes = pieces.filter((piece) => /[\p{L}]/u.test(piece.str)).map(({ transform, width }): Rectangle => {
    const [, , , height = 0, x = 0, y = 0] = transform;
    return [x, y - height * 0.25, x + width, y + height * 0.9];
  });
  const beside = boxes.filter((box) => box[2] <= left + 1 && Math.abs(box[1] - bottom) < 3).sort((a, b) => b[2] - a[2])[0];
  const above = boxes.filter((box) => box[1] >= top - 2 && box[0] < right && box[2] > left && box[1] - top < 120).sort((a, b) => a[1] - b[1])[0];
  const label = beside ?? above;
  return label ? [Math.min(left, label[0]), Math.min(bottom, label[1]), Math.max(right, label[2]), Math.max(top, label[3])] : [left, bottom, right, top];
}
