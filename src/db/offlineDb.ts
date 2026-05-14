import Dexie, { Table } from 'dexie';
import { DownloadedTrack } from '../types';

export class OfflineDatabase extends Dexie {
  tracks!: Table<DownloadedTrack>;

  constructor() {
    super('MPE3VideoDownloaderOffline');
    this.version(1).stores({
      tracks: 'id, name, artist_name, downloadedAt'
    });
  }
}

export const db = new OfflineDatabase();
