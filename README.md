 # Pulse – Team Progress Tracker
React + TypeScript + MUI + Framer Motion (Aceternity-style effects) + Three.js (3D) · Node/Express · MongoDB (Mongoose)

## Run
1. Start MongoDB (local `mongod`, or a free MongoDB Atlas URI).
2. Backend:  `cd server && npm install && cp .env.example .env && npm start`   (http://localhost:5000, auto-seeds demo team)
3. Frontend: `cd client && npm install && npm run dev`                          (http://localhost:5173, proxies /api)

## Features
- Floating pill navigation with sliding tab, animated logo, cursor glow background
- Dashboard bento grid: 3D hero, count-up stats, moving team marquee, animated progress bars
- Cards glide between board columns; shimmer loading; tilt + spotlight cards
- Team directory: photo, role, department, contact, skills, progress ring, add/edit/delete, photo upload
- Task board (To do / In progress / Review / Done) with progress sliders, priorities, due dates
- All data stored in MongoDB (employees, tasks)

## Aceternity note
Aceternity UI components are Tailwind-based copy-paste snippets. To keep this MUI project clean, the same effects
(3D tilt card, spotlight hover, aurora background, moving-border button, text reveal) are re-implemented in `client/src/ui.tsx`
with Framer Motion. You can paste any other Aceternity component later if you add Tailwind.
