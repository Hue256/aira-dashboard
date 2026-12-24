/**
 * Mission AIRA A27 — Realistic Mock Dataset
 * Matches the EXACT Google Sheet schema (1 row per team with Lead, M2–M4, Mentor,
 * banking/UTR verification fields, and Drive/Proof URLs).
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

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickWeighted(rng, entries) {
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  let r = rng() * total;
  for (const [val, w] of entries) {
    r -= w;
    if (r <= 0) return val;
  }
  return entries[entries.length - 1][0];
}

const LOCATIONS = [
  {
    state: 'Andhra Pradesh',
    cities: [
      { city: 'Vijayawada', weight: 13, local: true, colleges: ['KL University', 'VR Siddhartha Engg College', 'SRM University AP', 'VIT-AP University'] },
      { city: 'Visakhapatnam', weight: 12, local: false, colleges: ['AU College of Engineering', 'Gayatri Vidya Parishad', 'GITAM Visakhapatnam'] },
      { city: 'Tirupati', weight: 8, local: false, colleges: ['IIT Tirupati', 'SVU College of Engineering', 'IIIT Sri City'] },
      { city: 'Guntur', weight: 6, local: true, colleges: ['Vignan University Guntur', 'RVR & JC College of Engg'] },
      { city: 'Kakinada', weight: 5, local: false, colleges: ['JNTUK Kakinada', 'Pragati Engineering College'] },
    ],
  },
  {
    state: 'Telangana',
    cities: [
      { city: 'Hyderabad', weight: 16, local: false, colleges: ['IIIT Hyderabad', 'BITS Pilani Hyderabad', 'CBIT Hyderabad', 'VNR VJIET Hyderabad'] },
    ],
  },
  {
    state: 'Tamil Nadu',
    cities: [
      { city: 'Chennai', weight: 8, local: false, colleges: ['IIT Madras', 'SSN College of Engg', 'SRM Kattankulathur'] },
      { city: 'Coimbatore', weight: 4, local: false, colleges: ['PSG Tech Coimbatore', 'Amrita Vishwa Vidyapeetham'] },
    ],
  },
  {
    state: 'Karnataka',
    cities: [
      { city: 'Bengaluru', weight: 7, local: false, colleges: ['RV College of Engg', 'BMS College of Engg', 'PES University'] },
      { city: 'Mysuru', weight: 3, local: false, colleges: ['SJCE Mysuru', 'NIE Mysuru'] },
    ],
  },
  {
    state: 'Maharashtra',
    cities: [
      { city: 'Mumbai', weight: 3, local: false, colleges: ['IIT Bombay', 'VJTI Mumbai'] },
      { city: 'Pune', weight: 3, local: false, colleges: ['COEP Tech Pune', 'PICT Pune'] },
    ],
  },
  {
    state: 'Kerala',
    cities: [
      { city: 'Kochi', weight: 3, local: false, colleges: ['CUSAT Kochi', 'Model Engineering College'] },
      { city: 'Kozhikode', weight: 2, local: false, colleges: ['NIT Calicut'] },
    ],
  },
  {
    state: 'Odisha',
    cities: [{ city: 'Bhubaneswar', weight: 3, local: false, colleges: ['IIT Bhubaneswar', 'KIIT University'] }],
  },
  {
    state: 'Gujarat',
    cities: [{ city: 'Ahmedabad', weight: 2, local: false, colleges: ['Nirma University', 'LD College of Engg'] }],
  },
  {
    state: 'West Bengal',
    cities: [{ city: 'Kolkata', weight: 2, local: false, colleges: ['Jadavpur University', 'IIT Kharagpur'] }],
  },
];

const STATE_SLOTS = [
  'Andhra Pradesh', 'Telangana', 'Andhra Pradesh', 'Tamil Nadu', 'Andhra Pradesh', 'Karnataka',
  'Andhra Pradesh', 'Maharashtra', 'Andhra Pradesh', 'Kerala', 'Andhra Pradesh', 'Telangana',
  'Andhra Pradesh', 'Tamil Nadu', 'Andhra Pradesh', 'Karnataka', 'Andhra Pradesh', 'Odisha',
  'Andhra Pradesh', 'Telangana', 'Andhra Pradesh', 'Gujarat', 'Andhra Pradesh', 'Tamil Nadu',
  'Andhra Pradesh', 'Karnataka', 'Telangana', 'Andhra Pradesh', 'Maharashtra', 'Andhra Pradesh',
  'Kerala', 'Telangana', 'Andhra Pradesh', 'Tamil Nadu', 'Karnataka', 'West Bengal',
];

const MALE_FIRST_NAMES = [
  'Aarav', 'Vivaan', 'Aditya', 'Rohan', 'Karthik', 'Arjun', 'Siddharth', 'Pranav',
  'Nikhil', 'Vikram', 'Harsh', 'Dev', 'Kunal', 'Manish', 'Tanmay', 'Abhinav',
  'Rahul', 'Yash', 'Varun', 'Dhruv', 'Rishabh', 'Akash', 'Tejas', 'Surya',
  'Aryan', 'Nithin', 'Shubham', 'Mihir', 'Ishaan', 'Gaurav', 'Sai', 'Sanket',
  'Charan', 'Tarun', 'Pavan', 'Rakesh', 'Naveen', 'Vamsi', 'Bharath', 'Mahesh',
];

const FEMALE_FIRST_NAMES = [
  'Ananya', 'Diya', 'Isha', 'Kavya', 'Meera', 'Nandini', 'Priya', 'Riya',
  'Shreya', 'Sneha', 'Tanvi', 'Vidya', 'Aishwarya', 'Bhavna', 'Divya', 'Harini',
  'Keerthi', 'Likhitha', 'Neha', 'Pooja', 'Roshni', 'Sanjana', 'Trisha', 'Varsha',
  'Sravani', 'Deepika', 'Bindu', 'Mounika', 'Jahnavi', 'Lavanya', 'Swapna', 'Sahithi',
];

const LAST_NAMES = [
  'Reddy', 'Naidu', 'Rao', 'Sharma', 'Patel', 'Nair', 'Iyer', 'Kulkarni',
  'Verma', 'Menon', 'Deshmukh', 'Joshi', 'Gupta', 'Pillai', 'Shetty', 'Chatterjee',
  'Bhat', 'Mehta', 'Kapoor', 'Krishnan', 'Choudhary', 'Raju', 'Prasad', 'Murthy',
  'Srinivasan', 'Gowda', 'Subramanian', 'Kamat', 'Pandey', 'Babu', 'Varma', 'Sastry',
];

const TEAM_NAMES = [
  'Comet Raiders', 'Orbital Pulse', 'Astra Vanguard', 'Apex Thrust', 'Nova Strikers',
  'Gravity Core', 'Vector Forge', 'Photon Drive', 'Stellar Drift', 'Titan Rovers',
  'Nebula Crew', 'Solaris Lab', 'Cosmos Unit', 'Kepler Works', 'Hyperion Bots',
  'Zenith Dynamics', 'Pulsar Pilots', 'Ignition Squad', 'Quasar Fleet', 'Aether Wing',
  'Vortex Core', 'Orbit Seekers', 'Helios Spark', 'Horizon Mecha', 'Eclipse Drive',
  'Velocity Grid', 'Polaris Crew', 'Starlight Tech', 'Quantum Leap', 'Kinetic Surge',
  'Galactic Edge', 'Trajectory X', 'Meteor Squad', 'Servo Storm', 'Orion Forge',
  'Circuit Nova',
];

const BANKS = [
  'State Bank of India',
  'HDFC Bank',
  'ICICI Bank',
  'Axis Bank',
  'Union Bank of India',
  'Canara Bank',
  'Kotak Mahindra Bank',
  'Bank of Baroda',
];

const MENTOR_DESIGNATIONS = [
  'Assistant Professor, ECE',
  'Associate Professor, Robotics',
  'Faculty Advisor, Mechatronics',
  'Assistant Professor, Mechanical',
  'HOD, Electronics & Comm.',
  'Lab Coordinator, AI & Robotics',
];

const ROLE_LABELS = ['Lead', 'M2', 'M3', 'M4'];

function slug(str) {
  return String(str).toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 12);
}

function genPhone(rng) {
  const prefix = ['98', '97', '99', '96', '94', '88', '70'][Math.floor(rng() * 7)];
  const mid = 100 + Math.floor(rng() * 899);
  const end = 10000 + Math.floor(rng() * 89999);
  return `+91 ${prefix}${mid} ${end}`;
}

function genAadhaar(rng) {
  const p1 = 2000 + Math.floor(rng() * 7999);
  const p2 = 1000 + Math.floor(rng() * 8999);
  const p3 = 1000 + Math.floor(rng() * 8999);
  return `${p1} ${p2} ${p3}`;
}

function uniqueName(rng, isFemale, usedNames, fallback) {
  const firstList = isFemale ? FEMALE_FIRST_NAMES : MALE_FIRST_NAMES;
  for (let i = 0; i < 25; i++) {
    const candidate = `${firstList[Math.floor(rng() * firstList.length)]} ${LAST_NAMES[Math.floor(rng() * LAST_NAMES.length)]}`;
    if (!usedNames.has(candidate)) {
      usedNames.add(candidate);
      return candidate;
    }
  }
  return fallback;
}

export function generateMockTeams(teamCount = 36) {
  const rng = createRng(20270427);
  const locByState = new Map(LOCATIONS.map((l) => [l.state, l]));
  const usedNames = new Set();
  const baseTime = new Date('2026-10-20T09:00:00Z').getTime();

  const teams = [];

  for (let t = 0; t < teamCount; t++) {
    const registrationId = `AIRA-T${String(t + 1).padStart(2, '0')}`;
    const teamName = TEAM_NAMES[t % TEAM_NAMES.length];
    const squadCount = rng() < 0.52 ? 3 : 4;
    const regFeeTotal = squadCount * EVENT_CONFIG.perMemberFee; // strictly ₹2,400 or ₹3,200
    const arena = rng() < 0.53 ? 'Comet Chase' : 'Galactic Goal';

    const state = STATE_SLOTS[t % STATE_SLOTS.length];
    const loc = locByState.get(state) || LOCATIONS[0];
    const cityObj = pickWeighted(rng, loc.cities.map((c) => [c, c.weight]));
    const college = cityObj.colleges[Math.floor(rng() * cityObj.colleges.length)];

    const composition = pickWeighted(rng, [
      ['Mixed', 52],
      ['All Boys', 32],
      ['All Girls', 16],
    ]);

    const genders = [];
    if (composition === 'All Boys') {
      for (let i = 0; i < squadCount; i++) genders.push('Male');
    } else if (composition === 'All Girls') {
      for (let i = 0; i < squadCount; i++) genders.push('Female');
    } else {
      genders.push('Male', 'Female');
      for (let i = 2; i < squadCount; i++) genders.push(rng() < 0.52 ? 'Male' : 'Female');
    }

    const dayOffset = Math.floor(rng() * 56);
    const hourOffset = Math.floor(rng() * 10);
    const submittedDate = new Date(baseTime + dayOffset * 86400000 + hourOffset * 3600000);
    const submittedAt = submittedDate.toISOString().slice(0, 16).replace('T', ' ');
    const txDate = submittedDate.toISOString().slice(0, 10);

    const members = [];
    let hostelBoys = 0;
    let hostelGirls = 0;
    let dayScholars = 0;

    for (let m = 0; m < squadCount; m++) {
      const isFemale = genders[m] === 'Female';
      const role = ROLE_LABELS[m];
      const name = uniqueName(rng, isFemale, usedNames, `Member ${t + 1}-${m + 1}`);
      const needsHostel = cityObj.local ? rng() < 0.18 : rng() < 0.72;
      const accom = needsHostel ? (isFemale ? 'Girls Hostel' : 'Boys Hostel') : 'Day Scholar';
      const accomFee = needsHostel ? EVENT_CONFIG.accommodationFee : 0;

      if (accom === 'Boys Hostel') hostelBoys += 1;
      else if (accom === 'Girls Hostel') hostelGirls += 1;
      else dayScholars += 1;

      const tshirtSize = isFemale
        ? pickWeighted(rng, [['XS', 18], ['S', 34], ['M', 32], ['L', 12], ['XL', 4]])
        : pickWeighted(rng, [['XS', 4], ['S', 14], ['M', 36], ['L', 30], ['XL', 16]]);

      const food = rng() < 0.56 ? 'Veg' : 'Non-Veg';

      members.push({
        role,
        isTeamLead: m === 0,
        name,
        phone: genPhone(rng),
        aadhaar: genAadhaar(rng),
        food,
        accom,
        accomFee,
        gender: isFemale ? 'Female' : 'Male',
        tshirtSize,
        photoUrl: '',
        cutoutUrl: '',
      });
    }

    const accomCount = hostelBoys + hostelGirls;
    const accomFeeTotal = accomCount * EVENT_CONFIG.accommodationFee;
    const totalPayable = regFeeTotal + accomFeeTotal;

    // Realistic payment verification states: ~86% Verified, ~8% Pending, ~6% Amount Mismatch
    const payRoll = rng();
    let paymentStatus = 'Verified';
    let transactionAmount = totalPayable;
    let utrReference = `${4100 + Math.floor(rng() * 5800)}${10000000 + Math.floor(rng() * 89999999)}`;
    let paymentProofUrl = `https://drive.google.com/file/d/mock-proof-${registrationId.toLowerCase()}/view`;

    if (payRoll >= 0.94) {
      paymentStatus = 'Mismatch';
      transactionAmount = Math.max(0, totalPayable - (rng() < 0.5 ? 250 : 800));
    } else if (payRoll >= 0.86) {
      paymentStatus = 'Pending';
      transactionAmount = 0;
      utrReference = '';
      paymentProofUrl = '';
    }

    const lead = members[0];
    const mentorIsFemale = rng() < 0.35;
    const mentorFirst = mentorIsFemale
      ? FEMALE_FIRST_NAMES[Math.floor(rng() * FEMALE_FIRST_NAMES.length)]
      : MALE_FIRST_NAMES[Math.floor(rng() * MALE_FIRST_NAMES.length)];
    const mentorLast = LAST_NAMES[Math.floor(rng() * LAST_NAMES.length)];
    const mentorPrefix = rng() < 0.55 ? 'Dr.' : 'Prof.';
    const mentorName = `${mentorPrefix} ${mentorFirst} ${mentorLast}`;
    const collegeDomain = `${slug(college)}.edu.in`;

    teams.push({
      registrationId,
      submittedAt,
      arena,
      teamName,
      college,
      city: cityObj.city,
      state,
      contactEmail: `${lead.name.toLowerCase().replace(/\s+/g, '.')}@${collegeDomain}`,
      squadCount,

      // Financials
      regFeeTotal,
      accomCount,
      accomFeeTotal,
      totalPayable,
      accountHolderName: rng() < 0.72 ? lead.name : `${lead.name.split(' ')[1]} Family A/C`,
      bankName: BANKS[Math.floor(rng() * BANKS.length)],
      transactionDate: paymentStatus === 'Pending' ? '' : txDate,
      transactionAmount,
      utrReference,
      paymentProofUrl,
      teamDriveFolderUrl: `https://drive.google.com/drive/folders/mock-${registrationId.toLowerCase()}`,
      paymentStatus,

      // Derived summaries
      teamComposition: composition,
      hostelBoys,
      hostelGirls,
      dayScholars,

      // Flattened Lead + M2–M4
      members,

      // Mentor
      mentor: {
        name: mentorName,
        phone: genPhone(rng),
        email: `${mentorFirst.toLowerCase()}.${mentorLast.toLowerCase()}@${collegeDomain}`,
        collegeIdImageUrl: '',
        designation: MENTOR_DESIGNATIONS[Math.floor(rng() * MENTOR_DESIGNATIONS.length)],
      },
    });
  }

  return teams;
}

export const MOCK_TEAMS = generateMockTeams(36);

export const MOCK_EXPENSES = [
  { id: 'EXP-01', category: 'Venue', description: 'Main Indoor Arena, Truss Lighting & Track Barricades', vendor: 'Apex Events Infra', amount: 34000, date: '2026-11-28' },
  { id: 'EXP-02', category: 'Venue', description: 'Power Generators, Backup UPS & Arena Flooring', vendor: 'VoltGrid Rentals', amount: 8500, date: '2026-12-04' },
  { id: 'EXP-03', category: 'Food', description: 'Participant Lunch & Evening Refreshments (Day 1 & Day 2)', vendor: 'SpiceRoute Catering', amount: 24500, date: '2026-12-10' },
  { id: 'EXP-04', category: 'Food', description: 'Volunteers, Judges & Faculty Hospitality', vendor: 'Campus Bistro Co.', amount: 4800, date: '2026-12-12' },
  { id: 'EXP-05', category: 'T-Shirts/Kits', description: 'Custom Printed AIRA A27 Event T-Shirts (145 pcs)', vendor: 'ThreadCraft Merch', amount: 22400, date: '2026-12-02' },
  { id: 'EXP-06', category: 'T-Shirts/Kits', description: 'Lanyards, NFC Badges, Certificates & Robotics Welcome Kits', vendor: 'PrintMatrix Studios', amount: 9200, date: '2026-12-09' },
  { id: 'EXP-07', category: 'Prizes', description: 'Comet Chase Cash Pool & Trophies (1st / 2nd / 3rd)', vendor: 'Event Treasury', amount: 22000, date: '2026-12-15' },
  { id: 'EXP-08', category: 'Prizes', description: 'Galactic Goal Cash Pool & Best Design Award', vendor: 'Event Treasury', amount: 13500, date: '2026-12-15' },
  { id: 'EXP-09', category: 'Misc', description: 'First Aid Station, Fire Extinguishers & Safety Marshals', vendor: 'MedGuard Services', amount: 6400, date: '2026-12-16' },
  { id: 'EXP-10', category: 'Misc', description: 'Media Coverage, Live Stream Gear & Promotional Banners', vendor: 'FrameShift Media', amount: 5200, date: '2026-12-17' },
];
