import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Compass,
  Flame,
  Home,
  Library,
  ListPlus,
  Loader2,
  LogIn,
  LogOut,
  MoreHorizontal,
  Play,
  Radio,
  Search,
  Shuffle,
  User,
} from 'lucide-react';
import type {
  Track,
  YtCardItem,
  YtSection,
  YtTrack,
} from '../types/player';
import { usePlayerStore } from '../store/usePlayerStore';
import { useQueueStore } from '../store/useQueueStore';
import { formatDurationMs, formatTotalDuration } from '../utils/format';
import { ytToTrack } from '../utils/ytTrack';
import { useYtMusicStore } from '../store/useYtMusicStore';
import { Artwork } from '../components/Common/Artwork';

interface YouTubeMusicViewProps {
  initialBrowse?: { kind: 'album' | 'artist' | 'playlist'; id: string };
  onContextMenuTracks: (x: number, y: number, tracks: Track[]) => void;
}

export const YouTubeMusicView: React.FC<YouTubeMusicViewProps> = ({
  initialBrowse,
  onContextMenuTracks,
}) => {
  const playNow = usePlayerStore((s) => s.playNow);
  const playNext = useQueueStore((s) => s.playNext);
  const currentTrack = useQueueStore((s) => s.currentTrack);

  const [searchFilter, setSearchFilter] = useState<'all' | 'songs' | 'albums' | 'artists' | 'playlists'>('all');

  const page = useYtMusicStore((s) => s.page);
  const history = useYtMusicStore((s) => s.history);
  const searchInput = useYtMusicStore((s) => s.searchInput);
  const lastSearchQuery = useYtMusicStore((s) => s.lastSearchQuery);
  const loading = useYtMusicStore((s) => s.loading);
  const errorMsg = useYtMusicStore((s) => s.error);
  const authStatus = useYtMusicStore((s) => s.authStatus);
  const authBusy = useYtMusicStore((s) => s.authBusy);
  const homeSections = useYtMusicStore((s) => s.homeSections);
  const exploreSections = useYtMusicStore((s) => s.exploreSections);
  const librarySections = useYtMusicStore((s) => s.librarySections);
  const searchResults = useYtMusicStore((s) => s.searchResults);
  const albumDetail = useYtMusicStore((s) => s.albumDetail);
  const artistDetail = useYtMusicStore((s) => s.artistDetail);
  const playlistDetail = useYtMusicStore((s) => s.playlistDetail);

  const setPage = useYtMusicStore((s) => s.setPage);
  const pushPage = useYtMusicStore((s) => s.pushPage);
  const goBack = useYtMusicStore((s) => s.goBack);
  const setSearchInput = useYtMusicStore((s) => s.setSearchInput);
  const setLastSearchQuery = useYtMusicStore((s) => s.setLastSearchQuery);
  const setLoading = useYtMusicStore((s) => s.setLoading);
  const setErrorMsg = useYtMusicStore((s) => s.setError);
  const setAuthStatus = useYtMusicStore((s) => s.setAuthStatus);
  const setAuthBusy = useYtMusicStore((s) => s.setAuthBusy);
  const setHomeSections = useYtMusicStore((s) => s.setHomeSections);
  const setExploreSections = useYtMusicStore((s) => s.setExploreSections);
  const setLibrarySections = useYtMusicStore((s) => s.setLibrarySections);
  const setSearchResults = useYtMusicStore((s) => s.setSearchResults);
  const setAlbumDetail = useYtMusicStore((s) => s.setAlbumDetail);
  const setArtistDetail = useYtMusicStore((s) => s.setArtistDetail);
  const setPlaylistDetail = useYtMusicStore((s) => s.setPlaylistDetail);
  const clearForSignOut = useYtMusicStore((s) => s.clearForSignOut);

  useEffect(() => {
    void window.playerAPI
      .ytGetAuthStatus()
      .then(setAuthStatus)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (initialBrowse?.id && initialBrowse.kind) {
      setPage({ page: initialBrowse.kind, id: initialBrowse.id });
    }
  }, [initialBrowse?.id, initialBrowse?.kind]);

  useEffect(() => {
    let cancelled = false;
    setErrorMsg('');

    const run = async () => {
      if (page.page === 'home') {
        if (homeSections.length > 0) return;
        setLoading(true);
        try {
          const data = await window.playerAPI.ytGetHome();
          if (!cancelled) setHomeSections(data);
        } catch (e) {
          if (!cancelled) setErrorMsg(String(e));
        } finally {
          if (!cancelled) setLoading(false);
        }
      } else if (page.page === 'explore') {
        if (exploreSections.length > 0) return;
        setLoading(true);
        try {
          const data = await window.playerAPI.ytGetExplore();
          if (!cancelled) setExploreSections(data);
        } catch (e) {
          if (!cancelled) setErrorMsg(String(e));
        } finally {
          if (!cancelled) setLoading(false);
        }
      } else if (page.page === 'library') {
        if (!authStatus.signedIn || librarySections.length > 0) return;
        setLoading(true);
        try {
          const data = await window.playerAPI.ytGetLibrary();
          if (!cancelled) setLibrarySections(data);
        } catch (e) {
          if (!cancelled) setErrorMsg(String(e));
        } finally {
          if (!cancelled) setLoading(false);
        }
      } else if (page.page === 'search') {
        if (!page.query.trim()) return;
        if (page.query === lastSearchQuery && searchResults) return;
        setLoading(true);
        try {
          const data = await window.playerAPI.ytSearch(page.query);
          if (!cancelled) {
            setSearchResults(data);
            setLastSearchQuery(page.query);
          }
        } catch (e) {
          if (!cancelled) setErrorMsg(String(e));
        } finally {
          if (!cancelled) setLoading(false);
        }
      } else if (page.page === 'album') {
        if (albumDetail?.browseId === page.id) return;
        setAlbumDetail(null);
        setLoading(true);
        try {
          const data = await window.playerAPI.ytGetAlbum(page.id);
          if (!cancelled) setAlbumDetail(data);
        } catch (e) {
          if (!cancelled) {
            setAlbumDetail(null);
            setErrorMsg(String(e));
          }
        } finally {
          if (!cancelled) setLoading(false);
        }
      } else if (page.page === 'artist') {
        if (artistDetail?.browseId === page.id) return;
        setArtistDetail(null);
        setLoading(true);
        try {
          const data = await window.playerAPI.ytGetArtist(page.id);
          if (!cancelled) setArtistDetail(data);
        } catch (e) {
          if (!cancelled) {
            setArtistDetail(null);
            setErrorMsg(String(e));
          }
        } finally {
          if (!cancelled) setLoading(false);
        }
      } else if (page.page === 'playlist') {
        if (playlistDetail?.browseId === page.id) return;
        setPlaylistDetail(null);
        setLoading(true);
        try {
          const data = await window.playerAPI.ytGetPlaylist(page.id);
          if (!cancelled) setPlaylistDetail(data);
        } catch (e) {
          if (!cancelled) {
            setPlaylistDetail(null);
            setErrorMsg(String(e));
          }
        } finally {
          if (!cancelled) setLoading(false);
        }
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [page, authStatus.signedIn]);

  const handleSignIn = async () => {
    if (authBusy) return;
    setAuthBusy(true);
    try {
      const next = await window.playerAPI.ytSignIn();
      setAuthStatus(next);
      if (next.signedIn) {
        setHomeSections([]);
        setLibrarySections([]);
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    if (authBusy) return;
    setAuthBusy(true);
    try {
      const next = await window.playerAPI.ytSignOut();
      setAuthStatus(next);
      setHomeSections([]);
      clearForSignOut();
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    if (!q) return;
    pushPage({ page: 'search', query: q });
  };

  const playYtSongAndRadio = async (yt: YtTrack) => {
    const primary = ytToTrack(yt);
    await playNow([primary], 0, false);
    void window.playerAPI.ytGetUpNext(yt.videoId).then((up) => {
      const rest = up.map(ytToTrack).filter((t) => t.videoId !== yt.videoId);
      if (rest.length > 0) {
        useQueueStore.getState().appendAutoplayTracks(rest);
      }
    });
  };

  const handleCardClick = async (item: YtCardItem) => {
    if (item.kind === 'album') {
      pushPage({ page: 'album', id: item.id });
    } else if (item.kind === 'artist') {
      pushPage({ page: 'artist', id: item.id });
    } else if (item.kind === 'playlist') {
      pushPage({ page: 'playlist', id: item.id });
    } else {
      await playYtSongAndRadio({
        id: -Math.abs(hashStr(item.id)) - 1,
        videoId: item.id,
        title: item.title,
        artist: item.subtitle || 'YouTube Music',
        artistBrowseId: item.artistBrowseId,
        album: '',
        albumBrowseId: item.albumBrowseId,
        durationMs: item.durationMs ?? 0,
        artUrl: item.artUrl,
        codec: 'AAC',
        bitrateKbps: 137,
      });
    }
  };

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Top Sub-Navigation & Search Header */}
      <div
        className="px-7 py-3.5 border-b flex flex-wrap items-center justify-between gap-3 shrink-0"
        style={{ borderColor: 'var(--am-border)' }}
      >
        <div className="flex items-center gap-2">
          {history.length > 0 && (
            <button
              onClick={goBack}
              className="am-press p-1.5 rounded-xl bg-[var(--am-bg-card)] hover:bg-[var(--am-bg-card-hover)] border border-[var(--am-border)]"
              title="Back"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
          )}
          <div className="flex items-center gap-0.5 bg-[var(--am-bg-card)] p-1 rounded-xl border border-[var(--am-border)]">
            <TabBtn
              active={page.page === 'home'}
              icon={<Home className="w-3.5 h-3.5" />}
              label="Home"
              onClick={() => pushPage({ page: 'home' })}
            />
            <TabBtn
              active={page.page === 'explore'}
              icon={<Flame className="w-3.5 h-3.5" />}
              label="Explore"
              onClick={() => pushPage({ page: 'explore' })}
            />
            <TabBtn
              active={page.page === 'library'}
              icon={<Library className="w-3.5 h-3.5" />}
              label="Library"
              onClick={() => pushPage({ page: 'library' })}
            />
              {searchResults && (
              <TabBtn
                active={page.page === 'search'}
                icon={<Search className="w-3.5 h-3.5" />}
                label="Results"
                onClick={() => pushPage({ page: 'search', query: lastSearchQuery || searchInput })}
              />
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-1 justify-end min-w-[260px]">
          <form onSubmit={handleSearchSubmit} className="flex-1 max-w-[380px] min-w-[180px]">
            <div
              className="flex items-center gap-2 px-3 py-1.5 rounded-xl border focus-within:border-[var(--am-border-strong)] transition-colors"
              style={{ background: 'var(--am-lcd)', borderColor: 'var(--am-border)' }}
            >
              <Search className="w-4 h-4 text-[var(--am-text-secondary)] shrink-0" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search YouTube Music (songs, albums, artists...)"
                className="w-full bg-transparent text-[13px] outline-none placeholder:text-[var(--am-text-tertiary)]"
              />
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--am-accent)] shrink-0" />}
            </div>
          </form>

          {authStatus.signedIn ? (
            <div
              className="flex items-center gap-2 pl-1.5 pr-2 py-1 rounded-xl border shrink-0"
              style={{ background: 'var(--am-bg-card)', borderColor: 'var(--am-border)' }}
            >
              {authStatus.avatarUrl ? (
                <img
                  src={authStatus.avatarUrl}
                  alt={authStatus.accountName}
                  referrerPolicy="no-referrer"
                  className="w-6 h-6 rounded-full object-cover"
                />
              ) : (
                <div className="w-6 h-6 rounded-full bg-[var(--am-accent-soft)] text-[var(--am-accent)] flex items-center justify-center">
                  <User className="w-3.5 h-3.5" />
                </div>
              )}
              <span className="text-xs font-medium max-w-[110px] truncate">
                {authStatus.accountName}
              </span>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                disabled={authBusy}
                title="Sign out of Google Account"
                className="am-press p-1 rounded-lg text-[var(--am-text-secondary)] hover:text-red-400"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void handleSignIn()}
              disabled={authBusy}
              className="am-press shrink-0 px-3.5 py-1.5 rounded-xl bg-[var(--am-accent)] hover:bg-[var(--am-accent-hover)] text-[var(--am-accent-fg)] text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
            >
              {authBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LogIn className="w-3.5 h-3.5" />}
              Sign in
            </button>
          )}
        </div>
      </div>

      {/* Main Scrollable Content */}
      <div className="studio-scroll flex-1 overflow-y-auto px-7 py-6">
        {errorMsg && (
          <div className="mb-5 p-3.5 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-300">
            {errorMsg}
          </div>
        )}

        {loading &&
        ((page.page === 'home' && homeSections.length === 0) ||
          (page.page === 'explore' && exploreSections.length === 0) ||
          (page.page === 'library' && librarySections.length === 0) ||
          page.page === 'search' ||
          page.page === 'album' ||
          page.page === 'artist' ||
          page.page === 'playlist') ? (
          <div className="h-[320px] flex flex-col items-center justify-center gap-3 text-[var(--am-text-secondary)]">
            <Loader2 className="w-7 h-7 animate-spin text-[var(--am-accent)]" />
            <span className="text-xs">Loading from YouTube Music...</span>
          </div>
        ) : page.page === 'home' ? (
          <SectionsGrid sections={homeSections} onCardClick={handleCardClick} emptyTitle="Home Feed" />
        ) : page.page === 'explore' ? (
          <SectionsGrid sections={exploreSections} onCardClick={handleCardClick} emptyTitle="Explore" />
        ) : page.page === 'library' ? (
          !authStatus.signedIn ? (
            <div className="max-w-md mx-auto mt-16 p-7 rounded-2xl border text-center space-y-4 bg-[var(--am-bg-card)] border-[var(--am-border)] shadow-xl">
              <div className="w-12 h-12 mx-auto rounded-2xl border border-[var(--am-border)] bg-[var(--am-accent-soft)] text-[var(--am-accent)] flex items-center justify-center">
                <Library className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-lg font-bold">Connect Your Google Account</h2>
                <p className="text-xs text-[var(--am-text-secondary)] leading-relaxed">
                  Sign in with Google to access your YouTube Music library, Liked Music, saved playlists, and personalized mixes.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleSignIn()}
                disabled={authBusy}
                className="am-press px-5 py-2 rounded-xl bg-[var(--am-accent)] text-[var(--am-accent-fg)] text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50"
              >
                {authBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LogIn className="w-3.5 h-3.5" />}
                Sign in with Google
              </button>
            </div>
          ) : (
            <SectionsGrid sections={librarySections} onCardClick={handleCardClick} emptyTitle="Your Library" />
          )
        ) : page.page === 'search' && searchResults ? (
          <div className="space-y-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="text-[24px] font-bold tracking-tight">
                Results for “{page.query}”
              </h1>
              <div className="flex items-center gap-0.5 bg-[var(--am-bg-card)] p-1 rounded-xl border border-[var(--am-border)]">
                {(['all', 'songs', 'albums', 'artists', 'playlists'] as const).map((f) => (
                  <button
                    key={f}
                    onClick={() => setSearchFilter(f)}
                    className={`am-press px-3 py-1 rounded-lg text-xs capitalize font-medium ${
                      searchFilter === f
                        ? 'bg-[var(--am-accent)] text-[var(--am-accent-fg)]'
                        : 'text-[var(--am-text-secondary)] hover:text-[var(--am-text)]'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            {(searchFilter === 'all' || searchFilter === 'songs') && searchResults.songs.length > 0 && (
              <section>
                <h2 className="text-[18px] font-bold mb-3">Songs</h2>
                <div className="divide-y divide-[var(--am-border)]">
                  {(searchFilter === 'all' ? searchResults.songs.slice(0, 12) : searchResults.songs).map(
                    (s, idx, arr) => {
                      const trackObj = ytToTrack(s);
                      const isCur = currentTrack?.videoId === s.videoId;
                      return (
                        <div
                          key={`${s.videoId}-${idx}`}
                          onDoubleClick={() =>
                            void playNow(
                              arr.map(ytToTrack),
                              idx,
                              false
                            )
                          }
                          onContextMenu={(e) => {
                            e.preventDefault();
                            onContextMenuTracks(e.clientX, e.clientY, [trackObj]);
                          }}
                          className={`group flex items-center justify-between gap-3 px-3 py-2 rounded-xl hover:bg-[var(--am-row-hover)] transition-colors cursor-pointer ${
                            isCur ? 'bg-[var(--am-row-selected)]' : ''
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="relative shrink-0 rounded-lg overflow-hidden border border-[var(--am-border)]">
                              <Artwork artHash={s.artUrl} alt={s.title} className="w-10 h-10" rounded="rounded-lg" />
                              <button
                                onClick={() => void playYtSongAndRadio(s)}
                                className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity"
                              >
                                <Play className="w-4 h-4 text-white fill-current" />
                              </button>
                            </div>
                            <div className="min-w-0">
                              <div className={`text-[13px] font-semibold truncate ${isCur ? 'text-[var(--am-accent)]' : ''}`}>
                                {s.title}
                              </div>
                              <div className="text-[11.5px] text-[var(--am-text-secondary)] truncate">
                                <button
                                  className="hover:underline"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (s.artistBrowseId) pushPage({ page: 'artist', id: s.artistBrowseId });
                                  }}
                                >
                                  {s.artist}
                                </button>
                                {s.album && (
                                  <>
                                    {' — '}
                                    <button
                                      className="hover:underline"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (s.albumBrowseId) pushPage({ page: 'album', id: s.albumBrowseId });
                                      }}
                                    >
                                      {s.album}
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              title="Play Next"
                              onClick={(e) => {
                                e.stopPropagation();
                                playNext([trackObj]);
                              }}
                              className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg hover:bg-[var(--am-bg-card-hover)] text-[var(--am-text-secondary)]"
                            >
                              <ListPlus className="w-4 h-4" />
                            </button>
                            <span className="text-[12px] tabular-nums text-[var(--am-text-tertiary)] w-11 text-right">
                              {s.durationMs ? formatDurationMs(s.durationMs) : ''}
                            </span>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                onContextMenuTracks(e.clientX, e.clientY, [trackObj]);
                              }}
                              className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-[var(--am-bg-card-hover)]"
                            >
                              <MoreHorizontal className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    }
                  )}
                </div>
              </section>
            )}

            {(searchFilter === 'all' || searchFilter === 'albums') && searchResults.albums.length > 0 && (
              <CardShelf title="Albums" items={searchResults.albums} onCardClick={handleCardClick} />
            )}
            {(searchFilter === 'all' || searchFilter === 'artists') && searchResults.artists.length > 0 && (
              <CardShelf title="Artists" items={searchResults.artists} onCardClick={handleCardClick} round />
            )}
            {(searchFilter === 'all' || searchFilter === 'playlists') && searchResults.playlists.length > 0 && (
              <CardShelf title="Playlists" items={searchResults.playlists} onCardClick={handleCardClick} />
            )}
          </div>
        ) : page.page === 'album' && albumDetail ? (
          <TrackListDetail
            artUrl={albumDetail.artUrl}
            badge="Album"
            title={albumDetail.title}
            subtitle={albumDetail.artist}
            meta={`${albumDetail.year ? `${albumDetail.year} • ` : ''}${albumDetail.tracks.length} songs, ${formatTotalDuration(
              albumDetail.tracks.reduce((a, b) => a + b.durationMs, 0)
            )}`}
            tracks={albumDetail.tracks}
            currentTrack={currentTrack}
            onSubtitleClick={
              albumDetail.artistBrowseId
                ? () => pushPage({ page: 'artist', id: albumDetail.artistBrowseId! })
                : undefined
            }
            onPlay={(idx, shuf) =>
              void playNow(
                albumDetail.tracks.map(ytToTrack),
                idx,
                shuf
              )
            }
            onContextMenuTracks={onContextMenuTracks}
          />
        ) : page.page === 'playlist' && playlistDetail ? (
          <TrackListDetail
            artUrl={playlistDetail.artUrl}
            badge="Playlist"
            title={playlistDetail.title}
            subtitle={playlistDetail.subtitle}
            meta={`${playlistDetail.tracks.length} songs`}
            tracks={playlistDetail.tracks}
            currentTrack={currentTrack}
            onPlay={(idx, shuf) =>
              void playNow(
                playlistDetail.tracks.map(ytToTrack),
                idx,
                shuf
              )
            }
            onContextMenuTracks={onContextMenuTracks}
          />
        ) : page.page === 'artist' && artistDetail ? (
          <div className="space-y-8">
            <div className="flex items-center gap-6">
              <Artwork
                artHash={artistDetail.artUrl}
                alt={artistDetail.name}
                className="w-28 h-28 border border-[var(--am-border)] shadow-xl"
                rounded="rounded-full"
              />
              <div className="space-y-2.5">
                <h1 className="text-[28px] font-bold tracking-tight">{artistDetail.name}</h1>
                <div className="flex items-center gap-2">
                  <button
                    disabled={artistDetail.topSongs.length === 0}
                    onClick={() =>
                      void playNow(
                        artistDetail.topSongs.map(ytToTrack),
                        0,
                        false
                      )
                    }
                    className="am-press px-5 py-2 rounded-xl bg-[var(--am-accent)] text-[var(--am-accent-fg)] text-[12.5px] font-semibold flex items-center gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Play Top Songs
                  </button>
                  <button
                    disabled={artistDetail.topSongs.length === 0}
                    onClick={() =>
                      void playNow(
                        artistDetail.topSongs.map(ytToTrack),
                        artistDetail.topSongs.length > 0
                          ? Math.floor(Math.random() * artistDetail.topSongs.length)
                          : 0,
                        true
                      )
                    }
                    className="am-press px-4 py-2 rounded-xl bg-[var(--am-bg-card)] border border-[var(--am-border)] text-[12.5px] font-semibold flex items-center gap-1.5"
                  >
                    <Shuffle className="w-4 h-4 text-[var(--am-accent)]" />
                    Shuffle
                  </button>
                </div>
              </div>
            </div>

            {artistDetail.topSongs.length > 0 && (
              <section>
                <h2 className="text-[19px] font-bold mb-3">Top Songs</h2>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-1.5">
                  {artistDetail.topSongs.map((s, idx) => {
                    const trk = ytToTrack(s);
                    return (
                      <div
                        key={`${s.videoId}-${idx}`}
                        onDoubleClick={() =>
                          void playNow(
                            artistDetail.topSongs.map(ytToTrack),
                            idx,
                            false
                          )
                        }
                        onContextMenu={(e) => {
                          e.preventDefault();
                          onContextMenuTracks(e.clientX, e.clientY, [trk]);
                        }}
                        className="group flex items-center justify-between gap-3 p-2 rounded-xl border border-transparent hover:border-[var(--am-border)] hover:bg-[var(--am-row-hover)] cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Artwork artHash={s.artUrl} alt={s.title} className="w-10 h-10" rounded="rounded-lg" />
                          <div className="min-w-0">
                            <div className="text-[12.5px] font-semibold truncate">{s.title}</div>
                            <div className="text-[11px] text-[var(--am-text-secondary)] truncate">
                              {s.album || artistDetail.name}
                            </div>
                          </div>
                        </div>
                        <button
                          onClick={() => void playYtSongAndRadio(s)}
                          className="opacity-0 group-hover:opacity-100 p-1.5 rounded-full bg-[var(--am-accent)] text-[var(--am-accent-fg)]"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {artistDetail.albums.length > 0 && (
              <CardShelf title="Albums" items={artistDetail.albums} onCardClick={handleCardClick} />
            )}
            {artistDetail.singles.length > 0 && (
              <CardShelf title="Singles & EPs" items={artistDetail.singles} onCardClick={handleCardClick} />
            )}
            {artistDetail.related.length > 0 && (
              <CardShelf title="Fans Might Also Like" items={artistDetail.related} onCardClick={handleCardClick} round />
            )}
          </div>
        ) : (
          <div className="py-16 text-center text-sm text-[var(--am-text-secondary)]">
            <Compass className="w-10 h-10 mx-auto mb-3 opacity-35" />
            Search or browse YouTube Music above.
          </div>
        )}
      </div>
    </div>
  );
};

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const TabBtn: React.FC<{
  active: boolean;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}> = ({ active, icon, label, onClick }) => (
  <button
    onClick={onClick}
    className={`am-press px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
      active
        ? 'bg-[var(--am-accent)] text-[var(--am-accent-fg)] shadow-sm'
        : 'text-[var(--am-text-secondary)] hover:text-[var(--am-text)]'
    }`}
  >
    {icon}
    <span>{label}</span>
  </button>
);

const SectionsGrid: React.FC<{
  sections: YtSection[];
  onCardClick: (item: YtCardItem) => void;
  emptyTitle: string;
}> = ({ sections, onCardClick, emptyTitle }) => (
  <div className="space-y-8">
    {sections.length === 0 ? (
      <div className="py-16 text-center text-sm text-[var(--am-text-secondary)]">
        No {emptyTitle} sections available right now. Try searching above!
      </div>
    ) : (
      sections.map((sec) => (
        <CardShelf key={sec.title} title={sec.title} items={sec.items} onCardClick={onCardClick} />
      ))
    )}
  </div>
);

const CardShelf: React.FC<{
  title: string;
  items: YtCardItem[];
  onCardClick: (item: YtCardItem) => void;
  round?: boolean;
}> = ({ title, items, onCardClick }) => (
  <section>
    <h2 className="text-[12px] font-semibold uppercase tracking-widest text-[var(--am-text-secondary)] mb-3.5">{title}</h2>
    <div className="grid grid-cols-[repeat(auto-fill,minmax(168px,1fr))] gap-4">
      {items.map((item, idx) => (
        <button
          key={`${item.id}-${idx}`}
          onClick={() => void onCardClick(item)}
          className="am-card group text-left rounded-2xl p-2.5 border border-[var(--am-border)] hover:border-[var(--am-border-strong)] bg-[var(--am-bg-card)] hover:bg-[var(--am-bg-card-hover)] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
        >
          <div className="relative aspect-square rounded-xl overflow-hidden mb-2.5 border border-[var(--am-border)] bg-[var(--am-bg-card)]">
            <Artwork
              artHash={item.artUrl}
              alt={item.title}
              className="w-full h-full group-hover:scale-[1.03] transition-transform duration-200"
              rounded="rounded-xl"
            />
            <div className="absolute bottom-2 right-2 w-8 h-8 rounded-full bg-[var(--am-accent)] text-[var(--am-accent-fg)] flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-lg">
              <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
            </div>
          </div>
          <div className="px-0.5">
            <div className="text-[12.5px] font-semibold truncate">{item.title}</div>
            <div className="text-[11px] text-[var(--am-text-secondary)] truncate">{item.subtitle}</div>
          </div>
        </button>
      ))}
    </div>
  </section>
);

const TrackListDetail: React.FC<{
  artUrl: string;
  badge: string;
  title: string;
  subtitle: string;
  meta: string;
  tracks: YtTrack[];
  currentTrack: Track | null;
  onSubtitleClick?: () => void;
  onPlay: (idx: number, shuffle: boolean) => void;
  onContextMenuTracks: (x: number, y: number, tracks: Track[]) => void;
}> = ({
  artUrl,
  badge,
  title,
  subtitle,
  meta,
  tracks,
  currentTrack,
  onSubtitleClick,
  onPlay,
  onContextMenuTracks,
}) => (
  <div className="space-y-7">
    <div className="flex flex-col md:flex-row gap-6 items-start md:items-end pb-6 border-b border-[var(--am-border)]">
      <Artwork artHash={artUrl} alt={title} className="w-[190px] h-[190px] border border-[var(--am-border)] shadow-xl" rounded="rounded-2xl" />
      <div className="flex-1 min-w-0 space-y-2">
        <div className="text-[10px] font-mono uppercase tracking-widest text-[var(--am-text-secondary)]">
          {badge}
        </div>
        <h1 className="text-[28px] font-bold tracking-tight leading-tight">{title}</h1>
        {subtitle && (
          <button
            disabled={!onSubtitleClick}
            onClick={onSubtitleClick}
            className={`text-[15px] font-semibold block ${
              onSubtitleClick ? 'text-[var(--am-text)] hover:underline' : 'text-[var(--am-text-secondary)]'
            }`}
          >
            {subtitle}
          </button>
        )}
        <div className="text-[11.5px] font-mono text-[var(--am-text-secondary)]">{meta}</div>

        <div className="pt-2 flex items-center gap-2">
          <button
            onClick={() => onPlay(0, false)}
            disabled={tracks.length === 0}
            className="am-press px-5 py-2 rounded-xl bg-[var(--am-accent)] text-[var(--am-accent-fg)] text-[12.5px] font-semibold flex items-center gap-1.5"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Play
          </button>
          <button
            onClick={() =>
              onPlay(tracks.length > 0 ? Math.floor(Math.random() * tracks.length) : 0, true)
            }
            disabled={tracks.length === 0}
            className="am-press px-4 py-2 rounded-xl bg-[var(--am-bg-card)] border border-[var(--am-border)] text-[12.5px] font-semibold flex items-center gap-1.5"
          >
            <Shuffle className="w-3.5 h-3.5 text-[var(--am-accent)]" />
            Shuffle
          </button>
          {tracks[0]?.videoId && (
            <button
              onClick={async () => {
                const up = await window.playerAPI.ytGetUpNext(tracks[0].videoId);
                if (up.length > 0) {
                  void usePlayerStore.getState().playNow(up.map(ytToTrack), 0, false);
                }
              }}
              className="am-press px-4 py-2 rounded-xl bg-[var(--am-bg-card)] border border-[var(--am-border)] text-[12.5px] font-semibold flex items-center gap-1.5"
            >
              <Radio className="w-4 h-4 text-[var(--am-accent)]" />
              Radio
            </button>
          )}
        </div>
      </div>
    </div>

    <div className="rounded-2xl border border-[var(--am-border)] bg-[var(--am-bg-card)] divide-y divide-[var(--am-border)] overflow-hidden">
      {tracks.map((t, idx) => {
        const trk = ytToTrack(t);
        const isCur = currentTrack?.videoId === t.videoId;
        return (
          <div
            key={`${t.videoId}-${idx}`}
            onDoubleClick={() => onPlay(idx, false)}
            onContextMenu={(e) => {
              e.preventDefault();
              onContextMenuTracks(e.clientX, e.clientY, [trk]);
            }}
            className={`group flex items-center justify-between px-3.5 py-2.5 hover:bg-[var(--am-row-hover)] cursor-pointer ${
              isCur ? 'bg-[var(--am-row-selected)]' : ''
            }`}
          >
            <div className="flex items-center gap-4 min-w-0">
              <span className="w-6 text-right text-[12.5px] tabular-nums text-[var(--am-text-tertiary)] group-hover:hidden">
                {idx + 1}
              </span>
              <button
                onClick={() => onPlay(idx, false)}
                className="w-6 hidden group-hover:flex items-center justify-end text-[var(--am-accent)]"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
              </button>
              <div className="min-w-0">
                <div className={`text-[13.5px] font-medium truncate ${isCur ? 'text-[var(--am-accent)]' : ''}`}>
                  {t.title}
                </div>
                <div className="text-[11.5px] text-[var(--am-text-secondary)] truncate">{t.artist}</div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[12px] tabular-nums text-[var(--am-text-tertiary)] w-11 text-right">
                {t.durationMs ? formatDurationMs(t.durationMs) : ''}
              </span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onContextMenuTracks(e.clientX, e.clientY, [trk]);
                }}
                className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-[var(--am-bg-card-hover)]"
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  </div>
);
