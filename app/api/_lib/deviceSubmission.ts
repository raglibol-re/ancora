import { submitFrom } from "../../shared/submitFrom.js";
import { RequestError } from "./http.js";

/** Whether members' devices send their transactions themselves in this deployment. */
export const devicesSubmit = (): boolean => submitFrom(process.env.VITE_SUBMIT_FROM) === "device";

/**
 * Refuses to send for a member while devices send themselves. Only an app from before the switch,
 * still open or cached, asks for it.
 */
export function refuseIfDevicesSubmit(): void {
	if (devicesSubmit()) {
		throw new RequestError("akkeri now sends from your own device. Reload the page.", 409);
	}
}
