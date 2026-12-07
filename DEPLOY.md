# Deploy Safar (free stack)

Order matters: Atlas, then GitHub, then the API on Vercel, then the website on Vercel, then connect them.
Use the one Google account for all of them.

## 1. MongoDB Atlas (database)
1. Open the project, then your cluster, then Database Access: add a user (username and password, read and write to any database).
2. Network Access: add `0.0.0.0/0` (Vercel has no fixed address).
3. Cluster, Connect, Drivers: copy the `mongodb+srv://...` string and put the password in it.
   If the password has symbols such as `@` or `#`, use letters and digits only.

## 2. Load the places into Atlas (once, from your computer)
In `backend`, with the venv active, put the Atlas string in `.env` as `MONGODB_URI`, then:
```
python -m scripts.seed_places --geocode --email YOUR_EMAIL
python -m scripts.seed_places --photos --email YOUR_EMAIL
python -m scripts.seed_places --import
```
Check: Atlas, Browse Collections, database `smart_tour`, collection `places` shows about 77 documents.

## 3. GitHub
Create a new empty repository. From the project root:
```
git init
git add .
git commit -m "Safar"
git branch -M main
git remote add origin https://github.com/USER/REPO.git
git push -u origin main
```
`.gitignore` keeps `.env` and `node_modules` out. Never commit a real key.

## 4. Vercel (API)
Add New, Project, pick the repository.
- Project name: `safar-api`
- Root Directory: `backend`
- Framework: FastAPI (detected from `app/asgi.py`)
- Environment variables:
  - `MONGODB_URI`: the Atlas string
  - `MONGODB_DB`: `smart_tour`
  - `JWT_SECRET`: a random value of 40 or more characters (`python -m scripts.gen_secret`)
  - `ENVIRONMENT`: `production`
  - `TRUST_PROXY`: `true`
  - `CORS_ORIGINS`: `http://localhost:5173` for now, set the website address in step 6
  - `NOMINATIM_CONTACT_EMAIL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`
  - `OPENROUTER_API_KEY`: optional, free models. `OPENROUTER_MODEL` defaults to `openrouter/free`. `OPENROUTER_FALLBACK_MODELS` is a comma list, and the model plus fallbacks may not exceed 3
  - `OPENAI_API_KEY`: optional. `OPENAI_MODEL` defaults to `gpt-6-luna`. Planning tries OpenRouter then OpenAI, and chat tries OpenAI then OpenRouter (`AI_PLANNER_PROVIDERS`, `AI_CHAT_PROVIDERS`)

When it is live, open `https://YOUR-API.vercel.app/health`. It should answer `ok`.

## 5. Vercel (website)
Add New, Project, pick the same repository.
- Project name: `safar`
- Root Directory: `frontend`
- Framework: Vite
- Environment variable: `VITE_API_URL` = your API address, no trailing slash

## 6. Connect
On the `safar-api` project, set `CORS_ORIGINS` to the website address (for example `https://safar.vercel.app`) and redeploy.
Open the website address, register, plan a trip.

## Look and feel settings
- **Theme.** The site follows the phone's light or dark setting. The theme button in the header lets a visitor choose Match my phone, Light or Dark, and the choice is remembered on that device. The map is darkened in the browser in the dark theme.
- **3D hero.** The Home hero is a 3D map that loads after the page is ready. The flat map shows instead when reduced motion or Save-Data is on, on a 2G connection, with fewer than 4 CPU cores, under 4 GB of memory, without WebGL, or when the scene runs slowly. It stays flat for the rest of that visit.
- **Turn the 3D hero off with one setting.** Set `VITE_HERO_3D` to `off` on the website project and redeploy. Everyone then gets the flat map and the 3D code is never downloaded. Add `?hero=flat` to any Home address to test the flat map.
- **Home data.** The Home page ships with a copy of the destinations and featured places so it draws at once. To refresh that copy after the places change, run `node scripts/refresh-snapshot.mjs https://YOUR-API.vercel.app` in `frontend` and commit `src/data/snapshot.json`.
- **Preview deployments.** A branch preview has its own address. The API only accepts the addresses in `CORS_ORIGINS`, so add the preview address there to see live data on a preview.

## Rollback
The commit before the UI upgrade is tagged `pre-ui-premium` (commit `d611fca`). To go back:

1. **Fast, on each Vercel project.** Open the `safar` project, then Deployments. Find the production deployment that was live before the upgrade, open its menu and choose Instant Rollback, then confirm. Do the same on `safar-api`. The old version is live again in seconds.
2. **Keep it that way, in git.** Instant Rollback pauses automatic production deploys on that project, so also revert the merge, otherwise the next push brings the upgrade back:
```
git checkout main
git pull
git log --first-parent --merges --oneline -n 3
git revert -m 1 MERGE_COMMIT
git push origin main
```
Replace `MERGE_COMMIT` with the commit from the `ui-premium` merge shown by the log. The revert is a new commit, so history is kept. Vercel builds it and the project goes back to normal automatic deploys.
3. **Check.** Open `/health` and `/health/ready` on the API, then the website. `git diff pre-ui-premium` should show no differences once the revert is in.

## Notes
- The API runs as a Vercel Function. A Hobby function may run for at most 300 seconds, and WebSocket connections close at that limit, so the live companion reconnects or falls back to plain HTTP.
- Rate limits and other in-memory state are per function instance.
- Free tiers are not meant for commercial use (Vercel Hobby is non-commercial). Fine for a university project.
- To add AI: put `OPENAI_API_KEY` in the `safar-api` environment variables, redeploy, then run `python -m scripts.check_openai` locally with the same key to confirm the model name.
