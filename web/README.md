# LEO website

Plain HTML, CSS and JavaScript in `public/`, no build step. The backend Worker serves these files,
so `npm run dev` in `/backend` shows the site at http://localhost:8787.

- `index.html`: landing page plus the web version of LEO (sign up, pair, send notes and moods, countdowns, AI link)
- `styles.css`: LEO's look (plum, rose and peach, rounded type)
- `app.js`: talks to the same API as the iPhone app
