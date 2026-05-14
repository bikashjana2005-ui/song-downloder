/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { 
  Home, 
  Search, 
  Library, 
  ListMusic, 
  Download, 
  Share2, 
  Play, 
  Pause, 
  SkipBack, 
  SkipForward,
  MoreVertical,
  Minus,
  Plus,
  X,
  LogOut,
  Settings,
  Trash2,
  ExternalLink,
  Youtube,
  Music,
  Info,
  ChevronRight,
  User as UserIcon
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Toaster, toast } from 'react-hot-toast';
import { MusicService } from './services/jamendo';
import { AIService } from './services/ai';
import { Track, Playlist } from './types';
import { db } from './db/offlineDb';
import { auth, signInWithGoogle, syncUserProfile } from './services/firebase';
import { PlaylistService } from './services/playlists';
import { onAuthStateChanged, type User } from 'firebase/auth';

type View = 'home' | 'search' | 'library' | 'playlists' | 'settings';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [activeView, setActiveView] = useState<View>('home');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window !== 'undefined') {
      return (localStorage.getItem('tv-theme') as 'light' | 'dark') || 'dark';
    }
    return 'dark';
  });
  const [quality, setQuality] = useState<'mp31' | 'mp32'>(() => {
    if (typeof window !== 'undefined') {
      return (localStorage.getItem('tv-quality') as 'mp31' | 'mp32') || 'mp32';
    }
    return 'mp32';
  });

  useEffect(() => {
    localStorage.setItem('tv-theme', theme);
    localStorage.setItem('tv-quality', quality);
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme]);
  const [searchQuery, setSearchQuery] = useState('');
  const [tracks, setTracks] = useState<Track[]>([]);
  const [loading, setLoading] = useState(false);
  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [downloadingProgress, setDownloadingProgress] = useState<Record<string, number>>({});
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [showPlaylistModal, setShowPlaylistModal] = useState<Track | null>(null);
  const [suggestions, setSuggestions] = useState<{ name: string; image?: string }[]>([]);
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(true);
  const [jioSaavnResults, setJioSaavnResults] = useState<{ name: string; artist: string; jiosaavn_url: string; image?: string }[]>([]);

  useEffect(() => {
    const timer = setTimeout(async () => {
      if (searchQuery.length >= 2 && activeView === 'search' && showSuggestions) {
        const query = searchQuery;
        
        // AI Suggestions in background
        setIsSuggesting(true);
        AIService.getSearchSuggestions(query).then(results => {
          setSuggestions(results);
          setIsSuggesting(false);
        });

        // Real-time music results
        setLoading(true);
        try {
          const results = await MusicService.searchTracks(query, 20, quality);
          setTracks(results);
        } catch (error) {
          console.error("Real-time results error:", error);
        } finally {
          setLoading(false);
        }

        // JioSaavn Results
        AIService.getJioSaavnTracks(query).then(setJioSaavnResults);
      } else if (searchQuery.length === 0) {
        setSuggestions([]);
        setTracks([]);
        setJioSaavnResults([]);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [searchQuery, activeView]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      if (u) {
        syncUserProfile(u);
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (user) {
      const unsub = PlaylistService.listenUserPlaylists(setPlaylists);
      return unsub;
    } else {
      setPlaylists([]);
    }
  }, [user]);

  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const audioRef = useState<HTMLAudioElement | null>(null)[0];

  useEffect(() => {
    const audio = new Audio();
    audio.ontimeupdate = () => setProgress(audio.currentTime);
    audio.ondurationchange = () => setDuration(audio.duration);
    audio.onended = () => setIsPlaying(false);
    
    // Using a ref-like object for persistent audio element
    (window as any)._tv_audio = audio;
    return () => {
      audio.pause();
    };
  }, []);

  useEffect(() => {
    const audio = (window as any)._tv_audio as HTMLAudioElement;
    if (!audio || !currentTrack) return;

    const playTrack = async () => {
      let playbackUrl = currentTrack.audio;
      
      // Check if we have a local version
      const offlineTrack = await db.tracks.get(currentTrack.id);
      if (offlineTrack && offlineTrack.blob) {
        playbackUrl = URL.createObjectURL(offlineTrack.blob);
      }

      if (audio.src !== playbackUrl) {
        // Clean up old object URL if necessary
        if (audio.src.startsWith('blob:')) {
          URL.revokeObjectURL(audio.src);
        }
        audio.src = playbackUrl;
      }

      if (isPlaying) {
        audio.play().catch(() => setIsPlaying(false));
      } else {
        audio.pause();
      }
    };

    playTrack();
  }, [currentTrack, isPlaying]);

  const seek = (time: number) => {
    const audio = (window as any)._tv_audio as HTMLAudioElement;
    if (audio) {
      audio.currentTime = time;
      setProgress(time);
    }
  };

  const formatTime = (time: number) => {
    const mins = Math.floor(time / 60);
    const secs = Math.floor(time % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const handleJioSaavnDownload = async (jioTrack: { name: string; artist: string }) => {
    const loadingToast = toast.loading('Locating Audio...');
    try {
      // Fallback to Music Vault (Jamendo)
      let matches = await MusicService.searchTracks(`${jioTrack.name} ${jioTrack.artist}`);
      if (matches.length === 0) {
        matches = await MusicService.searchTracks(jioTrack.name);
      }
      
      if (matches.length > 0) {
        toast.dismiss(loadingToast);
        toast.success(`Found matching version in Vault!`);
        downloadTrack(matches[0]);
      } else {
        toast.dismiss(loadingToast);
        toast.error('No matching audio found in Vault.');
      }
    } catch (error) {
      toast.dismiss(loadingToast);
      toast.error('Sync failed.');
    }
  };

  const ProgressCircle = ({ progress, size = 32 }: { progress: number; size?: number }) => {
    const radius = (size / 2) - 4;
    const circumference = 2 * Math.PI * radius;
    const offset = circumference - (progress / 100) * circumference;

    return (
      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        <svg className="transform -rotate-90" width={size} height={size}>
          <circle
            className="text-neutral-200 stroke-current opacity-20"
            strokeWidth="3"
            fill="transparent"
            r={radius}
            cx={size / 2}
            cy={size / 2}
          />
          <circle
            className="text-cyan-500 stroke-current transition-all duration-300"
            strokeWidth="3"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
            fill="transparent"
            r={radius}
            cx={size / 2}
            cy={size / 2}
          />
        </svg>
        <span className="absolute text-[8px] font-black">{Math.round(progress)}%</span>
      </div>
    );
  };

  const Logo = () => (
    <div className={`flex flex-col items-center justify-center p-12 rounded-[28px] mb-8 relative overflow-hidden transition-colors duration-500 ${theme === 'dark' ? 'bg-neutral-900 shadow-2xl shadow-black/20' : 'bg-neutral-100/50 shadow-sm shadow-neutral-200'}`}>
      <div className={`absolute inset-0 transition-opacity ${theme === 'dark' ? 'opacity-10 bg-[radial-gradient(circle_at_center,rgba(6,182,212,0.2)_0%,transparent_70%)]' : 'opacity-20 bg-[radial-gradient(circle_at_center,rgba(6,182,212,0.2)_0%,transparent_70%)]'}`} />
      
      <div className="relative">
        <div className={`absolute -inset-10 blur-3xl rounded-full animate-pulse transition-colors ${theme === 'dark' ? 'bg-cyan-400/10' : 'bg-cyan-500/5'}`} />
        
        <div className="relative flex flex-col items-center justify-center w-56 h-56">
          <div className={`absolute top-0 w-48 h-48 border-[12px] rounded-full border-b-transparent transform transition-colors ${theme === 'dark' ? 'border-neutral-800' : 'border-neutral-200'}`} />
          <div className={`absolute left-2 top-[60%] w-12 h-20 rounded-2xl border transition-colors ${theme === 'dark' ? 'bg-neutral-800 border-neutral-700 shadow-md' : 'bg-white border-neutral-200 shadow-sm'}`} />
          <div className={`absolute right-2 top-[60%] w-12 h-20 rounded-2xl border transition-colors ${theme === 'dark' ? 'bg-neutral-800 border-neutral-700 shadow-md' : 'bg-white border-neutral-200 shadow-sm'}`} />
          
          <div className="z-10 flex flex-col items-center text-center mt-8">
            <span className="text-6xl font-black italic text-transparent bg-clip-text bg-gradient-to-b from-cyan-400 to-cyan-600 drop-shadow-sm tracking-tighter">MP3</span>
            <span className="text-2xl font-black tracking-[0.1em] text-cyan-500/80 mb-2">VAULT</span>
            
            <motion.div 
              animate={{ y: [0, 6, 0] }}
              transition={{ repeat: Infinity, duration: 2, ease: "easeInOut" }}
              className="mt-2"
            >
              <div className="w-16 h-16 bg-cyan-500 rounded-[24px] flex items-center justify-center shadow-lg shadow-cyan-500/20">
                <Download className="w-10 h-10 text-white stroke-[3]" />
              </div>
            </motion.div>
          </div>
        </div>
      </div>
      
      <div className="mt-8 text-center">
        <h1 className={`text-4xl font-black tracking-tighter transition-colors ${theme === 'dark' ? 'text-white' : 'text-neutral-900'}`}>MPE 3 Video Downloader</h1>
        <p className="text-cyan-600 dark:text-cyan-400 text-[11px] font-bold uppercase tracking-[0.3em] mt-1 opacity-80">Material Audio</p>
      </div>
    </div>
  );

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setLoading(true);
    setSuggestions([]);
    setShowSuggestions(false);
    try {
      const results = await MusicService.searchTracks(searchQuery, 20, quality);
      setTracks(results);
      setActiveView('search');
      
      // Secondary searches
      AIService.getJioSaavnTracks(searchQuery).then(setJioSaavnResults);
    } catch (error) {
      toast.error('Search failed');
    } finally {
      setLoading(false);
    }
  };

  const downloadTrack = async (track: Track) => {
    if (downloadingProgress[track.id] !== undefined) return;
    
    setDownloadingProgress(prev => ({ ...prev, [track.id]: 0 }));
    toast.loading(`Starting download: ${track.name}`, { id: `dl-${track.id}` });

    try {
      // Try downloading from download_url first, then fallback to audio
      let response;
      const urls = [track.download_url, track.audio].filter(url => !!url);
      
      for (const url of urls) {
        try {
          const res = await fetch(url!, {
            mode: 'cors',
            credentials: 'omit',
          });
          if (res.ok) {
            response = res;
            break;
          }
        } catch (e) {
          console.warn(`Failed to fetch ${url}:`, e);
        }
      }
      
      if (!response) {
        throw new Error('All audio sources restricted or invalid.');
      }
      
      const contentLength = response.headers.get('content-length');
      const total = contentLength ? parseInt(contentLength, 10) : 0;
      let loaded = 0;

      const reader = response.body?.getReader();
      const chunks = [];

      if (!reader) throw new Error('No body reader');

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        
        chunks.push(value);
        loaded += value.length;

        if (total) {
          setDownloadingProgress(prev => ({ ...prev, [track.id]: (loaded / total) * 100 }));
        }
      }

      const blob = new Blob(chunks, { type: response.headers.get('content-type') || 'audio/mpeg' });
      
      await db.tracks.add({
        ...track,
        blob,
        downloadedAt: Date.now(),
        isDownloaded: true
      });
      
      toast.success(`'${track.name}' saved!`, { id: `dl-${track.id}` });
    } catch (error) {
      console.error('Download error:', error);
      toast.error(`Download failed: ${error instanceof Error ? error.message : 'Unknown'}`, { id: `dl-${track.id}` });
    } finally {
      setDownloadingProgress(prev => {
        const next = { ...prev };
        delete next[track.id];
        return next;
      });
    }
  };

  const shareTrack = async (track: Track) => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: track.name,
          text: `Check out ${track.name} by ${track.artist_name} on MPE 3 Video Downloader!`,
          url: window.location.href,
        });
      } catch (err) {
        // Handle rejection or error
      }
    } else {
      navigator.clipboard.writeText(track.audio);
      toast.success('Link copied to clipboard!');
    }
  };

  return (
    <div className={`flex flex-col h-screen font-sans selection:bg-cyan-500/30 overflow-hidden transition-colors duration-500 ${theme === 'dark' ? 'bg-neutral-950 text-white' : 'bg-white text-neutral-900'}`}>
      <Toaster position="top-center" toastOptions={{
        style: {
          background: '#262626',
          color: '#fff',
          border: '1px solid #404040'
        }
      }} />

      {/* Header */}
      <header className="px-6 pt-8 pb-4 flex items-center justify-between z-10">
        <h2 className="text-2xl font-bold tracking-tight">
          {activeView === 'home' && 'MPE 3 Video Downloader'}
          {activeView === 'search' && 'Search'}
          {activeView === 'library' && 'Downloads'}
          {activeView === 'playlists' && 'Playlists'}
          {activeView === 'settings' && 'Settings'}
        </h2>
        <div className="flex items-center gap-3">
          {user ? (
            <button 
              onClick={() => auth.signOut()}
              className={`w-10 h-10 rounded-full border flex items-center justify-center overflow-hidden transition-all group relative ${theme === 'dark' ? 'bg-neutral-800 border-neutral-700 hover:border-red-500' : 'bg-neutral-100 border-neutral-200 hover:border-red-400 shadow-sm'}`}
            >
              <img src={user.photoURL || ''} alt="" className="w-full h-full object-cover group-hover:opacity-40 transition-opacity" />
              <LogOut className="absolute opacity-0 group-hover:opacity-100 w-5 h-5 text-red-500 transition-opacity" />
            </button>
          ) : (
            <button 
              onClick={() => signInWithGoogle()}
              className={`w-10 h-10 rounded-full border flex items-center justify-center overflow-hidden transition-all shadow-[0_0_15px_rgba(6,182,212,0.1)] ${theme === 'dark' ? 'bg-neutral-800 border-neutral-700 hover:border-cyan-400' : 'bg-white border-neutral-200 hover:border-cyan-500 shadow-sm'}`}
            >
              <div className="w-6 h-6 rounded-full bg-gradient-to-tr from-cyan-600 to-cyan-400 animate-pulse" />
            </button>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto px-6 pb-32">
        {activeView === 'home' && (
          <div className="flex flex-col items-center justify-center min-h-[60vh] space-y-12">
            <Logo />
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5 }}
              className="text-center px-4"
            >
              <button 
                onClick={() => setActiveView('search')}
                className="bg-cyan-500 text-white font-bold py-5 px-14 rounded-full shadow-lg shadow-cyan-500/20 hover:scale-[1.02] active:scale-95 transition-all flex items-center gap-4 mx-auto text-lg uppercase tracking-widest"
              >
                <Search className="w-6 h-6 stroke-[3]" />
                Explorar
              </button>
            </motion.div>
          </div>
        )}

        {activeView === 'search' && (
          <div className="space-y-6">
            <div className="relative group">
              <form onSubmit={handleSearch}>
                <input
                  type="text"
                  placeholder="Search artists, songs, moods..."
                  className={`w-full rounded-[28px] py-4 pl-12 pr-4 text-base focus:outline-none focus:ring-2 focus:ring-cyan-500/20 transition-all shadow-sm ${theme === 'dark' ? 'bg-neutral-900 border-neutral-800 text-white placeholder:text-neutral-500' : 'bg-neutral-100 border-transparent text-neutral-900'}`}
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setShowSuggestions(true);
                  }}
                />
              </form>
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-neutral-500 group-focus-within:text-cyan-400" />
              
              <AnimatePresence>
                {suggestions.length > 0 && searchQuery.length >= 2 && showSuggestions && (
                  <motion.div
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className={`absolute left-0 right-0 top-full mt-2 rounded-2xl border shadow-xl z-50 overflow-hidden ${theme === 'dark' ? 'bg-neutral-950 border-neutral-800' : 'bg-white border-neutral-100'}`}
                  >
                    <div className="p-2 border-b border-neutral-800/10 flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 pl-2">AI Suggestions</span>
                      {isSuggesting && <div className="w-3 h-3 border-2 border-cyan-500/20 border-t-cyan-500 rounded-full animate-spin mr-2" />}
                    </div>
                    {suggestions.map((s, i) => (
                      <button
                        key={i}
                        onClick={() => {
                          setSearchQuery(s.name);
                          setSuggestions([]);
                          setShowSuggestions(false);
                          // Trigger searches manually for better UX
                          MusicService.searchTracks(s.name, 20, quality).then(setTracks);
                          AIService.getJioSaavnTracks(s.name).then(setJioSaavnResults);
                        }}
                        className={`w-full text-left px-4 py-3 text-sm flex items-center gap-3 transition-colors ${theme === 'dark' ? 'hover:bg-neutral-900' : 'hover:bg-neutral-50'}`}
                      >
                        {s.image ? (
                          <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0 border border-neutral-800/10">
                            <img src={s.image} alt="" className="w-full h-full object-cover" />
                          </div>
                        ) : (
                          <Search className="w-4 h-4 text-neutral-500 shrink-0" />
                        )}
                        <span className="font-medium truncate">{s.name}</span>
                      </button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            {loading && tracks.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 space-y-4">
                <div className="w-12 h-12 border-4 border-cyan-500/20 border-t-cyan-400 rounded-full animate-spin" />
                <p className="text-neutral-500 text-sm font-medium">AI is vaulting tunes...</p>
              </div>
            ) : (
              <div className="space-y-4">
                {loading && tracks.length > 0 && (
                  <motion.div 
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="flex items-center gap-2 px-1"
                  >
                    <div className="w-1.5 h-1.5 bg-cyan-500 rounded-full animate-pulse" />
                    <span className="text-[10px] font-black text-cyan-500/80 uppercase tracking-[0.2em]">Live Processing</span>
                  </motion.div>
                )}
                <div className="flex items-center gap-3 px-1 mt-4">
                  <div className="w-1.5 h-1.5 bg-cyan-500 rounded-full" />
                  <span className="text-[11px] font-black text-cyan-500 uppercase tracking-[0.2em]">Music Vault</span>
                </div>
                <div className="grid gap-4">
                  {tracks.map((track, i) => (
                    <motion.div 
                      key={track.id} 
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: i * 0.05 }}
                      className={`m3-card group ${theme === 'dark' ? 'hover:bg-neutral-800/80 active:bg-neutral-700/50' : 'hover:bg-neutral-100 shadow-sm shadow-neutral-100 active:bg-neutral-200'}`}
                    >
                      <div className={`relative w-14 h-14 shrink-0 overflow-hidden rounded-[18px] bg-neutral-800 shadow-md`}>
                        {track.image ? (
                          <img src={track.image} alt={track.name} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <ListMusic className="w-6 h-6 text-neutral-600" />
                          </div>
                        )}
                        <button 
                          onClick={() => {
                            setCurrentTrack(track);
                            setIsPlaying(true);
                          }}
                          className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                        >
                          <Play className="w-6 h-6 fill-white text-white" />
                        </button>
                      </div>
                      <div className="flex-1 min-w-0">
                        <h4 className="font-medium text-sm truncate">{track.name}</h4>
                        <p className="text-neutral-500 text-xs truncate">{track.artist_name}</p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button 
                          onClick={() => setShowPlaylistModal(track)}
                          className="p-2 rounded-full hover:bg-cyan-500/10 text-neutral-400 hover:text-cyan-500 transition-colors"
                        >
                          <Plus className="w-5 h-5" />
                        </button>
                        {downloadingProgress[track.id] !== undefined ? (
                          <ProgressCircle progress={downloadingProgress[track.id]} />
                        ) : (
                          <button 
                            onClick={() => downloadTrack(track)}
                            className="p-2 rounded-full hover:bg-cyan-500/10 text-neutral-400 hover:text-cyan-500 transition-colors"
                          >
                            <Download className="w-5 h-5" />
                          </button>
                        )}
                      </div>
                    </motion.div>
                  ))}
                </div>

                {jioSaavnResults.length > 0 && (
                  <div className="mt-12 space-y-6">
                    <div className="flex items-center gap-3 px-1">
                      <div className="w-1.5 h-1.5 bg-[#ff5b60] rounded-full" />
                      <span className="text-[11px] font-black text-[#ff5b60] uppercase tracking-[0.2em]">JioSaavn Library</span>
                    </div>
                    <div className="grid gap-4">
                      {jioSaavnResults.map((track, i) => (
                        <motion.div 
                          key={i}
                          initial={{ opacity: 0, scale: 0.95 }}
                          animate={{ opacity: 1, scale: 1 }}
                          transition={{ delay: 0.05 * i }}
                          className={`flex items-center gap-4 p-4 m3-card ${theme === 'dark' ? 'bg-[#ff5b60]/5 hover:bg-[#ff5b60]/10 border-[#ff5b60]/10' : 'bg-[#ff5b60]/5 border-transparent shadow-sm shadow-[#ff5b60]/10'}`}
                        >
                          <div className="w-14 h-14 shrink-0 rounded-2xl overflow-hidden shadow-lg">
                            {track.image ? (
                              <img src={track.image} alt={track.name} className="w-full h-full object-cover" />
                            ) : (
                              <div className="w-full h-full bg-[#ff5b60] flex items-center justify-center">
                                <Music className="w-6 h-6 text-white" />
                              </div>
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <h5 className="font-bold text-base truncate">{track.name}</h5>
                            <p className="text-neutral-500 text-sm truncate">{track.artist}</p>
                          </div>
                          <div className="flex items-center gap-2">
                            <a 
                              href={track.jiosaavn_url} 
                              target="_blank" 
                              rel="noreferrer"
                              className="p-3 text-[#ff5b60] hover:bg-[#ff5b60]/10 rounded-full transition-colors active:scale-90"
                            >
                              <ExternalLink className="w-5 h-5" />
                            </a>
                            {downloadingProgress[track.name] !== undefined ? (
                              <ProgressCircle progress={downloadingProgress[track.name]} />
                            ) : (
                              <button 
                                onClick={() => handleJioSaavnDownload(track)}
                                className="p-3 bg-[#ff5b60] text-white rounded-full transition-all hover:scale-110 active:scale-95 shadow-lg shadow-[#ff5b60]/20"
                              >
                                <Download className="w-5 h-5 stroke-[2.5]" />
                              </button>
                            )}
                          </div>
                        </motion.div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {activeView === 'library' && <DownloadsView onPlay={setCurrentTrack} onShare={shareTrack} theme={theme} />}
        {activeView === 'playlists' && <PlaylistsView user={user} playlists={playlists} onPlayTrack={setCurrentTrack} onShare={shareTrack} theme={theme} />}
        {activeView === 'settings' && <SettingsView user={user} theme={theme} setTheme={setTheme} quality={quality} setQuality={setQuality} />}
      </main>

      {/* Playlist Modal */}
      <AnimatePresence>
        {showPlaylistModal && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[60] flex items-end sm:items-center justify-center p-4"
          >
            <motion.div 
              initial={{ y: 100 }}
              animate={{ y: 0 }}
              exit={{ y: 100 }}
              className={`border w-full max-w-md rounded-[2.5rem] p-6 shadow-2xl overflow-hidden transition-colors duration-500 ${theme === 'dark' ? 'bg-neutral-900 border-neutral-800' : 'bg-white border-neutral-100'}`}
            >
              <div className="flex justify-between items-center mb-6">
                <div>
                  <h3 className="text-xl font-bold">Add to Playlist</h3>
                  <p className="text-neutral-500 text-xs mt-1">Pick a destination for "{showPlaylistModal.name}"</p>
                </div>
                <button onClick={() => setShowPlaylistModal(null)} className="p-2 hover:bg-neutral-200 dark:hover:bg-neutral-800 rounded-full transition-colors">
                  <X className="w-6 h-6" />
                </button>
              </div>

              <div className="space-y-3 max-h-[40vh] overflow-y-auto pr-2 custom-scrollbar">
                {playlists.map(p => (
                  <button 
                    key={p.id}
                    onClick={async () => {
                      try {
                        await PlaylistService.addTrackToPlaylist(p.id, showPlaylistModal);
                        toast.success(`Track added to ${p.name}!`);
                        setShowPlaylistModal(null);
                      } catch (e) {
                        toast.error("Failed to add track");
                      }
                    }}
                    className={`w-full flex items-center justify-between p-4 rounded-2xl hover:bg-cyan-500/10 border border-transparent hover:border-cyan-500/30 transition-all ${theme === 'dark' ? 'bg-neutral-800/50' : 'bg-neutral-100'}`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-lg flex items-center justify-center transition-colors ${theme === 'dark' ? 'bg-neutral-700' : 'bg-white shadow-sm'}`}>
                        <ListMusic className="w-5 h-5 text-cyan-400" />
                      </div>
                      <span className="font-semibold text-sm">{p.name}</span>
                    </div>
                    <Plus className="w-5 h-5 text-neutral-400" />
                  </button>
                ))}
                
                <button 
                  onClick={async () => {
                    const name = prompt("Enter playlist name:");
                    if (name) {
                      try {
                        const id = await PlaylistService.createPlaylist(name);
                        if (id) await PlaylistService.addTrackToPlaylist(id, showPlaylistModal);
                        toast.success("Playlist created and track added!");
                        setShowPlaylistModal(null);
                      } catch (e) {
                         toast.error("Failed to create playlist");
                      }
                    }
                  }}
                  className="w-full p-4 border-2 border-dashed border-neutral-700 rounded-2xl text-neutral-500 font-semibold text-sm hover:border-cyan-500 hover:text-cyan-400 transition-all flex items-center justify-center gap-2"
                >
                  <Plus className="w-5 h-5" />
                  Create New Playlist
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Player Bar */}
      <AnimatePresence>
        {currentTrack && (
          <motion.div 
            initial={{ y: 100 }}
            animate={{ y: 0 }}
            exit={{ y: 100 }}
            className={`fixed bottom-24 left-4 right-4 backdrop-blur-xl border p-3 rounded-3xl z-50 flex items-center gap-3 shadow-[0_20px_50px_rgba(0,0,0,0.5)] transition-colors duration-500 ${theme === 'dark' ? 'bg-neutral-900/90 border-neutral-800' : 'bg-white/90 border-neutral-100'}`}
          >
            <img src={currentTrack.image} alt="" className="w-12 h-12 rounded-2xl shadow-lg border border-neutral-800/10" />
            <div className="flex-1 min-w-0 flex flex-col justify-center">
              <div className="flex justify-between items-end mb-1">
                <div className="min-w-0">
                  <h5 className={`text-xs font-bold truncate ${theme === 'dark' ? 'text-white' : 'text-neutral-900'}`}>{currentTrack.name}</h5>
                  <p className="text-[10px] text-neutral-500 truncate">{currentTrack.artist_name}</p>
                </div>
                <span className="text-[10px] text-neutral-500 font-mono">{formatTime(progress)} / {formatTime(duration)}</span>
              </div>
              <div className={`relative h-1 rounded-full overflow-hidden ${theme === 'dark' ? 'bg-neutral-800' : 'bg-neutral-200'}`}>
                <motion.div 
                  className="absolute h-full bg-cyan-500"
                  initial={false}
                  animate={{ width: `${(progress / duration) * 100}%` }}
                />
                <input 
                  type="range" 
                  min="0" 
                  max={duration} 
                  value={progress}
                  onChange={(e) => seek(parseFloat(e.target.value))}
                  className="absolute inset-0 opacity-0 cursor-pointer w-full"
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button 
                onClick={() => setIsPlaying(!isPlaying)}
                className="w-10 h-10 bg-cyan-500 rounded-full flex items-center justify-center text-white shadow-[0_0_15px_rgba(6,182,212,0.4)] hover:scale-105 transition-transform"
              >
                {isPlaying ? <Pause className="w-5 h-5 fill-white" /> : <Play className="w-5 h-5 fill-white translate-x-0.5" />}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bottom Nav */}
      <nav className={`fixed bottom-0 left-0 right-0 h-24 backdrop-blur-xl border-t px-6 flex items-center justify-around z-40 transition-colors duration-500 pb-2 ${theme === 'dark' ? 'bg-neutral-950/80 border-neutral-800' : 'bg-white/80 border-neutral-200 shadow-[0_-4px_20px_rgba(0,0,0,0.03)]'}`}>
        <NavButton icon={<Home />} label="Home" active={activeView === 'home'} theme={theme} onClick={() => setActiveView('home')} />
        <NavButton icon={<Search />} label="Search" active={activeView === 'search'} theme={theme} onClick={() => setActiveView('search')} />
        <NavButton icon={<Download />} label="Downloads" active={activeView === 'library'} theme={theme} onClick={() => setActiveView('library')} />
        <NavButton icon={<ListMusic />} label="Lists" active={activeView === 'playlists'} theme={theme} onClick={() => setActiveView('playlists')} />
        <NavButton icon={<Settings />} label="Settings" active={activeView === 'settings'} theme={theme} onClick={() => setActiveView('settings')} />
      </nav>
    </div>
  );
}

function NavButton({ icon, label, active, theme, onClick }: { icon: React.ReactNode, label: string, active: boolean, theme: 'light' | 'dark', onClick: () => void }) {
  return (
    <button 
      onClick={onClick}
      className={`m3-nav-item active:scale-95 transition-transform ${active ? 'text-cyan-600 dark:text-cyan-300' : (theme === 'dark' ? 'text-neutral-400 hover:text-neutral-200' : 'text-neutral-500 hover:text-neutral-900')}`}
    >
      <div className="relative flex items-center justify-center h-8 w-16 mb-1">
        {active && (
          <motion.div 
            layoutId="m3-nav-indicator"
            className="m3-nav-indicator"
          />
        )}
        <div className="z-10">
          {React.cloneElement(icon as React.ReactElement, { size: 24, strokeWidth: active ? 2.5 : 2 })}
        </div>
      </div>
      <span className={`text-[11px] font-bold tracking-normal transition-all ${active ? 'opacity-100' : 'opacity-70'}`}>{label}</span>
    </button>
  );
}

function DownloadsView({ onPlay, onShare, theme }: { onPlay: (t: Track) => void, onShare: (t: Track) => void, theme: 'light' | 'dark' }) {
  const [downloaded, setDownloaded] = useState<any[]>([]);

  useEffect(() => {
    const load = async () => {
      const all = await db.tracks.toArray();
      setDownloaded(all);
    };
    load();
  }, []);

  const removeTrack = async (id: string) => {
    await db.tracks.delete(id);
    setDownloaded(prev => prev.filter(t => t.id !== id));
    toast.success('Removed from downloads');
  };

  if (downloaded.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center space-y-4">
        <div className={`w-20 h-20 rounded-full flex items-center justify-center transition-colors ${theme === 'dark' ? 'bg-neutral-900' : 'bg-neutral-100'}`}>
          <Download className={`w-8 h-8 ${theme === 'dark' ? 'text-neutral-700' : 'text-neutral-300'}`} />
        </div>
        <div>
          <h3 className="font-semibold text-lg">No downloads yet</h3>
          <p className="text-neutral-500 text-sm max-w-[200px] mx-auto">Start saving tracks for offline listening.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {downloaded.map((track) => (
        <div key={track.id} className={`m3-card flex items-center gap-4 ${theme === 'dark' ? 'hover:bg-neutral-800/50' : 'hover:bg-neutral-100 shadow-sm'}`}>
          <img src={track.image} alt="" className="w-14 h-14 rounded-[18px] object-cover shadow-sm" />
          <div className="flex-1 min-w-0">
            <h4 className="font-bold text-sm truncate">{track.name}</h4>
            <p className="text-neutral-500 text-xs truncate">{track.artist_name}</p>
          </div>
          <div className="flex items-center gap-1">
            <button onClick={() => onPlay(track)} className="p-3 text-cyan-600 dark:text-cyan-400 hover:bg-cyan-500/10 rounded-full transition-colors active:scale-90">
              <Play className="w-5 h-5 fill-current" />
            </button>
            <button onClick={() => removeTrack(track.id)} className="p-3 text-neutral-400 hover:text-red-500 hover:bg-red-500/10 rounded-full transition-colors active:scale-90">
              <Trash2 className="w-5 h-5" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

function PlaylistsView({ user, playlists, onPlayTrack, onShare, theme }: { user: User | null, playlists: Playlist[], onPlayTrack: (t: Track) => void, onShare: (t: Track) => void, theme: 'light' | 'dark' }) {
  const [selectedPlaylist, setSelectedPlaylist] = useState<string | null>(null);
  const [playlistTracks, setPlaylistTracks] = useState<Track[]>([]);

  useEffect(() => {
    if (selectedPlaylist) {
      return PlaylistService.listenPlaylistTracks(selectedPlaylist, setPlaylistTracks);
    }
  }, [selectedPlaylist]);

  if (!user) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center space-y-4">
         <div className={`w-20 h-20 rounded-full flex items-center justify-center transition-colors ${theme === 'dark' ? 'bg-neutral-900' : 'bg-neutral-100'}`}>
          <ListMusic className={`w-8 h-8 ${theme === 'dark' ? 'text-neutral-700' : 'text-neutral-300'}`} />
        </div>
        <div>
          <h3 className="font-semibold text-lg">Sign in to sync</h3>
          <p className="text-neutral-500 text-sm max-w-[240px] mx-auto">Your playlists will appear here once you sign in with Google.</p>
        </div>
        <button 
          onClick={() => signInWithGoogle()}
          className="bg-cyan-500 text-white font-bold py-3 px-8 rounded-full shadow-lg shadow-cyan-500/20 active:scale-95 transition-transform"
        >
          Sign in with Google
        </button>
      </div>
    );
  }

  if (selectedPlaylist) {
    const playlist = playlists.find(p => p.id === selectedPlaylist);
    return (
      <div className="space-y-6">
        <button onClick={() => setSelectedPlaylist(null)} className="text-neutral-500 text-xs font-bold uppercase tracking-widest flex items-center gap-2 hover:text-cyan-500 transition-colors">
          <X className="w-4 h-4" /> Back to Playlists
        </button>
        <div className="flex items-center gap-6">
           <div className={`w-32 h-32 rounded-[2rem] flex items-center justify-center border shadow-2xl relative group overflow-hidden transition-colors ${theme === 'dark' ? 'bg-neutral-900 border-neutral-800' : 'bg-neutral-50 border-neutral-100 shadow-neutral-200'}`}>
             <div className="absolute inset-0 bg-gradient-to-tr from-cyan-600/20 to-transparent" />
             <ListMusic className="w-12 h-12 text-cyan-400" />
           </div>
           <div>
             <h3 className="text-2xl font-black">{playlist?.name}</h3>
             <p className="text-neutral-500 text-sm font-medium">{playlistTracks.length} tracks</p>
             <button 
              onClick={() => {
                if (confirm("Delete this playlist?")) {
                  PlaylistService.deletePlaylist(selectedPlaylist);
                  setSelectedPlaylist(null);
                }
              }}
              className="text-red-500 text-xs font-bold mt-4 flex items-center gap-2 hover:opacity-70 transition-opacity"
             >
                <Trash2 className="w-3.5 h-3.5" /> Delete Playlist
             </button>
           </div>
        </div>

        <div className="space-y-4">
          {playlistTracks.map(track => (
            <div key={track.id} className={`flex items-center gap-4 p-3 rounded-2xl border transition-colors group ${theme === 'dark' ? 'bg-neutral-900/50 border-neutral-800/50' : 'bg-neutral-50 border-neutral-100 shadow-sm'}`}>
              <img src={track.image} alt="" className="w-14 h-14 rounded-xl object-cover" />
              <div className="flex-1 min-w-0">
                <h4 className="font-medium text-sm truncate">{track.name}</h4>
                <p className="text-neutral-500 text-xs truncate">{track.artist_name}</p>
              </div>
              <div className="flex items-center gap-1">
                <button onClick={() => onPlayTrack(track)} className="p-2 text-cyan-400 hover:scale-110 transition-transform">
                  <Play className="w-5 h-5 fill-cyan-400" />
                </button>
                <button onClick={() => onShare(track)} className="p-2 text-neutral-400 hover:text-cyan-400 transition-colors">
                  <Share2 className="w-5 h-5" />
                </button>
              </div>
            </div>
          ))}
          {playlistTracks.length === 0 && (
            <div className="py-20 text-center text-neutral-500">
              <p>This playlist is empty.</p>
              <p className="text-xs mt-1">Add tracks from the Discover tab.</p>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-lg">My Playlists</h3>
        <button 
          onClick={async () => {
            const name = prompt("Enter playlist name:");
            if (name) await PlaylistService.createPlaylist(name);
          }}
          className="text-cyan-500 text-xs font-medium uppercase tracking-wider flex items-center gap-1"
        >
          <Plus className="w-4 h-4" /> New
        </button>
      </div>

      {playlists.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center space-y-4 opacity-50 grayscale">
          <ListMusic className={`w-12 h-12 ${theme === 'dark' ? 'text-neutral-700' : 'text-neutral-300'}`} />
          <p className="text-neutral-500 text-sm">No playlists yet</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4">
          {playlists.map(p => (
            <button 
              key={p.id} 
              onClick={() => setSelectedPlaylist(p.id)}
              className={`flex flex-col items-start gap-4 p-4 m3-card hover:-translate-y-1 active:scale-95 group text-left ${theme === 'dark' ? 'hover:bg-neutral-800/80 shadow-black' : 'hover:bg-neutral-100 shadow-sm shadow-neutral-100'}`}
            >
              <div className={`w-full aspect-square rounded-[22px] flex items-center justify-center group-hover:bg-cyan-500/10 transition-colors ${theme === 'dark' ? 'bg-neutral-800' : 'bg-white shadow-inner'}`}>
                <ListMusic className="w-10 h-10 text-neutral-600 group-hover:text-cyan-400" />
              </div>
              <div className="min-w-0 w-full px-1">
                <h4 className="font-bold text-sm truncate">{p.name}</h4>
                <p className="text-neutral-500 text-[11px] font-medium opacity-70">
                  Playlist • MP3
                </p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function SettingsView({ user, theme, setTheme, quality, setQuality }: { user: User | null, theme: 'light' | 'dark', setTheme: (t: 'light' | 'dark') => void, quality: 'mp31' | 'mp32', setQuality: (q: 'mp31' | 'mp32') => void }) {
  const clearCache = async () => {
    if (confirm("Are you sure you want to delete all downloaded tracks? This cannot be undone.")) {
      await db.tracks.clear();
      toast.success("Offline storage cleared");
    }
  };

  const shareApp = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'MPE 3 Video Downloader',
          text: 'Download and listen to music offline with MPE 3 Video Downloader!',
          url: window.location.href,
        });
      } catch (e) {}
    } else {
      navigator.clipboard.writeText(window.location.href);
      toast.success("App link copied to clipboard!");
    }
  };

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <section className="space-y-4">
        <h3 className="text-xs font-black uppercase tracking-[0.2em] text-neutral-500 px-1">Settings</h3>
        <div className={`rounded-3xl overflow-hidden border transition-colors ${theme === 'dark' ? 'bg-neutral-900 border-neutral-800' : 'bg-neutral-50 border-neutral-100'}`}>
          <div className="p-4 flex items-center justify-between border-b border-neutral-800/50">
            <div className="flex items-center gap-4">
              <div className={`p-2.5 rounded-xl ${theme === 'dark' ? 'bg-neutral-800 text-cyan-400' : 'bg-white text-cyan-600 shadow-sm'}`}>
                <Settings size={20} />
              </div>
              <div>
                <span className="font-semibold text-sm">Theme Mode</span>
                <p className="text-[10px] text-neutral-500">Currently using {theme} mode</p>
              </div>
            </div>
            <div className={`flex p-1 rounded-full transition-colors ${theme === 'dark' ? 'bg-neutral-800' : 'bg-neutral-200'}`}>
              <button 
                onClick={() => setTheme('light')}
                className={`px-4 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-wider transition-all ${theme === 'light' ? 'bg-white text-neutral-900 shadow-md' : 'text-neutral-500'}`}
              >
                Light
              </button>
              <button 
                onClick={() => setTheme('dark')}
                className={`px-4 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-wider transition-all ${theme === 'dark' ? 'bg-neutral-700 text-white shadow-md' : 'text-neutral-500'}`}
              >
                Dark
              </button>
            </div>
          </div>
          <div className="p-4 flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className={`p-2.5 rounded-xl ${theme === 'dark' ? 'bg-neutral-800 text-amber-400' : 'bg-white text-amber-600 shadow-sm'}`}>
                <Download size={20} />
              </div>
              <div>
                <span className="font-semibold text-sm">Download Quality</span>
                <p className="text-[10px] text-neutral-500">Default: {quality === 'mp31' ? 'Low' : 'High'}</p>
              </div>
            </div>
            <div className={`flex p-1 rounded-full transition-colors ${theme === 'dark' ? 'bg-neutral-800' : 'bg-neutral-200'}`}>
              <button 
                onClick={() => setQuality('mp31')}
                className={`px-4 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-wider transition-all ${quality === 'mp31' ? 'bg-white text-neutral-900 shadow-md' : 'text-neutral-500'}`}
              >
                Low
              </button>
              <button 
                onClick={() => setQuality('mp32')}
                className={`px-4 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-wider transition-all ${quality === 'mp32' ? 'bg-neutral-700 text-white shadow-md' : 'text-neutral-500'}`}
              >
                High
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <h3 className="text-xs font-black uppercase tracking-[0.2em] text-neutral-500 px-1">Account</h3>
        <div className={`rounded-3xl overflow-hidden border transition-colors ${theme === 'dark' ? 'bg-neutral-900 border-neutral-800' : 'bg-neutral-50 border-neutral-100'}`}>
          {user ? (
            <div className="p-6 flex items-center gap-4">
              <img src={user.photoURL || ''} alt="" className="w-14 h-14 rounded-2xl border border-neutral-700" />
              <div className="flex-1 min-w-0">
                <h4 className="font-bold text-lg truncate">{user.displayName}</h4>
                <p className="text-neutral-500 text-xs truncate">{user.email}</p>
              </div>
              <button onClick={() => auth.signOut()} className="p-3 bg-neutral-800/50 rounded-2xl text-red-500 hover:bg-neutral-700/50 transition-colors">
                <LogOut className="w-5 h-5" />
              </button>
            </div>
          ) : (
            <button 
              onClick={() => signInWithGoogle()}
              className="w-full p-6 flex items-center justify-between hover:bg-opacity-50 transition-colors"
            >
              <div className="flex items-center gap-4">
                <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${theme === 'dark' ? 'bg-neutral-800' : 'bg-white shadow-sm'}`}>
                  <UserIcon size={20} className="text-neutral-500" />
                </div>
                <div className="text-left">
                  <h4 className="font-bold">Sign In</h4>
                  <p className="text-neutral-500 text-xs">Sync playlists across devices</p>
                </div>
              </div>
              <ChevronRight className="text-neutral-600" />
            </button>
          )}
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-xs font-black uppercase tracking-[0.2em] text-neutral-500 px-1">Storage</h3>
        <div className={`rounded-3xl overflow-hidden border transition-colors ${theme === 'dark' ? 'bg-neutral-900 border-neutral-800' : 'bg-neutral-50 border-neutral-100'}`}>
          <button 
            onClick={clearCache}
            className="w-full p-5 flex items-center justify-between hover:bg-opacity-50 transition-colors border-b border-neutral-800/50"
          >
            <div className="flex items-center gap-4">
              <div className="p-2.5 bg-red-500/10 rounded-xl text-red-500">
                <Trash2 size={20} />
              </div>
              <span className="font-semibold text-sm">Clear All Downloads</span>
            </div>
            <ChevronRight className="text-neutral-600" />
          </button>
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-xs font-black uppercase tracking-[0.2em] text-neutral-500 px-1">Community</h3>
        <div className={`rounded-3xl overflow-hidden border transition-colors ${theme === 'dark' ? 'bg-neutral-900 border-neutral-800' : 'bg-neutral-50 border-neutral-100'}`}>
          <button 
            onClick={shareApp}
            className="w-full p-5 flex items-center justify-between hover:bg-opacity-50 transition-colors"
          >
            <div className="flex items-center gap-4">
              <div className="p-2.5 bg-cyan-500/10 rounded-xl text-cyan-400">
                <Share2 size={20} />
              </div>
              <span className="font-semibold text-sm">Tell your friends</span>
            </div>
            <ChevronRight className="text-neutral-600" />
          </button>
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-xs font-black uppercase tracking-[0.2em] text-neutral-500 px-1">About</h3>
        <div className={`rounded-3xl p-5 border transition-colors flex items-center justify-between ${theme === 'dark' ? 'bg-neutral-900 border-neutral-800' : 'bg-neutral-50 border-neutral-100'}`}>
          <div className="flex items-center gap-4">
            <div className={`p-2.5 rounded-xl ${theme === 'dark' ? 'bg-neutral-800 text-neutral-500' : 'bg-white text-neutral-400 shadow-sm'}`}>
              <Info size={20} />
            </div>
            <div>
              <span className="block font-semibold text-sm">MPE 3 Video Downloader v1.0.0</span>
              <span className="text-[10px] text-neutral-600">Built for high-performance audio</span>
            </div>
          </div>
          <div className={`px-2 py-1 rounded-md text-[10px] font-mono uppercase tracking-widest ${theme === 'dark' ? 'bg-neutral-800 text-neutral-500' : 'bg-neutral-200 text-neutral-600'}`}>stable</div>
        </div>
      </section>

      <div className="pt-10 pb-8 text-center">
         <p className={`text-[10px] font-black italic tracking-[0.5em] uppercase ${theme === 'dark' ? 'text-neutral-700' : 'text-neutral-300'}`}>MPE 3 Video Downloader Infinity</p>
      </div>
    </div>
  );
}
