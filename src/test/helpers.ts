import { FakeGitHub } from "../../tools/fake-github.ts";
import { config } from "../config";
import { GitHubClient } from "../github/client";
import { GitStore } from "../github/store";
import { initializeData } from "../data/service";
import type { Actor } from "../domain/model";

export const API = "https://api.fake.test";
export const ADMIN: Actor = { username: "yonetici", fullName: "Yönetici Bir" };

export function fakeRepo() {
  const gh = new FakeGitHub(config.owner, config.repo, {
    "oku-anahtari": "read",
    "yaz-anahtari": "write",
    "baska-depo-anahtari": "none",
    "baska-hesap-anahtari": "none",
  });
  gh.logins["baska-hesap-anahtari"] = "baska-biri";
  const storeFor = (token: string) =>
    new GitStore(
      new GitHubClient({
        apiUrl: API,
        owner: config.owner,
        repo: config.repo,
        token,
        fetch: gh.fetchFor(API),
      }),
    );
  return {
    gh,
    storeFor,
    write: storeFor("yaz-anahtari"),
    read: storeFor("oku-anahtari"),
  };
}

/** Veri dalı kurulmuş bir sahte depo. */
export async function setupData(drivers: string[] = []) {
  const repo = fakeRepo();
  await initializeData(repo.write, ADMIN, drivers);
  return { ...repo, ctx: { store: repo.write, actor: ADMIN } };
}
