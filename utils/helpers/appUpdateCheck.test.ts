import {beforeEach, expect, it, vi} from "vitest";
import {openUpdateFromPush, runUpdateCheck} from "./appUpdateCheck";

const {get, openStore} = vi.hoisted(() => ({get: vi.fn(), openStore: vi.fn()}));
vi.mock("./openStore", () => ({openStore}));
vi.mock("@/lib/axios", () => ({default: {get}}));
vi.mock("@/utils/appVersion", () => ({
  INSTALLED_BUILD: 1,
  isUpdateCheckEnabled: () => true,
}));
vi.mock("@/store/useAppStore", () => ({
  useAppStore: {getState: () => ({token: "session", dismissedSoftBuild: 2}), setState: vi.fn()},
}));

beforeEach(() => vi.clearAllMocks());

it.each(["soft", "force"])("opens the current listing on a %s tap during resume", async (decision) => {
  get.mockResolvedValue({data: {decision, latestBuild: 2, storeUrl: "store", deferred: false}});
  await Promise.all([runUpdateCheck(), openUpdateFromPush()]);
  expect(get).toHaveBeenCalledTimes(1);
  expect(openStore).toHaveBeenCalledWith("store");
});

it("ignores stale, deferred and unverified updates", async () => {
  get.mockResolvedValueOnce({data: {decision: "allow", storeUrl: "store"}})
    .mockResolvedValueOnce({data: {decision: "force", deferred: true, storeUrl: "store"}})
    .mockRejectedValueOnce(new Error("offline"));
  for (let i = 0; i < 3; i++) await openUpdateFromPush();
  expect(openStore).not.toHaveBeenCalled();
});
