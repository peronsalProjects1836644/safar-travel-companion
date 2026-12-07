# Safar 2.0 supervisor briefing

Safar is a web app that plans trips inside Pakistan and guides the traveller on the road. This page lists only what is built and tested.

## What it does

- **Places.** 77 places across Pakistan, with search, filters, photos and a map.
- **Trip planner.** Pick a destination, dates, interests, budget level and pace. A rule-based planner builds the days. An AI planner is optional and falls back to the rules if the AI fails.
- **AI.** Optional, with a provider order for each feature. Trip planning tries OpenRouter (a free model, `openrouter/free` by default, plus up to 2 fallback models), then OpenAI (`gpt-6-luna`, OpenAI's smallest and cheapest model), then the standard planner. Chat tries OpenAI first, then OpenRouter, then shows an "assistant unavailable" message. A provider without a key is skipped. A slow or failing provider hands over to the next one. Each person gets 10 AI requests a day and the whole app 45. Only requests that return a usable answer count. After an OpenRouter limit the app pauses that provider for 15 minutes.
- **Budget.** A cost estimate in rupees with a range. It is not a live price.
- **Route planner.** Suggest a better order for a day, lock stops, reorder, recalculate and save. Road distance and time come from a public routing server. If it does not answer, the app shows straight-line estimates and says so.
- **Risk panel.** A guide built from weather, distance to help, dated admin notices and traveller reports. Each notice shows its source and date.
- **Live companion.** Start a trip, track position, see the next stop, get delay updates, share a live link that expires, and try a demo walk.
- **Safety.** National emergency numbers and a prepared WhatsApp message with the traveller's location.
- **Offline mode.** The phone saves the trip, emergency numbers, contacts and the last known location while online. The /offline page shows them without a connection. Signing out removes them.
- **Groups.** An organiser creates a group and an invite link. Members join, suggest places and vote. The organiser approves a place into a day or rejects it.
- **Urdu.** The interface switches to Urdu with right-to-left layout.
- **Admin.** Usage counts, users, place details and destination notices.

## How it was tested

- 140 automated backend tests, a lint check and a TypeScript and build check all pass.
- **Tested locally, in a browser, with test accounts:** offline mode, the route planner, groups, SOS, admin, the floating trip button and 14 Urdu pages at phone width.
- **Tested on the live site:** health, the service worker cache header and direct links. Nothing on the live site was tested while signed in.
- **AI:** automated tests cover each provider chain, the 3 model cap, the daily limits and the status endpoint. A run with two wrong keys confirmed the fallback to the standard planner and the chat message. Planning and chat with real keys on the live site have not been checked end to end.

## Limitations

- **No offline map tiles.** Maps need a connection.
- **No queued offline edits.** Changes made offline are not saved for later.
- **Help message needs mobile signal.** The saved location is the last known position, not live GPS.
- **Emergency numbers are national.** They are not checked for the area the traveller is in.
- **The group itinerary is a shared list.** It has no times or routes. Plan a trip to the same destination for those.
- **Risk is never an official safety rating.** The weights are illustrative settings, not validated science.
- **Routing is a heuristic.** The order comes from nearest neighbour and 2-opt, which is fast but not always the best. Road data comes from a public demo server meant for light use.
- **AI answers can be wrong or missing.** Planning starts on a free model with daily limits, so it can be slow, busy or unavailable. The limits are 10 requests per person and 45 for the whole app each day. The app then uses OpenAI, the standard planner, or says so.
- **Place data is limited.** 10 of 87 planned places could not be located and are missing. Some places have no photo. Nearby hospital help depends on a public map service and can be unavailable.
- **Urdu is machine-assisted.** A native speaker has not reviewed it. Place names, trip titles, tips and AI answers stay in English.
- **Free hosting.** The free tiers are for non-commercial use, and the first request after a quiet period can be slow.
