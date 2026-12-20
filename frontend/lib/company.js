// Company details shown on the website, app and printouts.
// Contact details are placeholders until the real ones are given.
export const COMPANY = {
  name: 'Shree Express Cargo',
  shortName: 'Shree Express',
  tagline: 'Fast & safe cargo across India',
  hubCity: 'Bhiwandi',
  hubState: 'Maharashtra',
  address: 'Lorem ipsum dolor sit amet, Bhiwandi, Mumbai, Maharashtra 421302',
  phone: '+91 00000 00000',
  email: 'info@example.com',
  hours: 'Mon – Sat, 9:00 AM – 8:00 PM',
};

// Our side of the client bills (ACB). Empty lines are left off the bill; bank details are in My Account;
// with a GST number the bill is headed "Tax Invoice", without one "Bill".
export const BILL_FROM = {
  address: `${COMPANY.hubCity}, ${COMPANY.hubState}`,
  phone: '',
  email: '',
  gstin: '',
  sac: '996511', // GST service code, fixed on every bill
};
