import type { DayRate } from "../../domain/datevExport.ts";
import { RATE_SCALE } from "../../domain/fx.ts";

// Reference rates per day, for bookings in euros. The ECB publishes none on weekends and
// holidays, so a day without one takes the last before it (at most a week back).

const DAY = 86_400_000;
const LOOK_BACK_DAYS = 7;

const shift = (day: string, days: number) =>
	new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);

export type DayRates = (day: string) => DayRate | null;

/** The rates `currency` → EUR from `from` to `to`; null when the service doesn't answer. */
export async function fetchDayRates(
	baseUrl: string,
	currency: string,
	from: string,
	to: string,
): Promise<DayRates | null> {
	const range = `${shift(from, -LOOK_BACK_DAYS)}..${to}`;
	const response = await fetch(
		`${baseUrl.replace(/\/$/, "")}/${range}?from=${encodeURIComponent(currency)}&to=EUR`,
	).catch(() => null);
	if (!response?.ok) return null;
	const body = (await response.json().catch(() => null)) as {
		rates?: Record<string, { EUR?: number }>;
	} | null;
	return body?.rates ? dayRates(body.rates) : null;
}

export function dayRates(rates: Readonly<Record<string, { EUR?: number }>>): DayRates {
	return (day) => {
		for (let back = 0; back <= LOOK_BACK_DAYS; back++) {
			const published = shift(day, -back);
			const value = rates[published]?.EUR;
			if (typeof value === "number" && Number.isFinite(value) && value > 0) {
				return { microRate: Math.round(value * RATE_SCALE), day: published };
			}
		}
		return null;
	};
}
