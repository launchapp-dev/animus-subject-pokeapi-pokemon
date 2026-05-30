import { definePlugin, PluginKind, type Subject, type SubjectBackend, type SubjectListParams, type SubjectStatus } from "@launchapp-dev/animus-plugin-sdk";

const NAME = "animus-subject-pokeapi-pokemon";
const VERSION = "0.1.0";
const SUBJECT_KIND = "pokeapi.pokemon";
const DEFAULT_API_URL = "https://pokeapi.co/api/v2";

interface Config {
  apiUrl: string;
  offset: number;
  localQuery?: string;
  limit: number;
}

interface NamedResource {
  name?: string;
  url?: string;
}

interface PokemonAbilityEntry {
  is_hidden?: boolean;
  slot?: number;
  ability?: NamedResource;
}

interface PokemonMoveEntry {
  move?: NamedResource;
}

interface PokemonStatEntry {
  base_stat?: number;
  effort?: number;
  stat?: NamedResource;
}

interface PokemonTypeEntry {
  slot?: number;
  type?: NamedResource;
}

interface PokemonSprites {
  front_default?: string | null;
  front_shiny?: string | null;
  back_default?: string | null;
  back_shiny?: string | null;
  other?: {
    "official-artwork"?: {
      front_default?: string | null;
      front_shiny?: string | null;
    };
    home?: {
      front_default?: string | null;
      front_shiny?: string | null;
    };
  };
}

interface Pokemon {
  id?: number;
  name?: string;
  base_experience?: number | null;
  height?: number | null;
  is_default?: boolean;
  order?: number | null;
  weight?: number | null;
  abilities?: PokemonAbilityEntry[];
  forms?: NamedResource[];
  location_area_encounters?: string;
  moves?: PokemonMoveEntry[];
  species?: NamedResource;
  sprites?: PokemonSprites;
  stats?: PokemonStatEntry[];
  types?: PokemonTypeEntry[];
  [key: string]: unknown;
}

interface PokemonListResponse {
  count?: number;
  next?: string | null;
  previous?: string | null;
  results?: NamedResource[];
}

function optionalEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  return raw === "" ? undefined : raw;
}

function normalizeBaseUrl(raw: string | undefined, fallback: string): string {
  return (raw ?? fallback).replace(/\/+$/, "");
}

function readPositiveInt(raw: string | undefined, fallback: number, max: number): number {
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 1) return fallback;
  return Math.min(value, max);
}

function readNonNegativeInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 0) return fallback;
  return value;
}

function readConfig(): Config {
  return {
    apiUrl: normalizeBaseUrl(optionalEnv("POKEAPI_API_URL"), DEFAULT_API_URL),
    offset: readNonNegativeInt(optionalEnv("POKEAPI_OFFSET"), 0),
    localQuery: optionalEnv("POKEAPI_LOCAL_QUERY"),
    limit: readPositiveInt(optionalEnv("POKEAPI_LIMIT"), 25, 25),
  };
}

function encodePart(value: string): string {
  return encodeURIComponent(value);
}

function decodePart(value: string): string {
  return decodeURIComponent(value);
}

function pokemonKey(pokemon: Pokemon): string {
  return pokemon.id === undefined ? "" : String(pokemon.id);
}

function pokemonSubjectId(pokemon: Pokemon): string {
  return `${SUBJECT_KIND}:${encodePart(pokemonKey(pokemon))}`;
}

function parsePokemonSubjectId(id: string): string {
  const raw = id.startsWith(`${SUBJECT_KIND}:`) ? id.slice(`${SUBJECT_KIND}:`.length) : id;
  const pokemonId = decodePart(raw).trim();
  if (!pokemonId || !/^\d+$/.test(pokemonId)) throw new Error(`expected id '${SUBJECT_KIND}:<pokemon-id>', got '${id}'`);
  return pokemonId;
}

function normalized(value: string | number | undefined | null, maxLength = 80): string | undefined {
  const label = String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return label ? label.slice(0, maxLength) : undefined;
}

function displayName(value: string | undefined): string | undefined {
  if (!value) return undefined;
  return value.split("-").filter(Boolean).map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" ");
}

function names(values: NamedResource[] | undefined): string[] {
  return (values ?? []).map((entry) => entry.name).filter((name): name is string => Boolean(name));
}

function typeNames(pokemon: Pokemon): string[] {
  return (pokemon.types ?? [])
    .slice()
    .sort((left, right) => (left.slot ?? 0) - (right.slot ?? 0))
    .map((entry) => entry.type?.name)
    .filter((name): name is string => Boolean(name));
}

function abilityNames(pokemon: Pokemon, hidden: boolean | null = null): string[] {
  return (pokemon.abilities ?? [])
    .filter((entry) => hidden === null || Boolean(entry.is_hidden) === hidden)
    .map((entry) => entry.ability?.name)
    .filter((name): name is string => Boolean(name));
}

function statMap(pokemon: Pokemon): Record<string, number> {
  const stats: Record<string, number> = {};
  for (const entry of pokemon.stats ?? []) {
    const key = normalized(entry.stat?.name, 60);
    if (key && entry.base_stat !== undefined) stats[key] = entry.base_stat;
  }
  return stats;
}

function nativeStatus(pokemon: Pokemon): string {
  return pokemon.is_default === false ? "variant" : "default";
}

function statusFromPokemon(_pokemon: Pokemon): SubjectStatus {
  return "done";
}

function priorityFromPokemon(pokemon: Pokemon): number {
  const baseExperience = pokemon.base_experience ?? 0;
  if (baseExperience >= 250) return 2;
  if (baseExperience >= 150) return 3;
  return 4;
}

function labelsFromPokemon(pokemon: Pokemon): string[] {
  const labels = new Set<string>(["pokeapi", "pokemon", nativeStatus(pokemon)]);
  for (const typeName of typeNames(pokemon)) {
    const label = normalized(typeName);
    if (label) labels.add(`type:${label}`);
  }
  for (const ability of abilityNames(pokemon, false).slice(0, 6)) {
    const label = normalized(ability);
    if (label) labels.add(`ability:${label}`);
  }
  for (const ability of abilityNames(pokemon, true).slice(0, 4)) {
    const label = normalized(ability);
    if (label) labels.add(`hidden-ability:${label}`);
  }
  const species = normalized(pokemon.species?.name);
  if (species) labels.add(`species:${species}`);
  return [...labels];
}

function subjectFromPokemon(pokemon: Pokemon, fetchedAt = new Date().toISOString()): Subject {
  const key = pokemonKey(pokemon);
  const pokemonName = displayName(pokemon.name) ?? `PokeAPI Pokemon ${key}`;
  const types = typeNames(pokemon);
  const abilities = abilityNames(pokemon, false);
  const hiddenAbilities = abilityNames(pokemon, true);
  const artworkUrl = pokemon.sprites?.other?.["official-artwork"]?.front_default ?? pokemon.sprites?.other?.home?.front_default ?? pokemon.sprites?.front_default;
  return {
    id: pokemonSubjectId(pokemon),
    kind: SUBJECT_KIND,
    title: key ? `${pokemonName} #${key}` : pokemonName,
    description: `${pokemonName} from PokeAPI${types.length ? ` (${types.join(", ")})` : ""}.`,
    status: statusFromPokemon(pokemon),
    created_at: fetchedAt,
    updated_at: fetchedAt,
    labels: labelsFromPokemon(pokemon),
    assignee: types[0],
    url: key ? `${DEFAULT_API_URL}/pokemon/${encodePart(key)}` : undefined,
    native_status: nativeStatus(pokemon),
    priority: priorityFromPokemon(pokemon),
    custom: {
      pokemon_id: pokemon.id,
      name: pokemon.name,
      base_experience: pokemon.base_experience,
      height: pokemon.height,
      weight: pokemon.weight,
      is_default: pokemon.is_default,
      order: pokemon.order,
      species: pokemon.species?.name,
      types,
      abilities,
      hidden_abilities: hiddenAbilities,
      stats: statMap(pokemon),
      moves_count: pokemon.moves?.length ?? 0,
      forms: names(pokemon.forms),
      location_area_encounters: pokemon.location_area_encounters,
      sprite_url: pokemon.sprites?.front_default,
      artwork_url: artworkUrl,
      raw: pokemon,
    },
  };
}

function matchesConfiguredFilters(config: Config, pokemon: Pokemon): boolean {
  if (!config.localQuery) return true;
  const needle = config.localQuery.toLowerCase();
  const haystack = [
    pokemonKey(pokemon),
    pokemon.name,
    pokemon.species?.name,
    String(pokemon.base_experience ?? ""),
    String(pokemon.height ?? ""),
    String(pokemon.weight ?? ""),
    ...typeNames(pokemon),
    ...abilityNames(pokemon, null),
    ...names(pokemon.forms),
  ].join(" ").toLowerCase();
  return haystack.includes(needle);
}

function matchesFilters(config: Config, pokemon: Pokemon, params: SubjectListParams): boolean {
  if (!pokemonKey(pokemon) || !matchesConfiguredFilters(config, pokemon)) return false;
  const subject = subjectFromPokemon(pokemon);
  if (params.status && params.status.length > 0 && !params.status.includes(subject.status)) return false;
  if (params.assignee && params.assignee.length > 0 && (!subject.assignee || !params.assignee.includes(subject.assignee))) return false;
  const labels = new Set(subject.labels ?? []);
  if (params.labels_all && !params.labels_all.every((label) => labels.has(label))) return false;
  if (params.labels_any && params.labels_any.length > 0 && !params.labels_any.some((label) => labels.has(label))) return false;
  if (params.updated_since && new Date(subject.updated_at) < new Date(params.updated_since)) return false;
  return true;
}

function listLimit(params: SubjectListParams, fallback: number): number {
  const value = params.limit;
  if (value === undefined || !Number.isFinite(value) || value < 1) return fallback;
  return Math.min(Math.trunc(value), fallback);
}

class PokeApiPokemonClient {
  constructor(private readonly config: Config) {}

  async requestJson<T>(pathOrUrl: string, query: Record<string, string | number | undefined> = {}): Promise<T> {
    const url = pathOrUrl.startsWith("http://") || pathOrUrl.startsWith("https://") ? new URL(pathOrUrl) : new URL(`${this.config.apiUrl}${pathOrUrl}`);
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": `${NAME}/${VERSION} (https://github.com/launchapp-dev/${NAME}; mailto:opensource@launchapp.dev)`,
      },
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`PokeAPI ${response.status} ${response.statusText}: ${text.slice(0, 500)}`);
    return JSON.parse(text) as T;
  }

  async list(limit: number): Promise<Pokemon[]> {
    const response = await this.requestJson<PokemonListResponse>("/pokemon", {
      limit,
      offset: this.config.offset,
    });
    const resources = response.results ?? [];
    return Promise.all(resources.map((resource) => this.requestJson<Pokemon>(resource.url ?? `/pokemon/${encodePart(resource.name ?? "")}`)));
  }

  async get(id: string): Promise<Pokemon> {
    const pokemon = await this.requestJson<Pokemon>(`/pokemon/${encodePart(id)}`);
    if (!pokemon || !pokemonKey(pokemon)) throw new Error(`PokeAPI Pokemon not found: ${id}`);
    return pokemon;
  }
}

function buildBackend(): SubjectBackend {
  let cached: { client: PokeApiPokemonClient; config: Config } | null = null;
  const runtime = (): { client: PokeApiPokemonClient; config: Config } => {
    if (!cached) {
      const config = readConfig();
      cached = { client: new PokeApiPokemonClient(config), config };
    }
    return cached;
  };
  return {
    async list(params) {
      const { client, config } = runtime();
      const pokemon = await client.list(listLimit(params, config.limit));
      return {
        subjects: pokemon.filter((entry) => matchesFilters(config, entry, params)).map((entry) => subjectFromPokemon(entry)),
        next_cursor: null,
        fetched_at: new Date().toISOString(),
      };
    },
    async get(params) {
      const { client } = runtime();
      return subjectFromPokemon(await client.get(parsePokemonSubjectId(params.id)));
    },
    schema() {
      return {
        kinds: [SUBJECT_KIND],
        status_values: ["ready", "in-progress", "blocked", "done", "cancelled"],
        supports_watch: false,
        supports_create: false,
        supports_pagination: false,
        native_status_values: ["default", "variant"],
        status_dispatch_hints: [
          { native_status: "default", status: "done" },
          { native_status: "variant", status: "done" },
        ],
        custom_fields: [
          "pokemon_id",
          "name",
          "base_experience",
          "height",
          "weight",
          "is_default",
          "order",
          "species",
          "types",
          "abilities",
          "hidden_abilities",
          "stats",
          "moves_count",
          "forms",
          "location_area_encounters",
          "sprite_url",
          "artwork_url",
          "raw",
        ],
      };
    },
    async health() {
      try {
        const { client } = runtime();
        await client.list(1);
        return { status: "healthy", uptime_ms: null, memory_usage_bytes: null, last_error: null };
      } catch (err) {
        return { status: "unhealthy", uptime_ms: null, memory_usage_bytes: null, last_error: String(err) };
      }
    },
  };
}

export {
  PokeApiPokemonClient,
  abilityNames,
  displayName,
  labelsFromPokemon,
  listLimit,
  matchesConfiguredFilters,
  matchesFilters,
  names,
  nativeStatus,
  parsePokemonSubjectId,
  pokemonKey,
  pokemonSubjectId,
  priorityFromPokemon,
  statMap,
  statusFromPokemon,
  subjectFromPokemon,
  typeNames,
};

const plugin = definePlugin({
  kind: PluginKind.SubjectBackend,
  name: NAME,
  version: VERSION,
  description: "PokeAPI Pokemon subject backend plugin for Animus",
  subject_kinds: [SUBJECT_KIND],
  env_required: [
    { name: "POKEAPI_API_URL", description: `Optional PokeAPI API base URL. Defaults to ${DEFAULT_API_URL}.`, required: false },
    { name: "POKEAPI_OFFSET", description: "Optional Pokemon list offset. Defaults to 0.", required: false },
    { name: "POKEAPI_LIMIT", description: "Optional maximum Pokemon count from 1 to 25. Defaults to 25.", required: false },
    { name: "POKEAPI_LOCAL_QUERY", description: "Optional local text query applied to Pokemon after fetch.", required: false },
  ],
  impl: buildBackend(),
});

function isDirectRun(): boolean {
  const entry = process.argv[1] ?? "";
  return entry.endsWith("index.cjs") || entry.endsWith("index.js") || entry.endsWith(NAME);
}

if (isDirectRun()) {
  plugin.run().catch((err) => {
    process.stderr.write(`[${NAME}] fatal: ${String(err)}\n`);
    process.exit(1);
  });
}
