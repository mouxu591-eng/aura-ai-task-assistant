# AURA AI Task Assistant

AURA is a quiet, focused task management assistant built with React, Express, SQLite, Tailwind CSS, D3, and Matter.js. It combines task tracking, focus sessions, habits, AI-assisted task decomposition, and a physics-inspired task view.

## Features

- Task creation, editing, completion, priorities, due dates, and subtasks
- Focus session tracking and focus-oriented task guidance
- Daily habit tracking
- AI chat and task decomposition through DeepSeek
- Local SQLite persistence

## Run Locally

**Prerequisites:** Node.js

1. Install dependencies:

   ```sh
   npm install
   ```

2. Create a local environment file:

   ```sh
   cp .env.example .env.local
   ```

3. Set `DEEPSEEK_API_KEY` in `.env.local` to your own DeepSeek API key.

4. Start the app:

   ```sh
   npm run dev
   ```

## Scripts

- `npm run dev` starts the Express and Vite development server.
- `npm run build` builds the frontend assets.
- `npm run preview` previews the built frontend.
- `npm run lint` runs TypeScript checks.

## Environment

Secrets belong in `.env.local`, which is ignored by Git. Do not commit API keys or local database files.

Required:

- `DEEPSEEK_API_KEY`

Optional:

- `DEEPSEEK_BASE_URL`
- `DEEPSEEK_CHAT_MODEL`
