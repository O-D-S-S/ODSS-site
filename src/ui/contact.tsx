// The address that answers ODSS support mail.
export const SUPPORT_EMAIL = "contact@beaconmcu.space";
export const UPDATED = "22 December 2026"; // shown on the privacy and terms pages

export const Mail = () => <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>;
