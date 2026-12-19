import type { Barber, BarberService, Booking, PortfolioItem, Profile, Review, WorkingHours } from '@/types/models';
import { portraits, shots } from './images';

/**
 * Realistic demonstration data for Phase 1–3. Replaced by Supabase queries in Phase 4.
 * Dates are generated relative to "now" so the demo always has upcoming appointments.
 */

export const DEMO_CUSTOMER_ID = 'c0000000-0000-4000-8000-000000000001';
export const DEMO_BARBER_ID = 'b0000000-0000-4000-8000-000000000001';
export const DEMO_BARBER_PROFILE_ID = 'a0000000-0000-4000-8000-000000000001';
export const DEMO_ADMIN_ID = 'e0000000-0000-4000-8000-000000000001';
/** Demo-mode password for every demo account. Never a real credential. */
export const DEMO_PASSWORD = 'demo1234';

/** Demo customer location: Stockholm Central. */
export const DEMO_USER_LOCATION = { latitude: 59.3303, longitude: 18.0586 };

const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();

const weekdays = (start: string, end: string, days = [1, 2, 3, 4, 5]): WorkingHours[] =>
  days.map((weekday) => ({ weekday, start, end }));

let serviceSeq = 0;
const svc = (barberId: string, name: string, minutes: number, kr: number, description?: string): BarberService => ({
  id: `s${(++serviceSeq).toString().padStart(3, '0')}-${barberId.slice(0, 4)}`,
  barberId,
  name,
  description,
  durationMinutes: minutes,
  priceMinor: kr * 100,
  isActive: true,
});

const portfolio = (barberId: string, idx: number[]): PortfolioItem[] =>
  idx.map((i, n) => ({ id: `${barberId.slice(0, 4)}-p${n}`, barberId, imageUrl: shots[i % shots.length] }));

type BarberSeed = Omit<Barber, 'services' | 'portfolio'> & {
  services: [string, number, number, string?][];
  shots: number[];
};

const seeds: BarberSeed[] = [
  {
    id: DEMO_BARBER_ID,
    profileId: DEMO_BARBER_PROFILE_ID,
    displayName: 'Adam Lindqvist',
    avatarUrl: portraits.m1,
    coverUrl: shots[0],
    bio: 'Klassiska och moderna klippningar med fokus på precisa fades. Utbildad i London, klipper på Södermalm sedan 2018. Avslappnad stämning, ärliga råd och ingen stress.',
    yearsExperience: 9,
    specialties: ['Skin fades', 'Saxklippning', 'Skäggformning'],
    serviceLocations: ['salon', 'customer_home', 'agreed'],
    address: 'Götgatan 48',
    area: 'Södermalm',
    city: 'Stockholm',
    location: { latitude: 59.3125, longitude: 18.0738 },
    ratingAverage: 4.9,
    ratingCount: 214,
    profileViews: 1843,
    isVerified: true,
    createdAt: daysAgo(900),
    workingHours: weekdays('09:00', '18:00', [1, 2, 3, 4, 5, 6]),
    services: [
      ['Klippning', 45, 350, 'Konsultation, tvätt, klippning och styling.'],
      ['Skin fade', 50, 390, 'Avslutas med foliershaver och skarp kantklippning.'],
      ['Skäggtrimning och formning', 25, 220],
      ['Klippning + skägg', 70, 520],
    ],
    shots: [0, 3, 5, 8, 10, 1],
  },
  {
    id: 'b0000000-0000-4000-8000-000000000002',
    profileId: 'p-b2',
    displayName: 'Yusuf Demir',
    avatarUrl: portraits.m2,
    coverUrl: shots[2],
    bio: 'Snabbt, skarpt och prisvärt. Specialist på tapers och texturerade crops. Drop in-känsla, men med bokning är din plats säker.',
    yearsExperience: 6,
    specialties: ['Tapers', 'Texturerade crops', 'Kantklippning'],
    address: 'Sveavägen 112',
    area: 'Vasastan',
    city: 'Stockholm',
    location: { latitude: 59.3446, longitude: 18.0535 },
    ratingAverage: 4.7,
    ratingCount: 389,
    profileViews: 2610,
    isVerified: true,
    createdAt: daysAgo(620),
    workingHours: weekdays('10:00', '19:00', [1, 2, 3, 4, 5, 6]),
    services: [
      ['Klippning', 30, 250],
      ['Taper fade', 40, 290],
      ['Barnklippning (under 12)', 25, 190],
      ['Endast kantklippning', 15, 120],
    ],
    shots: [2, 4, 7, 9],
  },
  {
    id: 'b0000000-0000-4000-8000-000000000003',
    profileId: 'p-b3',
    displayName: 'Elin Berg',
    avatarUrl: portraits.w1,
    coverUrl: shots[6],
    bio: 'Saxen först – för längre frisyrer, lockigt hår och mjuka former som växer ut snyggt. Jag tar mig tid att förstå hur ditt hår faktiskt beter sig.',
    yearsExperience: 11,
    specialties: ['Lockigt hår', 'Längre frisyrer', 'Saxklippning'],
    clientele: ['men', 'women'],
    address: 'Odengatan 21',
    area: 'Vasastan',
    city: 'Stockholm',
    location: { latitude: 59.3456, longitude: 18.0662 },
    ratingAverage: 4.95,
    ratingCount: 158,
    profileViews: 1390,
    isVerified: true,
    createdAt: daysAgo(1100),
    workingHours: weekdays('09:00', '17:00', [2, 3, 4, 5, 6]),
    services: [
      ['Saxklippning', 60, 450, 'Noggrann saxklippning, tvätt och finish.'],
      ['Lockigt hår', 75, 520],
      ['Lugg och putsning', 20, 180],
    ],
    shots: [6, 11, 1, 3, 8],
  },
  {
    id: 'b0000000-0000-4000-8000-000000000004',
    profileId: 'p-b4',
    displayName: 'Marcus Okafor',
    avatarUrl: portraits.m3,
    coverUrl: shots[7],
    bio: 'Specialist på afrohår. Sponge twists, mönster och knivskarpa shape-ups. Produkter för grovt och krulligt hår finns alltid på plats.',
    yearsExperience: 8,
    specialties: ['Afrohår', 'Mönster', 'Shape-ups'],
    address: 'Rinkebytorget 3',
    area: 'Rinkeby',
    city: 'Stockholm',
    location: { latitude: 59.3887, longitude: 17.9286 },
    ratingAverage: 4.8,
    ratingCount: 276,
    profileViews: 1985,
    isVerified: true,
    createdAt: daysAgo(780),
    workingHours: weekdays('11:00', '20:00', [1, 2, 3, 4, 5, 6]),
    services: [
      ['Klippning', 40, 260],
      ['Klippning + mönster', 60, 360],
      ['Sponge twists', 45, 300],
      ['Skäggkant', 15, 130],
    ],
    shots: [7, 9, 2, 4],
  },
  {
    id: 'b0000000-0000-4000-8000-000000000005',
    profileId: 'p-b5',
    displayName: 'Johan Ek',
    avatarUrl: portraits.m4,
    coverUrl: shots[10],
    bio: 'Traditionell herrfrisör. Rakning med varm handduk, klassiska sidbenor och pompadours. Kaffet bjuder vi på.',
    yearsExperience: 17,
    specialties: ['Rakning med varm handduk', 'Klassiska klippningar', 'Pompadour'],
    address: 'Strandvägen 7',
    area: 'Östermalm',
    city: 'Stockholm',
    location: { latitude: 59.3326, longitude: 18.0838 },
    ratingAverage: 4.6,
    ratingCount: 97,
    profileViews: 870,
    isVerified: true,
    createdAt: daysAgo(1500),
    workingHours: weekdays('08:00', '16:00'),
    services: [
      ['Klassisk klippning', 45, 420],
      ['Rakning med varm handduk', 40, 380],
      ['Hela paketet', 90, 720, 'Klippning, rakning med varm handduk och ansiktsmassage.'],
    ],
    shots: [10, 0, 5],
  },
  {
    id: 'b0000000-0000-4000-8000-000000000006',
    profileId: 'p-b6',
    displayName: 'Ali Haddad',
    avatarUrl: portraits.m5,
    coverUrl: shots[4],
    bio: 'Ny på Cutline, inte på att klippa. Sex år på en välbesökt salong i Malmö, nu egen på Kungsholmen. Öppningserbjudande på alla fades.',
    yearsExperience: 6,
    specialties: ['Fades', 'Skägg', 'Studentpriser'],
    clientele: ['men', 'kids'],
    serviceLocations: ['customer_home'],
    address: 'Fleminggatan 33',
    area: 'Kungsholmen',
    city: 'Stockholm',
    location: { latitude: 59.3332, longitude: 18.0378 },
    ratingAverage: 5,
    ratingCount: 3,
    profileViews: 144,
    isVerified: false,
    createdAt: daysAgo(12),
    workingHours: weekdays('10:00', '18:00', [1, 2, 3, 4, 5, 6, 0]),
    services: [
      ['Klippning', 30, 199],
      ['Fade', 40, 229],
      ['Klippning + skägg', 50, 299],
    ],
    shots: [4, 3, 11],
  },
  {
    id: 'b0000000-0000-4000-8000-000000000007',
    profileId: 'p-b7',
    displayName: 'Sara Nilsson',
    avatarUrl: portraits.w2,
    coverUrl: shots[11],
    bio: 'Specialist på kort hår för alla. Maskinklippning, pixie och rena undercuts. Lugn och sinnesvänlig salong.',
    yearsExperience: 7,
    specialties: ['Maskinklippning', 'Pixie', 'Undercuts'],
    address: 'Hornsgatan 92',
    area: 'Hornstull',
    city: 'Stockholm',
    location: { latitude: 59.3172, longitude: 18.0358 },
    ratingAverage: 4.85,
    ratingCount: 121,
    profileViews: 1102,
    isVerified: true,
    createdAt: daysAgo(500),
    workingHours: weekdays('10:00', '18:00', [2, 3, 4, 5, 6]),
    services: [
      ['Kort klippning', 40, 320],
      ['Maskinklippning', 20, 180],
      ['Undercut + styling', 50, 380],
    ],
    shots: [11, 6, 1],
  },
  {
    id: 'b0000000-0000-4000-8000-000000000008',
    profileId: 'p-b8',
    displayName: 'Nico Andersson',
    avatarUrl: portraits.m6,
    coverUrl: shots[8],
    bio: 'Nystartad. Låga priser för studenter och alla som vill hålla nere kostnaden. Enkla, rena klippningar gjorda ordentligt.',
    yearsExperience: 3,
    specialties: ['Budgetklippning', 'Snaggning'],
    address: 'Medborgarplatsen 4',
    area: 'Södermalm',
    city: 'Stockholm',
    location: { latitude: 59.3142, longitude: 18.0716 },
    ratingAverage: 0,
    ratingCount: 0,
    profileViews: 38,
    isVerified: false,
    createdAt: daysAgo(4),
    workingHours: weekdays('12:00', '20:00', [1, 2, 3, 4, 5]),
    services: [
      ['Klippning', 30, 179],
      ['Crew cut', 25, 159],
    ],
    shots: [8, 2],
  },
];

export const barbers: Barber[] = seeds.map(({ services, shots: s, ...b }) => ({
  ...b,
  services: services.map(([name, min, kr, desc]) => svc(b.id, name, min, kr, desc)),
  portfolio: portfolio(b.id, s),
}));

export const demoCustomer: Profile = {
  id: DEMO_CUSTOMER_ID,
  role: 'customer',
  fullName: 'Oskar Holm',
  email: 'oskar.holm@example.com',
  phone: '+46 70 123 45 67',
  avatarUrl: portraits.customer,
  city: 'Stockholm',
  createdAt: daysAgo(200),
};

/** Accounts available in demo mode (same emails as supabase/seed.sql). */
export const demoProfiles: Profile[] = [
  demoCustomer,
  { id: DEMO_BARBER_PROFILE_ID, role: 'barber', fullName: 'Adam Lindqvist', email: 'adam@example.com', avatarUrl: portraits.m1, city: 'Stockholm', createdAt: daysAgo(400) },
  { id: DEMO_ADMIN_ID, role: 'admin', fullName: 'Cutline Admin', email: 'admin@example.com', createdAt: daysAgo(500) },
];

const reviewers = ['Erik S.', 'Liam K.', 'Hugo P.', 'Omar A.', 'Noah B.', 'Felix W.', 'Ahmed R.', 'Lucas M.'];
const comments = [
  'Bästa fade jag fått i Stockholm. Tog sig tid och resultatet höll i veckor.',
  'Punktlig, trevlig och lyssnade verkligen på vad jag ville ha. Bokade igen direkt.',
  'Mycket prisvärt. Ren salong och ett skarpt resultat.',
  'Förklarade hur jag stylar det hemma. Mycket proffsigt.',
  'Bra klippning. Började lite sent men tog igen det med noggrannheten.',
  'Lätt det mest avslappnade frisörbesöket jag haft.',
];

export const reviews: Review[] = barbers.flatMap((b, bi) =>
  b.ratingCount === 0
    ? []
    : Array.from({ length: Math.min(4, b.ratingCount) }, (_, i) => ({
        id: `r-${bi}-${i}`,
        bookingId: `bk-hist-${bi}-${i}`,
        barberId: b.id,
        customerId: `c-${i}`,
        customerName: reviewers[(bi + i) % reviewers.length],
        rating: (i === 3 && b.ratingAverage < 4.8 ? 4 : 5) as Review['rating'],
        comment: comments[(bi * 2 + i) % comments.length],
        createdAt: daysAgo(3 + i * 9 + bi),
      })),
);

/** Build an ISO time `dayOffset` days from today at hh:mm local. */
const at = (dayOffset: number, hh: number, mm = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  d.setHours(hh, mm, 0, 0);
  return d.toISOString();
};
const plus = (iso: string, minutes: number) => new Date(new Date(iso).getTime() + minutes * 60_000).toISOString();

const mkBooking = (
  id: string,
  barber: Barber,
  serviceIdx: number,
  startsAt: string,
  status: Booking['status'],
  customerId = DEMO_CUSTOMER_ID,
  customerName = demoCustomer.fullName,
): Booking => {
  const s = barber.services[serviceIdx];
  return {
    id,
    barberId: barber.id,
    customerId,
    customerName,
    serviceId: s.id,
    serviceName: s.name,
    priceMinor: s.priceMinor,
    durationMinutes: s.durationMinutes,
    startsAt,
    endsAt: plus(startsAt, s.durationMinutes),
    status,
    createdAt: daysAgo(2),
  };
};

const [adam, yusuf, elin, marcus, johan] = barbers;

export const initialBookings: Booking[] = [
  // Demo customer
  mkBooking('bk-001', adam, 1, at(2, 11), 'confirmed'),
  mkBooking('bk-002', elin, 0, at(9, 14), 'pending'),
  mkBooking('bk-003', yusuf, 0, at(-21, 16), 'completed'),
  mkBooking('bk-004', johan, 2, at(-48, 9), 'completed'),
  mkBooking('bk-005', marcus, 0, at(-70, 13), 'cancelled_by_customer'),
  // Other customers on the demo barber's calendar (Adam)
  mkBooking('bk-101', adam, 0, at(0, 15), 'confirmed', 'c-x1', 'Viktor Lund'),
  mkBooking('bk-102', adam, 3, at(1, 10), 'confirmed', 'c-x2', 'Samir Haddad'),
  mkBooking('bk-103', adam, 2, at(1, 13, 30), 'pending', 'c-x3', 'Gustav Ek'),
  mkBooking('bk-104', adam, 0, at(3, 9, 30), 'pending', 'c-x4', 'Daniel Ross'),
  mkBooking('bk-105', adam, 1, at(4, 16), 'confirmed', 'c-x5', 'Isak Berg'),
  mkBooking('bk-106', adam, 0, at(-3, 12), 'completed', 'c-x6', 'Leo Strand'),
  mkBooking('bk-107', adam, 3, at(-6, 14), 'completed', 'c-x7', 'Anton Falk'),
  mkBooking('bk-108', adam, 1, at(-10, 10), 'completed', 'c-x8', 'Max Sjö'),
  mkBooking('bk-109', adam, 0, at(-15, 11), 'completed', 'c-x9', 'Elias Nord'),
];
