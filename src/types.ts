export interface Track {
  id: string;
  name: string;
  artist_name: string;
  album_name: string;
  image: string;
  audio: string;
  duration: number;
  download_url?: string;
  localPath?: string; // For offline storage reference
  isDownloaded?: boolean;
}

export interface Playlist {
  id: string;
  name: string;
  description?: string;
  trackIds: string[];
  createdAt: number;
  userId: string;
}

export interface DownloadedTrack extends Track {
  blob: Blob;
  downloadedAt: number;
}
