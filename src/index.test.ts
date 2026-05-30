import { describe, expect, it } from "vitest";
import {
  abilityNames,
  displayName,
  labelsFromPokemon,
  matchesConfiguredFilters,
  matchesFilters,
  nativeStatus,
  parsePokemonSubjectId,
  pokemonKey,
  pokemonSubjectId,
  priorityFromPokemon,
  statMap,
  statusFromPokemon,
  subjectFromPokemon,
  typeNames,
} from "./index";

const config = {
  apiUrl: "https://pokeapi.co/api/v2",
  offset: 0,
  limit: 25,
};

const pikachu = {
  id: 25,
  name: "pikachu",
  base_experience: 112,
  height: 4,
  is_default: true,
  order: 35,
  weight: 60,
  abilities: [
    { is_hidden: false, slot: 1, ability: { name: "static", url: "https://pokeapi.co/api/v2/ability/9/" } },
    { is_hidden: true, slot: 3, ability: { name: "lightning-rod", url: "https://pokeapi.co/api/v2/ability/31/" } },
  ],
  forms: [{ name: "pikachu", url: "https://pokeapi.co/api/v2/pokemon-form/25/" }],
  location_area_encounters: "/api/v2/pokemon/25/encounters",
  moves: [
    { move: { name: "mega-punch", url: "https://pokeapi.co/api/v2/move/5/" } },
    { move: { name: "thunder-shock", url: "https://pokeapi.co/api/v2/move/84/" } },
  ],
  species: { name: "pikachu", url: "https://pokeapi.co/api/v2/pokemon-species/25/" },
  sprites: {
    front_default: "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/25.png",
    other: {
      "official-artwork": {
        front_default: "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/25.png",
      },
    },
  },
  stats: [
    { base_stat: 35, effort: 0, stat: { name: "hp", url: "https://pokeapi.co/api/v2/stat/1/" } },
    { base_stat: 55, effort: 0, stat: { name: "attack", url: "https://pokeapi.co/api/v2/stat/2/" } },
    { base_stat: 90, effort: 2, stat: { name: "speed", url: "https://pokeapi.co/api/v2/stat/6/" } },
  ],
  types: [{ slot: 1, type: { name: "electric", url: "https://pokeapi.co/api/v2/type/13/" } }],
};

describe("PokeAPI Pokemon helpers", () => {
  it("builds ids", () => {
    expect(pokemonKey(pikachu)).toBe("25");
    expect(pokemonSubjectId(pikachu)).toBe("pokeapi.pokemon:25");
    expect(parsePokemonSubjectId("pokeapi.pokemon:25")).toBe("25");
    expect(parsePokemonSubjectId("25")).toBe("25");
    expect(() => parsePokemonSubjectId("pokeapi.pokemon:not-valid")).toThrow(/expected id/);
  });

  it("maps records to subjects", () => {
    const subject = subjectFromPokemon(pikachu, "2026-05-30T16:20:00Z");
    expect(subject.id).toBe("pokeapi.pokemon:25");
    expect(subject.kind).toBe("pokeapi.pokemon");
    expect(subject.title).toBe("Pikachu #25");
    expect(subject.status).toBe("done");
    expect(subject.native_status).toBe("default");
    expect(subject.assignee).toBe("electric");
    expect(subject.priority).toBe(4);
    expect(subject.custom?.pokemon_id).toBe(25);
    expect(subject.custom?.name).toBe("pikachu");
    expect(subject.custom?.types).toEqual(["electric"]);
    expect(subject.custom?.abilities).toEqual(["static"]);
    expect(subject.custom?.hidden_abilities).toEqual(["lightning-rod"]);
    expect(subject.custom?.stats).toEqual({ hp: 35, attack: 55, speed: 90 });
    expect(subject.custom?.moves_count).toBe(2);
  });

  it("extracts Pokemon state", () => {
    expect(displayName("mr-mime")).toBe("Mr Mime");
    expect(typeNames(pikachu)).toEqual(["electric"]);
    expect(abilityNames(pikachu, false)).toEqual(["static"]);
    expect(abilityNames(pikachu, true)).toEqual(["lightning-rod"]);
    expect(abilityNames(pikachu, null)).toEqual(["static", "lightning-rod"]);
    expect(statMap(pikachu)).toEqual({ hp: 35, attack: 55, speed: 90 });
    expect(nativeStatus(pikachu)).toBe("default");
    expect(nativeStatus({ ...pikachu, is_default: false })).toBe("variant");
    expect(statusFromPokemon(pikachu)).toBe("done");
    expect(priorityFromPokemon({ ...pikachu, base_experience: 250 })).toBe(2);
    expect(priorityFromPokemon({ ...pikachu, base_experience: 150 })).toBe(3);
  });

  it("labels and filters records", () => {
    expect(labelsFromPokemon(pikachu)).toEqual([
      "pokeapi",
      "pokemon",
      "default",
      "type:electric",
      "ability:static",
      "hidden-ability:lightning-rod",
      "species:pikachu",
    ]);
    expect(matchesConfiguredFilters({ ...config, localQuery: "electric" }, pikachu)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, localQuery: "charizard" }, pikachu)).toBe(false);
    expect(matchesFilters(config, pikachu, { labels_all: ["pokeapi", "type:electric"] })).toBe(true);
    expect(matchesFilters(config, pikachu, { labels_any: ["type:water", "ability:static"] })).toBe(true);
    expect(matchesFilters(config, pikachu, { assignee: ["electric"] })).toBe(true);
  });
});
