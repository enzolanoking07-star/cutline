import type { GeoPoint } from '@/types/models';
import type { Area } from './areas';

/**
 * Swedish towns with the position of their centre. Used to suggest a city while
 * typing, to search from a city, and as the map position when an address cannot
 * be looked up. Any other city can still be typed in.
 */
const CITY_ROWS: [string, number, number][] = [
  ['Stockholm', 59.3293, 18.0686], ['Göteborg', 57.7089, 11.9746], ['Malmö', 55.605, 13.0038], ['Uppsala', 59.8586, 17.6389],
  ['Västerås', 59.6099, 16.5448], ['Örebro', 59.2753, 15.2134], ['Linköping', 58.4108, 15.6214], ['Helsingborg', 56.0465, 12.6945],
  ['Jönköping', 57.7826, 14.1618], ['Norrköping', 58.5877, 16.1924], ['Lund', 55.7047, 13.191], ['Umeå', 63.8258, 20.263],
  ['Gävle', 60.6749, 17.1413], ['Borås', 57.721, 12.9401], ['Södertälje', 59.1955, 17.6253], ['Eskilstuna', 59.3666, 16.5077],
  ['Halmstad', 56.6745, 12.8578], ['Växjö', 56.8777, 14.8091], ['Karlstad', 59.4022, 13.5115], ['Sundsvall', 62.3908, 17.3069],
  ['Östersund', 63.1792, 14.6357], ['Trollhättan', 58.2837, 12.2886], ['Luleå', 65.5848, 22.1547], ['Borlänge', 60.4858, 15.4371],
  ['Falun', 60.6065, 15.6355], ['Kalmar', 56.6634, 16.3568], ['Kristianstad', 56.0294, 14.1567], ['Karlskrona', 56.1612, 15.5869],
  ['Skövde', 58.391, 13.8451], ['Uddevalla', 58.3498, 11.9356], ['Skellefteå', 64.7507, 20.9528], ['Nyköping', 58.753, 17.0079],
  ['Varberg', 57.1056, 12.2508], ['Lidköping', 58.5052, 13.1577], ['Motala', 58.5371, 15.0365], ['Trelleborg', 55.3751, 13.1569],
  ['Landskrona', 55.8708, 12.8302], ['Örnsköldsvik', 63.2909, 18.7153], ['Ängelholm', 56.2428, 12.8622], ['Visby', 57.6348, 18.2948],
  ['Kiruna', 67.8558, 20.2253], ['Piteå', 65.3172, 21.4794], ['Sollentuna', 59.428, 17.9509], ['Täby', 59.4439, 18.0687],
  ['Huddinge', 59.237, 17.9819], ['Järfälla', 59.4235, 17.8349], ['Solna', 59.36, 18.0009], ['Sundbyberg', 59.3613, 17.9719],
  ['Nacka', 59.3105, 18.1637], ['Lidingö', 59.3667, 18.15], ['Botkyrka', 59.2, 17.8333], ['Haninge', 59.168, 18.1386],
  ['Mölndal', 57.6554, 12.0138], ['Kungsbacka', 57.4872, 12.0761], ['Alingsås', 57.93, 12.5334], ['Enköping', 59.6361, 17.0777],
  ['Katrineholm', 58.9959, 16.2072], ['Hässleholm', 56.1589, 13.7668], ['Sandviken', 60.6216, 16.7755], ['Värnamo', 57.186, 14.04],
  ['Ystad', 55.4295, 13.82], ['Norrtälje', 59.758, 18.7049], ['Märsta', 59.6216, 17.8546], ['Arvika', 59.6553, 12.5852],
  ['Hudiksvall', 61.729, 17.1036], ['Kungälv', 57.8706, 11.9805], ['Partille', 57.7395, 12.1064], ['Lerum', 57.7705, 12.269],
  ['Eslöv', 55.8392, 13.3039], ['Vänersborg', 58.38, 12.324], ['Härnösand', 62.6323, 17.9379], ['Ronneby', 56.2094, 15.276],
  ['Karlshamn', 56.1703, 14.8619],
];

export interface City {
  name: string;
  location: GeoPoint;
}

export const CITIES: City[] = CITY_ROWS.map(([name, latitude, longitude]) => ({ name, location: { latitude, longitude } })).sort((a, b) =>
  a.name.localeCompare(b.name, 'sv'),
);

const ALIASES: Record<string, string> = { gothenburg: 'Göteborg', goteborg: 'Göteborg', malmo: 'Malmö', gbg: 'Göteborg', sthlm: 'Stockholm' };

/** Lower case without accents or extra spaces: "  Malmö " → "malmo". */
export const placeKey = (s: string) =>
  s.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ');

export function findCity(name: string): City | undefined {
  const key = placeKey(name);
  if (!key) return undefined;
  const alias = ALIASES[key];
  return CITIES.find((c) => placeKey(c.name) === key || c.name === alias);
}

/** Cities whose name starts with what was typed (then those that contain it), at most `limit`. */
export function suggestCities(query: string, limit = 6): City[] {
  const q = placeKey(query);
  if (!q) return [];
  const starts = CITIES.filter((c) => placeKey(c.name).startsWith(q));
  const contains = CITIES.filter((c) => !starts.includes(c) && placeKey(c.name).includes(q));
  return [...starts, ...contains].slice(0, limit);
}

/** "göteborg" → "Göteborg" (a known city keeps its spelling; others get a capital letter). */
export function tidyCityName(name: string): string {
  const known = findCity(name);
  if (known) return known.name;
  const t = name.trim().replace(/\s+/g, ' ');
  return t ? t[0].toLocaleUpperCase('sv-SE') + t.slice(1) : t;
}

/** A city as a place to search from (the location picker works with areas). */
export const cityAsArea = (c: City): Area => ({ name: c.name, city: c.name, location: c.location });

/** Rough box around Sweden, to reject a lookup that landed somewhere else. */
export function inSweden(p: GeoPoint): boolean {
  return p.latitude > 55 && p.latitude < 69.2 && p.longitude > 10.5 && p.longitude < 24.3;
}
