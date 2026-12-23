import {expect, it, vi} from "vitest";
import {getArray, matchRecentPlaces, pushToArray, RECENT_PLACE_KEY} from "../recentPlaceStorage";

vi.mock("expo-secure-store", () => {
  const data = new Map<string, string>();
  return {
    getItemAsync: async (key: string) => data.get(key),
    setItemAsync: async (key: string, value: string) => data.set(key, value),
  };
});

it("matches names and addresses across the newest five confirmed places", async () => {
  const places = Array.from({length: 6}, (_, index) => ({
    name: `Shop ${index}`,
    address: index === 1 ? "Manila" : "Cebu",
    coords: {lat: 10, lng: index},
  }));
  for (const place of places) await pushToArray(RECENT_PLACE_KEY, place);
  const history = await getArray(RECENT_PLACE_KEY);
  expect(matchRecentPlaces(history, " SHop ")).toEqual(places.slice(1).reverse());
  expect(matchRecentPlaces(history, "ni")).toEqual([places[1]]);
  expect(matchRecentPlaces(history, " s ")).toEqual([]);
  expect(matchRecentPlaces(history, "shop 0")).toEqual([]);

  await pushToArray(RECENT_PLACE_KEY, places[1]);
  expect(await getArray(RECENT_PLACE_KEY)).toEqual([places[1], ...history.slice(0, 4)]);
});
