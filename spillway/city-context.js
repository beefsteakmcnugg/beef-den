// Dates in a city scene refer to the city's calendar, independent of the projector's timezone.
export const cityLayouts = ['wall', 'panels', 'fit'];
export const cityLooks = ['auto', 'midnight', 'sunset', 'daylight'];
export const cityTerrain = ['auto', 'downtown', 'waterfront', 'hills'];
export const citySeasons = ['auto', 'off', 'winter', 'halloween', 'newyear', 'spring', 'celebration'];
export const cityWeather = ['auto', 'clear', 'clouds', 'rain', 'snow', 'fog', 'storm'];
export const defaultCity = {
  name: '', country: '', latitude: null, longitude: null, timezone: '',
  layout: 'wall', look: 'auto', terrain: 'auto', season: 'auto', weather: 'auto', events: [],
};

function compact(value, size) {
  return typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, size) : '';
}

function dateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value ? value : '';
}

const zoneValidity = new Map();
function timezoneOf(value) {
  const zone = compact(value, 64);
  if (!zone) return '';
  if (!zoneValidity.has(zone)) {
    let result = '';
    try { result = new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone; } catch { /* Invalid zone. */ }
    if (zoneValidity.size >= 120) zoneValidity.clear();
    zoneValidity.set(zone, result);
  }
  return zoneValidity.get(zone);
}

export function cleanCity(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  const name = compact(value.name, 48);
  const coordinates = name && Number.isFinite(value.latitude) && Math.abs(value.latitude) <= 90 &&
    Number.isFinite(value.longitude) && Math.abs(value.longitude) <= 180;
  const events = Array.isArray(value.events) ? value.events.slice(0, 6).flatMap(event => {
    const title = compact(event?.title, 48), start = dateOnly(event?.start), end = dateOnly(event?.end) || start;
    return title && start && end >= start ? [{ title, start, end }] : [];
  }) : [];
  return {
    name, country: /^[A-Z]{2}$/.test(value.country) ? value.country : '',
    latitude: coordinates ? Math.round(value.latitude * 100) / 100 : null,
    longitude: coordinates ? Math.round(value.longitude * 100) / 100 : null,
    timezone: timezoneOf(value.timezone),
    layout: cityLayouts.includes(value.layout) ? value.layout : 'wall',
    look: cityLooks.includes(value.look) ? value.look : 'auto',
    terrain: cityTerrain.includes(value.terrain) ? value.terrain : 'auto',
    season: citySeasons.includes(value.season) ? value.season : 'auto',
    weather: cityWeather.includes(value.weather) ? value.weather : 'auto',
    events,
  };
}

const clocks = new Map();
export function localCityTime(timezone, now = new Date()) {
  if (!clocks.has(timezone)) {
    if (clocks.size >= 32) clocks.clear();
    clocks.set(timezone, new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone || undefined, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
    }));
  }
  const parts = Object.fromEntries(clocks.get(timezone).formatToParts(now).map(({ type, value }) => [type, value]));
  return { date: parts.year + '-' + parts.month + '-' + parts.day, hour: Number(parts.hour) };
}

export function resolveCity(config, conditions, now = new Date()) {
  const { date, hour } = localCityTime(config.timezone, now);
  const day = date.slice(5), month = Number(day.slice(0, 2));
  let season = config.season;
  if (season === 'auto') {
    if (day >= '12-29' || day <= '01-02') season = 'newyear';
    else if (day >= '12-18' && day <= '12-28') season = 'winter';
    else if (day >= '10-25' && day <= '10-31') season = 'halloween';
    else if ((config.country === 'US' && day === '07-04') || (config.country === 'CA' && day === '07-01') ||
      (config.country === 'FR' && day === '07-14')) season = 'celebration';
    else if ((config.latitude ?? 0) >= 0 ? month === 4 : month === 10) season = 'spring';
    else season = 'off';
  }
  const event = config.events.find(item => item.start <= date && date <= item.end)?.title || '';
  const look = config.look === 'auto' ? hour < 6 || hour >= 20 ? 'midnight' : hour < 8 || hour >= 17 ? 'sunset' : 'daylight' : config.look;
  return { look, season, event, weather: config.weather === 'auto' ? conditions?.type || 'clear' : config.weather };
}

export function weatherType(code) {
  if (code >= 95) return 'storm';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if (code === 45 || code === 48) return 'fog';
  return code >= 1 ? 'clouds' : 'clear';
}

async function fetchJson(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(9000) });
  if (!response.ok) throw new Error('The location service is temporarily unavailable.');
  return response.json();
}

export async function findCities(query) {
  const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
  url.search = new URLSearchParams({ name: query, count: 7, language: 'en', format: 'json' });
  const { results = [] } = await fetchJson(url);
  return results.map(item => ({
    ...cleanCity({ name: item.name, country: item.country_code, latitude: item.latitude, longitude: item.longitude, timezone: item.timezone }),
    label: [...new Set([item.name, item.admin1, item.country].filter(Boolean))].join(', '),
  }));
}

const weatherCache = new Map();
export function cityWeatherState(config, now = Date.now()) {
  if (config.weather !== 'auto') return { type: config.weather };
  if (config.latitude === null) return {};
  const key = config.latitude + ',' + config.longitude;
  let entry = weatherCache.get(key);
  if (!entry) {
    if (weatherCache.size >= 24) weatherCache.delete(weatherCache.keys().next().value);
    entry = { refresh: 0 };
    weatherCache.set(key, entry);
  }
  if (now >= entry.refresh) {
    entry.refresh = now + 120000;
    entry.loading = true;
    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.search = new URLSearchParams({
      latitude: config.latitude, longitude: config.longitude, current: 'weather_code',
    });
    void fetchJson(url).then(({ current }) => {
      if (!Number.isFinite(current?.weather_code)) throw new Error('Weather unavailable');
      entry.type = weatherType(current.weather_code);
      entry.refresh = Date.now() + 15 * 60 * 1000;
      entry.failed = false;
    }).catch(() => { entry.failed = true; }).finally(() => { entry.loading = false; });
  }
  return entry;
}

function calendarDay(value, timezone) {
  if (/^\d{8}$/.test(value)) return dateOnly(value.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3'));
  const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(value);
  if (!match) return '';
  const [, y, m, d, hour, minute, second, utc] = match;
  const day = dateOnly(y + '-' + m + '-' + d);
  if (!day || !utc) return day;
  const instant = new Date(day + 'T' + hour + ':' + minute + ':' + second + 'Z');
  return Number.isFinite(+instant) ? localCityTime(timezone, instant).date : '';
}

export function calendarEvents(input, timezone, now = new Date()) {
  const today = localCityTime(timezone, now).date;
  const cleaned = input.replace(/\r?\n[ \t]/g, '');
  if (!/BEGIN:VCALENDAR/i.test(cleaned)) throw new Error('Choose a valid .ics calendar.');
  const result = [];
  for (const [, block] of cleaned.matchAll(/BEGIN:VEVENT\r?\n([\s\S]*?)\r?\nEND:VEVENT/gi)) {
    const field = name => new RegExp('^' + name + '(?:;[^:\\r\\n]*)?:([^\\r\\n]*)', 'mi').exec(block)?.[1] || '';
    if (field('STATUS').toUpperCase() === 'CANCELLED') continue;
    const title = field('SUMMARY').replace(/\\([,;\\])/g, '$1').replace(/\\n/gi, ' ');
    const start = calendarDay(field('DTSTART'), timezone);
    const rawEnd = field('DTEND');
    let end = calendarDay(rawEnd, timezone) || start;
    // The end of an all-day calendar entry is exclusive.
    if (/^\d{8}$/.test(rawEnd) && end > start) {
      const last = new Date(end + 'T00:00:00Z');
      last.setUTCDate(last.getUTCDate() - 1);
      end = last.toISOString().slice(0, 10);
    }
    if (start && title && end >= today) result.push({ title, start, end });
  }
  result.sort((a, b) => a.start.localeCompare(b.start));
  return cleanCity({ events: result }).events;
}
