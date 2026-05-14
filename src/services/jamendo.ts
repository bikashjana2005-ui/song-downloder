import { Track } from '../types';

const JAMENDO_CLIENT_ID = '56d30cce'; // Testing/Public Client ID
const BASE_URL = 'https://api.jamendo.com/v3.0';

export const MusicService = {
  async searchTracks(query: string, limit = 20, quality = 'mp32'): Promise<Track[]> {
    const url = `${BASE_URL}/tracks/?client_id=${JAMENDO_CLIENT_ID}&format=jsonpretty&namesearch=${encodeURIComponent(query)}&limit=${limit}&include=musicinfo&audioformat=${quality}`;
    console.log('Jamendo API URL:', url);
    const response = await fetch(url);
    const data = await response.json();
    console.log('Jamendo API Data:', data);
    
    if (data.results) {
      return data.results.map((item: any) => ({
        id: item.id,
        name: item.name,
        artist_name: item.artist_name,
        album_name: item.album_name,
        image: item.image,
        audio: item.audio,
        duration: item.duration,
        download_url: item.audiodownload
      }));
    }
    return [];
  },

  async getFeaturedTracks(limit = 10, quality = 'mp32'): Promise<Track[]> {
    const url = `${BASE_URL}/tracks/?client_id=${JAMENDO_CLIENT_ID}&format=jsonpretty&order=popularity_week&limit=${limit}&audioformat=${quality}`;
    const response = await fetch(url);
    const data = await response.json();
    
    if (data.results) {
       return data.results.map((item: any) => ({
        id: item.id,
        name: item.name,
        artist_name: item.artist_name,
        album_name: item.album_name,
        image: item.image,
        audio: item.audio,
        duration: item.duration,
        download_url: item.audiodownload
      }));
    }
    return [];
  }
};
