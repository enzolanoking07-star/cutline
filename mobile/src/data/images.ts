/**
 * Demo imagery (Unsplash / randomuser). Placeholder content only: production images
 * are uploaded by barbers to Supabase Storage. RemoteImage falls back gracefully if a URL fails.
 */
const u = (id: string, w = 800) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=70`;

export const portraits = {
  m1: 'https://randomuser.me/api/portraits/men/32.jpg',
  m2: 'https://randomuser.me/api/portraits/men/45.jpg',
  m3: 'https://randomuser.me/api/portraits/men/75.jpg',
  m4: 'https://randomuser.me/api/portraits/men/11.jpg',
  m5: 'https://randomuser.me/api/portraits/men/86.jpg',
  w1: 'https://randomuser.me/api/portraits/women/44.jpg',
  w2: 'https://randomuser.me/api/portraits/women/68.jpg',
  m6: 'https://randomuser.me/api/portraits/men/52.jpg',
  customer: 'https://randomuser.me/api/portraits/men/22.jpg',
};

export const shots = [
  u('1503951914875-452162b0f3f1'),
  u('1585747860715-2ba37e788b70'),
  u('1599351431202-1e0f0137899a'),
  u('1621605815971-fbc98d665033'),
  u('1622286342621-4bd786c2447c'),
  u('1605497788044-5a32c7078486'),
  u('1512690459411-b9245aed614b'),
  u('1593702275687-f8b402bf1fb5'),
  u('1517832606299-7ae9b720a186'),
  u('1534297635766-a262cdcb8ee4'),
  u('1567894340315-735d7c361db0'),
  u('1622287162716-f311baa1a2b8'),
];

export const welcomeHero = u('1503951914875-452162b0f3f1', 1200);
