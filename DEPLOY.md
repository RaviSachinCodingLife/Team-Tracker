# Deploying Pulse: MongoDB Atlas + Render (backend) + Vercel (frontend)

Do the steps in this order. Each step gives you something the next step needs.

## 0. Put the code on GitHub
```
cd pulse-team-tracker
git init
git add .
git commit -m "Pulse team tracker"
git branch -M main
git remote add origin https://github.com/YOUR-NAME/pulse-team-tracker.git
git push -u origin main
```
(Create the empty repo on github.com first. `.env` files are ignored, so no secrets get uploaded.)

## 1. MongoDB Atlas (the database)
1. Sign up at mongodb.com/atlas and create a free **M0** cluster.
2. **Database Access** > Add New Database User. Pick a username and password. Write both down. Avoid symbols in the password (if you use any, they must be URL-encoded in the link).
3. **Network Access** > Add IP Address > **Allow access from anywhere** (0.0.0.0/0). Render's free plan has no fixed IP, so this is needed.
4. **Database** > Connect > Drivers. Copy the link. It looks like:
   `mongodb+srv://USER:<password>@cluster0.abcde.mongodb.net/?retryWrites=true&w=majority`
5. Replace `<password>` with your real password and add the database name before the `?`:
   `mongodb+srv://USER:PASSWORD@cluster0.abcde.mongodb.net/pulse_tracker?retryWrites=true&w=majority`
   This is your **MONGO_URI**.

## 2. Render (the backend)
1. render.com > New > **Web Service** > connect your GitHub repo.
2. Fill in:
   - Root Directory: `server`
   - Runtime: Node
   - Build Command: `npm install`
   - Start Command: `npm start`
   - Instance type: Free
3. Under **Environment Variables** add:
   - `MONGO_URI` = the link from step 1
   - `CLIENT_URL` = leave empty for now (you fill it in step 4)
4. Click **Create Web Service**. Wait for "Live".
5. Copy your backend address, for example `https://pulse-api.onrender.com`.
6. Test it in the browser: open `https://pulse-api.onrender.com/api/health`. You should see `{"ok":true}`. Then open `/api/employees`. You should see the sample team (it is added automatically the first time).

## 3. Vercel (the frontend)
1. vercel.com > Add New > **Project** > import the same repo.
2. Set **Root Directory** to `client`. Framework should show Vite.
3. Open **Environment Variables** and add:
   - `VITE_API_URL` = `https://pulse-api.onrender.com/api`  (your Render address plus `/api`, no slash at the end)
4. Click **Deploy**. Copy the address, for example `https://pulse-team.vercel.app`.

## 4. Connect them (do not skip this)
1. Go back to Render > your service > Environment.
2. Set `CLIENT_URL` = `https://pulse-team.vercel.app` (no slash at the end).
3. Save. Render redeploys by itself.
4. Open your Vercel link. The team should load. If you see the red "Can't reach the API" bar, see below.

## 5. Updating later
Push to GitHub (`git push`). Render and Vercel both redeploy on their own.
If you change `VITE_API_URL`, click **Redeploy** in Vercel, because the value is baked in at build time.

## Common problems
- **Red "Can't reach the API" bar:** open the browser console (F12). A CORS error means `CLIENT_URL` on Render doesn't match your Vercel address exactly. A 404 or network error means `VITE_API_URL` is wrong or missing `/api`.
- **Render logs say "MongoDB connection failed":** check the password, the 0.0.0.0/0 rule in Atlas, and that `<password>` was replaced (no angle brackets).
- **First load is slow (about 30 to 60 seconds):** the free Render plan sleeps after 15 minutes without visitors. The next visit wakes it up. To keep it awake, add a free monitor (for example UptimeRobot) that pings `/api/health` every 10 minutes.
- **Using a custom domain on Vercel:** add it to `CLIENT_URL` too, separated by a comma.
