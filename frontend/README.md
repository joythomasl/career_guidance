# career_guidance frontend

[Project overview](../README.md) · [Placement API](../backend/README.md)

The React interface connects career discovery, roadmap selection and interview practice. TypeScript defines the data contracts, Zustand manages client state and Vite serves the app.

## Development

Run these commands inside the frontend directory with Node.js 22.12+.

~~~sh
npm ci
npm run dev:vite
~~~

Open [the local interface](http://127.0.0.1:5173). Start the placement API using the [root instructions](../README.md#run-locally) for the full roadmap flow. Bundled JSON provides fallback content when the API is unavailable.

Alternatively, npm run dev attempts to launch both servers. Use it when the Python interpreter selected by [the launcher](scripts/dev.mjs) has the backend dependencies installed. On Windows the launcher tries py first.

## Connecting a deployed API

Set the following value in frontend/.env.local and restart Vite. Replace the example origin with your API origin before building.

~~~dotenv
VITE_PLACEMENT_API=https://api.example.org
~~~

The development default is http://127.0.0.1:8000. Production defaults to same-origin requests. Keep secrets out of Vite variables and public assets.

## Where to edit

- [App.tsx](src/App.tsx) contains the main application flow.
- [placementApi.ts](src/placementApi.ts) defines API access and response types.
- [Pages](src/pages/) and [components](src/components/) contain screens and reusable controls.
- [Public data](public/) contains quiz scenarios, role definitions, company profiles and questions.

## Checks

~~~sh
npm run typecheck
npm test
npm run build
npm run preview
~~~

Preview serves the built interface. Check the API origin if development works but preview cannot load live data.
