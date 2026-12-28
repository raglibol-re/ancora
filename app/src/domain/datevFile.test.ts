import { describe, expect, it } from "vitest";
import {
	type DatevBatch,
	type DatevBooking,
	datevFile,
	datevFileName,
	datevText,
	documentNumberOf,
} from "./datevFile.ts";
import { toWindows1252 } from "./windows1252.ts";

const batch: DatevBatch = {
	adviserNumber: "1001",
	clientNumber: "42",
	fiscalYearStart: "2026-01-01",
	accountLength: 5,
	chart: "42",
	from: "2026-12-01",
	to: "2026-12-31",
	label: "ancora 2026-12",
	createdAt: Date.UTC(2026, 11, 28, 9, 30),
};
const booking: DatevBooking = {
	amount: 125050,
	debit: "60000",
	credit: "18100",
	day: "2026-12-24",
	documentNumber: "RE 2026_114",
	text: 'Müller "Boote"; KG, Oars',
	costCentre: "3",
	extras: [["Belegnummer", "RE 2026_114"]],
};

/** The fields of a line, with semicolons inside quotes kept. */
const fieldsOf = (line: string) =>
	line.match(/("(?:[^"]|"")*"|[^;]*)(?:;|$)/g)?.slice(0, 125) ?? [];

describe("the DATEV file", () => {
	const [header = "", headings = "", row = "", end] = datevText(batch, [booking]).split("\r\n");
	const field = (number: number) => (fieldsOf(row)[number - 1] ?? "").replace(/;$/, "");

	it("starts with a header for bookings, format version 13", () => {
		expect(header).toBe(
			'"EXTF";700;21;"Buchungsstapel";13;20261228093000000;;"RE";"";"";1001;42;20260101;5;20261201;20261231;"ancora 2026-12";"";1;0;0;"EUR";;"";;;"42";;;"";""',
		);
		expect(datevFileName(batch)).toBe("EXTF_Buchungsstapel_20261201_20261231.csv");
	});

	it("has the 125 columns at DATEV's positions", () => {
		const names = headings.split(";");
		expect(names).toHaveLength(125);
		expect(names[0]).toBe("Umsatz (ohne Soll/Haben-Kz)");
		expect(names[36]).toBe("KOST1 - Kostenstelle");
		expect(names[47]).toBe("Zusatzinformation - Art 1");
		expect(names[113]).toBe("Festschreibung");
		expect(names[124]).toBe("Abw. Skontokonto");
		expect(fieldsOf(row)).toHaveLength(125);
		expect(end).toBe("");
	});

	it("writes positive amounts with a comma, day and month, and doubled quotes", () => {
		expect(field(1)).toBe("1250,50");
		expect(field(2)).toBe('"S"');
		expect([field(7), field(8), field(9)]).toEqual(["60000", "18100", ""]);
		expect(field(10)).toBe("2412");
		expect(field(11)).toBe('"RE2026-114"');
		expect(field(14)).toBe('"Müller ""Boote""; KG, Oars"');
		expect(field(37)).toBe('"3"');
		expect([field(48), field(49)]).toEqual(['"Belegnummer"', '"RE 2026_114"']);
		expect(field(114)).toBe("0");
	});

	it("keeps texts to one line and to the length of their field", () => {
		const long = datevText(batch, [{ ...booking, text: `a\nb\t${"x".repeat(100)}` }]);
		expect(long.split("\r\n")).toHaveLength(4);
		expect(long).toContain(`"a b ${"x".repeat(56)}"`);
	});

	it("keeps document numbers to the characters DATEV takes", () => {
		expect(documentNumberOf("Nr. 12/§7_a")).toBe("Nr12/7-a");
		expect(documentNumberOf("9".repeat(50))).toHaveLength(36);
	});

	it("is written in Windows-1252", () => {
		expect([...toWindows1252("ü€–ćł")]).toEqual([0xfc, 0x80, 0x96, 0x63, 0x3f]);
		expect(datevFile(batch, [booking])).toContain(0xfc);
	});
});
