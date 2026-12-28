import { calendarEvents, cleanCity, defaultCity, findCities, localCityTime } from './city-context.js';

const options = values => values.map(([value, label]) => `<option value="${value}">${label}</option>`).join('');

export const cityDialog = `
  <dialog id="city-settings">
    <form class="dialog-body" id="city-form">
      <div class="section-heading"><h2>Scrolling city</h2><button type="button" class="text-button" id="close-city">Close</button></div>
      <label class="city-field"><span id="city-target-label">Apply to</span><select id="city-target" aria-labelledby="city-target-label"></select></label>
      <fieldset class="city-location">
        <legend>Location</legend>
        <div class="join-actions">
          <input id="city-query" type="search" aria-label="City or town" placeholder="City or town" maxlength="48" autocomplete="off">
          <button id="find-city" class="button secondary" type="button">Find city</button>
        </div>
        <div class="city-location-actions">
          <button id="name-city" class="text-button" type="button">Use this name</button>
          <button id="clear-city" class="text-button" type="button">Use generic city</button>
        </div>
        <ul id="city-results" class="city-list" aria-label="Matching cities" hidden></ul>
        <p id="city-location-status" role="status"></p>
      </fieldset>
      <div class="city-grid">
        <label class="city-field" id="city-layout-field"><span id="city-layout-label">Panel layout</span><select id="city-layout" aria-labelledby="city-layout-label">${options([
          ['wall', 'Wall panorama'], ['panels', 'Linked panels'], ['fit', 'Fit each shape'],
        ])}</select></label>
        <label class="city-field"><span id="city-terrain-label">Neighborhood</span><select id="city-terrain" aria-labelledby="city-terrain-label">${options([
          ['auto', 'Automatic'], ['downtown', 'Downtown'], ['waterfront', 'Waterfront'], ['hills', 'Hills'],
        ])}</select></label>
        <label class="city-field"><span id="city-look-label">Lighting</span><select id="city-look" aria-labelledby="city-look-label">${options([
          ['auto', 'Local time'], ['daylight', 'Daylight'], ['sunset', 'Sunset'], ['midnight', 'Midnight'],
        ])}</select></label>
        <label class="city-field"><span id="city-weather-label">Weather</span><select id="city-weather" aria-labelledby="city-weather-label">${options([
          ['auto', 'Live weather'], ['clear', 'Clear'], ['clouds', 'Cloudy'], ['rain', 'Rain'], ['snow', 'Snow'], ['fog', 'Fog'], ['storm', 'Storm'],
        ])}</select></label>
        <label class="city-field"><span id="city-season-label">Season &amp; holidays</span><select id="city-season" aria-labelledby="city-season-label">${options([
          ['auto', 'Calendar'], ['off', 'Off'], ['winter', 'Winter lights'], ['halloween', 'Halloween'], ['newyear', 'New Year'],
          ['spring', 'Spring bloom'], ['celebration', 'Celebration'],
        ])}</select></label>
      </div>
      <p id="city-layout-description"></p>
      <fieldset class="city-events">
        <legend>Local events</legend>
        <p>Event names appear on downtown signs during their scheduled dates.</p>
        <div class="city-grid">
          <label class="city-field">Event name <input id="city-event-name" maxlength="48" placeholder="Neighborhood block party"></label>
          <label class="city-field">Date <input id="city-event-date" type="date"></label>
        </div>
        <div class="city-location-actions">
          <button type="button" class="text-button" id="city-add-event">Add event</button>
          <label for="city-calendar" class="text-button upload-button">Import .ics calendar</label>
          <input id="city-calendar" class="visually-hidden" type="file" accept=".ics,text/calendar">
        </div>
        <ul id="city-events" class="city-list"></ul>
      </fieldset>
      <p id="city-form-status" role="status"></p>
      <div class="city-submit"><small>Live weather by Open-Meteo</small><div class="city-location-actions"><button id="city-join-wall" type="button" class="text-button" hidden>Join wall city</button><button type="submit" class="button primary">Apply city</button></div></div>
    </form>
  </dialog>`;

const layoutHelp = {
  wall: 'Every shape reveals a different part of the same wall-size city.',
  panels: 'The street runs left to right with its horizon aligned inside every shape.',
  fit: 'Each shape gets the full skyline, with synchronized motion and weather.',
};

export function bindCityControls({ context, apply, joinWall }) {
  const dialog = document.querySelector('#city-settings');
  const form = document.querySelector('#city-form');
  const target = document.querySelector('#city-target');
  const query = document.querySelector('#city-query');
  const results = document.querySelector('#city-results');
  const locationStatus = document.querySelector('#city-location-status');
  const notice = document.querySelector('#city-form-status');
  const join = document.querySelector('#city-join-wall');
  const eventName = document.querySelector('#city-event-name');
  const eventDate = document.querySelector('#city-event-date');
  const eventList = document.querySelector('#city-events');
  const fields = Object.fromEntries(['layout', 'terrain', 'look', 'weather', 'season'].map(name => [name, document.querySelector('#city-' + name)]));
  let draft, wall, selected;
  let lookup = 0;

  function clearResults() {
    results.hidden = true;
    results.replaceChildren();
  }

  function locationChanged(location) {
    const { name, latitude, longitude, country, timezone } = location;
    draft = { ...draft, name, latitude, longitude, country, timezone };
    query.value = draft.name;
    eventDate.value ||= localCityTime(draft.timezone).date;
    locationStatus.textContent = draft.latitude !== null ? (location.label || draft.name) + ' · live weather available' :
      draft.name ? draft.name + ' · choose a matching city to enable live weather' : 'Generic city';
    clearResults();
  }

  function renderEvents() {
    eventList.replaceChildren(...draft.events.map((event, index) => {
      const item = document.createElement('li'), title = document.createElement('span'), remove = document.createElement('button');
      title.textContent = event.title + ' · ' + event.start + (event.end === event.start ? '' : ' to ' + event.end);
      remove.type = 'button';
      remove.className = 'text-button';
      remove.textContent = 'Remove';
      remove.setAttribute('aria-label', 'Remove ' + event.title);
      remove.addEventListener('click', () => {
        draft.events = draft.events.filter((_, position) => position !== index);
        renderEvents();
        remove.blur();
      });
      item.append(title, remove);
      return item;
    }));
  }

  function layoutDescription() {
    const individual = target.value === 'single';
    document.querySelector('#city-layout-field').hidden = individual;
    join.hidden = !individual || !selected?.city;
    document.querySelector('#city-layout-description').textContent = individual ?
      'This shape gets its own city, fitted inside its outline.' : layoutHelp[fields.layout.value];
  }

  function loadDraft() {
    lookup += 1;
    draft = { ...(target.value === 'single' ? selected?.city || wall : wall) };
    for (const [name, field] of Object.entries(fields)) field.value = draft[name];
    eventName.value = '';
    eventDate.value = '';
    notice.textContent = '';
    locationChanged(draft);
    renderEvents();
    layoutDescription();
  }

  async function search() {
    const name = query.value.trim();
    if (name.length < 2) { locationStatus.textContent = 'Enter at least two letters.'; return; }
    const request = ++lookup;
    clearResults();
    locationStatus.textContent = 'Searching for ' + name + '…';
    try {
      const cities = await findCities(name);
      if (request !== lookup) return;
      if (!cities.length) {
        locationStatus.textContent = 'No matches. Try a nearby town or use this name.';
        return;
      }
      results.replaceChildren(...cities.map(city => {
        const item = document.createElement('li'), button = document.createElement('button');
        button.type = 'button';
        button.className = 'button secondary';
        button.textContent = city.label;
        button.addEventListener('click', () => locationChanged(city));
        item.append(button);
        return item;
      }));
      results.hidden = false;
      locationStatus.textContent = 'Choose a matching city.';
    } catch (error) {
      if (request === lookup) locationStatus.textContent = 'Location search is unavailable. You can still use this name and choose weather manually.';
    }
  }

  query.addEventListener('input', () => { lookup += 1; clearResults(); });
  query.addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); void search(); }
  });
  document.querySelector('#find-city').addEventListener('click', () => void search());
  document.querySelector('#name-city').addEventListener('click', () => {
    lookup += 1;
    locationChanged({ ...defaultCity, name: query.value.trim() });
  });
  document.querySelector('#clear-city').addEventListener('click', () => {
    lookup += 1;
    locationChanged(defaultCity);
  });
  document.querySelector('#city-add-event').addEventListener('click', addEvent);
  eventName.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); addEvent(); } });
  function addEvent() {
    if (!eventName.value.trim() || !eventDate.value) { notice.textContent = 'Give the event a name and date.'; return; }
    if (draft.events.length >= 6) { notice.textContent = 'Remove an event to make room for another.'; return; }
    const today = localCityTime(draft.timezone).date;
    if (eventDate.value < today) { notice.textContent = 'Choose today or a future date.'; return; }
    draft.events = [...draft.events, { title: eventName.value.trim(), start: eventDate.value, end: eventDate.value }];
    eventName.value = '';
    notice.textContent = '';
    renderEvents();
  }
  document.querySelector('#city-calendar').addEventListener('change', async event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    const openDraft = draft;
    try {
      if (file.size > 512_000) throw new Error('Choose a calendar under 500 KB.');
      const events = calendarEvents(await file.text(), openDraft.timezone);
      if (draft !== openDraft || !dialog.open) return;
      if (!events.length) throw new Error('This calendar has no supported upcoming events.');
      const combined = [...draft.events];
      for (const item of events) {
        if (!combined.some(event => event.title === item.title && event.start === item.start)) combined.push(item);
      }
      combined.sort((a, b) => a.start.localeCompare(b.start));
      draft.events = combined.slice(0, 6);
      notice.textContent = 'Showing the next ' + draft.events.length + (draft.events.length === 1 ? ' event.' : ' events.');
      renderEvents();
    } catch (error) {
      if (draft === openDraft && dialog.open) notice.textContent = error.message;
    }
  });
  target.addEventListener('change', loadDraft);
  fields.layout.addEventListener('change', layoutDescription);
  join.addEventListener('click', () => {
    if (joinWall(selected)) dialog.close();
    else notice.textContent = 'That shape changed while city settings were open. Close and select it again.';
  });
  document.querySelector('#close-city').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { lookup += 1; });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (query.value.trim() !== draft.name) {
      if (!results.hidden) { locationStatus.textContent = 'Choose a matching city or use this name.'; return; }
      locationChanged({ ...defaultCity, name: query.value.trim() });
    }
    if (eventName.value.trim()) {
      notice.textContent = 'Choose Add event to include the event on this form.';
      return;
    }
    const city = cleanCity({ ...draft, ...Object.fromEntries(Object.entries(fields).map(([name, field]) => [name, field.value])) });
    if (apply(city, target.value === 'single' ? selected : null)) dialog.close();
    else notice.textContent = 'That shape changed while city settings were open. Close and select it again.';
  });

  return () => {
    const state = context();
    wall = state.city;
    selected = state.selected;
    target.replaceChildren(new Option(state.mapped ? 'All shapes' : 'Full projection', 'all'));
    if (selected) target.add(new Option(selected.label, 'single'));
    target.value = selected && !state.all ? 'single' : 'all';
    loadDraft();
    dialog.showModal();
  };
}
