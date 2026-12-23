// The address that answers ODSS support mail.
export const SUPPORT_EMAIL = "contact@beaconmcu.space";
export { UPDATED } from "../shared/legal.ts"; // shown on the privacy and terms pages

export const Mail = () => <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>;
