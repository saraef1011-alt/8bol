# 8bol — Online 8-ball pool

Cloudflare Workers + Durable Objects + Workers AI.

## Deploy
1. Create a Cloudflare Worker project connected to this repository.
2. Keep the repository root as the build directory.
3. Put the browser app at \`public/index.html\`.
4. Deploy with Wrangler. The \`AI\` binding and \`ROOMS\` Durable Object are declared in \`wrangler.toml\`.
5. Confirm Workers AI is enabled for the account and deploy the Durable Object migration.

## Current implementation
- Canvas pool table and basic ball motion/collisions
- Room WebSocket endpoint, join/presence, chat and rematch messages
- Workers AI chat endpoint
- Responsive lobby and game UI

## Important
This is an initial playable foundation, not a verified production-grade billiards simulation. Official 8-ball foul handling, turn/group assignment, secure authoritative physics, matchmaking queue, persistent profiles/rankings/history, spectator mode, reconnect recovery, private messaging, stickers, and AI opponent decision-making still require implementation and end-to-end testing before calling the game feature-complete.
