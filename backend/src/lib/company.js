// Company details used in emails, passkeys and tracking.
// (Same details for the website: frontend/lib/company.js)
export const COMPANY = {
  name: 'Shree Express Cargo',
  hubCity: 'Bhiwandi',
  hubState: 'Maharashtra',
};
// GST service code of our work (same as BILL_FROM.sac on the bills; a test checks)
export const SAC_CODE = '996511';
export const HUB_LOCATION = `${COMPANY.hubCity}, ${COMPANY.hubState}`;
