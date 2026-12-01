# Safar 2.0 supervisor briefing

Safar is a web app that plans trips inside Pakistan and guides the traveller on the road. This page lists only what is built and tested.

## What it does

- **Places.** 77 places across Pakistan, with search, filters, photos and a map.
- **Trip planner.** Pick a destination, dates, interests, budget level and pace. A rule-based planner builds the days. An AI planner is optional and falls back to the rules if the AI fails.
- **AI.** Optional. The server calls an OpenRouter free model, `openrouter/free` by default, with an optional fallback list set in the server settings. Each person gets 10 AI requests a day and the whole app 45, which stays under the roughly 50 a day that free OpenRouter models allow. When a limit is reached, or OpenRouter reports its own limit, trips use the standard planner and chat says so. After an OpenRouter limit the app pauses AI calls for 15 minutes.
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
- **AI:** the failure path was tested in a browser with a wrong key. The daily limits and the pause after an OpenRouter limit are covered by automated tests. Planning and chat with a real free model have not been run end to end yet, so the exact model in use is not confirmed.

## Limitations

- **No offline map tiles.** Maps need a connection.
- **No queued offline edits.** Changes made offline are not saved for later.
- **Help message needs mobile signal.** The saved location is the last known position, not live GPS.
- **Emergency numbers are national.** They are not checked for the area the traveller is in.
- **The group itinerary is a shared list.** It has no times or routes. Plan a trip to the same destination for those.
- **Risk is never an official safety rating.** The weights are illustrative settings, not validated science.
- **Routing is a heuristic.** The order comes from nearest neighbour and 2-opt, which is fast but not always the best. Road data comes from a public demo server meant for light use.
- **AI answers come from a free model with daily limits.** The limits are 10 requests per person and 45 for the whole app each day. The free model can be busy, wrong or unavailable, and the app then falls back to the standard planner or says so.
- **Place data is limited.** 10 of 87 planned places could not be located and are missing. Some places have no photo. Nearby hospital help depends on a public map service and can be unavailable.
- **Urdu is machine-assisted.** A native speaker has not reviewed it. Place names, trip titles, tips and AI answers stay in English.
- **Free hosting.** The free tiers are for non-commercial use, and the first request after a quiet period can be slow.
