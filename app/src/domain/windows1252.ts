// DATEV reads files in Windows-1252 ("ANSI"); browsers only encode UTF-8.

/** Characters Windows-1252 keeps at 0x80–0x9F; 0 where the code page has none. */
const HIGH = [
	0x20ac, 0, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039, 0x0152,
	0, 0x017d, 0, 0, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122, 0x0161,
	0x203a, 0x0153, 0, 0x017e, 0x0178,
];

function byteOf(character: string): number | null {
	const code = character.codePointAt(0) ?? 0;
	if (code < 0x80 || (code >= 0xa0 && code <= 0xff)) return code;
	const index = HIGH.indexOf(code);
	return index >= 0 ? 0x80 + index : null;
}

/** `text` in Windows-1252; a letter it lacks loses its accent ("ć" → "c") or becomes "?". */
export function toWindows1252(text: string): Uint8Array<ArrayBuffer> {
	const bytes: number[] = [];
	for (const character of text.normalize("NFC")) {
		const base = character.normalize("NFD").charAt(0);
		bytes.push(byteOf(character) ?? byteOf(base) ?? 0x3f);
	}
	return Uint8Array.from(bytes);
}
