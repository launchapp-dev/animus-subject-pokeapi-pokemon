# animus-subject-pokeapi-pokemon

Animus subject backend for PokeAPI Pokemon data.

The plugin queries the PokeAPI REST API, maps Pokemon records into `pokeapi.pokemon` subjects, and supports Pokemon detail lookups plus local filtering by status, assignee, labels, search text, and update time.

## Configuration

All settings are optional.

| Environment variable | Description |
| --- | --- |
| `POKEAPI_API_URL` | API base URL. Defaults to `https://pokeapi.co/api/v2`. |
| `POKEAPI_OFFSET` | Pokemon list offset. Defaults to `0`. |
| `POKEAPI_LIMIT` | Maximum Pokemon to fetch, 1-25. Defaults to `25`. |
| `POKEAPI_LOCAL_QUERY` | Local text query applied after fetch. |

## Development

```bash
npm ci
npm run typecheck
npm test
npm run build
npm run manifest
```

## Install

```bash
animus plugin install launchapp-dev/animus-subject-pokeapi-pokemon
```
