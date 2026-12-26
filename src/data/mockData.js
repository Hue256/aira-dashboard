/**
 * Mission AIRA A27 — Static Configuration Constants
 * All registration and team data is loaded exclusively from the authenticated /api/data endpoint
 * (or an optional local .xlsx / .csv file uploaded after signing in).
 */

export const ALL_INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
];

export const EVENT_CONFIG = {
  eventName: 'Mission AIRA A27',
  edition: '2026 Robotics Championship',
  venue: 'Andhra Pradesh · Main Robotics Arena',
  venueState: 'Andhra Pradesh',
  categories: [
    { name: 'Comet Chase', short: 'Comet Chase', fee: 800, color: '#22d3ee' },
    { name: 'Galactic Goal', short: 'Galactic Goal', fee: 800, color: '#f59e0b' },
  ],
  perMemberFee: 800,
  minTeamSize: 3,
  maxTeamSize: 4,
  minTeamFee: 2400,
  maxTeamFee: 3200,
  accommodationFee: 250,
  tshirtSizes: ['XS', 'S', 'M', 'L', 'XL'],
  expenseCategories: ['Venue', 'Food', 'T-Shirts/Kits', 'Prizes', 'Misc'],
};

export const TSHIRT_SIZE_CHART = [
  { size: 'XS', chestIn: 36, lengthIn: 25, shoulderIn: 16.0, chestCm: 91, lengthCm: 64, shoulderCm: 40.5 },
  { size: 'S',  chestIn: 38, lengthIn: 26, shoulderIn: 17.0, chestCm: 97, lengthCm: 66, shoulderCm: 43.0 },
  { size: 'M',  chestIn: 40, lengthIn: 27, shoulderIn: 18.0, chestCm: 102, lengthCm: 69, shoulderCm: 45.5 },
  { size: 'L',  chestIn: 42, lengthIn: 28, shoulderIn: 19.0, chestCm: 107, lengthCm: 71, shoulderCm: 48.0 },
  { size: 'XL', chestIn: 44, lengthIn: 29, shoulderIn: 20.0, chestCm: 112, lengthCm: 74, shoulderCm: 51.0 },
];
