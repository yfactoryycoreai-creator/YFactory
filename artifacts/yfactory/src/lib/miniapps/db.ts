import Dexie, { type Table } from "dexie";

export const MINIAPPS_DB_NAME = "yfactory_miniapps_v1";

/** Safe per-app offline storage limits so a buggy mini-app loop can never fill phone storage. */
export const MINIAPP_MAX_DATA_BYTES_PER_APP = 512 * 1024; // ~512 KB total valueJson per appId
export const MINIAPP_MAX_KEYS_PER_APP = 200;

export type MiniAppCategory =
  | "productivity"
  | "finance"
  | "study"
  | "utility"
  | "creative"
  | "other";

export type MiniAppRecord = {
  id: string;
  title: string;
  description: string;
  icon: string;
  category: MiniAppCategory;
  htmlCode: string;
  version: number;
  pinned: 0 | 1;
  createdAt: number;
  updatedAt: number;
};

export type MiniAppDataRecord = {
  /** Composite primary key: `${appId}::${key}` */
  pk: string;
  appId: string;
  key: string;
  valueJson: string;
  updatedAt: number;
};

export class YFactoryMiniAppsDB extends Dexie {
  apps!: Table<MiniAppRecord, string>;
  appData!: Table<MiniAppDataRecord, string>;

  constructor() {
    super(MINIAPPS_DB_NAME);
    this.version(1).stores({
      apps: "id, category, pinned, updatedAt",
      appData: "pk, appId, key, updatedAt",
    });
  }
}

let dbInstance: YFactoryMiniAppsDB | null = null;

export function getMiniAppsDb(): YFactoryMiniAppsDB {
  if (!dbInstance) {
    dbInstance = new YFactoryMiniAppsDB();
  }
  return dbInstance;
}

export function makeAppDataPk(appId: string, key: string): string {
  return `${appId}::${key}`;
}
