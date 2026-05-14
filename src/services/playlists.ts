import { 
  collection, 
  addDoc, 
  getDocs, 
  query, 
  where, 
  deleteDoc, 
  doc, 
  onSnapshot,
  setDoc
} from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from './firebase';
import { Playlist, Track } from '../types';

export const PlaylistService = {
  async createPlaylist(name: string, description = '') {
    if (!auth.currentUser) throw new Error('Not authenticated');
    
    const playlistData = {
      name,
      description,
      ownerId: auth.currentUser.uid,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };

    try {
      const docRef = await addDoc(collection(db, 'playlists'), playlistData);
      return docRef.id;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'playlists');
    }
  },

  async addTrackToPlaylist(playlistId: string, track: Track) {
    if (!auth.currentUser) throw new Error('Not authenticated');
    
    const trackRef = doc(db, 'playlists', playlistId, 'tracks', track.id);
    try {
      await setDoc(trackRef, {
        ...track,
        addedAt: Date.now()
      });
      // Update playlist updatedAt
      await setDoc(doc(db, 'playlists', playlistId), { updatedAt: Date.now() }, { merge: true });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `playlists/${playlistId}/tracks/${track.id}`);
    }
  },

  listenUserPlaylists(callback: (playlists: Playlist[]) => void) {
    if (!auth.currentUser) return () => {};
    
    const q = query(collection(db, 'playlists'), where('ownerId', '==', auth.currentUser.uid));
    return onSnapshot(q, (snapshot) => {
      const playlists = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Playlist));
      callback(playlists);
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'playlists');
    });
  },

  listenPlaylistTracks(playlistId: string, callback: (tracks: Track[]) => void) {
     const tracksRef = collection(db, 'playlists', playlistId, 'tracks');
     return onSnapshot(tracksRef, (snapshot) => {
       const tracks = snapshot.docs.map(doc => doc.data() as Track);
       callback(tracks);
     }, (error) => {
       handleFirestoreError(error, OperationType.GET, `playlists/${playlistId}/tracks`);
     });
  },

  async deletePlaylist(playlistId: string) {
    try {
      await deleteDoc(doc(db, 'playlists', playlistId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `playlists/${playlistId}`);
    }
  }
};
