// Meteo dei prossimi giorni (idee extra, v0.7.1)
// Servizio gratuito Open-Meteo: non serve nessuna chiave. Previsioni fino a 16 giorni.
// Dati meteo di Open-Meteo.com (licenza CC BY 4.0): va scritto sotto il meteo.

const FORECAST = 'https://api.open-meteo.com/v1/forecast';
const GEOCODE = 'https://geocoding-api.open-meteo.com/v1/search';
const FRESH = 60 * 60 * 1000; // dopo un'ora si chiede di nuovo
export const MAX_DAYS = 16;

// Codici meteo internazionali (WMO) → icona e parola
const CODES = [
  [[0], '☀️', 'Sereno'], [[1], '🌤️', 'Poco nuvoloso'], [[2], '⛅', 'Nuvoloso'], [[3], '☁️', 'Coperto'],
  [[45, 48], '🌫️', 'Nebbia'], [[51, 53, 55], '🌦️', 'Pioviggine'], [[56, 57], '🌧️', 'Pioviggine gelata'],
  [[61], '🌦️', 'Pioggia debole'], [[63], '🌧️', 'Pioggia'], [[65], '🌧️', 'Pioggia forte'], [[66, 67], '🌧️', 'Pioggia gelata'],
  [[71], '🌨️', 'Neve debole'], [[73], '🌨️', 'Neve'], [[75], '❄️', 'Neve forte'], [[77], '🌨️', 'Nevischio'],
  [[80], '🌦️', 'Rovesci'], [[81], '🌧️', 'Rovesci'], [[82], '⛈️', 'Rovesci forti'], [[85, 86], '🌨️', 'Rovesci di neve'],
  [[95], '⛈️', 'Temporale'], [[96, 99], '⛈️', 'Temporale con grandine'],
];
export function describe(code) {
  const c = CODES.find(([list]) => list.includes(code));
  return c ? { icon: c[1], label: c[2] } : { icon: '🌡️', label: '' };
}

const readCache = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const writeCache = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* memoria piena: pazienza */ } };

// Previsione giorno per giorno: [{ date: 'AAAA-MM-GG', code, max, min, rain }]
// Se sei offline torna l'ultima previsione salvata (con la sua ora), se c'è.
export async function forecast(lat, lon) {
  const key = `valigia.meteo.${lat.toFixed(2)},${lon.toFixed(2)}`;
  const cached = readCache(key);
  if (cached && Date.now() - cached.at < FRESH) return cached;
  try {
    if (!navigator.onLine) throw new Error('offline');
    const q = new URLSearchParams({
      latitude: lat.toFixed(4), longitude: lon.toFixed(4), timezone: 'auto', forecast_days: String(MAX_DAYS),
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    });
    const res = await fetch(`${FORECAST}?${q}`);
    if (!res.ok) throw new Error(`meteo ${res.status}`);
    const d = (await res.json()).daily || {};
    const days = (d.time || []).map((date, i) => ({
      date,
      code: d.weather_code?.[i],
      max: d.temperature_2m_max?.[i],
      min: d.temperature_2m_min?.[i],
      rain: d.precipitation_probability_max?.[i],
    })).filter((x) => Number.isFinite(x.max) && Number.isFinite(x.min));
    const out = { at: Date.now(), days };
    writeCache(key, out);
    return out;
  } catch (e) {
    if (cached) return { ...cached, old: true };
    throw e;
  }
}

// Coordinate di una città dal nome, senza chiave (serve solo se Geoapify non c'è)
export async function findCity(name) {
  const city = String(name || '').split(/[,(]/)[0].trim();
  if (!city) return null;
  const key = `valigia.meteoGeo.${city.toLowerCase()}`;
  const cached = readCache(key);
  if (cached) return cached;
  const res = await fetch(`${GEOCODE}?${new URLSearchParams({ name: city, count: '1', language: 'it', format: 'json' })}`);
  if (!res.ok) return null;
  const r = ((await res.json()).results || [])[0];
  if (!r || !Number.isFinite(r.latitude)) return null;
  const out = { lat: r.latitude, lon: r.longitude };
  writeCache(key, out);
  return out;
}
